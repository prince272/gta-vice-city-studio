import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { root, button, stoppedEditor, privateAuthoringLease } from "./stopped-editor.mjs"
import { inspectMainMenuOwners } from "./main-menu-owners.mjs"

const observations = process.argv[2]
const lease=privateAuthoringLease(observations,"main-menu-placement")
const evidence = { outcome:"Failed", gameplaySessionsStarted:null, checks:[] }
const {launch,close} = stoppedEditor(evidence)
const owner = (page, suffix) => page.locator('[data-instance-id="MENUPAGE_START_MENU/'+suffix+'"]')
const backdropPlacement=["backdrop","backdrop/image"]
const sourcePosition="X 0 · Y 0 px"

async function show(page, group, field, expected) {
  const panel=page.getByRole("region",{name:"Selected properties"})
  const accordion=button(panel,group)
  if(await accordion.getAttribute("aria-expanded")==="false") await accordion.click()
  const value=panel.locator('[data-property-id="'+field+'"] dd')
  await value.filter({hasText:expected}).waitFor()
  assert.equal(await value.innerText(),expected)
}

async function showBackdropPlacement(page,suffix){
  const element="MENUPAGE_START_MENU/"+suffix
  await owner(page,suffix).click()
  assert.equal(await owner(page,suffix).getAttribute("aria-selected"),"true")
  await show(page,"Original Settings","source.placement",sourcePosition)
  const property=page.getByRole("region",{name:"Selected properties"}).locator('[data-property-id="source.placement"]')
  assert.equal(await property.count(),1)
  assert.equal(await property.locator("dt").innerText(),"Source Placement")
  assert.equal(await property.locator("input,button,select,textarea,[contenteditable=true]").count(),0)
  return element
}

try {
  assert.equal(process.platform,"win32")
  const hash=bytes=>createHash("sha256").update(bytes).digest("hex")
  const profile=path.join(path.dirname(observations),"profile")
  let page=await launch(profile)
  await lease.connect(page)
  const before=await lease.journal()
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
    ["cursor/sprite","Sprite","source.rasterSize","32 × 32"],
  ]
  for(const [suffix,group,field,value] of sources){
    await owner(page,suffix).click()
    await show(page,group,field,value)
    evidence.checks.push({id:"original-source-value",owner:"MENUPAGE_START_MENU/"+suffix,field,value})
  }
  for(const suffix of backdropPlacement)await showBackdropPlacement(page,suffix)
  await owner(page,"cursor/sprite").click()
  const search=page.getByRole("textbox",{name:"Search Properties"})
  await search.fill("source size")
  await show(page,"Sprite","source.rasterSize","32 × 32")
  await search.fill("resolved caption")
  await page.getByText("No matching properties",{exact:true}).waitFor()

  await close()
  page=await launch(profile)
  await lease.connect(page)
  assert.equal(await owner(page,"cursor/sprite").getAttribute("aria-selected"),"true")
  await show(page,"Sprite","source.rasterSize","32 × 32")
  await page.getByRole("textbox",{name:"Search Properties"}).fill("")
  for(const suffix of backdropPlacement){
    const element=await showBackdropPlacement(page,suffix)
    evidence.checks.push({id:"original-source-value",owner:element,field:"source.placement",value:sourcePosition,readOnly:true,reopened:true})
  }
  await close()
  assert.deepEqual(await lease.journal(),before)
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
  catch(error){evidence.outcome="Failed";evidence.closeError=String(error);process.exitCode=1}
  try { await lease.close() }
  catch(error){evidence.outcome="Failed";evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(observations, JSON.stringify(evidence,null,2))
}
