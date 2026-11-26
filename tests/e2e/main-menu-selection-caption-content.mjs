import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {execFileSync} from "node:child_process"
import {createHash} from "node:crypto"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const main="MENUPAGE_START_MENU",output=process.argv[2],folder=path.dirname(output)
const profile=path.join(folder,"selected-captions-profile")
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const lease=privateAuthoringLease(output,"main-menu-button"),editor=stoppedEditor(evidence)
let page
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=text=>panel().getByLabel("Search Properties").fill(text)
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const field=id=>panel().locator('[data-property-id="'+id+'"]')
const mode=()=>field("text.mode").getByRole("combobox")
const activeText=id=>field(id).locator("textarea")
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const resolve=()=>field("source.resolvedCaption").locator("dd").innerText()
const record=(id,owners,field,details)=>evidence.checks.push({id,scope:"selection",owners,field,...details})

async function start(){
  page=await editor.launch(profile)
  await lease.connect(page)
  await page.getByLabel("Search Elements",{exact:true}).fill(main)
  await canvas().waitFor()
}
async function inspect(owners,query="Content"){
  await tree(owners[0]).click()
  for(const owner of owners.slice(1))await tree(owner).click({modifiers:["Control"]})
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  if(owners.length>1)await panel().getByRole("heading",{name:owners.length+" Elements Selected"}).waitFor()
  await search(query)
}
async function tx(action,owners,run,delta=1){
  evidence.step=action
  const before=await lease.store()
  await run()
  const after=await until(async()=>{
    const value=await lease.store()
    assert.ok(value.revision<=before.revision+1,"One published edit for "+action)
    return value.revision===before.revision+1 && value
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.deepEqual(after.originals,before.originals)
  assert.deepEqual(after.editor,before.editor)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  if(owners){
    const others=values=>Object.fromEntries(Object.entries(values).filter(([key])=>!owners.includes(key)))
    assert.deepEqual(others(before.overrides),others(after.overrides))
    if(owners.length)assert.ok((event.owners??[event.element]).every(id=>owners.includes(id)))
    else assert.equal(event.command,"language")
    assert.deepEqual(after.sharedDesigns,before.sharedDesigns)
  }
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Paint "+action)
  evidence.checks.push({action,revision:after.revision,field:event.field,owners:event.owners??[event.element]})
  return after
}
async function reopen(owners){
  const journal=await lease.journal()
  await editor.close()
  await start()
  await inspect(owners)
  assert.deepEqual(await lease.journal(),journal)
}
async function setMode(owners,label){
  await tx("Choose "+label,owners,async()=>{
    await mode().click()
    await page.getByRole("option",{name:label,exact:true}).click()
  })
  assert.equal((await mode().innerText()).trim(),label)
}
async function wording(owners,id,value){
  const text=activeText(id)
  return tx("Save "+id,owners,async()=>{await text.fill(value);await text.press("Control+Enter")})
}
async function restore(owners,label,target="Each Baseline"){
  return tx("Restore "+label+" to "+target,owners,async()=>{
    const direct=button(panel(),"Reset "+label+" to "+target)
    if(await direct.count())await direct.click()
    else{
      await button(panel(),"Reset "+label).click()
      await page.getByRole("menuitem",{name:"Reset to "+target,exact:true}).click()
    }
  })
}
async function projectLanguage(label){
  await inspect([main+"/entry/0"],"Language")
  await panel().getByRole("combobox",{name:"Language",exact:true}).click()
  await tx("Set project language to "+label,[],()=>page.getByRole("option",{name:label,exact:true}).click())
}
const undo=(owners)=>tx("Undo caption edit",owners,()=>button(page,"Undo").click(),-1)
const redo=(owners)=>tx("Redo caption edit",owners,()=>button(page,"Redo").click())
async function chooseKey(owners,key){
  const combo=field("text.key").getByRole("combobox")
  await tx("Choose game text "+key,owners,async()=>{
    await combo.fill(key)
    await page.getByRole("option",{name:new RegExp(key,"i")}).first().click()
  })
  assert.equal(await combo.inputValue(),key)
}
async function dictionary(language,keys,value){
  const original=path.join(lease.folder(),"TEXT")
  const filename=(await fs.readdir(original)).find(name=>name.toLowerCase()===language+".gxt")
  const published=path.join(lease.folder(),".vice-city-studio","assets","TEXT",filename)
  const read="from pathlib import Path; import json,sys; sys.path.insert(0,'tools'); from gxt import main_strings; "+
    "words=main_strings(Path(sys.argv[1]).read_bytes(),western=False)[1]; print(json.dumps([words[k] for k in sys.argv[2:]]))"
  const words=JSON.parse(execFileSync("python",["-c",read,published,...keys],{encoding:"utf8",windowsHide:true}))
  assert.deepEqual(words,keys.map(()=>value))
  return {filename,sha256:createHash("sha256").update(await fs.readFile(published)).digest("hex")}
}

try{
  await start()
  const rows=[0,1,2].map(i=>main+"/entry/"+i)
  await inspect(rows)
  assert.equal((await mode().innerText()).trim(),"Game Text Resource")
  const stock=await lease.journal()
  assert.equal(await field("text.key").getByRole("combobox").getAttribute("placeholder"),"Mixed")
  assert.equal(await resolve(),"Mixed")
  await mode().click()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(text=>text.trim()),["Literal Text","Game Text Resource","Formatted Text"])
  await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(),stock)
  const owners=[...rows,main+"/heading"]
  const added={}
  const presets=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/element-presets.json",import.meta.url),"utf8"))
  for(const [preset,spec] of Object.entries(presets)){
    if(!["text","button","menu-text-button"].includes(preset))continue
    await tree(main).click()
    await button(page,"Add Element").click()
    const inserted=await tx("Insert "+spec.label,undefined,()=>button(page.getByRole("dialog"),spec.label).click())
    added[preset]=inserted.history.at(-1).element
    owners.push(added[preset])
  }
  const original=new Map()
  for(const owner of owners){await inspect([owner]);original.set(owner,(await mode().innerText()).trim())}
  await inspect(owners)
  assert.equal((await mode().innerText()).trim(),"Mixed")
  assert.equal(await field("text.key").count(),0)
  await setMode(owners,"Literal Text")
  const literal="Start ~ together",input=activeText("text.literal")
  const old=await designRaster(page),before=await lease.journal()
  await input.fill(literal)
  await until(async()=>await resolve()===literal && (await designRaster(page))!==old,"Preview every selected caption")
  await input.press("Escape")
  await until(async()=>await designRaster(page)===old,"Cancel caption preview")
  for(const invalid of ["é".repeat(2049),"Invalid\u0001"]){
    await input.fill(invalid);await input.press("Control+Enter")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await inspect([rows[1]])
    await inspect(owners)
    assert.equal(await input.inputValue(),invalid)
    await mode().click()
    assert.equal(await page.getByRole("option",{name:"Formatted Text",exact:true}).isDisabled(),true)
    await page.keyboard.press("Escape")
    await input.press("Escape")
  }
  assert.deepEqual(await lease.journal(),before)
  await wording(owners,"text.literal",literal)
  const english=await designRaster(page)
  const keys=[]
  for(const owner of owners){
    await inspect([owner])
    assert.equal(await resolve(),literal)
    keys.push((await field("source.authoredCaptionKey").locator("dd").innerText()).trim())
  }
  assert.equal(new Set(keys).size,owners.length)
  await reopen(owners)
  assert.equal(await resolve(),literal)
  assert.equal(await designRaster(page),english)
  record("selection-caption-wording",owners,"text.literal",{language:"american",keys,english,previewCancelled:true,invalidRejected:true,
    dictionary:await dictionary("american",keys,literal)})

  await projectLanguage("French")
  await inspect(owners)
  await setMode(owners,"Formatted Text")
  const frenchText="~b~Départ~s~",formatted=activeText("text.formatted")
  await formatted.fill("~badtoken~")
  await formatted.press("Control+Enter")
  assert.equal(await formatted.getAttribute("aria-invalid"),"true")
  await formatted.press("Escape")
  await wording(owners,"text.formatted",frenchText)
  const french=await designRaster(page)
  await restore(owners,"Formatted Text")
  await undo(owners)
  assert.equal(await formatted.inputValue(),frenchText)
  assert.equal(await designRaster(page),french)
  await redo(owners)
  await undo(owners)
  await reopen(owners)
  assert.equal(await activeText("text.formatted").inputValue(),frenchText)
  record("selection-caption-wording",owners,"text.formatted",{language:"french",value:frenchText,french,invalidRejected:true,
    dictionary:await dictionary("french",keys,frenchText)})
  await setMode(owners,"Game Text Resource")
  const references=rows.slice(0,2),referencedKey=keys[owners.indexOf(added.text)]
  await inspect(references)
  await chooseKey(references,referencedKey)
  assert.equal(await resolve(),"Départ")
  await reopen(references)
  assert.equal(await resolve(),"Départ")
  await projectLanguage("English")
  await inspect(references)
  await setMode(references,"Game Text Resource")
  assert.equal(await resolve(),literal)
  await undo(references)
  await projectLanguage("French")
  await inspect(owners)
  await chooseKey(owners,"ACCURA")
  assert.equal(await resolve(),"Précision")
  await wording(owners,"text.fallback","Texte de secours")
  await restore(owners,"Fallback Text")
  await undo(owners);await redo(owners)
  await reopen(owners)
  assert.equal(await field("text.key").getByRole("combobox").inputValue(),"ACCURA")
  await restore(owners,"Game Text Resource")
  await undo(owners);await redo(owners)
  for(const id of ["text.key","text.fallback"])record("selection-caption-resource",owners,id,{language:"french",resource:"ACCURA",
    referencedKey,referenceOwners:references,studioEnglish:literal,studioFrench:"Départ"})
  await restore(owners,"Text Mode")
  await projectLanguage("English")
  await inspect(owners)
  assert.equal(await resolve(),literal)
  await restore(owners,"Text Mode")
  await undo(owners);await redo(owners)
  await reopen(owners)
  for(const [owner,baseline] of original){await inspect([owner]);assert.equal((await mode().innerText()).trim(),baseline)}
  record("selection-caption-mode",owners,"text.mode",{options:["Literal Text","Game Text Resource","Formatted Text"],original:Object.fromEntries(original),languages:["american","french"]})

  const linked=[rows[0],added["menu-text-button"]],designName="Selected caption wording"
  await inspect([rows[0]],"")
  await tree(rows[0]).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(designName)
  const created=await tx("Create linked caption design",undefined,()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  await button(page,"Edit Shared").click()
  const shared=page.getByRole("region",{name:"Shared Design Properties"})
  await shared.getByLabel("Search Properties").fill("Content")
  const sharedWords="Shared menu wording",sharedInput=shared.locator('[data-property-id="text.literal"] textarea')
  await tx("Write shared caption wording",undefined,async()=>{await sharedInput.fill(sharedWords);await sharedInput.press("Control+Enter")})
  assert.equal(await shared.locator('[data-property-id="text.mode"]').count(),0)
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  await button(page,"Return to Properties").click()
  for(const owner of linked){
    await inspect([owner],"Shared Design")
    await panel().getByRole("combobox",{name:"Shared Design",exact:true}).fill(designName)
    await page.getByRole("option",{name:designName,exact:true}).click()
    await tx("Link selected caption", [owner],()=>button(page,"Apply Shared Design").click())
  }
  await inspect(linked)
  await setMode(linked,"Literal Text")
  await wording(linked,"text.literal","Local menu wording")
  await restore(linked,"Text","Shared")
  assert.equal(await resolve(),sharedWords)
  await undo(linked)
  assert.equal(await resolve(),"Local menu wording")
  await redo(linked)
  await restore(linked,"Text","Each Baseline")
  await reopen(linked)
  assert.notEqual(await resolve(),sharedWords)
  await restore(linked,"Text","Shared")
  await reopen(linked)
  assert.equal(await resolve(),sharedWords)
  record("selection-caption-linked",linked,"text.literal",{language:"american",design,targets:["Shared","Each Baseline"],value:sharedWords})
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.diagnostic=await editorFailure(page)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
