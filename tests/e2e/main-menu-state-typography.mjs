import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {captureFrame, retainFrame} from "./design-frame.mjs"
import {button, connect, designRaster, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const sizeDiagnostic=process.argv.includes("--disabled-caption-size")
const profile=path.join(directory,"state-font-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const menu="MENUPAGE_START_MENU", target=menu+"/entry/1", peer=menu+"/entry/0"
const states=["Selected","Hovered","Focused","Pressed","Disabled"]
const stateField=(state,field)=>`state.${state.toLowerCase()}.${field}`
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  directory,"main-menu-state-typography"],{windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
const ready=createInterface({input:fixture.stdout})
let page, installation, owner=target, fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const size=state=>panel().getByLabel(`${state} Font Size`,{exact:true})
const family=state=>panel().getByRole("combobox",{name:`${state} Font Family`,exact:true})
const option=label=>page.getByRole("option",{name:label,exact:true})
const savedBytes=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
const saved=async()=>JSON.parse(await savedBytes())
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const bounds=(selector=`.design-selection[data-owner="${owner}"]`)=>page.locator(selector).evaluate(node=>
  [parseFloat(node.style.width),parseFloat(node.style.height)])
const hitBounds=()=>bounds(".design-hit-region")

async function expectHitLayout(){
  const query=await search().inputValue()
  await search().fill("Size")
  try {
    const dimensions=await Promise.all(["Width","Height"].map(label=>
      panel().locator(`output[aria-label="${label}"]`).innerText().then(Number)))
    const {height,zoom}=await canvas().evaluate(node=>({height:node.height,zoom:Number(node.dataset.zoom)}))
    const scale=[height/480*zoom,height/448*zoom]
    const actual=await hitBounds()
    for(const [axis,length] of dimensions.entries()){
      assert.ok(Number.isFinite(length) && length>0,"Inspector reports a calculated content dimension")
      const expected=length*scale[axis]
      // Width and Height are shown at two decimals. CSS also rounds the overlay's inline size.
      assert.ok(Math.abs(actual[axis]-expected)<=0.005*scale[axis]+0.001,
        `Zero-inset hit extent ${actual[axis]} matches projected content size ${expected}`)
    }
    return actual
  } finally {
    await search().fill(query)
  }
}

async function checkBaselineFamily(state,name,origin){
  const control=family(state)
  const field=stateField(state,"text.face")
  assert.equal(await control.inputValue(),name)
  assert.equal(await control.getAttribute("aria-description"),origin+" · "+name)
  assert.equal(await panel().locator(`[data-property-id="${field}"]`).getAttribute("data-modified"),"false")
}

async function open(){
  page=await editor.launch(profile)
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  await canvas().waitFor()
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
  await tree(target).click()
}

async function inspect(state){
  await search().fill("Appearance States")
  await panel().getByRole("combobox",{name:"State",exact:true}).click()
  await option(state).click()
  const font=button(panel(),state==="Normal"?"Font":state+" Font")
  if(await font.getAttribute("aria-expanded")==="false")await font.press("Enter")
  await until(()=>family(state).isEnabled(),`${state} font picker`)
}

async function openPreviewState(){
  const view=button(page,"View Options")
  const submenu=page.getByRole("menuitem",{name:"Preview State",exact:true})
  const popup=page.locator('[data-slot="dropdown-menu-sub-content"][data-open]')
  await view.press("Enter")
  await submenu.press("ArrowRight")
  await until(()=>popup.getByRole("menuitemradio").evaluateAll(items=>items.includes(document.activeElement)),
    "focus inside Preview State")
  return {view,popup}
}

async function preview(state){
  const {view,popup}=await openPreviewState()
  await page.keyboard.press("Home")
  for(const item of ["Normal",...states]){
    if(item===state)break
    await page.keyboard.press("ArrowDown")
  }
  await until(()=>popup.getByRole("menuitemradio",{name:state,exact:true}).evaluate(node=>node===document.activeElement),
    "focused preview state "+state)
  await page.keyboard.press("Enter")
  if(await view.getAttribute("aria-expanded")==="true")await page.keyboard.press("Escape")
  await until(async()=>await view.getAttribute("aria-expanded")==="false","preview menu closed")
}

const inspectionState=()=>panel().locator('[data-property-id="inspection.appearanceState"]')
  .getByRole("combobox",{name:"State",exact:true})

async function assertNormalDesign(){
  const {view,popup}=await openPreviewState()
  assert.equal(await popup.getByRole("menuitemradio",{name:"Normal",exact:true}).getAttribute("aria-checked"),"true")
  await page.keyboard.press("Escape")
  if(await view.getAttribute("aria-expanded")==="true")await page.keyboard.press("Escape")
  await until(async()=>await view.getAttribute("aria-expanded")==="false","preview menu closed")
}

async function inspectStockStateChooser(){
  const catalogue=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/main-menu-appearance.json",import.meta.url),"utf8"))
  const choices=[{id:"normal",label:"Normal"},...catalogue.states]
  const options=choices.map(choice=>choice.label)
  const before=await savedBytes(),revision=JSON.parse(before).revision
  for(const row of [peer,target,menu+"/entry/2"]){
    evidence.step="Inspect each appearance choice on "+row
    await tree(row).click()
    assert.equal(await tree(row).getAttribute("aria-selected"),"true")
    await search().fill("Appearance States")
    const control=inspectionState()
    assert.equal(await control.isEnabled(),true)
    assert.equal((await control.innerText()).trim(),"Normal")
    await assertNormalDesign()
    const raster=await designRaster(page)
    let listedOptions
    // Return to Normal from a different choice so its Inspector transition is exercised too.
    for(const {id,label} of [...choices.slice(1),choices[0]]){
      await control.press("Enter")
      const list=await until(async()=>await control.getAttribute("aria-expanded")==="true" &&
        await control.getAttribute("aria-controls"),"Open State choices")
      const popup=page.locator(`[id="${list}"]`)
      if(!listedOptions){
        const items=await popup.getByRole("option").all()
        listedOptions=await Promise.all(items.map(item=>item.getAttribute("aria-label")))
        assert.deepEqual(listedOptions,options)
        assert.ok((await Promise.all(items.map(item=>item.isEnabled()))).every(Boolean),"Each listed state is enabled")
      }
      await popup.getByRole("option",{name:label,exact:true}).press("Enter")
      await until(async()=>(await control.innerText()).trim()===label &&
        await control.getAttribute("aria-expanded")==="false","Inspect "+label)
      const colourFields=await panel().locator('[data-property-id^="state."][data-property-id$=".text.color"]:visible')
        .evaluateAll(rows=>rows.map(field=>field.dataset.propertyId))
      assert.deepEqual(colourFields,id==="normal"?[]:[`state.${id}.text.color`])
      if(id!=="normal")assert.ok(await button(panel(),label+" Font").isVisible(),"The chosen state exposes its font fields")
      await assertNormalDesign()
      assert.equal(await canvas().getAttribute("data-design-revision"),String(revision))
      assert.equal(await designRaster(page),raster,"Changing the Inspector state leaves Normal Design pixels intact")
      assert.deepEqual(await savedBytes(),before,"The Inspector state is a local view choice")
    }
    evidence.checks.push({id:"property-observations",owner:row,field:"inspection.appearanceState",state:"normal",scope:"instance",
      verified:["control","effective-value","no-journal-write","design-isolation"],options,listedOptions,revision,raster})
  }
  await tree(target).click()
}

async function transaction(label,perform,step=1,editedOwner=owner){
  evidence.step=label
  const before=await saved()
  await perform()
  const after=await until(async()=>{
    const record=await saved()
    assert.ok(record.revision<=before.revision+1,label+" saved more than once")
    return record.revision===before.revision+1 && record
  },label+" saved once")
  assert.equal(after.cursor,before.cursor+step)
  assert.deepEqual(after.editor,before.editor)
  assert.deepEqual(after.project,before.project)
  const changedOwner=editedOwner??after.history.at(-1).element
  const otherOwners=record=>Object.entries(record.overrides).filter(([id])=>id!==changedOwner)
  assert.deepEqual(otherOwners(after),otherOwners(before))
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),
    label+" painted at revision "+after.revision)
  evidence.checks.push({label,owner:changedOwner,revision:after.revision,cursor:after.cursor})
  return after
}

async function chooseFace(state,query,label){
  await family(state).click()
  await family(state).fill(query)
  return transaction(`Assign ${label} to ${state}`,()=>option(label).click())
}

async function insert(label){
  await button(page,"Add Element").click()
  const picker=page.getByRole("dialog",{name:"Add Element"})
  await picker.getByLabel("Search Element Types").fill(label)
  const record=await transaction(`Insert ${label}`,()=>picker.getByRole("combobox",{name:"Search Element Types"}).press("Enter"),1,null)
  owner=record.history.at(-1).element
  await tree(owner).click()
  return record
}

function rasterMatching(predicate,label){
  return until(async()=>{
    const hash=await designRaster(page)
    return predicate(hash) && hash
  },label)
}
const exactRaster=hash=>rasterMatching(result=>result===hash,`exact Design raster ${hash}`)

async function peerRaster(){
  return canvas().evaluate(async canvas=>{
    const top=Math.floor(166*canvas.height/448),bottom=Math.floor(195*canvas.height/448)
    const {data}=canvas.getContext("2d").getImageData(0,top,canvas.width,bottom-top)
    return new Uint8Array(await crypto.subtle.digest("SHA-256",data)).toHex()
  })
}

const primaryFace="Bowlby One Regular"
async function bowlbyFaceId(){
  const bytes=await fs.readFile("resources/fonts/bowlby-one/BowlbyOne-Regular.ttf")
  return "font:"+createHash("sha256").update(bytes).digest("hex")+":0"
}

async function checkRowSizeReset(row,state,stock,selectedFace,originalOverrides){
  await inspect(state)
  await preview(state)
  const faceAssignment=await chooseFace(state,"Bowlby One",primaryFace)
  assert.deepEqual(faceAssignment.overrides[row],{[stateField(state,"text.face")]:selectedFace})
  const faceFrame=await until(async()=>{
    const frame=await captureFrame(canvas())
    return frame.sha256!==stock && frame
  },`${row} ${state} exact face`)
  await size(state).fill("29.5")
  const sizePixels=await rasterMatching(hash=>hash!==faceFrame.sha256,`${row} ${state} size draft`)
  const sizeAssignment=await transaction(`${row} ${state} size`,()=>size(state).press("Enter"))
  assert.deepEqual(sizeAssignment.overrides[row],{...faceAssignment.overrides[row],[stateField(state,"text.size")]:29.5})
  await exactRaster(sizePixels)
  let resetFrame
  async function record(){
    for(const [label,revision,frame] of [["expected",faceAssignment.revision,faceFrame],["observed",sizeAssignment.revision+1,resetFrame]]){
      const file=row.replaceAll("/","-")+"-"+state+"-size-reset-"+label+".png"
      await retainFrame(output,evidence,file,frame,{owner:row,state,label,journalRevision:revision,face:selectedFace})
    }
  }
  try{
    const reset=await transaction(`${row} reset ${state} size`,()=>button(panel(),`Reset ${state} Font Size to Original`).click())
    assert.deepEqual(reset.overrides,faceAssignment.overrides)
    await until(async()=>{
      resetFrame=await captureFrame(canvas())
      return resetFrame.sha256===faceFrame.sha256
    },`${row} ${state} restored face-only raster ${faceFrame.sha256}`)
  }catch(error){
    evidence.expectedSizeResetRevision=sizeAssignment.revision+1
    try{resetFrame??=await captureFrame(canvas());await record()}
    catch(captureError){evidence.frameCaptureFailure=String(captureError)}
    throw error
  }
  if(sizeDiagnostic)await record()
  const restored=await transaction(`${row} reset ${state} face`,()=>button(panel(),`Reset ${state} Font Family to Original`).click())
  assert.deepEqual(restored.overrides,originalOverrides)
  await exactRaster(stock)
  for(const field of ["text.face","text.size"]){
    const verified=["control","effective value","Design","single commit","scoped Reset","sibling preserved"]
    if(field==="text.size")verified.push("preview")
    evidence.checks.push({id:"property-observations",owner:row,field,state:state.toLowerCase(),scope:"instance",verified})
  }
}

async function fullJourney(){
  await search().fill("Hit Area")
  await panel().getByRole("combobox",{name:"Hit Area",exact:true}).click()
  const original=await transaction("Set row Hit Area to Insets",()=>option("Insets").click())
  const stock=await designRaster(page), stockBounds=await bounds(), peerInk=await peerRaster()
  const stockHit=await expectHitLayout()

  await inspect("Selected")
  await preview("Selected")
  await exactRaster(stock)
  assert.equal(await size("Selected").inputValue(),"21")
  await checkBaselineFamily("Selected","Pricedown Black","Inherited")

  const familyEdit=await chooseFace("Selected","Bowlby One",primaryFace)
  const selectedFace=familyEdit.overrides[target][stateField("Selected","text.face")]
  assert.equal(selectedFace,await bowlbyFaceId())
  assert.deepEqual(familyEdit.overrides[target],{...original.overrides[target],[stateField("Selected","text.face")]:selectedFace})
  const faceRaster=await rasterMatching(hash=>hash!==stock,"exact Studio face changes selected row raster")
  await until(async()=>JSON.stringify(await bounds())!==JSON.stringify(stockBounds),"selected face measured bounds")
  const faceBounds=await bounds()
  const faceHit=await expectHitLayout()
  assert.notDeepEqual(faceHit,stockHit)
  assert.equal(await peerRaster(),peerInk)

  await size("Selected").fill("0.999")
  await until(async()=>await size("Selected").getAttribute("aria-invalid")==="true","reject state Font Size outside range")
  await size("Selected").press("Enter")
  await exactRaster(faceRaster)
  assert.deepEqual(await saved(),familyEdit)
  await size("Selected").press("Escape")
  await until(async()=>await size("Selected").inputValue()==="21","cancel invalid state draft")
  await size("Selected").fill("123.456")
  const sizeRaster=await rasterMatching(hash=>hash!==faceRaster,"preview normalized state Font Size")
  const sizeBounds=await bounds()
  assert.ok(sizeBounds[0]>4*faceBounds[0] && sizeBounds[1]>4*faceBounds[1])
  const sizeHit=await hitBounds()
  assert.ok(sizeHit[0]>4*faceHit[0] && sizeHit[1]>4*faceHit[1])
  assert.deepEqual(await saved(),familyEdit)
  await size("Selected").press("Escape")
  await exactRaster(faceRaster)
  assert.deepEqual(await bounds(),faceBounds)
  assert.deepEqual(await hitBounds(),faceHit)
  await size("Selected").fill("123.456")
  await exactRaster(sizeRaster)
  const sized=await transaction("Commit 123.456 as 123.46 in Selected",()=>size("Selected").press("Enter"))
  assert.deepEqual(sized.overrides[target],{...familyEdit.overrides[target],[stateField("Selected","text.size")]:123.46})
  await until(async()=>await size("Selected").inputValue()==="123.46","normalized state size in inspector")
  await exactRaster(sizeRaster)
  assert.deepEqual(await expectHitLayout(),sizeHit)
  await preview("Normal")
  await exactRaster(stock)
  assert.deepEqual(await bounds(),stockBounds)
  assert.deepEqual(await hitBounds(),stockHit)
  await tree(peer).click()
  await exactRaster(stock)
  await tree(target).click()
  await preview("Selected")
  await exactRaster(sizeRaster)
  evidence.checks.push({label:"Independent state face, size and hit bounds",selectedFace,stock,faceRaster,sizeRaster,
    stockBounds,faceBounds,sizeBounds,stockHit,faceHit,sizeHit,peerInk})

  await editor.close()
  await open()
  await search().fill("Appearance States")
  assert.equal((await inspectionState().innerText()).trim(),"Normal","Reopening starts the Inspector at its default")
  await inspect("Selected")
  await preview("Selected")
  await exactRaster(sizeRaster)
  assert.equal(await family("Selected").inputValue(),primaryFace)
  assert.equal(await panel().locator('[data-property-id="state.selected.text.face"]').getAttribute("data-modified"),"true")
  assert.equal(await size("Selected").inputValue(),"123.46")
  assert.deepEqual(await saved(),sized)
  const resetSize=await transaction("Reset Selected Font Size",()=>button(panel(),"Reset Selected Font Size to Original").click())
  assert.deepEqual(resetSize.overrides,familyEdit.overrides)
  await exactRaster(faceRaster)
  await transaction("Undo Selected Font Size reset",()=>button(page,"Undo").click(),-1)
  await exactRaster(sizeRaster)
  await transaction("Redo Selected Font Size reset",()=>button(page,"Redo").click())
  await exactRaster(faceRaster)

  for(const state of states.slice(1)){
    await inspect(state)
    await preview(state)
    await exactRaster(faceRaster)
    await checkBaselineFamily(state,primaryFace,"Inherited")
    assert.equal(await size(state).inputValue(),"21")
    const newFace="Kaushan Script Regular"
    const changed=await chooseFace(state,"Kaushan Script",newFace)
    assert.match(changed.overrides[target][stateField(state,"text.face")],/^font:[0-9a-f]{64}:0$/u)
    const otherFace=await rasterMatching(hash=>hash!==faceRaster,`${state} face overrides selected face`)
    await size(state).fill("33.25")
    const previewed=await rasterMatching(hash=>hash!==otherFace,`${state} size preview`)
    const resized=await transaction(`Commit ${state} Font Size`,()=>size(state).press("Enter"))
    assert.equal(resized.overrides[target][stateField(state,"text.size")],33.25)
    await exactRaster(previewed)
    await transaction(`Reset ${state} Font Size`,()=>button(panel(),`Reset ${state} Font Size to Original`).click())
    await exactRaster(otherFace)
    const reset=await transaction(`Reset ${state} Font Family`,()=>button(panel(),`Reset ${state} Font Family to Original`).click())
    assert.deepEqual(reset.overrides,familyEdit.overrides)
    await exactRaster(faceRaster)
    evidence.checks.push({label:`${state} inherits the lower-priority exact face independently`,otherFace,previewed})
  }

  await inspect("Selected")
  await preview("Selected")
  const resetFace=await transaction("Reset Selected Font Family",()=>button(panel(),"Reset Selected Font Family to Original").click())
  assert.deepEqual(resetFace.overrides,original.overrides)
  await exactRaster(stock)
  await transaction("Undo Selected Font Family reset",()=>button(page,"Undo").click(),-1)
  await exactRaster(faceRaster)
  const final=await transaction("Redo Selected Font Family reset",()=>button(page,"Redo").click())
  await exactRaster(stock)
  await editor.close()
  await open()
  await inspect("Selected")
  await preview("Selected")
  await exactRaster(stock)
  assert.deepEqual(await saved(),final)
  await checkBaselineFamily("Selected","Pricedown Black","Inherited")
  assert.equal(await size("Selected").inputValue(),"21")
  assert.equal(await peerRaster(),peerInk)
  for(const state of states){
    for(const field of ["text.face","text.size"]){
      const verified=["control","effective value","Design","single commit","scoped Reset","sibling preserved"]
      if(field==="text.size")verified.push("preview")
      if(state==="Selected")verified.push("Undo/Redo","reopen")
      if(state==="Selected" && field==="text.size")verified.push("invalid draft recovery","cancel","two-decimal normalization")
      evidence.checks.push({id:"property-observations",owner:target,field,state:state.toLowerCase(),scope:"instance",verified})
    }
  }

  for(const row of [peer,menu+"/entry/2"]){
    owner=row
    await tree(row).click()
    await exactRaster(stock)
    for(const state of states)await checkRowSizeReset(row,state,stock,selectedFace,final.overrides)
  }

  await tree(menu+"/heading").click()
  await search().fill("Appearance States")
  assert.equal(await panel().getByRole("combobox",{name:"State",exact:true}).count(),0)
  await insert("Text")
  await search().fill("Appearance States")
  assert.equal(await panel().getByRole("combobox",{name:"State",exact:true}).count(),0)
  await insert("Menu Text Button")
  const first=owner, sizeField=stateField("Selected","text.size"), faceField=stateField("Selected","text.face")
  await inspect("Selected")
  await preview("Selected")
  await chooseFace("Selected","Bowlby One",primaryFace)
  await size("Selected").fill("32.25")
  const beforeCopy=await transaction("Author the button's selected size",()=>size("Selected").press("Enter"))
  await tree(first).click({button:"right"})
  const duplicate=await transaction("Duplicate the authored button",()=>page.getByRole("menuitem",{name:"Duplicate",exact:true}).click(),1,null)
  owner=duplicate.history.at(-1).element
  const copy=owner, creation=duplicate.overrides[copy]["core.instance"].creation
  assert.deepEqual(duplicate.overrides[first],beforeCopy.overrides[first])
  assert.equal(creation[faceField],selectedFace)
  assert.equal(creation[sizeField],32.25)
  assert.notEqual(duplicate.overrides[copy]["text.caption"].key,duplicate.overrides[first]["text.caption"].key)

  await tree(copy).click()
  await inspect("Selected")
  const copyNormal=await designRaster(page)
  await preview("Selected")
  const copyStock=await rasterMatching(hash=>hash!==copyNormal,"copy's captured state typography painted")
  await checkBaselineFamily("Selected","Bowlby One Regular","Creation Default")
  assert.equal(await size("Selected").inputValue(),"32.25")
  await chooseFace("Selected","Kaushan Script","Kaushan Script Regular")
  const overrideRaster=await rasterMatching(hash=>hash!==copyStock,"copy's selected face override painted")
  await size("Selected").fill("42.25")
  await transaction("Change the duplicate's selected size",()=>size("Selected").press("Enter"))
  await transaction("Reset duplicate state size to Creation Defaults",()=>button(panel(),"Reset Selected Font Size to Creation Defaults").click())
  await exactRaster(overrideRaster)
  const resetCopy=await transaction("Reset duplicate state face to Creation Defaults",()=>button(panel(),"Reset Selected Font Family to Creation Defaults").click())
  assert.deepEqual(resetCopy.overrides,duplicate.overrides)
  await exactRaster(copyStock)
  await checkBaselineFamily("Selected","Bowlby One Regular","Creation Default")
  await transaction("Undo duplicate state face reset",()=>button(page,"Undo").click(),-1)
  await exactRaster(overrideRaster)
  const restoredCopy=await transaction("Redo duplicate state face reset",()=>button(page,"Redo").click())
  await exactRaster(copyStock)
  await editor.close()
  await open()
  await tree(copy).click()
  await inspect("Selected")
  await preview("Selected")
  await exactRaster(copyStock)
  assert.deepEqual(await saved(),restoredCopy)
  evidence.checks.push({label:"Duplicated button retains keyed caption and captured state Creation Defaults",first,copy,
    face:creation[faceField],size:creation[sizeField],copyStock,overrideRaster})
}

try {
  assert.equal(process.platform,"win32")
  const parent=await journal()
  const [line]=await Promise.race([once(ready,"line"),completed.then(code=>{
    throw Error(`QA lease exited (${code}) ${fixtureErrors}`)
  })])
  installation=JSON.parse(line).path
  await open()
  if(sizeDiagnostic){
    owner=menu+"/entry/2"
    await tree(owner).click()
    const original=await saved()
    const stock=await designRaster(page)
    await checkRowSizeReset(owner,"Disabled",stock,await bowlbyFaceId(),original.overrides)
  }else{
    await inspectStockStateChooser()
    await fullJourney()
  }
  assert.deepEqual(await journal(),parent)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Call log:")[0]
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}
  finally{
    fixture.stdin.end()
    if(await completed!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
