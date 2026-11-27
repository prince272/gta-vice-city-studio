import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const areaName=path.basename(output,".json"),linkedJourney=areaName==="linked-caption-modes"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
let lease=privateAuthoringLease(output,linkedJourney?"linked-caption-upgrade":"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,areaName+"-profile"))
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
async function create(source,name,inspectUnused=false){
  await select(source)
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  if(inspectUnused){
    assert.ok(!Object.values(created.overrides).some(local=>local["core.shared"]===design))
    const original=await raster()
    await button(page,"Edit Shared").click();await search("Content");await sharedContent()
    const input=area("text.formatted"),words="~h~Available on first use~s~"
    await input.fill(words)
    const saved=await commit("Save dormant formatted wording on an unused definition","shared-set",()=>input.press("Control+Enter"))
    assert.equal(saved.sharedDesigns[design].content["text.caption"].translations.american.values["text.formatted"],words)
    assert.deepEqual(saved.overrides,created.overrides)
    await same(original,"Unused definition edits leave the Design unchanged")
    await reset("text.formatted","Formatted Text")
    await instanceScope()
  }
  await button(page,"Return to Properties").click()
  return design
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
  await sharedContent()
}
async function sharedContent(){
  await field("text.key").getByRole("combobox").waitFor()
  assert.equal(await mode().count(),0)
  for(const id of ["text.literal","text.formatted","text.fallback"])assert.ok(await area(id).isEditable())
}
async function localMode(owner,label){
  await select(owner);await search("Content")
  if(await mode().innerText()===label)return
  const before=await lease.store()
  await mode().click()
  const result=await commit("Choose "+label+" for "+owner,"set",()=>option(label).click())
  assert.deepEqual(result.sharedDesigns,before.sharedDesigns)
  for(const peer of Object.keys({...before.overrides,...result.overrides}).filter(id=>id!==owner))
    assert.deepEqual(result.overrides[peer],before.overrides[peer])
  assert.equal(await mode().innerText(),label)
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
    await instanceScope();await select(owner);await language("French");await search("Content")
    const frenchMode=fieldId==="text.literal"?"Literal Text":"Formatted Text"
    const chosen=await mode().innerText()!==frenchMode
    if(chosen)await localMode(owner,frenchMode)
    await shared(owner)
    const french=fieldId==="text.literal"?"Rester ~ ici":"~g~Revenir~s~"
    await area(fieldId).fill(french)
    await commit("Save the active French "+label,"shared-set",()=>area(fieldId).press("Control+Enter"))
    assert.equal(await published("french",key),french)
    assert.equal(await published("american",key),value)
    // Remove the French edit from this isolated journey before moving onto its next field.
    await history("Undo","shared-set")
    await instanceScope();await select(owner)
    if(chosen)await history("Undo","set")
    await language("English");await shared(owner)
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
  const name="Caption content "+index,design=await create(owner,name,index===0)
  await link(owner,name);await shared(owner)
  const initial=await lease.store(),stock=await raster()
  const originals=initial.originals,behavior=initial.overrides[owner]["behavior.action"]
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
  await instanceScope();await localMode(owner,"Literal Text");await shared(owner)
  await wording(owner,"text.literal","Text","Local ~ sign "+index,true)
  await instanceScope();await localMode(owner,"Formatted Text");await shared(owner)
  await wording(owner,"text.formatted","Formatted Text","~r~Menu~s~~n~"+index,true)
  await instanceScope();await select(owner);await search("Content")
  await mode().click();for(const label of labels)assert.ok(await option(label).isEnabled())
  await page.keyboard.press("Escape")
  await commit("Reset the local mode to the stock GXT","reset",()=>button(field("text.mode"),"Reset Text Mode to Original").click())
  await same(stock,"Resume stock GXT")
  saved=await lease.store()
  assert.deepEqual(saved.originals,originals);assert.equal(saved.overrides[owner]["behavior.action"],behavior)
  for(const other of [heading,...rows].filter(id=>id!==owner))assert.deepEqual(saved.overrides[other],initial.overrides[other])
  evidence.checks.push({id:"property-observations",owner,field:"text.mode",scope:"instance",state:"normal",
    verified:["control","effective-value","setter","single-commit","scoped-reset","cancel","sibling-preserved","design","dependent-fields"],
    options:labels,listedOptions:labels})
}
async function language(label){
  await search("Language")
  await page.getByRole("combobox",{name:"Language",exact:true}).click()
  await commit("Switch language to "+label,"language",()=>option(label).click())
}
async function captionAt(owner,label,wording){
  await select(owner);await search("Content")
  assert.equal(await mode().innerText(),label)
  const active=label==="Literal Text"?"text.literal":label==="Formatted Text"?"text.formatted":"text.key"
  for(const id of ["text.literal","text.formatted","text.key"])assert.equal(await field(id).count(),Number(id===active))
  const value=active==="text.key"?field(active).getByRole("combobox"):area(active)
  if(wording!==undefined)assert.equal(await value.inputValue(),wording)
}

async function resetLocalMode(baseline){
  const row=field("text.mode")
  assert.equal(await row.getByRole("button",{name:"Reset Text Mode",exact:true}).count(),0)
  const reset=button(row,"Reset Text Mode to "+baseline)
  assert.notEqual(await reset.getAttribute("aria-haspopup"),"menu")
  await reset.click()
}

async function changeSharedWording(owner,fieldId,value){
  await shared(owner)
  const input=area(fieldId)
  await input.fill(value)
  return commit("Save "+fieldId+" in the definition","shared-set",()=>input.press("Control+Enter"))
}

async function rowSamples(){
  return canvas().evaluate(async(node,owners)=>{
    const frames=JSON.parse(node.dataset.buttonFrames)
    const ctx=node.getContext("2d")
    const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("")
    return Promise.all(owners.map(async owner=>{
      const {bounds,colour}=frames[owner]
      // The stock selection highlight extends into the next row's hit band.
      const left=Math.floor(bounds.x),top=Math.floor(bounds.y)
      const width=Math.ceil(bounds.x+bounds.width)-left,height=Math.ceil(bounds.y+bounds.height)-top
      const pixels=ctx.getImageData(left,top,width,height).data
      const rgba=colour.slice(1).match(/../g).map(channel=>parseInt(channel,16))
      const foreground=new Uint8Array(pixels.length)
      let painted=0
      for(let i=0;i<pixels.length;i+=4){
        if(rgba.every((value,channel)=>pixels[i+channel]===value)){
          foreground.set(rgba,i)
          painted++
        }
      }
      if(!painted)throw Error("No caption foreground in the measured bounds of "+owner)
      return {owner,bounds,colour,painted,ink:await hash(foreground),raster:await hash(pixels)}
    }))
  },rows)
}

async function sharedPaint(first,second,design){
  const owners=[first,second],face="Bowlby One Regular",hex="3BA9BBFF"
  const expectedFace="font:"+createHash("sha256").update(await fs.readFile("resources/fonts/bowlby-one/BowlbyOne-Regular.ttf")).digest("hex")+":0"
  const before=await rowSamples()
  await shared(first);await search("Font Family")
  const family=page.getByRole("combobox",{name:"Font Family",exact:true})
  const disclosure=button(page,"Font")
  if(!await family.isVisible() && await disclosure.getAttribute("aria-expanded")==="false")await disclosure.click()
  await family.fill(face)
  const changed=await commit("Share one exact bundled face across different caption modes","shared-set",()=>option(face).click())
  assert.equal(changed.sharedDesigns[design].fields["text.face"],expectedFace)
  const font=await rowSamples()
  for(const slot of [0,1])assert.notEqual(font[slot].ink,before[slot].ink)
  assert.deepEqual(font[2],before[2])
  await search("Text Colour")
  await field("text.color").getByRole("button",{name:/^(?!Reset ).*Colour$/}).click()
  const input=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  await input.fill(hex)
  const coloured=await commit("Share text colour across different caption modes","shared-set",()=>input.press("Enter"))
  if(await input.isVisible())await input.press("Escape")
  assert.deepEqual(coloured.sharedDesigns[design].fields["text.color"],[59,169,187,255])
  const painted=await rowSamples()
  for(const [index,id] of owners.entries()){
    assert.equal(painted[index].colour,"#"+hex.toLowerCase())
    assert.notEqual(painted[index].ink,font[index].ink)
    for(const prop of ["text.face","text.color"])assert.equal(coloured.overrides[id][prop],undefined)
  }
  assert.deepEqual(painted[2],font[2])
  await instanceScope()
  evidence.checks.push({id:"linked-caption-paint",owners,design,face:expectedFace,colour:hex,before,font,painted})
}

async function linkedTranslations(){
  const [first,second]=rows
  const legacyBytes=await fs.readFile(path.join(directory,"linked-caption-before-connect.json"))
  const legacy=JSON.parse(legacyBytes),digest=createHash("sha256").update(legacyBytes).digest("hex")
  const archive=path.join(lease.folder(),".vice-city-studio","installation.json.pre-local-caption-mode-"+digest+".json")
  assert.deepEqual(await fs.readFile(archive),legacyBytes)
  const migrated=await lease.store(),[design]=Object.keys(legacy.sharedDesigns)
  assert.equal(legacy.schema,1);assert.equal(migrated.schema,2)
  assert.equal(migrated.revision,legacy.revision);assert.equal(migrated.cursor,legacy.cursor)
  assert.equal(migrated.history.length,legacy.history.length)
  const keys=[first,second].map(id=>legacy.overrides[id]["text.sharedCaptionKey"])
  assert.notEqual(keys[0],keys[1])
  for(const [slot,id] of [first,second].entries()){
    assert.equal(migrated.overrides[id]["core.shared"],design)
    assert.equal(migrated.overrides[id]["text.sharedCaptionKey"],keys[slot])
    await captionAt(id,"Literal Text","Ticket counter")
    assert.equal(await published("american",keys[slot]),"Ticket counter")
    assert.equal(await published("french",keys[slot]),"~g~Billetterie~s~")
  }
  const active=migrated.sharedDesigns[design]
  for(const values of [active.fields,active.content,active.baseline,active.baselineContent]){
    for(const fieldId of ["text.mode","text.languageModes"])assert.equal(values?.[fieldId],undefined)
  }
  const literal="Ticket counter",formatted="Quay ~s~gate",frenchLiteral="Deux guichets",frenchFormatted="~g~Billetterie~s~"
  const original=await raster()
  await changeSharedWording(first,"text.formatted",formatted)
  await same(original,"The dormant English formatted words leave both literal captions intact")
  for(const key of keys)assert.equal(await published("american",key),literal)
  await instanceScope()
  const bothLiteral=await lease.store(),before=await rowSamples()
  await localMode(first,"Formatted Text")
  await captionAt(first,"Formatted Text",formatted);await captionAt(second,"Literal Text",literal)
  const chosen=await lease.store(),selected=await rowSamples()
  assert.notEqual(selected[0].ink,before[0].ink);assert.deepEqual(selected.slice(1),before.slice(1))
  assert.equal(await published("american",keys[0]),formatted);assert.equal(await published("american",keys[1]),literal)
  const undone=await history("Undo","set")
  assert.deepEqual(undone.overrides,bothLiteral.overrides);await same(original,"Undo the single local mode edit")
  await captionAt(first,"Literal Text",literal)
  const redone=await history("Redo","set")
  assert.deepEqual(redone.overrides,chosen.overrides);assert.deepEqual(await rowSamples(),selected)
  await sharedPaint(first,second,design)
  const englishLiteral="Harbour tickets"
  const beforeWords=await rowSamples()
  await changeSharedWording(first,"text.literal",englishLiteral)
  const wording=await rowSamples()
  assert.deepEqual(wording[0],beforeWords[0]);assert.notEqual(wording[1].ink,beforeWords[1].ink)
  assert.deepEqual(wording[2],beforeWords[2])
  assert.equal(await published("american",keys[0]),formatted);assert.equal(await published("american",keys[1]),englishLiteral)
  await instanceScope();await select(first);await language("French")
  for(const owner of [first,second])await captionAt(owner,"Formatted Text",frenchFormatted)
  const frenchPaint=await raster()
  await changeSharedWording(second,"text.literal",frenchLiteral);await same(frenchPaint,"Save dormant French literal wording")
  await instanceScope();await localMode(first,"Literal Text")
  await captionAt(first,"Literal Text",frenchLiteral);await captionAt(second,"Formatted Text",frenchFormatted)
  assert.equal(await published("french",keys[0]),frenchLiteral);assert.equal(await published("french",keys[1]),frenchFormatted)
  await select(first);await search("Content")
  const text=area("text.literal")
  await text.fill("Billets réservés")
  const override=await commit("Override only the French literal words","set",()=>text.press("Control+Enter"))
  assert.equal(await published("french",keys[0]),"Billets réservés")
  assert.equal(await published("french",keys[1]),frenchFormatted)
  await button(field("text.literal"),"Reset Text").click()
  const resumed=await commit("Read the shared French literal wording","reset",
    ()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(await text.inputValue(),frenchLiteral);assert.deepEqual(resumed.sharedDesigns,override.sharedDesigns)
  const frenchBytes=await lease.journal(),mixed=await raster()
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),frenchBytes);await same(mixed,"Reconnect two distinct French content modes")
  await captionAt(second,"Formatted Text",frenchFormatted);await captionAt(first,"Literal Text",frenchLiteral)
  const restored=await commit("Restore original French interpretation","reset",()=>resetLocalMode("Original"))
  assert.deepEqual(restored.sharedDesigns,resumed.sharedDesigns)
  assert.deepEqual(restored.overrides[second],resumed.overrides[second])
  await captionAt(first,"Game Text Resource");await captionAt(second,"Formatted Text",frenchFormatted)
  const restoredPaint=await raster()
  const back=await history("Undo","reset");assert.deepEqual(back.overrides,resumed.overrides)
  await captionAt(first,"Literal Text",frenchLiteral);await same(mixed,"Undo source mode Reset")
  await history("Redo","reset");await same(restoredPaint,"Redo source mode Reset")
  await language("English")
  await captionAt(first,"Formatted Text",formatted);await captionAt(second,"Literal Text",englishLiteral)
  assert.equal(await published("american",keys[0]),formatted);assert.equal(await published("american",keys[1]),englishLiteral)
  await button(page,"Add Element").click()
  const picker=page.getByRole("dialog",{name:"Add Element"})
  await picker.getByLabel("Search Element Types").fill("Menu Text Button")
  const inserted=await commit("Insert a caption with a creation baseline","insert",()=>picker.getByRole("option",{name:"Menu Text Button",exact:true}).click())
  const created=inserted.history.at(-1).element
  await link(created,active.name)
  await captionAt(created,"Literal Text")
  await localMode(created,"Formatted Text")
  const creation=await commit("Restore linked button's creation interpretation","reset",()=>resetLocalMode("Creation Defaults"))
  await captionAt(created,"Literal Text")
  for(const id of [first,second])assert.deepEqual(creation.overrides[id],inserted.overrides[id])
  assert.deepEqual(creation.sharedDesigns,inserted.sharedDesigns)
  for(const owner of [first,second,created])
    evidence.checks.push({id:"property-observations",owner,field:"text.mode",state:"normal",scope:"instance",
      verified:owner===first?["control","effective-value","setter","single-commit","sibling-preserved","scoped-reset","undo-redo",
        "design","publication","language","reopen","dependent-fields"]:owner===second?["control","effective-value","language","reopen"]:
        ["control","effective-value","setter","single-commit","sibling-preserved","scoped-reset"]})
  evidence.checks.push({id:"linked-caption-local-mode",design,keys,legacySha256:digest,archived:true,
    migratedRevision:migrated.revision,chosenRevision:chosen.revision,reconnectedRevision:resumed.revision,created,
    English:[formatted,englishLiteral],French:[frenchLiteral,frenchFormatted]})
}

async function constrainedModeReset(){
  const owner=rows[0],inset=222,words="~g~Une destination personnalisée pour ce menu~s~"
  await select(owner);await language("French")
  const measure=()=>canvas().evaluate((node,id)=>JSON.parse(node.dataset.buttonFrames)[id].bounds.width*480/node.height,owner)
  const stockWidth=await measure(),original=await raster()
  assert.ok(stockWidth<inset)
  await create(owner,"French ticket");await link(owner,"French ticket")
  await localMode(owner,"Formatted Text");await search("Content")
  await area("text.formatted").fill(words)
  await commit("Write the longer local French caption","set",()=>area("text.formatted").press("Control+Enter"))
  const localWidth=await measure(),localPaint=await raster()
  assert.ok(localWidth>inset)
  await search("Hit");await page.getByRole("combobox",{name:"Hit Area",exact:true}).click()
  await commit("Choose caption hit insets","set",()=>option("Insets").click())
  const controls=button(page,"Hit Insets")
  if(await controls.getAttribute("aria-expanded")!=="true")await controls.click()
  const left=field("input.insetLeft").locator('[data-slot="number-field-input"]')
  await left.fill(String(inset));await commit("Set the 222 px French hit inset","set",()=>left.press("Enter"))
  await search("Content")
  const prior=await lease.journal(),restore=button(field("text.mode"),"Reset Text Mode to Original")
  await restore.click()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await lease.journal(),prior)
  await captionAt(owner,"Formatted Text",words);await same(localPaint,"Rejected reset retains the measured French words")
  assert.equal(await measure(),localWidth)
  await search("Hit")
  if(await controls.getAttribute("aria-expanded")!=="true")await controls.click()
  await left.fill("1");await commit("Reduce the inset to fit the original French caption","set",()=>left.press("Enter"))
  await search("Content");await commit("Recover and use the stock French caption","reset",()=>restore.click())
  await captionAt(owner,"Game Text Resource");await same(original,"Repaired inset permits the stock caption")
  assert.equal(await measure(),stockWidth)
  await history("Undo","reset");await captionAt(owner,"Formatted Text",words);await same(localPaint,"Undo French source Reset")
  await history("Redo","reset");await captionAt(owner,"Game Text Resource");await same(original,"Redo French source Reset")
  await language("English")
  evidence.checks.push({id:"property-observations",owner,field:"text.mode",state:"normal",scope:"instance",
    verified:["invalid-recovery","scoped-reset","single-commit","undo-redo","design"],inset,stockWidth,localWidth})
}
async function buttonFrame(owner){
  return canvas().evaluate((node,id)=>{
    const {bounds,hit}=JSON.parse(node.dataset.buttonFrames)[id]
    return {width:bounds.width*480/node.height,hitWidth:hit.right-hit.left}
  },owner)
}
async function leftInset(value){
  await search("Hit")
  const mode=page.getByRole("combobox",{name:"Hit Area",exact:true})
  if(await mode.innerText()!=="Insets"){
    await mode.click()
    await commit("Use inset hit bounds","set",()=>option("Insets").click())
  }
  const disclose=button(page,"Hit Insets")
  if(await disclose.getAttribute("aria-expanded")!=="true")await disclose.click()
  const left=field("input.insetLeft").locator('[data-slot="number-field-input"]')
  await left.fill(String(value))
  return commit("Set the left hit inset to "+value+" px","set",()=>left.press("Enter"))
}
async function setLocalWords(id,words){
  await search("Content")
  const input=area(id)
  await input.fill(words)
  return commit("Save local "+id,"set",()=>input.press("Control+Enter"))
}
async function constrainedLiteralReset(){
  const owner=rows[0],name="French ticket wording",inset=222
  const english="~b~A separate caption for the English menu~s~"
  const local="Une destination personnalisée pour ce menu et chaque personne"
  const inherited="Reprendre le voyage avec les options choisies"
  const design=await create(owner,name)
  await link(owner,name)
  await localMode(owner,"Formatted Text")
  await setLocalWords("text.formatted",english)
  await language("French")
  await localMode(owner,"Game Text Resource")
  const stockWidth=(await buttonFrame(owner)).width
  assert.ok(stockWidth<inset)
  await changeSharedWording(owner,"text.literal",inherited)
  await instanceScope()
  await localMode(owner,"Literal Text")
  await leftInset(inset)
  const sharedFrame=await buttonFrame(owner),sharedPaint=await raster(),before=await lease.store()
  assert.ok(sharedFrame.width>inset && sharedFrame.hitWidth>0)
  const edited=await setLocalWords("text.literal",local)
  const localFrame=await buttonFrame(owner),localPaint=await raster()
  assert.ok(localFrame.width>sharedFrame.width)
  assert.notEqual(localPaint,sharedPaint)
  const key=edited.overrides[owner]["text.caption"].key
  async function expectWords(words,frame,paint){
    await captionAt(owner,"Literal Text",words)
    assert.deepEqual(await buttonFrame(owner),frame)
    assert.equal(await published("american",key),english)
    assert.equal(await published("french",key),words)
    await same(paint,"Render the measured French literal")
  }
  await expectWords(local,localFrame,localPaint)
  const guardedInset=380
  assert.ok(localFrame.width>guardedInset && sharedFrame.width<guardedInset)
  await leftInset(guardedInset)
  const guardedFrame=await buttonFrame(owner),guardedBytes=await lease.journal()
  await search("Content");await button(field("text.literal"),"Reset Text").click()
  evidence.step="Reject the shared French literal at the 380 px inset"
  await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await lease.journal(),guardedBytes)
  await expectWords(local,guardedFrame,localPaint)
  const tightInset=300
  await leftInset(tightInset)
  const localAtTightInset=await buttonFrame(owner)
  await search("Content");await button(field("text.literal"),"Reset Text").click()
  await commit("Allow the shared French literal at the 300 px inset","reset",
    ()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  const sharedAtTightInset=await buttonFrame(owner)
  assert.equal(sharedAtTightInset.width,sharedFrame.width)
  assert.ok(Math.abs(sharedAtTightInset.hitWidth-(sharedFrame.width-tightInset))<0.0001)
  await expectWords(inherited,sharedAtTightInset,sharedPaint)
  await history("Undo","reset");await expectWords(local,localAtTightInset,localPaint)
  await leftInset(inset)
  await search("Content");await button(field("text.literal"),"Reset Text").click()
  const restored=await commit("Reset the French literal at the 222 px inset","reset",
    ()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.deepEqual(restored.sharedDesigns,edited.sharedDesigns)
  assert.deepEqual(restored.overrides,before.overrides)
  await expectWords(inherited,sharedFrame,sharedPaint)
  assert.deepEqual((await history("Undo","reset")).overrides,edited.overrides)
  await expectWords(local,localFrame,localPaint)
  const redo=await history("Redo","reset")
  const bytes=await lease.journal()
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),bytes)
  await expectWords(inherited,sharedFrame,sharedPaint)
  evidence.checks.push({id:"property-observations",owner,field:"text.literal",state:"normal",scope:"instance",
    verified:["scoped-reset","invalid-recovery","single-commit","undo-redo","reopen","design","sibling-preserved","publication","language"],
    key,design,inset,guardedInset,tightInset,stockWidth,sharedFrame,sharedAtTightInset,localFrame,sharedPaint,localPaint,revision:redo.revision})
}
async function constrainedFallbackReset(){
  const name="Fallback width",wide="Une destination personnalisée pour ce menu et chaque personne",inset=157
  const english="~b~Independent English button wording~s~"
  await select(main);await button(page,"Add Element").click()
  const inserted=await commit("Insert a French Button","insert",()=>elementOption(page,"Button").click())
  const owner=inserted.history.at(-1).element
  await select(owner)
  async function sizing(label){
    await search("Sizing");await field("layout.sizing").getByRole("combobox").click()
    await commit("Use "+label+" sizing on the fallback Button","set",()=>option(label).click())
  }
  await sizing("Fixed")
  await localMode(owner,"Game Text Resource")
  const design=await create(owner,name)
  await link(owner,name)
  await changeSharedWording(owner,"text.fallback","A")
  await instanceScope();await select(owner)
  await setLocalWords("text.fallback",wide)
  await language("English")
  await localMode(owner,"Formatted Text")
  const authored=await setLocalWords("text.formatted",english)
  const key=authored.overrides[owner]["text.caption"].key
  assert.equal(await published("american",key),english)
  const frenchSeed=await published("french",key)
  await language("French");await captionAt(owner,"Game Text Resource")
  assert.equal(await area("text.fallback").inputValue(),wide)
  await sizing("Content")
  const before=await leftInset(inset)
  const wideFrame=await buttonFrame(owner),widePaint=await raster(),journal=await lease.journal()
  assert.ok(wideFrame.width>inset && wideFrame.hitWidth>0)
  async function resetMenu(){
    await search("Content");await button(field("text.fallback"),"Reset Fallback Text").click()
  }
  const inherit=()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
  evidence.step="Reject a one-glyph shared fallback at the 157 px inset"
  await resetMenu();await inherit()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await lease.journal(),journal)
  await captionAt(owner,"Game Text Resource");assert.equal(await area("text.fallback").inputValue(),wide)
  assert.deepEqual(await buttonFrame(owner),wideFrame)
  assert.equal(await published("american",key),english)
  assert.equal(await published("french",key),frenchSeed)
  await same(widePaint,"Rejected fallback Reset preserves Design")
  const reduced=await leftInset(0),beforeReset=await raster()
  await resetMenu()
  const restored=await commit("Reset the Button fallback to Shared after reducing the inset","reset",inherit)
  assert.equal(restored.overrides[owner]["text.fallback"],undefined)
  assert.deepEqual(restored.sharedDesigns,before.sharedDesigns)
  for(const peer of [heading,...rows])assert.deepEqual(restored.overrides[peer],before.overrides[peer])
  await captionAt(owner,"Game Text Resource");assert.equal(await area("text.fallback").inputValue(),"A")
  const narrowFrame=await buttonFrame(owner),narrowPaint=await raster()
  assert.ok(narrowFrame.width>0 && narrowFrame.width<inset && narrowFrame.hitWidth>0)
  assert.notEqual(narrowPaint,widePaint)
  const undo=await history("Undo","reset");assert.deepEqual(undo.overrides,reduced.overrides)
  assert.equal(await area("text.fallback").inputValue(),wide);await same(beforeReset,"Undo fallback Reset")
  const redo=await history("Redo","reset"),bytes=await lease.journal()
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),bytes)
  await captionAt(owner,"Game Text Resource");assert.equal(await area("text.fallback").inputValue(),"A")
  assert.deepEqual(await buttonFrame(owner),narrowFrame);await same(narrowPaint,"Reconnect to the shared fallback")
  assert.equal(await published("american",key),english);assert.equal(await published("french",key),frenchSeed)
  evidence.checks.push({id:"property-observations",owner,field:"text.fallback",state:"normal",scope:"instance",
    verified:["scoped-reset","invalid-recovery","single-commit","undo-redo","reopen","design","language","sibling-preserved"],
    key,design,inset,wideFrame,narrowFrame,widePaint,narrowPaint,revision:redo.revision})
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
  evidence.step=linkedJourney?"Connect the saved schema-1 ticket lettering project":"Connect the stopped stock caption project"
  await open()
  if(linkedJourney){
    await linkedTranslations()
    await editor.close();await lease.close()
    lease=privateAuthoringLease(output,"main-menu-placement")
    await open();await same(stockMainMenuRaster,"Original raster before the constrained French source Reset")
    await constrainedModeReset()
  }else{
    await same(stockMainMenuRaster,"Verified original raster");evidence.stockRaster=stockMainMenuRaster
    await constrainedLiteralReset()
    await constrainedFallbackReset()
    await editor.close();await lease.close()
    lease=privateAuthoringLease(output,"main-menu-placement")
    await open();await same(stockMainMenuRaster,"Verified stock project for the four original captions")
    for(const [index,owner] of [heading,...rows].entries())await stockCaption(owner,index)
    await missingResources()
  }
  await editor.close()
  assert.equal(evidence.gameplaySessionsStarted,0)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,areaName+"-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
