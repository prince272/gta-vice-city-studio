import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],dir=path.dirname(output),owner="MENUPAGE_START_MENU/entry/1"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  async function open(){page=await editor.launch(path.join(dir,"font-uses-profile"));await lease.connect(page)}
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const tab=name=>page.getByRole("tablist",{name:"Interface Browser"}).getByRole("tab",{name,exact:true})
  const selected=()=>page.getByRole("region",{name:"Selected font",exact:true})
  async function uses(family,face){
    await tab("Assets").click()
    await page.getByRole("textbox",{name:"Search Assets",exact:true}).fill(family)
    await page.getByRole("region",{name:"Font assets"}).getByRole("button",{name:face,exact:true}).click()
    await selected().waitFor()
    const find=button(selected(),"Find Uses")
    assert.equal(await find.count(),1,"The exact selected font exposes Find Uses")
    if(await find.getAttribute("aria-expanded")!=="true")await find.click()
  }
  async function select(){
    await tab("Elements").click()
    const root=tree("MENUPAGE_START_MENU");if(await root.getAttribute("aria-expanded")==="false")await root.locator(".disclosure").click()
    await tree(owner).click();await page.getByRole("tab",{name:"Properties",exact:true}).click()
    await page.getByLabel("Search Properties").fill("Typography")
  }
  await open()
  const base=await lease.store(),stock=await designRaster(page)
  const family="Bowlby One",face="Bowlby One Regular"
  evidence.step="Inspect the installed exact font and its usages"
  await uses(family,face)
  await selected().getByText("No uses",{exact:true}).waitFor()
  assert.deepEqual(await lease.store(),base)
  await select()
  const picker=page.getByRole("combobox",{name:"Font Family",exact:true})
  await picker.click();await picker.fill(family);await page.getByRole("option",{name:face,exact:true}).click()
  const changed=await until(async()=>{const state=await lease.store();return state.revision===base.revision+1 && state},"Assign the exact face")
  const faceId=changed.overrides[owner]["text.face"]
  const updated=await until(async()=>{const raster=await designRaster(page);return raster!==stock && raster},"Published exact face")
  await uses(family,face)
  const local=selected().getByRole("list",{name:"Font uses"}).getByRole("listitem").filter({hasText:owner})
  assert.ok((await local.innerText()).includes("Instance"));assert.ok((await local.innerText()).includes("text.face"))
  assert.ok((await local.innerText()).includes("Options"))
  assert.deepEqual(await lease.store(),changed)
  await select()
  await page.getByLabel("Search Properties").fill("Appearance States")
  await page.getByRole("combobox",{name:"State",exact:true}).click()
  await page.getByRole("option",{name:"Selected",exact:true}).click()
  const stateFont=button(page,"Selected Font")
  if(await stateFont.getAttribute("aria-expanded")==="false")await stateFont.press("Enter")
  const stateFamily=page.getByRole("combobox",{name:"Selected Font Family",exact:true})
  await stateFamily.click();await stateFamily.fill("Kaushan Script")
  await page.getByRole("option",{name:"Kaushan Script Regular",exact:true}).click()
  const stateEdit=await until(async()=>{const s=await lease.store();return s.revision===base.revision+2 && s},"Save the independent selected-state face")
  const stateFace=stateEdit.overrides[owner]["state.selected.text.face"]
  assert.notEqual(faceId,stateFace)
  await uses("Kaushan Script","Kaushan Script Regular")
  const selectedUse=selected().getByRole("listitem").filter({hasText:owner}).filter({hasText:"state.selected.text.face"})
  assert.ok((await selectedUse.innerText()).includes("Instance"))
  assert.deepEqual(await lease.store(),stateEdit)
  await select();await tree(owner).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByRole("textbox",{name:"New Design Name",exact:true}).fill("Menu font QA")
  await button(page,"Create Shared Design").click()
  const defined=await until(async()=>{const s=await lease.store();return s.revision===base.revision+3 && s},"Capture current type in a Shared Design")
  const definition=defined.history[defined.cursor-1].element
  await button(page,"Return to Properties").click()
  await editor.close();await open();await uses(family,face)
  const shared=selected().getByRole("listitem").filter({hasText:definition})
  assert.ok((await shared.innerText()).includes("Menu font QA"));assert.ok((await shared.innerText()).includes("Shared Design"))
  assert.equal(await designRaster(page),updated);assert.deepEqual(await lease.store(),defined)
  evidence.checks.push({action:"Font uses from the installed face, named source owner and shared definition after reconnect",owner,definition,faceId,stateFace,stock,updated})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"font-uses-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
