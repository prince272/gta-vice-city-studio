import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, elementOption, designRaster, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = process.argv[2]
const profile = path.join(path.dirname(output), "panel-profile")
const main = "MENUPAGE_START_MENU"
const evidence = {outcome:"Failed", checks:[], gameplaySessionsStarted:null}
const lease = privateAuthoringLease(output, "main-menu-container-surface")
const editor = stoppedEditor(evidence)
let page

const tree = id => page.locator('[data-instance-id="' + id + '"]')
const properties = () => page.getByRole("region", {name:"Selected properties"})
const search = label => properties().getByLabel("Search Properties").fill(label)
const field = label => properties().getByLabel(label, {exact:true})
const canvas = () => page.locator("canvas.design-surface[data-drawn=true]")
const raster = () => designRaster(page)
const same = (expected, label) => until(async () => await raster() === expected, label)
const changed = (before, label) => until(async () => {
  const next = await raster()
  return before !== next && next
}, label)

async function expand(id) {
  const item = tree(id)
  if (await item.getAttribute("aria-expanded") === "false") await item.locator(".disclosure").click()
}

async function launch() {
  page = await editor.launch(profile)
  await lease.connect(page)
  await canvas().waitFor()
  await expand(main)
}

async function transaction(label, command, act, step = 1) {
  evidence.step = label
  const before = await lease.store()
  await act()
  const after = await until(async () => {
    const saved = await lease.store()
    assert.ok(saved.revision <= before.revision + 1, label + " created more than one revision")
    return saved.revision === before.revision + 1 && saved
  }, label)
  assert.equal(after.cursor, before.cursor + step)
  const event = after.history[Math.min(before.cursor, after.cursor)]
  assert.equal(event.command, command)
  assert.deepEqual(after.project ?? {}, before.project ?? {})
  await until(async () => await canvas().getAttribute("data-design-revision") === String(after.revision), "Paint " + label)
  evidence.checks.push({action:label, command, owner:event.element, field:event.field, revision:after.revision})
  return after
}

async function insertContainer(parent) {
  await button(page, "Add Element").click()
  const state = await transaction("Add a Container under " + parent, "insert",
    () => elementOption(page,"Container").click())
  const id = state.history[state.cursor - 1].element
  const instance = state.overrides[id]["core.instance"]
  assert.equal(instance.preset, "container")
  assert.equal(instance.parent, parent)
  await expand(parent)
  await tree(id).click()
  await page.locator('.design-selection[data-owner="' + id + '"]').waitFor()
  return {id, baseline:instance.creation}
}

// Check every persisted override, including sibling properties and other instances.
async function edit(id, key, value, label, act, command = "set", step = 1) {
  const before = await lease.store()
  const expected = structuredClone(before.overrides)
  if (value === undefined || command === "set" && value === expected[id]["core.instance"].creation[key]) delete expected[id][key]
  else expected[id][key] = value
  const state = await transaction(label, command, act, step)
  assert.deepEqual(state.overrides, expected, label)
}

async function number(id, key, label, text, stored) {
  await search(label)
  const input = field(label)
  await edit(id, key, stored, "Set " + label, async () => {
    await input.fill(String(text))
    await input.press("Enter")
  })
}

async function choose(id, key, label, option, value) {
  await search(label)
  await field(label).press("Enter")
  await edit(id, key, value, "Choose " + option + " for " + label,
    () => page.getByRole("option", {name:option, exact:true}).click())
}

async function clipContent(id) {
  await search("Clip content")
  await edit(id, "layout.overflow", 1, "Clip descendants", () => properties().getByRole("checkbox", {name:"Clip content", exact:true}).check())
}

async function toggle(id, key, label, value) {
  await search(label)
  await edit(id, key, value, "Toggle " + label, () => properties().getByRole("switch", {name:label, exact:true}).press("Space"))
}

async function colour(id, key, label, rgba) {
  await search(label)
  await button(properties(), label).click()
  const input = page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox", {name:"Hex", exact:true})
  await edit(id, key, rgba, "Set " + label, async () => {
    await input.fill(rgba.map(channel => channel.toString(16).padStart(2, "0")).join(""))
    await input.press("Enter")
  })
  if (await input.isVisible()) await input.press("Escape")
}

async function reset(id, key, label, buttonLabel = label) {
  await search(label)
  await edit(id, key, undefined, "Reset " + label, () => button(properties(), "Reset " + buttonLabel + " to Creation Defaults").click(), "reset")
}

async function resetCycle(id, key, label, before, edited, buttonLabel = label) {
  const value = (await lease.store()).overrides[id][key]
  await reset(id, key, label, buttonLabel)
  await same(before, label + " Reset pixels")
  await edit(id, key, value, "Undo " + label + " Reset", () => button(page, "Undo").click(), "reset", -1)
  await same(edited, label + " Undo pixels")
  await edit(id, key, undefined, "Redo " + label + " Reset", () => button(page, "Redo").click(), "reset")
  await same(before, label + " Redo pixels")
}

async function invalidNumber(label, text) {
  evidence.step = "Reject " + label + " " + text
  await search(label)
  const input = field(label), bytes = await lease.journal(), paint = await raster()
  await input.fill(String(text))
  assert.equal(await input.getAttribute("aria-invalid"), "true")
  await input.press("Enter")
  await input.press("Escape")
  assert.deepEqual(await lease.journal(), bytes)
  await same(paint, "Invalid " + label + " kept committed pixels")
  evidence.checks.push({action:evidence.step, revision:(await lease.store()).revision})
}

// Known menu-space probes stay independent of the selection overlay and its transforms.
async function sampleAt(x, y) {
  return canvas().evaluate((node, point) => {
    const px = Math.floor(node.width / 2 + (point.x - 320) * node.height / 480)
    const py = Math.floor(point.y * node.height / 448)
    return Array.from(node.getContext("2d").getImageData(px, py, 1, 1).data)
  }, {x, y})
}

async function canvasPoint(x, y) {
  return canvas().evaluate((node, point) => {
    const rect = node.getBoundingClientRect()
    return {x:rect.width * (0.5 + (point.x - 320) * node.height / (480 * node.width)),
      y:rect.height * point.y / 448}
  }, {x,y})
}

async function surfaceAndGeometry(container) {
  const {id, baseline} = container
  assert.equal(baseline["surface.fill"], 0)
  assert.deepEqual(baseline["surface.color"], [255, 255, 255, 255])
  assert.equal(baseline["surface.corner"], 0)
  assert.equal(baseline["surface.radius"], 0)
  assert.equal(baseline["surface.border"], 0)
  assert.equal(baseline["layout.overflow"], 0)
  assert.equal(baseline["image.fit"], 0)
  const original = await raster()
  const left = baseline["layout.x"], top = baseline["layout.y"]
  const centre = () => sampleAt(left + baseline["layout.width"] / 2, top + baseline["layout.height"] / 2)
  const exterior = await sampleAt(left - 10, top + 30)
  await search("Fill Style")
  assert.equal((await field("Fill Style").innerText()).trim(), "Transparent", "new Containers have no visual surface")
  await field("Fill Style").press("Enter")
  assert.equal(await page.getByRole("option", {name:"Image", exact:true}).getAttribute("aria-disabled"), "true")
  await edit(id, "surface.fill", 1, "Enable the optional solid surface", () => page.getByRole("option", {name:"Solid", exact:true}).click())
  const solidSurface = await changed(original, "Optional solid Container surface")
  assert.deepEqual(await centre(), [255,255,255,255])
  await number(id, "layout.width", "Width", 420, 420)
  const wide = await changed(solidSurface, "Width changed the visible Container geometry")
  await resetCycle(id, "layout.width", "Width", solidSurface, wide, "Size Width")
  await resetCycle(id, "surface.fill", "Fill Style", original, solidSurface)

  await search("Background Image")
  const image = properties().getByRole("combobox", {name:"Background Image", exact:true})
  await image.fill("Background")
  await edit(id, "surface.backImage", "FRONTEN1/background", "Assign installed Background artwork",
    () => page.getByRole("option", {name:"Background", exact:true}).click())
  await same(original, "Dormant artwork kept Solid fill")
  await choose(id, "surface.fill", "Fill Style", "Image", 2)
  const textured = await changed(original, "Installed image painted")
  for (const [option, value] of [["Fit", 1], ["Fill/Crop", 2], ["Center", 3], ["Tile", 4]]) {
    await choose(id, "image.fit", "Image Fit", option, value)
    await changed(textured, option + " produced different sampling from Stretch")
  }
  const tiled = await raster()
  await resetCycle(id, "image.fit", "Image Fit", textured, tiled)
  await resetCycle(id, "surface.fill", "Fill Style", original, textured)
  await resetCycle(id, "surface.backImage", "Background Image", original, original)
  assert.equal(await image.inputValue(), "No Image")

  const green = [36, 193, 102, 255]
  await choose(id, "surface.fill", "Fill Style", "Solid", 1)
  await colour(id, "surface.color", "Fill Colour", green)
  const solid = await changed(original, "Opaque green Container surface")
  assert.deepEqual(await centre(), green)
  await number(id, "surface.opacity", "Opacity", 62, 0.62)
  const translucent = await changed(solid, "62% opacity composed over the Main Menu")
  assert.notDeepEqual(await centre(), green)
  await resetCycle(id, "surface.opacity", "Opacity", solid, translucent)

  const square = await raster()
  await choose(id, "surface.corner", "Corner Shape", "Rounded", 1)
  await invalidNumber("Corner Radius", Math.min(baseline["layout.width"], baseline["layout.height"]) / 2 + 1)
  await number(id, "surface.radius", "Corner Radius", 22.126, 22.13)
  const rounded = await changed(square, "Rounded Container corners")
  assert.deepEqual(await centre(), green)
  assert.notDeepEqual(await sampleAt(left + 2, top + 2), green, "Rounding exposed the original corner")
  await invalidNumber("Height", 40)
  await choose(id, "surface.corner", "Corner Shape", "Square", 0)
  await same(square, "Square corners kept the saved radius dormant")
  assert.deepEqual(await sampleAt(left + 2, top + 2), green)
  await choose(id, "surface.corner", "Corner Shape", "Rounded", 1)
  await same(rounded, "Rounded corners restored the saved radius")

  await toggle(id, "surface.border", "Border Visible", 1)
  const narrow = await raster()
  await number(id, "surface.borderWidth", "Border Width", 6.256, 6.26)
  await changed(narrow, "Wider Container border")
  await colour(id, "surface.borderColor", "Border Colour", [230, 61, 198, 255])
  const stroke = await raster()
  assert.deepEqual(await sampleAt(left + 2, top + 30), [230, 61, 198, 255], "The solid stroke is inside the edge")
  assert.deepEqual(await sampleAt(left - 10, top + 30), exterior)
  await choose(id, "surface.borderStyle", "Border Style", "Dashed", 1)
  const dashed = await changed(stroke, "Dashed Container border")
  await choose(id, "surface.borderStyle", "Border Style", "Dotted", 2)
  const dotted = await changed(dashed, "Dotted Container border")
  await resetCycle(id, "surface.borderStyle", "Border Style", stroke, dotted)
  await toggle(id, "surface.border", "Border Visible", 0)
  await changed(stroke, "Border hidden")
  await toggle(id, "surface.border", "Border Visible", 1)
  await same(stroke, "Showing border restored its width and colour")
  assert.deepEqual(await centre(), green)
}

async function nestedContainer(parent) {
  await tree(parent.id).click()
  // The stock logo paints over authored Containers. Keep both the original and
  // rotated child probes below the stock foreground so their pixels are visible.
  const top = 285
  await number(parent.id, "layout.y", "Y", top, top)
  const child = await insertContainer(parent.id)
  const left = parent.baseline["layout.x"]
  const width = parent.baseline["layout.width"], height = parent.baseline["layout.height"]
  const edge = left + width, probeY = top + 33
  await number(child.id, "layout.x", "X", width - 32, width - 32)
  await number(child.id, "layout.y", "Y", 14, 14)
  await number(child.id, "layout.width", "Width", 64, 64)
  await number(child.id, "layout.height", "Height", 38, 38)
  await choose(child.id, "surface.fill", "Fill Style", "Solid", 1)
  const pink = [242, 43, 161, 255]
  await colour(child.id, "surface.color", "Fill Colour", pink)
  assert.deepEqual(await sampleAt(edge - 12, probeY), pink, "Child is above its parent's surface")
  assert.deepEqual(await sampleAt(edge + 12, probeY), pink, "Visible overflow paints the child past the parent")
  const visible = await raster()
  await tree(parent.id).click()
  await clipContent(parent.id)
  const clipped = await changed(visible, "Clip cropped the nested Container")
  assert.deepEqual(await sampleAt(edge - 12, probeY), pink)
  assert.notDeepEqual(await sampleAt(edge + 12, probeY), pink)
  await resetCycle(parent.id, "layout.overflow", "Clip content", visible, clipped)
  await number(parent.id, "layout.x", "X", left + 80, left + 80)
  const moved = await changed(visible, "Moving the parent moved the composed Container")
  assert.deepEqual(await sampleAt(edge + 80 - 12, probeY), pink)
  assert.deepEqual(await sampleAt(edge + 80 + 12, probeY), pink)
  assert.notDeepEqual(await sampleAt(edge + 12, probeY), pink, "No child surface remains at its old position")

  await number(parent.id, "transform.rotation", "Rotation", 180, 180)
  const rotated = await changed(moved, "Rotating the parent rotated the composed Container")
  const newEdge = left + 80, newY = top + height - 33
  const rotatedOutside = await sampleAt(newEdge - 12, newY)
  const rotatedInside = await sampleAt(newEdge + 12, newY)
  evidence.rotatedChild = {edge:newEdge, y:newY, outside:rotatedOutside, inside:rotatedInside, expected:pink}
  assert.deepEqual(rotatedOutside, pink, "Rotated overflow is visible to the left")
  assert.deepEqual(rotatedInside, pink, "Rotated child paints inside the parent")
  assert.notDeepEqual(await sampleAt(edge + 80 + 12, probeY), pink)
  await clipContent(parent.id)
  const rotatedClip = await changed(rotated, "Rotated clipping follows the parent")
  assert.notDeepEqual(await sampleAt(newEdge - 12, newY), pink)
  assert.deepEqual(await sampleAt(newEdge + 12, newY), pink)
  const saved = await lease.journal()
  await tree(main).click()
  await canvas().click({position:await canvasPoint(newEdge - 12, newY)})
  assert.notEqual(await tree(child.id).getAttribute("aria-selected"), "true", "Clipped child pixels cannot be picked")
  await canvas().click({position:await canvasPoint(newEdge + 12, newY)})
  await until(async () => await tree(child.id).getAttribute("aria-selected") === "true", "Pick the visible rotated child")
  assert.deepEqual(await lease.journal(), saved, "Picking leaves the authored revision intact")
  evidence.checks.push({action:"Parent move, centre rotation and clipping carried the nested Container", parent:parent.id, child:child.id,
    originalEdge:edge, movedEdge:edge + 80, rotatedEdge:newEdge, logicalY:probeY, rotatedY:newY})
  await editor.close()
  await launch()
  await expand(parent.id)
  await tree(child.id).click()
  assert.deepEqual(await lease.journal(), saved)
  await same(rotatedClip, "Nested Container composition recovered on reconnect")
  assert.deepEqual(await sampleAt(newEdge + 12, newY), pink)
  assert.notDeepEqual(await sampleAt(newEdge - 12, newY), pink)
  evidence.checks.push({action:"Reconnect recovered nested Container pixels and the exact journal", revision:(await lease.store()).revision})
}

async function groupOpacity() {
  const logo = main + "/image/vc_logo"
  const points = [[60,405], [100,405], [150,405], [68,55], [200,315]]
  const samples = () => Promise.all(points.map(([x,y]) => sampleAt(x,y)))
  const initial = await samples()
  await tree(main).click()
  const {id} = await insertContainer(main)
  const children = []
  for (const [left,fill] of [[45,[240,50,20,128]], [85,[10,100,240,128]]]) {
    await tree(id).click()
    const child = await insertContainer(id)
    children.push(child.id)
    await number(child.id, "layout.x", "X", left, left)
    await number(child.id, "layout.y", "Y", 390, 390)
    await number(child.id, "layout.width", "Width", 80, 80)
    await number(child.id, "layout.height", "Height", 40, 40)
    await choose(child.id, "surface.fill", "Fill Style", "Solid", 1)
    await colour(child.id, "surface.color", "Fill Colour", fill)
  }
  await tree(logo).click()
  await search("Parent")
  const placed = await transaction("Place the stock Vice City Logo in the transparent Container", "hierarchy", async () => {
    await field("Parent").click()
    await page.getByRole("option").and(page.locator('[title="' + id + '"]')).click()
  })
  assert.ok(placed.hierarchy[main].children[id].includes(logo))
  const focusOrder = await canvas().getAttribute("data-focus-order")
  await tree(id).click()
  const fullPaint = await raster(), full = await samples()
  assert.deepEqual(full[3], initial[3], "Reparent preserved the stock logo at its original location")
  await invalidNumber("Opacity", 101)
  await number(id, "surface.opacity", "Opacity", 0, 0)
  const clear = await samples()
  assert.deepEqual(clear.slice(0,3), initial.slice(0,3), "Zero group opacity reveals the backdrop under both children")
  assert.notDeepEqual(clear[3], full[3], "Zero group opacity removes the stock logo pixels")
  const saved = await lease.journal()
  await tree(main).click()
  await canvas().click({position:await canvasPoint(...points[3])})
  await until(async () => await tree(logo).getAttribute("aria-selected") === "true", "Pick the stock logo through zero opacity")
  assert.deepEqual(await lease.journal(), saved)
  assert.equal(await canvas().getAttribute("data-focus-order"), focusOrder)
  await tree(id).click()
  await number(id, "surface.opacity", "Opacity", 50, 0.5)
  const halfPaint = await raster(), half = await samples()
  for (let i = 0; i < 4; i++) {
    assert.notDeepEqual(full[i], clear[i], "Visible child at " + points[i])
    const value = (pixel, channel) => channel === 3 ? pixel[3] : pixel[channel] * pixel[3] / 255
    for (let channel = 0; channel < 4; channel++) {
      const expected = (value(full[i], channel) + value(clear[i], channel)) / 2
      assert.ok(Math.abs(value(half[i], channel) - expected) <= 2,
        "Group midpoint at " + points[i] + " channel " + channel + ": " + JSON.stringify({full:full[i], half:half[i], clear:clear[i]}))
    }
  }
  for (const observation of [full, half, clear]) assert.deepEqual(observation[4], initial[4], "Unrelated Container surface retained its colour")
  evidence.checks.push({action:"One opacity composite for overlapping translucent children and reparented stock logo", owner:id,
    field:"surface.opacity", children:[...children,logo], points, full, half, clear, unchangedSibling:initial[4], focusOrder:JSON.parse(focusOrder)})
  const halfJournal = await lease.journal()
  await editor.close()
  await launch()
  await tree(id).click()
  assert.deepEqual(await lease.journal(), halfJournal)
  await same(halfPaint, "Reopen retained the group opacity and child composition")
  await resetCycle(id, "surface.opacity", "Opacity", fullPaint, halfPaint)
}

try {
  await launch()
  const parent = await insertContainer(main)
  await surfaceAndGeometry(parent)
  await nestedContainer(parent)
  await groupOpacity()
  evidence.outcome = "Passed"
} catch (error) {
  evidence.error = String(error.stack ?? error)
  evidence.diagnostic = await editorFailure(page).catch(String)
  if (page && !page.isClosed()) {
    await page.screenshot({path:path.join(path.dirname(output), "panel-failure.png")}).catch(() => {})
  }
} finally {
  try { await editor.close() } catch (error) { evidence.outcome = "Failed"; evidence.closeError = String(error) }
  try { await lease.close() } catch (error) { evidence.outcome = "Failed"; evidence.cleanupError = String(error) }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
if (evidence.outcome !== "Passed") process.exitCode = 1
