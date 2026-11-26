import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,connect,designRaster,editorFailure,expectedNumber,journal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output)
const owner="MENUPAGE_START_MENU/backdrop"
const motion="motion.style", increment="sp.backdrop.fadeStep", threshold="sp.backdrop.fadeInterval"
const span="sp.backdrop.jitter", phase="sp.backdrop.phase"
const labels={
  [motion]:"Animation Style",[increment]:"Fade Increment",[threshold]:"Fade Threshold",[span]:"Random Target Span",
  [phase]:"Transition Phase","polygon.topRightX":"Top Right X","surface.color":"Fill Colour","surface.opacity":"Opacity",
}
const styleNames=["Source Timing","Ease In-Out","Cut"]
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,"main-menu-backdrop-motion"],
  {windowsHide:true})
const done=once(fixture,"close").then(([code])=>code)
const lines=createInterface({input:fixture.stdout})
let fixtureErrors="", page
fixture.stderr.setEncoding("utf8").on("data",chunk=>{fixtureErrors+=chunk})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const input=field=>row(field).getByLabel(labels[field],{exact:true})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const fingerprint=()=>designRaster(page)
const equalRaster=(previous,label)=>until(async()=>await fingerprint()===previous,label)
const differentRaster=(previous,label)=>until(async()=>{
  const next=await fingerprint()
  return next!==previous && next
},label)

async function viewCommand(path, name, role="menuitem", pointer=false){
  const view=button(page,"View Options")
  if(pointer)await view.click()
  else await view.press("Enter")
  for(const entry of ["Backdrop Transition",...path]){
    const submenu=page.getByRole("menuitem",{name:entry,exact:true})
    if(pointer)await submenu.hover()
    else await submenu.press("ArrowRight")
  }
  const item=page.getByRole(role,{name,exact:true})
  if(pointer)await item.click()
  else await item.press("Enter")
  await until(async()=>await view.getAttribute("aria-expanded")==="false",name+" closed View Options")
}
const phases=[
  [0,"Previous (0%)"],[64,"First quarter"],[128,"Midpoint"],[191,"Third quarter"],[255,"Target (100%)"],
]
async function fixed(alpha,pointer=false){
  await viewCommand(["Fixed Phase"],phases.find(([value])=>value===alpha)[1],"menuitemradio",pointer)
  await until(async()=>Number(await canvas().getAttribute("data-backdrop-alpha"))===alpha,"painted phase "+alpha)
  await canvas().evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  return fingerprint()
}
const previous=name=>viewCommand(["Previous Screen"],name,"menuitemradio")
async function capturePlayback(beforeFirstTick){
  await canvas().evaluate(node=>{
    const timeline=[]
    globalThis.backdropTimeline=timeline
    const capture=()=>{
      const alpha=Number(node.dataset.backdropAlpha)
      const tick=Number(node.dataset.backdropTickMs)
      if(!Number.isFinite(tick))return
      if(tick!==timeline.at(-1)?.ms)timeline.push({alpha,ms:tick,paintMs:performance.now()})
    }
    globalThis.backdropObserver=new MutationObserver(capture)
    globalThis.backdropObserver.observe(node,{attributes:true,attributeFilter:["data-backdrop-alpha","data-backdrop-tick-ms"]})
    capture()
  })
  await viewCommand([],"Play Transition")
  if(beforeFirstTick) await beforeFirstTick()
  await page.waitForFunction(()=>globalThis.backdropTimeline?.some(value=>value.alpha===0) &&
    globalThis.backdropTimeline.at(-1)?.alpha===255,{},{timeout:18000})
  return page.evaluate(()=>{
    globalThis.backdropObserver.disconnect()
    const start=globalThis.backdropTimeline.findIndex(item=>item.alpha===0)
    return globalThis.backdropTimeline.slice(start)
  })
}
function checkPlayback(timeline, step, minInterval){
  assert.ok(timeline.length>=3,JSON.stringify(timeline))
  for(let index=1;index<timeline.length;index++){
    const now=timeline[index], previous=timeline[index-1]
    if(now.alpha!==255) assert.equal(now.alpha%step,0,JSON.stringify(timeline))
    assert.ok(now.alpha>previous.alpha)
    assert.ok(now.ms!==null && previous.ms!==null && now.ms-previous.ms>=minInterval,JSON.stringify(timeline))
  }
  assert.ok(timeline.some(value=>value.alpha===step),JSON.stringify(timeline))
}
const pixel=(x,y)=>canvas().evaluate((node,[x,y])=>Array.from(
  node.getContext("2d").getImageData(Math.floor(x*node.width/640),Math.floor(y*node.height/448),1,1).data),[x,y])

try{
  const parent=await journal()
  const [message]=await Promise.race([once(lines,"line"),done.then(code=>{throw Error(`QA fixture exited ${code}: ${fixtureErrors}`)})])
  const {path:installation}=JSON.parse(message)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()
  for(const field of [motion,increment,threshold,span]) assert.ok(!(field in JSON.parse(pristine).originals[owner]))
  async function select(id){
    if(id.startsWith(owner+"/") && await tree(owner).getAttribute("aria-expanded")==="false")await tree(owner).locator(".disclosure").click()
    await tree(id).click()
    assert.equal(await tree(id).getAttribute("aria-selected"),"true")
  }
  async function launch(){
    page=await editor.launch(path.join(run,"motion-profile"))
    await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
    await select(owner)
  }
  async function transaction(id,field,value,perform,historyStep=1){
    const before=await state(), overrides=structuredClone(before.overrides)
    overrides[id]??={}
    if(value===undefined) delete overrides[id][field]
    else overrides[id][field]=value
    if(!Object.keys(overrides[id]).length) delete overrides[id]
    evidence.step=`${id} ${field} revision ${before.revision+1}`
    await perform()
    const after=await until(async()=>{
      const next=await state()
      assert.ok(next.revision<=before.revision+1)
      return next.revision===before.revision+1 && next
    },evidence.step)
    assert.equal(after.cursor,before.cursor+historyStep)
    assert.equal(after.runtimeRevision,before.runtimeRevision+1)
    assert.equal(after.history[Math.min(before.cursor,after.cursor)].element,id)
    assert.deepEqual(after.overrides,overrides)
    assert.deepEqual(after.editor??{},before.editor??{})
    assert.deepEqual(after.project??{},before.project??{})
    evidence.checks.push({id:"transaction",owner:id,field,value,revision:after.revision})
  }
  async function choose(style){
    await search().fill(labels[motion])
    await input(motion).press("Enter")
    await transaction(owner,motion,style||undefined,()=>page.getByRole("option",{name:styleNames[style],exact:true}).click())
  }
  async function setNumber(field,value,stored=value,id=owner){
    await search().fill(labels[field])
    await input(field).fill(String(value))
    await transaction(id,field,stored,()=>input(field).press("Enter"))
  }
  async function reset(field,id=owner){
    await search().fill(labels[field])
    await transaction(id,field,undefined,()=>button(row(field),`Reset ${labels[field]} to Original`).click())
  }
  async function lifecycle(field,value){
    await reset(field)
    await transaction(owner,field,value,()=>button(page,"Undo").click(),-1)
    await transaction(owner,field,undefined,()=>button(page,"Redo").click())
  }
  async function colour(id, value){
    const field="surface.color"
    await select(id)
    await search().fill(labels[field])
    await button(row(field),labels[field]).click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(value.map(channel=>channel.toString(16).padStart(2,"0")).join(""))
    await transaction(id,field,value,()=>hex.press("Enter"))
    if(await hex.isVisible())await page.keyboard.press("Escape")
  }

  await launch()
  await search().fill("Animation")
  assert.equal((await input(motion).innerText()).trim(),styleNames[0])
  for(const [field,value] of [[increment,"20"],[threshold,"30"],[span,"40"]]){
    assert.equal(await input(field).inputValue(),value)
    assert.equal(await row(field).getByRole("button",{name:/Reset/}).count(),0)
  }
  assert.equal(await row(phase).locator("dd").innerText(),"Target (100%)")
  assert.equal(await row(phase).locator("input,button").count(),0)
  const stock=await fixed(255,true)
  const source=new Map()
  for(const [alpha] of phases){
    source.set(alpha,await fixed(alpha))
    const label=alpha===0 || alpha===255?phases.find(([value])=>value===alpha)[1]:expectedNumber(alpha*100/255)+"%"
    assert.equal(await row(phase).locator("dd").innerText(),label)
  }
  assert.equal(new Set(source.values()).size,5)
  assert.equal(source.get(255),stock)
  await previous("Start Game")
  assert.notEqual(await fixed(0),source.get(0))
  await previous("Quit Game")
  assert.notEqual(await fixed(0),source.get(0))
  await previous("Startup")
  await fixed(0)
  assert.deepEqual(await pixel(207,310),[0,0,0,255])
  await fixed(64)
  assert.equal((await pixel(207,310))[3],255)
  await previous("Options")
  assert.equal(await fixed(0),source.get(0))
  const normal=await capturePlayback()
  checkPlayback(normal,20,31)
  const beforeReroll=await fixed(255)
  await viewCommand([],"New Random Sample")
  const rerolled=await differentRaster(beforeReroll,"new deterministic random sample")
  assert.equal(await fixed(255),rerolled)
  assert.deepEqual(await record(),pristine)
  evidence.checks.push({id:"source-preview",phases:Object.fromEntries(source),timeline:normal,rerolled,bytesUnchanged:true})

  // Reopen to restore the transient seed, previous screen and phase.
  await editor.close()
  await launch()
  assert.equal(await fixed(255),stock)
  await fixed(64)
  await search().fill(labels[motion])
  await input(motion).press("Enter")
  assert.deepEqual(await page.getByRole("option").allTextContents(),styleNames)
  await page.keyboard.press("Escape")
  assert.deepEqual(await record(),pristine)
  await choose(1)
  const easeFirst=await differentRaster(source.get(64),"Ease In-Out first quarter")
  assert.equal(await fixed(0),source.get(0))
  assert.equal(await fixed(255),stock)
  const easeThird=await fixed(191)
  assert.notEqual(easeThird,source.get(191))
  await choose(0)
  await equalRaster(source.get(191),"Source Timing after explicit selection")
  const texturedPoint=await pixel(207,310)
  await choose(2)
  const cutThird=await differentRaster(source.get(191),"Cut third quarter")
  assert.deepEqual(await pixel(207,310),texturedPoint)
  assert.equal(await fixed(0),source.get(0))
  assert.equal(await fixed(255),stock)
  assert.notEqual(await fixed(64),easeFirst)
  const textureAtFirstQuarter=await pixel(207,310)
  assert.ok(textureAtFirstQuarter[3]>0 && textureAtFirstQuarter[3]<255)
  evidence.checks.push({id:"motion-curves",easeFirst,easeThird,cutThird,textureAtFirstQuarter})

  for(const [field,invalid] of [[span,"257"],[increment,"0"],[threshold,"2001"]]){
    await search().fill(labels[field])
    const before=await record()
    await input(field).fill(invalid)
    assert.equal(await input(field).getAttribute("aria-invalid"),"true")
    await input(field).press("Escape")
    assert.deepEqual(await record(),before)
  }
  await fixed(255)
  await search().fill(labels[span])
  const beforeSpan=await record()
  await input(span).fill("0")
  const baseTarget=await differentRaster(stock,"zero span preview")
  assert.deepEqual(await record(),beforeSpan)
  await input(span).press("Escape")
  await equalRaster(stock,"span cancel restored captured sample")
  await setNumber(span,0)
  await equalRaster(baseTarget,"zero span commit matches preview")
  await setNumber(threshold,123.456,123.46)
  assert.equal(await input(threshold).inputValue(),"123.46")
  await setNumber(increment,75)
  const edited=await capturePlayback()
  checkPlayback(edited,75,124)
  assert.deepEqual(edited.map(sample=>sample.alpha),[0,75,150,225,255])
  // This journey enters a new draft after closing View Options. Give the
  // Windows input round trip time to complete before the first clock tick.
  await setNumber(threshold,600)
  await search().fill(labels[increment])
  const beforeDraft=await record()
  const draft=await capturePlayback(()=>input(increment).fill("100"))
  checkPlayback(draft,100,601)
  await input(increment).press("Escape")
  assert.deepEqual(await record(),beforeDraft)
  await search().fill(labels[threshold])
  const thresholdDraft=await capturePlayback(()=>input(threshold).fill("800"))
  checkPlayback(thresholdDraft,75,801)
  await input(threshold).press("Escape")
  assert.deepEqual(await record(),beforeDraft)
  await setNumber(threshold,123.456,123.46)
  evidence.checks.push({id:"clock-settings",edited,draft,thresholdDraft,baseTarget,normalized:123.46})

  const beforeReopen=await record()
  await editor.close()
  await launch()
  assert.equal(await fixed(255),baseTarget)
  assert.deepEqual(await record(),beforeReopen)
  for(const [field,value] of [[motion,"Cut"],[span,"0"],[increment,"75"],[threshold,"123.46"]]){
    await search().fill(labels[field])
    assert.equal(field===motion?(await input(field).innerText()).trim():await input(field).inputValue(),value)
  }
  for(const [field,value] of [[increment,75],[threshold,123.46],[span,0],[motion,2]]) await lifecycle(field,value)
  assert.equal(await fixed(255),stock)

  const left=owner+"/frame/left", top=owner+"/frame/top"
  const logo="MENUPAGE_START_MENU/image/vc_logo"
  const field="polygon.topRightX"
  await select(logo)
  await setNumber("surface.opacity",0,0,logo)
  await select(left)
  await setNumber(field,123.456,123.46,left)
  await colour(left,[254,0,254,255])
  await colour(top,[0,254,0,255])
  await select(left)
  await search().fill("Phase")
  await fixed(64)
  assert.equal(await row("source.framePhase").locator("dd").innerText(),"25.1%")
  const colouredFirst=await fingerprint()
  await fixed(255)
  const colouredTarget=await fingerprint()
  assert.notEqual(colouredTarget,colouredFirst)
  // At target the authored left edge extends into the top quad near (90,22).
  // The top draw must win where both are present. A lower point sees left fill.
  const targetPixels=[await pixel(90,22),await pixel(65,135)]
  assert.deepEqual(targetPixels,[[0,254,0,255],[254,0,254,255]])
  evidence.checks.push({id:"independent-frame-offset-and-order",colouredFirst,colouredTarget,targetPixels})
  await reset(field,left)
  await reset("surface.color",left)
  await select(top)
  await reset("surface.color",top)
  await select(logo)
  await reset("surface.opacity",logo)
  await equalRaster(stock,"all scoped Resets restored target")

  evidence.step="Check the authored New Game heading in its own screen and as Main Menu's previous screen"
  const newGame="MENUPAGE_NEW_GAME", headingId=newGame+"/heading"
  async function openHeading() {
    await tree(newGame).press("Enter")
    if(await tree(newGame).getAttribute("aria-expanded")==="false")await tree(newGame).locator(".disclosure").click()
    await tree(headingId).press("Enter")
    await page.locator('canvas[data-standard-screen="'+newGame+'"][data-drawn="true"]').waitFor()
    await search().fill("Content")
  }
  async function transitionFrames() {
    await tree("MENUPAGE_START_MENU").press("Enter")
    await select(owner)
    await canvas().waitFor()
    await previous("Start Game")
    return {previous:await fixed(0),midpoint:await fixed(128),target:await fixed(255)}
  }
  const stockTransition=await transitionFrames()
  await openHeading()
  const selectedHeading=()=>page.locator('.design-selection[data-owner="'+headingId+'"]')
  const headingWidth=()=>selectedHeading().evaluate(node=>parseFloat(node.style.width))
  const originalWidth=await until(async()=>await headingWidth() || false,"Loaded heading bounds")
  const stockHeading=await fingerprint()
  const mode=row("text.mode").getByRole("combobox")
  await mode.click()
  await transaction(headingId,"text.mode","literal",()=>page.getByRole("option",{name:"Literal Text",exact:true}).click())
  const words="A different beginning", wordingInput=row("text.literal").getByRole("textbox")
  await wordingInput.fill(words)
  const wide=await until(async()=>{const width=await headingWidth();return width>originalWidth && width},"Heading draft measured")
  await wordingInput.press("Control+Enter")
  const published=await until(async()=>{const entry=(await state()).overrides[headingId]?.["text.caption"]
    return entry?.translations.american?.values["text.literal"]===words && entry},"Destination heading published")
  const changedHeading=await differentRaster(stockHeading,"Changed heading draw")
  const headingBox=await selectedHeading().boundingBox()
  assert.ok(headingBox)
  const hit={x:headingBox.x+(wide-originalWidth)/2,y:headingBox.y+headingBox.height/2}
  await tree(newGame+"/entry/0").press("Enter")
  await page.mouse.click(hit.x,hit.y)
  await until(async()=>await tree(headingId).getAttribute("aria-selected")==="true","Hit the authored heading beyond its stock extent")
  const editedTransition=await transitionFrames()
  assert.notEqual(editedTransition.previous,stockTransition.previous)
  assert.notEqual(editedTransition.midpoint,stockTransition.midpoint)
  assert.equal(editedTransition.target,stockTransition.target)
  await editor.close()
  await launch()
  await openHeading()
  await equalRaster(changedHeading,"Saved caption painted after reconnect")
  assert.equal(await headingWidth(),wide)
  await button(row("text.literal"),"Reset Text to Original").click()
  await until(async()=>!(await state()).overrides[headingId]?.["text.caption"],"Reset original wording")
  await transaction(headingId,"text.mode",undefined,()=>button(row("text.mode"),"Reset Text Mode to Original").click())
  await equalRaster(stockHeading,"Exact stock heading restored")
  assert.equal(await headingWidth(),originalWidth)
  evidence.checks.push({id:"destination-heading-wording",owner:headingId,stockKey:"FEP_STG",key:published.key,
    stockHeading,changedHeading,originalWidth,wide,hit,stockTransition,editedTransition})
  assert.deepEqual((await state()).overrides,JSON.parse(pristine).overrides)
  assert.deepEqual(await journal(),parent)
  const journey=["control","effective-value","setter","design","scoped-reset","undo-redo","reopen","sibling-preserved","cancel","single-commit"]
  for(const field of [motion,span,increment,threshold]){
    evidence.checks.push({id:"property-observations",owner,field,verified:field===motion?journey:[...journey,"invalid-recovery","preview"],
      ...(field===motion?{options:styleNames,listedOptions:styleNames}:{})})
  }
  evidence.checks.push({id:"property-observations",owner,field:phase,verified:["read-only","source-endpoints","intermediate-frames","no-journal-write"]})
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    if(await canvas().count())await page.screenshot({path:path.join(run,"backdrop-motion-failure.png")})
  }
  console.error(error)
  process.exitCode=1
}finally{
  try{await editor.close()}
  finally{
    fixture.stdin.end()
    if(await done!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
