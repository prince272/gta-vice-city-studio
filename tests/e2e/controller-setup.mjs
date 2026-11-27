import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const controller="MENUPAGE_CONTROLLER_PC",keyboard="MENUPAGE_KEYBOARD_CONTROLS",mouse="MENUPAGE_MOUSE_CONTROLS"
const method=controller+"/entry/0"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=id=>page.locator('canvas[data-standard-screen="'+id+'"][data-drawn=true]')
const inspector=()=>page.getByRole("region",{name:"Selected properties"})
async function open(id){
  await tree(id).press("Enter")
  await canvas(id).waitFor()
  if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
}
async function connect(){
  page=await editor.launch(path.join(folder,"controller-profile"))
  await lease.connect(page)
  await open(controller)
  await tree(method).press("Enter")
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
}
async function readValue(text){
  await until(async()=>await inspector().locator('[data-property-id="value.current"] dd').innerText()===text,text+" is the sampled control method")
}
async function interact(){
  await button(page,"View Options").press("Enter")
  const control=page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true})
  if(await control.getAttribute("aria-checked")==="true")await page.keyboard.press("Escape")
  else await control.press("Enter")
}
try{
  evidence.step="Read and change the isolated control method"
  await connect()
  const baseline=await lease.journal()
  await readValue("Standard Controls")
  const standard=await designRaster(page)
  await interact()
  await canvas(controller).press("ArrowRight")
  await readValue("Classic Controls")
  const classic=await until(async()=>{const frame=await designRaster(page);return frame!==standard && frame},"Classic wording painted")
  evidence.checks.push({method,standard,classic})

  evidence.step="Follow the Keyboard Controls route and inspect Mouse Steering"
  await canvas(controller).press("ArrowDown")
  await canvas(controller).press("Enter")
  await canvas(keyboard).waitFor()
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  assert.equal(await page.getByRole("menuitemradio",{name:"Classic",exact:true}).getAttribute("aria-checked"),"true")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await open(mouse)
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Mouse Settings Sample",exact:true}).press("ArrowRight")
  assert.equal(await page.getByRole("menuitemcheckbox",{name:"Mouse Controlled Steering",exact:true}).isDisabled(),true)
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")

  evidence.step="Restore controller defaults through the source row"
  await open(controller)
  await tree(controller+"/entry/3").press("Enter")
  await interact()
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Selection Highlight",exact:true}).press("ArrowRight")
  await page.getByRole("menuitem",{name:"Focused Entry",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Restore Defaults",exact:true}).press("Enter")
  await until(async()=>await canvas(controller).getAttribute("data-focused-row")===controller+"/entry/3","Restore Defaults receives input")
  await canvas(controller).press("Enter")
  await tree(method).press("Enter")
  await readValue("Standard Controls")
  assert.deepEqual(await lease.journal(),baseline)
  evidence.checks.push({keyboardMethod:"Classic",classicMouseSteeringDisabled:true,sampleWrites:0})

  evidence.step="Assign a compatible provider, reopen and reset"
  const actions=()=>page.getByRole("region",{name:"Selected actions"})
  await page.getByRole("tab",{name:"Actions",exact:true}).press("Enter")
  await actions().getByRole("combobox",{name:"Setting",exact:true}).click()
  assert.equal(await page.getByRole("option").and(page.locator('[title="setting.mouseSensitivity"]')).count(),0)
  await page.getByRole("option").and(page.locator('[title="setting.radarMode"]')).click()
  const assigned=await until(async()=>{const store=await lease.store();return store.overrides[method]?.["behavior.setting"]==="setting.radarMode" && store},"Assigned radar mode")
  assert.equal(assigned.revision,JSON.parse(baseline).revision+1)
  await editor.close()
  await connect()
  assert.equal(await inspector().locator('[data-property-id="behavior.setting"] dd').innerText(),"setting.radarMode")
  await page.getByRole("tab",{name:"Actions",exact:true}).press("Enter")
  await button(actions(),"Reset Setting to Original").click()
  await until(async()=>!(await lease.store()).overrides[method]?.["behavior.setting"],"Reset to original")
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
  await readValue("Standard Controls")
  evidence.checks.push({assignedRevision:assigned.revision,resetRevision:(await lease.store()).revision})
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  process.exitCode=1
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(folder,"controller-setup-failure.png")})
  }
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
