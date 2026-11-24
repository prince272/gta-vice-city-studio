import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, connect, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const profile=path.join(run,"backdrop-tints-profile")
const owner="MENUPAGE_START_MENU/backdrop",image=owner+"/image"
const frame="sp.backdrop.frameTint",background="sp.backdrop.textureTint",imageTint="image.tint"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  run,"main-menu-backdrop-tints"],{windowsHide:true})
const finished=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let fixtureErrors="",page
fixture.stderr.setEncoding("utf8").on("data",chunk=>{fixtureErrors+=chunk})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const picker=()=>page.locator('[data-slot="color-picker-panel"]:visible')
const hex=()=>picker().getByRole("textbox",{name:"Hex",exact:true})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const toHex=rgba=>rgba.map(value=>value.toString(16).padStart(2,"0")).join("")

async function sample() {
  // Four frame interiors, then three unobstructed pixels of the texture.
  return canvas().evaluate(node=>{
    const ctx=node.getContext("2d")
    const at=([x,y])=>Array.from(ctx.getImageData(
      Math.floor(x*node.width/640),Math.floor(y*node.height/448),1,1).data)
    return {
      frames:[[10,220],[330,10],[330,438],[630,220]].map(at),
      texture:[[220,150],[430,290],[490,320]].map(at),
      caption:at([310,175]),
      png:node.toDataURL("image/png"),
    }
  })
}

async function matches(expected,label) {
  return until(async()=>(await sample()).png===expected.png,label)
}

async function changed(previous,label,expected=()=>true) {
  return until(async()=>{
    const current=await sample()
    return current.png!==previous.png && expected(current) && current
  },label)
}

function matchesModulation(original,paint,tints) {
  return original.every((pixel,index)=>pixel.every((channelValue,channel)=>{
    const expected=tints.reduce((value,tint)=>value*tint[channel]/255,channelValue)
    return Math.abs(paint[index][channel]-expected)<=4
  }))
}

try {
  const parent=await journal()
  const [line]=await Promise.race([once(messages,"line"),finished.then(code=>{
    throw Error("QA fixture exited before Connect Game ("+code+"): "+fixtureErrors)
  })])
  const {path:installation}=JSON.parse(line)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()
  assert.equal(JSON.parse(pristine).originals[owner]?.[frame],undefined)
  assert.equal(JSON.parse(pristine).originals[owner]?.[background],undefined)

  async function launch() {
    page=await editor.launch(profile)
    await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
  }
  async function select(id) {
    if(id===image && await tree(owner).getAttribute("aria-expanded")==="false")
      await tree(owner).locator(".disclosure").click()
    await tree(id).click()
    assert.equal(await tree(id).getAttribute("aria-selected"),"true")
  }
  async function one(id,field,value,action,delta=1) {
    const before=await state()
    const expected=structuredClone(before.overrides)
    expected[id]??={}
    if(value===undefined)delete expected[id][field]
    else expected[id][field]=value
    if(!Object.keys(expected[id]).length)delete expected[id]
    evidence.step=`${field} revision ${before.revision+1}`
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
    assert.deepEqual(after.originals[owner][frame],[0,0,0,255])
    assert.deepEqual(after.originals[owner][background],[255,255,255,255])
    const event=after.history[Math.min(before.cursor,after.cursor)]
    assert.equal(event.element,id)
    evidence.checks.push({id:"journal-transaction",owner:id,field,value,delta,revision:after.revision})
  }
  async function edit(id,field,label,value,previous,expected,{checkInvalid=false}={}) {
    evidence.step=field+" preview"
    await search().fill(label)
    const before=await record()
    await button(row(field),label).click()
    await hex().fill(toHex(value))
    const preview=await changed(previous,"Tint preview",expected)
    assert.deepEqual(await record(),before)
    if(checkInvalid){
      evidence.step=field+" invalid draft"
      await hex().fill("#G")
      assert.equal(await hex().getAttribute("aria-invalid"),"true")
      try {await matches(preview,"Invalid draft preserved the valid preview")}
      catch(error){
        const invalid=await sample()
        for(const [name,sample] of [["valid",preview],["invalid",invalid]]){
          const {png,...probes}=sample
          const file=field+"-"+name+".png"
          await fs.writeFile(path.join(run,file),Buffer.from(png.split(",")[1],"base64"))
          evidence.checks.push({action:"Backdrop tint draft diagnostic",field,file,probes})
        }
        throw error
      }
      await hex().press("Escape")
      await matches(previous,"Escape restored the committed raster")
      assert.deepEqual(await record(),before)
      if(await picker().count())await page.keyboard.press("Escape")
      await button(row(field),label).click()
      await hex().fill(toHex(value))
      await matches(preview,"Recovered preview")
    }
    await one(id,field,value,()=>hex().press("Enter"))
    if(await picker().count())await page.keyboard.press("Escape")
    await matches(preview,"Commit kept the preview")
    return preview
  }
  async function reset(field,label,value,before) {
    await search().fill(label)
    await one(owner,field,undefined,()=>button(row(field),`Reset ${label} to Original`).click())
    const restored=await changed(before,"Reset updated Design")
    await one(owner,field,value,()=>button(page,"Undo").click(),-1)
    await matches(before,"Undo restored authored colour")
    await one(owner,field,undefined,()=>button(page,"Redo").click())
    await matches(restored,"Redo restored the Reset")
    return restored
  }
  async function retain(name,{png,...pixels}) {
    await fs.writeFile(path.join(run,name+".png"),Buffer.from(png.split(",")[1],"base64"))
    return pixels
  }

  await launch()
  assert.deepEqual(await record(),pristine)
  await select(image)
  await search().fill("Frame Tint")
  await panel().getByText("No matching properties",{exact:true}).waitFor()
  const identity=await until(()=>editor.connectionId(),"connected editor identity")
  const revision=(await state()).revision
  for(const request of [
    {element:image,field:frame,value:[255,0,0,255]},
    {element:owner,field:background,value:[0,0,0,256]},
  ]){
    await assert.rejects(page.evaluate(request=>window.studio.edit(request),
      {command:"set",identity,revision,...request}),/unavailable for the selected element|four sRGB colour channels/)
  }
  assert.deepEqual(await record(),pristine)
  await select(owner)
  await search().fill("Appearance")
  assert.match(await row(frame).innerText(),/#000000\s*100%/u)
  assert.match(await row(background).innerText(),/#FFFFFF\s*100%/u)
  const stock=await sample()
  assert.deepEqual(stock.frames,Array.from({length:4},()=>[0,0,0,255]))
  assert.ok(stock.texture.every(pixel=>pixel[3]===255 && pixel.slice(0,3).some(channel=>channel>30)))
  const frameValue=[81,147,220,255]
  const framed=await edit(owner,frame,"Frame Tint",frameValue,stock,
    pixels=>pixels.frames.every(pixel=>toHex(pixel)===toHex(frameValue)),{checkInvalid:true})
  assert.deepEqual(framed.frames,Array.from({length:4},()=>frameValue))
  assert.deepEqual(framed.texture,stock.texture)
  const backgroundValue=[200,139,162,128]
  const tinted=await edit(owner,background,"Background Tint",backgroundValue,framed,
    pixels=>matchesModulation(stock.texture,pixels.texture,[backgroundValue]),{checkInvalid:true})
  assert.deepEqual(tinted.frames,framed.frames)
  assert.deepEqual(tinted.caption,stock.caption)
  await select(image)
  const imageValue=[156,205,191,255]
  const composed=await edit(image,imageTint,"Image Tint",imageValue,tinted,
    pixels=>matchesModulation(stock.texture,pixels.texture,[backgroundValue,imageValue]))
  assert.deepEqual(composed.frames,framed.frames)
  assert.deepEqual(composed.caption,stock.caption)

  await select(owner)
  const saved=await record()
  await editor.close()
  await launch()
  await select(owner)
  await search().fill("Appearance")
  assert.match(await row(background).innerText(),/#C88BA2\s*50.2%/u)
  assert.match(await row(frame).innerText(),/#5193DC\s*100%/u)
  await matches(composed,"Reopen preserved both tints and the image override")
  assert.deepEqual(await record(),saved)
  const clearedBackground=await reset(background,"Background Tint",backgroundValue,composed)
  assert.deepEqual(clearedBackground.frames,framed.frames)
  assert.ok(matchesModulation(stock.texture,clearedBackground.texture,[imageValue]),JSON.stringify(clearedBackground.texture))
  const clearedFrame=await reset(frame,"Frame Tint",frameValue,clearedBackground)
  assert.deepEqual(clearedFrame.frames,stock.frames)
  assert.deepEqual(clearedFrame.texture,clearedBackground.texture)
  const resetRecord=await record()
  await editor.close()
  await launch()
  await select(owner)
  await search().fill("Appearance")
  assert.match(await row(frame).innerText(),/#000000\s*100%/u)
  assert.match(await row(background).innerText(),/#FFFFFF\s*100%/u)
  await matches(clearedFrame,"Reopen preserved both Resets")
  assert.deepEqual(await record(),resetRecord)
  await select(image)
  await search().fill("Image Tint")
  await one(image,imageTint,undefined,()=>button(row(imageTint),"Reset Image Tint to Original").click())
  await matches(stock,"All scoped Resets restored the stock raster")
  assert.deepEqual((await state()).overrides,JSON.parse(pristine).overrides)
  assert.deepEqual(await journal(),parent)

  evidence.checks.push({id:"pixels",stock:await retain("backdrop-stock",stock),frames:await retain("frame-tint",framed),
    background:await retain("background-tint",tinted),combined:await retain("backdrop-both-tints",composed)})
  for(const field of [frame,background])evidence.checks.push({id:"property-observations",owner,field,
    verified:["control","effective-value","setter","design","invalid-recovery","preview","cancel","single-commit",
      "scoped-reset","sibling-preserved","undo-redo","reopen"]})
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    if(await canvas().count()){
      const {png,...pixels}=await sample().catch(()=>({}))
      evidence.failurePixels=pixels
      if(png)await fs.writeFile(path.join(run,"backdrop-failure.png"),Buffer.from(png.split(",")[1],"base64"))
    }
  }
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await finished!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
