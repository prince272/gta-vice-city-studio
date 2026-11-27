import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
const horizontal="layout.anchorX",vertical="layout.anchorY"
const choices={ [horizontal]:["Left","Center","Right"], [vertical]:["Top","Middle","Bottom"] }
const labels={ [horizontal]:"Horizontal Anchor",[vertical]:"Vertical Anchor" }
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"anchors-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await search("Anchor")}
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
async function instanceScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function size(w,h){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:w+" × "+h,exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-raster")===w+"x"+h,"Preview "+w+" × "+h)
}
async function frame(owner){
  return canvas().evaluate((node,id)=>JSON.parse(node.dataset.buttonFrames)[id],owner)
}
async function selectionBounds(owner){
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const surface=document.querySelector("canvas.design-surface"),view=surface.getBoundingClientRect(),box=node.getBoundingClientRect()
    return {x:(box.left-view.left)*surface.width/view.width,y:(box.top-view.top)*surface.height/view.height,
      width:box.width*surface.width/view.width,height:box.height*surface.height/view.height}
  })
}
async function setChoice(id,value,command="set"){
  const name=choices[id][value],control=button(field(id),name)
  await control.focus()
  const state=await commit(labels[id]+" "+name,command,()=>control.press("Space"))
  assert.equal(await control.getAttribute("aria-pressed"),"true")
  return state
}
async function reset(id,scope="Original",command="reset"){
  return commit("Reset "+labels[id]+" to "+scope,command,()=>button(field(id),"Reset "+labels[id]+" to "+scope).click())
}
async function checkSource(owner,id){
  const x=id===horizontal,w=x?1280:800,h=x?720:600
  await size(w,h)
  await select(owner)
  const before=await designRaster(page),source=await lease.store()
  const original=owner===heading?null:await frame(owner)
  const initialBox=await selectionBounds(owner)
  const coordinate=x?"x":"y",other=x?"y":"x"
  const spec=source.originals[owner],logical=spec[x?"layout.x":"layout.y"]
  const scale=Math.min(w/640,h/448),extent=x?w:h,reference=x?640:448
  const originalPoint=x?(owner===heading?logical*w/640:w/2+(logical-320)*h/480):logical*h/448
  let last
  for(const [value,name] of choices[id].entries()){
    const saved=await setChoice(id,value)
    assert.deepEqual(saved.overrides[owner],{[id]:value})
    const painted=await designRaster(page)
    if(last)assert.notEqual(painted,last,"Adjacent anchor choices must move painted caption pixels")
    last=painted
    const expected=logical*scale+(extent-reference*scale)*value/2
    const box=await selectionBounds(owner)
    assert.ok(Math.abs(box[coordinate]-initialBox[coordinate]-(expected-originalPoint))<0.1,JSON.stringify({owner,name,box,initialBox,expected,originalPoint}))
    for(const key of [other,"width","height"])assert.ok(Math.abs(box[key]-initialBox[key])<0.1)
    if(original){
      const active=await frame(owner)
      assert.ok(Math.abs((active.bounds[coordinate]-original.bounds[coordinate])-(expected-originalPoint))<0.005,
        JSON.stringify({owner,name,expected,originalPoint,active,original}))
      assert.equal(active.bounds[other],original.bounds[other])
      assert.equal(active.bounds.width,original.bounds.width)
      assert.equal(active.bounds.height,original.bounds.height)
      assert.equal(active.hit.left,null)
      assert.equal(active.hit.right,null)
      assert.ok(Math.abs(active.hit.top*h/448-active.bounds.y)<0.01)
    }
  }
  const authored=await lease.journal()
  await editor.close();await open();await select(owner)
  assert.deepEqual(await lease.journal(),authored)
  assert.equal(await designRaster(page),last)
  await reset(id)
  assert.equal(await designRaster(page),before)
  await commit("Undo "+labels[id],"reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),last)
  await commit("Redo "+labels[id],"reset",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),before)
  evidence.checks.push({id:"property-observations",owner,field:id,scope:"instance",state:"normal",
    verified:["control","effective-value","setter","design","single-commit","sibling-preserved","scoped-reset","undo-redo","reopen"],
    options:choices[id],listedOptions:choices[id]})
}
async function insert(parent,label){
  await select(parent);await search("")
  await button(page,"Add Element").click()
  const state=await commit("Insert "+label,"insert",()=>elementOption(page,label).click())
  const id=state.history.at(-1).element
  if(await tree(parent).getAttribute("aria-expanded")==="false")await tree(parent).locator(".disclosure").click()
  assert.equal(state.overrides[id]["core.instance"].parent,parent)
  return id
}
async function sharedText(){
  await size(1280,720)
  const text=await insert(main,"Text")
  await select(text)
  assert.equal(await button(field(horizontal),"Left").getAttribute("aria-pressed"),"true")
  const start=await designRaster(page)
  await setChoice(horizontal,2)
  const end=await designRaster(page)
  assert.notEqual(start,end)
  await reset(horizontal,"Creation Defaults")
  assert.equal(await designRaster(page),start)
  await select(heading);await search("")
  await tree(heading).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  const name="Heading position"
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture heading","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  assert.equal(created.sharedDesigns[design].fields[horizontal],undefined)
  await button(page,"Return to Properties").click();await select(text);await search("")
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link authored Text","shared-apply",()=>button(page,"Apply Shared Design").click())
  await button(page,"Edit Shared").click();await search("Anchor")
  const initial=await designRaster(page)
  await setChoice(horizontal,2,"shared-set")
  assert.notEqual(await designRaster(page),initial)
  await reset(horizontal,"Creation Defaults","shared-reset")
  assert.equal(await designRaster(page),initial)
  await instanceScope()
  const menuText=await insert(main,"Menu Text Button")
  await select(menuText)
  const left=await frame(menuText)
  await setChoice(horizontal,2)
  assert.ok((await frame(menuText)).bounds.x>left.bounds.x+100)
  await reset(horizontal,"Creation Defaults")
  assert.deepEqual((await frame(menuText)).bounds,left.bounds)
}
async function nestedCaption(){
  await size(800,600)
  const parent=await insert(main,"Container"),child=await insert(parent,"Button")
  await select(child)
  assert.equal(await button(field(horizontal),"Left").getAttribute("aria-pressed"),"true")
  await setChoice(horizontal,2);await setChoice(vertical,1)
  const before=await frame(child)
  async function resize(axis,extent){
    await select(parent);await search(axis)
    const input=field("layout."+axis.toLowerCase()).getByLabel(axis,{exact:true})
    await input.fill(String(extent))
    await commit("Set parent "+axis,"set",()=>input.press("Enter"))
  }
  await resize("Width",400);await resize("Height",128)
  const after=await frame(child)
  assert.ok(Math.abs(after.bounds.x-before.bounds.x-80*600/480)<0.01)
  assert.ok(Math.abs(after.bounds.y-before.bounds.y-20*600/448)<0.01)
  await select(parent);await search("Flow")
  await commit("Arrange caption in Column","set",()=>button(field("layout.flow"),"Column").click())
  await select(child)
  assert.ok(await button(field(horizontal),"Right").isDisabled())
  await search("Absolute")
  await commit("Use absolute caption placement","set",()=>page.getByRole("switch",{name:"Absolute",exact:true}).press("Space"))
  await search("Anchor")
  assert.ok(await button(field(horizontal),"Right").isEnabled())
  assert.deepEqual((await frame(child)).bounds,after.bounds)
}
async function sourceHit(){
  // The third row is topmost in the overlap with the preceding source band.
  const owner=rows[2]
  await size(800,600);await chooseZoom(page,50);await select(owner);await setChoice(vertical,2)
  const active=await frame(owner),box=await canvas().boundingBox()
  await tree(main).click()
  const x=box.x+box.width*0.18,y=box.y+box.height*(active.hit.top+10)/448
  const before=await lease.journal()
  await page.mouse.click(x,y)
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","Shifted source band receives a click beyond caption width")
  assert.deepEqual(await lease.journal(),before)
  await search("Vertical Anchor");await reset(vertical)
}
async function sharedAndSelection(){
  await size(1280,720)
  await select(rows[0]);await setChoice(horizontal,0)
  await tree(rows[1]).click({modifiers:["Control"]})
  await search("Horizontal Anchor")
  assert.ok(await field(horizontal).getByText("Mixed",{exact:true}).isVisible())
  const paired=await setChoice(horizontal,2)
  for(const id of rows.slice(0,2))assert.equal(paired.overrides[id][horizontal],2)
  await select(rows[0]);await search("")
  await tree(rows[0]).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  const name="Shared caption anchors"
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture row anchors","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  assert.equal(created.sharedDesigns[design].fields[horizontal],2)
  assert.equal(created.sharedDesigns[design].fields[vertical],undefined)
  await button(page,"Return to Properties").click();await select(rows[2]);await search("")
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link third row","shared-apply",()=>button(page,"Apply Shared Design").click())
  await button(page,"Edit Shared").click();await search("Anchor")
  const initial=await frame(rows[2])
  await setChoice(horizontal,0,"shared-set")
  assert.ok((await frame(rows[2])).bounds.x<initial.bounds.x-100)
  await reset(horizontal,"Creation Defaults","shared-reset")
  assert.deepEqual(await frame(rows[2]),initial)
  await instanceScope()
  await select(rows[2]);await setChoice(horizontal,1)
  await button(field(horizontal),"Reset Horizontal Anchor").click()
  await commit("Restore linked row anchor","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.deepEqual(await frame(rows[2]),initial)
}
try{
  await open()
  for(const id of [horizontal,vertical]){
    for(const owner of [heading,...rows])await checkSource(owner,id)
  }
  await sourceHit()
  await sharedAndSelection()
  await nestedCaption()
  await sharedText()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error).split("Browser logs:")[0]
  evidence.inspectorFailure=await editorFailure(page).catch(String)
  process.exitCode=1
}finally{
  try{await editor.close()}finally{
    await lease.close().catch(error=>{evidence.leaseError=String(error);process.exitCode=1})
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
