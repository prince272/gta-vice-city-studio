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
  page=await editor.launch(path.join(directory,"button-artwork-mask-profile"))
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
async function choose(label,name){
  await combo(label).click()
  await option(name).click()
}
async function assign(owner,name,label="Button Image"){
  await search("Button Image")
  return commit(owner+" "+label+" "+name,"set",()=>choose(label,name))
}
async function importPattern(){
  const name="button-mask-pattern.png",file=path.resolve(directory,name)
  const data=await page.evaluate(()=>{
    const image=document.createElement("canvas")
    image.width=32;image.height=32
    const ctx=image.getContext("2d"),pixels=ctx.createImageData(image.width,image.height)
    for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
      const offset=(y*image.width+x)*4
      pixels.data.set([(x*35+y*11)%256,(x*17+y*57)%256,(x*53+y*23)%256,255],offset)
    }
    ctx.putImageData(pixels,0,0)
    return image.toDataURL("image/png").split(",")[1]
  })
  await fs.writeFile(file,Buffer.from(data,"base64"))
  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  await commit("Import 32 by 32 RGB pattern","image-import",async()=>{
    const folder=promisify(execFile)("python",["tests/e2e/folder_picker.py",String(await editor.processId()),"select",file,"Import Image"],{windowsHide:true,timeout:22000})
    await Promise.all([folder,button(page,"Import Image").click()])
  })
  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  return name
}
async function maskControl(label="Mask",fieldId="image.mask"){
  evidence.step="Read "+label
  await search(label)
  const row=field(fieldId)
  await until(async()=>await row.count()===1,evidence.step)
  return row.getByRole("combobox",{name:label,exact:true})
}
async function expectMask(name,label="Mask",id="image.mask"){
  const input=await maskControl(label,id)
  await until(async()=>await input.inputValue()===name,"Read "+label+" "+name)
  return input
}
async function setMask(owner,name,command="set",label="Mask",id="image.mask"){
  const input=await maskControl(label,id)
  return commit(owner+" "+label+" "+name,command,async()=>{await input.click();await option(name).click()})
}
async function state(name){
  await search("State")
  await choose("State",name)
}
function observe(owner,scope,verified,more={}){
  evidence.checks.push({id:"artwork-mask",owner,scope,field:"image.mask",verified,...more})
}
const same=(hash,description)=>until(async()=>await designRaster(page)===hash,description)
const changed=(hash,description)=>until(async()=>{const next=await designRaster(page);return next!==hash && next},description)
async function instance(owner,pattern){
  await select(owner)
  await assign(owner,pattern)
  const original=await expectMask("No Mask"),bytes=await lease.journal()
  const plain=await designRaster(page),shape=await canvas().getAttribute("data-button-frames")
  await original.click()
  assert.equal(await option("Vice City Logo Mask").isDisabled(),true)
  assert.match(await option("Vice City Logo Mask").getAttribute("aria-description"),/dimensions/)
  await original.fill("Mouse")
  const mouse=option("Mouse Mask")
  await mouse.locator('canvas[data-preview-kind="mask"]').waitFor()
  await mouse.hover()
  const masked=await changed(plain,"Mouse alpha clips the opaque Button pattern")
  assert.deepEqual(await lease.journal(),bytes)
  await original.press("Escape")
  await same(plain,"Cancel restores the opaque pattern")
  const before=await lease.store()
  const result=await setMask(owner,"Mouse Mask")
  assert.deepEqual(result.overrides[owner],{...before.overrides[owner],"image.mask":"FRONTEN1/mousea"})
  for(const id of Object.keys(before.overrides).filter(id=>id!==owner))assert.deepEqual(result.overrides[id],before.overrides[id])
  await same(masked,"Committed mask matches preview")
  assert.equal(await canvas().getAttribute("data-button-frames"),shape)
  await commit("Undo mask","set",()=>button(page,"Undo").click(),-1)
  await same(plain,"Undo restores source pixels")
  await commit("Redo mask","set",()=>button(page,"Redo").click())
  await same(masked,"Redo restores masked pixels")
  await expectMask("Mouse Mask")
  await field("image.mask").locator('canvas[data-preview-kind="mask"]').waitFor()
  await commit("Reset mask to creation","reset",()=>button(field("image.mask"),"Reset Mask to Creation Defaults").click())
  await same(plain,"Creation Reset restores source pixels")
  await state("Pressed")
  await assign(owner,"Vice City Logo","Pressed Button Image")
  await expectMask("Vice City Logo Mask","Pressed Mask","state.pressed.image.mask")
  const embedded=await designRaster(page)
  const explicit=await setMask(owner,"No Mask","set","Pressed Mask","state.pressed.image.mask")
  assert.equal(explicit.overrides[owner]["state.pressed.image.mask"],null)
  await same(embedded,"No Mask preserves intrinsic alpha")
  await state("Normal")
  observe(owner,"instance",["search","thumbnail","preview","cancel","setter","single-commit","undo-redo","scoped-reset","unchanged-bounds-and-hit","sibling-preserved","effective-state-image","intrinsic-alpha"],{plain,masked})
}
async function shared(first,pattern){
  const second=rows[1]
  await select(second)
  await assign(second,pattern)
  await setMask(second,"Mouse Mask")
  await tree(first).click({modifiers:["Control"]})
  const mixed=await maskControl()
  assert.equal(await mixed.getAttribute("placeholder"),"Mixed")
  const result=await setMask("Both Buttons","Mouse Mask")
  for(const owner of [first,second])assert.equal(result.overrides[owner]["image.mask"],"FRONTEN1/mousea")
  for(const owner of [first,second])observe(owner,"selection",["mixed","single-commit","setter"])
  const name="Masked Button",design=await create(first,name)
  await link(second,name)
  await select(second)
  await button(page,"Edit Shared").click()
  await expectMask("Mouse Mask")
  await setMask(design,"No Mask","shared-set")
  await instanceScope()
  await select(second)
  await maskControl()
  await button(field("image.mask"),"Reset Mask").click()
  await commit("Inherit shared No Mask","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  await expectMask("No Mask")
  await search("")
  evidence.step="Open linked definition for live mask preview"
  await button(page,"Edit Shared").click()
  const saved=await lease.journal(),plain=await designRaster(page)
  const input=await expectMask("No Mask")
  await input.click()
  await option("Mouse Mask").hover()
  const preview=await changed(plain,"Linked artwork consumes shared mask preview")
  assert.deepEqual(await lease.journal(),saved)
  await input.press("Escape")
  await same(plain,"Shared cancellation restores linked artwork")
  await setMask(design,"Mouse Mask","shared-set")
  await same(preview,"Shared mask commit")
  await instanceScope()
  await select(second)
  await expectMask("Mouse Mask")
  const bytes=await lease.journal(),pixels=await designRaster(page)
  await editor.close()
  await open()
  await select(second)
  await expectMask("Mouse Mask")
  await same(pixels,"Saved mask reopens with identical drawn pixels")
  assert.deepEqual(await lease.journal(),bytes)
  observe(second,"shared-definition",["scoped-reset","preview","cancel","linked-setter","reopen","design"],{design})
}
async function stock(){
  for(const owner of rows){
    await select(owner)
    const bytes=await lease.journal()
    await search("Button Image")
    assert.ok(await combo("Button Image").isEnabled())
    await search("Mask")
    assert.equal(await field("image.mask").count(),0)
    assert.deepEqual(await lease.journal(),bytes)
    evidence.checks.push({id:"source-mask-guard",owner,field:"image.mask",verified:["guarded","zero-writes"]})
  }
}
try{
  await open()
  await stock()
  const owner=await add("Menu Text Button")
  await select(owner)
  await assign(owner,"Vice City Logo")
  await expectMask("Vice City Logo Mask")
  const pattern=await importPattern()
  await instance(owner,pattern)
  await shared(owner,pattern)
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"button-artwork-mask-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
