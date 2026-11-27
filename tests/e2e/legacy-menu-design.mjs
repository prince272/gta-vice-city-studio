import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,screens:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const pages=[
  ["MENUPAGE_DEBUG_MENU",5,[[1,"setting.scriptDebug"],[2,"setting.bigDebugLight"],[3,"setting.collisionPolys"]]],
  ["MENUPAGE_CONTROLLER_PC_OLD1",10,[]],["MENUPAGE_CONTROLLER_PC_OLD2",0,[]],
  ["MENUPAGE_CONTROLLER_PC_OLD3",5,[[3,"setting.headBob"]]],["MENUPAGE_CONTROLLER_PC_OLD4",0,[]],
  ["MENUPAGE_CONTROLLER_DEBUG",5,[]],
]
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
async function sample(label){
  await button(page,"View Options").press("Enter")
  await page.getByRole("menuitem",{name:"Source Value Samples"}).press("ArrowRight")
  await page.getByRole("menuitemcheckbox",{name:label,exact:true}).press("Enter")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
}
try{
  page=await editor.launch(path.join(folder,"legacy-menus"))
  await lease.connect(page)
  const journal=await lease.journal()
  const search=page.getByRole("textbox",{name:"Search Elements"})
  const props=page.getByRole("region",{name:"Selected properties"})
  for(const [screen,count,flags] of pages){
    evidence.step=screen
    await search.fill(screen)
    await row(screen).click()
    await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
    if(await row(screen).getAttribute("aria-expanded")==="false")await row(screen).locator(".disclosure").click()
    await row(screen+"/heading").waitFor()
    const ids=await page.locator('[data-owner-screen="'+screen+'"][data-instance-id]').evaluateAll(rows=>
      rows.map(row=>row.dataset.instanceId).filter(id=>/\/entry\/\d+$/.test(id)))
    assert.deepEqual(ids,Array.from({length:count},(_,i)=>screen+"/entry/"+i))
    const readings=[]
    for(const [slot,provider] of flags){
      const entry=row(screen+"/entry/"+slot)
      await entry.click()
      await page.getByRole("tab",{name:"Properties",exact:true}).click()
      await props.getByLabel("Search Properties").fill("Source Setting")
      assert.equal(await props.locator('[data-property-id="source.setting"] dd').innerText(),provider)
      const surface=page.locator('canvas[data-standard-screen="'+screen+'"]')
      await until(async()=>await surface.getAttribute("data-highlight-phase")==="255","Settle "+provider)
      const label=await entry.getAttribute("aria-label"),off=await designRaster(page)
      await sample(label)
      const on=await until(async()=>{const raster=await designRaster(page);return raster!==off && raster},"Draw enabled "+provider)
      await sample(label)
      await until(async()=>await designRaster(page)===off,"Restore disabled "+provider)
      readings.push({provider,off,on})
    }
    evidence.screens.push({screen,ids,readings})
  }
  assert.deepEqual(await lease.journal(),journal)
  evidence.outcome="Passed"
}catch(error){
  process.exitCode=1;evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
}finally{
  try{await editor.close();await lease.close()}catch(error){process.exitCode=1;evidence.cleanupError=String(error);evidence.outcome="Failed"}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
