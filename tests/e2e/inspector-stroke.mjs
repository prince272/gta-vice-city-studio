import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"shared-image-design")
const backdrop="MENUPAGE_START_MENU/backdrop",left=backdrop+"/frame/left",top=backdrop+"/frame/top"
let page
const tree=owner=>page.locator(`[data-instance-id="${owner}"]`)
const search=()=>page.getByLabel("Search Properties")
const row=field=>page.locator(`[data-property-id="${field}"]`)
const stroke=()=>button(page,"Stroke")
const toggle=()=>row("surface.border").getByRole("switch")
const raster=()=>designRaster(page)
async function launch(){
  page=await editor.launch(path.join(run,"stroke-profile"))
  await lease.connect(page)
}
async function transaction(action,command,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const next=await lease.store()
    assert.ok(next.revision<=before.revision+1)
    return next.revision===before.revision+1 && next
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command)
  assert.deepEqual(before.originals,after.originals)
  assert.deepEqual(before.project,after.project)
  await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(after.revision),"Paint "+action)
  evidence.checks.push({action,command,field:event.field,revision:after.revision})
  return after
}
async function select(owner){
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await tree(owner).click()
  await search().fill("Stroke")
}
async function header(){
  const toggleBounds=await toggle().boundingBox(),headingBounds=await stroke().boundingBox()
  assert.ok(toggleBounds && headingBounds)
  const middle=toggleBounds.y+toggleBounds.height/2
  assert.ok(middle>=headingBounds.y && middle<=headingBounds.y+headingBounds.height,
    `Stroke enablement belongs in the heading: ${JSON.stringify({toggleBounds,headingBounds})}`)
}
async function choose(control,option){
  await control.click()
  const list=await until(()=>control.getAttribute("aria-controls"),"Open "+option+" list")
  await page.locator(`[id="${list}"]`).getByRole("option",{name:option,exact:true}).click()
}
async function captureLayouts(){
  const panel=page.getByRole("region",{name:"Selected properties"}),before=await lease.journal()
  const initial=(await panel.boundingBox()).width
  async function resize(target){
    const current=(await panel.boundingBox()).width
    if(Math.abs(current-target)<=1)return
    const handle=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=handle.x+handle.width/2,y=handle.y+handle.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+current-target,y,{steps:8})
    await page.mouse.up()
    await until(async()=>Math.abs((await panel.boundingBox()).width-target)<=1,"Resize Stroke inspector")
  }
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    for(const pixels of [520,320]){
      await resize(pixels)
      await header()
      const a=await row("surface.strokePosition").boundingBox(),b=await row("surface.borderWidth").boundingBox()
      assert.ok(a.x+a.width<=b.x+1 && Math.abs(a.y-b.y)<2,JSON.stringify({a,b}))
      const trigger=row("surface.borderColor").locator('[data-slot="color-picker-trigger"]')
      for(const token of ["#D34B87","86.27%"]){
        const bounds=await trigger.getByText(token,{exact:true}).evaluate(node=>{
          const range=document.createRange()
          range.selectNodeContents(node)
          const ink=range.getBoundingClientRect(),box=node.getBoundingClientRect(),button=node.closest("button").getBoundingClientRect()
          return {shown:ink.left>=box.left-1 && ink.right<=box.right+1 && ink.left>=button.left-1 && ink.right<=button.right+1 &&
            ink.top>=button.top-1 && ink.bottom<=button.bottom+1,text:ink.width,available:box.width}
        })
        assert.ok(bounds.shown,`${token} clipped at ${pixels} CSS px in ${theme}: ${JSON.stringify(bounds)}`)
      }
      const file=`stroke-${theme.toLowerCase()}-${pixels}.png`
      await panel.screenshot({path:path.join(run,file)})
      evidence.checks.push({action:"Stroke layout",theme,pixels,file,position:a,weight:b})
    }
  }
  await resize(initial)
  assert.deepEqual(await lease.journal(),before)
}
async function buttonStrokes(){
  const start="MENUPAGE_START_MENU/entry/0",options="MENUPAGE_START_MENU/entry/1",owners=[start,options]
  const field="surface.strokePosition",colour="state.focused.surface.borderColor"
  const control=key=>row(key).getByRole("combobox")
  for(const owner of owners){
    await select(owner)
    assert.equal(await stroke().count(),0)
    await search().fill("Button Style")
    await transaction("Choose Flat on "+owner,"set",()=>choose(control("button.treatment"),"Flat"))
  }
  await select(start)
  await tree(options).click({modifiers:["Control"]})
  await search().fill("Stroke")
  const weight=row("surface.borderWidth").getByLabel("Border Width",{exact:true})
  await weight.fill("8")
  await transaction("Set both Button weights","set",()=>weight.press("Enter"))
  const canvas=page.locator("canvas.design-surface")
  const geometry=async()=>{const frames=JSON.parse(await canvas.getAttribute("data-button-frames"));return owners.map(id=>[frames[id].hit,frames[id].bounds])}
  const bounds=await geometry(),inside=await raster()
  await transaction("Center both Button strokes","set",()=>choose(control(field),"Center"))
  const center=await until(async()=>{const hash=await raster();return hash!==inside && hash},"Center stroke paint")
  await transaction("Place both Button strokes outside","set",()=>choose(control(field),"Outside"))
  const outside=await until(async()=>{const hash=await raster();return hash!==center && hash},"Outside stroke paint")
  assert.notEqual(outside,inside)
  assert.deepEqual(await geometry(),bounds)
  const state=control("inspection.selectionAppearanceState")
  const before=await lease.journal()
  await choose(state,"Focused")
  assert.deepEqual(await lease.journal(),before)
  assert.equal(await row(field).count(),0)
  await button(row(colour),"Focused Border Colour").click()
  const hex=page.getByRole("textbox",{name:"Hex",exact:true})
  await hex.fill("278DB1C7")
  const changed=await transaction("Set Focused stroke for both Buttons","set",()=>hex.press("Enter"))
  await page.keyboard.press("Escape")
  for(const owner of owners){
    assert.deepEqual(changed.overrides[owner][colour],[39,141,177,199])
    assert.equal(changed.overrides[owner][field],2)
  }
  const savedColour=await lease.journal()
  const invalidHex=()=>page.getByRole("textbox",{name:"Hex",exact:true})
  await button(row(colour),"Focused Border Colour").click()
  await invalidHex().fill("G7")
  await invalidHex().press("Enter")
  await assertFieldValidation(invalidHex(), /Enter 6 or 8 hex digits/)
  await editor.close()
  await launch()
  await select(start)
  await tree(options).click({modifiers:["Control"]})
  await search().fill("Stroke")
  await choose(control("inspection.selectionAppearanceState"),"Focused")
  await button(row(colour),"Focused Border Colour").click()
  assert.equal(await invalidHex().inputValue(),"G7")
  assert.deepEqual(await lease.journal(),savedColour)
  await invalidHex().press("Escape")
  evidence.checks.push({action:"Recovered invalid selected Focused RGBA",owners,field:colour})
  await select(start)
  await search().fill("")
  await tree(start).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  const name="Menu row stroke"
  await page.getByLabel("New Design Name",{exact:true}).fill(name)
  const created=await transaction("Capture Button stroke definition","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  await button(page,"Return to Properties").click()
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await transaction("Apply shared Button stroke","shared-apply",()=>button(page,"Apply Shared Design").click())
  await button(page,"Edit Shared").click()
  await search().fill("Stroke")
  await header()
  const authored=await transaction("Edit shared Button position","shared-set",()=>choose(control(field),"Center"))
  assert.equal(authored.sharedDesigns[design].fields[field],1)
  await choose(control("inspection.sharedAppearanceState"),"Focused")
  await search().fill("Focused Border Colour")
  assert.ok(await button(row(colour),"Focused Border Colour").isVisible())
  const savedShared=await lease.journal()
  await button(row(colour),"Focused Border Colour").click()
  await invalidHex().fill("Z8")
  await invalidHex().press("Enter")
  await editor.close()
  await launch()
  await select(start)
  await search().fill("")
  await button(page,"Edit Shared").click()
  await search().fill("Stroke")
  await choose(control("inspection.sharedAppearanceState"),"Focused")
  await search().fill("Focused Border Colour")
  await button(row(colour),"Focused Border Colour").click()
  assert.equal(await invalidHex().inputValue(),"Z8")
  assert.deepEqual(await lease.journal(),savedShared)
  await invalidHex().press("Escape")
  await search().fill("Stroke")
  await choose(control("inspection.sharedAppearanceState"),"Normal")
  evidence.checks.push({action:"Recovered invalid shared Focused RGBA",design,field:colour})
  assert.match(await control(field).innerText(),/Center/)
  await transaction("Reset shared stroke position to creation","shared-reset",()=>button(row(field),"Reset Stroke Position to Creation Defaults").click())
  assert.match(await control(field).innerText(),/Outside/)
  for(const owner of owners)evidence.checks.push({id:"property-observations",owner,field,state:"normal",scope:"instance",
    verified:["control","setter","single-commit","effective-value","design"],options:["Center","Outside"]})
  evidence.checks.push({id:"property-observations",owner:start,field,state:"normal",scope:"shared-definition",
    verified:["control","setter","single-commit","effective-value","scoped-reset","reopen"],options:["Center"]})
  for(const owner of owners)evidence.checks.push({id:"property-observations",owner,field:"surface.borderColor",state:"focused",scope:"instance",
    verified:["control","setter","single-commit","effective-value","invalid-recovery","reopen"]})
  evidence.checks.push({id:"button-stroke-placement",owners,field,inside,center,outside,bounds})
}
try{
  await launch()
  await select(left)
  const stock=await raster(), pristine=await lease.journal()
  evidence.step="Compare Border Visible with the Stroke header"
  await header()
  await stroke().press("Space")
  assert.equal(await stroke().getAttribute("aria-expanded"),"false")
  assert.ok(await toggle().isVisible())
  assert.deepEqual(await lease.journal(),pristine)
  await transaction("Enable Stroke from collapsed section","set",()=>toggle().press("Space"))
  assert.equal(await stroke().getAttribute("aria-expanded"),"false")
  await stroke().press("Enter")
  const weight=()=>row("surface.borderWidth").getByLabel("Border Width",{exact:true})
  const position=row("surface.strokePosition").getByLabel("Stroke Position",{exact:true})
  assert.ok(await weight().isVisible() && await position.isVisible())
  assert.ok(await button(row("surface.borderColor"),"Border Colour").isVisible())
  assert.equal(await row("surface.borderStyle").isVisible(),false)
  await button(page,"Stroke Details").press("Space")
  assert.ok(await row("surface.borderStyle").isVisible())
  await button(page,"Stroke Details").press("Space")
  await search().fill("Border Style")
  assert.ok(await row("surface.borderStyle").isVisible())
  await search().fill("Border Colour")
  await button(row("surface.borderColor"),"Border Colour").click()
  const hex=()=>page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  await hex().fill("D34B87DC")
  await transaction("Commit RGBA stroke","set",()=>hex().press("Enter"))
  await page.keyboard.press("Escape")
  await search().fill("Border Width")
  await weight().fill("6.256")
  await transaction("Set stroke width","set",()=>weight().press("Enter"))
  const painted=await until(async()=>{const hash=await raster();return hash!==stock && hash},"Visible authored stroke")
  await search().fill("Stroke")
  const hidden=await transaction("Hide authored Stroke","set",()=>toggle().click())
  assert.deepEqual(hidden.overrides[left]["surface.borderColor"],[211,75,135,220])
  assert.equal(hidden.overrides[left]["surface.borderWidth"],6.26)
  await until(async()=>await raster()===stock,"Hide without removing definition")
  await transaction("Restore authored Stroke","set",()=>button(page,"Undo").click(),-1)
  await until(async()=>await raster()===painted,"Restored Stroke after undo")
  await page.screenshot({path:path.join(run,"stroke-instance.png")})
  await captureLayouts()
  await tree(top).click({modifiers:["Control"]})
  await search().fill("Stroke")
  const mixed=row("surface.border").getByRole("checkbox")
  assert.equal(await mixed.getAttribute("aria-checked"),"mixed")
  await transaction("Enable mixed strokes","set",()=>mixed.press("Space"))
  await header()
  assert.equal(await weight().getAttribute("placeholder"),"Mixed")
  await editor.close()
  await launch()
  await select(left)
  await header()
  assert.equal(await weight().inputValue(),"6.26")
  await transaction("Reset only stroke width","reset",()=>button(row("surface.borderWidth"),"Reset Border Width to Original").click())
  const saved=await lease.store()
  assert.deepEqual(saved.overrides[left]["surface.borderColor"],[211,75,135,220])
  evidence.checks.push({id:"property-observations",owner:left,field:"surface.borderWidth",state:"normal",scope:"instance",
    verified:["control","effective-value","setter","single-commit","scoped-reset","reopen"]})
  evidence.checks.push({id:"property-observations",owner:left,field:"surface.border",state:"normal",scope:"instance",
    verified:["control","effective-value","setter","single-commit","design","dependent-fields"]})
  await buttonStrokes()
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(run,"stroke-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
