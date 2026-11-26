import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output = process.argv[2]
const profile = path.join(path.dirname(output), "selection-profile")
const evidence = {outcome:"Failed", checks:[], gameplaySessionsStarted:null}
const editor = stoppedEditor(evidence)
const lease = privateAuthoringLease(output, "main-menu-placement")
const main = "MENUPAGE_START_MENU"
const [start, options, quit] = [0,1,2].map(slot => main + "/entry/" + slot)
let page

const tree = () => page.getByRole("tree", {name:"Elements", exact:true})
const row = id => tree().locator('[data-instance-id="' + id + '"]')
const panel = () => page.getByRole("region", {name:"Selected properties"})
const filter = () => panel().getByLabel("Search Properties")
const nameField = () => panel().getByRole("textbox", {name:"Instance Name", exact:true})

async function open() {
  page = await editor.launch(profile)
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if (await row(main).getAttribute("aria-expanded") === "false") await row(main).locator(".disclosure").click()
}

async function expectSelection(action, ids) {
  evidence.step = action
  const selected = tree().getByRole("treeitem", {selected:true})
  const actual = await selected.evaluateAll(items => items.map(item => item.dataset.instanceId))
  assert.deepEqual(actual, ids, action)
  const tab = page.getByRole("tablist", {name:"Open documents"}).getByRole("tab", {selected:true})
  assert.equal(await tab.getAttribute("data-screen-id"), main)
  if (ids.length === 1) {
    await filter().fill("Element ID")
    assert.equal(await panel().locator('[data-property-id="core.id"] dd').innerText(), ids[0])
    await page.locator('.design-selection[data-owner="' + ids[0] + '"]').waitFor()
  }
  evidence.checks.push({action, selected:actual})
}

try {
  await open()
  const original = await lease.journal()
  await row(start).click()
  await row(quit).click({modifiers:["Shift"]})
  await expectSelection("Range from Start Game to Quit Game", [start, options, quit])
  await row(main).click({modifiers:["Control"]})
  await expectSelection("Reject the Screen in the instance selection", [start, options, quit])
  await row("MENUPAGE_OPTIONS").press("Space")
  await expectSelection("Reject Space on a different document", [start, options, quit])
  assert.equal(await tree().getByRole("status").textContent(), "Choose elements on the same screen.")
  await row(options).press("Space")
  await expectSelection("Space inspects the focused instance", [options])
  await row(start).click()
  await row(options).click({modifiers:["Control"]})
  await expectSelection("Add Options with the pointer", [start, options])
  await row(start).press("Control+Space")
  await expectSelection("Remove the primary with the keyboard", [options])
  await row(start).press("Control+Space")
  await expectSelection("Add Start Game with the keyboard", [start, options])
  await row(options).click({modifiers:["Control"]})
  await expectSelection("Remove the primary with the pointer", [start])
  const query = page.getByRole("textbox", {name:"Search Elements"})
  await query.fill("Options")
  assert.equal(await row(start).count(), 0)
  await row(options).press("Space")
  await expectSelection("Select a filtered peer with the prior selection hidden", [options])
  await query.fill("")
  assert.deepEqual(await lease.journal(), original)

  await filter().fill("Instance Name")
  const alias = "Options selection QA"
  const sourceName = await nameField().inputValue()
  const stock = await lease.store()
  await nameField().fill(" ")
  await nameField().press("Enter")
  assert.equal(await nameField().getAttribute("aria-invalid"), "true")
  await nameField().press("Escape")
  assert.deepEqual(await lease.journal(), original)
  let revision = stock.revision
  async function expectName(name) {
    const next = ++revision
    const saved = await until(async () => {
      const data = await lease.store()
      return data.revision === next && data
    }, "Publish one name transaction")
    assert.deepEqual(saved.editor ?? {}, name === sourceName ? stock.editor ?? {} : {
      ...stock.editor, [options]:{...stock.editor?.[options], "core.name":name}
    })
    await until(async () => await row(options).getAttribute("aria-label") === name, "Publish instance name")
    assert.equal(await row(start).getAttribute("aria-label"), "Start Game")
    return saved
  }
  await nameField().fill(alias)
  await nameField().press("Enter")
  await expectName(alias)
  await button(page, "Undo").click()
  await expectName(sourceName)
  await button(page, "Redo").click()
  const renamed = await expectName(alias)
  await editor.close()
  await open()
  await expectSelection("Reconnect restores Options as the inspection owner", [options])
  assert.deepEqual(await lease.store(), renamed)
  await filter().fill("Instance Name")
  assert.equal(await nameField().inputValue(), alias)
  await button(panel(), "Restore Original Name").click()
  await expectName(sourceName)
  evidence.checks.push({action:"Validate, rename, undo, redo, reopen and restore the selected row", owner:options, revision})
  evidence.outcome = "Passed"
  delete evidence.step
} catch (error) {
  evidence.failure = String(error.stack ?? error)
  if (page && !page.isClosed()) evidence.diagnostic = await editorFailure(page).catch(String)
  process.exitCode = 1
} finally {
  try { await editor.close(); await lease.close() }
  catch (error) { evidence.cleanupError = String(error); evidence.outcome = "Failed"; process.exitCode = 1 }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
