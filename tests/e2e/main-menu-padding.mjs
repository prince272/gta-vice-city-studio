import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button, designRaster, stoppedEditor, trackedEdits, until, privateAuthoringLease} from "./stopped-editor.mjs"
import {focusInlineEdge} from "./edge-editor.mjs"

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
  const {revision}=await store()
  await page.locator(`canvas.design-surface[data-drawn="true"][data-design-revision="${revision}"]`).waitFor()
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
async function captureInlinePadding(filename) {
  const item=group().locator('xpath=ancestor::*[@data-slot="accordion-item"][1]')
  await panel().locator(".property-owner").hover()
  await item.evaluate(node=>node.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}))
  await page.locator('[data-slot="tooltip-content"]:visible').waitFor({state:"hidden"})
  const header=await item.evaluate(node=>{
    const trigger=node.querySelector(".property-compound-trigger")
    const heading=trigger.closest("h3"),bounds=heading.getBoundingClientRect()
    const triggerBottom=trigger.getBoundingClientRect().bottom
    const legendTop=node.querySelector(".edge-legend").getBoundingClientRect().top
    const midY=(bounds.top+bounds.bottom)/2
    const complete=[bounds.left+1,bounds.right-1].every(x=>heading.contains(document.elementFromPoint(x,midY)))
    const viewport=heading.closest('[data-slot="scroll-area-viewport"]')?.getBoundingClientRect()
    const label=trigger.firstElementChild.getBoundingClientRect(),summary=trigger.querySelector(".property-summary").getBoundingClientRect()
    return {triggerBottom,legendTop,gap:legendTop-triggerBottom,
      expectedGap:parseFloat(getComputedStyle(node.querySelector(".property-compound-body")).paddingBlockStart),
      stacked:label.bottom<=summary.top && Math.abs(label.left-summary.left)<=1,
      complete:complete && bounds.top>=Math.max(0,viewport?.top??0)-0.5 && bounds.bottom<=Math.min(innerHeight,viewport?.bottom??innerHeight)+0.5}
  })
  assert.ok(near(header.gap,header.expectedGap,0.75),"Expanded Padding header-to-legend gap: "+JSON.stringify(header))
  assert.ok(header.complete && header.stacked,"The Padding summary is below its visible label")
  await item.screenshot({path:path.join(path.dirname(output),filename)})
  evidence.checks.push({action:"Expanded Padding header gap",owner,caption:await summary(),...header,screenshot:filename})
}
async function inspectInlineLayout(fixed) {
  const body=panel().locator('.property-compound-body').filter({has:page.getByLabel("Padding Left",{exact:true})})
  const chart=body.getByRole("img",{name:/Padding between outer bounds and content box/})
  await body.getByText("Schematic",{exact:true}).waitFor()
  await input("Left").focus()
  await chart.locator('.edge-area[data-focus-edge="left"]').waitFor()
  await chart.locator('.edge-band[data-edge="left"]').waitFor()
  await panel().getByLabel("Search Properties").focus()
  const geometry=await body.evaluate(node=>{
    const rect=element=>{
      const {left,top,width,height,bottom}=element.getBoundingClientRect()
      return {left,top,width,height,bottom}
    }
    return {body:rect(node),preview:rect(node.querySelector(".edge-inline-diagram")),plot:rect(node.querySelector('[role="img"]')),
      element:rect(node.querySelector(".edge-element")),content:rect(node.querySelector(".edge-area")),
      controls:["Left","Top","Right","Bottom"].map(side=>{
        const row=node.querySelector('[data-property-id="layout.padding'+side+'"]')
        return {...rect(row),label:rect(row.querySelector("label")),control:rect(row.querySelector(".property-value-action"))}
      })}
  })
  const first=geometry.controls[0],columns=new Set(geometry.controls.map(control=>Math.round(control.left))).size
  assert.ok(Math.abs(first.left-geometry.body.left)<1,"Padding values use the full width of the expanded inspector")
  assert.ok(Math.abs(geometry.preview.width-geometry.body.width)<1)
  assert.ok(geometry.controls.every(control=>control.top>=geometry.preview.bottom),"The preview occupies its own row")
  assert.ok(geometry.controls.every(({label,control})=>label.bottom<=control.top && Math.abs(label.left-control.left)<=1))
  if(geometry.body.width>=240 && geometry.body.width<440)assert.equal(columns,2)
  assert.ok(geometry.plot.width>=145 && geometry.plot.height>=72,"The schematic stays legible at the inspector minimum")
  assert.ok(geometry.content.width>=72 && geometry.content.height>=18,"A 3.2 px content height remains distinguishable")
  assert.ok(geometry.content.top-geometry.element.top>=8 && geometry.element.bottom-geometry.content.bottom>=8)
  const [left,top,right,bottom]=await edges()
  assert.deepEqual([left,top,right,bottom],[7,4,7,4])
  assert.ok(near(fixed.width-left-right,67.87) && near(fixed.height-top-bottom,3.2),"Compare with actual canvas selection")
  assert.equal(await body.locator(".edge-dimensions").innerText(),"Content 67.87 × 3.2 px")
  assert.match(await chart.getAttribute("aria-label"),/Schematic.*Content 67\.87 × 3\.2 px/)
  await captureInlinePadding("padding-inline.png")
  evidence.checks.push({action:"Expanded Padding geometry",owner,columns,...geometry})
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
  const useEditor=owner===main+"/entry/0" && side==="Left"
  if(useEditor){
    const inspector=await focusInlineEdge(page,panel(),"Padding",side)
    for(const edge of sides)await inspector.panel.getByLabel("Padding "+edge,{exact:true}).waitFor()
    assert.equal(await input(side).count(),1,"Only one numeric editor owns each field")
    assert.deepEqual(await journal(),bytes)
    await inspector.input.fill(String(value))
    await expectBox(changed)
    await inspector.panel.screenshot({path:path.join(path.dirname(output),"padding-edges-focused.png")})
    await act("Set Padding "+side+" in the visual editor",()=>inspector.input.press("Enter"))
    await inspector.close()
    await group().press("Enter")
  } else await set(side,value)
  await expectBox(changed)
  const edited=await designRaster(page)
  if(side!=="Bottom")assert.notEqual(edited,original,"padding must move actual caption pixels")
  const editedEdges=before.map((n,i)=>i===index?value:n)
  assert.deepEqual(await edges(),editedEdges)
  assert.match(await summary(),/8.5/)
  if(useEditor){
    const inspector=await focusInlineEdge(page,panel(),"Padding",side)
    await act("Reset Padding "+side+" in the visual editor",()=>button(inspector.panel,"Reset Padding "+side+" to Original").click())
    await inspector.close()
    await group().press("Enter")
  } else await reset(side)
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
async function captureStockZeroPadding() {
  assert.deepEqual(await edges(),[0,0,0,0])
  const chart=panel().getByRole("img",{name:/Padding between outer bounds and content box/})
  await input("Left").focus()
  await chart.locator('.edge-area[data-focus-edge="left"]').waitFor()
  await panel().getByLabel("Search Properties").focus()
  await chart.locator('.edge-area:not([data-focus-edge])').waitFor()
  await panel().getByRole("img",{name:/Padding between outer bounds and content box.*Content matches the visible element/}).waitFor()
  const visibleDimensions=await group().locator('xpath=ancestor::*[@data-slot="accordion-item"][1]').locator(".edge-dimensions").innerText()
  const dimensions=/^Content ([\d.]+) × ([\d.]+) px$/.exec(visibleDimensions)
  assert.ok(dimensions,visibleDimensions)
  await expectBox({width:Number(dimensions[1]),height:Number(dimensions[2])})
  assert.ok((await chart.getAttribute("aria-label")).includes(visibleDimensions))
  const [content,element]=await chart.evaluate(node=>[".edge-area",".edge-element"].map(selector=>
    node.querySelector(selector).getBoundingClientRect().toJSON()))
  assert.deepEqual(content,element)
  await captureInlinePadding("padding-inline-zero.png")
}
async function exercise(id) {
  owner=id
  await inspect()
  assert.equal(await summary(),"All 0 px")
  const raw=await journal()
  if(owner===main+"/entry/2")await captureStockZeroPadding()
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
  if(owner===main+"/entry/0")await inspectInlineLayout(fixed)
  await expectBox(fixed)
  assert.notEqual(await designRaster(page),source)
  await set("Right",15)
  assert.equal(await summary(),"L 7 · T 4 · R 15 · B 4 px")
  for(const side of sides)await reset(side)
  assert.equal(await designRaster(page),source)
  assert.deepEqual(await edges(),[0,0,0,0])
  assert.equal(await summary(),"All 0 px")
  await panel().getByLabel("Search Properties").fill("Sizing")
  await act("Reset Size Width",()=>button(panel(),"Reset Size Width to Original").click())
  await act("Reset Size Height",()=>button(panel(),"Reset Size Height to Original").click())
  await act("Reset Sizing",()=>button(panel(),"Reset Sizing to Original").click())
  assert.deepEqual((await store()).overrides,baseline.overrides)
}
async function guardSmallerState() {
  owner=main+"/entry/1"
  const starting=await store()
  await tree(owner).click()
  const search=text=>panel().getByLabel("Search Properties").fill(text)
  const choice=name=>panel().getByRole("combobox",{name,exact:true})
  const option=name=>page.getByRole("option",{name,exact:true})
  async function choose(label,name){
    await choice(label).click()
    await option(name).click()
  }
  const frame=async()=>JSON.parse(await page.locator("canvas.design-surface").getAttribute("data-button-frames"))[owner]
  async function preview(name){
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).click()
    const sampled=await until(async()=>{const item=await frame();return item?.state===name.toLowerCase() && item},"Paint "+name)
    const height=Number(await page.locator("canvas.design-surface").getAttribute("height"))
    return sampled.bounds.width/(height/480)
  }
  await search("Appearance States")
  await choose("State","Disabled")
  const font=button(panel(),"Disabled Font")
  if(await font.getAttribute("aria-expanded")==="false")await font.press("Enter")
  const fontSize=panel().getByLabel("Disabled Font Size",{exact:true}).and(panel().locator('[data-slot="number-field-input"]'))
  await fontSize.fill("8")
  await act("Set the smaller Disabled caption",()=>fontSize.press("Enter"))
  const disabled=await preview("Disabled"),normal=await preview("Normal")
  assert.ok(normal>disabled+2)
  const inset=Math.floor((normal+disabled)/2),padding=inset+1
  await inspect()
  await set("Left",padding)
  await search("Hit")
  await act("Use Inset hit area",()=>choose("Hit Area","Insets"))
  const openInsets=async()=>{
    const group=button(panel(),"Hit Insets")
    if(await group.getAttribute("aria-expanded")!=="true")await group.press("Enter")
  }
  await openInsets()
  const left=panel().locator('[data-property-id="input.insetLeft"] [data-slot="number-field-input"]')
  await left.fill(String(inset))
  await act("Commit an inset that requires Disabled padding",()=>left.press("Enter"))
  await inspect()
  const saved=await journal(),pixels=await designRaster(page)
  await input("Left").fill("0")
  assert.equal(await input("Left").getAttribute("aria-invalid"),"true")
  await assertFieldValidation(input("Left"), "Left and Right insets must leave a positive hit width.")
  await input("Left").press("Escape")
  assert.deepEqual(await journal(),saved)
  assert.equal(await designRaster(page),pixels)
  await tree(main+"/entry/0").click({modifiers:["Control"]})
  await search("Padding")
  if(await group().getAttribute("aria-expanded")!=="true")await group().press("Enter")
  await input("Left").fill("0")
  assert.equal(await input("Left").getAttribute("aria-invalid"),"true")
  await input("Left").press("Escape")
  assert.deepEqual(await journal(),saved)
  await tree(owner).click()
  await search("Sizing")
  await act("Freeze the padded Normal bounds",()=>choose("Sizing","Fixed"))
  await inspect()
  await reset("Left")
  await search("Sizing")
  const fixed=await journal()
  await choice("Sizing").click()
  assert.equal(await option("Content").getAttribute("aria-disabled"),"true")
  await page.keyboard.press("Escape")
  assert.deepEqual(await journal(),fixed)
  await tree(main+"/entry/0").click({modifiers:["Control"]})
  await search("Sizing")
  await choice("Sizing").click()
  assert.equal(await option("Content").getAttribute("aria-disabled"),"true")
  await page.keyboard.press("Escape")
  assert.deepEqual(await journal(),fixed)
  await tree(owner).click()
  await search("Hit")
  await openInsets()
  await act("Restore the left inset",()=>button(panel(),"Reset Hit Inset Left to Original").click())
  await search("Sizing")
  await act("Return to Content after restoring the inset",()=>choose("Sizing","Content"))
  await act("Undo return to Content",()=>button(page,"Undo").click(),-1)
  await act("Redo return to Content",()=>button(page,"Redo").click())
  const restored=await journal()
  await editor.close()
  await launch(false)
  await tree(owner).click()
  await search("Sizing")
  assert.equal((await choice("Sizing").innerText()).trim(),"Content")
  assert.deepEqual(await journal(),restored)
  evidence.checks.push({id:"caption-state-content-bounds",owner,normal,disabled,inset,padding,
    fields:["layout.paddingLeft","layout.sizing"],scopes:["instance","selection"],verified:["invalid-recovery","cancel","scoped-reset","undo-redo","reopen"]})
  while((await store()).cursor>starting.cursor)await act("Undo fixture setup",()=>button(page,"Undo").click(),-1)
  assert.deepEqual((await store()).overrides,starting.overrides)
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
  await guardSmallerState()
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
