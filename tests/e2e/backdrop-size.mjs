import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"backdrop-size-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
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
const input=label=>page.getByLabel(label,{exact:true}).and(page.locator("input:visible"))
const sizing=()=>field("layout.sizing").getByRole("combobox",{name:"Sizing",exact:true})
const handle=()=>page.locator('.design-selection[data-owner="'+backdrop+'"] [data-resize-handle="1,1"]')
async function setSizing(name){
  await search("Sizing")
  await commit("Choose "+name+" for Menu Backdrop","set",async()=>{
    await sizing().click();await page.getByRole("option",{name,exact:true}).click()
  })
}
async function axis(label,query="Size"){await search(query);return input(label)}
async function setNumber(label,value,query="Size"){
  const control=await axis(label,query)
  await control.fill(String(value));return commit("Set "+label+" to "+value,"set",()=>control.press("Enter"))
}
async function same(hash,name){await until(async()=>await designRaster(page)===hash,name)}
async function changed(hash,name){return until(async()=>{const next=await designRaster(page);return next!==hash && next},name)}
async function expectedBox(owner,x,y,width,height){
  await select(owner)
  await until(async()=>{
    const b=await selectionBounds(owner)
    return Object.entries({x,y,width,height}).every(([k,v])=>Math.abs(b[k]-v)<0.17)
  },"Expected projected "+owner+" box "+[x,y,width,height].join(", "))
}
async function checkLim(label,key,value,invalid){
  await search(label)
  const ctrl=input(label)
  if(!await ctrl.isVisible())await button(page,label.startsWith("Min")?"Minimum Size":"Maximum Size").click()
  const journal=await lease.journal(),pixels=await designRaster(page)
  await ctrl.fill(String(invalid));assert.equal(await ctrl.getAttribute("aria-invalid"),"true")
  await ctrl.press("Enter");await ctrl.press("Escape")
  assert.deepEqual(await lease.journal(),journal);await same(pixels,"Invalid limit leaves paint")
  const before=await lease.store()
  await ctrl.fill(String(value));assert.notEqual(await ctrl.getAttribute("aria-invalid"),"true")
  await same(pixels,"Preview constraint preserves the current size");assert.deepEqual(await lease.journal(),journal)
  await ctrl.press("Escape");assert.deepEqual(await lease.journal(),journal)
  await ctrl.fill(String(value))
  const state=await commit("Set "+label,"set",()=>ctrl.press("Enter"))
  assert.deepEqual(state.overrides,{...before.overrides,[backdrop]:{...before.overrides[backdrop],[key]:value}})
  await same(pixels,"A constraint preserves the current size")
  return state
}
function observe(key,steps,scope="instance",choices=[]){
  evidence.checks.push({id:"property-observations",owner:backdrop,field:key,scope,state:"normal",verified:steps,options:choices,listedOptions:choices})
}
try{
  await open();await size(1280,720);await chooseZoom(page,25)
  await select(backdrop,"Sizing")
  evidence.step="Find Backdrop Sizing"
  await until(async()=>await sizing().count()===1,evidence.step)
  assert.equal((await sizing().innerText()).trim(),"Content")
  const stock=await designRaster(page),baseline=await lease.store()
  const dimensions=baseline.originals[backdrop]
  assert.deepEqual([dimensions["layout.width"],dimensions["layout.height"]],[640,448])
  assert.equal(await handle().count(),0)
  const unopened=await lease.journal()
  await sizing().click()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(x=>x.trim()),["Content","Fixed"])
  await sizing().press("Escape")
  assert.deepEqual(await lease.journal(),unopened);await same(stock,"Cancel Sizing choice")
  await search("Size")
  for(const [label,reading] of [["Width","640"],["Height","448"]]){
    const pair=field("layout."+label.toLowerCase())
    assert.match(await pair.innerText(),new RegExp(reading))
    assert.equal(await pair.locator("input:not([readonly]):enabled").count(),0)
  }
  await setSizing("Fixed");await same(stock,"Fixed starts at the viewport reference size")
  assert.equal(await handle().count(),1)
  const tracked=[...["left","right","top","bottom"].map(side=>backdrop+"/frame/"+side),logo,main+"/heading",main+"/entry/0"]
  const stockBoxes={}
  for(const owner of tracked){await select(owner);stockBoxes[owner]=await selectionBounds(owner)}
  await select(backdrop)
  for(const [label,value] of [["Width",320.25],["Height",224]]){
    const previous=await lease.store(),bytes=await lease.journal(),pixels=await designRaster(page)
    const ctrl=await axis(label)
    await ctrl.fill("-1");assert.equal(await ctrl.getAttribute("aria-invalid"),"true")
    await ctrl.press("Enter");await ctrl.press("Escape")
    await same(pixels,"Reject negative "+label);assert.deepEqual(await lease.journal(),bytes)
    await ctrl.fill(String(value))
    const draft=await changed(pixels,"Preview fixed "+label)
    assert.deepEqual(await lease.journal(),bytes)
    await ctrl.press("Escape");await same(pixels,"Cancel "+label+" draft")
    await ctrl.fill(String(value))
    const saved=await commit("Commit the previewed "+label,"set",()=>ctrl.press("Enter"))
    assert.deepEqual(saved.overrides,{...previous.overrides,[backdrop]:{...previous.overrides[backdrop],["layout."+label.toLowerCase()]:value}})
    await same(draft,"Commit "+label+" preview")
  }
  await expectedBox(image,0,0,640.5,360);await expectedBox(backdrop,0,0,640.5,360)
  for(const owner of tracked){
    const b=stockBoxes[owner],sx=owner.startsWith(backdrop+"/")?320.25/640:1,sy=owner.startsWith(backdrop+"/")?0.5:1
    await expectedBox(owner,b.x*sx,b.y*sy,b.width*sx,b.height*sy)
  }
  await select(backdrop)
  const before=await designRaster(page),journal=await lease.journal()
  evidence.step="Reconnect Menu Backdrop with the same pointer sample"
  await editor.close();await open();await select(backdrop)
  await same(before,"Reopen fixed size");assert.deepEqual(await lease.journal(),journal)
  await select(backdrop)
  await tree(logo).click({modifiers:["Control"]});await search("Size")
  const mixed=input("Width")
  assert.equal(await mixed.inputValue(),"")
  await mixed.fill("200")
  const common=await commit("Size the backdrop and logo together","set",()=>mixed.press("Enter"))
  for(const owner of [backdrop,logo])assert.equal(common.overrides[owner]["layout.width"],200)
  await commit("Undo the common Width","set",()=>button(page,"Undo").click(),-1)
  await select(backdrop);await setNumber("Width",320)
  await select(backdrop,"Lock Aspect Ratio")
  const flag=page.getByRole("switch",{name:"Lock Aspect Ratio",exact:true})
  const fields=(await lease.store()).overrides
  assert.equal(await flag.getAttribute("aria-checked"),"false")
  const flagged=await commit("Lock aspect ratio","set",()=>flag.press("Space"))
  assert.equal(await flag.getAttribute("aria-checked"),"true")
  assert.equal(flagged.editor[backdrop]["layout.aspectLock"],1);assert.deepEqual(flagged.overrides,fields)
  await setNumber("Width",400);await expectedBox(backdrop,0,0,800,450)
  const lockBasis=await lease.store();assert.equal(lockBasis.overrides[backdrop]["layout.height"],280)
  for(const [label,key,value,invalid] of [["Min Width","layout.minWidth",160,-1],["Min Height","layout.minHeight",112,-1],
    ["Max Width","layout.maxWidth",480,159],["Max Height","layout.maxHeight",336,111]])await checkLim(label,key,value,invalid)
  const original=await designRaster(page),snap=await lease.journal()
  for(const [label,value] of [["Width",150],["Width",481],["Height",110],["Height",337]]){
    const constrained=await axis(label)
    await constrained.fill(String(value));assert.equal(await constrained.getAttribute("aria-invalid"),"true")
    await constrained.press("Escape");assert.deepEqual(await lease.journal(),snap);await same(original,"Reject out-of-bounds "+label)
  }
  const grip=await handle().boundingBox()
  assert.ok(grip,"Fixed root has an active lower-right handle")
  const x=grip.x+grip.width/2,y=grip.y+grip.height/2
  async function resizeGesture(){
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+110,y+110,{steps:6})
    return changed(original,"Preview clamped root resize")
  }
  const proposed=await resizeGesture()
  assert.deepEqual(await lease.journal(),snap)
  await page.keyboard.press("Escape");await page.mouse.up();await same(original,"Cancel constrained resize")
  assert.equal(await resizeGesture(),proposed)
  const resized=await commit("Resize the complete backdrop to its limit","resize-selection",()=>page.mouse.up())
  assert.deepEqual([resized.overrides[backdrop]["layout.width"],resized.overrides[backdrop]["layout.height"]],[480,336])
  assert.equal(resized.overrides[backdrop]["layout.x"]??0,0);assert.equal(resized.overrides[backdrop]["layout.y"]??0,0)
  await same(proposed,"Commit resize pixels");await expectedBox(image,0,0,960,540)
  await commit("Undo group resize","resize-selection",()=>button(page,"Undo").click(),-1);await same(original,"Undo resize pixels")
  await commit("Redo group resize","resize-selection",()=>button(page,"Redo").click());await same(proposed,"Redo resize pixels")
  const recovered=await lease.journal()
  evidence.step="Reconnect Menu Backdrop with the same pointer sample"
  await editor.close();await open();await select(backdrop)
  assert.deepEqual(await lease.journal(),recovered);await same(proposed,"Reopen the constrained, proportional resize")
  assert.equal((await lease.store()).editor[backdrop]["layout.aspectLock"],1)
  const frame=backdrop+"/frame/left"
  const toggle=()=>tree(frame).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock a framing polygon","lock",()=>toggle().click())
  await select(backdrop,"Size");assert.ok(await input("Width").isDisabled());assert.equal(await handle().count(),0)
  await search("");assert.ok(await button(page,"Reset to Original").isDisabled())
  await commit("Unlock the frame","lock",()=>toggle().click())
  await select(backdrop,"Lock Aspect Ratio")
  await commit("Reset aspect lock","reset",()=>button(page,"Reset Lock Aspect Ratio to Original").click())
  await commit("Undo aspect Reset","reset",()=>button(page,"Undo").click(),-1)
  assert.equal((await lease.store()).editor[backdrop]["layout.aspectLock"],1)
  await commit("Redo aspect Reset","reset",()=>button(page,"Redo").click())
  await select(backdrop)
  for(const [label,key] of [["Min Width","layout.minWidth"],["Min Height","layout.minHeight"],["Max Width","layout.maxWidth"],["Max Height","layout.maxHeight"]]){
    await search(label)
    if(!await input(label).isVisible())await button(page,label.startsWith("Min")?"Minimum Size":"Maximum Size").click()
    const limit=(await lease.store()).overrides[backdrop][key]
    const reset=await commit("Reset "+label,"reset",()=>button(page,"Reset "+label+" to Original").click())
    assert.equal(reset.overrides[backdrop][key],undefined)
    const undo=await commit("Undo "+label+" Reset","reset",()=>button(page,"Undo").click(),-1)
    assert.equal(undo.overrides[backdrop][key],limit)
    const redo=await commit("Redo "+label+" Reset","reset",()=>button(page,"Redo").click())
    assert.equal(redo.overrides[backdrop][key],undefined)
    observe(key,["control","effective-value","setter","invalid-recovery","scoped-reset","single-commit","geometry-guard","undo-redo","reopen","preview","cancel","sibling-preserved","design"])
  }
  await setNumber("Width",0)
  assert.equal(await handle().count(),0)
  await setSizing("Content");await same(stock,"Content restores the original viewport")
  await setSizing("Fixed")
  assert.equal((await lease.store()).overrides[backdrop]["layout.width"],0)
  await search("Size")
  await commit("Reset Width","reset",()=>button(page,"Reset Size Width to Original").click())
  await commit("Reset Height","reset",()=>button(page,"Reset Size Height to Original").click())
  await same(stock,"Source dimensions restored in Fixed")
  await search("Sizing")
  await commit("Reset Sizing","reset",()=>button(page,"Reset Sizing to Original").click())
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  await commit("Undo Sizing Reset","reset",()=>button(page,"Undo").click(),-1)
  assert.equal((await sizing().innerText()).trim(),"Fixed");assert.equal(await handle().count(),1)
  await commit("Redo Sizing Reset","reset",()=>button(page,"Redo").click())
  assert.equal((await sizing().innerText()).trim(),"Content");assert.equal(await handle().count(),0)
  observe("layout.sizing",["control","effective-value","setter","design","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved","cancel","dependent-fields"],"instance",["Content","Fixed"])
  for(const key of ["layout.width","layout.height"])observe(key,["control","effective-value","setter","design","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved","cancel","preview","invalid-recovery","derived"])
  observe("layout.aspectLock",["control","effective-value","setter","single-commit","geometry-guard","scoped-reset","undo-redo","reopen","sibling-preserved","design"],"editor",["Off","On"])
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"backdrop-size-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
