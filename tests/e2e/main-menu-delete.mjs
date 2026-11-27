import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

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
  page=await editor.launch(path.join(directory,"delete-profile"))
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
  const state=await commit("Insert "+label,"insert",()=>elementOption(page,label).click())
  if(await tree(parent).getAttribute("aria-expanded")==="false")await tree(parent).locator(".disclosure").click()
  return state.history.at(-1).element
}
async function context(id){await tree(id).click({button:"right"})}
async function absent(id){
  assert.equal(await tree(id).count(),0)
  const painted=JSON.parse(await canvas().getAttribute("data-visual-order"))
  assert.ok(!painted.includes(id))
}
async function focusCanvas(owner){
  await canvas().focus()
  assert.ok(await canvas().evaluate(element=>element===document.activeElement))
  assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
}
async function noDelete(id){
  await select(id);const raw=await lease.journal()
  await context(id);assert.equal(await item("Delete").count(),0);await page.keyboard.press("Escape")
  await tree(id).focus();await tree(id).press("Delete")
  assert.deepEqual(await lease.journal(),raw)
  await focusCanvas(id)
  await page.keyboard.press("Delete")
  assert.deepEqual(await lease.journal(),raw)
  evidence.checks.push({action:"Protected element rejects Delete",id,entryPoints:["Elements","Design canvas"]})
}
async function toggleLock(id,locked){
  const label=locked?/^Lock Element/:/^Unlock Element/
  await tree(id).locator("..").getByRole("button",{name:label}).click()
  await until(async()=>!!(await lease.store()).editor?.[id]?.["editor.lock"]===locked,"Persist lock")
}
async function choose(owner,query,name,value){
  await select(owner);await search(query)
  const picker=page.getByRole("combobox",{name,exact:true})
  await picker.click()
  const list=await until(()=>picker.getAttribute("aria-controls"),"Open "+name)
  return commit(name+" to "+value,"set",()=>page.locator('[id="'+list+'"]').getByRole("option",{name:value,exact:true}).click())
}
async function checkCanvasDelete(stock,without){
  await select(heading);await context(heading)
  await until(()=>item("Delete").isEnabled(),"The heading is independently deletable")
  await page.keyboard.press("Escape")
  await select(logo)
  await focusCanvas(logo)
  const trace=await page.evaluateHandle(()=>{
    const presses=[]
    const record=event=>{
      if(event.key==="Delete")presses.push({repeat:event.repeat,trusted:event.isTrusted,
        focusedCanvas:event.target.matches("canvas.design-surface") && event.target===document.activeElement})
    }
    document.addEventListener("keydown",record,true)
    return ()=>{
      document.removeEventListener("keydown",record,true)
      return presses
    }
  })
  let saved,bytes,presses
  try{
    saved=await commit("Delete stock logo from the focused Design canvas","delete",()=>page.keyboard.down("Delete"))
    await absent(logo)
    assert.deepEqual(saved.hierarchy[main].removed,[logo])
    await until(async()=>await designRaster(page)===without,"Canvas Delete removes the same pixels")
    bytes=await lease.journal()
    // Clearing Properties search with fill("") sends a Delete press and releases the held key.
    await tree(heading).click()
    await focusCanvas(heading)
    await page.keyboard.down("Delete")
  }finally{
    await page.keyboard.up("Delete")
    presses=await trace.evaluate(stop=>stop())
    await trace.dispose()
  }
  const finalJournal=await lease.journal()
  const {revision:observedRevision,cursor:observedCursor}=JSON.parse(finalJournal)
  const selectedOwners=await page.locator('[data-instance-id][aria-selected="true"]').evaluateAll(rows=>
    rows.slice(0,8).map(row=>row.dataset.instanceId))
  const headingVisible=await tree(heading).isVisible()
  evidence.heldDelete={owner:logo,survivingOwner:heading,revision:saved.revision,observedRevision,observedCursor,
    pressCount:presses.length,presses:presses.slice(0,8),selectedOwners,headingVisible,
    journalUnchangedAfterRepeat:finalJournal.equals(bytes)}
  assert.deepEqual(presses,[{repeat:false,trusted:true,focusedCanvas:true},{repeat:true,trusted:true,focusedCanvas:true}])
  assert.deepEqual(finalJournal,bytes)
  assert.deepEqual(selectedOwners,[heading])
  assert.ok(headingVisible)
  await commit("Undo restores the canvas-deleted logo in one transaction","delete",()=>canvas().press("Control+z"),-1)
  await until(async()=>await designRaster(page)===stock,"Undo restores stock pixels after canvas Delete")
  assert.ok(await tree(logo).isVisible() && await tree(heading).isVisible())
  const redone=await commit("Redo replays only the canvas deletion","delete",()=>canvas().press("Control+y"))
  assert.deepEqual(redone.hierarchy,saved.hierarchy)
  assert.deepEqual(redone.overrides,saved.overrides)
  await absent(logo)
  await until(async()=>await designRaster(page)===without,"Redo restores the same canvas deletion pixels")
  evidence.checks.push({action:"Held Delete records one canvas transaction and preserves a second eligible owner",
    ...evidence.heldDelete})
  delete evidence.heldDelete
}
try{
  await open()
  const stock=stockMainMenuRaster
  await until(async()=>await designRaster(page)===stock,"Stock raster")
  evidence.stockRaster=stock
  await select(logo);await context(logo)
  evidence.step="Find Delete for independent stock Vice City Logo"
  await until(async()=>await item("Delete").count()===1,evidence.step)
  await page.keyboard.press("Escape")
  await context(logo)
  await commit("Send stock logo behind the Backdrop","order-selection",()=>item("Send to Back").click())
  assert.equal(JSON.parse(await canvas().getAttribute("data-visual-order"))[0],logo)
  assert.notEqual(await designRaster(page),stock)
  await context(logo)
  await commit("Bring stock logo to front","order-selection",()=>item("Bring to Front").click())
  assert.equal(JSON.parse(await canvas().getAttribute("data-visual-order")).at(-1),logo)
  await context(logo)
  await commit("Reset Visual Order to the stock paint position","reset",()=>item("Reset Visual Order").click())
  await until(async()=>await designRaster(page)===stock,"Stock ink after order reset")
  await context(logo)
  const original=await lease.store()
  let saved=await commit("Delete stock Vice City Logo","delete",()=>item("Delete").click())
  await absent(logo)
  assert.deepEqual(saved.hierarchy[main].removed,[logo])
  const without=await designRaster(page);assert.notEqual(without,stock)
  await commit("Undo restores actual stock logo","delete",()=>canvas().press("Control+z"),-1)
  await until(async()=>await designRaster(page)===stock,"Restored stock raster")
  assert.ok(await tree(logo).isVisible())
  await commit("Redo restores the deleted state","delete",()=>canvas().press("Control+y"))
  await absent(logo);assert.equal(await designRaster(page),without)
  await commit("Restore the stock logo for the canvas shortcut","delete",()=>canvas().press("Control+z"),-1)
  await until(async()=>await designRaster(page)===stock,"Stock raster before canvas Delete")
  await checkCanvasDelete(stock,without)
  await noDelete(rows[0]);await noDelete(backdrop)
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await noDelete(image)
  const panel=await insert(main,"Container"),child=await insert(panel,"Text")
  await toggleLock(child,true);await noDelete(panel);await toggleLock(child,false)
  await choose(rows[0],"Navigation","Focus Down","Options")
  const before=await lease.store()
  assert.equal(before.overrides[rows[0]]["focus.down"],rows[1])
  await select(panel);await tree(child).click({modifiers:["Control"]});await tree(rows[1]).click({modifiers:["Control"]})
  await tree(panel).focus()
  saved=await commit("Delete selected container, selected child and Options in one edit","delete",()=>tree(panel).press("Delete"))
  for(const key of [panel,child,rows[1]])await absent(key)
  assert.deepEqual(new Set(saved.history.at(-1).subtree.removed),new Set([panel,child,rows[1]]))
  assert.ok(!Object.hasOwn(saved.overrides[rows[0]]??{},"focus.down"))
  assert.deepEqual(JSON.parse(await canvas().getAttribute("data-focus-order")),[rows[0],rows[2]])
  assert.deepEqual(saved.originals,original.originals)
  await commit("Undo recovers original referenced focus and subtree IDs","delete",()=>canvas().press("Control+z"),-1)
  const undo=await lease.store();assert.deepEqual(undo.overrides,before.overrides)
  assert.deepEqual(undo.hierarchy,before.hierarchy)
  await commit("Redo removes those same references","delete",()=>canvas().press("Control+y"))
  await select(heading);const input=page.getByLabel("Search Properties"),raw=await lease.journal()
  await input.fill("Sample");await input.press("Home");await input.press("Delete")
  assert.equal(await input.inputValue(),"ample");assert.deepEqual(await lease.journal(),raw)
  assert.equal(await tree(heading).getAttribute("aria-selected"),"true")
  evidence.checks.push({action:"Delete at a text caret edits only the search field",selectedOwner:heading})
  await input.fill("")
  const final=await lease.journal(),ink=await designRaster(page)
  await editor.close();await open();assert.deepEqual(await lease.journal(),final)
  for(const key of [logo,panel,child,rows[1]])await absent(key)
  await until(async()=>await designRaster(page)===ink,"Reopened deleted elements retain exact raster")
  evidence.checks.push({action:"Reconnect preserves deletion, surviving focus, order and raster"})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"delete-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
