import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, designRaster, editorFailure, stoppedEditor, trackedEdits, until, privateAuthoringLease} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"hit-area-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=privateAuthoringLease(output,"main-menu-hit-area"), {journal,store}=lease
const editor=stoppedEditor(evidence), edits=trackedEdits(evidence,store)
const main="MENUPAGE_START_MENU"
const sides=["Left","Top","Right","Bottom"]
let page, owner, baseline
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const choice=()=>panel().getByRole("combobox",{name:"Hit Area",exact:true})
const disclosure=()=>panel().getByRole("button",{name:"Hit Insets",exact:true})
const input=side=>panel().locator('[data-property-id="input.inset'+side+'"] [data-slot="number-field-input"]')
const act=(name,operation,step)=>edits.action(owner,name,operation,step)
const reset=label=>act("Reset "+label,()=>button(panel(),"Reset "+label+" to Original").click())
const undo=()=>act("Undo",()=>button(page,"Undo").click(),-1)
const redo=()=>act("Redo",()=>button(page,"Redo").click())

async function launch(first) {
  page=await editor.launch(profile)
  await lease.connect(page)
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
}
async function inspect() {
  await row(owner).click()
  await panel().getByLabel("Search Properties").fill("Hit")
  await choice().waitFor()
}
async function openInsets() {
  await disclosure().waitFor()
  if(await disclosure().getAttribute("aria-expanded")!=="true")await disclosure().click()
  await input("Left").waitFor()
}
async function choose(mode) {
  await act("Select "+mode,async()=>{
    await choice().click()
    await page.getByRole("option",{name:mode,exact:true}).click()
  })
  await expectMode(mode)
}
async function expectMode(mode) {
  await until(async()=>(await choice().innerText()).trim()===mode,"Hit Area "+mode)
  if(mode==="Insets")await openInsets()
  else assert.equal(await disclosure().count(),0)
}
async function edges() {
  return Promise.all(sides.map(async side=>Number((await input(side).inputValue()).replaceAll(",",""))))
}
async function region() {
  return page.locator(".design-hit-region").boundingBox()
}
async function expectRegion(expected) {
  await until(async()=>{
    const actual=await region()
    return actual && Object.keys(expected).every(key=>Math.abs(actual[key]-expected[key])<0.1)
  },"restored Design hit rectangle")
}
async function probe(x,y,match) {
  const canvas=page.locator("canvas.design-surface[data-drawn=true]")
  const focus=()=>canvas.getAttribute("data-focused-row")
  const preview=async enabled=>{
    await button(page,"View Options").click()
    await page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}).click()
    await until(async()=>Boolean(await focus())===enabled,"Interaction Preview "+enabled)
  }
  evidence.step=`Probe ${owner} in Interaction Preview at ${x}, ${y}, expected focus ${match}`
  await preview(true)
  if(await focus()===owner){
    await canvas.press("ArrowDown")
    await until(async()=>(await focus())!==owner,"Move preview focus off the probed row")
  }
  const before=await focus()
  await page.mouse.click(x,y)
  const actual=await canvas.evaluate(node=>new Promise(resolve=>requestAnimationFrame(()=>resolve(node.dataset.focusedRow))))
  assert.equal(actual===owner,match,`Preview focus changed from ${before} to ${actual}`)
  assert.equal(await page.locator('[role="tab"][data-screen-id="'+main+'"]').getAttribute("aria-selected"),"true")
  await preview(false)
}

async function editInsetPopover(){
  const trigger=button(panel(),"Edit Hit Insets")
  const dialog=page.getByRole("dialog",{name:"Hit Insets"})
  const right=dialog.getByLabel("Hit Inset Right",{exact:true})
  const before=await journal(),initial=await region()
  await trigger.focus()
  await trigger.press("Enter")
  await dialog.waitFor()
  await dialog.evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished)))
  for(const name of ["Visible element","Hit area","Schematic"])await dialog.getByText(name,{exact:true}).waitFor()
  const chart=dialog.getByRole("img",{name:/Hit region compared to visual bounds/})
  const visible=chart.locator(".edge-element"),hit=chart.locator(".edge-area")
  const plot=await chart.boundingBox(),outer=await visible.boundingBox()
  assert.ok(plot.width>=150 && plot.height>=72,"Bounds schematic remains large enough to read")
  assert.deepEqual(await hit.boundingBox(),outer,"Zero insets align both boundaries")
  await button(dialog,"Edit Right Edge").press("Enter")
  assert.ok(await right.evaluate(node=>node===document.activeElement))
  assert.equal(await input("Right").count(),0)
  await right.fill("3.25")
  await dialog.getByText("Right edge sits 3.25 px inside the visible element.",{exact:true}).waitFor()
  assert.ok(outer.width-(await hit.boundingBox()).width>=10)
  await right.fill("-3.25")
  await dialog.getByText("Right edge sits 3.25 px outside the visible element.",{exact:true}).waitFor()
  assert.ok((await hit.boundingBox()).width-(await visible.boundingBox()).width>=10)
  await until(async()=>(await region()).width>initial.width,"Live hit-region preview from the popover")
  await dialog.screenshot({path:path.join(path.dirname(output),"hit-insets-editing.png")})
  await right.press("Escape")
  await expectRegion(initial)
  assert.deepEqual(await journal(),before)
  await right.press("Escape")
  await dialog.waitFor({state:"hidden"})
  assert.ok(await trigger.evaluate(node=>node===document.activeElement))
  await trigger.click()
  await act("Commit the right hit edge on outside blur",async()=>{
    await right.fill("-3.25")
    await row(owner).click()
  })
  await dialog.waitFor({state:"hidden"})
  assert.equal(await row(owner).getAttribute("aria-selected"),"true")
  await openInsets()
  assert.equal(await input("Right").inputValue(),"-3.25")
  await reset("Hit Inset Right")
  await expectRegion(initial)
  evidence.checks.push({action:"Edit Hit Insets by choosing a visual edge and entering pixels",owner,
    verified:["keyboard","preview","labelled-bounds","zero-insets","inward-insets","outward-insets","cancel","focus-return","single-commit","outside-close","inline-search","scoped-reset"]})
}

async function edgeJourney(side,value,layout) {
  const fields=await edges(), before=await journal(), initial=await region()
  const invalid=side==="Left"||side==="Right"?12000:10000
  await input(side).fill(String(invalid))
  await input(side).press("Tab")
  assert.equal(await input(side).getAttribute("aria-invalid"),"true")
  assert.equal(await input(side).inputValue(),String(invalid))
  await expectRegion(initial)
  await input(side).press("Escape")
  await input(side).fill(String(value))
  const moved=await until(async()=>{
    const box=await region()
    return box && (Math.abs(box.width-initial.width)>.25 || Math.abs(box.height-initial.height)>.25) && box
  },"Hit Insets preview "+side)
  if(owner===main+"/entry/0" && side==="Right"){
    const diagram=panel().getByRole("img",{name:/Hit region compared to visual bounds.*Schematic/})
    await panel().getByText("Schematic",{exact:true}).waitFor()
    await until(()=>diagram.evaluate(node=>{
      const visible=node.querySelector(".edge-element").getBoundingClientRect()
      const hit=node.querySelector('.edge-area[data-focus-edge="right"]')?.getBoundingClientRect()
      return hit && hit.right>visible.right+8
    }),"The negative right inset extends outwards")
    assert.ok(moved.width>initial.width,"The operational hit rectangle also expands")
    await diagram.locator('.edge-band[data-edge="right"]').waitFor()
  }
  await input(side).press("Escape")
  await expectRegion(initial)
  assert.deepEqual(await journal(),before)
  await act("Set Hit Inset "+side,async()=>{
    await input(side).fill(String(value))
    await input(side).press("Enter")
    await input(side).press("Tab")
  })
  await expectRegion(moved)
  const entered=fields.map((n,index)=>sides[index]===side?value:n)
  assert.deepEqual(await edges(),entered)
  await reset("Hit Inset "+side)
  await expectRegion(initial)
  assert.deepEqual(await edges(),fields)
  await undo()
  await expectRegion(moved)
  assert.deepEqual(await edges(),entered)
  await redo()
  await expectRegion(initial)
  assert.deepEqual(await edges(),fields)
  const bytes=await journal()
  await editor.close()
  await launch(false)
  assert.equal(await row(owner).getAttribute("aria-selected"),"true")
  await inspect()
  await expectMode("Insets")
  await expectRegion(initial)
  assert.deepEqual(await edges(),fields)
  assert.deepEqual(await journal(),bytes)
  assert.deepEqual(await page.locator(".design-selection").boundingBox(),layout)
  evidence.checks.push({id:"property-observations",owner,field:"input.inset"+side,
    verified:["control","effective-value","setter","design","single-commit","preview","invalid-recovery","cancel",
      "scoped-reset","undo-redo","reopen","sibling-preserved"],initial,moved})
}
async function smallerDisabledState() {
  const target=main+"/entry/1",peer=main+"/entry/0"
  const canvas=page.locator("canvas.design-surface")
  const frame=async()=>JSON.parse(await canvas.getAttribute("data-button-frames"))[target]
  async function showSample(label) {
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name:label,exact:true}).click()
    return until(async()=>{
      const current=await frame()
      return current.state===label.toLowerCase() && current.bounds.width/(Number(await canvas.getAttribute("height"))/480)
    },"Measure "+label+" caption bounds")
  }
  owner=peer
  await inspect()
  await choose("Insets")
  owner=target
  await inspect()
  await choose("Insets")
  await panel().getByLabel("Search Properties").fill("Appearance States")
  await panel().getByRole("combobox",{name:"State",exact:true}).click()
  await page.getByRole("option",{name:"Disabled",exact:true}).click()
  const font=button(panel(),"Disabled Font")
  if(await font.getAttribute("aria-expanded")==="false")await font.press("Enter")
  const size=panel().getByLabel("Disabled Font Size",{exact:true}).and(page.locator(':not([aria-hidden="true"])'))
  await act("Use smaller Disabled font",async()=>{await size.fill("10");await size.press("Enter")})
  const small=await showSample("Disabled"),large=await showSample("Normal")
  const invalid=Math.ceil(small),valid=invalid-1
  assert.ok(0<valid && valid<small && invalid<large)
  const unchanged=await journal()
  for(const selection of ["single","mixed"]){
    await inspect()
    if(selection==="mixed")await row(peer).click({modifiers:["Control"]})
    await panel().getByLabel("Search Properties").fill("Hit")
    await openInsets()
    await input("Left").fill(String(invalid))
    await input("Left").press("Enter")
    assert.equal(await input("Left").getAttribute("aria-invalid"),"true")
    assert.deepEqual(await journal(),unchanged)
    await input("Left").press("Escape")
  }
  await inspect()
  await openInsets()
  const initial=await region()
  await act("Save an inset within Disabled and Normal bounds",async()=>{
    await input("Left").fill(String(valid));await input("Left").press("Enter")
  })
  const accepted=await until(async()=>{const box=await region();return box && box.width<initial.width && box},"Valid inset changes Normal bounds")
  await undo()
  await expectRegion(initial)
  await redo()
  await expectRegion(accepted)
  const saved=await journal()
  await editor.close()
  await launch(false)
  await inspect()
  await openInsets()
  assert.equal((await edges())[0],valid)
  assert.deepEqual(await journal(),saved)
  await undo()
  await undo()
  await undo()
  owner=peer
  await inspect()
  await undo()
  assert.deepEqual((await store()).overrides,baseline.overrides)
  evidence.checks.push({owner:target,peer,field:"input.insetLeft",small,large,valid,invalid,
    verified:["inactive-state-bounds","mixed-rejection","unchanged-journal","undo-redo","reopen"]})
}
async function exercise(id) {
  owner=id
  await inspect()
  await expectMode("Source")
  const sourceRaster=await designRaster(page)
  const layout=await page.locator(".design-selection").boundingBox()
  assert.ok(layout.width>0 && layout.height>0)
  const centreX=layout.x+layout.width/2, centreY=layout.y+layout.height/2
  const formerX=layout.x-8
  const unchanged=await journal()
  await choice().click()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(s=>s.trim()),["Source","Element Bounds","Insets"])
  await page.keyboard.press("Escape")
  await row(main).click()
  await page.mouse.click(formerX,centreY)
  assert.notEqual(await row(owner).getAttribute("aria-selected"),"true","Design selection does not pick outside the painted caption")
  await probe(formerX,centreY,true)
  await inspect()
  assert.deepEqual(await journal(),unchanged)
  await choose("Element Bounds")
  await probe(formerX,centreY,false)
  await probe(centreX,centreY,true)
  await inspect()
  await choose("Insets")
  assert.deepEqual(await edges(),[0,0,0,0])
  if(owner===main+"/entry/0")await editInsetPopover()
  for(const [index,side] of sides.entries())await edgeJourney(side,[5,3,-7,4][index],layout)

  // Test all boundaries with genuine pointer events on the authored inset rect.
  for(const [index,side] of sides.entries()){
    await act("Inset "+side,async()=>{
      await input(side).fill(String([7,3,6,2][index]))
      await input(side).press("Enter")
    })
  }
  const box=await region()
  const mx=box.x+box.width/2, my=box.y+box.height/2
  for(const [x,y] of [[box.x-2,my],[box.x+box.width+2,my],[mx,box.y-2],[mx,box.y+box.height+2]])await probe(x,y,false)
  await probe(mx,my,true)
  await inspect()
  await openInsets()
  const retained=await edges()
  await reset("Hit Area")
  await expectMode("Source")
  await probe(formerX,centreY,true)
  await inspect()
  await undo()
  await expectMode("Insets")
  assert.deepEqual(await edges(),retained)
  await expectRegion(box)
  await redo()
  await expectMode("Source")
  const bytes=await journal()
  await editor.close()
  await launch(false)
  await inspect()
  await expectMode("Source")
  await probe(formerX,centreY,true)
  assert.deepEqual(await journal(),bytes)
  await inspect()
  await choose("Insets")
  assert.deepEqual(await edges(),retained)
  for(const side of sides)await reset("Hit Inset "+side)
  await reset("Hit Area")
  await expectMode("Source")
  assert.deepEqual((await store()).overrides,baseline.overrides)
  assert.equal(await designRaster(page),sourceRaster)
  evidence.checks.push({id:"property-observations",owner,field:"input.hitBounds",listedOptions:["Source","Element Bounds","Insets"],
    options:["Source","Element Bounds","Insets"],verified:["control","effective-value","setter","single-commit","design",
      "dependent-fields","scoped-reset","undo-redo","reopen","sibling-preserved","cancel"],layout,box})
}
try {
  assert.equal(process.platform,"win32")
  await launch(true)
  baseline=await edits.start()
  for(const slot of [0,1,2]){
    const id=main+"/entry/"+slot
    assert.equal(baseline.overrides[id],undefined,"Expected stock QA input for "+id)
    await exercise(id)
  }
  await smallerDisabledState()
  evidence.outcome="Passed"
  delete evidence.step
} catch(error) {
  evidence.failure=String(error.stack??error).split("Browser logs:")[0]
  evidence.diagnostics=await editorFailure(page).catch(diagnostic=>String(diagnostic))
  process.exitCode=1
  console.error(evidence.step,evidence.failure)
  try {if(page?.isClosed())await launch(false); await edits.restoreFailedEdits(page)}
  catch(recovery){evidence.recoveryFailure=String(recovery)}
} finally {
  try {await editor.close()}
  finally {
    const final=await store().catch(()=>undefined)
    evidence.finalRevision=final?.revision
    evidence.finalOverrides=final?.overrides
    await lease.close().catch(error=>{evidence.leaseError=String(error);process.exitCode=1})
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
