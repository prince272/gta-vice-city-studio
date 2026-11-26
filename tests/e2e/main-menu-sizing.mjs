import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {numericJourney,selectorJourney} from "./geometry-field-journeys.mjs"
import {button, chooseZoom, designRaster, editorFailure, expectedNumber, stoppedEditor, trackedEdits, until, profileEditorStep, privateAuthoringLease} from "./stopped-editor.mjs"

const output=process.argv[2]
const profile=path.join(path.dirname(output),"sizing-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=privateAuthoringLease(output,"main-menu-sizing"), {journal,store}=lease
const editor=stoppedEditor(evidence), edits=trackedEdits(evidence,store)
const main="MENUPAGE_START_MENU", logo=main+"/image/vc_logo", optionsId=main+"/entry/1"
const owners=[logo,...[0,1,2].map(slot=>main+"/entry/"+slot)]
let page, selected, baseline
const treeRow=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const sizing=()=>panel().getByRole("combobox",{name:"Sizing",exact:true})
const field=name=>panel().getByLabel(name,{exact:true})
const outline=()=>page.locator('.design-selection[data-owner="'+selected+'"]')
const act=profileEditorStep(evidence,"Edit through saved revision",
  (name,perform,step)=>edits.action(selected,name,perform,step))

const openSession=profileEditorStep(evidence,"Launch and connect",async()=>{
  page=await editor.launch(profile)
  await lease.connect(page)
  if (await treeRow(main).getAttribute("aria-expanded")==="false") await treeRow(main).locator(".disclosure").click()
})
async function select(id) {
  selected=id
  await treeRow(id).click()
  await sizing().waitFor()
}
async function reopenOwner() {
  await editor.close()
  await openSession()
  assert.equal(await treeRow(selected).getAttribute("aria-selected"),"true")
}
const choose=mode=>act("Select "+mode,async()=>{
  await sizing().click()
  await page.getByRole("option",{name:mode,exact:true}).click()
})
const set=(name,value)=>act("Set "+name+" = "+value,async()=>{
  const input=field(name).and(panel().locator('[data-slot="number-field-input"]'))
  await input.fill(String(value))
  await input.press("Enter")
  await input.press("Tab")
})
const reset=name=>act("Reset "+name,()=>button(panel(),"Reset "+name+" to Original").click())
const undo=()=>act("Undo",()=>button(page,"Undo").click(),-1)
const redo=()=>act("Redo",()=>button(page,"Redo").click())
const near=(a,b,tolerance=.015)=>Math.abs(a-b)<=tolerance
const authoredSize=value=>({width:Number(expectedNumber(value.width)),height:Number(expectedNumber(value.height))})

const size=profileEditorStep(evidence,"Inspect size and outline",async(mode,expected={})=>{
  await until(async()=>(await sizing().innerText()).trim()===mode,"Sizing "+mode)
  const dimensions={}
  const record=await store()
  for (const name of ["Width","Height"]) {
    const key=name.toLowerCase(), row=panel().locator('[data-property-id="layout.'+key+'"]')
    const control=row.getByLabel(name,{exact:true}).and(row.locator(mode==="Fixed"?'[data-slot="number-field-input"]':"output"))
    await control.waitFor({state:"visible"})
    assert.equal(await row.locator('[data-slot="number-field-input"]').count(),mode==="Fixed" ? 1 : 0)
    if (mode==="Fixed") assert.ok(await control.isEditable())
    else assert.ok(await control.evaluate(node=>node.tagName==="OUTPUT"))
    const result=await until(async()=>{
      const raw=await control.evaluate(node=>node.tagName==="OUTPUT" ? node.textContent.trim() : node.value)
      const projected=await outline().evaluate((node,dimension)=>{
        const canvas=document.querySelector("canvas.design-surface")
        const scale=canvas.height/(dimension==="width" ? 480 : 448)
        return parseFloat(node.style[dimension])/(Number(canvas.dataset.zoom)*scale)
      },key)
      const id="layout."+key
      const value=mode==="Fixed" ? record.overrides[selected]?.[id]??record.originals?.[selected]?.[id] : projected
      return Number.isFinite(value) && near(projected,value,.002) && raw===expectedNumber(value) &&
        (expected[key]===undefined || near(value,expected[key],.002)) && {value}
    },name+" "+(expected[key]??"measured")+" in "+mode)
    dimensions[key]=result.value
    assert.match(await row.innerText(),/\bpx\b/i)
  }
  return dimensions
})

async function checkOutline(dimensions) {
  const measured=await until(async()=>{
    const geometry=await outline().evaluate(node=>{
      const box=node.getBoundingClientRect(), canvas=document.querySelector("canvas.design-surface")
      return {width:box.width,height:box.height,zoom:Number(canvas.dataset.zoom),rasterHeight:canvas.height}
    })
    const w=dimensions.width*geometry.rasterHeight/480*geometry.zoom
    const h=dimensions.height*geometry.rasterHeight/448*geometry.zoom
    return near(geometry.width,w,0.15) && near(geometry.height,h,0.15) && geometry
  },"painted "+selected+" Size outline "+JSON.stringify(dimensions))
  return measured
}
async function checkOptions(mode) {
  const bytes=await journal()
  await sizing().click()
  await page.getByRole("option",{name:"Fixed",exact:true}).waitFor()
  const items=await page.getByRole("option").allTextContents()
  assert.deepEqual(items.map(v=>v.trim()).sort(),["Content","Fixed"])
  await page.keyboard.press("Escape")
  await until(async()=>(await sizing().innerText()).trim()===mode,"dismissed Sizing choice")
  assert.deepEqual(await journal(),bytes)
  const names=await panel().locator('[data-property-id^="layout."]').evaluateAll(nodes=>nodes.map(n=>n.dataset.propertyId))
  const at=names.indexOf("layout.sizing")
  assert.ok(at>=0)
  assert.deepEqual(names.slice(at,at+3),["layout.sizing","layout.width","layout.height"])
}

async function exerciseLogo() {
  await select(logo)
  const stock=await size("Fixed",{width:130,height:130})
  await checkOptions("Fixed")
  await checkOutline(stock)
  const original=await designRaster(page)
  await choose("Content")
  const content=await size("Content",{width:256,height:256})
  await checkOutline(content)
  await until(async()=>await designRaster(page)!==original,"logo drawn at intrinsic image size")
  await reset("Sizing")
  await size("Fixed",stock)
  await until(async()=>await designRaster(page)===original,"original logo extent")
  await set("Height",94.5)
  await size("Fixed",{width:130,height:94.5})
  const resizedHeight=await until(async()=>{const v=await designRaster(page);return v!==original && v},"logo height")
  const raw=await journal()
  await field("Width").fill("-1")
  await field("Width").press("Tab")
  assert.equal(await field("Width").getAttribute("aria-invalid"),"true")
  assert.equal(await field("Width").inputValue(),"-1")
  assert.equal(await designRaster(page),resizedHeight)
  await field("Width").press("Escape")
  await size("Fixed",{width:130,height:94.5})
  assert.deepEqual(await journal(),raw)
  for (const percent of [50,75]) {
    await chooseZoom(page,percent)
    await field("Width").fill("175.25")
    const outline=await checkOutline({width:175.25,height:94.5})
    const previewed=await until(async()=>{const p=await designRaster(page);return p!==resizedHeight && p},"live logo width preview")
    assert.deepEqual(await journal(),raw)
    if (percent===50) {
      await field("Width").press("Escape")
      await until(async()=>await designRaster(page)===resizedHeight,"cancelled logo preview")
      assert.deepEqual(await journal(),raw)
    } else {
      await act("Commit previewed Width",async()=>{
        await field("Width").press("Enter")
        await field("Width").press("Tab")
      })
    }
    evidence.checks.push({owner:logo,action:"Painted W preserves H",percent,outline,previewed})
  }
  const committed=await designRaster(page)
  await reset("Size Width")
  await size("Fixed",{width:130,height:94.5})
  await until(async()=>await designRaster(page)===resizedHeight,"Reset to recorded logo width")
  await undo()
  await size("Fixed",{width:175.25,height:94.5})
  assert.equal(await designRaster(page),committed)
  await redo()
  await size("Fixed",{width:130,height:94.5})
  const saved=await journal()
  await editor.close()
  await openSession()
  assert.equal(await treeRow(logo).getAttribute("aria-selected"),"true")
  await size("Fixed",{width:130,height:94.5})
  assert.equal(await designRaster(page),resizedHeight)
  assert.deepEqual(await journal(),saved)
  await set("Width",0)
  await size("Fixed",{width:0,height:94.5})
  assert.notEqual(await designRaster(page),resizedHeight)
  await reset("Size Width")
  await reset("Size Height")
  await size("Fixed",stock)
  assert.equal(await designRaster(page),original)
  evidence.checks.push({owner:logo,action:"Independent dimensions and original Reset through reopening",stock,content,original,committed,resizedHeight})
  const common=["control","effective-value","setter","single-commit","design","scoped-reset","sibling-preserved"]
  evidence.checks.push(
    {id:"property-observations",owner:logo,field:"layout.sizing",verified:["control","effective-value","setter","single-commit","design","scoped-reset","dependent-fields","derived","cancel"],listedOptions:["Content","Fixed"],options:["Content","Fixed"]},
    {id:"property-observations",owner:logo,field:"layout.width",verified:[...common,"preview","invalid-recovery","cancel","undo-redo","reopen"]},
    {id:"property-observations",owner:logo,field:"layout.height",verified:[...common,"reopen"]},
  )
}

async function exerciseRow(id,slot) {
  await select(id)
  const stock=await size("Content")
  assert.ok(stock.width>0 && stock.height>0)
  await checkOptions("Content")
  await checkOutline(stock)
  let measured=stock
  if (id===optionsId) {
    await set("Horizontal Font Scale",0.85)
    measured=await until(async()=>{const value=await size("Content");return value.width>stock.width && value},"scaled Content width")
  }
  const caption=await designRaster(page)
  await choose("Fixed")
  const frozen=authoredSize(measured)
  await size("Fixed",frozen)
  await checkOutline(frozen)
  await set("Height",42)
  await set("Width",142.25)
  await size("Fixed",{width:142.25,height:42})
  await checkOutline({width:142.25,height:42})
  assert.equal(await designRaster(page),caption)
  await choose("Content")
  await size("Content",measured)
  await choose("Fixed")
  await size("Fixed",{width:142.25,height:42})
  await set("Width",0)
  await size("Fixed",{width:0,height:42})
  // The canvas consumes the original menu band even when the authored box
  // has zero width. Change selection before the click to prove the hit.
  await treeRow(logo).click()
  const canvas=await page.locator("canvas.design-surface").boundingBox()
  const rowY=170+slot*29
  await page.mouse.click(canvas.x+canvas.width*.42,canvas.y+canvas.height*(rowY+12)/448)
  await until(async()=>await treeRow(id).getAttribute("aria-selected")==="true","source menu band with zero width")
  await size("Fixed",{width:0,height:42})
  await reset("Size Width")
  await size("Fixed",{width:stock.width,height:42})
  await checkOutline({width:stock.width,height:42})
  await reset("Size Height")
  await size("Fixed",stock)
  await reset("Sizing")
  await size("Content",measured)
  if (id===optionsId) {
    await set("Horizontal Font Scale",0.6)
    await size("Content",stock)
  }
  assert.deepEqual((await store()).overrides,baseline.overrides)
  evidence.checks.push({owner:id,action:"Content measurement, Fixed dimensions, independent Reset and source row band",stock,measured,caption})
  const common=["control","effective-value","setter","single-commit","design","scoped-reset","sibling-preserved","derived"]
  evidence.checks.push(
    {id:"property-observations",owner:id,field:"layout.sizing",verified:["control","effective-value","setter","single-commit","design","scoped-reset","dependent-fields","derived","cancel"],listedOptions:["Content","Fixed"],options:["Content","Fixed"]},
    ...["layout.width","layout.height"].map(field=>({id:"property-observations",owner:id,field,verified:common})),
  )
}

async function verifySizeResets(id) {
  await select(id)
  const original=id===logo ? "Fixed" : "Content"
  const stock=await size(original)
  if (original==="Content") {
    await choose("Fixed")
    await size("Fixed",authoredSize(stock))
    // Fixed initially seeds rounded authored dimensions. The scoped-reset
    // pixel journey starts at the exact captured dimensions it must restore.
    await reset("Size Width")
    await reset("Size Height")
  }
  const fixed=await size("Fixed",stock)
  const journey={page:()=>page,owner:id,act,reopen:reopenOwner,evidence,lease}
  for (const [name,sibling] of [["Width","Height"],["Height","Width"]]) {
    await numericJourney({...journey,name,sibling,original:fixed[name.toLowerCase()],property:"layout."+name.toLowerCase(),
      resetLabel:"Size "+name,invalid:"-1"})
  }
  if (original==="Content") await reset("Sizing")
  const alternate=original==="Content" ? "Fixed" : "Content"
  await selectorJourney({...journey,name:"Sizing",property:"layout.sizing",original,changed:alternate,
    choose:async mode=>{
      await choose(mode)
      if (mode==="Fixed") await set("Width",160.25)
    },inspect:async mode=>{
      let expected=stock
      if (mode===alternate) expected=mode==="Content" ? {width:256,height:256} : {width:160.25,height:Number(expectedNumber(stock.height))}
      const result=await size(mode,expected)
      await checkOutline(expected)
      return result
    }})
  if (original==="Content") {
    await choose("Fixed")
    await reset("Size Width")
    if (await button(panel(),"Reset Size Height to Original").count()) await reset("Size Height")
    await reset("Sizing")
  }
  assert.deepEqual((await store()).overrides,baseline.overrides)
}

try {
  assert.equal(process.platform,"win32")
  await openSession()
  baseline=await edits.start()
  for (const id of owners) assert.equal(baseline.overrides[id],undefined,"Expected stock QA box for "+id)
  await exerciseLogo()
  for (const [slot,id] of owners.slice(1).entries()) await exerciseRow(id,slot)
  for (const id of owners) await verifySizeResets(id)
  assert.deepEqual((await store()).overrides,baseline.overrides)
  evidence.outcome="Passed"
  delete evidence.step
} catch (error) {
  evidence.failure=String(error).split("Browser logs:")[0]
  console.error(evidence.step,error)
  process.exitCode=1
  if(page && !page.isClosed()){
    evidence.dimensionControls=await panel().locator('[data-property-id="layout.width"], [data-property-id="layout.height"]').evaluateAll(rows=>
      rows.map(row=>({field:row.dataset.propertyId,control:row.querySelector("input,output")?.outerHTML,reading:row.innerText})))
  }
  evidence.inspectorFailure=await editorFailure(page).catch(error=>({error:String(error)}))
  try {
    if (page?.isClosed()) await openSession()
    await edits.restoreFailedEdits(page)
  } catch (recovery) { evidence.recoveryFailure=String(recovery); console.error(recovery) }
} finally {
  try { await editor.close() }
  finally {
    const final=await store().catch(()=>undefined)
    evidence.finalRevision=final?.revision
    evidence.finalOverrides=final?.overrides
    await lease.close().catch(error=>{evidence.leaseError=String(error);process.exitCode=1})
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
