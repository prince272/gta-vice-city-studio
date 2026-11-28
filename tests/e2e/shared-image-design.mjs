import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

import {assertSharedConstraintReferences} from "./constraint-journey.mjs"

const output=process.argv[2]
const focusedLayout=process.argv.includes("--shared-image-layout")
const focusedSurface=process.argv.includes("--shared-image-surface")
const focusedBounds=process.argv.includes("--shared-image-bounds")
const cursorParts=path.parse(output).name==="shared-image-cursor-parts"
const cursorOffsets=path.parse(output).name==="shared-cursor-shadow-offsets"
const lease=privateAuthoringLease(output,focusedLayout || focusedSurface || focusedBounds?"shared-image-layout":"shared-image-design")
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
  const control=field(label).and(page.getByRole("combobox"))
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
  const state=await transaction(`Insert ${name}`,"insert",()=>elementOption(page,name).click())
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
      const sourceValue=clamped.originals[logo][key]
      const createdValue=clamped.overrides[linked]["core.instance"].creation[key]
      assert.equal(typeof sourceValue,"number")
      assert.equal(typeof createdValue,"number")
      assert.notEqual(sourceValue,createdValue,"The logo and new image have different source UV coordinates")
      assert.equal(await input.inputValue(),"")
      assert.equal(await input.getAttribute("placeholder"),"Mixed")
      assert.equal(await input.locator("xpath=ancestor::*[@data-property-id][1]").getAttribute("data-modified"),"false")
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
  for(const label of ["Crop Origin","Crop Size"])assert.equal(await button(page,label).count(),0)
  for(const label of ["Crop X","Crop Y","Crop Width","Crop Height"]){
    const input=field(label)
    await input.waitFor()
    assert.equal(await input.evaluate(node=>node.closest(".property-compound-body")===null),true)
  }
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
  await crop("Crop X","image.cropX",32)
  await crop("Crop Y","image.cropY",24)
  for(const label of ["Crop X","Crop Y","Crop Width","Crop Height"]){
    await transaction("Restore inherited "+label,"shared-reset",()=>button(page,"Reset "+label+" to Creation Defaults").click())
  }
  await same(baseline,"Clearing all crop fields restores both original raster regions")
}

async function sharedBounds(design,linked){
  await select(logo)
  const canvas=page.locator("canvas.design-surface")
  const box=async()=>JSON.parse(await canvas.getAttribute("data-logo-bounds"))
  const logoOrigin=async()=>JSON.parse(await canvas.getAttribute("data-logo-origin"))
  const sizing=async(w,h)=>{
    await button(page,"Preview Size").click()
    await page.getByRole("menuitemradio",{name:`${w} × ${h}`,exact:true}).click()
    await until(async()=>await canvas.getAttribute("data-raster")===`${w}x${h}`,"Apply preview size")
  }
  const savedViewport=(await canvas.getAttribute("data-raster")).split("x").map(Number)
  await sizing(800,600)
  const initial=await lease.store(), geometry=await box(), calibrated=await logoOrigin()
  await button(page,"Edit Shared").click()
  for(const [key,axis,direction,w,h,options] of [
    ["layout.constraintX","x","Horizontal",1280,720,["Left","Center","Right","Left and right","Scale"]],
    ["layout.constraintY","y","Vertical",1280,720,["Top","Center","Bottom","Top and bottom","Scale"]],
  ]){
    await sizing(w,h)
    const extent=axis==="x"?w:h, reference=axis==="x"?800:600
    const control=page.locator(`[data-property-id="${key}"]`).getByRole("combobox")
    const diagram=page.getByRole("group",{name:"Constraint diagram",exact:true})
    const origin=async()=>(await logoOrigin())[axis]
    assert.equal(await control.locator('[data-slot="select-value"]').innerText(),options[0])
    assert.equal(await diagram.getAttribute(`data-constraint-${direction.toLowerCase()}`),"0")
    await until(async()=>Math.abs(await origin()-calibrated[axis])<0.002,"Keep the default margin")
    for(const [value,option] of options.entries()){
      if(value===0)continue
      await sizing(800,600)
      const target=value===1?`${direction} center`:value===2?option:undefined
      const previous=await lease.store()
      const state=await transaction(`Set ${direction.toLowerCase()} constraint to ${option}`,"shared-set",()=>
        target?button(diagram,target).press("Space"):selectChoice(`${direction} Constraint`,option))
      assert.equal(state.sharedDesigns[design].fields[key],value)
      assertSharedConstraintReferences(previous,state,[logo,linked],{[key]:reference})
      assert.equal(await control.locator('[data-slot="select-value"]').innerText(),option)
      assert.equal(await diagram.getAttribute(`data-constraint-${direction.toLowerCase()}`),String(value))
      await until(async()=>Math.abs(await origin()-calibrated[axis])<0.002,"Keep the logo position at its reference size")
      await sizing(w,h)
      const expected=value===4?calibrated[axis]*extent/reference:calibrated[axis]+(value===1?(extent-reference)/2:value===2?extent-reference:0)
      await until(async()=>Math.abs(await origin()-expected)<0.002,"Resolve the source logo with "+option)
      recordInherited(state,design,[logo,linked],key,["Saved "+option+" on the definition",
        "Both images inherit the same mode","Observed the resolved logo origin at "+w+" × "+h])
    }
    const scaled=await lease.store(), scaledOrigin=await origin(), pixels=await raster()
    const reset=await transaction(`Restore the ${direction.toLowerCase()} constraint`,"reset-constraints",()=>
      button(page,"Reset constraints").click())
    for(const axisField of ["layout.constraintX","layout.constraintY"])assert.equal(reset.sharedDesigns[design].fields[axisField],0)
    assertSharedConstraintReferences(scaled,reset,[logo,linked],{[key]:extent})
    await until(async()=>Math.abs(await origin()-scaledOrigin)<0.002,"Reset keeps the displayed image position")
    await same(pixels,"Reset keeps the displayed image layouts")
    const undone=await transaction("Undo the shared image reset","reset-constraints",()=>button(page,"Undo").click(),-1)
    assert.deepEqual(undone.overrides,scaled.overrides)
    assert.deepEqual(undone.sharedDesigns,scaled.sharedDesigns)
    for(const option of options.slice(1).reverse())
      await transaction(`Undo shared ${direction.toLowerCase()} ${option}`,"shared-set",()=>button(page,"Undo").click(),-1)
    const restored=await lease.store()
    assert.deepEqual(restored.overrides,initial.overrides)
    assert.deepEqual(restored.sharedDesigns,initial.sharedDesigns)
  }
  await sizing(...savedViewport)
  for(const label of ["Minimum Size","Maximum Size"])assert.equal(await button(page,label).count(),0)
  const inputs=[["layout.minWidth","Min Width",0],["layout.minHeight","Min Height",30],
    ["layout.maxWidth","Max Width",145.46],["layout.maxHeight","Max Height",151.75]]
  for(const [key,label,value] of inputs){
    const input=field(label)
    await input.waitFor()
    assert.equal(await input.evaluate(node=>node.closest(".property-compound-body")===null),true)
    assert.equal(await input.getAttribute("placeholder"),"Unset")
    await input.fill(String(value))
    const state=await transaction("Set shared "+label,"shared-set",()=>input.press("Enter"))
    assert.equal(state.sharedDesigns[design].fields[key],value)
    assert.deepEqual(state.overrides,initial.overrides)
    assert.deepEqual(await box(),geometry)
    recordInherited(state,design,[logo,linked],key,["Saved "+label+" without local writes","Existing logo dimensions stayed fixed"])
  }
  await field("Min Width").fill("146")
  assert.equal(await field("Min Width").getAttribute("aria-invalid"),"true")
  await field("Min Width").press("Escape")
  await transaction("Align resize handles with the viewport","shared-reset",()=>button(page,"Reset Rotation to Creation Defaults").click())
  await leave()
  await chooseZoom(page,75)
  const handle=page.locator(`.design-selection[data-owner="${logo}"] [data-resize-handle="1,1"]`)
  const rect=await handle.boundingBox()
  assert.ok(rect)
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2, before=await lease.journal(), unsized=await raster()
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+150,y+140,{steps:6})
  await until(async()=>{const bounds=await box();return bounds.width===145.46 && bounds.height===151.75},"Clamp the logo drag to inherited bounds")
  assert.deepEqual(await lease.journal(),before)
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await same(unsized,"Cancel the constrained drag")
  await search().fill("Min Width")
  const minimumWidth=()=>field("Min Width")
  assert.equal(await minimumWidth().inputValue(),"0")
  await minimumWidth().fill("20")
  await transaction("Override the logo minimum","set",()=>minimumWidth().press("Enter"))
  await transaction("Reveal the stock Unset minimum","reset",()=>resetScope("Min Width","Reset to Original"))
  assert.equal(await minimumWidth().getAttribute("placeholder"),"Unset")
  await transaction("Restore the explicit shared zero","reset",()=>resetScope("Min Width","Reset to Shared"))
  assert.equal(await minimumWidth().inputValue(),"0")
  await tree(linked).click({modifiers:["Control"]})
  await search().fill("Min Width")
  assert.equal(await minimumWidth().inputValue(),"0")
  await minimumWidth().fill("15")
  await transaction("Override both minima","set",()=>minimumWidth().press("Enter"))
  const saved=await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(),saved)
  await search().fill("Min Width")
  assert.equal(await minimumWidth().inputValue(),"15")
  await transaction("Reveal both shared bounds","reset",()=>resetScope("Min Width","Reset to Shared"))
  await transaction("Undo both shared resets","reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await minimumWidth().inputValue(),"15")
  await transaction("Redo both shared resets","reset",()=>button(page,"Redo").click())
  assert.equal(await minimumWidth().inputValue(),"0")
  await select(linked)
  await button(page,"Edit Shared").click()
  for(const [key,label] of inputs){
    const state=await transaction("Reset shared "+label,"shared-reset",()=>button(page,"Reset "+label+" to Creation Defaults").click())
    assert.equal(state.sharedDesigns[design].fields[key],undefined)
  }
  await field("Rotation").fill(String(initial.sharedDesigns[design].fields[rotation]))
  await transaction("Restore the shared rotation","shared-set",()=>field("Rotation").press("Enter"))
  const end=await lease.store()
  assert.deepEqual(end.overrides,initial.overrides)
  assert.deepEqual(end.sharedDesigns,initial.sharedDesigns)
  await leave()
  await select(linked)
}

async function sharedSurface(design,linked){
  await select(linked)
  const start=await lease.store(), original=await raster()
  const bounds=()=>page.locator("canvas.design-surface").getAttribute("data-logo-bounds")
  const originalBounds=await bounds()
  const commands=[]
  await button(page,"Edit Shared").click()
  async function save(label,key,value,perform,paint=true){
    const before=await raster()
    const state=await transaction("Set shared "+label,"shared-set",perform)
    assert.deepEqual(state.sharedDesigns[design].fields[key],value)
    assert.deepEqual(state.overrides,start.overrides)
    assert.equal(await bounds(),originalBounds)
    if(paint)await changed(before,"Paint "+label)
    else await same(before,"Keep the current surface while setting "+label)
    recordInherited(state,design,[logo,linked],key,[paint?"Observed the changed Design raster":"The committed setting preserved the previous raster",
      "One definition edit preserved instance overrides and logo bounds"])
    commands.push("shared-set")
  }
  const toggle=label=>page.getByRole("switch",{name:label,exact:true}).press("Space")
  const number=async(label,value)=>{await field(label).fill(String(value));await field(label).press("Enter")}
  async function colour(label,hex){
    await button(page,label).click()
    const input=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await input.fill(hex)
    await input.press("Enter")
    if(await input.isVisible())await input.press("Escape")
  }
  assert.equal(await field("Border Width").count(),0)
  assert.equal(await field("Corner Radius").count(),0)
  await save("Background Image","surface.backImage",stockImage,()=>choose("Background Image","Background"),false)
  await save("Image fill","surface.fill",2,()=>selectChoice("Fill Style","Image"))
  await save("Solid fill","surface.fill",1,()=>selectChoice("Fill Style","Solid"))
  await save("Fill Colour","surface.color",[24,132,52,128],()=>colour("Fill Colour","18843480"))
  await save("Border Visible","surface.border",1,()=>toggle("Border Visible"))
  const width=field("Border Width"), initialBorder=await raster(), bytes=await lease.journal()
  await width.fill("8.256")
  const preview=await changed(initialBorder,"Preview shared stroke width")
  await width.press("Escape")
  await same(initialBorder,"Cancel shared stroke width")
  assert.deepEqual(await lease.journal(),bytes)
  await save("Border Width","surface.borderWidth",8.26,()=>number("Border Width",8.256))
  await same(preview,"Saved width matches its preview")
  await save("Border Colour","surface.borderColor",[243,43,124,255],()=>colour("Border Colour","F32B7CFF"))
  const beforeDetails=await lease.journal()
  await button(page,"Stroke Details").press("Space")
  assert.deepEqual(await lease.journal(),beforeDetails)
  await save("Border Style","surface.borderStyle",1,()=>selectChoice("Border Style","Dashed"))
  await save("Stroke Position","surface.strokePosition",2,()=>selectChoice("Stroke Position","Outside"))
  await save("Corner Shape","surface.corner",1,()=>selectChoice("Corner Shape","Rounded"),false)
  await field("Corner Radius").fill("8192")
  assert.equal(await field("Corner Radius").getAttribute("aria-invalid"),"true")
  await field("Corner Radius").press("Escape")
  await save("Corner Radius","surface.radius",12.13,()=>number("Corner Radius",12.129))
  const sharedPaint=await raster()
  await transaction("Restore the shared stroke style","shared-reset",()=>button(page,"Reset Border Style to Creation Defaults").click())
  await changed(sharedPaint,"Reset to the definition's solid stroke")
  await transaction("Undo the shared stroke style Reset","shared-reset",()=>button(page,"Undo").click(),-1)
  await same(sharedPaint,"Undo restores the dashed stroke")
  await leave()
  await select(logo)
  await search().fill("Border Width")
  await transaction("Override logo stroke","set",()=>number("Border Width",2))
  commands.push("set")
  await tree(linked).click({modifiers:["Control"]})
  await search().fill("Border Width")
  assert.equal(await field("Border Width").getAttribute("placeholder"),"Mixed")
  const mixed=await raster(), prior=await lease.journal()
  await field("Border Width").fill("5.751")
  const paired=await changed(mixed,"Preview selected strokes")
  await field("Border Width").press("Escape")
  assert.deepEqual(await lease.journal(),prior)
  await same(mixed,"Cancel selected strokes")
  const both=await transaction("Set selected stroke widths","set",()=>number("Border Width",5.751))
  commands.push("set")
  for(const id of [logo,linked])assert.equal(both.overrides[id]["surface.borderWidth"],5.75)
  assert.equal(await bounds(),originalBounds)
  await same(paired,"Commit selected strokes")
  await search().fill("Fill Colour")
  const coloured=await transaction("Tint both selected fills","set",()=>colour("Fill Colour","3AAF94FF"))
  commands.push("set")
  for(const id of [logo,linked])assert.deepEqual(coloured.overrides[id]["surface.color"],[58,175,148,255])
  await changed(paired,"Both selected fills use the saved colour")
  await transaction("Restore both shared fill colours","reset",()=>resetScope("Fill Colour","Reset to Shared"))
  commands.push("reset")
  await same(paired,"The definition fill colour is visible again")
  await search().fill("Background Image")
  const backing=await transaction("Replace both backing images","set",()=>choose("Background Image","Mouse"))
  commands.push("set")
  for(const id of [logo,linked])assert.equal(backing.overrides[id]["surface.backImage"],"FRONTEN1/mouse")
  await same(paired,"The Solid fill keeps its dormant backing")
  await search().fill("Fill Style")
  await transaction("Paint the selected backing images","set",()=>selectChoice("Fill Style","Image"))
  commands.push("set")
  await changed(paired,"Image fill paints the selected backing")
  await transaction("Restore the shared Solid fill","reset",()=>resetScope("Fill Style","Reset to Shared"))
  commands.push("reset")
  await same(paired,"Restoring the shared fill preserves the chosen stroke")
  const saved=await lease.journal()
  await editor.close()
  await launch()
  await same(paired,"Both selected surfaces survive reconnect")
  assert.deepEqual(await lease.journal(),saved)
  await search().fill("Border Width")
  await transaction("Reveal shared border widths","reset",()=>resetScope("Border Width","Reset to Shared"))
  commands.push("reset")
  await same(sharedPaint,"Reset both strokes to their inherited width")
  await transaction("Undo the selected stroke Reset","reset",()=>button(page,"Undo").click(),-1)
  await same(paired,"Undo restores both overrides")
  await transaction("Redo the selected stroke Reset","reset",()=>button(page,"Redo").click())
  await same(sharedPaint,"Redo restores the shared surface")
  for(const command of commands.reverse())
    await transaction("Recover the preceding image surface",command,()=>button(page,"Undo").click(),-1)
  const recovered=await lease.store()
  assert.deepEqual(recovered.overrides,start.overrides)
  assert.deepEqual(recovered.sharedDesigns,start.sharedDesigns)
  await same(original,"All surface controls restored")
  await select(linked)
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
  assert.equal(await field("Horizontal Alignment").count(),0)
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
  const control=label=>properties().getByLabel(label,{exact:true}).and(properties().getByRole("combobox"))
  await until(async()=>(await control("Image Fit").innerText()).includes("Mixed"),"Mixed local and inherited Fit")
  assert.equal(await control("Horizontal Alignment").count(),0)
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
  assert.equal(await crop.evaluate(node=>node.closest(".property-compound-body")===null),true)
  assert.equal(await crop.getAttribute("placeholder"),"Mixed")
  await crop.fill("128")
  const cropped=await changed(fitted,"Selected crop previews both source regions")
  await transaction("Set both crop widths to 128 texels","set",()=>crop.press("Enter"))
  await same(cropped,"The selected crop matches the saved revision")
  await transaction("Restore each inherited crop width","reset",()=>resetScope("Crop Width","Reset to Shared"))
  await same(fitted,"Selected crop Reset restores both full raster widths")
  await select(linked)
}

async function cursorPartJourney(){
  const cursor="MENUPAGE_START_MENU/cursor",sprite=cursor+"/sprite",shadow=cursor+"/shadow"
  const spriteTint="sp.cursor.tint",shadowTint="sp.cursor.shadow",texture="sp.cursor.image.texture"
  const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
  const name="Pointer artwork"
  async function fixedPointer(){
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
    await until(()=>canvas().getAttribute("data-cursor-rectangles"),"Show the game cursor in stopped Design")
  }
  async function expandParts(){
    if(await tree(cursor).getAttribute("aria-expanded")==="false")await tree(cursor).locator(".disclosure").click()
  }
  const rects=()=>canvas().getAttribute("data-cursor-rectangles")
  const samples=()=>canvas().evaluate(node=>{
    const {size,sprite,shadow}=JSON.parse(node.dataset.cursorRectangles)
    return [sprite,shadow].map(({x,y})=>{
      const swatch=document.createElement("canvas")
      swatch.width=Math.ceil(size.width)+2
      swatch.height=Math.ceil(size.height)+2
      swatch.getContext("2d").drawImage(node,-Math.floor(x)+1,-Math.floor(y)+1)
      return swatch.toDataURL()
    })
  })
  const hex=()=>page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
  async function colourDraft(label,value){
    await button(page,label).click()
    await hex().fill(value)
  }
  async function commitColour(){
    const input=hex()
    await input.press("Enter")
    if(await input.isVisible())await input.press("Escape")
  }
  function observed(owner,field,scope,verified,options=[]){
    evidence.checks.push({id:"property-observations",owner,field,state:"normal",scope,verified,options})
  }
  await fixedPointer()
  await expandParts()
  if(cursorOffsets){
    const before=await lease.journal()
    const projections=[
      [cursor,"Cursor Size",["sp.cursor.width","sp.cursor.height"]],
      [cursor,"Hotspot",["sp.cursor.hotX","sp.cursor.hotY"]],
      [shadow,"Shadow Offset",["sp.cursor.shadowX","sp.cursor.shadowY"]],
    ]
    for(const [owner,group,fields] of projections){
      await select(owner)
      await search().fill(fields[1])
      assert.equal(await button(page,group).count(),0)
      const first=properties().locator(`[data-property-id="${fields[0]}"]`)
      await first.waitFor()
      const pair=first.locator("xpath=..")
      assert.ok((await pair.getAttribute("class")).split(/\s+/).includes("property-axes"))
      const shown=await pair.locator("[data-property-id]").evaluateAll(nodes=>nodes.map(node=>node.dataset.propertyId))
      assert.deepEqual(shown,fields)
      assert.equal(await pair.getByRole("textbox").count(),2)
      evidence.checks.push({id:"cursor-geometry-projection",owner,scope:"instance",group,fields:shown})
    }
    await select(sprite)
    await search().fill("Shadow Offset")
    assert.equal(await button(page,"Shadow Offset").count(),0)
    assert.deepEqual(await lease.journal(),before)
  }
  await select(shadow)
  await search().fill("Shadow X Offset")
  const offset=field("Shadow X Offset")
  await transaction("Separate the two cursor draws for independent pixel sampling","set",async()=>{
    await offset.fill("60");await offset.press("Enter")
  })
  const geometry=await rects(),original=await samples()
  const box=JSON.parse(geometry)
  assert.ok(box.shadow.x>box.sprite.x+box.size.width)
  await select(sprite)
  await manage(sprite)
  await field("New Design Name").fill(name)
  const created=await transaction("Capture the source cursor sprite treatment","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  assert.equal(created.sharedDesigns[design].kind,"image")
  assert.equal(created.sharedDesigns[design].baseline[source],undefined)
  await button(page,"Return to Properties").click()
  for(const owner of [sprite,shadow]){
    await select(owner)
    await choose("Shared Design",name)
    const linked=await transaction("Link "+owner,"shared-apply",()=>button(page,"Apply Shared Design").click())
    assert.equal(linked.overrides[owner]["core.shared"],design)
    observed(owner,"core.shared","instance",["control","setter","effective-value","single-commit"])
  }
  assert.deepEqual(await samples(),original)
  await button(page,"Edit Shared").click()
  await button(page,"Find Uses").click()
  assert.equal(await page.getByRole("list",{name:"Shared Design Uses"}).getByRole("listitem").count(),2)
  if(cursorOffsets){
    const x="sp.cursor.shadowX",y="sp.cursor.shadowY",xLabel="Shadow X Offset",yLabel="Shadow Y Offset"
    const height=await canvas().evaluate(node=>node.height)
    const basePointer=await canvas().getAttribute("data-pointer-position")
    async function position(xOffset,yOffset){
      await until(async()=>{
        const current=JSON.parse(await rects())
        assert.deepEqual(current.sprite,box.sprite)
        assert.deepEqual(current.size,box.size)
        assert.equal(await canvas().getAttribute("data-pointer-position"),basePointer)
        return Math.abs(current.shadow.x-current.sprite.x-xOffset*height/480)<0.001 &&
               Math.abs(current.shadow.y-current.sprite.y-yOffset*height/448)<0.001
      },"Paint the shadow at "+xOffset+", "+yOffset+" with the source pointer fixed")
    }
    async function sharedPair(){
      assert.equal(await button(page,"Shadow Offset").count(),0)
      await field(xLabel).waitFor()
      await field(yLabel).waitFor()
      for(const label of [xLabel,yLabel])assert.equal(await field(label).evaluate(node=>
        node.closest("[data-property-id]").parentElement.classList.contains("property-axes")),true)
    }
    async function number(label,value){
      await field(label).fill(value)
      await field(label).press("Enter")
    }
    evidence.step="Read the direct shared offsets, search by one axis, and verify responsive editing"
    const sharedPanel=page.getByRole("region",{name:"Shared Design Properties"})
    const query=sharedPanel.getByLabel("Search Properties")
    const untouched=await lease.journal()
    await sharedPair()
    await query.fill(yLabel)
    assert.equal(await field(yLabel).isVisible(),true)
    assert.equal(await sharedPanel.getByRole("combobox",{name:"Mask",exact:true}).count(),0)
    await query.fill("")
    await sharedPair()
    assert.equal(await field(xLabel).inputValue(),"60")
    assert.equal(await field(yLabel).inputValue(),"3")
    assert.equal(await sharedPanel.locator(`[data-property-id="${x}"]`).getAttribute("data-origin"),"Instance Value")
    const beforeOffsetPaint=await raster()
    await field(yLabel).fill("-16384.01")
    assert.equal(await field(yLabel).getAttribute("aria-invalid"),"true")
    async function measure(){
      const width=(await sharedPanel.boundingBox()).width
      const horizontalOverflow=await sharedPanel.evaluate(node=>node.scrollWidth-node.clientWidth)
      const [first,second]=await Promise.all([field(xLabel).boundingBox(),field(yLabel).boundingBox()])
      assert.ok(first && second && horizontalOverflow<=1)
      assert.ok(first.x+first.width<=second.x+1 || first.y+first.height<=second.y+1)
      return {width,horizontalOverflow,first,second}
    }
    async function resize(width){
      const handle=page.getByRole("separator",{name:"Resize Properties pane"})
      const current=(await sharedPanel.boundingBox()).width
      const box=await handle.boundingBox()
      const x=box.x+box.width/2,y=box.y+box.height/2
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+current-width,y,{steps:8})
      await page.mouse.up()
      await until(async()=>Math.abs((await sharedPanel.boundingBox()).width-width)<=1,"Resize Properties to "+width+" CSS px")
    }
    const initialWidth=(await sharedPanel.boundingBox()).width
    await resize(520)
    const ordinary=await measure()
    assert.ok(Math.abs(ordinary.first.y-ordinary.second.y)<=1 && ordinary.first.x+ordinary.first.width<=ordinary.second.x+1,
      "Both offset axes fit side by side at the comfortable width")
    await resize(224)
    const narrow=await measure()
    assert.ok(narrow.second.y>=narrow.first.y+narrow.first.height-1 &&
      Math.abs(narrow.first.x-narrow.second.x)<=1,JSON.stringify(narrow))
    await sharedPair()
    assert.equal(await field(yLabel).inputValue(),"-16384.01")
    assert.equal(await field(yLabel).getAttribute("aria-invalid"),"true")
    await resize(initialWidth)
    await field(yLabel).press("Escape")
    await position(60,3)
    assert.deepEqual(await lease.journal(),untouched)
    evidence.checks.push({id:"cursor-offset-editors",owner:shadow,scope:"shared-definition",
      ordinary,narrow,searchByChild:true,invalidDraftRetained:true,authoredWrites:0})
    await field(yLabel).fill("-7.555")
    await position(60,-7.56)
    assert.deepEqual(await lease.journal(),untouched)
    await field(yLabel).press("Escape")
    await position(60,3)
    const first=await transaction("Set shared X while the shadow retains a local offset","shared-set",()=>number(xLabel,"45.125"))
    assert.equal(first.sharedDesigns[design].fields[x],45.13)
    assert.equal(first.overrides[shadow][x],60)
    await position(60,3)
    assert.equal(await sharedPanel.locator(`[data-property-id="${x}"]`).getAttribute("data-modified"),"true")
    assert.equal(await sharedPanel.locator(`[data-property-id="${y}"]`).getAttribute("data-modified"),"false")
    assert.equal(await field(xLabel).evaluate(node=>getComputedStyle(node).fontWeight),"700")
    assert.equal(await field(yLabel).evaluate(node=>getComputedStyle(node).fontWeight),"400")
    const second=await transaction("Set shared Y with signed two-decimal precision","shared-set",()=>number(yLabel,"-7.555"))
    assert.equal(second.sharedDesigns[design].fields[y],-7.56)
    await position(60,-7.56)
    await changed(beforeOffsetPaint,"A moved shadow changes the Design canvas")
    assert.equal((await samples())[0],original[0])
    await leave();await select(shadow);await search().fill(xLabel)
    const resumed=await transaction("Resume shared X on the shadow","reset",()=>resetScope(xLabel,"Reset to Shared"))
    assert.equal(resumed.overrides[shadow][x],undefined)
    assert.equal(resumed.overrides[sprite][x],undefined)
    await position(45.13,-7.56)
    const pixels=await raster(),bytes=await lease.journal()
    evidence.step="Reopen the connected project with the shared cursor offsets"
    await editor.close();await launch();await fixedPointer();await expandParts();await select(shadow)
    await position(45.13,-7.56)
    await same(pixels,"Reopen the independently positioned cursor shadow")
    assert.deepEqual(await lease.journal(),bytes)
    await search().fill(yLabel)
    const pinned=await transaction("Return Y to its original source offset","reset",()=>resetScope(yLabel,"Reset to Original"))
    assert.equal(pinned.overrides[shadow][y],3)
    await position(45.13,3)
    await transaction("Undo the Y source override","reset",()=>button(page,"Undo").click(),-1)
    await position(45.13,-7.56)
    await transaction("Redo the Y source override","reset",()=>button(page,"Redo").click())
    await position(45.13,3)
    await transaction("Resume shared Y","reset",()=>resetScope(yLabel,"Reset to Shared"))
    await position(45.13,-7.56)
    await search().fill("");await button(page,"Edit Shared").click();await sharedPair()
    const reset=await transaction("Restore the definition Y baseline","shared-reset",()=>button(page,"Reset "+yLabel+" to Creation Defaults").click())
    assert.equal(reset.sharedDesigns[design].fields[y],undefined)
    assert.equal(reset.sharedDesigns[design].fields[x],45.13)
    await position(45.13,3)
    observed(shadow,x,"shared-definition",["control","setter","single-commit","effective-value","sibling-preserved"])
    observed(shadow,y,"shared-definition",["control","setter","single-commit","effective-value","design","preview","cancel","invalid-recovery","scoped-reset"])
    observed(shadow,x,"instance",["control","effective-value","scoped-reset","design","reopen"])
    observed(shadow,y,"instance",["control","effective-value","scoped-reset","design","undo-redo","sibling-preserved"])
    return
  }
  const before=await lease.journal()
  await colourDraft("Image Tint","48B8E2DA")
  const preview=await until(async()=>{
    const p=await samples()
    return p[0]!==original[0] && p[1]!==original[1] && p
  },"The shared tint previews on each cursor draw")
  assert.equal(await rects(),geometry)
  assert.deepEqual(await lease.journal(),before)
  await hex().press("Escape")
  await until(async()=>(await samples()).every((p,i)=>p===original[i]),"Cancel both cursor tint previews")
  if(await hex().isVisible())await page.keyboard.press("Escape")
  await hex().waitFor({state:"hidden"})
  const tinted=await transaction("Save a shared cursor tint","shared-set",async()=>{
    await colourDraft("Image Tint","48B8E2DA");await commitColour()
  })
  assert.deepEqual(tinted.sharedDesigns[design].fields["image.tint"],[72,184,226,218])
  assert.deepEqual(await samples(),preview)
  for(const [owner,key] of [[sprite,spriteTint],[shadow,shadowTint]]){
    assert.equal(tinted.overrides[owner][key],undefined)
    observed(owner,key,"shared-definition",["control","setter","effective-value","design","preview","cancel","single-commit"])
  }
  const sourceCombo=field("Source Image")
  await sourceCombo.fill("Vice City Logo")
  assert.equal(await page.getByRole("option",{name:"Vice City Logo",exact:true}).getAttribute("aria-disabled"),"true")
  await sourceCombo.press("Escape")
  assert.equal(await field("Mask").inputValue(),"Mouse Mask")
  assert.equal(await field("Mask").getAttribute("aria-description"),"Instance Value")
  const unmasked=await transaction("Allow the sprite to use the installed logo dimensions","shared-set",()=>choose("Mask","No Mask"))
  assert.equal(unmasked.sharedDesigns[design].fields["image.mask"],null)
  assert.equal(await field("Mask").inputValue(),"No Mask")
  const replaced=await transaction("Use the installed Vice City logo for both cursor draws","shared-set",()=>choose("Source Image","Vice City Logo"))
  assert.equal(replaced.sharedDesigns[design].fields[source],"FRONTEN1/vc_logo")
  assert.equal(replaced.overrides[shadow][texture],undefined)
  const logoSamples=await until(async()=>{
    const p=await samples()
    return p.every((v,i)=>v!==preview[i]) && p
  },"The sprite and its dependent shadow paint the selected logo")
  assert.equal(await rects(),geometry)
  observed(sprite,texture,"shared-definition",["control","setter","effective-value","design","single-commit","invalid-recovery"],["Vice City Logo"])
  observed(sprite,"image.mask","shared-definition",["control","setter","single-commit"],["No Mask"])
  const nearest=await transaction("Sample the installed texture with Nearest","shared-set",()=>selectChoice("Texture Filter","Nearest"))
  assert.equal(nearest.sharedDesigns[design].fields["image.filter"],0)
  await until(async()=>(await samples()).every((p,i)=>p!==logoSamples[i]),"Both source passes use the sprite sampler")
  await transaction("Restore the captured cursor sampler","shared-reset",()=>button(page,"Reset Texture Filter to Creation Defaults").click())
  await until(async()=>(await samples()).every((p,i)=>p===logoSamples[i]),"Restore both sampled source passes")
  observed(sprite,"image.filter","shared-definition",["control","setter","effective-value","single-commit","design","scoped-reset"],["Nearest"])
  const translucent=await transaction("Set shared opacity to 64 percent","shared-set",async()=>{
    await field("Opacity").fill("64")
    await field("Opacity").press("Enter")
  })
  assert.equal(translucent.sharedDesigns[design].fields["surface.opacity"],0.64)
  const art=await until(async()=>{
    const p=await samples()
    return p.every((v,i)=>v!==logoSamples[i]) && p
  },"Both linked parts use the shared opacity")
  for(const owner of [sprite,shadow])observed(owner,"surface.opacity","shared-definition",["control","setter","effective-value","single-commit","design"])
  await leave()
  await select(shadow)
  await search().fill("Shadow Tint")
  await colourDraft("Shadow Tint","FFBD24E6")
  const pin=await transaction("Pin the shadow tint separately","set",commitColour)
  assert.deepEqual(pin.overrides[shadow][shadowTint],[255,189,36,230])
  assert.equal(pin.overrides[sprite][spriteTint],undefined)
  const pinned=await samples()
  assert.equal(pinned[0],art[0]);assert.notEqual(pinned[1],art[1])
  const bytes=await lease.journal()
  evidence.step="Reopen the connected project and show the fixed cursor"
  await editor.close();await launch();await fixedPointer();await expandParts();await select(shadow)
  await search().fill("Shadow Tint")
  assert.deepEqual(await lease.journal(),bytes)
  await until(async()=>(await samples()).every((p,i)=>p===pinned[i]),"Restore both cursor draws exactly")
  const restored=await transaction("Return the isolated shadow to Shared","reset",()=>resetScope("Shadow Tint","Reset to Shared"))
  assert.equal(restored.overrides[shadow][shadowTint],undefined)
  assert.deepEqual(await samples(),art)
  await transaction("Undo the shadow Reset","reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(await samples(),pinned)
  await transaction("Redo the shadow Reset","reset",()=>button(page,"Redo").click())
  assert.deepEqual(await samples(),art)
  assert.equal(await rects(),geometry)
  observed(shadow,shadowTint,"instance",["control","setter","single-commit","effective-value","design","scoped-reset","undo-redo","reopen","sibling-preserved"])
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
    const rotationField=properties().locator('[data-property-id="transform.rotation"]')
    assert.equal(await rotationField.getAttribute("data-origin"),"Shared Design")
    assert.equal(await rotationField.getAttribute("data-modified"),"false")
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

  await sharedBounds(design,linked)
  await sharedSurface(design,linked)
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
  if(cursorParts || cursorOffsets)await cursorPartJourney()
  else if(focusedLayout || focusedSurface || focusedBounds){
    const before=await lease.store(),[design]=Object.keys(before.sharedDesigns)
    const linked=Object.keys(before.overrides).find(id=>before.overrides[id]["core.instance"]?.preset==="image")
    if(focusedBounds)await sharedBounds(design,linked)
    else if(focusedSurface)await sharedSurface(design,linked)
    else await sharedEffects(design,linked)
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
