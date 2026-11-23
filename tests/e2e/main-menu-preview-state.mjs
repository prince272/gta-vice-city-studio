import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, connect, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2]
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const profile=path.join(path.dirname(output),"preview-state-profile")
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  path.dirname(output),"main-menu-preview-state"],{windowsHide:true})
const complete=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
const owner="MENUPAGE_START_MENU/entry/1"
const stateField="state.selected.text.color"
const stateColour=[8,236,90,255]
let fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})
let page

async function inspectPath(label) {
  const view=button(page,"View Options")
  const trigger=page.getByRole("menuitem",{name:"Preview State",exact:true})
  const parent=page.locator('[data-slot="dropdown-menu-content"][data-open]').filter({has:trigger})
  const parentPopup=page.locator('[data-slot="dropdown-menu-content"]').filter({hasText:"Preview State"})
  const submenu=page.locator('[data-slot="dropdown-menu-sub-content"][data-open]')
  const item=submenu.getByRole("menuitemradio",{name:label,exact:true})
  await view.click()
  await trigger.waitFor({timeout:4000})
  await parent.evaluate(async node=>{await Promise.all(node.getAnimations().map(animation=>animation.finished))})
  const origin=await trigger.boundingBox()
  assert.ok(origin)
  const start={x:origin.x+origin.width/2,y:origin.y+origin.height/2}
  const observed={label,origin,start}
  evidence.checks.push(observed)
  await page.mouse.move(start.x-5,start.y,{steps:6})
  await page.mouse.move(start.x,start.y,{steps:5})
  observed.triggerHit=await trigger.evaluate((node,{x,y})=>node.contains(document.elementFromPoint(x,y)),start)
  assert.equal(observed.triggerHit,true)
  await item.waitFor({timeout:4000})
  const bounds=await item.evaluate(node=>{
    const popup=node.closest('[data-slot="dropdown-menu-sub-content"]')
    return Promise.all([...popup.getAnimations()].map(animation=>animation.finished)).then(()=>({
      menu:popup.getBoundingClientRect().toJSON(),item:node.getBoundingClientRect().toJSON(),
      width:innerWidth,height:innerHeight,dpr:devicePixelRatio,side:popup.dataset.side,
    }))
  })
  const parentBounds=await parent.boundingBox()
  assert.ok(parentBounds)
  Object.assign(observed,bounds,{parent:parentBounds})
  for(const rect of [bounds.menu,{left:parentBounds.x,top:parentBounds.y,
    right:parentBounds.x+parentBounds.width,bottom:parentBounds.y+parentBounds.height}]){
    assert.ok(rect.left>=-1 && rect.right<=bounds.width+1,JSON.stringify(observed))
    assert.ok(rect.top>=-1 && rect.bottom<=bounds.height+1,JSON.stringify(observed))
  }
  const opensRight=bounds.menu.left>=start.x
  const crossingX=opensRight?bounds.menu.left+8:bounds.menu.right-8
  const crossingY=Math.max(bounds.menu.top+8,Math.min(start.y,bounds.menu.bottom-8))
  const end={x:bounds.item.left+bounds.item.width/2,y:bounds.item.top+bounds.item.height/2}
  Object.assign(observed,{crossing:{x:crossingX,y:crossingY},end})
  await page.mouse.move(crossingX,crossingY,{steps:12})
  await page.mouse.move(end.x,end.y,{steps:8})
  observed.hit=await page.evaluate(({x,y})=>{
    const node=document.elementFromPoint(x,y)
    return {role:node?.closest('[role="menuitemradio"]')?.getAttribute("role"),
      text:node?.closest('[role="menuitemradio"]')?.innerText,
      overlay:node?.hasAttribute("data-base-ui-inert")??false}
  },end)
  assert.equal(observed.hit.role,"menuitemradio")
  assert.equal(observed.hit.text,label)
  await page.mouse.down()
  await page.mouse.up()
  await until(async()=>await view.getAttribute("aria-expanded")==="false","pointer activation closed Preview State")
  await parentPopup.waitFor({state:"hidden"})
  await view.click()
  await trigger.press("ArrowRight")
  await until(async()=>await item.getAttribute("aria-checked")==="true","selected preview state "+label)
  await page.keyboard.press("Escape")
  if(await view.getAttribute("aria-expanded")==="true")await page.keyboard.press("Escape")
  await until(async()=>await view.getAttribute("aria-expanded")==="false","Preview State closed")
  await parentPopup.waitFor({state:"hidden"})
  observed.activated=true
  return observed
}

async function designRows() {
  const surface=page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
  return surface.evaluate(async(canvas,colour)=>{
    const {width,height}=canvas
    const snapshot=new OffscreenCanvas(width,height)
    const ctx=snapshot.getContext("2d",{willReadFrequently:true})
    ctx.drawImage(canvas,0,0)
    return Promise.all([170,199,228].map(async(sourceY,index)=>{
      const x=Math.floor(230*width/640),y=Math.floor((sourceY-1)*height/448)
      const w=Math.floor(180*width/640),h=Math.floor(28*height/448)
      const {data}=ctx.getImageData(x,y,w,h)
      let exactColourPixels=0
      for(let at=0;at<data.length;at+=4){
        if(colour.every((channel,i)=>data[at+i]===channel)) exactColourPixels++
      }
      const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",data)).toHex()
      return {owner:`MENUPAGE_START_MENU/entry/${index}`,crop:{x,y,width:w,height:h},hash,exactColourPixels}
    }))
  },stateColour)
}

try {
  const before=await journal()
  const [line]=await Promise.race([once(messages,"line"),complete.then(code=>{
    throw Error("The QA fixture exited early ("+code+"): "+fixtureErrors)
  })])
  const {path:installation,overrides}=JSON.parse(line)
  const leasedJournal=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const seededLease=JSON.parse(await leasedJournal())
  assert.deepEqual(overrides,{[owner]:{[stateField]:stateColour}})
  page=await editor.launch(profile)
  evidence.windowsDisplayScale=await editor.displayScale()
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  // Connect migrates the legacy stock hash to the current project identity.
  const connectedLease=await leasedJournal()
  const connectedRecord=JSON.parse(connectedLease)
  assert.deepEqual(connectedRecord,{...seededLease,base:connectedRecord.base})
  const source=page.locator(`[data-instance-id="${owner}"]`)
  await source.click()
  const native=await inspectPath("Hovered")
  const cdp=await page.context().newCDPSession(page)
  try {
    const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}))
    for(const [deviceScaleFactor,label] of [[1,"Focused"],[1.5,"Pressed"]]){
      await cdp.send("Emulation.setDeviceMetricsOverride",{...viewport,deviceScaleFactor,mobile:false})
      const applied=await page.evaluate(()=>({width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio}))
      evidence.rendererOverrides??=[]
      evidence.rendererOverrides.push({requested:deviceScaleFactor,applied})
      assert.ok(Math.abs(applied.deviceScaleFactor-deviceScaleFactor)<0.001)
      await inspectPath(label)
    }
  } finally {await cdp.send("Emulation.clearDeviceMetricsOverride");await cdp.detach()}
  await inspectPath("Normal")
  evidence.constrainedWindow=await editor.constrainWindow(1.75)
  const {requested,actual,content,before:wide,zoomFactor}=evidence.constrainedWindow
  // Native clients round window edges through physical pixels on scaled displays.
  assert.ok(Math.abs(actual.width-requested.width)<=2 && Math.abs(actual.height-requested.height)<=2)
  assert.ok(actual.width<wide.width && actual.height<wide.height)
  await until(()=>page.evaluate(({width,height,zoom})=>
    Math.abs(innerWidth*zoom-width)<=2 && Math.abs(innerHeight*zoom-height)<=2,
  {...content,zoom:zoomFactor}),"constrained window layout")
  const normal=await designRows()
  assert.equal(normal[1].exactColourPixels,0)
  const constrained=await inspectPath("Selected")
  const unshiftedTop=constrained.origin.y+native.menu.top-native.origin.y
  const collision={unshiftedRight:constrained.origin.x+constrained.origin.width+constrained.menu.width,
    unshiftedBottom:unshiftedTop+native.menu.height,flipped:constrained.side==="left",
    shiftedUp:constrained.menu.top<unshiftedTop-1,
    reducedHeight:constrained.menu.height<native.menu.height-1}
  constrained.collision=collision
  assert.ok(collision.unshiftedRight>constrained.width || collision.unshiftedBottom>constrained.height,
    JSON.stringify(constrained))
  assert.ok(collision.flipped || collision.shiftedUp,JSON.stringify(constrained))
  const selected=await until(async()=>{
    const rows=await designRows()
    return rows[1].exactColourPixels>0 && rows
  },"selected Options row receives its authored colour")
  assert.notEqual(selected[1].hash,normal[1].hash)
  for(const index of [0,2]) assert.deepEqual(selected[index],normal[index])
  const journalSHA256=createHash("sha256").update(connectedLease).digest("hex")
  const comparison={id:"constrained-state-design-and-navigation",owner,stateField,stateColour,
    before:normal,after:selected,journalSHA256}
  evidence.checks.push(comparison)
  assert.deepEqual(await leasedJournal(),connectedLease)
  await source.click({button:"right"})
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).click()
  await page.locator('canvas[aria-label="Options Design canvas"][data-drawn="true"]').waitFor()
  assert.deepEqual(await leasedJournal(),connectedLease)
  assert.deepEqual(await journal(),before)
  comparison.noSampleOrNavigationTransaction=true
  evidence.outcome="Passed"
} catch (error) {
  evidence.failure=String(error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await complete!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
