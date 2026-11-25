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
  page=await editor.launch(path.join(directory,"shared-caption-size-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await search("")}
async function commit(action,command,perform,delta=1,measuredOwners=[]){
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
  const originals=structuredClone(before.originals)
  for(const owner of measuredOwners){
    for(const axis of ["layout.width","layout.height"]){
      if(originals[owner][axis]!==undefined)continue
      assert.ok(Number.isFinite(after.originals[owner][axis]) && after.originals[owner][axis]>0)
      originals[owner][axis]=after.originals[owner][axis]
    }
  }
  assert.deepEqual(after.originals,originals)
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
const sizing=()=>field("layout.sizing").getByRole("combobox",{name:"Sizing",exact:true})
const axisField=label=>"layout."+label.toLowerCase()
const number=label=>field(axisField(label)).getByLabel(label,{exact:true}).and(page.locator("input"))
const measured=label=>field(axisField(label)).locator("output")
const raster=()=>designRaster(page)
const same=(hash,label)=>until(async()=>await raster()===hash,label)
const box=id=>page.locator('.design-selection[data-owner="'+id+'"]').evaluate(n=>{
  const b=n.getBoundingClientRect();return {width:b.width,height:b.height}
})
async function shared(owner){
  await select(owner);await button(page,"Edit Shared").click();await search("Sizing")
  evidence.step="Find shared Sizing for "+owner
  await until(async()=>await sizing().count()===1,evidence.step)
}
async function policy(name,owners=[]){
  await search("Sizing");await sizing().click()
  return commit("Choose shared "+name,"shared-set",()=>option(name).click(),1,owners)
}
function observe(owner,field,verified,extra={}){
  evidence.checks.push({id:"property-observations",owner,field,scope:"shared-definition",state:"normal",verified,...extra})
}
async function ownerJourney(owner,index){
  const name="Caption size "+index,design=await create(owner,name)
  await link(owner,name);await shared(owner)
  const initial=await lease.store(),raw=await lease.journal()
  for(const key of ["layout.sizing","layout.width","layout.height"])assert.equal(initial.sharedDesigns[design].baseline[key],undefined)
  await sizing().click()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(s=>s.trim()),["Content","Fixed"])
  await page.keyboard.press("Escape");assert.deepEqual(await lease.journal(),raw)
  await search("Size")
  const visible={}
  for(const label of ["Width","Height"]){
    visible[label]=Number(await measured(label).innerText())
    assert.ok(visible[label]>0);assert.equal(await number(label).count(),0)
  }
  const frozen=await policy("Fixed",[owner])
  const captured=frozen.overrides[owner]["core.sharedFixedSize"]
  for(const label of ["Width","Height"])assert.ok(Math.abs(captured[axisField(label)]-visible[label])<=0.011)
  await search("Overflow")
  const overflow=field("layout.overflow").getByRole("combobox",{name:"Overflow",exact:true})
  if((await overflow.innerText()).trim()!=="Clip"){
    await overflow.click();await commit("Clip the measured caption","shared-set",()=>option("Clip").click())
  }
  const actions=()=>canvas().getAttribute("data-focus-order")
  for(const label of ["Width","Height"]){
    const key=axisField(label)
    await search("Size")
    const before=await lease.store(),bytes=await lease.journal(),start=await raster(),oldBox=await box(owner),order=await actions()
    const input=number(label)
    const value=Math.max(2,Math.round(visible[label]*0.52*100)/100)
    await input.fill("-1");await input.press("Enter");assert.equal(await input.getAttribute("aria-invalid"),"true");await input.press("Escape")
    assert.deepEqual(await lease.journal(),bytes);await same(start,"Reject shared "+label)
    await input.fill(String(value))
    const draft=await until(async()=>{const r=await raster();return r!==start && r},"Preview clipped "+owner+" "+label)
    assert.deepEqual(await lease.journal(),bytes)
    await input.press("Escape");await same(start,"Cancel dimension and clipping")
    await input.fill(String(value))
    const saved=await commit("Set shared "+label,"shared-set",()=>input.press("Enter"))
    assert.equal(saved.sharedDesigns[design].fields[key],value);assert.deepEqual(saved.overrides,before.overrides)
    await same(draft,"Commit exact draft pixels");assert.notDeepEqual(await box(owner),oldBox);assert.equal(await actions(),order)
    const disk=await lease.journal();await editor.close();await open();await shared(owner);await search("Size")
    assert.equal(Number(await number(label).inputValue()),value);assert.deepEqual(await lease.journal(),disk);await same(draft,"Reconnect Fixed caption")
    await instanceScope();await select(owner);await search("Size")
    await number(label).fill(String(value+4));await commit("Override linked "+label,"set",()=>number(label).press("Enter"))
    await button(field(key),"Reset Size "+label).click()
    const inherit=await commit("Restore inherited "+label,"reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
    assert.equal(inherit.overrides[owner][key],undefined);await same(draft,"Resume shared box")
    await shared(owner);await search("Size")
    await commit("Reset shared "+label,"shared-reset",()=>button(field(key),"Reset "+label+" to Creation Defaults").click())
    await same(start,"Restore captured width and height")
    await commit("Undo shared dimension Reset","shared-reset",()=>button(page,"Undo").click(),-1);await same(draft,"Undo dimension Reset")
    await commit("Redo shared dimension Reset","shared-reset",()=>button(page,"Redo").click());await same(start,"Redo dimension Reset")
    observe(owner,key,["control","effective-value","setter","scoped-reset","single-commit","undo-redo","reopen","invalid-recovery","cancel","preview","sibling-preserved","design","derived"])
  }
  await policy("Content")
  await search("Size");for(const label of ["Width","Height"])assert.equal(Number(await measured(label).innerText()),visible[label])
  await policy("Fixed");await search("Sizing")
  await commit("Reset shared Sizing","shared-reset",()=>button(field("layout.sizing"),"Reset Sizing to Creation Defaults").click())
  assert.equal((await sizing().innerText()).trim(),"Content")
  await commit("Undo shared Sizing Reset","shared-reset",()=>button(page,"Undo").click(),-1);assert.equal((await sizing().innerText()).trim(),"Fixed")
  await commit("Redo shared Sizing Reset","shared-reset",()=>button(page,"Redo").click());assert.equal((await sizing().innerText()).trim(),"Content")
  await instanceScope()
  observe(owner,"layout.sizing",["control","effective-value","setter","scoped-reset","single-commit","undo-redo","reopen","cancel","sibling-preserved","design","dependent-fields"],{options:["Content","Fixed"],listedOptions:["Content","Fixed"]})
}
async function linkedSizes(name,design){
  for(const owner of rows)await link(owner,name)
  await shared(rows[0]);await search("Size")
  assert.equal((await measured("Width").innerText()).trim(),"Mixed")
  const original=await raster()
  await policy("Fixed",rows)
  const widths=(await lease.store()).overrides
  assert.ok(new Set(rows.map(owner=>widths[owner]["core.sharedFixedSize"]["layout.width"])).size>1)
  await search("Size")
  assert.equal(await number("Width").getAttribute("placeholder"),"Mixed")
  await number("Width").fill("59.75")
  const saved=await commit("Unify linked widths","shared-set",()=>number("Width").press("Enter"))
  assert.equal(saved.sharedDesigns[design].fields["layout.width"],59.75)
  await instanceScope()
  for(const owner of rows){
    await select(owner);await search("Size");assert.equal(Number(await number("Width").inputValue()),59.75)
  }
  await select(main);await button(page,"Add Element").click()
  const added=await commit("Insert linked Button","insert",()=>button(page,"Add linked "+name).click())
  const owner=added.history.at(-1).element
  assert.equal(added.overrides[owner]["core.shared"],design)
  await select(owner);await search("Size");assert.equal(Number(await number("Width").inputValue()),59.75)
  await number("Width").fill("74");await commit("Local new Button width","set",()=>number("Width").press("Enter"))
  await select(rows[1]);await search("Size");assert.equal(Number(await number("Width").inputValue()),59.75)
  const bytes=await lease.journal(),drawn=await raster();assert.notEqual(drawn,original)
  await editor.close();await open();await select(owner);await search("Size")
  assert.equal(Number(await number("Width").inputValue()),74)
  assert.deepEqual(await lease.journal(),bytes);await same(drawn,"Reconnect new and stock buttons")
}
try{
  await open()
  const original="eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6"
  await same(original,"Recorded original raster");evidence.stockRaster=original
  const name="Linked size treatment",design=await create(rows[0],name)
  for(const [i,id] of [heading,...rows].entries())await ownerJourney(id,i)
  await linkedSizes(name,design)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"shared-caption-size-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
