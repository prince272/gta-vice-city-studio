import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { button, editorFailure, privateAuthoringLease, stoppedEditor, until } from "./stopped-editor.mjs"

const output = process.argv[2]
const lease=privateAuthoringLease(output,"main-menu-placement")
const evidence = { outcome:"Failed", gameplaySessionsStarted:null, checks:[] }
const { launch, close } = stoppedEditor(evidence)
const tabList = (page, name) => page.getByRole("tablist", {name, exact:true})
const tab = (list, name) => list.getByRole("tab", {name, exact:true})
const active = list => list.getByRole("tab", {selected:true})
let currentPage
const groups = {
  "Interface Browser":["Elements", "Assets"],
  "Open documents":["Main Menu"],
  "Inspector":["Properties", "Actions"],
  "Output Dock":["History", "Build Output", "Diagnostics"],
}

async function layout(page, capture) {
  await page.screenshot({path:path.join(path.dirname(output), capture+".png"), animations:"disabled"})
  const strips = {}
  for (const [name, labels] of Object.entries(groups)) {
    const list = tabList(page, name)
    assert.equal(await list.getAttribute("data-slot"), "tabs-list")
    assert.deepEqual(await list.getByRole("tab").allTextContents(), labels)
    const shape = await active(list).evaluate(trigger => {
      const surface = trigger.closest(".studio-tab")
      const strip = surface.closest(".studio-tab-strip")
      const list = trigger.closest("[role=tablist]")
      const {left, right, top, bottom} = surface.getBoundingClientRect()
      const stripRect = strip.getBoundingClientRect()
      const style = getComputedStyle(surface)
      return {
        radii:[style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius],
        joinsPanel:Math.abs(bottom-stripRect.bottom)<1,
        shoulders:["::before","::after"].map(which=>{
          const shoulder = getComputedStyle(surface, which)
          return {
            curved:shoulder.clipPath.startsWith("path("),
            width:parseFloat(shoulder.width), height:parseFloat(shoulder.height),
            atBottom:shoulder.bottom==="0px", background:shoulder.backgroundColor,
          }
        }),
        tabFits:left-5>=stripRect.left-1 && right+5<=stripRect.right+1,
        aligned:[...list.querySelectorAll("[role=tab]")].every(tab=>{
          const box = tab.closest(".studio-tab").getBoundingClientRect()
          return Math.abs(box.top-top)<1 && Math.abs(box.bottom-bottom)<1
        }),
        selected:style.backgroundColor, panel:getComputedStyle(document.body).backgroundColor,
        track:getComputedStyle(strip).backgroundColor,
        labelDecoration:getComputedStyle(trigger).textDecorationLine,
        triggerAfter:trigger===surface?null:getComputedStyle(trigger,"::after").content,
        bottomBorder:getComputedStyle(trigger).borderBottomWidth,
      }
    })
    assert.deepEqual(shape.radii, ["11px","11px","0px","0px"], name)
    assert.ok(shape.joinsPanel && shape.tabFits && shape.aligned, JSON.stringify({name,...shape}))
    assert.equal(shape.selected, shape.panel, name)
    assert.notEqual(shape.track, shape.panel, name)
    for (const shoulder of shape.shoulders) {
      assert.deepEqual(shoulder, {curved:true,width:5,height:5,atBottom:true,background:shape.selected}, name)
    }
    assert.equal(shape.labelDecoration,"none",name)
    assert.equal(shape.bottomBorder,"0px",name)
    if(shape.triggerAfter!==null)assert.equal(shape.triggerAfter,"none",name)
    strips[name] = shape
  }
  evidence.checks.push({capture, ...await page.evaluate(()=>({width:innerWidth,scale:devicePixelRatio})), strips})
}

async function switchByKeyboard(list, from, to) {
  await tab(list, from).press("ArrowRight")
  const next = tab(list, to)
  await next.and(list.locator(":focus-visible")).waitFor()
  assert.equal(await next.evaluate(node=>getComputedStyle(node).outlineStyle), "solid")
  await next.press("Enter")
  await next.and(active(list)).waitFor()
}

async function checkVerticalScrollbar(page) {
  const area = page.locator('.elements-browser [data-slot="scroll-area"]')
  const viewport = area.locator('[data-slot="scroll-area-viewport"]')
  const bar = area.locator('[data-slot="scroll-area-scrollbar"]')
  const outside = page.locator(".viewport")
  const opacity = () => bar.evaluate(el=>getComputedStyle(el).opacity)
  const hidden = () => until(async ()=>(await opacity())==="0", "idle Elements scrollbar hidden")
  const initial = await viewport.evaluate(el=>({width:el.clientWidth, height:el.clientHeight, top:el.scrollTop, max:el.scrollHeight-el.clientHeight}))
  await outside.hover()
  await hidden()
  const timing = await bar.evaluate(el=>{
    const {transitionDuration,transitionDelay,pointerEvents} = getComputedStyle(el)
    return {transitionDuration,transitionDelay,pointerEvents}
  })
  assert.deepEqual(timing,{transitionDuration:"0.15s",transitionDelay:"0.5s",pointerEvents:"none"})
  await viewport.hover()
  await until(async ()=>(await opacity())==="1", "hovered Elements scrollbar visible")
  const thumb = await bar.locator('[data-slot="scroll-area-thumb"]').boundingBox()
  assert.ok(thumb)
  const hit = await page.evaluate(({x,y,width,height})=>document.elementFromPoint(x+width/2,y+height/2)?.getAttribute("data-slot"),thumb)
  assert.equal(hit,"scroll-area-thumb")
  await page.mouse.move(thumb.x+thumb.width/2,thumb.y+thumb.height/2)
  await page.mouse.down()
  try {
    await page.mouse.move(thumb.x+thumb.width+15,thumb.y+thumb.height/2+35,{steps:5})
    await until(()=>viewport.evaluate((el,top)=>el.scrollTop>top,initial.top), `Elements scrollbar thumb moved viewport (${JSON.stringify({initial,thumb,hit})})`)
    await new Promise(resolve=>setTimeout(resolve,1200))
    assert.equal(await opacity(),"1")
  } finally { await page.mouse.up() }
  await outside.hover()
  await hidden()
  const scrolled = await viewport.evaluate(el=>({width:el.clientWidth, height:el.clientHeight, top:el.scrollTop}))
  assert.ok(scrolled.top>initial.top)
  assert.deepEqual([scrolled.width,scrolled.height],[initial.width,initial.height])
  await viewport.press("Home")
  await until(()=>viewport.evaluate(el=>el.matches(":focus-visible") && el.scrollTop===0), "Elements viewport keyboard focus and scroll")
  assert.equal(await opacity(),"1")
  await button(page,"Play Game").focus()
  await hidden()

  await page.emulateMedia({reducedMotion:"reduce"})
  assert.equal(await bar.evaluate(el=>getComputedStyle(el).transitionDuration),"0s")
  await page.emulateMedia({forcedColors:"active"})
  assert.equal(await opacity(),"1")
  await page.emulateMedia({reducedMotion:"no-preference",forcedColors:"none"})
  await hidden()
  return {timing,hover:true,drag:true,keyboard:true,dimensionsStable:true,forcedColors:true,reducedMotion:true}
}

async function checkHorizontalScrollbar(page) {
  for (const id of ["STATS","NEW_GAME","BRIEFS","SOUND_SETTINGS","DISPLAY_SETTINGS","MAP","NEW_GAME_RELOAD"]) {
    await page.locator(`[data-instance-id="MENUPAGE_${id}"]`).press("Enter")
  }
  const strip = page.locator(".documents")
  const viewport = strip.locator('[data-slot="scroll-area-viewport"]')
  const bar = strip.locator('[data-slot="scroll-area-scrollbar"][data-orientation="horizontal"]')
  const opacity = () => bar.evaluate(el=>getComputedStyle(el).opacity)
  await page.locator(".viewport").hover()
  await button(page,"Play Game").focus()
  await until(async ()=>(await opacity())==="0", "idle screen tab scrollbar hidden")
  await strip.hover()
  await until(async ()=>(await opacity())==="1", "hovered screen tab scrollbar visible")
  const right = await viewport.evaluate(el=>el.scrollLeft)
  assert.ok(right>0)
  await page.mouse.wheel(-100,0)
  await until(()=>viewport.evaluate((el,before)=>el.scrollLeft<before,right), "horizontal screen tab scroll")
  await page.locator(".viewport").hover()
  await until(async ()=>(await opacity())==="0", "screen tab scrollbar hidden after scrolling")
  return {hover:true,horizontalWheel:true,idleHidden:true}
}

async function tabStripPosition(page) {
  return page.locator('.documents [data-slot="scroll-area-viewport"]').evaluate(area=>{
    const tab=area.querySelector('.document-tab[data-active="true"]')
    const list=area.querySelector('[role="tablist"]')
    const items=[...list.querySelectorAll('[role="tab"]')]
    const space=area.getBoundingClientRect(),box=tab.getBoundingClientRect()
    const style=getComputedStyle(list)
    return {
      active:tab.querySelector('[role="tab"]').dataset.screenId,order:items.map(item=>item.dataset.screenId),
      scroll:area.scrollLeft,maximum:area.scrollWidth-area.clientWidth,
      left:box.left-space.left-parseFloat(style.paddingLeft),right:space.right-box.right-parseFloat(style.paddingRight),
      singleRow:items.every(item=>Math.abs(item.closest(".document-tab").getBoundingClientRect().top-box.top)<1),
    }
  })
}

async function rememberTabStrip(page,profile){
  const id="MENUPAGE_SOUND_SETTINGS"
  await page.locator('[data-instance-id="'+id+'"]').press("Enter")
  const selected=await until(async()=>{
    const position=await tabStripPosition(page)
    return position.active===id && position.left>=-1 && position.right>=-1 && position
  },"selected tab, Close and shoulders visible")
  assert.ok(selected.singleRow)
  // Move inside the available space so the selected tab stays fully visible.
  const towardsEnd=Math.min(selected.left,selected.maximum-selected.scroll)
  const towardsStart=Math.min(selected.right,selected.scroll)
  const distance=towardsEnd>=towardsStart?Math.min(32,Math.floor(towardsEnd)):-Math.min(32,Math.floor(towardsStart))
  assert.ok(Math.abs(distance)>1,"no scroll room beside the selected middle tab")
  await page.locator(".documents").hover()
  await page.mouse.wheel(distance,0)
  const file=path.join(profile,"studio-preferences.json")
  return until(async()=>{
    const position=await tabStripPosition(page)
    if(Math.abs(position.scroll-selected.scroll)<=1 || !position.singleRow || position.left < -1 || position.right < -1)return false
    const prefs=JSON.parse(await fs.readFile(file,"utf8"))
    return Object.values(prefs.workspaces).some(workspace=>workspace.active===id &&
      Math.abs(workspace.tabScrollLeft-position.scroll)<1) && position
  },"tab strip offset saved in installation workspace preferences")
}

async function checkDesignWorkspaceScrollbar(page) {
  const area = page.locator('.design-workspace[data-slot="scroll-area"]')
  const viewport = area.locator(':scope > [data-slot="scroll-area-viewport"]')
  const bar = area.locator(':scope > [data-slot="scroll-area-scrollbar"][data-orientation="horizontal"]')
  const toolbar = area.locator(".design-toolbar")
  const metrics=()=>viewport.evaluate(el=>({
    nativePanelScroll:el.parentElement.parentElement.scrollWidth>el.parentElement.parentElement.clientWidth,
    nativeScrollbar:getComputedStyle(el).scrollbarWidth,
    horizontalOverflow:el.scrollWidth>el.clientWidth,
  }))
  const compact={nativePanelScroll:false,nativeScrollbar:"none",horizontalOverflow:false}
  assert.deepEqual(await metrics(),compact)
  await bar.waitFor({state:"detached"})
  const more=button(toolbar,"More")
  await more.press("Enter")
  assert.equal(await button(toolbar,"Preview Size").count(),0)
  const size=page.getByRole("menuitem",{name:"Preview Size",exact:true})
  await size.press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"1280 × 720",exact:true}).waitFor()
  await page.getByRole("menuitemradio").and(page.locator(":focus")).waitFor()
  await page.keyboard.press("Escape")
  await size.and(page.locator(":focus")).waitFor()
  await page.keyboard.press("Escape")
  await more.and(page.locator(":focus")).waitFor()
  await page.locator('[data-instance-id="MENUPAGE_STATS"]').press("Enter")
  await page.getByRole("tab",{name:"Stats",exact:true,selected:true}).waitFor()
  await button(toolbar,"Open Navigation Map").waitFor()
  assert.deepEqual(await metrics(),compact)
  await button(page,"Close Stats").click()
  await more.waitFor()
  assert.deepEqual(await metrics(),compact)
  return {shadcn:true,compactCommands:true,previewSizeReachable:true,overflowRemeasured:true}
}

try {
  assert.equal(process.platform, "win32")
  const profile = path.join(path.dirname(output), "profile")
  const page = currentPage = await launch(profile)
  await lease.connect(page)
  const before=await lease.journal()
  for (const theme of ["Light","Dark"]) {
    await button(page, "Theme").click()
    await page.getByRole("menuitemradio", {name:theme, exact:true}).click()
    await page.waitForFunction(dark=>document.documentElement.classList.contains("dark")===dark, theme==="Dark")
    await layout(page, theme.toLowerCase())
  }

  const browser = tabList(page, "Interface Browser")
  const search = page.getByRole("textbox", {name:"Search Elements"})
  await search.fill("Options")
  await switchByKeyboard(browser, "Elements", "Assets")
  await search.waitFor({state:"hidden"})
  await tab(browser, "Elements").click()
  assert.equal(await search.inputValue(), "Options")
  await search.clear()

  const inspector = tabList(page, "Inspector")
  await switchByKeyboard(inspector, "Properties", "Actions")
  await page.getByRole("tabpanel", {name:"Actions", exact:true}).waitFor()
  await tab(inspector, "Properties").click()
  await page.getByRole("textbox", {name:"Search Properties"}).waitFor()

  const dock = tabList(page, "Output Dock")
  await switchByKeyboard(dock, "History", "Build Output")
  await button(page, "Collapse output dock").waitFor()
  await tab(dock, "Diagnostics").click()
  const diagnostics = page.getByRole("tabpanel", {name:"Diagnostics", exact:true})
  await diagnostics.waitFor()
  await button(page, "Collapse output dock").click()
  await diagnostics.waitFor({state:"hidden"})
  await button(page, "Expand output dock").click()
  await diagnostics.waitFor()

  const documents = tabList(page, "Open documents")
  const options = page.locator('[data-instance-id="MENUPAGE_OPTIONS"]')
  await options.press("Enter")
  const optionsTab = tab(documents, "Options")
  await optionsTab.and(active(documents)).waitFor()
  assert.equal(await optionsTab.getByRole("button").count(), 0)
  await button(documents, "Close Options").click()
  await optionsTab.waitFor({state:"detached"})
  await tab(documents, "Main Menu").and(documents.locator(":focus")).waitFor()
  evidence.checks.push({keyboardActivation:true, browserSearchRetained:true, dockSelectionRetained:true, documentCloseFocus:true})
  await close()

  const narrowProfile = path.join(path.dirname(output), "narrow-profile")
  await fs.mkdir(narrowProfile)
  await fs.writeFile(path.join(narrowProfile,"studio-preferences.json"),
    JSON.stringify({width:780,height:580,theme:"light"}))
  const narrow = currentPage = await launch(narrowProfile)
  await lease.connect(narrow)
  assert.ok(await narrow.evaluate(()=>innerWidth<=800), "Expected the minimum-width Windows window")
  await layout(narrow, "narrow")
  evidence.checks.push({designWorkspaceScrollbar:await checkDesignWorkspaceScrollbar(narrow)})
  evidence.checks.push({verticalScrollbar:await checkVerticalScrollbar(narrow)})
  evidence.checks.push({horizontalScrollbar:await checkHorizontalScrollbar(narrow)})
  const position=await rememberTabStrip(narrow,narrowProfile)
  await close()
  const restored=currentPage=await launch(narrowProfile)
  await lease.connect(restored)
  const reopened=await until(async()=>{
    const current=await tabStripPosition(restored)
    return current.active===position.active && Math.abs(current.scroll-position.scroll)<1 &&
      current.left>=-1 && current.right>=-1 && current.singleRow && current
  },"reopen the selected Screen with its tab strip position")
  assert.deepEqual(reopened.order,position.order)
  evidence.checks.push({requirements:["TAB-05","TAB-06"],position,reopened})
  await close()

  assert.ok((await lease.journal()).equals(before), "The isolated QA journal changed during the Studio tabs check")
  evidence.journalUnchanged = true
  evidence.outcome = "Passed"
} catch (error) {
  evidence.failure = String(error.stack ?? error)
  if (currentPage && !currentPage.isClosed()) {
    evidence.editor = await editorFailure(currentPage)
    await currentPage.screenshot({path:path.join(path.dirname(output), "studio-tabs-failure.png")})
  }
  process.exitCode = 1
  console.error(error)
} finally {
  try { await close() }
  catch(error){evidence.outcome="Failed";evidence.closeError=String(error);process.exitCode=1}
  try { await lease.close() }
  catch(error){evidence.outcome="Failed";evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output, JSON.stringify(evidence,null,2))
}
