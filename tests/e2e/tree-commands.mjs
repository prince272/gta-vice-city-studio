import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",backdrop=main+"/backdrop",image=backdrop+"/image"
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const command=(id,name)=>row(id).locator("..").getByRole("button",{name,exact:true})
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
async function open(){
  page=await editor.launch(path.join(directory,"tree-commands-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
}
async function stateOfWorkspace(){
  return {selection:await page.locator('[data-instance-id][aria-selected=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId)),
    expanded:await page.locator('[data-instance-id][aria-expanded=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId)),
    active:await page.locator('[role=tab][data-screen-id][aria-selected=true]').getAttribute("data-screen-id")}
}
async function edit(label,op,delta=1){
  evidence.step=label
  const before=await lease.store();await op()
  const next=await until(async()=>{const state=await lease.store();assert.ok(state.revision<=before.revision+1)
    return state.revision===before.revision+1 && state},label)
  assert.equal(next.cursor,before.cursor+delta)
  assert.equal(next.runtimeRevision??0,before.runtimeRevision??0)
  for(const field of ["originals","overrides","hierarchy","imageAssets","sharedDesigns","project"])assert.deepEqual(next[field],before[field],field)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(next.revision),"Paint "+label)
  return next
}
async function toggle(id,name,kind,from,key){
  const label=kind==="eye"?(from?"Hide in Designer":"Show in Designer"):(from?"Unlock Element":"Lock Element")
  const nextLabel=kind==="eye"?(from?"Show in Designer":"Hide in Designer"):(from?"Lock Element":"Unlock Element")
  const field=kind==="eye"?"editor.visible":"editor.lock",node=command(id,label+" · "+name)
  const workspace=await stateOfWorkspace()
  evidence.step="Find "+label+" on "+name
  await until(async()=>await node.count()===1,evidence.step)
  assert.equal(await node.getAttribute("aria-pressed"),String(from))
  await node.focus()
  const result=await edit(label+" on "+name,()=>node.press(key))
  const next=command(id,nextLabel+" · "+name)
  assert.equal(await next.getAttribute("aria-pressed"),String(!from))
  assert.equal(await next.evaluate(node=>node===document.activeElement),true)
  assert.deepEqual(await stateOfWorkspace(),workspace)
  assert.equal(kind==="eye"?result.editor?.[id]?.[field]!==0:!!result.editor?.[id]?.[field],!from)
  evidence.checks.push({action:label,owner:id,field,key,revision:result.revision})
}
try{
  await open()
  const stock=await designRaster(page)
  assert.equal(stock,"eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6")
  await row(main+"/entry/1").click()
  await toggle(logo,"Vice City Logo","eye",true,"Space")
  assert.notEqual(await designRaster(page),stock)
  await toggle(logo,"Vice City Logo","eye",false,"Enter")
  assert.equal(await designRaster(page),stock)
  await toggle(backdrop,"Menu Backdrop","lock",false,"Enter")
  if(await row(backdrop).getAttribute("aria-expanded")==="false")await row(backdrop).locator(".disclosure").click()
  assert.equal(await command(image,"Unlock Element · Background Image").isDisabled(),true)
  await row(main+"/entry/1").click()
  await toggle(image,"Background Image","eye",true,"Space")
  assert.notEqual(await designRaster(page),stock)
  await toggle(image,"Background Image","eye",false,"Enter")
  assert.equal(await designRaster(page),stock)
  await toggle(backdrop,"Menu Backdrop","lock",true,"Space")
  await row(main).click();await button(page,"Add Element").click()
  await button(page.getByRole("dialog"),"Text").click()
  const authored=await until(async()=>{const state=await lease.store();return state.history.at(-1)?.command==="insert" && state.history.at(-1).element},"Insert text")
  await row(logo).click()
  await toggle(authored,"Text","lock",false,"Space")
  await toggle(authored,"Text","eye",true,"Enter")
  const hidden=await lease.store(),saved=await lease.journal(),ink=await designRaster(page)
  await edit("Undo owned eye",()=>button(page,"Undo").click(),-1)
  assert.equal(await command(authored,"Hide in Designer · Text").getAttribute("aria-pressed"),"true")
  await edit("Redo owned eye",()=>button(page,"Redo").click())
  const final=await lease.store();assert.deepEqual(final.editor,hidden.editor)
  assert.deepEqual(final.overrides,JSON.parse(saved).overrides)
  const bytes=await lease.journal()
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),bytes);assert.equal(await designRaster(page),ink)
  assert.equal(await command(authored,"Show in Designer · Text").getAttribute("aria-pressed"),"false")
  assert.equal(await command(authored,"Unlock Element · Text").getAttribute("aria-pressed"),"true")
  evidence.checks.push({action:"Undo, Redo and reconnect restore only editor metadata",owner:authored})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"tree-command-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
