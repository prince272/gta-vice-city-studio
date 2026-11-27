import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"button-artwork-composition-profile"))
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
async function sharedScope(){
  await search("Shared Design")
  await button(page,"Edit Shared").click()
}
async function instanceScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function add(preset){
  await select(main)
  await button(page,"Add Element").click()
  const added=await commit("Add "+preset,"insert",()=>elementOption(page,preset).click())
  return added.history.at(-1).element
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
const combo=label=>page.getByRole("combobox",{name:label,exact:true})
const option=name=>page.getByRole("option",{name,exact:true})
async function choose(label,name){
  await combo(label).click()
  await option(name).click()
}
async function assign(owner,name,label="Button Image"){
  await search("Button Image")
  return commit(owner+" "+label+" "+name,"set",()=>choose(label,name))
}
const frames=async()=>JSON.parse(await canvas().getAttribute("data-button-frames"))
const layouts=["Image Before Text","Image After Text","Image Above Text","Image Below Text","Overlay"]
const arrangement="Text and Image Layout",gap="Text and Image Spacing",tint="Image Tint"
const keys={[arrangement]:"button.arrange",[gap]:"button.gap",[tint]:"image.tint"}
const same=(hash,why)=>until(async()=>await designRaster(page)===hash,why)
async function different(hash,why){return until(async()=>{const next=await designRaster(page);return hash!==next && next},why)}
async function row(label,fieldId=keys[label]){
  evidence.step="Read "+label
  await search(label)
  const matched=field(fieldId)
  await until(async()=>await matched.count()===1,evidence.step)
  return matched
}
async function setLayout(name,command="set"){
  const picker=(await row(arrangement)).getByRole("combobox")
  return commit(arrangement+" "+name,command,async()=>{await picker.press("Enter");await option(name).press("Enter")})
}
async function spacing(){
  const control=await row(gap)
  return control.getByLabel(gap,{exact:true}).and(page.locator(':not([aria-hidden="true"])'))
}
async function colour(name,fieldId,value,command="set"){
  const control=await row(name,fieldId)
  return commit(name+" "+value,command,async()=>{
    await button(control,name).click()
    const hex=page.getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(value);await hex.press("Enter");await page.keyboard.press("Escape")
  })
}
function observed(owner,scope,field,verified,more={}){
  evidence.checks.push({id:"artwork-composition",owner,scope,field,verified,...more})
}
async function multi(first,second){
  await tree(first).click({modifiers:["Control"]})
  const select=(await row(arrangement)).getByRole("combobox")
  assert.match(await select.innerText(),/Mixed/)
  await select.press("Enter")
  assert.deepEqual(await page.getByRole("option").allInnerTexts(),layouts)
  await page.keyboard.press("Escape")
  const rasters=[]
  for(const name of layouts){
    const saved=await setLayout(name)
    for(const id of [first,second])assert.equal(saved.overrides[id]["button.arrange"]??0,layouts.indexOf(name))
    rasters.push(await designRaster(page))
  }
  assert.equal(new Set(rasters).size,5)
  await search(gap);assert.equal(await field(keys[gap]).count(),0)
  await setLayout(layouts[2])
  const before=await lease.journal(),prior=await frames(),plain=await designRaster(page),node=await spacing()
  await node.fill("12.345")
  const preview=await different(plain,"Both Vertical Button pairs preview the new separation")
  await until(async()=>{const value=await frames();return [first,second].every(id=>value[id].bounds.height>prior[id].bounds.height)},"both content boxes grow")
  assert.deepEqual(await lease.journal(),before)
  await node.press("Escape");await same(plain,"Cancel restores both pairs")
  await node.fill("12.345")
  const spaced=await commit("Paired spacing precision","set",()=>node.press("Enter"))
  for(const id of [first,second])assert.equal(spaced.overrides[id]["button.gap"],12.35)
  await same(preview,"Saved normalized multi-gap")
  await commit("Undo spacing","set",()=>button(page,"Undo").click(),-1);await same(plain,"Undo restores pair geometry")
  await commit("Redo spacing","set",()=>button(page,"Redo").click());await same(preview,"Redo restores pair geometry")
  observed([first,second],"selection","button.arrange",["options","mixed","setter","single-commit","design","overlay-guard"],{rasters})
  observed([first,second],"selection","button.gap",["precision","preview","cancel","setter","single-commit","design","undo-redo"])
  const shape=await frames(),beforeTint=await designRaster(page)
  const paint=await colour(tint,keys[tint],"#26db8f")
  for(const id of [first,second])assert.deepEqual(paint.overrides[id][keys[tint]],[38,219,143,255])
  await different(beforeTint,"Selection tint modulates artwork")
  for(const id of [first,second])assert.deepEqual((await frames())[id].bounds,shape[id].bounds)
  await search("State")
  await choose("State","Pressed")
  const state=await colour("Pressed Image Tint","state.pressed.image.tint","#eb6280")
  for(const id of [first,second])assert.deepEqual(state.overrides[id]["state.pressed.image.tint"],[235,98,128,255])
  observed([first,second],"selection","image.tint",["setter","single-commit","state","design","unchanged-bounds"])
}
async function linked(first,second){
  const name="Button pairs",design=await create(first,name)
  await link(second,name)
  await select(second);await sharedScope()
  await setLayout(layouts[1],"shared-set")
  const input=await spacing();await input.fill("17.24")
  const changed=await commit("Shared gap","shared-set",()=>input.press("Enter"))
  assert.equal(changed.sharedDesigns[design].fields["button.gap"],17.24)
  await colour(tint,keys[tint],"#f68d44","shared-set")
  await instanceScope();await select(second)
  for(const [name,id] of Object.entries(keys)){
    const control=await row(name,id);await button(control,"Reset "+name).click()
    await commit("Inherit "+id,"reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  }
  assert.equal(await (await spacing()).inputValue(),"17.24")
  const bytes=await lease.journal(),pixels=await designRaster(page)
  await editor.close();await open();await select(second)
  assert.equal(await (await spacing()).inputValue(),"17.24")
  await same(pixels,"Linked image pair reopens with identical paint")
  assert.deepEqual(await lease.journal(),bytes)
  for(const id of Object.values(keys))observed(second,"shared-definition",id,["setter","scoped-reset","reopen"],{design})
}
async function guardSharedRemoval(owner){
  const name="Stock Button Image",design=await create(owner,name)
  await link(owner,name)
  const stock=(await frames())[owner].bounds.width
  await sharedScope()
  await search("Button Image")
  await commit("Assign the linked stock row's Button Image","shared-set",()=>choose("Button Image","Vice City Logo"))
  await instanceScope()
  await select(owner)
  const withImage=await until(async()=>{const width=(await frames())[owner].bounds.width;return width>stock && width},"Measure stock row with artwork")
  const scale=Number(await canvas().getAttribute("height"))/480
  const inset=Math.floor((stock+withImage)/2/scale)
  assert.ok(inset>stock/scale && inset<withImage/scale)
  await search("Hit")
  await commit("Use inset hit bounds","set",()=>choose("Hit Area","Insets"))
  const disclosure=button(page,"Hit Insets")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  const left=field("input.insetLeft").locator('[data-slot="number-field-input"]')
  await left.fill(String(inset))
  await commit("Keep a hit inset that needs the image","set",()=>left.press("Enter"))
  await sharedScope()
  await search("Button Image")
  const bytes=await lease.journal(),raster=await designRaster(page)
  await button(field("button.art"),"Reset Button Image to Creation Defaults").click()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await lease.journal(),bytes)
  await same(raster,"Rejected shared artwork Reset preserves row paint")
  await instanceScope()
  await select(owner)
  await search("Hit")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  await commit("Remove the stock row's inset","reset",()=>button(field("input.insetLeft"),"Reset Hit Inset Left to Original").click())
  await sharedScope()
  await search("Button Image")
  await commit("Remove shared artwork after fixing the inset","shared-reset",()=>button(field("button.art"),"Reset Button Image to Creation Defaults").click())
  await until(async()=>(await frames())[owner].bounds.width===stock,"Restored stock row geometry")
  observed(owner,"shared-definition","button.art",["invalid-recovery","scoped-reset","design"],{design,inset})
}
async function guardDisabledRemoval(owner){
  await instanceScope()
  await select(owner)
  await search("Appearance States")
  await choose("State","Disabled")
  const font=button(page,"Disabled Font")
  if(await font.getAttribute("aria-expanded")==="false")await font.press("Enter")
  const size=page.getByLabel("Disabled Font Size",{exact:true}).and(page.locator(':not([aria-hidden="true"])'))
  await size.fill("10")
  await commit("Use smaller Disabled glyphs","set",()=>size.press("Enter"))
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Disabled",exact:true}).click()
  await until(async()=>(await frames())[owner].state==="disabled","Measure the Disabled row")
  const scale=Number(await canvas().getAttribute("height"))/480
  const bare=(await frames())[owner].bounds.width/scale
  await assign(owner,"Mouse","Disabled Button Image")
  const wide=await until(async()=>{
    const width=(await frames())[owner].bounds.width/scale
    return width>bare && width
  },"Disabled artwork increases its caption bounds")
  const inset=Math.floor((bare+wide)/2)
  assert.ok(bare<inset && inset<wide)
  await search("Hit")
  await commit("Use inset hit bounds on Disabled fixture","set",()=>choose("Hit Area","Insets"))
  const disclosure=button(page,"Hit Insets")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  const left=field("input.insetLeft").locator('[data-slot="number-field-input"]')
  await left.fill(String(inset))
  await commit("Save an inset that fits the Disabled image","set",()=>left.press("Enter"))
  await search("Button Image")
  const reset=button(field("state.disabled.button.art"),"Reset Disabled Button Image to Original")
  const bytes=await lease.journal(),pixels=await designRaster(page)
  await reset.click()
  await page.getByText(/Left and Right insets must leave a positive hit width/).waitFor()
  assert.deepEqual(await lease.journal(),bytes)
  await same(pixels,"Rejected local Reset preserves Disabled pixels")
  await search("Hit")
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.click()
  await commit("Clear the obstructing inset","reset",()=>button(field("input.insetLeft"),"Reset Hit Inset Left to Original").click())
  await search("Button Image")
  await commit("Restore the bare Disabled row","reset",()=>reset.click())
  assert.equal((await frames())[owner].bounds.width/scale,bare)
  observed(owner,"instance","button.art",["invalid-recovery","scoped-reset","design"],{state:"disabled",bare,wide,inset})
}
async function stock(){
  for(const owner of rows){
    await select(owner)
    const bytes=await lease.journal()
    for(const [label,id] of Object.entries(keys)){
      await search(label);assert.equal(await field(id).count(),0,label)
      evidence.checks.push({id:"source-pair-guard",owner,field:id,verified:["guarded","zero-writes"]})
    }
    assert.deepEqual(await lease.journal(),bytes)
  }
}
try{
  await open()
  await stock()
  const first=await add("Menu Text Button");await select(first);await assign(first,"Vice City Logo")
  await setLayout(layouts[1])
  const second=rows[1];await select(second);await assign(second,"Mouse")
  await multi(first,second)
  await linked(first,second)
  await guardSharedRemoval(rows[0])
  await guardDisabledRemoval(rows[2])
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"button-artwork-composition-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
