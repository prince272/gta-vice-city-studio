import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,connect,designRaster,editorFailure,journal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const screen="MENUPAGE_START_MENU",cursor=screen+"/cursor",sprite=cursor+"/sprite",shadow=cursor+"/shadow"
const width="sp.cursor.width",height="sp.cursor.height",hotX="sp.cursor.hotX",hotY="sp.cursor.hotY"
const shadowX="sp.cursor.shadowX",shadowY="sp.cursor.shadowY",image="sp.cursor.image.texture",mask="image.mask"
const opacity="surface.opacity",filter="image.filter",tint="sp.cursor.tint",shade="sp.cursor.shadow"
const condition="runtime.condition",visible="runtime.visible",shown="sp.cursor.visible",pointerField="source.pointerPosition"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,"main-menu-cursor"],{windowsHide:true})
const done=once(fixture,"close").then(([code])=>code)
const lines=createInterface({input:fixture.stdout})
let page,errors=""
fixture.stderr.setEncoding("utf8").on("data",chunk=>{errors+=chunk})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const label=(field,name)=>row(field).getByLabel(name,{exact:true})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const raster=()=>designRaster(page)
const read=async attribute=>JSON.parse(await canvas().getAttribute("data-"+attribute))
const painted=(field,value)=>until(async()=>String(await canvas().getAttribute("data-"+field))===String(value),`${field} = ${value}`)
const same=(value,name)=>until(async()=>await raster()===value,name)
const changed=(value,name)=>until(async()=>{const current=await raster();return current!==value && current},name)
const near=(actual,expected,tolerance=0.001)=>assert.ok(Math.abs(actual-expected)<=tolerance,JSON.stringify({actual,expected}))
const observe=(owner,field,verified,options=[],listedOptions=options)=>
  evidence.checks.push({id:"property-observations",owner,field,verified,options,listedOptions})

async function view(submenus,name) {
  const options=button(page,"View Options")
  await options.click()
  for(const item of submenus) await page.getByRole("menuitem",{name:item,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name,exact:true}).click()
  await until(async()=>await options.getAttribute("aria-expanded")==="false",name+" selected")
}

try {
  const parent=await journal()
  const [message]=await Promise.race([once(lines,"line"),done.then(code=>{throw Error(`QA fixture exited ${code}: ${errors}`)})])
  const {path:installation}=JSON.parse(message)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()

  async function select(owner) {
    if(owner!==cursor && await tree(cursor).getAttribute("aria-expanded")==="false")
      await tree(cursor).locator(".disclosure").click()
    await tree(owner).click()
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  }
  async function launch() {
    page=await editor.launch(path.join(run,"cursor-profile"))
    await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
    const expand=button(page,"Expand output dock")
    if(await expand.isVisible()) await expand.click()
    await canvas().waitFor()
    await select(cursor)
  }
  async function edit(owner,field,value,perform,delta=1) {
    const before=await state(),expected=structuredClone(before.overrides)
    expected[owner]??={}
    if(value===undefined) delete expected[owner][field]
    else expected[owner][field]=value
    if(!Object.keys(expected[owner]).length) delete expected[owner]
    evidence.step=`${owner} ${field} revision ${before.revision+1}`
    await perform()
    const after=await until(async()=>{
      const current=await state()
      assert.ok(current.revision<=before.revision+1)
      return current.revision===before.revision+1 && current
    },evidence.step)
    assert.equal(after.cursor,before.cursor+delta)
    assert.equal(after.runtimeRevision,before.runtimeRevision+1)
    const event=after.history[Math.min(before.cursor,after.cursor)]
    assert.equal(event.element,owner)
    assert.deepEqual(after.overrides,expected)
    assert.deepEqual(after.editor??{},before.editor??{})
    assert.deepEqual(after.project??{},before.project??{})
    await page.getByRole("list",{name:"Edit transactions"})
      .locator(`li[data-revision="${event.revision}"][data-applied="${delta>0}"]`).waitFor({state:"attached"})
    evidence.checks.push({id:"transaction",owner,field,value,revision:after.revision})
  }
  async function number(owner,field,name,typed,value=Number(typed)) {
    await search().fill(name)
    const input=label(field,name)
    await input.fill(String(typed))
    await edit(owner,field,value,()=>input.press("Enter"))
  }
  async function reject(field,name,typed,error) {
    const baseline=await record(), pixels=await raster()
    await search().fill(name)
    const input=label(field,name)
    await input.fill(String(typed))
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    assert.match(await row(field).innerText(),error)
    await input.press("Enter")
    await input.press("Escape")
    await same(pixels,name+" invalid draft and cancel")
    assert.deepEqual(await record(),baseline)
  }
  async function choice(owner,field,name,option,value) {
    await search().fill(name)
    await label(field,name).press("Enter")
    await edit(owner,field,value,()=>page.getByRole("option",{name:option,exact:true}).press("Enter"))
  }
  async function colour(owner,field,name,value) {
    await search().fill(name)
    await button(row(field),name).click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(value.map(byte=>byte.toString(16).padStart(2,"0")).join(""))
    await edit(owner,field,value,()=>hex.press("Enter"))
    if(await hex.isVisible()) await hex.press("Escape")
  }
  async function resourceOptions(field,name,first) {
    await search().fill(name)
    const combo=label(field,name)
    await combo.click()
    if(await combo.getAttribute("aria-expanded")!=="true") await combo.press("ArrowDown")
    const option=label=>page.getByRole("option",{name:label,exact:true})
    await option(first).waitFor()
    return {combo,option}
  }
  async function resource(field,name,optionName,value) {
    const {option}=await resourceOptions(field,name,optionName)
    await edit(sprite,field,value,()=>option(optionName).click())
  }
  async function reset(owner,field,name) {
    await search().fill(name)
    await edit(owner,field,undefined,()=>button(row(field),`Reset ${name} to Original`).click())
  }
  async function lifecycle(owner,field,name,value,baseline,after) {
    await reset(owner,field,name)
    if(baseline) await same(baseline,name+" Reset")
    await edit(owner,field,value,()=>button(page,"Undo").click(),-1)
    if(after) await same(after,name+" Undo")
    await edit(owner,field,undefined,()=>button(page,"Redo").click())
    if(baseline) await same(baseline,name+" Redo")
    observe(owner,field,["control","setter","single-commit","scoped-reset","undo-redo","sibling-preserved",...(baseline?["design"]:[])])
  }
  async function pointerMode(name,isShown) {
    await view(["Game Cursor"],name)
    await painted("pointer-shown",isShown)
  }

  await launch()
  assert.equal((await state()).originals[cursor],undefined)
  assert.equal(await label(shown,"Pointer Shown").innerText(),"No")
  assert.match(await row("source.inputOwner").innerText(),/Frontend pointer/)
  observe(cursor,"source.inputOwner",["control","effective-value"])
  assert.equal(await label(pointerField,"Pointer Position").innerText(),"Unavailable")
  const off=await raster()
  await pointerMode("Fixed Pointer",true)
  const stock=await changed(off,"source cursor paint")
  const extent=await canvas().evaluate(node=>({width:node.width,height:node.height}))
  const scaleX=extent.height/480,scaleY=extent.height/448
  const rects=await read("cursor-rectangles")
  assert.deepEqual(await read("pointer-position"),{x:extent.width/2,y:extent.height/3})
  assert.equal(await label(shown,"Pointer Shown").innerText(),"Yes")
  assert.match(await label(pointerField,"Pointer Position").innerText(),/^X \d+ · Y \d+ px$/)
  near(rects.size.width,35*scaleX)
  near(rects.size.height,35*scaleY)
  near(rects.shadow.x-rects.sprite.x,10*scaleX)
  near(rects.shadow.y-rects.sprite.y,3*scaleY)
  for(const field of [shown,pointerField]) assert.equal(await row(field).locator("input,button").count(),0)
  await pointerMode("Keyboard or Controller",false)
  await same(off,"keyboard sample suppresses both draws")
  await pointerMode("Follow Pointer",false)
  const box=await canvas().boundingBox()
  const client={x:Math.round(box.x+box.width*0.37),y:Math.round(box.y+box.height*0.26)}
  await page.mouse.move(client.x,client.y)
  await painted("pointer-shown",true)
  const anchor=await read("pointer-position")
  near(anchor.x,Math.floor((client.x-box.x)*extent.width/box.width),1)
  near(anchor.y,Math.floor((client.y-box.y)*extent.height/box.height),1)
  assert.equal(await label(pointerField,"Pointer Position").innerText(),`X ${anchor.x} · Y ${anchor.y} px`)
  await pointerMode("Off",false)
  await same(off,"Off restores the previous composition")
  assert.deepEqual(await record(),pristine)
  observe(cursor,shown,["control","effective-value","design","preview-isolated"],["Off","Follow Pointer","Fixed Pointer","Keyboard or Controller"])
  observe(cursor,pointerField,["control","effective-value","design","preview-isolated"])
  await pointerMode("Fixed Pointer",true)

  for(const [field,name,typed,stored] of [[width,"Cursor Width",123.456,123.46],[height,"Cursor Height",52.25,52.25],
    [hotX,"Hotspot X",12.3,12.3],[hotY,"Hotspot Y",10.4,10.4]]) {
    const before=await raster(),bytes=await record()
    await search().fill(name)
    const input=label(field,name)
    await input.fill(String(typed))
    const draft=await changed(before,name+" previews before commit")
    if(field===width) near((await read("cursor-rectangles")).size.width,123.46*scaleX)
    assert.deepEqual(await record(),bytes)
    await input.press("Escape")
    await same(before,name+" cancel")
    await number(cursor,field,name,typed,stored)
    await same(draft,name+" committed preview")
    await lifecycle(cursor,field,name,stored,before,draft)
    await number(cursor,field,name,typed,stored)
    await same(draft,name+" restored")
    observe(cursor,field,["preview","cancel","effective-value"])
  }
  await reject(hotX,"Hotspot X",130,/within Cursor Width/)
  await reject(hotY,"Hotspot Y",53,/within Cursor Height/)
  await reject(width,"Cursor Width",12,/within Cursor Width/)
  await reject(height,"Cursor Height",10,/within Cursor Height/)
  for(const field of [width,height,hotX,hotY]) observe(cursor,field,["invalid-recovery"])
  const moved=await read("cursor-rectangles")
  const physical=await read("pointer-position")
  near(physical.x-moved.sprite.x,12.3*scaleX)
  near(physical.y-moved.sprite.y,10.4*scaleY)

  await view(["Backdrop Transition","Fixed Phase"],"Midpoint")
  await painted("backdrop-alpha",128)
  await painted("pointer-shown",true)
  const mid=await raster()
  await choice(cursor,condition,"Visibility Condition","Menu Settled","menu.settled")
  const hidden=await changed(mid,"settled-menu guard hides both draws")
  await painted("pointer-shown",false)
  await lifecycle(cursor,condition,"Visibility Condition","menu.settled",mid,hidden)
  await choice(cursor,condition,"Visibility Condition","Menu Settled","menu.settled")
  await view(["Backdrop Transition","Fixed Phase"],"Target (100%)")
  await painted("backdrop-alpha",255)
  await painted("pointer-shown",true)
  await search().fill("Runtime Visible")
  const toggle=()=>row(visible).getByRole("switch",{name:"Runtime Visible"}).press("Space")
  const beforeHide=await raster()
  await edit(cursor,visible,0,toggle)
  const hiddenByToggle=await changed(beforeHide,"runtime visibility")
  await lifecycle(cursor,visible,"Runtime Visible",0,beforeHide,hiddenByToggle)

  await select(sprite)
  const incompatibleImage=await resourceOptions(image,"Cursor Image","Mouse")
  assert.equal(await incompatibleImage.option("Vice City Logo").getAttribute("aria-disabled"),"true")
  assert.equal(await incompatibleImage.option("Background").getAttribute("aria-disabled"),"true")
  await incompatibleImage.combo.press("Escape")
  const incompatibleMask=await resourceOptions(mask,"Mask","Mouse Mask")
  assert.equal(await incompatibleMask.option("Vice City Logo Mask").getAttribute("aria-disabled"),"true")
  await incompatibleMask.combo.press("Escape")
  const nativeAlpha=await raster()
  await resource(mask,"Mask","No Mask",null)
  await same(nativeAlpha,"No Mask preserves source alpha")
  for(const [name,id,dimensions] of [["Background","FRONTEN1/background","512"],["Vice City Logo","FRONTEN1/vc_logo","256"]]) {
    await resource(image,"Cursor Image",name,id)
    const replaced=await changed(nativeAlpha,name+" changes both cursor draws")
    await search().fill("Source Size")
    await until(async()=>(await row("source.rasterSize").innerText()).includes(dimensions),name+" dimensions")
    await lifecycle(sprite,image,"Cursor Image",id,nativeAlpha,replaced)
  }
  await resource(image,"Cursor Image","Vice City Logo","FRONTEN1/vc_logo")
  await resource(mask,"Mask","Vice City Logo Mask","FRONTEN1/vc_logom")
  const guardedMask=await record()
  await search().fill("Mask")
  await button(row(mask),"Reset Mask to Original").click()
  await page.getByText(/mask must match the source raster dimensions/).waitFor()
  assert.deepEqual(await record(),guardedMask)
  await resource(mask,"Mask","No Mask",null)
  await reset(sprite,image,"Cursor Image")
  await lifecycle(sprite,mask,"Mask",null,nativeAlpha,nativeAlpha)
  observe(sprite,image,["design","guarded-options"],["FRONTEN1/mouse","FRONTEN1/background","FRONTEN1/vc_logo"])
  observe(sprite,mask,["design","guarded-options"],["FRONTEN1/mousea","No Mask","FRONTEN1/vc_logom"])
  await search().fill("Cursor Tint")
  assert.match(await button(row(tint),"Cursor Tint").innerText(),/#FFFFFF\s*100%/)
  await select(shadow)
  await search().fill("Shadow Tint")
  assert.match(await button(row(shade),"Shadow Tint").innerText(),/#646464\s*19\.61%/)
  await select(sprite)
  await choice(sprite,filter,"Texture Filter","Nearest",0)
  await lifecycle(sprite,filter,"Texture Filter",0)

  const retained=[]
  for(const [owner,field,name,value,write] of [
    [sprite,tint,"Cursor Tint",[70,180,240,200],colour],
    [sprite,opacity,"Opacity",0.65,(owner,field,name,value)=>number(owner,field,name,65,value)],
    [shadow,shade,"Shadow Tint",[140,91,80,216],colour],
    [shadow,opacity,"Opacity",0.5,(owner,field,name,value)=>number(owner,field,name,50,value)],
    [shadow,shadowX,"Shadow X Offset",16.25,number],
    [shadow,shadowY,"Shadow Y Offset",-8.5,number],
  ]) {
    await select(owner)
    const before=await raster()
    await write(owner,field,name,value)
    const authored=await changed(before,name+" paints the chosen part")
    assert.deepEqual(await read("pointer-position"),physical)
    await lifecycle(owner,field,name,value,before,authored)
    await write(owner,field,name,value)
    await same(authored,name+" restored")
    retained.push([owner,field,name,value])
  }
  await select(sprite)
  await resource(mask,"Mask","No Mask",null)
  await resource(image,"Cursor Image","Vice City Logo","FRONTEN1/vc_logo")
  await resource(mask,"Mask","Vice City Logo Mask","FRONTEN1/vc_logom")
  await choice(sprite,filter,"Texture Filter","Nearest",0)
  await select(shadow)
  await search().fill("Source Size")
  await until(async()=>(await row("source.rasterSize").getByRole("status").innerText())==="256 × 256","Shadow follows the sprite raster")
  observe(shadow,"source.rasterSize",["control","effective-value","design"])
  assert.equal(await row(mask).count(),0)
  const authored=await raster(), reopening=await record()
  await editor.close()
  await launch()
  await painted("pointer-shown",false)
  assert.deepEqual(await record(),reopening)
  await pointerMode("Fixed Pointer",true)
  await same(authored,"reopened composition")
  await pointerMode("Follow Pointer",false)
  const active=await canvas().boundingBox()
  const click={x:active.x+active.width/2,y:active.y+active.height*209/448}
  await page.mouse.move(click.x,click.y)
  await painted("pointer-shown",true)
  await page.mouse.click(click.x,click.y)
  assert.equal(await tree(screen+"/entry/1").getAttribute("aria-selected"),"true")
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  assert.match(await page.locator('[data-property-id="behavior.target"]').innerText(),/Options/)
  assert.equal(await canvas().getAttribute("data-highlight-phase"),"255")
  assert.equal(await canvas().getAttribute("data-backdrop-alpha"),"255")
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await pointerMode("Fixed Pointer",true)
  await select(sprite)
  await search().fill("Cursor Image")
  assert.equal(await label(image,"Cursor Image").inputValue(),"Vice City Logo")
  await search().fill("Mask")
  assert.equal(await label(mask,"Mask").inputValue(),"Vice City Logo Mask")
  await search().fill("Texture Filter")
  assert.equal(await label(filter,"Texture Filter").innerText(),"Nearest")
  await resource(mask,"Mask","No Mask",null)
  await reset(sprite,image,"Cursor Image")
  await reset(sprite,mask,"Mask")
  await reset(sprite,filter,"Texture Filter")
  for(const field of [image,mask,filter]) observe(sprite,field,["reopen"])
  for(const [owner,field,name,value] of [[cursor,width,"Cursor Width",123.46],[cursor,height,"Cursor Height",52.25],
    [cursor,hotX,"Hotspot X",12.3],[cursor,hotY,"Hotspot Y",10.4],...[...retained].reverse()]) {
    await select(owner)
    await search().fill(name)
    if(typeof value==="number") assert.equal(await label(field,name).inputValue(),String(field===opacity?value*100:value))
    await reset(owner,field,name)
    observe(owner,field,["reopen"])
  }
  await select(cursor)
  await reset(cursor,condition,"Visibility Condition")
  await same(stock,"restored source cursor")
  assert.deepEqual((await state()).overrides,JSON.parse(pristine).overrides)
  assert.deepEqual(await journal(),parent)
  evidence.checks.push({id:"source-contract",rectangles:rects,physical,hotspotRectangles:moved,
    sourceSprite:[255,255,255,255],sourceShadow:[100,100,100,50],rowPicking:"Options",backdrop:255,highlight:255})
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(run,"cursor-failure.png")})
  }
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await done!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=errors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
