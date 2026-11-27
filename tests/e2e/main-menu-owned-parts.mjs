import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"shared-image-design")
const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop",left=backdrop+"/frame/left"
const groups=[
  [backdrop,[["image","Background Image"],["frame/left","Left Frame"],["frame/top","Top Frame"],["frame/bottom","Bottom Frame"],["frame/right","Right Frame"]]],
  [main+"/highlight",[["shadow","Highlight Shadow"]]],
  [main+"/cursor",[["shadow","Cursor Shadow"],["sprite","Cursor Sprite"]]],
]
let page
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const search=()=>panel().getByLabel("Search Properties")
const field=()=>panel().locator('[data-property-id="polygon.topLeftX"]').getByLabel("Top Left X",{exact:true})
async function launch(){
  page=await editor.launch(path.join(run,"owned-parts-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
}
async function openPart(parent,child,label,query="Parts",group="Parts"){
  evidence.step=`Open ${label} from ${parent}`
  await tree(parent).click()
  await search().fill(query)
  const list=panel().getByRole("list",{name:group,exact:true})
  await button(list,label).press("Enter")
  await until(async()=>await tree(child).getAttribute("aria-selected")==="true","Reveal "+child)
  assert.equal(await panel().locator("h2").innerText(),label)
  assert.ok(await search().evaluate(el=>el===document.activeElement))
  assert.equal(await search().inputValue(),"")
}
async function transaction(command,perform,delta=1){
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const saved=await lease.store()
    assert.ok(saved.revision<=before.revision+1)
    return saved.revision===before.revision+1 && saved
  },command)
  assert.equal(after.cursor,before.cursor+delta)
  const event=after.history[Math.min(after.cursor,before.cursor)]
  assert.equal(event.command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(after.revision),"Paint "+command)
  evidence.checks.push({command,element:event.element,revision:after.revision})
  return after
}
try{
  await launch()
  const pristine=await lease.journal(),stock=await designRaster(page)
  for(const [parent,parts] of groups){
    await tree(parent).click()
    await search().fill("Parts")
    const list=panel().getByRole("list",{name:"Parts",exact:true})
    evidence.step="List source children on "+parent
    const rows=await list.getByRole("button").all()
    assert.deepEqual(await Promise.all(rows.map(row=>row.getAttribute("aria-label"))),parts.map(([,label])=>label))
    for(const [index,[suffix]] of parts.entries()){
      const type=suffix.startsWith("frame/")?"Polygon":parent.endsWith("/highlight")?"Shadow":"Image"
      assert.equal(await rows[index].getAttribute("aria-description"),type)
      assert.ok((await rows[index].innerText()).includes(type))
    }
    for(const [suffix,label] of parts){
      await openPart(parent,parent+"/"+suffix,label)
      await search().fill("Element ID")
      assert.equal(await panel().locator('[data-property-id="core.id"] dd').first().innerText(),parent+"/"+suffix)
      await search().fill("Owner")
      assert.equal(await panel().locator('[data-property-id="core.parent"] dd').first().innerText(),parent)
      for(const field of ["core.id","core.parent"])evidence.checks.push({id:"property-observations",owner:parent+"/"+suffix,
        field,state:"normal",scope:"source",verified:["readout","effective-value"]})
      evidence.checks.push({action:"Open registered part",parent,child:parent+"/"+suffix,label})
    }
  }
  assert.deepEqual(await lease.journal(),pristine)
  assert.equal(await designRaster(page),stock)
  await openPart(backdrop,left,"Left Frame","Left Frame")
  await search().fill("Top Left X")
  await field().fill("16384")
  assert.equal(await field().getAttribute("aria-invalid"),"true")
  await openPart(backdrop,left,"Left Frame")
  await search().fill("Top Left X")
  assert.equal(await field().getAttribute("aria-invalid"),"true")
  assert.deepEqual(await lease.journal(),pristine)
  await field().press("Escape")
  await field().fill("12.126")
  const changed=await transaction("set",()=>field().press("Enter"))
  assert.deepEqual(changed.overrides[left]["polygon.topLeftX"],12.13)
  const painted=await until(async()=>{const next=await designRaster(page);return next!==stock && next},"Authored frame paint")
  await editor.close()
  await launch()
  await openPart(backdrop,left,"Left Frame")
  await search().fill("Top Left X")
  assert.equal(await field().inputValue(),"12.13")
  assert.equal(await designRaster(page),painted)
  await transaction("reset",()=>button(panel(),"Reset Top Left X to Original").click())
  assert.equal(await designRaster(page),stock)
  await transaction("reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),painted)
  await transaction("reset",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),stock)
  await search().fill("Instance Name")
  const instanceName=()=>panel().getByLabel("Instance Name",{exact:true})
  evidence.step="Recover an invalid frame name"
  await instanceName().fill(" ")
  await instanceName().press("Enter")
  assert.equal(await instanceName().getAttribute("aria-invalid"),"true")
  const beforeName=await lease.journal()
  await editor.close()
  await launch()
  await openPart(backdrop,left,"Left Frame")
  await search().fill("core.name")
  assert.equal(await instanceName().inputValue()," ")
  assert.deepEqual(await lease.journal(),beforeName)
  await instanceName().press("Escape")
  assert.equal(await instanceName().inputValue(),"Left Frame")
  await instanceName().fill("Evening frame")
  await transaction("rename",()=>instanceName().press("Enter"))
  const renamed=await lease.journal()
  await openPart(backdrop,left,"Evening frame","Left Frame")
  await openPart(backdrop,left,"Evening frame","Evening frame")
  assert.deepEqual(await lease.journal(),renamed)
  await search().fill("Instance Name")
  await transaction("rename",()=>button(panel(),"Restore Original Name").click())
  await openPart(backdrop,left,"Left Frame","Left Frame")
  await tree(main).click()
  async function insert(preset){
    await button(page,"Add Element").click()
    const result=await transaction("insert",()=>elementOption(page,preset).click())
    return result.history[result.cursor-1].element
  }
  const parent=await insert("Container")
  await tree(parent).click()
  const child=await insert("Image")
  const label=await panel().locator("h2").innerText()
  const before=await lease.journal()
  await openPart(parent,child,label,"Children","Children")
  assert.deepEqual(await lease.journal(),before)
  evidence.checks.push({action:"Inspect authored Container child",parent,child,label})
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(run,"owned-parts-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
