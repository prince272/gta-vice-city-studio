import assert from "node:assert/strict"
import {execFileSync,spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,chooseZoom,connect,designRaster,editorFailure,expectedNumber,journal,qa,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const profile=path.join(directory,"hud-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  directory,"hud-bank-font"],{windowsHide:true})
const closed=once(fixture,"close").then(([code])=>code)
const ready=createInterface({input:fixture.stdout})
const zone="HUD/zone-name", vehicle="HUD/vehicle-name"
const inkColours={zone:[45,155,90],vehicle:[97,194,247]}
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")
let fixtureErrors="", page, installation
fixture.stderr.setEncoding("utf8").on("data",text=>{fixtureErrors+=text})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const canvas=()=>page.locator('canvas[aria-label="HUD Design canvas"][data-drawn="true"]')
const family=()=>panel().getByRole("combobox",{name:"Font Family",exact:true})
const size=()=>panel().getByLabel("Font Size",{exact:true})
const saved=async()=>JSON.parse(await fs.readFile(path.join(installation,".vice-city-studio/installation.json")))

async function transaction(step,run,owner,cursorChange=1){
  evidence.step=step
  const before=await saved()
  await run()
  const after=await until(async()=>{
    const current=await saved()
    assert.ok(current.revision<=before.revision+1,step+" saved more than once")
    return current.revision===before.revision+1 && current
  },step+" saves once")
  assert.equal(after.cursor,before.cursor+cursorChange)
  const peers=state=>Object.entries(state.overrides).filter(([id])=>id!==owner)
  assert.deepEqual(peers(after),peers(before))
  assert.deepEqual(after.editor,before.editor)
  if(owner) assert.deepEqual(after.project,before.project)
  evidence.checks.push({step,owner,revision:after.revision,cursor:after.cursor})
  return after
}

async function open(first=false){
  page=await editor.launch(profile)
  const folder=page.getByLabel("Installation Folder")
  const suggested=await folder.inputValue()
  evidence.checks.push({step:"Connect to HUD QA lease",reopen:!first,suggestionMatches:suggested===installation})
  await folder.fill(installation)
  assert.equal(await folder.inputValue(),installation)
  await connect(page,false,{keyboard:true})
  if(first) await tree("HUD").click()
  await canvas().waitFor()
  if(await tree("HUD").getAttribute("aria-expanded")==="false") await tree("HUD").locator(".disclosure").click()
}

async function ink(){
  const pixels=await canvas().evaluate((source,colours)=>{
    const {width,height}=source
    const snapshot=new OffscreenCanvas(width,height)
    const ctx=snapshot.getContext("2d",{willReadFrequently:true})
    ctx.drawImage(source,0,0)
    const {data}=ctx.getImageData(0,0,width,height)
    const result={}
    for(const [owner,[r,g,b]] of Object.entries(colours)){
      const points=[]
      let left=width,top=height,right=-1,bottom=-1
      for(let i=0;i<data.length;i+=4){
        if(data[i]!==r || data[i+1]!==g || data[i+2]!==b || data[i+3]!==255)continue
        const x=(i/4)%width,y=Math.floor(i/4/width)
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)
        points.push(i/4)
      }
      result[owner]={left,top,right,bottom,points}
    }
    return {width,height,result}
  },inkColours)
  const {width,height,result}=pixels
  const bounds=Object.fromEntries(Object.entries(result).map(([owner,{points,...box}])=>
    [owner,{...box,count:points.length,hash:digest(JSON.stringify(points)),width:box.right-box.left+1}]))
  const aboveVehicle=result.zone.points.filter(point=>Math.floor(point/width)<height-105*height/480)
  return {width,height,...bounds,unoccludedZone:{count:aboveVehicle.length,hash:digest(JSON.stringify(aboveVehicle))}}
}

async function select(id){
  await tree(id).click()
  await search().fill("Typography")
  await until(()=>family().isEnabled(),"font list loaded")
}

async function selectionBounds(id){
  const [box,scene]=await Promise.all([
    page.locator(`.design-selection[data-owner="${id}"]`).boundingBox(),
    canvas().boundingBox(),
  ])
  const [width,height]=await canvas().evaluate(element=>[element.width,element.height])
  assert.ok(box && scene,"Visible text selection bounds")
  return {left:(box.x-scene.x)*width/scene.width,top:(box.y-scene.y)*height/scene.height,
    right:(box.x+box.width-scene.x)*width/scene.width,bottom:(box.y+box.height-scene.y)*height/scene.height}
}

async function checkSource(source,owner,language){
  const site=source.owners[owner], sample=source.languages[language][owner]
  await search().fill("Content")
  const content=panel().locator('[data-property-id="source.resolvedCaption"] dd')
  const text=await until(async()=>{
    const value=await content.innerText()
    return digest(value)===sample.sha256 && value
  },owner+" resolved "+language+" caption")
  assert.equal(await panel().locator('[data-property-id="source.sampleKey"] dd').innerText(),sample.key)
  await search().fill("Typography")
  const role=panel().locator('[data-property-id="text.font"]')
  assert.equal(await role.locator('[data-slot="field-label"]').innerText(),"Source Role")
  assert.equal(await role.locator('[data-property-readout][aria-label="Source Font Role"]').innerText(),"Bank")
  assert.equal(await role.locator("input,button,[contenteditable]").count(),0)
  assert.equal(await panel().locator('[data-property-id="source.fontScale"] dd').innerText(),
    `X ${expectedNumber(sample.scale[0])} · Y ${expectedNumber(sample.scale[1])}`)
  await search().fill("Source Anchor")
  assert.equal(await panel().locator('[data-property-id="source.placement"] dd').innerText(),
    `Right ${site.right} · Bottom ${site.bottom} px`)
  await search().fill("Typography")
  evidence.checks.push({owner,language,caption:text,key:sample.key,source:site.sourceSection,scale:sample.scale,
    right:site.right,bottom:site.bottom})
}

async function chooseLanguage(label,id){
  await search().fill("Language")
  await panel().getByRole("combobox",{name:"Language",exact:true}).click()
  const after=await transaction("Select "+label,()=>page.getByRole("option",{name:label,exact:true}).click())
  assert.equal(after.project.game["game.language"],id)
}

async function chooseFont(label,query){
  await family().click()
  await family().fill(query)
  return transaction("Assign "+label,()=>page.getByRole("option",{name:label,exact:true}).click(),vehicle)
}

async function sameRaster(expected,description){
  await until(async()=>await designRaster(page)===expected,description)
}

try{
  const parent=await journal()
  const [line]=await Promise.race([once(ready,"line"),closed.then(code=>{
    throw Error(`HUD QA lease exited ${code}: ${fixtureErrors}`)
  })])
  installation=JSON.parse(line).path
  const source=JSON.parse(execFileSync("python",["tools/bank_font_fixture.py","--engine","engine/revc",
    "--installation",qa],{encoding:"utf8",windowsHide:true}))
  await open(true)
  await chooseZoom(page,50)
  await select(zone)
  await checkSource(source,"zone","american")
  const faceRow=()=>panel().locator('[data-property-id="text.face"]')
  assert.equal(await family().inputValue(),"Kaushan Script Regular")
  assert.equal(await family().getAttribute("aria-description"),"Kaushan Script Regular (Default)")
  assert.equal(await faceRow().getAttribute("data-modified"),"false")
  assert.equal(await size().inputValue(),"35")
  const english=await ink()
  const geometry={zone:await selectionBounds(zone)}
  await select(vehicle)
  geometry.vehicle=await selectionBounds(vehicle)
  evidence.checks.push({english,geometry})
  for(const owner of ["zone","vehicle"]){
    const b=english[owner],site=source.owners[owner],box=geometry[owner]
    assert.ok(b.count>30,owner+" foreground")
    assert.ok(box.right<=english.width-(site.right-2)*english.height/480+1,owner+" ink respects right anchor plus stock shadow")
    assert.ok(b.right<=box.right && b.left>=box.left,owner+" solid ink within submitted horizontal bounds")
    const baseline=english.height-site.bottom*english.height/480
    assert.ok(box.top>=baseline-1 && box.top<=baseline+(box.right-box.left)*0.15+1,owner+" slanted vertical anchor")
    assert.ok(b.top>=box.top && b.bottom<=box.bottom,owner+" solid ink within submitted vertical bounds")
  }
  const painted=await canvas().evaluate(c=>{
    const pixels=c.getContext("2d").getImageData(0,0,c.width,c.height).data
    let left=c.width,right=0,top=c.height,bottom=0
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]){
      const x=(i>>>2)%c.width,y=Math.floor((i>>>2)/c.width)
      left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=y+1
    }
    return {left,top,right,bottom}
  })
  for(const key of ["left","top","right","bottom"]){
    const outer=(key==="left" || key==="top"?Math.min:Math.max)(geometry.zone[key],geometry.vehicle[key])
    assert.ok(Math.abs(painted[key]-outer)<=1,"HUD foreground and shadow "+key+" "+painted[key]+" vs "+outer)
  }
  await select(zone)
  const rect=await canvas().boundingBox()
  await page.mouse.click(rect.x+rect.width*(english.vehicle.left+english.vehicle.right)/(2*english.width),
    rect.y+rect.height*(english.vehicle.top+english.vehicle.bottom)/(2*english.height))
  await until(async()=>await tree(vehicle).getAttribute("aria-selected")==="true","vehicle picked by canvas ink bounds")
  await checkSource(source,"vehicle","american")

  await chooseLanguage("French","french")
  await select(zone)
  await checkSource(source,"zone","french")
  const french=await until(async()=>{
    const state=await ink()
    return state.zone.hash!==english.zone.hash && state
  },"French zone reflow")
  assert.deepEqual(french.vehicle,english.vehicle)
  await chooseLanguage("Spanish","spanish")
  await checkSource(source,"zone","spanish")
  await select(vehicle)
  await checkSource(source,"vehicle","spanish")
  const spanish=await until(async()=>{
    const state=await ink()
    return state.zone.width<english.zone.width && state.vehicle.width<english.vehicle.width && state
  },"both language-dependent horizontal scales")
  evidence.checks.push({english,french,spanish})

  const stock=await designRaster(page)
  const bankBytes=await fs.readFile("resources/fonts/kaushan-script/KaushanScript-Regular.ttf")
  const bankId=`font:${digest(bankBytes)}:0`
  const explicit=await chooseFont("Kaushan Script Regular","Kaushan Script")
  assert.equal(explicit.overrides[vehicle]["text.face"],bankId)
  await sameRaster(stock,"explicit Kaushan matches the exact role-default raster")
  const alternateBytes=await fs.readFile("resources/fonts/pricedown/Pricedown-Black.ttf")
  const alternateId=`font:${digest(alternateBytes)}:0`
  const assigned=await chooseFont("Pricedown Black","Pricedown Black")
  assert.equal(assigned.overrides[vehicle]["text.face"],alternateId)
  assert.equal(await size().inputValue(),"35")
  await until(async()=>await designRaster(page)!==stock,"alternate Studio font reflows HUD text")
  const changed=await ink()
  const alternate=await designRaster(page)
  assert.ok(spanish.unoccludedZone.count>30)
  assert.deepEqual(changed.unoccludedZone,spanish.unoccludedZone)
  assert.notEqual(changed.vehicle.hash,spanish.vehicle.hash)

  await size().fill("0")
  await until(async()=>await size().getAttribute("aria-invalid")==="true","reject invalid size")
  await size().press("Escape")
  assert.deepEqual(await saved(),assigned)
  await size().fill("123.456")
  await until(async()=>await designRaster(page)!==alternate,"preview normalized size")
  const draft=await designRaster(page)
  assert.deepEqual(await saved(),assigned)
  await size().press("Escape")
  await sameRaster(alternate,"cancel Font Size draft")
  await size().fill("123.456")
  const resized=await transaction("Commit HUD Font Size",()=>size().press("Enter"),vehicle)
  assert.deepEqual(resized.overrides[vehicle],{"text.face":alternateId,"text.size":123.46})
  assert.equal(await size().inputValue(),"123.46")
  await sameRaster(draft,"saved 123.46 draws the preview raster")
  evidence.checks.push({step:"Fractional size preview matches the saved 123.46 raster",draft})
  assert.deepEqual((await ink()).unoccludedZone,spanish.unoccludedZone)

  await editor.close()
  await open()
  assert.equal(await tree(vehicle).getAttribute("aria-selected"),"true")
  await search().fill("Typography")
  await sameRaster(draft,"persisted HUD selection, language, face, and size")
  assert.equal(await size().inputValue(),"123.46")
  const reset=await transaction("Reset HUD Font Size",()=>button(panel(),"Reset Font Size to Original").click(),vehicle)
  assert.deepEqual(reset.overrides[vehicle],{"text.face":alternateId})
  await sameRaster(alternate,"size Reset kept the assigned face")
  assert.equal(await family().inputValue(),"Pricedown Black")
  assert.equal(await faceRow().getAttribute("data-modified"),"true")
  await transaction("Undo size Reset",()=>button(page,"Undo").click(),vehicle,-1)
  await sameRaster(draft,"Undo restores size and raster")
  await transaction("Redo size Reset",()=>button(page,"Redo").click(),vehicle)
  await sameRaster(alternate,"Redo restores source size")

  const restored=await transaction("Reset HUD Font Family",()=>button(panel(),"Reset Font Family to Original").click(),vehicle)
  assert.equal(restored.overrides[vehicle],undefined)
  await sameRaster(stock,"family Reset restores exact Bank role")
  assert.equal(await family().inputValue(),"Kaushan Script Regular")
  assert.equal(await family().getAttribute("aria-description"),"Kaushan Script Regular (Default)")
  assert.equal(await faceRow().getAttribute("data-modified"),"false")
  assert.deepEqual(await journal(),parent)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.checks.push({bankId,alternateId,stock,draft,alternate,parentJournalUnchanged:true})
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error)
  if(page && !page.isClosed()) evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}
  finally{
    fixture.stdin.end()
    const code=await closed
    if(code!==0){evidence.outcome="Failed";evidence.fixtureError=fixtureErrors;process.exitCode=1}
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
