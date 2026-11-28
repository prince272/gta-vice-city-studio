import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, elementOption, chooseZoom, designRaster, editorFailure, expectedNumber, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"
import {focusInlineEdge} from "./edge-editor.mjs"

const output = process.argv[2], profile = path.join(path.dirname(output), "arranging-containers-profile")
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence), lease = privateAuthoringLease(output, "main-menu-container-surface")
const screen = "MENUPAGE_START_MENU"
const palette = [[36, 183, 112, 255], [219, 54, 166, 255], [51, 103, 222, 255]]
const free = [[6, 10], [68, 22], [22, 56]]
const width = 40, height = 20
let page
const tree = id => page.locator('[data-instance-id="' + id + '"]')
const choiceText = async locator => (await locator.innerText()).replace(/\s*▼\s*$/, "").trim()
const props = () => page.getByRole("region", {name:"Selected properties"})
const input = label => props().getByLabel(label, {exact:true})
const field = key => props().locator('[data-property-id="' + key + '"]')
const canvas = () => page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
const search = label => props().getByLabel("Search Properties").fill(label)

async function expand(id) {
  if (await tree(id).getAttribute("aria-expanded") === "false") await tree(id).locator(".disclosure").click()
}

async function launch() {
  page = await editor.launch(profile)
  await lease.connect(page)
  await canvas().waitFor()
  await expand(screen)
}

async function select(id, query = "") {
  await tree(id).click()
  await until(async () => await tree(id).getAttribute("aria-selected") === "true", "Select " + id)
  await search(query)
}

async function commit(label, command, act, owners, step = 1) {
  const before = await lease.store()
  evidence.step = label
  await act()
  const result = await until(async () => {
    const state = await lease.store()
    assert.ok(state.revision <= before.revision + 1, label + " wrote more than one revision")
    return state.revision === before.revision + 1 && state
  }, label)
  assert.equal(result.cursor, before.cursor + step)
  const event = result.history[Math.min(before.cursor, result.cursor)]
  assert.equal(event.command, command)
  // Flow repositions children inside the presenter. Their explicit journal coordinates survive.
  for (const id of new Set([...Object.keys(before.overrides), ...Object.keys(result.overrides)])) {
    if (owners.includes(id) || command === "insert" && id === event.element) continue
    assert.deepEqual(result.overrides[id], before.overrides[id], "Preserve authored owner " + id)
  }
  assert.deepEqual(result.project ?? {}, before.project ?? {})
  await until(async () => await canvas().getAttribute("data-design-revision") === String(result.revision), "Render " + label)
  evidence.checks.push({action:label, command, owners, revision:result.revision})
  return result
}

async function insert(parent, label) {
  await select(parent)
  await button(page, "Add Element").click()
  const state = await commit("Insert " + label + " under " + parent, "insert",
    () => elementOption(page,label).click(), [])
  const id = state.history[state.cursor - 1].element
  assert.equal(state.overrides[id]["core.instance"].parent, parent)
  assert.equal(state.overrides[id]["core.instance"].preset, label.toLowerCase())
  await expand(parent)
  await tree(id).click()
  return id
}

async function setNumber(id, key, label, typed, expected = typed) {
  await select(id, label)
  const value = input(label)
  if (await value.inputValue() === expectedNumber(expected)) return
  const state = await commit("Set " + label + " on " + id, "set", async () => {
    await value.fill(String(typed))
    await value.press("Enter")
  }, [id])
  const own = state.overrides[id]
  assert.equal(own[key] ?? own["core.instance"].creation[key], expected)
  await until(async () => await value.inputValue() === expectedNumber(expected), "Displayed " + label)
}

async function tint(id, index) {
  await select(id, "Fill Style")
  const style = field("surface.fill").getByRole("combobox", {name:"Fill Style", exact:true})
  if ((await style.innerText()).trim() !== "Solid") {
    await commit("Enable optional surface for child " + index, "set", async () => {
      await style.press("Enter")
      await page.getByRole("option", {name:"Solid", exact:true}).click()
    }, [id])
  }
  await select(id, "Fill Colour")
  await button(props(), "Fill Colour").click()
  const hex = page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox", {name:"Hex", exact:true})
  const colour = palette[index]
  await commit("Identify child " + index + " by its fill", "set", async () => {
    await hex.fill(colour.map(c => c.toString(16).padStart(2, "0")).join(""))
    await hex.press("Enter")
  }, [id])
  if (await hex.isVisible()) await hex.press("Escape")
}

async function choose(id, key, label, option, value) {
  await select(id, label)
  const buttonChoice = button(field(key), option)
  if (await buttonChoice.getAttribute("aria-pressed") === "true") return
  const state = await commit("Choose " + option + " for " + id, "set", () => buttonChoice.press("Space"), [id])
  const own = state.overrides[id]
  assert.equal(own[key] ?? own["core.instance"].creation[key], value)
  assert.equal(await buttonChoice.getAttribute("aria-pressed"), "true")
}

async function sample(id) {
  await select(id)
  return page.locator('.design-selection[data-owner="' + id + '"]').evaluate(outline => {
    const canvas = document.querySelector("canvas.design-surface")
    const rect = canvas.getBoundingClientRect(), box = outline.getBoundingClientRect()
    const px = (box.left - rect.left + box.width / 2) * canvas.width / rect.width
    const py = (box.top - rect.top + box.height / 2) * canvas.height / rect.height
    return {
      x:(box.left - rect.left) * canvas.width / rect.width,
      y:(box.top - rect.top) * canvas.height / rect.height,
      width:box.width * canvas.width / rect.width, height:box.height * canvas.height / rect.height,
      rgba:Array.from(canvas.getContext("2d").getImageData(Math.floor(px), Math.floor(py), 1, 1).data),
    }
  })
}


function assertBox(actual, expected, label) {
  for (const [i, key] of ["x", "y", "width", "height"].entries()) {
    assert.ok(Math.abs(actual[key] - expected[i]) < 0.08, label + " " + key + " = " + actual[key] + ", expected " + expected[i])
  }
}

async function geometry(fixture, expected, label) {
  const measured = []
  for (const [i, child] of fixture.children.entries()) {
    const box = await sample(child)
    const [w, h] = fixture.childSizes?.[i] ?? [width, height]
    assertBox(box, [fixture.x + expected[i][0], fixture.y + expected[i][1], w, h], label + " child " + i)
    assert.deepEqual(box.rgba, palette[i], "The rendered surface coincides with the selected child")
    measured.push(box)
  }
  evidence.checks.push({action:label, owner:fixture.parent, children:fixture.children, measured})
}

async function reject(id, label, text) {
  await select(id, label)
  const bytes = await lease.journal(), hash = await designRaster(page), control = input(label)
  await control.fill(text)
  assert.equal(await control.getAttribute("aria-invalid"), "true")
  await control.press("Enter")
  await control.press("Escape")
  assert.deepEqual(await lease.journal(), bytes)
  assert.equal(await designRaster(page), hash)
}

async function build(label, x, y) {
  const parent = await insert(screen, label)
  await setNumber(parent, "layout.x", "X", x)
  await setNumber(parent, "layout.y", "Y", y)
  if (label === "Container") {
    await setNumber(parent, "layout.width", "Width", 160)
    await setNumber(parent, "layout.height", "Height", 90)
  }
  const children = []
  for (const [i, [cx, cy]] of free.entries()) {
    const id = await insert(parent, "Container")
    children.push(id)
    await setNumber(id, "layout.x", "X", cx)
    await setNumber(id, "layout.y", "Y", cy)
    await setNumber(id, "layout.width", "Width", width)
    await setNumber(id, "layout.height", "Height", height)
    await select(id, "Fill Style")
    await commit("Enable optional surface for child " + i, "set", async () => {
      await field("surface.fill").getByRole("combobox", {name:"Fill Style", exact:true}).press("Enter")
      await page.getByRole("option", {name:"Solid", exact:true}).click()
    }, [id])
    await tint(id, i)
  }
  return {parent, children, x, y}
}


async function axisPolicy(id, axis, choice, expected) {
  const label = axis + " Policy"
  const key = "layout." + axis.toLowerCase() + "Policy"
  await select(id, label)
  const trigger = field(key).getByRole("combobox", {name:label, exact:true})
  const current = await lease.store()
  const saved = current.overrides[id]?.[key] ?? current.overrides[id]?.["core.instance"]?.creation?.[key]
  if (saved === expected) {
    await until(async () => await choiceText(trigger) === choice, label + " reflects its saved value")
    return
  }
  assert.notEqual(await choiceText(trigger), choice, label + " changed policy needs a journal edit")
  await trigger.press("Enter")
  const state = await commit("Set " + label + " to " + choice, "set", () =>
    page.getByRole("option", {name:choice, exact:true}).click(), [id])
  assert.equal(state.overrides[id][key] ?? state.overrides[id]["core.instance"].creation[key], expected)
  await until(async () => await choiceText(trigger) === choice, label)
}

async function openPadding(id) {
  await select(id)
  const toggle = button(props(), "Padding")
  if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click()
  assert.equal(await toggle.getAttribute("aria-expanded"), "true")
  return toggle
}

function paddingMode(mode) {
  return button(props().getByRole("group", {name:"Padding view", exact:true}), mode)
}

const edges = ["Left", "Top", "Right", "Bottom"]

async function checkSides(values) {
  assert.equal(await paddingMode("Sides").getAttribute("aria-pressed"), "true")
  for (const [index, edge] of edges.entries()) {
    assert.equal(await input("Padding " + edge).inputValue(), expectedNumber(values[index]))
  }
}

async function checkAxes() {
  assert.equal(await paddingMode("Axes").getAttribute("aria-pressed"), "true")
  for (const axis of ["Horizontal", "Vertical"]) {
    const control = input("Padding " + axis)
    assert.equal(await control.inputValue(), "")
    assert.equal(await control.getAttribute("placeholder"), "Mixed")
  }
}

async function anchoredGeometry(fixture, positions, parentHeight, label) {
  const parent = await sample(fixture.parent)
  assertBox(parent, [fixture.x, fixture.y, 160, parentHeight], label + " parent")
  await search("Width Policy")
  assert.equal(await input("Width").inputValue(), "160")
  assert.equal((await input("Height").textContent()).trim(), expectedNumber(parentHeight))
  assert.equal(await choiceText(input("Width Policy")), "Fixed")
  assert.equal(await choiceText(input("Height Policy")), "Hug Contents")
  await geometry(fixture, positions, label)
  evidence.checks.at(-1).measuredParent = parent
}

async function paddingViews(fixture, values) {
  const {parent} = fixture
  const toggle = await openPadding(parent)
  await paddingMode("Sides").click()
  const before = await lease.journal(), pixels = await designRaster(page)
  await checkSides(values)
  await toggle.press("Space")
  assert.equal(await toggle.getAttribute("aria-expanded"), "false")
  await toggle.press("Space")
  assert.equal(await toggle.getAttribute("aria-expanded"), "true")
  await checkSides(values)
  await paddingMode("Axes").press("Space")
  await checkAxes()
  const editor = await focusInlineEdge(page, props(), "Padding", "Left")
  for (const [i, side] of edges.entries()) {
    assert.equal(await editor.panel.getByLabel("Padding " + side, {exact:true}).inputValue(), expectedNumber(values[i]))
  }
  assert.equal(await editor.panel.getByLabel("Padding Horizontal", {exact:true}).count(), 0)
  await editor.close()
  await toggle.press("Enter")
  await paddingMode("Axes").press("Space")
  await checkAxes()
  await paddingMode("Sides").press("Space")
  await checkSides(values)
  assert.deepEqual(await lease.journal(), before)
  assert.equal(await designRaster(page), pixels)
  evidence.checks.push({action:"Padding disclosure and both views preserve the four sides and rendered layout", owner:parent, values})
}

async function childMargin(fixture) {
  const child = fixture.children[0]
  await select(child, "Margin")
  const baseline = await lease.store()
  const editor = await focusInlineEdge(page, props(), "Margin", "Top")
  const changed = await commit("Use a negative top Margin in parent flow", "set", async () => {
    await editor.input.fill("-3.25")
    await editor.input.press("Enter")
  }, [child])
  assert.deepEqual(changed.overrides[child], {...baseline.overrides[child], "layout.marginTop":-3.25})
  await editor.panel.screenshot({path:path.join(path.dirname(output),"margin-editor.png")})
  await editor.close()
  await anchoredGeometry(fixture, [[108, 1.75], [88, 27.75]], 66.75, "Negative Margin reduces the child's flow allocation")
  await select(child, "Margin")
  const diagram = props().getByRole("img", {name:/Margin box compared to visual bounds.*Schematic/})
  const reading = "Margin box 40 × 16.75 px"
  await until(async () => (await diagram.getAttribute("aria-label")).includes(reading) &&
    await props().locator(".edge-dimensions").innerText()===reading && await diagram.evaluate(node => {
      const element = node.querySelector(".edge-element").getBoundingClientRect(), margin = node.querySelector(".edge-area").getBoundingClientRect()
      return margin.top>element.top+8 && Math.abs(margin.bottom-element.bottom)<1
    }), "A negative top margin contracts the allocation and preserves the bottom edge")
  const resetEditor = await focusInlineEdge(page, props(), "Margin", "Top")
  const reset = await commit("Reset the child's top Margin", "reset", () =>
    button(resetEditor.panel, "Reset Margin Top to Creation Defaults").click(), [child])
  assert.deepEqual(reset.overrides, baseline.overrides)
  await resetEditor.close()
}

async function anchoredColumn() {
  const parent = await insert(screen, "Container")
  const x = 230, y = 101, childSizes = [[40, 20], [60, 30]], children = []
  await setNumber(parent, "layout.x", "X", x)
  await setNumber(parent, "layout.y", "Y", y)
  await axisPolicy(parent, "Width", "Fixed", 1)
  await setNumber(parent, "layout.width", "Width", 160)
  for (const [i, [w, h]] of childSizes.entries()) {
    const id = await insert(parent, "Container")
    children.push(id)
    await setNumber(id, "layout.width", "Width", w)
    await setNumber(id, "layout.height", "Height", h)
    await tint(id, i)
  }
  const fixture = {parent, children, x, y, childSizes}
  await choose(parent, "layout.flow", "Flow", "Column", 1)
  await axisPolicy(parent, "Height", "Hug Contents", 0)
  await choose(parent, "layout.childAlignment", "Child Alignment", "Top Right", 2)
  await openPadding(parent)
  await paddingMode("Sides").click()
  for (const [i, side] of edges.entries()) await setNumber(parent, "layout.padding" + side, "Padding " + side, [8, 5, 12, 9][i])
  await setNumber(parent, "layout.gap", "Gap", 6)
  await anchoredGeometry(fixture, [[108, 5], [88, 31]], 70, "Prompt Column with asymmetric padding and Gap 6")
  await childMargin(fixture)
  await anchoredGeometry(fixture, [[108, 5], [88, 31]], 70, "Reset Margin restores the child and sibling allocations")
  await paddingViews(fixture, [8, 5, 12, 9])
  const initialPaint = await designRaster(page)
  await setNumber(parent, "layout.paddingRight", "Padding Right", 16)
  await anchoredGeometry(fixture, [[104, 5], [84, 31]], 70, "Right 16 moves both children four pixels left")
  const insetPaint = await designRaster(page)
  assert.notEqual(insetPaint, initialPaint)
  await setNumber(parent, "layout.gap", "Gap", 10)
  await anchoredGeometry(fixture, [[104, 5], [84, 35]], 74, "Gap 10 grows the Hug parent and moves only the second child down")
  const finalPaint = await designRaster(page)
  assert.notEqual(finalPaint, insetPaint)
  await paddingViews(fixture, [8, 5, 16, 9])
  await openPadding(parent)
  await paddingMode("Axes").press("Space")
  await checkAxes()
  const beforeAxis = await lease.store()
  const both = await commit("Set both horizontal edges to 7.25", "set-fields", async () => {
    const control = input("Padding Horizontal")
    await control.fill("7.25")
    await control.press("Enter")
  }, [parent])
  const expected = structuredClone(beforeAxis.overrides)
  expected[parent]["layout.paddingLeft"] = 7.25
  expected[parent]["layout.paddingRight"] = 7.25
  assert.deepEqual(both.overrides, expected)
  assert.equal(await input("Padding Horizontal").inputValue(), "7.25")
  const undone = await commit("Undo the single horizontal padding transaction", "set-fields",
    () => button(page, "Undo").click(), [parent], -1)
  assert.deepEqual(undone.overrides, beforeAxis.overrides)
  await checkAxes()
  await paddingMode("Sides").press("Space")
  await checkSides([8, 5, 16, 9])
  const beforeReset = await lease.store()
  const reset = await commit("Reset only Padding Right on the authored Column", "reset",
    () => button(props(), "Reset Padding Right to Creation Defaults").click(), [parent])
  const originalSide = structuredClone(beforeReset.overrides)
  delete originalSide[parent]["layout.paddingRight"]
  assert.deepEqual(reset.overrides, originalSide)
  await checkSides([8, 5, 0, 9])
  const restored = await commit("Undo the selected side reset", "reset", () => button(page, "Undo").click(), [parent], -1)
  assert.deepEqual(restored.overrides, beforeReset.overrides)
  await anchoredGeometry(fixture, [[104, 5], [84, 35]], 74, "Undo restores authored Right without changing other sides or Gap")
  assert.equal(await designRaster(page), finalPaint)
  return fixture
}

async function flow(fixture) {
  const {parent, children} = fixture
  await select(parent, "Flow")
  assert.equal(await button(field("layout.flow"), "Free").getAttribute("aria-pressed"), "true")
  await search("Gap")
  assert.equal(await input("Gap").count(), 0)
  await geometry(fixture, free, "Free restores the three explicit positions")
  const initial = await designRaster(page)
  await choose(parent, "layout.flow", "Flow", "Column", 1)
  await choose(parent, "layout.childAlignment", "Child Alignment", "Top Left", 0)
  await setNumber(parent, "layout.gap", "Gap", 6.126, 6.13)
  await reject(parent, "Gap", "-Infinity")
  const column = [[0, 0], [0, 26.13], [0, 52.26]]
  await geometry(fixture, column, "Column uses one fixed gap between ordered children")
  await choose(parent, "layout.flow", "Flow", "Row", 2)
  const row = [[0, 0], [46.13, 0], [92.26, 0]]
  await geometry(fixture, row, "Row uses horizontal gaps")
  await select(children[1], "Ignore Auto Layout")
  await commit("Keep the middle child's explicit position", "set", () =>
    props().getByRole("switch", {name:"Ignore Auto Layout", exact:true}).press("Space"), [children[1]])
  await geometry(fixture, [[0, 0], free[1], [46.13, 0]], "Absolute child keeps its free coordinates outside the row spacing calculation")
  await select(children[1], "Ignore Auto Layout")
  await commit("Restore flow participation", "reset", () => button(props(), "Reset Ignore Auto Layout to Creation Defaults").click(), [children[1]])
  await geometry(fixture, row, "Restored middle child participates in the row")
  await select(children[2], "Visual Order")
  const order = input("Visual Order")
  assert.equal(await order.inputValue(), "2")
  await commit("Move the last sibling to the front of the row", "hierarchy", async () => {
    await order.fill("0")
    await order.press("Enter")
  }, [])
  await geometry(fixture, [row[1], row[2], row[0]], "Participating children follow stored order")
  await commit("Undo sibling order", "hierarchy", () => button(page, "Undo").click(), [], -1)
  await geometry(fixture, row, "Undo restored the former row order")

  await choose(parent, "layout.flow", "Flow", "Grid", 3)
  await setNumber(parent, "layout.gridColumns", "Columns", 3)
  await setNumber(parent, "layout.gridColumns", "Columns", 2)
  await setNumber(parent, "layout.columnGap", "Column Gap", 9.5)
  await setNumber(parent, "layout.rowGap", "Row Gap", 4.75)
  await reject(parent, "Columns", "1.5")
  await reject(parent, "Columns", "0")
  const grid = [[0, 0], [49.5, 0], [0, 24.75]]
  await geometry(fixture, grid, "Two content-width grid tracks with independent gaps")
  const gridPaint = await designRaster(page)
  await select(parent, "Flow")
  await commit("Reset flow at the selected container", "reset", () => button(props(), "Reset Flow to Creation Defaults").click(), [parent])
  await geometry(fixture, free, "Reset restored authored free poses")
  assert.equal(await designRaster(page), initial)
  await commit("Undo Flow Reset", "reset", () => button(page, "Undo").click(), [parent], -1)
  await geometry(fixture, grid, "Undo restored grid geometry")
  assert.equal(await designRaster(page), gridPaint)
  await commit("Redo Flow Reset", "reset", () => button(page, "Redo").click(), [parent])
  await geometry(fixture, free, "Redo restored free poses")
  assert.equal(await designRaster(page), initial)
}

const wrappedColumn = [[0, 0], [0, 45], [47, 0]]

async function wrap(fixture) {
  const {parent} = fixture
  await select(parent, "Wrap")
  assert.equal(await props().getByRole("switch", {name:"Wrap", exact:true}).count(), 0)
  await choose(parent, "layout.flow", "Flow", "Row", 2)
  await setNumber(parent, "layout.gap", "Gap", -8)
  await geometry(fixture, [[0, 0], [32, 0], [64, 0]], "Signed gap overlaps the participating layout boxes")
  await setNumber(parent, "layout.gap", "Gap", 25)
  await select(parent, "Wrap")
  const control = props().getByRole("switch", {name:"Wrap", exact:true})
  assert.equal(await control.getAttribute("aria-checked"), "false")
  assert.equal(await input("Wrap Gap").count(), 0)
  const enabled = await commit("Enable Wrap via the keyboard", "set", () => control.press("Space"), [parent])
  assert.equal(enabled.overrides[parent]["layout.wrap"], 1)
  await setNumber(parent, "layout.wrapGap", "Wrap Gap", 7)
  await reject(parent, "Wrap Gap", "-1")
  await geometry(fixture, [[0, 0], [65, 0], [0, 27]], "Row Wrap starts a new line at the configured cross gap")
  const beforeColumn = (await lease.store()).overrides
  await choose(parent, "layout.flow", "Flow", "Column", 1)
  await geometry(fixture, wrappedColumn, "Column Wrap starts a new column at the configured cross gap")
  const undone = await commit("Undo the direction change with Wrap enabled", "set", () => button(page, "Undo").click(), [parent], -1)
  assert.deepEqual(undone.overrides, beforeColumn)
  await geometry(fixture, [[0, 0], [65, 0], [0, 27]], "Undo restores the wrapped row")
  await commit("Redo the wrapped column", "set", () => button(page, "Redo").click(), [parent])
  await select(parent, "Wrap")
  const beforeReset = (await lease.store()).overrides
  await commit("Reset Wrap to its creation default", "reset", () =>
    button(props(), "Reset Wrap to Creation Defaults").click(), [parent])
  await search("Wrap Gap")
  assert.equal(await input("Wrap Gap").count(), 0)
  const undoReset = await commit("Undo Wrap Reset", "reset", () => button(page, "Undo").click(), [parent], -1)
  assert.deepEqual(undoReset.overrides, beforeReset)
  await geometry(fixture, wrappedColumn, "Undo Reset restores the wrapped column")
}

async function nestedWrap(fixture) {
  const child = await insert(fixture.parent, "Container")
  for (let index = 0; index < 3; index++) {
    const item = await insert(child, "Container")
    await setNumber(item, "layout.width", "Width", 60)
    await setNumber(item, "layout.height", "Height", 10)
  }
  await choose(child, "layout.flow", "Flow", "Row", 2)
  await axisPolicy(child, "Width", "Fill Container", 2)
  await axisPolicy(child, "Height", "Hug Contents", 0)
  await setNumber(child, "layout.gap", "Gap", 10)
  await select(child, "Wrap")
  await commit("Enable Wrap on the nested Fill-width Row", "set", () =>
    props().getByRole("switch", {name:"Wrap", exact:true}).press("Space"), [child])
  await setNumber(child, "layout.wrapGap", "Wrap Gap", 7)
  await select(child, "Visual Order")
  await commit("Move the nested Row before the second Column child", "hierarchy", async () => {
    const order = input("Visual Order")
    await order.fill("1")
    await order.press("Enter")
  }, [])
  const parent = await sample(fixture.parent), nested = await sample(child), following = await sample(fixture.children[1])
  assertBox(parent, [fixture.x, fixture.y, 160, 111], "Hug parent measures the allocated Row")
  assertBox(nested, [fixture.x + 8, fixture.y + 35, 136, 27], "Nested Row wraps after its Fill allocation")
  assertBox(following, [fixture.x + 84, fixture.y + 72, 60, 30], "Following child uses the resolved height")
  evidence.checks.push({action:"Nested Wrap resolves Fill before sizing the Hug parent and placing the following child",
    owner:fixture.parent, child, parent, nested, following})
}

try {
  await launch()
  await chooseZoom(page, 75)
  const focus = await canvas().getAttribute("data-focus-order")
  const fixture = await build("Container", 56, 265)
  await flow(fixture)
  await wrap(fixture)
  assert.equal(await canvas().getAttribute("data-focus-order"), focus)
  const anchored = await anchoredColumn()
  assert.equal(await canvas().getAttribute("data-focus-order"), focus)
  const finalRaster = await designRaster(page), bytes = await lease.journal()
  await editor.close()
  await launch()
  await expand(fixture.parent)
  await geometry(fixture, wrappedColumn, "Reopened the wrapped column with the same child identities")
  await select(fixture.parent, "Wrap")
  assert.equal(await props().getByRole("switch", {name:"Wrap", exact:true}).getAttribute("aria-checked"), "true")
  assert.equal(await input("Wrap Gap").inputValue(), "7")
  await expand(anchored.parent)
  await anchoredGeometry(anchored, [[104, 5], [84, 35]], 74, "Reopened the Prompt fixture with both original child identities")
  await paddingViews(anchored, [8, 5, 16, 9])
  assert.equal(await canvas().getAttribute("data-focus-order"), focus)
  assert.deepEqual(await lease.journal(), bytes)
  assert.equal(await designRaster(page), finalRaster)
  await nestedWrap(anchored)
  assert.equal(await canvas().getAttribute("data-focus-order"), focus)
  evidence.outcome = "Passed"
} catch (error) {
  evidence.error = String(error.stack ?? error)
  evidence.diagnostic = await editorFailure(page).catch(String)
  if (page && !page.isClosed()) await page.screenshot({path:path.join(path.dirname(output), "container-flow-failure.png")}).catch(() => {})
} finally {
  try { await editor.close() } catch (error) { evidence.closeError = String(error); evidence.outcome = "Failed" }
  try { await lease.close() } catch (error) { evidence.cleanupError = String(error); evidence.outcome = "Failed" }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
if (evidence.outcome !== "Passed") process.exitCode = 1
