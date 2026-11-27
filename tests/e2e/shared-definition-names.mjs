import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {composeNameAcrossBlur} from "./name-composition.mjs"
import {assertFieldValidation} from "./field-validation.mjs"
import {inspectPropertyOwner} from "./property-owner.mjs"

const output=process.argv[2],dir=path.dirname(output),main="MENUPAGE_START_MENU",heading=main+"/heading"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
const original="É"+"🚗".repeat(127),renamed="Ż"+"🎮".repeat(127),copy="Ω"+"🚲".repeat(127)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const creation=()=>page.getByLabel("New Design Name",{exact:true})
const shared=()=>page.getByRole("region",{name:"Shared Design Properties"})
const name=()=>shared().getByRole("textbox",{name:"Name",exact:true})
async function open(){
  page=await editor.launch(path.join(dir,"shared-definition-profile"));await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await tree(heading).click()
}
async function manage(){
  await tree(heading).press("Shift+F10")
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).press("Enter")
  await creation().waitFor()
}
async function choose(label){
  const picker=page.getByRole("combobox",{name:"Manage Shared Designs",exact:true})
  await picker.fill(label);await page.getByRole("option",{name:label,exact:true}).click()
  await button(page,"Edit Shared").waitFor()
}
async function enter(input,text){
  await input.focus();await input.press("Control+a");await page.keyboard.insertText(text)
  assert.equal(await input.inputValue(),text,"Preserve every Unicode scalar in the editable draft")
}
async function write(command,action,delta=1){
  evidence.step=command
  const before=await lease.store();await action()
  const next=await until(async()=>{const state=await lease.store();assert.ok(state.revision<=before.revision+1);
    return state.revision===before.revision+1 && state},command)
  assert.equal(next.cursor,before.cursor+delta)
  const record=next.history[Math.min(before.cursor,next.cursor)]
  assert.equal(record.command,command)
  for(const key of ["editor","overrides","originals","project","imageAssets"])assert.deepEqual(next[key],before[key])
  evidence.checks.push({command,design:record.element,revision:next.revision,cursor:next.cursor})
  return next
}
async function errorOn(input){
  await assertFieldValidation(input,/1 to 128 characters/)
}
try{
  await open()
  const stock=await designRaster(page),initial=await lease.journal()
  await manage()
  const create=button(page,"Create Shared Design")
  for(const invalid of ["  "," \ufeff ",original+"Z","A\u0007B"]){
    await enter(creation(),invalid);await errorOn(creation())
    assert.ok(await create.isDisabled())
    await creation().press("Enter");assert.deepEqual(await lease.journal(),initial)
    await creation().press("Escape");assert.equal(await creation().inputValue(),"")
  }
  await enter(creation(),original)
  const first=await write("shared-create",()=>create.press("Enter"))
  const id=first.history[first.cursor-1].element,base=first.sharedDesigns[id]
  assert.equal(base.name,original)
  await button(page,"Edit Shared").click()
  const identity=await inspectPropertyOwner(shared(),original,"Shared Design")
  assert.ok(identity.truncated,"A long Shared Design name fits on one row")
  evidence.checks.push({action:"Inspect the Shared Design heading",identity})
  await button(shared(),"Find Uses").press("Enter");await shared().getByText("No captions use this design.",{exact:true}).waitFor()
  for(const invalid of [renamed+"Z","A\u0007B"," "]){
    const bytes=await lease.journal();await enter(name(),invalid);await errorOn(name())
    await name().press("Enter");assert.ok(await name().evaluate(n=>n===document.activeElement))
    assert.deepEqual(await lease.journal(),bytes)
    await name().press("Escape");assert.equal(await name().inputValue(),original)
  }
  const saved=await write("shared-rename",()=>composeNameAcrossBlur(name(),renamed,()=>lease.journal()))
  assert.deepEqual(saved.sharedDesigns[id],{...base,name:renamed})
  const undone=await write("shared-rename",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(undone.sharedDesigns[id],base)
  const redone=await write("shared-rename",()=>button(page,"Redo").click())
  assert.deepEqual(redone.sharedDesigns,saved.sharedDesigns)
  const bytes=await lease.journal();await editor.close();await open();await manage();await choose(renamed)
  assert.deepEqual(await lease.journal(),bytes)
  const duplicate=button(page,"Duplicate Shared Design")
  await enter(creation(),copy+"Z");assert.ok(await duplicate.isDisabled());await errorOn(creation())
  await enter(creation(),copy)
  const copied=await write("shared-duplicate",()=>duplicate.press("Enter"))
  const copyId=copied.history[copied.cursor-1].element
  assert.notEqual(id,copyId);assert.equal(copied.sharedDesigns[copyId].name,copy)
  assert.deepEqual(copied.sharedDesigns[copyId].fields,base.fields)
  assert.deepEqual(copied.sharedDesigns[id],redone.sharedDesigns[id])
  assert.equal(await designRaster(page),stock)
  await write("shared-duplicate",()=>button(page,"Undo").click(),-1)
  const final=await write("shared-duplicate",()=>button(page,"Redo").click())
  assert.deepEqual(final.sharedDesigns,copied.sharedDesigns)
  await editor.close();await open();await manage();await choose(copy);await button(page,"Edit Shared").click()
  assert.equal(await name().inputValue(),copy)
  assert.deepEqual((await lease.store()).sharedDesigns,copied.sharedDesigns)
  evidence.checks.push({id:"shared-definition-names",owner:heading,design:id,copy:copyId,acceptedScalars:128,rejectedScalars:129,
    unchangedDesign:stock,unused:true})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
