import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const lease=privateAuthoringLease(output,"main-menu-placement"),editor=stoppedEditor(evidence)
const main="MENUPAGE_START_MENU"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
async function open(){
  page=await editor.launch(path.join(directory,"reusable-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function change(label,command,perform,delta=1){
  evidence.step=label
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{const record=await lease.store()
    assert.ok(record.revision<=before.revision+1,label)
    return record.revision===before.revision+1 && record},label)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command);assert.equal(after.cursor,before.cursor+delta)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Paint "+label)
  evidence.checks.push({action:label,revision:after.revision,command,element:event.element})
  return after
}
async function add(label,query){
  await tree(main).click();await button(page,"Add Element").click()
  const popup=page.getByRole("dialog",{name:"Add Element",exact:true})
  if(query)await popup.getByRole("combobox",{name:"Search Element Types"}).fill(query)
  evidence.step="Find "+label+" in Reusable"
  const item=popup.getByRole("option",{name:label,exact:true})
  await item.waitFor({timeout:3000})
  return change(label,"insert",()=>item.click())
}
async function create(source,name){
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await change("Create "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  await button(page,"Return to Properties").click()
  return created.history.at(-1).element
}
const textInput=()=>page.locator('[data-property-id="text.literal"]:visible textarea')
async function wording(value,command){
  await page.getByLabel("Search Properties").fill("Content")
  await textInput().fill(value)
  return change("Save "+value,command,()=>textInput().press("Control+Enter"))
}
async function dragPreset(preset,point){
  const from=await preset.boundingBox()
  assert.ok(from)
  const x=from.x+from.width/2,y=from.y+from.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+8,y+1,{steps:3})
  await page.mouse.move(point.x,point.y,{steps:12})
  await page.mouse.move(point.x+1,point.y)
  await page.mouse.move(point.x,point.y)
  await page.mouse.up()
}
try{
  await open()
  assert.equal(await designRaster(page),stockMainMenuRaster)
  await tree(main).click()
  await button(page,"Add Element").click()
  const picker=page.getByRole("dialog",{name:"Add Element",exact:true})
  const preset=picker.getByRole("option",{name:"Container",exact:true})
  const surface=await canvas().evaluate(node=>{
    const {left,top,width,height}=node.getBoundingClientRect()
    return {left,top,width,height,rasterWidth:node.width,rasterHeight:node.height}
  })
  const point={x:Math.round(surface.left+surface.width*.68),y:Math.round(surface.top+surface.height*.6)}
  const placed=await change("Drag Container from Add Element to Design","insert",()=>dragPreset(preset,point))
  const dropped=placed.history.at(-1).element,snapshot=placed.overrides[dropped]["core.instance"]
  const expectedX=320+((point.x-surface.left)/surface.width-.5)*surface.rasterWidth*480/surface.rasterHeight
  const expectedY=(point.y-surface.top)*448/surface.height
  assert.equal(snapshot.parent,main)
  assert.ok(Math.abs(snapshot.creation["layout.x"]-expectedX)<.011)
  assert.ok(Math.abs(snapshot.creation["layout.y"]-expectedY)<.011)
  await tree(dropped).waitFor()
  await tree(dropped).click()
  await page.getByLabel("Search Properties").fill("Flow")
  await page.locator('[data-property-id="layout.flow"]:visible').getByRole("combobox").click()
  await change("Arrange children in a row","set",()=>page.getByRole("option",{name:"Row",exact:true}).click())
  await button(page,"Add Element").click()
  const offset={x:Math.round(point.x+42*surface.height/480),y:Math.round(point.y+26*surface.height/448)}
  const nested=await change("Drop a Container inside the Row at a non-flow position","insert",()=>dragPreset(preset,offset))
  const child=nested.history.at(-1).element,childSnapshot=nested.overrides[child]["core.instance"]
  assert.equal(childSnapshot.parent,dropped)
  assert.equal(childSnapshot.creation["layout.absolute"],1)
  await tree(child).click()
  await until(async()=>{
    const box=await page.locator('.design-selection[data-owner="'+child+'"]').boundingBox()
    return box && Math.abs(box.x-offset.x)<=1.5 && Math.abs(box.y-offset.y)<=1.5
  },"Nested selection starts at the real drop point")
  await change("Undo positioned Row child","insert",()=>button(page,"Undo").click(),-1)
  await change("Undo Row flow","set",()=>button(page,"Undo").click(),-1)
  const undone=await change("Undo placed Container","insert",()=>button(page,"Undo").click(),-1)
  assert.equal(undone.overrides[dropped],undefined)
  assert.equal(await designRaster(page),stockMainMenuRaster)
  const copies=[]
  for(const [label,preset] of [["Image Button","image-button"],["Text","text"],["Image","image"],["Container","container"],["Menu Text Button","menu-text-button"],["Button","button"]]){
    const inserted=await add(label),source=inserted.history.at(-1).element,name="Reusable "+label
    await tree(source).click()
    if(preset==="image-button"){
      const instance=inserted.overrides[source]["core.instance"]
      assert.equal(instance.creation["button.art"],"FRONTEN1/vc_logo")
      assert.equal(instance.creation["button.arrange"],0)
      assert.equal(instance.creation["button.gap"],4)
      assert.equal(instance.binding,undefined)
      const pixels=await designRaster(page)
      await page.getByLabel("Search Properties").fill("Button Image")
      await page.getByRole("combobox",{name:"Button Image",exact:true}).click()
      const cleared=await change("Remove the Image Button artwork","set",()=>page.getByRole("option",{name:"No Image",exact:true}).click())
      assert.equal(cleared.overrides[source]["button.art"],null)
      await until(async()=>await designRaster(page)!==pixels,"The Button loses its logo and reflows its caption")
      const field=page.locator('[data-property-id="button.art"]:visible')
      await change("Restore the Image Button creation artwork","reset",()=>button(field,"Reset Button Image to Creation Defaults").click())
      await until(async()=>await designRaster(page)===pixels,"Restored logo uses its creation pixels")
      evidence.checks.push({action:"Image Button owns its resource, spacing and independent caption",owner:source,artwork:instance.creation["button.art"],pixels})
    }
    if(preset==="text")await wording("Coastal radio","set")
    await page.getByLabel("Search Properties").fill("")
    const design=await create(source,name)
    const before=await lease.store()
    const saved=await add("Add independent copy of "+name,name)
    const copy=saved.history.at(-1).element,local=saved.overrides[copy];copies.push(copy)
    assert.equal(local["core.instance"].preset,preset);assert.equal(local["core.shared"],undefined)
    assert.deepEqual(saved.sharedDesigns,before.sharedDesigns)
    assert.deepEqual(saved.overrides[source],before.overrides[source])
    const ink=await designRaster(page)
    const undo=await change("Undo independent "+label,"insert",()=>button(page,"Undo").click(),-1)
    assert.equal(undo.overrides[copy],undefined)
    const redo=await change("Redo independent "+label,"insert",()=>button(page,"Redo").click())
    assert.deepEqual(redo.overrides[copy],local);assert.equal(await designRaster(page),ink)
    const linked=await add("Add linked "+name,name),link=linked.history.at(-1).element
    assert.equal(linked.overrides[link]["core.shared"],design)
    assert.equal(linked.overrides[link]["core.instance"].preset,preset)
    if(preset==="text"){
      const key=local["text.caption"].key
      assert.notEqual(key,linked.overrides[link]["text.caption"].key)
      assert.equal(local["core.instance"].caption.original.value,"Coastal radio")
      await tree(link).click()
      await button(page,"Edit Shared").click()
      await wording("Night broadcast","shared-set")
      await button(page,"Editing Scope").click()
      await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
      await tree(copy).click();await page.getByLabel("Search Properties").fill("Content")
      assert.equal(await textInput().inputValue(),"Coastal radio")
      await tree(link).click();await page.getByLabel("Search Properties").fill("Content")
      assert.equal(await textInput().inputValue(),"Night broadcast")
      evidence.checks.push({action:"Only the linked caption follows the Shared Design wording",owner:copy,linked:link})
    }
  }
  const bytes=await lease.journal(),pixels=await designRaster(page)
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),bytes);assert.equal(await designRaster(page),pixels)
  for(const id of copies)await tree(id).waitFor()
  evidence.checks.push({action:"Reconnected independent presets with their saved pixels and journal",copies})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"reusable-insertion-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
