import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const screen="MENUPAGE_MOUSE_CONTROLS",row=screen+"/entry/0",owner=row+"/bars"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const props=()=>page.getByRole("region",{name:"Selected properties"})
async function open(){
  page=await editor.launch(path.join(folder,"mouse-profile"))
  await lease.connect(page)
  await tree(screen).press("Enter")
  for(const id of [screen,row]){
    if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
  }
  await tree(owner).press("Enter")
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
  await props().getByLabel("Search Properties").fill("")
  for(const section of ["Geometry","Image Resource"]){
    const heading=button(props(),section)
    if(await heading.getAttribute("aria-expanded")==="false")await heading.press("Enter")
  }
  await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
}
async function sampleMenu(){
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Mouse Settings Sample",exact:true}).press("ArrowRight")
}
async function closeMenu(){
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
}
try{
  evidence.step="Open the connected Mouse Settings screen and its first slider"
  await open()
  const store=await lease.store(),stock=await designRaster(page)
  evidence.step="Inspect the grouped segment heights and bar shadow"
  const journal=await lease.journal()
  const heights=button(props(),"Height Range"),shadow=button(props(),"Bar Shadow")
  const firstHeight=props().getByLabel("First Height",{exact:true}),lastHeight=props().getByLabel("Last Height",{exact:true})
  const shadowOffset=props().getByLabel("Shadow Offset",{exact:true})
  const shadowColour=props().locator('[data-property-id="sp.bars.shadow"]')
  const search=props().getByLabel("Search Properties")
  const geometry=button(props(),"Geometry")
  if(await geometry.getAttribute("aria-expanded")==="false")await geometry.press("Enter")
  assert.equal(await heights.count(),0)
  assert.equal(await firstHeight.inputValue(),"8")
  assert.equal(await lastHeight.inputValue(),"25")
  await search.fill("Height Range")
  await firstHeight.waitFor();await lastHeight.waitFor()
  await search.fill("Last Height")
  await lastHeight.waitFor()
  assert.equal(await firstHeight.isVisible(),false)
  await search.fill("Bar Shadow")
  await shadowOffset.waitFor()
  await shadowColour.waitFor()
  assert.equal(await shadow.getAttribute("aria-expanded"),"true")
  await search.fill("")
  assert.deepEqual(await lease.journal(),journal)
  evidence.checks.push({action:"Segment heights stay direct and Bar Shadow preserves its separate controls",owner,
    fields:["sp.bars.smallHeight","sp.bars.bigHeight","sp.bars.shadowOffset","sp.bars.shadow"],journalUnchanged:true})
  async function set(label,value){
    const input=props().getByLabel(label,{exact:true})
    await input.fill(String(value))
    await input.press("Enter")
    return input
  }
  await set("Segment Count",8)
  const resized=await until(async()=>{const frame=await designRaster(page);return frame!==stock && frame},"Eight segments are repainted")
  const published=await until(async()=>{
    const state=await lease.store()
    return state.overrides[owner]?.["sp.bars.count"]===8 && state
  },"The eight-segment edit is published")
  assert.equal(published.overrides[owner]["sp.bars.count"],8)
  const invalid=await set("Individual Width",13)
  assert.equal(await invalid.getAttribute("aria-invalid"),"true")
  await invalid.press("Escape")
  assert.equal((await lease.store()).revision,store.revision+1)
  await editor.close()
  await open()
  await until(async()=>await designRaster(page)===resized,"Reopen the same eight-segment revision")
  await button(props(),"Reset Segment Count to Original").click()
  await until(async()=>await designRaster(page)===stock,"Restore the compiled segments")
  evidence.step="Change the meter's orientation, direction, pitch, drawing mode and source artwork"
  async function choose(label,option){
    await props().getByRole("combobox",{name:label,exact:true}).click()
    await page.getByRole("option",{name:option,exact:true}).click()
  }
  async function editedFrame(label,field,value,previous,change){
    await change()
    await until(async()=>(await lease.store()).overrides[owner]?.[field]===value,"Publish "+label)
    const frame=await until(async()=>{const next=await designRaster(page);return next!==previous && next},"Paint "+label)
    evidence.checks.push({owner,field,value,frame})
    return frame
  }
  let frame=await editedFrame("vertical orientation","meter.orientation",1,stock,()=>choose("Orientation","Vertical"))
  frame=await editedFrame("reverse fill","meter.direction",1,frame,()=>choose("Fill Direction","Reverse"))
  frame=await editedFrame("segment spacing","meter.gap",1.75,frame,()=>set("Segment Gap",1.75))
  frame=await editedFrame("continuous track","meter.presentation",1,frame,()=>choose("Slider Appearance","Continuous"))
  assert.equal(await props().getByLabel("Segment Count",{exact:true}).count(),0)
  assert.equal(await heights.isVisible(),false)
  assert.equal(await firstHeight.isVisible(),false)
  assert.equal(await lastHeight.isVisible(),true)
  for(const [label,field,resource,option] of [
    ["Track Image","meter.trackImage","FRONTEN1/background","Background"],
    ["Fill Image","meter.fillImage","FRONTEN1/vc_logo","Vice City Logo"],
    ["Thumb Image","meter.thumbImage","FRONTEN1/mouse","Mouse"]
  ])frame=await editedFrame(label,field,resource,frame,()=>choose(label,option))
  await editor.close()
  await open()
  await until(async()=>await designRaster(page)===frame,"Reopen the exact authored meter")
  for(const label of ["Thumb Image","Fill Image","Track Image","Slider Appearance","Segment Gap","Fill Direction","Orientation"]){
    await button(props(),"Reset "+label+" to Original").click()
  }
  await until(async()=>await designRaster(page)===stock,"Restore source meter orientation, direction, geometry and artwork")
  evidence.step="Assign the Display brightness provider to the Mouse slider without changing player preferences"
  await tree(row).press("Enter")
  const actionsTab=()=>page.getByRole("tab",{name:"Actions",exact:true}).press("Enter")
  const propertiesTab=()=>page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
  const actions=()=>page.getByRole("region",{name:"Selected actions"})
  await actionsTab()
  await actions().getByRole("combobox",{name:"Setting",exact:true}).click()
  assert.equal(await page.getByRole("option").and(page.locator('[title="setting.hudVisible"]')).count(),0)
  await page.getByRole("option").and(page.locator('[title="setting.brightness"]')).click()
  const assigned=await until(async()=>(await lease.store()).overrides[row]?.["behavior.setting"]==="setting.brightness" && await lease.store(),
    "Persist the registered scalar setting")
  await propertiesTab()
  const value=()=>props().locator('[data-property-id="sp.bars.progress"] dd').innerText()
  await until(async()=>await value()==="66.67%","Read Display brightness through Mouse Settings")
  await button(props(),"Next Sample Value").click()
  await until(async()=>await value()==="72.92%","Step the selected brightness provider by its own increment")
  assert.equal((await lease.store()).revision,assigned.revision)
  await editor.close()
  await open()
  await until(async()=>await value()==="66.67%","Reopen the assignment with a fresh isolated sample")
  await tree(row).press("Enter")
  await actionsTab()
  await button(actions(),"Reset Setting to Original").click()
  await until(async()=>!(await lease.store()).overrides[row]?.["behavior.setting"],"Restore the source sensitivity setting")
  await tree(owner).press("Enter")
  await propertiesTab()
  await until(async()=>await value()==="50%","Restore the original off-grid mouse sample")
  evidence.checks.push({owner:row,field:"behavior.setting",provider:"setting.brightness",revision:assigned.revision,
    sampledPercent:[66.67,72.92],restored:"setting.mouseSensitivity"})
  const restored=await lease.journal()
  evidence.checks.push({owner,stock,resized,originalSegments:16,editedSegments:8})
  evidence.step="Sample sensitivity, toggle polarity and Classic steering without changing the project"
  await sampleMenu()
  await page.getByRole("menuitem",{name:"Increase Sensitivity",exact:true}).click()
  await closeMenu()
  await until(async()=>await props().locator('[data-property-id="sp.bars.progress"] dd').innerText()==="56.67%","One native increment from the off-grid default")
  await sampleMenu()
  const inverted=page.getByRole("menuitemcheckbox",{name:"Invert Mouse Vertically",exact:true})
  const pad=page.getByRole("menuitemcheckbox",{name:"Invert Look in 1st Person",exact:true})
  const steering=page.getByRole("menuitemcheckbox",{name:"Mouse Controlled Steering",exact:true})
  for(const control of [inverted,pad,steering]){
    assert.equal(await control.getAttribute("aria-checked"),"false")
    await control.click()
    assert.equal(await control.getAttribute("aria-checked"),"true")
  }
  await page.getByRole("menuitemcheckbox",{name:"Classic Controls",exact:true}).click()
  assert.equal(await steering.isDisabled(),true)
  await page.getByRole("menuitem",{name:"Sample Controller Defaults",exact:true}).click()
  await sampleMenu()
  assert.equal(await inverted.getAttribute("aria-checked"),"false")
  assert.equal(await steering.getAttribute("aria-checked"),"false")
  assert.equal(await steering.isEnabled(),true)
  assert.equal(await pad.getAttribute("aria-checked"),"true")
  await closeMenu()
  assert.deepEqual(await lease.journal(),restored)
  evidence.checks.push({normalizedPercent:56.67,classicGuard:true,controllerResetRetainsPad:true})
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  process.exitCode=1
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(folder,"mouse-settings-failure.png")})
  }
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
