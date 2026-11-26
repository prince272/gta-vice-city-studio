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

const output=process.argv[2],run=path.dirname(output)
const profile=path.join(run,"image-tint-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  run,"main-menu-image-tint"],{windowsHide:true})
const complete=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let fixtureErrors="",page
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})

const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop"
const background=backdrop+"/image",logo=main+"/image/vc_logo"
const field="image.tint",opacity="surface.opacity"
const white=[255,255,255,255],rgb=[119,169,61]
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const tintRow=()=>panel().locator(`[data-property-id="${field}"]`)
const tint=()=>button(tintRow(),"Image Tint")
const picker=()=>page.locator('[data-slot="color-picker-panel"]:visible')
const hex=()=>picker().getByRole("textbox",{name:"Hex",exact:true})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")

async function sample() {
  const png=await canvas().evaluate(node=>node.toDataURL("image/png"))
  const bytes=Buffer.from(png.split(",")[1],"base64")
  return {png,bytes,hash:digest(bytes)}
}

async function measure(owner,stock,clear,full,combined) {
  return page.evaluate(async({stock,clear,full,combined,rgb,logo})=>{
    const read=async src=>{
      const image=new Image()
      image.src=src
      await image.decode()
      const ctx=new OffscreenCanvas(image.width,image.height).getContext("2d",{willReadFrequently:true})
      ctx.drawImage(image,0,0)
      return ctx.getImageData(0,0,image.width,image.height)
    }
    const [base,empty,tinted,mixed]=await Promise.all([stock,clear,full,combined].map(read))
    const {width,height}=base
    const left=width*42.5/640,top=height*8/448
    const right=left+130*height/480,bottom=top+130*height/448
    const premult=(data,at,channel)=>channel===3?data[at+3]:data[at+channel]*data[at+3]/255
    let rgbSamples=0,rgbError=0,mixError=0,changed=0,outside=0,unchangedOpaque=0,maskEdges=0
    for(let at=0;at<base.data.length;at+=4){
      const original=base.data,blank=empty.data,paint=tinted.data,half=mixed.data
      const differs=[0,1,2,3].some(c=>original[at+c]!==paint[at+c])
      if(differs){
        changed++
        const x=(at/4)%width,y=Math.floor(at/4/width)
        if(x<left-2 || x>right+2 || y<top-2 || y>bottom+2)outside++
      }
      if(blank[at+3]===0 && original[at+3]===255 && original[at]+original[at+1]+original[at+2]>60){
        rgbSamples++
        for(let c=0;c<3;c++)rgbError=Math.max(rgbError,Math.abs(paint[at+c]-original[at+c]*rgb[c]/255))
        rgbError=Math.max(rgbError,Math.abs(paint[at+3]-255))
      }
      if(blank[at+3]===0 && original[at+3]>0 && original[at+3]<255){
        maskEdges++
        assertAlpha(original[at+3],paint[at+3])
      }
      if(blank[at+3]===255 && [0,1,2,3].every(c=>original[at+c]===blank[at+c])){
        if([0,1,2,3].every(c=>original[at+c]===paint[at+c] && original[at+c]===half[at+c]))unchangedOpaque++
      }
      for(let c=0;c<4;c++){
        const under=premult(blank,at,c),over=premult(paint,at,c)
        const expected=under+(over-under)*(128/255)*0.5
        mixError=Math.max(mixError,Math.abs(premult(half,at,c)-expected))
      }
    }
    function assertAlpha(original,actual) {
      if(Math.abs(original-actual)>1)throw Error("RGB tint changed the embedded mask")
    }
    return {width,height,rgbSamples,rgbError,mixError,changed,outside:logo?outside:undefined,unchangedOpaque,maskEdges}
  },{stock:stock.png,clear:clear.png,full:full.png,combined:combined.png,rgb,logo:owner===logo})
}

try {
  const parent=await journal()
  const [line]=await Promise.race([once(messages,"line"),complete.then(code=>{
    throw Error("The QA fixture exited before Connect Game ("+code+"): "+fixtureErrors)
  })])
  const {path:installation}=JSON.parse(line)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()
  for(const owner of [background,logo])assert.equal(JSON.parse(pristine).originals[owner][field],undefined)

  async function launch(first=false) {
    page=await editor.launch(profile)
    if(first)await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false)
    if(first)await chooseZoom(page,50)
    const expand=button(page,"Expand output dock")
    if(await expand.isVisible())await expand.click()
  }
  async function select(owner) {
    if(owner===background && await tree(backdrop).getAttribute("aria-expanded")==="false")
      await tree(backdrop).locator(".disclosure").click()
    await tree(owner).click()
  }
  async function waitPaint(expected,label) {
    await until(async()=>(await sample()).hash===expected.hash,label)
  }
  async function changedPaint(previous,label) {
    return until(async()=>{
      const after=await sample()
      return after.hash!==previous.hash && after
    },label)
  }
  async function save(name,result) {
    await fs.writeFile(path.join(run,name+".png"),result.bytes)
    return result.hash
  }
  async function one(owner,key,value,action,delta=1) {
    const before=await state()
    const expected=structuredClone(before.overrides)
    expected[owner]??={}
    if(value===undefined)delete expected[owner][key]
    else expected[owner][key]=value
    if(!Object.keys(expected[owner]).length)delete expected[owner]
    evidence.step=`${owner} ${key} revision ${before.revision+1}`
    await action()
    const after=await until(async()=>{
      const current=await state()
      assert.ok(current.revision<=before.revision+1)
      return current.revision===before.revision+1 && current
    },evidence.step)
    assert.equal(after.cursor,before.cursor+delta)
    assert.equal(after.runtimeRevision,before.runtimeRevision+1)
    assert.deepEqual(after.overrides,expected)
    assert.deepEqual(after.editor??{},before.editor??{})
    assert.deepEqual(after.project??{},before.project??{})
    for(const id of [background,logo])assert.deepEqual(after.originals[id][field],white)
    const event=after.history[Math.min(before.cursor,after.cursor)]
    assert.equal(event.element,owner)
    await page.getByRole("list",{name:"Edit transactions"})
      .locator(`li[data-revision="${event.revision}"][data-applied="${delta>0}"]`).waitFor({state:"attached"})
    evidence.checks.push({id:"journal-transaction",owner,field:key,value,delta,revision:after.revision,cursor:after.cursor})
  }
  async function setOpacity(owner,percent) {
    await search().fill("Opacity")
    const row=panel().locator(`[data-property-id="${opacity}"]`)
    const value=row.getByLabel("Opacity",{exact:true})
    await one(owner,opacity,percent/100,async()=>{
      await value.fill(String(percent))
      await value.press("Enter")
    })
  }
  async function resetOpacity(owner) {
    await search().fill("Opacity")
    await one(owner,opacity,undefined,()=>button(panel(),"Reset Opacity to Original").click())
  }
  async function closePicker() {
    await page.keyboard.press("Escape")
    await picker().waitFor({state:"hidden"})
  }
  async function setTint(owner,colour,previous,expected) {
    await search().fill("Image Tint")
    const before=await record()
    await tint().click()
    await hex().fill(colour.map(value=>value.toString(16).padStart(2,"0")).join(""))
    if(expected)await waitPaint(expected,"preview matches the independent opacity reference")
    const preview=expected??await changedPaint(previous,"live Image Tint in Design")
    assert.deepEqual(await record(),before)
    await one(owner,field,colour,()=>hex().press("Enter"))
    await closePicker()
    await waitPaint(preview,"committed tint kept the preview pixels")
    return preview
  }
  async function resourceIdentity(expectedSize) {
    await search().fill("Image Resource")
    const image=panel().getByRole("combobox",{name:"Image",exact:true})
    const mask=panel().getByRole("combobox",{name:"Mask",exact:true})
    const size=panel().locator('[data-property-id="source.rasterSize"] dd')
    await until(async()=>await size.textContent()===expectedSize,"connected source raster dimensions")
    return {image:await image.inputValue(),mask:await mask.inputValue(),size:await size.textContent()}
  }

  await launch(true)
  assert.deepEqual(await record(),pristine)
  await select(main+"/entry/0")
  await search().fill("Image Tint")
  assert.equal(await tint().count(),0)

  for(const [owner,name,expectedSource] of [
    [background,"background",{image:"Background",mask:"No Mask",size:"512 × 512"}],
    [logo,"logo",{image:"Vice City Logo",mask:"Vice City Logo Mask",size:"256 × 256"}],
  ]){
    evidence.step="Read stock image on "+owner
    // Isolate the masked logo against transparency for exact RGBA samples.
    if(owner===logo){
      await select(backdrop)
      await setOpacity(backdrop,0)
    }
    await select(owner)
    assert.deepEqual(await resourceIdentity(expectedSource.size),expectedSource)
    await search().fill("Image Tint")
    assert.match(await tint().innerText(),/#FFFFFF\s*100%/u)
    const stock=await sample()
    const unchanged=await record()
    await tint().click()
    await hex().fill("77A93D")
    const preview=await changedPaint(stock,"valid uncommitted tint")
    await hex().fill("#G")
    assert.equal(await hex().getAttribute("aria-invalid"),"true")
    await assertFieldValidation(hex(), /Enter 6 or 8 hex digits/)
    await waitPaint(preview,"invalid draft retained the last valid preview")
    assert.deepEqual(await record(),unchanged)
    await hex().press("Escape")
    await waitPaint(stock,"Escape restored stock paint")
    await closePicker()
    assert.deepEqual(await record(),unchanged)

    await setOpacity(owner,0)
    const clear=await changedPaint(stock,"separately authored zero opacity")
    await resetOpacity(owner)
    await waitPaint(stock,"Reset restored independent opacity")
    await setTint(owner,[...rgb,0],stock,clear)
    assert.match(await tint().innerText(),/#77A93D\s*0%/u)
    const full=await setTint(owner,[...rgb,255],clear)
    await setOpacity(owner,50)
    const opacityHalf=await changedPaint(full,"independent 50% opacity")
    const combined=await setTint(owner,[...rgb,128],opacityHalf)
    assert.match(await tint().innerText(),/#77A93D\s*50.2%/u)
    const pixels=await measure(owner,stock,clear,full,combined)
    assert.ok(pixels.changed>1000 && pixels.rgbSamples>500 && pixels.rgbError<=4 && pixels.mixError<=4,JSON.stringify(pixels))
    if(owner===logo)assert.ok(pixels.outside===0 && pixels.maskEdges>200,JSON.stringify(pixels))
    else assert.ok(pixels.unchangedOpaque>1000,JSON.stringify(pixels))
    evidence.checks.push({id:"independent-image-raster",owner,...pixels,source:expectedSource,
      stock:await save(name+"-stock",stock),clear:await save(name+"-zero",clear),
      full:await save(name+"-tint",full),combined:await save(name+"-combined",combined)})

    const persisted=await record()
    await editor.close()
    await launch()
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    assert.deepEqual(await resourceIdentity(expectedSource.size),expectedSource)
    await search().fill("Image Tint")
    assert.match(await tint().innerText(),/#77A93D\s*50.2%/u)
    await waitPaint(combined,"reopen preserved tint and independent opacity")
    assert.deepEqual(await record(),persisted)
    await one(owner,field,undefined,()=>button(tintRow(),"Reset Image Tint to Original").click())
    assert.match(await tint().innerText(),/#FFFFFF\s*100%/u)
    const reset=await changedPaint(combined,"scoped tint Reset in Design")
    assert.equal((await state()).overrides[owner][opacity],0.5)
    await one(owner,field,[...rgb,128],()=>button(page,"Undo").click(),-1)
    await waitPaint(combined,"Undo restored the combined pixel result")
    await one(owner,field,undefined,()=>button(page,"Redo").click())
    await waitPaint(reset,"Redo restored Reset pixels")
    await resetOpacity(owner)
    await waitPaint(stock,"Reset of the sibling restored the stock raster")
    assert.deepEqual(await resourceIdentity(expectedSource.size),expectedSource)
    evidence.checks.push({id:"property-observations",owner,field,
      verified:["control","effective-value","setter","design","invalid-recovery","preview","cancel","single-commit",
        "scoped-reset","sibling-preserved","undo-redo","reopen"]})
  }

  await select(backdrop)
  await resetOpacity(backdrop)
  assert.deepEqual((await state()).overrides,JSON.parse(pristine).overrides)
  assert.deepEqual(await journal(),parent)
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
