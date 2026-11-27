import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {focusInlineEdge} from "./edge-editor.mjs"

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
  page=await editor.launch(path.join(directory,"backdrop-padding-profile"))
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
const heading=main+"/heading",frames=["left","right","top","bottom"].map(side=>backdrop+"/frame/"+side)
const sides=["Left","Top","Right","Bottom"]
const inset=[16,28,32,56]
const key=side=>"layout.padding"+side
const group=()=>button(page,"Padding")
const control=side=>field(key(side)).locator('[data-slot="number-field-input"]')
async function inspect(){
  await select(backdrop,"Padding")
  evidence.step="Find Padding on Menu Backdrop"
  await until(async()=>await group().count()===1,evidence.step)
  if(await group().getAttribute("aria-expanded")==="false")await group().click()
  await control("Left").waitFor()
}
async function pixels(expected,action){await until(async()=>await designRaster(page)===expected,action)}
async function boxFor(id){
  await select(id)
  return selectionBounds(id)
}
async function boxNear(id,expected){
  await select(id)
  await until(async()=>{
    const bounds=await selectionBounds(id)
    return Object.keys(expected).every(k=>Math.abs(bounds[k]-expected[k])<0.2)
  },"Check the projected bounds of "+id)
}
async function sizing(name){
  await select(backdrop,"Sizing")
  await field("layout.sizing").getByRole("combobox").click()
  return commit("Set backdrop sizing to "+name,"set",()=>page.getByRole("option",{name,exact:true}).click())
}
async function applyEdge(side,value){
  await inspect()
  const spin=control(side),before=await lease.journal(),base=await designRaster(page)
  await spin.fill("-1");await spin.press("Enter")
  assert.equal(await spin.getAttribute("aria-invalid"),"true")
  await spin.press("Escape")
  assert.deepEqual(await lease.journal(),before);await pixels(base,"Cancel invalid "+side)
  await spin.fill(String(value))
  const draft=await until(async()=>{const next=await designRaster(page);return next!==base && next},"Preview fixed "+side)
  assert.deepEqual(await lease.journal(),before)
  await spin.press("Escape");await pixels(base,"Cancel valid "+side)
  await spin.fill(String(value));await pixels(draft,"Repeat the padding draft")
  const state=await commit("Set Padding "+side,"set",()=>spin.press("Enter"))
  assert.equal(state.overrides[backdrop][key(side)],value)
  await pixels(draft,"Commit "+side)
  return draft
}
try{
  await open();await size(1280,720);await chooseZoom(page,25);await inspect()
  const baseline=await lease.store(), original=await designRaster(page)
  for(const side of sides)assert.equal(Number(await control(side).inputValue()),0)
  const references={}
  for(const part of [image,...frames,logo,heading])references[part]=await boxFor(part)
  await inspect()
  const beforeDisclosure=await lease.journal()
  await group().press("Space");assert.equal(await group().getAttribute("aria-expanded"),"false")
  await group().press("Enter");assert.equal(await group().getAttribute("aria-expanded"),"true")
  assert.deepEqual(await lease.journal(),beforeDisclosure)
  const contentEditor=await focusInlineEdge(page,page.getByRole("region",{name:"Selected properties"}),"Padding","Left")
  await contentEditor.input.fill("16")
  await commit("Inset the native Content group from the left","set",()=>contentEditor.input.press("Enter"))
  await contentEditor.close()
  await boxNear(backdrop,{x:0,y:0,width:1312,height:720})
  await boxNear(image,{x:32,y:0,width:1248,height:720})
  await boxNear(logo,references[logo]);await boxNear(heading,references[heading])
  const contentRaster=await designRaster(page);assert.notEqual(contentRaster,original)
  await inspect();await commit("Reset native Content inset","reset",()=>button(page,"Reset Padding Left to Original").click())
  await pixels(original,"Original content");await sizing("Fixed");await pixels(original,"Reference fixed dimensions")
  let painted=original
  for(const [i,side] of sides.entries()){
    painted=await applyEdge(side,inset[i])
    await inspect()
    const cleared=await commit("Reset Padding "+side,"reset",()=>button(page,"Reset Padding "+side+" to Original").click())
    assert.equal(cleared.overrides[backdrop][key(side)],undefined)
    await commit("Undo Padding "+side+" Reset","reset",()=>button(page,"Undo").click(),-1)
    await pixels(painted,"Undo restores the padded image and frames")
    await commit("Redo Padding "+side+" Reset","reset",()=>button(page,"Redo").click())
    await control(side).fill(String(inset[i]))
    await commit("Restore Padding "+side,"set",()=>control(side).press("Enter"))
  }
  const inner={x:32,y:45,width:1184,height:585}
  await boxNear(backdrop,{x:0,y:0,width:1280,height:720})
  for(const owner of [image,...frames]){
    const source=references[owner]
    await boxNear(owner,{x:inner.x+source.x*inner.width/1280,y:inner.y+source.y*inner.height/720,
      width:source.width*inner.width/1280,height:source.height*inner.height/720})
  }
  for(const owner of [logo,heading])await boxNear(owner,references[owner])
  const stored=await lease.store()
  assert.deepEqual(Object.fromEntries(Object.entries(stored.overrides).filter(([id])=>id!==backdrop)),baseline.overrides)
  assert.deepEqual(stored.originals,baseline.originals)
  const journal=await lease.journal()
  await editor.close();await open();await inspect()
  assert.deepEqual(await lease.journal(),journal);await pixels(painted,"Reconnect source backdrop with four insets")
  for(const [i,side] of sides.entries())assert.equal(Number(await control(side).inputValue()),inset[i])
  await tree(heading).click({modifiers:["Control"]});await search("Padding")
  if(await group().getAttribute("aria-expanded")==="false")await group().click()
  assert.equal(await control("Left").getAttribute("placeholder"),"Mixed")
  await control("Left").fill("12.25")
  const multi=await commit("Set root and heading padding together","set",()=>control("Left").press("Enter"))
  for(const owner of [backdrop,heading])assert.equal(multi.overrides[owner][key("Left")],12.25)
  await commit("Undo mixed padding","set",()=>button(page,"Undo").click(),-1)
  const toggle=()=>tree(image).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock Background Image","lock",()=>toggle().click())
  await inspect();assert.ok(await control("Left").isDisabled())
  assert.ok(await button(page,"Edit Left Edge").isDisabled(),"Locked backdrop parts protect the visual editor")
  await search("");assert.ok(await button(page,"Reset to Original").isDisabled())
  await commit("Unlock Background Image","lock",()=>toggle().click())
  await inspect();await control("Right").fill("640")
  await commit("Collapse the remaining content width","set",()=>control("Right").press("Enter"))
  await select(image)
  await until(async()=>await page.locator('.design-selection[data-owner="'+image+'"]').count()===0,"Empty content has no source Image outline")
  await boxNear(logo,references[logo])
  await select(backdrop);await commit("Restore all original root fields","reset",()=>button(page,"Reset to Original").click())
  await pixels(original,"Original raster after scoped Reset")
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  for(const side of sides)evidence.checks.push({id:"property-observations",field:key(side),owner:backdrop,state:"normal",scope:"instance",
    verified:["control","effective-value","setter","design","single-commit","preview","invalid-recovery","cancel","scoped-reset","undo-redo","reopen","sibling-preserved"]})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"backdrop-padding-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
