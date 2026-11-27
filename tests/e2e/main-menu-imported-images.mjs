import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {promisify} from "node:util"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output)
const lease=privateAuthoringLease(output,"main-menu-imported-images")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const journeyStart=performance.now()
const editor=stoppedEditor(evidence)
const menu="MENUPAGE_START_MENU",logo=menu+"/image/vc_logo",backdrop=menu+"/backdrop",background=backdrop+"/image"
const label="menu-art.png",file=path.resolve(run,label)
const sha=data=>createHash("sha256").update(data).digest("hex")
let page
const click=name=>button(page,name).click()
const tab=name=>page.getByRole("tab",{name,exact:true}).click()
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const imageDetails=()=>page.getByRole("region",{name:"Selected image"})
const assets=()=>page.getByRole("region",{name:"Image assets"})
const choose=async(label,value)=>{
  await page.getByRole("combobox",{name:label,exact:true}).fill(value)
  await page.getByRole("option",{name:value,exact:true}).click()
}
async function select(id){
  await tab("Elements")
  if(id===background && await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
  await tree(id).click()
  await page.getByLabel("Search Properties").fill("")
}
async function launch(){
  page=await editor.launch(path.join(run,"imported-image-profile"))
  await lease.connect(page)
  await chooseZoom(page,50)
  await page.locator('canvas.design-surface[data-drawn="true"]').waitFor()
}
async function image(colour,size=256,height=size){
  const png=await page.evaluate(({colour,size,height})=>{
    const canvas=document.createElement("canvas")
    canvas.width=size
    canvas.height=height
    const ctx=canvas.getContext("2d")
    ctx.fillStyle=colour
    ctx.fillRect(0,0,256,256)
    ctx.clearRect(16,16,24,24)
    return canvas.toDataURL("image/png").split(",")[1]
  },{colour,size,height})
  const bytes=Buffer.from(png,"base64")
  await fs.writeFile(file,bytes)
  return bytes
}
async function native(name,title,mode="select"){
  const watcher=promisify(execFile)("python",["tests/e2e/folder_picker.py",String(await editor.processId()),mode,file,title],
    {windowsHide:true,timeout:22000})
  await Promise.all([watcher,click(name)])
}
async function transaction(action,command,perform,step=1){
  evidence.step=action
  evidence.actionStartedMs=Math.round(performance.now()-journeyStart)
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const current=await lease.store()
    assert.ok(current.revision<=before.revision+1)
    return current.revision===before.revision+1 && current
  },action)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command)
  assert.equal(after.cursor,before.cursor+step)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await page.locator('canvas.design-surface').getAttribute("data-design-revision")===String(after.revision),action+" painted")
  evidence.checks.push({action,command,owner:event.element,revision:after.revision})
  return after
}
async function inspect(){
  await tab("Assets")
  await page.getByRole("textbox",{name:"Search Assets",exact:true}).fill(label)
  await button(assets(),label).click()
}
async function replace(){
  await click("Replace Image")
  await native("Choose Replacement","Replace Image")
}
async function reset(label){
  await click("Reset Image")
  await page.getByRole("menuitem",{name:label,exact:true}).click()
}
async function wideCrop(){
  await select(background)
  await image("#21f2b1",1024,4)
  await tab("Assets")
  const added=await transaction("Import the 1024 by 4 crop fixture","image-import",()=>native("Import Image","Import Image"))
  const id=added.history[added.cursor-1].element
  assert.equal(added.imageAssets[id].width,1024)
  await page.getByRole("textbox",{name:"Search Assets",exact:true}).fill(id)
  await button(assets(),label).press("Enter")
  await transaction("Assign the wide raster to Background Image","set",()=>click("Use Image"))
  await select(background)
  await page.getByLabel("Search Properties").fill("Crop Width")
  const input=page.getByLabel("Crop Width",{exact:true})
  assert.equal(await input.inputValue(),"1024")
  const baseline=await designRaster(page)
  const before=await lease.journal()
  await input.fill("1025")
  assert.equal(await input.getAttribute("aria-invalid"),"true")
  await input.press("Escape")
  assert.deepEqual(await lease.journal(),before)
  await input.fill("768")
  const preview=await until(async()=>{const pixels=await designRaster(page);return pixels!==baseline && pixels},"Wide crop preview")
  const cropped=await transaction("Commit the 768-texel crop","set",()=>input.press("Enter"))
  assert.equal(cropped.overrides[background]["image.cropWidth"],768)
  assert.equal(await designRaster(page),preview)
  await transaction("Undo the wide crop","set",()=>click("Undo"),-1)
  assert.equal(await designRaster(page),baseline)
  await transaction("Redo the wide crop","set",()=>click("Redo"))
  const saved=await lease.journal()
  await editor.close()
  await launch()
  assert.deepEqual(await lease.journal(),saved)
  await until(async()=>await designRaster(page)===preview,"Reopened 768-texel crop")
  evidence.checks.push({id:"property-observations",owner:background,field:"image.cropWidth",value:768,
    verified:["control","setter","single-commit","design","reopen"],source:id})
}
async function journey(){
  const seeded=await lease.store()
  const resetFixture=Object.keys(seeded.editor).find(owner=>seeded.editor[owner]["core.name"]==="Reset fixture")
  assert.equal(seeded.overrides[resetFixture]["image.source"],"FRONTEN1/background")
  await select(resetFixture)
  await page.getByLabel("Search Properties").fill("Image Resource")
  const seededPixels=await designRaster(page)
  const start=performance.now()
  const blank=await transaction("Reset a prepared linked Image local override","reset",()=>reset("Reset to Creation Defaults"))
  assert.equal(blank.overrides[resetFixture]["image.source"],null)
  assert.equal(blank.overrides[resetFixture]["core.shared"],seeded.overrides[resetFixture]["core.shared"])
  assert.notEqual(await designRaster(page),seededPixels)
  await transaction("Undo the prepared linked Image reset","reset",()=>click("Undo"),-1)
  assert.equal(await designRaster(page),seededPixels)
  evidence.checks.push({action:"Prepared local Image reset and Undo",elapsedMs:Math.round(performance.now()-start)})
  await transaction("Hide the completed reset fixture","set",()=>click("Hide in Designer · Reset fixture"))
  const original=await designRaster(page)
  const first=await image("#f2140a")
  await tab("Assets")
  await native("Import Image","Import Image","cancel")
  const added=await transaction("Import through Windows file picker","image-import",()=>native("Import Image","Import Image"))
  const id=added.history.at(-1).element
  const meta=added.imageAssets[id],folder=path.join(lease.folder(),".vice-city-studio","assets")
  assert.match(id,/^image\/[a-f0-9]{32}$/)
  assert.equal(meta.source,sha(first))
  assert.deepEqual(await fs.readFile(path.join(folder,meta.source+".png")),first)
  assert.equal(meta.alpha,true)
  const rgba=await fs.readFile(path.join(folder,meta.raster+".rgba"))
  assert.deepEqual([...rgba.subarray(0,4)],[242,20,10,255])
  assert.equal(rgba[(16*256+16)*4+3],0)
  assert.equal(sha(await fs.readFile(path.join(folder,meta.raster+".rgba"))),meta.raster)
  assert.equal(await designRaster(page),original)
  await select(menu)
  const buttonState=await transaction("Insert artwork-compatible Button","insert",async()=>{
    await click("Add Element");await elementOption(page,"Button").click()
  })
  const buttonId=buttonState.history.at(-1).element
  await inspect()
  const buttonArt=await transaction("Assign imported Button artwork","set",()=>click("Use Image"))
  assert.equal(buttonArt.overrides[buttonId]["button.art"],id)
  await select(background)
  await inspect()
  await transaction("Assign imported backdrop","set",()=>click("Use Image"))
  const backgroundPixels=await designRaster(page)
  assert.notEqual(backgroundPixels,original)
  await select(logo)
  await page.getByLabel("Search Properties").fill("Image Resource")
  await transaction("Assign the same image from the logo inspector","set",()=>choose("Image",label))
  assert.notEqual(await designRaster(page),backgroundPixels)
  await inspect()
  const validJournal=await lease.journal()
  const contents=await fs.readdir(folder)
  await image("#ffffff",32)
  await replace()
  await page.getByText(/mask must match the source raster dimensions/i).first().waitFor()
  assert.deepEqual(await lease.journal(),validJournal)
  assert.deepEqual(await fs.readdir(folder),contents)
  await tab("Elements")
  await tree(logo).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name",{exact:true}).fill("Imported artwork")
  const defined=await transaction("Create image Shared Design","shared-create",()=>click("Create Shared Design"))
  const design=defined.history.at(-1).element
  assert.equal(defined.sharedDesigns[design].fields["image.source"],id)
  await click("Return to Properties")
  await choose("Shared Design","Imported artwork")
  await transaction("Link the source instance","shared-apply",()=>click("Apply Shared Design"))
  await page.getByLabel("Search Properties").fill("Image Resource")
  await transaction("Pin original logo artwork","reset",()=>reset("Reset to Original"))
  await click("Add Element")
  const inserted=await transaction("Insert linked authored image","insert",()=>elementOption(page,"Add linked Imported artwork").click())
  const authored=inserted.history.at(-1).element
  assert.equal(inserted.overrides[authored]["core.shared"],design)
  const linkedPixels=await designRaster(page)
  await click("Edit Shared")
  const sharedPicker=page.getByRole("combobox",{name:"Source Image",exact:true})
  await sharedPicker.fill("Mouse")
  await page.getByRole("option",{name:"Mouse",exact:true}).hover()
  await until(async()=>await designRaster(page)!==linkedPixels,"Shared source draft changes the linked image")
  await sharedPicker.press("Escape")
  await page.getByRole("option",{name:"Mouse",exact:true}).waitFor({state:"detached"})
  await until(async()=>await designRaster(page)===linkedPixels,"Shared source draft cancels")
  const sharedEdit=await transaction("Edit the shared source","shared-set",async()=>{
    await sharedPicker.click()
    if(await sharedPicker.getAttribute("aria-expanded")!=="true")await sharedPicker.press("ArrowDown")
    await page.getByRole("option",{name:"Mouse",exact:true}).click()
  })
  assert.equal(sharedEdit.sharedDesigns[design].fields["image.source"],"FRONTEN1/mouse")
  const maskPicker=page.getByRole("combobox",{name:"Mask",exact:true})
  await maskPicker.fill("Vice City Logo Mask")
  assert.ok(await page.getByRole("option",{name:"Vice City Logo Mask",exact:true}).isDisabled())
  await maskPicker.press("Escape")
  await transaction("Restore shared source to creation snapshot","shared-reset",()=>click("Reset Source Image to Creation Defaults"))
  await click("Editing Scope")
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  assert.equal(await designRaster(page),linkedPixels)
  await inspect()
  await click("Find Uses")
  const uses=imageDetails().getByRole("list",{name:"Image uses"})
  assert.match(await uses.innerText(),/Inherited/)
  assert.match(await uses.innerText(),/Imported artwork/)
  assert.match(await uses.innerText(),/sp\.backdrop\.image\.texture/)
  assert.ok(await button(imageDetails(),"Delete Image").isDisabled())
  const rejectedDelete=await page.evaluate(async({id,session,revision})=>{
    try {await window.studio.edit({command:"image-delete",asset:id,identity:session,revision});return "accepted"}
    catch(error){return String(error)}
  },{id,session:editor.connectionId(),revision:(await lease.store()).revision})
  assert.match(rejectedDelete,/image is in use/)
  async function isolateOwners(){
    await tab("Elements")
    const names=["Background Image","Button","Image"]
    const toggle=(name,show)=>transaction("Toggle Design visibility for "+name,"set",
      ()=>click((show?"Show in Designer · ":"Hide in Designer · ")+name))
    for(const name of names)await toggle(name,false)
    const sample={baseline:await designRaster(page)}
    for(const name of names){
      await toggle(name,true)
      sample[name]=await designRaster(page)
      assert.notEqual(sample[name],sample.baseline,name+" renders pixels independently")
      await toggle(name,false)
    }
    for(const name of names)await toggle(name,true)
    await inspect()
    return sample
  }
  const isolatedBefore=await isolateOwners()
  const before=await designRaster(page)
  const second=await image("#09cb78")
  const changed=await transaction("Replace the shared content revision","image-replace",replace)
  assert.deepEqual(Object.keys(changed.imageAssets),[id])
  assert.equal(changed.imageAssets[id].source,sha(second))
  assert.deepEqual(changed.overrides,inserted.overrides)
  assert.equal(changed.overrides[logo]["sp.menu.logo.texture"],"FRONTEN1/vc_logo")
  const after=await designRaster(page)
  assert.notEqual(after,before)
  await transaction("Undo image replacement","image-replace",()=>click("Undo"),-1)
  assert.equal(await designRaster(page),before)
  await transaction("Redo image replacement","image-replace",()=>click("Redo"))
  assert.equal(await designRaster(page),after)
  const isolatedAfter=await isolateOwners()
  assert.equal(isolatedAfter.baseline,isolatedBefore.baseline,"The pinned logo and remaining scene stay unchanged")
  for(const name of ["Background Image","Button","Image"])assert.notEqual(isolatedBefore[name],isolatedAfter[name],name)
  evidence.checks.push({action:"Each dependent owner paints the replacement",isolatedBefore,isolatedAfter})
  await fs.writeFile(file,Buffer.from("damaged image"))
  const journal=await lease.journal()
  await replace()
  await page.getByText(/Choose an 8-bit RGB or RGBA PNG image/).first().waitFor()
  assert.deepEqual(await lease.journal(),journal)
  assert.equal(await designRaster(page),after)
  await select(authored)
  await page.getByLabel("Search Properties").fill("Image Resource")
  await transaction("Reset imported source to creation defaults","reset",()=>reset("Reset to Creation Defaults"))
  await transaction("Reveal current shared image","reset",()=>reset("Reset to Shared"))
  assert.equal(await designRaster(page),after)
  const source=path.join(folder,sha(second)+".png")
  await fs.writeFile(source,Buffer.from("corrupt saved source"))
  await inspect()
  await imageDetails().getByText(/missing or changed saved bytes/).waitFor()
  assert.equal(await designRaster(page),after)
  await editor.close()
  await launch()
  await inspect()
  await imageDetails().getByText(/missing or changed saved bytes/).waitFor()
  assert.equal(await designRaster(page),after)
  await fs.writeFile(file,second)
  const repairJournal=await lease.journal()
  await replace()
  await until(async()=>!(await imageDetails().getByText(/missing or changed saved bytes/).count()),"same-content repair")
  assert.deepEqual(await lease.journal(),repairJournal)
  assert.deepEqual(await fs.readFile(source),second)
  await editor.close()
  await launch()
  assert.equal(await designRaster(page),after)
  evidence.checks.push({action:"Reopened imported and inherited revisions",id,design,authored,original,backgroundPixels,before,after,
    source:sha(second),stableOverride:changed.overrides[logo]["sp.menu.logo.texture"]})
  // A damaged conversion recovers the exact raster from the preserved source.
  const rasterFile=path.join(folder,changed.imageAssets[id].raster+".rgba")
  await fs.writeFile(rasterFile,"changed conversion")
  await editor.close()
  await launch()
  await inspect()
  await imageDetails().getByText(/missing or changed saved bytes/).waitFor()
  assert.equal(await designRaster(page),after)
  await replace()
  await until(async()=>sha(await fs.readFile(rasterFile))===changed.imageAssets[id].raster,"restored RGBA bytes")
  assert.ok((await fs.readdir(folder)).filter(name=>name.startsWith("conflict-")).length>=2)
  // A dictionary member keeps its original ID, mask carrier and pristine TXD.
  const installed=path.join(lease.folder(),"models","fronten1.txd")
  const dictionary=sha(await fs.readFile(installed))
  await page.getByRole("textbox",{name:"Search Assets",exact:true}).fill("Vice City Logo")
  await button(assets(),"Vice City Logo").click()
  await transaction("Replace source dictionary member","image-replace",replace)
  const replacedStock=await designRaster(page)
  assert.notEqual(replacedStock,after)
  await transaction("Restore source member by logical ID","image-restore",()=>click("Reset Asset to Original"))
  assert.equal(await designRaster(page),after)
  assert.equal(sha(await fs.readFile(installed)),dictionary)
  evidence.checks.push({action:"Native member replacement and restoration",dictionary,replacedStock,after})
  const duplicate=await transaction("Import another image with the same filename","image-import",()=>native("Import Image","Import Image"))
  const unused=duplicate.history.at(-1).element
  assert.notEqual(unused,id)
  assert.equal(duplicate.imageAssets[unused].source,duplicate.imageAssets[id].source)
  await page.getByRole("textbox",{name:"Search Assets",exact:true}).fill(unused)
  await button(assets(),label).press("Enter")
  const removed=await transaction("Delete the unused logical resource","image-delete",()=>click("Delete Image"))
  assert.ok(!removed.imageAssets[unused] && removed.imageAssets[id])
  await transaction("Undo unused deletion","image-delete",()=>click("Undo"),-1)
  await transaction("Redo unused deletion","image-delete",()=>click("Redo"))
  assert.equal(await designRaster(page),after)
  evidence.checks.push({id:"property-observations",owner:logo,field:"sp.menu.logo.texture",options:["Imported Image"],
    listedOptions:["Imported Image"],verified:["control","setter","single-commit","design","scoped-reset","sibling-preserved"]},
    {id:"property-observations",owner:background,field:"sp.backdrop.image.texture",options:["Imported Image"],
      verified:["setter","single-commit","design","reopen","sibling-preserved"]})
}
try {
  await launch()
  if(!process.argv.includes("--wide-crop"))await journey()
  await wideCrop()
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  console.error(error)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanup=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2))
}
