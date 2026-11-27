import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {formatStudioNumber} from "../../src/core/number-format.ts"
import {assertFieldValidation} from "./field-validation.mjs"
import {button,chooseZoom,connect,designRaster,editorFailure,expectedNumber,journal as parentJournal,stoppedEditor,trackedEdits,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output), profile=path.join(run,"numeric-format-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
let installation
const journal=()=>fs.readFile(path.join(installation,".vice-city-studio","installation.json"))
const store=async()=>JSON.parse(await journal())
const editor=stoppedEditor(evidence), edits=trackedEdits(evidence,store)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,
  "number-format"],{windowsHide:true})
const closed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})
const main="MENUPAGE_START_MENU", logo=main+"/image/vc_logo", start=main+"/entry/0", options=main+"/entry/1"
let page, owner, baseline
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const field=name=>panel().getByLabel(name,{exact:true})
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const act=(name,run,step)=>edits.action(owner,name,run,step)
const reset=name=>act("Reset "+name,()=>button(panel(),"Reset "+name+" to Original").click())
const undo=()=>act("Undo",()=>button(page,"Undo").click(),-1)
const redo=()=>act("Redo",()=>button(page,"Redo").click())
async function launch(first) {
  page=await editor.launch(profile)
  if(first)await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if (await row(main).getAttribute("aria-expanded")==="false") await row(main).locator(".disclosure").click()
  if (first) {
    await button(page,"Preview Size").click()
    await page.getByRole("menuitemradio",{name:"800 × 600",exact:true}).click()
    await chooseZoom(page,75)
  }
  await page.locator('canvas[width="800"][height="600"][data-zoom="0.75"][data-drawn="true"]').waitFor()
}
async function select(id) {
  owner=id
  await row(id).click()
  await until(async()=>await row(id).getAttribute("aria-selected")==="true","selected owner")
}
async function enter(name,typed) {
  await act("Enter "+name+" = "+typed,async()=>{
    await field(name).fill(typed)
    await field(name).press("Tab")
  })
}
async function visibleValue(name,expected) {
  await until(async()=>{
    const value=await field(name).evaluate(node=>node.tagName==="OUTPUT" ? node.textContent.trim() : node.value)
    return value===expected
  },"visible "+name+" = "+expected)
}
async function exactDesign(attribute,value) {
  await until(async()=>await canvas().getAttribute(attribute)===String(value),attribute+" = "+value)
}
async function logoValue(value,display) {
  await visibleValue("X",display)
  await exactDesign("data-logo-x",value)
  const record=await store()
  assert.equal(record.overrides[logo]?.["layout.x"]??27,value)
  assert.equal(await field("Y").inputValue(),"8")
}
function logoXTransaction(before,after,command,x) {
  const event=after.history[after.cursor-1]
  assert.equal(event.command,command)
  assert.equal(event.element,logo)
  assert.equal(event.scope,"runtime")
  assert.deepEqual(event.before,before.overrides[logo]??{})
  assert.deepEqual(event.after,{...event.before,"layout.x":x})
  assert.deepEqual(after.history,[...before.history.slice(0,before.cursor),event])
  assert.deepEqual(after.overrides,{...before.overrides,[logo]:event.after})
  for(const key of ["originals","sharedDesigns","hierarchy"]) assert.deepEqual(after[key],before[key])
  return event
}
async function nudgeBoundsAndRepeat() {
  const initial=await store(), initialBytes=await journal()
  const y=initial.originals[logo]["layout.y"]
  const painted=async(x,revision)=>{
    await visibleValue("X",expectedNumber(x))
    await visibleValue("Y",expectedNumber(y))
    await exactDesign("data-logo-x",x)
    await exactDesign("data-logo-y",y)
    await exactDesign("data-design-revision",revision)
  }
  const startX=initial.originals[logo]["layout.x"]
  assert.equal(initial.overrides[logo],undefined)
  await painted(startX,initial.revision)
  await canvas().focus()
  await canvas().and(page.locator(":focus")).waitFor()
  await page.keyboard.up("ArrowLeft")
  assert.deepEqual(await journal(),initialBytes,"An arrow release without a held nudge leaves the journal unchanged")
  const held=[startX-1,startX-2,startX-3]
  const fine=await act("Release one held fine nudge",async()=>{
    try {
      for(const x of held) {
        await page.keyboard.down("ArrowLeft")
        await painted(x,initial.revision)
        assert.deepEqual(await journal(),initialBytes,"Holding the arrow leaves the journal unchanged")
      }
    } finally { await page.keyboard.up("ArrowLeft") }
  })
  const fineX=held.at(-1)
  const fineMove=logoXTransaction(initial,fine,"move",fineX)
  await painted(fineX,fine.revision)
  const undone=await undo()
  assert.deepEqual(undone.overrides,initial.overrides)
  await painted(startX,undone.revision)
  const redone=await redo()
  assert.deepEqual(redone.overrides,fine.overrides)
  await painted(fineX,redone.revision)

  const limit=16384, nearLimit=limit-5
  await enter("X",String(nearLimit))
  const near=await store()
  assert.equal(near.overrides[logo]["layout.x"],nearLimit)
  await painted(nearLimit,near.revision)
  const coarse=await act("Clamp one coarse nudge at the X limit",()=>canvas().press("Shift+ArrowRight"))
  const coarseMove=logoXTransaction(near,coarse,"move",limit)
  await painted(limit,coarse.revision)
  const clampedBytes=await journal()
  await canvas().press("ArrowRight")
  await canvas().press("Shift+ArrowRight")
  assert.deepEqual(await journal(),clampedBytes,"Outward arrows at the limit leave the journal unchanged")
  await painted(limit,coarse.revision)
  const clampedUndo=await undo()
  assert.deepEqual(clampedUndo.overrides,near.overrides)
  assert.deepEqual(clampedUndo.history,coarse.history)
  await painted(nearLimit,clampedUndo.revision)
  const removeSeed=await undo()
  await painted(fineX,removeSeed.revision)
  const restored=await undo()
  assert.deepEqual(restored.overrides,initial.overrides)
  await painted(startX,restored.revision)
  evidence.checks.push({owner:logo,field:"layout.x",scope:"instance",cases:["KBD-08","KBD-09"],
    action:"Coalesce held fine nudges and clamp a coarse nudge in Design",start:{x:startX,y},held,
    fineMove,coarseMove,limit,noWriteOnUnheldRelease:true,noWriteAtLimit:true,
    undo:undone.revision,redo:redone.revision,restored:restored.revision})
}
async function quietFocus(name) {
  const unchanged=await journal()
  const pixels=await designRaster(page)
  await field(name).focus()
  await field(name).press("Enter")
  await field(name).press("Tab")
  assert.deepEqual(await journal(),unchanged)
  assert.equal(await designRaster(page),pixels)
}
async function rejectMalformed(input,text,insert,settled,reason="Enter a complete number.") {
  const before=await journal(),pixels=await designRaster(page)
  const rowHeight=()=>input.evaluate(node=>node.closest("[data-property-id]").getBoundingClientRect().height)
  const settledHeight=await rowHeight()
  await input.focus();await input.press("Control+a");await insert()
  assert.equal(await input.inputValue(),text)
  await assertFieldValidation(input,reason)
  assert.equal(await rowHeight(),settledHeight,"A rejected draft must preserve the property row height")
  if(text==="=20 / 0"){
    const screenshot="invalid-numeric-inspector.png"
    const bytes=await panel().screenshot({path:path.join(run,screenshot),animations:"disabled"})
    evidence.checks.push({field:"layout.x",draft:text,accessibleReason:reason,rowHeight:settledHeight,
      screenshot,sha256:createHash("sha256").update(bytes).digest("hex")})
  }
  await until(async()=>await designRaster(page)===pixels,"Discard transient numeric preview")
  await input.press("Enter");await input.press("Tab")
  assert.equal(await input.inputValue(),text)
  assert.deepEqual(await journal(),before)
  await input.focus();await input.press("Escape")
  await until(async()=>await input.inputValue()===settled,"Restore settled field or mixed indication")
  assert.equal(await designRaster(page),pixels)
}
async function paste(input,text){
  await input.evaluate((node,value)=>{
    const data=new DataTransfer()
    data.setData("text/plain",value)
    const event=new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true})
    if(node.dispatchEvent(event))document.execCommand("insertText",false,value)
  },text)
}
async function numericDraftRecovery() {
  await select(logo)
  const x=field("X")
  const unchanged=await journal()
  await x.fill("=".padEnd(8193,"1"))
  assert.equal(await x.inputValue(),"27","A rejected paste must preserve the previous entry")
  assert.equal(await x.getAttribute("aria-invalid"),"true")
  await x.press("Enter");await x.press("Tab")
  assert.deepEqual(await journal(),unchanged)
  await x.press("Escape")
  await rejectMalformed(x,"1-2",()=>x.pressSequentially("1-2"),"27")
  await rejectMalformed(x,"=20 / 0",()=>paste(x,"=20 / 0"),"27","Use a divisor other than zero.")
  await rejectMalformed(x,"=16384 + 1",()=>paste(x,"=16384 + 1"),"27",/Enter a number from .* to .+\./)
  const before=await journal()
  await x.focus();await x.press("Control+a");await x.pressSequentially("=(20 + 5) / 2")
  await exactDesign("data-logo-x",12.5)
  assert.deepEqual(await journal(),before)
  await x.press("Escape");await logoValue(27,"27")
  await enter("X","=(20 + 5) / 2")
  await logoValue(12.5,"12.5")
  await undo();await logoValue(27,"27")

  const composing=await journal()
  const inputSession=await page.context().newCDPSession(page)
  try {
    await x.focus();await x.press("Control+a")
    await inputSession.send("Input.imeSetComposition",{text:"１８",selectionStart:2,selectionEnd:2})
    await until(async()=>await x.inputValue()==="１８","Display the active composition")
    await exactDesign("data-logo-x",27)
    assert.deepEqual(await journal(),composing)
    await inputSession.send("Input.insertText",{text:"１８"})
    await exactDesign("data-logo-x",18)
    assert.deepEqual(await journal(),composing)
    await act("Commit completed numeric composition",()=>x.press("Tab"))
    await logoValue(18,"18")
    await undo();await logoValue(27,"27")
  } finally {
    await inputSession.detach()
  }
  await enter("X","3,000.125")
  await logoValue(3000.13,"3000.13")
  await reset("Location X")
  await select(start)
  const search=panel().getByLabel("Search Properties")
  await search.fill("Padding")
  const disclosure=button(panel(),"Padding")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  await enter("Padding Left","8")
  for(const owner of [options,main+"/entry/2"])await row(owner).click({modifiers:["Control"]})
  await search.fill("Padding")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  const mixed=field("Padding Left")
  assert.equal(await mixed.getAttribute("placeholder"),"Mixed")
  await rejectMalformed(mixed,"=12 / 2",()=>paste(mixed,"=12 / 2"),"")
  await rejectMalformed(mixed,"1.2.3",()=>page.keyboard.insertText("1.2.3"),"")
  await rejectMalformed(mixed,"1-2",()=>paste(mixed,"1-2"),"")
  assert.equal(await mixed.getAttribute("placeholder"),"Mixed")
  await select(start);await undo()
  await search.fill("")
  assert.deepEqual((await store()).overrides,baseline.overrides)
  evidence.checks.push({action:"Recover malformed numeric input on a single owner and three mixed menu rows",
    field:"layout.paddingLeft",owners:[start,options,main+"/entry/2"],grouped:3000.13})
}
async function reopen() {
  await editor.close()
  await launch(false)
  assert.equal(await row(owner).getAttribute("aria-selected"),"true")
}
async function showInsets() {
  const control=button(panel(),"Hit Insets")
  if (await control.getAttribute("aria-expanded")!=="true") await control.click()
  return control.locator(".property-summary")
}
async function snapshot() {
  const rowMetrics={}
  for (const id of [start,options,main+"/entry/2"]) {
    await row(id).click()
    const box=page.locator('.design-selection[data-owner="'+id+'"]')
    rowMetrics[id]=await until(async()=>{
      const value=await box.evaluate(node=>({width:node.style.width,height:node.style.height}))
      return parseFloat(value.width)>0 && parseFloat(value.height)>0 && value
    },"measured row glyph extent")
  }
  await row(logo).click()
  const node=await canvas().evaluate(c=>({png:c.toDataURL("image/png"),metrics:{...c.dataset},width:c.width,height:c.height}))
  const pixels=Buffer.from(node.png.slice(node.png.indexOf(",")+1),"base64")
  const sha256=createHash("sha256").update(pixels).digest("hex")
  assert.ok(Number(node.metrics.glyphs)>0)
  return {pixels,details:{sha256,rowMetrics,metrics:node.metrics,width:node.width,height:node.height}}
}
async function sameSnapshot(expected,name) {
  const current=await snapshot()
  evidence.checks.push({action:name,expected:expected.details,observed:current.details})
  try { await until(async()=>await designRaster(page)===expected.details.sha256,name+" at the pinned raster") }
  catch(error) {
    await fs.writeFile(path.join(path.dirname(output),"number-format-"+name+"-expected.png"),expected.pixels)
    const final=await snapshot()
    await fs.writeFile(path.join(path.dirname(output),"number-format-"+name+"-observed.png"),final.pixels)
    throw error
  }
}
async function observeLogo() {
  await canvas().evaluate(c=>{
    const sequence=[c.dataset.logoX]
    function collect(records) {
      for(const record of records)sequence.push(record.oldValue)
      sequence.push(c.dataset.logoX)
    }
    const observer=new MutationObserver(collect)
    observer.observe(c,{attributes:true,attributeFilter:["data-logo-x"],attributeOldValue:true})
    globalThis.endNumberFormatPaintTrace=()=>{
      collect(observer.takeRecords())
      observer.disconnect()
      return [...new Set(sequence.filter(v=>v!=null))]
    }
  })
}
async function measuredWidth() {
  return page.locator('.design-selection[data-owner="'+options+'"]').evaluate(node=>{
    const c=document.querySelector("canvas.design-surface")
    return parseFloat(node.style.width)*480/(Number(c.dataset.zoom)*c.height)
  })
}
async function checkMeasuredWidth() {
  const readout=field("Width")
  assert.equal(await readout.evaluate(node=>node.tagName),"OUTPUT")
  const calculated=await measuredWidth()
  const canonical=Number(expectedNumber(calculated))
  assert.ok(Math.abs(calculated-canonical)>.0005,"Expected a sub-hundredth source measurement")
  await visibleValue("Width",expectedNumber(calculated))
  const margin=calculated-canonical
  assert.ok(margin>0 && margin<.005,"Options source width must round down for the near-empty hit rectangle")
  await act("Use Insets on measured Content",async()=>{
    await field("Hit Area").click()
    await page.getByRole("option",{name:"Insets",exact:true}).click()
  })
  await showInsets()
  await enter("Hit Inset Left",String(canonical))
  const hitWidth=await page.locator(".design-hit-region").evaluate(node=>{
    const c=document.querySelector("canvas.design-surface")
    return parseFloat(node.style.width)*480/(Number(c.dataset.zoom)*c.height)
  })
  assert.ok(hitWidth>0 && Math.abs(hitWidth-margin)<.0002)
  const protectedJournal=await journal()
  await field("Sizing").click()
  const fixedOption=page.getByRole("option",{name:"Fixed",exact:true})
  assert.ok(await fixedOption.isDisabled(),"Fixed must reject a zero-width authored hit rectangle")
  const item=await fixedOption.boundingBox()
  await page.mouse.click(item.x+item.width/2,item.y+item.height/2)
  await page.keyboard.press("Escape")
  assert.equal((await field("Sizing").innerText()).trim(),"Content")
  assert.deepEqual(await journal(),protectedJournal)
  await reset("Hit Inset Left")
  await reset("Hit Area")
  evidence.checks.push({owner:options,action:"Prevent Fixed from collapsing a positive Content hit width",calculated,canonical,hitWidth})
  const frozen=await act("Materialize measured size",async()=>{
    await field("Sizing").click()
    await page.getByRole("option",{name:"Fixed",exact:true}).click()
  })
  const captured=frozen.originals[options]["layout.width"]
  assert.ok(Math.abs(captured-calculated)<.0002)
  assert.notEqual(captured,canonical)
  assert.equal(frozen.overrides[options]["layout.width"],canonical)
  assert.equal(frozen.history[frozen.cursor-1].after["layout.width"],canonical)
  await until(async()=>Math.abs(await measuredWidth()-canonical)<.0002,"canonical Fixed box")
  await reset("Size Width")
  await until(async()=>Math.abs(await measuredWidth()-captured)<.0002,"original source width")
  const after=await journal()
  await quietFocus("Width")
  assert.deepEqual(await journal(),after)
  await reset("Size Height")
  await reset("Sizing")
  await visibleValue("Width",expectedNumber(captured))
  assert.deepEqual((await store()).overrides,baseline.overrides)
  evidence.checks.push({owner:options,field:"layout.width",action:"Full-precision Content and original baseline, canonical Fixed authoring",calculated,captured,canonical})
}
try {
  assert.equal(process.platform,"win32")
  const parent=await parentJournal()
  const [message]=await Promise.race([once(messages,"line"),closed.then(code=>{
    throw Error(`QA fixture exited ${code}: ${fixtureErrors}`)
  })])
  ;({path:installation}=JSON.parse(message))
  const unroundedTotal=123.456+0.006
  assert.ok(Math.abs(unroundedTotal-123.462)<1e-12)
  for (const [amount,shown] of [[100,"$100"],[122.1,"$122.1"],[123.456,"$123.46"],[unroundedTotal,"$123.46"]]) {
    assert.equal(formatStudioNumber(amount,"USD"),shown)
  }
  assert.equal(formatStudioNumber(123.46+0.01,"USD"),"$123.47")
  evidence.checks.push({action:"Shared USD display formatter",unroundedTotal,displayedTotal:formatStudioNumber(unroundedTotal,"USD")})
  await launch(true)
  baseline=await edits.start()
  for (const id of [logo,start,options]) assert.equal(baseline.overrides[id],undefined,"Expected stock QA authoring fixture")
  await numericDraftRecovery()
  await select(logo)
  const stockPixels=await snapshot()
  const examples=[["100.00","100"],["122.10","122.1"],["2322.12","2322.12"],["2232.0","2232"],["-0.0041","0"],["123.456","123.46"]]
  for (const [typed,shown] of examples) {
    const canonical=Number(shown)
    await observeLogo()
    const bytes=await journal()
    if (typed==="123.456") {
      await field("X").fill(typed)
      assert.equal(await field("X").inputValue(),typed)
      await exactDesign("data-logo-x",canonical)
      await field("X").press("Escape")
      await logoValue(0,"0")
      assert.deepEqual(await journal(),bytes)
    }
    const accepted=await act("Enter X = "+typed,async()=>{
      await field("X").fill(typed)
      if (typed==="123.456") assert.equal(await field("X").inputValue(),typed)
      await exactDesign("data-logo-x",canonical)
      await field("X").press("Enter")
      await field("X").press("Tab")
    })
    await logoValue(canonical,shown)
    await quietFocus("X")
    await logoValue(canonical,shown)
    const painted=await page.evaluate(()=>globalThis.endNumberFormatPaintTrace())
    assert.ok(painted.includes(String(canonical)))
    assert.ok(painted.every(v=>String(Number(expectedNumber(Number(v))))===v),JSON.stringify(painted))
    const transaction=accepted.history[accepted.cursor-1]
    assert.equal(transaction.after["layout.x"],canonical)
    evidence.checks.push({owner:logo,field:"layout.x",typed,shown,stored:canonical,painted,transaction})
  }
  const precisionPixels=await snapshot()
  await act("Paste at visible end",async()=>{
    const input=field("X")
    await input.focus()
    await input.evaluate(node=>node.setSelectionRange(node.value.length,node.value.length))
    await paste(input,"7")
    assert.equal(await input.inputValue(),"123.467")
    await exactDesign("data-logo-x",123.47)
    await input.press("Tab")
  })
  await logoValue(123.47,"123.47")
  await undo()
  await logoValue(123.46,"123.46")
  const beforeFieldStep=await store()
  const xInput=field("X")
  await xInput.focus()
  await xInput.and(page.locator(":focus")).waitFor()
  const stepped=await act("Step canonical X",()=>page.keyboard.press("ArrowUp"))
  const fieldStep=logoXTransaction(beforeFieldStep,stepped,"set",124.46)
  await logoValue(124.46,"124.46")
  await exactDesign("data-logo-y",8)
  evidence.checks.push({owner:logo,field:"layout.x",scope:"instance",cases:["KBD-08"],
    action:"Step only X with the focused number field",transaction:fieldStep})
  await undo()
  await logoValue(123.46,"123.46")
  await undo()
  await logoValue(0,"0")
  await redo()
  await logoValue(123.46,"123.46")
  const saved=await journal()
  await reopen()
  await logoValue(123.46,"123.46")
  assert.deepEqual(await journal(),saved)
  await sameSnapshot(precisionPixels,"reopen")
  await quietFocus("X")
  await reset("Location X")
  await logoValue(27,"27")
  await sameSnapshot(stockPixels,"reset")
  await undo()
  await logoValue(123.46,"123.46")
  await redo()
  await logoValue(27,"27")
  evidence.checks.push({owner:logo,action:"Canonical authored value and pixels survived Undo, Redo, reopen and child Reset",stockPixels:stockPixels.details.sha256,precisionPixels:precisionPixels.details.sha256})

  await nudgeBoundsAndRepeat()

  await select(start)
  await enter("X","322.126")
  await select(options)
  await visibleValue("X","322.13")
  assert.equal(await field("X").evaluate(node=>node.tagName),"OUTPUT")
  await exactDesign("data-options-x",322.13)
  assert.equal((await store()).overrides[options],undefined)
  await select(start)
  await reset("Location X")
  await exactDesign("data-options-x",320)
  evidence.checks.push({owner:options,field:"layout.x",derived:true,shown:"322.13",design:322.13})

  await select(options)
  await checkMeasuredWidth()
  const hit=()=>panel().getByRole("combobox",{name:"Hit Area",exact:true})
  await act("Use Insets",async()=>{
    await hit().click()
    await page.getByRole("option",{name:"Insets",exact:true}).click()
  })
  const summary=await showInsets()
  const rect=()=>page.locator(".design-hit-region").evaluate(node=>({
    width:parseFloat(node.style.width),height:parseFloat(node.style.height),
    zoom:Number(document.querySelector("canvas.design-surface").dataset.zoom),rasterHeight:document.querySelector("canvas.design-surface").height,
  }))
  const original=await rect()
  await enter("Hit Inset Left","4.567")
  await visibleValue("Hit Inset Left","4.57")
  await until(async()=>await summary.innerText()==="L 4.57 · T 0 · R 0 · B 0 px","One inset summary")
  const changed=await rect()
  const delta=(original.width-changed.width)*480/(original.rasterHeight*original.zoom)
  assert.ok(Math.abs(delta-4.57)<.001,JSON.stringify({original,changed,delta}))
  assert.equal((await store()).overrides[options]["input.insetLeft"],4.57)
  await quietFocus("Hit Inset Left")
  await enter("Hit Inset Right","4.567")
  await until(async()=>await summary.innerText()==="H 4.57 · V 0 px","Independent horizontal and vertical summary")
  for (const side of ["Top","Bottom"]) await enter("Hit Inset "+side,"4.567")
  await until(async()=>await summary.innerText()==="All 4.57 px","Equal inset summary")
  const fields=(await store()).overrides[options]
  for (const side of ["Left","Top","Right","Bottom"]) assert.equal(fields["input.inset"+side],4.57)
  await reset("Hit Inset Left")
  await until(async()=>await summary.innerText()==="L 0 · T 4.57 · R 4.57 · B 4.57 px","Single inset Reset summary")
  for (const side of ["Top","Right","Bottom"]) await reset("Hit Inset "+side)
  await reset("Hit Area")
  assert.deepEqual((await store()).overrides,baseline.overrides)
  assert.deepEqual(await parentJournal(),parent)
  evidence.checks.push({owner:options,action:"All, axes and four-edge summaries",shown:"4.57",stored:4.57,measuredInset:delta})
  evidence.outcome="Passed"
  delete evidence.step
} catch (error) {
  evidence.failure=String(error).split("Browser logs:")[0]
  evidence.inspectorFailure=await editorFailure(page).catch(error=>({error:String(error)}))
  console.error(evidence.step,evidence.failure)
  process.exitCode=1
  try {
    if (page?.isClosed()) await launch(false)
    await edits.restoreFailedEdits(page)
  } catch(recovery) { evidence.recoveryFailure=String(recovery) }
} finally {
  try { await editor.close() }
  finally {
    if(installation) {
      const final=await store()
      evidence.finalRevision=final.revision
      evidence.finalOverrides=final.overrides
    }
    fixture.stdin.end()
    if(await closed!==0) {
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
