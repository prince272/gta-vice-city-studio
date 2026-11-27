import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import {promisify} from "node:util"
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
  page=await editor.launch(path.join(directory,"button-artwork-sampling-profile"))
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
const combo=label=>page.getByRole("combobox",{name:label,exact:true})
const option=name=>page.getByRole("option",{name,exact:true})
const filtering="image.filter",address="image.address"
const labels={[filtering]:"Texture Filter",[address]:"Texture Addressing"}
const frame=async owner=>JSON.parse(await canvas().getAttribute("data-button-frames"))[owner]
const raster=()=>designRaster(page)
function observed(owner,scope,field,verified,details={}){
  evidence.checks.push({id:"artwork-sampling",owner,scope,field,verified,...details})
}
async function choose(label,value){
  await combo(label).click()
  await option(value).click()
}
async function assign(owner,value,label="Button Image"){
  await search("Button Image")
  return commit("Set "+label+" to "+value+" on "+owner,"set",()=>choose(label,value))
}
async function inspect(key,expected){
  evidence.step="Read "+labels[key]+" "+expected
  await search(labels[key])
  await until(async()=>await combo(labels[key]).count()===1 && (await combo(labels[key]).innerText()).trim()===expected,evidence.step)
}
async function set(owner,key,value,command="set"){
  await search(labels[key])
  return commit(owner+" "+labels[key]+" "+value,command,async()=>{
    await combo(labels[key]).press("Enter")
    await option(value).press("Enter")
  })
}
async function guard(owner,label,values){
  evidence.step="Check unavailable "+label+" options on "+owner
  await search(label)
  const bytes=await lease.journal(),paint=await raster()
  await combo(label).click()
  for(const [name,reason] of values){
    assert.equal(await option(name).isDisabled(),true,name)
    assert.match(await option(name).getAttribute("aria-description"),reason)
  }
  await page.keyboard.press("Escape")
  await until(async()=>await raster()===paint,"Dismiss "+label)
  assert.deepEqual(await lease.journal(),bytes)
  evidence.checks.push({owner,action:"Guarded "+label,disabled:values.map(([name])=>name)})
}
async function sample(state){
  await search("State")
  await choose("State",state)
}
async function filteringJourney(owner){
  const resetTarget=rows.includes(owner)?"Original":"Creation Defaults"
  await inspect(filtering,"Linear")
  await inspect(address,"Clamp")
  await guard(owner,labels[address],[["Wrap",/repeatable/]])
  const saved=await lease.journal(),linear=await raster(),geometry=await frame(owner)
  await search(labels[filtering])
  await combo(labels[filtering]).press("Enter")
  assert.deepEqual(await page.getByRole("option").allInnerTexts(),["Nearest","Linear"])
  await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(),saved)
  const before=await lease.store()
  const nearest=await set(owner,filtering,"Nearest")
  assert.deepEqual(nearest.overrides[owner],{...before.overrides[owner],[filtering]:0})
  for(const id of Object.keys(before.overrides).filter(id=>id!==owner))assert.deepEqual(nearest.overrides[id],before.overrides[id])
  const painted=await until(async()=>{const next=await raster();return next!==linear && next},"Nearest changes Button artwork pixels")
  assert.deepEqual(await frame(owner),geometry)
  await commit("Undo Nearest","set",()=>button(page,"Undo").click(),-1)
  await until(async()=>await raster()===linear,"Undo restores Linear pixels")
  await commit("Redo Nearest","set",()=>button(page,"Redo").click())
  await until(async()=>await raster()===painted,"Redo restores Nearest pixels")
  await commit("Reset filter to "+resetTarget,"reset",()=>button(field(filtering),"Reset Texture Filter to "+resetTarget).click())
  await until(async()=>await raster()===linear,"Reset restores Linear pixels")
  observed(owner,"instance",filtering,["control","keyboard","cancel","single-commit","design","unchanged-bounds-and-hit","undo-redo","scoped-reset"],{linear,nearest:painted})
}
async function importEdges(){
  const name="button-sampling-edges.png",file=path.resolve(directory,name)
  const png=await page.evaluate(()=>{
    const image=document.createElement("canvas")
    image.width=4;image.height=4
    const ctx=image.getContext("2d")
    ctx.fillStyle="#ff0000";ctx.fillRect(0,0,2,4)
    ctx.fillStyle="#00ffff";ctx.fillRect(2,0,2,4)
    return image.toDataURL("image/png").split(",")[1]
  })
  await fs.writeFile(file,Buffer.from(png,"base64"))
  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  await commit("Import contrasting edge texels","image-import",async()=>{
    const picker=promisify(execFile)("python",["tests/e2e/folder_picker.py",String(await editor.processId()),"select",file,"Import Image"],{windowsHide:true,timeout:22000})
    await Promise.all([picker,button(page,"Import Image").click()])
  })
  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  return name
}
async function addressJourney(owner,image){
  const resetTarget=rows.includes(owner)?"Original":"Creation Defaults"
  await select(owner)
  await assign(owner,image)
  await inspect(address,"Clamp")
  const clamped=await raster(),geometry=await frame(owner)
  const changed=await set(owner,address,"Wrap")
  assert.equal(changed.overrides[owner][address],1)
  const wrapped=await until(async()=>{const next=await raster();return next!==clamped && next},"Wrap changes contrasting edge pixels")
  assert.deepEqual(await frame(owner),geometry)
  await guard(owner,"Button Image",[["Mouse",/repeatable/],["No Image",/last Button Image/]])
  for(const state of ["Selected","Hovered","Focused","Pressed","Disabled"]){
    await sample(state)
    await guard(owner,state+" Button Image",[["Mouse",/repeatable/]])
  }
  await sample("Normal")
  await search(labels[address])
  await commit("Reset addressing to "+resetTarget,"reset",()=>button(field(address),"Reset Texture Addressing to "+resetTarget).click())
  await until(async()=>await raster()===clamped,"Clamp restores original edges")
  observed(owner,"instance",address,["control","single-commit","design","all-state-guards","scoped-reset","unchanged-bounds-and-hit"],{clamped,wrapped})
}
async function multiple(first,second){
  await select(first)
  await set(first,filtering,"Nearest")
  await tree(second).click({modifiers:["Control"]})
  await inspect(filtering,"Mixed")
  const result=await set(first+" + "+second,filtering,"Nearest")
  for(const owner of [first,second])assert.equal(result.overrides[owner][filtering],0)
  await inspect(filtering,"Nearest")
  await guard(first+" + "+second,labels[address],[["Wrap",/repeatable/]])
  await select(second)
  await assign(second,"Background")
  await tree(first).click({modifiers:["Control"]})
  const wrapped=await set(first+" + "+second,address,"Wrap")
  for(const owner of [first,second])assert.equal(wrapped.overrides[owner][address],1)
  for(const owner of [first,second])for(const key of [filtering,address])observed(owner,"selection",key,["control","setter","single-commit"])
}
async function shared(first,second){
  const name="Button sampling",design=await create(first,name)
  await link(second,name)
  await link(rows[2],name)
  await select(second)
  await button(page,"Edit Shared").click()
  await inspect(address,"Wrap")
  await set(design,address,"Clamp","shared-set")
  await set(design,filtering,"Linear","shared-set")
  await instanceScope()
  await select(second)
  for(const [key,value] of [[address,"Clamp"],[filtering,"Linear"]]){
    await search(labels[key])
    await button(field(key),"Reset "+labels[key]).click()
    await commit("Use shared "+labels[key],"reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
    await inspect(key,value)
  }
  await sample("Pressed")
  await assign(second,"Mouse","Pressed Button Image")
  await sample("Normal")
  await search("")
  await button(page,"Edit Shared").click()
  await guard(design,labels[address],[["Wrap",/repeatable/]])
  await instanceScope()
  const bytes=await lease.journal()
  await editor.close()
  await open()
  await select(second)
  await inspect(address,"Clamp")
  await inspect(filtering,"Linear")
  assert.deepEqual(await lease.journal(),bytes)
  for(const key of [filtering,address])observed(second,"shared-definition",key,["setter","single-commit","scoped-reset","reopen"])
}
async function stockGuards(){
  for(const id of rows){
    await select(id)
    const saved=await lease.journal()
    for(const key of [filtering,address]){
      await search(labels[key])
      assert.equal(await field(key).count(),0)
      evidence.checks.push({id:"source-sampling-guard",owner:id,field:key,verified:["guarded","zero-writes"]})
    }
    assert.deepEqual(await lease.journal(),saved)
  }
}
try{
  await open()
  await stockGuards()
  const first=await add("Button")
  const image=await importEdges()
  for(const owner of [first,rows[0]]){
    await select(owner)
    await search(labels[filtering])
    assert.equal(await field(filtering).count(),0)
    await assign(owner,"Vice City Logo")
    await filteringJourney(owner)
    await addressJourney(owner,image)
  }
  const second=rows[1]
  await select(second)
  await assign(second,"Mouse")
  await multiple(first,second)
  await shared(first,second)
  evidence.outcome="Passed"
  delete evidence.step

}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"button-artwork-sampling-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
