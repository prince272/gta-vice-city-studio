import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, elementOption, designRaster, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"
import {inspectMainMenuOwners} from "./main-menu-owners.mjs"

const output = path.resolve(process.argv[2])
const main = "MENUPAGE_START_MENU"
const visibility = "editor.visible"
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence)
const lease = privateAuthoringLease(output, "main-menu-placement")
const records = []
let page
const tree = id => page.locator('[data-instance-id="' + id + '"]')
const panel = () => page.getByRole("region", {name:"Selected properties"})
const search = () => panel().getByLabel("Search Properties")
const canvas = () => page.locator("canvas.design-surface[data-drawn=true]")
const eye = () => panel().getByRole("switch", {name:"Editor Visibility", exact:true})
const resetName = record => "Reset Editor Visibility to " + (record.preset ? "Creation Defaults" : "Original")
const eyeButton = (record, shown) => button(tree(record.owner).locator(".."), (shown ? "Hide in Designer" : "Show in Designer") + " · " + record.name)

async function open() {
  page = await editor.launch(path.join(path.dirname(output), "visibility-profile"))
  await lease.connect(page)
  await canvas().waitFor()
  await page.getByLabel("Search Elements", {exact:true}).fill(main)
  await button(page, "View Options").click()
  await page.getByRole("menuitem", {name:"Game Cursor", exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio", {name:"Fixed Pointer", exact:true}).click()
}

async function change(owner, command, action, delta = 1) {
  const before = await lease.store()
  evidence.step = {owner, command, revision:before.revision, delta}
  await action()
  const after = await until(async () => {
    const state = await lease.store()
    assert.ok(state.revision <= before.revision + 1, "Only one transaction")
    return state.revision === before.revision + 1 && state
  }, command + " on " + owner)
  assert.equal(after.cursor, before.cursor + delta)
  const entry = after.history[Math.min(before.cursor, after.cursor)]
  assert.equal(entry.command, command)
  if (command !== "insert") assert.equal(entry.element, owner)
  await until(async () => await canvas().getAttribute("data-design-revision") === String(after.revision), "Publish " + command)
  return {before, after, entry}
}

async function flag(record, shown, command, action, delta = 1) {
  const {before, after} = await change(record.owner, command, action, delta)
  const expected = structuredClone(before.editor ?? {})
  const fields = {...expected[record.owner]}
  if (shown) delete fields[visibility]
  else fields[visibility] = 0
  if (Object.keys(fields).length) expected[record.owner] = fields
  else delete expected[record.owner]
  assert.deepEqual(after.editor ?? {}, expected)
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!["history","cursor","revision","editor"].includes(key)) assert.deepEqual(after[key], before[key], key)
  }
  assert.equal(await eye().getAttribute("aria-checked"), String(shown))
  assert.equal(await eyeButton(record, shown).getAttribute("aria-pressed"), String(shown))
  assert.equal(await tree(record.owner).getAttribute("aria-selected"), "true")
  return after.revision
}

async function selectEye(id) {
  await tree(id).click()
  await search().fill("Editor Visibility")
  await eye().waitFor()
}

async function audit(owner, preset, parent) {
  await selectEye(owner)
  const record = {owner, preset, parent, name:await tree(owner).getAttribute("aria-label")}
  assert.equal(await eye().getAttribute("aria-checked"), "true")
  record.shown = await designRaster(page)
  record.hiddenRevision = await flag(record, false, "set", () => eyeButton(record, true).press("Space"))
  record.hidden = await designRaster(page)
  assert.notEqual(record.hidden, record.shown, owner + " has independently visible paint in this fixture")
  await flag(record, true, "set", () => button(page, "Undo").click(), -1)
  assert.equal(await designRaster(page), record.shown)
  await flag(record, false, "set", () => button(page, "Redo").click())
  assert.equal(await designRaster(page), record.hidden)
  record.resetRevision = await flag(record, true, "reset", () => button(panel(), resetName(record)).click())
  assert.equal(await designRaster(page), record.shown)
  await flag(record, false, "reset", () => button(page, "Undo").click(), -1)
  assert.equal(await designRaster(page), record.hidden)
  await flag(record, true, "reset", () => button(page, "Redo").click())
  assert.equal(await designRaster(page), record.shown)
  records.push(record)
  return record
}

async function fillStyle(record, label) {
  await search().fill("Fill Style")
  await panel().getByRole("combobox", {name:"Fill Style", exact:true}).press("Enter")
  await change(record.owner, "set", () => page.getByRole("option", {name:label, exact:true}).click())
}

async function insertOwner(parent, label) {
  await tree(parent).click()
  await button(page, "Add Element").click()
  const {entry} = await change(parent, "insert", () => elementOption(page,label).click())
  const owner = entry.element
  assert.equal(entry.after["core.instance"].parent, parent)
  await tree(owner).click()
  return owner
}

async function auditVisibility(owners, presets) {
  const shadow = main + "/highlight/shadow"
  await tree(shadow).click()
  await search().fill("Shadow Visible")
  await change(shadow, "set", () => panel().getByRole("switch", {name:"Shadow Visible", exact:true}).press("Space"))
  for (const {id} of owners) if (id !== main) await audit(id)

  let container
  for (const parentType of [main, "ContainerElement"]) {
    const parent = parentType === main ? main : container.owner
    for (const [preset, spec] of Object.entries(presets)) {
      if (spec.policy !== "public" || !spec.parents.includes(parentType)) continue
      const owner = await insertOwner(parent, spec.label)
      if (preset === "container" || preset === "image") await fillStyle({owner}, "Solid")
      const record = await audit(owner, preset, parent)
      if (preset === "container" && parent === main) {
        container = record
        await fillStyle(record, "Transparent")
      } else {
        await flag(record, false, "set", () => eye().press("Space"))
      }
    }
  }
  // Preserve individual flags for every owner, including children beneath masked parents.
  for (const record of records.filter(record => !record.preset || record === container)) {
    await selectEye(record.owner)
    await flag(record, false, "set", () => eye().press("Space"))
  }
  const masked = await lease.journal()
  const hidden = await designRaster(page)
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), masked)
  assert.equal(await designRaster(page), hidden)
  for (const record of records) {
    await selectEye(record.owner)
    assert.equal(await eye().getAttribute("aria-checked"), "false")
    record.reopenedReset = await flag(record, true, "reset", () => button(panel(), resetName(record)).click())
  }
  const restored = await lease.journal()
  const shown = await designRaster(page)
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), restored)
  assert.equal(await designRaster(page), shown)
  for (const record of records) {
    await selectEye(record.owner)
    assert.equal(await eye().getAttribute("aria-checked"), "true")
    assert.equal(await button(panel(), resetName(record)).count(), 0)
    evidence.checks.push({id:"owner-visibility-recovery", ...record, field:visibility, scope:"editor", state:"normal",
      options:["Off","On"], listedOptions:["Off","On"],
      verified:["control","effective-value","setter","single-commit","design","scoped-reset","undo-redo","reopen","sibling-preserved"]})
  }
}

async function lock(owner, value, action, delta = 1) {
  const name = await tree(owner).getAttribute("aria-label")
  const control = button(tree(owner).locator(".."), (value ? "Lock Element" : "Unlock Element") + " · " + name)
  const paint = await designRaster(page)
  const {before, after} = await change(owner, "lock", action ?? (() => control.press("Space")), delta)
  assert.equal(Boolean(after.editor?.[owner]?.["editor.lock"]), value)
  for (const key of ["overrides","originals","runtimeRevision","project","sharedDesigns"]) assert.deepEqual(after[key], before[key])
  assert.equal(await designRaster(page), paint)
}

async function assignOptions(owner) {
  await tree(owner).click()
  await page.getByRole("tab", {name:"Actions", exact:true}).click()
  const actions = page.getByRole("region", {name:"Selected actions"})
  await actions.getByRole("combobox", {name:"Action", exact:true}).click()
  await page.getByRole("option", {name:"Change Menu", exact:true}).click()
  await actions.getByRole("combobox", {name:"Target Screen", exact:true}).click()
  await change(owner, "behavior", () => page.getByRole("option", {name:"Options", exact:true}).click())
  await page.getByRole("tab", {name:"Properties", exact:true}).click()
}

async function auditInheritedLocks(owners, presets) {
  const enclosing = await insertOwner(main, presets.container.label)
  const inner = await insertOwner(enclosing, presets.container.label)
  const members = []
  let independent, linked
  for (const [preset, spec] of Object.entries(presets)) {
    if (spec.policy !== "public" || !spec.parents.includes("ContainerElement")) continue
    const id = await insertOwner(inner, spec.label)
    members.push(id)
    if (preset === "text") independent = id
    if (preset === "button") linked = id
  }
  await assignOptions(linked)
  // Capture the ordinary editability of each movable instance before applying its ancestor's lock.
  const editablePosition = new Set()
  for (const owner of [inner, ...members]) {
    await tree(owner).click()
    await search().fill("Position")
    const x = panel().locator('[data-property-id="layout.x"] [data-slot="number-field-input"]')
    if (await x.count() && await x.isEnabled()) editablePosition.add(owner)
    assert.equal(await tree(owner).getAttribute("draggable"), "true")
  }
  assert.ok(editablePosition.size > 0, "The fixture contains a movable owner with an editable X")
  await lock(independent, true)
  const groups = new Map()
  for (const part of ["backdrop", "highlight", "cursor"]) {
    const id = main + "/" + part
    groups.set(id, owners.map(owner => owner.id).filter(child => child.startsWith(id + "/")))
  }
  groups.set(enclosing, [inner, ...members])
  for (const owner of groups.keys()) {
    await lock(owner, true)
    await lock(owner, false, () => button(page, "Undo").click(), -1)
    await lock(owner, true, () => button(page, "Redo").click())
  }
  const bytes = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), bytes)
  for (const [parent, children] of groups) {
    for (const owner of children) {
      evidence.step = {inspectInherited:owner, parent}
      await tree(owner).click()
      const name = await tree(owner).getAttribute("aria-label")
      assert.equal(await button(tree(owner).locator(".."), "Unlock Element · " + name).isDisabled(), true)
      await search().fill("Editor Locked")
      const inherited = panel().getByRole("switch", {name:"Editor Locked", exact:true})
      assert.equal(await inherited.getAttribute("aria-checked"), "true")
      assert.equal(await inherited.isDisabled(), true)
      await search().fill("Name")
      assert.equal(await panel().getByRole("textbox", {name:"Instance Name", exact:true}).isDisabled(), true)
      assert.equal(await tree(owner).getAttribute("draggable"), "false")
      if (editablePosition.has(owner)) {
        await search().fill("Position")
        const x = panel().locator('[data-property-id="layout.x"] [data-slot="number-field-input"]')
        assert.ok(await x.isDisabled())
      }
      const before = await lease.journal()
      await tree(owner).press("F2")
      assert.equal(await page.getByRole("textbox", {name:"Rename " + name, exact:true}).count(), 0)
      await tree(owner).press("Delete")
      await canvas().press("ArrowRight")
      await tree(owner).click()
      assert.deepEqual(await lease.journal(), before)
      await selectEye(owner)
      const record = {owner, name}
      await flag(record, false, "set", () => eye().press("Space"))
      await flag(record, true, "set", () => eye().press("Space"))
      assert.ok(await button(tree(owner).locator(".."), "Unlock Element · " + name).isDisabled())
      evidence.checks.push({id:"inherited-lock", owner, parent, independentlyLocked:owner === independent,
        field:"editor.lock", scope:"editor", state:"normal", geometryProtected:editablePosition.has(owner),
        verified:["inherited name and lock protection","hierarchy drag unavailable","Delete and canvas nudge leave journal unchanged",
          "independently writable editor visibility","reconnect with enclosing lock"]})
    }
  }
  const beforeNavigation = await lease.journal()
  await tree(linked).press("Shift+F10")
  await page.getByRole("menuitem", {name:"Open Assigned Screen", exact:true}).press("Enter")
  await page.locator('[role=tab][data-screen-id="MENUPAGE_OPTIONS"][aria-selected=true]').waitFor()
  await tree(linked).press("Enter")
  assert.deepEqual(await lease.journal(), beforeNavigation)
  evidence.checks.push({id:"locked-navigation", owner:linked, target:"MENUPAGE_OPTIONS"})
  for (const owner of groups.keys()) await lock(owner, false)
  await tree(independent).click()
  await search().fill("Name")
  assert.ok(await panel().getByRole("textbox", {name:"Instance Name", exact:true}).isDisabled())
  await lock(independent, false)
  const restored = await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(), restored)
  for (const children of groups.values()) {
    for (const owner of children) {
      await tree(owner).click()
      await search().fill("Name")
      assert.ok(await panel().getByRole("textbox", {name:"Instance Name", exact:true}).isEnabled())
    }
  }
}

try {
  await open()
  await page.getByLabel("Search Elements", {exact:true}).fill("")
  const owners = await inspectMainMenuOwners(page)
  assert.equal(owners.length, 17)
  await page.getByLabel("Search Elements", {exact:true}).fill(main)
  const presets = JSON.parse(await fs.readFile(new URL("../../resources/catalogue/element-presets.json", import.meta.url), "utf8"))
  if (path.basename(output, ".json") === "main-menu-inherited-locks") await auditInheritedLocks(owners, presets)
  else await auditVisibility(owners, presets)
  evidence.outcome = "Passed"
  delete evidence.step
} catch (error) {
  evidence.failure = String(error.stack ?? error)
  evidence.completedOwners = records.map(record => record.owner)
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
