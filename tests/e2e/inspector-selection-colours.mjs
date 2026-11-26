import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"shared-image-design")
const backdrop="MENUPAGE_START_MENU/backdrop",left=backdrop+"/frame/left",bottom=backdrop+"/frame/bottom"
const fields=["surface.color","color.topLeft","color.topRight","color.bottomLeft","color.bottomRight"]
let page
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const group=hex=>panel().getByRole("button",{name:new RegExp("^"+hex+" at ")})
async function groupWeight(hex) {
  const values=group(hex).locator("[data-colour-value]")
  assert.equal(await values.count(),2)
  return values.evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).fontWeight))
}
const hex=()=>page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex"})
const raster=()=>designRaster(page)
async function launch(){
  page=await editor.launch(path.join(run,"selection-colour-profile"))
  await lease.connect(page)
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
}
async function open(hexValue){
  await tree(left).click()
  await tree(bottom).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Selection Colours")
  const summary=group(hexValue)
  await summary.waitFor()
  if(await summary.getAttribute("aria-expanded")!=="true")await summary.press("Space")
  return panel().getByRole("list",{name:new RegExp("^Fields using "+hexValue)})
}
async function transaction(label,perform,delta=1){
  evidence.step=label
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{const state=await lease.store();assert.ok(state.revision<=before.revision+1);return state.revision===before.revision+1 && state},label)
  assert.equal(after.cursor,before.cursor+delta)
  const event=after.history[Math.min(after.cursor,before.cursor)]
  assert.equal(event.command,"replace-colour")
  assert.deepEqual(new Set(event.owners),new Set([left,bottom]))
  for(const owner of [left,bottom])assert.deepEqual(event.colourFields[owner],[...fields].sort())
  assert.deepEqual(after.originals,before.originals)
  for(const owner of Object.keys({...before.overrides,...after.overrides})){
    if(owner!==left && owner!==bottom)assert.deepEqual(after.overrides[owner],before.overrides[owner])
  }
  await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(after.revision),"Paint "+label)
  evidence.checks.push({action:label,owners:event.owners,fields:event.colourFields,revision:after.revision})
  return after
}
async function regions(){
  return page.locator("canvas.design-surface").evaluate(async node=>{
    const ctx=node.getContext("2d")
    return Promise.all([[2,54,35,272],[152,398,258,43],[607,75,29,230]].map(async([x,y,w,h])=>{
      const pixels=ctx.getImageData(Math.floor(x*node.width/640),Math.floor(y*node.height/448),Math.floor(w*node.width/640),Math.floor(h*node.height/448)).data
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pixels))).join(",")
    }))
  })
}
try{
  await launch()
  evidence.step="Expand the effective black swatch for two original frames"
  const list=await open("#000000")
  assert.deepEqual(await groupWeight("#000000"),["400","400"])
  assert.equal(await list.getByRole("listitem").count(),10)
  const labels=await list.getByRole("listitem").allTextContents()
  for(const owner of ["Left Frame","Bottom Frame"])for(const label of ["Fill Colour","Top Left Colour","Top Right Colour","Bottom Left Colour","Bottom Right Colour"])
    assert.ok(labels.includes(owner+" · "+label))
  const start=await lease.journal(),stock=await raster(),original=await regions()
  await button(panel(),"Replace Colour").click()
  await hex().fill("9361CEE1")
  await until(async()=>await raster()!==stock,"Preview selected colour group")
  await hex().press("Escape")
  await until(async()=>await raster()===stock,"Cancel preview")
  assert.deepEqual(await lease.journal(),start)
  if(!await hex().isVisible())await button(panel(),"Replace Colour").click()
  await hex().fill("QQ")
  await hex().press("Enter")
  await assertFieldValidation(hex(), /Enter 6 or 8 hex digits/)
  await editor.close()
  await launch()
  await open("#000000")
  await button(panel(),"Replace Colour").click()
  assert.equal(await hex().inputValue(),"QQ")
  assert.deepEqual(await lease.journal(),start)
  await hex().fill("9361CEE1")
  const updated=await transaction("Replace ten frame channels",()=>hex().press("Enter"))
  for(const owner of [left,bottom])for(const field of fields)assert.deepEqual(updated.overrides[owner][field],[147,97,206,225])
  const paint=await until(async()=>{const hash=await raster();return hash!==stock && hash},"Paint committed group")
  const painted=await regions()
  assert.notEqual(painted[0],original[0])
  assert.notEqual(painted[1],original[1])
  assert.equal(painted[2],original[2])
  await open("#9361CE")
  assert.deepEqual(await groupWeight("#9361CE"),["700","700"])
  await page.screenshot({path:path.join(run,"selection-colours.png")})
  await panel().getByRole("button",{name:/^Reset #9361CE/}).click()
  await transaction("Reset the selected colour fields",()=>page.getByRole("menuitem",{name:"Reset to Original"}).click())
  await until(async()=>await raster()===stock,"Reset restores original raster")
  assert.deepEqual(await groupWeight("#000000"),["400","400"])
  await transaction("Undo grouped Reset",()=>button(page,"Undo").click(),-1)
  await until(async()=>await raster()===paint,"Undo restores the selected colour")
  await editor.close()
  await launch()
  await open("#9361CE")
  assert.equal(await raster(),paint)
  await transaction("Redo grouped Reset",()=>button(page,"Redo").click())
  await until(async()=>await raster()===stock,"Redo restores original pixels after reopen")
  for(const owner of [left,bottom])for(const field of fields)evidence.checks.push({id:"property-observations",owner,field,
    state:"normal",scope:"instance",verified:["setter","single-commit","effective-value","sibling-preserved","scoped-reset","undo-redo","reopen"],
    treatment:"Selection Colours"})
  evidence.checks.push({action:"Preserve unselected right edge and independent left and bottom raster regions",original,painted,labels})
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(run,"selection-colours-failure.png")})
  }
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
