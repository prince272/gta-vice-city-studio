import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {chooseZoom, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = path.resolve(process.argv[2])
const evidence = {checks: [], outcome: "Failed"}
const editor = stoppedEditor(evidence)
const lease = privateAuthoringLease(output, "selection-nudge")
const main = "MENUPAGE_START_MENU", logo = main + "/image/vc_logo", start = main + "/entry/0"
let page
const row = id => page.locator('[data-instance-id="' + id + '"]')
const outlines = () => page.locator(".design-selection:visible")
const handles = () => page.locator(".design-resize-handle:visible")
async function expand(id) {
  if (await row(id).getAttribute("aria-expanded") === "false") await row(id).locator(".disclosure").click()
}
async function single(id) {
  await row(id).click()
  const outline = outlines().and(page.locator('[data-owner="' + id + '"]'))
  await outline.waitFor()
  return outline.boundingBox()
}
function matches(a, b) {
  return a && b && ["x", "y", "width", "height"].every(key => Math.abs(a[key] - b[key]) < 0.25)
}
function check(name, passed, actual, expected) {
  evidence.checks.push({name, passed: Boolean(passed), actual, expected})
}
try {
  page = await editor.launch(path.join(path.dirname(output), "selection-profile"))
  await lease.connect(page)
  await expand(main)
  const initial = await lease.store()
  const group = Object.keys(initial.overrides).find(id => initial.overrides[id]["core.instance"]?.preset === "group")
  await expand(group)
  evidence.displayScale = await editor.displayScale()
  const sizes = []
  for (const zoom of [75, 100]) {
    await chooseZoom(page, zoom)
    const child = await single(logo)
    const boxes = await handles().evaluateAll(nodes => nodes.map(node => {
      const {width,height} = node.getBoundingClientRect()
      return {width,height}
    }))
    sizes.push(boxes)
    check("Eight square logo handles at " + zoom, boxes.length === 8 && boxes.every(b => Math.abs(b.width-b.height)<0.25), boxes, "eight squares")
    const rotate = await page.locator(".design-rotation-handle:visible,[data-handle=rotate]:visible,[aria-label*=Rotate i].design-handle:visible").count()
    check("Logo rotation handle at " + zoom, rotate === 1, rotate, 1)
    const ancestor = await single(group)
    check("Group encloses its sole child at " + zoom, matches(ancestor,child), ancestor, child)
  }
  check("Handle size survives canvas zoom", sizes[0].length === 8 && JSON.stringify(sizes[0]) === JSON.stringify(sizes[1]), sizes, "matching sizes")
  const b = await single(start), a = await single(group)
  await row(start).click({modifiers:["Control"]})
  await until(async () => (await row(group).getAttribute("aria-selected")) === "true" && (await row(start).getAttribute("aria-selected")) === "true", "two selected owners")
  const left = Math.min(a.x,b.x), top = Math.min(a.y,b.y)
  const union = {x:left,y:top,width:Math.max(a.x+a.width,b.x+b.width)-left,height:Math.max(a.y+a.height,b.y+b.height)-top}
  const boxes = await outlines().evaluateAll(nodes => nodes.map(node => {
    const {x,y,width,height} = node.getBoundingClientRect()
    return {x,y,width,height}
  }))
  check("Group plus Start Game shows one outer union", boxes.length === 1 && matches(boxes[0],union), boxes, union)
  assert.deepEqual(await lease.store(),initial)
  evidence.outcome = evidence.checks.every(item => item.passed) ? "Passed" : "Failed"
} catch (error) {
  evidence.error = String(error.stack ?? error)
  evidence.diagnostic = await editorFailure(page).catch(String)
} finally {
  try { await editor.close(); await lease.close() }
  catch (error) { evidence.cleanupError = String(error); evidence.outcome = "Failed" }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
if (evidence.outcome !== "Passed") process.exitCode = 1
