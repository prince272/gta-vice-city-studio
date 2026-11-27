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
  page=await editor.launch(path.join(directory,"button-artwork-layout-profile"))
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
const keys={"Image Fit":"image.fit","Horizontal Alignment":"image.alignX","Vertical Alignment":"image.alignY",
  "Crop Width":"image.cropWidth","Crop Height":"image.cropHeight","Crop X":"image.cropX","Crop Y":"image.cropY"}
const raster=()=>designRaster(page)
async function choose(label,name){
  await combo(label).click()
  await option(name).click()
}
async function assign(owner,name,label="Button Image"){
  await search("Button Image")
  return commit(owner+" "+label+" "+name,"set",()=>choose(label,name))
}
async function control(label){
  evidence.step="Read "+label
  await search(label)
  const row=field(keys[label])
  await until(async()=>await row.count()===1,evidence.step)
  return label.startsWith("Crop ")?row.getByLabel(label,{exact:true}).and(page.locator(':not([aria-hidden="true"])')):row.getByRole("combobox")
}
async function editValue(owner,label,value,command="set"){
  const node=await control(label)
  if(typeof value==="number"){
    await node.fill(String(value))
    return commit(owner+" "+label+" "+value,command,()=>node.press("Enter"))
  }
  return commit(owner+" "+label+" "+value,command,async()=>{
    await node.press("Enter")
    await option(value).press("Enter")
  })
}
const same=(pixels,action)=>until(async()=>await raster()===pixels,action)
const different=(pixels,action)=>until(async()=>{const value=await raster();return value!==pixels && value},action)
function observe(owner,scope,label,verified,more={}){
  evidence.checks.push({id:"artwork-layout",owner,scope,field:keys[label],verified,...more})
}
async function importPattern(){
  const name="button-layout-pattern.png",file=path.resolve(directory,name)
  const data=await page.evaluate(()=>{
    const image=document.createElement("canvas")
    image.width=64;image.height=48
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
  await commit("Import 64 by 48 RGB pattern","image-import",async()=>{
    const folder=promisify(execFile)("python",["tests/e2e/folder_picker.py",String(await editor.processId()),"select",file,"Import Image"],{windowsHide:true,timeout:22000})
    await Promise.all([folder,button(page,"Import Image").click()])
  })
  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  return name
}
async function crop(owner){
  const shape=await canvas().getAttribute("data-button-frames")
  for(const [label,baseline,value] of [["Crop Width",64,10],["Crop Height",48,4],["Crop X",0,5],["Crop Y",0,7]]){
    const node=await control(label),pixels=await raster(),bytes=await lease.journal()
    assert.equal(await node.inputValue(),String(baseline))
    await node.fill("3.5")
    assert.equal(await node.getAttribute("aria-invalid"),"true")
    await same(pixels,"Fractional texel rejected")
    await node.press("Escape")
    await node.fill(String(value))
    const preview=await different(pixels,label+" previews a new source region")
    assert.deepEqual(await lease.journal(),bytes)
    await node.press("Escape")
    await same(pixels,"Canceled "+label)
    const result=await editValue(owner,label,value)
    assert.equal(result.overrides[owner][keys[label]],value)
    await same(preview,"Saved crop publishes preview pixels")
    assert.equal(await canvas().getAttribute("data-button-frames"),shape)
    observe(owner,"instance",label,["unit","range","validation","preview","cancel","setter","single-commit","design","unchanged-bounds-and-hit"])
  }
  const saved=await raster()
  await commit("Undo Crop Y","set",()=>button(page,"Undo").click(),-1)
  await different(saved,"Undo restores prior region")
  await commit("Redo Crop Y","set",()=>button(page,"Redo").click())
  await same(saved,"Redo restores final crop pixels")
}
async function fitting(owner){
  await search("Image Layout")
  for(const label of ["Horizontal Alignment","Vertical Alignment"])assert.equal(await field(keys[label]).count(),0)
  const trigger=await control("Image Fit")
  await trigger.press("Enter")
  assert.deepEqual(await page.getByRole("option").allInnerTexts(),["Fit","Fill/Crop","Stretch","Center","Tile"])
  await page.keyboard.press("Escape")
  let prior=await raster()
  for(const name of ["Fit","Fill/Crop","Stretch","Center","Tile"]){
    await editValue(owner,"Image Fit",name)
    prior=await different(prior,name+" changes sampling in the existing destination")
  }
  await editValue(owner,"Image Fit","Center")
  for(const [label,start,end] of [["Horizontal Alignment","Left","Right"],["Vertical Alignment","Top","Bottom"]]){
    const centered=await raster()
    await editValue(owner,label,start)
    const leading=await different(centered,label+" shifts the crop toward its first edge")
    await editValue(owner,label,end)
    const trailing=await different(leading,label+" shifts the crop toward its last edge")
    assert.notEqual(trailing,centered)
    await editValue(owner,label,label==="Horizontal Alignment"?"Center":"Middle")
    await same(centered,"Restore center alignment")
    observe(owner,"instance",label,["control","setter","design","single-commit"],{leading,trailing})
  }
  observe(owner,"instance","Image Fit",["control","setter","design","single-commit"],{options:["Fit","Fill/Crop","Stretch","Center","Tile"]})
}
async function constraints(owner){
  await search("State")
  await choose("State","Pressed")
  await assign(owner,"Mouse","Pressed Button Image")
  const unchanged=await lease.journal()
  await (await control("Image Fit")).press("Enter")
  assert.equal(await option("Tile").isDisabled(),true)
  assert.match(await option("Tile").getAttribute("aria-description"),/repeatable/)
  await page.keyboard.press("Escape")
  const width=await control("Crop Width")
  await width.fill("28")
  assert.equal(await width.getAttribute("aria-invalid"),"true")
  await width.press("Escape")
  assert.deepEqual(await lease.journal(),unchanged)
  await search("State")
  await choose("State","Normal")
}
async function scopes(first,second,image){
  await select(second)
  await assign(second,image)
  await tree(first).click({modifiers:["Control"]})
  const width=await control("Crop Width")
  assert.equal(await width.getAttribute("placeholder"),"Mixed")
  const multi=await editValue(first+" and "+second,"Crop Width",8)
  for(const owner of [first,second])assert.equal(multi.overrides[owner]["image.cropWidth"],8)
  for(const owner of [first,second])observe(owner,"selection","Crop Width",["mixed","setter","single-commit"])
  const name="Button layout",design=await create(first,name)
  await link(second,name)
  await select(second)
  await button(page,"Edit Shared").click()
  await editValue(design,"Crop Width",6,"shared-set")
  await editValue(design,"Image Fit","Fit","shared-set")
  await editValue(design,"Horizontal Alignment","Right","shared-set")
  await editValue(design,"Vertical Alignment","Top","shared-set")
  await instanceScope()
  await select(second)
  await control("Crop Width")
  await button(field("image.cropWidth"),"Reset Crop Width").click()
  await commit("Inherit linked source crop","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(await (await control("Crop Width")).inputValue(),"6")
  const bytes=await lease.journal(),pixels=await raster()
  await editor.close()
  await open()
  await select(second)
  assert.equal(await (await control("Crop Width")).inputValue(),"6")
  await same(pixels,"Shared region reopens exactly")
  assert.deepEqual(await lease.journal(),bytes)
  observe(second,"shared-definition","Crop Width",["setter","scoped-reset","reopen","design"])
}
async function stock(){
  for(const owner of rows){
    await select(owner)
    await search("Image Layout")
    const bytes=await lease.journal()
    for(const [label,key] of Object.entries(keys)){
      assert.equal(await field(key).count(),0,label)
      evidence.checks.push({id:"source-layout-guard",owner,field:key,verified:["guarded","zero-writes"]})
    }
    assert.deepEqual(await lease.journal(),bytes)
  }
}
try{
  await open()
  await stock()
  const authored=await add("Button")
  const pattern=await importPattern()
  for(const owner of [authored,rows[0]]){
    await select(owner)
    await assign(owner,"Background")
    assert.equal((await (await control("Image Fit")).innerText()).trim(),"Stretch")
    await assign(owner,pattern)
    await crop(owner)
    await fitting(owner)
    await constraints(owner)
  }
  await scopes(authored,rows[1],pattern)
  evidence.outcome="Passed"
  delete evidence.step

}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"button-artwork-layout-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
