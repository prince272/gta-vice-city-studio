import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {inspectPropertyOwner} from "./property-owner.mjs"

const output=process.argv[2], dir=path.dirname(output), main="MENUPAGE_START_MENU"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"assets-profile"));await lease.connect(page)
  const tabs=page.getByRole("tablist",{name:"Interface Browser"})
  const tab=name=>tabs.getByRole("tab",{name,exact:true})
  const query=name=>page.getByRole("textbox",{name,exact:true})
  const snapshot=await lease.journal(),stock=await designRaster(page)
  const elements=query("Search Elements"),assets=query("Search Assets")
  const originalElement=await page.locator('[data-instance-id][aria-selected="true"]').getAttribute("data-instance-id")
  await elements.fill("Options")
  // The optional Clear/Reveal buttons change the textbox width inside the full-width group.
  const groupBox=input=>input.evaluate(el=>{
    const {x,y,width,height}=el.closest('[data-slot="input-group"]').getBoundingClientRect()
    return {x,y,width,height}
  })
  const before=await groupBox(elements)
  await tab("Assets").click()
  const images=page.getByRole("region",{name:"Image assets"}),fonts=page.getByRole("region",{name:"Font assets"})
  const properties=page.getByRole("tabpanel",{name:"Properties",exact:true})
  await button(images,"Vice City Logo").click()
  const imageDetails=properties.getByRole("region",{name:"Selected image"})
  const selectedInProperties=await imageDetails.isVisible()
  evidence.checks.push(await inspectPropertyOwner(imageDetails,"Vice City Logo","Image"))
  evidence.inspection={owner:"FRONTEN1/vc_logo",selectedInProperties,selectedInBrowser:await images.getByRole("region",{name:"Selected image"}).isVisible(),
    resourceSelected:await button(images,"Vice City Logo").getAttribute("aria-pressed"),unchangedJournal:Buffer.compare(await lease.journal(),snapshot)===0}
  evidence.step="Find one stationary Assets query beneath the tabs"
  assert.equal(await assets.count(),1,"Expected one Search Assets field")
  assert.equal(await page.getByRole("tabpanel",{name:"Assets"}).getByRole("textbox").count(),1)
  const after=await groupBox(assets)
  assert.ok(Math.abs(before.y-after.y)<=2 && Math.abs(before.x-after.x)<=2 && Math.abs(before.width-after.width)<=2,JSON.stringify({before,after}))
  const browse=async(term,section,name)=>{
    evidence.step="Search Assets for "+term
    await assets.fill(term)
    const hit=button(section,name);await hit.waitFor()
    await hit.press("Enter")
    assert.equal(await hit.getAttribute("aria-pressed"),"true")
  }
  await browse("FRONTEN1/vc_logo",images,"Vice City Logo")
  assert.ok(selectedInProperties,"Image inspection belongs to Properties")
  assert.equal(evidence.inspection.selectedInBrowser,false)
  assert.equal(await fonts.getByRole("button").count(),0)
  async function filter(label){
    await button(page,"Filter assets").click()
    await page.getByRole("menuitemradio",{name:label,exact:true}).press("Enter")
  }
  await filter("Used on Current Screen")
  await browse("models/fronten1.txd sp.menu.logo.texture",images,"Vice City Logo")
  await filter("Imported or Replaced")
  assert.equal(await button(images,"Vice City Logo").count(),0)
  await filter("Missing or Unsupported")
  assert.equal(await button(images,"Vice City Logo").count(),0)
  assert.equal(await properties.getByRole("region",{name:"Selected image"}).isVisible(),true)
  await filter("All Assets")
  evidence.checks.push({action:"Archive path and property usage find the Main Menu logo. Filters preserve its inspection and exclude a healthy stock asset."})
  await browse("FRONTEN1/vc_logom",images,"Vice City Logo Mask")
  const maskDetails=properties.getByRole("region",{name:"Selected image"})
  await maskDetails.getByText("FRONTEN1/vc_logom",{exact:true}).waitFor()
  await maskDetails.getByText(/texels · Mask/).waitFor()
  evidence.checks.push(await inspectPropertyOwner(maskDetails,"Vice City Logo Mask","Mask"))
  assert.equal(await properties.getByRole("region",{name:"Selected font"}).count(),0)
  await browse("Bowlby One",fonts,"Bowlby One Regular")
  const fontDetails=properties.getByRole("region",{name:"Selected font"})
  await fontDetails.waitFor({timeout:4000})
  evidence.checks.push(await inspectPropertyOwner(fontDetails,"Bowlby One Regular","Font"))
  assert.equal(await properties.getByRole("region",{name:"Selected image"}).count(),0)
  assert.equal(await images.locator("li button").count(),0)
  await tab("Elements").click();assert.equal(await elements.inputValue(),"Options")
  assert.equal(await properties.getByRole("region",{name:"Selected font"}).count(),0)
  await properties.getByLabel("Search Properties").waitFor()
  await elements.fill("")
  assert.equal(await page.locator('[data-instance-id][aria-selected="true"]').getAttribute("data-instance-id"),originalElement)
  await tab("Assets").click();assert.equal(await assets.inputValue(),"Bowlby One")
  await button(page,"Clear asset search").press("Enter")
  assert.equal(await assets.inputValue(),"");assert.ok(await assets.evaluate(el=>el===document.activeElement))
  const viewport=page.getByRole("tabpanel",{name:"Assets"}).locator('[data-slot="scroll-area-viewport"]')
  // All stock resources fit in the tall host window. Exercise the list at a supported
  // compact window size and compare search geometry within that same viewport.
  evidence.step="Scroll the overflowing Assets results without moving Search"
  const fullSize=await viewport.evaluate(el=>({height:el.clientHeight,content:el.scrollHeight}))
  const bounds=await editor.constrainWindow(1.25)
  await until(async()=>await viewport.evaluate(el=>el.scrollHeight-el.clientHeight>32),"Stock resources overflow the compact results viewport")
  const fixed=await groupBox(assets)
  await viewport.hover();await page.mouse.wheel(0,780)
  await until(async()=>await viewport.evaluate(el=>el.scrollTop>0),"Only asset results scroll")
  const scrolled=await groupBox(assets);assert.deepEqual(scrolled,fixed)
  // Capture the settled offset so the switch measures tab-local restoration.
  const offset=await viewport.evaluate(el=>new Promise(resolve=>{
    let previous=el.scrollTop,stable=0
    function frame(){
      const current=el.scrollTop
      stable=current===previous?stable+1:0
      previous=current
      if(stable===3)resolve(current);else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }))
  await tab("Elements").click()
  assert.equal(await elements.inputValue(),"")
  await tab("Assets").click()
  assert.equal(await assets.inputValue(),"")
  const restoredOffset=await viewport.evaluate(el=>el.scrollTop)
  assert.ok(offset>0 && Math.abs(restoredOffset-offset)<=1,JSON.stringify({offset,restoredOffset}))
  assert.equal(await designRaster(page),stock);assert.deepEqual(await lease.journal(),snapshot)
  assert.equal(await page.locator('[data-instance-id="'+main+'"]').count(),1)
  evidence.checks.push({action:"One query filters source images, native masks and bundled fonts, preserves each tab’s query and stays fixed during scrolling",before,after,fullSize,bounds,fixed,scrolled,offset,restoredOffset})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"asset-search-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}

