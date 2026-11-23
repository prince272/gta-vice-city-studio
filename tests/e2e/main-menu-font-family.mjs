import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, connect, designRaster, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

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

async function transaction(label, perform, step=1, projectEdit=false, owner=target){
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
  if (!projectEdit) assert.deepEqual(after.project,before.project)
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
  if(process.env.STUDIO_DESIGN_FONT_DIR){
    await search("Pricedown")
    await option("Pricedown Black").waitFor()
    assert.equal(await page.getByRole("option",{name:/^Pricedown /}).count(),10)
    assert.match(await option("Pricedown Black").innerText(),/Project · 900/u)
  }
  await search("nosuchfamily")
  await page.getByText("No matching fonts",{exact:true}).waitFor()
  await input().press("Escape")
  assert.deepEqual(await saved(),initial)
  await rasterMatching(hash=>hash===stock,"unchanged raster after cancelling search")

  const windowsFile=path.join(process.env.SystemRoot??"C:/Windows","Fonts","cambria.ttc")
  const windowsBytes=await fs.readFile(windowsFile)
  const sha256=digest(windowsBytes), reference=`font:${sha256}:1`
  const choice="Cambria Math Regular"
  await search("Cambria Math")
  assert.match(await option(choice).innerText(),/Windows · 400/u)
  const selected=await transaction("Assign exact Windows collection member",()=>option(choice).click())
  assert.equal(selected.overrides[target][field],reference)
  assert.equal(selected.overrides[target]["text.scaleX"],0.82)
  assert.equal(await size.inputValue(),"21")
  const managed=path.join(installation,".vice-city-studio/assets/fonts")
  assert.deepEqual(await fs.readFile(path.join(managed,sha256+".sfnt")),windowsBytes)
  const metadata=JSON.parse(await fs.readFile(path.join(managed,sha256+".1.json"),"utf8"))
  assert.deepEqual([metadata.id,metadata.index,metadata.family,metadata.source,metadata.targets.web],
    [reference,1,"Cambria Math","windows","unlicensed"])
  const rendered=await rasterMatching(hash=>hash!==stock,"selected exact face painted")
  const reflow=await until(async()=>{
    const bounds=await dimensions()
    return JSON.stringify(bounds)!==JSON.stringify(stockBounds) && bounds
  },"selected exact face reflow")
  await until(async()=>await page.locator(`canvas[data-font-sample="${reference}"]`).evaluate(canvas=>
    canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data.some((value,index)=>index%4===3 && value!==0)),
    "actual selected font sample")
  evidence.checks.push({label:"Exact managed bytes, independent size and native reflow",metadata,stock,rendered,stockBounds,reflow})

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
  const assets=page.getByRole("region",{name:"Font assets"})
  const assetSearch=assets.getByRole("textbox",{name:"Search font assets"})
  const withAsset=button(assets,"Bowlby One Regular")
  await assetSearch.fill("Bowlby One")
  await button(assets,"Import Font").click()
  const importer=page.getByRole("dialog",{name:"Import Font"})
  const fontPath=fileURLToPath(new URL("../../resources/fonts/bowlby-one/BowlbyOne-Regular.ttf",import.meta.url))
  const importBytes=await fs.readFile(fontPath)
  const importedId=`font:${digest(importBytes)}:0`
  await importer.getByLabel("Font file").setInputFiles(fontPath)
  const importButton=button(importer,"Import")
  assert.equal(await importButton.isEnabled(),false)
  await importer.getByRole("checkbox",{name:"I have permission to use this font in this project."}).check()
  const imported=await transaction("Import authorized TrueType font once",()=>importButton.click(),1,true)
  assert.deepEqual(imported.project["studio.fonts"],{[importedId]:true})
  assert.deepEqual(await fs.readFile(path.join(managed,digest(importBytes)+".sfnt")),importBytes)
  await withAsset.click()
  await assets.getByText("License notice",{exact:true}).waitFor()
  const unregistered=await transaction("Undo import registration",()=>button(page,"Undo").click(),-1,true)
  assert.equal(unregistered.project["studio.fonts"],undefined)
  await withAsset.waitFor({state:"detached"})
  await transaction("Redo import registration",()=>button(page,"Redo").click(),1,true)
  await withAsset.waitFor()
  await search("Bowlby One")
  assert.match(await option("Bowlby One Regular").innerText(),/Imported · 400/u)
  const useImport=await transaction("Assign imported face",()=>option("Bowlby One Regular").click())
  assert.equal(useImport.overrides[target][field],importedId)
  await until(async()=>await input().inputValue()==="Bowlby One Regular","selected imported face in Typography")

  await properties().getByLabel("Search Properties").fill("Content")
  await properties().getByRole("combobox",{name:"Text Mode",exact:true}).click()
  await transaction("Select literal caption",()=>option("Literal Text").click())
  const beforeGlyph=await designRaster(page)
  await caption("Ȃ")
  const bowlbyRaster=await rasterMatching(hash=>hash!==beforeGlyph,"Bowlby One directly renders Ȃ")
  const bowlbyInk=await until(captionInk,"Bowlby One ink")
  const bowlbyBounds=await dimensions()
  const comicBytes=await fs.readFile(path.join(process.env.SystemRoot??"C:/Windows","Fonts","comic.ttf"))
  const comicSha=digest(comicBytes)
  const comicId=`font:${comicSha}:0`
  await search("Comic Sans MS")
  const comic=await transaction("Assign a face missing the caption glyph",()=>option("Comic Sans MS Regular").click())
  assert.equal(comic.overrides[target][field],comicId)
  await until(async()=>await input().inputValue()==="Comic Sans MS Regular","selected Comic Sans MS in Typography")
  const capAfterFace=await page.locator("canvas.design-surface").evaluate(canvas=>({
    glyphs:canvas.dataset.glyphs,caption:canvas.getAttribute("aria-description"),
  }))
  evidence.faceAssignment={capAfterFace,comicId}
  const fallbackMessage="Bowlby One supplies glyphs for Ȃ (U+0202)."
  await coverage().waitFor({timeout:5000})
  assert.equal(await coverage().textContent(),fallbackMessage)
  await rasterMatching(hash=>hash!==bowlbyRaster,"fallback glyph positioned by the selected face baseline")
  const fallbackInk=await until(captionInk,"fallback ink")
  const fallbackBounds=await dimensions()
  assert.deepEqual(fallbackBounds,bowlbyBounds)
  const matched=fallbackInk.mask.filter(point=>bowlbyInk.mask.includes(point)).length
  assert.ok(matched>10 && matched/Math.max(fallbackInk.mask.length,bowlbyInk.mask.length)>0.75,
    JSON.stringify({matched,bowlby:bowlbyInk.mask.length,fallback:fallbackInk.mask.length}))
  await caption("WȂ漢")
  const unsupportedMessage="No available glyphs for 漢 (U+6F22)."
  await until(async()=>await coverage().textContent()===`${fallbackMessage} ${unsupportedMessage}`,"unsupported glyph in Typography")
  await page.getByRole("tab",{name:"Diagnostics",exact:true}).click()
  for (const message of [fallbackMessage,unsupportedMessage]) await diagnostics().getByText(message,{exact:true}).waitFor()
  const exactMixed=await designRaster(page)
  const savedFace=(await saved()).overrides[target]
  const managedComic=path.join(managed,comicSha+".sfnt")
  const held=managedComic+".hold"
  await editor.close()
  await fs.rename(managedComic,held)
  try {
    await open(false)
    const recovery="Design is previewing the default font. Restore the assigned font and reconnect, or choose another face."
    await properties().getByText(recovery,{exact:true}).waitFor()
    await page.getByRole("tab",{name:"Diagnostics",exact:true}).click()
    await diagnostics().getByText(recovery,{exact:true}).waitFor()
    assert.equal(await input().inputValue(),"Comic Sans MS Regular")
    assert.deepEqual((await saved()).overrides[target],savedFace)
    const recoveredPreview=await rasterMatching(hash=>hash!==exactMixed,"readable default when managed font is missing")
    evidence.checks.push({id:"font-coverage-and-recovery",owner:target,face:comicId,fallbackMessage,unsupportedMessage,
      matchedPixels:matched,bowlbyPixels:bowlbyInk.mask.length,fallbackPixels:fallbackInk.mask.length,
      bowlbyBounds,fallbackBounds,bowlbyInkOrigin:[bowlbyInk.minX,bowlbyInk.minY],
      fallbackInkOrigin:[fallbackInk.minX,fallbackInk.minY],exactMixed,recoveredPreview})
  } finally {
    await editor.close()
    await fs.rename(held,managedComic)
  }
  await open(false)
  await rasterMatching(hash=>hash===exactMixed,"exact raster after restoring the managed file")
  assert.deepEqual((await saved()).overrides[target],savedFace)
  evidence.checks.push({id:"property-observations",owner:target,field,scope:"instance",state:"normal",
    verified:["control","search and cancellation","nine Pricedown faces","exact Windows collection member",
      "authorized import","native sample and reflow","single commit","scoped Reset","Undo and Redo","reopen",
      "fallback glyph pixels and diagnostics","missing managed face preserves assignment and recovers after reconnect"]})

  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  await button(page,"Add Element").click()
  const insertion=page.getByRole("dialog",{name:"Add Element"})
  await insertion.getByRole("textbox",{name:"Search Element Types"}).fill("Text")
  const inserted=await transaction("Insert Text",()=>button(insertion,"Text").press("Enter"),1,false,null)
  const authored=inserted.history.at(-1).element
  await tree(authored).click()
  await properties().getByLabel("Search Properties").fill("Typography")
  await search("Bowlby One")
  await transaction("Assign an imported face to authored Text",()=>option("Bowlby One Regular").click(),1,false,authored)
  await tree(authored).click({button:"right"})
  const duplicated=await transaction("Duplicate Text with its exact face",()=>
    page.getByRole("menuitem",{name:"Duplicate",exact:true}).click(),1,false,null)
  const copy=duplicated.history.at(-1).element
  assert.notEqual(copy,authored)
  const record=duplicated.overrides[copy]
  assert.equal(record["core.instance"].creation[field],importedId)
  assert.notEqual(record["text.caption"].key,duplicated.overrides[authored]["text.caption"].key)
  await tree(copy).click()
  await properties().getByLabel("Search Properties").fill("Typography")
  await until(async()=>await input().inputValue()==="Bowlby One Regular (Default)","duplicated font creation baseline")
  const copyBaseline=await designRaster(page)
  await search("Cambria Math")
  await transaction("Change duplicate Font Family",()=>option(choice).click(),1,false,copy)
  await rasterMatching(hash=>hash!==copyBaseline,"duplicate changed its own caption")
  const resetCopy=await transaction("Reset duplicate Font Family to Creation Defaults",()=>
    button(properties(),"Reset Font Family to Creation Defaults").click(),1,false,copy)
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
