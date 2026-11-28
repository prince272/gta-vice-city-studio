import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

import {assertSharedConstraintReferences} from "./constraint-journey.mjs"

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
  page=await editor.launch(path.join(directory,"shared-backdrop-layout-profile"))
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
const owner=main+"/backdrop",image=owner+"/image",name="Backdrop layout"
const fields=[
  ["layout.width","Width",388.25],["layout.height","Height",277.5],
  ["layout.minWidth","Min Width",40],["layout.maxWidth","Max Width",580],
  ["layout.minHeight","Min Height",30],["layout.maxHeight","Max Height",410],
  ["layout.x","X",16.25],["layout.y","Y",19.5],
  ["layout.constraintX","Horizontal Constraint",1,"Center"],["layout.constraintY","Vertical Constraint",1,"Center"],
  ["transform.rotation","Rotation",16.25],["transform.flipX","Flip Horizontally",1],["transform.flipY","Flip Vertically",1],
  ["layout.overflow","Overflow",0,"Visible"],
  ["layout.paddingLeft","Padding Left",22],["layout.paddingRight","Padding Right",8],
  ["layout.paddingTop","Padding Top",9],["layout.paddingBottom","Padding Bottom",14],
]
async function shared(){await select(owner);await button(page,"Edit Shared").click();await search("")}
async function policy(){
  await search("Sizing")
  evidence.step="Find shared Menu Backdrop Sizing"
  const combo=field("layout.sizing").getByRole("combobox")
  await until(async()=>await combo.count()===1,evidence.step)
  await combo.click()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(s=>s.trim()),["Content","Fixed"])
  await page.keyboard.press("Escape")
  await search("Size")
  for(const [axis,extent] of [["width",640],["height",448]]){
    assert.equal(Number(await field("layout."+axis).locator("output").innerText()),extent)
    assert.equal(await field("layout."+axis).locator("input").count(),0)
  }
  await search("Sizing");await combo.click()
  return commit("Use shared Fixed sizing","shared-set",()=>option("Fixed").click())
}
async function update(design,key,label,value,choice){
  evidence.step="Find shared "+label
  await search(key==="layout.x" || key==="layout.y"?"Location":label)
  const control=field(key),bytes=await lease.journal(),before=await lease.store(),plain=await raster()
  const facets=["control","effective-value","setter","single-commit","sibling-preserved"]
  let result,preview
  if(key.startsWith("layout.constraint")){
    const horizontal=key==="layout.constraintX"
    const options=horizontal?["Left","Right","Left and right","Center","Scale"]:["Top","Bottom","Top and bottom","Center","Scale"]
    const diagram=page.getByRole("group",{name:"Constraint diagram",exact:true})
    const direction=horizontal?"horizontal":"vertical"
    for(const item of horizontal?["Left","Right","Horizontal center"]:["Top","Bottom","Vertical center"]){
      assert.ok(await button(diagram,item).isEnabled())
    }
    const select=control.getByRole("combobox")
    await select.click()
    assert.deepEqual((await page.getByRole("option").allTextContents()).map(text=>text.trim()),options)
    if(!horizontal)await page.keyboard.press("Escape")
    result=await commit("Set shared "+label,"shared-set",()=>horizontal?option(choice).click():button(diagram,"Vertical center").press("Space"))
    assert.equal(await select.locator('[data-slot="select-value"]').innerText(),choice)
    assert.equal(await diagram.getAttribute(`data-constraint-${direction}`),String(value))
  }else if(key.startsWith("transform.flip")){
    const sw=control.getByRole("switch")
    assert.equal(await sw.getAttribute("aria-checked"),"false")
    result=await commit("Set shared "+label,"shared-set",()=>sw.press("Space"))
    assert.equal(await sw.getAttribute("aria-checked"),"true")
  }else if(choice){
    await control.getByRole("combobox").click()
    result=await commit("Set shared "+label,"shared-set",()=>option(choice).click())
  }else{
    const input=number(key)
    await input.fill("9999999");await input.press("Enter")
    assert.equal(await input.getAttribute("aria-invalid"),"true");await input.press("Escape")
    assert.deepEqual(await lease.journal(),bytes);await same(plain,"Invalid "+label+" retains image")
    await input.fill(String(value))
    const visible=!(key.startsWith("layout.min") || key.startsWith("layout.max"))
    preview=visible?await until(async()=>{const next=await raster();return next!==plain && next},"Draft "+label):await raster()
    assert.deepEqual(await lease.journal(),bytes)
    await input.press("Escape");await same(plain,"Cancel "+label)
    await input.fill(String(value))
    result=await commit("Set shared "+label,"shared-set",()=>input.press("Enter"))
    await same(preview,"Commit matches draft "+label)
    facets.push("invalid-recovery","cancel");if(preview!==plain)facets.push("preview")
  }
  if(key==="layout.maxWidth"){
    const inspector=page.getByRole("region",{name:"Shared Design Properties"})
    await search("Maximum Size")
    assert.equal(await button(inspector,"Maximum Size").count(),0)
    await number("layout.maxHeight").waitFor()
    const metrics=await field(key).evaluate(row=>{
      const fields=row.closest(".property-axes")
      const bounds=node=>{const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height}}
      const context=document.createElement("canvas").getContext("2d")
      const cells=[...fields.querySelectorAll("[data-property-id]")].map(cell=>{
        const input=cell.querySelector("input"),style=getComputedStyle(input)
        context.font=[style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(" ")
        return {id:cell.dataset.propertyId,value:input.value,box:bounds(cell),
          available:input.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),text:context.measureText(input.value).width}
      })
      return {panel:bounds(row.closest(".properties-panel")),fields:bounds(fields),cells}
    })
    assert.deepEqual(metrics.cells.map(cell=>[cell.id,cell.value]),[["layout.maxWidth","580"],["layout.maxHeight","16384"]])
    for(const cell of metrics.cells){
      assert.ok(cell.available+0.5>=cell.text,JSON.stringify(cell))
      assert.ok(cell.box.x>=metrics.fields.x-1 && cell.box.x+cell.box.width<=metrics.fields.x+metrics.fields.width+1,JSON.stringify(metrics))
      assert.ok(cell.box.y+cell.box.height<=metrics.fields.y+metrics.fields.height+1,JSON.stringify(metrics))
    }
    const [width,height]=metrics.cells.map(cell=>cell.box)
    assert.ok(width.x+width.width<=height.x+1 || width.y+width.height<=height.y+1,JSON.stringify(metrics))
    await inspector.screenshot({path:path.join(directory,"maximum-size-fields.png")})
    evidence.checks.push({action:"Read both complete Maximum Size values directly",...metrics})
    await search(label)
  }
  assert.equal(result.sharedDesigns[design].fields[key],value)
  const isConstraint=key.startsWith("layout.constraint"),resetCommand=isConstraint?"reset-constraints":"shared-reset"
  const rasterSize=(await canvas().getAttribute("data-raster")).split("x").map(Number)
  const parents={[key]:rasterSize[key==="layout.constraintX"?0:1]}
  if(isConstraint)assertSharedConstraintReferences(before,result,[owner],parents)
  else assert.deepEqual(result.overrides,before.overrides)
  assert.deepEqual(result.hierarchy,before.hierarchy)
  const final=await raster()
  if(final!==plain)facets.push("design")
  const resetButton=isConstraint?button(page,"Reset constraints"):button(control,"Reset "+label+" to Creation Defaults")
  const reset=await commit("Reset shared "+label,resetCommand,()=>resetButton.click())
  if(isConstraint){
    assert.equal(reset.sharedDesigns[design].fields[key],0)
    assertSharedConstraintReferences(result,reset,[owner],parents)
  }
  const resetRaster=isConstraint?final:plain
  await same(resetRaster,"Reset shared "+label)
  const undone=await commit("Undo shared Reset "+label,resetCommand,()=>button(page,"Undo").click(),-1)
  assert.deepEqual(undone.overrides,result.overrides)
  await same(final,"Undo shared Reset restores "+label)
  const redone=await commit("Redo shared Reset "+label,resetCommand,()=>button(page,"Redo").click())
  assert.deepEqual(redone.overrides,reset.overrides)
  await same(resetRaster,"Redo shared Reset restores "+label)
  await commit("Keep shared "+label,resetCommand,()=>button(page,"Undo").click(),-1)
  return {id:"property-observations",owner,field:key,scope:"shared-definition",state:"normal",verified:[...facets,"undo-redo","scoped-reset"]}
}
try{
  await open()
  evidence.stockRaster=stockMainMenuRaster
  await same(evidence.stockRaster,"Stock raster before authoring")
  const design=await create(owner,name);await link(owner,name);await shared()
  const fixed=await policy()
  assert.equal(fixed.sharedDesigns[design].fields["layout.sizing"],1)
  const observations=[]
  for(const args of fields)observations.push(await update(design,...args))
  const saved=await lease.journal(),ink=await raster()
  await editor.close();await open();await shared()
  assert.deepEqual(await lease.journal(),saved);await same(ink,"Reconnect shared root with children")
  const state=await lease.store()
  for(const [key,,value] of fields)assert.equal(state.sharedDesigns[design].fields[key],value)
  evidence.checks.push(...observations.map(observation=>({...observation,verified:[...observation.verified,"reopen"]})))
  evidence.checks.push({id:"property-observations",owner,field:"layout.sizing",scope:"shared-definition",state:"normal",
    listedOptions:["Content","Fixed"],options:["Fixed"],verified:["control","effective-value","setter","single-commit","reopen"]})
  await instanceScope();await select(owner);await search("Location")
  const input=number("layout.x");assert.equal(Number(await input.inputValue()),16.25)
  await input.fill("26.5");await commit("Override inherited X","set",()=>input.press("Enter"))
  await button(field("layout.x"),"Reset Location X").click()
  const restored=await commit("Resume inherited X","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(restored.overrides[owner]["layout.x"],undefined);await same(ink,"Restore inherited parent and all children")
  if(await tree(owner).getAttribute("aria-expanded")==="false")await tree(owner).locator(".disclosure").click()
  const toggle=()=>tree(image).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock background image","lock",()=>toggle().click())
  await shared();await search("Rotation");assert.ok(await number("transform.rotation").isDisabled())
  await instanceScope();await commit("Unlock background image","lock",()=>toggle().click())
  await shared();await search("Rotation");assert.ok(await number("transform.rotation").isEnabled())
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"shared-backdrop-layout-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
