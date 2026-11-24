import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, designRaster, stoppedEditor, trackedEdits, until, privateAuthoringLease} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"padding-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=privateAuthoringLease(output,"main-menu-padding"), {journal,store}=lease
const editor=stoppedEditor(evidence), edits=trackedEdits(evidence,store)
const main="MENUPAGE_START_MENU"
const sides=["Left","Top","Right","Bottom"]
let page, owner, baseline
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const group=()=>button(panel(),"Padding")
const input=side=>panel().locator('[data-property-id="layout.padding'+side+'"] [data-slot="number-field-input"]')
const act=(name,operation,step)=>edits.action(owner,name,operation,step)
const reset=side=>act("Reset Padding "+side,()=>button(panel(),"Reset Padding "+side+" to Original").click())
const near=(a,b,tolerance=.15)=>Math.abs(a-b)<tolerance
async function launch(first) {
  page=await editor.launch(profile)
  await lease.connect(page)
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function inspect() {
  await tree(owner).click()
  await panel().getByLabel("Search Properties").fill("Padding")
  await group().waitFor()
  if(await group().getAttribute("aria-expanded")==="false")await group().click()
  await input("Left").waitFor()
}
async function edges() {
  return Promise.all(sides.map(async side=>Number((await input(side).inputValue()).replaceAll(",",""))))
}
async function box() {
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const canvas=document.querySelector("canvas.design-surface")
    const bound=canvas.getBoundingClientRect(), r=node.getBoundingClientRect()
    return {width:r.width/bound.width*canvas.width*480/canvas.height,height:r.height/bound.height*448}
  })
}
async function expectBox(expected) {
  await until(async()=>{const r=await box();return near(r.width,expected.width)&&near(r.height,expected.height)},"padded Design extent")
}
async function summary() {
  const id=await group().getAttribute("aria-describedby")
  return page.evaluate(ref=>document.getElementById(ref).textContent,id)
}
async function set(side,value) {
  await act("Set Padding "+side,async()=>{
    await input(side).fill(String(value))
    await input(side).press("Enter")
    await input(side).press("Tab")
  })
}
async function numeric(side,index) {
  const initial=await box(), before=await edges(), original=await designRaster(page), bytes=await journal()
  const horizontal=side==="Left" || side==="Right"
  const value=8.5
  const changed={width:initial.width+(horizontal?value:0),height:initial.height+(horizontal?0:value)}
  await input(side).fill("-1")
  await input(side).press("Tab")
  assert.equal(await input(side).getAttribute("aria-invalid"),"true")
  await expectBox(initial)
  assert.equal(await designRaster(page),original)
  await input(side).press("Escape")
  await input(side).fill(String(value))
  await expectBox(changed)
  await input(side).press("Escape")
  await expectBox(initial)
  assert.deepEqual(await journal(),bytes)
  await set(side,value)
  await expectBox(changed)
  const edited=await designRaster(page)
  if(side!=="Bottom")assert.notEqual(edited,original,"padding must move actual caption pixels")
  const editedEdges=before.map((n,i)=>i===index?value:n)
  assert.deepEqual(await edges(),editedEdges)
  assert.match(await summary(),/8.5/)
  await reset(side)
  await expectBox(initial)
  assert.deepEqual(await edges(),before)
  assert.equal(await designRaster(page),original)
  await act("Undo",()=>button(page,"Undo").click(),-1)
  await expectBox(changed)
  assert.deepEqual(await edges(),editedEdges)
  assert.equal(await designRaster(page),edited)
  await act("Redo",()=>button(page,"Redo").click())
  await expectBox(initial)
  const saved=await journal()
  await editor.close()
  await launch(false)
  assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  await inspect()
  await expectBox(initial)
  assert.deepEqual(await edges(),before)
  assert.deepEqual(await journal(),saved)
  assert.equal(await designRaster(page),original)
  evidence.checks.push({id:"property-observations",owner,field:"layout.padding"+side,
    verified:["control","effective-value","setter","design","single-commit","preview","invalid-recovery","cancel",
      "scoped-reset","undo-redo","reopen","sibling-preserved"],initial,changed,original,edited})
}
async function exercise(id) {
  owner=id
  await inspect()
  assert.equal(await summary(),"All 0 px")
  const raw=await journal()
  await group().press("Space")
  assert.equal(await group().getAttribute("aria-expanded"),"false")
  await group().press("Enter")
  assert.equal(await group().getAttribute("aria-expanded"),"true")
  assert.deepEqual(await journal(),raw)
  for(const [index,side] of sides.entries())await numeric(side,index)
  await panel().getByLabel("Search Properties").fill("Sizing")
  const sizing=panel().getByRole("combobox",{name:"Sizing"})
  await act("Select Fixed",async()=>{await sizing.click();await page.getByRole("option",{name:"Fixed",exact:true}).click()})
  await inspect()
  const fixed=await box(), source=await designRaster(page)
  for(const [index,side] of sides.entries())await set(side,[7,4,7,4][index])
  assert.equal(await summary(),"H 7 · V 4 px")
  await expectBox(fixed)
  assert.notEqual(await designRaster(page),source)
  await set("Right",15)
  assert.equal(await summary(),"L 7 · T 4 · R 15 · B 4 px")
  for(const side of sides)await reset(side)
  assert.equal(await designRaster(page),source)
  await panel().getByLabel("Search Properties").fill("Sizing")
  await act("Reset Size Width",()=>button(panel(),"Reset Size Width to Original").click())
  await act("Reset Size Height",()=>button(panel(),"Reset Size Height to Original").click())
  await act("Reset Sizing",()=>button(panel(),"Reset Sizing to Original").click())
  assert.deepEqual((await store()).overrides,baseline.overrides)
}
try {
  assert.equal(process.platform,"win32")
  await launch(true)
  baseline=await edits.start()
  for(const slot of [0,1,2]){
    const id=main+"/entry/"+slot
    assert.equal(baseline.overrides[id],undefined,"Expected stock QA row for "+id)
    await exercise(id)
  }
  evidence.outcome="Passed"
  delete evidence.step
} catch(error) {
  evidence.failure=String(error).split("Browser logs:")[0]
  process.exitCode=1
  console.error(evidence.step,evidence.failure)
  try{if(page?.isClosed())await launch(false);await edits.restoreFailedEdits(page)}
  catch(recovery){evidence.recoveryFailure=String(recovery)}
} finally {
  try{await editor.close()}
  finally{
    const final=await store().catch(()=>undefined)
    evidence.finalRevision=final?.revision
    evidence.finalOverrides=final?.overrides
    await lease.close().catch(error=>{evidence.leaseError=String(error);process.exitCode=1})
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
