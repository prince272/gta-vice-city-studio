import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import fonts from "../../src/studio/main/font-library.cjs"
import {button,connect,editorFailure,expectedNumber,journal,stoppedEditor,until} from "./stopped-editor.mjs"
import {assignResourceCaption,resolvedResourceCaption,selectCaptionDictionary} from "./resource-typography-fixture.mjs"

const output=process.argv[2], run=path.dirname(output)
const area=path.basename(output,".json"), resourceMode=area==="main-menu-heading-resource-typography"
const profile=path.join(run,"typography-profile")
const menu="MENUPAGE_START_MENU", owner=menu+"/heading"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,
  area],{windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
let page, installation, fixtureErrors=""
const messages=createInterface({input:fixture.stdout})
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})

const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const history=()=>page.getByRole("list",{name:"Edit transactions"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const number=(field,label)=>row(field).locator(`input[aria-label="${label}"]`)
const selected=()=>page.locator(`.design-selection[data-owner="${owner}"]`)
const record=()=>fs.readFile(path.join(installation,".vice-city-studio","installation.json"))
const saved=async()=>JSON.parse(await record())
const digest=()=>canvas().evaluate(async node=>{
  const pixels=node.getContext("2d").getImageData(0,0,node.width,node.height).data
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",pixels)),
    byte=>byte.toString(16).padStart(2,"0")).join("")
})
const painted=(hash,label)=>until(async()=>await digest()===hash,label)
const changed=(hash,label)=>until(async()=>{const next=await digest();return next!==hash && next},label)
const contentText="Cobalt Ridge Lantern Festival\nLanterns guide the way"
const layoutFields=["text.wrapLeftPath","text.wrapCenter","text.wrapRightPath"]
const alignments=["Left","Center","Right"], wrapOptions=["No Wrap","Wrap","Ellipsis"]
const visited=new Map()
const marks=["control","effective-value","setter","single-commit","design","scoped-reset","sibling-preserved","undo-redo","reopen"]

async function open(first){
  page=await editor.launch(profile)
  if(first)await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if(!await history().isVisible())await page.getByRole("tab",{name:"History",exact:true}).click()
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
  await tree(owner).click()
}

async function transact(perform,{field,value,delta=1}={}){
  const before=await saved()
  evidence.step=field??"Authored caption"
  await perform()
  const after=await until(async()=>{
    const current=await saved()
    assert.ok(current.revision<=before.revision+1,"An edit made more than one transaction")
    return current.revision===before.revision+1 && current
  },evidence.step)
  assert.equal(after.cursor,before.cursor+delta)
  assert.deepEqual(after.editor??{},before.editor??{})
  assert.deepEqual(after.project??{},before.project??{})
  const entry=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(entry.element,owner)
  if(field){
    const expected=structuredClone(before.overrides)
    expected[owner]??={}
    if(value===undefined)delete expected[owner][field]
    else expected[owner][field]=value
    if(!Object.keys(expected[owner]).length)delete expected[owner]
    assert.deepEqual(after.overrides,expected)
  }
  await history().locator(`li[data-revision="${entry.revision}"][data-applied="${delta>0}"]`).waitFor({state:"attached"})
  evidence.checks.push({id:"transaction",owner,field,value,revision:after.revision})
}

async function select(field,label,option,options,settings){
  await search().fill(label)
  const trigger=row(field).getByLabel(label,{exact:true})
  await trigger.press("Enter")
  await until(async()=>await page.getByRole("option").count()===options.length,label+" options")
  for(const name of options)assert.equal(await page.getByRole("option",{name,exact:true}).count(),1)
  if(field==="text.align" || field==="text.wrapRule"){
    const before=await record(), choice=await trigger.innerText(), pixels=await digest()
    await page.keyboard.press("Escape")
    await until(async()=>await trigger.getAttribute("aria-expanded")==="false",label+" closed without an edit")
    assert.deepEqual(await record(),before)
    assert.equal(await trigger.innerText(),choice)
    await painted(pixels,label+" canceled selection")
    await trigger.press("Enter")
  }
  await transact(()=>page.getByRole("option",{name:option,exact:true}).press("Enter"),settings)
  await until(async()=>(await trigger.innerText()).trim()===option,label+" effective value")
}

async function lifecycle(field,label,value,baseline,edited,controlField=field){
  const previous=(await saved()).history.at(-1).before[field]
  await search().fill(label)
  await transact(()=>button(row(controlField),`Reset ${label} to Original`).click(),{field})
  if(previous===undefined)await painted(baseline,label+" reset")
  else await changed(edited,label+" reset")
  const resetImage=await digest()
  await transact(()=>button(page,"Undo").click(),{field,value,delta:-1})
  await painted(edited,label+" undo reset")
  await transact(()=>button(page,"Redo").click(),{field})
  await painted(resetImage,label+" redo reset")
  await transact(()=>button(page,"Undo").click(),{field,value,delta:-1})
  await painted(edited,label+" retained")
}

async function numeric(field,label,{draft,value,invalid}){
  await search().fill(label)
  const input=number(field,label)
  const before=await digest(), journalBefore=await record()
  await input.fill(String(draft))
  const preview=await changed(before,label+" Design draft")
  assert.deepEqual(await record(),journalBefore)
  await input.fill(String(invalid))
  assert.equal(await input.getAttribute("aria-invalid"),"true")
  await input.press("Enter")
  await painted(before,label+" invalid draft")
  assert.deepEqual(await record(),journalBefore)
  await input.fill(String(draft))
  await painted(preview,label+" recovered draft")
  await input.press("Escape")
  await painted(before,label+" canceled draft")
  assert.deepEqual(await record(),journalBefore)
  await input.fill(String(draft))
  await transact(()=>input.press("Enter"),{field,value})
  await painted(preview,label+" committed draft")
  assert.equal(await input.inputValue(),expectedNumber(value))
  await lifecycle(field,label,value,before,preview)
  visited.set(field,[...marks,"preview","invalid-recovery","cancel"])
}

async function aligned(opt,code){
  const before=await digest()
  await select("text.align","Text Alignment",opt,alignments,{field:"text.align",value:code===2?undefined:code})
  const after=await changed(before,opt+" text")
  const [{x,width},box]=await Promise.all([canvas().boundingBox(),selected().boundingBox()])
  assert.ok(Math.abs(box.x+box.width*code/2-(x+width/2))<1,opt+" selection anchor")
  return after
}

async function edge(field,label,values){
  await search().fill("")
  for(const candidate of layoutFields)assert.equal(await row(candidate).count(),candidate===field?1:0)
  await numeric(field,label,values)
}

async function switchEffect(field,label,value){
  await search().fill(label)
  const control=row(field).getByLabel(label,{exact:true}).and(row(field).getByRole("switch"))
  const before=await digest()
  await transact(()=>control.press("Space"),{field,value})
  await until(async()=>await control.getAttribute("aria-checked")===String(value===1),label+" effective value")
  const after=await changed(before,label+" paint")
  await lifecycle(field,label,value,before,after)
  visited.set(field,marks)
}

async function colourEffect(field,label,value){
  await search().fill(label)
  const before=await digest(), journalBefore=await record()
  const swatch=button(row(field),label)
  const panel=page.locator('[data-slot="color-picker-panel"]:visible')
  const hex=panel.getByRole("textbox",{name:"Hex",exact:true})
  const digits=value.map(byte=>byte.toString(16).padStart(2,"0")).join("")
  await swatch.click()
  await hex.fill(digits)
  const preview=await changed(before,label+" HEX preview")
  await hex.fill("#")
  assert.equal(await hex.getAttribute("aria-invalid"),"true")
  await hex.press("Escape")
  await painted(before,label+" canceled")
  assert.deepEqual(await record(),journalBefore)
  await hex.fill(digits)
  await transact(()=>hex.press("Enter"),{field,value})
  if(await hex.isVisible())await hex.press("Escape")
  await painted(preview,label+" saved")
  await lifecycle(field,label,value,before,preview)
  await swatch.click()
  await panel.locator('[data-slot="color-picker-format-trigger"]').click()
  await page.getByRole("menuitemradio",{name:/^RGB\b/i}).click()
  const red=panel.getByRole("spinbutton",{name:"Red",exact:true})
  const next=[value[0]+16,...value.slice(1)]
  await red.fill(String(next[0]))
  const rgb=await changed(preview,label+" RGB preview")
  await transact(()=>red.press("Tab"),{field,value:next})
  await painted(rgb,label+" RGB saved")
  await page.keyboard.press("Escape")
  await panel.waitFor({state:"hidden"})
  await transact(()=>button(page,"Undo").click(),{field,value,delta:-1})
  await painted(preview,label+" RGB undo")
  visited.set(field,[...marks,"preview","invalid-recovery","cancel"])
}

async function fontVariants(){
  const family=(await fonts.listFaces()).filter(face=>face.family==="Pricedown" && face.slope==="Normal")
  const weights=family.map(face=>String(face.weight))
  const original=family.find(face=>face.weight===900)
  assert.equal(weights.length,9)
  await search().fill("Font Style")
  const style=row("text.style").getByLabel("Font Style",{exact:true})
  assert.equal((await style.innerText()).trim(),"Normal")
  assert.equal(await style.isDisabled(),true)
  const before=await digest(), light=family[0]
  await select("text.weight","Font Weight",weights[0],weights,{field:"text.face",value:light.id})
  const lightRaster=await changed(before,"Real thin weight")
  await lifecycle("text.face","Font Weight",light.id,before,lightRaster,"text.weight")
  let prior=lightRaster
  for(const face of family.slice(1)){
    await select("text.weight","Font Weight",String(face.weight),weights,
      {field:"text.face",value:face===original?undefined:face.id})
    prior=await changed(prior,"Real "+face.weight+" weight")
  }
  await painted(before,"Restored exact original weight")
  const chosen=family.find(face=>face.weight===700)
  await select("text.weight","Font Weight","700",weights,{field:"text.face",value:chosen.id})
  await changed(before,"Bold weight retained")
  evidence.checks.push({id:"property-observations",owner,field:"text.weight",options:weights,listedOptions:weights,verified:marks})
  evidence.checks.push({id:"property-observations",owner,field:"text.style",listedOptions:["Normal"],verified:["control","effective-value","single-available-style"]})
}

async function transitionCommand(group,name){
  const view=button(page,"View Options")
  await view.click()
  for(const item of ["Backdrop Transition",group])
    await page.getByRole("menuitem",{name:item,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name,exact:true}).press("Enter")
  await until(async()=>await view.getAttribute("aria-expanded")==="false",name+" closed View Options")
}

async function transitionFrame(name,alpha){
  const previousSubmissions=Number(await canvas().getAttribute("data-logo-submissions"))
  await transitionCommand("Fixed Phase",name)
  await until(async()=>Number(await canvas().getAttribute("data-backdrop-alpha"))===alpha,name+" drew its phase")
  const frame=await canvas().evaluate(node=>{
    const context=node.getContext("2d")
    const rgba=context.getImageData(0,0,node.width,node.height).data
    return {alpha:Number(node.dataset.backdropAlpha),contextLost:context.isContextLost(),
      logoSubmissions:Number(node.dataset.logoSubmissions),nonempty:rgba.some((value,index)=>index%4===3 && value>0)}
  })
  assert.ok(frame.logoSubmissions>previousSubmissions,name+" submitted a new logo frame")
  return frame
}

try{
  const parent=await journal()
  const [message]=await Promise.race([once(messages,"line"),completed.then(code=>{
    throw Error(`QA fixture exited ${code}: ${fixtureErrors}`)
  })])
  ;({path:installation}=JSON.parse(message))
  await open(true)
  await search().fill("Text Alignment")
  const alignment=row("text.align").getByRole("combobox",{name:"Text Alignment",exact:true})
  assert.equal((await alignment.innerText()).trim(),"Right")
  const originalHeading=await digest()
  await select("text.align","Text Alignment","Center",alignments,{field:"text.align",value:1})
  const centeredStock=await changed(originalHeading,"Original GXT Heading centered")
  await lifecycle("text.align","Text Alignment",1,originalHeading,centeredStock)
  await transact(()=>button(row("text.align"),"Reset Text Alignment to Original").click(),{field:"text.align"})
  await painted(originalHeading,"Reset restored the original GXT Heading exactly")
  const captionModes=["Literal Text","Game Text Resource","Formatted Text"]
  if(resourceMode){
    await selectCaptionDictionary(page)
    await transact(()=>assignResourceCaption(page,"ZRIDGE"),{field:"text.key",value:"ZRIDGE"})
    await resolvedResourceCaption(page,contentText)
  }else{
    await select("text.mode","Text Mode","Literal Text",captionModes)
    await search().fill("Text")
    const text=row("text.literal").getByLabel("Text",{exact:true})
    await transact(async()=>{await text.fill(contentText);await text.press("Control+Enter")})
  }
  await select("layout.placement","Placement","Explicit",["Automatic","Explicit"])
  await search().fill("Location")
  const x=number("layout.x","X")
  const beforeMoving=await digest()
  await transact(async()=>{await x.fill("320");await x.press("Enter")},{field:"layout.x",value:320})
  await changed(beforeMoving,"Authored caption moved to the center anchor")
  await selected().waitFor()

  const right=await digest()
  const left=await aligned("Left",0)
  await lifecycle("text.align","Text Alignment",0,right,left)
  await aligned("Center",1)
  await aligned("Right",2)
  const plainHeight=(await selected().boundingBox()).height

  await select("text.wrapRule","Wrapping","Wrap",wrapOptions,{field:"text.wrapRule",value:1})
  await edge("text.wrapRightPath","Right Text Wrap Edge",{draft:240.126,value:240.13,invalid:321})
  const wrapped=await digest()
  assert.ok((await selected().boundingBox()).height>plainHeight)
  await select("text.wrapRule","Wrapping","Ellipsis",wrapOptions,{field:"text.wrapRule",value:2})
  const ellipsis=await changed(wrapped,"Ellipsis replaces wrapped lines")
  assert.ok((await selected().boundingBox()).height<plainHeight*1.2)
  await lifecycle("text.wrapRule","Wrapping",2,right,ellipsis)
  await select("text.wrapRule","Wrapping","No Wrap",wrapOptions,{field:"text.wrapRule"})
  await search().fill("")
  for(const field of layoutFields)assert.equal(await row(field).count(),0)

  await aligned("Center",1)
  await select("text.wrapRule","Wrapping","Wrap",wrapOptions,{field:"text.wrapRule",value:1})
  await edge("text.wrapCenter","Centered Text Width",{draft:123.456,value:123.46,invalid:0})
  const [surface,centered]=await Promise.all([canvas().boundingBox(),selected().boundingBox()])
  assert.ok(centered.width*480/surface.height<=123.46+0.1,"Centered text fits its measured width")
  await select("text.wrapRule","Wrapping","No Wrap",wrapOptions,{field:"text.wrapRule"})
  await aligned("Left",0)
  await select("text.wrapRule","Wrapping","Wrap",wrapOptions,{field:"text.wrapRule",value:1})
  await edge("text.wrapLeftPath","Left Text Wrap Edge",{draft:414.456,value:414.46,invalid:319})
  await select("text.wrapRule","Wrapping","No Wrap",wrapOptions,{field:"text.wrapRule"})

  await numeric("text.charSpace","Character Spacing",{draft:4.126,value:4.13,invalid:257})
  const proportionalWidth=(await selected().boundingBox()).width
  await switchEffect("text.proportional","Proportional Spacing",0)
  assert.ok(Math.abs((await selected().boundingBox()).width-proportionalWidth)>1,
    "Fixed advances update the measured Heading width")
  await numeric("text.lineSpace","Line Spacing",{draft:9.456,value:9.46,invalid:-43})
  const beforeLineHeight=await selected().boundingBox()
  await numeric("text.lineHeight","Line Height",{draft:52.456,value:52.46,invalid:-1})
  const afterLineHeight=await selected().boundingBox(), lineSurface=await canvas().boundingBox()
  assert.ok(Math.abs((afterLineHeight.height-beforeLineHeight.height)*448/lineSurface.height-10.46)<0.1,
    "Measured multiline height follows the explicit baseline advance")
  await search().fill("Slant Reference")
  assert.equal(await row("text.slantRefX").count(),0)
  await numeric("text.slant","Slant",{draft:0.126,value:0.13,invalid:4.1})
  await numeric("text.slantRefX","Slant Reference X",{draft:38.456,value:38.46,invalid:16385})
  await numeric("text.slantRefY","Slant Reference Y",{draft:7.456,value:7.46,invalid:-16385})
  const foregroundBounds=await selected().boundingBox()
  await search().fill("Effects")
  for(const field of ["text.backgroundOnly","text.backgroundColor","text.shadowColor","text.outlineColor"])
    assert.equal(await row(field).count(),0)
  await switchEffect("text.background","Text Background",1)
  await switchEffect("text.backgroundOnly","Background Behind Text Only",0)
  await colourEffect("text.backgroundColor","Text Background Colour",[43,190,120,141])
  await numeric("text.shadowOffset","Drop Shadow Offset",{draft:10,value:10,invalid:1.5})
  await colourEffect("text.shadowColor","Shadow Colour",[70,74,216,181])
  await numeric("text.outlineWidth","Outline Width",{draft:3.456,value:3.46,invalid:17})
  await colourEffect("text.outlineColor","Outline Colour",[205,170,41,220])
  assert.deepEqual(await selected().boundingBox(),foregroundBounds)
  await fontVariants()
  if(resourceMode){
    await numeric("text.size","Font Size",{draft:27.456,value:27.46,invalid:0})
    await numeric("text.scaleX","Horizontal Font Scale",{draft:1.126,value:1.13,invalid:0})
    await numeric("text.scaleY","Vertical Font Scale",{draft:1.246,value:1.25,invalid:0})
  }else{
    await select("text.mode","Text Mode","Formatted Text",captionModes)
    await search().fill("Formatted Text")
    const formatted=row("text.formatted").getByLabel("Formatted Text",{exact:true})
    await transact(async()=>{await formatted.fill("~g~Cobalt Ridge~s~~n~Lanterns guide the way");await formatted.press("Control+Enter")})
  }
  const unwrapped=await digest()
  await select("text.wrapRule","Wrapping","Wrap",wrapOptions,{field:"text.wrapRule",value:1})
  const reopenedImage=await changed(unwrapped,"Caption wrapping"), reopenedJournal=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),reopenedJournal)
  await painted(reopenedImage,"Reopened authored typography")
  if(resourceMode){
    await resolvedResourceCaption(page,contentText)
    await search().fill("Game Text Resource")
    await transact(()=>button(row("text.key"),"Reset Game Text Resource to Original").click(),{field:"text.key"})
    const styledOriginal=await changed(reopenedImage,"Original source caption returned with saved typography")
    await search().fill("Text Alignment")
    assert.equal((await row("text.align").getByRole("combobox").innerText()).trim(),"Left")
    await transact(()=>button(page,"Undo").click(),{field:"text.key",value:"ZRIDGE",delta:-1})
    await painted(reopenedImage,"Restored resource caption and its separate typography")
    await transact(()=>button(page,"Redo").click(),{field:"text.key"})
    await painted(styledOriginal,"Redo restored the styled original GXT caption")
    assert.equal((await row("text.align").getByRole("combobox").innerText()).trim(),"Left")
    await transact(()=>button(page,"Undo").click(),{field:"text.key",value:"ZRIDGE",delta:-1})
    await painted(reopenedImage,"Restored original wording before transition checks")
    evidence.checks.push({id:"resource-caption",owner,key:"ZRIDGE",scopedReset:true,reopen:true})
  }
  const journalAfterReopen=await record()
  await search().fill("Proportional Spacing")
  assert.equal(await row("text.proportional").getByRole("switch").getAttribute("aria-checked"),"false")
  await search().fill("Typography")
  const overrides=(await saved()).overrides[owner]
  for(const [field,label] of [["text.charSpace","Character Spacing"],["text.lineHeight","Line Height"],["text.lineSpace","Line Spacing"],["text.slant","Slant"],
    ["text.slantRefX","Slant Reference X"],["text.slantRefY","Slant Reference Y"],["text.wrapLeftPath","Left Text Wrap Edge"]])
    assert.equal(await number(field,label).inputValue(),expectedNumber(overrides[field]))
  assert.equal((await row("text.weight").getByLabel("Font Weight",{exact:true}).innerText()).trim(),"700")
  await transitionCommand("Previous Screen","Startup")
  const frames=[]
  for(const [name,alpha] of [["Previous (0%)",0],["Midpoint",128],["Target (100%)",255]]){
    const frame=await transitionFrame(name,alpha)
    assert.equal(frame.alpha,alpha)
    assert.equal(frame.contextLost,false)
    assert.equal(frame.nonempty,true)
    frames.push({...frame,sha256:await digest()})
  }
  assert.equal(new Set(frames.map(frame=>frame.sha256)).size,3)
  await painted(reopenedImage,"Authored heading at the restored transition phase")
  assert.deepEqual(await record(),journalAfterReopen)
  evidence.checks.push({id:"authored-caption-transition",owner,frames})
  for(const [field,options] of [["text.align",alignments],["text.wrapRule",wrapOptions]])
    evidence.checks.push({id:"property-observations",owner,field,options,listedOptions:options,
      verified:[...marks,"dependent-fields","cancel"]})
  const colourFields=new Set(["text.backgroundColor","text.shadowColor","text.outlineColor"])
  for(const [field,verified] of visited){
    const options=colourFields.has(field)?["HEX","RGB"]:[]
    evidence.checks.push({id:"property-observations",owner,field,verified,options,listedOptions:options})
  }
  await editor.close()
  assert.deepEqual(await journal(),parent)
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Browser logs:")[0]
  evidence.diagnostics=await editorFailure(page).catch(()=>null)
  if(page && !page.isClosed())await page.screenshot({path:path.join(run,"typography-failure.png")}).catch(()=>{})
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}finally{
    fixture.stdin.end()
    assert.equal(await completed,0,fixtureErrors)
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
