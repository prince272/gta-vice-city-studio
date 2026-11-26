import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
let lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"shared-caption-content-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await search("")}
async function commit(action,command,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const received=await lease.store()
    assert.ok(received.revision<=before.revision+1,action)
    return received.revision===before.revision+1 && received
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+action)
  evidence.checks.push({action,revision:after.revision,command})
  return after
}
async function instanceScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function create(source,name){
  await select(source)
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  await button(page,"Return to Properties").click()
  return created.history.at(-1).element
}
async function link(id,name){
  await select(id)
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link "+id,"shared-apply",()=>button(page,"Apply Shared Design").click())
}
const option=name=>page.getByRole("option",{name,exact:true})
const mode=()=>field("text.mode").getByRole("combobox")
const area=id=>field(id).locator("textarea")
const raster=()=>designRaster(page)
const same=(hash,label)=>until(async()=>await raster()===hash,label)
async function shared(owner){
  await select(owner);await button(page,"Edit Shared").click();await search("Content")
  evidence.step="Find shared Text Mode for "+owner
  await until(async()=>await mode().count()===1,evidence.step)
}
async function policy(label){
  await mode().click()
  return commit("Choose "+label,"shared-set",()=>option(label).click())
}
async function reset(fieldId,label){
  return commit("Reset shared "+label,"shared-reset",()=>button(field(fieldId),"Reset "+label+" to Creation Defaults").click())
}
async function history(direction,command){
  return commit(direction+" "+command,command,()=>button(page,direction).click(),direction==="Undo"?-1:1)
}
function observed(owner,fieldId,verified,extra={}){
  evidence.checks.push({id:"property-observations",owner,field:fieldId,scope:"shared-definition",state:"normal",verified,...extra})
}
async function wording(owner,fieldId,label,value,visible){
  const input=area(fieldId),raw=await lease.journal(),before=await raster()
  const originals=(await lease.store()).overrides
  const invalid=fieldId==="text.formatted"?"~unknown~":"é".repeat(2049)
  await input.fill(invalid);await input.press("Control+Enter")
  assert.equal(await input.getAttribute("aria-invalid"),"true");assert.deepEqual(await lease.journal(),raw)
  await input.press("Escape");await same(before,"Reject invalid wording")
  await input.fill(value)
  const draft=visible?await until(async()=>{const px=await raster();return px!==before && px},"Preview "+label):before
  assert.deepEqual(await lease.journal(),raw);await input.press("Escape");await same(before,"Cancel "+label)
  await input.fill(value)
  const saved=await commit("Save shared "+label,"shared-set",()=>input.press("Control+Enter"));await same(draft,"Match saved preview")
  const translated=fieldId==="text.literal" || fieldId==="text.formatted"
  if(translated){
    const key=saved.overrides[owner]["text.sharedCaptionKey"]??saved.overrides[owner]["text.caption"].key
    assert.equal(await published("american",key),value)
  }
  for(const peer of [heading,...rows].filter(id=>id!==owner))assert.deepEqual(saved.overrides[peer],originals[peer])
  const bytes=await lease.journal()
  await editor.close();await open();await shared(owner);await same(draft,"Reconnect "+label)
  assert.equal(await area(fieldId).inputValue(),value);assert.deepEqual(await lease.journal(),bytes)
  if(translated){
    const key=saved.overrides[owner]["text.sharedCaptionKey"]??saved.overrides[owner]["text.caption"].key
    await instanceScope();await select(owner);await language("French");await shared(owner)
    const french=fieldId==="text.literal"?"Rester ~ ici":"~g~Revenir~s~"
    await area(fieldId).fill(french)
    await commit("Save the active French "+label,"shared-set",()=>area(fieldId).press("Control+Enter"))
    assert.equal(await published("french",key),french)
    assert.equal(await published("american",key),value)
    // Remove the French edit from this isolated journey before moving onto its next field.
    await history("Undo","shared-set")
    await instanceScope();await select(owner);await language("English");await shared(owner)
    assert.equal(await area(fieldId).inputValue(),value);await same(draft,"Return to unchanged English ink")
  }
  await reset(fieldId,label);await same(before,"Reset "+label)
  await history("Undo","shared-reset");await same(draft,"Undo "+label)
  await history("Redo","shared-reset");await same(before,"Redo "+label)
  observed(owner,fieldId,["control","effective-value","setter","preview","cancel","invalid-recovery","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved",...(translated?["publication","language"]:[]),...(visible?["design"]:[])])
}
async function published(language,key){
  const dir=path.join(lease.folder(),".vice-city-studio","assets","TEXT")
  const file=(await fs.readdir(dir)).find(name=>name.toLowerCase()===language+".gxt")
  assert.ok(file)
  const bytes=await fs.readFile(path.join(dir,file))
  assert.equal(bytes.toString("ascii",8,12),"MAIN")
  const header=bytes.readUInt32LE(16)
  assert.equal(bytes.toString("ascii",header,header+4),"TKEY")
  const end=header+8+bytes.readUInt32LE(header+4)
  assert.equal(bytes.toString("ascii",end,end+4),"TDAT")
  for(let at=header+8;at<end;at+=12){
    if(bytes.toString("ascii",at+4,at+12).replace(/\0+$/u,"")!==key)continue
    const start=end+8+bytes.readUInt32LE(at)
    let stop=start
    while(stop+1<bytes.length && bytes.readUInt16LE(stop)!==0)stop+=2
    assert.ok(stop+1<bytes.length)
    return bytes.toString("utf16le",start,stop)
  }
  assert.fail("Caption key missing from authored "+language+" GXT")
}
const labels=["Literal Text","Game Text Resource","Formatted Text"]
async function stockCaption(owner,index){
  const name="Caption content "+index,design=await create(owner,name)
  await link(owner,name);await shared(owner)
  const initial=await lease.store(),bytes=await lease.journal(),stock=await raster()
  const originals=initial.originals,behavior=initial.overrides[owner]["behavior.action"]
  await mode().click();for(const label of labels)assert.ok(await option(label).isEnabled())
  await page.keyboard.press("Escape");assert.deepEqual(await lease.journal(),bytes)
  const key=owner===rows[0]?"FET_OPT":"FEP_STG"
  const resource=()=>field("text.key").getByRole("combobox")
  await resource().fill(key)
  const choice=page.getByRole("option").filter({hasText:key}).first()
  await choice.waitFor()
  let saved=await commit("Select shared resource","shared-set",()=>choice.click())
  assert.equal(saved.sharedDesigns[design].fields["text.key"],key)
  const changed=await until(async()=>{const result=await raster();return result!==stock && result},"Resource repaints")
  const resourceBytes=await lease.journal()
  await editor.close();await open();await shared(owner)
  assert.deepEqual(await lease.journal(),resourceBytes);await same(changed,"Reconnect resource")
  await reset("text.key","Game Text Resource");await same(stock,"Restore original resource")
  await history("Undo","shared-reset");await same(changed,"Undo resource reset")
  await history("Redo","shared-reset");await same(stock,"Redo resource reset")
  observed(owner,"text.key",["control","effective-value","setter","single-commit","scoped-reset","undo-redo","reopen","design"])
  await wording(owner,"text.fallback","Fallback Text","Missing "+index,false)
  await policy("Literal Text")
  await wording(owner,"text.literal","Text","Local ~ sign "+index,true)
  await policy("Formatted Text")
  await wording(owner,"text.formatted","Formatted Text","~r~Menu~s~~n~"+index,true)
  await policy("Game Text Resource");await same(stock,"Resume stock GXT")
  await reset("text.mode","Text Mode");await history("Undo","shared-reset");await history("Redo","shared-reset")
  saved=await lease.store()
  assert.deepEqual(saved.originals,originals);assert.equal(saved.overrides[owner]["behavior.action"],behavior)
  for(const other of [heading,...rows].filter(id=>id!==owner))assert.deepEqual(saved.overrides[other],initial.overrides[other])
  observed(owner,"text.mode",["control","effective-value","setter","single-commit","scoped-reset","undo-redo","reopen","cancel","sibling-preserved","design","dependent-fields"],{options:labels,listedOptions:labels})
  await instanceScope()
  return {name,design}
}
async function language(label){
  await search("Language")
  await page.getByRole("combobox",{name:"Language",exact:true}).click()
  await commit("Switch language to "+label,"language",()=>option(label).click())
}
async function constrainedModeReset(){
  const owner=rows[0],name="French Start Game",inset=222
  const sharedFrench="Reprendre le voyage avec les options choisies"
  const localFrench="~g~Une destination personnalisée pour ce menu~s~"
  const localEnglish="~b~A separate caption for the English menu~s~"
  const frame=()=>canvas().evaluate((node,id)=>{
    const {bounds,hit}=JSON.parse(node.dataset.buttonFrames)[id]
    return {width:bounds.width*480/node.height,hitWidth:hit?.right-hit?.left}
  },owner)
  async function writeFormatted(locale,value){
    await search("Content");await mode().click()
    await commit("Choose Formatted Text in "+locale,"set",()=>option("Formatted Text").click())
    await area("text.formatted").fill(value)
    await commit("Save "+locale+" instance wording","set",()=>area("text.formatted").press("Control+Enter"))
  }
  await select(owner);await language("French")
  const stockWidth=(await frame()).width
  assert.ok(stockWidth<inset,"The stock French caption must be narrower than the inset")
  const design=await create(owner,name)
  await link(owner,name);await shared(owner);await policy("Literal Text")
  await area("text.literal").fill(sharedFrench)
  await commit("Save shared French wording","shared-set",()=>area("text.literal").press("Control+Enter"))
  await instanceScope();await select(owner);await language("English")
  await writeFormatted("English",localEnglish)
  await language("French");await search("Content")
  assert.equal(await area("text.literal").inputValue(),sharedFrench)
  const sharedWidth=(await frame()).width,sharedRaster=await raster()
  assert.ok(sharedWidth>inset,"The inherited French caption must accommodate the inset")
  await writeFormatted("French",localFrench)
  const key=await field("source.authoredCaptionKey").locator("dd").innerText()
  await search("Hit")
  await page.getByRole("combobox",{name:"Hit Area",exact:true}).click()
  await commit("Choose inset hit bounds for Start Game","set",()=>option("Insets").click())
  const disclosure=button(page,"Hit Insets")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  const left=field("input.insetLeft").locator('[data-slot="number-field-input"]')
  await left.fill(String(inset))
  const local=await commit("Set the French caption hit inset","set",()=>left.press("Enter"))
  const localWidth=(await frame()).width,localRaster=await raster()
  assert.ok(localWidth>inset)
  assert.notEqual(localRaster,sharedRaster)
  await search("Content")
  async function expectCaption(label,wording,width,hash){
    await until(async()=>await mode().innerText()===label,label+" after Reset or history")
    assert.equal(await area(label==="Literal Text"?"text.literal":"text.formatted").inputValue(),wording)
    assert.equal(await published("french",key),wording)
    assert.equal(await published("american",key),localEnglish)
    await same(hash,"Restore "+label+" pixels")
    const actual=await frame()
    assert.equal(actual.width,width)
    assert.ok(Math.abs(actual.hitWidth-(width-inset))<0.01,"Keep the authored inset on the measured row")
  }
  await expectCaption("Formatted Text",localFrench,localWidth,localRaster)
  const beforeReset=await lease.journal()
  evidence.step="Reject the narrower original French caption at the authored inset"
  await button(field("text.mode"),"Reset Text Mode").click()
  await page.getByRole("menuitem",{name:"Reset to Original",exact:true}).click()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await lease.journal(),beforeReset)
  await expectCaption("Formatted Text",localFrench,localWidth,localRaster)
  await button(field("text.mode"),"Reset Text Mode").click()
  const restored=await commit("Reset French Text Mode directly to Shared with a 222 px inset","reset",
    ()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(restored.overrides[owner]["core.shared"],design)
  assert.equal(restored.overrides[owner]["text.mode"],"formatted")
  assert.equal(restored.overrides[owner]["input.insetLeft"],inset)
  assert.deepEqual(restored.sharedDesigns,local.sharedDesigns)
  for(const peer of [heading,...rows.slice(1)])assert.deepEqual(restored.overrides[peer],local.overrides[peer])
  await expectCaption("Literal Text",sharedFrench,sharedWidth,sharedRaster)
  const undone=await history("Undo","reset")
  assert.deepEqual(undone.overrides,local.overrides)
  await expectCaption("Formatted Text",localFrench,localWidth,localRaster)
  const redone=await history("Redo","reset")
  assert.deepEqual(redone.overrides,restored.overrides)
  await expectCaption("Literal Text",sharedFrench,sharedWidth,sharedRaster)
  const saved=await lease.journal()
  await editor.close();await open();await select(owner);await search("Content")
  assert.deepEqual(await lease.journal(),saved)
  await expectCaption("Literal Text",sharedFrench,sharedWidth,sharedRaster)
  evidence.checks.push({id:"property-observations",field:"text.mode",owner,state:"normal",scope:"instance",
    verified:["scoped-reset","invalid-recovery","single-commit","undo-redo","reopen","design","sibling-preserved","publication","language"],
    key,design,inset,stockWidth,localWidth,sharedWidth,localRaster,sharedRaster,revision:redone.revision})
}
async function linkedTranslations(name,design){
  await link(rows[1],name);await shared(rows[0]);await policy("Literal Text")
  await area("text.literal").fill("Shared English")
  await commit("Author linked English","shared-set",()=>area("text.literal").press("Control+Enter"))
  await instanceScope();await select(rows[0]);await language("French");await shared(rows[0])
  await area("text.literal").fill("Ouvrir")
  await commit("Author linked French","shared-set",()=>area("text.literal").press("Control+Enter"))
  await instanceScope();await select(rows[1]);await search("Content")
  assert.equal(await area("text.literal").inputValue(),"Ouvrir")
  await area("text.literal").fill("Continuer")
  await commit("Override one translation","set",()=>area("text.literal").press("Control+Enter"))
  await select(rows[0]);await search("Content");assert.equal(await area("text.literal").inputValue(),"Ouvrir")
  const firstKey=await field("source.authoredCaptionKey").locator("dd").innerText()
  await select(rows[1]);await search("Content")
  const secondKey=await field("source.authoredCaptionKey").locator("dd").innerText()
  assert.notEqual(firstKey,secondKey)
  assert.equal(await published("french",firstKey),"Ouvrir");assert.equal(await published("french",secondKey),"Continuer")
  for(const key of [firstKey,secondKey])assert.equal(await published("american",key),"Shared English")
  await button(field("text.literal"),"Reset Text").click()
  await commit("Resume shared French","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(await area("text.literal").inputValue(),"Ouvrir")
  await mode().click()
  await commit("Set one French Text Mode","set",()=>option("Formatted Text").click())
  const modeReset=button(field("text.mode"),"Reset Text Mode")
  const baseline=page.getByRole("menuitem",{name:"Reset to Original",exact:true})
  const inherited=page.getByRole("menuitem",{name:"Reset to Shared",exact:true})
  await modeReset.click()
  await commit("Restore original French Text Mode","reset",()=>baseline.click())
  await until(async()=>await mode().innerText()==="Game Text Resource","French original Text Mode")
  await modeReset.click()
  assert.ok(await baseline.isDisabled())
  await commit("Resume shared French Text Mode","reset",()=>inherited.click())
  await until(async()=>await mode().innerText()==="Literal Text","French shared Text Mode")
  await modeReset.click()
  assert.ok(await inherited.isDisabled())
  assert.ok(await baseline.isEnabled())
  await page.keyboard.press("Escape")
  assert.equal(await published("french",secondKey),"Ouvrir")
  await language("English");await search("Content")
  assert.equal(await area("text.literal").inputValue(),"Shared English")
  const state=await lease.store();assert.equal(state.overrides[rows[1]]["core.shared"],design)
  const key=await field("source.authoredCaptionKey").locator("dd").innerText()
  assert.equal(secondKey,key)
}
async function missingResources(){
  await editor.close();await lease.close()
  lease=privateAuthoringLease(output,"unavailable-caption")
  await open()
  for(const [index,owner] of [heading,...rows].entries()){
    const name="Unavailable resource "+index
    await create(owner,name);await link(owner,name);await search("Content")
    const original=await area("text.fallback").inputValue()
    assert.ok(original.includes("unavailable"))
    await button(field("text.fallback"),"Reset Fallback Text").click()
    await commit("Inherit recorded fallback","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
    await shared(owner)
    assert.equal(await area("text.fallback").inputValue(),original)
    await wording(owner,"text.fallback","Fallback Text","Readable recovery "+index,true)
    await instanceScope()
  }
}
try{
  await open()
  const stock=stockMainMenuRaster
  await same(stock,"Verified original raster");evidence.stockRaster=stock
  await constrainedModeReset()
  await editor.close();await lease.close()
  lease=privateAuthoringLease(output,"main-menu-placement")
  await open();await same(stock,"Stock raster on the next isolated installation")
  const designs=[]
  for(const [index,owner] of [heading,...rows].entries())designs.push(await stockCaption(owner,index))
  await linkedTranslations(designs[1].name,designs[1].design)
  await missingResources()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"shared-caption-content-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
