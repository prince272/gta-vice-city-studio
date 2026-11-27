import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {execFileSync, spawn} from "node:child_process"
import {once} from "node:events"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, connect, designRaster, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2]
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const profile=path.join(path.dirname(output),"language-profile")
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  path.dirname(output),"game-language"],{windowsHide:true})
const complete=once(fixture,"close").then(([code])=>code)
const ready=createInterface({input:fixture.stdout})
let errors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{errors+=data})
let page
const main="MENUPAGE_START_MENU"
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const language=()=>panel().getByRole("combobox",{name:"Language",exact:true})

async function showLanguage(filename) {
  await panel().getByRole("textbox",{name:"Search Properties"}).fill("Language")
  await panel().getByText(filename,{exact:true}).waitFor({timeout:10000})
  assert.equal(await language().count(),1)
}

async function choose(name,filename) {
  await language().click()
  const option=page.getByRole("option",{name,exact:true})
  assert.equal(await option.getAttribute("title"),filename)
  await option.click()
  await showLanguage(filename)
}

async function caption(text) {
  await panel().getByRole("textbox",{name:"Search Properties"}).fill("Resolved Caption")
  const readout=panel().locator('[data-property-id="source.resolvedCaption"] dd')
  await until(async()=>await readout.innerText({timeout:3000})===text,"resolved caption "+text)
}

async function width() {
  await panel().getByRole("textbox",{name:"Search Properties"}).fill("Size")
  const field=panel().getByLabel("Width",{exact:true})
  return until(async()=>Number(await field.innerText())||null,"calculated text width")
}

const optionsCanvas=()=>page.locator('canvas[aria-label="Options Design canvas"][data-drawn="true"]')
async function optionsPixels() {
  return optionsCanvas().evaluate(async canvas=>{
    const {width,height}=canvas
    // Read from a separate surface so repeated sampling does not switch the
    // production canvas from GPU to software rendering between two frames.
    const snapshot=new OffscreenCanvas(width,height)
    const ctx=snapshot.getContext("2d",{willReadFrequently:true})
    ctx.drawImage(canvas,0,0)
    const regions={title:[0.62,0,0.38,0.14],audio:[0.25,154/448,0.5,34/448],
      graphics:[0.25,214/448,0.5,30/448],helper:[0.57,420/448,0.43,28/448]}
    let graphicsInk=0
    const pixels=await Promise.all(Object.entries(regions).map(async ([name,[x,y,w,h]])=>{
      const {data}=ctx.getImageData(Math.floor(x*width),Math.floor(y*height),Math.floor(w*width),Math.floor(h*height))
      if(name==="graphics"){
        for(let at=0;at<data.length;at+=4){
          if(data[at]===255 && data[at+1]===150 && data[at+2]===225 && data[at+3]===255) graphicsInk++
        }
      }
      const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",data))
      return [name,Array.from(bytes,byte=>byte.toString(16).padStart(2,"0")).join("")]
    }))
    return {...Object.fromEntries(pixels),graphicsInk}
  })
}

async function previewState(name) {
  const view=button(page,"View Options")
  await view.click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name,exact:true}).press("Enter")
  await until(async()=>await view.getAttribute("aria-expanded")==="false","closed Preview State menu")
}

async function stockHashes(text) {
  const result={}
  for (const name of ["american.gxt","french.gxt","german.gxt","italian.gxt","spanish.gxt"]) {
    result[name]=createHash("sha256").update(await fs.readFile(path.join(text,name))).digest("hex")
  }
  return result
}

async function checkUnreadableCopy(text, filename, french) {
  const helper = fileURLToPath(new URL("./hold-dictionary.py", import.meta.url))
  const writer = spawn("python", [helper,text], {windowsHide:true})
  const finished = once(writer, "close").then(([code])=>code)
  const lines = createInterface({input:writer.stdout})
  let stderr = ""
  writer.stderr.setEncoding("utf8").on("data", data=>{stderr+=data})
  const message = filename+" · Cannot read dictionary"
  const notice = panel().getByText(message, {exact:true})
  try {
    const [length] = await Promise.race([once(lines, "line"), finished.then(code=>{
      throw Error("The dictionary writer closed before locking the copy ("+code+"): "+stderr)
    })])
    assert.equal(Number(length), french.length)
    await notice.waitFor({timeout:10000})
    await language().click()
    assert.equal(await page.getByRole("option",{name:"StudioFrench",exact:true}).count(),0)
    await page.keyboard.press("Escape")
  } finally {
    writer.stdin.end()
    assert.equal(await finished,0,stderr)
  }
  await notice.waitFor({state:"hidden",timeout:45000})
  assert.deepEqual(await fs.readFile(path.join(text,filename)),french)
  evidence.checks.push({id:"unreadable-dictionary",filename,message,size:french.length,
    sha256:createHash("sha256").update(french).digest("hex")})
}

try {
  assert.equal(process.platform,"win32")
  const originalQA=await journal()
  const [line]=await Promise.race([once(ready,"line"),
    complete.then(code=>{throw Error("The QA fixture exited early ("+code+"): "+errors)})])
  const {path:installation}=JSON.parse(line)
  const text=path.join(installation,"TEXT")
  const copied="StudioFrench.GxT"
  const renamed="StudioRenamed.gXt"
  const copiedPath=path.join(text,copied)
  const readRecord=async()=>JSON.parse(await fs.readFile(path.join(installation,".vice-city-studio","installation.json")))
  const stock=await stockHashes(text)
  const validatedLanguages=JSON.parse(execFileSync("python",["-c",
    "import json, sys; from pathlib import Path; sys.path.insert(0, 'tools'); from gxt import discover; print(json.dumps([row['filename'] for row in discover(Path(sys.argv[1]))['languages']]))",
    installation],{encoding:"utf8"}))
  page=await editor.launch(profile)
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  if(await tree(main).getAttribute("aria-expanded")==="false") await tree(main).locator(".disclosure").click()
  await tree(main+"/entry/0").click()
  await showLanguage("american.gxt")
  assert.equal(await language().innerText(),"English")
  const beforePicker=await readRecord()
  await language().click()
  const installedOptions=await page.getByRole("option").evaluateAll(options=>options.map(option=>option.title))
  assert.deepEqual(installedOptions,validatedLanguages)
  await page.keyboard.press("Escape")
  assert.deepEqual(await readRecord(),beforePicker)
  await caption("Start Game")
  const englishWidth=await width()
  const englishRaster=await designRaster(page)
  const baseline=await readRecord()

  await showLanguage("american.gxt")
  await fs.writeFile(copiedPath,Buffer.from("TABL"),{flag:"wx"})
  await panel().getByText(copied+" · Missing TABL chunk",{exact:true}).waitFor({timeout:10000})
  await language().click()
  assert.equal(await page.getByRole("option",{name:"StudioFrench",exact:true}).count(),0)
  await page.keyboard.press("Escape")
  const french=await fs.readFile(path.join(text,"french.gxt"))
  await fs.unlink(copiedPath)
  await checkUnreadableCopy(text,copied,french)
  await panel().getByText(copied+" · Missing TABL chunk",{exact:true}).waitFor({state:"hidden",timeout:10000})
  await choose("StudioFrench",copied)
  await caption("Commencer partie")
  assert.equal(await tree(main+"/entry/0").getAttribute("aria-label"),"Start Game")
  const frenchWidth=await width()
  const frenchRaster=await designRaster(page)
  assert.notEqual(frenchWidth,englishWidth)
  assert.notEqual(frenchRaster,englishRaster)
  const selected=await readRecord()
  assert.equal(selected.revision,baseline.revision+1)
  assert.deepEqual(selected.history.slice(0,-1),baseline.history)
  assert.deepEqual(selected.overrides,baseline.overrides)
  assert.equal(selected.project.game["game.language"],"StudioFrench")
  evidence.checks.push({step:"Validated later copy and Main Menu reflow",filename:copied,englishWidth,frenchWidth,englishRaster,frenchRaster})

  await editor.close()
  page=await editor.launch(profile)
  const browser=await page.context().newCDPSession(page)
  await browser.send("Emulation.setLocaleOverride",{locale:"de_DE"})
  await browser.send("Emulation.setUserAgentOverride",{
    userAgent:await page.evaluate(()=>navigator.userAgent),acceptLanguage:"de-DE",
  })
  const locale=await page.evaluate(()=>({language:navigator.language,format:Intl.NumberFormat().resolvedOptions().locale}))
  assert.deepEqual(locale,{language:"de-DE",format:"de-DE"})
  await connect(page,false)
  await showLanguage(copied)
  await caption("Commencer partie")
  assert.deepEqual(await readRecord(),selected)
  evidence.checks.push({step:"Saved French under a German browser locale",locale,filename:copied})

  const german=await fs.readFile(path.join(text,"german.gxt"))
  await fs.writeFile(copiedPath,german)
  await caption("Spiel starten")
  assert.deepEqual(await readRecord(),selected)
  await showLanguage(copied)
  await fs.rename(copiedPath,path.join(text,renamed))
  await panel().getByText("Saved language StudioFrench is unavailable. Showing English.",{exact:true}).waitFor({timeout:10000})
  await caption("Start Game")
  await showLanguage("american.gxt")
  await choose("StudioRenamed",renamed)
  await caption("Spiel starten")
  await showLanguage(renamed)
  await fs.unlink(path.join(text,renamed))
  await showLanguage("american.gxt")
  await panel().getByText("Saved language StudioRenamed is unavailable. Showing English.",{exact:true}).waitFor({timeout:10000})
  await caption("Start Game")
  const mode=panel().getByRole("combobox",{name:"Text Mode",exact:true})
  await panel().getByRole("textbox",{name:"Search Properties"}).fill("Text Mode")
  assert.ok(await mode.isDisabled())
  const guidance=panel().getByText("Choose an available Language in Game properties to edit this caption.",{exact:true})
  await guidance.waitFor()
  assert.equal(await mode.getAttribute("aria-describedby"),await guidance.getAttribute("id"))
  assert.equal(await panel().getByRole("button",{name:/Reset Text Mode/}).count(),0)
  evidence.checks.push({step:"Watched replacement, rename and removal",renamed,storedWhileMissing:(await readRecord()).project.game["game.language"]})

  await showLanguage("american.gxt")
  await choose("French","french.gxt")
  await panel().getByRole("textbox",{name:"Search Properties"}).fill("Text Mode")
  assert.ok(await mode.isEnabled())
  assert.equal(await guidance.count(),0)
  await caption("Commencer partie")
  const options="MENUPAGE_OPTIONS"
  const audioId=options+"/entry/1"
  await tree(options).click()
  if(await tree(options).getAttribute("aria-expanded")==="false") await tree(options).locator(".disclosure").click()
  const graphics=tree(options+"/entry/3")
  await graphics.click()
  await caption("GRAPHICS SETUP")
  assert.equal(await graphics.getAttribute("aria-label"),"Graphics Setup")
  const audio=tree(audioId)
  assert.equal(await audio.getAttribute("aria-label"),"Audio Setup")
  await audio.click()
  await caption("Configuration audio")
  await showLanguage("french.gxt")
  const beforeSample=await readRecord()
  const frenchNormal=await optionsPixels()
  assert.ok(frenchNormal.graphicsInk>0,"English extension painted in French Options Design")
  const selection=page.locator('.design-selection[data-owner="'+audioId+'"]')
  await selection.waitFor()
  const frenchBounds=await selection.boundingBox()
  assert.ok(frenchBounds && frenchBounds.width>0)
  await previewState("Disabled")
  await until(async()=>await optionsCanvas().getAttribute("aria-description")==="PAS DE MATERIEL AUDIO","French audio helper")
  const frenchUnavailable=await until(async()=>{
    const pixels=await optionsPixels()
    return pixels.audio!==frenchNormal.audio && pixels.helper!==frenchNormal.helper && pixels
  },"dimmed Audio Setup and French provider pixels")
  evidence.optionsSamples={frenchNormal,frenchUnavailable}
  assert.equal(frenchUnavailable.title,frenchNormal.title)
  assert.deepEqual(await readRecord(),beforeSample)
  await tree(options+"/entry/0").click()
  await until(async()=>await optionsCanvas().getAttribute("aria-description")===null,"helper hidden on a different Options row")
  const away=await until(async()=>{
    const pixels=await optionsPixels()
    return pixels.helper===frenchNormal.helper && pixels
  },"Options provider helper removed from canvas")
  assert.equal(away.audio,frenchUnavailable.audio)
  await tree(audioId).click()
  await showLanguage("french.gxt")
  await until(async()=>(await optionsPixels()).helper===frenchUnavailable.helper,"return to the sampled Audio Setup row")
  assert.deepEqual(await readRecord(),beforeSample)

  await button(panel(),"Reset Language to English").click()
  await showLanguage("american.gxt")
  await caption("Audio Setup")
  const resetLanguage=await readRecord()
  assert.equal(resetLanguage.revision,beforeSample.revision+1)
  assert.equal(resetLanguage.cursor,beforeSample.cursor+1)
  assert.equal(resetLanguage.project?.game?.["game.language"],undefined)
  assert.deepEqual(resetLanguage.overrides,beforeSample.overrides)
  assert.equal(await audio.getAttribute("aria-label"),"Audio Setup")
  await until(async()=>await optionsCanvas().getAttribute("aria-description")==="NO AUDIO HARDWARE","English audio helper")
  const englishUnavailable=await until(async()=>{
    const pixels=await optionsPixels()
    return pixels.audio!==frenchUnavailable.audio && pixels.helper!==frenchUnavailable.helper && pixels
  },"Options rows and audio helper repaint in English")
  assert.equal(englishUnavailable.title,frenchUnavailable.title)
  assert.equal(englishUnavailable.graphics,frenchUnavailable.graphics)
  const englishBounds=await until(async()=>{
    const bounds=await selection.boundingBox()
    return bounds && bounds.width>0 && bounds.width!==frenchBounds.width && bounds
  },"localized Options selection width")
  await button(page,"Undo").click()
  await caption("Configuration audio")
  await until(async()=>(await optionsPixels()).helper===frenchUnavailable.helper,"Undo restores the French provider pixels")
  assert.deepEqual(await optionsPixels(),frenchUnavailable)
  assert.deepEqual((await readRecord()).project,beforeSample.project)
  await button(page,"Redo").click()
  await caption("Audio Setup")
  await until(async()=>(await optionsPixels()).helper===englishUnavailable.helper,"Redo restores the English provider pixels")
  assert.deepEqual(await optionsPixels(),englishUnavailable)
  assert.deepEqual((await readRecord()).project,resetLanguage.project)
  await showLanguage("american.gxt")
  await choose("German","german.gxt")
  await caption("Audio-Setup")
  await until(async()=>await optionsCanvas().getAttribute("aria-description")==="KEINE AUDIO HARDWARE","German audio helper")
  const germanUnavailable=await until(async()=>{
    const pixels=await optionsPixels()
    return pixels.title!==englishUnavailable.title && pixels.helper!==englishUnavailable.helper && pixels
  },"Options heading and provider repaint in German")
  assert.equal(germanUnavailable.graphics,frenchUnavailable.graphics)
  await button(page,"Undo").click()
  await caption("Audio Setup")
  await until(async()=>(await optionsPixels()).helper===englishUnavailable.helper,"Undo German selection")
  const beforeNormal=await readRecord()
  await previewState("Normal")
  const englishNormal=await until(async()=>{
    const pixels=await optionsPixels()
    return pixels.helper===frenchNormal.helper && pixels.audio!==englishUnavailable.audio && pixels
  },"normal Options sample")
  assert.deepEqual(await readRecord(),beforeNormal)
  evidence.checks.push({step:"Localized Options Design rows, heading and contextual audio provider sample",
    frenchNormal,frenchUnavailable,englishUnavailable,germanUnavailable,englishNormal,
    frenchWidth:frenchBounds.width,englishWidth:englishBounds.width,noSampleTransactions:true})
  const documentTab=id=>page.locator('[role="tab"][data-screen-id="'+id+'"]')
  for(const [label,filename,words] of [
    ["Italian","italian.gxt",["MENU PRINCIPALE","Avvia partita","Opzioni","Esci"]],
    ["Spanish","spanish.gxt",["MENÚ PRINCIPAL","Iniciar partida","Opciones","Salir del juego"]],
  ]){
    await documentTab(options).click()
    await showLanguage("american.gxt")
    const before=await readRecord()
    await choose(label,filename)
    const changed=await until(async()=>{
      const next=await readRecord()
      return next.revision===before.revision+1 && next.project.game["game.language"]===filename.slice(0,-4) && next
    },"one shared Language edit in Options")
    await documentTab(main).click()
    if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
    for(const [index,path] of ["heading","entry/0","entry/1","entry/2"].entries()){
      await tree(main+"/"+path).click()
      assert.equal(await tree(main+"/"+path).getAttribute("aria-label"),["Main Menu Heading","Start Game","Options","Quit Game"][index])
      await caption(words[index])
    }
    await tree(main+"/entry/0").click()
    await showLanguage(filename)
    await page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"][data-design-revision="'+changed.revision+'"]').waitFor()
    const measuredWidth=await until(async()=>{
      const value=await width()
      return value!==englishWidth && value
    },"localized Start Game width")
    assert.deepEqual(await readRecord(),changed,"Opening an existing document and inspecting its captions adds no edit")
    await button(page,"Undo").click()
    await caption("Start Game")
    await showLanguage("american.gxt")
    await until(async()=>await width()===englishWidth,"restored English Start Game width")
    evidence.checks.push({step:"Refresh the already-open Main Menu from Options",filename,
      words,measuredWidth,englishWidth,revision:changed.revision})
  }
  const originalLanguage="Straße.GXT", extraLanguage="STRASSE.GxT"
  const uniqueKey="ZSTUDIO", uniqueCaption="Studio sample with a longer caption"
  const fixtureDictionary=execFileSync("python",["-c",
    "import sys; sys.path.insert(0, 'tools'); from gxt import authored_main; sys.stdout.buffer.write(authored_main({sys.argv[1]: sys.argv[2]}))",
    uniqueKey,uniqueCaption])
  await fs.writeFile(path.join(text,originalLanguage),fixtureDictionary,{flag:"wx"})
  await tree(main+"/entry/0").click()
  await showLanguage("american.gxt")
  await language().click()
  await page.getByRole("option",{name:"Straße",exact:true}).waitFor({timeout:10000})
  await page.keyboard.press("Escape")
  await choose("Straße",originalLanguage)
  await caption("Start Game")
  const beforeKey=await readRecord(), fallbackRaster=await designRaster(page)
  const resource=()=>panel().getByRole("combobox",{name:"Text key Game Text Resource",exact:true})
  async function searchResource() {
    await panel().getByRole("textbox",{name:"Search Properties"}).fill("Game Text Resource")
  }
  await searchResource()
  await resource().fill(uniqueKey)
  await page.getByRole("option",{name:`${uniqueKey} ${uniqueCaption}`}).click({timeout:5000})
  const owner=main+"/entry/0"
  const assigned=await until(async()=>{
    const record=await readRecord()
    assert.ok(record.revision<=beforeKey.revision+1)
    return record.overrides[owner]?.["text.key"]===uniqueKey && record
  },"one revision for the selected language-specific key")
  assert.equal(assigned.revision,beforeKey.revision+1)
  await caption(uniqueCaption)
  const assignedRaster=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==fallbackRaster && raster
  },"language-specific caption raster")
  await fs.rename(path.join(text,originalLanguage),path.join(text,extraLanguage))
  await showLanguage(extraLanguage)
  assert.equal(await language().innerText(),"STRASSE")
  await caption(uniqueCaption)
  assert.equal(await designRaster(page),assignedRaster)
  const interfaceBrowser=page.getByRole("tablist",{name:"Interface Browser"})
  await interfaceBrowser.getByRole("tab",{name:"Assets",exact:true}).click()
  await page.getByRole("textbox",{name:"Search Assets"}).fill("TEXT/"+extraLanguage)
  await button(page.getByRole("region",{name:"Game text assets"}),extraLanguage).press("Enter")
  const details=page.getByRole("region",{name:"Selected game text"})
  await button(details,"Find Uses").press("Enter")
  const uses=await details.getByRole("list",{name:"Source uses"}).getByRole("listitem").allTextContents()
  assert.deepEqual(uses,["Game Language · selected","Design game text · active"])
  await interfaceBrowser.getByRole("tab",{name:"Elements",exact:true}).click()
  await tree(owner).click()
  assert.deepEqual(await readRecord(),assigned)
  evidence.checks.push({step:"Retain the selected dictionary across a Unicode-equivalent basename change",
    from:originalLanguage,to:extraLanguage,saved:assigned.project.game["game.language"],uses,assignedRaster})
  await editor.close()
  page=await editor.launch(profile)
  await connect(page,false)
  await tree(owner).click()
  await caption(uniqueCaption)
  assert.deepEqual(await readRecord(),assigned)
  assert.equal(await designRaster(page),assignedRaster)
  await fs.unlink(path.join(text,extraLanguage))
  await searchResource()
  await assertFieldValidation(resource(), "The game text resource is unavailable for this caption.")
  assert.equal(await resource().inputValue(),uniqueKey)
  assert.deepEqual(await readRecord(),assigned)
  await fs.writeFile(path.join(text,extraLanguage),fixtureDictionary,{flag:"wx"})
  await showLanguage(extraLanguage)
  await caption(uniqueCaption)
  assert.equal(await designRaster(page),assignedRaster)
  await searchResource()
  await button(panel(),"Reset Game Text Resource to Original").click()
  await caption("Start Game")
  await button(page,"Undo").click()
  await caption(uniqueCaption)
  await button(page,"Redo").click()
  await caption("Start Game")
  evidence.checks.push({step:"Assign a key exclusive to the active dictionary, reopen, recover and reset",
    key:uniqueKey,filename:extraLanguage,revision:assigned.revision,fallbackRaster,assignedRaster})

  const final=await readRecord()
  assert.deepEqual(final.overrides,baseline.overrides)
  assert.deepEqual(final.history.slice(0,baseline.cursor),baseline.history)
  assert.deepEqual(await stockHashes(text),stock)
  assert.deepEqual(await journal(),originalQA)
  evidence.checks.push({step:"Shared selection, reopen, scoped reset, Undo and Redo",finalRevision:final.revision,stock})
  evidence.checks.push({id:"property-observations",owner:"game",field:"game.language",state:"normal",scope:"project",
    listedOptions:installedOptions,resetRevision:resetLanguage.revision,verified:["control","effective-value","validation",
      "cancel","setter","design","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved"]})
  await editor.close()
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error).split("Call log:")[0]
  if(page && !page.isClosed()) evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await complete!==0) {
      evidence.outcome="Failed"
      evidence.fixtureFailure=errors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
