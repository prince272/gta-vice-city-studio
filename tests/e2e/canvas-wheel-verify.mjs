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
  const viewOptions=()=>button(page,"View Options")
  const guideTrigger=()=>page.getByRole("menuitem",{name:"Grid and Guides",exact:true})
  async function menuIcon(item,glyph){
    await item.waitFor()
    const icon=await item.evaluate((element,glyph)=>{
      const leading=element.querySelector(":scope > svg.lucide-"+glyph)
      if(!leading)return null
      const bounds=leading.getBoundingClientRect(),row=element.getBoundingClientRect()
      const trailing=element.querySelector(":scope > svg.lucide-chevron-right, :scope > [data-slot$='item-indicator'] svg")
      return {size:[bounds.width,bounds.height],left:bounds.left-row.left,center:bounds.top+bounds.height/2-row.top-row.height/2,
        stroke:leading.getAttribute("stroke-width"),decorative:leading.getAttribute("aria-hidden"),pointer:getComputedStyle(leading).pointerEvents,
        color:getComputedStyle(leading).color,rowColor:getComputedStyle(element).color,checked:element.getAttribute("aria-checked"),
        trailing:trailing?trailing.getBoundingClientRect().left-bounds.right:null}
    },glyph)
    assert.ok(icon,"Missing "+glyph+" icon for "+await item.innerText())
    assert.deepEqual(icon.size,[16,16])
    assert.equal(icon.stroke,"2")
    assert.equal(icon.decorative,"true")
    assert.equal(icon.pointer,"none")
    assert.equal(icon.color,icon.rowColor)
    assert.ok(Math.abs(icon.center)<1,JSON.stringify(icon))
    if(icon.trailing!==null)assert.ok(icon.trailing>0,JSON.stringify(icon))
    return icon
  }
  async function viewMenuIcons(theme){
    await viewOptions().click()
    const popup=page.locator('[data-slot="dropdown-menu-content"][data-open]')
    await popup.evaluate(async element=>{await Promise.all(element.getAnimations().map(animation=>animation.finished))})
    const preview=await menuIcon(page.getByRole("menuitem",{name:"Preview State",exact:true}),"eye")
    const guides=await menuIcon(guideTrigger(),"grid-2x2")
    const smart=await menuIcon(page.getByRole("menuitemcheckbox",{name:"Smart Guides",exact:true}),"magnet")
    const interaction=await menuIcon(page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}),"mouse-pointer-2")
    assert.equal(preview.left,guides.left)
    assert.equal(smart.left,guides.left)
    assert.equal(interaction.left,guides.left)
    assert.ok(preview.trailing!==null && guides.trailing!==null)
    assert.equal(smart.trailing!==null,smart.checked==="true")
    assert.equal(interaction.trailing!==null,interaction.checked==="true")
    await guideTrigger().focus()
    await guideTrigger().press("ArrowRight")
    const submenu=page.locator('[data-slot="dropdown-menu-sub-content"][data-open]')
    await submenu.evaluate(async element=>{await Promise.all(element.getAnimations().map(animation=>animation.finished))})
    const horizontal=await menuIcon(submenu.getByRole("menuitem",{name:"Add Horizontal Guide",exact:true}),"separator-horizontal")
    const vertical=await menuIcon(submenu.getByRole("menuitem",{name:"Add Vertical Guide",exact:true}),"separator-vertical")
    assert.equal(horizontal.left,vertical.left)
    const screenshot=path.join(dir,"view-options-"+theme.toLowerCase()+".png")
    await page.screenshot({path:screenshot})
    observations.checks.push({id:"view-menu-icons",theme,preview,guides,smart,interaction,horizontal,vertical,screenshot})
    await page.keyboard.press("Escape")
    if(await viewOptions().getAttribute("aria-expanded")==="true")await page.keyboard.press("Escape")
    await until(async()=>await viewOptions().getAttribute("aria-expanded")==="false","View Options closed")
  }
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
  await viewMenuIcons("Dark")
  await controls("Light")
  await viewMenuIcons("Light")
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
  const guide=()=>page.getByRole("slider",{name:"Vertical guide",exact:true})
  async function guideMenu(){
    await viewOptions().click()
    await guideTrigger().focus()
    await guideTrigger().press("ArrowRight")
  }
  await guideMenu()
  await page.getByRole("menuitem",{name:"Add Vertical Guide",exact:true}).click()
  const first=Number(await guide().getAttribute("aria-valuenow"))
  const cursorStyle=locator=>locator.evaluate(element=>getComputedStyle(element).cursor)
  await guide().hover()
  assert.equal(await cursorStyle(guide()),"col-resize")
  await guide().evaluate(element=>element.addEventListener("pointerdown",event=>{
    element.dataset.observedPointer=String(event.pointerId)
  },{once:true}))
  const guideCapturesPointer=()=>guide().evaluate(element=>element.hasPointerCapture(Number(element.dataset.observedPointer)))
  await page.mouse.down()
  try{
    assert.equal(await guideCapturesPointer(),true,"A guide drag owns its resize cursor through pointer capture")
    await page.keyboard.press("Escape")
    await until(async()=>!await guideCapturesPointer(),"Escape releases the guide cursor before mouse-up")
  }finally{await page.mouse.up()}
  assert.equal(Number(await guide().getAttribute("aria-valuenow")),first)
  await guide().press("Shift+ArrowRight")
  await until(async()=>Number(await guide().getAttribute("aria-valuenow"))===first+10,"move the guide ten logical pixels")
  await guide().press("Enter")
  await guide().press("Delete")
  assert.equal(await guide().getAttribute("aria-readonly"),"true")
  await guideMenu()
  const toggle=label=>page.getByRole("menuitemcheckbox",{name:label,exact:true})
  if(await toggle("Snap to Guides").getAttribute("aria-checked")!=="true"){
    await toggle("Snap to Guides").click()
    await guideMenu()
  }
  await toggle("Show Drawing Guides").click()
  await guide().waitFor({state:"detached"})
  await guideMenu()
  assert.equal(await toggle("Snap to Guides").getAttribute("aria-checked"),"true")
  await toggle("Show Drawing Guides").click()
  const pan=()=>page.getByRole("region",{name:"Pan Design canvas"})
  const camera=async()=>canvas().evaluate(el=>({x:Number(el.dataset.panX),y:Number(el.dataset.panY)}))
  await button(page,"Pan").click()
  await pan().waitFor()
  assert.equal(await cursorStyle(pan()),"grab")
  const origin=await camera()
  async function dragPan(dx,dy,cancel){
    const rect=await pan().boundingBox()
    const x=Math.round(rect.x+rect.width/2),y=Math.round(rect.y+rect.height/2)
    await page.mouse.move(x,y)
    await page.mouse.down()
    try{
      await until(async()=>await cursorStyle(pan())==="grabbing","Held pan uses the closed hand")
      await page.mouse.move(x+dx,y+dy,{steps:3})
      await until(async()=>{const p=await camera();return Math.abs(p.x-origin.x-dx)<0.01 && Math.abs(p.y-origin.y-dy)<0.01},"live pan")
      if(cancel){
        await page.keyboard.press("Escape")
        await until(async()=>await cursorStyle(pan())==="grab","Escape restores the open hand before mouse-up")
      }
    }finally{await page.mouse.up()}
    await until(async()=>await cursorStyle(pan())==="grab","Pan completion restores the open hand")
  }
  await dragPan(19,24,true)
  await until(async()=>{const p=await camera();return p.x===origin.x && p.y===origin.y},"cancel pan")
  await dragPan(27,-13,false)
  await editor.close()
  await launch(false)
  await pan().waitFor()
  const saved=await camera()
  assert.ok(Math.abs(saved.x-origin.x-27)<0.01 && Math.abs(saved.y-origin.y+13)<0.01)
  await button(page,"Selection").click()
  assert.equal(await guide().getAttribute("aria-valuenow"),String(first+10))
  assert.equal(await guide().getAttribute("aria-readonly"),"true")
  await guide().press("Enter")
  await guide().press("Delete")
  await guide().waitFor({state:"detached"})
  observations.checks.push({id:"document-pan-and-drawing-guides",origin,saved,guideAt:first+10})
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
