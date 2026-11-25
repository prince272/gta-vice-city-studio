import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output),main="MENUPAGE_START_MENU"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"previous-type-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
  async function view(entry,name){
    await button(page,"View Options").click()
    for(const submenu of ["Backdrop Transition",entry])await page.getByRole("menuitem",{name:submenu,exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).click()
  }
  async function previous(name){
    await tree(main).press("Enter");await canvas().waitFor()
    await view("Previous Screen",name);await view("Fixed Phase","Previous (0%)")
    await until(async()=>await canvas().getAttribute("data-backdrop-alpha")==="0","Fixed previous phase")
    await canvas().evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    return designRaster(page)
  }
  const base=await lease.store()
  let rev=base.revision
  for(const [name,id] of [["Options","MENUPAGE_OPTIONS/entry/0"],["Quit Game","MENUPAGE_EXIT/entry/0"],["Start Game","MENUPAGE_NEW_GAME/heading"]]){
    evidence.step="Carry "+id+" into the Main Menu previous-screen composition"
    const stock=await previous(name)
    async function target(){
      await view("Fixed Phase","Target (100%)")
      await until(async()=>await canvas().getAttribute("data-backdrop-alpha")==="255","Settled target")
      return designRaster(page)
    }
    const settled=await target()
    async function select(){
      const screen=id.split("/")[0];await tree(screen).press("Enter")
      if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
      await tree(id).press("Enter");await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
      await page.getByLabel("Search Properties").fill("Typography")
      await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
    }
    await select()
    const panel=()=>page.getByRole("region",{name:"Selected properties"})
    const size=panel().getByLabel("Font Size",{exact:true}),source=await designRaster(page)
    await size.fill("39");await size.press("Enter");rev++
    await until(async()=>(await lease.store()).revision===rev,"One authored size transaction")
    const changed=await until(async()=>{const hash=await designRaster(page);return hash!==source && hash},"Source canvas reflects the edit")
    const before=await lease.journal(),composed=await previous(name)
    assert.notEqual(composed,stock,"Previous-screen text uses the authored source size")
    assert.deepEqual(await lease.journal(),before)
    assert.equal(await target(),settled,"Settled Main Menu is independent of the earlier screen")
    await select()
    const family=panel().getByRole("combobox",{name:"Font Family",exact:true})
    await family.click();await family.fill("Bowlby One")
    await page.getByRole("option",{name:"Bowlby One Regular",exact:true}).click();rev++
    const assigned=await until(async()=>{const state=await lease.store();return state.revision===rev && state.overrides[id]["text.face"]},"Save exact previous source face")
    const styled=await until(async()=>{const hash=await designRaster(page);return hash!==changed && hash},"Source uses assigned bundled face")
    const facePrevious=await previous(name)
    assert.notEqual(facePrevious,composed,"Previous-screen compositor uses the same exact face")
    assert.equal(await target(),settled)
    await select();await button(panel(),"Reset Font Family to Original").click();rev++
    await until(async()=>(await lease.store()).revision===rev,"Restore source face")
    await until(async()=>await designRaster(page)===changed,"Source size retained after face reset")
    assert.equal(await previous(name),composed)
    await select();await button(panel(),"Reset Font Size to Original").click();rev++
    await until(async()=>(await lease.store()).revision===rev,"Restore source typography")
    await until(async()=>await designRaster(page)===source,"Source pixels recovered")
    assert.equal(await previous(name),stock)
    evidence.checks.push({id,source,changed,stock,composed,assigned,styled,facePrevious,settled,revision:rev})
  }
  assert.deepEqual((await lease.store()).overrides,base.overrides)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"previous-type-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
