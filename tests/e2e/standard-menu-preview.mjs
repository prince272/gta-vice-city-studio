import assert from "node:assert/strict"
import {once} from "node:events"
import {spawn} from "node:child_process"
import {readFile,writeFile} from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,chooseZoom,connect,designRaster,editorFailure,journal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  directory,"game-language"],{windowsHide:true})
const fixtureClosed=once(fixture,"close")
const ready=createInterface({input:fixture.stdout})
let fixtureErrors="", page
fixture.stderr.setEncoding("utf8").on("data",text=>{fixtureErrors+=text})
const options="MENUPAGE_OPTIONS", start="MENUPAGE_NEW_GAME", pause="MENUPAGE_PAUSE_MENU"
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const canvas=label=>page.locator(`canvas[aria-label="${label}"][data-drawn="true"]`)

async function open(id,label){
  await tree(id).click()
  await canvas(label).waitFor()
  if(await tree(id).getAttribute("aria-expanded")==="false") await tree(id).locator(".disclosure").click()
  await chooseZoom(page,50)
  return designRaster(page)
}

async function selectRow(label,y,id,double=false){
  const box=await canvas(label).boundingBox()
  assert.ok(box)
  const x=box.x+box.width/2, rowY=box.y+box.height*(y+8)/448
  if(double) await page.mouse.dblclick(x,rowY)
  else await page.mouse.click(x,rowY)
  if (id) {
    await page.locator(`.design-selection[data-owner="${id}"]`).waitFor()
    assert.equal(await tree(id).getAttribute("aria-selected"),"true")
  }
}

async function sample(name){
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name,exact:true}).press("Enter")
}

try{
  const parent=await journal()
  const [line]=await Promise.race([once(ready,"line"),fixtureClosed.then(([code])=>{
    throw Error(`Fixture exited ${code}: ${fixtureErrors}`)
  })])
  const {path:installation}=JSON.parse(line)
  const record=path.join(installation,".vice-city-studio/installation.json")
  page=await editor.launch(path.join(directory,"standard-menu-profile"))
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  const before=await readFile(record)
  const optionsHash=await open(options,"Options Design canvas")
  await selectRow("Options Design canvas",132,options+"/entry/0")
  const startHash=await open(start,"Start Game Design canvas")
  await selectRow("Start Game Design canvas",155,start+"/entry/0")
  const pauseHash=await open(pause,"Pause Menu Design canvas")
  await selectRow("Pause Menu Design canvas",120,pause+"/entry/0",true)
  await canvas("Pause Menu Design canvas").waitFor()
  await selectRow("Pause Menu Design canvas",149,undefined,true)
  await canvas("Start Game Design canvas").waitFor()
  await until(async()=>await designRaster(page)===startHash,"Pause navigates to the existing Start Game Design")
  assert.equal(new Set([optionsHash,startHash,pauseHash]).size,3)
  assert.deepEqual(await readFile(record),before)
  evidence.checks.push({optionsHash,startHash,pauseHash,resumeStayedInDesign:true,pauseToStart:true})

  const emptyBriefs=await open("MENUPAGE_BRIEFS","Brief Design canvas")
  await sample("Mission Message Sample")
  await until(async()=>await designRaster(page)!==emptyBriefs,"sample brief text painted")
  const populatedBriefs=await designRaster(page)
  await sample("Empty History")
  await until(async()=>await designRaster(page)===emptyBriefs,"empty brief history restored")
  const pausedStats=await open("MENUPAGE_STATS","Stats Design canvas")
  await sample("Scrolling Sample")
  await until(async()=>await designRaster(page)!==pausedStats,"isolated statistics scroll")
  await sample("Paused Sample")
  assert.deepEqual(await readFile(record),before)
  evidence.checks.push({emptyBriefs,populatedBriefs,pausedStats,providerViewJournalUnchanged:true})
  for(const id of ["MENUPAGE_CHOOSE_LOAD_SLOT","MENUPAGE_CHOOSE_DELETE_SLOT","MENUPAGE_CHOOSE_SAVE_SLOT"]){
    const row=id+"/entry/0"
    await page.getByLabel("Search Elements",{exact:true}).fill(row)
    await tree(row).click()
    await page.locator(`canvas[data-standard-screen="${id}"][data-drawn=true]`).waitFor()
    const empty=await designRaster(page)
    await sample("Occupied Slot")
    await until(async()=>await designRaster(page)!==empty,"occupied physical slot name and date")
    await sample("Corrupt Slot")
    await until(async()=>await designRaster(page)===empty,"corrupt slot uses the source fallback")
    assert.deepEqual(await readFile(record),before)
    evidence.checks.push({id,row,empty,corruptFallback:true})
    await page.getByLabel("Search Elements",{exact:true}).fill("")
  }

  await tree("MENUPAGE_DISPLAY_SETTINGS").click()
  await page.getByText("Design preview is unavailable for Display.",{exact:false}).waitFor()
  assert.deepEqual(await readFile(record),before)
  assert.deepEqual(await journal(),parent)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.checks.push({displayPreviewUnavailable:true,journalUnchanged:true})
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
    const [code]=await fixtureClosed
    if(code!==0){evidence.outcome="Failed";evidence.fixtureError=fixtureErrors;process.exitCode=1}
    await writeFile(output,JSON.stringify(evidence,null,2))
  }
}
