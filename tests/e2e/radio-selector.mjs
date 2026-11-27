import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const screen="MENUPAGE_SOUND_SETTINGS",root=screen+"/entry/6"
const first=root+"/wildstyle",second=root+"/flash"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const props=()=>page.getByRole("region",{name:"Selected properties"})
const search=text=>props().getByLabel("Search Properties").fill(text)
const width=()=>props().getByLabel("Station Width",{exact:true})
const provider=()=>props().locator('[data-property-id="setting.radioStation"]').getByRole("combobox")
async function open(){
  page=await editor.launch(path.join(folder,"radio-profile"))
  await lease.connect(page)
}
async function editNumber(label,value){
  await search(label)
  const input=props().getByLabel(label,{exact:true})
  await input.fill(String(value))
  await input.press("Enter")
  return input
}
async function editedFrame(previous){
  return until(async()=>{const frame=await designRaster(page);return frame!==previous && frame},"Repaint the authored carousel")
}
async function persisted(owners,field,value){
  return until(async()=>{
    const store=await lease.store()
    return owners.every(id=>store.overrides[id]?.[field]===value) && store
  },"Record "+field+" on the selected owners")
}
try{
  evidence.step="Select the connected Sound Settings carousel"
  await open()
  await tree(screen).press("Enter")
  for(const id of [screen,root]){
    if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
  }
  await tree(root).press("Enter")
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
  await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
  const stock=await designRaster(page)
  await editNumber("First Icon Anchor",242.25)
  const moved=await editedFrame(stock)
  await persisted([root],"sp.radio.startX",242.25)
  await button(props(),"Reset First Icon Anchor to Original").click()
  await until(async()=>await designRaster(page)===stock,"Restore the stock anchor")
  evidence.checks.push({owner:root,field:"sp.radio.startX",stock,moved,restored:238})

  evidence.step="Author station artwork separately from the selected station"
  await tree(first).press("Enter")
  const originalArt=await designRaster(page)
  await search("Selected Image")
  await props().getByRole("combobox",{name:"Selected Image",exact:true}).click()
  await page.getByRole("option",{name:"Vice City Logo",exact:true}).click()
  const art=await editedFrame(originalArt)
  await persisted([first],"state.selected.image.source","FRONTEN1/vc_logo")
  await button(props(),"Reset Selected Image to Original").click()
  await until(async()=>await designRaster(page)===originalArt,"Restore the original selected sprite")
  await editNumber("Station Width",77.25)
  await persisted([first],"layout.width",77.25)
  await tree(second).click({modifiers:["Control"]})
  await search("Station Width")
  assert.equal(await width().getAttribute("placeholder"),"Mixed")
  const mixedFrame=await designRaster(page),beforeMixed=await lease.store()
  await editNumber("Station Width",72.25)
  const changed=await persisted([first,second],"layout.width",72.25)
  assert.equal(changed.revision,beforeMixed.revision+1)
  const frame=await editedFrame(mixedFrame)
  const invalid=await editNumber("Station Width",-0.01)
  assert.equal(await invalid.getAttribute("aria-invalid"),"true")
  assert.equal((await lease.store()).revision,changed.revision)
  await invalid.press("Escape")
  await editor.close()
  await open()
  await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
  await until(async()=>await tree(first).getAttribute("aria-selected")==="true" && await tree(second).getAttribute("aria-selected")==="true",
    "Recover both selected station identities")
  await until(async()=>await designRaster(page)===frame,"Recover the authored station geometry")
  await search("Station Width")
  await button(props(),"Reset Station Width to Original").click()
  await persisted([first,second],"layout.width",undefined)
  evidence.checks.push({owners:[first,second],field:"layout.width",art,frame,revision:changed.revision,mixed:72.25,invalid:-0.01})
  await search("Station Image")
  await props().getByRole("combobox",{name:"Station Image",exact:true}).click()
  await page.getByRole("option",{name:"FEVER",exact:true}).click()
  const textures=await persisted([first],"sp.radio.wildstyle.texture","FRONTEN2/fever")
  assert.equal(textures.overrides[second]["sp.radio.flash.texture"],"FRONTEN2/fever")
  await button(props(),"Reset Station Image to Original").click()
  await persisted([first],"sp.radio.wildstyle.texture",undefined)
  await persisted([second],"sp.radio.flash.texture",undefined)
  evidence.checks.push({owners:[first,second],fields:["sp.radio.wildstyle.texture","sp.radio.flash.texture"],revision:textures.revision})
  evidence.step="Hide, lock and restore the selected station artwork in Design"
  await tree(first).press("Enter")
  await search("Editor Visibility")
  const originalVisible=await designRaster(page),outline=page.locator('.design-selection[data-owner="'+first+'"]')
  await outline.waitFor()
  await props().getByRole("switch",{name:"Editor Visibility",exact:true}).click()
  await outline.waitFor({state:"detached"})
  const hidden=await editedFrame(originalVisible)
  await button(props(),"Reset Editor Visibility to Original").click()
  await outline.waitFor()
  await until(async()=>await designRaster(page)===originalVisible,"Restore the stock station drawing")
  await search("Editor Locked")
  await props().getByRole("switch",{name:"Editor Locked",exact:true}).click()
  await search("Station Width")
  assert.equal(await width().isDisabled(),true)
  await search("Editor Locked")
  await props().getByRole("switch",{name:"Editor Locked",exact:true}).click()
  evidence.checks.push({owner:first,originalVisible,hidden,fields:["editor.visible","editor.lock"]})

  evidence.step="Sample the radio provider with and without the optional MP3 channel"
  await tree(root).press("Enter")
  await search("")
  const journal=await lease.journal()
  await provider().click()
  assert.equal(await page.getByRole("option").count(),9)
  await page.getByRole("option",{name:"FLASH FM",exact:true}).click()
  await until(async()=>await provider().isEnabled() && (await provider().innerText()).includes("FLASH FM"),"Finish the isolated station transition")
  await button(props(),"Station Label").click()
  assert.equal(await tree(root+"/value/caption/FEA_FM1").getAttribute("aria-selected"),"true")
  await tree(root).press("Enter")
  await button(props(),"Station Artwork").click()
  assert.equal(await tree(second).getAttribute("aria-selected"),"true")
  await tree(root).press("Enter")
  await button(page,"View Options").click()
  await page.getByRole("menuitemcheckbox",{name:"MP3 Channel Available",exact:true}).click()
  await page.keyboard.press("Escape")
  assert.equal(await props().locator('[data-property-id="source.stationRange"] dd').innerText(),"0–9")
  await provider().click()
  assert.equal(await page.getByRole("option").count(),10)
  await page.getByRole("option",{name:"MP3 PLAYER",exact:true}).click()
  await until(async()=>await provider().isEnabled() && (await provider().innerText()).includes("MP3 PLAYER"),"Finish the MP3 station transition")
  await button(page,"View Options").click()
  await page.getByRole("menuitemcheckbox",{name:"MP3 Channel Available",exact:true}).click()
  await page.keyboard.press("Escape")
  assert.equal(await props().locator('[data-property-id="source.stationRange"] dd').innerText(),"0–8")
  assert.match(await provider().innerText(),/WILDSTYLE/)
  assert.deepEqual(await lease.journal(),journal)
  evidence.checks.push({owner:root,provider:"setting.radioStation",stationCounts:[9,10,9],restored:"WILDSTYLE"})
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  process.exitCode=1
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(folder,"radio-selector-failure.png")})
  }
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
