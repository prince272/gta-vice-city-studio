import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"shared-image-design")
const backdrop="MENUPAGE_START_MENU/backdrop",left=backdrop+"/frame/left",bottom=backdrop+"/frame/bottom"
const name="Shared framing",x="polygon.topLeftX",uv="uv.topLeftU",colour="color.topLeft"
let page
const field=label=>page.getByLabel(label,{exact:true})
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const row=key=>page.locator(`[data-property-id="${key}"]`)
const input=(key,label)=>row(key).getByLabel(label,{exact:true})
const raster=()=>designRaster(page)
const same=(hash,label)=>until(async()=>await raster()===hash,label)
const changed=(hash,label)=>until(async()=>{const next=await raster();return next!==hash && next},label)
const search=label=>field("Search Properties").fill(label)
async function frameRegions(){
  return page.locator("canvas.design-surface").evaluate(async node=>{
    const ctx=node.getContext("2d")
    // Disjoint parts of the source left edge and bottom strip, outside the menu rows.
    return Promise.all([[0,55,88,275],[105,361,390,85]].map(async([x,y,w,h])=>{
      const data=ctx.getImageData(Math.floor(x*node.width/640),Math.floor(y*node.height/448),
        Math.floor(w*node.width/640),Math.floor(h*node.height/448)).data
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data))).join(",")
    }))
  })
}
function observe(owner,field,scope,...verified){
  evidence.checks.push({id:"property-observations",owner,field,scope,state:"normal",verified})
}
async function launch(){
  page=await editor.launch(path.join(run,"shared-frame-profile"))
  await lease.connect(page)
  await page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]').waitFor()
}
async function select(owner){
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await tree(owner).click()
  await search("")
}
async function transaction(command,action,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const state=await lease.store()
    assert.ok(state.revision<=before.revision+1)
    return state.revision===before.revision+1 && state
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command)
  assert.deepEqual(before.originals,after.originals)
  assert.deepEqual(before.project,after.project)
  await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(after.revision),"Paint "+action)
  evidence.checks.push({action,command,owner:event.element,field:event.field,revision:after.revision})
  return after
}
async function leave(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function inheritedReset(label,target){
  await button(page,"Reset "+label).click()
  return transaction("reset","Reset "+label+" to "+target,()=>page.getByRole("menuitem",{name:"Reset to "+target,exact:true}).click())
}
async function sharedColourGroup(design,stock,stockRegions){
  await search("Selection Colours")
  const swatch=colour=>page.getByRole("button",{name:new RegExp("^"+colour+" at ")})
  const show=async value=>{
    const trigger=swatch(value)
    if(await trigger.getAttribute("aria-expanded")!=="true")await trigger.press("Space")
    return page.getByRole("list",{name:new RegExp("^Fields using "+value)})
  }
  const source=await show("#000000")
  assert.equal(await source.getByRole("listitem").count(),5)
  const journal=await lease.journal()
  const hex=()=>page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  await button(page,"Replace Colour").click()
  await hex().fill("9175D0B7")
  const trial=await changed(stock,"Preview a definition swatch on both frames")
  await hex().press("Escape")
  await same(stock,"Escape cancels a shared colour preview")
  assert.deepEqual(await lease.journal(),journal)
  if(!await hex().isVisible())await button(page,"Replace Colour").click()
  await hex().fill("ZZ")
  await hex().press("Enter")
  assert.equal(await hex().getAttribute("aria-invalid"),"true")
  await editor.close()
  await launch()
  await select(bottom)
  await button(page,"Edit Shared").click()
  await search("Selection Colours")
  await show("#000000")
  await button(page,"Replace Colour").click()
  assert.equal(await hex().inputValue(),"ZZ")
  assert.deepEqual(await lease.journal(),journal)
  await hex().fill("9175D0B7")
  const changedState=await transaction("shared-replace-colour","Replace five shared colour fields",()=>hex().press("Enter"))
  await same(trial,"Shared colour commit matches preview")
  const regions=await frameRegions()
  for(let i=0;i<regions.length;i++)assert.notEqual(regions[i],stockRegions[i])
  assert.deepEqual(Object.keys(changedState.sharedDesigns[design].fields).sort(),
    ["color.bottomLeft","color.bottomRight","color.topLeft","color.topRight","surface.color"])
  const replacement=await show("#9175D0")
  assert.equal(await replacement.getByRole("listitem").count(),5)
  await page.getByRole("button",{name:/^Reset #9175D0/}).click()
  const reset=await transaction("shared-replace-colour","Reset a definition colour group",()=>
    page.getByRole("menuitem",{name:"Reset to Creation Defaults",exact:true}).click())
  assert.deepEqual(reset.sharedDesigns[design].fields,{})
  await same(stock,"Group Reset restores stock polygons")
  await transaction("shared-replace-colour","Undo grouped definition Reset",()=>button(page,"Undo").click(),-1)
  await same(trial,"Undo restores both affected polygons")
  await transaction("shared-replace-colour","Redo grouped definition Reset",()=>button(page,"Redo").click())
  await same(stock,"Redo restores both source frames")
  for(const field of Object.keys(changedState.sharedDesigns[design].fields))
    observe(left,field,"shared-definition","control","setter","single-commit","preview","cancel","effective-value","scoped-reset","undo-redo")
  evidence.checks.push({action:"Replace a shared swatch on two disjoint frame regions",regions,stockRegions,design})
}
try{
  await launch()
  const start=await lease.store()
  const stock=await raster(), stockRegions=await frameRegions()
  await select(left)
  await tree(left).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await field("New Design Name").fill(name)
  const created=await transaction("shared-create","Capture source frame",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  assert.deepEqual(created.sharedDesigns[design],{name,kind:"polygon",source:left,baseline:{},fields:{}})
  await button(page,"Return to Properties").click()
  for(const owner of [left,bottom]){
    await select(owner)
    await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
    await page.getByRole("option",{name,exact:true}).click()
    const linked=await transaction("shared-apply","Apply to "+owner,()=>button(page,"Apply Shared Design").click())
    assert.equal(linked.overrides[owner]["core.shared"],design)
    observe(owner,"core.shared","instance","control","effective-value","setter","single-commit")
  }
  await same(stock,"Both source shapes retained")
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.equal(await page.getByRole("list",{name:"Shared Design Uses"}).getByRole("listitem").count(),2)
  await sharedColourGroup(design,stock,stockRegions)
  await search(x)
  const coordinate=input(x,"Top Left X")
  assert.equal(await coordinate.getAttribute("placeholder"),"Mixed")
  const saved=await lease.journal()
  await coordinate.fill("16384")
  assert.equal(await coordinate.getAttribute("aria-invalid"),"true")
  await coordinate.press("Enter")
  assert.deepEqual(await lease.journal(),saved)
  await coordinate.press("Escape")
  await coordinate.fill("12.126")
  const geo=await changed(stock,"Linked corner preview")
  assert.deepEqual(await lease.journal(),saved)
  await coordinate.press("Escape")
  await same(stock,"Cancel shared geometry")
  await transaction("shared-set","Commit shared geometry",async()=>{await coordinate.fill("12.126");await coordinate.press("Enter")})
  await same(geo,"Shared geometry commit")
  const moved=await frameRegions()
  for(const [index,owner] of [left,bottom].entries()){
    assert.notEqual(moved[index],stockRegions[index],owner+" shape changed")
    observe(owner,x,"shared-definition","control","setter","design","effective-value","preview","cancel","invalid-recovery","single-commit")
  }
  await search("Background Image")
  const image=row("surface.backImage").getByRole("combobox")
  await image.fill("Background")
  await image.press("ArrowDown")
  await transaction("shared-set","Set shared FRONTEN1 image",()=>image.press("Enter"))
  await search("Fill Style")
  await input("surface.fill","Fill Style").press("Enter")
  await transaction("shared-set","Use image fill",()=>page.getByRole("option",{name:"Image",exact:true}).click())
  const textured=await changed(geo,"Sample texture on both frames"), texturedRegions=await frameRegions()
  await search(uv)
  const u=input(uv,"Top Left U")
  await u.fill("0.376")
  const mapped=await changed(textured,"Preview shared UV")
  await transaction("shared-set","Save mapped corners",()=>u.press("Enter"))
  await same(mapped,"Commit shared UV")
  const warped=await frameRegions()
  for(const [index,owner] of [left,bottom].entries()){
    assert.notEqual(warped[index],texturedRegions[index],owner+" UV changed")
    observe(owner,uv,"shared-definition","control","setter","design","preview","single-commit")
    observe(owner,"surface.fill","shared-definition","control","setter","single-commit")
    observe(owner,"surface.backImage","shared-definition","control","setter","single-commit")
  }
  await search(colour)
  await button(row(colour),"Top Left Colour").click()
  const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  await hex.fill("34A886DB")
  const tinted=await changed(mapped,"Both frames sampled with corner tint")
  await transaction("shared-set","Save shared corner colour",()=>hex.press("Enter"))
  await page.keyboard.press("Escape")
  await same(tinted,"Shared colour commit")
  const painted=await frameRegions()
  for(const [index,owner] of [left,bottom].entries()){
    assert.notEqual(painted[index],warped[index],owner+" tint changed")
    observe(owner,colour,"shared-definition","control","setter","design","preview","single-commit")
  }
  await leave()
  await select(left)
  await search(x)
  await transaction("set","Local corner override",async()=>{await coordinate.fill("8");await coordinate.press("Enter")})
  const local=await changed(tinted,"One frame overrides geometry")
  const isolated=await frameRegions()
  assert.notEqual(isolated[0],painted[0])
  assert.equal(isolated[1],painted[1])
  await inheritedReset("Top Left X","Original")
  const baseline=await changed(local,"One frame restored to its source")
  await inheritedReset("Top Left X","Shared")
  await same(tinted,"Both inherit shared geometry again")
  await transaction("reset","Undo reset to Shared",()=>button(page,"Undo").click(),-1)
  await same(baseline,"Undo local reset restores baseline pin")
  await transaction("reset","Redo reset to Shared",()=>button(page,"Redo").click())
  await same(tinted,"Redo inheritance")
  await editor.close()
  await launch()
  await select(bottom)
  await same(tinted,"Restore linked Design after reconnect")
  await button(page,"Edit Shared").click()
  await search(uv)
  assert.equal(await input(uv,"Top Left U").inputValue(),"0.38")
  await transaction("shared-reset","Restore creation UV",()=>button(row(uv),"Reset Top Left U to Creation Defaults").click())
  await changed(tinted,"Both frames rendered creation UV")
  await transaction("shared-reset","Undo creation Reset",()=>button(page,"Undo").click(),-1)
  await same(tinted,"Both frames restored after undo")
  observe(left,x,"instance","control","setter","scoped-reset","single-commit","design","sibling-preserved","undo-redo")
  observe(bottom,uv,"shared-definition","reopen","effective-value","scoped-reset")
  await leave()
  await select(bottom)
  const detached=await transaction("shared-detach","Detach visible treatment",()=>button(page,"Detach Shared Design").click())
  assert.equal(detached.overrides[bottom]["core.shared"],undefined)
  assert.equal(detached.overrides[bottom][uv],0.38)
  await same(tinted,"Detach preserved authored pixels")
  assert.deepEqual(detached.originals,start.originals)
  await page.screenshot({path:path.join(run,"shared-frames-detached.png")})
  evidence.checks.push({id:"shared-frame-journey",owners:[left,bottom],fields:[x,uv,colour,"surface.fill","surface.backImage","core.shared"],
    stock,geo,textured,mapped,tinted,local,baseline})
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
