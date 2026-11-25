import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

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
  page=await editor.launch(path.join(directory,"shared-caption-position-profile"))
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
const axisField=axis=>"layout."+axis.toLowerCase()
const axisInput=axis=>field(axisField(axis)).getByLabel(axis,{exact:true}).and(page.locator("input"))
const readout=axis=>field(axisField(axis)).locator("output")
const placement=()=>field("layout.placement").getByRole("combobox",{name:"Placement",exact:true})
const same=(hash,label)=>until(async()=>await designRaster(page)===hash,label)
const changed=(hash,label)=>until(async()=>{const result=await designRaster(page);return result!==hash && result},label)
async function shared(owner){
  await select(owner);await button(page,"Edit Shared").click();await search("Position")
  evidence.step="Find shared Placement for "+owner
  await until(async()=>await placement().count()===1,evidence.step)
}
async function mode(label){
  await placement().click()
  return commit("Choose shared "+label,"shared-set",()=>option(label).click())
}
async function reset(label,fieldId){
  return commit("Reset shared "+label,"shared-reset",()=>button(field(fieldId),"Reset "+label+" to Creation Defaults").click())
}
async function history(label,dir){
  return commit(dir+" "+label,"shared-reset",()=>button(page,dir).click(),dir==="Undo"?-1:1)
}
function observe(owner,field,verified,extra={}){
  evidence.checks.push({id:"property-observations",scope:"shared-definition",state:"normal",owner,field,verified,...extra})
}
async function paste(input,text){
  await input.focus()
  await input.evaluate((node,text)=>{
    node.select()
    const data=new DataTransfer()
    data.setData("text/plain",text)
    const event=new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true})
    if(node.dispatchEvent(event))document.execCommand("insertText",false,text)
  },text)
}
const independentPaint=()=>canvas().evaluate(c=>({
  logo:JSON.parse(c.dataset.logoBounds),origin:JSON.parse(c.dataset.logoOrigin),rows:c.dataset.visibleRows,focus:c.dataset.focusOrder,
  corner:Array.from(c.getContext("2d").getImageData(0,0,8,8).data)
}))
async function stockOwner(owner,index){
  const name="Position "+index,design=await create(owner,name)
  await link(owner,name);await shared(owner)
  const original=await lease.store(),record=original.sharedDesigns[design]
  const hierarchy=original.hierarchy,independent=await independentPaint()
  for(const key of ["layout.placement","layout.x","layout.y"])assert.equal(record.baseline[key],undefined)
  const options=["Automatic","Explicit",...(index>=2?["Automatic Y"]:[])]
  const initial=(await placement().innerText()).trim(),bytes=await lease.journal(),stock=await designRaster(page)
  await placement().click()
  for(const item of options)assert.ok(await option(item).isEnabled())
  if(index===1)assert.ok(await option("Automatic Y").isDisabled())
  await page.keyboard.press("Escape");assert.deepEqual(await lease.journal(),bytes);await same(stock,"Cancel Placement")
  const ordered=initial==="Explicit"?["Automatic",...(index>=2?["Automatic Y"]:[]),"Explicit"]:
    ["Explicit","Automatic",...(index>=2?["Automatic Y"]:[]),"Explicit"]
  for(const label of ordered){
    const state=await mode(label)
    assert.equal(state.sharedDesigns[design].fields["layout.placement"],["Automatic","Explicit","Automatic Y"].indexOf(label))
    for(const axis of ["X","Y"]){
      const calculated=label==="Automatic" || label==="Automatic Y" && axis==="Y"
      if(calculated)assert.ok(Number.isFinite(Number(await readout(axis).innerText())))
      else assert.ok(await axisInput(axis).isEnabled())
    }
  }
  const before=await designRaster(page),positions={X:230.13+index*10,Y:128.38+index*14}
  for(const axis of ["X","Y"]){
    const fieldId=axisField(axis),input=axisInput(axis),raw=await lease.journal(),start=await designRaster(page)
    await input.fill("999999");await input.press("Enter");assert.equal(await input.getAttribute("aria-invalid"),"true")
    await input.press("Escape");assert.deepEqual(await lease.journal(),raw);await same(start,"Reject "+axis)
    await paste(input,String(positions[axis]));assert.equal(Number(await input.inputValue()),positions[axis])
    const draft=await changed(start,"Preview "+owner+" "+axis);assert.deepEqual(await lease.journal(),raw)
    await input.press("Escape");await same(start,"Cancel "+axis)
    await input.fill(String(positions[axis]))
    const state=await commit("Set shared "+owner+" "+axis,"shared-set",()=>input.press("Enter"))
    assert.equal(state.sharedDesigns[design].fields[fieldId],positions[axis])
    assert.deepEqual(state.overrides,original.overrides);assert.deepEqual(state.hierarchy,hierarchy)
    await same(draft,"Save exact "+axis+" preview");assert.deepEqual(await independentPaint(),independent)
    await reset(axis,fieldId);await same(start,"Restore instance "+axis)
    await history(axis,"Undo");await same(draft,"Undo "+axis+" reset")
    await history(axis,"Redo");await same(start,"Redo "+axis+" reset")
    await history(axis,"Undo");await same(draft,"Reapply shared "+axis)
  }
  const authored=await designRaster(page);assert.notEqual(authored,before)
  const raw=await lease.journal()
  await editor.close();await open();await shared(owner);await same(authored,"Reconnect linked caption")
  assert.equal((await placement().innerText()).trim(),"Explicit")
  for(const axis of ["X","Y"])assert.equal(Number(await axisInput(axis).inputValue()),positions[axis])
  assert.deepEqual(await lease.journal(),raw)
  await mode("Automatic")
  const automatic=await designRaster(page);assert.notEqual(automatic,authored)
  for(const axis of ["X","Y"])assert.ok(await readout(axis).isVisible())
  await reset("Placement","layout.placement")
  const baseline=await designRaster(page)
  assert.equal((await placement().innerText()).trim(),initial)
  await history("Placement","Undo");await same(automatic,"Undo original mode")
  await history("Placement","Redo");await same(baseline,"Redo original mode")
  if(initial==="Explicit"){
    const unchanged=await lease.journal()
    await placement().click();await option("Explicit").click()
    assert.deepEqual(await lease.journal(),unchanged)
    assert.equal((await lease.store()).sharedDesigns[design].fields["layout.placement"],undefined)
  }else{
    await mode("Explicit")
  }
  await same(authored,"Restore dormant authored coordinates")
  await instanceScope();await select(owner);await search("Location")
  for(const axis of ["X","Y"]){
    const key=axisField(axis),input=axisInput(axis)
    await input.fill(String(positions[axis]+7))
    const local=await commit("Override linked "+axis,"set",()=>input.press("Enter"))
    assert.equal(local.overrides[owner][key],positions[axis]+7);assert.equal(local.sharedDesigns[design].fields[key],positions[axis])
    await changed(authored,"Local "+axis+" repaints linked caption")
    await button(field(key),"Reset Location "+axis).click()
    const cleared=await commit("Return "+axis+" to shared","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
    assert.equal(cleared.overrides[owner][key],undefined);await same(authored,"Resume inherited "+axis)
    observe(owner,key,["control","effective-value","setter","preview","cancel","invalid-recovery","single-commit","scoped-reset","undo-redo","reopen","design","derived","sibling-preserved"])
  }
  if(index===0){
    const definition=(await lease.store()).sharedDesigns[design]
    const moved=await commit("Nudge linked heading","move",()=>canvas().press("ArrowRight"))
    assert.equal(moved.overrides[owner]["layout.x"],positions.X+1)
    assert.equal(moved.overrides[owner]["layout.y"],undefined)
    assert.deepEqual(moved.sharedDesigns[design],definition)
    await commit("Undo linked nudge","move",()=>button(page,"Undo").click(),-1);await same(authored,"Undo restores inherited heading")
  }
  observe(owner,"layout.placement",["control","effective-value","setter","scoped-reset","single-commit","undo-redo","reopen","cancel","sibling-preserved","design","dependent-fields"],{options,listedOptions:options})
  return {design,name}
}
async function severalUses(design,name){
  for(const id of rows)await link(id,name)
  await shared(rows[0])
  assert.equal((await placement().innerText()).trim(),"Mixed")
  assert.equal((await readout("Y").innerText()).trim(),"Mixed")
  const untouched=await lease.journal()
  await placement().click();assert.ok(await option("Automatic Y").isDisabled())
  await page.keyboard.press("Escape");assert.deepEqual(await lease.journal(),untouched)
  const automatic=await mode("Automatic")
  for(const id of rows)assert.equal(automatic.overrides[id]["layout.placement"],undefined)
  assert.ok(Number.isFinite(Number(await readout("X").innerText())))
  await mode("Explicit")
  const baseline=await lease.store()
  for(const [axis,value] of [["X",246.25],["Y",144.5]]){
    const input=axisInput(axis);await input.fill(String(value))
    const state=await commit("Set linked rows "+axis,"shared-set",()=>input.press("Enter"))
    assert.deepEqual(state.overrides,baseline.overrides);assert.equal(state.sharedDesigns[design].fields[axisField(axis)],value)
  }
  await instanceScope()
  for(const id of rows){
    await select(id);await search("Location")
    assert.equal(Number(await axisInput("X").inputValue()),246.25)
    assert.equal(Number(await axisInput("Y").inputValue()),144.5)
  }
  await select(main);await button(page,"Add Element").click()
  const added=await commit("Insert linked Button","insert",()=>button(page,"Add linked "+name).click())
  const owner=added.history.at(-1).element
  assert.equal(added.overrides[owner]["core.shared"],design)
  await select(owner);await search("Location")
  assert.equal(Number(await axisInput("X").inputValue()),246.25)
  await shared(owner);await placement().click()
  for(const label of ["Automatic","Automatic Y"])assert.ok(await option(label).isDisabled())
  await page.keyboard.press("Escape");await instanceScope()
}
try{
  await open()
  const stock="eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6"
  await same(stock,"Verified original raster");evidence.stockRaster=stock
  const name="Linked row geometry",design=await create(rows[0],name)
  for(const index of [1,0,2,3])await stockOwner([heading,...rows][index],index)
  await severalUses(design,name)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"shared-caption-position-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
