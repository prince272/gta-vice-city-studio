import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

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
  page=await editor.launch(path.join(directory,"shared-highlight-paint-profile"))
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
const owner=main+"/highlight",name="Focus paint"
const corners=[["topLeft","Top Left"],["topRight","Top Right"],["bottomLeft","Bottom Left"],["bottomRight","Bottom Right"]]
const geometry="sp.highlight.geometry",baseline="eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6"
const points=()=>until(async()=>JSON.parse(await canvas().getAttribute("data-highlight-corners")),"the four painted Selection Highlight corners")
const observations=[]
async function shared(){await select(owner);await button(page,"Edit Shared").click();await search("")}
async function focus(label){
  await button(page,"View Options").click()
  for(const menu of ["Selection Highlight","Focused Entry"])await page.getByRole("menuitem",{name:menu,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:label,exact:true}).click()
}
async function update(design,key,label,target,kind,choice){
  await search(label);evidence.step="Find shared "+label
  const control=field(key),raw=await lease.journal(),plain=await raster(),before=await lease.store()
  const facets=["control","setter","single-commit","sibling-preserved"]
  let action,preview
  if(kind==="choice"){
    const combo=control.getByRole("combobox")
    await combo.click();assert.ok(await option(choice).isEnabled());await page.keyboard.press("Escape")
    assert.deepEqual(await lease.journal(),raw);facets.push("cancel")
    await combo.click();action=()=>option(choice).click()
  }else if(kind==="toggle"){
    const sw=control.getByRole("switch");assert.equal(await sw.getAttribute("aria-checked"),"false");action=()=>sw.press("Space")
  }else if(kind==="resource"){
    const combo=control.getByRole("combobox")
    await combo.fill("Background");await combo.press("ArrowDown");action=()=>combo.press("Enter")
  }else if(kind==="colour"){
    await button(control,label).click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(target.map(v=>v.toString(16).padStart(2,"0")).join(""));action=()=>hex.press("Enter")
  }else{
    const input=number(key)
    await input.fill("9999999");await input.press("Enter");assert.equal(await input.getAttribute("aria-invalid"),"true")
    await input.press("Escape");assert.deepEqual(await lease.journal(),raw);await same(plain,"Invalid "+label)
    await input.fill(String(target))
    preview=await until(async()=>{const v=await raster();return v!==plain && v},"Preview "+label)
    assert.deepEqual(await lease.journal(),raw)
    await input.press("Escape");await same(plain,"Cancel "+label)
    await input.fill(String(target));action=()=>input.press("Enter")
    facets.push("preview","cancel","invalid-recovery")
  }
  const result=await commit("Set shared "+label,"shared-set",action)
  if(kind==="colour" && await page.locator('[data-slot="color-picker-panel"]:visible').count())await page.keyboard.press("Escape")
  assert.deepEqual(result.sharedDesigns[design].fields[key],target)
  assert.deepEqual(result.overrides,before.overrides);assert.deepEqual(result.hierarchy,before.hierarchy)
  if(preview)await same(preview,"Commit shared "+label+" draft")
  const edited=await raster()
  if(edited!==plain)facets.push("design")
  await commit("Reset "+label+" to captured value","shared-reset",()=>button(control,"Reset "+label+" to Creation Defaults").click())
  await same(plain,"Reset paint "+label)
  await commit("Undo "+label+" Reset","shared-reset",()=>button(page,"Undo").click(),-1);await same(edited,"Undo paint "+label)
  await commit("Redo "+label+" Reset","shared-reset",()=>button(page,"Redo").click());await same(plain,"Redo paint "+label)
  await commit("Keep "+label,"shared-reset",()=>button(page,"Undo").click(),-1)
  observations.push({field:key,target,facets:[...facets,"undo-redo","scoped-reset"],choice})
}
try{
  await open();await same(baseline,"Verified stock focus paint");evidence.stockRaster=baseline
  const design=await create(owner,name);await link(owner,name);await shared()
  evidence.step="Find shared Selection Highlight Geometry Basis"
  await search("Geometry Basis");await until(async()=>await field(geometry).count()===1,evidence.step)
  await update(design,geometry,"Geometry Basis",1,"choice","Authored Offsets")
  for(const [index,[corner,label]] of corners.entries())for(const [axisIndex,axis] of ["X","Y"].entries()){
    const before=await points(),value=axis==="X"?-4.5:4.5
    await update(design,"sp.highlight."+corner+".delta"+axis,label+" "+axis+" Offset",value)
    const expected=structuredClone(before);expected[index][axisIndex]+=value
    const after=await points();assert.ok(after.flat().every((n,i)=>Math.abs(n-expected.flat()[i])<0.001))
  }
  for(const edge of ["Left","Top","Right","Bottom"])await update(design,"sp.highlight.inset"+edge,"Highlight Inset "+edge,3.25)
  await update(design,"surface.border","Border Visible",1,"toggle")
  await update(design,"surface.borderWidth","Border Width",3.5)
  await update(design,"surface.borderColor","Border Colour",[255,130,10,255],"colour")
  await update(design,"surface.borderStyle","Border Style",1,"choice","Dashed")
  await update(design,"surface.strokePosition","Stroke Position",2,"choice","Outside")
  await update(design,"surface.backImage","Background Image","FRONTEN1/background","resource")
  await update(design,"surface.fill","Fill Style",2,"choice","Image")
  await update(design,"image.address","Texture Addressing",1,"choice","Wrap")
  await update(design,"image.filter","Texture Filter",0,"choice","Nearest")
  for(const [index,[corner,label]] of corners.entries())for(const [i,axis] of ["U","V"].entries())
    await update(design,"uv."+corner+axis,label+" "+axis,(index*2+i+1)/10)
  const journal=await lease.journal(),ink=await raster(),initialPoints=await points()
  await focus("Options");await until(async()=>JSON.stringify(await points())!==JSON.stringify(initialPoints),"Follow focused Options")
  assert.deepEqual(await lease.journal(),journal)
  await focus("Start Game");await same(ink,"Return to Start Game without changing paint or action")
  await editor.close();await open();await shared();await same(ink,"Reopened edited focus paint")
  assert.deepEqual(await lease.journal(),journal)
  const record=await lease.store()
  assert.equal(observations.length,30)
  for(const item of observations){
    assert.deepEqual(record.sharedDesigns[design].fields[item.field],item.target)
    evidence.checks.push({id:"property-observations",owner,field:item.field,scope:"shared-definition",state:"normal",
      verified:[...item.facets,"effective-value","reopen"],...(item.choice?{options:[item.choice]}:{})})
  }
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"shared-highlight-paint-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
