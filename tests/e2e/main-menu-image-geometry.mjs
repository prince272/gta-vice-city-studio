import {createHash} from "node:crypto"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,expectedNumber,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {constraintAxes,horizontal,optionOrder,response,vertical} from "./constraint-journey.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"image-geometry-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const strokeReset=process.argv.includes("--stroke-reset")
const lease=privateAuthoringLease(output,strokeReset?"stroke-reset":"main-menu-image-geometry")
const screen="MENUPAGE_START_MENU", logo=screen+"/image/vc_logo", backdrop=screen+"/backdrop"
const background=backdrop+"/image", cursor=screen+"/cursor", sprite=cursor+"/sprite", shadow=cursor+"/shadow"
const frames=["left","top","bottom","right"].map(side=>backdrop+"/frame/"+side)
const rotation="transform.rotation", flipX="transform.flipX", flipY="transform.flipY"
const overflow="layout.overflow", aspectLock="layout.aspectLock", fit="image.fit"
const alignX="image.alignX",alignY="image.alignY",address="image.address",mask="image.mask"
const cursorImage="sp.cursor.image.texture"
const labels={
  [rotation]:"Rotation",[flipX]:"Flip Horizontally",[flipY]:"Flip Vertically",
  [overflow]:"Overflow",[aspectLock]:"Lock Aspect Ratio",[fit]:"Image Fit",
  [horizontal]:"Horizontal Constraint",[vertical]:"Vertical Constraint",
  [alignX]:"Horizontal Alignment",[alignY]:"Vertical Alignment",[address]:"Texture Addressing",
  [mask]:"Mask",[cursorImage]:"Cursor Image",
  "image.cropX":"Crop X","image.cropY":"Crop Y","image.cropWidth":"Crop Width","image.cropHeight":"Crop Height",
  "surface.fill":"Fill Style","surface.backImage":"Background Image","surface.color":"Fill Colour",
  "surface.border":"Border Visible","surface.borderWidth":"Border Width","surface.borderColor":"Border Colour",
  "surface.strokePosition":"Stroke Position","surface.borderStyle":"Border Style",
  "surface.corner":"Corner Shape","surface.radius":"Corner Radius",
  "image.tint":"Image Tint","sp.cursor.tint":"Cursor Tint",
  "editor.visible":"Editor Visibility","runtime.visible":"Runtime Visible",
}
const editFacets=["control","effective-value","setter","single-commit","design","scoped-reset","undo-redo","reopen","sibling-preserved","cancel"]
let page, baseline
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const property=field=>panel().locator(`[data-property-id="${field}"]`)
const surface=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const raster=()=>designRaster(page)
const readBounds=async()=>JSON.parse(await surface().getAttribute("data-logo-bounds"))
const readOrigin=async()=>JSON.parse(await surface().getAttribute("data-logo-origin"))
async function same(hash,label){
  try{await until(async()=>await raster()===hash,label)}
  catch(error){
    const journal=await lease.store()
    evidence.mismatchedRaster={label,expected:hash,actual:await raster(),revision:journal.revision,
      published:await surface().getAttribute("data-design-revision"),sprite:journal.overrides?.[sprite],shadow:journal.overrides?.[shadow],
      cursor:await surface().evaluate(el=>Object.fromEntries(Object.entries(el.dataset).filter(([key])=>/pointer|cursor/i.test(key))))}
    throw error
  }
}
const changed=(hash,label)=>until(async()=>{const current=await raster();return current!==hash && current},label)

async function launch() {
  page=await editor.launch(profile)
  await lease.connect(page)
  await surface().waitFor()
}

async function select(id) {
  const parent=id.startsWith(backdrop+"/")?backdrop:id.startsWith(cursor+"/")?cursor:undefined
  if(parent && await tree(parent).getAttribute("aria-expanded")==="false")
    await tree(parent).locator(".disclosure").click()
  await tree(id).click()
  await until(async()=>await tree(id).getAttribute("aria-selected")==="true","Selected "+id)
}

async function control(field,label=labels[field]) {
  await search().fill(label)
  const axis=field===alignX?"X":field===alignY?"Y":undefined
  const node=axis?property(field).getByRole("combobox",{name:axis+" "+label,exact:true}):
    property(field).getByLabel(label,{exact:true}).and(page.locator(':not([aria-hidden="true"])'))
  await node.waitFor()
  return node
}

async function transaction(owner,changes,action,{step=1,store="overrides"}={}) {
  const before=await lease.store()
  const expected=structuredClone(before[store]??{})
  const fields={...expected[owner]}
  for(const [field,value] of Object.entries(changes)){
    if(value===undefined) delete fields[field]
    else fields[field]=value
  }
  if(Object.keys(fields).length) expected[owner]=fields
  else delete expected[owner]
  evidence.step={owner,fields:Object.keys(changes),changes,revision:before.revision+1,step,store}
  await action()
  const after=await until(async()=>{
    const result=await lease.store()
    assert.ok(result.revision<=before.revision+1,"One transaction per accepted edit")
    return result.revision===before.revision+1 && result
  },JSON.stringify(evidence.step))
  assert.equal(after.cursor,before.cursor+step)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].element,owner)
  assert.equal(after.runtimeRevision,store==="editor"?before.runtimeRevision:after.revision)
  assert.deepEqual(after[store]??{},expected)
  const peerStore=store==="editor"?"overrides":"editor"
  assert.deepEqual(after[peerStore]??{},before[peerStore]??{})
  assert.deepEqual(after.project??{},before.project??{})
  // The service can finish writing before the Design canvas paints the change.
  await until(async()=>await surface().getAttribute("data-design-revision")===String(after.revision),
    `Design publishes revision ${after.revision} for ${owner}`)
  return after
}

async function choose(owner,field,name,value) {
  const select=await control(field)
  const options=await openChoice(select,labels[field])
  await transaction(owner,{[field]:value},()=>options.getByRole("option",{name,exact:true}).press("Enter"))
  await until(async()=>(await select.innerText()).trim()===name,name)
}

async function openChoice(select,label){
  await select.press("Enter")
  const list=await until(async()=>await select.getAttribute("aria-expanded")==="true" &&
    await select.getAttribute("aria-controls"),label+" open listbox")
  return page.locator(`[id="${list}"]`)
}

async function colour(owner,field,rgba,baseline){
  const label=labels[field]
  await search().fill(label)
  const trigger=button(property(field),label)
  const picker=page.locator('[data-slot="color-picker-panel"]:visible')
  const hex=picker.getByRole("textbox",{name:"Hex",exact:true})
  const value=rgba.map(value=>value.toString(16).padStart(2,"0")).join("")
  const before=await lease.journal()
  await trigger.click()
  await hex.fill(value)
  const preview=await changed(baseline,"Valid colour draft changes the Design")
  await hex.fill("#G")
  assert.equal(await hex.getAttribute("aria-invalid"),"true")
  await same(preview,"Invalid colour draft retains the last valid paint")
  assert.deepEqual(await lease.journal(),before)
  await hex.press("Escape")
  await same(baseline,"Escape restores the saved colour")
  if(await hex.isVisible())await page.keyboard.press("Escape")
  await picker.waitFor({state:"hidden"})
  assert.deepEqual(await lease.journal(),before)
  await trigger.click()
  await hex.fill(value)
  await transaction(owner,{[field]:rgba},()=>hex.press("Enter"))
  if(await hex.isVisible())await hex.press("Escape")
  await same(preview,"Committed colour keeps the preview")
  return preview
}

async function backgroundOptions(){
  const field="surface.backImage", combo=await control(field)
  await combo.click()
  if(await combo.getAttribute("aria-expanded")!=="true")await combo.press("ArrowDown")
  const list=await until(async()=>await combo.getAttribute("aria-expanded")==="true" &&
    await combo.getAttribute("aria-controls"),"Open Background Image resources")
  return {combo,options:page.locator(`[id="${list}"]`)}
}

async function backgroundResource(owner,name="Background",value="FRONTEN1/background"){
  const {options}=await backgroundOptions()
  await transaction(owner,{"surface.backImage":value},()=>options.getByRole("option",{name,exact:true}).click())
}

async function backgroundVariants(owner,stock){
  const catalogue=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/frontend-image-resources.json",import.meta.url),"utf8"))
  const names=["No Image",...Object.values(catalogue.images).map(resource=>resource.label)]
  let current=stock
  for(const [name,value] of [["Vice City Logo","FRONTEN1/vc_logo"],["Mouse","FRONTEN1/mouse"],["Background","FRONTEN1/background"]]){
    const before=await lease.journal()
    const {combo,options}=await backgroundOptions()
    assert.deepEqual(await Promise.all((await options.getByRole("option").all()).map(option=>option.getAttribute("aria-label"))),names)
    assert.equal(await options.getByRole("option",{name:"No Image",exact:true}).getAttribute("aria-disabled"),"true")
    await options.getByRole("option",{name,exact:true}).hover()
    const trial=await changed(current,"Highlight previews Background Image "+name)
    assert.deepEqual(await lease.journal(),before)
    await combo.press("Escape")
    await same(current,"Escape restores the saved backing")
    assert.deepEqual(await lease.journal(),before)
    await backgroundResource(owner,name,value)
    await same(trial,"Committed background reproduces its preview")
    current=trial
  }
  await same(stock,"The same registered Background restores its pixels")
  return names
}

async function toggle(owner,field,store="overrides") {
  const node=await control(field)
  await transaction(owner,{[field]:1},()=>node.press("Space"),{store})
  await until(async()=>await node.getAttribute("aria-checked")==="true",labels[field]+" enabled")
}

async function fixedCursor() {
  await cursorSample("Fixed Pointer",true)
}

async function cursorSample(name,visible) {
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name,exact:true}).click()
  await until(async()=>await surface().getAttribute("data-pointer-shown")===String(visible),name+" Cursor sample")
}

async function reset(owner,field,value,{before,after,store="overrides",label=labels[field]}={}) {
  await search().fill(label.replace(/^Size /u,""))
  await transaction(owner,{[field]:undefined},()=>button(property(field),`Reset ${label} to Original`).click(),{store})
  if(field==="editor.visible" || field==="runtime.visible")await captureVisibility(owner,field,"reset",before)
  if(before) await same(before,label+" Reset")
  await transaction(owner,{[field]:value},()=>button(page,"Undo").click(),{step:-1,store})
  if(after) await same(after,label+" Undo")
  const redone=await transaction(owner,{[field]:undefined},()=>button(page,"Redo").click(),{store})
  if(before) await same(before,label+" Redo")
  return redone
}

function observe(owner,field,verified,options=[]) {
  evidence.checks.push({id:"property-observations",owner,field,verified,options,listedOptions:options})
}

async function draftRotation(owner) {
  const input=await control(rotation)
  const bytes=await lease.journal(), original=await raster()
  await input.fill("361")
  assert.equal(await input.getAttribute("aria-invalid"),"true")
  await same(original,"Out-of-range Rotation leaves Design unchanged")
  await input.press("Escape")
  await input.fill("123.456")
  const edited=await changed(original,"Rotation preview in Design")
  assert.deepEqual(await lease.journal(),bytes)
  await input.press("Escape")
  await same(original,"Rotation Escape restores Design")
  assert.deepEqual(await lease.journal(),bytes)
  await input.fill("123.456")
  await same(edited,"Reentered rotation paints the identical preview")
  await transaction(owner,{[rotation]:123.46},()=>input.press("Enter"))
  await until(async()=>await input.inputValue()===expectedNumber(123.46),"Rounded Rotation")
  await same(edited,"Committed Rotation equals preview")
  return {original,edited}
}

async function transforms(owners=[logo,background,...frames,sprite,shadow]) {
  const snapshots=new Map()
  for(const owner of owners){
    await select(owner)
    if(owner===sprite) await fixedCursor()
    await search().fill("Blend Mode")
    assert.match(await property("surface.blend").innerText(),/^Blend\s+Normal$/u)
    assert.equal(await property("surface.blend").locator("input,button").count(),0)
    observe(owner,"surface.blend",["control","effective-value"])
    const {original,edited}=await draftRotation(owner)
    if(frames.includes(owner)){
      await search().fill("Evaluated Bounds")
      const baseline=(await lease.store()).originals[owner]
      const angle=123.46*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle)
      const points=["topLeft","topRight","bottomLeft","bottomRight"].map(corner=>{
        const x=baseline[`polygon.${corner}X`],y=baseline[`polygon.${corner}Y`]
        return [cos*x-sin*y,sin*x+cos*y]
      })
      const dimensions=[0,1].map(axis=>{
        const values=points.map(point=>point[axis])
        return expectedNumber(Math.max(...values)-Math.min(...values))
      })
      const readout=property("source.bounds").locator("dd")
      await until(async()=>await readout.innerText()===`W ${dimensions[0]} · H ${dimensions[1]} px`,"Measured rotated frame bounds")
      observe(owner,"source.bounds",["control","effective-value","design"])
    }
    await toggle(owner,flipX)
    const horizontal=await changed(edited,"Horizontal reflection")
    await toggle(owner,flipY)
    const both=await changed(horizontal,"Vertical reflection")
    snapshots.set(owner,{original,edited,horizontal,both})
  }
  const saved=await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(),saved)
  await fixedCursor()
  let current=await raster()
  for(const owner of [...owners].reverse()){
    await select(owner)
    assert.equal(await (await control(rotation)).inputValue(),expectedNumber(123.46))
    for(const field of [flipX,flipY])
      assert.equal(await (await control(field)).getAttribute("aria-checked"),"true")
    if(owner===shadow) await same(snapshots.get(owner).both,"All transformed images reopen exactly")
    const {original,edited,horizontal}=snapshots.get(owner)
    await reset(owner,flipY,1,{after:current,before:horizontal})
    await reset(owner,flipX,1,{after:horizontal,before:edited})
    await reset(owner,rotation,123.46,{after:edited,before:original})
    if(owner===sprite) await cursorSample("Off",false)
    current=await raster()
    observe(owner,rotation,[...editFacets,"invalid-recovery","preview"])
    for(const field of [flipX,flipY]) observe(owner,field,editFacets.filter(facet=>facet!=="cancel"),["Off","On"])
  }
}

async function number(owner,field,label,value,changes={[field]:value}){
  const input=await control(field,label)
  await input.fill(String(value))
  await transaction(owner,changes,()=>input.press("Enter"))
}

async function textureMapping(){
  const corners={topLeft:"Top Left",topRight:"Top Right",bottomLeft:"Bottom Left",bottomRight:"Bottom Right"}
  for(const owner of [logo,background,sprite]){
    await select(owner)
    if(owner===sprite)await fixedCursor()
    let stock=await raster()
    for(const [corner,label] of Object.entries(corners)){
      for(const axis of ["U","V"]){
        const field=`uv.${corner}${axis}`, name=`${label} ${axis}`
        const input=await control(field,name)
        const original=(await lease.store()).originals[owner][field]
        assert.equal(await input.inputValue(),expectedNumber(original))
        const before=await lease.journal()
        await input.fill("1.18")
        assert.equal(await input.getAttribute("aria-invalid"),"true")
        await same(stock,"Clamp rejects an out-of-range coordinate")
        await input.press("Escape")
        const text=original>=1?"0.654":"0.346", value=original>=1?0.65:0.35
        await input.fill(text)
        const draft=await changed(stock,"Texture mapping visibly samples the image")
        assert.deepEqual(await lease.journal(),before)
        await input.press("Escape")
        await same(stock,"Cancel restores the source UV")
        await input.fill(text)
        await transaction(owner,{[field]:value},()=>input.press("Enter"))
        await same(draft,"The saved mapping matches the draft")
        if(corner==="topLeft" && axis==="U"){
          await editor.close()
          await launch()
          await select(owner)
          if(owner===sprite)await fixedCursor()
          await same(draft,"The remapped raster reopens exactly")
        }
        await reset(owner,field,value,{before:stock,after:draft,label:name})
        observe(owner,field,[...editFacets.filter(facet=>facet!=="reopen" || corner==="topLeft" && axis==="U"),"invalid-recovery","preview"])
      }
    }
  }
  const field="uv.topRightU"
  await cursorSample("Off",false)
  await select(background)
  await choose(background,address,"Wrap",1)
  const originalPixels=await raster()
  await number(background,field,"Top Right U",1.24)
  const wrapped=await changed(originalPixels,"Wrap samples outside the unit interval")
  const choice=await control(address)
  const options=await openChoice(choice,"Texture Addressing")
  assert.equal(await options.getByRole("option",{name:"Clamp",exact:true}).getAttribute("aria-disabled"),"true")
  await choice.press("Escape")
  await reset(background,field,1.24,{before:originalPixels,after:wrapped,label:"Top Right U"})
  await reset(background,address,1)
}

const visibilityDiagnostic=path.parse(output).name==="image-visibility-recovery"
async function captureVisibility(owner,field,stage,expected) {
  if(!visibilityDiagnostic)return
  const view=await surface().evaluate(el=>({png:el.toDataURL("image/png"),revision:el.dataset.designRevision,
    cursor:el.dataset.cursorRectangles,position:el.dataset.pointerPosition,raster:el.dataset.raster}))
  const {png,...paint}=view,bytes=Buffer.from(png.slice(png.indexOf(",")+1),"base64")
  const file=[field,owner.slice(screen.length+1).replaceAll("/","-"),stage].join("-")+".png"
  await fs.writeFile(path.join(path.dirname(output),file),bytes)
  const sampled=createHash("sha256").update(bytes).digest("hex")
  evidence.visibilityPaints??=[]
  evidence.visibilityPaints.push({owner,field,stage,expected,sampled,file,...paint})
}
async function imageVisibility(){
  const owners=[logo,background,...frames,sprite,shadow]
  for(const [field,store] of [["editor.visible","editor"],["runtime.visible","overrides"]]){
    await fixedCursor()
    let pixels=await raster()
    const snapshots=new Map()
    for(const owner of owners){
      if(owner===logo && store==="editor"){
        await select(background)
        const eye=button(page,"Hide in Designer · Vice City Logo")
        assert.equal(await eye.getAttribute("aria-pressed"),"true")
        await transaction(owner,{[field]:0},()=>eye.press("Space"),{store})
        assert.equal(await tree(background).getAttribute("aria-selected"),"true")
        await select(owner)
        assert.equal(await (await control(field)).getAttribute("aria-checked"),"false")
      }else{
        await select(owner)
        const controlNode=await control(field)
        assert.equal(await controlNode.getAttribute("aria-checked"),"true")
        await transaction(owner,{[field]:0},()=>controlNode.press("Space"),{store})
      }
      const hidden=await changed(pixels,`${owner} visibility removes its paint`)
      await captureVisibility(owner,field,"hidden",hidden)
      snapshots.set(owner,{before:pixels,after:hidden})
      pixels=hidden
      if(owner===logo)assert.equal(await page.locator(`.design-selection[data-owner="${logo}"]`).count(),0)
    }
    await editor.close()
    await launch()
    await fixedCursor()
    await same(pixels,`${field} reopens with all eight owners hidden`)
    for(const owner of [...owners].reverse()){
      await select(owner)
      assert.equal(await (await control(field)).getAttribute("aria-checked"),"false")
      await reset(owner,field,0,{...snapshots.get(owner),store})
      observe(owner,field,editFacets.filter(facet=>facet!=="cancel"),["On","Off"])
    }
    await cursorSample("Off",false)
  }
}

async function sizeLimits(){
  const cases=[
    // The stock logo's 130 × 130 authored size projects to 162 × 174 preview px.
    // Keep the original and the typed size inside the limits in both spaces.
    {owner:logo,dimensions:["layout.width","layout.height"],labels:["Width","Height"],lower:116.46,upper:200.46,size:140.46},
    {owner:cursor,dimensions:["sp.cursor.width","sp.cursor.height"],labels:["Cursor Width","Cursor Height"],lower:22.46,upper:45.46,size:45.46},
  ]
  for(const item of cases){
    const {owner,dimensions,labels:dimensionLabels,lower,upper,size}=item
    await select(owner)
    if(owner===cursor)await fixedCursor()
    if(owner===logo)await chooseZoom(page,75)
    const initial=await raster()
    for(const axis of ["Width","Height"]){
      const min=`layout.min${axis}`,max=`layout.max${axis}`
      for(const [field,label,value] of [[min,`Min ${axis}`,lower],[max,`Max ${axis}`,upper]]){
        const input=await control(field,label)
        assert.equal(await input.getAttribute("placeholder"),"Unset")
        const raw=value-0.004
        await number(owner,field,label,raw,{[field]:value})
        await until(async()=>await input.inputValue()===expectedNumber(value),`${label} displays two decimals`)
      }
      const minInput=await control(min,`Min ${axis}`)
      await minInput.fill(String(upper+1))
      assert.equal(await minInput.getAttribute("aria-invalid"),"true")
      await minInput.press("Escape")
    }
    await same(initial,"The existing size fits the new limits")
    if(owner===logo){
      const handle=page.locator(`.design-selection[data-owner="${logo}"] [data-resize-handle="1,1"]`)
      const rect=await handle.boundingBox()
      assert.ok(rect)
      const point={x:rect.x+rect.width/2,y:rect.y+rect.height/2}
      const saved=await lease.journal()
      const before=await readBounds(),beforePaint=await raster()
      await page.mouse.move(point.x,point.y)
      await page.mouse.down()
      await page.mouse.move(point.x+150,point.y+140,{steps:6})
      const draft=await until(async()=>{const box=await readBounds();return box.width===upper && box.height===upper && box},
        "Canvas resize clamps to the independent maxima")
      await changed(beforePaint,"The capped drag visibly resizes the logo")
      assert.deepEqual(await lease.journal(),saved)
      await page.keyboard.press("Escape")
      await page.mouse.up()
      await same(beforePaint,"Cancel restores the pre-gesture raster")
      const restored=await readBounds()
      assert.deepEqual(restored,before,"Cancel restores the pre-gesture bounds")
      assert.deepEqual(await lease.journal(),saved)
      evidence.checks.push({id:"size-limit-canvas",owner,savedMaximum:upper,before,draft,restored})
    }
    for(const [index,field] of dimensions.entries()){
      const input=await control(field,dimensionLabels[index])
      const before=await lease.journal()
      const prior=await raster()
      for(const invalid of [lower-1,upper+1]){
        await input.fill(String(invalid))
        assert.equal(await input.getAttribute("aria-invalid"),"true")
        assert.deepEqual(await lease.journal(),before)
        await same(prior,"Out-of-range sizing leaves Design unchanged")
        await input.press("Escape")
      }
      await input.fill(String(size))
      const preview=await changed(prior,"Design previews the constrained dimension")
      await transaction(owner,{[field]:size},()=>input.press("Enter"))
      await same(preview,"The saved dimension matches its draft")
    }
    const sized=await changed(initial,"Sizes within the limits change the Design dimensions")
    await editor.close()
    await launch()
    await select(owner)
    if(owner===cursor)await fixedCursor()
    await same(sized,"Size limits and measured size survive reopen")
    for(const axis of ["Width","Height"]){
      const index=axis==="Width"?0:1
      assert.equal(await (await control(dimensions[index],dimensionLabels[index])).inputValue(),expectedNumber(size))
      for(const [kind,value] of [["Min",lower],["Max",upper]]){
        const label=`${kind} ${axis}`,field=`layout.${kind.toLowerCase()}${axis}`
        assert.equal(await (await control(field,label)).inputValue(),expectedNumber(value))
        await reset(owner,field,value,{label,before:sized,after:sized})
        observe(owner,field,[...editFacets.filter(facet=>facet!=="cancel"),"invalid-recovery","dependent-fields"])
      }
    }
    for(const [index,field] of dimensions.entries())
      await reset(owner,field,size,{label:owner===logo?`Size ${dimensionLabels[index]}`:dimensionLabels[index]})
    await same(initial,"Sizing reset restores the captured dimensions")
    if(owner===cursor)await cursorSample("Off",false)
  }
}

async function clipping() {
  const cursorWidth="sp.cursor.width", cursorHeight="sp.cursor.height"
  await select(cursor)
  await fixedCursor()
  await toggle(cursor,aspectLock,"editor")
  const cursorStart=await raster()
  await number(cursor,cursorWidth,"Cursor Width",20,{[cursorWidth]:20,[cursorHeight]:20})
  const cursorSized=await changed(cursorStart,"Cursor proportion constraint resizes both axes")
  const size=async()=>JSON.parse(await surface().getAttribute("data-cursor-rectangles")).size
  const originalHeight=await surface().evaluate(node=>node.height)
  assert.ok(Math.abs((await size()).width-20*originalHeight/480)<0.001)
  assert.ok(Math.abs((await size()).height-20*originalHeight/448)<0.001)
  await select(sprite)
  await choose(sprite,fit,"Center",3)
  const spriteClipped=await changed(cursorSized,"Centered sprite uses natural texel size")

  for(const owner of [logo,background]){
    await select(owner)
    await choose(owner,fit,"Center",3)
    if(owner===background) await number(owner,rotation,"Rotation",37)
  }
  const states=new Map()
  for(const owner of [logo,background,sprite]){
    await select(owner)
    const before=await raster()
    const selectOverflow=await control(overflow)
    assert.equal((await selectOverflow.innerText()).trim(),"Clip")
    const saved=await lease.journal()
    await selectOverflow.press("Enter")
    await page.keyboard.press("Escape")
    await same(before,"Overflow menu cancel")
    assert.deepEqual(await lease.journal(),saved)
    await choose(owner,overflow,"Visible",0)
    const after=await changed(before,"Visible overflow reveals pixels for "+owner)
    states.set(owner,{before,after})
  }
  const saved=await lease.journal()
  await editor.close()
  await launch()
  await fixedCursor()
  assert.deepEqual(await lease.journal(),saved)
  for(const owner of [sprite,background,logo]){
    await select(owner)
    const {before,after}=states.get(owner)
    assert.equal((await (await control(overflow)).innerText()).trim(),"Visible")
    await same(after,"Overflow saved across reopen")
    await reset(owner,overflow,0,{before,after})
    observe(owner,overflow,[...editFacets,"dependent-fields"],["Visible","Clip"])
  }
  await select(background)
  await reset(background,rotation,37)
  await reset(background,fit,3)
  await select(logo)
  await reset(logo,fit,3)
  await same(spriteClipped,"Sprite crop is independent of the backdrop and logo")
  await select(sprite)
  await reset(sprite,fit,3,{before:cursorSized,after:spriteClipped})
  await select(cursor)
  assert.equal(await (await control(aspectLock)).getAttribute("aria-checked"),"true")
  await reset(cursor,aspectLock,1,{before:cursorSized,after:cursorSized,store:"editor"})
  await reset(cursor,cursorWidth,20,{label:"Cursor Width"})
  await reset(cursor,cursorHeight,20,{label:"Cursor Height",before:cursorStart})
  observe(cursor,aspectLock,[...editFacets,"dependent-fields"],["Off","On"])
  await cursorSample("Off",false)
}

async function proportionalLogo() {
  await select(logo)
  const outline=page.locator(`.design-selection[data-owner="${logo}"]`)
  assert.equal(await outline.locator("[data-resize-handle]").count(),8)
  await toggle(logo,aspectLock,"editor")
  const stock=await readBounds()
  const start=await raster()
  const width=await control("layout.width","Width")
  const before=await lease.journal()
  await width.fill("0")
  assert.equal(await width.getAttribute("aria-invalid"),"true")
  await same(start,"Proportional zero-width edit is rejected")
  await width.press("Escape")
  await width.fill("173.456")
  await until(async()=>(await readBounds()).width===173.46 && (await readBounds()).height===173.46,"Linked dimensions preview")
  assert.deepEqual(await lease.journal(),before)
  const preview=await changed(start,"Linked width and height affect the image")
  await width.press("Escape")
  await same(start,"Linked dimension draft cancelled")
  await width.fill("173.456")
  await transaction(logo,{"layout.width":173.46,"layout.height":173.46},()=>width.press("Enter"))
  await same(preview,"Linked width and height commit once")
  await chooseZoom(page,75)
  const handle=outline.locator('[data-resize-handle="1,1"]')
  const box=await handle.boundingBox()
  assert.ok(box)
  const point={x:box.x+box.width/2,y:box.y+box.height/2}
  await page.mouse.move(point.x,point.y)
  await page.mouse.down()
  await page.mouse.move(point.x+28,point.y+32,{steps:6})
  const draft=await until(async()=>{const next=await readBounds();return next.width>173.46 && next},"Visible canvas resize draft")
  assert.equal(draft.width,draft.height)
  for(const label of ["Width","Height"]){
    await until(async()=>await panel().getByLabel(label,{exact:true}).inputValue()===expectedNumber(draft.width),
      "Inspector follows the canvas resize")
  }
  const saved=await lease.store()
  assert.equal(saved.overrides[logo]["layout.width"],173.46)
  await page.keyboard.press("Escape")
  await page.mouse.up()
  await until(async()=>(await readBounds()).width===173.46,"Escape cancels the whole drag")
  await until(async()=>await width.inputValue()==="173.46","Inspector restored after cancelling resize")
  assert.equal((await lease.store()).revision,saved.revision)
  await page.mouse.move(point.x,point.y)
  await page.mouse.down()
  await page.mouse.move(point.x+28,point.y+32,{steps:6})
  await until(async()=>(await readBounds()).width===draft.width,"Repeated gesture yields the same bounds")
  const resized=await transaction(logo,{"layout.width":draft.width,"layout.height":draft.height},()=>page.mouse.up())
  assert.equal(resized.history.at(-1).command,"resize")
  assert.equal(draft.x,stock.x)
  assert.equal(draft.y,stock.y)
  const settled=await raster()
  await editor.close()
  await launch()
  await select(logo)
  assert.deepEqual(await readBounds(),draft)
  await same(settled,"Committed dimensions reopen")
  assert.equal(await (await control(aspectLock)).getAttribute("aria-checked"),"true")
  await reset(logo,aspectLock,1,{store:"editor",before:settled,after:settled})
  observe(logo,aspectLock,[...editFacets,"validation","dependent-fields"],["Off","On"])
  await reset(logo,"layout.width",draft.width,{label:"Size Width"})
  await reset(logo,"layout.height",draft.height,{label:"Size Height",before:start})
}

async function cursorResource(field,name,value){
  const picker=await control(field)
  await picker.click()
  if(await picker.getAttribute("aria-expanded")!=="true")await picker.press("ArrowDown")
  await transaction(sprite,{[field]:value},()=>page.getByRole("option",{name,exact:true}).click())
  await until(async()=>await picker.inputValue()===name,name)
}

async function cursorImageLayout(){
  const cursorWidth="sp.cursor.width",cursorHeight="sp.cursor.height"
  await select(cursor)
  await fixedCursor()
  await number(cursor,cursorWidth,"Cursor Width",90)
  await number(cursor,cursorHeight,"Cursor Height",45)
  const rasterHeight=await surface().evaluate(canvas=>canvas.height)
  await until(async()=>{
    const {size}=JSON.parse(await surface().getAttribute("data-cursor-rectangles"))
    return Math.abs(size.width-90*rasterHeight/480)<0.001 && Math.abs(size.height-45*rasterHeight/448)<0.001
  },"Rendered Sprite dimensions")
  const stretch=await raster()
  await select(sprite)
  await search().fill("Image Layout")
  for(const field of [alignX,alignY])assert.equal(await property(field).count(),0,"Stretch hides "+labels[field])
  const fitOptions=await openChoice(await control(fit),labels[fit])
  assert.deepEqual(await fitOptions.getByRole("option").allTextContents(),["Fit","Fill/Crop","Stretch","Center"])
  await page.keyboard.press("Escape")
  const addressing=await openChoice(await control(address),labels[address])
  assert.deepEqual(await addressing.getByRole("option").allTextContents(),["Source (Clamp)","Clamp"])
  await page.keyboard.press("Escape")
  let pixels=stretch
  for(const [label,value] of [["Fit",1],["Fill/Crop",2],["Stretch",undefined],["Center",3]]){
    await choose(sprite,fit,label,value)
    pixels=await changed(pixels,label+" changes the owned sprite at a non-square size")
  }
  const center=pixels
  for(const [field,options] of [[alignX,["Left","Center","Right"]],[alignY,["Top","Middle","Bottom"]]]){
    const current=await raster()
    await choose(sprite,field,options[0],0)
    const start=await changed(current,options[0]+" changes the sprite placement")
    await choose(sprite,field,options[1],undefined)
    await same(current,options[1]+" restores its active axis")
    await choose(sprite,field,options[2],2)
    const end=await changed(current,options[2]+" changes the sprite placement")
    assert.notEqual(start,end)
    await reset(sprite,field,2,{before:current,after:end})
  }
  await same(center,"Both alignment axes returned to the source baseline")
  await choose(sprite,alignX,"Right",2)
  await choose(sprite,alignY,"Bottom",2)
  const aligned=await raster(), alignRecord=await lease.journal()
  await editor.close()
  await launch()
  await fixedCursor()
  await select(sprite)
  assert.deepEqual(await lease.journal(),alignRecord)
  await same(aligned,"Both image alignment axes survive reopen")
  assert.equal((await (await control(alignX)).innerText()).trim(),"Right")
  assert.equal((await (await control(alignY)).innerText()).trim(),"Bottom")
  await reset(sprite,alignY,2)
  await reset(sprite,alignX,2,{before:center})
  const crops=[
    ["image.cropWidth",22,"33"],
    ["image.cropHeight",20,"33"],
    ["image.cropX",3,"11"],
    ["image.cropY",6,"13"],
  ]
  const samples=new Map()
  for(const [field,value,invalid] of crops){
    const input=await control(field)
    const before=await raster(), record=await lease.journal()
    await input.fill(invalid)
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await same(before,"Invalid crop leaves the artwork unchanged")
    await input.press("Escape")
    await input.fill(String(value))
    const after=await changed(before,"Valid crop draft changes the source texels")
    assert.deepEqual(await lease.journal(),record)
    await input.press("Escape")
    await same(before,"Esc restores the fitted sprite")
    await input.fill(String(value))
    await transaction(sprite,{[field]:value},()=>input.press("Enter"))
    await same(after,"Saved crop matches its preview")
    samples.set(field,{before,after})
  }
  const cropped=await raster()
  const committed=await lease.journal()
  await editor.close()
  await launch()
  await fixedCursor()
  await select(sprite)
  assert.deepEqual(await lease.journal(),committed)
  await same(cropped,"Cursor crop and fit reopen together")
  for(const [field,value] of [...crops].reverse()){
    await reset(sprite,field,value,samples.get(field))
    observe(sprite,field,[...editFacets,"invalid-recovery","preview"])
  }
  await reset(sprite,fit,3,{before:stretch,after:center})
  await cursorResource(mask,"No Mask",null)
  await cursorResource(cursorImage,"Background","FRONTEN1/background")
  // This decoded crop has different texels at both opposing edges and fits
  // several times in the cursor box, so both Wrap and Tile can be observed.
  await number(sprite,"image.cropWidth","Crop Width",16)
  await number(sprite,"image.cropHeight","Crop Height",12)
  const clamped=await raster()
  await choose(sprite,fit,"Tile",4)
  const tile=await changed(clamped,"Tile repeats the connected repeatable raster")
  await reset(sprite,fit,4,{before:clamped,after:tile})
  await choose(sprite,address,"Clamp",3)
  await same(clamped,"Explicit Clamp uses the source edge behaviour")
  await choose(sprite,address,"Wrap",1)
  const wrapped=await changed(clamped,"Wrap changes the texture edge samples")
  const wrapRecord=await lease.journal()
  await editor.close()
  await launch()
  await fixedCursor()
  await select(sprite)
  assert.deepEqual(await lease.journal(),wrapRecord)
  await same(wrapped,"Wrap reopens with the repeatable resource")
  await reset(sprite,address,1,{before:clamped,after:wrapped})
  await reset(sprite,cursorImage,"FRONTEN1/background")
  await reset(sprite,"image.cropHeight",12)
  await reset(sprite,"image.cropWidth",16)
  await reset(sprite,mask,null,{before:stretch})
  for(const [field,options] of [[alignX,["Left","Center","Right"]],[alignY,["Top","Middle","Bottom"]],
    [fit,["Fit","Fill/Crop","Stretch","Center","Tile"]],[address,["Source (Clamp)","Clamp","Wrap"]]])
    observe(sprite,field,[...editFacets,"dependent-fields"],options)
  await select(cursor)
  await reset(cursor,cursorWidth,90,{label:"Cursor Width"})
  await reset(cursor,cursorHeight,45,{label:"Cursor Height"})
  await cursorSample("Off",false)
}

async function previewSize(width,height){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:`${width} × ${height}`,exact:true}).click()
  await until(async()=>await surface().getAttribute("data-raster")===`${width}x${height}`,"Selected preview size")
}

async function constraints(){
  await select(logo)
  const starting=await lease.store(),initial=await raster()
  await search().fill("Constraints")
  const diagram=()=>panel().getByRole("group",{name:"Constraint diagram",exact:true})
  const unchanged=await lease.journal()
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    const choice=page.getByRole("menuitemradio",{name:theme,exact:true})
    await choice.click()
    await choice.waitFor({state:"hidden"})
    const focused=button(diagram(),"Right")
    await focused.press("Shift")
    assert.ok(await focused.evaluate(node=>node===document.activeElement && node.matches(":focus-visible")))
    assert.deepEqual(await lease.journal(),unchanged)
    const file="logo-constraints-"+theme.toLowerCase()+".png"
    await page.screenshot({path:path.join(path.dirname(output),file)})
    evidence.checks.push({id:"constraint-diagram-focus",theme,file})
  }
  for(const [field,width,height] of [
    [horizontal,1280,720],
    [vertical,1280,720],
  ]){
    await previewSize(width,height)
    const axis=constraintAxes[field].start
    const reference=axis==="x"?800:600,extent=axis==="x"?width:height
    async function editConstraint(mode,action,command,step=1){
      const before=await lease.store()
      await action()
      const after=await until(async()=>{
        const result=await lease.store()
        assert.ok(result.revision<=before.revision+1,"One transaction for the constraint edit")
        return result.revision===before.revision+1 && result
      },`Publish ${labels[field]}`)
      assert.equal(after.cursor,before.cursor+step)
      assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
      assert.equal(after.overrides[logo]?.[field]??after.originals[logo][field],mode)
      const withoutConstraint=state=>Object.fromEntries(Object.entries(state.overrides).map(([id,data])=>[id,
        id===logo?Object.fromEntries(Object.entries(data).filter(([key])=>!key.startsWith("layout.constraint"))):data])
        .filter(([,data])=>Object.keys(data).length))
      assert.deepEqual(withoutConstraint(after),withoutConstraint(before))
      assert.deepEqual(after.originals,before.originals)
      await until(async()=>await surface().getAttribute("data-design-revision")===String(after.revision),"Paint constraint revision")
    }
    await search().fill(labels[field])
    const axisSelect=property(field).getByRole("combobox",{name:labels[field],exact:true}),beforeMenu=await lease.journal()
    const options=await openChoice(axisSelect,labels[field])
    assert.deepEqual(await options.getByRole("option").allTextContents(),optionOrder(field))
    await page.keyboard.press("Escape")
    assert.deepEqual(await lease.journal(),beforeMenu)
    for(const [value,name] of constraintAxes[field].choices.entries()){
      if(value===0)continue
      await previewSize(800,600)
      const referenceOrigin=await readOrigin(),bounds=await readBounds()
      await editConstraint(value,async()=>{
        const choices=await openChoice(axisSelect,labels[field])
        await choices.getByRole("option",{name,exact:true}).click()
      },"set")
      assert.equal(await diagram().getAttribute("data-constraint-"+constraintAxes[field].direction.toLowerCase()),String(value))
      await until(async()=>Math.abs((await readOrigin())[axis]-referenceOrigin[axis])<0.002,"Changing constraints preserves the logo at the reference size")
      await previewSize(width,height)
      const expected=response({...bounds,...referenceOrigin},field,value,reference,extent)
      await until(async()=>Math.abs((await readOrigin())[axis]-expected[axis])<0.002,`Resolve logo position with ${name}`)
    }
    const saved=await lease.journal(),authored=await raster()
    await editor.close()
    await launch()
    await select(logo)
    await previewSize(width,height)
    assert.deepEqual(await lease.journal(),saved)
    await same(authored,"The responsive logo reopens on the same viewport")
    await search().fill(labels[field])
    await editConstraint(0,()=>button(page,"Reset constraints").click(),"reset-constraints")
    await same(authored,"Reset preserves the logo's current projection")
    await editConstraint(4,()=>button(page,"Undo").click(),"reset-constraints",-1)
    await same(authored,"Undo restores the responsive logo")
    await editConstraint(0,()=>button(page,"Redo").click(),"reset-constraints")
    await same(authored,"Redo preserves the current logo")
    observe(logo,field,editFacets,optionOrder(field))
  }
  // Reset captures a new reference at the wider frame. Restore both axes and
  // their saved references before the following image cases use this fixture.
  let authored=await lease.store()
  while(authored.cursor>starting.cursor){
    const previous=authored
    await button(page,"Undo").click()
    authored=await until(async()=>{
      const result=await lease.store()
      assert.ok(result.revision<=previous.revision+1,"Each Undo publishes once")
      return result.revision===previous.revision+1 && result
    },"Undo the constraint fixture edit")
    assert.equal(authored.cursor,previous.cursor-1)
    await until(async()=>await surface().getAttribute("data-design-revision")===String(authored.revision),
      "Publish the reverted constraints")
  }
  assert.equal(authored.cursor,starting.cursor)
  assert.deepEqual(authored.overrides,starting.overrides)
  assert.deepEqual(authored.originals,starting.originals)
  await previewSize(640,448)
  await same(initial,"Undo restores the pre-constraint raster")
}

async function surfaces(){
  const fill="surface.fill", corner="surface.corner", radius="surface.radius", border="surface.border"
  const style="surface.borderStyle", position="surface.strokePosition", weight="surface.borderWidth"
  const fillColour="surface.color", borderColour="surface.borderColor", backing="surface.backImage"
  const tint=[8,194,73,150], stroke=[235,41,192,222]
  for(const owner of [logo,background,sprite]){
    if(owner===background){
      // The source frames cover all four viewport corners in the settled pose.
      // Isolate the background contour using the real per-frame opacity fields.
      for(const frame of frames){
        await select(frame)
        await number(frame,"surface.opacity","Opacity",0)
      }
    }
    await select(owner)
    if(owner===sprite) await fixedCursor()
    const stock=await raster()
    await choose(owner,fit,"Center",3)
    const original=await raster()
    const stylePicker=await control(fill)
    await stylePicker.press("Enter")
    assert.equal(await page.getByRole("option",{name:"Image",exact:true}).getAttribute("aria-disabled"),"true")
    await page.keyboard.press("Escape")
    assert.equal((await stylePicker.innerText()).trim(),"Transparent")
    await choose(owner,fill,"Solid",1)
    const solid=await changed(original,"Solid backing painted")
    const coloured=await colour(owner,fillColour,tint,solid)
    await backgroundResource(owner)
    await same(coloured,"The Backing is dormant while Solid is active")
    await choose(owner,fill,"Image",2)
    const textured=await changed(coloured,"Background Image is composed beneath the artwork")
    const foreground=owner===sprite?"sp.cursor.tint":"image.tint", clear=[255,255,255,0]
    const backingOnly=await colour(owner,foreground,clear,textured)
    const backingChoices=await backgroundVariants(owner,backingOnly)
    await reset(owner,foreground,clear,{before:textured,after:backingOnly})
    if(owner===background) await choose(owner,fill,"Solid",1)
    const contourBaseline=owner===background?coloured:textured
    await same(contourBaseline,"Contour sample has the expected backing")
    await choose(owner,corner,"Rounded",1)
    const input=await control(radius)
    const before=await lease.journal()
    await input.fill("1000")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    await same(contourBaseline,"Oversized radius leaves Design unchanged")
    await input.press("Escape")
    await input.fill("12.346")
    const rounded=await changed(contourBaseline,"Rounded contour preview")
    assert.deepEqual(await lease.journal(),before)
    await input.press("Escape")
    await same(contourBaseline,"Radius draft cancelled")
    await input.fill("12.346")
    await transaction(owner,{[radius]:12.35},()=>input.press("Enter"))
    await same(rounded,"Rounded texture and fill commit the preview")

    await toggle(owner,border)
    const outlined=await changed(rounded,"Visible stroke around artwork")
    const weightInput=await control(weight)
    const weightRecord=await lease.journal()
    await weightInput.fill("-1")
    assert.equal(await weightInput.getAttribute("aria-invalid"),"true")
    await same(outlined,"Negative width leaves the stock stroke")
    await weightInput.press("Escape")
    await weightInput.fill("4.567")
    const wide=await changed(outlined,"Normalized stroke width changes painted bounds")
    await weightInput.press("Escape")
    await same(outlined,"Escape cancels the border width preview")
    assert.deepEqual(await lease.journal(),weightRecord)
    await weightInput.fill("4.567")
    await transaction(owner,{[weight]:4.57},()=>weightInput.press("Enter"))
    await same(wide,"Border width commit matches the preview")
    const ink=await colour(owner,borderColour,stroke,wide)
    await choose(owner,style,"Dashed",1)
    const dashed=await changed(ink,"Dashed stroke spacing")
    await choose(owner,style,"Dotted",2)
    const dotted=await changed(dashed,"Dotted stroke spacing")
    await choose(owner,position,"Center",1)
    const centered=await changed(dotted,"Center stroke straddles the outline")
    await choose(owner,position,"Outside",2)
    const outside=await changed(centered,"Outside stroke extends beyond the artwork")
    const saved=await lease.journal()
    await editor.close()
    await launch()
    await select(owner)
    if(owner===sprite)await fixedCursor()
    assert.deepEqual(await lease.journal(),saved)
    await same(outside,"Composited image appearance reopens")
    await reset(owner,position,2,{before:dotted,after:outside})
    await reset(owner,style,2,{before:ink,after:dotted})
    await reset(owner,borderColour,stroke,{before:wide,after:ink})
    await reset(owner,weight,4.57,{before:outlined,after:wide})
    await reset(owner,border,1,{before:rounded,after:outlined})
    await reset(owner,radius,12.35,{before:contourBaseline,after:rounded})
    await reset(owner,corner,1,{before:contourBaseline,after:contourBaseline})
    if(owner===background){
      await choose(owner,fill,"Image",2)
      await same(textured,"Backdrop Image fill restores its independent texture")
    }
    const colourReset=await reset(owner,fillColour,tint,{after:textured})
    await until(async()=>await surface().getAttribute("data-design-revision")===String(colourReset.revision),
      "Design consumes the restored Fill Colour revision")
    const originalImageColour=await raster()
    await reset(owner,fill,2,{before:original,after:originalImageColour})
    await reset(owner,backing,"FRONTEN1/background",{before:original,after:original})
    assert.equal(await (await control(backing)).inputValue(),"No Image")
    await reset(owner,fit,3,{before:stock})
    if(owner===background){
      for(const frame of frames){
        await select(frame)
        await reset(frame,"surface.opacity",0,{label:"Opacity"})
      }
    }
    if(owner===sprite)await cursorSample("Off",false)
    observe(owner,fill,[...editFacets,"dependent-fields"],["Transparent","Solid","Image"])
    observe(owner,corner,[...editFacets,"dependent-fields"],["Square","Rounded"])
    observe(owner,radius,[...editFacets,"invalid-recovery","preview"])
    observe(owner,position,[...editFacets,"dependent-fields"],["Inside","Center","Outside"])
    observe(owner,style,[...editFacets,"dependent-fields"],["Solid","Dashed","Dotted"])
    observe(owner,border,editFacets.filter(facet=>facet!=="cancel"),["Off","On"])
    for(const field of [weight,fillColour,borderColour])observe(owner,field,[...editFacets,"invalid-recovery","preview"])
    observe(owner,backing,[...editFacets,"invalid-recovery","preview"],backingChoices)
  }
}

async function strokeResetAfterReconnect(){
  const position="surface.strokePosition"
  await select(logo)
  await control(position)
  const outside=await raster(), saved=await lease.journal()
  await editor.close()
  await launch()
  await select(logo)
  assert.deepEqual(await lease.journal(),saved)
  await same(outside,"The outside stroke reopens")
  const events=[]
  await page.exposeFunction("recordStrokePointer",sample=>events.push(sample))
  await page.evaluate(()=>{
    for(const type of ["pointerdown","pointerup","click"])document.addEventListener(type,event=>{
      const target=document.querySelector('button[aria-label="Reset Stroke Position to Original"]')
      if(!target)return
      const box=target.getBoundingClientRect()
      window.recordStrokePointer({type,receiver:event.target.closest("[aria-label]")?.getAttribute("aria-label"),
        x:event.clientX,y:event.clientY,reset:[box.x,box.y,box.width,box.height],
        animations:document.getAnimations().map(anim=>anim.animationName).filter(Boolean)})
    },true)
  })
  evidence.pointer=events
  const restored=await reset(logo,position,2,{after:outside})
  assert.equal(restored.overrides[logo][position],undefined)
  const inside=await changed(outside,"Reset repaints the stroke inside the outline")
  await editor.close()
  await launch()
  await same(inside,"The restored stroke survives another reconnect")
  assert.equal((await lease.store()).revision,restored.revision)
}

async function completeGeometry(){
  await transforms()
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  await clipping()
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  await cursorImageLayout()
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  await proportionalLogo()
  await constraints()
  await surfaces()
  await textureMapping()
  await sizeLimits()
  await imageVisibility()
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  assert.deepEqual((await lease.store()).editor,baseline.editor??{})
}

try {
  assert.equal(process.platform,"win32")
  await launch()
  baseline=await lease.store()
  if(process.argv.includes("--logo-flip")){
    await select(logo)
    const {edited}=await draftRotation(logo)
    await toggle(logo,flipX)
    await changed(edited,"horizontal flip paints the rotated source logo")
  }else if(path.parse(output).name==="cursor-flip-recovery")await transforms([sprite,shadow])
  else if(visibilityDiagnostic)await imageVisibility()
  else if(strokeReset)await strokeResetAfterReconnect()
  else if(process.argv.includes("--size-limits")){
    await previewSize(640,448)
    await sizeLimits()
    assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  }
  else await completeGeometry()
  await editor.close()
  assert.equal(evidence.gameplaySessionsStarted,0)
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())await page.screenshot({path:path.join(path.dirname(output),"image-geometry-failure.png")}).catch(()=>{})
  evidence.diagnostic=await editorFailure(page).catch(problem=>({error:String(problem)}))
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try {await editor.close()}
  catch(error){evidence.closeError=String(error);process.exitCode=1}
  try {await lease.close()}
  catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
