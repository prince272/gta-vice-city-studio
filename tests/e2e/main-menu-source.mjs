import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { root, journal, button, stoppedEditor, connect } from "./stopped-editor.mjs"
import { inspectMainMenuOwners } from "./main-menu-owners.mjs"

const observations = process.argv[2]
const evidence = { outcome:"Failed", gameplaySessionsStarted:null, checks:[] }
const {launch,close} = stoppedEditor(evidence)
const owner = (page, suffix) => page.locator('[data-instance-id="MENUPAGE_START_MENU/'+suffix+'"]')

async function show(page, group, field, expected) {
  const panel=page.getByRole("region",{name:"Selected properties"})
  const accordion=button(panel,group)
  if(await accordion.getAttribute("aria-expanded")==="false") await accordion.click()
  const value=panel.locator('[data-property-id="'+field+'"] dd')
  await value.filter({hasText:expected}).waitFor()
  assert.equal(await value.innerText(),expected)
}

try {
  assert.equal(process.platform,"win32")
  const before=await journal()
  const hash=bytes=>createHash("sha256").update(bytes).digest("hex")
  const profile=path.join(path.dirname(observations),"profile")
  let page=await launch(profile)
  await connect(page,true)
  const owners=await inspectMainMenuOwners(page)
  evidence.checks.push({id:"main-menu-owners",owners})
  const sources=[
    ["heading","Content","source.resolvedCaption","MAIN MENU"],
    ["entry/0","Content","source.resolvedCaption","Start Game"],
    ["entry/1","Content","source.resolvedCaption","Options"],
    ["entry/2","Content","source.resolvedCaption","Quit Game"],
    ["backdrop/image","Image Resource","source.rasterSize","512 × 512"],
    ["image/vc_logo","Image Resource","source.rasterSize","256 × 256"],
    ["cursor/shadow","Image Resource","source.rasterSize","32 × 32"],
    ["cursor/sprite","Image Resource","source.rasterSize","32 × 32"],
  ]
  for(const [suffix,group,field,value] of sources){
    await owner(page,suffix).click()
    await show(page,group,field,value)
    evidence.checks.push({id:"original-source-value",owner:"MENUPAGE_START_MENU/"+suffix,field,value})
  }
  const search=page.getByRole("textbox",{name:"Search Properties"})
  await search.fill("source size")
  await show(page,"Image Resource","source.rasterSize","32 × 32")
  await search.fill("resolved caption")
  await page.getByText("No matching properties",{exact:true}).waitFor()

  await close()
  page=await launch(profile)
  await connect(page,false)
  assert.equal(await owner(page,"cursor/sprite").getAttribute("aria-selected"),"true")
  await show(page,"Image Resource","source.rasterSize","32 × 32")
  await close()
  assert.deepEqual(await journal(),before)
  evidence.journalSha256=hash(before)
  evidence.installation=JSON.parse(before).base
  evidence.studio=JSON.parse(await fs.readFile(path.join(root,"docs/local-state/studio-build.json"),"utf8"))
  evidence.checks.push({id:"source-readout-relaunch",owner:"MENUPAGE_START_MENU/cursor/sprite",journalUnchanged:true})
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error).split("Browser logs:")[0]
  process.exitCode=1
  console.error(error)
} finally {
  try { await close() }
  finally { await fs.writeFile(observations, JSON.stringify(evidence,null,2)) }
}
