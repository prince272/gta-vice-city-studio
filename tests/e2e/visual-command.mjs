import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],dir=path.dirname(output),screen="MENUPAGE_START_MENU"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-interaction")
let page
try{
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const actions=()=>page.getByRole("region",{name:"Selected actions"})
  const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
  async function open(){
    page=await editor.launch(path.join(dir,"visual-command-profile"));await lease.connect(page);await canvas().waitFor()
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
  }
  async function select(id){await tree(id).click();await page.getByRole("tab",{name:"Actions",exact:true}).click()}
  await open()
  const initial=await lease.store(),stock=await designRaster(page)
  let revision=initial.revision
  async function committed(){
    const expected=++revision
    const state=await until(async()=>{const s=await lease.store();return s.revision===expected && s},"One binding transaction")
    await until(async()=>await canvas().getAttribute("data-design-revision")===String(expected),"Publish binding revision")
    return state
  }
  async function preview(on){
    await button(page,"View Options").click()
    const item=page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true})
    if((await item.getAttribute("aria-checked")==="true")!==on)await item.click()
    else await page.keyboard.press("Escape")
    await until(async()=>!!await canvas().getAttribute("data-focused-row")===on,"Switch Interaction Preview")
  }
  for(const [id,command,label] of [
    [screen+"/image/vc_logo","MENUACTION_SUBTITLES","Toggle Subtitles"],
    [screen+"/heading","MENUACTION_LEGENDS","Toggle Map Legend"]]){

    evidence.step="Assign a registered parameterless command to "+id
    await select(id)
    const action=actions().getByRole("combobox",{name:"Action",exact:true})
    const journalBeforeSearch=await lease.journal()
    await action.click()
    const filter=page.getByLabel("Search Action",{exact:true})
    await filter.fill(command)
    const option=page.getByRole("option",{name:label,exact:true})
    await option.waitFor()
    assert.equal(await page.getByRole("option").count(),1,"Filter by the registered command ID")
    await filter.press("ArrowDown")
    await filter.press("Escape")
    assert.deepEqual(await lease.journal(),journalBeforeSearch)
    await action.click()
    await filter.fill(label)
    await option.click()
    const bound=await committed()
    assert.deepEqual(bound.overrides[id],{...initial.overrides[id],"behavior.action":command,"behavior.trigger":"activate"})
    assert.equal(await actions().locator('[data-property-id="behavior.kind"] dd').innerText(),"Command")
    assert.equal(await actions().locator('[data-property-id="behavior.trigger"] dd').innerText(),"Activate")
    assert.equal(await actions().getByText("Binding Source",{exact:true}).locator("+ dd").innerText(),"Local override")
    assert.match(await actions().getByText("Context",{exact:true}).locator("+ dd").innerText(),/Main Menu/)
    assert.equal(await button(actions(),"Open Assigned Screen").count(),0)
    assert.equal(await actions().getByRole("combobox",{name:"Target Screen"}).count(),0)
    assert.equal(await designRaster(page),stock)
    assert.ok(JSON.parse(await canvas().getAttribute("data-focus-order")).includes(id))
    const box=await page.locator('.design-selection[data-owner="'+id+'"]').boundingBox()
    assert.ok(box && box.width>0 && box.height>0)
    const journal=await lease.journal()
    await preview(true)
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2)
    await until(async()=>await canvas().getAttribute("data-focused-row")===id,"Command owner receives focus")
    await canvas().press("Space")
    assert.equal(await page.locator('[role="tab"][data-screen-id="'+screen+'"]').getAttribute("aria-selected"),"true")
    assert.deepEqual(await lease.journal(),journal)
    await preview(false)
    await select(id)
    await button(page,"Undo").click();await committed();await button(page,"Redo").click();await committed()
    await editor.close();await open();await select(id)
    assert.equal(await actions().getByRole("combobox",{name:"Action",exact:true}).innerText(),label)
    await button(actions(),"Reset Action to Original").click()
    const reset=await committed();assert.deepEqual(reset.overrides,initial.overrides)
    evidence.checks.push({id,command,stock,revision})
  }
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"visual-command-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
