import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {expectRotationHover, rotationCorner, rotationGeometry} from "./rotation-gesture.mjs"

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
  page=await editor.launch(path.join(directory,"backdrop-transforms-profile"))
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
const backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
const frames=["left","right","top","bottom"].map(side=>backdrop+"/frame/"+side)
const labels={"layout.x":"X","layout.y":"Y","transform.rotation":"Rotation","transform.flipX":"Flip Horizontally","transform.flipY":"Flip Vertically"}
const same=(r,name)=>until(async()=>await designRaster(page)===r,name)
const changed=(r,name)=>until(async()=>{const next=await designRaster(page);return next!==r && next},name)
const outline=id=>page.locator('.design-selection[data-owner="'+id+'"]')
async function bounds(id){
  await select(id)
  return until(async()=>{const b=await outline(id).boundingBox();return b?.width>0 && b.height>0 && b},"Outline "+id)
}
async function control(id){
  const label=labels[id]
  evidence.step="Find Menu Backdrop "+label
  await search(id.startsWith("layout.")?"Location":label)
  await until(async()=>await field(id).count()===1,evidence.step)
  return id.includes("flip")?field(id).getByRole("switch",{name:label,exact:true}):field(id).getByLabel(label,{exact:true}).and(page.locator(':not([aria-hidden="true"])'))
}
function observed(id,verified,more={}){
  evidence.checks.push({id:"backdrop-transform",owner:backdrop,field:id,scope:"instance",verified,...more})
}
async function fieldJourney(id){
  await select(backdrop)
  const node=await control(id),plain=await designRaster(page),before=await lease.store(),bytes=await lease.journal()
  const number=!id.includes("flip"),value=id==="transform.rotation"?23.46:id==="layout.x"?31.46:17.46
  let changedState,paint
  const checks=["control","effective-value","setter","design","single-commit","reopen","undo-redo","scoped-reset","sibling-preserved"]
  if(number){
    assert.equal(Number(await node.inputValue()),0)
    await node.fill(id==="transform.rotation"?"361":"16385");assert.equal(await node.getAttribute("aria-invalid"),"true")
    await same(plain,"Invalid root coordinates do not repaint")
    await node.press("Escape");await node.fill(String(value-.004))
    paint=await changed(plain,"Draft changes backdrop pixels")
    assert.deepEqual(await lease.journal(),bytes)
    await node.press("Escape");await same(plain,"Cancel restores backdrop")
    await node.fill(String(value-.004));changedState=await commit("Set backdrop "+id,"set",()=>node.press("Enter"))
    await same(paint,"Committed root matches draft");assert.equal(await node.inputValue(),String(value))
    checks.push("invalid-recovery","preview","cancel")
  }else{
    assert.equal(await node.getAttribute("aria-checked"),"false")
    changedState=await commit("Enable "+labels[id],"set",()=>node.press("Space"))
    assert.equal(await node.getAttribute("aria-checked"),"true")
    paint=await changed(plain,"Flip the image and framing polygons")
  }
  assert.deepEqual(changedState.overrides,{...before.overrides,[backdrop]:{...before.overrides[backdrop],[id]:number?value:1}})
  const saved=await lease.journal()
  await editor.close();await open();await select(backdrop);await control(id)
  assert.deepEqual(await lease.journal(),saved);await same(paint,"Reopened transformed backdrop")
  const label=id.startsWith("layout.")?"Location "+labels[id]:labels[id]
  await commit("Reset "+label,"reset",()=>button(field(id),"Reset "+label+" to Original").click())
  await same(plain,"Reset restores original backdrop")
  await commit("Undo "+label,"reset",()=>button(page,"Undo").click(),-1);await same(paint,"Undo restores transformed backdrop")
  await commit("Redo "+label,"reset",()=>button(page,"Redo").click());await same(plain,"Redo restores original backdrop")
  observed(id,checks,number?{plain,paint}:{plain,paint,options:["On","Off"],listedOptions:["On","Off"]})
}
async function gestures(){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:"1280 × 720",exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-raster")==="1280x720","Wide preview")
  await chooseZoom(page,25)
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-pointer-shown")==="true","Fixed cursor sample")
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await select(frames[0])
  const frameAngle=await control("transform.rotation")
  await frameAngle.fill("7.25")
  await commit("Author the Left Frame before moving its root","set",()=>frameAngle.press("Enter"))
  const beforeParts={}
  const siblings=[logo,heading,...rows,main+"/highlight",main+"/cursor"]
  for(const id of [image,...frames,...siblings])beforeParts[id]=await bounds(id)
  await select(backdrop);const b=await canvas().boundingBox(),x=b.x+b.width*.15,y=b.y+b.height*.72
  const baseline=await lease.store(),bytes=await lease.journal(),plain=await designRaster(page)
  const readPixels=()=>canvas().evaluateHandle(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data)
  const original=await readPixels()
  await search("Opacity")
  const opacity=field("surface.opacity").getByLabel("Opacity",{exact:true})
  await opacity.fill("0")
  await changed(plain,"Isolate foreground pixels using the real opacity preview")
  const foreground=await readPixels()
  await opacity.press("Escape");await same(plain,"Restore the stock composition before dragging")
  assert.deepEqual(await lease.journal(),bytes)
  async function drag(dx,dy){
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5})
  }
  await drag(16,9)
  const trial=await changed(plain,"Backdrop drag live preview")
  assert.deepEqual(await lease.journal(),bytes)
  await canvas().press("Escape");await page.mouse.up();await same(plain,"Cancel root drag")
  await drag(16,9);await same(trial,"Repeat drag")
  const moved=await commit("Move backdrop and all its parts","move",()=>page.mouse.up())
  await same(trial,"Committed drag matches its last preview")
  assert.ok(Math.abs(moved.overrides[backdrop]["layout.x"]-16*640/b.width)<.02)
  assert.ok(Math.abs(moved.overrides[backdrop]["layout.y"]-9*448/b.height)<.02)
  assert.deepEqual(moved.overrides,{...baseline.overrides,[backdrop]:moved.overrides[backdrop]})
  const pixels=await canvas().evaluate((c,{original,foreground,dx,dy})=>{
    const frame=c.getContext("2d").getImageData(0,0,c.width,c.height).data
    let fixed=0,fixedErrors=0,shifted=0,maxError=0
    for(let y=dy;y<c.height;y+=2)for(let x=dx;x<c.width;x+=2){
      const to=(y*c.width+x)*4,from=((y-dy)*c.width+x-dx)*4
      if(foreground[to+3]===255){
        fixed++
        if([0,1,2,3].some(k=>frame[to+k]!==original[to+k]))fixedErrors++
      }else if(!foreground[to+3] && !foreground[from+3] && original[from+3]===255){
        shifted++
        for(let k=0;k<4;k++)maxError=Math.max(maxError,Math.abs(frame[to+k]-original[from+k]))
      }
    }
    return {fixed,fixedErrors,shifted,maxError,dx,dy}
  },{original,foreground,dx:Math.round(16*1280/b.width),dy:Math.round(9*720/b.height)})
  await original.dispose();await foreground.dispose()
  assert.ok(pixels.fixed>100 && pixels.shifted>1000,JSON.stringify(pixels))
  assert.equal(pixels.fixedErrors,0,JSON.stringify(pixels))
  assert.ok(pixels.maxError<=1,JSON.stringify(pixels))
  for(const id of [image,...frames,...siblings]){
    const after=await bounds(id),before=beforeParts[id]
    if(id.startsWith(backdrop+"/"))assert.ok(["x","y","width","height"].some(k=>Math.abs(after[k]-before[k])>1),id)
    else for(const key of ["x","y","width","height"])assert.ok(Math.abs(after[key]-before[key])<.2,id+" "+key)
    assert.deepEqual(moved.overrides[id],baseline.overrides[id])
  }
  await select(backdrop);const increment=await commit("Nudge moved root","move",()=>canvas().press("Shift+ArrowRight"))
  assert.equal(increment.overrides[backdrop]["layout.x"],moved.overrides[backdrop]["layout.x"]+10)
  assert.equal(increment.overrides[backdrop]["layout.y"],moved.overrides[backdrop]["layout.y"])
  await commit("Undo root nudge","move",()=>button(page,"Undo").click(),-1)
  await commit("Undo root drag","move",()=>button(page,"Undo").click(),-1);await same(plain,"Undo restores original composition")
  const restored=await commit("Undo independent Left Frame rotation","set",()=>button(page,"Undo").click(),-1)
  assert.notDeepEqual(restored.overrides[frames[0]],baseline.overrides[frames[0]])
  evidence.checks.push({id:"backdrop-owned-parts",parts:[image,...frames],siblings,pixels,verified:["drag","cancel","preview","single-commit","nudge","siblings","undo"]})
}
async function turnGrip(owner,sign){
  await select(owner)
  const angle=await control("transform.rotation")
  const before=await lease.store()
  const viewport=await canvas().boundingBox(),{x,y}=await rotationCorner(page)
  const dx=32,dy=6
  const observedAngle=(px,py)=>Math.atan2((py-viewport.y-viewport.height/2)*448/viewport.height,
    (px-viewport.x-viewport.width/2)*640/viewport.width)
  const expected=sign*(observedAngle(x+dx,y+dy)-observedAngle(x,y))*180/Math.PI
  const bytes=await lease.journal(),plain=await designRaster(page)
  await page.mouse.down();await page.keyboard.down("Alt");await page.mouse.move(x+dx,y+dy,{steps:5})
  const paint=await changed(plain,"Rotation preview for "+owner)
  assert.deepEqual(await lease.journal(),bytes)
  const draft=Number(await angle.inputValue())
  assert.ok(Math.abs(draft-expected)<1,`${owner} angle ${draft}, expected ${expected}`)
  const result=await commit("Rotate "+owner,"rotate-selection",()=>page.mouse.up())
  await page.keyboard.up("Alt")
  assert.deepEqual(result.overrides,{...before.overrides,[owner]:{...before.overrides[owner],"transform.rotation":draft}})
  await same(paint,"Rotation commits its preview")
  await commit("Undo rotation of "+owner,"rotate-selection",()=>button(page,"Undo").click(),-1)
  await same(plain,"Restore rotation of "+owner)
  evidence.checks.push({id:"backdrop-grip-rotation",owner,expected,draft,paint})
}
async function reflectedChild(){
  await turnGrip(backdrop,1)
  await select(backdrop)
  const flip=await control("transform.flipX")
  await commit("Reflect the root","set",()=>flip.press("Space"))
  await turnGrip(image,-1)
  await commit("Undo root reflection","set",()=>button(page,"Undo").click(),-1)
}
async function mixedSelection(){
  await select(backdrop)
  const rootAngle=await control("transform.rotation")
  await rootAngle.fill("9")
  const initial=await commit("Angle the backdrop alone","set",()=>rootAngle.press("Enter"))
  await tree(heading).click({modifiers:["Control"]})
  const common=await control("transform.rotation")
  assert.equal(await common.inputValue(),"")
  await common.fill("18.75")
  const edited=await commit("Rotate the backdrop and heading together","set",()=>common.press("Enter"))
  const expected={...initial.overrides}
  for(const id of [backdrop,heading])expected[id]={...expected[id],"transform.rotation":18.75}
  assert.deepEqual(edited.overrides,expected)
  const restored=await commit("Undo the common rotation","set",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(restored.overrides,initial.overrides)
  await commit("Undo the backdrop angle","set",()=>button(page,"Undo").click(),-1)
  evidence.checks.push({id:"backdrop-mixed-selection",owners:[backdrop,heading],revision:edited.revision})
}
async function protectedPart(){
  const owner=frames[0]
  const toggle=()=>tree(owner).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await select(backdrop)
  const offset=await control("layout.x")
  await offset.fill("8")
  await commit("Set the protected root offset","set",()=>offset.press("Enter"))
  const locked=await commit("Lock the Left Frame","lock",()=>toggle().click())
  await select(backdrop)
  const x=await control("layout.x")
  assert.ok(await x.isDisabled(),"A locked child protects root coordinates")
  await search("")
  const reset=button(page,"Reset to Original")
  assert.ok(await reset.isDisabled(),"Whole-element Reset preserves protected geometry")
  const corner=(await rotationGeometry(page)).points.find(point=>point.available)
  assert.ok(corner)
  await expectRotationHover(page,corner,false)
  const bytes=await lease.journal(),raster=await designRaster(page)
  await canvas().press("ArrowRight")
  assert.deepEqual(await lease.journal(),bytes)
  await same(raster,"Locked descendant protects the root nudge")
  await commit("Unlock the Left Frame","lock",()=>toggle().click())
  await select(backdrop)
  assert.ok(await reset.isEnabled())
  await commit("Clear the unlocked root offset","reset",()=>reset.click())
  evidence.checks.push({id:"locked-backdrop-part",owner,protectedRevision:locked.revision})
}
async function transitionPose(){
  async function phase(label,alpha){
    await button(page,"View Options").click()
    for(const name of ["Backdrop Transition","Fixed Phase"])
      await page.getByRole("menuitem",{name,exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name:label,exact:true}).click()
    await until(async()=>await canvas().getAttribute("data-backdrop-alpha")===String(alpha),"Paint "+label)
    return designRaster(page)
  }
  await select(backdrop)
  const unposed=await lease.journal(),originalMidpoint=await phase("Midpoint",128)
  await phase("Target (100%)",255)
  assert.deepEqual(await lease.journal(),unposed)
  const x=await control("layout.x")
  await x.fill("24")
  const posed=await commit("Offset the transition composition","set",()=>x.press("Enter"))
  const bytes=await lease.journal(),target=await designRaster(page)
  const midpoint=await phase("Midpoint",128)
  assert.notEqual(midpoint,originalMidpoint)
  assert.notEqual(midpoint,target)
  assert.equal(await phase("Target (100%)",255),target)
  assert.equal(await phase("Midpoint",128),midpoint)
  assert.deepEqual(await lease.journal(),bytes)
  await commit("Undo authored offset at midpoint","set",()=>button(page,"Undo").click(),-1)
  await same(originalMidpoint,"Original source sample after undo")
  evidence.checks.push({id:"backdrop-transition-pose",revision:posed.revision,originalMidpoint,midpoint,target})
}
async function inspectActions(){
  await select(backdrop)
  const bytes=await lease.journal()
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const actions=page.getByRole("region",{name:"Selected actions"})
  await actions.getByText("This item has no activation binding.",{exact:true}).waitFor()
  assert.equal(await actions.locator('[data-property-id^="behavior."]').count(),0)
  assert.equal(await actions.getByRole("combobox").count(),0)
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  assert.deepEqual(await lease.journal(),bytes)
  evidence.checks.push({id:"backdrop-actions",owner:backdrop,binding:"Unassigned"})
}
try{
  await open()
  evidence.stockDesign={raster:await designRaster(page),size:await canvas().getAttribute("data-raster"),
    journalSha256:createHash("sha256").update(await lease.journal()).digest("hex")}
  for(const id of Object.keys(labels))await fieldJourney(id)
  await search("Placement")
  const placement=field("layout.placement").getByRole("combobox",{name:"Placement",exact:true})
  assert.ok(await placement.isDisabled())
  assert.equal((await placement.innerText()).trim(),"Explicit")
  observed("layout.placement",["control","effective-value"],{scope:"source",listedOptions:["Explicit"]})
  await gestures()
  await reflectedChild()
  await protectedPart()
  await mixedSelection()
  await transitionPose()
  await inspectActions()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"backdrop-transforms-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
