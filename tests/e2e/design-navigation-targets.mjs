import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,editorFailure,privateAuthoringLease,stoppedEditor} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output),options="MENUPAGE_OPTIONS",skin="MENUPAGE_SKIN_SELECT"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(directory,"resolve-profile"));await lease.connect(page)
  const original=await lease.journal(),tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const tabs=page.getByRole("tablist",{name:"Open documents"}),active=id=>tabs.locator('[data-screen-id="'+id+'"][aria-selected=true]')
  const actions=page.getByRole("region",{name:"Selected actions"})
  const main="MENUPAGE_START_MENU",option=main+"/entry/1"
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await tree(option).press("Enter")
  const surface=page.locator("canvas.design-surface"),outline=page.locator('.design-selection[data-owner="'+option+'"]')
  await outline.waitFor()
  await surface.focus()
  await surface.press("Shift+F10")
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).press("Enter")
  await active(options).waitFor()
  assert.deepEqual(await lease.journal(),original)
  evidence.checks.push({action:"Canvas keyboard context opens the selected source target without authoring",owner:option,target:options})
  async function inspect(screen,slot){
    await tree(screen).press("Enter")
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    const owner=tree(screen+"/entry/"+slot)
    await owner.press("Enter")
    await page.getByRole("tab",{name:"Actions",exact:true}).click()
    return owner
  }
  evidence.step="Resolve the fixed Player Setup source action through ordinary Actions"
  const owner=await inspect(options,4)
  assert.equal(await actions.locator('[data-property-id="behavior.action"]').getAttribute("data-action-id"),"MENUACTION_PLAYERSETUP")
  const open=button(actions,"Open Assigned Screen")
  assert.equal(await open.count(),1,"Player Setup dispatch has one registered destination")
  await open.press("Enter");await active(skin).waitFor()
  await owner.press("Enter");await active(options).waitFor()
  await owner.click({button:"right"})
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).press("Enter")
  await active(skin).waitFor()
  await owner.dblclick();await active(skin).waitFor()
  assert.equal(await tabs.locator('[data-screen-id="'+skin+'"]').count(),1)
  evidence.checks.push({action:"Actions, tree context menu and double-click share the fixed Player Setup target",owner:options+"/entry/4",target:skin})
  evidence.step="Inspect the direct skin viewport and model position fields"
  const properties=page.getByRole("region",{name:"Selected properties"})
  const search=properties.getByLabel("Search Properties")
  if(await tree(skin).getAttribute("aria-expanded")==="false")await tree(skin).locator(".disclosure").click()
  for(const [owner,section,groupName,labels,values] of [
    [skin+"/skin-list","Layout","Panel Insets",["Left Inset","Top Inset","Right Inset","Bottom Inset"],["200","58","36","95"]],
    [skin+"/player-preview","Preview","Model Position",["Model X","Model Y","Model Z"],["1.35","0.35","7.73"]],
  ]){
    await tree(owner).press("Enter")
    await page.getByRole("tab",{name:"Properties",exact:true}).click()
    await search.fill("")
    const heading=button(properties,section)
    if(await heading.getAttribute("aria-expanded")==="false")await heading.press("Enter")
    assert.equal(await button(properties,groupName).count(),0)
    const controls=labels.map(label=>properties.getByLabel(label,{exact:true}))
    assert.deepEqual(await Promise.all(controls.map(control=>control.inputValue())),values)
    await search.fill(groupName)
    for(const control of controls)await control.waitFor()
    await search.fill(labels.at(-1))
    await controls.at(-1).waitFor()
    await controls[0].waitFor({state:"hidden"})
    assert.deepEqual(await lease.journal(),original)
    evidence.checks.push({action:"Inspect a grouped source value and find one field without writing",owner,group:groupName,fields:labels})
  }
  await search.fill("")
  for(const [screen,slot,reason] of [[options,5,/Back depends/],[options,1,/Audio provider available/i],
    ["MENUPAGE_NEW_GAME",0,/game is loaded/i]]){
    const source=await inspect(screen,slot)
    await actions.getByText(reason).waitFor()
    assert.ok(await open.count()===0 || await open.isDisabled())
    await source.dblclick();await active(screen).waitFor()
    evidence.checks.push({action:"Contextual source requires a condition and preserves its document",screen,slot,reason:reason.source})
  }
  assert.deepEqual(await lease.journal(),original)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"design-target-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
