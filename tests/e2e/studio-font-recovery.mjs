import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button, elementOption, chooseZoom, designRaster, editorFailure, privateAuthoringLease, root, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence), lease=privateAuthoringLease(output,"studio-font-recovery")
const menu="MENUPAGE_START_MENU", heading=menu+"/heading", start=menu+"/entry/0", options=menu+"/entry/1"
const zone="HUD/zone-name", vehicle="HUD/vehicle-name", standard="MENUPAGE_OPTIONS"
const defaults=[
  {label:"Pricedown Black",file:"pricedown/Pricedown-Black.ttf"},
  {label:"Pricedown Semi Bold",roleLabel:"Pricedown SemiBold",file:"pricedown/Pricedown-SemiBold.ttf"},
  {label:"Kaushan Script Regular",file:"kaushan-script/KaushanScript-Regular.ttf"},
]
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")
let page, studio, linked
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const field=()=>panel().locator('[data-property-id="text.face"]')
const picker=()=>field().getByRole("combobox",{name:"Font Family",exact:true})
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const tab=name=>page.getByRole("tab",{name,exact:true})
const choice=label=>page.getByRole("option",{name:label,exact:true})
const guidance=label=>label+" is unavailable. Restore the Studio font file and reconnect, or choose another face."

async function copyStudio(){
  // Copy only the stopped editor and its read-only dependencies. Every fault
  // below modifies an ordinary file unique to this run's application folder.
  studio=await fs.mkdtemp(path.join(run,"private-studio-"))
  for(const name of ["package.json","src/core","src/services","src/studio/main","src/studio/preload",
    "src/studio/runtime-host/server.cjs","resources","out/studio-build/renderer",
    "out/game-builds/wasm-release/src/studio-design.wasm"]){
    await fs.cp(path.join(root,name),path.join(studio,name),{recursive:true})
  }
  for(const file of await fs.readdir(path.join(root,"tools"))){
    if(file.endsWith(".py"))await fs.cp(path.join(root,"tools",file),path.join(studio,"tools",file))
  }
  for(const item of defaults){
    item.path=path.join(studio,"resources/fonts",item.file)
    item.id=`font:${digest(await fs.readFile(item.path))}:0`
  }
}

async function screen(id){
  await tab("Elements").click()
  await tree(id).click()
  await page.getByRole("tab",{name:id===menu?"Main Menu":id==="HUD"?"HUD":"Options",exact:true}).waitFor()
  await canvas().waitFor()
  await chooseZoom(page,50)
  if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
}
async function select(id){
  await tree(id).click()
  await panel().getByLabel("Search Properties").fill("Font Family")
  await until(()=>picker().isEnabled(),"loaded font catalogue for "+id)
}
async function assign(id,label){
  await select(id)
  const before=await lease.store()
  await picker().click()
  await picker().fill(label)
  await choice(label).click()
  const next=await until(async()=>{
    const store=await lease.store()
    return store.revision===before.revision+1 && store
  },"one font assignment")
  assert.equal(next.cursor,before.cursor+1)
  await until(async()=>await picker().inputValue()===label,"committed picker value "+label)
  evidence.checks.push({id,label,face:next.overrides[id]["text.face"],revision:next.revision})
}
async function selectedState(){
  await panel().getByLabel("Search Properties").fill("Appearance States")
  await panel().getByRole("combobox",{name:"State",exact:true}).click()
  await choice("Selected").click()
  const font=button(panel(),"Selected Font")
  if(await font.getAttribute("aria-expanded")==="false")await font.press("Enter")
  return panel().locator('[data-property-id="state.selected.text.face"]')
}
async function preview(state){
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:state,exact:true}).click()
}
async function linkedCaption(){
  const stateField=await selectedState()
  const statePicker=stateField.getByRole("combobox",{name:"Selected Font Family",exact:true})
  await statePicker.click()
  await statePicker.fill(defaults[2].label)
  await choice(defaults[2].label).click()
  await until(async()=>(await lease.store()).overrides[options]["state.selected.text.face"]===defaults[2].id,"save selected Bank face")
  await tree(options).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill("Recovery Caption")
  await button(page,"Create Shared Design").click()
  const design=await until(async()=>Object.entries((await lease.store()).sharedDesigns??{})
    .find(([,item])=>item.name==="Recovery Caption")?.[0],"saved caption design")
  await button(page,"Return to Properties").click()
  await button(page,"Add Element").click()
  await elementOption(page,"Add linked Recovery Caption").click()
  const id=await until(async()=>Object.entries((await lease.store()).overrides)
    .find(([,values])=>values["core.shared"]===design)?.[0],"linked caption")
  evidence.checks.push({step:"Linked authored Button with inherited base and state faces",id,design})
  return id
}
async function stateSample(owner,missing){
  await select(owner)
  await preview("Selected")
  const stateField=await selectedState()
  const label=stateField.getByRole("combobox",{name:"Selected Font Family",exact:true})
  await until(async()=>await label.inputValue()===(missing?"Unavailable font":defaults[2].label),"selected state face")
  if(missing)await assertFieldValidation(label, "The assigned face is unavailable. Restore the Studio font file and reconnect, or choose another face.")
  const state={sample:missing?null:await sample(stateField,defaults[2].id),bounds:await bounds(owner),raster:await designRaster(page)}
  await preview("Normal")
  return state
}
async function sample(scope,id){
  const property=await scope.getAttribute("data-property-id")
  let specimen=scope
  if(property){
    const edit=button(panel(),property==="text.face"?"Edit Font":"Edit Selected Font")
    await edit.press("Enter")
    specimen=page.getByRole("dialog")
  }
  const result=await until(async()=>specimen.locator(`canvas[data-font-sample="${id}"]`).evaluate(node=>{
    const ink=node.getContext("2d").getImageData(0,0,node.width,node.height).data
    return ink.some((v,i)=>i%4===3 && v) && node.toDataURL()
  }),"painted sample "+id)
  if(property)await page.keyboard.press("Escape")
  return digest(result)
}
async function asset(item,missing){
  await tab("Assets").click()
  const assets=page.getByRole("region",{name:"Font assets"})
  await page.getByRole("textbox",{name:"Search Assets",exact:true}).fill(item.label)
  if(missing){
    await assets.getByText("No matching fonts",{exact:true}).waitFor()
    assert.equal(await assets.locator(`[data-font-sample="${item.id}"]`).count(),0)
    return
  }
  await button(assets,item.label).click()
  return sample(page.getByRole("region",{name:"Selected font"}),item.id)
}
async function reconnect(){
  const previous=editor.connectionId()
  await button(page,"File").click()
  await page.getByRole("menuitem",{name:"Disconnect Game",exact:true}).click()
  await button(page,"Not Connected").waitFor()
  await button(page,"File").click()
  await page.getByRole("menuitem",{name:"Connect Game",exact:true}).click()
  await lease.connect(page)
  assert.notEqual(editor.connectionId(),previous)
  await assert.rejects(page.evaluate(session=>window.studio.fontFaces(session),previous),/Reconnect the installation/)
  await assert.rejects(page.evaluate(session=>window.studio.design(session),previous),/Reconnect the installation/)
  evidence.checks.push({step:"Same-window reconnect",previous,current:editor.connectionId()})
}
async function bounds(id){
  return page.locator(`.design-selection[data-owner="${id}"]`).evaluateAll(nodes=>
    nodes.map(node=>[parseFloat(node.style.width),parseFloat(node.style.height)]))
}
async function ink(area){
  return canvas().evaluate((node,area)=>{
    const width=node.width,height=node.height
    const data=node.getContext("2d").getImageData(0,0,width,height).data
    const [r,g,b]=area==="zone"?[45,155,90]:area==="vehicle"?[97,194,247]:[255,150,225]
    let count=0,left=width,right=-1,top=height,bottom=-1
    for(let i=0;i<data.length;i+=4){
      if(data[i]!==r || data[i+1]!==g || data[i+2]!==b || data[i+3]!==255)continue
      const x=i/4%width,y=Math.floor(i/4/width)
      if(area==="heading" && (x<width/2 || y>height*0.25))continue
      count++
      left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom)
    }
    return {count,left,top,right,bottom}
  },area)
}
async function observeOwner(owner,item,missing,explicit=false){
  evidence.step=(missing?"Missing ":"Available ")+item.label+" on "+owner
  await select(owner)
  const text=missing?(explicit?"Unavailable font":(item.roleLabel??item.label)+" unavailable (Default)"):item.label
  await until(async()=>await picker().inputValue()===text,owner+" picker label "+text)
  const sampleHash=missing?undefined:await sample(field(),item.id)
  if(missing){
    const diagnostic=explicit?"The assigned face is unavailable. Restore the Studio font file and reconnect, or choose another face.":guidance(item.roleLabel??item.label)
    await field().getByText(diagnostic,{exact:true}).waitFor()
    await tab("Diagnostics").click()
    await page.getByRole("tabpanel",{name:"Diagnostics",exact:true}).getByText(diagnostic,{exact:true}).waitFor()
    assert.equal(await field().locator("canvas").count(),0)
    await picker().click()
    await picker().fill(item.label)
    assert.equal(await choice(item.label).count(),0)
    await picker().press("Escape")
  }
  const assetHash=await asset(item,missing)
  assert.equal(assetHash,sampleHash)
  await tab("Elements").click()
  return {sampleHash,bounds:await bounds(owner)}
}
async function snapshot(missing){
  const [black,semibold,bank]=defaults
  // Read through the same public catalogue as the two visible font browsers.
  const catalogue=await page.evaluate(session=>window.studio.fontFaces(session),editor.connectionId())
  for(const item of defaults)assert.equal(catalogue.some(face=>face.id===item.id),!missing)
  await screen(menu)
  const title=await observeOwner(heading,black,missing)
  const titleInk=await ink("heading")
  const row=await observeOwner(start,black,missing)
  const assigned=await observeOwner(options,semibold,missing,true)
  const glyphs=Number(await canvas().getAttribute("data-glyphs"))
  assert.equal(glyphs===0,missing)
  assert.equal(titleInk.count===0,missing)
  const main=await designRaster(page)
  const localState=await stateSample(options,missing)
  const inherited=await observeOwner(linked,semibold,missing,true)
  const sharedState=await stateSample(linked,missing)
  await screen(standard)
  await tree(standard+"/entry/0").click()
  if(missing){
    await tab("Diagnostics").click()
    await page.getByRole("tabpanel",{name:"Diagnostics",exact:true}).getByText(guidance(black.label),{exact:true}).waitFor()
  }
  const optionsRaster=await designRaster(page)
  await screen("HUD")
  const hud=await observeOwner(zone,bank,missing)
  const zoneInk=await ink("zone"),vehicleInk=await ink("vehicle")
  assert.equal(zoneInk.count===0,missing)
  assert.ok(vehicleInk.count>30,"independently assigned HUD caption still draws")
  const hudRaster=await designRaster(page)
  await screen(menu)
  return {title,row,assigned,localState,inherited,sharedState,hud,titleInk,glyphs,zoneInk,vehicleInk,main,optionsRaster,hudRaster}
}

try{
  assert.equal(process.platform,"win32")
  await copyStudio()
  page=await editor.launch(path.join(run,"font-recovery-profile"),studio)
  await lease.connect(page)
  await screen(menu)
  await assign(options,defaults[1].label)
  linked=await linkedCaption()
  await screen("HUD")
  await assign(vehicle,"Pricedown Regular")
  await screen(menu)
  const saved=await lease.journal()
  assert.equal(JSON.parse(saved).overrides[options]["text.face"],defaults[1].id)
  evidence.step="Measure role defaults and assigned face"
  const initial=await snapshot(false)
  evidence.checks.push({step:"Exact available face baselines",initial})
  for(const item of defaults)await fs.rename(item.path,item.path+".missing")
  evidence.step="Reconnect with missing bundled faces"
  await reconnect()
  const missing=await snapshot(true)
  for(const owner of ["title","row","assigned","hud","localState","inherited","sharedState"]){
    assert.ok(missing[owner].bounds.every(([w,h])=>w===0 && h===0),owner+" missing metrics")
    assert.ok(initial[owner].bounds.some(([w,h])=>w>0 && h>0),owner+" available metrics")
  }
  await assert.rejects(page.evaluate(request=>window.studio.edit(request),{
    identity:editor.connectionId(),revision:JSON.parse(saved).revision,command:"set",element:options,field:"text.face",value:defaults[1].id,
  }),/This font face is unavailable/)
  for(const key of ["main","optionsRaster","hudRaster"])assert.notEqual(missing[key],initial[key],key)
  assert.deepEqual(missing.vehicleInk,initial.vehicleInk)
  assert.deepEqual(await lease.journal(),saved)
  evidence.checks.push({step:"Missing faces",missing})
  for(const item of defaults)await fs.rename(item.path+".missing",item.path)
  const fontDir=path.join(studio,"resources/fonts")
  await fs.rename(fontDir,fontDir+".unavailable")
  evidence.step="Reconnect with empty Studio font catalogue"
  await reconnect()
  await tab("Assets").click()
  const fonts=page.getByRole("region",{name:"Font assets"})
  await fonts.getByRole("status").filter({hasText:"No Studio fonts are available. Restore the bundled font files and reconnect."}).waitFor()
  const assignedFace=JSON.parse(saved).overrides[options]["text.face"]
  const unavailable=button(fonts,"Unavailable font · "+assignedFace)
  await unavailable.press("Enter")
  const detail=page.getByRole("region",{name:"Selected font"})
  await detail.getByText(assignedFace,{exact:true}).waitFor()
  await button(detail,"Find Uses").press("Enter")
  await detail.getByRole("list",{name:"Font uses"}).getByText(options,{exact:true}).first().waitFor()
  assert.deepEqual(await lease.journal(),saved)
  assert.deepEqual(await page.evaluate(session=>window.studio.fontFaces(session),editor.connectionId()),[])
  await tab("Elements").click()
  await select(options)
  await assertFieldValidation(picker(), "The assigned face is unavailable. Restore the Studio font file and reconnect, or choose another face.")
  assert.equal(Number(await canvas().getAttribute("data-glyphs")),0)
  assert.deepEqual(await lease.journal(),saved)
  evidence.checks.push({step:evidence.step,face:JSON.parse(saved).overrides[options]["text.face"]})
  await fs.rename(fontDir+".unavailable",fontDir)
  evidence.step="Reconnect with restored bundled faces"
  await reconnect()
  const restored=await snapshot(false)
  assert.deepEqual(restored,initial)
  assert.deepEqual(await lease.journal(),saved)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.checks.push({step:"Restored role defaults, assignments and inherited state faces",restored,protectedJournal:digest(saved)})
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  console.error(error)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}
  catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2))
  if(studio && path.dirname(await fs.realpath(studio))===await fs.realpath(run))
    await fs.rm(studio,{recursive:true})
}
