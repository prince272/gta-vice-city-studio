import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,chooseZoom,connect,designRaster,editorFailure,journal as parentJournal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output), area=path.basename(output,".json")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const focusedMetrics=process.argv.includes("--selection-typography")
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
const expectValue=(label,value)=>until(async()=>await field(label).inputValue()===value,label+" = "+value)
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
async function insert(label){
  await button(page,"Add Element").click()
  const state=await transact("Insert "+label,"insert",()=>button(page,label).click())
  const owner=state.history.at(-1).element
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","new caption selected")
  return owner
}
async function choose(label,text){
  await page.getByRole("combobox",{name:label,exact:true}).fill(text)
  await page.getByRole("option",{name:text,exact:true}).click()
}
async function size(label,value){
  await field(label).fill(value)
  await field(label).press("Enter")
}
async function state(label){
  await field("State").click()
  await page.getByRole("option",{name:label,exact:true}).click()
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
  async function previewSecond(sample){
    await select(second)
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    const item=page.getByRole("menuitemradio",{name:sample,exact:true})
    await item.click()
    await item.waitFor({state:"hidden"})
  }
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
    const restore=()=>(id==="text.size" || id==="text.scaleX")?resetSharedMetric(label,"Reset to Shared"):button(page,"Reset "+label+" to Creation").click()
    const restored=await transact("Restore both "+label,"reset",restore)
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
  assert.deepEqual(linkedSource.overrides[source],{"core.shared":design})
  await expectValue("Font Family","Pricedown Light")
  await expectValue("Font Size","27.46")
  await until(async()=>await width(source)!==sourceWidth,"source font reflow")
  const resetSource=await transact("Reset source Font Size to Original","reset",()=>resetSharedMetric("Font Size","Reset to Original"))
  assert.equal(resetSource.overrides[source]["text.size"],resetSource.originals[source]["text.size"])
  await expectValue("Font Size",String(resetSource.originals[source]["text.size"]))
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

try {
  const parent=await parentJournal()
  const [message]=await Promise.race([once(messages,"line"),closed.then(code=>{
    throw Error("QA fixture exited "+code+": "+errors)
  })])
  ;({path:installation}=JSON.parse(message))
  await open(true)
  if(focusedMetrics){
    const store=await saved()
    const owners=Object.keys(store.overrides).filter(id=>store.overrides[id]["core.instance"]?.preset==="menu-text-button")
    assert.equal(owners.length,2)
    await selectedMetrics(...owners)
    await selectedColours(...owners)
  }else if(!process.argv.includes("--shared-heading-paint")) await journey()
  await headingColour()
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
