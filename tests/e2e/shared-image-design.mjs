import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2]
const focusedLayout=process.argv.includes("--shared-image-layout")
const lease=privateAuthoringLease(output,focusedLayout?"shared-image-layout":"shared-image-design")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const logo="MENUPAGE_START_MENU/image/vc_logo"
const backdrop="MENUPAGE_START_MENU/backdrop", backdropImage=backdrop+"/image"
const rotation="transform.rotation", source="image.source"
const stockImage="FRONTEN1/background"
let page

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>properties().getByLabel("Search Properties")
const field=label=>page.getByLabel(label,{exact:true})
const raster=()=>designRaster(page)
const same=(hash,label)=>until(async()=>await raster()===hash,label)
const changed=(hash,label)=>until(async()=>{const next=await raster();return next!==hash && next},label)

async function launch(){
  page=await editor.launch(path.join(path.dirname(output),"shared-image-profile"))
  await lease.connect(page)
  await page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]').waitFor()
}

async function select(id){
  await tree(id).click()
  await until(async()=>await tree(id).getAttribute("aria-selected")==="true",`Select ${id}`)
  await search().fill("")
}

async function transaction(action,command,perform,step=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const state=await lease.store()
    assert.ok(state.revision<=before.revision+1,`One transaction for ${action}`)
    return state.revision===before.revision+1 && state
  },action)
  assert.equal(after.cursor,before.cursor+step)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command)
  assert.deepEqual(after.project??{},before.project??{})
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(after.revision),"Paint "+action)
  evidence.checks.push({action,command,revision:after.revision,owner:event.element})
  return after
}

async function manage(owner){
  await tree(owner).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
}

async function choose(label,value){
  await page.getByRole("combobox",{name:label,exact:true}).fill(value)
  await page.getByRole("option",{name:value,exact:true}).click()
}

async function selectChoice(label,value){
  const control=page.getByRole("combobox",{name:label,exact:true})
  await control.press("Enter")
  const id=await until(async()=>await control.getAttribute("aria-expanded")==="true" &&
    await control.getAttribute("aria-controls"),`Open ${label}`)
  await page.locator(`[id="${id}"]`).getByRole("option",{name:value,exact:true}).click()
}

async function leave(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}

async function insert(name){
  await button(page,"Add Element").click()
  const state=await transaction(`Insert ${name}`,"insert",()=>button(page,name).click())
  const id=state.history.at(-1).element
  await until(async()=>await tree(id).getAttribute("aria-selected")==="true","Select inserted Image")
  return id
}

async function resetScope(property,label){
  await button(page,`Reset ${property}`).click()
  await page.getByRole("menuitem",{name:label,exact:true}).click()
}

function recordInherited(state,design,owners,field,steps){
  for(const owner of owners){
    assert.equal(state.overrides[owner]["core.shared"],design)
    assert.equal(state.overrides[owner][field],undefined)
    assert.ok(!state.overrides[owner]["core.sharedBaseline"]?.includes(field))
    evidence.checks.push({id:"shared-image-property",owner,field,scope:"shared-definition",design,revision:state.revision,steps})
  }
}

async function sharedMapping(design,linked,baseline){
  const address=page.getByRole("combobox",{name:"Texture Addressing",exact:true})
  await address.press("Enter")
  assert.equal(await page.getByRole("option",{name:"Wrap",exact:true}).isDisabled(),true)
  await page.keyboard.press("Escape")
  const clamped=await transaction("Set the shared sampler to Clamp","shared-set",()=>selectChoice("Texture Addressing","Clamp"))
  assert.equal(clamped.sharedDesigns[design].fields["image.address"],3)
  recordInherited(clamped,design,[logo,linked],"image.address",["Rejected Wrap on a masked link","Committed Clamp in the definition"])
  const clampedPixels=await raster()
  for(const [id,label] of [["topLeft","Top Left"],["topRight","Top Right"],["bottomLeft","Bottom Left"],["bottomRight","Bottom Right"]]){
    await button(page,label).click()
    for(const axis of ["U","V"]){
      const name=label+" "+axis,key="uv."+id+axis,input=field(name)
      assert.equal(await input.getAttribute("placeholder"),"Instance Value")
      const bytes=await lease.journal()
      await input.fill("2")
      assert.equal(await input.getAttribute("aria-invalid"),"true")
      await input.press("Escape")
      await input.fill("0.375")
      const preview=await changed(clampedPixels,"Preview "+name+" on the linked artwork")
      assert.deepEqual(await lease.journal(),bytes)
      await input.press("Escape")
      await same(clampedPixels,"Cancel "+name)
      await input.fill("0.375")
      const saved=await transaction("Commit shared "+name,"shared-set",()=>input.press("Enter"))
      assert.equal(saved.sharedDesigns[design].fields[key],0.38)
      await same(preview,"Accepted "+name+" matches the preview")
      await transaction("Restore shared "+name,"shared-reset",()=>button(page,"Reset "+name+" to Creation Defaults").click())
      await same(clampedPixels,"Restore both source mappings for "+name)
      recordInherited(saved,design,[logo,linked],key,["Rejected out-of-range value","Preview and Escape without a journal write",
        "Committed one rounded definition value","Reset restored the preceding Design raster"])
    }
    await button(page,label).click()
  }
  await transaction("Restore per-image source addressing","shared-reset",()=>button(page,"Reset Texture Addressing to Creation Defaults").click())
  await same(baseline,"Reset preserves the original sampler on each image")
  await button(page,"Crop Size").click()
  async function crop(label,key,value){
    const input=field(label),pixels=await raster(),bytes=await lease.journal()
    await input.fill(String(value))
    const preview=await changed(pixels,"Preview shared "+label)
    assert.deepEqual(await lease.journal(),bytes)
    const next=await transaction("Commit shared "+label,"shared-set",()=>input.press("Enter"))
    assert.equal(next.sharedDesigns[design].fields[key],value)
    await same(preview,"Saved "+label+" matches its preview")
    recordInherited(next,design,[logo,linked],key,["Committed an integer texel value","Saved raster matched the isolated preview"])
  }
  await field("Crop Width").fill("257")
  assert.equal(await field("Crop Width").getAttribute("aria-invalid"),"true")
  await field("Crop Width").press("Escape")
  await crop("Crop Width","image.cropWidth",128)
  await crop("Crop Height","image.cropHeight",96)
  await button(page,"Crop Origin").click()
  await crop("Crop X","image.cropX",32)
  await crop("Crop Y","image.cropY",24)
  for(const label of ["Crop X","Crop Y","Crop Width","Crop Height"]){
    await transaction("Restore inherited "+label,"shared-reset",()=>button(page,"Reset "+label+" to Creation Defaults").click())
  }
  await same(baseline,"Clearing all crop fields restores both original raster regions")
}

async function sharedEffects(design,linked){
  await select(linked)
  const fitted=await raster()
  await button(page,"Edit Shared").click()
  await sharedMapping(design,linked,fitted)
  const fit=await transaction("Center the artwork of both inheritors","shared-set",()=>selectChoice("Image Fit","Center"))
  assert.equal(fit.sharedDesigns[design].fields["image.fit"],3)
  assert.equal(fit.overrides[linked]["image.fit"],undefined)
  const source=await changed(fitted,"Shared Center fit changes Design")
  recordInherited(fit,design,[logo,linked],"image.fit",["Committed Center and observed a change in the combined Design raster"])
  async function treatment(label,field,value,apply){
    const changedStyle=await transaction(`Edit shared ${label}`,"shared-set",apply)
    assert.deepEqual(changedStyle.sharedDesigns[design].fields[field],value)
    const next=await changed(source,`Shared ${label} changes Design`)
    await transaction(`Restore shared ${label}`,"shared-reset",()=>button(page,`Reset ${label} to Creation Defaults`).click())
    await same(source,`Shared ${label} returns to its definition baseline`)
    await transaction(`Undo shared ${label} reset`,"shared-reset",()=>button(page,"Undo").click(),-1)
    await same(next,`Undo restores the shared ${label}`)
    await transaction(`Redo shared ${label} reset`,"shared-reset",()=>button(page,"Redo").click())
    await same(source,`Redo restores the shared ${label} baseline`)
    recordInherited(changedStyle,design,[logo,linked],field,["Committed one definition value","Observed Design change",
      "Reset, Undo and Redo restored the recorded rasters"])
  }
  await treatment("Horizontal Alignment","image.alignX",0,()=>selectChoice("Horizontal Alignment","Left"))
  await treatment("Vertical Alignment","image.alignY",2,()=>selectChoice("Vertical Alignment","Bottom"))
  await transaction("Reset both image destinations","shared-reset",()=>button(page,"Reset Image Fit to Creation Defaults").click())
  await same(fitted,"Shared Fit reset restores both destinations")
  assert.equal(await page.getByRole("combobox",{name:"Horizontal Alignment",exact:true}).isDisabled(),true)
  await leave()
  await search().fill("Image Fit")
  await transaction("Set Center fit for the overflow check","set",()=>selectChoice("Image Fit","Center"))
  await search().fill("")
  await changed(fitted,"Center fit changes the linked Image")
  await button(page,"Edit Shared").click()
  await transaction("Center the logo while retaining the local Center fit","shared-set",()=>selectChoice("Image Fit","Center"))
  await same(source,"Both Center fits reproduce their shared pixels")
  await treatment("Opacity","surface.opacity",0.64,async()=>{
    await field("Opacity").fill("64")
    await field("Opacity").press("Enter")
  })
  for(const [label,key] of [["Flip Horizontally","transform.flipX"],["Flip Vertically","transform.flipY"]]){
    await treatment(label,key,1,()=>page.getByRole("switch",{name:label,exact:true}).press("Space"))
  }
  await treatment("Texture Filter","image.filter",0,()=>selectChoice("Texture Filter","Nearest"))
  await treatment("Overflow","layout.overflow",0,()=>selectChoice("Overflow","Visible"))
  await treatment("Image Tint","image.tint",[154,231,188,153],async()=>{
    await button(page,"Image Tint").click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    const journal=await lease.journal()
    await hex.fill("9AE7BC99")
    await changed(source,"Preview shared tint on the linked images")
    assert.deepEqual(await lease.journal(),journal)
    await hex.press("Enter")
    if(await hex.isVisible())await hex.press("Escape")
  })
  await leave()
  await search().fill("Image Fit")
  const original=await transaction("Restore the linked Image's creation fit","reset",()=>resetScope("Image Fit","Reset to Creation Defaults"))
  assert.equal(original.overrides[linked]["image.fit"],0)
  await changed(source,"Restoring Stretch on the linked Image changes its raster")
  await transaction("Restore the inherited Center fit","reset",()=>resetScope("Image Fit","Reset to Shared"))
  await same(source,"Inherited Center restores both destinations")
  await search().fill("")
  await button(page,"Edit Shared").click()
  await transaction("Restore the definition's creation fit","shared-reset",()=>button(page,"Reset Image Fit to Creation Defaults").click())
  await same(fitted,"Clearing the shared Fit restores both original rasters")
  await leave()
  await select(logo)
  await search().fill("Image Fit")
  await transaction("Override only the source logo Fit","set",()=>selectChoice("Image Fit","Fit"))
  await tree(linked).click({modifiers:["Control"]})
  await search().fill("Image Layout")
  const control=label=>properties().getByRole("combobox",{name:label,exact:true})
  await until(async()=>(await control("Image Fit").innerText()).includes("Mixed"),"Mixed local and inherited Fit")
  assert.equal(await control("Horizontal Alignment").isDisabled(),true)
  await control("Image Fit").press("Enter")
  assert.equal(await page.getByRole("option",{name:"Tile",exact:true}).isDisabled(),true)
  await control("Image Fit").press("Escape")
  const both=await transaction("Set the two selected images to Center","set",()=>selectChoice("Image Fit","Center"))
  assert.deepEqual(new Set(both.history[both.cursor-1].owners),new Set([logo,linked]))
  await same(source,"The selection reproduces both Center rasters")
  await transaction("Align both selected images to Left","set",()=>selectChoice("Horizontal Alignment","Left"))
  const aligned=await changed(source,"Shared selection alignment changes the raster")
  const saved=await lease.journal()
  await editor.close()
  await launch()
  await same(aligned,"Selected image alignment survives reopening")
  assert.deepEqual(await lease.journal(),saved)
  await search().fill("Image Layout")
  await transaction("Return selected alignment to Shared","reset",()=>resetScope("Horizontal Alignment","Reset to Shared"))
  await same(source,"Both sources recover their inherited alignment")
  await transaction("Return selected fitting to Shared","reset",()=>resetScope("Image Fit","Reset to Shared"))
  await same(fitted,"Both sources recover their inherited Fit")
  await search().fill("Top Left U")
  const u=field("Top Left U")
  assert.equal(await u.getAttribute("placeholder"),"Mixed")
  const beforeUv=await lease.journal()
  await u.fill("0.25")
  const uvPreview=await changed(fitted,"Both destination meshes preview their Top Left U")
  assert.deepEqual(await lease.journal(),beforeUv)
  const uv=await transaction("Set Top Left U on both images","set",()=>u.press("Enter"))
  for(const owner of [logo,linked])assert.equal(uv.overrides[owner]["uv.topLeftU"],0.25)
  await same(uvPreview,"Selected UVs reproduce their preview")
  await transaction("Reset each selected source coordinate","reset",()=>resetScope("Top Left U","Reset to Each Baseline"))
  await same(fitted,"Source bias and creation coordinate each return to their own values")
  await transaction("Undo the selected UV Reset","reset",()=>button(page,"Undo").click(),-1)
  await same(uvPreview,"Undo restores both selected mappings")
  await transaction("Reveal shared coordinate inheritance","reset",()=>resetScope("Top Left U","Reset to Shared"))
  await same(fitted,"Both linked images return to their own sampling coordinates")
  await search().fill("Crop Width")
  const crop=field("Crop Width")
  assert.equal(await crop.getAttribute("placeholder"),"Mixed")
  await crop.fill("128")
  const cropped=await changed(fitted,"Selected crop previews both source regions")
  await transaction("Set both crop widths to 128 texels","set",()=>crop.press("Enter"))
  await same(cropped,"The selected crop matches the saved revision")
  await transaction("Restore each inherited crop width","reset",()=>resetScope("Crop Width","Reset to Shared"))
  await same(fitted,"Selected crop Reset restores both full raster widths")
  await select(linked)
}

async function journey(){
  await select(logo)
  const baseline=await lease.store()
  const baselinePixels=await raster()
  await manage(logo)
  await field("New Design Name").fill("Artwork Style")
  const defined=await transaction("Create an unused artwork style","shared-create",()=>button(page,"Create Shared Design").click())
  const design=defined.history.at(-1).element
  assert.equal(defined.sharedDesigns[design].kind,"image")
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.ok(await page.getByText("No images use this design.",{exact:true}).isVisible())
  await leave()
  await button(page,"Return to Properties").click()
  await choose("Shared Design","Artwork Style")
  await transaction("Link the source logo","shared-apply",()=>button(page,"Apply Shared Design").click())
  const linked=await insert("Add linked Artwork Style")
  let state=await lease.store()
  assert.equal(state.overrides[linked]["core.shared"],design)
  assert.equal(state.overrides[linked]["core.instance"].creation[source],null)
  assert.equal(state.overrides[linked]["core.instance"].caption,null)
  await same(baselinePixels,"Blank Image leaves the canvas unchanged")
  await search().fill("Image")
  const assigned=await transaction("Assign connected artwork to the linked Image","set",()=>choose("Image","Background"))
  assert.equal(assigned.overrides[linked][source],stockImage)
  assert.equal(assigned.overrides[logo][source],undefined)
  const art=await changed(baselinePixels,"Linked Image renders the chosen raster")
  await search().fill("")
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.equal(await page.getByRole("list",{name:"Shared Design Uses"}).getByRole("listitem").count(),2)
  const journal=await lease.journal()
  await field("Rotation").fill("361")
  assert.equal(await field("Rotation").getAttribute("aria-invalid"),"true")
  await same(art,"Invalid shared rotation keeps both inheritors unchanged")
  await field("Rotation").press("Escape")
  await field("Rotation").fill("123.456")
  const preview=await changed(art,"Both inheritors preview shared rotation")
  assert.deepEqual(await lease.journal(),journal)
  await field("Rotation").press("Escape")
  await same(art,"Escape cancels the shared draft")
  await field("Rotation").fill("123.456")
  state=await transaction("Save one shared rotation","shared-set",()=>field("Rotation").press("Enter"))
  assert.equal(state.sharedDesigns[design].fields[rotation],123.46)
  assert.deepEqual(state.overrides,JSON.parse(journal).overrides)
  await same(preview,"Saved shared rotation matches the preview")
  await leave()

  for(const [owner,baselineTarget] of [[logo,"Reset to Original"],[linked,"Reset to Creation Defaults"]]){
    await select(owner)
    await search().fill("Rotation")
    assert.equal(await field("Rotation").inputValue(),"123.46")
    assert.match(await properties().locator('[data-property-id="transform.rotation"]').innerText(),/Shared Design/u)
    await field("Rotation").fill("37")
    const local=await transaction(`Override rotation on ${owner}`,"set",()=>field("Rotation").press("Enter"))
    assert.equal(local.overrides[owner][rotation],37)
    assert.equal(local.overrides[owner===logo?linked:logo][rotation],undefined)
    const localPixels=await changed(preview,"The instance override affects its paint")
    await transaction(`Reset to the instance baseline on ${owner}`,"reset",()=>resetScope("Rotation",baselineTarget))
    await until(async()=>await field("Rotation").inputValue()==="0","Captured instance rotation")
    await transaction("Undo the instance baseline reset","reset",()=>button(page,"Undo").click(),-1)
    await same(localPixels,"Undo restores the instance paint")
    await transaction("Redo the instance baseline reset","reset",()=>button(page,"Redo").click())
    await transaction("Reveal the shared rotation","reset",()=>resetScope("Rotation","Reset to Shared"))
    await same(preview,"Reset to Shared restores both inherited results")
  }

  await sharedEffects(design,linked)
  await same(preview,"Definition and local fit resets restore the original linked treatment")
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await select(backdropImage)
  await choose("Shared Design","Artwork Style")
  const backgroundLink=await transaction("Apply the image treatment to Background Image","shared-apply",
    ()=>button(page,"Apply Shared Design").click())
  assert.equal(backgroundLink.overrides[backdropImage]["core.shared"],design)
  const backgroundPreview=await changed(preview,"The backdrop resolves the same treatment on its own raster")
  await transaction("Undo the backdrop treatment link","shared-apply",()=>button(page,"Undo").click(),-1)
  await same(preview,"Undo preserves both earlier image links")
  await transaction("Redo the backdrop treatment link","shared-apply",()=>button(page,"Redo").click())
  await same(backgroundPreview,"Redo restores the backdrop render")
  await search().fill("")
  await button(page,"Edit Shared").click()
  await button(page,"Top Right").click()
  await field("Top Right U").fill("0.65")
  const mapped=await transaction("Change the mapping with Background Image linked","shared-set",()=>field("Top Right U").press("Enter"))
  await changed(backgroundPreview,"The composition with the linked backdrop reflects the authored coordinate")
  await transaction("Undo the shared backdrop coordinate","shared-set",()=>button(page,"Undo").click(),-1)
  await same(backgroundPreview,"Undo recovers the linked backdrop composition")
  recordInherited(mapped,design,[backdropImage],"uv.topRightU",["Linked the source Background Image","Changed shared U and observed the composition",
    "Undo restored the preceding composition"])
  await leave()
  await transaction("Return the backdrop to its captured treatment","shared-apply",()=>button(page,"Undo").click(),-1)
  await same(preview,"Backdrop restored before reopen")

  const bytes=await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(),bytes)
  await same(preview,"The two image bindings reopen with the saved treatment")
  await select(linked)
  await search().fill("Image")
  await transaction("Restore the blank creation resource","reset",async()=>{
    await button(page,"Reset Image").click()
    await page.getByRole("menuitem",{name:"Reset to Creation Defaults",exact:true}).click()
  })
  const imagePicker=properties().getByRole("combobox",{name:"Image",exact:true})
  await until(async()=>await imagePicker.inputValue()==="No Image","Creation resource is unassigned")
  await transaction("Undo the image resource reset","reset",()=>button(page,"Undo").click(),-1)
  await same(preview,"Undo restores the assigned image and mapping")
  await search().fill("")
  const detached=await transaction("Detach and materialize the current treatment","shared-detach",()=>button(page,"Detach Shared Design").click())
  assert.equal(detached.overrides[linked][rotation],123.46)
  assert.equal(detached.overrides[linked][source],stockImage)
  assert.equal(detached.overrides[linked]["core.shared"],undefined)
  await same(preview,"Detaching keeps the same pixels")
  await manage(logo)
  const manager=page.getByRole("combobox",{name:"Manage Shared Designs",exact:true})
  await until(async()=>await manager.inputValue()==="Artwork Style","Management opens with the logo's linked definition")
  assert.equal(await button(page,"Delete Shared Design").isDisabled(),true)
  await field("New Design Name").fill("Artwork Style Copy")
  const copied=await transaction("Duplicate the style independently","shared-duplicate",()=>button(page,"Duplicate Shared Design").click())
  const copy=copied.history.at(-1).element
  assert.deepEqual(copied.sharedDesigns[copy].fields,copied.sharedDesigns[design].fields)
  assert.deepEqual(copied.sharedDesigns[copy].baseline,copied.sharedDesigns[copy].fields)
  await until(async()=>await manager.inputValue()==="Artwork Style Copy","Management selects the new copy")
  await transaction("Delete the unused copy","shared-delete",()=>button(page,"Delete Shared Design").click())
  assert.deepEqual((await lease.store()).overrides["MENUPAGE_START_MENU/entry/1"],baseline.overrides["MENUPAGE_START_MENU/entry/1"])
}

try {
  await launch()
  if(focusedLayout){
    const before=await lease.store(),[design]=Object.keys(before.sharedDesigns)
    const linked=Object.keys(before.overrides).find(id=>before.overrides[id]["core.instance"]?.preset==="image")
    await sharedEffects(design,linked)
  }else await journey()
  await editor.close()
  assert.equal(evidence.gameplaySessionsStarted,0)
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(problem=>({error:String(problem)}))
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
