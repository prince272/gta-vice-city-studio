import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import fontLibrary from "../../src/studio/main/font-library.cjs"
import {button,elementOption,chooseZoom,connect,designRaster,editorFailure,journal as parentJournal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output), area=path.basename(output,".json")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const focusedMetrics=process.argv.includes("--selection-typography")
const layoutJourney=area==="shared-caption-layout"
const inspectorJourney=area==="inspector-visual-pickers"
const fontHitJourney=area==="shared-caption-font-hit"
const exactFaceJourney=area==="shared-caption-font-variants"
const effectsJourney=area==="shared-caption-effects", headingJourney=area==="shared-heading-passes"
const focusedShared=effectsJourney || headingJourney || layoutJourney || fontHitJourney || exactFaceJourney || area==="shared-caption-metrics" || process.argv.includes("--shared-caption-metrics")
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,focusedMetrics?"selection-typography":"shared-caption-typography"],{windowsHide:true})
const closed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let errors="", installation, page
fixture.stderr.setEncoding("utf8").on("data",data=>{errors+=data})

const menu="MENUPAGE_START_MENU", peer=menu+"/entry/2"
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const field=label=>page.getByLabel(label,{exact:true})
const record=()=>fs.readFile(path.join(installation,".vice-city-studio","installation.json"))
const saved=async()=>JSON.parse(await record())
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const width=id=>page.locator(`.design-selection[data-owner="${id}"]`).evaluate(node=>parseFloat(node.style.width))
async function expectValue(label,value){
  await revealFont(label)
  await until(async()=>await field(label).inputValue()===value,label+" = "+value)
}
const check=label=>evidence.checks.push({action:label})

async function open(first){
  page=await editor.launch(path.join(run,area+"-profile"))
  if(first)await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
}
async function transact(label,command,act,step=1){
  evidence.step=label
  const before=await saved()
  await act()
  const after=await until(async()=>{
    const state=await saved()
    assert.ok(state.revision<=before.revision+1,"More than one transaction for "+label)
    return state.revision===before.revision+1 && state
  },label)
  await until(async()=>await page.locator("canvas.design-surface[data-drawn=true]").getAttribute("data-design-revision")===String(after.revision),
    "Design published "+label+" at revision "+after.revision)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(after.cursor,before.cursor+step)
  assert.equal(event.command,command)
  assert.deepEqual(after.project??{},before.project??{})
  assert.deepEqual(after.originals,before.originals)
  evidence.checks.push({action:label,command,revision:after.revision,owner:event.element})
  return after
}
async function select(id){
  await tree(id).click()
  await until(async()=>await tree(id).getAttribute("aria-selected")==="true","selected caption")
}
async function revealFont(label){
  if(!/Font (Family|Weight|Style|Size)$/.test(label) || await field(label).isVisible())return
  const trigger=button(page,label.replace(/ (Family|Weight|Style|Size)$/,""))
  if(!await trigger.isVisible()){
    const section=button(page,label.startsWith("Font ")? "Typography":"Appearance States")
    if(await section.isVisible() && await section.getAttribute("aria-expanded")==="false")await section.press("Enter")
  }
  if(await trigger.isVisible() && await trigger.getAttribute("aria-expanded")==="false")await trigger.press("Enter")
}
async function checkNumericPair(name,labels){
  assert.equal(await button(page,name).count(),0)
  for(const label of labels){
    const input=field(label)
    await input.waitFor()
    assert.equal(await input.evaluate(node=>node.closest("[data-property-id]").parentElement.classList.contains("property-axes")),true)
  }
}
async function insert(label){
  await button(page,"Add Element").click()
  const state=await transact("Insert "+label,"insert",()=>elementOption(page,label).click())
  const owner=state.history.at(-1).element
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","new caption selected")
  return owner
}
async function choose(label,text){
  await revealFont(label)
  await page.getByRole("combobox",{name:label,exact:true}).fill(text)
  await page.getByRole("option",{name:text,exact:true}).click()
}
async function size(label,value){
  await revealFont(label)
  await field(label).fill(value)
  await field(label).press("Enter")
}
async function state(label){
  await field("State").click()
  await page.getByRole("option",{name:label,exact:true}).click()
  if(fontHitJourney)await revealFont((label==="Normal"?"":label+" ")+"Font Size")
}
async function leave(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function manage(owner){
  await tree(owner).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
}
async function colour(label,hex){
  await button(page,label).click()
  const input=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  await input.fill(hex)
  await input.press("Enter")
  if(await input.isVisible())await input.press("Escape")
}
async function selectedColours(first,second){
  const search=properties().getByLabel("Search Properties")
  const before=await saved()
  async function inspectBoth(sample,query="Text Colour"){
    await select(first)
    await tree(second).click({modifiers:["Control"]})
    await properties().getByRole("heading",{name:"2 Elements Selected"}).waitFor()
    await search.fill(query)
    if(sample!=="Normal")await state(sample)
  }
  const previewSecond=sample=>previewEffects(second,sample)
  for(const sample of ["Normal","Selected","Hovered","Focused","Pressed","Disabled"]){
    await previewSecond(sample)
    const pixels=await designRaster(page)
    await inspectBoth(sample)
    const label=sample==="Normal"?"Text Colour":sample+" Text Colour"
    const id=sample==="Normal"?"text.color":"state."+sample.toLowerCase()+".text.color"
    const applied=await transact("Set both "+label,"set",()=>colour(label,"47BAD5A4"))
    for(const owner of [first,second])assert.deepEqual(applied.overrides[owner][id],[71,186,213,164])
    await previewSecond(sample)
    await until(async()=>await designRaster(page)!==pixels,"Paint "+label+" on the selected sample")
    await inspectBoth(sample)
    await transact("Restore both "+label,"reset",async()=>{
      await button(page,"Reset "+label).click()
      await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
    })
    const restored=await saved()
    for(const owner of [first,second])assert.deepEqual(restored.overrides[owner][id],before.overrides[owner][id])
    await previewSecond(sample)
    await until(async()=>await designRaster(page)===pixels,"Restore "+label+" in its Design preview state")
    const opacityLabel=sample==="Normal"?"Opacity":sample+" Opacity"
    const opacityField=sample==="Normal"?"surface.opacity":"state."+sample.toLowerCase()+".surface.opacity"
    await inspectBoth(sample,"Opacity")
    const faded=await transact("Set both "+opacityLabel,"set",()=>size(opacityLabel,"47"))
    for(const owner of [first,second])assert.equal(faded.overrides[owner][opacityField],0.47)
    await previewSecond(sample)
    await until(async()=>await designRaster(page)!==pixels,"Paint "+opacityLabel+" in its state")
    await inspectBoth(sample,"Opacity")
    await transact("Clear both "+opacityLabel,"reset",async()=>{
      await button(page,"Reset "+opacityLabel).click()
      await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
    })
    await previewSecond(sample)
    await until(async()=>await designRaster(page)===pixels,"Restore "+opacityLabel+" in its state")
    evidence.checks.push({action:"Selected colour and opacity with sampled Design",state:sample,field:id,opacityField,owners:[first,second]})
  }
  await previewSecond("Normal")
  await select(first)
}
async function headingColour(){
  const heading=menu+"/heading"
  await select(heading)
  await manage(heading)
  await field("New Design Name").fill("Title Ink")
  const created=await transact("Create a shared heading colour","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  assert.deepEqual(created.sharedDesigns[design].baseline["text.color"],created.originals[heading]["text.color"])
  await button(page,"Return to Properties").click()
  await choose("Shared Design","Title Ink")
  await transact("Link the original heading","shared-apply",()=>button(page,"Apply Shared Design").click())
  const text=await insert("Add linked Title Ink")
  await button(page,"Edit Shared").click()
  const pixels=await designRaster(page)
  const changed=await transact("Tint the heading and linked Text","shared-set",()=>colour("Text Colour","38A5E1DB"))
  assert.deepEqual(changed.sharedDesigns[design].fields["text.color"],[56,165,225,219])
  for(const owner of [heading,text])assert.equal(changed.overrides[owner]["text.color"],undefined)
  await until(async()=>await designRaster(page)!==pixels,"Tint the two inheriting captions")
  await transact("Reset the shared heading ink","shared-reset",()=>button(page,"Reset Text Colour to Creation Defaults").click())
  await until(async()=>await designRaster(page)===pixels,"Restore the original shared colour")
  await transact("Undo the heading ink Reset","shared-reset",()=>button(page,"Undo").click(),-1)
  await transact("Redo the heading ink Reset","shared-reset",()=>button(page,"Redo").click())
  const opacity=field("Opacity"), beforeOpacity=await record()
  await opacity.fill("64")
  const dimmed=await until(async()=>{const hash=await designRaster(page);return hash!==pixels && hash},"Preview shared opacity")
  assert.deepEqual(await record(),beforeOpacity)
  await opacity.press("Escape")
  await until(async()=>await designRaster(page)===pixels,"Cancel opacity preview")
  const savedOpacity=await transact("Set heading and Text opacity","shared-set",()=>size("Opacity","64"))
  assert.equal(savedOpacity.sharedDesigns[design].fields["surface.opacity"],0.64)
  await until(async()=>await designRaster(page)===dimmed,"Saved opacity matches preview")
  await transact("Restore shared opacity","shared-reset",()=>button(page,"Reset Opacity to Creation Defaults").click())
  await until(async()=>await designRaster(page)===pixels,"Restore heading shadow and text composition")
  const vertical="Vertical Font Scale"
  await checkNumericPair("Font Scale",["Horizontal Font Scale",vertical])
  assert.equal(created.sharedDesigns[design].baseline["text.scaleY"],created.originals[heading]["text.scaleY"])
  const beforeVertical=await record()
  await field(vertical).fill("1.456")
  const squat=await until(async()=>{const hash=await designRaster(page);return hash!==pixels && hash},"Preview shared vertical scale")
  assert.deepEqual(await record(),beforeVertical)
  await field(vertical).press("Escape")
  await until(async()=>await designRaster(page)===pixels,"Cancel vertical scale preview")
  await field(vertical).fill("0")
  await until(async()=>await field(vertical).getAttribute("aria-invalid")==="true","Reject zero vertical scale")
  assert.deepEqual(await record(),beforeVertical)
  await field(vertical).press("Escape")
  const verticalSet=await transact("Set heading and Text vertical scale","shared-set",()=>size(vertical,"1.456"))
  assert.equal(verticalSet.sharedDesigns[design].fields["text.scaleY"],1.46)
  for(const owner of [heading,text])assert.equal(verticalSet.overrides[owner]?.["text.scaleY"],undefined)
  await until(async()=>await designRaster(page)===squat,"Saved vertical scale matches preview")
  await transact("Restore shared vertical scale","shared-reset",()=>button(page,"Reset "+vertical+" to Creation Defaults").click())
  await until(async()=>await designRaster(page)===pixels,"Restore heading vertical scale baseline")
  await leave()
  await select(text)
  await properties().getByLabel("Search Properties").fill(vertical)
  await expectValue(vertical,String(created.originals[heading]["text.scaleY"]))
  const localVertical=await transact("Override linked Text vertical scale","set",()=>size(vertical,"1.2"))
  assert.equal(localVertical.overrides[text]["text.scaleY"],1.2)
  assert.equal(localVertical.overrides[heading]?.["text.scaleY"],undefined)
  await transact("Resume shared vertical scale on Text","reset",()=>resetSharedMetric(vertical,"Reset to Shared"))
  await expectValue(vertical,String(created.originals[heading]["text.scaleY"]))
  evidence.checks.push({id:"property-observations",owner:heading,field:"text.scaleY",state:"normal",scope:"shared-definition",
    verified:["Previewed and cancelled without a write","Rejected zero","Committed to heading and linked Text","Definition Reset","Local override and Reset to Shared"]})
  await select(heading)
  await tree(menu+"/image/vc_logo").click({modifiers:["Control"]})
  await properties().getByLabel("Search Properties").fill("Opacity")
  const mixed=await transact("Fade the source heading and logo","set",()=>size("Opacity","35"))
  for(const id of [heading,menu+"/image/vc_logo"])assert.equal(mixed.overrides[id]["surface.opacity"],0.35)
  await transact("Reset both source drawables","reset",()=>button(page,"Reset Opacity to Original").click())
  await select(heading)
  await properties().getByLabel("Search Properties").fill("Opacity")
  await transact("Resume the shared heading opacity","reset",async()=>{
    await button(page,"Reset Opacity").click()
    await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
  })
  const bytes=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),bytes)
  const restored=await saved()
  assert.deepEqual(restored.sharedDesigns[design].fields["text.color"],created.originals[heading]["text.color"])
  evidence.checks.push({id:"property-observations",owner:heading,field:"surface.opacity",state:"normal",scope:"shared-definition",
    verified:["Previewed opacity on heading and Text","Cancelled without a write","Committed percent, Reset and reopened"]})
  evidence.checks.push({id:"property-observations",owner:heading,field:"text.color",state:"normal",scope:"shared-definition",
    verified:["Source heading and linked Text inherited exact RGBA8","Definition Reset and Undo/Redo","Reconnected persisted bindings"]})
}
async function selectedMetrics(first,second){
  async function selectBoth(){
    await select(first)
    await tree(second).click({modifiers:["Control"]})
    await properties().getByRole("heading",{name:"2 Elements Selected"}).waitFor()
  }
  await selectBoth()
  const search=()=>properties().getByLabel("Search Properties")
  const baseline=await saved(), pixels=await designRaster(page)
  const metrics=[
    ["text.size","Font Size",29.46],["text.scaleX","Horizontal Font Scale",1.14],["text.scaleY","Vertical Font Scale",1.37],
    ["text.charSpace","Character Spacing",2.38],["text.lineHeight","Line Height",32.47],
    ["text.lineSpace","Line Spacing",1.29],["text.slant","Slant",0.15],
  ]
  for(const [id,label,value] of metrics){
    await search().fill(label)
    const input=field(label),before=await record(), raster=await designRaster(page)
    await input.fill(String(value))
    if(["text.size","text.scaleX","text.scaleY","text.charSpace"].includes(id)){
      await until(async()=>await designRaster(page)!==raster,"Preview both caption metrics: "+label)
    }
    assert.deepEqual(await record(),before)
    await input.press("Escape")
    await until(async()=>await designRaster(page)===raster,"Cancel "+label)
    await input.fill(String(value))
    const state=await transact("Commit both "+label,"set",()=>input.press("Enter"))
    for(const owner of [first,second])assert.equal(state.overrides[owner][id],value)
    assert.equal(state.history.at(-1).owners.length,2)
    await expectValue(label,String(value))
    if(id==="text.scaleY"){
      await checkNumericPair("Font Scale",["Horizontal Font Scale","Vertical Font Scale"])
      const horizontal=field("Horizontal Font Scale")
      assert.equal(await horizontal.inputValue(),"1.14")
      evidence.checks.push({action:"Selected Font Scale editors follow both normalized journal values",owners:[first,second],values:["1.14","1.37"]})
    }
  }
  await search().fill("Line Spacing")
  const before=await record()
  await field("Line Spacing").fill("-40")
  assert.equal(await field("Line Spacing").getAttribute("aria-invalid"),"true")
  await field("Line Spacing").press("Escape")
  assert.deepEqual(await record(),before)
  const savedPixels=await designRaster(page)
  await editor.close()
  await open(false)
  await selectBoth()
  assert.deepEqual(await record(),before)
  await until(async()=>await designRaster(page)===savedPixels,"Recovered both rendered captions")
  for(const [id,label] of [...metrics].reverse()){
    await search().fill(label)
    const restored=await transact("Restore both "+label,"reset",()=>resetSharedMetric(label,"Reset to Shared"))
    for(const owner of [first,second])assert.equal(restored.overrides[owner][id],baseline.overrides[owner][id])
    if(id==="text.size"){
      await transact("Undo the selected size Reset","reset",()=>button(page,"Undo").click(),-1)
      await expectValue("Font Size","29.46")
      await transact("Redo the selected size Reset","reset",()=>button(page,"Redo").click())
    }
  }
  await until(async()=>await designRaster(page)===pixels,"Restore the two original linked captions")
  await search().fill("")
  await select(first)
}
async function resetSharedMetric(label,target){
  await button(page,"Reset "+label).click()
  await page.getByRole("menuitem",{name:target,exact:true}).click()
}

async function enterSharedScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"Shared Design",exact:true}).click()
}

// Each multiline caption occupies a different half of the logical canvas.
// Hash the pixel samples independently so one working instance cannot mask
// a missing update on its linked peer.
async function captionSamples(){
  return page.locator("canvas.design-surface[data-drawn=true]").evaluate(async canvas=>{
    const sample=new OffscreenCanvas(canvas.width,canvas.height)
    const context=sample.getContext("2d",{willReadFrequently:true})
    context.drawImage(canvas,0,0)
    const split=Math.floor(canvas.height/2)
    return Promise.all([[0,split],[split,canvas.height-split]].map(async([y,height])=>{
      const pixels=context.getImageData(0,y,canvas.width,height).data
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pixels))).join(".")
    }))
  })
}

async function linkedCaptions(){
  const search=label=>page.getByRole("textbox",{name:"Search Properties",exact:true}).fill(label)
  const first=menu+"/entry/0",second=await insert("Menu Text Button")
  await manage(second)
  await field("New Design Name").fill("Menu Lettering")
  const created=await transact("Create a shared caption treatment","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history[created.cursor-1].element
  await button(page,"Return to Properties").click()
  for(const owner of [first,second]){
    await select(owner)
    await choose("Shared Design","Menu Lettering")
    await transact("Link "+owner+" to Menu Lettering","shared-apply",()=>button(page,"Apply Shared Design").click())
  }
  await select(first)
  await search("Text Mode")
  const originalBytes=await record(),inherited=JSON.parse(originalBytes)
  assert.equal(await field("Text Mode").innerText(),"Game Text Resource")
  assert.equal(inherited.overrides[first]["core.shared"],design)
  assert.match(inherited.overrides[first]["text.sharedCaptionKey"],/^S[0-9A-F]{6}$/)
  await field("Text Mode").press("Enter")
  await page.getByRole("option",{name:"Game Text Resource",exact:true}).press("Enter")
  assert.deepEqual(await record(),originalBytes,"Choosing the current source mode leaves the journal untouched")
  await field("Text Mode").press("Enter")
  const local=await transact("Choose Literal Text for the source row","set",
    ()=>page.getByRole("option",{name:"Literal Text",exact:true}).press("Enter"))
  assert.deepEqual(local.sharedDesigns,inherited.sharedDesigns)
  assert.deepEqual(local.overrides[second],inherited.overrides[second])
  await search("Location")
  await transact("Place the first linked caption above its peer","set",()=>size("Y","95"))
  for(const [owner,wording] of [[first,"OCEAN BEACH\nNorth entrance"],[second,"VICE POINT\nSouth entrance"]]){
    await select(owner)
    await search("Text")
    const input=properties().locator('[data-property-id="text.literal"] textarea')
    await transact("Set two visible lines on "+owner,"set",async()=>{await input.fill(wording);await input.press("Control+Enter")})
  }
  await search("")
  await select(first)
  await enterSharedScope()
  return {first,second,design,search}
}

async function sharedExactFaces({first,second,design,search}){
  const family=(await fontLibrary.listFaces()).filter(face=>face.family==="Pricedown" && face.slope==="Normal")
  const weights=family.map(face=>String(face.weight))
  assert.equal(weights.length,9)
  const exact=weight=>family.find(face=>face.weight===weight).id
  const base="text.face", scoped="state.focused.text.face"
  async function choicesFor(control){
    await control.click()
    const id=await until(()=>control.getAttribute("aria-controls"),"Open the current font choice list")
    return page.locator('[id="'+id+'"]')
  }
  const change=(label,weight)=>async()=>{
    await revealFont(label)
    const list=await choicesFor(field(label))
    await list.getByRole("option",{name:String(weight),exact:true}).click()
  }
  async function options(label,expected){
    await revealFont(label)
    const before=await record()
    const control=field(label)
    if(expected.length===1){
      assert.ok(await control.isDisabled(),"A single licensed choice is read-only")
      assert.equal((await control.innerText()).trim(),expected[0])
    }else{
      const list=await choicesFor(control)
      assert.deepEqual(await list.getByRole("option").allTextContents(),expected)
      await page.keyboard.press("Escape")
    }
    assert.deepEqual(await record(),before)
  }
  const measured=()=>page.locator("canvas.design-surface[data-drawn=true]").evaluate((node,owner)=>{
    const box=JSON.parse(node.dataset.buttonFrames)[owner].bounds
    return box.width*480/node.height
  },first)
  const weight=async(label,value,key)=>{
    const changed=await transact("Set "+label+" to "+value,"shared-set",change(label,value))
    assert.equal(changed.sharedDesigns[design].fields[key],exact(value))
    return changed
  }
  const observe=(owners,field,state,scope,verified,exercised,listed)=>owners.forEach(owner=>evidence.checks.push({
    id:"property-observations",owner,field,state,scope,verified,options:exercised,listedOptions:listed}))
  async function inspectFocusedInstance(){
    await previewEffects(second,"Focused")
    await search("Appearance States")
    await state("Focused")
    await revealFont("Focused Font Weight")
    await field("Focused Font Weight").waitFor()
  }
  const standard=family.find(face=>face.weight===600)
  const familyState=await transact("Choose the exact shared Pricedown family","shared-set",()=>choose("Font Family",standard.family+" "+standard.style))
  assert.equal(familyState.sharedDesigns[design].fields[base],exact(600))
  await options("Font Weight",weights)
  await options("Font Style",["Normal"])
  const widths={},rasters={}
  for(const face of family){
    await weight("Font Weight",face.weight,base)
    widths[face.weight]=await measured()
    rasters[face.weight]=await captionSamples()
  }
  assert.ok(widths[900]>widths[50])
  for(const index of [0,1])assert.notEqual(rasters[900][index],rasters[50][index],"Both linked captions resolve the exact face")
  assert.equal((await saved()).sharedDesigns[design].fields[base],exact(900))
  observe([first,second],"text.weight","normal","shared-definition",["control","setter","effective-value","single-commit","design","cancel"],weights,weights)
  observe([first,second],"text.style","normal","shared-definition",["control","effective-value"],[],["Normal"])
  const inset=Math.round((widths[50]+widths[900])*50)/100
  await leave()
  await search("Hit")
  await transact("Use the stock Button's measured hit rectangle","set",async()=>{
    await field("Hit Area").click()
    await page.getByRole("option",{name:"Insets",exact:true}).click()
  })
  const disclosure=properties().getByRole("button",{name:"Hit Insets",exact:true})
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  const left=effectRow("input.insetLeft").locator('[data-slot="number-field-input"]')
  await transact("Place an inset between real Hairline and Black widths","set",async()=>{
    await left.fill(String(inset));await left.press("Enter")
  })
  await search("");await enterSharedScope()
  const before=await record(),paint=await designRaster(page)
  await change("Font Weight",50)()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await record(),before)
  assert.equal(await designRaster(page),paint)
  assert.equal((await field("Font Weight").innerText()).trim(),"900")
  await leave();await search("Hit")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  await transact("Remove the test inset","reset",()=>effectRow("input.insetLeft").getByRole("button",{name:/^Reset /}).click())
  await search("");await enterSharedScope()
  for(const label of ["Selected","Hovered","Focused","Pressed","Disabled"]){
    const id=label.toLowerCase(),key="state."+id+".text.face",control=label+" Font Weight"
    await state(label)
    await options(control,weights)
    await options(label+" Font Style",["Normal"])
    await weight(control,200,key)
    const changed=await record()
    const resetButton=button(page,"Reset "+control+" to Creation Defaults")
    await transact("Reset "+control,"shared-reset",()=>resetButton.click())
    assert.equal((await saved()).sharedDesigns[design].fields[key],familyState.sharedDesigns[design].baseline[key])
    await transact("Undo Reset of "+control,"shared-reset",()=>button(page,"Undo").click(),-1)
    assert.deepEqual((await saved()).sharedDesigns,JSON.parse(changed).sharedDesigns)
    await transact("Redo Reset of "+control,"shared-reset",()=>button(page,"Redo").click())
    assert.equal((await saved()).sharedDesigns[design].fields[base],exact(900))
    observe([first,second],"text.weight",id,"shared-definition",["control","effective-value","setter","single-commit","cancel","scoped-reset","undo-redo"],["200"],weights)
    observe([first,second],"text.style",id,"shared-definition",["control","effective-value"],[],["Normal"])
  }
  await state("Focused")
  await weight("Focused Font Weight",200,scoped)
  await leave();await inspectFocusedInstance()
  await options("Focused Font Weight",weights)
  const local=await transact("Pin only the created Button's Focused weight","set",change("Focused Font Weight",700))
  assert.equal(local.overrides[second][scoped],exact(700))
  assert.equal(local.overrides[first]?.[scoped],undefined)
  const journal=await record(),savedRaster=await designRaster(page)
  await editor.close();await open(false);await inspectFocusedInstance()
  assert.deepEqual(await record(),journal)
  await until(async()=>await designRaster(page)===savedRaster,"Restore the exact Focused paint and local override")
  assert.equal((await field("Focused Font Weight").innerText()).trim(),"700")
  await transact("Resume the shared Focused face","reset",()=>resetSharedMetric("Focused Font Weight","Reset to Shared"))
  assert.equal((await saved()).overrides[second]?.[scoped],undefined)
  assert.equal((await field("Focused Font Weight").innerText()).trim(),"200")
  observe([second],"text.weight","focused","instance",["control","effective-value","setter","single-commit","reopen","scoped-reset","sibling-preserved"],["700"],weights)
  evidence.checks.push({id:"shared-exact-faces",members:[first,second],design,faces:family.map(({id,weight,slope})=>({id,weight,slope})),widths,inset})
}

async function sharedFontHit({first,second,design,search}){
  const target="text.size",focusedTarget="state.focused.text.size"
  const normalLabel="Font Size",focusedLabel="Focused Font Size"
  const creation=(await saved()).sharedDesigns[design].baseline
  await revealFont(normalLabel)
  const baseline=Number(await field(normalLabel).inputValue())
  assert.ok(baseline>0)
  const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
  const normalReset=()=>button(page,"Reset Font Size to Creation Defaults")
  const focusedReset=()=>button(page,"Reset Focused Font Size to Creation Defaults")
  async function frame(sample){
    return until(async()=>canvas().evaluate((node,{id,sample})=>{
      const entry=JSON.parse(node.dataset.buttonFrames??"{}")[id]
      if(entry?.state!==sample || !(entry.bounds?.width>0))return null
      return {width:entry.bounds.width*480/node.height,hit:entry.hit}
    },{id:first,sample}),"Measure "+sample+" Button from its Design frame")
  }
  async function preview(sample){
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    const choice=page.getByRole("menuitemradio",{name:sample,exact:true})
    await choice.click()
    await choice.waitFor({state:"hidden"})
    return frame(sample.toLowerCase())
  }
  async function positiveHit(sample){
    const {width,hit}=await frame(sample)
    assert.ok(hit && hit.right>hit.left && hit.bottom>hit.top)
    assert.ok(Math.abs(width-(hit.right-hit.left)-inset)<0.05,"Actual hit width follows the measured caption and authored inset")
    const overlay=await page.locator(".design-hit-region").boundingBox()
    assert.ok(overlay && overlay.width>0 && overlay.height>0)
    return width
  }
  async function reject(label){
    const before=await record(),ink=await captionSamples(),input=field(label)
    await input.fill(String(baseline))
    await until(async()=>await input.getAttribute("aria-invalid")==="true","Reject "+label+" where only the Focused face collapses the hit area")
    await assertFieldValidation(input, "Left and Right insets must leave a positive hit width.")
    await input.press("Enter")
    assert.deepEqual(await record(),before)
    assert.deepEqual(await captionSamples(),ink)
    await input.press("Escape")
  }
  // Two exact bundled resources give a real width threshold that changes by appearance state.
  const normalFace="Bowlby One Regular",focusedFace="Pricedown Light"
  const fonts=[[normalFace,"bowlby-one/BowlbyOne-Regular.ttf"],[focusedFace,"pricedown/Pricedown-Light.ttf"]]
  const faceIds=await Promise.all(fonts.map(async([,file])=>
    "font:"+createHash("sha256").update(await fs.readFile(path.join("resources/fonts",file))).digest("hex")+":0"))
  await transact("Set the shared normal Button face","shared-set",()=>choose("Font Family",normalFace))
  await state("Focused")
  const faces=await transact("Use the narrower bundled face in Focused","shared-set",()=>choose("Focused Font Family",focusedFace))
  assert.equal(faces.sharedDesigns[design].fields["text.face"],faceIds[0])
  assert.equal(faces.sharedDesigns[design].fields["state.focused.text.face"],faceIds[1])
  await leave()
  await select(second)
  await search(normalLabel)
  const localSize=31
  const local=await transact("Keep a local size on the other linked Button","set",()=>size(normalLabel,String(localSize)))
  assert.equal(local.overrides[second][target],localSize)
  await select(first)
  const normal=await preview("Normal"),focused=await preview("Focused")
  assert.ok(normal.width>focused.width+2,"The normal and focused faces must bracket a distinguishable inset")
  const inset=Math.round((normal.width+focused.width)*50)/100
  const large=Math.ceil(baseline*normal.width/focused.width)+4
  await enterSharedScope()
  await state("Normal")
  await transact("Grow inherited Button sizes before configuring the inset","shared-set",()=>size(normalLabel,String(large)))
  await leave()
  await preview("Normal")
  await search("Hit")
  await transact("Choose inset hit bounds on the stock Start Game Button","set",async()=>{
    await field("Hit Area").click()
    await page.getByRole("option",{name:"Insets",exact:true}).click()
  })
  const disclosure=properties().getByRole("button",{name:"Hit Insets",exact:true})
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  const left=properties().locator('[data-property-id="input.insetLeft"] [data-slot="number-field-input"]')
  const withInset=await transact("Set an inset between the two measured widths","set",async()=>{
    await left.fill(String(inset));await left.press("Enter")
  })
  assert.equal(withInset.overrides[first]["input.insetLeft"],inset)
  await positiveHit("normal")
  await preview("Focused")
  const grown=await positiveHit("focused")
  await enterSharedScope()
  await state("Normal")
  await reject(normalLabel)
  assert.ok(await normalReset().isDisabled())
  await state("Focused")
  await reject(focusedLabel)
  const prior=await record(),raster=await captionSamples()
  const typed=(large+5.126).toFixed(3),canonical=large+5.13
  await field(focusedLabel).fill(typed)
  const previewPixels=await until(async()=>{
    const next=await captionSamples()
    return next[0]!==raster[0] && next[1]===raster[1] && next
  },"Valid focused draft changes only the first Button raster")
  const previewWidth=await positiveHit("focused")
  assert.ok(previewWidth>grown)
  assert.deepEqual(await record(),prior)
  const sized=await transact("Commit the Focused size at two decimals","shared-set",()=>field(focusedLabel).press("Enter"))
  assert.equal(sized.sharedDesigns[design].fields[focusedTarget],canonical)
  assert.deepEqual(sized.overrides,withInset.overrides)
  assert.deepEqual(await captionSamples(),previewPixels)
  // The narrower face now has its own size, so reducing Normal is valid.
  await state("Normal")
  const normalResult=await transact("Restore the normal creation size with a protected Focused state","shared-reset",()=>normalReset().click())
  assert.equal(normalResult.sharedDesigns[design].fields[target],creation[target])
  assert.equal(await positiveHit("focused"),previewWidth)
  await state("Focused")
  assert.ok(await focusedReset().isDisabled())
  const reconnect=await record()
  await field(focusedLabel).fill("-")
  await until(async()=>await field(focusedLabel).getAttribute("aria-invalid")==="true","Retain the unfinished shared state size")
  await editor.close()
  await open(false)
  await select(first)
  await preview("Focused")
  await enterSharedScope()
  await state("Focused")
  await expectValue(focusedLabel,"-")
  assert.deepEqual(await record(),reconnect)
  await field(focusedLabel).press("Escape")
  await expectValue(focusedLabel,String(canonical))
  assert.equal(await positiveHit("focused"),previewWidth)
  assert.ok(await focusedReset().isDisabled())
  await state("Normal")
  await transact("Grow all inheriting states so Focused can reset","shared-set",()=>size(normalLabel,String(large)))
  await state("Focused")
  assert.ok(await focusedReset().isEnabled())
  const reset=await transact("Reset the Focused size to its creation fallback","shared-reset",()=>focusedReset().click())
  assert.equal(reset.sharedDesigns[design].fields[focusedTarget],creation[focusedTarget])
  assert.equal(await positiveHit("focused"),grown)
  const undone=await transact("Undo the Focused Font Size reset","shared-reset",()=>button(page,"Undo").click(),-1)
  assert.equal(undone.sharedDesigns[design].fields[focusedTarget],canonical)
  assert.equal(await positiveHit("focused"),previewWidth)
  const redone=await transact("Redo the Focused Font Size reset","shared-reset",()=>button(page,"Redo").click())
  assert.deepEqual(redone.overrides,withInset.overrides)
  assert.equal(redone.sharedDesigns[design].fields[focusedTarget],creation[focusedTarget])
  assert.equal(await positiveHit("focused"),grown)
  await leave()
  await select(second)
  await search(normalLabel)
  await expectValue(normalLabel,String(localSize))
  evidence.checks.push({id:"shared-font-hit-geometry",owner:first,baseline,faces:faceIds,normalWidth:normal.width,focusedWidth:focused.width,
    inset,validFocusedWidth:previewWidth,resetFocusedWidth:grown},
    {id:"property-observations",owner:first,field:target,state:"normal",scope:"shared-definition",
      verified:["setter","effective-value","single-commit","invalid-recovery","scoped-reset","focused-fallback-hit-width"]},
    {id:"property-observations",owner:first,field:target,state:"focused",scope:"shared-definition",
      verified:["setter","design","preview","single-commit","invalid-recovery","cancel","reopen","scoped-reset","undo-redo","sibling-preserved"]},
    {id:"property-observations",owner:first,field:"input.hitBounds",state:"normal",scope:"instance",
      verified:["setter","design","single-commit"],options:["Insets"]},
    {id:"property-observations",owner:first,field:"input.insetLeft",state:"normal",scope:"instance",
      verified:["setter","effective-value","design","single-commit"],value:inset},
    {id:"property-observations",owner:first,field:"input.insetLeft",state:"focused",scope:"instance",
      verified:["setter","effective-value","design","reopen"],value:inset},
    {id:"property-observations",owner:second,field:target,state:"normal",scope:"instance",
      verified:["setter","effective-value","reopen","sibling-preserved"],value:localSize})
}

async function sharedDefinitionMetrics({first,second,design,search}){
  const initial=await saved(), baseline=initial.sharedDesigns[design].baseline
  const initialPixels=await captionSamples()
  async function same(expected,label){
    await until(async()=>(await captionSamples()).every((value,index)=>value===expected[index]),label)
  }
  const metrics=[
    ["text.scaleY","Vertical Font Scale","1.356",1.36,"0"],
    ["text.charSpace","Character Spacing","2.456",2.46,"257"],
    ["text.lineHeight","Line Height","32.476",32.48,"-1"],
    ["text.lineSpace","Line Spacing","5.126",5.13,"-34"],
    ["text.slant","Slant","0.146",0.15,"5"],
    ["text.slantRefX","Slant Reference X","35.456",35.46,"16385"],
    ["text.slantRefY","Slant Reference Y","5.456",5.46,"-16385"],
  ]
  assert.equal(await field("Slant Reference X").count(),0)
  assert.equal(await field("Slant Reference Y").count(),0)
  for(const [id,label,typed,value,invalid] of metrics){
    evidence.step="Preview shared "+label
    await search(label)
    if(id==="text.scaleY" || id==="text.slantRefX"){
      const name=id==="text.scaleY"?"Font Scale":"Slant Reference"
      const labels=id==="text.scaleY"?["Horizontal Font Scale","Vertical Font Scale"]:["Slant Reference X","Slant Reference Y"]
      await checkNumericPair(name,labels)
      evidence.checks.push({action:"Shared definition exposes both eligible axes on child search",name,labels})
    }
    const before=await record(), raster=await captionSamples(), beforeWidth=await width(first)
    const input=field(label)
    await input.fill(typed)
    const preview=await until(async()=>{
      const current=await captionSamples()
      return current.every((sample,index)=>sample!==raster[index]) && current
    },"Both captions preview "+label)
    if(id==="text.charSpace")assert.ok(await width(first)>beforeWidth)
    await input.fill(invalid)
    await until(async()=>await input.getAttribute("aria-invalid")==="true","Reject shared "+label)
    await input.press("Enter")
    await same(raster,"Invalid "+label+" restores both captions")
    assert.deepEqual(await record(),before)
    await input.fill(typed)
    await same(preview,"Recover "+label+" preview")
    await input.press("Escape")
    await same(raster,"Cancel shared "+label)
    assert.deepEqual(await record(),before)
    const changed=await transact("Set shared "+label,"shared-set",()=>size(label,typed))
    assert.equal(changed.sharedDesigns[design].fields[id],value)
    assert.deepEqual(changed.overrides,initial.overrides)
    await expectValue(label,String(value))
    await same(preview,"Commit both rendered "+label+" values")
    for(const [index,owner] of [first,second].entries())
      evidence.checks.push({id:"property-observations",scope:"shared-definition",state:"normal",field:id,owner,
        before:raster[index],after:preview[index],value,verified:["control","effective-value","setter","single-commit","design","invalid-recovery","preview","cancel"]})
  }
  const inherited=await captionSamples()
  await leave()
  await search("Character Spacing")
  await expectValue("Character Spacing","2.46")
  const local=await transact("Override character spacing on the first linked caption","set",()=>size("Character Spacing","7.23"))
  assert.equal(local.overrides[first]["text.charSpace"],7.23)
  const pinned=await captionSamples()
  assert.notEqual(pinned[0],inherited[0])
  assert.equal(pinned[1],inherited[1])
  await enterSharedScope()
  await transact("Change the definition while one caption has an override","shared-set",()=>size("Character Spacing","4.75"))
  const applied=await captionSamples()
  assert.equal(applied[0],pinned[0])
  assert.notEqual(applied[1],pinned[1])
  const snapshot=await record()
  await search("Slant Reference Y")
  await field("Slant Reference Y").fill("-")
  await until(async()=>await field("Slant Reference Y").getAttribute("aria-invalid")==="true","Keep unfinished reference draft")
  await editor.close()
  await open(false)
  await select(first)
  await enterSharedScope()
  await search("Slant Reference Y")
  await expectValue("Slant Reference Y","-")
  assert.deepEqual(await record(),snapshot)
  await field("Slant Reference Y").press("Escape")
  await expectValue("Slant Reference Y","5.46")
  await same(applied,"Recover both committed captions and ignore the unfinished reference")
  await leave()
  await search("Character Spacing")
  await expectValue("Character Spacing","7.23")
  await transact("Resume shared spacing on first caption","reset",()=>resetSharedMetric("Character Spacing","Reset to Shared"))
  await expectValue("Character Spacing","4.75")
  const resumed=await captionSamples()
  assert.notEqual(resumed[0],applied[0])
  assert.equal(resumed[1],applied[1])
  await transact("Undo local spacing reset","reset",()=>button(page,"Undo").click(),-1)
  await same(applied,"Undo restores only the overridden caption")
  await transact("Redo local spacing reset","reset",()=>button(page,"Redo").click())
  await same(resumed,"Redo restores both linked captions")
  await enterSharedScope()
  for(const [id,label] of [...metrics].reverse()){
    await search(label)
    const restored=await transact("Reset shared "+label+" to its definition baseline","shared-reset",()=>button(page,"Reset "+label+" to Creation Defaults").click())
    assert.equal(restored.sharedDesigns[design].fields[id],baseline[id])
    for(const observation of evidence.checks.filter(check=>check.id==="property-observations" && check.field===id))
      observation.verified.push("scoped-reset")
  }
  await same(initialPixels,"Restore both multiline captions to their creation metrics")
  assert.deepEqual((await saved()).overrides,initial.overrides)
  const observed=evidence.checks.filter(check=>check.id==="property-observations")
  observed.find(check=>check.owner===first && check.field==="text.charSpace").verified.push(
    "sibling-preserved","reopen","undo-redo")
  observed.find(check=>check.owner===first && check.field==="text.slantRefY").verified.push("recover invalid definition draft and cancel")
}

async function sharedDefinitionLayout({first,second,design,search}){
  const owners=[first,second]
  const sharedPanel=()=>page.getByRole("region",{name:"Shared Design Properties"})
  const options={
    "text.align": ["Text Alignment",["Left","Center","Right"]],
    "text.wrapRule": ["Wrapping",["No Wrap","Wrap","Ellipsis"]],
  }
  const active=()=>saved().then(record=>record.sharedDesigns[design])
  const painted=async(before,label)=>until(async()=>{
    const next=await captionSamples()
    return next.every((hash,i)=>hash!==before[i]) && next
  },label)
  const observations=new Map()
  function observe(field,verified,details={}){
    for(const owner of owners){
      const key=owner+"/"+field
      const item=observations.get(key)??{id:"property-observations",owner,field,state:"normal",scope:"shared-definition",verified:[],options:[]}
      if(!observations.has(key)){observations.set(key,item);evidence.checks.push(item)}
      item.verified=[...new Set([...item.verified,...verified])]
      item.options=[...new Set([...item.options,...details.options??[]])]
      if(details.listedOptions)item.listedOptions=details.listedOptions
    }
  }
  async function chooseLayout(key,index){
    const [label,labels]=options[key]
    const before=await record(),previous=JSON.parse(before).sharedDesigns[design].fields[key]
    await field(label).click()
    await page.getByRole("option",{name:labels[index],exact:true}).waitFor()
    const offered=await page.getByRole("option").allTextContents()
    for(const name of labels)assert.ok(offered.some(text=>text.trim()===name),label+" offers "+name)
    if(previous===index){
      await page.keyboard.press("Escape")
      assert.deepEqual(await record(),before)
      observe(key,["control","effective-value"],{options:[labels[index]],listedOptions:labels})
      return
    }
    const state=await transact("Set shared "+label+" to "+labels[index],"shared-set",
      ()=>page.getByRole("option",{name:labels[index],exact:true}).click())
    assert.equal(state.sharedDesigns[design].fields[key],index)
    observe(key,["control","effective-value","setter","single-commit"],{options:[labels[index]],listedOptions:labels})
  }
  const baseline=await active()
  const original=await captionSamples()
  for(const label of ["Left Text Wrap Edge","Centered Text Width","Right Text Wrap Edge"])
    assert.equal(await field(label).count(),0)
  const initial=await record()
  const natural=[]
  for(const owner of owners){
    await select(owner)
    const cssHeight=await page.locator("canvas.design-surface").evaluate(node=>node.getBoundingClientRect().height)
    natural.push(await width(owner)*480/cssHeight)
  }
  await select(first)
  const narrow=Math.floor(Math.min(...natural)*0.52)
  assert.ok(narrow>8,"Both fixture captions have room for a visible ellipsis")
  await field("Wrapping").click()
  await page.keyboard.press("Escape")
  assert.deepEqual(await record(),initial)
  await chooseLayout("text.wrapRule",1)
  const labels=["Left Text Wrap Edge","Centered Text Width","Right Text Wrap Edge"]
  const cases=[
    ["text.wrapLeftPath",0,320+narrow+0.126,320+narrow+0.13,320],
    ["text.wrapCenter",1,narrow+0.236,narrow+0.24,0],
    ["text.wrapRightPath",2,320-narrow+0.346,320-narrow+0.35,320],
  ]
  for(const [key,align,typed,expected,invalid] of cases){
    await chooseLayout("text.align",align)
    const input=field(labels[align])
    await input.waitFor()
    for(const [index,label] of labels.entries())if(index!==align)assert.equal(await field(label).count(),0)
    const unedited=await record(),before=await captionSamples()
    if(align===2){
      await input.fill("-7.125")
      assert.notEqual(await input.getAttribute("aria-invalid"),"true","A signed right wrap edge can precede the anchor")
      await input.press("Escape")
      assert.deepEqual(await record(),unedited)
    }
    await input.fill(String(invalid))
    await until(async()=>await input.getAttribute("aria-invalid")==="true","Reject invalid "+key)
    await input.press("Enter")
    assert.deepEqual(await record(),unedited)
    if(align===1){
      await input.fill("-")
      await field("Text Alignment").click()
      assert.ok(await page.getByRole("option",{name:"Right",exact:true}).isDisabled())
      await page.keyboard.press("Escape")
      await editor.close()
      await open(false)
      await select(first)
      await enterSharedScope()
      await expectValue(labels[align],"-")
      assert.deepEqual(await record(),unedited)
      await field(labels[align]).press("Escape")
    }
    await field(labels[align]).fill(String(typed))
    const preview=await painted(before,"Reflow both captions using "+key)
    await field(labels[align]).press("Escape")
    await until(async()=>JSON.stringify(await captionSamples())===JSON.stringify(before),"Cancel both previews")
    assert.deepEqual(await record(),unedited)
    const committed=await transact("Commit shared "+key,"shared-set",()=>size(labels[align],String(typed)))
    assert.equal(committed.sharedDesigns[design].fields[key],expected)
    assert.deepEqual(await captionSamples(),preview)
    observe(key,["control","effective-value","setter","single-commit","preview","cancel","design","invalid-recovery"])
  }
  const wrapped=await captionSamples()
  await chooseLayout("text.wrapRule",2)
  const trimmed=await painted(wrapped,"Ellipsis replaces wrapped lines on both captions")
  const words=await active()
  const toggle=sharedPanel().getByRole("switch",{name:"Proportional Spacing",exact:true})
  const from=await toggle.getAttribute("aria-checked")
  await transact("Switch shared proportional spacing","shared-set",()=>toggle.click())
  assert.equal((await active()).fields["text.proportional"],from==="true"?0:1)
  const spaced=await painted(trimmed,"Changed proportional advances on both captions")
  observe("text.proportional",["control","effective-value","setter","design","single-commit"])
  await editor.close()
  await open(false)
  await select(first)
  await enterSharedScope()
  assert.deepEqual(await captionSamples(),spaced)
  assert.equal((await active()).fields["text.wrapRightPath"],words.fields["text.wrapRightPath"])
  await transact("Reset shared proportional spacing","shared-reset",()=>button(page,"Reset Proportional Spacing to Creation Defaults").click())
  assert.deepEqual(await captionSamples(),trimmed)
  await transact("Undo shared proportional spacing reset","shared-reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(await captionSamples(),spaced)
  await transact("Redo shared proportional spacing reset","shared-reset",()=>button(page,"Redo").click())
  await chooseLayout("text.wrapRule",0)
  for(const label of labels)assert.equal(await field(label).count(),0)
  await chooseLayout("text.wrapRule",1)
  const beforeSelection=await saved()
  await leave()
  await search("Text Alignment")
  await field("Text Alignment").click()
  await transact("Set a local Left alignment on Start Game","set",()=>page.getByRole("option",{name:"Left",exact:true}).click())
  await tree(second).click({modifiers:["Control"]})
  await properties().getByRole("heading",{name:"2 Elements Selected"}).waitFor()
  await search("Typography")
  assert.match(await field("Text Alignment").innerText(),/Mixed/)
  for(const label of labels)assert.equal(await field(label).count(),0,"A mixed alignment has no common wrap edge")
  await field("Text Alignment").click()
  const centered=await transact("Choose Center for both linked captions in one operation","set",
    ()=>page.getByRole("option",{name:"Center",exact:true}).click())
  for(const owner of owners)assert.equal(centered.overrides[owner]["text.align"],1)
  assert.equal(await field("Left Text Wrap Edge").count(),0)
  assert.equal(await field("Right Text Wrap Edge").count(),0)
  const beforeWide=await captionSamples(),wide=field("Centered Text Width")
  await wide.fill("500.126")
  const previewWide=await painted(beforeWide,"Preview a wider centered column on both captions")
  const wideState=await transact("Commit both centered widths","set",()=>wide.press("Enter"))
  for(const owner of owners)assert.equal(wideState.overrides[owner]["text.wrapCenter"],500.13)
  assert.deepEqual(await captionSamples(),previewWide)
  await transact("Return both centered widths to the shared treatment","reset",()=>resetSharedMetric("Centered Text Width","Reset to Shared"))
  await transact("Return both alignments to the shared treatment","reset",()=>resetSharedMetric("Text Alignment","Reset to Shared"))
  assert.deepEqual((await saved()).overrides,beforeSelection.overrides)
  await select(first)
  await enterSharedScope()
  for(const [key,align] of [...cases].reverse()){
    await chooseLayout("text.align",align)
    await transact("Restore shared "+key,"shared-reset",()=>button(page,"Reset "+labels[align]+" to Creation Defaults").click())
    assert.equal((await active()).fields[key],baseline.fields[key])
  }
  for(const key of ["text.align","text.wrapRule"]){
    if((await active()).fields[key]!==baseline.fields[key]){
      await transact("Restore shared "+key,"shared-reset",()=>button(page,"Reset "+options[key][0]+" to Creation Defaults").click())
    }
  }
  assert.deepEqual((await active()).fields,baseline.fields)
  assert.deepEqual(await captionSamples(),original)
  await leave()
  await search("")
}

const effectRow=key=>page.locator('[data-property-id="'+key+'"]:visible')
const effectCanvas=()=>page.locator("canvas.design-surface[data-drawn=true]")

function observeEffects(owners,field,state,scope,verified){
  for(const owner of owners)evidence.checks.push({id:"property-observations",owner,field,state,scope,verified})
}

async function effectColour(key,rgba){
  await effectRow(key).getByRole("button",{name:/^(?!Reset ).*Colour$/}).click()
  const input=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  await input.fill(rgba.map(channel=>channel.toString(16).padStart(2,"0")).join(""))
  await input.press("Enter")
  if(await input.isVisible())await input.press("Escape")
}
async function captureEffect(label){
  const data=await effectCanvas().evaluate(canvas=>canvas.toDataURL("image/png"))
  const bytes=Buffer.from(data.slice(data.indexOf(",")+1),"base64"), file=label+".png"
  await fs.writeFile(path.join(run,file),bytes)
  return {file,sha256:createHash("sha256").update(bytes).digest("hex")}
}

async function effectInk(colours,region){
  return effectCanvas().evaluate((canvas,{colours,region})=>{
    const [x0,y0,x1,y1]=region.map((v,index)=>Math.floor(v*(index%2?canvas.height:canvas.width)))
    const width=x1-x0,height=y1-y0
    const data=canvas.getContext("2d").getImageData(x0,y0,width,height).data
    return colours.map(colour=>{
      let count=0,left=x1,top=y1,right=-1,bottom=-1
      for(let i=0;i<data.length;i+=4){
        if(data[i+3]!==255 || Math.abs(data[i]-colour[0])>2 ||
           Math.abs(data[i+1]-colour[1])>2 || Math.abs(data[i+2]-colour[2])>2)continue
        const x=x0+i/4%width,y=y0+Math.floor(i/4/width)
        count++
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
      }
      return count?{count,left,top,right,bottom}:null
    })
  },{colours,region})
}

async function previewEffects(owner,sample){
  await select(owner)
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  const item=page.getByRole("menuitemradio",{name:sample,exact:true})
  await item.press("Enter")
  await item.waitFor({state:"hidden"})
}

async function sharedCaptionEffects({first,second,design,search}){
  const members=[first,second]
  const initial=await saved(),normal=await captionSamples(),base=initial.sharedDesigns[design].baseline
  for(const id of members)assert.equal(initial.overrides[id]["core.shared"],design)
  observeEffects(members,"core.shared","normal","instance",["control","setter","single-commit","effective-value"])
  const pigments=[["text.backgroundColor",[31,141,203,255]],["text.shadowColor",[229,66,21,255]],["text.outlineColor",[125,233,47,255]]]
  const toggled=key=>effectRow(key).locator('[role="switch"], [role="checkbox"]').click()
  async function shared(key,value,act){
    const result=await transact("Set shared "+key,"shared-set",act)
    assert.deepEqual(result.sharedDesigns[design].fields[key],value)
    for(const id of members)assert.equal(result.overrides[id][key],undefined)
    const parts=/^state\.([^.]+)\.(.+)$/.exec(key)
    observeEffects(members,parts?.[2]??key,parts?.[1]??"normal","shared-definition",["control","setter","single-commit","effective-value"])
  }
  const foregroundKey="text.background"
  await search("Effects")
  await shared(foregroundKey,1,()=>toggled(foregroundKey))
  const tight=await captionSamples()
  await shared("text.backgroundOnly",0,()=>toggled("text.backgroundOnly"))
  const extended=await captionSamples()
  assert.ok(extended.every((hash,i)=>hash!==tight[i]),"Both captions repaint their background bounds")
  observeEffects(members,"text.backgroundOnly","normal","shared-definition",["design"])
  for(const [key,text,value] of [["text.shadowOffset","8",8],["text.outlineWidth","2.876",2.88]]){
    const input=effectRow(key).locator('[data-slot="number-field-input"]')
    const before=await record()
    await input.fill(key==="text.shadowOffset"?"1.5":"17")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await input.press("Escape")
    assert.deepEqual(await record(),before)
    await shared(key,value,async()=>{await input.fill(text);await input.press("Enter")})
    observeEffects(members,key,"normal","shared-definition",["invalid-recovery","cancel"])
  }
  for(const [key,rgba] of pigments)await shared(key,rgba,()=>effectColour(key,rgba))
  const beforeGrouping=await record()
  for(const [group,number,colour,summary] of [
    ["Text Shadow","text.shadowOffset","text.shadowColor","8 units · #E54215FF"],
    ["Text Outline","text.outlineWidth","text.outlineColor","2.88 units · #7DE92FFF"]
  ]){
    await search("")
    const toggle=button(page.getByRole("region",{name:"Shared Design Properties"}),group)
    if(await toggle.getAttribute("aria-expanded")==="true")await toggle.press("Enter")
    assert.equal(await toggle.locator(".property-summary").innerText(),summary)
    assert.equal(await toggle.locator(".property-summary-swatch").count(),1)
    await effectRow(number).waitFor({state:"hidden"})
    await toggle.press("Space")
    await effectRow(number).waitFor()
    await effectRow(colour).waitFor()
    await toggle.press("Enter")
    await search(colour)
    await effectRow(number).waitFor()
    await effectRow(colour).waitFor()
    await search("")
    assert.equal(await toggle.getAttribute("aria-expanded"),"false")
    evidence.checks.push({action:"Independent caption effect, registered colour and dimension",group,summary,scope:"shared-definition"})
  }
  assert.deepEqual(await record(),beforeGrouping)
  await search("Effects")
  const regions=[[0,0,1,0.5],[0,0.5,1,1]]
  async function checkInk(owner,sample,expected,index){
    await previewEffects(owner,sample)
    const readings=await until(async()=>{
      const result=await effectInk(expected,regions[index])
      return result.every(box=>box && box.count>3) && result
    },"Paint "+sample+" effect colours on "+owner)
    return {owner,sample,colours:expected,ink:readings}
  }
  await leave()
  for(const [i,owner] of members.entries()){
    evidence.checks.push(await checkInk(owner,"Normal",pigments.map(([,rgba])=>rgba),i))
  }
  const painted=await captionSamples()
  assert.ok(painted.every((hash,i)=>hash!==normal[i]),"Both linked caption samples painted effects")
  for(const [key] of pigments)observeEffects(members,key,"normal","shared-definition",["design"])
  const normalCapture=await captureEffect("effects-normal")
  await enterSharedScope()
  const samples=["Selected","Hovered","Focused","Pressed","Disabled"]
  const palette=samples.map((_,i)=>[[175-17*i,47+23*i,66+i,255],[46+22*i,49+i,176-19*i,255],[61+i,200-13*i,107+21*i,255]])
  // Give Selected its own colours before any higher state overrides. Its
  // glyph paint must fall through to both an authored and a source Button.
  for(const [i,sample] of samples.entries()){
    await state(sample)
    for(const [channel,[key]] of pigments.entries()){
      const scoped="state."+sample.toLowerCase()+"."+key,rgba=palette[i][channel]
      await shared(scoped,rgba,()=>effectColour(scoped,rgba))
    }
    await leave()
    for(const [j,owner] of members.entries()){
      evidence.checks.push(await checkInk(owner,sample,palette[i],j))
      if(i===0)evidence.checks.push(await checkInk(owner,"Pressed",palette[i],j))
    }
    for(const [key] of pigments)observeEffects(members,key,sample.toLowerCase(),"shared-definition",["design"])
    if(i<samples.length-1)await enterSharedScope()
  }
  await previewEffects(second,"Normal")
  await previewEffects(first,"Normal")
  await search("Effects")
  const local=[239,19,170,255], both=[53,88,241,255]
  const overridden=await transact("Keep a local outline colour on Start Game","set",()=>effectColour("text.outlineColor",local))
  assert.deepEqual(overridden.overrides[first]["text.outlineColor"],local)
  assert.equal(overridden.overrides[second]["text.outlineColor"],undefined)
  const localPaint=await captionSamples()
  assert.notEqual(localPaint[0],painted[0])
  assert.equal(localPaint[1],painted[1])
  observeEffects([first],"text.outlineColor","normal","instance",["control","setter","single-commit","effective-value","design","sibling-preserved"])
  const localReset=await transact("Reset only Start Game's outline to Shared","reset",async()=>{
    await effectRow("text.outlineColor").getByRole("button",{name:/^Reset /}).click()
    await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
  })
  assert.equal(localReset.overrides[first]["text.outlineColor"],undefined)
  assert.deepEqual(await captionSamples(),painted)
  await transact("Undo Start Game's scoped outline Reset","reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(await captionSamples(),localPaint)
  observeEffects([first],"text.outlineColor","normal","instance",["scoped-reset","undo-redo"])
  await tree(second).click({modifiers:["Control"]})
  await properties().getByRole("heading",{name:"2 Elements Selected"}).waitFor()
  await search("Effects")
  const paired=await transact("Replace both matching outline channels in one edit","set",()=>effectColour("text.outlineColor",both))
  for(const id of members)assert.deepEqual(paired.overrides[id]["text.outlineColor"],both)
  assert.equal(paired.history.at(-1).owners.length,2)
  const pairedPaint=await captionSamples(),bytes=await record()
  for(const [i,box] of regions.entries()){
    assert.notEqual(pairedPaint[i],localPaint[i])
    const [reading]=await effectInk([both],box)
    assert.ok(reading && reading.count>3,"Find matching local outline pigment on "+members[i])
  }
  const mixedCapture=await captureEffect("effects-paired-outlines")
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),bytes)
  assert.deepEqual(await captionSamples(),pairedPaint)
  for(const id of members)assert.equal((await saved()).overrides[id]["core.shared"],design)
  observeEffects(members,"core.shared","normal","instance",["reopen"])
  observeEffects(members,"text.outlineColor","normal","instance",["control","setter","single-commit","effective-value","design","reopen","multi-selection"])
  await select(first)
  await tree(second).click({modifiers:["Control"]})
  await search("Effects")
  const unpinned=await transact("Reset both outlines to Shared","reset",async()=>{
    await effectRow("text.outlineColor").getByRole("button",{name:/^Reset /}).click()
    await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
  })
  for(const id of members)assert.equal(unpinned.overrides[id]["text.outlineColor"],undefined)
  assert.deepEqual(await captionSamples(),painted)
  await transact("Undo both outline resets","reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(await captionSamples(),pairedPaint)
  await transact("Redo both outline resets","reset",()=>button(page,"Redo").click())
  assert.deepEqual(await captionSamples(),painted)
  observeEffects(members,"text.outlineColor","normal","instance",["scoped-reset","undo-redo"])
  await select(first)
  await enterSharedScope()
  await state("Normal")
  // Turning a pass off keeps its RGBA treatment dormant until enabled again.
  for(const [key,active,colourKey] of [[foregroundKey,1,"text.backgroundColor"],["text.shadowOffset",8,"text.shadowColor"],["text.outlineWidth",2.88,"text.outlineColor"]]){
    await search("Effects")
    const act=value=>key===foregroundKey?toggled(key):sizeById(key,value)
    await shared(key,0,()=>act(0))
    assert.equal(await effectRow(colourKey).count(),0)
    if(key===foregroundKey)assert.equal(await effectRow("text.backgroundOnly").count(),0)
    assert.deepEqual((await saved()).sharedDesigns[design].fields[colourKey],pigments.find(([name])=>name===colourKey)[1])
    const off=await captionSamples()
    assert.ok(off.every((hash,i)=>hash!==painted[i]),"Both members hide "+key)
    await shared(key,active,()=>act(active))
    assert.equal(await effectRow(colourKey).count(),1)
    if(key===foregroundKey){
      assert.equal(await effectRow("text.backgroundOnly").count(),1)
      observeEffects(members,"text.backgroundOnly","normal","shared-definition",["inactive-guard"])
    }
    assert.deepEqual(await captionSamples(),painted)
    observeEffects(members,key,"normal","shared-definition",["design","dependent-fields"])
    observeEffects(members,colourKey,"normal","shared-definition",["inactive-guard"])
  }
  assert.deepEqual(await captionSamples(),painted)
  await transact("Restore shared Outline Width to its creation baseline","shared-reset",()=>
    effectRow("text.outlineWidth").getByRole("button",{name:/^Reset /}).click())
  assert.equal((await saved()).sharedDesigns[design].fields["text.outlineWidth"],base["text.outlineWidth"])
  observeEffects(members,"text.outlineWidth","normal","shared-definition",["scoped-reset"])
  evidence.checks.push({id:"linked-caption-effects",members,design,normalCapture,mixedCapture})
}

async function sizeById(key,value){
  const input=effectRow(key).locator('[data-slot="number-field-input"]')
  await input.fill(String(value));await input.press("Enter")
}

async function headingPasses(){
  const heading=menu+"/heading",backdrop=menu+"/backdrop"
  const search=text=>properties().getByLabel("Search Properties").fill(text)
  await select(backdrop);await search("Opacity")
  await transact("Isolate original heading pass ink","set",()=>size("Opacity","0"))
  await select(heading);await manage(heading)
  await field("New Design Name").fill("Title Passes")
  const created=await transact("Capture the source heading treatment","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element, base=created.sharedDesigns[design].baseline
  await button(page,"Return to Properties").click()
  await search("")
  await choose("Shared Design","Title Passes")
  await transact("Link the original heading","shared-apply",()=>button(page,"Apply Shared Design").click())
  const copyState=await transact("Duplicate the source heading with both passes","duplicate",()=>tree(heading).press("Control+d"))
  const copy=copyState.history.at(-1).element
  assert.equal(copyState.overrides[copy]["core.instance"].source,heading)
  await select(copy)
  if(copyState.overrides[copy]["core.shared"]!==design){
    await choose("Shared Design","Title Passes")
    await transact("Link the duplicate heading","shared-apply",()=>button(page,"Apply Shared Design").click())
  }
  await search("Location")
  await transact("Keep the duplicate inside the right edge","set",()=>size("X","605"))
  await transact("Place the duplicate below the original","set",()=>size("Y","118"))
  await search("")
  await select(heading)
  const generic=await insert("Add linked Title Passes")
  await search("Heading Shadow")
  for(const key of ["header.passColor","header.passX","header.passY"])assert.equal(await effectRow(key).count(),0)
  await select(heading);await search("");await enterSharedScope()
  const owners=[heading,copy],ink=[34,211,91,255],shade=[38,73,230,255]
  await checkNumericPair("Pass Offset",["Heading Shadow X","Heading Shadow Y"])
  const linked=await saved()
  for(const id of [...owners,generic])assert.equal(linked.overrides[id]["core.shared"],design)
  observeEffects(owners,"core.shared","normal","instance",["effective-value"])
  const foreground=await transact("Choose the shared heading foreground","shared-set",()=>effectColour("text.color",ink))
  assert.deepEqual(foreground.sharedDesigns[design].fields["text.color"],ink)
  const shadow=await transact("Choose independent source-pass colour","shared-set",()=>effectColour("header.passColor",shade))
  assert.deepEqual(shadow.sharedDesigns[design].fields["header.passColor"],shade)
  const regions=[[0.5,0,1,0.22],[0.5,0.24,1,0.48]]
  async function bounds(){
    return until(async()=>{
      const result=await Promise.all(regions.map(box=>effectInk([ink,shade],box)))
      return result.every(pair=>pair.every(p=>p && p.count>4)) && result
    },"Find both separate ink passes on the original and copied heading")
  }
  async function isolatedForeground(label){
    const hidden=[...shade.slice(0,3),0]
    const state=await transact("Isolate foreground at "+label,"shared-set",()=>effectColour("header.passColor",hidden))
    assert.deepEqual(state.sharedDesigns[design].fields["header.passColor"],hidden)
    for(const region of regions){
      const [front,shadow]=await effectInk([ink,shade],region)
      assert.ok(front && front.count>4)
      assert.equal(shadow,null)
    }
    const capture=await captureEffect("heading-foreground-"+label)
    const restored=await transact("Restore both shadow passes at "+label,"shared-set",()=>button(page,"Undo").click(),-1)
    assert.deepEqual(restored.sharedDesigns[design].fields["header.passColor"],shade)
    return capture
  }
  const extent=({left,top,right,bottom})=>[left,top,right,bottom]
  const before=await bounds(), beforeCapture=await captureEffect("heading-full-passes")
  const foregroundCaptures=[await isolatedForeground("initial")]
  for(const pair of before)assert.ok(pair[1].left<pair[0].left && pair[1].bottom>pair[0].bottom)
  for(const key of ["text.color","header.passColor"])observeEffects(owners,key,"normal","shared-definition",["control","setter","single-commit","effective-value","design"])
  const genericBefore=(await captionSamples())[1]
  let previous=before
  for(const [key,value] of [["header.passX",-27.13],["header.passY",23.25]]){
    const input=effectRow(key).locator('[data-slot="number-field-input"]'),bytes=await record()
    await input.fill("17000");assert.equal(await input.getAttribute("aria-invalid"),"true");await input.press("Escape")
    assert.deepEqual(await record(),bytes)
    const result=await transact("Move just the "+key+" source pass on both headings","shared-set",()=>sizeById(key,value))
    assert.equal(result.sharedDesigns[design].fields[key],value)
    for(const id of owners)assert.equal(result.overrides[id][key],undefined)
    const current=await bounds()
    for(const [i,pair] of current.entries()){
      assert.deepEqual(extent(pair[0]),extent(previous[i][0]),"Keep foreground bounds fixed on "+owners[i])
      assert.ok(key==="header.passX"?pair[1].left<previous[i][1].left-10:pair[1].bottom>previous[i][1].bottom+10)
    }
    // The shadow changes the colour of antialiased edges in the composite.
    // Compare the entire foreground raster with that pass transparent.
    const foreground=await isolatedForeground(key.slice(-1).toLowerCase())
    assert.equal(foreground.sha256,foregroundCaptures[0].sha256,"Both foregrounds keep every pixel at "+key)
    foregroundCaptures.push(foreground)
    previous=current
    observeEffects(owners,key,"normal","shared-definition",["control","setter","single-commit","effective-value","design","cancel","invalid-recovery"])
  }
  const moved=await bounds(), movedCapture=await captureEffect("heading-shifted-passes")
  for(const [i,pair] of moved.entries()){
    assert.deepEqual(extent(pair[0]),extent(before[i][0]),"Moving a shadow leaves the foreground bounds fixed")
    assert.ok(pair[1].left<before[i][1].left-10 && pair[1].bottom>before[i][1].bottom+10)
  }
  assert.equal((await captionSamples())[1],genericBefore,"Generic linked Text keeps its own glyph paint")
  const bytes=await record()
  const paintState=()=>effectCanvas().evaluate(canvas=>({...canvas.dataset}))
  const savedView=await paintState()
  evidence.step="Reopen the saved heading passes"
  await editor.close();await open(false);await select(heading);await enterSharedScope()
  await checkNumericPair("Pass Offset",["Heading Shadow X","Heading Shadow Y"])
  assert.deepEqual(await record(),bytes)
  const reopened=await bounds(), reopenCapture=await captureEffect("heading-reopened-passes")
  evidence.checks.push({action:"Compare both painted headings after reopen",moved,reopened,movedCapture,reopenCapture,
    savedView,reopenedView:await paintState()})
  assert.deepEqual(reopened,moved,"Both headings restore their saved foreground and shadow geometry")
  await until(async()=>await designRaster(page)===movedCapture.sha256,"Reopen restores the saved heading raster")
  for(const id of [...owners,generic])assert.equal((await saved()).overrides[id]["core.shared"],design)
  observeEffects([...owners,generic],"core.shared","normal","instance",["reopen"])
  for(const key of ["text.color","header.passColor","header.passX","header.passY"])observeEffects(owners,key,"normal","shared-definition",["reopen"])
  for(const key of ["header.passX","header.passY"])observeEffects(owners,key,"normal","shared-definition",["sibling-preserved"])
  for(const key of ["header.passY","header.passX"]){
    const restored=await transact("Reset shared "+key,"shared-reset",()=>effectRow(key).getByRole("button",{name:/^Reset /}).click())
    assert.equal(restored.sharedDesigns[design].fields[key],base[key])
  }
  assert.deepEqual(await bounds(),before)
  for(const key of ["header.passX","header.passY"])observeEffects(owners,key,"normal","shared-definition",["scoped-reset"])
  evidence.checks.push({id:"source-heading-passes",heading,copy,generic,design,before,moved,beforeCapture,movedCapture,foregroundCaptures})
}

async function journey(){
  const first=await insert("Menu Text Button")
  await manage(first)
  await field("New Design Name").fill("Studio Lettering")
  const created=await transact("Create an unused definition","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  const original=created.sharedDesigns[design].baseline["text.size"]
  assert.ok(!created.overrides[first]["core.shared"])
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.ok(await page.getByText("No captions use this design.",{exact:true}).isVisible())
  await leave()
  await button(page,"Return to Properties").click()
  const beforeBrowse=await record()
  await choose("Shared Design","Studio Lettering")
  assert.deepEqual(await record(),beforeBrowse)
  const linked=await transact("Apply a compatible definition","shared-apply",()=>button(page,"Apply Shared Design").click())
  assert.equal(linked.overrides[first]["core.shared"],design)
  const beforeWidth=await width(first)
  const second=await insert("Add linked Studio Lettering")
  assert.equal((await saved()).overrides[second]["core.shared"],design)
  const secondBefore=await width(second)
  await select(peer)
  const peerBefore=await width(peer)
  await select(first)
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.equal(await page.getByRole("list",{name:"Shared Design Uses"}).getByRole("listitem").count(),2)
  const beforeScale=await record()
  const horizontal="Horizontal Font Scale"
  await checkNumericPair("Font Scale",[horizontal,"Vertical Font Scale"])
  const input=field(horizontal)
  await input.fill("1.246")
  const scaledWidth=await until(async()=>{const w=await width(first);return w>beforeWidth && w},"shared horizontal scale preview")
  assert.deepEqual(await record(),beforeScale)
  await input.press("Escape")
  await until(async()=>await width(first)===beforeWidth,"cancel horizontal scale")
  const scaled=await transact("Set linked horizontal scale","shared-set",()=>size(horizontal,"1.246"))
  assert.equal(scaled.sharedDesigns[design].fields["text.scaleX"],1.25)
  for(const owner of [first,second])assert.equal(scaled.overrides[owner]["text.scaleX"],undefined)
  await until(async()=>await width(first)===scaledWidth,"committed horizontal scale")
  await transact("Restore shared horizontal scale","shared-reset",()=>button(page,"Reset "+horizontal+" to Creation Defaults").click())
  await until(async()=>await width(first)===beforeWidth,"horizontal scale creation baseline")
  const beforeDraft=await record()
  await revealFont("Font Size")
  await field("Font Size").fill("27.456")
  const previewWidth=await until(async()=>{const actual=await width(first);return actual>beforeWidth && actual},"normalized shared preview")
  assert.deepEqual(await record(),beforeDraft)
  await field("Font Size").press("Escape")
  await until(async()=>await width(first)===beforeWidth,"cancelled shared preview")
  await field("Font Size").fill("100000")
  await until(async()=>await field("Font Size").getAttribute("aria-invalid")==="true","out-of-range draft")
  assert.equal(await width(first),beforeWidth)
  assert.deepEqual(await record(),beforeDraft)
  await field("Font Size").press("Escape")
  const propagated=await transact("Set definition Font Size","shared-set",()=>size("Font Size","27.456"))
  assert.equal(propagated.sharedDesigns[design].fields["text.size"],27.46)
  assert.deepEqual(propagated.overrides,JSON.parse(beforeDraft).overrides)
  await expectValue("Font Size","27.46")
  await until(async()=>await width(first)===previewWidth,"committed shared preview")
  const canvas=page.locator("canvas.design-surface")
  const priorZoom=await canvas.getAttribute("data-zoom")
  await chooseZoom(page,75)
  await leave()
  assert.equal(await tree(first).getAttribute("aria-selected"),"true")
  await until(async()=>await canvas.getAttribute("data-zoom")===priorZoom,"restored instance camera")
  await selectedMetrics(first,second)
  await selectedColours(first,second)
  await select(second)
  await expectValue("Font Size","27.46")
  await until(async()=>await width(second)>secondBefore,"second caption inherited new size")
  await select(peer)
  assert.equal(await width(peer),peerBefore)
  await select(first)
  const normalRaster=await designRaster(page)
  await button(page,"Edit Shared").click()
  const face=await transact("Edit the shared exact face","shared-set",()=>choose("Font Family","Pricedown Light"))
  assert.match(face.sharedDesigns[design].fields["text.face"],/^font:[0-9a-f]{64}:0$/)
  await until(async()=>await designRaster(page)!==normalRaster,"inherited face painted")
  await state("Selected")
  const stateSize=await transact("Set selected state size","shared-set",()=>size("Selected Font Size","33"))
  assert.equal(stateSize.sharedDesigns[design].fields["state.selected.text.size"],33)
  for(const inherited of ["Hovered","Pressed"]){
    await state(inherited)
    await expectValue(inherited+" Font Size","33")
    await expectValue(inherited+" Font Family","Pricedown Light")
  }
  await state("Selected")
  await leave()
  await select(second)
  await expectValue("Font Family","Pricedown Light")
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Selected",exact:true}).click()
  await button(page,"Appearance States").click()
  await state("Selected")
  await expectValue("Selected Font Size","33")
  await select(first)
  await expectValue("Font Family","Pricedown Light")
  const override=await transact("Set local Font Size","set",()=>size("Font Size","23"))
  assert.equal(override.overrides[first]["text.size"],23)
  assert.equal(override.overrides[second]["text.size"],undefined)
  const reset=await transact("Reset local Font Size to Shared","reset",()=>resetSharedMetric("Font Size","Reset to Shared"))
  assert.equal(reset.overrides[first]["text.size"],undefined)
  await expectValue("Font Size","27.46")
  await transact("Undo scoped reset","reset",()=>button(page,"Undo").click(),-1)
  await expectValue("Font Size","23")
  await transact("Redo scoped reset","reset",()=>button(page,"Redo").click())
  await expectValue("Font Size","27.46")
  const defaulted=await transact("Reset local Font Size to Creation Defaults","reset",()=>resetSharedMetric("Font Size","Reset to Creation Defaults"))
  assert.equal(defaulted.overrides[first]["text.size"],original)
  await expectValue("Font Size",String(original))
  await transact("Reveal current Shared value","reset",()=>resetSharedMetric("Font Size","Reset to Shared"))
  const savedBeforeReconnect=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),savedBeforeReconnect)
  await select(first)
  await expectValue("Font Size","27.46")
  await select(second)
  await expectValue("Font Size","27.46")
  const appearance=await width(second)
  const detached=await transact("Detach without changing appearance","shared-detach",()=>button(properties(),"Detach Shared Design").click())
  assert.equal(detached.overrides[second]["core.shared"],undefined)
  assert.equal(detached.overrides[second]["text.size"],27.46)
  assert.equal(await width(second),appearance)
  const source=menu+"/entry/0"
  await select(source)
  const sourceWidth=await width(source)
  await choose("Shared Design","Studio Lettering")
  const linkedSource=await transact("Apply to a source-backed caption","shared-apply",()=>button(page,"Apply Shared Design").click())
  const sourceKey=linkedSource.overrides[source]["text.sharedCaptionKey"]
  assert.match(sourceKey,/^S[0-9A-F]{6}$/)
  assert.deepEqual(linkedSource.overrides[source],{"core.shared":design,"text.sharedCaptionKey":sourceKey})
  for(const [other,fields] of Object.entries(linkedSource.overrides)){
    if(other!==source)assert.notEqual(fields["text.sharedCaptionKey"],sourceKey,"Each linked occurrence owns its wording key")
  }
  await expectValue("Font Family","Pricedown Light")
  await expectValue("Font Size","27.46")
  const linkedWidth=await width(source)
  assert.notEqual(linkedWidth,sourceWidth,"The linked source adopts the shared caption and typography")
  const resetSource=await transact("Reset source Font Size to Original","reset",()=>resetSharedMetric("Font Size","Reset to Original"))
  assert.equal(resetSource.overrides[source]["text.size"],resetSource.originals[source]["text.size"])
  await expectValue("Font Size",String(resetSource.originals[source]["text.size"]))
  assert.notEqual(await width(source),linkedWidth,"Resetting only the size reflows the same linked wording")
  assert.equal(resetSource.overrides[source]["text.sharedCaptionKey"],sourceKey)
  await transact("Reveal Shared value on source caption","reset",()=>resetSharedMetric("Font Size","Reset to Shared"))
  await expectValue("Font Size","27.46")
  await select(first)
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  await button(page.getByRole("list",{name:"Shared Design Uses"}),"Start Game").click()
  await until(async()=>await tree(source).getAttribute("aria-selected")==="true","selected source use")
  assert.equal(await page.getByRole("tab",{name:"Main Menu",exact:true}).getAttribute("aria-selected"),"true")
  await leave()
  await until(async()=>await tree(first).getAttribute("aria-selected")==="true","restored original scope selection")
  evidence.checks.push(
    {id:"property-observations",owner:source,field:"core.shared",state:"normal",scope:"instance",
      verified:["compatible association","no implicit apply","exact face and size inherited"]},
    {id:"property-observations",owner:source,field:"text.size",state:"normal",scope:"shared-definition",
      verified:["shared size propagation","measured reflow","Reset to Original","Reset to Shared"]},
    {id:"property-observations",owner:source,field:"text.face",state:"normal",scope:"shared-definition",
      verified:["exact shared face inheritance"]},
  )
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  await manage(second)
  await choose("Manage Shared Designs","Studio Lettering")
  assert.ok(await button(page,"Delete Shared Design").isDisabled())
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).waitFor({state:"hidden"})
    await button(page,"Edit Shared").focus()
    await page.keyboard.press("Shift+Tab")
    await page.keyboard.press("Tab")
    assert.ok(await button(page,"Edit Shared").evaluate(node=>node===document.activeElement && node.matches(":focus-visible")))
    assert.notEqual(await button(page,"Edit Shared").evaluate(node=>getComputedStyle(node).boxShadow),"none")
    const file="shared-design-"+theme.toLowerCase()+".png"
    const png=await page.screenshot({path:path.join(run,file)})
    evidence.checks.push({action:"Keyboard focus in "+theme,theme,file,sha256:createHash("sha256").update(png).digest("hex")})
  }
  check("Reconnected with identical journal, preserved unlinked peer and guarded deletion")
}

async function maskPreviewContrast(locator){
  const png=await locator.screenshot()
  return locator.evaluate(async(_,encoded)=>{
    const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))
    const bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}))
    const {width,height}=bitmap
    const ctx=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true})
    ctx.drawImage(bitmap,0,0)
    bitmap.close()
    // Stay inside the rounded corners of the displayed thumbnail.
    const pixels=ctx.getImageData(2,2,width-4,height-4).data
    function linear(byte){
      const value=byte/255
      return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4
    }
    let darkest=1,lightest=0
    for(let i=0;i<pixels.length;i+=4){
      const light=0.2126*linear(pixels[i])+0.7152*linear(pixels[i+1])+0.0722*linear(pixels[i+2])
      darkest=Math.min(darkest,light)
      lightest=Math.max(lightest,light)
    }
    return (lightest+0.05)/(darkest+0.05)
  },png.toString("base64"))
}

function restrictionContrast(reason){
  const option=reason.closest('[role="option"]'),popup=option.closest('[data-slot="combobox-content"]')
  const ctx=new OffscreenCanvas(1,1).getContext("2d",{willReadFrequently:true})
  function luminance(){
    const [r,g,b]=Array.from(ctx.getImageData(0,0,1,1).data.slice(0,3),byte=>{
      const value=byte/255
      return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4
    })
    return 0.2126*r+0.7152*g+0.0722*b
  }
  ctx.fillStyle=getComputedStyle(popup).backgroundColor
  ctx.fillRect(0,0,1,1)
  const background=luminance()
  for(let node=reason;node!==popup;node=node.parentElement)ctx.globalAlpha*=Number(getComputedStyle(node).opacity)
  ctx.fillStyle=getComputedStyle(reason).color
  ctx.fillRect(0,0,1,1)
  const foreground=luminance()
  return (Math.max(foreground,background)+0.05)/(Math.min(foreground,background)+0.05)
}

async function inspectorVisualPickers(){
  const panel=properties(),search=panel.getByLabel("Search Properties")
  const first=menu+"/entry/0",second=menu+"/entry/1"
  const faces=await fontLibrary.listFaces()
  const family=field("Font Family"),font=button(page,"Font")
  async function expanded(control,open,key="Enter"){
    if((await control.getAttribute("aria-expanded")==="true")!==open)await control.press(key)
    await until(async()=>await control.getAttribute("aria-expanded")===String(open),"Set disclosure "+open)
  }
  async function width(target){
    const current=(await panel.boundingBox()).width
    if(Math.abs(current-target)<=1)return
    const handle=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=handle.x+handle.width/2,y=handle.y+handle.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+current-target,y,{steps:8})
    await page.mouse.up()
    await until(async()=>Math.abs((await panel.boundingBox()).width-target)<=1,"Resize inspector to "+target)
  }
  async function ink(locator){
    await locator.waitFor({state:"visible"})
    return until(()=>locator.evaluate(canvas=>{
      const data=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data
      return data.some((value,i)=>i%4===3 && value>0) && canvas.toDataURL()
    }),"Exact resource painted")
  }
  evidence.step="Compare Typography, Appearance and nested Font in both themes"
  await select(first)
  const pristine=await record()
  const initialWidth=(await panel.boundingBox()).width
  const typography=button(page,"Typography"),appearance=button(page,"Appearance")
  await expanded(typography,true)
  await expanded(appearance,true,"Space")
  await expanded(button(page,"Position"),false)
  await expanded(button(page,"Layout"),false)
  await expanded(button(page,"Content"),false)
  await expanded(font,true)
  await checkNumericPair("Font Scale",["Horizontal Font Scale","Vertical Font Scale"])
  evidence.disclosureProbes=[]
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    for(const pixels of [520,320]){
      await width(pixels)
      async function hoveredStyle(target,phase){
        const probe=await target.evaluate(node=>{
          const style=getComputedStyle(node),rect=node.getBoundingClientRect()
          const name=element=>element?.getAttribute("aria-label") || element?.getAttribute("data-slot") || element?.tagName
          return {style:{cursor:style.cursor,decoration:style.textDecorationLine},label:node.textContent.trim(),
            hovered:node.matches(":hover"),focusVisible:node.matches(":focus-visible"),active:name(document.activeElement),
            bounds:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},
            hoveredElements:[...document.querySelectorAll(":hover")].slice(-4).map(name),
            centerHit:name(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))}
        })
        evidence.disclosureProbes.push({theme,pixels,phase,...probe})
        return probe.style
      }
      await font.hover()
      assert.deepEqual(await hoveredStyle(font,"Font pointer hover"),{cursor:"pointer",decoration:"none"})
      await typography.hover()
      const hover=await hoveredStyle(typography,"Typography pointer hover")
      assert.deepEqual(hover,{cursor:"pointer",decoration:"none"})
      await panel.getByLabel("Search Properties").hover()
      await typography.focus()
      await page.keyboard.press("Tab")
      await page.keyboard.press("Shift+Tab")
      const header=await typography.evaluate(node=>{
        const rect=node.getBoundingClientRect(),icon=[...node.querySelectorAll("svg")].find(el=>el.getBoundingClientRect().width)
        const style=getComputedStyle(node),section=node.closest('[data-slot="accordion-item"]')
        const body=getComputedStyle(section.querySelector(':scope > [data-slot="accordion-content"]'))
        return {left:rect.left,iconLeft:icon.getBoundingClientRect().left,background:style.backgroundColor,body:body.backgroundColor,
          border:Math.max(parseFloat(getComputedStyle(section).borderTopWidth),parseFloat(body.borderTopWidth)),gap:parseFloat(getComputedStyle(section).marginBlockStart),
          size:parseFloat(style.fontSize),focus:node.matches(":focus-visible"),ring:style.boxShadow,
          focusIcon:getComputedStyle(icon).backgroundColor,keyboard:style.textDecorationLine}
      })
      evidence.disclosureProbes.push({theme,pixels,phase:"Typography keyboard focus",...header})
      assert.ok(header.focus && header.keyboard.includes("underline") && header.ring==="none" && header.iconLeft-header.left<18)
      assert.notEqual(header.focusIcon,header.background)
      await typography.hover()
      assert.deepEqual(await hoveredStyle(typography,"Typography keyboard focus and pointer hover"),{cursor:"pointer",decoration:"none"})
      const hoveredFocus=await typography.evaluate(node=>{
        // Chromium snaps a one-CSS-pixel outline to the display's physical pixels.
        const reference=document.createElement("span")
        reference.style.cssText="position:fixed;visibility:hidden;outline:1px solid"
        document.body.append(reference)
        const expected=getComputedStyle(reference).outlineWidth
        reference.remove()
        const style=getComputedStyle(node)
        return {focused:node.matches(":focus-visible"),outline:style.outlineStyle,width:style.outlineWidth,expected}
      })
      assert.ok(hoveredFocus.focused && hoveredFocus.outline==="solid" && hoveredFocus.width===hoveredFocus.expected,JSON.stringify(hoveredFocus))
      await panel.getByLabel("Search Properties").hover()
      assert.equal(header.body,header.background)
      assert.ok(header.border===0 && header.gap>=6)
      assert.equal(await appearance.getAttribute("aria-expanded"),"true")
      const collapsed=await button(page,"Position").evaluate(node=>getComputedStyle(node).backgroundColor)
      assert.notEqual(header.background,collapsed)
      assert.equal(await panel.locator('[data-property-id="text.face"] canvas[data-font-sample]').count(),1)
      assert.equal(await family.evaluate(node=>getComputedStyle(node).fontFamily),await search.evaluate(node=>getComputedStyle(node).fontFamily))
      const aligned=await panel.evaluate(node=>{
        const fontTrigger=node.querySelector('.property-compound-trigger[aria-label="Font"]')
        const fontFields=document.getElementById(fontTrigger.getAttribute("aria-controls"))
        const rows=[...fontFields.querySelectorAll(".property-row"),...node.querySelectorAll('[data-property-id="text.font"], [data-property-id="text.scaleX"], [data-property-id="text.scaleY"]')]
        return rows.map(row=>{
          const label=row.querySelector('[data-slot="field-label"]'),style=getComputedStyle(label)
          const box=label.getBoundingClientRect(),bounds=row.getBoundingClientRect()
          const value=row.querySelector('.property-value-action, [data-property-readout]').getBoundingClientRect()
          const body=row.closest(".property-compound-body")?.getBoundingClientRect()
          return {name:label.innerText,size:parseFloat(style.fontSize),labelHeight:box.height,line:parseFloat(style.lineHeight),
            inFont:fontFields.contains(row),top:bounds.top,bottom:bounds.bottom,valueLeft:value.left,valueRight:value.right,
            full:Math.abs(value.left-bounds.left)<=1 && Math.abs(value.right-bounds.right)<=1,
            contained:!body || bounds.top>=body.top-1 && bounds.bottom<=body.bottom+1,
            stacked:value.top-box.bottom>=-0.5 && value.top-box.bottom<=9 && Math.abs(value.left-box.left)<=1}
        })
      })
      assert.deepEqual(aligned.map(row=>row.name),["Family","Weight","Style","Size","Style Preset","Scale X","Scale Y"])
      assert.ok(aligned.every(row=>row.labelHeight<=row.line+1 && row.size<header.size && row.contained),JSON.stringify(aligned))
      assert.ok(aligned.slice(1,-1).every((row,i)=>row.top>=aligned[i].bottom-1),JSON.stringify(aligned))
      const fontRows=aligned.filter(row=>row.inFont)
      assert.equal(fontRows.length,4)
      for(const row of fontRows){
        assert.ok(row.stacked && row.full,JSON.stringify(row))
        assert.ok(Math.abs(row.valueLeft-fontRows[0].valueLeft)<=1 && Math.abs(row.valueRight-fontRows[0].valueRight)<=1,JSON.stringify(fontRows))
      }
      assert.ok(aligned.find(row=>row.name==="Style Preset").stacked)
      const [scaleX,scaleY]=aligned.slice(-2)
      assert.ok(scaleX.stacked && scaleX.full && scaleY.stacked && scaleY.full)
      assert.ok(Math.abs(scaleX.top-scaleY.top)<=1 && scaleX.valueRight<scaleY.valueLeft)
      const geometry=await panel.evaluate(node=>({width:node.getBoundingClientRect().width,overflow:node.scrollWidth-node.clientWidth}))
      assert.ok(geometry.overflow<=1)
      const capture=path.join(run,`inspector-${theme.toLowerCase()}-${pixels}.png`)
      await button(page,"Content").evaluate(node=>node.scrollIntoView({block:"start"}))
      function visible(control){
        return control.evaluate(node=>{
          const clip=node.closest('[data-slot="scroll-area-viewport"]').getBoundingClientRect()
          const box=node.getBoundingClientRect()
          return box.top>=clip.top-1 && box.bottom<=clip.bottom+1 && box.left>=clip.left-1 && box.right<=clip.right+1
        })
      }
      assert.ok((await Promise.all([button(page,"Content"),typography,font].map(visible))).every(Boolean),
        "Content, Typography and the nested Font heading share the capture")
      const keyboardCapture=path.join(run,`inspector-keyboard-${theme.toLowerCase()}-${pixels}.png`)
      await panel.screenshot({path:keyboardCapture})
      await panel.locator(".property-owner h2").click()
      await button(page,"Content").evaluate(node=>node.scrollIntoView({block:"start"}))
      assert.equal(await typography.evaluate(node=>node.matches(":focus-visible")),false)
      await panel.screenshot({path:capture})
      for(const control of [family,field("Font Weight"),field("Font Style"),field("Font Size"),appearance]){
        await control.evaluate(node=>node.scrollIntoView({block:"nearest"}))
        assert.ok(await visible(control),"Every Font control and the adjacent Appearance section can be scrolled fully into view")
      }
      const appearanceCapture=path.join(run,`inspector-appearance-${theme.toLowerCase()}-${pixels}.png`)
      await panel.screenshot({path:appearanceCapture})
      evidence.checks.push({action:"Tonal sections, responsive font fields, stacked scale, plain selected font and keyboard cue",theme,pixels,
        geometry,aligned,header,collapsed,hover,capture:path.basename(capture),keyboardCapture:path.basename(keyboardCapture),appearanceCapture:path.basename(appearanceCapture)})
      const committedFace=await family.inputValue()
      const selectedName=await family.getAttribute("title")
      assert.ok(selectedName.includes(committedFace))
      await family.click()
      await family.fill("Pricedown")
      const list=page.getByRole("listbox")
      const selected=list.getByRole("option",{name:selectedName,exact:true,selected:true})
      assert.ok(await selected.locator("svg.lucide-check").isVisible())
      const selectedInk=await ink(selected.locator("canvas"))
      const thin=list.getByRole("option",{name:"Pricedown Thin",exact:true})
      await thin.hover()
      assert.notEqual(await ink(thin.locator("canvas")),selectedInk)
      const nameBox=thin.locator('.font-choice-preview > span')
      assert.equal(await nameBox.innerText(),"Pricedown Thin")
      assert.ok(await nameBox.evaluate(node=>node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1))
      const popup=await list.boundingBox(),viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}))
      assert.ok(popup.x>=-1 && popup.x+popup.width<=viewport.width+1)
      const choices=path.join(run,`font-options-${theme.toLowerCase()}-${pixels}.png`)
      await list.screenshot({path:choices})
      await family.fill("Kaushan")
      const script=list.getByRole("option",{name:"Kaushan Script Regular",exact:true})
      await ink(script.locator("canvas"))
      assert.match(await script.innerText(),/Kaushan Script Regular/)
      await family.press("Escape")
      await until(async()=>await family.inputValue()===committedFace,"Restore committed face after browsing")
      assert.deepEqual(await record(),pristine)
      evidence.checks.push({action:"Selected, open and searching exact face picker",theme,pixels,popup,visibleName:await family.inputValue(),capture:path.basename(choices)})
    }
  }
  const beforeBrowse=await family.inputValue()
  const selectedName=await family.getAttribute("title")
  await family.click()
  await family.fill("Pricedown")
  const currentOption=page.getByRole("option",{name:selectedName,exact:true})
  assert.equal(await currentOption.getAttribute("aria-selected"),"true")
  assert.ok(await currentOption.locator('svg.lucide-check').isVisible())
  const regular=page.getByRole("option",{name:"Pricedown Regular",exact:true})
  const black=page.getByRole("option",{name:"Pricedown Black",exact:true})
  const a=await ink(regular.locator("canvas")),b=await ink(black.locator("canvas"))
  assert.notEqual(a,b)
  await regular.hover()
  await family.fill("Kaushan")
  const script=page.getByRole("option",{name:"Kaushan Script Regular",exact:true})
  await ink(script.locator("canvas"))
  assert.match(await script.innerText(),/Kaushan Script/)
  await family.press("Escape")
  const escapeValue=await family.inputValue()
  await until(async()=>await family.inputValue()===beforeBrowse,"Restore the committed Font Family when the list closes")
  evidence.checks.push({action:"Cancelled filter and restored committed face",duringClose:escapeValue,afterClose:await family.inputValue()})
  assert.deepEqual(await record(),pristine)
  check("Plain selected name, distinct in-menu rasters, decorative label, legible search and write-free Escape")
  assert.equal(await button(panel,"Edit Font").count(),0)
  assert.equal(await page.getByRole("dialog",{name:"Font",exact:true}).count(),0)
  assert.equal(await page.getByRole("combobox",{name:"Font Family",exact:true}).count(),1)
  await ink(panel.locator('[data-property-id="text.face"] [data-font-sample]'))
  await field("Font Size").press("Escape")
  await until(()=>font.evaluate(node=>node===document.activeElement),"Return focus to the Font disclosure")
  await expanded(font,false)
  await search.fill("Font Weight")
  await field("Font Weight").waitFor({state:"visible"})
  await search.fill("")
  assert.equal(await font.getAttribute("aria-expanded"),"false")
  assert.deepEqual(await record(),pristine)
  check("One inline editor with a specimen, focus return and restored disclosure after search")
  await expanded(font,true)
  const assigned=await transact("Choose Kaushan Script on the first caption","set",()=>choose("Font Family","Kaushan Script Regular"))
  const scriptFace=faces.find(face=>face.family==="Kaushan Script" && face.style==="Regular").id
  assert.equal(assigned.overrides[first]["text.face"],scriptFace)
  await until(async()=>await family.inputValue()==="Kaushan Script Regular","Show the newly selected face in Studio text")
  assert.equal(await panel.locator('[data-property-id="text.face"] canvas[data-font-sample]').count(),1)
  const chosen=await designRaster(page)
  await transact("Undo family","set",()=>button(page,"Undo").click(),-1)
  await transact("Redo family","set",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),chosen)
  await tree(second).click({modifiers:["Control"]})
  await panel.getByRole("heading",{name:"2 Elements Selected"}).waitFor()
  await search.fill("Font")
  assert.match(await font.getAttribute("aria-description")??await panel.locator(".property-summary").first().innerText(),/Mixed/)
  const sizeResult=await transact("Assign common selection font size","set",()=>size("Font Size","24.125"))
  for(const id of [first,second])assert.equal(sizeResult.overrides[id]["text.size"],24.13)
  assert.equal(sizeResult.overrides[first]["text.face"],scriptFace)
  assert.equal(sizeResult.overrides[second]?.["text.face"],undefined)
  await state("Focused")
  await transact("Assign exact focused faces across both captions","set",()=>choose("Focused Font Family","Pricedown Black"))
  await select(menu+"/image/vc_logo")
  await search.fill("Image")
  const img=field("Image"),mask=field("Mask")
  const selectedImage=panel.locator('[data-property-id="sp.menu.logo.texture"] .picker-selected-thumbnail canvas')
  await ink(selectedImage)
  await search.fill("Mask")
  await ink(panel.locator('[data-property-id="image.mask"] .picker-selected-thumbnail canvas'))
  const beforeMask=await record()
  await mask.click()
  const maskOption=page.getByRole("option",{name:"Vice City Logo Mask",exact:true})
  await ink(maskOption.locator("canvas"))
  await page.getByRole("option",{name:"No Mask",exact:true}).hover()
  await mask.press("Escape")
  assert.deepEqual(await record(),beforeMask)
  await transact("Clear source mask","set",()=>choose("Mask","No Mask"))
  await search.fill("Image")
  const beforeImage=await record()
  const originalImageLabel=await img.inputValue()
  await img.fill("Background")
  const background=page.getByRole("option",{name:"Background",exact:true})
  await ink(background.locator("canvas"))
  await background.hover()
  await img.press("Escape")
  await until(async()=>await img.getAttribute("aria-expanded")==="false" && await img.inputValue()===originalImageLabel,"Restore the selected logo after cancelling Background")
  assert.deepEqual(await record(),beforeImage)
  await img.click()
  await img.fill("Background")
  const optionId=await background.getAttribute("id")
  if(await img.getAttribute("aria-activedescendant")!==optionId)await img.press("ArrowDown")
  await until(async()=>await img.getAttribute("aria-activedescendant")===optionId,"Keyboard highlight the replacement raster")
  await transact("Accept alternative frontend raster","set",()=>img.press("Enter"))
  await ink(panel.locator('[data-property-id="sp.menu.logo.texture"] .picker-selected-thumbnail canvas[data-resource-preview="FRONTEN1/background"]'))
  await transact("Undo alternative raster","set",()=>button(page,"Undo").click(),-1)
  await transact("Restore the source mask","set",()=>button(page,"Undo").click(),-1)
  const imageBytes=await record()
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    for(const pixels of [520,320]){
      await width(pixels)
      for(const [name,control,expected,kind] of [["Image",img,"Vice City Logo","image"],["Mask",mask,"Vice City Logo Mask","mask"]]){
        await search.fill(name)
        await until(async()=>await control.inputValue()===expected,"Show the source "+name)
        const row=panel.locator('[data-property-id="'+(kind==="mask"?"image.mask":"sp.menu.logo.texture")+'"]')
        const closedPreview=row.locator(`.picker-selected-thumbnail canvas[data-preview-kind="${kind}"]`)
        await ink(closedPreview)
        const maskContrast={}
        if(kind==="mask")maskContrast.closed=await maskPreviewContrast(closedPreview)
        await control.click()
        const list=page.getByRole("listbox")
        const selected=list.getByRole("option",{name:expected,exact:true})
        const optionPreview=selected.locator("canvas")
        await ink(optionPreview)
        if(kind==="mask")maskContrast.selected=await maskPreviewContrast(optionPreview)
        assert.ok(await selected.locator("svg.lucide-check").isVisible())
        const filename=`${kind}-options-${theme.toLowerCase()}-${pixels}.png`
        await list.screenshot({path:path.join(run,filename)})
        await control.fill(kind==="mask"?"Mouse Mask":"Background")
        const alternative=list.getByRole("option",{name:kind==="mask"?"Mouse Mask":"Background",exact:true})
        const incompatiblePreview=alternative.locator("canvas")
        await ink(incompatiblePreview)
        assert.equal(await alternative.getAttribute("aria-disabled"),"true")
        if(kind==="mask"){
          maskContrast.disabled=await maskPreviewContrast(incompatiblePreview)
          for(const [state,ratio] of Object.entries(maskContrast))
            assert.ok(ratio>=3,`${theme} ${pixels}px ${state} mask thumbnail contrast ${ratio}`)
        }
        const reason="The mask must match the source raster dimensions."
        assert.equal(await alternative.getAttribute("aria-description"),reason)
        const note=alternative.getByText(reason,{exact:true})
        await note.waitFor({state:"visible"})
        const reasonContrast=await note.evaluate(restrictionContrast)
        assert.ok(reasonContrast>=4.5,`${theme} ${kind} restriction contrast ${reasonContrast}`)
        await control.press("Escape")
        await until(async()=>await control.inputValue()===expected,"Restore "+name+" after filtering")
        assert.deepEqual(await record(),imageBytes)
        evidence.checks.push({action:"Registered resource, selected indicator, matching thumbnail and incompatible search result",theme,pixels,kind,reasonContrast,...(kind==="mask"?{maskContrast}:{}),capture:filename})
      }
    }
  }
  await width(initialWidth)
  const finalBytes=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),finalBytes)
  check("Image and mask option and closed thumbnails, browse cancellation, single journal commits and exact reopen")
}

try {
  const parent=await parentJournal()
  const [message]=await Promise.race([once(messages,"line"),closed.then(code=>{
    throw Error("QA fixture exited "+code+": "+errors)
  })])
  ;({path:installation}=JSON.parse(message))
  await open(true)
  if(inspectorJourney)await inspectorVisualPickers()
  else if(headingJourney)await headingPasses()
  else if(focusedShared){
    const linked=await linkedCaptions()
    if(effectsJourney)await sharedCaptionEffects(linked)
    else if(exactFaceJourney)await sharedExactFaces(linked)
    else if(layoutJourney)await sharedDefinitionLayout(linked)
    else if(fontHitJourney)await sharedFontHit(linked)
    else await sharedDefinitionMetrics(linked)
  }
  else if(focusedMetrics){
    const store=await saved()
    const owners=Object.keys(store.overrides).filter(id=>store.overrides[id]["core.instance"]?.preset==="menu-text-button")
    assert.equal(owners.length,2)
    await selectedMetrics(...owners)
    await selectedColours(...owners)
  }else if(!process.argv.includes("--shared-heading-paint")) await journey()
  if(!focusedShared && !inspectorJourney)await headingColour()
  await editor.close()
  assert.equal(evidence.gameplaySessionsStarted,0)
  assert.deepEqual(await parentJournal(),parent)
  evidence.outcome="Passed"
  delete evidence.step
} catch(error) {
  evidence.failure=String(error)
  evidence.inspectorFailure=await editorFailure(page).catch(error=>({error:String(error)}))
  console.error(evidence.step,evidence.failure)
  process.exitCode=1
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await closed!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=errors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
