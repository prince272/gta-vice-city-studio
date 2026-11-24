import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,chooseZoom,connect,designRaster,editorFailure,journal as parentJournal,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output), area=path.basename(output,".json")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,area],{windowsHide:true})
const closed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let errors="", installation, page
fixture.stderr.setEncoding("utf8").on("data",data=>{errors+=data})

const menu="MENUPAGE_START_MENU", peer=menu+"/entry/2"
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const field=label=>page.getByLabel(label,{exact:true})
const record=()=>fs.readFile(path.join(installation,".vice-city-studio","installation.json"))
const saved=async()=>JSON.parse(await record())
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const width=id=>page.locator(`.design-selection[data-owner="${id}"]`).evaluate(node=>parseFloat(node.style.width))
const expectValue=(label,value)=>until(async()=>await field(label).inputValue()===value,label+" = "+value)
const check=label=>evidence.checks.push({action:label})

async function open(first){
  page=await editor.launch(path.join(run,area+"-profile"))
  if(first)await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
}
async function transact(label,command,act,step=1){
  evidence.step=label
  const before=await saved()
  await act()
  const after=await until(async()=>{
    const state=await saved()
    assert.ok(state.revision<=before.revision+1,"More than one transaction for "+label)
    return state.revision===before.revision+1 && state
  },label)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(after.cursor,before.cursor+step)
  assert.equal(event.command,command)
  assert.deepEqual(after.project??{},before.project??{})
  assert.deepEqual(after.originals,before.originals)
  evidence.checks.push({action:label,command,revision:after.revision,owner:event.element})
  return after
}
async function select(id){
  await tree(id).click()
  await until(async()=>await tree(id).getAttribute("aria-selected")==="true","selected caption")
}
async function insert(label){
  await button(page,"Add Element").click()
  const state=await transact("Insert "+label,"insert",()=>button(page,label).click())
  const owner=state.history.at(-1).element
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","new caption selected")
  return owner
}
async function choose(label,text){
  await page.getByRole("combobox",{name:label,exact:true}).fill(text)
  await page.getByRole("option",{name:text,exact:true}).click()
}
async function size(label,value){
  await field(label).fill(value)
  await field(label).press("Enter")
}
async function state(label){
  await field("State").click()
  await page.getByRole("option",{name:label,exact:true}).click()
}
async function leave(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function manage(owner){
  await tree(owner).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
}
async function resetSize(target){
  await button(page,"Reset Font Size").click()
  await page.getByRole("menuitem",{name:target,exact:true}).click()
}

try {
  const parent=await parentJournal()
  const [message]=await Promise.race([once(messages,"line"),closed.then(code=>{
    throw Error("QA fixture exited "+code+": "+errors)
  })])
  ;({path:installation}=JSON.parse(message))
  await open(true)
  const first=await insert("Menu Text Button")
  await manage(first)
  await field("New Design Name").fill("Studio Lettering")
  const created=await transact("Create an unused definition","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  const original=created.sharedDesigns[design].baseline["text.size"]
  assert.ok(!created.overrides[first]["core.shared"])
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.ok(await page.getByText("No captions use this design.",{exact:true}).isVisible())
  await leave()
  await button(page,"Return to Properties").click()
  const beforeBrowse=await record()
  await choose("Shared Design","Studio Lettering")
  assert.deepEqual(await record(),beforeBrowse)
  const linked=await transact("Apply a compatible definition","shared-apply",()=>button(page,"Apply Shared Design").click())
  assert.equal(linked.overrides[first]["core.shared"],design)
  const beforeWidth=await width(first)
  const second=await insert("Add linked Studio Lettering")
  assert.equal((await saved()).overrides[second]["core.shared"],design)
  const secondBefore=await width(second)
  await select(peer)
  const peerBefore=await width(peer)
  await select(first)
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.equal(await page.getByRole("list",{name:"Shared Design Uses"}).getByRole("listitem").count(),2)
  const beforeDraft=await record()
  await field("Font Size").fill("27.456")
  const previewWidth=await until(async()=>{const actual=await width(first);return actual>beforeWidth && actual},"normalized shared preview")
  assert.deepEqual(await record(),beforeDraft)
  await field("Font Size").press("Escape")
  await until(async()=>await width(first)===beforeWidth,"cancelled shared preview")
  await field("Font Size").fill("100000")
  await until(async()=>await field("Font Size").getAttribute("aria-invalid")==="true","out-of-range draft")
  assert.equal(await width(first),beforeWidth)
  assert.deepEqual(await record(),beforeDraft)
  await field("Font Size").press("Escape")
  const propagated=await transact("Set definition Font Size","shared-set",()=>size("Font Size","27.456"))
  assert.equal(propagated.sharedDesigns[design].fields["text.size"],27.46)
  assert.deepEqual(propagated.overrides,JSON.parse(beforeDraft).overrides)
  await expectValue("Font Size","27.46")
  await until(async()=>await width(first)===previewWidth,"committed shared preview")
  const canvas=page.locator("canvas.design-surface")
  const priorZoom=await canvas.getAttribute("data-zoom")
  await chooseZoom(page,75)
  await leave()
  assert.equal(await tree(first).getAttribute("aria-selected"),"true")
  await until(async()=>await canvas.getAttribute("data-zoom")===priorZoom,"restored instance camera")
  await select(second)
  await expectValue("Font Size","27.46")
  await until(async()=>await width(second)>secondBefore,"second caption inherited new size")
  await select(peer)
  assert.equal(await width(peer),peerBefore)
  await select(first)
  const normalRaster=await designRaster(page)
  await button(page,"Edit Shared").click()
  const face=await transact("Edit the shared exact face","shared-set",()=>choose("Font Family","Pricedown Light"))
  assert.match(face.sharedDesigns[design].fields["text.face"],/^font:[0-9a-f]{64}:0$/)
  await until(async()=>await designRaster(page)!==normalRaster,"inherited face painted")
  await state("Selected")
  const stateSize=await transact("Set selected state size","shared-set",()=>size("Selected Font Size","33"))
  assert.equal(stateSize.sharedDesigns[design].fields["state.selected.text.size"],33)
  await leave()
  await select(second)
  await expectValue("Font Family","Pricedown Light")
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Selected",exact:true}).click()
  await button(page,"Appearance States").click()
  await state("Selected")
  await expectValue("Selected Font Size","33")
  await select(first)
  await expectValue("Font Family","Pricedown Light")
  const override=await transact("Set local Font Size","set",()=>size("Font Size","23"))
  assert.equal(override.overrides[first]["text.size"],23)
  assert.equal(override.overrides[second]["text.size"],undefined)
  const reset=await transact("Reset local Font Size to Shared","reset",()=>resetSize("Reset to Shared"))
  assert.equal(reset.overrides[first]["text.size"],undefined)
  await expectValue("Font Size","27.46")
  await transact("Undo scoped reset","reset",()=>button(page,"Undo").click(),-1)
  await expectValue("Font Size","23")
  await transact("Redo scoped reset","reset",()=>button(page,"Redo").click())
  await expectValue("Font Size","27.46")
  const defaulted=await transact("Reset local Font Size to Creation Defaults","reset",()=>resetSize("Reset to Creation Defaults"))
  assert.equal(defaulted.overrides[first]["text.size"],original)
  await expectValue("Font Size",String(original))
  await transact("Reveal current Shared value","reset",()=>resetSize("Reset to Shared"))
  const savedBeforeReconnect=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),savedBeforeReconnect)
  await select(first)
  await expectValue("Font Size","27.46")
  await select(second)
  await expectValue("Font Size","27.46")
  const appearance=await width(second)
  const detached=await transact("Detach without changing appearance","shared-detach",()=>button(properties(),"Detach Shared Design").click())
  assert.equal(detached.overrides[second]["core.shared"],undefined)
  assert.equal(detached.overrides[second]["text.size"],27.46)
  assert.equal(await width(second),appearance)
  const source=menu+"/entry/0"
  await select(source)
  const sourceWidth=await width(source)
  await choose("Shared Design","Studio Lettering")
  const linkedSource=await transact("Apply to a source-backed caption","shared-apply",()=>button(page,"Apply Shared Design").click())
  assert.deepEqual(linkedSource.overrides[source],{"core.shared":design})
  await expectValue("Font Family","Pricedown Light")
  await expectValue("Font Size","27.46")
  await until(async()=>await width(source)!==sourceWidth,"source font reflow")
  const resetSource=await transact("Reset source Font Size to Original","reset",()=>resetSize("Reset to Original"))
  assert.equal(resetSource.overrides[source]["text.size"],resetSource.originals[source]["text.size"])
  await expectValue("Font Size",String(resetSource.originals[source]["text.size"]))
  await transact("Reveal Shared value on source caption","reset",()=>resetSize("Reset to Shared"))
  await expectValue("Font Size","27.46")
  await select(first)
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  await button(page.getByRole("list",{name:"Shared Design Uses"}),"Start Game").click()
  await until(async()=>await tree(source).getAttribute("aria-selected")==="true","selected source use")
  assert.equal(await page.getByRole("tab",{name:"Main Menu",exact:true}).getAttribute("aria-selected"),"true")
  await leave()
  await until(async()=>await tree(first).getAttribute("aria-selected")==="true","restored original scope selection")
  evidence.checks.push(
    {id:"property-observations",owner:source,field:"core.shared",state:"normal",scope:"instance",
      verified:["compatible association","no implicit apply","exact face and size inherited"]},
    {id:"property-observations",owner:source,field:"text.size",state:"normal",scope:"shared-definition",
      verified:["shared size propagation","measured reflow","Reset to Original","Reset to Shared"]},
    {id:"property-observations",owner:source,field:"text.face",state:"normal",scope:"shared-definition",
      verified:["exact shared face inheritance"]},
  )
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  await manage(second)
  await choose("Manage Shared Designs","Studio Lettering")
  assert.ok(await button(page,"Delete Shared Design").isDisabled())
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).waitFor({state:"hidden"})
    await button(page,"Edit Shared").focus()
    await page.keyboard.press("Shift+Tab")
    await page.keyboard.press("Tab")
    assert.ok(await button(page,"Edit Shared").evaluate(node=>node===document.activeElement && node.matches(":focus-visible")))
    assert.notEqual(await button(page,"Edit Shared").evaluate(node=>getComputedStyle(node).boxShadow),"none")
    const file="shared-design-"+theme.toLowerCase()+".png"
    const png=await page.screenshot({path:path.join(run,file)})
    evidence.checks.push({action:"Keyboard focus in "+theme,theme,file,sha256:createHash("sha256").update(png).digest("hex")})
  }
  assert.deepEqual(await parentJournal(),parent)
  check("Reconnected with identical journal, preserved unlinked peer and guarded deletion")
  evidence.outcome="Passed"
  delete evidence.step
} catch(error) {
  evidence.failure=String(error)
  evidence.inspectorFailure=await editorFailure(page).catch(error=>({error:String(error)}))
  console.error(evidence.step,evidence.failure)
  process.exitCode=1
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await closed!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=errors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
