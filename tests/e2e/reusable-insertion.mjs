import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=privateAuthoringLease(output,"main-menu-placement"),editor=stoppedEditor(evidence)
const main="MENUPAGE_START_MENU"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
async function open(){
  page=await editor.launch(path.join(directory,"reusable-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function change(label,command,perform,delta=1){
  evidence.step=label
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{const record=await lease.store()
    assert.ok(record.revision<=before.revision+1,label)
    return record.revision===before.revision+1 && record},label)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command);assert.equal(after.cursor,before.cursor+delta)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Paint "+label)
  evidence.checks.push({action:label,revision:after.revision,command,element:event.element})
  return after
}
async function add(label,query){
  await tree(main).click();await button(page,"Add Element").click()
  const popup=page.getByRole("dialog",{name:"Add Element",exact:true})
  if(query)await popup.getByRole("textbox",{name:"Search Element Types"}).fill(query)
  evidence.step="Find "+label+" in Reusable"
  const item=popup.getByRole("button",{name:label,exact:true})
  await item.waitFor({timeout:3000})
  return change(label,"insert",()=>item.click())
}
async function create(source,name){
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await change("Create "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  await button(page,"Return to Properties").click()
  return created.history.at(-1).element
}
const textInput=()=>page.locator('[data-property-id="text.literal"]:visible textarea')
async function wording(value,command){
  await page.getByLabel("Search Properties").fill("Content")
  await textInput().fill(value)
  return change("Save "+value,command,()=>textInput().press("Control+Enter"))
}
try{
  await open()
  assert.equal(await designRaster(page),"eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6")
  const copies=[]
  for(const [label,preset] of [["Text","text"],["Image","image"],["Container","container"],["Menu Text Button","menu-text-button"],["Button","button"]]){
    const source=(await add(label)).history.at(-1).element,name="Reusable "+label
    await tree(source).click()
    if(preset==="text")await wording("Coastal radio","set")
    await page.getByLabel("Search Properties").fill("")
    const design=await create(source,name)
    const before=await lease.store()
    const saved=await add("Add independent copy of "+name,name)
    const copy=saved.history.at(-1).element,local=saved.overrides[copy];copies.push(copy)
    assert.equal(local["core.instance"].preset,preset);assert.equal(local["core.shared"],undefined)
    assert.deepEqual(saved.sharedDesigns,before.sharedDesigns)
    assert.deepEqual(saved.overrides[source],before.overrides[source])
    const ink=await designRaster(page)
    const undo=await change("Undo independent "+label,"insert",()=>button(page,"Undo").click(),-1)
    assert.equal(undo.overrides[copy],undefined)
    const redo=await change("Redo independent "+label,"insert",()=>button(page,"Redo").click())
    assert.deepEqual(redo.overrides[copy],local);assert.equal(await designRaster(page),ink)
    const linked=await add("Add linked "+name,name),link=linked.history.at(-1).element
    assert.equal(linked.overrides[link]["core.shared"],design)
    assert.equal(linked.overrides[link]["core.instance"].preset,preset)
    if(preset==="text"){
      const key=local["text.caption"].key
      assert.notEqual(key,linked.overrides[link]["text.caption"].key)
      assert.equal(local["core.instance"].caption.original.value,"Coastal radio")
      await tree(link).click()
      await button(page,"Edit Shared").click()
      await wording("Night broadcast","shared-set")
      await button(page,"Editing Scope").click()
      await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
      await tree(copy).click();await page.getByLabel("Search Properties").fill("Content")
      assert.equal(await textInput().inputValue(),"Coastal radio")
      await tree(link).click();await page.getByLabel("Search Properties").fill("Content")
      assert.equal(await textInput().inputValue(),"Night broadcast")
      evidence.checks.push({action:"Only the linked caption follows the Shared Design wording",owner:copy,linked:link})
    }
  }
  const bytes=await lease.journal(),pixels=await designRaster(page)
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),bytes);assert.equal(await designRaster(page),pixels)
  for(const id of copies)await tree(id).waitFor()
  evidence.checks.push({action:"Reconnected five independent presets with their saved pixels and journal",copies})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"reusable-insertion-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
