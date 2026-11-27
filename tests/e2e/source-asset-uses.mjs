import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {inspectPropertyOwner} from "./property-owner.mjs"
const output=process.argv[2],dir=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"source-uses-profile"));await lease.connect(page)
  const browser=page.getByRole("tablist",{name:"Interface Browser"})
  const query=page.getByRole("textbox",{name:"Search Assets"})
  async function inspect(scope,name,search,expected){
    evidence.step="Find uses of "+search
    await browser.getByRole("tab",{name:"Assets",exact:true}).click()
    await query.fill(search)
    const section=page.getByRole("region",{name:scope==="splash"?"Splash image assets":"Game text assets"})
    await button(section,name).press("Enter")
    const panel=page.getByRole("region",{name:scope==="splash"?"Selected splash":"Selected game text"})
    const find=button(panel,"Find Uses")
    await find.waitFor({timeout:6000})
    const title=scope==="splash"?await panel.locator(".property-owner h2").innerText():name
    const identity=await inspectPropertyOwner(panel,title,scope==="splash"?"Splash Image":"Game Text")
    if(await find.getAttribute("aria-expanded")!=="true")await find.press("Enter")
    const result=panel.getByRole("list",{name:"Source uses"})
    const uses=await result.getByRole("listitem").allTextContents()
    assert.deepEqual(uses,expected,search+" has only the confirmed source uses")
    if(!expected.length)await panel.getByText("No uses",{exact:true}).waitFor()
    evidence.checks.push({asset:search,uses,identity})
  }
  const initial=await lease.journal(),stock=await designRaster(page)
  for(const [file,roles] of [
    ["txd/outro.txd",["Outro Image · MENUPAGE_OUTRO/image/outro"]],
    ["txd/LOADSC0.TXD",["Initial loading artwork · LoadingScreen"]],
    ["txd/LOADSC11.TXD",["Random loading artwork · GetRandomSplashScreen · pair 3"]],
    ["txd/SPLASH3.TXD",["Island loading artwork · GetLevelSplashScreen · level 3"]],
    ["txd/LOADSC13.TXD",[]],
  ])await inspect("splash",file,file,roles)
  const english="TEXT/american.gxt",french="TEXT/french.gxt"
  await inspect("dictionary","american.gxt",english,["Game Language · selected","Design game text · active","English caption fallback"])
  await inspect("dictionary","french.gxt",french,[])
  assert.deepEqual(await lease.journal(),initial);assert.equal(await designRaster(page),stock)
  async function language(label){
    await browser.getByRole("tab",{name:"Elements",exact:true}).click()
    await page.locator('[data-instance-id="MENUPAGE_START_MENU"]').press("Enter")
    const panel=page.getByRole("region",{name:"Selected properties"})
    evidence.checks.push(await inspectPropertyOwner(panel,"Main Menu","Screen"))
    await panel.getByLabel("Search Properties").fill("Language")
    await panel.getByRole("combobox",{name:"Language",exact:true}).click()
    await page.getByRole("option",{name:label,exact:true}).click()
    await until(async()=>((await lease.store()).project?.game?.["game.language"]??"american").toLowerCase()===(label==="French"?"french":"american"),"Language commit")
  }
  await language("French");const switched=await lease.journal()
  await inspect("dictionary","french.gxt",french,["Game Language · selected","Design game text · active"])
  await inspect("dictionary","american.gxt",english,["English caption fallback"])
  assert.deepEqual(await lease.journal(),switched)
  await language("English")
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"source-uses-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
