import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"duplicate-selection-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){
  const root=id===main+"/highlight/shadow"?tree(main+"/highlight"):null
  if(root && await root.getAttribute("aria-expanded")==="false")await root.locator(".disclosure").click()
  await tree(id).click();await search("")
}
async function commit(action,command,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const received=await lease.store()
    assert.ok(received.revision<=before.revision+1,action)
    return received.revision===before.revision+1 && received
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+action)
  evidence.checks.push({action,revision:after.revision,command})
  return after
}
const logo=main+"/image/vc_logo",backdrop=main+"/backdrop",image=backdrop+"/image"
const item=name=>page.getByRole("menuitem",{name,exact:true})
async function insert(parent,label){
  await select(parent);await button(page,"Add Element").click()
  const state=await commit("Insert "+label,"insert",()=>button(page.getByRole("dialog"),label).click())
  if(await tree(parent).getAttribute("aria-expanded")==="false")await tree(parent).locator(".disclosure").click()
  return state.history.at(-1).element
}
async function context(id){await tree(id).click({button:"right"})}
async function pickTogether(first,others){
  await select(first)
  for(const key of others)await tree(key).click({modifiers:["Control"]})
  await tree(first).focus()
}
function newRoots(record,old,expected){
  const event=record.history.at(-1)
  const added=Object.keys(record.overrides).filter(key=>!Object.hasOwn(old.overrides,key))
  assert.equal(added.length,expected,"Duplicate must include every selected root and all its owned descendants")
  assert.ok(event.subtree?.roots?.length>1,"Multiple independent roots were captured")
  return event.subtree.roots
}
try{
  await open()
  const stock="eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6"
  await until(async()=>await designRaster(page)===stock,"Stock raster");evidence.stockRaster=stock
  const fast=await insert(main,"Menu Text Button")
  await select(fast);await search("Content")
  const input=page.locator('[data-property-id="text.literal"]:visible textarea')
  const original=await lease.store(),wording="Caption committed before Duplicate"
  await input.fill(wording)
  evidence.step="Duplicate immediately after committing the selected button caption"
  const started=Date.now()
  await input.press("Control+Enter")
  await tree(fast).press("Control+d")
  const result=await until(async()=>{
    const state=await lease.store()
    const error=page.getByText(/selected elements changed.*before duplicating/i)
    if(await error.count()){
      evidence.pendingCaption={revision:state.revision,previous:original.revision,
        published:await canvas().getAttribute("data-design-revision"),milliseconds:Date.now()-started}
      throw Error(await error.first().innerText())
    }
    assert.ok(state.revision<=original.revision+2)
    return state.revision===original.revision+2 && state
  },evidence.step)
  const [save,duplicate]=result.history.slice(-2)
  assert.equal(save.command,"set");assert.equal(duplicate.command,"duplicate")
  const caption=result.overrides[fast]["text.caption"],cloned=result.overrides[duplicate.element]["text.caption"]
  assert.notEqual(cloned.key,caption.key);assert.deepEqual(cloned.translations,caption.translations)
  assert.ok(JSON.stringify(cloned.translations).includes(wording))
  evidence.checks.push({action:evidence.step,revision:result.revision,milliseconds:Date.now()-started})
  await pickTogether(heading,[rows[1]])
  const before=await lease.store()
  evidence.step="Press Ctrl+D on selected Heading and Options"
  let saved=await commit(evidence.step,"duplicate",()=>tree(heading).press("Control+d"))
  let roots=newRoots(saved,before,2)
  for(const key of roots)assert.ok(await tree(key).isVisible())
  const order=JSON.parse(await canvas().getAttribute("data-visual-order"))
  assert.ok(roots.includes(order[order.indexOf(heading)+1]))
  assert.ok(roots.includes(order[order.indexOf(rows[1])+1]))
  const labelKeys=roots.map(key=>saved.overrides[key]["text.caption"].key)
  assert.equal(new Set(labelKeys).size,2)
  evidence.checks.push({action:"Both selected source roots have adjacent, independent clones with new caption identities"})
  const firstBatch=await lease.journal()
  await canvas().focus()
  saved=await commit("Hold Duplicate on the focused canvas selection","duplicate",async()=>{
    await page.keyboard.down("Control");await page.keyboard.down("d");await page.keyboard.down("d")
    await page.keyboard.up("d");await page.keyboard.up("Control")
  })
  newRoots(saved,JSON.parse(firstBatch),2)
  await commit("Undo the two-root Duplicate as one edit","duplicate",()=>canvas().press("Control+z"),-1)
  assert.deepEqual((await lease.store()).overrides,JSON.parse(firstBatch).overrides)
  await commit("Redo restores the same stable identities","duplicate",()=>canvas().press("Control+y"))
  const group=await insert(main,"Container"),child=await insert(group,"Text")
  await pickTogether(group,[child,rows[2]])
  await context(group);const counted=await lease.store()
  saved=await commit("Context Duplicate normalizes a selected parent and child with another root","duplicate",()=>item("Duplicate").click())
  roots=newRoots(saved,counted,3)
  const clone=roots.find(key=>saved.overrides[key]["core.instance"].preset==="container")
  assert.ok(clone);assert.equal(saved.hierarchy[main].children[clone].length,1)
  const originalKey=saved.overrides[child]["text.caption"].key
  const fresh=saved.hierarchy[main].children[clone][0]
  assert.notEqual(saved.overrides[fresh]["text.caption"].key,originalKey)
  await tree(child).locator("..").getByRole("button",{name:/^Lock Element/}).click()
  await until(async()=>(await lease.store()).editor?.[child]?.["editor.lock"],"Lock child")
  await pickTogether(group,[rows[2]])
  const locked=await lease.journal()
  await tree(group).press("Control+d");await context(group)
  assert.equal(await item("Duplicate").count(),0);await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(),locked)
  evidence.checks.push({action:"Mixed locked/eligible selection performs no partial Duplicate"})
  const final=await lease.journal(),ink=await designRaster(page)
  await editor.close();await open();assert.deepEqual(await lease.journal(),final)
  await until(async()=>await designRaster(page)===ink,"Exact reconstructed raster")
  evidence.checks.push({action:"Reconnect retains cloned ownership and independent caption identities"})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"duplicate-selection-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
