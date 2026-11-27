import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {parseDictionary} from "./authored-dictionary.mjs"
import {button, connect, designRaster, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2]
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const profile=path.join(path.dirname(output),"translation-profile")
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  path.dirname(output),"caption-translations"],{windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let errors="", page
fixture.stderr.setEncoding("utf8").on("data",data=>{errors+=data})
const menu="MENUPAGE_START_MENU"
const owner=menu+"/entry/0"
const legacyOwner=menu+"/entry/1"
const frenchFirstOwner=menu+"/entry/2"
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const field=id=>panel().locator('[data-property-id="'+id+'"]')
const search=text=>panel().getByLabel("Search Properties").fill(text)
const input=(id="text.literal")=>field(id).locator("textarea")
const keyReadout=()=>field("source.authoredCaptionKey").locator("dd")
const english="Start ~ now"
const french="Lancer l’aventure à Québec"
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")

async function choose(control, option){
  await panel().getByRole("combobox",{name:control,exact:true}).click()
  await page.getByRole("option",{name:option,exact:true}).click()
}

async function designCaption(value){
  await until(async()=>await field("source.resolvedCaption").locator("dd").innerText()===value,
    "resolved caption "+value)
}

try {
  assert.equal(process.platform,"win32")
  const originalQA=await journal()
  const [ready]=await Promise.race([once(messages,"line"),completed.then(code=>{
    throw Error("The QA fixture exited early ("+code+"): "+errors)
  })])
  const {path:installation}=JSON.parse(ready)
  const stock=path.join(installation,"TEXT")
  const studio=path.join(installation,".vice-city-studio")
  const saved=()=>fs.readFile(path.join(studio,"installation.json"),"utf8").then(JSON.parse)
  const names=await fs.readdir(stock)
  async function stockHashes(){
    return Promise.all(names.map(async name=>[name,digest(await fs.readFile(path.join(stock,name)))]))
  }
  const originals=await stockHashes()
  const initial=await saved()
  let revision=initial.revision
  async function command(perform, delta=1){
    const before=await saved()
    assert.equal(before.revision,revision)
    await perform()
    const after=await until(async()=>{
      const next=await saved()
      assert.ok(next.revision<=revision+1,"One command must save at most one revision")
      return next.revision===revision+1 && next
    },"journal revision "+(revision+1))
    revision=after.revision
    assert.equal(after.cursor,before.cursor+delta)
    return after
  }
  const owned=path.join(studio,"assets/TEXT")
  const read=async name=>{
    const bytes=await fs.readFile(path.join(owned,name))
    return {sha256:digest(bytes),values:parseDictionary(bytes)}
  }
  async function selectCaption(id){
    await tree(id).click()
    await search("Content")
  }
  async function open(first,selectDefault=true){
    page=await editor.launch(profile)
    if(first)await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
    if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
    if(selectDefault)await selectCaption(owner)
  }
  async function type(value,rendered=value,id="text.literal"){
    await input(id).fill(value)
    await designCaption(rendered)
    assert.equal((await saved()).revision,revision)
    return command(()=>input(id).press("Control+Enter"))
  }
  async function chooseLanguage(label){
    await search("Language")
    await command(()=>choose("Language",label))
    await search("Content")
  }
  await open(true)
  await command(()=>choose("Text Mode","Literal Text"))
  const englishEdit=await type(english)
  const englishCaption=englishEdit.overrides[owner]["text.caption"]
  const key=englishCaption.key
  assert.match(key,/^[A-Z0-9_]{7}$/u)
  await until(async()=>await keyReadout().innerText()===key,"generated caption key")
  const americanFile=await read("american.gxt")
  assert.deepEqual(americanFile.values,{[key]:english})
  const englishRaster=await designRaster(page)

  await chooseLanguage("French")
  await designCaption(english)
  await panel().getByText("Translation missing. Showing the English caption.",{exact:true}).waitFor()
  assert.equal(await input().inputValue(),"")
  const frenchState=await saved()
  const captionIdentity=await until(()=>editor.connectionId(),"connected caption editor")
  for(const command of ["set","reset"]){
    const request={command,element:owner,identity:captionIdentity,revision,field:"text.mode",language:"american"}
    if(command==="set")request.value="formatted"
    await assert.rejects(page.evaluate(request=>window.studio.edit(request),request),/Choose an available Language/)
  }
  assert.deepEqual(await saved(),frenchState)
  assert.deepEqual(await read("american.gxt"),americanFile)
  await assert.rejects(fs.access(path.join(owned,"french.gxt")),{code:"ENOENT"})
  await designCaption(english)
  const conflict=path.join(owned,"french.gxt")
  const conflictingBytes=Buffer.from("Existing unowned file")
  await fs.writeFile(conflict,conflictingBytes,{flag:"wx"})
  const beforeFailure=await saved()
  const retryMessage="Couldn’t save this caption. Press Ctrl+Enter to retry or Esc to discard."
  const retryNotice=()=>panel().getByText(retryMessage,{exact:true})
  await input().fill(french)
  await designCaption(french)
  await input().press("Control+Enter")
  await assertFieldValidation(input(), retryMessage, {invalid:false})
  await designCaption(english)
  assert.equal(await input().inputValue(),french)
  assert.deepEqual(await fs.readFile(conflict),conflictingBytes)
  assert.deepEqual(await read("american.gxt"),americanFile)
  assert.deepEqual(await saved(),beforeFailure)
  await input().press("Escape")
  await retryNotice().waitFor({state:"detached"})
  assert.equal(await input().inputValue(),"")
  await input().fill(french)
  await input().press("Control+Enter")
  await assertFieldValidation(input(), retryMessage, {invalid:false})
  await editor.close()
  await open(false)
  await assertFieldValidation(input(), retryMessage, {invalid:false})
  await designCaption(english)
  assert.equal(await input().inputValue(),french)
  assert.deepEqual(await saved(),beforeFailure)
  await fs.unlink(conflict)
  const frenchEdit=await command(()=>input().press("Control+Enter"))
  await retryNotice().waitFor({state:"detached"})
  await designCaption(french)
  evidence.checks.push({step:"Preserve and retry a valid caption draft after failed publication and reopen",
    revisionBefore:beforeFailure.revision,revisionAfter:frenchEdit.revision,unchangedUnownedFile:digest(conflictingBytes)})
  const caption=frenchEdit.overrides[owner]["text.caption"]
  assert.equal(caption.key,key)
  assert.deepEqual(caption.translations.american,englishCaption.translations.american)
  assert.deepEqual(frenchEdit.history.at(-1).before["text.caption"],englishCaption)
  assert.equal(frenchEdit.history.at(-1).language,"french")
  assert.deepEqual(await fs.readdir(owned),["american.gxt","french.gxt"])
  const frenchFile=await read("french.gxt")
  assert.deepEqual(await read("american.gxt"),americanFile)
  assert.deepEqual(frenchFile.values,{[key]:french})
  const frenchRaster=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==englishRaster && raster
  },"French Design raster")
  evidence.checks.push({step:"One key and two exact dictionaries",key,americanFile,frenchFile,englishRaster,frenchRaster})

  await command(()=>button(page,"Undo").click(),-1)
  await designCaption(english)
  assert.deepEqual(await fs.readdir(owned),["american.gxt"])
  await command(()=>button(page,"Redo").click())
  await designCaption(french)
  assert.deepEqual(await read("french.gxt"),frenchFile)
  const beforeReopen=await saved()
  await editor.close()
  await open(false)
  await designCaption(french)
  assert.deepEqual(await saved(),beforeReopen)
  assert.equal(await keyReadout().innerText(),key)
  await command(()=>button(panel(),"Reset Text to Original").click())
  await designCaption(english)
  assert.deepEqual(await read("american.gxt"),americanFile)
  assert.deepEqual(await fs.readdir(owned),["american.gxt"])
  await command(()=>button(page,"Undo").click(),-1)
  await designCaption(french)
  await command(()=>button(page,"Redo").click())
  await designCaption(english)

  await selectCaption(legacyOwner)
  await chooseLanguage("English")
  await command(()=>choose("Text Mode","Literal Text"))
  const optionsEnglish="Keep ~n~ verbatim"
  const optionsFormatted="~r~Dormant~s~"
  await type(optionsEnglish)
  await command(()=>choose("Text Mode","Formatted Text"))
  await type(optionsFormatted,"Dormant","text.formatted")
  await command(()=>choose("Text Mode","Literal Text"))
  await chooseLanguage("French")
  const formatted="~y~Lancer~s~~n~la partie"
  const formattedDesign="Lancer\nla partie"
  await designCaption(optionsEnglish)
  const legacyRaster=await designRaster(page)
  await command(()=>choose("Text Mode","Formatted Text"))
  await panel().getByText("Translation missing. Showing the English caption.",{exact:true}).waitFor()
  await designCaption(optionsEnglish)
  assert.equal(await designRaster(page),legacyRaster)
  assert.equal(await input("text.formatted").inputValue(),"")
  const beforeTranslation=await saved()
  const migrated=await type(formatted,formattedDesign,"text.formatted")
  const legacyCaption=migrated.overrides[legacyOwner]["text.caption"]
  const legacyKey=legacyCaption.key
  assert.equal(legacyKey,beforeTranslation.overrides[legacyOwner]["text.caption"].key)
  assert.match(legacyKey,/^[A-Z0-9_]{7}$/u)
  assert.notEqual(legacyKey,key)
  assert.deepEqual(migrated.history.slice(0,-1),beforeTranslation.history)
  assert.deepEqual(migrated.history.at(-1).before,beforeTranslation.overrides[legacyOwner])
  assert.deepEqual(legacyCaption.original,{language:"american",field:"text.literal",value:optionsEnglish})
  assert.deepEqual(legacyCaption.translations.american,{field:"text.literal",values:{
    "text.literal":optionsEnglish,"text.formatted":optionsFormatted,
  }})
  assert.deepEqual(await fs.readdir(owned),["american.gxt","french.gxt"])
  const legacyAmerican=await read("american.gxt"), legacyFrench=await read("french.gxt")
  assert.deepEqual(legacyAmerican.values,{[key]:english,[legacyKey]:optionsEnglish})
  assert.deepEqual(legacyFrench.values,{[legacyKey]:formatted})
  const translatedRaster=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==legacyRaster && raster
  },"formatted French Design raster")
  await command(()=>button(page,"Undo").click(),-1)
  await designCaption(optionsEnglish)
  assert.deepEqual((await saved()).overrides[legacyOwner],beforeTranslation.overrides[legacyOwner])
  assert.deepEqual(await fs.readdir(owned),["american.gxt"])
  assert.deepEqual(await read("american.gxt"),legacyAmerican)
  await command(()=>button(page,"Redo").click())
  await designCaption(formattedDesign)
  assert.deepEqual(await read("american.gxt"),legacyAmerican)
  assert.deepEqual(await read("french.gxt"),legacyFrench)
  const beforeLegacyReopen=await saved()
  await editor.close()
  await open(false)
  await selectCaption(legacyOwner)
  await designCaption(formattedDesign)
  assert.equal(await keyReadout().innerText(),legacyKey)
  assert.deepEqual(await saved(),beforeLegacyReopen)
  await chooseLanguage("English")
  await designCaption(optionsEnglish)
  assert.equal(await input().inputValue(),optionsEnglish)
  await chooseLanguage("French")
  await designCaption(formattedDesign)
  assert.equal(await input("text.formatted").inputValue(),formatted)
  evidence.checks.push({step:"First French edit keeps the existing key and both English values",legacyKey,
    legacyAmerican,legacyFrench,legacyRaster,translatedRaster,englishDesign:optionsEnglish,frenchDesign:formattedDesign})

  const copied="StudioCaption.GxT", mixed="STUDIOCAPTION.gxt", renamed="StudioRenamed.GxT"
  const stockCopy=await fs.readFile(path.join(stock,"french.gxt"))
  await fs.writeFile(path.join(stock,copied),stockCopy,{flag:"wx"})
  await search("Language")
  await panel().getByRole("combobox",{name:"Language",exact:true}).click()
  await page.getByRole("option",{name:"StudioCaption",exact:true}).waitFor({timeout:10000})
  await page.keyboard.press("Escape")
  await chooseLanguage("StudioCaption")
  await designCaption(optionsEnglish)
  await command(()=>input().press("Control+Enter"))
  await designCaption("Empty")
  assert.deepEqual((await read(copied)).values,{[legacyKey]:""})
  await command(()=>button(panel(),"Reset Text to Original").click())
  await designCaption(optionsEnglish)
  assert.deepEqual(await fs.readdir(owned),["american.gxt","french.gxt"])
  const copiedValue="Démarrer le jeu"
  await type(copiedValue)
  assert.deepEqual((await read(copied)).values,{[legacyKey]:copiedValue})
  const snapshot=await fs.readFile(path.join(studio,"installation.json"))
  const exactOwned=async name=>until(async()=>{
    const files=await fs.readdir(owned)
    return files.includes(name) && files.length===3
  },"owned publication under "+name)
  await fs.rename(path.join(stock,copied),path.join(stock,"caption.tmp"))
  await fs.rename(path.join(stock,"caption.tmp"),path.join(stock,mixed))
  await exactOwned(mixed)
  await search("Language")
  await panel().getByText(mixed,{exact:true}).waitFor({timeout:10000})
  await search("Content")
  await designCaption(copiedValue)
  assert.deepEqual((await read(mixed)).values,{[legacyKey]:copiedValue})
  await fs.rename(path.join(stock,mixed),path.join(stock,renamed))
  await until(async()=>(await fs.readdir(owned)).length===2,"remove unpublished language")
  await search("Language")
  await panel().getByText("Saved language StudioCaption is unavailable. Showing English.",{exact:true}).waitFor()
  await search("Content")
  await designCaption(optionsEnglish)
  await fs.rename(path.join(stock,renamed),path.join(stock,copied))
  await exactOwned(copied)
  await designCaption(copiedValue)
  assert.deepEqual(await fs.readFile(path.join(stock,copied)),stockCopy)
  await fs.unlink(path.join(stock,copied))
  await until(async()=>(await fs.readdir(owned)).length===2,"remove the absent authored dictionary")
  await designCaption(optionsEnglish)
  assert.deepEqual(await fs.readFile(path.join(studio,"installation.json")),snapshot)
  assert.deepEqual(await read("american.gxt"),legacyAmerican)
  assert.deepEqual(await read("french.gxt"),legacyFrench)
  evidence.checks.push({step:"Watch case rename, basename change, restoration and removal",copied,mixed,renamed,
    journalSha256:digest(snapshot),revision,key:legacyKey,value:copiedValue})

  await selectCaption(frenchFirstOwner)
  assert.equal((await saved()).overrides[frenchFirstOwner],undefined)
  await chooseLanguage("English")
  assert.equal(await panel().getByRole("combobox",{name:"Text Mode",exact:true}).innerText(),"Game Text Resource")
  const stockCaption=await field("source.resolvedCaption").locator("dd").innerText()
  await chooseLanguage("French")
  await command(()=>choose("Text Mode","Literal Text"))
  const stockModeReset=button(panel(),"Reset Text Mode to Original")
  const resetFrenchMode=await command(()=>stockModeReset.click())
  assert.equal(resetFrenchMode.overrides[frenchFirstOwner]?.["text.languageModes"]?.french,undefined)
  await stockModeReset.waitFor({state:"detached"})
  await command(()=>choose("Text Mode","Formatted Text"))
  const firstFrench="~g~Premier texte~s~~n~au Québec"
  const parsedFrench="Premier texte\nau Québec"
  const frenchFirst=await type(firstFrench,parsedFrench,"text.formatted")
  const firstRecord=frenchFirst.overrides[frenchFirstOwner]["text.caption"]
  assert.match(firstRecord.key,/^[A-Z0-9_]{7}$/u)
  assert.ok(![key,legacyKey].includes(firstRecord.key))
  assert.deepEqual(firstRecord.original,{language:"french",field:"text.formatted",value:firstFrench})
  assert.deepEqual(firstRecord.translations,{french:{field:"text.formatted",values:{"text.formatted":firstFrench}}})
  assert.deepEqual(await read("american.gxt"),legacyAmerican)
  assert.deepEqual((await read("french.gxt")).values,{...legacyFrench.values,[firstRecord.key]:firstFrench})
  const frenchFirstRaster=await designRaster(page)
  const originalNotice=()=>panel().getByText("Translation missing. Showing the original caption.",{exact:true})
  for(const language of ["English","German"]){
    await chooseLanguage(language)
    await designCaption(parsedFrench)
    await originalNotice().waitFor()
    assert.equal(await input("text.formatted").inputValue(),"")
  }
  const beforeFirstReopen=await saved()
  await editor.close()
  await open(false)
  await selectCaption(frenchFirstOwner)
  await designCaption(parsedFrench)
  await originalNotice().waitFor()
  assert.equal(await keyReadout().innerText(),firstRecord.key)
  assert.deepEqual(await saved(),beforeFirstReopen)
  await chooseLanguage("English")
  await command(()=>button(panel(),"Reset Text Mode to Original").click())
  await designCaption(stockCaption)
  await originalNotice().waitFor({state:"hidden"})
  await command(()=>button(page,"Undo").click(),-1)
  await designCaption(parsedFrench)
  await originalNotice().waitFor()
  evidence.checks.push({step:"French-first formatted caption falls back in English and German",key:firstRecord.key,
    parsedFrench,stockCaption,frenchFirstRaster,firstRecord})

  await chooseLanguage("French")
  const initialCanvas=await designRaster(page)
  const beforeInsert=await saved()
  const add=button(page,"Add Element")
  const picker=page.getByRole("dialog",{name:"Add Element"})
  await add.click()
  const presetSearch=picker.getByRole("combobox",{name:"Search Element Types"})
  await presetSearch.fill("unavailable")
  await picker.getByRole("status").getByText("No matching element types.").waitFor()
  await presetSearch.press("Escape")
  await picker.waitFor({state:"hidden"})
  assert.deepEqual(await saved(),beforeInsert)
  await add.press("Enter")
  await presetSearch.fill("text")
  const inserted=await command(()=>presetSearch.press("Enter"))
  const insertEvent=inserted.history.at(-1)
  assert.equal(insertEvent.command,"insert")
  assert.deepEqual(insertEvent.before,{})
  const instance=insertEvent.element
  assert.match(instance,/^MENUPAGE_START_MENU\/instance\/[a-f0-9]{32}$/u)
  const initialText=inserted.overrides[instance]
  const insertedKey=initialText["text.caption"].key
  assert.ok(![key,legacyKey,firstRecord.key].includes(insertedKey))
  const creation=initialText["core.instance"]
  assert.equal(creation.parent,menu)
  assert.equal(creation.preset,"text")
  assert.equal(creation.creation["text.key"],insertedKey)
  assert.deepEqual(creation.caption,initialText["text.caption"])
  assert.deepEqual(creation.caption.translations,{french:{field:"text.literal",values:{"text.literal":"Text"}}})
  await picker.waitFor({state:"hidden"})
  await until(async()=>await tree(instance).getAttribute("aria-selected")==="true","inserted element selected")
  await search("Content")
  await designCaption("Text")
  assert.equal(await keyReadout().innerText(),insertedKey)
  await page.locator(`.design-selection[data-owner="${instance}"]`).waitFor()
  const insertedCanvas=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==initialCanvas && raster
  },"inserted Text on the Design canvas")
  assert.equal((await read("french.gxt")).values[insertedKey],"Text")
  assert.equal((await read("american.gxt")).values[insertedKey],undefined)
  await command(()=>button(page,"Undo").click(),-1)
  await tree(instance).waitFor({state:"detached"})
  assert.equal((await read("french.gxt")).values[insertedKey],undefined)
  await command(()=>button(page,"Redo").click())
  await selectCaption(instance)
  await designCaption("Text")
  assert.equal((await read("french.gxt")).values[insertedKey],"Text")
  const insertedFrench="Texte indépendant"
  const insertedEnglish="Independent text"
  await type(insertedFrench)
  await chooseLanguage("English")
  await designCaption("Text")
  await originalNotice().waitFor()
  assert.equal(await input().inputValue(),"")
  await type(insertedEnglish)
  const beforeDuplicate=await saved()
  await input().press("Control+d")
  assert.deepEqual(await saved(),beforeDuplicate)
  await tree(instance).click({button:"right"})
  const duplicated=await command(()=>page.getByRole("menuitem",{name:"Duplicate",exact:true}).click())
  const duplicateEvent=duplicated.history.at(-1)
  assert.equal(duplicateEvent.command,"duplicate")
  assert.deepEqual(duplicateEvent.before,{})
  const copy=duplicateEvent.element
  assert.notEqual(copy,instance)
  assert.deepEqual(duplicated.overrides[instance],beforeDuplicate.overrides[instance])
  const copyCaption=duplicated.overrides[copy]["text.caption"]
  const copyKey=copyCaption.key
  assert.equal(duplicated.overrides[copy]["core.instance"].creation["text.key"],copyKey)
  assert.ok(![key,legacyKey,firstRecord.key,insertedKey].includes(copyKey))
  assert.deepEqual(copyCaption,{...beforeDuplicate.overrides[instance]["text.caption"],key:copyKey})
  await until(async()=>await tree(copy).getAttribute("aria-selected")==="true","duplicated element selected")
  await search("Content")
  await designCaption(insertedEnglish)
  assert.equal(await keyReadout().innerText(),copyKey)
  const bothEnglish=await read("american.gxt"), bothFrench=await read("french.gxt")
  assert.deepEqual(bothEnglish.values,{...legacyAmerican.values,[insertedKey]:insertedEnglish,[copyKey]:insertedEnglish})
  assert.deepEqual(bothFrench.values,{...legacyFrench.values,[firstRecord.key]:firstFrench,[insertedKey]:insertedFrench,[copyKey]:insertedFrench})
  await command(()=>button(page,"Undo").click(),-1)
  await tree(copy).waitFor({state:"detached"})
  assert.equal((await read("american.gxt")).values[copyKey],undefined)
  assert.equal((await read("french.gxt")).values[copyKey],undefined)
  await command(()=>button(page,"Redo").click())
  await selectCaption(copy)
  await designCaption(insertedEnglish)
  assert.deepEqual(await read("american.gxt"),bothEnglish)
  assert.deepEqual(await read("french.gxt"),bothFrench)
  const copyEnglish="Copy only"
  await type(copyEnglish)
  assert.deepEqual((await read("american.gxt")).values,{...bothEnglish.values,[copyKey]:copyEnglish})
  await command(()=>button(panel(),"Reset Text to Creation Defaults").click())
  await designCaption(insertedEnglish)
  assert.deepEqual(await read("american.gxt"),bothEnglish)
  await command(()=>button(page,"Undo").click(),-1)
  await designCaption(copyEnglish)
  await command(()=>button(page,"Redo").click())
  await designCaption(insertedEnglish)
  const beforeInstancesReopen=await saved()
  await editor.close()
  await open(false,false)
  await until(async()=>await tree(copy).getAttribute("aria-selected")==="true","reopened duplicate selection")
  await search("Content")
  await designCaption(insertedEnglish)
  assert.equal(await keyReadout().innerText(),copyKey)
  assert.deepEqual(await saved(),beforeInstancesReopen)
  await chooseLanguage("French")
  await designCaption(insertedFrench)
  await selectCaption(instance)
  await designCaption(insertedFrench)
  assert.equal(await keyReadout().innerText(),insertedKey)
  assert.deepEqual(await read("american.gxt"),bothEnglish)
  assert.deepEqual(await read("french.gxt"),bothFrench)
  evidence.checks.push({step:"Text insertion and duplication with fresh caption keys and copied translations",
    instance,insertedKey,copy,copyKey,creation,bothEnglish,bothFrench,initialCanvas,insertedCanvas,revision})

  await selectCaption(copy)
  await search("Position")
  const x=panel().getByLabel("X",{exact:true}), y=panel().getByLabel("Y",{exact:true})
  const copyCreation=(await saved()).overrides[copy]["core.instance"].creation
  await command(async()=>{await y.fill("330");await y.press("Enter");await y.press("Tab")})
  const restingCanvas=await designRaster(page)
  await x.fill("123.456")
  const editedCanvas=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==restingCanvas && raster
  },"authored Text moved in Design")
  const edited=await command(async()=>{await x.press("Enter");await x.press("Tab")})
  assert.equal(await x.inputValue(),"123.46")
  assert.equal(edited.overrides[copy]["layout.x"],123.46)
  const reset=await command(()=>button(panel(),"Reset Location X to Creation Defaults").click())
  assert.equal(reset.overrides[copy]["layout.x"],undefined)
  assert.equal(reset.overrides[copy]["layout.y"],330)
  await until(async()=>await x.inputValue()===String(copyCreation["layout.x"]),"authored X Reset reaches the inspector")
  await command(()=>button(page,"Undo").click(),-1)
  await until(async()=>await x.inputValue()==="123.46","undo authored X Reset")
  await command(()=>button(page,"Redo").click())
  await until(async()=>await x.inputValue()===String(copyCreation["layout.x"]),"redo authored X Reset")
  await command(()=>tree(copy).press("Control+d"))
  const keyboardCopy=(await saved()).history.at(-1)
  assert.equal(keyboardCopy.command,"duplicate")
  assert.notEqual(keyboardCopy.element,copy)
  assert.deepEqual(keyboardCopy.after["text.caption"].translations,copyCaption.translations)
  assert.notEqual(keyboardCopy.after["text.caption"].key,copyKey)
  await command(()=>button(page,"Undo").click(),-1)
  await tree(keyboardCopy.element).waitFor({state:"detached"})
  assert.deepEqual(await read("american.gxt"),bothEnglish)
  assert.deepEqual(await read("french.gxt"),bothFrench)
  evidence.checks.push({step:"Scoped creation Location Reset and keyboard Duplicate",copy,editedCanvas,
    resetX:copyCreation["layout.x"],retainedY:330,normalizedX:123.46,keyboardCopy:keyboardCopy.element})

  const beforeButtonRaster=await designRaster(page)
  await button(page,"Add Element").click()
  const buttonPicker=page.getByRole("dialog",{name:"Add Element"})
  await buttonPicker.getByRole("combobox",{name:"Search Element Types"}).fill("Menu Text")
  const buttonPreset=buttonPicker.getByRole("option",{name:"Menu Text Button",exact:true})
  assert.equal(await buttonPreset.count(),1)
  const insertedButton=await command(()=>buttonPicker.getByLabel("Search Element Types").press("Enter"))
  const menuButton=insertedButton.history.at(-1).element
  const initialButton=insertedButton.overrides[menuButton]
  const buttonKey=initialButton["text.caption"].key
  assert.equal(initialButton["core.instance"].preset,"menu-text-button")
  assert.ok(![insertedKey,copyKey].includes(buttonKey))
  assert.equal(initialButton["behavior.action"],undefined)
  await until(async()=>await tree(menuButton).getAttribute("aria-selected")==="true","inserted Button selected")
  assert.equal(await tree(menuButton).getAttribute("aria-description"),"Menu Text · "+await tree(menuButton).getAttribute("title"))
  await search("Technical Type")
  assert.equal(await field("core.type").locator("dd").innerText(),"ButtonElement")
  await search("Content")
  await designCaption("Menu Text")
  assert.equal(await keyReadout().innerText(),buttonKey)
  const buttonRaster=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==beforeButtonRaster && raster
  },"inserted Menu Text painted")
  const writtenFrench=await read("french.gxt")
  assert.deepEqual(writtenFrench.values,{...bothFrench.values,[buttonKey]:"Menu Text"})
  assert.deepEqual(await read("american.gxt"),bothEnglish)

  await search("Hit Area")
  assert.equal(await panel().getByRole("combobox",{name:"Hit Area",exact:true}).innerText(),"Element Bounds")
  await command(()=>choose("Hit Area","Insets"))
  await until(async()=>await field("input.hitBounds").getByRole("combobox").innerText()==="Insets","authored Button Hit Area")
  await command(()=>button(panel(),"Reset Hit Area to Creation Defaults").click())
  await until(async()=>await field("input.hitBounds").getByRole("combobox").innerText()==="Element Bounds","authored Button Hit Area reset")

  const actions=page.getByRole("region",{name:"Selected actions"})
  const actionPicker=actions.getByRole("combobox",{name:"Action",exact:true})
  const targetPicker=actions.getByRole("combobox",{name:"Target Screen",exact:true})
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  await until(async()=>await actionPicker.innerText()==="Unassigned","new Button Action is explicitly unassigned")
  assert.equal(await targetPicker.count(),0)
  const beforeAssignment=await saved()
  await actionPicker.click()
  await page.getByRole("option",{name:"Change Menu",exact:true}).click()
  await targetPicker.waitFor()
  assert.deepEqual(await saved(),beforeAssignment)
  await targetPicker.click()
  const assignedButton=await command(()=>page.getByRole("option",{name:"Options",exact:true}).click())
  const assigned=assignedButton.overrides[menuButton]
  assert.equal(assigned["behavior.action"],"MENUACTION_CHANGEMENU")
  assert.equal(assigned["behavior.trigger"],"activate")
  assert.equal(assigned["behavior.target"],"MENUPAGE_OPTIONS")
  assert.deepEqual(assigned["text.caption"],initialButton["text.caption"])
  assert.deepEqual(await read("french.gxt"),writtenFrench)
  await until(async()=>await targetPicker.innerText()==="Options","assigned Action target in inspector")
  const openAssigned=button(actions,"Open Assigned Screen")
  await openAssigned.click()
  const optionsDocument=page.locator('[role="tab"][data-screen-id="MENUPAGE_OPTIONS"]')
  await until(async()=>await optionsDocument.getAttribute("aria-selected")==="true","Actions opens the Options Design tab")
  assert.deepEqual(await saved(),assignedButton)
  await tree(menuButton).click()
  await tree(menuButton).click({button:"right"})
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).click()
  await until(async()=>await optionsDocument.getAttribute("aria-selected")==="true","Elements opens the Options Design tab")
  assert.deepEqual(await saved(),assignedButton)
  await tree(menuButton).click()

  const resetAction=await command(()=>button(actions,"Reset Action to Creation Defaults").click())
  assert.equal(resetAction.overrides[menuButton]["behavior.action"],undefined)
  await until(async()=>await actionPicker.innerText()==="Unassigned","scoped Action reset")
  await command(()=>button(page,"Undo").click(),-1)
  await until(async()=>await targetPicker.innerText()==="Options","undo scoped Action reset")
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await search("Content")
  const translatedButton="Aller aux options"
  await type(translatedButton)
  const translated=(await saved()).overrides[menuButton]
  assert.equal(translated["behavior.target"],"MENUPAGE_OPTIONS")
  assert.equal(translated["text.caption"].key,buttonKey)
  const translatedFrench=await read("french.gxt")
  assert.deepEqual(translatedFrench.values,{...writtenFrench.values,[buttonKey]:translatedButton})
  const duplicateButton=await command(()=>tree(menuButton).press("Control+d"))
  const buttonCopy=duplicateButton.history.at(-1).element
  const copiedButton=duplicateButton.overrides[buttonCopy]
  assert.equal(copiedButton["core.instance"].preset,"menu-text-button")
  assert.equal(copiedButton["behavior.target"],"MENUPAGE_OPTIONS")
  assert.deepEqual(copiedButton["text.caption"].translations,translated["text.caption"].translations)
  const buttonCopyKey=copiedButton["text.caption"].key
  assert.notEqual(buttonCopyKey,buttonKey)
  assert.deepEqual((await read("french.gxt")).values,{...translatedFrench.values,[buttonCopyKey]:translatedButton})
  await until(async()=>await tree(buttonCopy).getAttribute("aria-selected")==="true","duplicated Button selected")
  evidence.checks.push({step:"Menu Text Button creation, independent translation and Design navigation",
    menuButton,buttonKey,buttonRaster,buttonCopy,buttonCopyKey,target:assigned["behavior.target"],
    creationHitArea:initialButton["core.instance"].creation["input.hitBounds"],translatedFrench,revision})
  await editor.close()
  await open(false,false)
  await until(async()=>await tree(buttonCopy).getAttribute("aria-selected")==="true","reopened Button selection")
  await search("Content")
  await designCaption(translatedButton)
  assert.equal(await keyReadout().innerText(),buttonCopyKey)
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const reopenedTarget=page.getByRole("region",{name:"Selected actions"}).getByRole("combobox",{name:"Target Screen",exact:true})
  await until(async()=>await reopenedTarget.innerText()==="Options","reopened Button Action")
  assert.deepEqual(await saved(),duplicateButton)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.checks.push({step:"Reopened Button caption and assigned target",buttonCopy,buttonCopyKey,revision})

  const selectedActions=()=>page.getByRole("region",{name:"Selected actions"})
  const action=()=>selectedActions().getByRole("combobox",{name:"Action",exact:true})
  const target=()=>selectedActions().getByRole("combobox",{name:"Target Screen",exact:true})
  const tab=id=>page.locator('[role="tab"][data-screen-id="'+id+'"]')
  const inspector=name=>page.getByRole("tab",{name,exact:true}).click()
  const optionsId="MENUPAGE_OPTIONS"
  const actionBinding={"behavior.action":"MENUACTION_CHANGEMENU","behavior.trigger":"activate","behavior.target":optionsId}
  const inspectText=async()=>{
    await inspector("Properties")
    await search("Technical Type")
    assert.equal(await field("core.type").locator("dd").innerText(),"TextElement")
    assert.equal(await tree(instance).getAttribute("aria-description"),"Text · "+await tree(instance).getAttribute("title"))
    await search("Content")
    await designCaption(insertedFrench)
    assert.equal(await keyReadout().innerText(),insertedKey)
    await page.locator('canvas.design-surface[data-drawn="true"]').waitFor()
    return designRaster(page)
  }
  const doubleClickText=async()=>{
    const selection=page.locator('[data-owner="'+instance+'"].design-selection')
    await selection.waitFor()
    const bounds=await selection.boundingBox()
    assert.ok(bounds && bounds.width>0 && bounds.height>0)
    await page.mouse.dblclick(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
  }
  const readTextTarget=()=>until(async()=>await target().innerText()==="Options","authored Text target")
  const assertUnassigned=async()=>{
    await until(async()=>await action().innerText()==="Unassigned","unassigned Text Action")
    assert.equal(await target().count(),0)
    assert.equal(await button(selectedActions(),"Open Assigned Screen").count(),0)
  }
  await tree(instance).click()
  const unassignedRaster=await inspectText()
  await inspector("Actions")
  await assertUnassigned()
  await doubleClickText()
  assert.equal(await tab(menu).getAttribute("aria-selected"),"true")
  const beforeTextAction=await saved()
  const beforeTextFrench=await read("french.gxt")
  const beforeTextEnglish=await read("american.gxt")
  await action().click()
  await page.getByRole("option",{name:"Change Menu",exact:true}).click()
  await target().click()
  assert.equal(await page.getByRole("option",{name:"Audio Setup",exact:true}).count(),0)
  assert.equal(await page.getByRole("option",{name:"Language Setup",exact:true}).count(),0)
  assert.deepEqual(await saved(),beforeTextAction)
  const assignedText=await command(()=>page.getByRole("option",{name:"Options",exact:true}).click())
  const textWithAction={...beforeTextAction.overrides[instance],...actionBinding}
  assert.deepEqual(assignedText.overrides,{...beforeTextAction.overrides,[instance]:textWithAction})
  await readTextTarget()
  assert.equal(await inspectText(),unassignedRaster)

  const identity=await until(()=>editor.connectionId(),"connected editor identity")
  const requestBinding=(element,target)=>page.evaluate(request=>window.studio.edit(request),
    {command:"behavior",identity,revision,element,target})
  await assert.rejects(requestBinding(instance,"MENUPAGE_SOUND_SETTINGS"),/Target Screen supported by this source screen/)
  await assert.rejects(requestBinding("MENUPAGE_CONTROLLER_PC_OLD1/entry/0","MENUPAGE_EXIT"),/This element's Action is unavailable for assignment/)
  assert.deepEqual(await saved(),assignedText)
  await inspector("Actions")
  await button(selectedActions(),"Open Assigned Screen").click()
  await until(async()=>await tab(optionsId).getAttribute("aria-selected")==="true","open the Text target from Actions")
  await tree(instance).click()
  await tree(instance).click({button:"right"})
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).click()
  await until(async()=>await tab(optionsId).getAttribute("aria-selected")==="true","open the Text target from Elements")
  await tree(instance).click()
  await page.locator('canvas.design-surface[data-drawn="true"]').waitFor()
  await doubleClickText()
  await until(async()=>await tab(optionsId).getAttribute("aria-selected")==="true","open the Text target from Design")
  assert.deepEqual(await saved(),assignedText)

  await tree(instance).click()
  await readTextTarget()
  const resetText=await command(()=>button(selectedActions(),"Reset Action to Creation Defaults").click())
  assert.deepEqual(resetText.overrides,beforeTextAction.overrides)
  await assertUnassigned()
  await command(()=>button(page,"Undo").click(),-1)
  await readTextTarget()
  await command(()=>button(page,"Redo").click())
  await assertUnassigned()
  const restoredText=await command(()=>button(page,"Undo").click(),-1)
  await readTextTarget()
  assert.deepEqual(restoredText.overrides,assignedText.overrides)
  await editor.close()
  await open(false,false)
  await until(async()=>await tree(instance).getAttribute("aria-selected")==="true","reopened bound Text selection")
  assert.equal(await inspectText(),unassignedRaster)
  await inspector("Actions")
  await readTextTarget()
  await tree(legacyOwner).click()
  assert.equal(await action().count(),0)
  assert.equal(await selectedActions().locator('[data-property-id="behavior.target"] dd').innerText(),"Options")
  assert.deepEqual(await saved(),restoredText)
  assert.deepEqual(await read("french.gxt"),beforeTextFrench)
  assert.deepEqual(await read("american.gxt"),beforeTextEnglish)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.checks.push({step:"Authored Text keeps its type, caption key and Design pixels through registered navigation",
    instance,key:insertedKey,raster:unassignedRaster,binding:actionBinding,rejectedTarget:"MENUPAGE_SOUND_SETTINGS",
    retainedSourceTarget:optionsId,navigation:["Actions","Elements","Design"],resetRevision:resetText.revision,
    reopenedRevision:revision,american:beforeTextEnglish.sha256,french:beforeTextFrench.sha256})

  await inspector("Properties")
  await selectCaption(legacyOwner)
  await chooseLanguage("English")
  await tree(menu).click()
  await button(page,"Add Element").click()
  const artworkPicker=page.getByRole("dialog",{name:"Add Element"})
  await artworkPicker.getByRole("combobox",{name:"Search Element Types"}).fill("Button")
  const addedArtwork=await command(()=>artworkPicker.getByLabel("Search Element Types").press("Enter"))
  const artwork=addedArtwork.history.at(-1).element
  const artworkFields=addedArtwork.overrides[artwork]
  assert.equal(artworkFields["core.instance"].preset,"button")
  assert.deepEqual(artworkFields["core.instance"].caption,artworkFields["text.caption"])
  const artworkKey=artworkFields["text.caption"].key
  assert.equal(beforeTextEnglish.values[artworkKey],undefined)
  assert.equal(beforeTextFrench.values[artworkKey],undefined)
  await until(async()=>await tree(artwork).getAttribute("aria-selected")==="true","artwork Button selected")
  await search("Content")
  await designCaption("Button")
  assert.equal(await keyReadout().innerText(),artworkKey)
  assert.deepEqual((await read("american.gxt")).values,{...beforeTextEnglish.values,[artworkKey]:"Button"})
  assert.deepEqual(await read("french.gxt"),beforeTextFrench)
  const defaultButtonRaster=await designRaster(page)
  const englishArtwork="Radio button",frenchArtwork="Bouton radio"
  await type(englishArtwork)
  const englishArtworkRaster=await until(async()=>{
    const next=await designRaster(page)
    return next!==defaultButtonRaster && next
  },"artwork Button label changed in Design")
  await chooseLanguage("French")
  await designCaption(englishArtwork)
  await panel().getByText("Translation missing. Showing the English caption.",{exact:true}).waitFor()
  await type(frenchArtwork)
  const artworkEnglish=await read("american.gxt"),artworkFrench=await read("french.gxt")
  assert.deepEqual(artworkEnglish.values,{...beforeTextEnglish.values,[artworkKey]:englishArtwork})
  assert.deepEqual(artworkFrench.values,{...beforeTextFrench.values,[artworkKey]:frenchArtwork})
  const duplicatedArtwork=await command(()=>tree(artwork).press("Control+d"))
  const artworkCopy=duplicatedArtwork.history.at(-1).element
  const duplicateFields=duplicatedArtwork.overrides[artworkCopy]
  assert.equal(duplicateFields["core.instance"].preset,"button")
  const artworkCopyKey=duplicateFields["text.caption"].key
  assert.equal(artworkEnglish.values[artworkCopyKey],undefined)
  assert.equal(artworkFrench.values[artworkCopyKey],undefined)
  assert.deepEqual(duplicateFields["text.caption"].translations,duplicatedArtwork.overrides[artwork]["text.caption"].translations)
  const copiedEnglish=await read("american.gxt"),copiedFrench=await read("french.gxt")
  assert.deepEqual(copiedEnglish.values,{...artworkEnglish.values,[artworkCopyKey]:englishArtwork})
  assert.deepEqual(copiedFrench.values,{...artworkFrench.values,[artworkCopyKey]:frenchArtwork})
  await until(async()=>await tree(artworkCopy).getAttribute("aria-selected")==="true","copied artwork Button selected")
  await search("Content")
  await designCaption(frenchArtwork)
  await type("Autre bouton")
  const changedFrench=await read("french.gxt")
  assert.deepEqual(changedFrench.values,{...copiedFrench.values,[artworkCopyKey]:"Autre bouton"})
  assert.deepEqual(await read("american.gxt"),copiedEnglish)
  await command(()=>button(panel(),"Reset Text to Creation Defaults").click())
  await designCaption(frenchArtwork)
  assert.deepEqual(await read("french.gxt"),copiedFrench)
  await command(()=>button(page,"Undo").click(),-1)
  await designCaption("Autre bouton")
  assert.deepEqual(await read("french.gxt"),changedFrench)
  const resetArtwork=await command(()=>button(page,"Redo").click())
  await designCaption(frenchArtwork)
  await editor.close()
  await open(false,false)
  await until(async()=>await tree(artworkCopy).getAttribute("aria-selected")==="true","reopened artwork Button")
  await search("Content")
  await designCaption(frenchArtwork)
  assert.equal(await keyReadout().innerText(),artworkCopyKey)
  assert.deepEqual(await saved(),resetArtwork)
  assert.deepEqual(await read("american.gxt"),copiedEnglish)
  assert.deepEqual(await read("french.gxt"),copiedFrench)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.checks.push({step:"Artwork Button caption creation, translation, duplication and local Reset",
    artwork,artworkKey,artworkCopy,artworkCopyKey,defaultButtonRaster,englishArtworkRaster,
    american:copiedEnglish.sha256,french:copiedFrench.sha256,revision})

  await selectCaption(artwork)
  const originalFrenchMode=button(panel(),"Reset Text Mode to Creation Defaults")
  await command(()=>choose("Text Mode","Game Text Resource"))
  const restoredArtworkMode=await command(()=>originalFrenchMode.click())
  assert.equal(restoredArtworkMode.overrides[artwork]["text.languageModes"]?.french,undefined)
  await originalFrenchMode.waitFor({state:"detached"})
  await designCaption(frenchArtwork)
  assert.deepEqual(await read("american.gxt"),copiedEnglish)
  assert.deepEqual(await read("french.gxt"),copiedFrench)
  const final=await saved()
  assert.deepEqual(final.overrides[menu+"/image/vc_logo"],initial.overrides[menu+"/image/vc_logo"])
  for(const id of [owner,legacyOwner,frenchFirstOwner]){
    assert.equal(final.overrides[id]?.["behavior.action"],undefined)
    assert.equal(final.overrides[id]?.["behavior.target"],undefined)
  }
  assert.deepEqual(await stockHashes(),originals)
  assert.deepEqual(await journal(),originalQA)
  evidence.checks.push({step:"Scoped Reset, Undo, Redo and reopen",finalRevision:revision,stock:originals})
  evidence.outcome="Passed"
} catch(error){
  evidence.failure=String(error).split("Call log:")[0]
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await completed!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=errors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
