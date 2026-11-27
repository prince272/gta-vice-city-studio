import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const lease=privateAuthoringLease(output,"main-menu-placement"),editor=stoppedEditor(evidence)
const options="MENUPAGE_OPTIONS",controller="MENUPAGE_CONTROLLER_PC",audio="MENUPAGE_SOUND_SETTINGS"
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=id=>page.locator('canvas[data-standard-screen="'+id+'"][data-drawn=true]')
async function settled(screen,id){
  const surface=canvas(screen)
  await until(async()=>await surface.getAttribute("data-focused-row")===id && await surface.getAttribute("data-highlight-phase")==="255","Settled "+id)
  return designRaster(page)
}
try{
  page=await editor.launch(path.join(folder,"ordinary-focus"))
  await lease.connect(page)
  const journal=await lease.journal()
  await row(options).press("Enter")
  await canvas(options).waitFor()
  if(await row(options).getAttribute("aria-expanded")==="false")await row(options).locator(".disclosure").press("Enter")
  await row(options+"/highlight").press("Enter")
  const first=await settled(options,options+"/entry/0")
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}).press("Enter")
  await canvas(options).press("ArrowDown")
  const second=await settled(options,options+"/entry/1")
  assert.notEqual(first,second)
  assert.equal(await row(options+"/highlight").getAttribute("aria-selected"),"true")
  const focusProperty=page.locator('[data-property-id="sp.highlight.binding"] dd')
  assert.equal(await focusProperty.innerText(),await row(options+"/entry/1").getAttribute("aria-label"))
  await canvas(options).press("Enter")
  await canvas(audio).waitFor()
  await canvas(audio).press("Escape")
  await canvas(options).waitFor()
  await settled(options,options+"/entry/1")
  const rect=await canvas(options).boundingBox()
  // The source compares Y only; the far left of this band is outside the caption.
  await page.mouse.click(rect.x+rect.width*0.2,rect.y+rect.height*138/448)
  await canvas(controller).waitFor()
  await canvas(controller).press("Escape")
  await canvas(options).waitFor()
  assert.deepEqual(await lease.journal(),journal)
  evidence.checks.push({first,second,selected:options+"/highlight",routes:[audio,options,controller,options]})
  const owner=options+"/entry/0",graphics="MENUPAGE_GRAPHICS_SETTINGS"
  await row(owner).click()
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const actions=page.getByRole("region",{name:"Selected actions"})
  await actions.getByRole("combobox",{name:"Target Screen",exact:true}).click()
  assert.equal(await page.getByRole("option",{name:"Audio Setup",exact:true}).count(),0)
  await page.getByRole("option",{name:"Graphics Setup",exact:true}).click()
  await until(async()=>(await lease.store()).overrides[owner]?.["behavior.target"]===graphics,"Rebind the source Controller Setup row")
  await canvas(options).press("Enter")
  await canvas(graphics).waitFor()
  await canvas(graphics).press("Escape")
  await settled(options,owner)
  await row(owner).click()
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  await button(actions,"Reset Action to Original").click()
  await until(async()=>!Object.hasOwn((await lease.store()).overrides[owner]??{},"behavior.target"),"Restore compiled destination")
  evidence.checks.push({owner,assigned:graphics,returnedTo:owner,restored:controller})
  evidence.outcome="Passed"
}catch(error){
  process.exitCode=1;evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(folder,"ordinary-menu-focus-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
