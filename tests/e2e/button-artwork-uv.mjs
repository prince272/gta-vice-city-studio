import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {parseDictionary} from "./authored-dictionary.mjs"
import {captureFrame,retainFrame} from "./design-frame.mjs"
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
  page=await editor.launch(path.join(directory,"button-artwork-uv-profile"))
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
const coords=Object.entries({topLeft:"Top Left",topRight:"Top Right",bottomLeft:"Bottom Left",bottomRight:"Bottom Right"})
  .flatMap(([id,corner])=>["U","V"].map(axis=>({key:"uv."+id+axis,name:corner+" "+axis,
    initial:Number(axis==="U"?id.endsWith("Right"):id.startsWith("bottom"))})))
const multiValue=coord=>coord.initial?0.87:0.13
const sharedValue=coord=>coord.initial?0.73:0.27
const combo=name=>page.getByRole("combobox",{name,exact:true})
const option=name=>page.getByRole("option",{name,exact:true})
const raster=()=>designRaster(page)
const frames=async()=>JSON.parse(await canvas().getAttribute("data-button-frames"))
async function choose(label,value){
  await combo(label).click()
  await option(value).click()
}
async function assign(owner,name,label="Button Image"){
  await search("Button Image")
  return commit("Assign "+name+" to "+owner+" "+label,"set",()=>choose(label,name))
}
async function address(owner,value,command="set"){
  await search("Texture Addressing")
  return commit(owner+" addressing "+value,command,()=>choose("Texture Addressing",value))
}
async function control(coord){
  evidence.step="Inspect "+coord.name
  await search(coord.name)
  const input=field(coord.key).getByLabel(coord.name,{exact:true}).and(page.locator(':not([aria-hidden="true"])'))
  await until(async()=>await input.count()===1,evidence.step)
  return input
}
async function same(pixels,action){await until(async()=>await raster()===pixels,action)}
async function changed(pixels,action){return until(async()=>{const next=await raster();return next!==pixels && next},action)}
function observe(owner,scope,coord,verified,details={}){
  evidence.checks.push({id:"artwork-uv",owner,scope,field:coord.key,verified,...details})
}
async function number(owner,coord,value,command="set"){
  const input=await control(coord)
  await input.fill(String(value))
  return commit(owner+" "+coord.name+" "+value,command,()=>input.press("Enter"))
}
async function eachCorner(owner){
  const resetTarget=rows.includes(owner)?"Original":"Creation Defaults"
  for(const coord of coords){
    const input=await control(coord)
    const baseline=await raster(),geometry=await frames(),bytes=await lease.journal()
    assert.equal(await input.inputValue(),String(coord.initial))
    await input.fill(coord.initial?"-0.001":"1.001")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await same(baseline,"Invalid coordinate leaves artwork alone")
    await input.press("Escape")
    const entered=coord.initial?"0.654":"0.346",expected=coord.initial?0.65:0.35
    await input.fill(entered)
    const preview=await changed(baseline,coord.name+" previews the remapped texels")
    assert.deepEqual(await lease.journal(),bytes)
    await input.press("Escape")
    await same(baseline,"Escape restores original coordinates")
    const before=await lease.store()
    const committed=await number(owner,coord,entered)
    assert.deepEqual(committed.overrides,{...before.overrides,[owner]:{...before.overrides[owner],[coord.key]:expected}})
    await same(preview,"Entered coordinate matches preview")
    assert.deepEqual(await frames(),geometry)
    if(coord===coords[0]){
      const saved=await lease.journal()
      await editor.close()
      await open()
      await select(owner)
      await control(coord)
      await same(preview,"Saved UV reopens with the same pixels")
      assert.deepEqual(await lease.journal(),saved)
      await commit("Undo first corner","set",()=>button(page,"Undo").click(),-1)
      await same(baseline,"Undo restores UV")
      await commit("Redo first corner","set",()=>button(page,"Redo").click())
      await same(preview,"Redo restores UV")
    }
    await commit("Reset "+coord.name,"reset",()=>button(field(coord.key),"Reset "+coord.name+" to "+resetTarget).click())
    await same(baseline,"Reset restores original mapping")
    observe(owner,"instance",coord,["control","preview","cancel","validation","rounding","setter","single-commit","scoped-reset","sibling-preserved","unchanged-bounds-and-hit"],{baseline,preview})
  }
}
async function clampGuard(owner){
  const bytes=await lease.journal(),paint=await raster()
  await search("Texture Addressing")
  await combo("Texture Addressing").click()
  assert.ok(await option("Clamp").isDisabled())
  assert.match(await option("Clamp").getAttribute("aria-description"),/0 and 1/)
  await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(),bytes)
  await same(paint,"Declined Clamp preserves sampling")
  evidence.checks.push({owner,action:"Clamp unavailable with a repeated UV"})
}
async function selected(first,second){
  await select(first)
  await address(first,"Wrap")
  const baseline=await raster()
  await number(first,coords[0],-1.24)
  await changed(baseline,"Wrapped coordinate changes the Button texture")
  await clampGuard(first)
  await tree(second).click({modifiers:["Control"]})
  const mixed=await control(coords[0])
  assert.equal(await mixed.getAttribute("placeholder"),"Mixed")
  await mixed.fill("-1.5")
  assert.equal(await mixed.getAttribute("aria-invalid"),"true")
  await mixed.press("Escape")
  for(const coord of coords){
    const result=await number(first+" and "+second,coord,multiValue(coord))
    for(const id of [first,second])assert.equal(result.overrides[id][coord.key],multiValue(coord))
    for(const owner of [first,second])observe(owner,"selection",coord,["control","setter","single-commit"])
  }
}
async function retainSharedArtwork(design,users,stage){
  const record=await lease.store()
  const definition=record.sharedDesigns[design]
  const linked=Object.keys(record.overrides).filter(id=>record.overrides[id]["core.shared"]===design)
  assert.deepEqual(linked.sort(),[...users].sort())
  const frame=await captureFrame(canvas())
  assert.equal(Number(frame.metadata.designRevision),record.revision)
  const draws=JSON.parse(frame.metadata.buttonFrames)
  const wording=parseDictionary(await fs.readFile(path.join(lease.folder(),".vice-city-studio/assets/TEXT/american.gxt")))
  const owners=users.map(id=>{
    const local=record.overrides[id],bounds=draws[id].bounds
    assert.ok(bounds.width>0 && bounds.height>0)
    const artwork=local["button.art"]??definition.fields["button.art"],captionKey=local["text.sharedCaptionKey"]
    assert.equal(artwork,"FRONTEN1/background")
    assert.equal(wording[captionKey],"Button")
    return {id,bounds,artwork,captionKey,wording:wording[captionKey]}
  })
  assert.equal(new Set(owners.map(owner=>owner.captionKey)).size,users.length)
  await retainFrame(output,evidence,"uv-inheritance-"+stage+".png",frame,{stage,design,owners,
    caption:definition.content["text.caption"],journalRevision:record.revision})
  return frame.sha256
}
async function shared(first,second){
  await select(second)
  await assign(second,"Background")
  const name="Button coordinates",design=await create(first,name)
  await link(second,name)
  const peer=await add("Button")
  await link(peer,name)
  await select(peer)
  await button(page,"Edit Shared").click()
  for(const coord of coords){
    const input=await control(coord)
    assert.equal(await input.inputValue(),String(multiValue(coord)))
    const before=await raster(),bytes=await lease.journal()
    await input.fill(String(sharedValue(coord)))
    const preview=await changed(before,"Linked Button previews shared "+coord.name)
    assert.deepEqual(await lease.journal(),bytes)
    await input.press("Escape")
    await same(before,"Cancel shared UV")
    const result=await number(design,coord,sharedValue(coord),"shared-set")
    assert.equal(result.sharedDesigns[design].fields[coord.key],sharedValue(coord))
    await same(preview,"Commit publishes the preview on the linked Button")
    observe(peer,"shared-definition",coord,["control","setter","single-commit","design","preview","cancel"],{design})
  }
  await instanceScope()
  await select(second)
  for(const coord of coords){
    await control(coord)
    await button(field(coord.key),"Reset "+coord.name).click()
    await commit("Inherit "+coord.name,"reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
    assert.equal(await (await control(coord)).inputValue(),String(sharedValue(coord)))
  }
  const users=[second,peer]
  const pixels=await retainSharedArtwork(design,users,"saved"),bytes=await lease.journal()
  await editor.close()
  await open()
  await select(second)
  for(const coord of coords){
    assert.equal(await (await control(coord)).inputValue(),String(sharedValue(coord)))
    observe(second,"instance",coord,["scoped-reset","reopen"],{design})
  }
  try{await same(pixels,"All inherited UVs reopen")}
  finally{await retainSharedArtwork(design,users,"reopened")}
  await select(peer)
  for(const coord of coords){
    assert.equal(await (await control(coord)).inputValue(),String(sharedValue(coord)))
    observe(peer,"instance",coord,["reopen"],{design})
  }
  assert.deepEqual(await lease.journal(),bytes)
}
async function stateImage(owner){
  await select(owner)
  await search("State")
  await choose("State","Pressed")
  await assign(owner,"Mouse","Pressed Button Image")
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Pressed",exact:true}).click()
  await until(async()=>(await frames())[owner]?.state==="pressed","Paint pressed artwork")
  const pixels=await raster()
  await number(owner,coords[0],0.45)
  await changed(pixels,"UV edit remaps the resolved Pressed image")
  observe(owner,"instance",coords[0],["design","state-image"],{state:"pressed"})
}
async function stockGuards(){
  for(const id of rows){
    await select(id)
    const saved=await lease.journal()
    await search("Texture Mapping")
    for(const coord of coords){
      assert.equal(await field(coord.key).count(),0)
      evidence.checks.push({id:"source-uv-guard",owner:id,field:coord.key,verified:["guarded","zero-writes"]})
    }
    assert.deepEqual(await lease.journal(),saved)
  }
}
try{
  await open()
  await stockGuards()
  const first=await add("Button")
  await select(first)
  await assign(first,"Background")
  await eachCorner(first)
  const stock=rows[0]
  await select(stock)
  await assign(stock,"Background")
  await eachCorner(stock)
  await search("Image Fit")
  await commit("Tile a stock Button Image","set",()=>choose("Image Fit","Tile"))
  await tree(first).click({modifiers:["Control"]})
  const saved=await lease.journal()
  for(const coord of coords){
    assert.equal(await (await control(coord)).inputValue(),String(coord.initial))
    observe(stock,"selection",coord,["common-value"],{fit:["Tile","Stretch"],address:"Clamp"})
  }
  assert.deepEqual(await lease.journal(),saved)
  const second=rows[1]
  await select(second)
  await assign(second,"Mouse")
  await selected(first,second)
  await shared(first,second)
  // The shared design uses Wrap. Give the pressed-image owner a local Clamp sampler.
  await select(second)
  await address(second,"Clamp")
  await stateImage(second)
  evidence.outcome="Passed"
  delete evidence.step

}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"button-artwork-uv-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
