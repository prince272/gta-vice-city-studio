import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {dragRotation} from "./rotation-gesture.mjs"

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
  page=await editor.launch(path.join(directory,"caption-transforms-profile"))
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
async function previewInteraction(enabled){
  await button(page,"View Options").click()
  const item=page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true})
  if((await item.getAttribute("aria-checked")==="true")!==enabled)await item.click()
  else await item.press("Escape")
}
const rotation="transform.rotation", flipX="transform.flipX", flipY="transform.flipY"
const labels={[rotation]:"Rotation",[flipX]:"Flip Horizontally",[flipY]:"Flip Vertically"}
const same=(pixels,why)=>until(async()=>await designRaster(page)===pixels,why)
const changed=(pixels,why)=>until(async()=>{const next=await designRaster(page);return next!==pixels && next},why)
const outline=id=>page.locator('.design-selection[data-owner="'+id+'"]')
async function control(id){
  evidence.step="Find "+labels[id]
  await search(labels[id])
  await until(async()=>await field(id).count()===1,evidence.step)
  return id===rotation?field(id).getByLabel(labels[id],{exact:true}).and(page.locator(':not([aria-hidden="true"])')):
    field(id).getByRole("switch",{name:labels[id],exact:true})
}
function observe(owner,id,scope,verified,extra={}){
  evidence.checks.push({id:"caption-transform",owner,field:id,scope,state:"normal",verified,...extra})
}
async function setAngle(angle,command="set"){
  const input=await control(rotation)
  await input.fill(String(angle))
  return commit("Commit angle "+angle,command,()=>input.press("Enter"))
}
async function reset(id,target,command){
  await search(labels[id])
  return commit("Reset "+labels[id]+" to "+target,command,()=>button(field(id),"Reset "+labels[id]+" to "+target).click())
}
async function member(owner,id,scope="instance"){
  await select(owner)
  if(scope==="shared-definition")await button(page,"Edit Shared").click()
  const shared=scope==="shared-definition",command=shared?"shared-set":"set",resetCommand=shared?"shared-reset":"reset"
  const input=await control(id),before=await lease.store(),bytes=await lease.journal(),plain=await designRaster(page)
  const siblings=rows.filter(row=>row!==owner), frames=()=>canvas().evaluate(c=>JSON.parse(c.dataset.buttonFrames))
  const originalFrames=await frames()
  let after,edited
  const facets=["control","effective-value","setter","design","single-commit","sibling-preserved","scoped-reset","undo-redo","reopen"]
  if(id===rotation){
    assert.equal(Number(await input.inputValue()),0)
    await input.fill("361")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await same(plain,"Invalid angle preserves the caption")
    await input.press("Escape");await input.fill("29.876")
    const draft=await changed(plain,"Rotation changes caption pixels")
    assert.deepEqual(await lease.journal(),bytes)
    await input.press("Escape");await same(plain,"Cancel returns original pixels")
    after=await setAngle("29.876",command)
    await same(draft,"Rounded angle matches the preview");edited=draft
    assert.equal(await input.inputValue(),"29.88")
    facets.push("invalid-recovery","preview","cancel")
  }else{
    assert.equal(await input.getAttribute("aria-checked"),"false")
    after=await commit("Enable "+labels[id],command,()=>input.press("Space"))
    assert.equal(await input.getAttribute("aria-checked"),"true")
    edited=await changed(plain,"Flip changes caption pixels")
  }
  if(shared)assert.deepEqual(before.overrides,after.overrides)
  else{
    assert.deepEqual(after.overrides[owner],{...before.overrides[owner],[id]:id===rotation?29.88:1})
    for(const sibling of siblings)assert.deepEqual(after.overrides[sibling],before.overrides[sibling])
  }
  for(const sibling of siblings)assert.deepEqual((await frames())[sibling]?.bounds,originalFrames[sibling]?.bounds)
  const committed=await lease.journal()
  await editor.close();await open();await select(owner)
  if(shared)await button(page,"Edit Shared").click()
  const reopened=await control(id)
  if(id===rotation)assert.equal(await reopened.inputValue(),"29.88")
  else assert.equal(await reopened.getAttribute("aria-checked"),"true")
  assert.deepEqual(await lease.journal(),committed);await same(edited,"Saved transformed pixels reopen")
  await reset(id,shared?"Creation Defaults":"Original",resetCommand)
  await same(plain,"Reset restores pixels")
  await commit("Undo "+labels[id],resetCommand,()=>button(page,"Undo").click(),-1)
  await same(edited,"Undo restores transformed pixels")
  await commit("Redo "+labels[id],resetCommand,()=>button(page,"Redo").click())
  await same(plain,"Redo restores original pixels")
  observe(owner,id,scope,facets,id===rotation?{plain,edited}:{options:["Off","On"],listedOptions:["Off","On"],plain,edited})
  if(shared)await instanceScope()
}
async function gestureAndHit(){
  await chooseZoom(page,50);const owner=rows[2]
  await select(owner);const input=await control(rotation),original=await lease.store(),pixels=await designRaster(page)
  await dragRotation(page,21,-12)
  const draft=await changed(pixels,"Corner rotation previews the stock caption")
  const angle=Number(await input.inputValue())
  assert.notEqual(angle,0);assert.deepEqual(await lease.store(),original)
  const saved=await commit("Drag stock row rotation","rotate-selection",()=>page.mouse.up())
  assert.deepEqual(saved.overrides[owner],{...original.overrides[owner],[rotation]:angle})
  await same(draft,"Corner rotation release preserves exact preview")
  const frame=await canvas().evaluate((c,id)=>JSON.parse(c.dataset.buttonFrames)[id],owner)
  const surface=await canvas().boundingBox()
  await tree(main).click()
  await previewInteraction(true)
  const bytes=await lease.journal()
  await page.mouse.click(surface.x+surface.width*.16,surface.y+surface.height*(frame.hit.top+9)/448)
  await until(async()=>await canvas().getAttribute("data-focused-row")===owner,"Source band remains available outside the rotated row")
  assert.deepEqual(await lease.journal(),bytes)
  observe(owner,rotation,"instance-gesture",["source-band","preview","grip","single-commit","placement-preserved"])
  await previewInteraction(false)
  await select(owner)
  await reset(rotation,"Original","reset")
  const authored=await add("Button")
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  await choose("Action","Change Menu")
  await commit("Bind the rotated Button for Interaction Preview","behavior",()=>choose("Target Screen","Options"))
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await select(authored);await search("Hit Area")
  if((await combo("Hit Area").innerText()).trim()!=="Element Bounds")await commit("Explicit bounds","set",()=>choose("Hit Area","Element Bounds"))
  const initial=await outline(authored).boundingBox()
  assert.ok(initial.width>initial.height*1.4)
  await setAngle(90)
  const rotated=await outline(authored).boundingBox()
  const center={x:rotated.x+rotated.width/2,y:rotated.y+rotated.height/2}
  assert.ok(Math.abs(center.x-initial.x-initial.width/2)<.6 && Math.abs(center.y-initial.y-initial.height/2)<.6)
  assert.ok(rotated.height>initial.height+3 && initial.width>rotated.width+3)
  const startFrame=await canvas().evaluate((c,id)=>JSON.parse(c.dataset.buttonFrames)[id],rows[0])
  await previewInteraction(true)
  const rotatedBytes=await lease.journal()
  async function probe(x,y,wanted){
    await page.mouse.click(surface.x+surface.width*.16,surface.y+surface.height*(startFrame.hit.top+9)/448)
    await until(async()=>await canvas().getAttribute("data-focused-row")===rows[0],"Focus Start Game before testing the rotated hit bounds")
    await page.mouse.click(x,y)
    if(wanted)await until(async()=>await canvas().getAttribute("data-focused-row")===authored,"Pick inside the rotated element bounds")
    else assert.notEqual(await canvas().getAttribute("data-focused-row"),authored)
  }
  await probe(center.x,center.y+(rotated.height+initial.height)/4,true)
  await probe(center.x+(rotated.width+initial.width)/4,center.y,false)
  assert.deepEqual(await lease.journal(),rotatedBytes)
  await previewInteraction(false)
  observe(authored,rotation,"instance-gesture",["center-pivot","inverse-hit","explicit-bounds"],{initial,rotated})
}
async function selectionAndInheritance(){
  const text=await add("Text"),other=await add("Menu Text Button")
  await select(text);await setAngle(12);await tree(other).click({modifiers:["Control"]})
  const input=await control(rotation)
  assert.equal(await input.inputValue(),"")
  const saved=await setAngle(67.25)
  for(const id of [text,other])assert.equal(saved.overrides[id][rotation],67.25)
  observe(text,rotation,"selection",["mixed","single-commit","setter"],{owners:[text,other]})
  const name="Menu caption pose",design=await create(rows[0],name)
  await link(other,name)
  await select(other);await button(page,"Edit Shared").click()
  await setAngle(44.75,"shared-set");await instanceScope();await select(other)
  await control(rotation)
  await button(field(rotation),"Reset Rotation").click()
  const inherited=await commit("Restore linked angle","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(inherited.overrides[other]["core.shared"],design)
  assert.equal(inherited.overrides[other][rotation],undefined)
  assert.ok(!inherited.overrides[other]["core.sharedBaseline"]?.includes(rotation))
  assert.equal(inherited.sharedDesigns[design].fields[rotation],44.75)
  assert.equal(await (await control(rotation)).inputValue(),"44.75")
  const bytes=await lease.journal(),paint=await designRaster(page)
  await editor.close();await open();await select(other)
  assert.equal(await (await control(rotation)).inputValue(),"44.75")
  await same(paint,"Inherited rotation survives reconnect");assert.deepEqual(await lease.journal(),bytes)
  const local=await setAngle(18)
  assert.equal(local.sharedDesigns[design].fields[rotation],44.75)
  assert.equal(local.overrides[other][rotation],18)
  observe(other,rotation,"linked-instance",["scoped-reset","setter","local-override"],{design})
}
try{
  await open()
  for(const owner of [heading,...rows])for(const id of Object.keys(labels))await member(owner,id)
  await gestureAndHit()
  // Give each stock owner its own baseline so one edited definition cannot affect a sibling.
  for(const [index,owner] of [heading,...rows].entries()){
    const name="Stock caption pose "+index
    await create(owner,name);await link(owner,name)
    for(const id of Object.keys(labels))await member(owner,id,"shared-definition")
  }
  await selectionAndInheritance()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"caption-transforms-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
