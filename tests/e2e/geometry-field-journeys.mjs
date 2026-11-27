import assert from "node:assert/strict"
import {button, designRaster, expectedNumber, until} from "./stopped-editor.mjs"

const closeTo = (a,b,tolerance=.08) => Math.abs(a-b)<=tolerance
const geometryKey = {X:"left",Y:"top",Width:"width",Height:"height"}

// Compare the visible selection bounds in backing-canvas pixels. Window
// position and CSS zoom can change on a real relaunch.
async function surface(page,owner) {
  const box=await page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const canvas=document.querySelector("canvas.design-surface")
    const box=node.getBoundingClientRect(), viewport=canvas.getBoundingClientRect()
    return {
      left:(box.left-viewport.left)*canvas.width/viewport.width,
      top:(box.top-viewport.top)*canvas.height/viewport.height,
      width:box.width*canvas.width/viewport.width,
      height:box.height*canvas.height/viewport.height,
      rasterWidth:canvas.width, rasterHeight:canvas.height,
    }
  })
  return {box,pixels:await designRaster(page)}
}
async function sameSurface(page,owner,expected) {
  let actual
  try{
    return await until(async()=>{
      actual=await surface(page,owner)
      return actual.pixels===expected.pixels && Object.keys(actual.box).every(k=>closeTo(actual.box[k],expected.box[k])) && actual
    },"restored painted surface for "+owner)
  }catch(error){
    throw new Error(`${error.message}. Expected ${JSON.stringify(expected)}. Received ${JSON.stringify(actual)}.`,{cause:error})
  }
}
function field(page,name) {
  return page.getByRole("region",{name:"Selected properties"}).getByLabel(name,{exact:true})
}
function without(record,field) {
  return Object.fromEntries(Object.entries(record??{}).filter(([key])=>key!==field))
}

export async function numericJourney({page,owner,name,property,original,sibling,resetLabel,invalid,act,reopen,evidence,lease,previewTolerance=.16}) {
  const {journal,store}=lease
  const key=geometryKey[name]
  const coordinate=key==="left" || key==="width"
  const peer=geometryKey[sibling]
  const verifyValue=async(expected)=>{
    const input=field(page(),name).and(page().locator("input"))
    await until(async()=>await input.inputValue()===expectedNumber(expected),name+" = "+expected)
  }
  await verifyValue(original)
  const peerValue=await field(page(),sibling).inputValue()
  const start=await surface(page(),owner)
  const initial=await store()
  const bytes=await journal()
  await field(page(),name).fill(invalid)
  await field(page(),name).press("Tab")
  assert.equal(await field(page(),name).inputValue(),invalid)
  assert.equal(await field(page(),name).getAttribute("aria-invalid"),"true")
  await sameSurface(page(),owner,start)
  await field(page(),name).press("Escape")
  await verifyValue(original)
  assert.deepEqual(await journal(),bytes)
  const changed=Math.floor(original)+21.25
  const projection=coordinate ?
    (name==="X" && owner.endsWith("/vc_logo") ? start.box.rasterWidth/640 : start.box.rasterHeight/480) :
    start.box.rasterHeight/448
  const expected=start.box[key]+(changed-original)*projection
  const preview=async()=>{
    await field(page(),name).fill(String(changed))
    let painted
    try{
      return await until(async()=>{
        painted=await surface(page(),owner)
        return closeTo(painted.box[key],expected,previewTolerance) && closeTo(painted.box[peer],start.box[peer]) && painted
      },name+" at the projected position or extent")
    }catch(error){
      throw new Error(`${error.message}. Expected ${key} ${expected} and ${peer} ${start.box[peer]}. `+
        `Original ${JSON.stringify(start)}. Preview ${JSON.stringify(painted)}.`,{cause:error})
    }
  }
  const painted=await preview()
  assert.deepEqual(await journal(),bytes)
  await field(page(),name).press("Escape")
  await sameSurface(page(),owner,start)
  await verifyValue(original)
  assert.deepEqual(await journal(),bytes)
  await act("Commit "+name+" preview",async()=>{
    await preview()
    await field(page(),name).press("Enter")
    await field(page(),name).press("Tab")
  })
  await sameSurface(page(),owner,painted)
  await verifyValue(changed)
  const after=await store()
  assert.deepEqual(without(after.overrides[owner],property),without(initial.overrides[owner],property))
  const reset=await act("Reset "+resetLabel,()=>button(page(),"Reset "+resetLabel+" to Original").click())
  const sourceValue=reset.originals[owner][property]
  assert.equal(reset.overrides[owner]?.[property]??sourceValue,sourceValue)
  await sameSurface(page(),owner,start)
  await verifyValue(original)
  assert.deepEqual(without(reset.overrides[owner],property),without(after.overrides[owner],property))
  assert.equal(await field(page(),sibling).inputValue(),peerValue)
  await act("Undo",()=>button(page(),"Undo").click(),-1)
  await sameSurface(page(),owner,painted)
  await verifyValue(changed)
  await act("Redo",()=>button(page(),"Redo").click())
  await sameSurface(page(),owner,start)
  const saved=await journal()
  await reopen()
  await verifyValue(original)
  assert.equal(await field(page(),sibling).inputValue(),peerValue)
  await sameSurface(page(),owner,start)
  assert.deepEqual(await journal(),saved)
  evidence.checks.push({
    id:"property-observations",owner,field:property,
    verified:["control","setter","effective-value","preview","invalid-recovery","cancel","single-commit","design",
      "scoped-reset","sibling-preserved","undo-redo","reopen"],
    original,sourceValue,changed,sibling,peerValue,resetRevision:reset.revision,sourceSurface:start,editedSurface:painted,
  })
}

export async function selectorJourney({page,owner,name,property,original,changed,choose,act,inspect,reopen,evidence,lease}) {
  const {journal,store}=lease
  const start=await inspect(original)
  const source=await surface(page(),owner)
  await choose(changed)
  const edited=await inspect(changed)
  const changedSurface=await surface(page(),owner)
  const before=await store()
  const reset=await act("Reset "+name,()=>button(page(),"Reset "+name+" to Original").click())
  assert.deepEqual(await inspect(original),start)
  await sameSurface(page(),owner,source)
  const siblingKeys=Object.keys(before.overrides[owner]??{}).filter(key=>key!==property)
  for (const key of siblingKeys) assert.deepEqual(reset.overrides[owner]?.[key],before.overrides[owner][key])
  await act("Undo",()=>button(page(),"Undo").click(),-1)
  assert.deepEqual(await inspect(changed),edited)
  await sameSurface(page(),owner,changedSurface)
  await act("Redo",()=>button(page(),"Redo").click())
  assert.deepEqual(await inspect(original),start)
  const saved=await journal()
  await reopen()
  assert.deepEqual(await inspect(original),start)
  await sameSurface(page(),owner,source)
  assert.deepEqual(await journal(),saved)
  evidence.checks.push({
    id:"property-observations",owner,field:property,options:[original,changed],
    verified:["control","effective-value","setter","single-commit","design","scoped-reset","sibling-preserved","dependent-fields","undo-redo","reopen"],
    original,changed,start,edited,resetRevision:reset.revision,sourceSurface:source,changedSurface,
  })
}
