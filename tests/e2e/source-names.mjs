import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],dir=path.dirname(output),screen="MENUPAGE_OPTIONS",row=screen+"/entry/4"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"source-name-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const panel=()=>page.getByRole("region",{name:"Selected properties"})
  const documents=()=>page.getByRole("tablist",{name:"Open documents"})
  const search=()=>page.getByRole("textbox",{name:"Search Elements",exact:true})
  const beforeDiscovery=await lease.journal()
  for(const [id,expected] of [
    ["MENUPAGE_START_MENU",["Start Game","Options","Quit Game"]],
    ["MENUPAGE_PAUSE_MENU",["Resume","Start New Game","Map","Stats","Brief","Options","Quit Game"]],
  ]){
    const root=tree(id),expanded=await root.getAttribute("aria-expanded")==="true"
    if(!expanded)await root.locator(".disclosure").click()
    const labels=await Promise.all(expected.map((_,slot)=>tree(id+"/entry/"+slot).getAttribute("aria-label")))
    assert.deepEqual(labels,expected)
    evidence.checks.push({action:"Read default source instance names",screen:id,labels})
    if(!expanded)await root.locator(".disclosure").click()
  }
  for(const [term,id,name] of [
    ["FEC_GSL","MENUPAGE_CONTROLLER_PC_OLD3/entry/3","Show Head Bob"],
    ["FED_LWR","MENUPAGE_SAVE_UNUSED/entry/0","Warning"],
    ["FEQ_SRE","MENUPAGE_EXIT/entry/0","Quit Game Prompt"],
    ["FEM_SL1","MENUPAGE_CHOOSE_LOAD_SLOT/entry/0","Save Slot 1"],
    ["MENUACTION_LOADRADIO",screen+"/entry/1","Audio Setup"],
  ]){
    await search().fill(term)
    assert.equal(await tree(id).getAttribute("aria-label"),name)
    evidence.checks.push({action:"Find a source occurrence by its original key or Action",term,id,name})
  }
  await search().fill("")
  assert.deepEqual(await lease.journal(),beforeDiscovery)
  async function open(id){
    await tree(id).press("Enter")
    await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
    await panel().getByLabel("Search Properties").fill("Name")
  }
  async function checkOwningScreen(name){
    const search=panel().getByLabel("Search Properties")
    const value=panel().locator('[data-property-id="core.screen"] dd')
    for(const term of [screen,name]){
      await search.fill(term)
      assert.deepEqual((await value.innerText()).split("\n"),[name,screen])
    }
    await search.fill("Name")
  }
  await open(screen)
  await page.locator('canvas[data-standard-screen="MENUPAGE_OPTIONS"][data-drawn=true]').waitFor()
  const original=await lease.store(),stock=await designRaster(page)
  const gxt=path.join(lease.folder(),"TEXT","american.gxt"),dictionary=await fs.readFile(gxt)
  const doc=()=>panel().getByRole("textbox",{name:"Document Name",exact:true})
  const item=()=>panel().getByRole("textbox",{name:"Instance Name",exact:true})
  evidence.step="Rename a compiled Options screen independently of its game caption"
  assert.equal(await doc().count(),1,"A registered source screen exposes its Document Name")
  const originalName=await doc().inputValue(),alias="Réglages QA",control="sKiN Chooser QA"
  let revision=original.revision
  async function committed(){
    const next=++revision
    const saved=await until(async()=>{const s=await lease.store();return s.revision===next && s},"Expected one name transaction")
    assert.deepEqual(saved.overrides,original.overrides)
    assert.deepEqual(saved.project,original.project)
    return saved
  }
  await doc().fill(" ");await doc().press("Enter")
  assert.equal(await doc().getAttribute("aria-invalid"),"true")
  await doc().press("Escape");assert.deepEqual(await lease.store(),original)
  await doc().fill(alias);await doc().press("Enter")
  assert.equal((await committed()).editor[screen]["core.name"],alias)
  await documents().getByRole("tab",{name:alias,exact:true}).waitFor()
  await until(async()=>await tree(screen).getAttribute("aria-label")===alias,"Elements published the document alias")
  if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
  await open(row)
  await checkOwningScreen(alias)
  const oldControl=await item().inputValue()
  const inline=()=>page.getByRole("textbox",{name:"Rename "+oldControl,exact:true})
  async function beginRename(){
    await tree(row).click({button:"right"})
    await page.getByRole("menuitem",{name:"Rename",exact:true}).click()
    await inline().waitFor()
  }
  const savedName=await lease.journal()
  await beginRename()
  await inline().fill("   ");await inline().press("Enter")
  assert.equal(await inline().getAttribute("aria-invalid"),"true")
  await search().click();await search().fill("Main Menu")
  await tree(row).waitFor({state:"hidden"})
  await search().fill("")
  await beginRename()
  assert.equal(await inline().inputValue(),"   ")
  assert.deepEqual(await lease.journal(),savedName)
  await search().click()
  await editor.close();page=await editor.launch(path.join(dir,"source-name-profile"));await lease.connect(page)
  await open(row)
  assert.equal(await item().inputValue(),"   ")
  await beginRename()
  assert.equal(await inline().inputValue(),"   ")
  await inline().press("Escape")
  assert.equal(await item().inputValue(),oldControl)
  assert.deepEqual(await lease.journal(),savedName)
  evidence.checks.push({action:"Rejected inline Rename survives filtering and reconnect; Escape restores the owner name",owner:row})
  await beginRename()
  await inline().fill(control);await inline().press("Enter")
  assert.equal((await committed()).editor[row]["core.name"],control)
  await until(async()=>await item().inputValue()===control && await tree(row).getAttribute("aria-label")===control,
    "Tree Rename published in Properties and Elements")
  assert.equal(await designRaster(page),stock)
  await search().fill(control);await tree(row).waitFor()
  await search().fill("")
  await button(page,"Open Navigation Map").press("Enter")
  const map=page.getByRole("region",{name:"Navigation Map"})
  const node=map.locator('.react-flow__node[data-id="'+screen+'"]')
  await node.waitFor();assert.equal(await node.getAttribute("aria-label"),alias)
  const route=map.locator('.react-flow__edge[data-id="'+row+'|MENUACTION_PLAYERSETUP|MENUPAGE_SKIN_SELECT"]')
  assert.ok((await route.getAttribute("aria-label")).startsWith(control))
  assert.ok((await route.getAttribute("aria-label")).endsWith("PLAYER SKIN SETUP"))
  await node.focus();await node.press("Escape")
  await button(page,"Undo").click();await committed()
  await until(async()=>await item().inputValue()===oldControl,"Undo restored source control name")
  await button(page,"Redo").click();const renamed=await committed()
  const expectedEditor={...original.editor,[screen]:{...original.editor?.[screen],"core.name":alias},
    [row]:{...original.editor?.[row],"core.name":control}}
  assert.deepEqual(renamed.editor,expectedEditor)
  await editor.close();page=await editor.launch(path.join(dir,"source-name-profile"));await lease.connect(page)
  await open(row);await until(async()=>await item().inputValue()===control,"Reconnect published the saved instance name")
  await checkOwningScreen(alias)
  await until(async()=>await tree(screen).getAttribute("aria-label")===alias,"Elements published the document alias")
  assert.deepEqual(await lease.store(),renamed)
  await button(panel(),"Restore Original Name").click();await committed()
  await open(screen);await button(panel(),"Restore Original Name").click()
  const reset=await committed()
  assert.deepEqual(reset.editor??{},original.editor??{})
  evidence.step="Await the published original document name in Properties, Elements and the tab"
  await until(async()=>await doc().inputValue()===originalName &&
    await tree(screen).getAttribute("aria-label")===originalName &&
    await documents().getByRole("tab",{name:originalName,exact:true}).count()===1,
    "Restore Original Name published across the document")
  assert.deepEqual(await fs.readFile(gxt),dictionary)
  assert.equal(await designRaster(page),stock)
  await open(row);await checkOwningScreen(originalName)
  evidence.checks.push({action:"Compiled screen and row aliases, typed target, graph, search, invalid draft, Undo/Redo, reopen and contextual name restoration",
    screen,row,originalName,oldControl,alias,control,stock,revision})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"source-name-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
