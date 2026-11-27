import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output),screen="MENUPAGE_GRAPHICS_SETTINGS"
const profile=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/graphics-settings.json",import.meta.url)))
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const inspector=()=>page.getByRole("region",{name:"Selected properties"})
const canvas=()=>page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]')
const owner=slot=>screen+"/entry/"+slot
const row=slot=>tree(owner(slot)).press("Enter")
const read=field=>inspector().locator('[data-property-id="'+field+'"] dd').innerText()
const value=async(field,expected)=>until(async()=>(await read(field)).toUpperCase()===expected,field+" = "+expected)
const adjust=label=>button(inspector(),label).click()
async function connect(){
  page=await editor.launch(path.join(folder,"graphics-profile"))
  await lease.connect(page)
  await tree(screen).press("Enter")
  await canvas().waitFor()
  if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
}
async function capability(role,label){
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Graphics Setup Sample",exact:true}).press("ArrowRight")
  await page.getByRole(role,{name:label,exact:true}).press("Enter")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
}
try{
  evidence.step="Open the compiled Graphics Setup rows and inspect all ten setting bindings"
  await connect()
  const baseline=await lease.journal()
  for(const [slot,record] of profile.rows.entries()){
    assert.equal(await tree(owner(slot)).count(),1)
    if(!record.id)continue
    await row(slot)
    assert.equal(await read("behavior.setting"),record.id)
  }
  await row(0)
  const initial=await read("value.applied"),resting=await designRaster(page)
  await value("value.current",initial)
  await adjust("Next Sample Value")
  const pending=await until(async()=>{const s=await read("value.current");return s!==initial && s},"Mode staged")
  await value("value.applied",initial)
  const staged=await until(async()=>{const frame=await designRaster(page);return frame!==resting && frame},"Staged resolution rendered")
  await row(1)
  await row(0)
  await value("value.current",initial)
  await adjust("Next Sample Value")
  await adjust("Apply Sample")
  await value("value.applied",pending)
  evidence.checks.push({setting:"setting.resolution",initial,pending,resting,staged})

  evidence.step="Stage a device-limited sample and disable pre-load controls"
  await row(5)
  await value("choice.options","OFF")
  await capability("menuitemradio","8 Samples")
  await value("choice.options","OFF · 2X · 4X · 8X")
  await adjust("Previous Sample Value")
  await value("value.current","8X")
  await value("value.applied","OFF")
  await adjust("Apply Sample")
  await value("value.applied","8X")
  await capability("menuitemcheckbox","Game Loaded")
  assert.equal(await button(inspector(),"Next Sample Value").isDisabled(),true)
  await row(2)
  assert.equal(await button(inspector(),"Next Sample Value").isDisabled(),true)
  await row(6)
  await adjust("Next Sample Value")
  await value("value.current","MEDIUM")
  await value("value.applied","LOW")
  await adjust("Apply Sample")
  await value("value.applied","MEDIUM")

  evidence.step="Apply the source Graphics Defaults and preserve unrelated post-processing values"
  await row(8)
  await adjust("Next Sample Value")
  await value("value.current","MOBILE")
  await row(9)
  await adjust("Toggle Sample")
  await value("value.current","ON")
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Graphics Setup Sample",exact:true}).press("ArrowRight")
  await page.getByRole("menuitem",{name:"Sample Graphics Defaults",exact:true}).press("Enter")
  for(const [slot,expected] of [[5,"OFF"],[6,"LOW"],[7,"OFF"],[8,"MOBILE"],[9,"ON"]]){
    await row(slot)
    await value("value.current",expected)
  }
  assert.deepEqual(await lease.journal(),baseline)
  evidence.checks.push({loadedDisabled:["setting.screenFormat","setting.msaa"],msaaLimit:8,msaaApplied:"8X",
    resetLowIsland:true,resetAlphaTest:false,preservedFilter:"MOBILE",preservedMotionBlur:true,sampleWrites:0})

  evidence.step="Reassign a compatible setting, reopen the connected installation and reset"
  await row(1)
  await page.getByRole("tab",{name:"Actions",exact:true}).press("Enter")
  const actions=()=>page.getByRole("region",{name:"Selected actions"})
  await actions().getByRole("combobox",{name:"Setting",exact:true}).click()
  assert.equal(await page.getByRole("option").and(page.locator('[title="setting.frameSync"]')).count(),0)
  await page.getByRole("option").and(page.locator('[title="setting.radarMode"]')).click()
  const assigned=await until(async()=>{const store=await lease.store();return store.overrides[owner(1)]?.["behavior.setting"]==="setting.radarMode" && store},"Reassigned provider")
  await editor.close()
  await connect()
  await row(1)
  assert.equal(await read("behavior.setting"),"setting.radarMode")
  await page.getByRole("tab",{name:"Actions",exact:true}).press("Enter")
  await button(actions(),"Reset Setting to Original").click()
  const reset=await until(async()=>{const store=await lease.store();return !store.overrides[owner(1)]?.["behavior.setting"] && store},"Reset to original provider")
  assert.equal(reset.revision,assigned.revision+1)
  evidence.checks.push({owner:owner(1),assignedRevision:assigned.revision,resetRevision:reset.revision})
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  process.exitCode=1
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(folder,"graphics-failure.png")})
  }
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
