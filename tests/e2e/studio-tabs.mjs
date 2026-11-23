import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { button, connect, journal, stoppedEditor } from "./stopped-editor.mjs"

const output = process.argv[2]
const evidence = { outcome:"Failed", gameplaySessionsStarted:null, checks:[] }
const { launch, close } = stoppedEditor(evidence)
const tabList = (page, name) => page.getByRole("tablist", {name, exact:true})
const tab = (list, name) => list.getByRole("tab", {name, exact:true})
const active = list => list.getByRole("tab", {selected:true})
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
      }
    })
    assert.deepEqual(shape.radii, ["11px","11px","0px","0px"], name)
    assert.ok(shape.joinsPanel && shape.tabFits && shape.aligned, JSON.stringify({name,...shape}))
    assert.equal(shape.selected, shape.panel, name)
    assert.notEqual(shape.track, shape.panel, name)
    for (const shoulder of shape.shoulders) {
      assert.deepEqual(shoulder, {curved:true,width:5,height:5,atBottom:true,background:shape.selected}, name)
    }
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

try {
  assert.equal(process.platform, "win32")
  const before = await journal()
  const profile = path.join(path.dirname(output), "profile")
  const page = await launch(profile)
  await connect(page, true)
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
  const narrow = await launch(narrowProfile)
  await connect(narrow, true)
  assert.ok(await narrow.evaluate(()=>innerWidth<=800), "Expected the minimum-width Windows window")
  await layout(narrow, "narrow")
  await close()

  assert.deepEqual(await journal(), before)
  evidence.journalUnchanged = true
  evidence.outcome = "Passed"
} catch (error) {
  evidence.failure = String(error)
  process.exitCode = 1
  console.error(error)
} finally {
  try { await close() }
  finally { await fs.writeFile(output, JSON.stringify(evidence,null,2)) }
}
