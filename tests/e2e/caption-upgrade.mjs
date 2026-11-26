import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {promisify} from "node:util"
import {parseDictionary} from "./authored-dictionary.mjs"
import {button, editorFailure, privateAuthoringLease, root, stoppedEditor, trackedEdits, until} from "./stopped-editor.mjs"

const output = process.argv[2]
const run = path.dirname(output)
const profile = path.join(run, "upgrade-profile")
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence)
const lease = privateAuthoringLease(output, "caption-upgrade")
const edits = trackedEdits(evidence, lease.store)
const cli = promisify(execFile)
const menu = "MENUPAGE_START_MENU"
const owner = menu + "/heading"
const french = "Titre sauvegardé"
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")
let page

const panel = () => page.getByRole("region", {name:"Selected properties"})
const field = id => panel().locator(`[data-property-id="${id}"]`)
const search = value => panel().getByLabel("Search Properties").fill(value)
const resolved = value => until(async () =>
  await field("source.resolvedCaption").locator("dd").innerText() === value, "resolved caption " + value)

async function connectHeading() {
  page = await editor.launch(profile)
  await lease.connect(page)
  const tree = id => page.locator(`[data-instance-id="${id}"]`)
  if (await tree(menu).getAttribute("aria-expanded") === "false") await tree(menu).locator(".disclosure").click()
  await tree(owner).click()
  await search("Content")
}

// Isolate the source pink heading foreground from the independently chosen backdrop.
async function headingInk() {
  return page.locator('canvas.design-surface[data-drawn="true"]').evaluate(async canvas => {
    const x = Math.floor(canvas.width / 2)
    const width = canvas.width - x
    const height = Math.ceil(canvas.height * 100 / 448)
    const context = new OffscreenCanvas(width, height).getContext("2d", {willReadFrequently:true})
    context.drawImage(canvas, -x, 0)
    const pixels = context.getImageData(0, 0, width, height).data
    const mask = new Uint8Array(width * height)
    let count = 0
    for (let i = 0; i < mask.length; i++) {
      const at = 4 * i
      if (pixels[at] >= 251 && Math.abs(pixels[at+1] - 150) <= 4 &&
          Math.abs(pixels[at+2] - 225) <= 4 && pixels[at+3] >= 4) {
        mask[i] = 1
        count++
      }
    }
    if (!count) return null
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", mask))
    return {count, sha256:Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("")}
  })
}

async function hashes(folder) {
  const result = {}
  for (const name of (await fs.readdir(folder)).filter(name => /\.gxt$/iu.test(name))) {
    result[name] = sha256(await fs.readFile(path.join(folder, name)))
  }
  return result
}

try {
  assert.equal(process.platform, "win32")
  page = await editor.launch(profile)
  await assert.rejects(lease.connect(page), /Upgrade this saved project before connecting/u)
  const installation = lease.folder()
  const studio = path.join(installation, ".vice-city-studio")
  const stock = path.join(installation, "TEXT")
  const original = await fs.readFile(path.join(run, "legacy-journal.json"))
  const legacy = JSON.parse(original).overrides[owner]
  const english = legacy["text.literal"]
  assert.deepEqual(await lease.journal(), original)
  const sourceHashes = await hashes(stock)
  await editor.close()
  const upgrade = async (...flags) => (await cli("python",
    [path.join(root, "tools/upgrade_saved_project.py"), installation, ...flags], {windowsHide:true})).stdout.trim()
  assert.match(await upgrade(), /^1 saved project journal\(s\) require an upgrade\./u)
  assert.deepEqual(await lease.journal(), original)
  assert.match(await upgrade("--apply"), /^1 saved project journal\(s\) upgraded\./u)
  const archive = "before-upgrade-installation-" + sha256(original) + ".json"
  assert.deepEqual(await fs.readFile(path.join(studio, archive)), original)
  const migrated = await lease.store()
  const caption = migrated.overrides[owner]["text.caption"]
  const key = caption.key
  assert.deepEqual(parseDictionary(await fs.readFile(path.join(stock, "Occupied.GxT"))), {S985BA9:"Installed key"})
  assert.equal(key, "S2D6479")
  assert.equal(migrated.revision, 1)
  assert.deepEqual(migrated.history[0].after, migrated.overrides[owner])
  assert.deepEqual(caption.original, {language:"american", field:"text.literal", value:english})
  assert.deepEqual(caption.translations.american.values, {"text.literal":english, "text.formatted":legacy["text.formatted"]})
  assert.match(await upgrade("--apply"), /^0 saved project journal\(s\) upgraded\./u)
  assert.deepEqual(await lease.store(), migrated)
  evidence.checks.push({id:"legacy-caption-upgrade", archive, key, occupied:"S985BA9", revision:migrated.revision})

  const published = path.join(studio, "assets/TEXT")
  async function dictionaries(hasFrench) {
    const files = hasFrench ? ["american.gxt", "french.gxt"] : ["american.gxt"]
    assert.deepEqual((await fs.readdir(published)).sort(), files)
    for (const filename of files) {
      const bytes = await fs.readFile(path.join(published, filename))
      assert.deepEqual(parseDictionary(bytes), {[key]:filename === "american.gxt" ? english : french})
    }
  }
  await connectHeading()
  await edits.start()
  await resolved(english)
  await dictionaries(false)
  await search("Language")
  await edits.action(owner, "French project language", async () => {
    await panel().getByRole("combobox", {name:"Language", exact:true}).click()
    await page.getByRole("option", {name:"French", exact:true}).click()
  })
  await search("Content")
  await resolved(english)
  await panel().getByText("Translation missing. Showing the English caption.", {exact:true}).waitFor()
  const originalInk = await until(headingInk, "English heading foreground")
  const text = field("text.literal").locator("textarea")
  await text.fill(french)
  await resolved(french)
  assert.equal((await lease.store()).revision, edits.revision)
  await edits.action(owner, "French translation", () => text.press("Control+Enter"))
  await dictionaries(true)
  const frenchInk = await until(async () => {
    const ink = await headingInk()
    return ink && ink.sha256 !== originalInk.sha256 && ink
  }, "French heading foreground")
  const compare = async (value, ink) => {
    await resolved(value)
    await until(async () => (await headingInk())?.sha256 === ink.sha256, "heading pixels for " + value)
    await dictionaries(value === french)
  }
  await edits.action(owner, "Undo translation", () => button(page, "Undo").click(), -1)
  await compare(english, originalInk)
  await edits.action(owner, "Redo translation", () => button(page, "Redo").click())
  await compare(french, frenchInk)
  await edits.action(owner, "Reset French text", () => button(panel(), "Reset Text to Original").click())
  await compare(english, originalInk)
  await edits.action(owner, "Undo French text reset", () => button(page, "Undo").click(), -1)
  await compare(french, frenchInk)
  const beforeReopen = await lease.journal()
  await editor.close()
  await connectHeading()
  await compare(french, frenchInk)
  assert.equal(await field("source.authoredCaptionKey").locator("dd").innerText(), key)
  assert.deepEqual(await lease.journal(), beforeReopen)
  assert.deepEqual(await fs.readFile(path.join(studio, archive)), original)
  assert.deepEqual(await hashes(stock), sourceHashes)
  assert.deepEqual((await editorFailure(page)).rendererErrors, [])
  evidence.checks.push({id:"migrated-caption-history", key, originalInk, frenchInk, sourceHashes, revision:edits.revision})
  evidence.outcome = "Passed"
} catch (error) {
  evidence.failure = String(error)
  evidence.editor = await editorFailure(page)
  process.exitCode = 1
  console.error(error)
} finally {
  for (const [name, finish] of [["closeError", () => editor.close()], ["leaseError", () => lease.close()]]) {
    try { await finish() } catch (error) {
      evidence.outcome = "Failed"
      evidence[name] = String(error)
      process.exitCode = 1
    }
  }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2))
}
