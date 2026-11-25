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
  const tree=id=>page.locator('[data-instance-id="'+id+'"]'),journal=await lease.journal()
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
  evidence.step="Follow the Main Menu Quit route and inspect its source confirmation"
  const main="MENUPAGE_START_MENU"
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
  assert.deepEqual(await lease.journal(),journal)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"confirmation-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
