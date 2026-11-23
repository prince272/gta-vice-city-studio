import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {spawn} from "node:child_process"
import {once} from "node:events"
import {createInterface} from "node:readline"
import {button, connect, editorFailure, expectedNumber, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=path.resolve(process.argv[2]), dir=path.dirname(output)
const observations={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(observations)
const lease=spawn("python",["tests/e2e/caption-fallback-fixture.py",dir,"game-language"],{windowsHide:true})
const closed=once(lease,"close")
const lines=createInterface({input:lease.stdout})
lease.stderr.pipe(process.stderr)
let page
const profile=path.join(dir,"profile")
try {
  const parent=await journal()
  const [line]=await Promise.race([once(lines,"line"),closed.then(()=>{throw Error("QA lease closed before setup")})])
  const {path:installation}=JSON.parse(line)
  const record=path.join(installation,".vice-city-studio","installation.json")
  const before=await fs.readFile(record)
  async function launch(first) {
    page=await editor.launch(profile)
    if(first)await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
  }
  await launch(true)
  const canvas=()=>page.getByRole("img",{name:"Main Menu Design canvas"}).or(page.locator("canvas.design-surface[aria-label='Main Menu Design canvas']"))
  const elements=()=>page.getByLabel("Search Elements",{exact:true})
  const properties=()=>page.getByLabel("Search Properties",{exact:true})
  const close=()=>button(page,"Close Main Menu")
  const zoom=async()=>Number(await canvas().getAttribute("data-zoom"))
  const border=locator=>locator.evaluate(el=>{
    const css=getComputedStyle(el)
    return {color:css.borderTopColor,width:css.borderTopWidth,ring:css.boxShadow}
  })
  async function controls(theme) {
    const themeButton=button(page,"Theme")
    await themeButton.click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    await elements().fill("Options")
    await properties().fill("Content")
    await page.mouse.move(60,120)
    const elementClear=button(page,"Clear element search")
    const propertyClear=button(page,"Clear property search")
    const styles=await Promise.all([close(),elementClear,propertyClear].map(border))
    assert.ok(styles.every(style=>style.width==="0px" || style.color==="rgba(0, 0, 0, 0)"),JSON.stringify(styles))
    await properties().press("Tab")
    await propertyClear.evaluate(el=>{if (el!==document.activeElement) throw Error("Focus did not reach the clear button")})
    const focused=await border(propertyClear)
    assert.notEqual(focused.ring,"none")
    observations.checks.push({id:"nested-ghost-controls",theme,styles,focused})
    await page.screenshot({path:path.join(dir,theme.toLowerCase()+".png")})
    await propertyClear.click()
    assert.equal(await properties().inputValue(),"")
    await elementClear.click()
    assert.equal(await elements().inputValue(),"")
  }
  await controls("Dark")
  await controls("Light")
  const initial=await zoom()
  const frame=await page.locator(".viewport").boundingBox()
  const cursor={x:frame.x+frame.width*0.68,y:frame.y+frame.height*0.42}
  const underlying=async()=>{
    const r=await canvas().boundingBox()
    return {x:(cursor.x-r.x)/r.width,y:(cursor.y-r.y)/r.height}
  }
  const startAnchor=await underlying()
  const dpr=await page.evaluate(()=>window.devicePixelRatio)
  await page.mouse.move(cursor.x,cursor.y)
  await page.mouse.wheel(0,-120)
  assert.equal(await zoom(),initial)
  await page.keyboard.down("Control")
  await page.mouse.wheel(0,-120)
  await page.keyboard.up("Control")
  const magnified=await until(async()=>{const v=await zoom();return v>initial&&v},"wheel zoom in")
  const nextAnchor=await underlying()
  assert.ok(Math.abs(startAnchor.x-nextAnchor.x)<0.002 && Math.abs(startAnchor.y-nextAnchor.y)<0.002)
  assert.equal(await page.evaluate(()=>window.devicePixelRatio),dpr)
  await page.getByText(expectedNumber(magnified*100)+"%",{exact:true}).waitFor()
  await page.keyboard.down("Control")
  await page.mouse.wheel(0,120)
  await page.keyboard.up("Control")
  await until(async()=>Math.abs(await zoom()-initial)<0.00001,"wheel zoom out")
  await page.keyboard.down("Control")
  await page.mouse.wheel(0,-20000)
  await page.keyboard.up("Control")
  await until(async()=>await zoom()===8,"upper zoom bound")
  await page.keyboard.down("Control")
  await page.mouse.wheel(0,20000)
  await page.keyboard.up("Control")
  await until(async()=>await zoom()===0.125,"lower zoom bound")
  await editor.close()
  await launch(false)
  assert.equal(await zoom(),0.125)
  await button(page,"Fit").click()
  await until(async()=>Math.abs(await zoom()-initial)<0.001,"Fit zoom")
  assert.equal(await canvas().getAttribute("data-pan-x"),"0")
  assert.equal(await canvas().getAttribute("data-pan-y"),"0")
  await canvas().press("Control+Equal")
  const keyboardZoom=await until(async()=>{const value=await zoom();return value>initial&&value},"keyboard zoom in")
  await canvas().press("Control+Minus")
  await until(async()=>await zoom()<keyboardZoom,"keyboard zoom out")
  await close().click()
  await canvas().waitFor({state:"detached"})
  observations.checks.push({id:"design-canvas-zoom",initial,magnified,startAnchor,nextAnchor})
  assert.deepEqual(await fs.readFile(record),before)
  await editor.close()
  assert.deepEqual(await journal(),parent)
  observations.outcome="Passed"
} catch(error) {
  observations.failure=String(error)
  observations.diagnostics=await editorFailure(page).catch(()=>null)
  if(page && !page.isClosed())await page.screenshot({path:path.join(dir,"canvas-zoom-failure.png")}).catch(()=>{})
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    lease.stdin.end()
    assert.equal((await closed)[0],0)
    await fs.writeFile(output,JSON.stringify(observations,null,2))
  }
}
