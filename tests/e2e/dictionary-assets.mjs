import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  async function open(){page=await editor.launch(path.join(dir,"dictionary-profile"));await lease.connect(page)}
  const files=()=>path.join(lease.folder(),"TEXT")
  const region=()=>page.getByRole("region",{name:"Game text assets"})
  const details=()=>page.getByRole("region",{name:"Selected game text"})
  async function browse(name){
    await page.getByRole("tablist",{name:"Interface Browser"}).getByRole("tab",{name:"Assets",exact:true}).click()
    await page.getByRole("textbox",{name:"Search Assets"}).fill("TEXT/"+name)
    assert.equal(await region().getByRole("button").count(),1,"One exact installed game-text asset")
    await button(region(),name).press("Enter")
    await details().getByText("TEXT/"+name,{exact:true}).waitFor()
  }
  async function verified(name){
    await browse(name)
    const bytes=await fs.readFile(path.join(files(),name)),sha=createHash("sha256").update(bytes).digest("hex")
    await details().getByText(sha,{exact:true}).waitFor()
    const count=bytes.readUInt32LE(4)/12
    assert.equal(await details().locator("dt").filter({hasText:/^Tables$/}).locator("..").locator("dd").innerText(),String(count))
    evidence.checks.push({name,sha,bytes:bytes.length,tables:count})
  }
  await open()
  const before=await lease.journal(),stock=await designRaster(page),name="StudioQaAsset.GxT"
  evidence.step="Index the installed dictionaries and inspect their true source identity"
  for(const filename of (await fs.readdir(files())).filter(f=>/\.gxt$/i.test(f)).sort())await verified(filename)
  assert.deepEqual(await lease.journal(),before);assert.equal(await designRaster(page),stock)
  await editor.close()
  const extra=path.join(files(),name)
  await fs.writeFile(extra,Buffer.from("invalid dictionary"),{flag:"wx"})
  await open();await browse(name)
  await details().getByText("Unavailable",{exact:true}).waitFor()
  assert.ok((await details().innerText()).length>name.length)
  assert.deepEqual(await lease.journal(),before)
  await editor.close()
  assert.equal((await fs.stat(extra)).nlink,1)
  await fs.writeFile(extra,await fs.readFile(path.join(files(),"french.gxt")))
  await open();await verified(name)
  assert.deepEqual(await lease.journal(),before);assert.equal(await designRaster(page),stock)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"dictionary-assets-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
