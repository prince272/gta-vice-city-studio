import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {spawn} from "node:child_process"
import {randomUUID} from "node:crypto"
import {once} from "node:events"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
const sentinel="Studio QA "+randomUUID()
let page,guard,lines,guardExit,guardErrors=""
async function guardClipboard(){
  guard=spawn("python",[fileURLToPath(new URL("./clipboard-lease.py",import.meta.url)),String(await editor.processId()),sentinel],{windowsHide:true})
  guard.stderr.setEncoding("utf8").on("data",data=>{guardErrors+=data})
  guardExit=once(guard,"close").then(([code])=>code)
  lines=createInterface({input:guard.stdout})[Symbol.asyncIterator]()
  assert.equal((await lines.next()).value,"ready",guardErrors)
}
async function prepareCopy(){
  guard.stdin.write("prepare\n")
  assert.equal((await lines.next()).value,"ready",guardErrors)
}
async function restoreClipboard(){
  if(!guard)return
  if(guard.exitCode===null)guard.stdin.end("close\n")
  const result=await lines.next()
  assert.equal(await guardExit,0,guardErrors)
  evidence.clipboard=JSON.parse(result.value).clipboard
  assert.ok(["restored","unchanged"].includes(evidence.clipboard),evidence.clipboard)
  guard=undefined
}
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"clipboard-profile"))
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
async function waitForPaste(id){
  await until(async()=>{
    await context(id)
    const enabled=await item("Paste").count()===1 && await item("Paste").isEnabled()
    await page.keyboard.press("Escape");return enabled
  },"Expose Paste for the connected clipboard")
}
async function setAngle(id,value){
  await select(id);await search("Rotation")
  const input=field("transform.rotation").locator("input").first()
  await input.fill(String(value))
  return commit("Rotate "+id,"set",()=>input.press("Enter"))
}
async function checkNoCopy(id){
  await select(id);await context(id);assert.equal(await item("Copy").count(),0)
  await page.keyboard.press("Escape")
}
try{
  await open()
  const stock="eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6"
  await until(async()=>await designRaster(page)===stock,"Stock raster")
  evidence.stockRaster=stock
  await select(logo);await context(logo)
  evidence.step="Find Copy for independent Vice City Logo"
  await until(async()=>await item("Copy").count()===1,evidence.step)
  await guardClipboard();await prepareCopy()
  const original=await lease.journal();await item("Copy").click();await waitForPaste(main)
  assert.deepEqual(await lease.journal(),original)
  evidence.checks.push({action:"Copy leaves original revision and image untouched"})
  await select(main)
  const logoPoint=await canvas().evaluate(node=>{
    const origin=JSON.parse(node.dataset.logoOrigin),box=node.getBoundingClientRect()
    return {x:box.left+(origin.x+20)*box.width/node.width,y:box.top+(origin.y+20)*box.height/node.height}
  })
  await page.mouse.click(logoPoint.x,logoPoint.y,{button:"right"})
  assert.equal(await item("Copy").isEnabled(),true)
  await prepareCopy();await item("Copy").click();await waitForPaste(main)
  assert.deepEqual(await lease.journal(),original)
  evidence.checks.push({action:"Canvas context Copy hit the stock logo from a different selection"})
  await setAngle(logo,24.5)
  const panel=await insert(main,"Container")
  await context(panel)
  let state=await commit("Paste captured artwork into Container","paste",()=>item("Paste").click())
  const first=state.history.at(-1).element,template=state.overrides[first]["core.instance"]
  assert.equal(template.parent,panel);assert.equal(template.creation["transform.rotation"],0)
  assert.equal(template.creation["image.source"],"FRONTEN1/vc_logo");assert.equal(state.overrides[logo]["transform.rotation"],24.5)
  const before=await lease.journal()
  await select(panel);await tree(panel).focus()
  state=await commit("Paste again from focused Elements","paste",()=>tree(panel).press("Control+v"))
  const second=state.history.at(-1).element;assert.notEqual(first,second)
  assert.deepEqual(state.overrides[first],JSON.parse(before).overrides[first])
  await commit("Undo second Paste","paste",()=>tree(panel).press("Control+z"),-1)
  assert.equal((await lease.store()).overrides[second],undefined)
  await commit("Redo second Paste","paste",()=>tree(panel).press("Control+y"))
  assert.ok((await lease.store()).overrides[second])
  const oldCaption=await insert(panel,"Text")
  if(await tree(panel).getAttribute("aria-expanded")==="false")await tree(panel).locator(".disclosure").click()
  await select(panel);await tree(first).click({modifiers:["Control"]})
  const bytes=await lease.journal()
  await prepareCopy();await tree(panel).focus();await tree(panel).press("Control+c")
  await select(main);await canvas().focus()
  state=await commit("Paste selected parent and child once from canvas","paste",()=>canvas().press("Control+v"))
  const copiedPanel=state.history.at(-1).element
  assert.deepEqual(state.history.at(-1).subtree.roots,[copiedPanel])
  const saved=JSON.parse(await lease.journal()),copiedChildren=saved.hierarchy[main].children[copiedPanel]
  assert.equal(copiedChildren.length,3)
  const prior=JSON.parse(bytes)
  assert.equal(Object.keys(saved.overrides).length-Object.keys(prior.overrides).length,4)
  assert.ok(copiedChildren.every(id=>!Object.hasOwn(prior.overrides,id)))
  const newCaption=copiedChildren.find(id=>saved.overrides[id]["core.instance"].preset==="text")
  assert.ok(newCaption)
  assert.equal(prior.overrides[oldCaption]["core.instance"].parent,panel)
  const captured=prior.overrides[oldCaption]["text.caption"],pasted=saved.overrides[newCaption]["text.caption"]
  assert.notEqual(pasted.key,captured.key);assert.deepEqual(pasted.translations,captured.translations)
  evidence.checks.push({action:"Pasted text preserves its translations under a fresh GXT key"})
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await checkNoCopy(image)
  await select(logo);await tree(logo).locator("..").getByRole("button",{name:/^Lock Element/}).click()
  await until(async()=>await tree(logo).locator("..").getByRole("button",{name:/^Unlock Element/}).count()===1,"Lock source logo")
  await checkNoCopy(logo)
  await select(panel);await search("")
  const raw=await lease.journal(),query=page.getByLabel("Search Properties")
  await query.fill(sentinel);await query.press("Control+a");await prepareCopy()
  await query.press("Control+c");await query.fill("");await query.press("Control+v")
  assert.equal(await query.inputValue(),sentinel)
  assert.deepEqual(await lease.journal(),raw)
  evidence.checks.push({action:"Focused Properties search copies and pastes its selected text"})
  await query.fill("");await canvas().focus();await canvas().press("Control+v")
  await page.getByText(/Copy an eligible element in this installation before pasting/).first().waitFor()
  assert.deepEqual(await lease.journal(),raw)
  evidence.checks.push({action:"Foreign text replaces the element clipboard and canvas Paste rejects it without mutation"})
  await restoreClipboard()
  const final=await lease.journal(),finalInk=await designRaster(page)
  await editor.close();await open();assert.deepEqual(await lease.journal(),final)
  await until(async()=>await designRaster(page)===finalInk,"Reopened paste raster")
  assert.ok(await tree(main).isVisible());evidence.checks.push({action:"Reopen retains captured subtrees, order, generated keys and exact ink"})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"clipboard-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await restoreClipboard()}catch(error){evidence.clipboardError=String(error);process.exitCode=1}
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
