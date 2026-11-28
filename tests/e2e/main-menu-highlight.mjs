import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,connect,designRaster,editorFailure,expectedNumber,journal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const main="MENUPAGE_START_MENU",owner=main+"/highlight",shadow=owner+"/shadow"
const basis="sp.highlight.geometry",move="sp.highlight.step",threshold="sp.highlight.interval"
const style="motion.style",phase="sp.highlight.phase",fill="sp.highlight.fill"
const entries=["Start Game","Options","Quit Game"]
const phases=[[0,"Previous (0%)"],[64,"First quarter"],[128,"Midpoint"],[191,"Third quarter"],[255,"Target (100%)"]]
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,"main-menu-highlight"],{windowsHide:true})
const done=once(fixture,"close").then(([code])=>code)
const lines=createInterface({input:fixture.stdout})
let errors="",page
fixture.stderr.setEncoding("utf8").on("data",chunk=>{errors+=chunk})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const value=(field,label)=>row(field).getByLabel(label,{exact:true})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const raster=()=>designRaster(page)
const corners=()=>until(async()=>JSON.parse(await canvas().getAttribute("data-highlight-corners")),"the four painted Selection Highlight corners")
const equalRaster=(expected,label)=>until(async()=>await raster()===expected,label)
const changeRaster=(previous,label)=>until(async()=>{
  const next=await raster()
  return next!==previous && next
},label)
const fieldOwner=field=>field.startsWith("surface.shadow")||field==="highlight.shadow"?shadow:owner
const observe=(field,...verified)=>evidence.checks.push({id:"property-observations",owner:fieldOwner(field),field,verified})
const equalPoints=(actual,expected)=>{
  actual.flat().forEach((point,index)=>assert.ok(Math.abs(point-expected.flat()[index])<0.001,
    JSON.stringify({actual,expected})))
}

async function view(submenu,steps,label,role="menuitem"){
  const options=button(page,"View Options")
  await options.click()
  for(const item of [submenu,...steps]) await page.getByRole("menuitem",{name:item,exact:true}).press("ArrowRight")
  await page.getByRole(role,{name:label,exact:true}).click()
  await until(async()=>await options.getAttribute("aria-expanded")==="false",label+" closed View Options")
}
const highlightView=(steps,label,role)=>view("Selection Highlight",steps,label,role)
async function fixed(blend){
  await highlightView(["Fixed Phase"],phases.find(([value])=>value===blend)[1],"menuitemradio")
  await until(async()=>await canvas().getAttribute("data-highlight-phase")===String(blend),"painted highlight phase "+blend)
  return corners()
}

try{
  const parent=await journal()
  const [message]=await Promise.race([once(lines,"line"),done.then(code=>{throw Error(`QA fixture exited ${code}: ${errors}`)})])
  const {path:installation}=JSON.parse(message)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()
  assert.equal((await state()).originals[owner],undefined)

  async function select(id){
    if(id===shadow && await tree(owner).getAttribute("aria-expanded")==="false") await tree(owner).locator(".disclosure").click()
    await tree(id).click()
    assert.equal(await tree(id).getAttribute("aria-selected"),"true")
  }
  async function launch(){
    page=await editor.launch(path.join(run,"highlight-profile"))
    await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
    await select(owner)
    await canvas().waitFor()
  }
  async function transaction(id,field,authored,perform,historyDelta=1){
    const before=await state()
    const overrides=structuredClone(before.overrides)
    overrides[id]??={}
    if(authored===undefined) delete overrides[id][field]
    else overrides[id][field]=authored
    if(!Object.keys(overrides[id]).length) delete overrides[id]
    evidence.step=`${id} ${field} revision ${before.revision+1}`
    await perform()
    const after=await until(async()=>{
      const next=await state()
      assert.ok(next.revision<=before.revision+1)
      return next.revision===before.revision+1 && next
    },evidence.step)
    assert.equal(after.cursor,before.cursor+historyDelta)
    assert.equal(after.runtimeRevision,before.runtimeRevision+1)
    assert.equal(after.history[Math.min(before.cursor,after.cursor)].element,id)
    assert.deepEqual(after.overrides,overrides)
    assert.deepEqual(after.editor??{},before.editor??{})
    assert.deepEqual(after.project??{},before.project??{})
    await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+evidence.step)
    evidence.checks.push({id:"transaction",owner:id,field,authored,revision:after.revision})
  }
  async function choose(field,label,option,authored,id=owner){
    await search().fill(label)
    await value(field,label).press("Enter")
    const choice=page.getByRole("option",{name:option,exact:true})
    const listedOptions=await page.getByRole("option").allTextContents()
    await transaction(id,field,authored,()=>choice.press("Enter"))
    evidence.checks.push({id:"property-observations",owner:id,field,options:[option],listedOptions,
      verified:["control","setter","single-commit","sibling-preserved"]})
  }
  async function number(field,label,typed,stored=Number(expectedNumber(typed)),id=owner){
    await search().fill(label)
    const input=value(field,label)
    await input.fill(String(typed))
    await transaction(id,field,stored,()=>input.press("Enter"))
    return input
  }
  async function reset(id,field,label){
    await search().fill(label)
    await transaction(id,field,undefined,()=>button(row(field),`Reset ${label} to Original`).click())
  }
  async function roundTrip(id,field,label,authored,firstRaster,editedRaster){
    await reset(id,field,label)
    if(firstRaster) await equalRaster(firstRaster,label+" Reset raster")
    await transaction(id,field,authored,()=>button(page,"Undo").click(),-1)
    if(editedRaster) await equalRaster(editedRaster,label+" Undo raster")
    await transaction(id,field,undefined,()=>button(page,"Redo").click())
    if(firstRaster) await equalRaster(firstRaster,label+" Redo raster")
    observe(field,"control","setter","scoped-reset","undo-redo","sibling-preserved")
  }
  async function colour(id,field,label,channels){
    await search().fill(label)
    await button(row(field),label).click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(channels.map(byte=>byte.toString(16).padStart(2,"0")).join(""))
    await transaction(id,field,channels,()=>hex.press("Enter"))
    if(await hex.isVisible()) await page.keyboard.press("Escape")
  }
  async function toggle(id,field,label,on){
    await search().fill(label)
    await transaction(id,field,on?1:undefined,()=>row(field).getByRole("switch",{name:label}).press("Space"))
  }
  async function focused(label){
    await highlightView(["Focused Entry"],label,"menuitemradio")
    await search().fill("Focused Entry")
    await until(async()=>await value("sp.highlight.binding","Focused Entry").innerText()===label,label+" focus readout")
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  }

  await launch()
  evidence.step="Initial measured focus and isolated row changes"
  assert.deepEqual(await record(),pristine)
  assert.deepEqual(await page.locator('[data-property-id="sp.highlight.binding"] output').allTextContents(),[entries[0]])
  assert.ok(await canvas().evaluate(node=>{
    const data=node.getContext("2d").getImageData(0,0,node.width,node.height).data
    for(let i=0;i<data.length;i+=4) if(data[i]===25 && data[i+1]===130 && data[i+2]===70 && data[i+3]===255) return true
    return false
  }),"Stock selection paint contains source green")
  const settled=[]
  for(const [index,label] of entries.entries()){
    if(index) await focused(label)
    settled.push(await fixed(255))
    await search().fill("Source Bounds")
    assert.match(await value("source.bounds","Source Bounds").innerText(),
      new RegExp(`X [0-9]+ · Y ${170+29*index} · W [1-9][0-9]* · H 22 px`))
    assert.equal(await row("source.bounds").locator("input,button").count(),0)
  }
  observe("sp.highlight.binding","control","design","preview-isolated")
  observe("source.bounds","control","effective-value","design")
  const quit=main+"/entry/2",scaleField="text.scaleX",scaleLabel="Horizontal Font Scale"
  await select(quit)
  await number(scaleField,scaleLabel,1.2,1.2,quit)
  await until(async()=>{
    const [left,right]=await corners()
    return right[0]-left[0]>settled[2][1][0]-settled[2][0][0]
  },"Measured focus tracks the widened caption")
  const wider=await corners()
  assert.equal(wider[0][1],settled[2][0][1])
  await reset(quit,scaleField,scaleLabel)
  await until(async()=>JSON.stringify(await corners())===JSON.stringify(settled[2]),"Restored source caption width")
  equalPoints(await corners(),settled[2])
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const targetScreen=page.getByRole("region",{name:"Selected actions"}).getByRole("combobox",{name:"Target Screen",exact:true})
  assert.equal((await targetScreen.innerText()).trim(),"Quit Game")
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await select(owner)
  await search().fill("Focused Entry")
  assert.equal(await value("sp.highlight.binding","Focused Entry").innerText(),"Quit Game")
  const afterRow=await record()
  const [old,target]=settled.slice(1)
  equalPoints(await fixed(0),old)
  for(const [blend] of phases.slice(1,-1)){
    const t=blend/255
    equalPoints(await fixed(blend),old.map((point,index)=>point.map((coordinate,axis)=>coordinate+(target[index][axis]-coordinate)*t)))
    await search().fill("Evaluated Phase")
    assert.equal(await value(phase,"Evaluated Phase").innerText(),expectedNumber(t*100)+"%")
    assert.equal(await row(phase).locator("input,button").count(),0)
  }
  observe(phase,"control","design","effective-value","preview-isolated")
  assert.deepEqual(await record(),afterRow)

  await fixed(64)
  const linear=await raster()
  await choose(style,"Animation Style","Ease In-Out",1)
  const eased=await changeRaster(linear,"Ease In-Out raster")
  const t=64/255,s=t*t*(3-2*t)
  equalPoints(await corners(),old.map((point,i)=>point.map((coordinate,axis)=>coordinate+(target[i][axis]-coordinate)*s)))
  await roundTrip(owner,style,"Animation Style",1,linear,eased)
  await choose(style,"Animation Style","Cut",2)
  equalPoints(await fixed(64),target)
  equalPoints(await fixed(0),old)
  await choose(style,"Animation Style","Source Timing",undefined)
  await fixed(255)
  await search().fill("Top Left X Offset")
  assert.equal(await row("sp.highlight.topLeft.deltaX").count(),0)
  const continuity=await canvas().evaluateHandle(node=>{
    const field="data-highlight-corners"
    let present=node.hasAttribute(field)
    const observer=new MutationObserver(records=>{
      if(!node.hasAttribute(field) || records.some(record=>record.oldValue===null))present=false
    })
    observer.observe(node,{attributes:true,attributeOldValue:true,attributeFilter:[field]})
    return ()=>{observer.disconnect();return present && node.isConnected}
  })
  await choose(basis,"Geometry Basis","Authored Offsets",1)
  const authoredRevision=String((await state()).revision)
  await until(async()=>await canvas().getAttribute("data-design-revision")===authoredRevision,"Render the authored geometry basis")
  equalPoints(await corners(),target)
  assert.ok(await continuity.evaluate(finish=>finish()),"An edit to the same screen retains measured highlight geometry")
  await continuity.dispose()
  const cornerSpecs=[["topLeft","Top Left"],["topRight","Top Right"],["bottomLeft","Bottom Left"],["bottomRight","Bottom Right"]]
  for(const [index,[corner,label]] of cornerSpecs.entries()){
    for(const [axisIndex,axis] of ["X","Y"].entries()){
      const field=`sp.highlight.${corner}.delta${axis}`,fieldLabel=`${label} ${axis} Offset`
      await search().fill(fieldLabel)
      const input=value(field,fieldLabel)
      const points=await corners(), baseline=await raster(), before=await record()
      const expected=structuredClone(points),offset=axis==="X"?-4.57:4.57
      expected[index][axisIndex]+=offset
      await input.fill(axis==="X"?"-4.567":"4.567")
      const edited=await changeRaster(baseline,fieldLabel+" preview")
      equalPoints(await corners(),expected)
      assert.deepEqual(await record(),before)
      await input.fill("20000")
      assert.equal(await input.getAttribute("aria-invalid"),"true")
      await input.press("Escape")
      await equalRaster(baseline,fieldLabel+" cancelled")
      assert.deepEqual(await record(),before)
      await number(field,fieldLabel,offset)
      await equalRaster(edited,fieldLabel+" commit")
      await roundTrip(owner,field,fieldLabel,offset,baseline,edited)
      observe(field,"effective-value","preview","design","invalid-recovery","cancel","single-commit")
    }
  }
  const dx="sp.highlight.topLeft.deltaX",dy="sp.highlight.topLeft.deltaY"
  await number(dx,"Top Left X Offset",-9)
  await number(dy,"Top Left Y Offset",-6)
  await choose(basis,"Geometry Basis","Source",undefined)
  equalPoints(await corners(),target)
  assert.equal((await state()).overrides[owner][dx],-9)
  await choose(basis,"Geometry Basis","Authored Offsets",1)
  await reset(owner,dx,"Top Left X Offset")
  assert.equal((await state()).overrides[owner][dy],-6)
  await reset(owner,dy,"Top Left Y Offset")
  await reset(owner,basis,"Geometry Basis")
  await until(async()=>JSON.stringify(await corners())===JSON.stringify(target),"Source corners after offset resets")
  const insetBaseline=await raster()
  await number("sp.highlight.insetLeft","Highlight Inset Left",-5)
  const insetReading=panel().getByRole("button",{name:"Highlight Insets",exact:true}).locator(".property-summary")
  assert.equal(await insetReading.innerText(),"L -5 · T 0 · R 0 · B 0 px")
  assert.deepEqual(await insetReading.locator("[data-summary-value]").evaluateAll(parts=>parts.map(part=>part.dataset.modified)),
    ["true","false","false","false"])

  const inset=structuredClone(target)
  inset[0][0]-=5
  inset[2][0]-=5
  const insetRaster=await changeRaster(insetBaseline,"Left inset raster")
  equalPoints(await corners(),inset)
  await roundTrip(owner,"sp.highlight.insetLeft","Highlight Inset Left",-5,insetBaseline,insetRaster)
  for(const edge of ["Top","Right","Bottom"]){
    const field="sp.highlight.inset"+edge,label="Highlight Inset "+edge
    const baseline=await raster()
    await number(field,label,-4)
    const edited=await changeRaster(baseline,label+" raster")
    await roundTrip(owner,field,label,-4,baseline,edited)
  }

  const pristineJitter=await record(),jitter=button(panel(),"Highlight Jitter")
  await search().fill("")
  assert.equal(await jitter.count(),0)
  assert.equal(await value("sp.highlight.jitterX","Horizontal Random Span").inputValue(),"10")
  assert.equal(await value("sp.highlight.jitterY","Vertical Random Span").inputValue(),"7")
  await search().fill("Highlight Jitter")
  assert.equal(await value("sp.highlight.jitterX","Horizontal Random Span").inputValue(),"10")
  assert.equal(await value("sp.highlight.jitterY","Vertical Random Span").inputValue(),"7")
  assert.equal(await row(move).count(),0)
  assert.equal(await row(threshold).count(),0)
  await search().fill("sp.highlight.jitterY")
  assert.equal(await row("sp.highlight.jitterX").count(),0)
  assert.equal(await value("sp.highlight.jitterY","Vertical Random Span").inputValue(),"7")
  assert.deepEqual(await record(),pristineJitter)
  evidence.checks.push({action:"Highlight Jitter exposes both spans directly and supports exact axis search",owner})

  const beforeJitter=await raster()
  await number("sp.highlight.jitterX","Horizontal Random Span",0)
  await changeRaster(beforeJitter,"Zero horizontal random span")
  await number("sp.highlight.jitterY","Vertical Random Span",0)
  const zero=await corners()
  assert.equal(zero[0][0],zero[2][0])
  assert.equal(zero[1][0],zero[3][0])
  assert.equal(zero[0][1],228)
  assert.equal(zero[2][1],250)
  await highlightView([],"New Random Sample")
  assert.deepEqual(await corners(),zero)
  await roundTrip(owner,"sp.highlight.jitterX","Horizontal Random Span",0)
  await roundTrip(owner,"sp.highlight.jitterY","Vertical Random Span",0)
  const seeded=await corners(),saved=await record()
  await highlightView([],"New Random Sample")
  await until(async()=>JSON.stringify(await corners())!==JSON.stringify(seeded),"new nonzero source offsets")
  assert.deepEqual(await record(),saved)
  await number(move,"Move Increment",85)
  await number(threshold,"Move Threshold",123.456,123.46)
  const beforePlay=await record()
  const backdrop=await canvas().getAttribute("data-backdrop-alpha")
  await canvas().evaluate(node=>{
    const timeline=[]
    globalThis.highlightTimeline=timeline
    globalThis.highlightObserver=new MutationObserver(()=>{
      const blend=Number(node.dataset.highlightPhase)
      const tick=Number(node.dataset.highlightTickMs)
      if(Number.isFinite(tick) && tick!==timeline.at(-1)?.ms) timeline.push({blend,ms:tick,paintMs:performance.now()})
    })
    globalThis.highlightObserver.observe(node,{attributes:true,attributeFilter:["data-highlight-phase","data-highlight-tick-ms"]})
  })
  await highlightView([],"Play Movement")
  await page.waitForFunction(()=>globalThis.highlightTimeline?.some(sample=>sample.blend===0) &&
    globalThis.highlightTimeline.at(-1)?.blend===255)
  const timeline=await page.evaluate(()=>{
    globalThis.highlightObserver.disconnect()
    const samples=globalThis.highlightTimeline
    return samples.slice(samples.findIndex(sample=>sample.blend===0))
  })
  assert.deepEqual(timeline.map(({blend})=>blend),[0,85,170,255])
  assert.ok(timeline.every(({ms},i)=>!i || ms-timeline[i-1].ms>=124),JSON.stringify(timeline))
  assert.equal(await canvas().getAttribute("data-backdrop-alpha"),backdrop)
  assert.deepEqual(await record(),beforePlay)
  evidence.checks.push({id:"independent-clock",timeline,backdrop})
  observe(move,"control","setter","design","preview-isolated")
  observe(threshold,"control","setter","design","preview-isolated")

  const plain=await raster()
  await colour(owner,fill,"Selection Fill",[221,32,157,255])
  const coloured=await changeRaster(plain,"Selection Fill raster")
  await roundTrip(owner,fill,"Selection Fill",[221,32,157,255],plain,coloured)
  await number("surface.opacity","Opacity",50,0.5)
  const half=await changeRaster(plain,"Opacity raster")
  await roundTrip(owner,"surface.opacity","Opacity",0.5,plain,half)
  await choose("surface.fill","Fill Style","Transparent",0)
  await changeRaster(plain,"Transparent highlight")
  await choose("surface.fill","Fill Style","Solid",undefined)
  await equalRaster(plain,"Solid stock highlight")
  await toggle(owner,"surface.border","Border Visible",true)
  await changeRaster(plain,"Visible highlight border")
  await number("surface.borderWidth","Border Width",3)
  await colour(owner,"surface.borderColor","Border Colour",[255,205,2,255])
  await choose("surface.borderStyle","Border Style","Dashed",1)
  await choose("surface.borderStyle","Border Style","Dotted",2)
  await choose("surface.borderStyle","Border Style","Solid",undefined)
  await choose("surface.strokePosition","Stroke Position","Center",1)
  await choose("surface.strokePosition","Stroke Position","Outside",2)
  await choose("surface.strokePosition","Stroke Position","Inside",undefined)

  async function imageResource(name,id){
    await search().fill("Background Image")
    const image=row("surface.backImage").getByRole("combobox")
    await image.fill(name)
    await image.press("ArrowDown")
    await transaction(owner,"surface.backImage",id,()=>image.press("Enter"))
  }
  await imageResource("Vice City Logo","FRONTEN1/vc_logo")
  const beforeTexture=await raster()
  await choose("surface.fill","Fill Style","Image",2)
  await changeRaster(beforeTexture,"Textured highlight")
  await choose("image.filter","Texture Filter","Nearest",0)
  await choose("image.filter","Texture Filter","Linear",undefined)
  await search().fill("Texture Addressing")
  await value("image.address","Texture Addressing").press("Enter")
  assert.equal(await page.getByRole("option",{name:"Wrap",exact:true}).getAttribute("aria-disabled"),"true")
  await page.keyboard.press("Escape")
  await imageResource("Background","FRONTEN1/background")
  for(const [index,[corner,label]] of cornerSpecs.entries()){
    for(const [axisIndex,axis] of ["U","V"].entries()){
      const field=`uv.${corner}${axis}`,fieldLabel=`${label} ${axis}`
      const typed=(axisIndex?Math.floor(index/2):index%2)===0?0.25:0.75
      const before=await raster()
      await number(field,fieldLabel,typed)
      const after=await changeRaster(before,fieldLabel+" texture change")
      await roundTrip(owner,field,fieldLabel,typed,before,after)
      observe(field,"design","single-commit")
    }
  }
  await choose("image.address","Texture Addressing","Wrap",1)
  await number("uv.topLeftU","Top Left U",-1.25)
  await search().fill("Texture Addressing")
  await value("image.address","Texture Addressing").press("Enter")
  assert.equal(await page.getByRole("option",{name:"Clamp",exact:true}).getAttribute("aria-disabled"),"true")
  await page.keyboard.press("Escape")
  await reset(owner,"uv.topLeftU","Top Left U")
  await choose("image.address","Texture Addressing","Clamp",undefined)
  await imageResource("Mouse","FRONTEN1/mouse")
  await choose("surface.fill","Fill Style","Solid",undefined)
  await reset(owner,"surface.backImage","Background Image")
  for(const [field,label] of [["surface.borderColor","Border Colour"],["surface.borderWidth","Border Width"],["surface.border","Border Visible"]])
    await reset(owner,field,label)
  await equalRaster(plain,"Scoped paint resets")

  await view("Backdrop Transition",["Fixed Phase"],"Midpoint","menuitemradio")
  await until(async()=>await canvas().getAttribute("data-backdrop-alpha")==="128","Backdrop midpoint")
  const sourceGuard=await raster()
  await choose("sp.highlight.fade","Highlight Fade","Follow Menu Fade",1)
  const fading=await changeRaster(sourceGuard,"Highlight follows backdrop fade when authored")
  assert.equal(await canvas().getAttribute("data-highlight-phase"),"255")
  await roundTrip(owner,"sp.highlight.fade","Highlight Fade",1,sourceGuard,fading)
  await view("Backdrop Transition",["Fixed Phase"],"Target (100%)","menuitemradio")
  await equalRaster(plain,"Backdrop returned to settled guard")

  await choose(basis,"Geometry Basis","Authored Offsets",1)
  const retainedAxes=cornerSpecs.flatMap(([corner,label])=>["X","Y"].map(axis=>[
    `sp.highlight.${corner}.delta${axis}`,`${label} ${axis} Offset`,axis==="X"?-2.25:2.25,
  ]))
  for(const [field,label,offset] of retainedAxes) await number(field,label,offset)
  const shadowBaseline=await raster()
  await select(shadow)
  await search().fill("Shadow X Offset")
  assert.equal(await row("surface.shadowOffsetX").count(),0)
  await toggle(shadow,"highlight.shadow","Shadow Visible",true)
  const withShadow=await changeRaster(shadowBaseline,"Authored shadow raster")
  await number("surface.shadowOffsetX","Shadow X Offset",12,12,shadow)
  await number("surface.shadowOffsetY","Shadow Y Offset",9,9,shadow)
  await colour(shadow,"surface.shadowColor","Shadow Colour",[22,33,72,208])
  const styleRaster=await changeRaster(withShadow,"Independent shadow appearance")
  await roundTrip(shadow,"highlight.shadow","Shadow Visible",1,shadowBaseline,styleRaster)
  await toggle(shadow,"highlight.shadow","Shadow Visible",true)

  const reopening=await record()
  await editor.close()
  await launch()
  assert.deepEqual(await record(),reopening)
  await search().fill("Move Threshold")
  assert.equal(await value(threshold,"Move Threshold").inputValue(),"123.46")
  await search().fill("Move Increment")
  assert.equal(await value(move,"Move Increment").inputValue(),"85")
  for(const [field,label,offset] of retainedAxes){
    await search().fill(label)
    assert.equal(await value(field,label).inputValue(),String(offset))
    observe(field,"reopen")
  }
  await select(shadow)
  await search().fill("Shadow X Offset")
  assert.equal(await value("surface.shadowOffsetX","Shadow X Offset").inputValue(),"12")
  await search().fill("Shadow Y Offset")
  assert.equal(await value("surface.shadowOffsetY","Shadow Y Offset").inputValue(),"9")
  for(const [field,label] of [["surface.shadowColor","Shadow Colour"],["surface.shadowOffsetX","Shadow X Offset"],["surface.shadowOffsetY","Shadow Y Offset"],["highlight.shadow","Shadow Visible"]]){
    await reset(shadow,field,label)
    observe(field,"control","setter","design","scoped-reset","reopen")
  }
  await select(owner)
  for(const [field,label] of retainedAxes) await reset(owner,field,label)
  await reset(owner,basis,"Geometry Basis")
  await reset(owner,threshold,"Move Threshold")
  await reset(owner,move,"Move Increment")
  assert.deepEqual((await state()).overrides,JSON.parse(pristine).overrides)
  assert.deepEqual(await journal(),parent)
  evidence.checks.push({id:"reopen",passed:true})
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(run,"highlight-failure.png")})
  }
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}
  finally{
    fixture.stdin.end()
    if(await done!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=errors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
