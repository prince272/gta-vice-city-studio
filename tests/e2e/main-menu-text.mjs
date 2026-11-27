import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {captureFrame, retainFrame} from "./design-frame.mjs"
import {button, connect, designRaster, editorFailure, journal as parentJournal, stoppedEditor, trackedEdits, until} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"text-profile")
const resourceDiagnostic=process.argv.includes("--caption-resource-redo")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  path.dirname(output),"main-menu-text"],{windowsHide:true})
const leaseExit=once(lease,"close").then(([code])=>code)
const leaseReady=createInterface({input:lease.stdout})
let installation, leaseErrors=""
lease.stderr.setEncoding("utf8").on("data",chunk=>{leaseErrors+=chunk})
const journal=()=>fs.readFile(path.join(installation,".vice-city-studio","installation.json"))
const store=()=>journal().then(JSON.parse)
const editor=stoppedEditor(evidence), edits=trackedEdits(evidence,store)
const screen="MENUPAGE_START_MENU"
const optionsOwner=[screen+"/entry/1","Options"]
const owners=[
  [screen+"/heading","MAIN MENU"], [screen+"/entry/0","Start Game"],
  optionsOwner, [screen+"/entry/2","Quit Game"],
]
const modes=["Literal Text","Game Text Resource","Formatted Text"]
const colourTokens={
  b:"#1b5982",g:"#ff96e1",h:"#e1e1e1",l:"#000000",o:"#e57d7e",p:"#a86efc",
  q:"#c790cb",r:"#ff96e1",t:"#56d492",w:"#afafaf",x:"#00ffff",y:"#ffe34f",
}
const stockInk="#ff96e1"
let page, owner, baseline
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const field=id=>panel().locator('[data-property-id="'+id+'"]')
const mode=()=>field("text.mode").getByRole("combobox")
const edit=(name,perform,step)=>edits.action(owner,name,perform,step)
const reset=label=>edit("Reset "+label,()=>button(panel(),"Reset "+label+" to Original").click())
const undo=label=>edit("Undo "+label,()=>button(page,"Undo").click(),-1)
const redo=label=>edit("Redo "+label,()=>button(page,"Redo").click())
const controls=["text.key","text.literal","text.formatted"]

async function open(first) {
  page=await editor.launch(profile)
  if(first)await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
}
async function inspect() {
  await panel().getByLabel("Search Properties").fill("Content")
  await mode().waitFor()
}
async function reopen() {
  const saved=await journal()
  await editor.close()
  await open(false)
  assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  await inspect()
  assert.deepEqual(await journal(),saved)
}
async function captionContext() {
  return page.evaluate(()=>{
    const focus=document.activeElement
    return {
      screen:document.querySelector('[role="tab"][data-screen-id][aria-selected="true"]')?.dataset.screenId,
      owners:Array.from(document.querySelectorAll('[data-instance-id][aria-selected="true"]'),item=>item.dataset.instanceId),
      revision:document.querySelector('canvas.design-surface')?.dataset.designRevision,
      caption:document.querySelector('[aria-label="Selected properties"] [data-property-id="source.resolvedCaption"] dd')?.innerText,
      focus:{
        field:focus?.closest('[data-property-id]')?.getAttribute('data-property-id'),
        role:focus?.getAttribute('role')??focus?.tagName,
        label:focus?.getAttribute('aria-label')??focus?.getAttribute('title'),
      },
    }
  })
}
async function resetCaptionField(label) {
  const observations=evidence.captionResets??=[]
  const observation={owner,label,before:{journalRevision:edits.revision,...await captionContext()}}
  observations.push(observation)
  const saved=await reset(label)
  observation.after={journalRevision:saved.revision,...await captionContext()}
}
async function readout(caption) {
  await until(async()=>{
    const context=await captionContext()
    evidence.captionContext={expected:{screen,owner,caption},actual:context}
    return context.screen===screen && context.owners.length===1 && context.owners[0]===owner && context.caption===caption
  },"resolved caption for "+owner+": "+JSON.stringify(caption))
}
async function raster(expected) {
  await until(async()=>await designRaster(page)===expected,"restored caption raster")
}
async function differentRaster(before) {
  return until(async()=>{const current=await designRaster(page);return current!==before && current},"changed caption raster")
}
async function resourceRoundTrip(picker,stock,stockRaster) {
  const canvas=page.locator("canvas.design-surface")
  const chosen=await edit("Choose ACCURA",async()=>{
    await picker().fill("ACCURA")
    await page.getByRole("option",{name:/ACCURA.*Accuracy/}).click()
  })
  await readout("Accuracy")
  let expected
  try {
    await until(async()=>{
      expected=await captureFrame(canvas)
      return expected.metadata.designRevision===String(chosen.revision) && expected.sha256!==stockRaster
    },"changed caption raster at revision "+chosen.revision)
  } catch(error) {
    if(expected)await retainFrame(output,evidence,owner.replaceAll("/","-")+"-resource-choice.png",expected,
      {owner,label:"last choice frame",journalRevision:chosen.revision,caption:"Accuracy"})
    throw error
  }
  await undo("Game Text Resource")
  await readout(stock)
  await raster(stockRaster)
  const redone=await redo("Game Text Resource")
  await readout("Accuracy")
  let observed
  async function record() {
    for(const [label,revision,frame] of [["expected",chosen.revision,expected],["observed",redone.revision,observed]]) {
      const file=owner.replaceAll("/","-")+"-resource-redo-"+label+".png"
      await retainFrame(output,evidence,file,frame,{owner,label,journalRevision:revision,caption:"Accuracy"})
    }
  }
  try {
    await until(async()=>{
      observed=await captureFrame(canvas)
      return observed.sha256===expected.sha256 && observed.metadata.designRevision===String(redone.revision)
    },"restored caption raster at revision "+redone.revision)
  } catch(error) {
    try {observed??=await captureFrame(canvas);await record()}
    catch(captureError) {evidence.frameCaptureFailure=String(captureError)}
    throw error
  }
  if(resourceDiagnostic)await record()
  return expected.sha256
}
async function choose(label,visible) {
  await edit("Text Mode "+label,async()=>{
    await mode().click()
    await page.getByRole("option",{name:label,exact:true}).click()
  })
  await activeMode(label,visible)
}
async function activeMode(label,visible) {
  await until(async()=>await mode().innerText()===label,"Text Mode "+label)
  await field(visible).waitFor()
  for(const hidden of controls.filter(id=>id!==visible))await field(hidden).waitFor({state:"hidden"})
  await field("text.fallback").waitFor({state:visible==="text.key"?"visible":"hidden"})
}
async function typeText(id,value) {
  const input=field(id).locator("textarea")
  await edit("Set "+id,async()=>{await input.fill(value);await input.press("Control+Enter")})
}

async function checkInvalidLiteral(fieldId,caption,unchanged) {
  const input=field(fieldId).locator("textarea")
  const before=await journal(), saved=await input.inputValue()
  for(const [invalid,message] of [
    ["Invalid \u0001","Enter text without unsupported control characters."],
    ["é".repeat(2049),"Enter at most 4096 UTF-8 bytes."],
  ]) {
    await input.fill(invalid)
    await input.press("Control+Enter")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await assertFieldValidation(input, message)
    assert.equal(await input.inputValue(),invalid)
    await readout(caption)
    await raster(unchanged)
    assert.deepEqual(await journal(),before)
    await input.press("Escape")
    await until(async()=>await input.inputValue()===saved,fieldId+" restored after Escape")
  }
}

async function inkCounts(colours) {
  return page.locator("canvas.design-surface").evaluate((canvas,targets)=>{
    // Keep repeated pixel readback on a scratch surface so it cannot change
    // the live canvas's rendering backend during the snapshot comparisons.
    const sample=new OffscreenCanvas(canvas.width,canvas.height)
    const context=sample.getContext("2d",{willReadFrequently:true})
    context.drawImage(canvas,0,0)
    const {data}=context.getImageData(0,0,sample.width,sample.height)
    const packed=new Map(targets.map(target=>[parseInt(target.slice(1),16),target]))
    const counts=Object.fromEntries(targets.map(target=>[target,0]))
    for(let i=0;i<data.length;i+=4) {
      if(data[i+3]!==255) continue
      const target=packed.get((data[i]<<16)|(data[i+1]<<8)|data[i+2])
      if(target) counts[target]++
    }
    return counts
  },colours)
}

async function checkColourTokens(empty) {
  const input=field("text.formatted").locator("textarea")
  const before=await journal()
  const colours=[...new Set(Object.values(colourTokens))]
  const blank=await inkCounts(colours)
  await input.fill("MMMM")
  await readout("MMMM")
  const stock=await until(async()=>{
    const counts=await inkCounts(colours)
    return counts[stockInk]>blank[stockInk]+10 && counts
  },"stock caption ink")
  const stockRaster=await designRaster(page)
  const painted={}
  for(const [token,colour] of Object.entries(colourTokens)) {
    const prefix=colour===stockInk?"~x~":""
    await input.fill(prefix+"~"+token+"~MMMM")
    const counts=await until(async()=>{
      const current=await inkCounts([colour,stockInk])
      return colour===stockInk ? current[stockInk]===stock[stockInk] && current :
        current[colour]>stock[colour]+10 && current[stockInk]===blank[stockInk] && current
    },"canvas pixels for ~"+token+"~")
    if(colour===stockInk) await until(async()=>await designRaster(page)===stockRaster,
      "stock raster for ~"+token+"~")
    painted[token]={colour,pixels:counts[colour]}
  }
  await input.fill("~x~MM~s~MM")
  const split=await until(async()=>{
    const counts=await inkCounts([colourTokens.x,stockInk])
    return counts[colourTokens.x]>blank[colourTokens.x]+10 &&
      counts[stockInk]>blank[stockInk]+10 && counts[stockInk]<stock[stockInk] && counts
  },"restored default ink within the same glyph run")
  await readout("MMMM")
  await input.press("Escape")
  await readout("Empty")
  await raster(empty)
  assert.deepEqual(await journal(),before)
  evidence.checks.push({id:"caption-colour-tokens",owner,painted,split})
}

async function checkFormattedBoundaries(empty) {
  const input=field("text.formatted").locator("textarea")
  const before=await journal()
  for (const invalid of ["Unknown ~z~", "Control \u0001", "é".repeat(2049)]) {
    await input.fill(invalid)
    await input.press("Control+Enter")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    assert.equal(await input.inputValue(),invalid)
    await readout("Empty")
    await raster(empty)
    assert.deepEqual(await journal(),before)
    await input.press("Escape")
  }
  const maximum="é".repeat(2048)
  await typeText("text.formatted",maximum)
  assert.equal((await store()).overrides[owner]["text.caption"].translations.american.values["text.formatted"],maximum)
  await readout(maximum)
  await differentRaster(empty)
  await reset("Formatted Text")
  await readout("Empty")
  await raster(empty)

  // The selected face draws only its supported characters. A distinct
  // intermediate frame rules out accepting a stale capture of the reference.
  const restored=await journal()
  await input.fill("AZ")
  await readout("AZ")
  const supported=await differentRaster(empty)
  await input.fill("AAAAZ")
  await readout("AAAAZ")
  await differentRaster(supported)
  await input.fill("A\u{10FFFF}Z")
  await readout("A\u{10FFFF}Z")
  await raster(supported)
  await input.press("Escape")
  await readout("Empty")
  await raster(empty)
  assert.deepEqual(await journal(),restored)
}

async function checkUnavailableResource() {
  const qaBefore=await parentJournal()
  const fixture=spawn("python",[
    fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),path.dirname(output),
  ],{windowsHide:true})
  const complete=once(fixture,"close").then(([code])=>code)
  const ready=createInterface({input:fixture.stdout})
  let errors=""
  fixture.stderr.setEncoding("utf8").on("data",chunk=>{errors+=chunk})
  try {
    const [line]=await Promise.race([
      once(ready,"line"),
      complete.then(code=>{throw Error("Caption fixture exited early ("+code+"): "+errors)}),
    ])
    const seed=JSON.parse(line)
    const file=path.join(seed.path,".vice-city-studio","installation.json")
    const snapshot=()=>fs.readFile(file)
    await editor.close()
    page=await editor.launch(path.join(path.dirname(output),"fallback-profile"))
    await page.getByLabel("Installation Folder").fill(seed.path)
    await connect(page,false,{keyboard:true})
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    for(const [id,stock] of owners) {
      owner=id
      const {"text.key":key,"text.fallback":fallback}=seed.overrides[id]
      await tree(id).click()
      await inspect()
      const before=await snapshot()
      const previous=JSON.parse(before)
      const expected={...previous.overrides,[id]:{"text.fallback":fallback}}
      const picker=field("text.key").getByRole("combobox")
      const diagnostic="The game text resource is unavailable for this caption."
      await assertFieldValidation(picker, diagnostic)
      assert.equal(await picker.inputValue(),key)
      assert.equal(await picker.getAttribute("aria-invalid"),"true")
      await readout(fallback)
      const unavailableRaster=await designRaster(page)
      assert.deepEqual(await snapshot(),before)

      await button(panel(),"Reset Game Text Resource to Original").click()
      await readout(stock)
      const originalRaster=await differentRaster(unavailableRaster)
      await panel().getByText(diagnostic,{exact:true}).waitFor({state:"detached"})
      const restored=JSON.parse(await snapshot())
      assert.equal(restored.revision,previous.revision+1)
      assert.deepEqual(restored.overrides,expected)

      await button(page,"Undo").click()
      await readout(fallback)
      await raster(unavailableRaster)
      const undone=JSON.parse(await snapshot())
      assert.equal(undone.revision,previous.revision+2)
      assert.deepEqual(undone.overrides,previous.overrides)
      await button(page,"Redo").click()
      await readout(stock)
      await raster(originalRaster)
      const redone=JSON.parse(await snapshot())
      assert.equal(redone.revision,previous.revision+3)
      assert.deepEqual(redone.overrides,expected)
      evidence.checks.push({id:"unavailable-caption-resource",owner:id,key,fallback,
        unavailableRaster,originalRaster,qaUnchanged:true})
    }
    assert.deepEqual(await parentJournal(),qaBefore)
  } finally {
    try { await editor.close() }
    finally {
      fixture.stdin.end()
      assert.equal(await complete,0,errors)
      ready.close()
    }
  }
}

try {
  assert.equal(process.platform,"win32")
  const originalQA=await parentJournal()
  const [line]=await Promise.race([once(leaseReady,"line"),leaseExit.then(code=>{
    throw Error("Caption authoring fixture exited early ("+code+"): "+leaseErrors)
  })])
  installation=JSON.parse(line).path
  baseline=await edits.start()
  assert.deepEqual(baseline.overrides,{})
  await open(true)
  for (const [id,stock] of resourceDiagnostic?[optionsOwner]:owners) {
    owner=id
    await tree(owner).click()
    await inspect()
    await readout(stock)
    const stockRaster=await designRaster(page), untouched=await journal()
    await mode().click()
    assert.deepEqual(await page.getByRole("option").allTextContents(),modes)
    await page.keyboard.press("Escape")
    assert.deepEqual(await journal(),untouched)

    const picker=()=>field("text.key").getByRole("combobox")
    await picker().fill("definitely missing key")
    await page.getByText("No matching game text",{exact:true}).waitFor()
    await picker().press("Escape")
    assert.deepEqual(await journal(),untouched)
    const resourceRaster=await resourceRoundTrip(picker,stock,stockRaster)
    if(resourceDiagnostic) {
      await reset("Game Text Resource")
      await readout(stock)
      await raster(stockRaster)
      assert.deepEqual((await store()).overrides,baseline.overrides)
      break
    }

    const fallback="A literal ~ fallback"
    const fallbackInput=()=>field("text.fallback").locator("textarea")
    await checkInvalidLiteral("text.fallback","Accuracy",resourceRaster)
    await typeText("text.fallback",fallback)
    await undo("Fallback Text")
    await until(async()=>await fallbackInput().inputValue()==="","empty fallback after Undo")
    await redo("Fallback Text")
    await readout("Accuracy")
    await raster(resourceRaster)
    await reopen()
    await activeMode("Game Text Resource","text.key")
    assert.equal(await picker().inputValue(),"ACCURA")
    assert.equal(await fallbackInput().inputValue(),fallback)
    await readout("Accuracy")
    await raster(resourceRaster)
    await reset("Fallback Text")
    await until(async()=>await fallbackInput().inputValue()==="","empty fallback after Reset")
    assert.equal(await picker().inputValue(),"ACCURA")
    await reset("Game Text Resource")
    await readout(stock)
    await raster(stockRaster)

    await choose("Literal Text","text.literal")
    await undo("Literal Text Mode")
    await activeMode("Game Text Resource","text.key")
    await readout(stock)
    await redo("Literal Text Mode")
    await activeMode("Literal Text","text.literal")
    await readout("Empty")
    const literal=field("text.literal").locator("textarea")
    const empty=await differentRaster(stockRaster), beforeDraft=await journal()
    await checkInvalidLiteral("text.literal","Empty",empty)
    await literal.fill("Live ~n~ literal")
    await readout("Live ~n~ literal")
    await differentRaster(empty)
    await literal.press("Escape")
    await readout("Empty")
    await raster(empty)
    assert.deepEqual(await journal(),beforeDraft)
    const literalValue="Café ~n~ text"
    await typeText("text.literal",literalValue)
    await readout(literalValue)
    const literalRaster=await differentRaster(empty)
    await undo("Literal Caption")
    await readout("Empty")
    await raster(empty)
    await redo("Literal Caption")
    await readout(literalValue)
    await raster(literalRaster)
    await reopen()
    await activeMode("Literal Text","text.literal")
    assert.equal(await field("text.literal").locator("textarea").inputValue(),literalValue)
    await readout(literalValue)
    await raster(literalRaster)
    await reset("Text")
    await readout("Empty")

    await choose("Formatted Text","text.formatted")
    await undo("Formatted Text Mode")
    await activeMode("Literal Text","text.literal")
    await readout("Empty")
    await redo("Formatted Text Mode")
    await activeMode("Formatted Text","text.formatted")
    const formatted=field("text.formatted").locator("textarea"), beforeInvalid=await journal()
    await formatted.fill("Incomplete ~g")
    await formatted.press("Control+Enter")
    assert.equal(await formatted.getAttribute("aria-invalid"),"true")
    assert.equal(await formatted.inputValue(),"Incomplete ~g")
    await readout("Empty")
    assert.deepEqual(await journal(),beforeInvalid)
    await formatted.press("Escape")
    await checkFormattedBoundaries(empty)
    await checkColourTokens(empty)
    const authored="~y~Golden~~~n~~s~Second line"
    await typeText("text.formatted",authored)
    await readout("Golden~\nSecond line")
    const authoredRaster=await differentRaster(empty)
    await undo("Formatted Caption")
    await readout("Empty")
    await raster(empty)
    await redo("Formatted Caption")
    await readout("Golden~\nSecond line")
    await raster(authoredRaster)
    await reopen()
    await activeMode("Formatted Text","text.formatted")
    await readout("Golden~\nSecond line")
    await raster(authoredRaster)
    assert.equal(await field("text.formatted").locator("textarea").inputValue(),authored)
    await resetCaptionField("Formatted Text")
    await readout("Empty")
    await resetCaptionField("Text Mode")
    await readout(stock)
    await raster(stockRaster)
    await undo("Reset Text Mode")
    await activeMode("Formatted Text","text.formatted")
    await readout("Empty")
    await redo("Reset Text Mode")
    await activeMode("Game Text Resource","text.key")
    await readout(stock)
    await raster(stockRaster)
    assert.deepEqual((await store()).overrides,baseline.overrides)
    evidence.checks.push({id:"caption-journey",owner:id,modes,stockRaster,empty,authoredRaster,
      fieldAssertions:{
        "text.mode":["undo-redo-and-reopen-in-all-modes"],
        "text.key":["undo-redo-and-reopen-selected-resource"],
        "text.literal":["undo-redo-and-reopen-literal","invalid-control-and-byte-limit"],
        "text.formatted":["unknown-token-and-control-validation","4096-utf8-byte-boundary","missing-glyph-omitted-in-exact-face",
          "all-applicable-token-and-byte-boundary-cases"],
        "text.fallback":["undo-redo-and-reopen-fallback","invalid-control-and-byte-limit"],
      },
      assertions:["source","dependent-fields","resource-search","resolved-caption","live-preview","invalid-draft",
        "cancel","single-transaction","scoped-resets","undo-redo","reopen","unchanged-peers"]})
  }
  if(!resourceDiagnostic)await checkUnavailableResource()
  evidence.finalRevision=(await store()).revision
  assert.deepEqual(await parentJournal(),originalQA)
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error).split("Browser logs:")[0]
  evidence.diagnostics=await editorFailure(page).catch(e=>String(e))
  if(page && !page.isClosed()) {
    try {
      const draft=panel().locator("textarea:focus")
      if(await draft.count()) await draft.press("Escape")
      await edits.restoreFailedEdits(page)
    } catch(recovery) { evidence.recoveryFailure=String(recovery) }
  }
  process.exitCode=1
  console.error(error)
} finally {
  try { await editor.close() }
  finally {
    lease.stdin.end()
    if(await leaseExit!==0) {
      evidence.outcome="Failed"
      evidence.fixtureFailure=leaseErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
