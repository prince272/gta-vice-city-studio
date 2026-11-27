import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",options="MENUPAGE_OPTIONS",source=main+"/entry/1"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const tabs=()=>page.getByRole("tablist",{name:"Open documents"})
const tab=id=>tabs().locator('[data-screen-id="'+id+'"]')
const active=()=>tabs().getByRole("tab",{selected:true}).getAttribute("data-screen-id")
const y=()=>page.getByRole("region",{name:"Selected properties"}).getByLabel("Y",{exact:true})
const alert=()=>page.getByText(/Finish or cancel the invalid property value before opening/)
async function open(){
  page=await editor.launch(path.join(directory,"transition-profile"));await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
try{
  await open()
  await tree(options).click()
  if(await tree(options).getAttribute("aria-expanded")==="false")await tree(options).locator(".disclosure").click()
  const destination=page.locator('[data-owner-screen="'+options+'"][aria-level="2"]').first()
  const target=await destination.getAttribute("data-instance-id")
  await tree(source).click()
  await page.getByLabel("Search Properties").fill("Location")
  evidence.step="Set source Options to Explicit placement"
  const setup=await lease.store()
  await page.getByRole("combobox",{name:"Placement",exact:true}).click()
  await page.getByRole("option",{name:"Explicit",exact:true}).click()
  await until(async()=>(await lease.store()).revision===setup.revision+1,"Commit explicit placement")
  await page.locator('canvas[data-design-revision="'+(setup.revision+1)+'"]').waitFor()
  const original=await lease.journal()
  await y().fill("-");assert.equal(await y().getAttribute("aria-invalid"),"true")
  const attempts=[["screen row",()=>tree(options).click()],["entry keyboard activation",()=>destination.press("Enter")],
    ["document tab",()=>tab(options).click()],["Ctrl+Tab",()=>tab(main).press("Control+Tab")]]
  for(const [route,attempt] of attempts){
    evidence.step="Preserve invalid draft on "+route
    const started=Date.now();await attempt()
    await until(async()=>{const screen=await active();if(screen!==main)throw Error(route+" changed the active screen to "+screen)
      return await alert().isVisible()},evidence.step)
    await y().and(page.locator(":focus")).waitFor()
    assert.equal(await y().inputValue(),"-");assert.equal(await tree(source).getAttribute("aria-selected"),"true")
    assert.deepEqual(await lease.journal(),original)
    evidence.checks.push({action:evidence.step,screen:main,element:source,milliseconds:Date.now()-started})
  }
  await y().press("Escape");assert.deepEqual(await lease.journal(),original)
  const before=await lease.store()
  await y().fill("241.25")
  evidence.step="Commit valid draft once before another screen's entry is inspected"
  await destination.click()
  await until(async()=>await active()===options,evidence.step)
  assert.equal(await tree(target).getAttribute("aria-selected"),"true")
  const saved=await lease.store()
  assert.equal(saved.revision,before.revision+1);assert.equal(saved.cursor,before.cursor+1)
  assert.equal(saved.overrides[source]["layout.y"],241.25)
  assert.deepEqual(await tabs().getByRole("tab").evaluateAll(nodes=>nodes.map(n=>n.dataset.screenId)),[main,options])
  await tab(main).click()
  assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  await page.locator('canvas[data-options-y="241.25"]').waitFor()
  assert.equal(await y().inputValue(),"241.25")
  const bytes=await lease.journal()
  await editor.close();await open();assert.deepEqual(await lease.journal(),bytes)
  assert.equal(await active(),main);assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  evidence.checks.push({action:evidence.step,owner:source,destination:target,revision:saved.revision})
  evidence.step="Restore the prior element after explicitly inspecting its Screen"
  await tree(main).click()
  assert.equal(await tree(main).getAttribute("aria-selected"),"true")
  assert.equal(await tree(source).getAttribute("aria-selected"),"false")
  await editor.close();await open()
  assert.equal(await tree(main).getAttribute("aria-selected"),"true")
  await tab(options).click();await tab(main).click()
  assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  assert.equal(await y().inputValue(),"241.25")
  assert.deepEqual(await lease.journal(),bytes)
  evidence.checks.push({action:evidence.step,explicit:main,restored:source,revision:saved.revision})
  evidence.step="Keep the active document when committing its valid draft on Close fails"
  const file=path.join(lease.folder(),".vice-city-studio","installation.json")
  const originalMode=(await fs.stat(file)).mode
  try{
    // The private journal stays readable, but Windows rejects its replacement.
    await fs.chmod(file,0o444)
    await y().fill("242.5")
    await tabs().getByRole("button",{name:"Close Main Menu",exact:true}).click()
    await page.getByText("Save Failed",{exact:true}).first().waitFor()
    assert.equal(await active(),main)
    assert.equal(await tree(source).getAttribute("aria-selected"),"true")
    assert.deepEqual(await lease.journal(),bytes)
  }finally{await fs.chmod(file,originalMode)}
  await page.getByRole("button",{name:"Retry",exact:true}).first().click()
  const recovered=await until(async()=>{
    const state=await lease.store()
    return state.revision===saved.revision+1 && state.overrides[source]["layout.y"]===242.5 && state
  },"retry the original field once")
  assert.equal(recovered.cursor,saved.cursor+1)
  await tabs().getByRole("button",{name:"Close Main Menu",exact:true}).click()
  await tab(main).waitFor({state:"detached"})
  assert.equal(await active(),options)
  await tree(source).click()
  assert.equal(await y().inputValue(),"242.5")
  assert.deepEqual(await lease.store(),recovered)
  evidence.checks.push({requirements:["TAB-03","TAB-04"],action:evidence.step,owner:source,revision:recovered.revision})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"document-transition-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
