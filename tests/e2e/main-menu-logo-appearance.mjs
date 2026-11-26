import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, chooseZoom, connect, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2]
const profile=path.join(path.dirname(output),"logo-appearance-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  path.dirname(output),"main-menu-logo-appearance"],{windowsHide:true})
const complete=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let fixtureErrors="", page
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})

const main="MENUPAGE_START_MENU"
const owner=main+"/image/vc_logo"
const field="surface.opacity"
const filterField="image.filter"
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const row=()=>panel().locator(`[data-property-id="${field}"]`)
const input=()=>row().getByLabel("Opacity",{exact:true})
const filterRow=()=>panel().locator(`[data-property-id="${filterField}"]`)
const filter=()=>filterRow().getByRole("combobox",{name:"Texture Filter",exact:true})
const surface=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")

async function readOpacity() {
  await panel().getByLabel("Search Properties").fill("Opacity")
  await input().waitFor()
  assert.match(await row().innerText(),/%/u)
  return input().inputValue()
}

async function sample() {
  const {width,height,png}=await surface().evaluate(canvas=>({
    width:canvas.width,height:canvas.height,png:canvas.toDataURL("image/png"),
  }))
  return {width,height,png,hash:digest(Buffer.from(png.slice(png.indexOf(",")+1),"base64"))}
}

function waitForPaint(hash,label) {
  return until(async()=>(await sample()).hash===hash,label)
}

// Use a separate pixel reader to keep the production canvas on its normal backend.
async function measureLogoPixels(before,after,expectedBox,half) {
  return page.evaluate(async({before,after,expectedBox,half})=>{
    const {width,height}=before
    const captures=half?[before,after,half]:[before,after]
    const pixels=await Promise.all(captures.map(async({png})=>{
      const image=new Image()
      image.src=png
      await image.decode()
      const context=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true})
      context.drawImage(image,0,0)
      return context.getImageData(0,0,width,height).data
    }))
    const {x,y,w,h}=expectedBox
    const left=Math.floor(width*x/640)-2,right=Math.ceil(width*(x+w+2)/640)+2
    const top=Math.floor(height*y/448)-2,bottom=Math.ceil(height*(y+h)/448)+2
    const [original,changedRaster,midpoint]=pixels
    let changed=0,changedOutsideLogo=0,maxHalfError=0
    for(let at=0;at<original.length;at+=4){
      const different=[0,1,2,3].some(channel=>original[at+channel]!==changedRaster[at+channel] ||
        midpoint && midpoint[at+channel]!==changedRaster[at+channel])
      if(!different)continue
      changed++
      const px=(at/4)%width,py=Math.floor(at/(4*width))
      if(px<left || px>=right || py<top || py>=bottom)changedOutsideLogo++
      if(midpoint) for(const channel of [0,1,2,3]){
        const i=at+channel
        maxHalfError=Math.max(maxHalfError,Math.abs(midpoint[i]-(original[i]+changedRaster[i])/2))
      }
    }
    return {changed,changedOutsideLogo,maxHalfError,logoCrop:{left,top,right,bottom},width,height}
  },{before,after,expectedBox,half})
}

try {
  const parent=await journal()
  const [line]=await Promise.race([once(messages,"line"),complete.then(code=>{
    throw Error("The QA fixture exited early ("+code+"): "+fixtureErrors)
  })])
  const {path:installation,overrides}=JSON.parse(line)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const legacy=await record()
  assert.equal(JSON.parse(legacy).originals[owner][field],undefined)
  assert.equal(JSON.parse(legacy).originals[owner][filterField],undefined)
  page=await editor.launch(profile)
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  assert.deepEqual(await record(),legacy)
  assert.deepEqual(overrides,{[owner]:{"layout.x":42.5}})
  const x=overrides[owner]["layout.x"]
  await tree(owner).click()
  await chooseZoom(page,50)
  assert.equal(await readOpacity(),"100")
  const stock=await sample()

  async function edit(label,perform,expected,cursorDelta=1) {
    evidence.step=label
    const before=JSON.parse(await record())
    await perform()
    const state=await until(async()=>{
      const next=JSON.parse(await record())
      assert.ok(next.revision<=before.revision+1,"More than one transaction for "+label)
      return next.revision===before.revision+1 && next
    },label)
    assert.equal(state.cursor,before.cursor+cursorDelta)
    assert.equal(state.runtimeRevision,before.runtimeRevision+1)
    assert.equal(state.originals[owner][field],1)
    assert.equal(state.originals[owner][filterField],1)
    assert.deepEqual(state.overrides,{[owner]:{...overrides[owner],...expected}})
    assert.deepEqual(state.editor??{},before.editor??{})
    assert.deepEqual(state.project??{},before.project??{})
    evidence.checks.push({label,revision:state.revision,cursor:state.cursor,fields:state.overrides[owner]})
  }

  evidence.step="Out-of-range draft"
  await input().fill("101")
  assert.equal(await input().getAttribute("aria-invalid"),"true")
  await assertFieldValidation(input(), "Enter a number from 0 to 100.")
  await input().press("Enter")
  await waitForPaint(stock.hash,"invalid draft kept the original paint")
  assert.deepEqual(await record(),legacy)
  await input().press("Escape")
  assert.equal(await input().inputValue(),"100")

  evidence.step="Live half opacity and Escape"
  await input().fill("50.4")
  const half=await until(async()=>{
    const paint=await sample()
    return paint.hash!==stock.hash && paint
  },"half opacity in Design")
  assert.deepEqual(await record(),legacy)
  await input().press("Escape")
  await waitForPaint(stock.hash,"Escape restored original opacity")

  await edit("Set Opacity to zero",async()=>{
    await input().fill("0")
    await input().press("Enter")
  },{[field]:0})
  assert.equal(await input().inputValue(),"0")
  const clear=await until(async()=>{
    const paint=await sample()
    return paint.hash!==stock.hash && paint.hash!==half.hash && paint
  },"zero opacity in Design")
  const composition=await measureLogoPixels(stock,clear,{x,y:8,w:130,h:130},half)
  evidence.checks.push({id:"opacity-composition",...composition,full:stock.hash,half:half.hash,clear:clear.hash})
  assert.ok(composition.changed>1000,JSON.stringify(composition))
  assert.equal(composition.changedOutsideLogo,0)
  assert.ok(composition.maxHalfError<=3,JSON.stringify(composition))

  const zero=await record()
  await tree(main+"/entry/0").click()
  const bounds=await surface().boundingBox()
  assert.ok(bounds)
  await page.mouse.click(bounds.x+bounds.width*(x+64)/640,bounds.y+bounds.height*73/448)
  assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  assert.equal(await readOpacity(),"0")
  assert.deepEqual(await record(),zero)

  await edit("Commit half opacity",async()=>{
    await input().fill("50.4")
    await waitForPaint(half.hash,"preview reuses canonical half opacity")
    assert.deepEqual(await record(),zero)
    await input().press("Enter")
  },{[field]:0.5})
  assert.equal(await input().inputValue(),"50")
  const saved=await record()
  await editor.close()
  page=await editor.launch(profile)
  await connect(page,false)
  assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  assert.equal(await readOpacity(),"50")
  await waitForPaint(half.hash,"reopened half opacity")
  assert.deepEqual(await record(),saved)

  await edit("Scoped Reset to Original",()=>button(row(),"Reset Opacity to Original").click(),{})
  await waitForPaint(stock.hash,"Reset restored original logo opacity")
  assert.equal(await input().inputValue(),"100")
  await edit("Undo scoped Reset",()=>button(page,"Undo").click(),{[field]:0.5},-1)
  await waitForPaint(half.hash,"Undo restored half opacity")
  assert.equal(await input().inputValue(),"50")
  await edit("Redo scoped Reset",()=>button(page,"Redo").click(),{})
  await waitForPaint(stock.hash,"Redo restored original opacity")
  assert.equal(await input().inputValue(),"100")
  evidence.checks.push({id:"property-observations",owner,field,verified:["control","effective-value","setter",
    "single-commit","design","preview","invalid-recovery","cancel","zero-hit-bounds","scoped-reset","sibling-preserved","undo-redo","reopen"]})

  // Magnify the 256-pixel source so the two texture samplers diverge on real edges.
  const geometry={"layout.width":248,"layout.height":204}
  await panel().getByLabel("Search Properties").fill("Size")
  let linear=stock
  for(const [axis,layout] of [["Width",{"layout.width":248}],["Height",geometry]]){
    await edit("Magnify logo "+axis,async()=>{
      const control=panel().getByLabel(axis,{exact:true})
      await control.fill(String(geometry[`layout.${axis.toLowerCase()}`]))
      await control.press("Enter")
    },layout)
    const previous=linear.hash
    linear=await until(async()=>{
      const paint=await sample()
      return paint.hash!==previous && paint
    },"magnified logo after "+axis)
  }
  await panel().getByLabel("Search Properties").fill("Texture Filter")
  assert.equal(await filter().innerText(),"Linear")
  const filterBaseline=await record()
  await filter().click()
  const options=page.getByRole("option")
  await options.first().waitFor()
  const listedOptions=await options.allTextContents()
  assert.deepEqual(listedOptions,["Nearest","Linear"])
  await page.keyboard.press("Escape")
  await waitForPaint(linear.hash,"cancelled sampler popup")
  assert.deepEqual(await record(),filterBaseline)

  const {revision}=JSON.parse(filterBaseline)
  const identity=await until(()=>editor.connectionId(),"connected editor identity")
  const invalid={command:"set",identity,revision,element:owner,field:filterField,value:0.5}
  await assert.rejects(page.evaluate(request=>window.studio.edit(request),invalid),/Choose a supported property option/)
  assert.deepEqual(await record(),filterBaseline)
  const chooseFilter=async label=>{
    await filter().click()
    await page.getByRole("option",{name:label,exact:true}).click()
  }
  const nearestFields={...geometry,[filterField]:0}
  await edit("Select Nearest",()=>chooseFilter("Nearest"),nearestFields)
  await until(async()=>await filter().innerText()==="Nearest","Nearest effective value")
  const nearest=await until(async()=>{
    const paint=await sample()
    return paint.hash!==linear.hash && paint
  },"nearest sampler changed the magnified logo")
  const filterPaint=await measureLogoPixels(linear,nearest,{x,y:8,w:248,h:204})
  evidence.checks.push({id:"texture-filter-pixels",...filterPaint,linear:linear.hash,nearest:nearest.hash})
  assert.ok(filterPaint.changed>1000,JSON.stringify(filterPaint))
  assert.equal(filterPaint.changedOutsideLogo,0)
  await edit("Select Linear",()=>chooseFilter("Linear"),geometry)
  await waitForPaint(linear.hash,"Linear restores stock sampling")
  await edit("Undo Linear",()=>button(page,"Undo").click(),nearestFields,-1)
  await waitForPaint(nearest.hash,"Undo restores Nearest sampling")

  const nearestSaved=await record()
  await editor.close()
  page=await editor.launch(profile)
  await connect(page,false)
  await panel().getByLabel("Search Properties").fill("Texture Filter")
  assert.equal(await filter().innerText(),"Nearest")
  await waitForPaint(nearest.hash,"Nearest survives reopening")
  assert.deepEqual(await record(),nearestSaved)
  await edit("Reset Texture Filter to Original",()=>button(filterRow(),"Reset Texture Filter to Original").click(),geometry)
  await waitForPaint(linear.hash,"Reset restores Linear pixels")
  await edit("Undo Texture Filter reset",()=>button(page,"Undo").click(),nearestFields,-1)
  await waitForPaint(nearest.hash,"Undo Texture Filter Reset restores Nearest pixels")
  await edit("Redo Texture Filter reset",()=>button(page,"Redo").click(),geometry)
  await waitForPaint(linear.hash,"Redo Texture Filter Reset restores Linear pixels")
  assert.deepEqual(await journal(),parent)
  evidence.checks.push({id:"property-observations",owner,field:filterField,listedOptions,options:["Nearest","Linear"],
    verified:["control","effective-value","setter","single-commit","design","invalid-recovery","cancel",
      "scoped-reset","sibling-preserved","undo-redo","reopen"]})
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await complete!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
