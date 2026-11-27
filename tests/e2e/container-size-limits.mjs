import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, elementOption, chooseZoom, designRaster, editorFailure, expectedNumber, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = process.argv[2]
const profile = path.join(path.dirname(output), "container-bounds-profile")
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence), lease = privateAuthoringLease(output, "main-menu-container-surface")
const screen = "MENUPAGE_START_MENU", designName = "Container Size Limits"
const width = "layout.width", height = "layout.height", lock = "layout.aspectLock"
const limits = [
  {key:"layout.minWidth", label:"Min Width", typed:0, value:0},
  {key:"layout.minHeight", label:"Min Height", typed:52.496, value:52.5},
  {key:"layout.maxWidth", label:"Max Width", typed:344.456, value:344.46},
  {key:"layout.maxHeight", label:"Max Height", typed:101.746, value:101.75},
]
let page
const tree = id => page.locator('[data-instance-id="' + id + '"]')
const canvas = () => page.locator("canvas.design-surface[data-drawn=true]")
const props = () => page.getByRole("region", {name:"Selected properties"})
const search = label => props().getByLabel("Search Properties").fill(label)
const input = label => page.getByLabel(label, {exact:true})
const raster = () => designRaster(page)
const same = (hash, label) => until(async () => await raster() === hash, label)

async function launch() {
  page = await editor.launch(profile)
  await lease.connect(page)
  await canvas().waitFor()
  if (await tree(screen).getAttribute("aria-expanded") === "false") await tree(screen).locator(".disclosure").click()
}

async function change(label, command, perform, step = 1) {
  evidence.step = label
  const before = await lease.store()
  await perform()
  const after = await until(async () => {
    const record = await lease.store()
    assert.ok(record.revision <= before.revision + 1, "One revision for " + label)
    return record.revision === before.revision + 1 && record
  }, label)
  assert.equal(after.cursor, before.cursor + step)
  const event = after.history[Math.min(before.cursor, after.cursor)]
  assert.equal(event.command, command)
  assert.deepEqual(after.project ?? {}, before.project ?? {})
  await until(async () => await canvas().getAttribute("data-design-revision") === String(after.revision), "Paint " + label)
  evidence.checks.push({action:label, command, owner:event.element, revision:after.revision})
  return after
}

async function add(name) {
  await tree(screen).click()
  await button(page, "Add Element").click()
  const record = await change("Insert " + name, "insert", () => elementOption(page,name).click())
  const id = record.history[record.cursor - 1].element
  assert.equal(record.overrides[id]["core.instance"].parent, screen)
  assert.equal(record.overrides[id]["core.instance"].preset, "container")
  await tree(id).click()
  return id
}

async function enter(label, value) {
  const field = input(label)
  await field.fill(String(value))
  await field.press("Enter")
}

async function readValue(label, value) {
  await until(async () => await input(label).inputValue() === expectedNumber(value), label + " = " + value)
}

async function unset(label) {
  const field = input(label)
  assert.equal(await field.inputValue(), "")
  assert.equal(await field.getAttribute("placeholder"), "Unset")
}

async function scopeReset(label, target) {
  await button(page, "Reset " + label).click()
  await page.getByRole("menuitem", {name:"Reset to " + target, exact:true}).click()
}

async function leave() {
  await button(page, "Editing Scope").click()
  await page.getByRole("menuitemradio", {name:"This Screen", exact:true}).click()
}

async function openBounds() {
  for (const [group, label] of [["Minimum Size", "Min Width"], ["Maximum Size", "Max Width"]]) {
    if (!await input(label).isVisible()) await button(page, group).click()
  }
}

async function reject(label, text) {
  evidence.step = "Reject " + label + " " + text
  const record = await lease.journal(), paint = await raster()
  const field = input(label)
  await field.fill(String(text))
  assert.equal(await field.getAttribute("aria-invalid"), "true")
  await field.press("Enter")
  await field.press("Escape")
  assert.deepEqual(await lease.journal(), record)
  await same(paint, "Rejected " + label + " retained committed pixels")
  evidence.checks.push({action:evidence.step})
}

async function createLinkedContainers() {
  const first = await add("Container")
  await search("Location")
  await change("Place first Container at the documented probe origin", "set", () => enter("X", 160))
  await change("Place first Container at the documented probe origin Y", "set", () => enter("Y", 180))
  await tree(first).click({button:"right"})
  await page.getByRole("menuitem", {name:"Manage Shared Designs", exact:true}).click()
  await input("New Design Name").fill(designName)
  const created = await change("Create Container limits definition", "shared-create", () => button(page, "Create Shared Design").click())
  const design = created.history[created.cursor - 1].element
  await button(page, "Return to Properties").click()
  await page.getByRole("combobox", {name:"Shared Design", exact:true}).fill(designName)
  await page.getByRole("option", {name:designName, exact:true}).click()
  await change("Link first Container", "shared-apply", () => button(page, "Apply Shared Design").click())
  const second = await add("Add linked " + designName)
  await search("Location")
  await change("Place sibling below the test Container", "set", () => enter("Y", 310))
  await search("")
  return {first, second, design}
}

async function sharedLimits({first, second, design}) {
  await button(page, "Edit Shared").click()
  await openBounds()
  const initial = await lease.store(), original = await raster()
  for (const {key, label, typed, value} of limits) {
    assert.equal(initial.sharedDesigns[design].fields[key], undefined)
    await unset(label)
    const state = await change("Set shared " + label, "shared-set", () => enter(label, typed))
    assert.equal(state.sharedDesigns[design].fields[key], value)
    assert.deepEqual(state.overrides, initial.overrides)
    for (const owner of [first, second]) assert.equal(state.overrides[owner][key], undefined)
    await readValue(label, value)
    await same(original, "Setting a size limit retained current dimensions")
  }
  await reject("Min Width", 345)
  await reject("Max Height", 52)
  await reject("Min Height", -1)
  await leave()
  for (const id of [first, second]) {
    await tree(id).click()
    for (const {label, value} of limits) {
      await search(label)
      await readValue(label, value)
    }
  }
}

async function scopedLimits({first, second, design}) {
  const {key, label} = limits[0]
  await tree(second).click()
  await search(label)
  const local = await change("Override the second Container's minimum width", "set", () => enter(label, 241.25))
  assert.equal(local.overrides[second][key], 241.25)
  assert.equal(local.overrides[first][key], undefined)
  await change("Pin the second Container to its Unset creation minimum", "reset", () => scopeReset(label, "Creation Defaults"))
  await unset(label)
  await change("Restore explicit shared zero", "reset", () => scopeReset(label, "Shared"))
  await readValue(label, 0)
  await change("Create distinct minima for the two Containers", "set", () => enter(label, 241.25))
  await tree(first).click({modifiers:["Control"]})
  await search(label)
  assert.equal(await input(label).getAttribute("placeholder"), "Mixed")
  const before = await lease.store()
  const multiple = await change("Set both minimum widths together", "set", () => enter(label, 230.126))
  const expected = structuredClone(before.overrides)
  for (const owner of [first, second]) expected[owner][key] = 230.13
  assert.deepEqual(multiple.overrides, expected)
  assert.equal(multiple.sharedDesigns[design].fields[key], 0)
  const returned = await change("Reset both minimum widths to Shared", "reset", () => scopeReset(label, "Shared"))
  for (const owner of [first, second]) assert.equal(returned.overrides[owner][key], undefined)
  await readValue(label, 0)
  const undone = await change("Undo both scoped resets", "reset", () => button(page, "Undo").click(), -1)
  assert.deepEqual(undone.overrides, multiple.overrides)
  const redone = await change("Redo both scoped resets", "reset", () => button(page, "Redo").click())
  assert.deepEqual(redone.overrides, returned.overrides)
}

async function lockedResize({first, second}) {
  await tree(first).click()
  await search("Lock Aspect Ratio")
  const before = await lease.store()
  const locked = await change("Lock the first Container aspect", "set", () => page.getByRole("switch", {name:"Lock Aspect Ratio", exact:true}).press("Space"))
  assert.equal(locked.editor[first][lock], 1)
  assert.deepEqual(locked.overrides, before.overrides)
  assert.equal(locked.runtimeRevision, before.runtimeRevision)
  await search("Width")
  const resized = await change("Resize width with locked proportions", "set", () => enter("Width", 336))
  assert.equal(resized.overrides[first][width], 336)
  assert.equal(resized.overrides[first][height], 92.4)
  assert.deepEqual(resized.overrides[second], before.overrides[second])
  await search("Height")
  await reject("Height", 100) // Width would exceed 344.46 although 100 fits the height maximum.
  const secondAxis = await change("Resize height with locked proportions", "set", () => enter("Height", 90.2))
  assert.equal(secondAxis.overrides[first][height], 90.2)
  assert.equal(secondAxis.overrides[first][width], 328)
  await change("Undo height and restore its paired width", "set", () => button(page, "Undo").click(), -1)
  const restored = await change("Undo width and restore creation size", "set", () => button(page, "Undo").click(), -1)
  assert.deepEqual(restored.overrides, before.overrides)
  await search("Lock Aspect Ratio")
  const unlocked = await change("Reset the editor's aspect lock", "reset", () => button(page, "Reset Lock Aspect Ratio to Creation Defaults").click())
  assert.equal(unlocked.editor?.[first]?.[lock], undefined)
}

// Convert the measured selection dimensions back to menu units at the current preview and zoom.
async function selectionSize(owner) {
  return page.locator('.design-selection[data-owner="' + owner + '"]').evaluate(node => {
    const canvas = document.querySelector("canvas.design-surface")
    const scale = Number(canvas.dataset.zoom) * canvas.height
    return {width:parseFloat(node.style.width) * 480 / scale, height:parseFloat(node.style.height) * 448 / scale}
  })
}


const probeFill = [29, 201, 107, 255]
const testBounds = {
  maximum:{width:344.46, height:101.75},
  minimum:{width:240.25, height:52.5},
}
// Sample just inside and outside two perpendicular edges at the specified logical allocation.
async function edgePixels(size) {
  return canvas().evaluate((node, {width, height}) => {
    const x = 160, y = 180
    const points = [[x + width - 3, y + height / 2], [x + width + 3, y + height / 2],
      [x + width / 2, y + height - 3], [x + width / 2, y + height + 3]]
    const ctx = node.getContext("2d")
    return points.map(([px, py]) => Array.from(ctx.getImageData(
      Math.floor(node.width / 2 + (px - 320) * node.height / 480), Math.floor(py * node.height / 448), 1, 1).data))
  }, size)
}

async function paintProbeSurface() {
  await search("Fill Style")
  await change("Enable the optional solid Container surface", "set", async () => {
    await input("Fill Style").press("Enter")
    await page.getByRole("option", {name:"Solid", exact:true}).click()
  })
  await search("Fill Colour")
  await button(props(), "Fill Colour").click()
  const hex = page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox", {name:"Hex", exact:true})
  await change("Distinguish the first Container from the stock raster", "set", async () => {
    await hex.fill(probeFill.map(c => c.toString(16).padStart(2, "0")).join(""))
    await hex.press("Enter")
  })
  if (await hex.isVisible()) await hex.press("Escape")
}

async function dragClamp(owner, delta, expected, stock, commit) {
  const original = await raster(), bytes = await lease.journal()
  const handle = page.locator('.design-selection[data-owner="' + owner + '"] [data-resize-handle="1,1"]')
  const rect = await handle.boundingBox()
  assert.ok(rect)
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + delta, y + delta, {steps:8})
  const measured = await until(async () => {
    const size = await selectionSize(owner)
    return Math.abs(size.width - expected.width) < 0.01 && Math.abs(size.height - expected.height) < 0.01 && size
  }, "Dragged bounds reach both limits")
  const preview = await until(async () => { const hash = await raster(); return hash !== original && hash }, "Actual Container resize preview")
  const pixels = await edgePixels(expected)
  assert.deepEqual(pixels, [probeFill, stock[1], probeFill, stock[3]], "Dragged right/bottom edges cover exactly their interiors")
  assert.deepEqual(await lease.journal(), bytes)
  if (commit) {
    const state = await change("Release at both minimum dimensions", "resize", () => page.mouse.up())
    assert.equal(state.overrides[owner][width], expected.width)
    assert.equal(state.overrides[owner][height], expected.height)
    await same(preview, "Released size matches dragged raster")
  } else {
    await page.keyboard.press("Escape")
    await page.mouse.up()
    await same(original, "Cancel discarded the constrained resize")
    assert.deepEqual(await lease.journal(), bytes)
  }
  evidence.checks.push({action:commit ? "Committed minimum handle clamp" : "Cancelled maximum handle clamp", owner, expected, measured, pixels})
}

async function recoverLimits({first, second, design}, stock) {
  await tree(first).click()
  const creation = (await lease.store()).overrides[first]["core.instance"].creation
  assert.equal(creation["layout.x"], 0)
  assert.equal(creation["layout.y"], 0)
  assert.equal((await lease.store()).overrides[first]["layout.x"], 160)
  assert.equal((await lease.store()).overrides[first]["layout.y"], 180)
  await paintProbeSurface()
  await search("Min Width")
  await change("Set a positive local minimum for the handle drag", "set", () => enter("Min Width", 240.25))
  await search("Width")
  for (const value of [239, 345]) await reject("Width", value)
  await search("Height")
  for (const value of [52, 102]) await reject("Height", value)
  await chooseZoom(page, 75)
  const sibling = (await lease.store()).overrides[second]
  await dragClamp(first, 160, testBounds.maximum, stock.maximum, false)
  await dragClamp(first, -160, testBounds.minimum, stock.minimum, true)
  const saved = await lease.journal(), expectedPaint = await raster()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(), saved)
  await same(expectedPaint, "Committed size survived reconnect")
  const state = await lease.store()
  assert.deepEqual(state.overrides[second], sibling)
  await tree(first).click()
  for (const {label, value} of limits) {
    await search(label)
    await readValue(label, label === "Min Width" ? 240.25 : value)
  }
  await search("Min Width")
  await change("Restore the first Container's shared minimum", "reset", () => scopeReset("Min Width", "Shared"))
  await search("")
  await button(page, "Edit Shared").click()
  await openBounds()
  for (const {key, label, value} of limits) {
    const reset = await change("Reset definition " + label, "shared-reset", () => button(page, "Reset " + label + " to Creation Defaults").click())
    assert.equal(reset.sharedDesigns[design].fields[key], undefined)
    await unset(label)
    const undo = await change("Undo definition " + label + " Reset", "shared-reset", () => button(page, "Undo").click(), -1)
    assert.equal(undo.sharedDesigns[design].fields[key], value)
    const redo = await change("Redo definition " + label + " Reset", "shared-reset", () => button(page, "Redo").click())
    assert.equal(redo.sharedDesigns[design].fields[key], undefined)
    assert.deepEqual(redo.overrides, reset.overrides)
    await same(expectedPaint, "Definition Reset preserved Container extents")
  }
  await leave()
  for (const owner of [first, second]) {
    await tree(owner).click()
    for (const {label} of limits) { await search(label); await unset(label) }
  }
  const finalBytes = await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(), finalBytes)
  await same(expectedPaint, "Final dimensions and both Unset bounds survived reconnect")
}

try {
  await launch()
  const stock = {maximum:await edgePixels(testBounds.maximum), minimum:await edgePixels(testBounds.minimum)}
  const containers = await createLinkedContainers()
  await sharedLimits(containers)
  await scopedLimits(containers)
  await lockedResize(containers)
  await recoverLimits(containers, stock)
  evidence.outcome = "Passed"
} catch (error) {
  evidence.error = String(error.stack ?? error)
  evidence.diagnostic = await editorFailure(page).catch(String)
  if (page && !page.isClosed()) await page.screenshot({path:path.join(path.dirname(output), "container-size-limits-failure.png")}).catch(() => {})
} finally {
  try { await editor.close() } catch (error) { evidence.closeError = String(error); evidence.outcome = "Failed" }
  try { await lease.close() } catch (error) { evidence.cleanupError = String(error); evidence.outcome = "Failed" }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
if (evidence.outcome !== "Passed") process.exitCode = 1
