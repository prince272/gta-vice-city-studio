import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],profile=path.join(path.dirname(output),"persistence-profile")
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const lease=privateAuthoringLease(output,"main-menu-placement"),editor=stoppedEditor(evidence)
const screen="MENUPAGE_START_MENU",logo=screen+"/image/vc_logo"
let page,file,marker,previous,mode
const status=()=>page.locator('.global-toolbar [role="status"]')
const props=()=>page.getByRole("region",{name:"Selected properties"})
async function open(){
  page=await editor.launch(profile)
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
}
async function inspect(){
  await page.getByLabel("Search Elements",{exact:true}).fill(logo)
  await page.locator('[data-instance-id="'+logo+'"]').click()
  await props().getByLabel("Search Properties").fill("layout.x")
  return props().getByLabel("X",{exact:true})
}
async function denyWrite(value){
  const before=await lease.journal()
  const x=await inspect()
  await fs.chmod(file,0o444)
  try{
    await x.fill(String(value));await x.press("Enter")
    await until(async()=>await status().textContent()==="Save Failed","global Save Failed")
    const prepared=JSON.parse(await fs.readFile(marker,"utf8"))
    assert.equal(prepared.state.overrides[logo]["layout.x"],value)
    assert.equal(prepared.revision,JSON.parse(before).revision)
    assert.deepEqual(await lease.journal(),before)
  }finally{await fs.chmod(file,mode)}
}
try{
  await open()
  file=path.join(lease.folder(),".vice-city-studio","installation.json")
  marker=path.join(path.dirname(file),"pending-edit.json")
  previous=path.join(path.dirname(file),"installation.previous.json")
  mode=(await fs.stat(file)).mode
  const baseline=await lease.store()
  const x=await inspect(),value=Number((await x.inputValue()).replaceAll(",",""))+3.25
  evidence.step="Deny primary replacement for an accepted logo X edit"
  await denyWrite(value)
  const receipt=await fs.readFile(marker)
  await editor.close();await open()
  assert.equal(await status().textContent(),"Save Failed")
  assert.deepEqual(await fs.readFile(marker),receipt)
  assert.deepEqual(await lease.store(),baseline)
  evidence.step="Retry the persisted candidate after reopening"
  await button(page,"Retry").click()
  await until(async()=>await status().textContent()==="All Changes Saved","durable acknowledgment")
  const saved=await lease.store()
  assert.equal(saved.revision,baseline.revision+1);assert.equal(saved.cursor,baseline.cursor+1)
  assert.equal(saved.overrides[logo]["layout.x"],value)
  assert.deepEqual(JSON.parse(await fs.readFile(previous,"utf8")),baseline)
  assert.equal(Number((await (await inspect()).inputValue()).replaceAll(",","")),value)
  evidence.checks.push({action:evidence.step,owner:logo,revision:saved.revision,value})
  evidence.step="Reopen the exact on-disk state of interruption after primary replacement, before cleanup"
  await editor.close()
  await fs.writeFile(marker,receipt,{flag:"wx"})
  await open()
  assert.equal(await status().textContent(),"All Changes Saved")
  await assert.rejects(fs.stat(marker),{code:"ENOENT"})
  assert.deepEqual(await lease.store(),saved)
  evidence.checks.push({action:evidence.step,revision:saved.revision})
  evidence.step="Discard a different failed edit after reconnecting"
  await denyWrite(value+1)
  await editor.close();await open()
  await button(page,"Discard failed edit").click()
  await until(async()=>await status().textContent()==="All Changes Saved","discard was acknowledged")
  assert.deepEqual(await lease.store(),saved)
  await assert.rejects(fs.stat(marker),{code:"ENOENT"})
  evidence.checks.push({action:evidence.step,revision:saved.revision})
  evidence.step="Preserve the saved revision and archive the exact bytes of an unreadable pending edit"
  await editor.close()
  const partial=Buffer.from('{"version":1,"state":')
  await fs.writeFile(marker,partial,{flag:"wx"})
  await open()
  assert.equal(await status().textContent(),"Recovery Required")
  assert.deepEqual(await lease.store(),saved)
  await button(page,"Keep saved revision and archive edit").click()
  await until(async()=>await status().textContent()==="All Changes Saved","recovery archive acknowledged")
  const digest=createHash("sha256").update(partial).digest("hex")
  assert.deepEqual(await fs.readFile(path.join(path.dirname(file),"recovery-pending-edit-"+digest+".json")),partial)
  await assert.rejects(fs.stat(marker),{code:"ENOENT"})
  assert.deepEqual(await lease.store(),saved)
  evidence.checks.push({action:evidence.step,revision:saved.revision,archived:digest})
  evidence.step="Restore a named logo checkpoint across a branch and reopen"
  await page.getByRole("tab",{name:"History",exact:true}).click()
  await page.getByText("Named checkpoints",{exact:true}).click()
  await page.getByLabel("Checkpoint name",{exact:true}).fill("Logo placement")
  await button(page,"Create checkpoint").click()
  await until(async()=>Object.hasOwn((await lease.store())["named-checkpoints"]??{},"Logo placement"),"named revision persisted")
  const field=await inspect()
  await field.fill(String(value+2));await field.press("Enter")
  await until(async()=>(await lease.store()).overrides[logo]["layout.x"]===value+2,"changed logo")
  const changed=await lease.store()
  await page.getByLabel("Compare checkpoint").selectOption("Logo placement")
  assert.deepEqual(await lease.store(),changed)
  await button(page,"Restore checkpoint").click()
  await until(async()=>(await lease.store()).overrides[logo]["layout.x"]===value,"restored checkpoint")
  await button(page,"Undo").click()
  await until(async()=>(await lease.store()).overrides[logo]["layout.x"]===value+2,"undo rollback")
  const undone=await lease.store()
  await button(page,"Redo").click()
  await until(async()=>{
    const restored=await lease.store()
    return restored.revision===undone.revision+1 && restored.overrides[logo]["layout.x"]===value &&
      await status().textContent()==="All Changes Saved" &&
      await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(restored.revision)
  },"redo rollback is saved and drawn before reopening")
  await editor.close();await open()
  const reopened=await lease.store()
  assert.equal(reopened.overrides[logo]["layout.x"],value)
  assert.equal(reopened.history[reopened.cursor-1].command,"checkpoint-rollback")
  evidence.checks.push({action:evidence.step,revision:reopened.revision,owner:logo,value})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.error=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(String)
  process.exitCode=1
}finally{
  try{if(file && mode!==undefined)await fs.chmod(file,mode);await editor.close();await lease.close()}
  catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
