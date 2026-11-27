import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, elementOption, chooseZoom, designRaster, editorFailure, expectedNumber, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = process.argv[2], profile = path.join(path.dirname(output), "caption-limits-profile")
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence), lease = privateAuthoringLease(output, "main-menu-sizing")
const main = "MENUPAGE_START_MENU", heading = main + "/heading"
const rows = [0, 1, 2].map(i => main + "/entry/" + i)
const targets = ["MENUPAGE_NEW_GAME", "MENUPAGE_OPTIONS", "MENUPAGE_EXIT"]
const layoutWidth = "layout.width", layoutHeight = "layout.height"
const limits = [
  {key:"layout.minWidth", label:"Min Width", typed:102.246, value:102.25},
  {key:"layout.maxWidth", label:"Max Width", typed:165.496, value:165.5},
  {key:"layout.minHeight", label:"Min Height", typed:22.246, value:22.25},
  {key:"layout.maxHeight", label:"Max Height", typed:46.496, value:46.5},
]
let page
const tree = id => page.locator('[data-instance-id="' + id + '"]')
const properties = () => page.getByRole("region", {name:"Selected properties"})
const actions = () => page.getByRole("region", {name:"Selected actions"})
const search = label => properties().getByLabel("Search Properties").fill(label)
const input = label => page.getByLabel(label, {exact:true})
const combo = label => page.getByRole("combobox", {name:label, exact:true})
const canvas = () => page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
const same = (hash, label) => until(async () => await designRaster(page) === hash, label)

async function launch() {
  page = await editor.launch(profile)
  await lease.connect(page)
  await canvas().waitFor()
  if (await tree(main).getAttribute("aria-expanded") === "false") await tree(main).locator(".disclosure").click()
}

async function select(id, query = "") {
  await tree(id).click()
  await page.getByRole("tab", {name:"Properties", exact:true}).click()
  await search(query)
}

async function transact(label, command, act, affected = [], step = 1) {
  evidence.step = label
  const before = await lease.store()
  await act()
  const after = await until(async () => {
    const state = await lease.store()
    assert.ok(state.revision <= before.revision + 1, "One revision for " + label)
    return state.revision === before.revision + 1 && state
  }, label)
  assert.equal(after.cursor, before.cursor + step)
  const event = after.history[Math.min(before.cursor, after.cursor)]
  assert.equal(event.command, command)
  assert.deepEqual(after.project ?? {}, before.project ?? {})
  for (const owner of new Set([...Object.keys(before.overrides), ...Object.keys(after.overrides)])) {
    if (affected.includes(owner) || command === "insert" && owner === event.element) continue
    assert.deepEqual(after.overrides[owner], before.overrides[owner], "Preserve sibling " + owner)
  }
  await until(async () => await canvas().getAttribute("data-design-revision") === String(after.revision), "Paint " + label)
  evidence.checks.push({action:label, command, affected, revision:after.revision, eventOwner:event.element})
  return after
}

async function choose(label, option) {
  await combo(label).press("Enter")
  await page.getByRole("option", {name:option, exact:true}).click()
}

async function enter(label, value) {
  const field = input(label)
  await field.fill(String(value))
  await field.press("Enter")
}

async function readValue(label, value) {
  await until(async () => await input(label).inputValue() === expectedNumber(value), label + " = " + value)
}

async function reject(id, label, value) {
  evidence.step = "Reject " + label + " " + value + " on " + id
  const before = await lease.journal(), paint = await designRaster(page)
  const field = input(label)
  await field.fill(String(value))
  assert.equal(await field.getAttribute("aria-invalid"), "true")
  await field.press("Enter")
  await field.press("Escape")
  assert.deepEqual(await lease.journal(), before)
  await same(paint, "Invalid caption limit retained the visual")
  evidence.checks.push({action:evidence.step})
}

async function insert(label, preset) {
  await select(main)
  await button(page, "Add Element").click()
  const state = await transact("Add " + label, "insert", () => elementOption(page,label).click())
  const id = state.history[state.cursor - 1].element
  assert.equal(state.overrides[id]["core.instance"].preset, preset)
  return id
}

async function mode(id, value) {
  await search("Sizing")
  const state = await transact(value + " sizing on " + id, "set", () => choose("Sizing", value), [id])
  await until(async () => (await combo("Sizing").innerText()).trim() === value, value + " sizing displayed")
  return state
}

async function hiddenInContent() {
  for (const {label} of limits) {
    await search(label)
    assert.equal(await properties().getByLabel(label, {exact:true}).count(), 0, label + " is dormant in Content")
  }
}

async function number(id, key, label, typed, expected) {
  await search(label)
  const state = await transact(label + " on " + id, "set", () => enter(label, typed), [id])
  assert.equal(state.overrides[id][key], expected)
  await readValue(label, expected)
}

async function outline(id) {
  const box = page.locator('.design-selection[data-owner="' + id + '"]')
  return box.evaluate(node => {
    const canvas = document.querySelector("canvas.design-surface")
    const scale = Number(canvas.dataset.zoom) * canvas.height
    return {width:parseFloat(node.style.width) * 480 / scale, height:parseFloat(node.style.height) * 448 / scale}
  })
}

async function waitBox(id, width, height) {
  return until(async () => {
    const box = await outline(id)
    return Math.abs(box.width - width) < 0.01 && Math.abs(box.height - height) < 0.01 && box
  }, "Caption bounds " + width + " × " + height + " for " + id)
}

// The heading is right-aligned. Use its left bottom handle so it stays on the canvas.
async function dragToLimit(id, minimum) {
  const handle = page.locator('.design-selection[data-owner="' + id + '"] [data-resize-handle="-1,1"]')
  const box = await handle.boundingBox()
  assert.ok(box)
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  const before = await lease.journal()
  const dx = minimum ? 90 : -90
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y - dx, {steps:5})
  const w = minimum ? 102.25 : 165.5, h = minimum ? 22.25 : 46.5
  const projected = await waitBox(id, w, h)
  assert.deepEqual(await lease.journal(), before)
  if (minimum) {
    await canvas().press("Escape")
    await page.mouse.up()
    assert.deepEqual(await lease.journal(), before)
    await waitBox(id, 147.25, 36.5)
  } else {
    const state = await transact("Commit clamped caption resize on " + id, "resize-selection", () => page.mouse.up(), [id])
    assert.equal(state.overrides[id][layoutWidth], w)
    assert.equal(state.overrides[id][layoutHeight], h)
    const original = JSON.parse(before).overrides[id] ?? {}
    // A source row's alignment can make its anchor explicit during a handle drag.
    const other = fields => Object.fromEntries(Object.entries(fields).filter(([key]) => !["layout.x", "layout.y", "layout.placement", layoutWidth, layoutHeight].includes(key)))
    assert.deepEqual(other(state.overrides[id]), other(original))
  }
  evidence.checks.push({action:minimum ? "Cancelled at both minima" : "Released at both maxima", owner:id, projected})
}

async function aspectCheck(id) {
  const scope = id.includes("/instance/") ? "Creation Defaults" : "Original"
  await search("Lock Aspect Ratio")
  const before = await lease.store()
  const locked = await transact("Lock fixed caption proportions on " + id, "set",
    () => page.getByRole("switch", {name:"Lock Aspect Ratio", exact:true}).press("Space"))
  assert.equal(locked.editor[id]["layout.aspectLock"], 1)
  assert.equal(locked.runtimeRevision, before.runtimeRevision)
  await search("Height")
  await reject(id, "Height", 45) // The proportional width would cross its maximum.
  const scaled = await transact("Resize both caption dimensions in one entry", "set", () => enter("Height", 38), [id])
  const paired = Number(expectedNumber(147.25 * 38 / 36.5))
  assert.equal(scaled.overrides[id][layoutWidth], paired)
  assert.equal(scaled.overrides[id][layoutHeight], 38)
  await waitBox(id, paired, 38)
  const restored = await transact("Undo the paired caption dimensions", "set", () => button(page, "Undo").click(), [id], -1)
  assert.deepEqual(restored.overrides, before.overrides)
  await search("Lock Aspect Ratio")
  await transact("Reset caption aspect lock on " + id, "reset", () => button(page, "Reset Lock Aspect Ratio to " + scope).click())
  evidence.checks.push({id:"property-observations",owner:id,field:"layout.aspectLock",scope:"editor",
    verified:["control","effective-value","setter","design","single-commit","sibling-preserved","scoped-reset"],
    options:["On","Off"],listedOptions:["On","Off"]})
}

async function localLimits(id) {
  await select(id, "Sizing")
  assert.equal((await combo("Sizing").innerText()).trim(), "Content")
  await hiddenInContent()
  await mode(id, "Fixed")
  await number(id, layoutWidth, "Width", 147.25, 147.25)
  await number(id, layoutHeight, "Height", 36.5, 36.5)
  await waitBox(id, 147.25, 36.5)
  const paint = await designRaster(page)
  for (const {key, label, typed, value} of limits) {
    await search(label)
    assert.equal(await input(label).getAttribute("placeholder"), "Unset")
    const before = await lease.journal()
    await input(label).fill(String(value))
    await input(label).press("Escape")
    assert.deepEqual(await lease.journal(), before)
    assert.equal(await input(label).inputValue(), "")
    await number(id, key, label, typed, value)
    await same(paint, "A bound alone preserves caption pixels")
  }
  for (const [label,value] of [["Min Width",166],["Max Width",100],["Min Height",47],["Max Height",22]]) {
    await search(label)
    await reject(id, label, value)
  }
  for (const [label, value] of [["Width", 102], ["Width", 166], ["Height", 22], ["Height", 47]]) {
    await search(label)
    await reject(id, label, value)
  }
  await aspectCheck(id)
  await mode(id, "Content")
  await hiddenInContent()
  const restored = await mode(id, "Fixed")
  for (const {key, value} of limits) assert.equal(restored.overrides[id][key], value, "Retain dormant limits")
  await waitBox(id, 147.25, 36.5)
  await dragToLimit(id, true)
  await dragToLimit(id, false)
}

async function resetLocal(id) {
  const scope = id.includes("/instance/") ? "Creation Defaults" : "Original"
  await select(id)
  await waitBox(id, 165.5, 46.5)
  for (const {key, label, value} of limits) {
    await search(label)
    await readValue(label, value)
    const before = await lease.store()
    const reset = await transact("Reset " + label + " to " + scope + " on " + id, "reset",
      () => button(properties(), "Reset " + label + " to " + scope).click(), [id])
    const expected = structuredClone(before.overrides[id])
    delete expected[key]
    assert.deepEqual(reset.overrides[id], expected)
    assert.equal(await input(label).getAttribute("placeholder"), "Unset")
    const undo = await transact("Undo " + label + " Reset", "reset", () => button(page, "Undo").click(), [id], -1)
    assert.deepEqual(undo.overrides, before.overrides)
    const redo = await transact("Redo " + label + " Reset", "reset", () => button(page, "Redo").click(), [id])
    assert.deepEqual(redo.overrides, reset.overrides)
    evidence.checks.push({id:"property-observations",owner:id,field:key,scope:"instance",
      verified:["control","effective-value","setter","design","invalid-recovery","cancel","single-commit","scoped-reset","sibling-preserved","undo-redo","reopen"]})
  }
}

async function sharedEdits(name, kind, owners) {
  const [stock, ...peers] = owners
  await select(stock)
  await tree(stock).click({button:"right"})
  await page.getByRole("menuitem", {name:"Manage Shared Designs", exact:true}).click()
  await input("New Design Name").fill(name)
  const created = await transact("Create " + name, "shared-create", () => button(page, "Create Shared Design").click())
  const design = created.history[created.cursor - 1].element
  assert.equal(created.sharedDesigns[design].kind, kind)
  await button(page, "Return to Properties").click()
  for (const id of owners) {
    await select(id, "Shared Design")
    await combo("Shared Design").fill(name)
    await page.getByRole("option", {name, exact:true}).click()
    const linked = await transact("Link " + id + " to " + name, "shared-apply", () => button(page, "Apply Shared Design").click(), [id])
    assert.equal(linked.overrides[id]["core.shared"], design)
  }
  await button(page, "Edit Shared").click()
  for (const [section, label] of [["Minimum Size", "Min Width"], ["Maximum Size", "Max Width"]]) {
    if (!await input(label).isVisible()) await button(page, section).click()
  }
  const values = [0, 190.75, 12.25, 54.75]
  for (const [i, {key, label}] of limits.entries()) {
    const next = await transact("Set " + name + " " + label, "shared-set", () => enter(label, values[i]))
    assert.equal(next.sharedDesigns[design].fields[key], values[i])
    for (const id of owners) assert.equal(next.overrides[id][key], undefined)
  }
  await button(page, "Editing Scope").click()
  await page.getByRole("menuitemradio", {name:"This Screen", exact:true}).click()
  for (const id of owners) {
    await select(id)
    for (const [i, {key,label}] of limits.entries()) {
      await search(label)
      await readValue(label, values[i])
      evidence.checks.push({id:"property-observations",owner:id,field:key,scope:"shared-definition",
        verified:["control","effective-value","setter","single-commit","sibling-preserved"]})
    }
  }
  const authored = peers.find(id => id.includes("/instance/"))
  for (const [id, scope] of [[stock, "Original"], [authored, "Creation Defaults"]]) {
    await select(id, "Min Width")
    await number(id, "layout.minWidth", "Min Width", 85.25, 85.25)
    for (const target of [scope, "Shared"]) {
      const restored = await transact("Restore " + target + " caption limit on " + id, "reset", async () => {
        await button(page, "Reset Min Width").click()
        await page.getByRole("menuitem", {name:"Reset to " + target, exact:true}).click()
      }, [id])
      assert.equal(restored.overrides[id]["layout.minWidth"], undefined)
      if (target === "Shared") await readValue("Min Width", 0)
      else assert.equal(await input("Min Width").getAttribute("placeholder"), "Unset")
    }
  }
  await select(authored, "Min Width")
  await number(authored, "layout.minWidth", "Min Width", 86.5, 86.5)
  await tree(stock).click({modifiers:["Control"]})
  await search("Min Width")
  assert.equal(await input("Min Width").getAttribute("placeholder"), "Mixed")
  const paired = await transact("Override two linked caption minima", "set", () => enter("Min Width", 76.146), [authored, stock])
  for (const id of [authored, stock]) assert.equal(paired.overrides[id]["layout.minWidth"], 76.15)
  await transact("Reveal the shared minimum on both selected captions", "reset", async () => {
    await button(page, "Reset Min Width").click()
    await page.getByRole("menuitem", {name:"Reset to Shared", exact:true}).click()
  }, [authored, stock])
  await readValue("Min Width", 0)
}

async function assignAction(id) {
  await tree(id).click()
  await page.getByRole("tab", {name:"Actions", exact:true}).click()
  await choose("Action", "Change Menu")
  await transact("Assign Options to authored Button " + id, "behavior", () => choose("Target Screen", "Options"), [id])
  await page.getByRole("tab", {name:"Properties", exact:true}).click()
}

async function observeActions(authored) {
  for (const [i, id] of [...rows, ...authored].entries()) {
    const bytes = await lease.journal()
    await tree(id).click()
    await page.getByRole("tab", {name:"Actions", exact:true}).click()
    if (i < rows.length) assert.equal(await actions().locator('[data-action-id]').getAttribute("data-action-id"), "MENUACTION_CHANGEMENU")
    else assert.equal((await combo("Action").innerText()).trim(), "Change Menu")
    assert.equal(await actions().locator('[data-property-id="behavior.trigger"] dd').innerText(), "Activate")
    await button(actions(), "Open Assigned Screen").click()
    const expectedTarget = targets[i] ?? "MENUPAGE_OPTIONS"
    const target = page.locator('[role="tab"][data-screen-id="' + expectedTarget + '"]')
    await until(async () => await target.getAttribute("aria-selected") === "true", "Source target " + targets[i])
    await tree(main).click()
    assert.deepEqual(await lease.journal(), bytes)
    evidence.checks.push({action:"Open assigned Action target in stopped Design", owner:id, target:expectedTarget})
  }
}

try {
  await launch()
  await chooseZoom(page, 50)
  const text = await insert("Text", "text"), buttonId = await insert("Button", "button"), legacy = await insert("Menu Text Button", "menu-text-button")
  for (const id of [buttonId, legacy]) await assignAction(id)
  const owners = [heading, ...rows, text, buttonId, legacy]
  for (const id of owners) await localLimits(id)
  const saved = await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(), saved)
  for (const id of owners) await resetLocal(id)
  await sharedEdits("Menu Text Bounds", "caption", [heading, text])
  await sharedEdits("Menu Button Bounds", "button-caption", [...rows, buttonId, legacy])
  const shared = await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(), shared)
  for (const id of owners) {
    await select(id, "Max Width")
    await readValue("Max Width", 190.75)
    await waitBox(id, 165.5, 46.5)
  }
  await observeActions([buttonId, legacy])
  evidence.outcome = "Passed"
} catch (error) {
  evidence.error = String(error.stack ?? error)
  evidence.diagnostic = await editorFailure(page).catch(String)
  if (page && !page.isClosed()) await page.screenshot({path:path.join(path.dirname(output), "caption-size-limits-failure.png")}).catch(() => {})
} finally {
  try { await editor.close() } catch (error) { evidence.closeError = String(error); evidence.outcome = "Failed" }
  try { await lease.close() } catch (error) { evidence.cleanupError = String(error); evidence.outcome = "Failed" }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
if (evidence.outcome !== "Passed") process.exitCode = 1
