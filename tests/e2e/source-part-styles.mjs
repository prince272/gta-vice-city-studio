import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"source-part-styles-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){
  const root=id===main+"/highlight/shadow"?tree(main+"/highlight"):null
  if(root && await root.getAttribute("aria-expanded")==="false")await root.locator(".disclosure").click()
  await tree(id).click();await search("")
}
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
const raster=()=>designRaster(page)
const same=(hash,label)=>until(async()=>await raster()===hash,label)
const option=value=>page.getByRole("option",{name:value,exact:true})
const number=id=>field(id).locator("input").first()
const colours={
  "sp.backdrop.textureTint":"Background Tint","sp.backdrop.frameTint":"Frame Tint",
  "sp.highlight.fill":"Fill Colour","surface.shadowColor":"Shadow Colour"
}
const samples={
  backdrop:{"motion.style":"Ease In-Out","sp.backdrop.fadeStep":35,"sp.backdrop.fadeInterval":15.25,
    "sp.backdrop.jitter":16,"sp.backdrop.textureTint":[190,83,70,255],"sp.backdrop.frameTint":[39,79,120,255],"surface.opacity":0.75},
  highlight:{"motion.style":"Cut","sp.highlight.jitterX":21,"sp.highlight.jitterY":12,"sp.highlight.interval":24.75,
    "sp.highlight.step":67,"sp.highlight.fade":"Follow Menu Fade","surface.opacity":0.63,"sp.highlight.fill":[18,132,174,255]},
  "highlight/shadow":{"highlight.shadow":1,"surface.shadowOffsetX":6.75,"surface.shadowOffsetY":8.25,"surface.shadowColor":[180,25,90,255]},
  cursor:{"sp.cursor.width":59.5,"sp.cursor.height":43.75,"sp.cursor.hotX":6.25,"sp.cursor.hotY":7.75,
    "layout.maxWidth":95,"layout.maxHeight":79,"layout.minWidth":14,"layout.minHeight":12}
}
const names={"motion.style":"Animation Style","sp.highlight.fade":"Highlight Fade","highlight.shadow":"Shadow Visible",
  "sp.backdrop.fadeStep":"Fade Increment","sp.backdrop.fadeInterval":"Fade Threshold","sp.backdrop.jitter":"Random Target Span",
  "sp.highlight.jitterX":"Horizontal Random Span","sp.highlight.jitterY":"Vertical Random Span","sp.highlight.interval":"Move Threshold",
  "sp.highlight.step":"Move Increment","surface.opacity":"Opacity","sp.cursor.width":"Cursor Width","sp.cursor.height":"Cursor Height",
  "sp.cursor.hotX":"Hotspot X","sp.cursor.hotY":"Hotspot Y","surface.shadowOffsetX":"Shadow X Offset","surface.shadowOffsetY":"Shadow Y Offset",
  "layout.minWidth":"Min Width","layout.maxWidth":"Max Width","layout.minHeight":"Min Height","layout.maxHeight":"Max Height",...colours}
async function view(group,value){
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:group,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:value,exact:true}).click()
}
async function shared(owner){await select(owner);await button(page,"Edit Shared").click();await search("")}
const hex=()=>page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
function observe(owner,field,scope,verified,extra={}){
  evidence.checks.push({id:"property-observations",owner,field,scope,state:"normal",verified,...extra})
}
async function setStyle(owner,design,key,desired){
  const label=names[key]
  await search(label)
  const original=await lease.journal(),start=await raster()
  const common=["control","effective-value","single-commit","setter","sibling-preserved"]
  const control=field(key),read=()=>lease.store(),stored=state=>state.sharedDesigns[design].fields[key]
  let draft,after,actual=desired,listed=[]
  if(typeof desired==="string"){
    listed=key==="motion.style"?["Source Timing","Ease In-Out","Cut"]:["Settled Menu","Follow Menu Fade"]
    const combo=control.getByRole("combobox");await combo.click()
    for(const v of listed)assert.ok(await option(v).isEnabled())
    await page.keyboard.press("Escape");assert.deepEqual(await lease.journal(),original);common.push("cancel")
    await combo.click();after=await commit("Set "+label,"shared-set",()=>option(desired).click())
    actual=listed.indexOf(desired)
  }else if(key==="highlight.shadow"){
    after=await commit("Enable highlight shadow","shared-set",()=>control.getByRole("switch").press("Space"))
  }else if(Array.isArray(desired)){
    await button(control,label).click()
    const value=desired.map(channel=>channel.toString(16).padStart(2,"0")).join("")
    await hex().fill(value)
    after=await commit("Set "+label,"shared-set",()=>hex().press("Enter"))
    if(await hex().isVisible())await hex().press("Escape")
  }else{
    const input=number(key)
    const requested=key==="surface.opacity"?Math.round(desired*100):desired
    await input.fill("9999999");await input.press("Enter")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await input.press("Escape");assert.deepEqual(await lease.journal(),original);await same(start,"Reject "+label)
    await input.fill(String(requested));draft=await raster()
    await input.press("Escape");assert.deepEqual(await lease.journal(),original);await same(start,"Cancel "+label)
    common.push("invalid-recovery","cancel")
    await input.fill(String(requested));after=await commit("Set "+label,"shared-set",()=>input.press("Enter"))
  }
  assert.deepEqual(stored(after),actual)
  const before=JSON.parse(original);assert.deepEqual(before.overrides,after.overrides);assert.deepEqual(before.hierarchy,after.hierarchy)
  const painted=await raster()
  if(painted!==start)common.push("design")
  if(draft && draft===painted && draft!==start)common.push("preview")
  const reset=button(control,"Reset "+label+" to Creation Defaults")
  after=await commit("Reset "+label,"shared-reset",()=>reset.click());assert.equal(stored(after),undefined)
  await same(start,"Reset paint "+label)
  await commit("Undo "+label+" reset","shared-reset",()=>button(page,"Undo").click(),-1);await same(painted,"Undo "+label)
  await commit("Redo "+label+" reset","shared-reset",()=>button(page,"Redo").click());await same(start,"Redo "+label)
  await commit("Retain "+label,"shared-reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(stored(await read()),actual)
  return {owner,key,actual,facets:[...common,"scoped-reset","undo-redo"],extra:listed.length?{listedOptions:listed,options:[desired]}:{}}
}
async function sourceJourney(part,properties){
  const owner=main+"/"+part,name="Treatment "+part.replace("/"," ")
  await select(owner);await search("Shared Design")
  evidence.step="Find source-owned Shared Design for "+owner
  await until(async()=>await page.getByRole("combobox",{name:"Shared Design",exact:true}).count()===1,evidence.step)
  if(part==="cursor")await view("Game Cursor","Fixed Pointer")
  const design=await create(owner,name)
  await link(owner,name);await shared(owner)
  const initial=await lease.store()
  assert.deepEqual(initial.sharedDesigns[design].baseline,{})
  if(part==="highlight"){
    const before=await lease.journal(),jitter=button(page,"Highlight Jitter")
    assert.equal(await jitter.count(),0)
    assert.equal(await number("sp.highlight.jitterX").inputValue(),"10")
    assert.equal(await number("sp.highlight.jitterY").inputValue(),"7")
    await search("Highlight Jitter")
    assert.equal(await number("sp.highlight.jitterX").inputValue(),"10")
    assert.equal(await number("sp.highlight.jitterY").inputValue(),"7")
    assert.equal(await field("sp.highlight.interval").count(),0)
    await search("sp.highlight.jitterX")
    assert.equal(await number("sp.highlight.jitterX").inputValue(),"10")
    assert.equal(await field("sp.highlight.jitterY").count(),0)
    assert.deepEqual(await lease.journal(),before)
    evidence.checks.push({action:"Shared Highlight Jitter exposes both spans directly and supports axis search",owner})
  }
  const observations=[]
  for(const [key,value] of Object.entries(properties))observations.push(await setStyle(owner,design,key,value))
  const saved=await lease.journal(),ink=await raster()
  await editor.close();await open();await shared(owner);
  if(part==="cursor" && await canvas().getAttribute("data-pointer-shown")!=="true")await view("Game Cursor","Fixed Pointer")
  await same(ink,"Reconnect "+part)
  assert.deepEqual(await lease.journal(),saved)
  const after=await lease.store()
  for(const item of observations){
    assert.deepEqual(after.sharedDesigns[design].fields[item.key],item.actual)
    observe(owner,item.key,"shared-definition",[...item.facets,"reopen"],item.extra)
  }
  await instanceScope();await select(owner);await search("Shared Design")
  await commit("Detach "+part,"shared-detach",()=>button(page,"Detach Shared Design").click())
  assert.equal((await lease.store()).overrides[owner]["core.shared"],undefined);await same(ink,"Detached paint")
  await commit("Undo detach","shared-detach",()=>button(page,"Undo").click(),-1);await same(ink,"Return to linked paint")
  observe(owner,"core.shared","instance",["control","effective-value","setter","single-commit","undo-redo","reopen","sibling-preserved"])
}
try{
  await open()
  const stock=stockMainMenuRaster
  await same(stock,"Recorded stock menu raster");evidence.stockRaster=stock
  for(const [part,properties] of Object.entries(samples))await sourceJourney(part,properties)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"source-part-styles-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
