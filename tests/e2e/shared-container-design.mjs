import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"shared-panel-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=privateAuthoringLease(output,"main-menu-container-surface"), editor=stoppedEditor(evidence)
const screen="MENUPAGE_START_MENU", name="Menu Container Surface"
let page
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const canvas=()=>page.locator("canvas.design-surface")
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const search=label=>properties().getByLabel("Search Properties").fill(label)
const input=label=>page.getByLabel(label,{exact:true})
const combo=label=>page.getByRole("combobox",{name:label,exact:true})
const raster=()=>designRaster(page)

async function launch(){
  page=await editor.launch(profile)
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
}
async function transaction(label,command,action,step=1){
  evidence.step=label
  const before=await lease.store()
  await action()
  const after=await until(async()=>{
    const current=await lease.store()
    assert.ok(current.revision<=before.revision+1,"One journal edit for "+label)
    return current.revision===before.revision+1 && current
  },label)
  assert.equal(after.cursor,before.cursor+step)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Paint "+label)
  evidence.checks.push({action:label,command,revision:after.revision,element:event.element,fields:event.fields})
  return after
}
async function select(id){
  await tree(id).click()
  await until(async()=>await tree(id).getAttribute("aria-selected")==="true","Select "+id)
}
async function add(label){
  await select(screen)
  await button(page,"Add Element").click()
  const state=await transaction("Add "+label,"insert",()=>elementOption(page,label).click())
  const id=state.history[state.cursor-1].element
  assert.equal(state.overrides[id]["core.instance"].preset,"container")
  assert.equal(state.overrides[id]["core.instance"].parent,screen)
  await select(id)
  return id
}
async function pick(label,option){
  await combo(label).fill(option)
  await page.getByRole("option",{name:option,exact:true}).click()
}
async function asset(label){
  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  const assets=page.getByRole("region",{name:"Image assets"})
  await button(assets,label).click()
  const detail=page.getByRole("region",{name:"Selected image",exact:true})
  await detail.getByText(label,{exact:true}).waitFor()
  return detail
}
async function colour(label,hex){
  await button(page,label).click()
  const field=page.getByRole("dialog",{name:label,exact:true}).getByRole("textbox",{name:"Hex",exact:true})
  await field.fill(hex)
  await field.press("Enter")
  if(await field.isVisible())await field.press("Escape")
}
async function choose(label,option){
  await combo(label).press("Enter")
  await page.getByRole("option",{name:option,exact:true}).click()
}
async function enter(label,value){
  await input(label).fill(String(value))
  await input(label).press("Enter")
}
async function leave(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function reset(label,target){
  await button(page,"Reset "+label).click()
  await page.getByRole("menuitem",{name:"Reset to "+target,exact:true}).click()
}

// Sample visibly separate interiors at the two authored Container locations. Both
// rectangles exclude overlays, panel edges and the sibling's painted surface.
async function containerPixels(){
  const samples=await canvas().evaluate(node=>{
    const context=node.getContext("2d")
    return [205,325].map(y=>Array.from(context.getImageData(
      Math.round(node.width*270/640),Math.round(node.height*y/448),20,12).data))
  })
  return samples.map(bytes=>createHash("sha256").update(Buffer.from(bytes)).digest("hex"))
}

try{
  await launch()
  const first=await add("Container")
  await search("Location")
  await transaction("Place first Container for the surface probe X","set",()=>enter("X",160))
  await transaction("Place first Container for the surface probe Y","set",()=>enter("Y",180))
  await tree(first).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await input("New Design Name").fill(name)
  const created=await transaction("Create a Container definition","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history[created.cursor-1].element
  const baseline=created.sharedDesigns[design].baseline
  assert.equal(created.sharedDesigns[design].kind,"container")
  assert.deepEqual(created.sharedDesigns[design].fields,baseline)
  assert.deepEqual(baseline["surface.color"],[255,255,255,255])
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  await page.getByText("No containers use this design.",{exact:true}).waitFor()
  assert.equal(await combo("Source Image").count(),0)
  assert.equal(await combo("Font Family").count(),0)
  await leave()
  await button(page,"Return to Properties").click()
  await pick("Shared Design",name)
  await transaction("Apply the definition to the first Container","shared-apply",()=>button(page,"Apply Shared Design").click())
  const second=await add("Add linked "+name)
  await search("Location")
  await transaction("Place second Container for the surface probe X","set",()=>enter("X",160))
  await transaction("Separate the two Container surfaces","set",()=>enter("Y",300))
  await search("")
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.equal(await page.getByRole("list",{name:"Shared Design Uses"}).getByRole("listitem").count(),2)
  const originalPixels=await containerPixels(), originalRaster=await raster()
  const owners=(await lease.store()).overrides
  async function shared(label,field,value,perform){
    const saved=await transaction(label,"shared-set",perform)
    assert.deepEqual(saved.sharedDesigns[design].fields[field],value)
    assert.deepEqual(saved.overrides,owners)
    return saved
  }
  const assets=await asset("Background")
  await shared("Assign installed Background artwork through Assets","surface.backImage","FRONTEN1/background",()=>button(assets,"Use Image").click())
  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  assert.deepEqual(await containerPixels(),originalPixels)
  await shared("Draw the shared background on both Containers","surface.fill",2,()=>choose("Fill Style","Image"))
  const textured=await until(async()=>{
    const pixels=await containerPixels()
    return pixels.every((hash,index)=>hash!==originalPixels[index]) && pixels
  },"Both linked Container interiors painted the assigned image")
  evidence.checks.push({action:"Both Container interiors changed",owners:[first,second],solid:originalPixels,textured})
  const stretched=await raster()
  for(const [label,value] of [["Fit",1],["Center",3],["Fill/Crop",2],["Tile",4],["Stretch",0]]){
    const previous=await raster()
    await shared("Apply shared "+label,"image.fit",value,()=>choose("Image Fit",label))
    await until(async()=>await raster()!==previous,"Render "+label+" independently")
    if(value===4){
      const list=await asset("Vice City Logo")
      assert.equal(await button(list,"Use Image").count(),0)
      await page.getByRole("tab",{name:"Elements",exact:true}).click()
    }
  }
  await until(async()=>await raster()===stretched,"Restore Stretch artwork")
  await shared("Enable rounded corners","surface.corner",1,()=>choose("Corner Shape","Rounded"))
  const bytes=await lease.journal(), radius=input("Corner Radius")
  await radius.fill("45")
  assert.equal(await radius.getAttribute("aria-invalid"),"true")
  await radius.press("Escape")
  assert.deepEqual(await lease.journal(),bytes)
  await shared("Round both Containers at two-decimal precision","surface.radius",12.13,()=>enter("Corner Radius",12.129))
  await shared("Tint the shared fill","surface.color",[197,223,170,255],()=>colour("Fill Colour","C5DFAAFF"))
  await shared("Enable shared Container borders","surface.border",1,()=>page.getByRole("switch",{name:"Border Visible",exact:true}).press("Space"))
  await shared("Set the shared border width","surface.borderWidth",4.25,()=>enter("Border Width",4.25))
  await shared("Set the shared border colour","surface.borderColor",[210,40,70,255],()=>colour("Border Colour","D22846FF"))
  const beforeDetails=await lease.journal()
  await button(page,"Stroke Details").press("Space")
  assert.deepEqual(await lease.journal(),beforeDetails)
  for(const [label,value] of [["Dashed",1],["Dotted",2],["Solid",0]]){
    const previous=await raster()
    await shared("Paint "+label+" borders","surface.borderStyle",value,()=>choose("Border Style",label))
    await until(async()=>await raster()!==previous,label+" border paint")
  }
  for(const [label,value] of [["Center",1],["Outside",2],["Inside",0]]){
    const previous=await raster()
    await shared("Draw strokes "+label,"surface.strokePosition",value,()=>choose("Stroke Position",label))
    await until(async()=>await raster()!==previous,label+" stroke geometry")
  }
  const rounded=await raster()
  await shared("Change shared opacity","surface.opacity",0.64,()=>enter("Opacity",64))
  const translucent=await until(async()=>{const hash=await raster();return hash!==rounded && hash},"Render shared opacity")
  await transaction("Reset definition opacity","shared-reset",()=>button(page,"Reset Opacity to Creation Defaults").click())
  await until(async()=>await raster()===rounded,"Definition opacity reset recovered the previous render")
  await transaction("Undo definition opacity reset","shared-reset",()=>button(page,"Undo").click(),-1)
  await until(async()=>await raster()===translucent,"Undo recovered shared opacity")
  await leave()
  await select(second)
  await search("Opacity")
  assert.equal(await input("Opacity").inputValue(),"64")
  await transaction("Override one Container's opacity","set",()=>enter("Opacity",28))
  const local=await raster()
  assert.notEqual(local,translucent)
  await transaction("Pin the Container creation opacity","reset",()=>reset("Opacity","Creation Defaults"))
  assert.equal(await input("Opacity").inputValue(),"100")
  await transaction("Undo the Container's pinned opacity","reset",()=>button(page,"Undo").click(),-1)
  await until(async()=>await raster()===local,"Undo restored local opacity")
  await transaction("Redo the Container's pinned opacity","reset",()=>button(page,"Redo").click())
  await transaction("Reveal shared opacity on the Container","reset",()=>reset("Opacity","Shared"))
  await until(async()=>await raster()===translucent,"Reset to Shared restored both surfaces")
  const linkedJournal=await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(),linkedJournal)
  await until(async()=>await raster()===translucent,"Reopen reproduced both linked Containers")
  await select(second)
  const instanceAssets=await asset("Vice City Logo")
  const reassigned=await transaction("Assign logo artwork through the selected Container's Assets","set",()=>button(instanceAssets,"Use Image").click())
  assert.equal(reassigned.overrides[second]["surface.backImage"],"FRONTEN1/vc_logo")
  assert.equal(reassigned.overrides[first]["surface.backImage"],undefined)
  assert.notEqual(await raster(),translucent)
  await page.getByRole("tab",{name:"Elements",exact:true}).click()
  await search("Background Image")
  await transaction("Reveal the inherited Container backing","reset",()=>reset("Background Image","Shared"))
  await until(async()=>await raster()===translucent,"Shared background recovered after asset assignment")
  await search("")
  const detached=await transaction("Detach while preserving this Container's treatment","shared-detach",()=>button(page,"Detach Shared Design").click())
  assert.equal(detached.overrides[second]["core.shared"],undefined)
  assert.equal(detached.overrides[second]["surface.backImage"],"FRONTEN1/background")
  assert.equal(detached.overrides[first]["core.shared"],design)
  await until(async()=>await raster()===translucent,"Detach preserved the two surfaces")
  assert.notEqual(originalRaster,translucent)
  await editor.close()
  assert.equal(evidence.gameplaySessionsStarted,0)
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(String)
  if(page)await page.screenshot({path:path.join(path.dirname(output),"shared-panel-failure.png")}).catch(()=>{})
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
