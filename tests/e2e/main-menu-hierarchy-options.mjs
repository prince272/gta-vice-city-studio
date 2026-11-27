import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {isDeepStrictEqual} from "node:util"
import {button, elementOption, designRaster, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = path.resolve(process.argv[2])
const main = "MENUPAGE_START_MENU"
const evidence = {outcome:"Failed", checks:[], gameplaySessionsStarted:null}
const lease = privateAuthoringLease(output, "main-menu-placement")
const editor = stoppedEditor(evidence)
const presets = JSON.parse(await fs.readFile(new URL("../../resources/catalogue/element-presets.json", import.meta.url), "utf8"))
let page
const tree = owner => page.locator('[data-instance-id="' + owner + '"]')
const panel = () => page.getByRole("region", {name:"Selected properties"})
const canvas = () => page.locator("canvas.design-surface[data-drawn=true]")
const rank = () => panel().getByLabel("Visual Order", {exact:true})
const control = () => panel().getByRole("combobox", {name:"Parent", exact:true})
const readOrder = async kind => JSON.parse(await canvas().getAttribute("data-" + kind + "-order"))
const parts = JSON.parse(await fs.readFile(new URL("../../resources/catalogue/main-menu-parts.json", import.meta.url), "utf8"))
const fixedParts = parts.filter(part => part.parent || ["cursor","highlight"].includes(part.path))
const reset = record => button(panel(), "Reset Parent to " + (record.preset ? "Creation Defaults" : "Original"))

async function open() {
  page = await editor.launch(path.join(path.dirname(output), "hierarchy-profile"))
  await lease.connect(page)
  await page.getByLabel("Search Elements", {exact:true}).fill(main)
  await canvas().waitFor()
}

async function inspect(owner, field) {
  evidence.step = {owner, field, action:"Inspect property"}
  if (!await tree(owner).count()) await page.getByLabel("Search Elements", {exact:true}).fill(main)
  await tree(owner).click()
  await panel().getByLabel("Search Properties").fill(field)
  assert.equal(await tree(owner).getAttribute("aria-selected"), "true")
}

async function transaction(operation, delta = 1) {
  const before = await lease.store()
  await operation()
  const after = await until(async () => {
    const state = await lease.store()
    assert.ok(state.revision <= before.revision + 1, "Only one revision per action")
    return state.revision === before.revision + 1 && state
  }, JSON.stringify(evidence.step))
  assert.equal(after.cursor, before.cursor + delta)
  await until(async () => await canvas().getAttribute("data-design-revision") === String(after.revision), "Paint matches saved revision")
  return {before, after, entry:after.history[Math.min(before.cursor, after.cursor)]}
}

async function insert(parent, preset) {
  evidence.step = {parent, preset, action:"insert"}
  await tree(parent).click()
  await button(page, "Add Element").click()
  const {entry} = await transaction(() => elementOption(page,presets[preset].label).click())
  assert.equal(entry.after["core.instance"].parent, parent)
  return entry.element
}

async function setNumber(owner, field, value) {
  await inspect(owner, field)
  evidence.step = {owner, field, value}
  const input = panel().getByLabel(field, {exact:true})
  await transaction(async () => { await input.fill(String(value)); await input.press("Enter") })
}

async function bounds(owner) {
  const selection = page.locator('.design-selection[data-owner="' + owner + '"]')
  await selection.waitFor()
  const rect = await selection.boundingBox()
  const frame = await canvas().boundingBox()
  return [rect.x - frame.x, rect.y - frame.y, rect.width, rect.height]
}

function sameBounds(actual, original) {
  assert.ok(actual.every((value, index) => Math.abs(value - original[index]) <= 0.12),
    "Selected world bounds " + JSON.stringify(actual) + " vs " + JSON.stringify(original))
}

async function options() {
  await control().press("Enter")
  const list = page.getByRole("listbox")
  await list.waitFor()
  return list.getByRole("option").evaluateAll(nodes => nodes.map(node => ({
    target:node.title, label:node.getAttribute("aria-label"), text:node.textContent.trim()
  })))
}

async function choose(target) {
  await control().press("Enter")
  await page.getByRole("option").and(page.locator('[title="' + target + '"]')).click()
}

async function resetGuard(owner, reason, issue) {
  await inspect(owner, "Parent")
  const original = await lease.journal()
  const propertyReset = button(panel(), "Reset Parent to Creation Defaults")
  assert.ok(!await propertyReset.count() || await propertyReset.isDisabled())
  await tree(owner).press("Shift+F10")
  const item = page.getByRole("menuitem", {name:"Reset Parent", exact:true})
  const available = !!await item.count() && await item.isEnabled()
  if (available) {
    await item.click()
    await page.getByText(issue).first().waitFor()
  } else await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(), original)
  evidence.checks.push({id:"context-parent-guard", owner, reason, offered:available, journalUnchanged:true})
  return available
}

async function selectOwners(owners, field) {
  await page.getByLabel("Search Elements", {exact:true}).fill(main)
  await tree(owners[0]).click()
  for (const id of owners.slice(1)) await tree(id).click({modifiers:["Control"]})
  await panel().getByRole("heading", {name:owners.length + " Elements Selected"}).waitFor()
  await panel().getByLabel("Search Properties").fill(field)
  for (const id of owners) assert.equal(await tree(id).getAttribute("aria-selected"), "true")
}

async function checkMove(record, from, to, operation, command, delta = 1) {
  const {owner} = record
  assert.equal(await control().getAttribute("aria-description"), from)
  evidence.step = {owner, from, to, command, delta}
  const order = await readOrder("visual")
  const focus = await readOrder("focus")
  const {before, after, entry} = await transaction(operation, delta)
  assert.equal(entry.field, "core.parent")
  assert.equal(entry.command, command)
  assert.equal(entry.scope, "hierarchy")
  for (const key of ["editor","project","sharedDesigns","originals"]) assert.deepEqual(after[key], before[key])
  const siblings = state => Object.fromEntries(Object.entries(state.overrides).filter(([id]) => id !== owner))
  assert.deepEqual(siblings(after), siblings(before))
  assert.deepEqual(after.overrides[owner]?.["core.instance"], before.overrides[owner]?.["core.instance"])
  assert.equal(await control().getAttribute("aria-description"), to)
  assert.deepEqual(await readOrder("focus"), focus)
  assert.deepEqual((await readOrder("visual")).filter(id => id !== owner), order.filter(id => id !== owner))
  sameBounds(await bounds(owner), record.bounds)
  return after.revision
}

async function place(record, branches) {
  const {owner, parent} = record
  await inspect(owner, "Parent")
  record.bounds = await bounds(owner)
  const choices = await options()
  assert.equal(new Set(choices.map(choice => choice.label)).size, choices.length)
  assert.ok(choices.every(choice => choice.label === choice.text))
  assert.ok(choices.some(choice => choice.target === parent))
  assert.ok(choices.every(choice => choice.target !== owner))
  assert.ok(branches.every(branch => choices.some(choice => choice.target === branch)))
  await page.keyboard.press("Escape")
  record.choices = choices
  let from = parent
  const finalParent = branches.at(-1)
  const destinations = choices.map(choice => choice.target).filter(target => target !== parent && target !== finalParent)
  destinations.push(finalParent)
  for (const to of destinations) {
    const commit = await checkMove(record, from, to, () => choose(to), "hierarchy")
    const undo = await checkMove(record, to, from, () => button(page, "Undo").click(), "hierarchy", -1)
    const redo = await checkMove(record, from, to, () => button(page, "Redo").click(), "hierarchy")
    record.moves.push({from, to, commit, undo, redo})
    from = to
  }
  record.movedParent = from
}
async function auditParents() {
  const outerA = await insert(main, "container")
  const innerA = await insert(outerA, "container")
  const outerB = await insert(main, "container")
  const innerB = await insert(outerB, "container")
  const branches = [main, outerA, innerA, outerB, innerB]
  const logo = main + "/image/vc_logo"
  evidence.step = {action:"Choose between two nested Containers with identical names", branches}
  await inspect(logo, "Parent")
  const observed = await options()
  await page.getByRole("listbox").screenshot({path:path.join(path.dirname(output), "parent-choices.png")})
  evidence.duplicatePaths = observed
  assert.deepEqual(new Set(observed.map(option => option.target)), new Set(branches))
  await page.keyboard.press("Escape")
  await inspect(innerA, "Parent")
  await transaction(() => choose(main))
  await inspect(outerA, "Editor Locked")
  await transaction(() => panel().getByRole("switch", {name:"Editor Locked", exact:true}).press("Space"))
  evidence.step = {action:"Reset Parent with a locked creation destination", owner:innerA, target:outerA}
  const lockedReset = await resetGuard(innerA, "locked", /Unlock the destination Container/)
  await inspect(outerA, "Editor Locked")
  await transaction(() => panel().getByRole("switch", {name:"Editor Locked", exact:true}).press("Space"))
  await inspect(outerA, "Parent")
  await transaction(() => choose(innerA))
  evidence.step = {action:"Reset Parent with a creation destination inside the selected Container", owner:innerA, target:outerA}
  const cycleReset = await resetGuard(innerA, "cycle", /cannot move inside its descendants/)
  await inspect(outerA, "Parent")
  await transaction(() => button(panel(), "Reset Parent to Creation Defaults").click())
  await inspect(innerA, "Parent")
  await transaction(() => button(panel(), "Reset Parent to Creation Defaults").click())
  evidence.step = {action:"Distinct eligible Parent paths and guarded contextual resets", lockedReset, cycleReset}
  assert.equal(new Set(observed.map(option => option.label)).size, observed.length, "Each destination has a distinct visible path")
  assert.ok(observed.every(option => option.text === option.label))
  assert.ok(!lockedReset && !cycleReset, "Contextual reset requires an eligible creation destination")
  await setNumber(outerA, "Rotation", 17.25)
  await setNumber(outerB, "X", 105.32)
  await inspect(outerA, "Parent")
  const allowed = await options()
  assert.deepEqual(new Set(allowed.map(option => option.target)), new Set([main, outerB, innerB]))
  await page.keyboard.press("Escape")
  await inspect(main + "/backdrop", "Parent")
  assert.ok(await control().isDisabled())
  assert.equal(await control().getAttribute("aria-description"), main)
  evidence.checks.push({id:"fixed-backdrop-parent", owner:main + "/backdrop", field:"core.parent", target:main, scope:"source", state:"normal"})
  const journalBeforeInspection = await lease.journal()
  for (const part of fixedParts) {
    const owner = main + "/" + part.path
    await inspect(owner, part.path.includes("/frame/") ? "Owner" : "Identity")
    const field = panel().locator('[data-property-id="core.parent"]')
    const target = part.parent ? main + "/" + part.parent : main
    assert.equal(await field.locator("dd").innerText(), target)
    assert.equal(await field.getByRole("combobox").count(), 0)
    evidence.checks.push({id:"fixed-part-parent", owner, field:"core.parent", target, scope:"source", state:"normal"})
  }
  assert.deepEqual(await lease.journal(), journalBeforeInspection)

  const records = [logo, main + "/heading", ...[0,1,2].map(i => main + "/entry/" + i)].map(owner => ({owner, parent:main, moves:[]}))
  for (const record of records) await place(record, branches)
  for (const [parent, type] of [[main, main], [innerA, "ContainerElement"]]) {
    for (const [preset, spec] of Object.entries(presets)) {
      if (spec.policy !== "public" || !spec.parents.includes(type)) continue
      const owner = await insert(parent, preset)
      const record = {owner, parent, preset, moves:[]}
      await place(record, branches)
      records.push(record)
    }
  }
  const journal = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), journal)
  for (const record of records) {
    await inspect(record.owner, "Parent")
    assert.equal(await control().getAttribute("aria-description"), record.movedParent)
    sameBounds(await bounds(record.owner), record.bounds)
    const restore = await checkMove(record, record.movedParent, record.parent, () => reset(record).click(), "reset")
    await checkMove(record, record.parent, record.movedParent, () => button(page, "Undo").click(), "reset", -1)
    await checkMove(record, record.movedParent, record.parent, () => button(page, "Redo").click(), "reset")
    assert.equal(await reset(record).count(), 0)
    evidence.checks.push({id:"parent-options-recovery", ...record, restore, field:"core.parent", scope:"instance", state:"normal"})
  }
  const restored = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), restored)
  for (const record of records) {
    await inspect(record.owner, "Parent")
    assert.equal(await control().getAttribute("aria-description"), record.parent)
    sameBounds(await bounds(record.owner), record.bounds)
  }
}

async function enableFill(owner) {
  await inspect(owner, "Fill Style")
  const choice = panel().getByRole("combobox", {name:"Fill Style", exact:true})
  if ((await choice.innerText()).trim() === "Solid") return
  await transaction(async () => {
    await choice.press("Enter")
    await page.getByRole("option", {name:"Solid", exact:true}).click()
  })
}

async function cover(parent) {
  const owner = await insert(parent, "container")
  evidence.step = {action:"Add opaque overlap", owner}
  await enableFill(owner)
  await setNumber(owner, "Width", 640)
  await setNumber(owner, "Height", 448)
  await inspect(owner, "Fill Colour")
  await button(panel(), "Fill Colour").click()
  const hex = page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox", {name:"Hex", exact:true})
  await transaction(async () => { await hex.fill("3F205AFF"); await hex.press("Enter") })
  if (await hex.isVisible()) await hex.press("Escape")
  return owner
}

async function hide(owner) {
  await inspect(owner, "Editor Visibility")
  await transaction(() => panel().getByRole("switch", {name:"Editor Visibility", exact:true}).press("Space"))
}

async function auditSiblingOrder(owner, parent, coverId, sourceOrder, preset) {
  evidence.step = {action:"Read original order", owner, parent}
  await inspect(owner, "Visual Order")
  const saved = await lease.store()
  const paint = await readOrder("visual")
  const focus = await readOrder("focus")
  const hierarchy = saved.hierarchy?.[main] ?? {}
  const assigned = new Map()
  for (const [container, children] of Object.entries(hierarchy.children ?? {}))
    for (const id of children) assigned.set(id, container)
  for (const id of hierarchy["core.order"] ?? []) assigned.set(id, main)
  const parentOf = id => assigned.get(id) ?? saved.overrides[id]?.["core.instance"]?.parent ?? main
  const siblings = paint.filter(id => parentOf(id) === parent)
  const index = siblings.indexOf(owner), overlap = siblings.indexOf(coverId)
  assert.ok(index >= 0 && overlap >= 0)
  const baseline = Math.min(siblings.length - 1, preset ? saved.overrides[owner]["core.instance"].order : sourceOrder.indexOf(owner))
  assert.ok(baseline >= 0)
  const target = Array.from(siblings.keys()).find(i => i !== baseline && (index > overlap ? i <= overlap : i >= overlap))
  assert.ok(Number.isInteger(target), "There is a distinct overlapping position")
  const reordered = siblings.filter(id => id !== owner)
  reordered.splice(target, 0, owner)
  const restored = reordered.filter(id => id !== owner)
  restored.splice(baseline, 0, owner)
  const originalRaster = await designRaster(page)
  async function checkOrder(expected, checkTree = true) {
    await until(async () => isDeepStrictEqual((await readOrder("visual")).filter(id => siblings.includes(id)), expected), "Rendered sibling order")
    assert.deepEqual(await readOrder("focus"), focus)
    if (checkTree) {
      const nodes = await page.locator('[data-owner-screen="' + main + '"]').evaluateAll(rows => rows.map(row => row.dataset.instanceId))
      assert.deepEqual(nodes.filter(id => siblings.includes(id)), expected)
    }
  }
  assert.equal(await rank().inputValue(), String(index))
  for (const invalid of ["1.25", "-1", String(siblings.length)]) {
    await rank().fill(invalid)
    await rank().press("Tab")
    assert.equal(await rank().getAttribute("aria-invalid"), "true", invalid)
    await rank().press("Escape")
    assert.equal(await rank().inputValue(), String(index))
  }
  await rank().fill(String(target))
  await checkOrder(reordered, false)
  const preview = await designRaster(page)
  assert.notEqual(preview, originalRaster, "Reordering across the opaque sibling changes visible pixels")
  await rank().press("Escape")
  await checkOrder(siblings)
  assert.equal(await designRaster(page), originalRaster)
  assert.deepEqual(await lease.store(), saved)

  const changes = []
  async function change(command, name, operation, expected, delta = 1) {
    evidence.step = {owner, action:name, command, target, baseline}
    const {before, after, entry} = await transaction(operation, delta)
    assert.equal(entry.command, command)
    assert.equal(entry.scope, "hierarchy")
    assert.equal(entry.field, "core.order")
    for (const key of ["overrides","originals","editor","project","sharedDesigns"]) assert.deepEqual(after[key], before[key])
    await checkOrder(expected)
    assert.equal(await rank().inputValue(), String(expected.indexOf(owner)))
    changes.push({name, revision:after.revision})
  }
  const setOrder = async () => { await rank().fill(String(target)); await rank().press("Enter") }
  await change("hierarchy", "commit", setOrder, reordered)
  assert.equal(await designRaster(page), preview)
  await change("hierarchy", "undo", () => button(page, "Undo").click(), siblings, -1)
  assert.equal(await designRaster(page), originalRaster)
  await change("hierarchy", "redo", () => button(page, "Redo").click(), reordered)
  const journal = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), journal)
  await inspect(owner, "Visual Order")
  await checkOrder(reordered)
  assert.equal(await designRaster(page), preview)
  const reset = button(panel(), "Reset Visual Order to " + (preset ? "Creation Defaults" : "Original"))
  await change("reset", "reset", () => reset.click(), restored)
  assert.equal(await reset.count(), 0)
  const resetRaster = await designRaster(page)
  await change("reset", "undo reset", () => button(page, "Undo").click(), reordered, -1)
  await change("reset", "redo reset", () => button(page, "Redo").click(), restored)
  assert.equal(await designRaster(page), resetRaster)
  const resetJournal = await lease.journal()
  await editor.close()
  await open()
  await inspect(owner, "Visual Order")
  assert.deepEqual(await lease.journal(), resetJournal)
  await checkOrder(restored)
  assert.equal(await rank().inputValue(), String(baseline))
  assert.equal(await button(panel(), "Reset Visual Order to " + (preset ? "Creation Defaults" : "Original")).count(), 0)
  assert.equal(await designRaster(page), resetRaster)
  evidence.checks.push({id:"visual-order-recovery", reopenedReset:true, field:"core.order", scope:"instance", state:"normal",
    owner, preset, parent, index, target, baseline, siblings, changed:reordered, restored, changes, originalRaster, preview, resetRaster})
}
async function auditVisualOrder() {
  const initial = await readOrder("visual")
  const originalJournal = await lease.journal()
  for (const part of fixedParts) {
    const owner = main + "/" + part.path
    await inspect(owner, "Visual Order")
    const siblings = part.parent === "cursor" ? ["cursor/shadow","cursor/sprite"] :
      parts.filter(other => other.parent === part.parent).map(other => other.path)
    const index = part.parent ? siblings.indexOf(part.path) : initial.indexOf(owner)
    assert.ok(index >= 0)
    assert.equal(await rank().count(), 0)
    assert.equal(await panel().locator('[data-property-id="core.order"] dd').innerText(), String(index))
    evidence.checks.push({id:"fixed-part-order", owner, field:"core.order", index, scope:"source", state:"normal"})
  }
  assert.deepEqual(await lease.journal(), originalJournal)
  const screenCover = await cover(main)
  for (const part of ["backdrop","heading","entry/0","entry/1","entry/2","image/vc_logo"]) {
    await auditSiblingOrder(main + "/" + part, main, screenCover, initial)
  }
  for (const [parent, type] of [[main, main], ["nested", "ContainerElement"]]) {
    let destination = parent, coverId = screenCover
    if (type === "ContainerElement") {
      await hide(screenCover)
      destination = await insert(main, "container")
      coverId = await cover(destination)
      for (const part of ["heading","entry/0","entry/1","entry/2","image/vc_logo"]) {
        const owner = main + "/" + part
        await inspect(owner, "Parent")
        await transaction(async () => {
          await panel().getByRole("combobox", {name:"Parent", exact:true}).press("Enter")
          await page.getByRole("option").and(page.locator('[title="' + destination + '"]')).click()
        })
        await auditSiblingOrder(owner, destination, coverId, initial)
        await inspect(owner, "Parent")
        await transaction(() => button(panel(), "Reset Parent to Original").click())
      }
    }
    for (const [preset, spec] of Object.entries(presets)) {
      if (spec.policy !== "public" || !spec.parents.includes(type)) continue
      const owner = await insert(destination, preset)
      if (preset === "image" || preset === "container") await enableFill(owner)
      await auditSiblingOrder(owner, destination, coverId, initial, preset)
      await hide(owner)
    }
  }
}

async function auditSelectedParents() {
  const source = main + "/image/vc_logo"
  const creation = await insert(main, "container")
  const target = await insert(main, "container")
  const text = await insert(creation, "text")
  const unrelated = await insert(creation, "container")
  const unrelatedChild = await insert(unrelated, "image")
  const ids = [source, text]
  await setNumber(creation, "Rotation", 17.25)
  await setNumber(target, "X", 105.32)
  const boxes = new Map()
  for (const owner of ids) {
    await inspect(owner, "Parent")
    boxes.set(owner, await bounds(owner))
  }
  async function checkIndividuals(expected) {
    for (const [index, owner] of ids.entries()) {
      await inspect(owner, "Parent")
      assert.equal(await control().getAttribute("aria-description"), expected[index])
      sameBounds(await bounds(owner), boxes.get(owner))
    }
    await selectOwners(ids, "Parent")
  }
  const steps = []
  async function apply(name, owners, operation, command, delta = 1) {
    evidence.step = {action:name, owners, field:"core.parent"}
    const {entry, before, after} = await transaction(operation, delta)
    assert.equal(entry.scope, "hierarchy")
    assert.equal(entry.field, "core.parent")
    assert.equal(entry.command, command)
    assert.deepEqual(new Set(entry.owners), new Set(owners))
    for (const key of ["project","editor","originals","sharedDesigns"]) assert.deepEqual(after[key], before[key])
    steps.push({name, owners, revision:after.revision})
  }
  await selectOwners(ids, "Parent")
  assert.equal((await control().innerText()).trim(), "Mixed")
  const choices = await options()
  assert.deepEqual(new Set(choices.map(option => option.target)), new Set([main, creation, target, unrelated]))
  await page.keyboard.press("Escape")
  assert.equal(await tree(unrelated).getAttribute("aria-expanded"), "true")
  await tree(unrelated).locator(".disclosure").click()
  assert.equal(await tree(unrelatedChild).count(), 0)
  const original = await lease.store()
  const traversal = await readOrder("focus")
  await apply("Move mixed source and created parents", ids, () => choose(target), "hierarchy")
  assert.equal(await tree(unrelated).getAttribute("aria-expanded"), "false")
  assert.equal(await tree(unrelatedChild).count(), 0)
  assert.equal(await tree(text).count(), 1)
  await tree(unrelated).locator(".disclosure").click()
  assert.equal(await tree(unrelatedChild).count(), 1)
  await checkIndividuals([target, target])
  assert.equal(await control().getAttribute("aria-description"), target)
  assert.deepEqual(await readOrder("focus"), traversal)
  const moved = await lease.store()
  const movedRaster = await designRaster(page)
  await apply("Undo set", ids, () => button(page, "Undo").click(), "hierarchy", -1)
  assert.deepEqual((await lease.store()).overrides, original.overrides)
  await apply("Redo set", ids, () => button(page, "Redo").click(), "hierarchy")
  const journal = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), journal)
  await checkIndividuals([target, target])
  assert.equal(await designRaster(page), movedRaster)
  await apply("Reset each selected baseline", ids, () => button(panel(), "Reset Parent to Each Baseline").click(), "reset")
  await checkIndividuals([main, creation])
  assert.equal((await control().innerText()).trim(), "Mixed")
  assert.equal(await button(panel(), "Reset Parent to Each Baseline").count(), 0)
  await apply("Undo reset", ids, () => button(page, "Undo").click(), "reset", -1)
  assert.deepEqual((await lease.store()).overrides, moved.overrides)
  await apply("Redo reset", ids, () => button(page, "Redo").click(), "reset")
  await apply("Keep the owner already at the destination", [source], () => choose(creation), "hierarchy")
  const siblings = (await lease.store()).hierarchy[main].children[creation]
  assert.deepEqual(siblings, [text, unrelated, source])
  await checkIndividuals([creation, creation])
  await tree(source).press("Shift+F10")
  await apply("Reset selected parents from Elements", ids,
    () => page.getByRole("menuitem", {name:"Reset Parent", exact:true}).click(), "reset")
  await checkIndividuals([main, creation])
  assert.deepEqual(await readOrder("focus"), traversal)
  evidence.checks.push({id:"selection-parent-recovery", owners:ids, field:"core.parent", state:"normal", scope:"selection",
    creationParents:[main,creation], target, choices, steps})

  const inner = await insert(creation, "container")
  await inspect(inner, "Parent")
  await transaction(() => choose(main))
  await inspect(creation, "Parent")
  await transaction(() => choose(inner))
  await inspect(inner, "Parent")
  assert.equal(await button(panel(), "Reset Parent to Creation Defaults").count(), 0)
  const inverted = [inner, creation]
  await selectOwners(inverted, "Parent")
  await apply("Restore both creation parents from an inverted branch", inverted,
    () => button(panel(), "Reset Parent to Creation Defaults").click(), "reset")
  for (const [owner, parent] of [[inner, creation], [creation, main]]) {
    await inspect(owner, "Parent")
    assert.equal(await control().getAttribute("aria-description"), parent)
  }
  const resetJournal = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), resetJournal)
  await checkIndividuals([main, creation])
  await selectOwners(inverted, "Parent")
  assert.equal(await button(panel(), "Reset Parent to Creation Defaults").count(), 0)
  evidence.checks.push({id:"selection-parent-cycle-recovery", field:"core.parent", owners:inverted, scope:"selection"})
}

async function auditSelectedOrder() {
  const sourceOrder = await readOrder("visual")
  const coverId = await cover(main)
  await setNumber(coverId, "Visual Order", 0)
  const container = await insert(main, "container")
  const text = await insert(container, "text")
  const image = await insert(container, "image")
  const other = await insert(container, "button")
  const logo = main + "/image/vc_logo", heading = main + "/heading"
  const owners = [other, heading, text, logo]
  const children = [text, image, other]
  const original = await readOrder("visual")
  const roots = original.filter(id => !children.includes(id))
  assert.deepEqual(original.filter(id => children.includes(id)), children)
  assert.equal(roots[0], coverId)
  const focus = await readOrder("focus")
  const saved = await lease.store()
  const baseline = id => saved.overrides[id]?.["core.instance"]?.order ?? sourceOrder.indexOf(id)
  const expectedRoots = roots.filter(id => owners.includes(id)).concat(roots.filter(id => !owners.includes(id)))
  function restore(siblings) {
    const result = siblings.filter(id => !owners.includes(id))
    const selected = siblings.filter(id => owners.includes(id)).sort((a,b) => baseline(a)-baseline(b))
    let previous = -1
    for (const id of selected) {
      assert.ok(baseline(id) >= 0)
      const index = Math.min(Math.max(baseline(id), previous + 1), result.length)
      result.splice(index, 0, id)
      previous = index
    }
    return result
  }
  const restoredRoots = restore(expectedRoots)
  const movedChildren = [text, other, image]
  const restoredChildren = restore(movedChildren)
  const combined = (rootOrder, nested) => rootOrder.flatMap(id => id === container ? [id, ...nested] : [id])
  const moved = combined(expectedRoots, movedChildren)
  const restored = combined(restoredRoots, restoredChildren)
  const steps = []
  async function check(expected, savedTree = true) {
    await until(async () => isDeepStrictEqual(await readOrder("visual"), expected), "Grouped Design sibling order")
    assert.deepEqual(await readOrder("focus"), focus)
    if (savedTree) {
      const treeIds = await page.locator('[data-owner-screen="' + main + '"]').evaluateAll(rows => rows.map(row => row.dataset.instanceId))
      assert.deepEqual(treeIds.filter(id => original.includes(id)), expected)
    }
  }
  async function change(action, command, operation, expected, delta = 1) {
    evidence.step = {action, field:"core.order", owners}
    const {before, after, entry} = await transaction(operation, delta)
    assert.equal(entry.scope, "hierarchy")
    assert.equal(entry.field, "core.order")
    assert.equal(entry.command, command)
    assert.deepEqual(new Set(entry.owners), new Set(owners))
    for (const key of ["overrides","originals","editor","project","sharedDesigns"]) assert.deepEqual(after[key], before[key])
    await check(expected)
    steps.push({action, revision:after.revision})
  }
  await selectOwners(owners, "Visual Order")
  const basePixels = await designRaster(page)
  assert.equal(await rank().inputValue(), "")
  assert.equal(await rank().getAttribute("placeholder"), "Mixed")
  for (const invalid of ["-1","1.25","2"]) {
    await rank().fill(invalid)
    await rank().press("Tab")
    assert.equal(await rank().getAttribute("aria-invalid"), "true", invalid)
    await rank().press("Escape")
    assert.equal(await rank().inputValue(), "")
  }
  await rank().fill("0")
  await check(moved, false)
  const movedPixels = await designRaster(page)
  assert.notEqual(movedPixels, basePixels)
  await rank().press("Escape")
  await check(original)
  assert.equal(await designRaster(page), basePixels)
  assert.deepEqual(await lease.store(), saved)
  const move = async () => { await rank().fill("0"); await rank().press("Enter") }
  await change("Set common starting rank", "order-selection", move, moved)
  assert.equal(await designRaster(page), movedPixels)
  assert.equal(await rank().inputValue(), "")
  const unchanged = await lease.journal()
  evidence.step = {action:"Repeat the saved grouped position", owners, field:"core.order"}
  await move()
  assert.equal(await rank().inputValue(), "", "A no-op keeps the individual ranks mixed")
  await check(moved)
  assert.deepEqual(await lease.journal(), unchanged)
  await change("Undo grouped order", "order-selection", () => button(page,"Undo").click(), original, -1)
  await change("Redo grouped order", "order-selection", () => button(page,"Redo").click(), moved)
  const journal = await lease.journal()
  await editor.close()
  await open()
  await selectOwners(owners, "Visual Order")
  assert.deepEqual(await lease.journal(), journal)
  await check(moved)
  assert.equal(await designRaster(page), movedPixels)
  const common = [expectedRoots[0], text]
  await selectOwners(common, "Visual Order")
  assert.equal(await rank().inputValue(), "0")
  await selectOwners(owners, "Visual Order")
  const reset = button(panel(),"Reset Visual Order to Each Baseline")
  await change("Restore each selected rank", "reset", () => reset.click(), restored)
  assert.equal(await reset.count(), 0)
  const resetPixels = await designRaster(page)
  await change("Undo grouped reset", "reset", () => button(page,"Undo").click(), moved, -1)
  await change("Redo grouped reset", "reset", () => button(page,"Redo").click(), restored)
  assert.equal(await designRaster(page), resetPixels)
  await change("Set order again", "order-selection", move, moved)
  await tree(owners[0]).press("Shift+F10")
  await change("Reset Visual Order from Elements", "reset",
    () => page.getByRole("menuitem",{name:"Reset Visual Order",exact:true}).click(), restored)
  const resetJournal = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), resetJournal)
  await selectOwners(owners, "Visual Order")
  await check(restored)
  assert.equal(await designRaster(page), resetPixels)
  assert.equal(await button(panel(),"Reset Visual Order to Each Baseline").count(), 0)
  evidence.checks.push({id:"selection-order-recovery", reopenedReset:true, field:"core.order", state:"normal", scope:"selection",
    owners, parents:[main,container], original, moved, restored, common, focus, basePixels, movedPixels, resetPixels, steps})
}

try {
  await open()
  switch (path.basename(output, ".json")) {
    case "main-menu-parent-options":
      await auditParents()
      break
    case "main-menu-visual-order-options":
      await auditVisualOrder()
      break
    case "main-menu-selection-parent":
      await auditSelectedParents()
      break
    case "main-menu-selection-order":
      await auditSelectedOrder()
      break
    default:
      throw Error("Unknown hierarchy observation " + path.basename(output))
  }
  evidence.outcome = "Passed"
  delete evidence.step
} catch (error) {
  evidence.failure = String(error.stack ?? error)
  if (page && !page.isClosed()) evidence.editor = await editorFailure(page)
  process.exitCode = 1
} finally {
  try { await editor.close(); await lease.close() } catch (error) {
    evidence.cleanupError = String(error)
    evidence.outcome = "Failed"
    process.exitCode = 1
  }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
