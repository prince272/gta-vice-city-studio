import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],dir=path.dirname(output),options="MENUPAGE_OPTIONS",quit="MENUPAGE_EXIT"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  async function connect(){page=await editor.launch(path.join(dir,"standard-type-profile"));await lease.connect(page)}
  await connect()
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const props=()=>page.getByRole("region",{name:"Selected properties"})
  const size=()=>props().getByLabel("Font Size",{exact:true})
  async function select(screen,id){
    await tree(screen).press("Enter")
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    await tree(id).press("Enter")
    await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
    await props().getByLabel("Search Properties").fill("Typography")
    await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
  }
  const base=await lease.store()
  let rev=base.revision
  const saved=async()=>{const next=++rev;return until(async()=>{
    const state=await lease.store();return state.revision===next && state
  },"One source type transaction at revision "+next)}
  evidence.step="Find the source option Font Size and Font Family"
  const first=options+"/entry/0"
  await select(options,first)
  assert.equal(await size().count(),1,"Source menu option owns an adjustable Font Size")
  for(const [screen,id,role] of [[options,first,"row"],[quit,quit+"/entry/0","prompt"],[quit,quit+"/heading","heading"]]){
    await select(screen,id)
    const family=()=>props().getByRole("combobox",{name:"Font Family",exact:true})
    assert.equal(await size().inputValue(),"21")
    const originalFace=await family().inputValue(),stock=await designRaster(page)
    await size().fill("0");await size().press("Enter")
    assert.equal(await size().getAttribute("aria-invalid"),"true")
    await size().press("Escape")
    assert.equal((await lease.store()).revision,rev)
    await size().fill("31.25")
    const draft=await until(async()=>{const hash=await designRaster(page);return hash!==stock && hash},"Source size draft drew "+role)
    assert.equal((await lease.store()).revision,rev)
    await size().press("Escape")
    await until(async()=>await designRaster(page)===stock,"Cancel restored source pixels")
    await size().fill("31.25");await size().press("Enter")
    const changed=await saved();assert.equal(changed.overrides[id]["text.size"],31.25)
    const resized=await until(async()=>{const hash=await designRaster(page);return hash!==stock && hash},"Resized "+role+" produced a different raster")
    assert.equal(resized,draft)
    await family().click();await family().fill("Bowlby One")
    await page.getByRole("option",{name:"Bowlby One Regular",exact:true}).click()
    const styled=await saved(),face=styled.overrides[id]["text.face"]
    assert.match(face,/^font:/);assert.equal(styled.overrides[id]["text.size"],31.25)
    const painted=await until(async()=>{const hash=await designRaster(page);return hash!==resized && hash},"Assigned exact bundled face paints "+role)
    await button(page,"Undo").click();await saved();await until(async()=>await designRaster(page)===resized,"Undo face assignment")
    await button(page,"Redo").click();await saved();await until(async()=>await designRaster(page)===painted,"Redo face assignment")
    await editor.close();await connect();await select(screen,id)
    await until(async()=>await designRaster(page)===painted,"Restored exact typography after reconnect")
    await button(props(),"Reset Font Family to Original").click();await saved()
    await until(async()=>await designRaster(page)===resized,"Restored original face")
    await button(props(),"Reset Font Size to Original").click();await saved()
    await until(async()=>await designRaster(page)===stock,"Restored original source size")
    assert.equal(await family().inputValue(),originalFace)
    evidence.checks.push({id,role,face,stock,resized,painted,revision:rev})
  }
  const final=await lease.store();assert.deepEqual(final.overrides,base.overrides)
  const quitHeading=quit+"/heading",name="Source Menu Lettering"
  const search=value=>props().getByLabel("Search Properties").fill(value)
  async function setSize(value){
    await size().fill(String(value));await size().press("Enter");return saved()
  }
  async function link(screen,id){
    await select(screen,id);await search("Shared Design")
    await props().getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
    await page.getByRole("option",{name,exact:true}).click()
    await button(props(),"Apply Shared Design").click();await saved()
  }
  evidence.step="Inherit one shared font size across a source option and a different screen heading"
  await select(options,first)
  await tree(first).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByRole("textbox",{name:"New Design Name",exact:true}).fill(name)
  await button(page,"Create Shared Design").click()
  const created=await saved(),design=created.history[created.cursor-1].element
  await button(page,"Return to Properties").click()
  await link(options,first);await link(quit,quitHeading)
  await button(props(),"Edit Shared").click()
  await page.getByLabel("Search Properties").fill("Font Size")
  const sharedSize=page.getByLabel("Font Size",{exact:true})
  await sharedSize.fill("34.5");await sharedSize.press("Enter")
  assert.equal((await saved()).sharedDesigns[design].fields["text.size"],34.5)
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  async function inherited(screen,id){
    await select(screen,id)
    await until(async()=>await size().inputValue()==="34.5","Linked source inherits shared size")
    const local=evidence.checks.find(check=>check.id===id)
    return until(async()=>{const image=await designRaster(page);return image!==local.stock && image},"Shared size paints "+id)
  }
  const inheritedRow=await inherited(options,first),inheritedHeading=await inherited(quit,quitHeading)
  await setSize(44)
  const overridden=await until(async()=>{const image=await designRaster(page);return image!==inheritedHeading && image},"Local heading override")
  await button(props(),"Reset Font Size").click()
  await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click();await saved()
  await until(async()=>await designRaster(page)===inheritedHeading,"Restored inherited heading pixels")
  await select(options,first)
  await until(async()=>await designRaster(page)===inheritedRow,"Independent inherited option retained its pixels")
  evidence.checks.push({action:"Share typography between source documents and reset a local override",design,inheritedRow,inheritedHeading,overridden,revision:rev})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"standard-text-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
