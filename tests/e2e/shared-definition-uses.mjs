import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, designRaster, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = path.resolve(process.argv[2])
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence)
const lease = privateAuthoringLease(output, "main-menu-placement")
const screens = ["MENUPAGE_START_MENU", "MENUPAGE_PAUSE_MENU"]
const headings = screens.map(screen => screen + "/heading")
const titles = ["Main Menu", "Pause Menu"]
const alias = "Chapter heading", definition = "Chapter typography"
let page, design
const row = id => page.locator('[data-instance-id="' + id + '"]')
const tab = id => page.locator('[role=tab][data-screen-id="' + id + '"]')
const search = () => page.getByLabel("Search Elements", {exact:true})
const panel = () => page.getByRole("region", {name:"Selected properties"})
const shared = () => page.getByRole("region", {name:"Shared Design Properties"})
const propSearch = () => panel().getByLabel("Search Properties")

async function open() {
  page = await editor.launch(path.join(path.dirname(output), "uses-profile"))
  await lease.connect(page)
}
async function select(index, query) {
  await search().fill(headings[index])
  await row(headings[index]).press("Enter")
  await until(async () => await tab(screens[index]).getAttribute("aria-selected") === "true", "Open " + titles[index])
  await propSearch().fill(query)
}
async function write(command, owner, perform, delta = 1) {
  const before = await lease.store()
  evidence.step = {command, owner, revision:before.revision}
  await perform()
  const after = await until(async () => {
    const value = await lease.store()
    assert.ok(value.revision <= before.revision + 1)
    return value.revision === before.revision + 1 && value
  }, command)
  assert.equal(after.cursor, before.cursor + delta)
  const entry = after.history[Math.min(after.cursor, before.cursor)]
  assert.equal(entry.command, command)
  if (owner) assert.equal(entry.element, owner)
  assert.deepEqual(after.project, before.project)
  assert.deepEqual(after.originals, before.originals)
  evidence.checks.push({command, owner:entry.element, revision:after.revision, delta})
  return after
}
async function manage() {
  await row(headings[0]).press("Shift+F10")
  await page.getByRole("menuitem", {name:"Manage Shared Designs", exact:true}).press("Enter")
}
async function choose(label) {
  const picker = page.getByRole("combobox", {name:label, exact:true})
  if (await picker.inputValue() === definition) await picker.press("ArrowDown")
  else await picker.fill(definition)
  await page.getByRole("option", {name:definition, exact:true}).click()
}
async function leave() {
  await button(page, "Editing Scope").click()
  await page.getByRole("menuitemradio", {name:"This Screen", exact:true}).press("Enter")
}
async function deletionGuard(referenced) {
  await select(0, "Shared Design")
  const bytes = await lease.journal()
  await manage()
  await choose("Manage Shared Designs")
  assert.equal(await button(page, "Delete Shared Design").isDisabled(), referenced)
  await button(page, "Return to Properties").press("Enter")
  assert.deepEqual(await lease.journal(), bytes)
}
async function detach(index, expectedLinks) {
  await select(index, "Shared Design")
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  const paint = await designRaster(page)
  const saved = await lease.store()
  const after = await write("shared-detach", headings[index], () => button(panel(), "Detach Shared Design").press("Enter"))
  assert.deepEqual(after.sharedDesigns, saved.sharedDesigns)
  assert.deepEqual(after.editor, saved.editor)
  const fields = after.overrides[headings[index]]
  assert.equal(fields["core.shared"], undefined)
  assert.equal(fields["text.size"], 32.5)
  assert.deepEqual(after.overrides[headings[1-index]], saved.overrides[headings[1-index]])
  await until(async () => await designRaster(page) === paint, "Detach retained glyphs")
  const undone = await write("shared-detach", headings[index], () => button(page, "Undo").click(), -1)
  assert.deepEqual(undone.overrides, saved.overrides)
  const redone = await write("shared-detach", headings[index], () => button(page, "Redo").click())
  assert.deepEqual(redone.overrides, after.overrides)
  const bytes = await lease.journal()
  await editor.close()
  await open()
  await select(index, "Font Size")
  assert.equal(await panel().getByLabel("Font Size", {exact:true}).inputValue(), "32.5")
  await until(async () => await designRaster(page) === paint, "Reopened detached appearance")
  assert.deepEqual(await lease.journal(), bytes)
  assert.deepEqual(headings.filter(id => redone.overrides[id]?.["core.shared"] === design), expectedLinks)
  evidence.checks.push({id:"property-observations", owner:headings[index], field:"core.shared", state:"normal", scope:"instance",
    paint, materializedSize:fields["text.size"], remaining:expectedLinks,
    verified:["explicit compatible link","cross-screen Find Uses","guarded deletion","single detach transaction",
      "materialized inherited font size","preserved Design raster","Undo","Redo","reconnect"]})
}
try {
  await open()
  for (const [index, owner] of headings.entries()) {
    await select(index, "Name")
    const name = panel().getByRole("textbox", {name:"Instance Name", exact:true})
    await name.fill(alias)
    await write("rename", owner, () => name.press("Enter"))
  }
  await select(0, "Shared Design")
  await manage()
  await page.getByLabel("New Design Name", {exact:true}).fill(definition)
  const created = await write("shared-create", undefined, () => button(page, "Create Shared Design").press("Enter"))
  design = created.history[created.cursor-1].element
  await button(page, "Return to Properties").press("Enter")
  for (const [index, owner] of headings.entries()) {
    await select(index, "Shared Design")
    await choose("Shared Design")
    const result = await write("shared-apply", owner, () => button(panel(), "Apply Shared Design").press("Enter"))
    assert.equal(result.overrides[owner]["core.shared"], design)
  }
  await deletionGuard(true)
  await select(0, "Shared Design")
  await button(panel(), "Edit Shared").click()
  await shared().getByLabel("Search Properties").fill("Font Size")
  const size = shared().getByLabel("Font Size", {exact:true})
  await size.fill("32.5")
  await write("shared-set", design, () => size.press("Enter"))
  await leave()
  await search().fill("")
  if (await row(screens[1]).getAttribute("aria-expanded") === "true") await row(screens[1]).locator(".disclosure").click()
  await button(page, "Close Pause Menu").press("Enter")
  await select(0, "Shared Design")
  assert.equal(await tab(screens[1]).count(), 0)
  assert.equal(await row(headings[1]).count(), 0)
  const bytes = await lease.journal()
  await button(panel(), "Edit Shared").press("Enter")
  await shared().getByLabel("Search Properties").fill("Find Uses")
  await button(shared(), "Find Uses").press("Enter")
  const list = shared().getByRole("list", {name:"Shared Design Uses"})
  const labels = await list.getByRole("button").allTextContents()
  evidence.step = "Distinguish the two identically named headings in Find Uses"
  evidence.uses = {labels, filtered:headings[1], mounted:await row(headings[1]).count(), open:await tab(screens[1]).count()}
  assert.equal(labels.length, 2)
  for (const title of titles) {
    assert.ok(labels.some(text => text.includes(title) && text.includes(alias)), "Identify " + title + " and its heading in the visible result")
  }
  const pauseUse = list.getByRole("button", {name:/Pause Menu/})
  await pauseUse.press("Enter")
  await until(async () => await tab(screens[1]).getAttribute("aria-selected") === "true", "Open the filtered use")
  assert.equal(await page.locator('.design-selection[data-owner="' + headings[1] + '"]').count(), 1)
  await leave()
  assert.equal(await tab(screens[0]).getAttribute("aria-selected"), "true")
  assert.equal(await row(headings[0]).getAttribute("aria-selected"), "true")
  assert.deepEqual(await lease.journal(), bytes)
  await detach(1, [headings[0]])
  await deletionGuard(true)
  await detach(0, [])
  await deletionGuard(false)
  await manage()
  await choose("Manage Shared Designs")
  await button(page, "Edit Shared").press("Enter")
  await shared().getByLabel("Search Properties").fill("Find Uses")
  await button(shared(), "Find Uses").press("Enter")
  await shared().getByText("No captions use this design.", {exact:true}).waitFor()
  evidence.outcome = "Passed"
  delete evidence.step
} catch (error) {
  evidence.failure = String(error.stack ?? error)
  if (page && !page.isClosed()) evidence.editor = await editorFailure(page)
  process.exitCode = 1
} finally {
  try { await editor.close(); await lease.close() } catch (error) {
    evidence.outcome = "Failed"
    evidence.cleanupError = String(error)
    process.exitCode = 1
  }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
