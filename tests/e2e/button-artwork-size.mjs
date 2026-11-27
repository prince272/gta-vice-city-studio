import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"button-artwork-size-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await search("")}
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
async function instanceScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function add(preset){
  await select(main)
  await button(page,"Add Element").click()
  const added=await commit("Add "+preset,"insert",()=>elementOption(page,preset).click())
  return added.history.at(-1).element
}
async function create(source,name){
  await select(source)
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  await button(page,"Return to Properties").click()
  return created.history.at(-1).element
}
async function link(id,name){
  await select(id)
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link "+id,"shared-apply",()=>button(page,"Apply Shared Design").click())
}
const normalField="source.rasterSize", sampleField=state=>state==="normal"?normalField:"state."+state+"."+normalField
const combo=label=>page.getByRole("combobox",{name:label,exact:true})
const opt=label=>page.getByRole("option",{name:label,exact:true})
const measure=state=>field(sampleField(state)).getByRole("status")
async function choose(label,value){
  await combo(label).click()
  await opt(value).click()
}
async function assign(id,image,command="set",label="Button Image"){
  await search("Button Image")
  return commit("Assign "+image+" on "+id,command,()=>choose(label,image))
}
async function size(id,state,expected,scope){
  evidence.step="Read "+state+" source raster on "+id
  const bytes=await lease.journal(),raster=await designRaster(page)
  await search("Source Size")
  const row=field(sampleField(state))
  await until(async()=>await measure(state).count()===1 && (await measure(state).innerText()).trim()===expected,evidence.step)
  assert.equal(await row.locator("input,button,select,[role=switch]").count(),0)
  assert.deepEqual(await lease.journal(),bytes)
  assert.equal(await designRaster(page),raster)
  evidence.checks.push({id:"artwork-source-size",owner:id,state,scope,expected,verified:["control","effective-value","read-only","search","zero-writes"]})
}
async function previewSource(owner,label,initial,previewImage,previewSize){
  await search("Button Image")
  const bytes=await lease.journal(),paint=await designRaster(page)
  await combo(label).click()
  await opt(previewImage).hover()
  // The open combobox owns the accessibility tree. The underlying readout is
  // still painted and its status role is checked again after dismissal.
  await until(async()=>await field(normalField).locator("dd").innerText()===previewSize,"Decoded picker preview for "+owner)
  await page.keyboard.press("Escape")
  await until(async()=>await measure("normal").innerText()===initial,"Restore original raster size")
  await until(async()=>await designRaster(page)===paint,"Cancel image preview")
  assert.deepEqual(await lease.journal(),bytes)
  evidence.checks.push({owner,action:"Previewed "+previewImage+" dimensions and canceled without a journal write"})
}
async function setSample(state){
  await search("State")
  await choose("State",state)
}
async function stockGuards(){
  for(const id of rows){
    await select(id)
    const bytes=await lease.journal()
    await search("Button Image")
    assert.ok(await combo("Button Image").isEnabled())
    await search("Source Size")
    assert.equal(await field(normalField).count(),0)
    assert.deepEqual(await lease.journal(),bytes)
    evidence.checks.push({id:"source-artwork-guard",owner:id,field:normalField,verified:["guarded","zero-writes"]})
  }
}
async function multiple(first,second){
  await select(first)
  await tree(second).click({modifiers:["Control"]})
  await size(first+" + "+second,"normal","Mixed","selection")
  await select(second)
  await assign(second,"Vice City Logo")
  await tree(first).click({modifiers:["Control"]})
  await size(first+" + "+second,"normal","256 × 256","selection")
  const before=await lease.journal()
  await tree(rows[0]).click({modifiers:["Control"]})
  await search("Source Size")
  assert.equal(await field(normalField).count(),0)
  assert.deepEqual(await lease.journal(),before)
  evidence.checks.push({id:"source-artwork-guard",owners:[first,second,rows[0]],field:normalField,
    verified:["selection-intersection","unassigned-hidden","zero-writes"]})
}
async function shared(first,second){
  const name="Button artwork raster",design=await create(first,name)
  await link(second,name)
  await select(second)
  await button(page,"Edit Shared").click()
  await size(design,"normal","256 × 256","shared-definition")
  await previewSource(design,"Button Image","256 × 256","Mouse","32 × 32")
  await assign(design,"Mouse","shared-set")
  await size(design,"normal","32 × 32","shared-definition")
  await instanceScope()
  await select(second)
  await search("Button Image")
  await button(field("button.art"),"Reset Button Image").click()
  await commit("Inherit shared image","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  await size(second,"normal","32 × 32","instance")
  const bytes=await lease.journal()
  await editor.close()
  await open()
  await select(second)
  await size(second,"normal","32 × 32","instance")
  assert.deepEqual(await lease.journal(),bytes)
}
try{
  await open()
  await stockGuards()
  const first=await add("Menu Text Button")
  await select(first)
  await search("Source Size")
  assert.equal(await field(normalField).count(),0)
  await assign(first,"Vice City Logo")
  await size(first,"normal","256 × 256","instance")
  await previewSource(first,"Button Image","256 × 256","Mouse","32 × 32")
  const second=rows[1]
  await select(second)
  await assign(second,"Mouse")
  await size(second,"normal","32 × 32","instance")
  await multiple(first,second)
  await select(first)
  for(const state of ["Selected","Hovered","Focused","Pressed","Disabled"]){
    await setSample(state)
    await size(first,state.toLowerCase(),"256 × 256","instance")
  }
  await setSample("Pressed")
  await assign(first,"Mouse","set","Pressed Button Image")
  await size(first,"pressed","32 × 32","instance")
  await search("Button Image")
  await commit("Restore inherited pressed image","reset",()=>button(field("state.pressed.button.art"),"Reset Pressed Button Image to Creation Defaults").click())
  await size(first,"pressed","256 × 256","instance")
  await setSample("Normal")
  await shared(first,second)
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"button-artwork-size-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
