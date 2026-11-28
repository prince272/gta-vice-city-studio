import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(verifyStock=false){
  page=await editor.launch(path.join(directory,"image-size-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(verifyStock){
    const original=stockMainMenuRaster
    await same(original,"Original source raster before editing")
    evidence.stockRaster=original
  }
  for(const owner of [main,backdrop]){
    if(await tree(owner).getAttribute("aria-expanded")==="false")await tree(owner).locator(".disclosure").click()
  }
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-pointer-shown")==="true","Fixed pointer sample")
}
async function select(id,query=""){await tree(id).click();await search(query)}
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
async function size(w,h){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:w+" × "+h,exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-raster")===w+"x"+h,"Preview "+w+" × "+h)
}
async function selectionBounds(owner){
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const surface=document.querySelector("canvas.design-surface"),view=surface.getBoundingClientRect(),box=node.getBoundingClientRect()
    return {x:(box.left-view.left)*surface.width/view.width,y:(box.top-view.top)*surface.height/view.height,
      width:box.width*surface.width/view.width,height:box.height*surface.height/view.height}
  })
}

const dimension=k=>field("layout."+k.toLowerCase()).getByLabel(k,{exact:true}).and(page.locator("input"))
const sizing=()=>field("layout.sizing").getByRole("combobox",{name:"Sizing",exact:true})
const pixels=()=>designRaster(page)
async function same(hash,label){await until(async()=>await pixels()===hash,label)}
async function mode(name,command="set"){
  await search("Sizing");await sizing().click()
  return commit("Choose "+name+" sizing",command,()=>page.getByRole("option",{name,exact:true}).click())
}
const limits=[["Min Width","layout.minWidth",160,-1],["Min Height","layout.minHeight",112,-1],
  ["Max Width","layout.maxWidth",480,159],["Max Height","layout.maxHeight",336,111]]
async function number(label){return page.getByLabel(label,{exact:true}).and(page.locator("input:visible"))}
async function setBound(label,key,n,bad,shared=false){
  await search(label)
  const ctrl=await number(label)
  await ctrl.waitFor()
  const raw=await lease.journal(),before=await pixels()
  await ctrl.fill(String(bad));await ctrl.press("Enter");assert.equal(await ctrl.getAttribute("aria-invalid"),"true")
  await ctrl.press("Escape");assert.deepEqual(await lease.journal(),raw);await same(before,"Reject "+label)
  await ctrl.fill(String(n));await same(before,"Limit preview preserves authored dimensions")
  await ctrl.press("Escape");assert.deepEqual(await lease.journal(),raw)
  await ctrl.fill(String(n))
  const state=await commit("Set "+label,shared?"shared-set":"set",()=>ctrl.press("Enter"))
  if(!shared)assert.equal(state.overrides[image][key],n)
  await same(before,"Save limit without resizing")
}
function observation(owner,field,scope,verified,options=[]){
  evidence.checks.push({id:"property-observations",owner,field,scope,state:"normal",verified,options,listedOptions:options})
}
async function applyDesign(owner,name){
  await select(owner);await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  return commit("Link "+owner,"shared-apply",()=>button(page,"Apply Shared Design").click())
}
async function reflectedResize(){
  await select(image);await mode("Fixed")
  for(const [axis,n] of [["Width",320],["Height",224],["X",160],["Y",112]]){
    await search(axis==="X" || axis==="Y"?"Location":"Size")
    const ctrl=await number(axis);await ctrl.fill(String(n));await commit("Prepare child "+axis,"set",()=>ctrl.press("Enter"))
  }
  await select(backdrop,"Rotation")
  let ctrl=await number("Rotation");await ctrl.fill("90");await commit("Rotate size parent","set",()=>ctrl.press("Enter"))
  await select(backdrop,"Flip Horizontally");await commit("Reflect size parent","set",()=>field("transform.flipX").getByRole("switch").press("Space"))
  const left=backdrop+"/frame/left"
  async function clippedFrame(){
    await select(left,"Evaluated Bounds")
    const bounds=await field("source.bounds").locator("dd").innerText()
    assert.equal(bounds,"W 82 · H 448 px")
    assert.equal(await page.locator('.design-selection[data-owner="'+left+'"]').count(),0)
    return bounds
  }
  evidence.step="Inspect projected siblings after rotating and reflecting the group"
  await clippedFrame()
  const peers=[backdrop+"/frame/top",logo],peerBoxes=[]
  for(const id of peers)peerBoxes.push(await readBox(id))
  const originalBox=await readBox(image),before=await pixels(),raw=await lease.journal()
  const handle=()=>page.locator('.design-selection[data-owner="'+image+'"] [data-resize-handle="1,1"]')
  const at=await handle().boundingBox();assert.ok(at)
  const x=at.x+at.width/2,y=at.y+at.height/2
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+12,y+18,{steps:5})
  const draft=await until(async()=>{const p=await pixels();return p!==before && p},"Preview resized Image in reflected parent")
  assert.deepEqual(await lease.journal(),raw)
  const state=await commit("Resize in reflected parent","resize-selection",()=>page.mouse.up())
  const next=state.overrides[image],w=next["layout.width"],h=next["layout.height"]
  assert.ok(w>320 && h>224 && Math.abs(w/320-h/224)<0.0002)
  await same(draft,"Commit after inverse projection")
  const box=await selectionBounds(image)
  assert.ok(box.width>originalBox.width && box.height>originalBox.height)
  assert.ok(Math.abs(box.x-originalBox.x)<0.25 && Math.abs(box.y-originalBox.y)<0.25,JSON.stringify({box,originalBox}))
  for(const [i,id] of peers.entries())assert.deepEqual(await readBox(id),peerBoxes[i])
  await clippedFrame()
  await select(image);await commit("Reset reflected image size","reset",()=>button(page,"Reset to Original").click())
  await select(backdrop);await commit("Reset reflected parent","reset",()=>button(page,"Reset to Original").click())
}
async function sharedSizes(){
  const name="Shared image dimensions"
  await select(image)
  await tree(image).click({button:"right"});await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Create image definition","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  for(const key of ["layout.sizing","layout.width","layout.height"])assert.equal(created.sharedDesigns[design].baseline[key],undefined)
  await button(page,"Return to Properties").click()
  for(const owner of [image,logo])await applyDesign(owner,name)
  await select(main);await button(page,"Add Element").click()
  const inserted=await commit("Insert linked image","insert",()=>elementOption(page,"Add linked "+name).click())
  const added=inserted.history.at(-1).element
  assert.equal(inserted.overrides[added]["core.instance"].creation["image.source"],null)
  await select(added,"Image")
  const blank=await designRaster(page)
  const assigned=await commit("Assign connected artwork to the new Image","set",async()=>{
    await page.getByRole("combobox",{name:"Image",exact:true}).fill("Background")
    await page.getByRole("option",{name:"Background",exact:true}).click()
  })
  assert.equal(assigned.overrides[added]["image.source"],"FRONTEN1/background")
  assert.equal(assigned.overrides[image]["sp.backdrop.image.texture"],undefined)
  await until(async()=>await designRaster(page)!==blank,"Paint assigned artwork on the inserted Image")
  await select(image);await button(page,"Edit Shared").click();await search("Sizing")
  const raw=await lease.journal()
  await sizing().click();const names=(await page.getByRole("option").allTextContents()).map(s=>s.trim())
  assert.deepEqual(names,["Content","Fixed"])
  await sizing().press("Escape");assert.deepEqual(await lease.journal(),raw)
  await mode("Fixed","shared-set")
  for(const [axis,n] of [["Width",192],["Height",132]]){
    await search("Size");const input=dimension(axis),key="layout."+axis.toLowerCase()
    const before=await pixels(),bytes=await lease.journal()
    await input.fill("-1");await input.press("Enter");assert.equal(await input.getAttribute("aria-invalid"),"true");await input.press("Escape")
    assert.deepEqual(await lease.journal(),bytes)
    await input.fill(String(n));const draft=await until(async()=>{const p=await pixels();return p!==before && p},"Preview shared "+axis)
    await input.press("Escape");await same(before,"Cancel shared "+axis);assert.deepEqual(await lease.journal(),bytes)
    await input.fill(String(n))
    const changed=await commit("Set shared "+axis,"shared-set",()=>input.press("Enter"))
    assert.equal(changed.sharedDesigns[design].fields[key],n)
    for(const owner of [image,logo,added])assert.equal(changed.overrides[owner][key],undefined)
    await same(draft,"Shared dimension preview matches commit")
    await commit("Reset shared "+axis,"shared-reset",()=>button(page,"Reset "+axis+" to Creation Defaults").click());await same(before,"Reset shared "+axis)
    await commit("Undo shared dimension Reset","shared-reset",()=>button(page,"Undo").click(),-1);await same(draft,"Undo shared dimension Reset")
  }
  for(const [label,key,n,bad] of limits)await setBound(label,key,n,bad,true)
  const fixed=await pixels()
  for(const [label,key,n] of limits){
    await search(label);const input=await number(label)
    await input.waitFor()
    const reset=await commit("Reset shared "+label,"shared-reset",()=>button(page,"Reset "+label+" to Creation Defaults").click())
    assert.equal(reset.sharedDesigns[design].fields[key],undefined);await same(fixed,"Reset a shared size limit")
    const undo=await commit("Undo shared limit Reset","shared-reset",()=>button(page,"Undo").click(),-1)
    assert.equal(undo.sharedDesigns[design].fields[key],n)
  }
  await mode("Content","shared-set")
  const content=await pixels();assert.notEqual(content,fixed);await search("Size");assert.ok(await dimension("Width").isDisabled())
  await mode("Fixed","shared-set");await same(fixed,"Resume dormant Fixed dimensions")
  await commit("Reset shared Sizing","shared-reset",()=>button(page,"Reset Sizing to Creation Defaults").click())
  const mixedMode=await pixels();assert.notEqual(mixedMode,fixed)
  await commit("Undo shared Sizing Reset","shared-reset",()=>button(page,"Undo").click(),-1);await same(fixed,"Resume shared Fixed")
  await commit("Redo shared Sizing Reset","shared-reset",()=>button(page,"Redo").click());await same(mixedMode,"Restore instance sizing modes")
  await mode("Fixed","shared-set");await same(fixed,"Apply Fixed to all inheriting images")
  await button(page,"Editing Scope").click();await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  const bytes=await lease.journal();await editor.close();await open();assert.deepEqual(await lease.journal(),bytes)
  await same(fixed,"Reconnect shared dimensions")
  for(const owner of [image,logo,added]){
    await select(owner,"Sizing");assert.equal((await sizing().innerText()).trim(),"Fixed")
    observation(owner,"layout.sizing","shared-definition",["control","effective-value","setter","scoped-reset","single-commit","undo-redo","reopen","cancel","sibling-preserved","design","dependent-fields"],["Content","Fixed"])
    for(const [label,key,n] of limits){
      await search(label);const input=await number(label)
      await input.waitFor()
      assert.equal(Number(await input.inputValue()),n)
      observation(owner,key,"shared-definition",["control","effective-value","setter","scoped-reset","single-commit","undo-redo","reopen","cancel","invalid-recovery","preview","sibling-preserved","design"])
    }
    await search("Size")
    for(const [axis,n] of [["Width",192],["Height",132]]){
      const key="layout."+axis.toLowerCase(),input=dimension(axis)
      assert.equal(Number(await input.inputValue()),n)
      const old=await selectionBounds(owner)
      await input.fill(String(n+12));await commit("Override linked "+owner+" "+axis,"set",()=>input.press("Enter"))
      assert.notDeepEqual(await selectionBounds(owner),old)
      await button(field(key),"Reset Size "+axis).click()
      await commit("Resume shared dimension","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
      await same(fixed,"Restore inheriting image");assert.deepEqual(await selectionBounds(owner),old)
      observation(owner,key,"shared-definition",["control","effective-value","setter","preview","cancel","invalid-recovery","single-commit","scoped-reset","undo-redo","reopen","design","derived","sibling-preserved"])
    }
  }
}
async function readBox(id){await select(id);return selectionBounds(id)}
try{
  await open(true);await size(1280,720);await chooseZoom(page,25)
  const cropJournal=await lease.journal()
  await select(image,"Crop")
  for(const key of ["image.cropX","image.cropY","image.cropWidth","image.cropHeight"]){
    const input=field(key).getByRole("textbox")
    await input.waitFor()
    assert.equal(await input.evaluate(node=>!!node.closest(".property-axes") && !node.closest(".property-compound-body")),true)
  }
  for(const label of ["Crop Origin","Crop Size"])assert.equal(await button(page,label).count(),0)
  assert.deepEqual(await lease.journal(),cropJournal)
  evidence.checks.push({action:"Crop fields are directly editable in pairs",owner:image})
  const originalFrame=await pixels()
  await reflectedResize();await same(originalFrame,"Restore original group after reflected resize")
  await select(image,"Sizing")
  evidence.step="Find Background Image sizing in stopped Studio"
  await until(async()=>await sizing().count()===1,evidence.step)
  assert.equal((await sizing().innerText()).trim(),"Content")
  const baseline=await lease.store(),stock=await pixels()
  await search("Size")
  for(const [axis,n] of [["Width",640],["Height",448]]){
    const cell=field("layout."+axis.toLowerCase())
    assert.ok((await cell.innerText()).includes(String(n)))
    assert.equal(await cell.locator("input:not([readonly]):enabled").count(),0)
  }
  const root=await readBox(backdrop),sibling=await readBox(backdrop+"/frame/left")
  await select(image,"Sizing")
  await sizing().click()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(s=>s.trim()),["Content","Fixed"])
  const opening=await lease.journal()
  await sizing().press("Escape");assert.deepEqual(await lease.journal(),opening);await same(stock,"Cancel Sizing menu")
  await mode("Fixed")
  await search("Size Limits")
  for(const [label] of limits)await (await number(label)).waitFor()
  for(const label of ["Minimum Size","Maximum Size"])assert.equal(await button(page,label).count(),0)
  evidence.checks.push({action:"Size limits are directly editable in pairs",owner:image})
  for(const [axis,n] of [["Width",320.25],["Height",224]]){
    await search("Size");const ctrl=dimension(axis),before=await pixels(),raw=await lease.journal()
    assert.equal(Number(await ctrl.inputValue()),axis==="Width"?640:448)
    await ctrl.fill("-1");await ctrl.press("Enter");assert.equal(await ctrl.getAttribute("aria-invalid"),"true");await ctrl.press("Escape")
    assert.deepEqual(await lease.journal(),raw);await same(before,"Invalid size preserves paint")
    await ctrl.fill(String(n));const draft=await until(async()=>{const p=await pixels();return p!==before && p},"Preview "+axis)
    await ctrl.press("Escape");await same(before,"Cancel dimension");assert.deepEqual(await lease.journal(),raw)
    await ctrl.fill(String(n));const saved=await commit("Set child "+axis,"set",()=>ctrl.press("Enter"))
    assert.equal(saved.overrides[image]["layout."+axis.toLowerCase()],n);await same(draft,"Exact dimension preview")
  }
  assert.deepEqual(await readBox(backdrop),root);assert.deepEqual(await readBox(backdrop+"/frame/left"),sibling)
  const child=await readBox(image);assert.ok(Math.abs(child.width-640.5)<0.17 && Math.abs(child.height-360)<0.17)
  await select(image);await tree(logo).click({modifiers:["Control"]});await search("Size")
  const multi=dimension("Width");assert.equal(await multi.getAttribute("placeholder"),"Mixed")
  await multi.fill("288")
  const pair=await commit("Set selected image widths","set",()=>multi.press("Enter"))
  for(const id of [logo,image])assert.equal(pair.overrides[id]["layout.width"],288)
  await commit("Undo mixed widths","set",()=>button(page,"Undo").click(),-1)
  const aspect=()=>field("layout.aspectLock").getByRole("switch")
  await select(image,"Lock Aspect Ratio")
  await commit("Lock proportions","set",()=>aspect().press("Space"))
  await search("Size");await dimension("Width").fill("400")
  const proportional=await commit("Change locked width","set",()=>dimension("Width").press("Enter"))
  assert.ok(Math.abs(proportional.overrides[image]["layout.height"]-400*224/320.25)<=0.006)
  for(const [label,key,n,bad] of limits)await setBound(label,key,n,bad)
  await search("Size")
  const prior=await pixels(),savedBytes=await lease.journal()
  const handle=()=>page.locator('.design-selection[data-owner="'+image+'"] [data-resize-handle="1,1"]')
  const at=await handle().boundingBox();assert.ok(at)
  const x=at.x+at.width/2,y=at.y+at.height/2
  async function drag(){
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+100,y+100,{steps:6})
    return until(async()=>{const p=await pixels();return p!==prior && p},"Resize Background Image")
  }
  const draft=await drag();assert.deepEqual(await lease.journal(),savedBytes)
  await page.keyboard.press("Escape");await page.mouse.up();await same(prior,"Cancel constrained child resize")
  assert.equal(await drag(),draft)
  const resized=await commit("Resize Background Image to its limit","resize-selection",()=>page.mouse.up())
  assert.equal(resized.overrides[image]["layout.width"],480)
  assert.ok(resized.overrides[image]["layout.height"]<=336)
  await same(draft,"Commit constrained resize")
  const authored=await pixels(),raw=await lease.journal();await editor.close();await open();await select(image)
  await same(authored,"Reconnect Fixed image");assert.deepEqual(await lease.journal(),raw)
  assert.equal((await lease.store()).editor[image]["layout.aspectLock"],1)
  await select(image,"Lock Aspect Ratio")
  await commit("Restore unlocked aspect","reset",()=>button(page,"Reset Lock Aspect Ratio to Original").click())
  const toggle=()=>tree(backdrop).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock image parent","lock",()=>toggle().click())
  await select(image,"Size");assert.ok(await dimension("Width").isDisabled());assert.equal(await handle().count(),0)
  await commit("Unlock image parent","lock",()=>toggle().click())
  for(const [label,key] of limits){
    await search(label)
    const input=await number(label)
    await input.waitFor()
    const old=await lease.store(),n=old.overrides[image][key]
    const changed=await commit("Reset child "+label,"reset",()=>button(page,"Reset "+label+" to Original").click())
    assert.equal(changed.overrides[image][key],undefined)
    const restored=await commit("Undo child bound Reset","reset",()=>button(page,"Undo").click(),-1)
    assert.equal(restored.overrides[image][key],n)
    observation(image,key,"instance",["control","effective-value","setter","invalid-recovery","scoped-reset","single-commit","geometry-guard","undo-redo","reopen","preview","cancel","sibling-preserved","design"])
  }
  const beforeZero=await lease.store()
  await search("Width")
  await dimension("Width").fill("0")
  // The minimum prevents zero until that constraint is cleared.
  assert.equal(await dimension("Width").getAttribute("aria-invalid"),"true")
  await dimension("Width").press("Escape");assert.equal((await lease.store()).revision,beforeZero.revision)
  await select(image)
  await commit("Reset owned Image","reset",()=>button(page,"Reset to Original").click());await same(stock,"Restore stock")
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  await commit("Undo owned size Reset","reset",()=>button(page,"Undo").click(),-1);await same(authored,"Undo child size")
  await commit("Redo owned size Reset","reset",()=>button(page,"Redo").click());await same(stock,"Redo child size")
  for(const key of ["layout.width","layout.height"])observation(image,key,"instance",["control","effective-value","setter","invalid-recovery","scoped-reset","single-commit","undo-redo","reopen","preview","cancel","sibling-preserved","design","derived"])
  observation(image,"layout.sizing","instance",["control","effective-value","setter","scoped-reset","single-commit","undo-redo","reopen","cancel","sibling-preserved","design","dependent-fields"],["Content","Fixed"])
  observation(image,"layout.aspectLock","editor",["control","effective-value","setter","scoped-reset","single-commit","geometry-guard","reopen","sibling-preserved","design"],["Off","On"])
  await sharedSizes()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"image-size-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
