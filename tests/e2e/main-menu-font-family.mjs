import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, connect, designRaster, editorFailure, journal, seedSavedFont, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const profile=path.join(directory,"font-family-profile")
const menu="MENUPAGE_START_MENU", target=menu+"/entry/1"
const field="text.face"
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  directory,"main-menu-font-family"],{windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let page, installation, fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const input=()=>properties().getByRole("combobox",{name:"Font Family",exact:true})
const saved=async()=>JSON.parse(await fs.readFile(path.join(installation,".vice-city-studio/installation.json")))
const option=label=>page.getByRole("option",{name:label,exact:true})
const dimensions=()=>page.locator(`.design-selection[data-owner="${target}"]`).evaluate(node=>
  [parseFloat(node.style.width),parseFloat(node.style.height)])
const coverage=()=>properties().locator("[data-font-coverage]")
const diagnostics=()=>page.getByRole("tabpanel",{name:"Diagnostics",exact:true})
const targetGlyphs=()=>page.locator("canvas.design-surface").evaluate(canvas=>Number(canvas.dataset.glyphs))

async function caption(value){
  await properties().getByLabel("Search Properties").fill("Content")
  const content=properties().locator('[data-property-id="text.literal"] textarea')
  const resolved=properties().locator('[data-property-id="source.resolvedCaption"] dd')
  await content.fill(value)
  await until(async()=>await resolved.innerText()===value,"resolved caption before save")
  const after=await transaction(`Save caption ${value}`,()=>content.press("Control+Enter"))
  assert.equal(after.overrides[target]["text.caption"].translations.american.values["text.literal"],value)
  await until(async()=>await resolved.innerText()===value,"resolved caption after save")
  await properties().getByLabel("Search Properties").fill("Typography")
}

async function captionInk(){
  return page.locator("canvas.design-surface").evaluate(canvas=>{
    const top=Math.floor(Number(canvas.dataset.optionsY)*canvas.height/448)
    const {width}=canvas
    const data=canvas.getContext("2d").getImageData(0,top,width,27).data
    const points=[]
    for(let i=0;i<data.length;i+=4){
      if(data[i]===255 && data[i+1]===150 && data[i+2]===225) points.push([(i/4)%width,Math.floor(i/4/width)])
    }
    if (!points.length) return null
    const minX=Math.min(...points.map(([x])=>x)), minY=Math.min(...points.map(([,y])=>y))
    return {minX,minY,mask:points.map(([x,y])=>`${x-minX},${y-minY}`)}
  })
}

async function open(first){
  page=await editor.launch(profile)
  if(first) await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  if(await tree(menu).getAttribute("aria-expanded")==="false") await tree(menu).locator(".disclosure").click()
  await tree(target).click()
  await properties().getByLabel("Search Properties").fill("Typography")
  await until(()=>input().isEnabled(),"Font Family options loaded")
}

async function search(query){
  await input().click()
  await input().fill(query)
}

async function transaction(label, perform, step=1, owner=target){
  evidence.step=label
  const before=await saved()
  await perform()
  const after=await until(async()=>{
    const current=await saved()
    assert.ok(current.revision<=before.revision+1,label+" saved more than one revision")
    return current.revision===before.revision+1 && current
  },label+" saved once")
  assert.equal(after.cursor,before.cursor+step)
  assert.deepEqual(after.editor,before.editor)
  assert.deepEqual(after.project,before.project)
  const editedOwner=owner??after.history.at(-1).element
  const peers=state=>Object.fromEntries(Object.entries(state.overrides).filter(([id])=>id!==editedOwner))
  assert.deepEqual(peers(after),peers(before))
  evidence.checks.push({label,revision:after.revision,cursor:after.cursor})
  return after
}

async function rasterMatching(predicate,label){
  return until(async()=>{
    const hash=await designRaster(page)
    return predicate(hash) && hash
  },label)
}

try {
  assert.equal(process.platform,"win32")
  const parentJournal=await journal()
  const [ready]=await Promise.race([once(messages,"line"),completed.then(code=>{
    throw Error("The font family QA lease exited early ("+code+"): "+fixtureErrors)
  })])
  installation=JSON.parse(ready).path
  await open(true)
  assert.equal(await properties().locator('[data-property-id="text.font"]').innerText(),"Vice City Style Preset\nStandard")
  evidence.checks.push({id:"property-observations",owner:target,field:"text.font",scope:"source",state:"normal",
    verified:["read-only Standard provenance"]})
  const defaultLabel=await input().inputValue()
  const size=properties().getByLabel("Font Size",{exact:true})
  assert.equal(await size.inputValue(),"21")
  const stock=await designRaster(page), stockBounds=await dimensions(), initial=await saved()
  await search("Pricedown")
  await option("Pricedown Black").waitFor()
  assert.equal(await page.getByRole("option",{name:/^Pricedown /}).count(),10)
  assert.match(await option("Pricedown Black").innerText(),/Studio · 900/u)
  await input().fill("Cambria Math")
  await page.getByText("No matching fonts",{exact:true}).waitFor()
  await input().press("Escape")
  assert.deepEqual(await saved(),initial)
  await rasterMatching(hash=>hash===stock,"unchanged raster after cancelling search")

  const projectBytes=await fs.readFile("resources/fonts/pricedown/Pricedown-Black.ttf")
  const reference=`font:${digest(projectBytes)}:0`
  const choice="Pricedown Black"
  await search(choice)
  const selected=await transaction("Assign exact Studio face",()=>option(choice).click())
  assert.equal(selected.overrides[target][field],reference)
  assert.equal(selected.overrides[target]["text.scaleX"],0.82)
  assert.equal(await size.inputValue(),"21")
  const managed=path.join(installation,".vice-city-studio/assets/fonts")
  await assert.rejects(fs.access(managed),{code:"ENOENT"})
  const rendered=await rasterMatching(hash=>hash!==stock,"selected exact face painted")
  const reflow=await until(async()=>{
    const bounds=await dimensions()
    return JSON.stringify(bounds)!==JSON.stringify(stockBounds) && bounds
  },"selected exact face reflow")
  await until(async()=>await page.locator(`canvas[data-font-sample="${reference}"]`).evaluate(canvas=>
    canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data.some((value,index)=>index%4===3 && value!==0)),
    "actual selected font sample")
  evidence.checks.push({label:"Exact Studio face, independent size and native reflow",reference,stock,rendered,stockBounds,reflow})

  await transaction("Undo face assignment",()=>button(page,"Undo").click(),-1)
  await rasterMatching(hash=>hash===stock,"Undo face assignment raster")
  await transaction("Redo face assignment",()=>button(page,"Redo").click())
  await rasterMatching(hash=>hash===rendered,"Redo face assignment raster")
  await editor.close()
  await open(false)
  await until(async()=>await input().inputValue()===choice,"reopened saved face")
  await rasterMatching(hash=>hash===rendered,"reopened exact face raster")
  await transaction("Reset Font Family to Original",()=>button(properties(),"Reset Font Family to Original").click())
  await rasterMatching(hash=>hash===stock,"Reset restored original raster")
  assert.equal(await input().inputValue(),defaultLabel)

  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  const assets=()=>page.getByRole("region",{name:"Font assets"})
  const assetSearch=()=>assets().getByRole("textbox",{name:"Search font assets"})
  await assetSearch().fill("Bowlby One")
  await button(assets(),"Bowlby One Regular").click()
  await assets().getByText("License notice",{exact:true}).waitFor()
  assert.equal(await button(assets(),"Import Font").count(),0)
  assert.equal(await assets().locator('input[type="file"]').count(),0)
  const oldImport=await page.evaluate(async ({identity,revision})=>{
    try {
      await window.studio.edit({identity,revision,command:"import-font",authorized:true,bytes:new Uint8Array(16)})
      return ""
    } catch(error) { return String(error) }
  },{identity:editor.connectionId(),revision:(await saved()).revision})
  assert.match(oldImport,/Unknown authoring command/)
  await assert.rejects(fs.access(managed),{code:"ENOENT"})

  // Open a pre-existing assignment through the ordinary Connect Game flow.
  await editor.close()
  const {id:savedId,managed:managedFace,bytes:savedBytes}=await seedSavedFont(installation,target,"import")
  const savedLabel="Mr Dafoe Regular"
  await open(false)
  await until(async()=>await input().inputValue()===savedLabel,"older face shown in Typography")
  await rasterMatching(hash=>hash!==stock,"older managed face renders")
  const seeded=await saved()
  assert.deepEqual(await fs.readFile(managedFace),savedBytes)
  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  await assetSearch().fill("Mr Dafoe")
  await assets().getByText("No matching fonts",{exact:true}).waitFor()
  await search("Mr Dafoe")
  await page.locator('[data-slot="combobox-empty"]').filter({hasText:"No matching fonts"}).waitFor()
  await input().press("Escape")
  const oldAssignment=await page.evaluate(async ({identity,revision,element,value})=>{
    try {
      await window.studio.edit({identity,revision,command:"set",element,field:"text.face",value})
      return ""
    } catch(error) { return String(error) }
  },{identity:editor.connectionId(),revision:seeded.revision,element:target,value:savedId})
  assert.match(oldAssignment,/This font face is unavailable/)
  assert.deepEqual(await saved(),seeded)
  evidence.checks.push({label:"Bundled-only catalogue and read-only compatibility for previously imported faces",
    importCommandRejected:true,legacyAssignmentRejected:true,savedId})

  await properties().getByLabel("Search Properties").fill("Content")
  await properties().getByRole("combobox",{name:"Text Mode",exact:true}).click()
  await transaction("Select literal caption",()=>option("Literal Text").click())
  await caption("Ȃ")
  const missingGlyphMessage="The selected face has no glyphs for Ȃ (U+0202)."
  await until(async()=>await coverage().textContent()===missingGlyphMessage,"missing glyph in the saved face")
  await until(async()=>await targetGlyphs()===0,"unsupported glyph draws no ink in the saved face")
  const missingRaster=await designRaster(page)
  await search("Bowlby One")
  await transaction("Assign bundled Bowlby One",()=>option("Bowlby One Regular").click())
  const bowlbyRaster=await rasterMatching(hash=>hash!==missingRaster,"Bowlby One directly renders Ȃ")
  const bowlbyInk=await until(captionInk,"Bowlby One ink")
  const bowlbyBounds=await dimensions()
  const restoredFace=await transaction("Undo bundled face selection",()=>button(page,"Undo").click(),-1)
  assert.equal(restoredFace.overrides[target][field],savedId)
  await until(async()=>await input().inputValue()===savedLabel,"Undo restores the exact saved face")
  await until(async()=>await coverage().textContent()===missingGlyphMessage,"missing glyph after Undo")
  await until(async()=>await targetGlyphs()===0,"no glyphs submitted for Mr Dafoe Ȃ")
  assert.equal(await captionInk(),null)
  await rasterMatching(hash=>hash===missingRaster,"Undo restores the unsupported glyph raster")
  assert.deepEqual(await dimensions(),[0,0])
  await caption("W")
  await until(async()=>await targetGlyphs()===1,"one supported Mr Dafoe glyph")
  const peerInk=await until(captionInk,"Mr Dafoe W remains visible")
  const peerRaster=await designRaster(page)
  await caption("WȂ漢")
  const unsupportedMessage="The selected face has no glyphs for Ȃ (U+0202), 漢 (U+6F22)."
  await until(async()=>await coverage().textContent()===unsupportedMessage,"unsupported glyphs in Typography")
  await page.getByRole("tab",{name:"Diagnostics",exact:true}).click()
  await diagnostics().getByText(unsupportedMessage,{exact:true}).waitFor()
  const exactMixed=await rasterMatching(hash=>hash===peerRaster,"only the supported peer glyph is drawn")
  assert.equal(await targetGlyphs(),1)
  assert.deepEqual(await captionInk(),peerInk)
  const savedFace=(await saved()).overrides[target]
  const held=managedFace+".hold"
  await editor.close()
  await fs.rename(managedFace,held)
  try {
    const recovery="The assigned face is unavailable. Restore its font file and reconnect, or choose another face."
    async function verifyUnavailable(state){
      await open(false)
      await properties().getByText(recovery,{exact:true}).waitFor()
      await page.getByRole("tab",{name:"Diagnostics",exact:true}).click()
      await diagnostics().getByText(recovery,{exact:true}).waitFor()
      assert.equal(await input().inputValue(),savedLabel)
      assert.deepEqual((await saved()).overrides[target],savedFace)
      await until(async()=>await targetGlyphs()===0,`${state} managed face submits zero glyphs`)
      const raster=await rasterMatching(hash=>hash===missingRaster,`no role-default glyphs with the ${state} managed face`)
      assert.equal(await captionInk(),null)
      await editor.close()
      return {state,raster,glyphSubmissions:0}
    }
    const unavailable=[await verifyUnavailable("missing")]
    await fs.writeFile(managedFace,"invalid font data",{flag:"wx"})
    try {
      unavailable.push(await verifyUnavailable("corrupt"))
    } finally {
      await editor.close()
      await fs.unlink(managedFace)
    }
    evidence.checks.push({id:"font-coverage-and-recovery",owner:target,face:savedId,missingGlyphMessage,unsupportedMessage,
      bowlbyBounds,bowlbyPixels:bowlbyInk.mask.length,bowlbyRaster,missingRaster,missingGlyphSubmissions:0,
      peerPixels:peerInk.mask.length,peerGlyphSubmissions:1,exactMixed,unavailable})
  } finally {
    await editor.close()
    await fs.rename(held,managedFace)
  }
  await open(false)
  await rasterMatching(hash=>hash===exactMixed,"exact raster after restoring the managed file")
  assert.deepEqual((await saved()).overrides[target],savedFace)
  evidence.checks.push({id:"property-observations",owner:target,field,scope:"instance",state:"normal",
    verified:["control","search and cancellation","nine automatically discovered Pricedown faces","no Windows font choices",
      "font import removed","read-only saved face compatibility","native sample and reflow","single commit","scoped Reset","Undo and Redo","reopen",
      "exact-face glyph pixels and diagnostics","missing managed face submits zero glyphs and recovers after reconnect"]})

  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  await button(page,"Add Element").click()
  const insertion=page.getByRole("dialog",{name:"Add Element"})
  await insertion.getByRole("textbox",{name:"Search Element Types"}).fill("Text")
  const inserted=await transaction("Insert Text",()=>button(insertion,"Text").press("Enter"),1,null)
  const authored=inserted.history.at(-1).element
  await tree(authored).click()
  await properties().getByLabel("Search Properties").fill("Typography")
  await search("Bowlby One")
  const authoredChoice="Bowlby One Regular"
  const authoredFace=await transaction("Assign a Studio face to authored Text",()=>option(authoredChoice).click(),1,authored)
  const authoredFaceId=authoredFace.overrides[authored][field]
  await tree(authored).click({button:"right"})
  const duplicated=await transaction("Duplicate Text with its exact face",()=>
    page.getByRole("menuitem",{name:"Duplicate",exact:true}).click(),1,null)
  const copy=duplicated.history.at(-1).element
  assert.notEqual(copy,authored)
  const record=duplicated.overrides[copy]
  assert.equal(record["core.instance"].creation[field],authoredFaceId)
  assert.notEqual(record["text.caption"].key,duplicated.overrides[authored]["text.caption"].key)
  await tree(copy).click()
  await properties().getByLabel("Search Properties").fill("Typography")
  await until(async()=>await input().inputValue()===authoredChoice+" (Default)","duplicated font creation baseline")
  const copyBaseline=await designRaster(page)
  await search(choice)
  await transaction("Change duplicate Font Family",()=>option(choice).click(),1,copy)
  await rasterMatching(hash=>hash!==copyBaseline,"duplicate changed its own caption")
  const resetCopy=await transaction("Reset duplicate Font Family to Creation Defaults",()=>
    button(properties(),"Reset Font Family to Creation Defaults").click(),1,copy)
  assert.deepEqual(resetCopy.overrides[copy],record)
  await rasterMatching(hash=>hash===copyBaseline,"duplicate returned to its creation face")
  assert.deepEqual(await journal(),parentJournal)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Call log:")[0]
  if(page && !page.isClosed()) evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
}finally{
  try { await editor.close() }
  finally {
    fixture.stdin.end()
    if(await completed!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
