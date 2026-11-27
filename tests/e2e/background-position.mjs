import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const precision=path.basename(output,".json")==="linked-image-precision"
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,precision?"linked-image-precision":"main-menu-placement")
const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(verifyStock=false){
  page=await editor.launch(path.join(directory,"background-position-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(verifyStock){
    const original=stockMainMenuRaster
    await same(original,"Original source raster before editing")
    evidence.stockRaster=original
  }
  for(const owner of [main,backdrop]){
    if(await tree(owner).getAttribute("aria-expanded")==="false")await tree(owner).locator(".disclosure").click()
  }
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-pointer-shown")==="true","Fixed pointer sample")
}
async function select(id,query=""){await tree(id).click();await search(query)}
async function commit(action,command,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const received=await lease.store()
    assert.ok(received.revision<=before.revision+1,action)
    return received.revision===before.revision+1 && received
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+action)
  evidence.checks.push({action,revision:after.revision,command})
  return after
}
async function size(w,h){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:w+" × "+h,exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-raster")===w+"x"+h,"Preview "+w+" × "+h)
}
async function selectionBounds(owner){
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const surface=document.querySelector("canvas.design-surface"),view=surface.getBoundingClientRect(),box=node.getBoundingClientRect()
    return {x:(box.left-view.left)*surface.width/view.width,y:(box.top-view.top)*surface.height/view.height,
      width:box.width*surface.width/view.width,height:box.height*surface.height/view.height}
  })
}
const axes=["x","y"],key=a=>"layout."+a
const ctrl=a=>field(key(a)).getByLabel(a.toUpperCase(),{exact:true}).and(page.locator("input"))
const frames=["left","top","right","bottom"].map(s=>backdrop+"/frame/"+s)
const peers=[...frames,logo,main+"/heading"]
async function same(hash,name){await until(async()=>await designRaster(page)===hash,name)}
async function box(id){await select(id);return selectionBounds(id)}
async function unchangedPeers(ref){
  for(const id of peers)assert.deepEqual(await box(id),ref[id])
}
async function inspect(owner){
  await select(owner,"Location");evidence.step="Find source Background Image X/Y"
  await until(async()=>await ctrl("x").count()===1 && await ctrl("y").count()===1,evidence.step)
}
async function set(a,n,command="set"){
  const input=ctrl(a);await input.fill(String(n));return commit("Set "+command+" "+a+" = "+n,command,()=>input.press("Enter"))
}
async function fixedPlacement(){
  await search("Placement")
  const control=field("layout.placement").getByRole("combobox",{name:"Placement",exact:true})
  assert.equal((await control.innerText()).trim(),"Explicit");assert.ok(await control.isDisabled())
}
async function applyDesign(owner,name){
  await select(owner);await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  return commit("Link "+owner,"shared-apply",()=>button(page,"Apply Shared Design").click())
}
function observe(owner,field,scope,steps,options=[]){
  evidence.checks.push({id:"property-observations",owner,field,scope,state:"normal",verified:steps,options,listedOptions:options})
}
async function historicalGeometry(){
  await open();await inspect(image)
  const before=await lease.store(),definition=before.overrides[image]["core.shared"],initial=await designRaster(page)
  const stored=before.sharedDesigns[definition].fields
  assert.equal(stored["layout.y"],14.25467)
  assert.equal(stored["layout.height"],312.34567)
  const bytes=await lease.journal()
  assert.equal(await ctrl("y").inputValue(),"14.25")
  await ctrl("y").focus();await ctrl("y").press("Tab")
  assert.deepEqual(await lease.journal(),bytes)
  const outline=page.locator('.design-selection[data-owner="'+image+'"]')
  const rect=await outline.boundingBox(),x=rect.x+rect.width*.82,y=rect.y+rect.height*.18
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+16,y,{steps:5})
  const preview=await until(async()=>{const p=await designRaster(page);return p!==initial && p},"Horizontal drag preview")
  assert.deepEqual(await lease.journal(),bytes)
  const moved=await commit("Move the linked background horizontally","move",()=>page.mouse.up())
  assert.equal(moved.history.at(-1).element,image)
  const local=moved.overrides[image],movedX=local["layout.x"]
  assert.ok(movedX>0);assert.deepEqual(local,{...before.overrides[image],"layout.x":movedX})
  await same(preview,"Commit the drag preview")
  await commit("Undo the horizontal drag","move",()=>button(page,"Undo").click(),-1);await same(initial,"Undo drag pixels")
  await commit("Redo the horizontal drag","move",()=>button(page,"Redo").click());await same(preview,"Redo drag pixels")
  const nudged=await commit("Nudge only X","move",()=>canvas().press("ArrowRight"))
  assert.deepEqual(nudged.overrides[image],{...local,"layout.x":Number((movedX+1).toFixed(2))})
  const handle=await outline.locator('[data-resize-handle="1,0"]').boundingBox()
  const right=handle.x+handle.width/2,mid=handle.y+handle.height/2
  await page.mouse.move(right,mid);await page.mouse.down();await page.mouse.move(right-18,mid,{steps:5})
  const resized=await commit("Resize only the right edge","resize-selection",()=>page.mouse.up())
  const width=resized.overrides[image]["layout.width"]
  assert.ok(width>0 && width<stored["layout.width"])
  assert.deepEqual(resized.overrides[image],{...nudged.overrides[image],"layout.width":width})
  const resizedPixels=await designRaster(page),saved=await lease.journal()
  await editor.close();await open();await inspect(image)
  assert.deepEqual(await lease.journal(),saved);await same(resizedPixels,"Reopen linked gesture geometry")
  assert.equal(await ctrl("y").inputValue(),"14.25")
  await search("");await button(page,"Edit Shared").click();await search("Location")
  const propagated=await set("y",20.555,"shared-set")
  assert.equal(propagated.sharedDesigns[definition].fields["layout.y"],20.56)
  assert.deepEqual(propagated.overrides[image],resized.overrides[image])
  await button(page,"Editing Scope").click();await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  await inspect(image);assert.equal(await ctrl("y").inputValue(),"20.56")
  await button(field(key("x")),"Reset Location X").click()
  const reset=await commit("Reset only X to Shared","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.deepEqual(reset.overrides[image],{...before.overrides[image],"layout.width":width})
  assert.deepEqual(reset.history.slice(0,before.cursor),before.history)
  assert.equal(reset.sharedDesigns[definition].fields["layout.height"],stored["layout.height"])
  evidence.checks.push({id:"linked-image-precision",owner:image,sourceY:stored["layout.y"],sourceHeight:stored["layout.height"],
    movedX,resizedWidth:width,sharedY:20.56,initialPixels:initial,dragPixels:preview,reopenedPixels:resizedPixels})
}
async function backgroundPosition(){
  await open(true);await size(1280,720);await chooseZoom(page,25);await inspect(image);await fixedPlacement()
  const baseline=await lease.store(),stock=await designRaster(page),original={}
  for(const id of peers)original[id]=await box(id)
  for(const [i,a] of axes.entries()){
    const n=[32,28][i],label=a.toUpperCase()
    await inspect(image);assert.equal(Number(await ctrl(a).inputValue()),0)
    const before=await lease.journal()
    await ctrl(a).fill("16385");await ctrl(a).press("Enter");assert.equal(await ctrl(a).getAttribute("aria-invalid"),"true")
    await ctrl(a).press("Escape");assert.deepEqual(await lease.journal(),before);await same(stock,"Reject invalid "+label)
    await ctrl(a).fill(String(n))
    const paint=await until(async()=>{const v=await designRaster(page);return v!==stock && v},"Preview background "+label)
    assert.deepEqual(await lease.journal(),before);await ctrl(a).press("Escape");await same(stock,"Cancel "+label)
    const saved=await set(a,n)
    assert.deepEqual(saved.overrides,{...baseline.overrides,[image]:{...baseline.overrides[image],[key(a)]:n}})
    await same(paint,"Commit background position");const bounds=await box(image)
    const offset=[64,45][i],extent=["width","height"][i]
    assert.ok(Math.abs(bounds[a]-offset)<0.17 && Math.abs(bounds[extent]-([1280,720][i]-offset))<0.17)
    await unchangedPeers(original)
    const journal=await lease.journal()
    await editor.close();await open();await inspect(image)
    assert.deepEqual(await lease.journal(),journal);await same(paint,"Reconnect unchanged image coordinates")
    await commit("Reset Location "+label,"reset",()=>button(page,"Reset Location "+label+" to Original").click())
    await same(stock,"Coordinate Reset")
    await commit("Undo coordinate Reset","reset",()=>button(page,"Undo").click(),-1);await same(paint,"Undo position")
    await commit("Redo coordinate Reset","reset",()=>button(page,"Redo").click());await same(stock,"Redo position")
    observe(image,key(a),"instance",["control","effective-value","setter","invalid-recovery","preview","cancel","single-commit","design","scoped-reset","undo-redo","reopen","sibling-preserved"])
  }
  await select(backdrop,"Rotation")
  const angle=field("transform.rotation").getByLabel("Rotation",{exact:true}).and(page.locator("input"))
  await angle.fill("90");await commit("Rotate parent","set",()=>angle.press("Enter"))
  await select(backdrop,"Flip Horizontally")
  await commit("Reflect the parent","set",()=>field("transform.flipX").getByRole("switch").press("Space"))
  await inspect(image)
  const painted=await designRaster(page),journal=await lease.journal(),v=await canvas().boundingBox()
  const start={x:v.x+v.width*.7,y:v.y+v.height*.76}
  async function drag(){
    await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(start.x+16,start.y+9,{steps:6})
    return until(async()=>{const p=await designRaster(page);return p!==painted && p},"Move in the reflected parent")
  }
  const draft=await drag();assert.deepEqual(await lease.journal(),journal)
  await canvas().press("Escape");await page.mouse.up();await same(painted,"Cancel image drag")
  assert.equal(await drag(),draft)
  const moved=await commit("Drag owned image through parent rotation and reflection","move",()=>page.mouse.up())
  const point=moved.overrides[image]
  assert.ok(Math.abs(point[key("x")]+9*448/v.height)<0.02 && Math.abs(point[key("y")]+16*640/v.width)<0.02,JSON.stringify({point,v}))
  await same(draft,"Commit matching drag frame")
  const nudged=await commit("Coarse local X nudge","move",()=>canvas().press("Shift+ArrowRight"))
  assert.equal(nudged.overrides[image][key("x")],Math.round((point[key("x")]+10)*100)/100)
  assert.equal(nudged.overrides[image][key("y")],point[key("y")])
  await select(image);await commit("Reset child pose","reset",()=>button(page,"Reset to Original").click())
  await select(backdrop);await commit("Reset parent pose","reset",()=>button(page,"Reset to Original").click());await same(stock,"Reset independent poses")
  await select(image);await tree(logo).click({modifiers:["Control"]});await search("Location")
  assert.equal(await ctrl("x").getAttribute("placeholder"),"Mixed")
  const mixed=await set("x",18.75)
  for(const owner of [image,logo])assert.equal(mixed.overrides[owner][key("x")],18.75)
  await commit("Undo mixed image position","set",()=>button(page,"Undo").click(),-1);await same(stock,"Undo common X")
  const toggle=()=>tree(backdrop).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock source parent","lock",()=>toggle().click())
  await inspect(image);assert.ok(await ctrl("x").isDisabled())
  await commit("Unlock source parent","lock",()=>toggle().click())
  const name="Image position definition"
  await select(image);await tree(image).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Create image position definition","shared-create",()=>button(page,"Create Shared Design").click())
  const id=created.history.at(-1).element
  for(const a of axes)assert.equal(created.sharedDesigns[id].baseline[key(a)],undefined)
  await button(page,"Return to Properties").click()
  for(const owner of [image,logo])await applyDesign(owner,name)
  await select(main);await button(page,"Add Element").click()
  const inserted=await commit("Insert a linked Image","insert",()=>elementOption(page,"Add linked "+name).click())
  const added=inserted.history.at(-1).element
  assert.equal(inserted.overrides[added]["core.instance"].creation["image.source"],null)
  await select(added,"Image")
  const blank=await designRaster(page)
  const assigned=await commit("Assign connected artwork to the new Image","set",async()=>{
    await page.getByRole("combobox",{name:"Image",exact:true}).fill("Background")
    await page.getByRole("option",{name:"Background",exact:true}).click()
  })
  assert.equal(assigned.overrides[added]["image.source"],"FRONTEN1/background")
  assert.equal(assigned.overrides[image]["sp.backdrop.image.texture"],undefined)
  await until(async()=>await designRaster(page)!==blank,"Paint assigned artwork on the inserted Image")
  await select(image);await button(page,"Edit Shared").click();await fixedPlacement()
  for(const a of axes){
    await search("Location");assert.equal(await ctrl(a).getAttribute("placeholder"),"Mixed")
    const before=await designRaster(page),raw=await lease.journal(),n=a==="x"?15.5:36.25
    await ctrl(a).fill("16385");await ctrl(a).press("Enter")
    assert.equal(await ctrl(a).getAttribute("aria-invalid"),"true");await ctrl(a).press("Escape")
    assert.deepEqual(await lease.journal(),raw);await same(before,"Reject invalid shared "+a)
    await ctrl(a).fill(String(n))
    const preview=await until(async()=>{const p=await designRaster(page);return p!==before && p},"Preview shared "+a)
    assert.deepEqual(await lease.journal(),raw)
    await ctrl(a).press("Escape");await same(before,"Cancel shared "+a);assert.deepEqual(await lease.journal(),raw)
    await ctrl(a).fill(String(n));await same(preview,"Repeat shared preview")
    const saved=await commit("Set shared coordinate "+a,"shared-set",()=>ctrl(a).press("Enter"))
    assert.equal(saved.sharedDesigns[id].fields[key(a)],n);await same(preview,"Shared coordinate pixels")
    for(const owner of [image,logo,added])assert.equal(saved.overrides[owner][key(a)],undefined)
    await commit("Reset shared "+a,"shared-reset",()=>button(page,"Reset "+a.toUpperCase()+" to Creation Defaults").click())
    await same(before,"Definition Reset")
    await commit("Undo definition Reset","shared-reset",()=>button(page,"Undo").click(),-1);await same(preview,"Undo shared coordinate")
  }
  await button(page,"Editing Scope").click();await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  const sharedHash=await designRaster(page),raw=await lease.journal()
  await editor.close();await open();await inspect(image)
  assert.deepEqual(await lease.journal(),raw);await same(sharedHash,"Reconnect linked position")
  for(const owner of [image,logo,added]){
    await inspect(owner)
    for(const a of axes){
      const label=a.toUpperCase(),n=a==="x"?15.5:36.25
      assert.equal(Number(await ctrl(a).inputValue()),n)
      const linkedBounds=await selectionBounds(owner)
      await set(a,-12.25)
      const localBounds=await selectionBounds(owner)
      assert.notDeepEqual(localBounds,linkedBounds,"Move only the local "+owner+" "+a)
      assert.notEqual(await designRaster(page),sharedHash)
      await button(field(key(a)),"Reset Location "+label).click()
      await commit("Restore linked "+owner+" "+a,"reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
      assert.equal(Number(await ctrl(a).inputValue()),n);await same(sharedHash,"Resume shared coordinates")
      assert.deepEqual(await selectionBounds(owner),linkedBounds)
      observe(owner,key(a),"shared-definition",["control","effective-value","setter","invalid-recovery","cancel","preview","single-commit","design","scoped-reset","undo-redo","reopen","sibling-preserved"])
    }
  }
  observe(image,"layout.placement","instance",["control","effective-value","derived"],["Explicit"])
  observe(image,"layout.placement","shared-definition",["control","effective-value","derived"],["Explicit"])
}
try{
  if(precision)await historicalGeometry()
  else await backgroundPosition()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"background-position-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
