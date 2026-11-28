import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {createHash} from "node:crypto"
import {button,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"
import {inspectMainMenuOwners} from "./main-menu-owners.mjs"

const output=process.argv[2],dir=path.dirname(output),main="MENUPAGE_START_MENU",option=main+"/entry/1",logo=main+"/image/vc_logo"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const input=label=>panel().getByLabel(label,{exact:true})
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const stock=stockMainMenuRaster
async function open(){
  page=await editor.launch(path.join(dir,"screen-journey-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
}
async function inspect(id,search){
  await row(id).click();await panel().getByLabel("Search Properties").fill(search)
}
async function capture(name){
  const uri=await canvas().evaluate(el=>el.toDataURL("image/png"))
  const bytes=Buffer.from(uri.slice(uri.indexOf(",")+1),"base64")
  await fs.writeFile(path.join(dir,name+".png"),bytes)
  return createHash("sha256").update(bytes).digest("hex")
}
async function checkpoint(name){
  const bytes=await lease.journal(),saved=JSON.parse(bytes)
  const assets=path.join(lease.folder(),".vice-city-studio","assets")
  const entries=await fs.readdir(assets).catch(error=>{
    if(error.code!=="ENOENT")throw error
    return []
  })
  assert.deepEqual(entries,[],"The retained journal must be portable without additional authored assets.")
  assert.equal(await canvas().getAttribute("data-design-revision"),String(saved.revision))
  const file="authored-"+name+".json"
  await fs.writeFile(path.join(dir,file),bytes,{flag:"wx"})
  return {file,sha256:createHash("sha256").update(bytes).digest("hex"),
    revision:saved.revision,runtimeRevision:saved.runtimeRevision,base:saved.base}
}
async function stockRows(){
  const source=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/wasm-menus.json",import.meta.url),"utf8"))
  const menu=source.screens.find(screen=>screen.id===main)
  assert.equal(menu.titleKey,"FEM_MM")
  assert.equal(menu.previous,"MENUPAGE_DISABLED")
  const declarations=menu.entries.map(({captionKey,action,target,x,y,align})=>[captionKey,action,target,x,y,align])
  assert.deepEqual(declarations,[
    ["FEP_STG","MENUACTION_CHANGEMENU","MENUPAGE_NEW_GAME",320,170,"MENUALIGN_CENTER"],
    ["FEP_OPT","MENUACTION_CHANGEMENU","MENUPAGE_OPTIONS",0,0,"MENUALIGN_CENTER"],
    ["FEP_QUI","MENUACTION_CHANGEMENU","MENUPAGE_EXIT",0,0,"MENUALIGN_CENTER"],
  ])
  const bounds=await canvas().evaluate(surface=>{
    const {width,height}=surface
    const context=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true})
    context.drawImage(surface,0,0)
    return [170,199,228].map(y=>{
      const x0=Math.floor(width*0.25), top=Math.floor((y-1)*height/448)
      const w=Math.ceil(width*0.5), h=Math.floor((y+27)*height/448)-top
      const {data}=context.getImageData(x0,top,w,h)
      let left=Infinity,right=-Infinity,count=0
      for(let i=0;i<data.length;i+=4){
        if(data[i]!==255 || data[i+1]!==150 || data[i+2]!==225 || data[i+3]!==255)continue
        const x=x0+(i/4)%w
        left=Math.min(left,x);right=Math.max(right,x);count++
      }
      return count?{y,count,left,right,centre:(left+right+1)/2*640/width}:{y,count}
    })
  })
  evidence.checks.push({id:"stock-centred-captions",declarations,bounds})
  const labels=["Start Game","Options","Quit Game"]
  for(const [index,box] of bounds.entries()){
    assert.ok(box.count>0 && Math.abs(box.centre-320)<=3,
      labels[index]+" visible foreground must be centred within three source pixels: "+JSON.stringify(box))
    await inspect(menu.entries[index].id,"Content")
    await until(async()=>await panel().locator('[data-property-id="source.resolvedCaption"] dd').innerText()===labels[index],
      "Source wording for "+menu.entries[index].id)
  }
}
async function stockRowFrames(){
  async function size(width,height){
    const raster=`${width}x${height}`
    if(await canvas().getAttribute("data-raster")!==raster){
      await button(page,"Preview Size").click()
      await page.getByRole("menuitemradio",{name:`${width} × ${height}`,exact:true}).click()
    }
    await until(async()=>await canvas().getAttribute("data-raster")===raster,"Stock row frames at "+raster)
  }
  const samples=[]
  for(const [width,height] of [[800,600],[1280,720]]){
    await size(width,height)
    const rows=[]
    for(const [index,y] of [170,199,228].entries()){
      const owner=`${main}/entry/${index}`
      await inspect(owner,"Location")
      const box=await page.locator(`.design-selection[data-owner="${owner}"]`).evaluate(outline=>{
        const surface=document.querySelector("canvas.design-surface"), view=surface.getBoundingClientRect()
        const bounds=outline.getBoundingClientRect()
        const x=(bounds.left-view.left)*surface.width/view.width
        const y=(bounds.top-view.top)*surface.height/view.height
        return {x:320+(x-surface.width/2)*480/surface.height,y:y*448/surface.height,
          width:bounds.width*surface.width/view.width*480/surface.height,
          height:bounds.height*448/view.height}
      })
      assert.ok(Object.values(box).every(Number.isFinite) && box.width>0 && box.height>0,JSON.stringify({owner,box}))
      const start=320+(400-width/2)*480/height
      assert.ok(Math.abs(box.x+box.width/2-start)<1,"Default Left preserves the calibrated caption box " + JSON.stringify({owner,box}))
      assert.ok(Math.abs(box.y-y*600/height)<1,"Default Top preserves the calibrated caption box " + JSON.stringify({owner,box}))
      rows.push({owner,anchor:{x:320,y},box})
    }
    const raster=await (width===800?designRaster(page):capture("01-stock-main-menu-wide"))
    samples.push({width,height,raster,rows})
  }
  evidence.step="Render the remaining preset frames and a custom frame"
  const frameSamples=[]
  async function checkFrame(width,height){
    const box=await canvas().evaluate(element=>({
      width:element.width,height:element.height,position:JSON.parse(element.dataset.logoOrigin),
    }))
    assert.deepEqual([box.width,box.height],[width,height])
    assert.ok(Number.isFinite(box.position.x) && Number.isFinite(box.position.y))
    frameSamples.push(box)
  }
  for(const [width,height] of [[640,448],[1920,1080],[2560,1440],[3440,1440],[3840,2160]]){
    await size(width,height)
    await checkFrame(width,height)
  }
  await button(page,"Preview Size").click()
  await page.getByRole("menuitem",{name:"Custom Size…",exact:true}).click()
  const custom=page.getByRole("dialog",{name:"Custom Preview Size",exact:true})
  await custom.getByLabel("Width",{exact:true}).fill("913")
  await custom.getByLabel("Height",{exact:true}).fill("637")
  await button(custom,"Apply").click()
  await until(async()=>await canvas().getAttribute("data-raster")==="913x637","Render the 913 × 637 frame")
  await checkFrame(913,637)
  evidence.checks.push({id:"responsive-preview-frames",samples:frameSamples})
  await size(800,600)
  await until(async()=>await designRaster(page)===stock,"Restore the standard stock raster after measuring the wide preview")
  evidence.checks.push({id:"stock-row-layout-boxes",samples})
}
async function edit(label,perform,delta=1){
  evidence.step=label
  const before=await lease.store();await perform()
  const after=await until(async()=>{const next=await lease.store()
    assert.ok(next.revision<=before.revision+1,label);return next.revision===before.revision+1 && next},label)
  assert.equal(after.cursor,before.cursor+delta);assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Paint "+label)
  evidence.checks.push({action:label,revision:after.revision,owner:after.history[Math.min(before.cursor,after.cursor)].element})
  return after
}
async function hitPoint(){
  await inspect(option,"Hit Area")
  // Stock Source hit testing has no Insets overlay. Probe the centre of the actual selected caption.
  const bounds=await page.locator(`.design-selection[data-owner="${option}"]`).boundingBox()
  assert.ok(bounds && bounds.width>0 && bounds.height>0)
  const surface=await canvas().boundingBox()
  return {x:(bounds.x+bounds.width/2-surface.x)/surface.width,y:(bounds.y+bounds.height/2-surface.y)/surface.height}
}
async function pick(point){
  await row(main).click()
  const surface=await canvas().boundingBox()
  await page.mouse.click(surface.x+point.x*surface.width,surface.y+point.y*surface.height)
  return page.locator('[data-instance-id][aria-selected=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId))
}
async function type(label,value){await input(label).fill(value);await input(label).press("Enter")}
try{
  await open()
  await until(async()=>await designRaster(page)===stock,"Verified stock canvas").catch(async error=>{
    evidence.observedStockRaster=await capture("00-observed-stock-main-menu")
    throw error
  })
  const baseline=await lease.store(),untouched=await lease.journal()
  assert.equal(await capture("01-stock-main-menu"),stock)
  const owners=await inspectMainMenuOwners(page);assert.equal(owners.length,17)
  await stockRows()
  evidence.step="Measure untouched row layout boxes at both preview aspects"
  await stockRowFrames()
  assert.deepEqual(await lease.journal(),untouched)
  evidence.checks.push({id:"main-menu-owners",action:"Verified stock pixels and all 17 source identities",owners})
  evidence.step="Probe the original Options caption"
  const former=await hitPoint();assert.deepEqual(await pick(former),[option])
  await inspect(option,"Location")
  const placement=panel().getByRole("combobox",{name:"Placement",exact:true})
  await placement.click()
  await edit("Use Explicit placement",()=>page.getByRole("option",{name:"Explicit",exact:true}).click())
  const savedPlacement=await lease.journal(),originalPixels=await designRaster(page)
  await input("Y").fill("-");await input("Y").press("Tab");assert.equal(await input("Y").getAttribute("aria-invalid"),"true")
  assert.deepEqual(await lease.journal(),savedPlacement)
  await input("Y").press("Escape");assert.equal(await designRaster(page),originalPixels)
  await input("Y").fill("320.25")
  const trial=await until(async()=>{const hash=await designRaster(page);return hash!==originalPixels && hash},"Preview moved Options")
  assert.deepEqual(await lease.journal(),savedPlacement)
  await edit("Commit moved Options",()=>input("Y").press("Enter"))
  assert.equal(await designRaster(page),trial)
  const moved=await hitPoint()
  assert.ok(!(await pick(former)).includes(option));assert.deepEqual(await pick(moved),[option])
  await inspect(option,"Typography")
  const size=input("Font Size")
  const oldSize=await size.inputValue(),nextSize=Number(oldSize.replaceAll(",",""))+6
  const sized=await edit("Restyle the moved Options caption",()=>type("Font Size",String(nextSize)))
  assert.equal(sized.overrides[option]["text.size"],nextSize)
  await inspect(logo,"Opacity")
  const changed=await edit("Dim independent source artwork",()=>type("Opacity","65"))
  assert.equal(changed.overrides[logo]["surface.opacity"],.65)
  const mixed=await capture("02-edited-main-menu")
  assert.notEqual(mixed,trial)
  await edit("Undo artwork opacity",()=>button(page,"Undo").click(),-1)
  assert.notEqual(await designRaster(page),mixed)
  await edit("Redo artwork opacity",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),mixed)
  const saved=await lease.journal();await editor.close();await open()
  assert.deepEqual(await lease.journal(),saved);assert.equal(await capture("03-reopened-main-menu"),mixed)
  const editedCheckpoint=await checkpoint("edited")
  assert.ok(!(await pick(former)).includes(option));assert.deepEqual(await pick(moved),[option])
  await row(option).click({button:"right"});await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).click()
  const tabs=page.getByRole("tablist",{name:"Open documents"})
  await tabs.locator('[data-screen-id="MENUPAGE_OPTIONS"][aria-selected=true]').waitFor()
  await tabs.locator('[data-screen-id="'+main+'"]').click()
  assert.deepEqual(await lease.journal(),saved);assert.equal(await designRaster(page),mixed)
  await inspect(logo,"Opacity")
  await edit("Restore stock Logo opacity",()=>button(panel(),"Reset Opacity to Original").click())
  await inspect(option,"Typography")
  await edit("Restore original Options font size",()=>button(panel(),"Reset Font Size to Original").click())
  await inspect(option,"Location")
  await edit("Restore original Options Y",()=>button(panel(),"Reset Location Y to Original").click())
  const restored=await edit("Restore Automatic placement",()=>button(panel(),"Reset Placement to Original").click())
  assert.deepEqual(restored.overrides,baseline.overrides)
  await until(async()=>await designRaster(page)===stock,"Stock raster after both restored owners")
  assert.deepEqual(await pick(former),[option]);assert.ok(!(await pick(moved)).includes(option))
  const finalBytes=await lease.journal();await editor.close();await open();assert.deepEqual(await lease.journal(),finalBytes)
  await until(async()=>await designRaster(page)===stock,"Restored stock after reopening")
  assert.equal(await capture("04-restored-main-menu"),stock)
  evidence.authored={screen:main,edited:editedCheckpoint,restored:await checkpoint("restored"),
    assets:createHash("sha256").update("[]").digest("hex")}
  evidence.checks.push({action:"Saved, reopened, navigated and restored the same multi-owner revision",editedSHA:mixed,stockSHA:stock,former,moved})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"screen-journey-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
