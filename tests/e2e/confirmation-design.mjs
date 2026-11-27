import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output),quit="MENUPAGE_EXIT",load="MENUPAGE_LOAD_SLOT_CONFIRM",overwrite="MENUPAGE_SAVE_OVERWRITE_CONFIRM"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(directory,"confirmation-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]'),initial=await lease.store()
  const canvas=page.locator("canvas.design-surface")
  const catalogue=JSON.parse(await fs.readFile("resources/catalogue/wasm-menus.json","utf8"))
  const screens=catalogue.screens.filter(s=>s.entries[0]?.action==="MENUACTION_LABEL" && s.entries[0].captionKey)
  assert.equal(screens.length,13)
  async function painted(id,key){
    await until(async()=>await canvas.getAttribute("data-confirmation-screen",{timeout:1200}).catch(()=>null)===id &&
      await canvas.getAttribute("data-confirmation-key")===key,"Source prompt "+id+" "+key)
    return canvas.evaluate(el=>{
      const ctx=el.getContext("2d"),top=Math.floor(el.height*92/448),bottom=Math.ceil(el.height*190/448)
      const left=Math.floor(el.width/2+(100-320)*el.height/480)
      const bytes=ctx.getImageData(left,top,Math.floor(135*el.height/480),bottom-top).data
      let pink=0
      for(let i=0;i<bytes.length;i+=4)if(bytes[i]===255 && bytes[i+1]===150 && bytes[i+2]===225)pink++
      return {pink,width:el.width,height:el.height}
    })
  }
  async function open(screen,key){
    const name=screen.name+" Design canvas"
    const [folder,child]=screen.name.split(" / ")
    if(child){
      const group=tree("workflow/"+folder)
      if(await group.getAttribute("aria-expanded")==="false")await group.locator(".disclosure").click()
    }
    await tree(screen.id).press("Enter")
    assert.equal(await page.getByLabel(name,{exact:true}).count(),1,screen.id+" has its own Design canvas")
    const ink=await painted(screen.id,key)
    if(key==="FED_LWR"){
      await page.getByText("Game text FED_LWR is unavailable.",{exact:true}).waitFor()
      assert.equal(ink.pink,0,"The absent installed prompt has no substituted glyphs")
    }else assert.ok(ink.pink>0,"Source prompt produced glyphs for "+key)
    return {screen:screen.id,key,ink,raster:await designRaster(page)}
  }
  async function sample(name){
    await button(page,"View Options").press("Enter")
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).press("Enter")
  }
  // Both screens submit the same stock backdrop. This crop contains no owner on
  // Alternate Save Failure, and only the two independent choices on Mission Retry.
  const blank=catalogue.screens.find(s=>s.id==="MENUPAGE_SAVE_FAILED_2")
  await open(blank,blank.entries[0].captionKey)
  const reference=await canvas.evaluateHandle(el=>el.getContext("2d").getImageData(0,0,el.width,el.height))
  const retry=catalogue.screens.find(s=>s.id==="MENUPAGE_MISSION_RETRY")
  await open(retry,retry.entries[0].captionKey)
  if(await tree(retry.id).getAttribute("aria-expanded")==="false")await tree(retry.id).locator(".disclosure").click()
  // Isolate foreground text and its shadow even when an adjacent focus trapezoid overlaps this band.
  const focusRow=tree(retry.id+"/highlight").locator("..")
  await button(focusRow,"Hide in Designer · Selection Highlight").click()
  await until(async()=>await canvas.getAttribute("data-highlight-phase")===null,"Focus layer hidden for the text comparison")
  const comparisons=[]
  for(const entry of retry.entries.slice(1)){
    await tree(entry.id).press("Enter")
    const outline=page.locator('.design-selection[data-owner="'+entry.id+'"]')
    await outline.waitFor()
    const observed=await outline.evaluate((node,{reference,y})=>{
      const canvas=document.querySelector("canvas.design-surface"),rect=canvas.getBoundingClientRect()
      const rgba=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height)
      if(rgba.width!==reference.width || rgba.height!==reference.height)throw Error("Incompatible reference viewport")
      const w=rgba.width,h=rgba.height
      let left=w,top=h,right=0,bottom=0
      for(let py=Math.floor(y*h/448);py<(y+25)*h/448;py++)for(let px=Math.floor(w/2-h/5);px<w/2+h/5;px++){
        const i=(py*w+px)*4
        if([0,1,2].some(k=>Math.abs(rgba.data[i+k]-reference.data[i+k])>2)){
          left=Math.min(px,left);top=Math.min(py,top);right=Math.max(px+1,right);bottom=Math.max(py+1,bottom)
        }
      }
      const b=node.getBoundingClientRect()
      return {pixels:[left,top,right,bottom],outline:[(b.left-rect.left)*w/rect.width,(b.top-rect.top)*h/rect.height,
        (b.right-rect.left)*w/rect.width,(b.bottom-rect.top)*h/rect.height]}
    },{reference,y:entry.y})
    comparisons.push({id:entry.id,...observed})
    await page.screenshot({path:path.join(directory,"mission-retry-"+entry.slot+".png")})
  }
  await reference.dispose()
  evidence.checks.push({step:"Mission Retry foreground and shadow against isolated stock backdrop",comparisons})
  for(const {id,pixels,outline} of comparisons){
    assert.ok(pixels[2]>pixels[0] && pixels[3]>pixels[1],id+" painted")
    assert.ok(pixels.every((n,i)=>Math.abs(outline[i]-n)<=1),id+" outline "+outline+" vs painted "+pixels)
  }
  await button(focusRow,"Show in Designer · Selection Highlight").click()
  await until(async()=>await canvas.getAttribute("data-highlight-phase")==="255","Original focus layer restored")
  const restored=await lease.store()
  assert.deepEqual(restored.overrides,initial.overrides)
  assert.deepEqual(restored.editor??{},initial.editor??{})
  assert.equal(restored.runtimeRevision??0,initial.runtimeRevision??0)
  const journal=await lease.journal()
  const retryCanvas=await canvas.boundingBox()
  await page.mouse.click(retryCanvas.x+retryCanvas.width*0.25,retryCanvas.y+retryCanvas.height*207/448)
  assert.equal(await tree(retry.entries[2].id).getAttribute("aria-selected"),"true","empty space beside Yes preserves No")
  evidence.step="Follow the Main Menu Quit route and inspect its source confirmation"
  const main="MENUPAGE_START_MENU"
  await tree(main).press("Enter")
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await tree(main+"/entry/2").dblclick()
  await page.locator('[role="tab"][data-screen-id="'+quit+'"][aria-selected=true]').waitFor()
  assert.equal(await page.getByLabel("Quit Game Design canvas",{exact:true}).count(),1,"Quit Game has a stopped Design canvas")
  const observations=[]
  for(const screen of screens){
    const key=screen.id===quit?"FEQ_SRW":screen.id===load?"FES_LCG":screen.entries[0].captionKey
    observations.push(await open(screen,key))
  }
  await open(catalogue.screens.find(s=>s.id===quit),"FEQ_SRW")
  const bounds=await canvas.boundingBox()
  const clicked={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height*207/448}
  await page.mouse.click(clicked.x,clicked.y)
  const no=tree(quit+"/entry/1")
  if(await tree(quit).getAttribute("aria-expanded")==="false")await tree(quit).locator(".disclosure").click()
  assert.equal(await no.getAttribute("aria-selected"),"true")
  await page.locator('.design-selection[data-owner="'+quit+'/entry/1"]').waitFor()
  const prompt=tree(quit+"/entry/0")
  await prompt.press("Enter")
  await page.locator('.design-selection[data-owner="'+quit+'/entry/0"]').waitFor()
  const properties=page.getByRole("region",{name:"Selected properties"})
  await properties.getByLabel("Search Properties").fill("Content")
  const sourceKey=properties.locator('[data-property-id="source.promptKey"] dd')
  await sourceKey.getByText("FEQ_SRW",{exact:true}).waitFor()
  const initialText=await properties.locator('[data-property-id="source.resolvedCaption"] dd').innerText()
  await sample("Game Loaded");await painted(quit,"FEQ_SRE")
  await properties.getByLabel("Search Properties").fill("Content")
  await sourceKey.getByText("FEQ_SRE",{exact:true}).waitFor()
  assert.notEqual(await properties.locator('[data-property-id="source.resolvedCaption"] dd').innerText(),initialText)
  await page.getByRole("tab",{name:"Actions",exact:true}).press("Enter")
  await page.getByText("This source label has no activation binding.",{exact:true}).waitFor()
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
  await sample("Before a Game");await painted(quit,"FEQ_SRW")
  evidence.checks.push({action:"Prompt and No have independent source selection and bounds",clicked})
  evidence.checks.push({action:"Compiled static confirmation and message screens render installed text in isolated Design",observations})
  for(const [id,states] of [[quit,[["Game Loaded","FEQ_SRE"],["Before a Game","FEQ_SRW"]]],
    [load,[["Game Loaded","FESZ_QL"],["Before a Game","FES_LCG"]]],
    [overwrite,[["Occupied Slot","FESZ_QO"],["Corrupt Slot","FESZ_QZ"]]]]){
    const screen=screens.find(s=>s.id===id),initial=observations.find(o=>o.screen===id)
    await open(screen,initial.key)
    const captures=[]
    for(const [label,key] of states){
      await sample(label);await painted(id,key);captures.push({label,key,hash:await designRaster(page)})
    }
    assert.notEqual(captures[0].hash,captures[1].hash)
    evidence.checks.push({action:"Source prompt selection changes pixels without editing game state",id,captures})
  }
  const warning=catalogue.screens.find(s=>s.id==="MENUPAGE_SAVE_CUSTOM_WARNING")
  assert.equal(warning.entries[0].captionKey,"")
  assert.deepEqual([warning.entries[1].captionKey,warning.entries[1].action,warning.entries[1].target],
    ["FEM_OK","MENUACTION_CHANGEMENU","MENUPAGE_CHOOSE_SAVE_SLOT"])
  await open(warning,"FES_CMP")
  if(await tree(warning.id).getAttribute("aria-expanded")==="false")await tree(warning.id).locator(".disclosure").click()
  const failures=[]
  for(const [sampleName,titleKey,messageKey] of [["Save Failed","FET_SG","FES_CMP"],["Delete Failed","FES_DEL","FES_DEE"]]){
    await sample(sampleName)
    await painted(warning.id,messageKey)
    const wording={}
    for(const [id,key] of [[warning.id+"/heading",titleKey],[warning.entries[0].id,messageKey]]){
      await tree(id).press("Enter")
      await properties.getByLabel("Search Properties").fill("Content")
      await sourceKey.getByText(key,{exact:true}).waitFor()
      wording[key]=await properties.locator('[data-property-id="source.resolvedCaption"] dd').innerText()
      assert.ok(wording[key].trim() && !["Empty","Unavailable"].includes(wording[key]))
      await page.locator('.design-selection[data-owner="'+id+'"]').waitFor()
    }
    const [header,prompt,ok]=await canvas.evaluate(async el=>{
      const ctx=el.getContext("2d")
      return Promise.all([[0,80],[92,190],[218,256]].map(async([top,bottom])=>{
        const pixels=ctx.getImageData(0,Math.floor(top*el.height/448),el.width,Math.ceil((bottom-top)*el.height/448))
        return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pixels.data.buffer))).join(",")
      }))
    })
    failures.push({sampleName,titleKey,messageKey,wording,header,prompt,ok})
  }
  assert.notEqual(failures[0].header,failures[1].header)
  assert.notEqual(failures[0].prompt,failures[1].prompt)
  assert.equal(failures[0].ok,failures[1].ok)
  evidence.checks.push({action:"Save and delete failures supply paired heading and prompt with the same OK action",
    requirements:["MENU-01","MENU-05","GXT-02"],id:warning.id,failures})
  assert.deepEqual(await lease.journal(),journal)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"confirmation-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
