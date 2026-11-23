import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, connect, designRaster, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const profile=path.join(directory,"font-size-profile")
const menu="MENUPAGE_START_MENU", options=menu+"/entry/1", heading=menu+"/heading"
const field="text.size"
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  directory,"main-menu-font-size"],{windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let page, installation, fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const input=()=>panel().getByLabel("Font Size",{exact:true})
const saved=async()=>JSON.parse(await fs.readFile(path.join(installation,".vice-city-studio/installation.json")))

async function open(first){
  page=await editor.launch(profile)
  if(first) await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
}

async function select(id){
  await tree(id).click()
  await search().fill("Typography")
  await input().waitFor()
}

async function bounds(id, selector=".design-selection"){
  const target=selector===".design-selection"?page.locator(`${selector}[data-owner="${id}"]`):page.locator(selector)
  return target.evaluate(node=>({width:parseFloat(node.style.width),height:parseFloat(node.style.height)}))
}

async function raster(expected){
  return until(async()=>{
    const hash=await designRaster(page)
    return hash===expected && hash
  },"exact Design raster "+expected)
}

async function startGamePixels(){
  const region=await page.locator("canvas.design-surface").evaluate(canvas=>{
    const top=Math.floor(166*canvas.height/448)
    const height=Math.floor(193*canvas.height/448)-top
    const surface=new OffscreenCanvas(canvas.width,height)
    const ctx=surface.getContext("2d",{willReadFrequently:true})
    ctx.drawImage(canvas,0,-top)
    return Array.from(ctx.getImageData(0,0,surface.width,surface.height).data)
  })
  return digest(Buffer.from(region))
}

async function transaction(label, perform, owner, step=1){
  evidence.step=label
  const before=await saved()
  await perform()
  const after=await until(async()=>{
    const current=await saved()
    assert.ok(current.revision<=before.revision+1,label+" saved more than one revision")
    return current.revision===before.revision+1 && current
  },label+" saved once")
  assert.equal(after.cursor,before.cursor+step)
  assert.deepEqual(after.editor,before.editor)
  assert.deepEqual(after.project,before.project)
  if(owner){
    const peers=state=>Object.fromEntries(Object.entries(state.overrides).filter(([id])=>id!==owner))
    assert.deepEqual(peers(after),peers(before))
  }
  evidence.checks.push({label,owner,revision:after.revision,cursor:after.cursor})
  return after
}

async function fontSize(value,owner){
  await input().fill(String(value))
  return transaction("Set Font Size "+value,()=>input().press("Enter"),owner)
}

try {
  assert.equal(process.platform,"win32")
  const parentJournal=await journal()
  const [ready]=await Promise.race([once(messages,"line"),completed.then(code=>{
    throw Error("The font-size QA lease exited early ("+code+"): "+fixtureErrors)
  })])
  installation=JSON.parse(ready).path
  if(process.env.STUDIO_DESIGN_FONT_DIR){
    const dir=process.env.STUDIO_DESIGN_FONT_DIR
    const faces=(await fs.readdir(dir)).filter(name=>/^Pricedown-.+\.ttf$/u.test(name)).sort()
    assert.equal(faces.length,9)
    evidence.fonts=Object.fromEntries(await Promise.all(faces.map(async name=>[name,digest(await fs.readFile(path.join(dir,name)))])))
  }
  await open(true)
  await select(menu+"/entry/2")
  const peer=await bounds(menu+"/entry/2")
  await select(options)
  assert.equal(await input().inputValue(),"21")
  assert.equal(await panel().getByLabel("Horizontal Font Scale",{exact:true}).inputValue(),"0.82")
  assert.match(await panel().locator('[data-property-id="text.size"]').innerText(),/px/u)
  const stepped=await transaction("Increase Font Size by a quarter pixel",()=>input().press("ArrowUp"),options)
  assert.equal(stepped.overrides[options][field],21.25)
  await transaction("Reset stepped Font Size",()=>button(panel(),"Reset Font Size to Original").click(),options)
  await until(async()=>await input().inputValue()==="21","original Font Size after step")
  await search().fill("Hit Area")
  await panel().getByRole("combobox",{name:"Hit Area",exact:true}).click()
  const original=await transaction("Use Inset Hit Area",()=>page.getByRole("option",{name:"Insets",exact:true}).click(),options)
  await search().fill("Typography")
  const stock=await designRaster(page), stockBounds=await bounds(options)
  const stockHit=await bounds(options,".design-hit-region"), peerPixels=await startGamePixels()
  assert.deepEqual(stockHit,stockBounds)

  for(const invalid of ["0.999","1024.001"]){
    await input().fill(invalid)
    await until(async()=>await input().getAttribute("aria-invalid")==="true","invalid Font Size "+invalid)
    await input().press("Enter")
    await raster(stock)
    assert.deepEqual(await saved(),original)
    await input().press("Escape")
    await until(async()=>await input().inputValue()==="21","recovered from invalid Font Size")
  }
  async function draft(){
    await input().fill("123.456")
    return until(async()=>{
      const changed=await designRaster(page)
      return changed!==stock && changed
    },"live fractional Font Size")
  }
  const preview=await draft(), previewBounds=await bounds(options)
  assert.ok(previewBounds.width>stockBounds.width*4 && previewBounds.height>stockBounds.height*4)
  assert.deepEqual(await bounds(options,".design-hit-region"),previewBounds)
  assert.deepEqual(await saved(),original)
  assert.equal(await startGamePixels(),peerPixels)
  await input().press("Escape")
  await raster(stock)
  assert.deepEqual(await bounds(options),stockBounds)
  assert.deepEqual(await bounds(options,".design-hit-region"),stockHit)
  assert.deepEqual(await saved(),original)

  assert.equal(await draft(),preview)
  const edited=await transaction("Commit 123.456 as 123.46",()=>input().press("Enter"),options)
  assert.deepEqual(edited.overrides[options],{...original.overrides[options],[field]:123.46})
  assert.equal(await input().inputValue(),"123.46")
  await input().fill("123.46")
  await raster(preview)
  await input().press("Enter")
  assert.deepEqual(await saved(),edited)
  await select(menu+"/entry/2")
  assert.deepEqual(await bounds(menu+"/entry/2"),peer)
  assert.equal(await input().inputValue(),"21")
  await select(options)
  assert.deepEqual(await bounds(options),previewBounds)
  evidence.checks.push({label:"Pixels, selection, hit area and peers",stock,preview,stockBounds,previewBounds,peerPixels,peer})

  await editor.close()
  await open(false)
  assert.equal(await tree(options).getAttribute("aria-selected"),"true")
  await search().fill("Typography")
  assert.equal(await input().inputValue(),"123.46")
  await raster(preview)
  assert.deepEqual(await saved(),edited)
  const reset=await transaction("Reset to Original",()=>button(panel(),"Reset Font Size to Original").click(),options)
  assert.deepEqual(reset.overrides,original.overrides)
  await raster(stock)
  await transaction("Undo Reset",()=>button(page,"Undo").click(),options,-1)
  await raster(preview)
  await transaction("Redo Reset",()=>button(page,"Redo").click(),options)
  await raster(stock)
  evidence.checks.push({id:"property-observations",owner:options,field,scope:"instance",state:"normal",
    verified:["control","design-pixel units","quarter-pixel step","bounds validation","live preview","cancel",
      "two-decimal normalization","selection and hit reflow","peer ink preserved","single commit","reopen",
      "scoped Reset","Undo and Redo"]})

  await select(heading)
  const headingBefore=await bounds(heading)
  await fontSize(31.75,heading)
  await until(async()=>((await bounds(heading)).height>headingBefore.height),"heading remeasure")
  await transaction("Reset heading Font Size",()=>button(panel(),"Reset Font Size to Original").click(),heading)
  await raster(stock)
  evidence.checks.push({id:"property-observations",owner:heading,field,scope:"instance",state:"normal",
    verified:["control","single commit","heading reflow","scoped Reset"]})

  for(const preset of ["Text","Menu Text Button"]){
    await button(page,"Add Element").click()
    const picker=page.getByRole("dialog",{name:"Add Element"})
    await picker.getByRole("textbox",{name:"Search Element Types"}).fill(preset)
    const inserted=await transaction("Insert "+preset,()=>button(picker,preset).press("Enter"))
    const owner=inserted.history.at(-1).element
    const baseline=inserted.overrides[owner]
    assert.equal(baseline["core.instance"].creation[field],21)
    await select(owner)
    const insertedRaster=await designRaster(page)
    const sized=await fontSize(37.25,owner)
    assert.deepEqual(sized.overrides[owner],{...baseline,[field]:37.25})
    await until(async()=>await designRaster(page)!==insertedRaster,"rendered "+preset+" at 37.25 px")
    const restored=await transaction("Reset "+preset+" to Creation Defaults",
      ()=>button(panel(),"Reset Font Size to Creation Defaults").click(),owner)
    assert.deepEqual(restored.overrides[owner],baseline)
    await raster(insertedRaster)
  }
  assert.deepEqual(await journal(),parentJournal)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Call log:")[0]
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
}finally{
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await completed!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
