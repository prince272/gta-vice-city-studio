import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output),screen="MENUPAGE_OUTRO",owner=screen+"/image/outro",field="sp.loading.outroImage"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"splash-assets")
let page
try{
  page=await editor.launch(path.join(dir,"stage-source-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]'),browser=page.getByRole("tablist",{name:"Interface Browser"})
  const detail=page.getByRole("region",{name:"Selected splash"}),folder=lease.folder()
  const canvas=()=>page.locator('canvas[aria-label="Outro Design canvas"][data-drawn=true]')
  async function choose(file){
    await browser.getByRole("tab",{name:"Assets",exact:true}).click()
    await page.getByLabel("Search Assets").fill(file)
    await button(page.getByRole("region",{name:"Splash image assets"}),file).press("Enter")
    await detail.getByText(file,{exact:true}).first().waitFor()
  }
  await tree(screen).press("Enter");await canvas().waitFor()
  if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
  await tree(owner).press("Enter")
  const stock=await designRaster(page),journal=await lease.journal(),file="txd/LOADSC0.TXD"
  await choose(file)
  evidence.step="Use a qualified installed splash on the selected Outro Image"
  const use=button(detail,"Use Image");await use.waitFor({timeout:6000})
  assert.deepEqual(await lease.journal(),journal)
  await use.press("Enter")
  await until(async()=>(await lease.store()).overrides[owner]?.[field]==="splash:loadsc0","Explicit source assignment")
  const current=await until(async()=>{if(!await canvas().count())return false;const hash=await designRaster(page);return hash!==stock && hash},"Assigned loading image")
  await button(detail,"Find Uses").press("Enter")
  await detail.getByRole("list",{name:"Source uses"}).getByText("Outro Image · "+owner,{exact:true}).waitFor()
  await choose("txd/outro.txd");await button(detail,"Find Uses").press("Enter")
  await detail.getByText("Reset baseline · Outro Image · "+owner,{exact:true}).waitFor()
  evidence.checks.push({owner,field,file,stock,current})
  const archive=path.join(folder,file),original=await fs.readFile(archive),changed=Buffer.from(original)
  assert.equal((await fs.stat(archive)).nlink,1);changed[changed.length-1]^=1
  const assigned=await lease.journal()
  try{
    await fs.writeFile(archive,changed)
    await page.getByRole("alert").filter({hasText:/stage artwork changed|splash dictionary changed/i}).waitFor()
    await choose(file);await detail.getByText(/Unavailable.*changed/i).waitFor()
    assert.equal(await use.isEnabled(),false);assert.equal(await canvas().count(),0)
    assert.deepEqual(await lease.journal(),assigned)
  }finally{await fs.writeFile(archive,original)}
  await until(async()=>await canvas().count()===1 && await designRaster(page)===current,"Repair the original without changing its saved reference")
  assert.deepEqual(await lease.journal(),assigned)
  await browser.getByRole("tab",{name:"Elements",exact:true}).click()
  await tree(owner).press("Enter");const panel=page.getByRole("region",{name:"Selected properties"})
  await panel.getByLabel("Search Properties").fill("Outro Image")
  await button(panel,"Reset Outro Image to Original").click()
  await until(async()=>await canvas().count()===1 && await designRaster(page)===stock,"Restore original rendering")
  evidence.checks.push({action:"Unavailable resource, persistent reference and byte-exact live repair"})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"stage-source-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
