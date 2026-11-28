import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {PNG} from "playwright-core/lib/utilsBundle"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {focusInlineEdge} from "./edge-editor.mjs"

const output=process.argv[2],profile=path.join(path.dirname(output),"containers-profile")
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const focusedNudge=process.argv.includes("--selection-nudge")
const focusedActions=process.argv.includes("--selection-actions")
const focusedParent=process.argv.includes("--parent-reset")
const lease=privateAuthoringLease(output,focusedParent?"parent-reset":focusedNudge || focusedActions?"selection-nudge":"main-menu-containers"),editor=stoppedEditor(evidence)
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",start=main+"/entry/0",options=main+"/entry/1"
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const bounds=id=>page.locator('.design-selection[data-owner="'+id+'"]').boundingBox()
const parentField=()=>panel().getByRole("combobox",{name:"Parent",exact:true})
const note=(action,details={})=>evidence.checks.push({action,...details})
const readFocus=async()=>JSON.parse(await canvas().getAttribute("data-focus-order"))
async function captureRaster(){
  const data=await canvas().evaluate(node=>node.toDataURL("image/png"))
  return Buffer.from(data.slice(data.indexOf(",")+1),"base64")
}
function rasterDelta(before,after){
  const prior=PNG.sync.read(before),current=PNG.sync.read(after)
  const {width,height}=prior
  assert.deepEqual([current.width,current.height],[width,height],"reparent preserves raster dimensions")
  let count=0,minX=width,minY=height,maxX=-1,maxY=-1
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const offset=(y*width+x)*4
    if(prior.data.readUInt32BE(offset)===current.data.readUInt32BE(offset))continue
    count++
    minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)
  }
  return {count,bounds:count?{left:minX,top:minY,right:maxX,bottom:maxY}:null}
}
async function opened(id){
  if(await row(id).getAttribute("aria-expanded")==="false")await row(id).locator(".disclosure").click()
}
async function connect(){
  page=await editor.launch(profile)
  await lease.connect(page)
  await opened(main)
  await canvas().waitFor()
}
async function inspect(id,query){
  await row(id).click()
  await until(async()=>await row(id).getAttribute("aria-selected")==="true","selected "+id)
  await panel().getByLabel("Search Properties").fill(query)
}
async function act(label,operation){
  evidence.step=label
  const before=await lease.store()
  await operation()
  const after=await until(async()=>{
    const state=await lease.store()
    assert.ok(state.revision<=before.revision+1,"one atomic operation")
    return state.revision===before.revision+1 && state
  },label)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"painted "+label)
  note(label,{revision:after.revision})
  return after
}
async function createContainer(parent){
  await row(parent).click()
  const after=await act("Create a Container in "+parent,async()=>{
    await button(page,"Add Element").click()
    await elementOption(page,"Container").click()
  })
  const id=after.history[after.cursor-1].element
  assert.equal(after.overrides[id]["core.instance"].parent,parent)
  await opened(parent)
  await row(id).waitFor()
  return id
}
async function numeric(id,field,value){
  await inspect(id,field)
  const input=panel().getByLabel(field,{exact:true})
  return act("Set "+field+" on "+id,async()=>{await input.fill(String(value));await input.press("Enter")})
}
async function scopeParent(id,destination){
  await inspect(id,"Parent")
  return act("Set parent of "+id+" to "+destination,async()=>{
    await parentField().click()
    await page.getByRole("option").and(page.locator('[title="'+destination+'"]')).click()
  })
}
function sameBox(a,b,tolerance=0.06){
  assert.ok(a && b)
  for(const key of ["x","y","width","height"])assert.ok(Math.abs(a[key]-b[key])<=tolerance,key+" "+a[key]+" vs "+b[key])
}
async function stableBox(id){
  await row(id).click()
  await page.locator('.design-selection[data-owner="'+id+'"]').waitFor()
  return bounds(id)
}
async function booleanLayout(control,field,mixed=false){
  const geometry=await control.evaluate(node=>{
    const row=node.closest(".property-boolean"),label=row.querySelector(".property-boolean-label,[data-slot='field-label']")
    const status=label.querySelector(".property-boolean-status")
    const outer=row.getBoundingClientRect(),text=label.getBoundingClientRect(),toggle=node.getBoundingClientRect()
    const actions=node.closest(".property-value-action").getBoundingClientRect()
    return {status:status?.textContent.trim()??null,labelInset:text.left-outer.left,
      gap:actions.left-text.right,alignment:Math.abs(text.top+text.height/2-toggle.top-toggle.height/2),
      endSpace:outer.right-toggle.right}
  })
  assert.equal(geometry.status,mixed?"Mixed":null)
  assert.ok(Math.abs(geometry.labelInset)<=1 && geometry.gap>=4 && geometry.alignment<=1 &&
    Math.abs(geometry.endSpace)<=1,JSON.stringify(geometry))
  note("Inspect horizontal Boolean row",{field,mixed,...geometry})
}
async function selectionFrame(id){
  return page.locator('.design-selection[data-owner="'+id+'"]').evaluate(node=>{
    const canvas=document.querySelector("canvas.design-surface")
    const view=canvas.getBoundingClientRect(),box=node.getBoundingClientRect()
    const scaleX=canvas.width/view.width,scaleY=canvas.height/view.height
    return {outline:box.toJSON(),viewport:view.toJSON(),raster:{width:canvas.width,height:canvas.height},
      zoom:Number(canvas.dataset.zoom),panX:Number(canvas.dataset.panX),panY:Number(canvas.dataset.panY),dpi:devicePixelRatio,
      revision:Number(canvas.dataset.designRevision),
      projected:{x:(box.x-view.x)*scaleX,y:(box.y-view.y)*scaleY,width:box.width*scaleX,height:box.height*scaleY}}
  })
}
async function nudgeSelected(outer){
  await row(outer).click()
  await row(start).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Location")
  const x=panel().getByLabel("X",{exact:true}),y=panel().getByLabel("Y",{exact:true})
  const placement=panel().getByRole("combobox",{name:"Placement",exact:true})
  note("Inspect Container and Start Game together",{selected:await Promise.all([outer,start].map(id=>row(id).getAttribute("aria-selected"))),
    x:await x.inputValue(),y:await y.inputValue(),placement:await placement.innerText()})
  assert.equal(await x.getAttribute("placeholder"),"Mixed")
  const initial=await lease.store()
  const beforeBox=await bounds(outer)
  await x.fill("149.235")
  await until(async()=>Math.abs((await bounds(outer)).x-beforeBox.x)>1,"multi-selection Location preview")
  assert.deepEqual(await lease.store(),initial)
  const set=await act("Set X for the Container and Start Game",()=>x.press("Enter"))
  for(const id of [outer,start]){
    assert.equal(set.overrides[id]["layout.x"],149.24)
    assert.equal(set.overrides[id]["layout.y"],initial.overrides[id]?.["layout.y"])
  }
  assert.equal(await x.inputValue(),"149.24")
  assert.equal(await y.getAttribute("placeholder"),"Mixed")
  const reset=await act("Reset X to each selected owner's baseline",()=>button(panel(),"Reset Location X to Each Baseline").click())
  for(const id of [outer,start])assert.equal(reset.overrides[id]?.["layout.x"],undefined)
  await act("Undo selection Reset",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,set.overrides)
  await act("Redo selection Reset",()=>button(page,"Redo").click())
  assert.deepEqual((await lease.store()).overrides,reset.overrides)
  await x.fill("-")
  await editor.close()
  await connect()
  await panel().getByLabel("Search Properties").fill("Location")
  const recovered=panel().getByLabel("X",{exact:true})
  assert.equal(await recovered.inputValue(),"-")
  assert.equal(await row(start).getAttribute("aria-selected"),"true")
  await recovered.press("Escape")
  assert.equal(await recovered.getAttribute("placeholder"),"Mixed")
  assert.deepEqual((await lease.store()).overrides,reset.overrides)
  await act("Undo recovered selection Reset",()=>button(page,"Undo").click())
  await act("Undo recovered selection edit",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,initial.overrides)
  await canvas().focus()
  const beforeNudge=await lease.store()
  await act("Shift-Right moves both selection roots by ten design units",()=>canvas().press("Shift+ArrowRight"))
  const nudged=await lease.store()
  for(const id of [outer,start]){
    const initial=beforeNudge.overrides[id]?.["layout.x"]??beforeNudge.originals[id]["layout.x"]
    assert.equal(nudged.overrides[id]["layout.x"],Number((initial+10).toFixed(2)))
  }
  await act("Undo the keyboard selection move",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,beforeNudge.overrides)
  await row(outer).click()
  await row(options).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Location")
  const choose=panel().getByRole("combobox",{name:"Placement",exact:true})
  assert.ok((await choose.innerText()).includes("Mixed"))
  assert.ok(await panel().getByLabel("Y",{exact:true}).isDisabled())
  await act("Set common Explicit placement",async()=>{
    await choose.click()
    await page.getByRole("option",{name:"Explicit",exact:true}).click()
  })
  assert.ok(await panel().getByLabel("Y",{exact:true}).isEnabled())
  await act("Reset placement to each owner's baseline",()=>button(panel(),"Reset Placement to Each Baseline").click())
  assert.ok(await panel().getByLabel("Y",{exact:true}).isDisabled())
  await row(options).click()
  const quit=main+"/entry/2"
  await row(quit).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Location")
  const sourceRows=await lease.store()
  const editableX=panel().getByLabel("X",{exact:true}),editableY=panel().getByLabel("Y",{exact:true})
  assert.ok(await editableX.isDisabled())
  assert.ok(await editableY.isDisabled())
  assert.equal(await editableY.getAttribute("placeholder"),"Mixed")
  const captured=await act("Capture both source rows with Explicit placement",async()=>{
    await choose.click()
    const list=await until(()=>choose.getAttribute("aria-controls"),"selection placement options")
    const popup=page.locator(`[id="${list}"]`)
    const explicit=popup.getByRole("option",{name:"Explicit",exact:true})
    await explicit.waitFor()
    assert.equal(await popup.getByRole("option").count(),2)
    assert.equal(await popup.getByRole("option",{name:"Automatic",exact:true}).count(),1)
    note("Inspect supported Placement choices",{owners:[options,quit],choices:["Automatic","Explicit"]})
    await explicit.click()
  })
  for(const id of [options,quit]){
    assert.equal(captured.overrides[id]["layout.placement"],1)
    for(const axis of ["layout.x","layout.y"]){
      assert.equal(captured.overrides[id][axis]??captured.originals[id][axis],sourceRows.originals[id][axis])
    }
  }
  assert.ok(await editableX.isEditable())
  assert.ok(await editableY.isEditable())
  assert.equal(await editableY.getAttribute("placeholder"),"Mixed")
  const onlyX=await act("Change only X for both source rows",async()=>{
    await editableX.fill("40.355")
    await editableX.press("Enter")
  })
  for(const id of [options,quit]){
    assert.equal(onlyX.overrides[id]["layout.x"],40.36)
    assert.equal(onlyX.overrides[id]["layout.y"],captured.overrides[id]["layout.y"])
  }
  const onlyY=await act("Change only Y for both source rows",async()=>{
    await editableY.fill("180.125")
    await editableY.press("Enter")
  })
  for(const id of [options,quit]){
    assert.equal(onlyY.overrides[id]["layout.x"],onlyX.overrides[id]["layout.x"])
    assert.equal(onlyY.overrides[id]["layout.y"],180.13)
  }
  await act("Undo both Y changes",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,onlyX.overrides)
  await act("Undo both X changes",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,captured.overrides)
  await act("Undo Explicit placement for both source rows",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,sourceRows.overrides)
  await opened(outer)
  const innerContainers=(sourceRows.hierarchy?.[main]?.children?.[outer]??[]).filter(id=>sourceRows.overrides[id]?.["core.instance"]?.preset==="container")
  for(const id of innerContainers)await opened(id)
  await inspect(outer,"Flip Horizontally")
  const originalTransforms=await lease.store()
  await act("Flip the Container horizontally",()=>panel().getByRole("switch",{name:"Flip Horizontally"}).click())
  await row(logo).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Flip Horizontally")
  const flip=panel().getByRole("checkbox",{name:"Flip Horizontally"})
  assert.equal(await flip.getAttribute("aria-checked"),"mixed")
  await act("Resolve mixed horizontal flips with Space",()=>flip.press("Space"))
  assert.equal(await panel().getByRole("switch",{name:"Flip Horizontally"}).getAttribute("aria-checked"),"true")
  await panel().getByLabel("Search Properties").fill("Rotation")
  const angle=panel().getByLabel("Rotation",{exact:true})
  const turned=await act("Set both selected local rotations",async()=>{
    await angle.fill("23.755")
    await angle.press("Enter")
  })
  for(const id of [outer,logo])assert.equal(turned.overrides[id]["transform.rotation"],23.76)
  await act("Reset selected local rotations",()=>button(panel(),"Reset Rotation to Each Baseline").click())
  await act("Undo both local rotation resets",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,turned.overrides)
  await act("Undo both local rotations",()=>button(page,"Undo").click())
  await act("Undo common flip choice",()=>button(page,"Undo").click())
  await act("Undo initial Container flip",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,originalTransforms.overrides)
  await row(logo).click()
  await row(start).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Size")
  const sizeMode=panel().getByRole("combobox",{name:"Sizing",exact:true})
  assert.equal((await sizeMode.innerText()).trim(),"Mixed")
  const width=panel().getByLabel("Width",{exact:true})
  assert.ok(await width.isDisabled())
  const beforeSizing=await lease.store()
  const fixed=await act("Choose Fixed for the logo and Start Game",async()=>{
    await sizeMode.click()
    await page.getByRole("option",{name:"Fixed",exact:true}).click()
  })
  assert.ok(await width.isEditable())
  const sized=await act("Set both visual widths",async()=>{
    await width.fill("138.125")
    await width.press("Enter")
  })
  for(const id of [start,logo]){
    assert.equal(sized.overrides[id]["layout.width"],138.13)
    assert.equal(sized.overrides[id]?.["layout.height"],fixed.overrides[id]?.["layout.height"])
  }
  await act("Reset widths to independent recorded baselines",()=>button(panel(),"Reset Size Width to Original").click())
  const widthsReset=await lease.store()
  for(const id of [start,logo])assert.equal(widthsReset.overrides[id]?.["layout.width"],undefined)
  await act("Undo selected width Reset",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,sized.overrides)
  await act("Undo selected widths",()=>button(page,"Undo").click())
  await act("Undo selection sizing",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,beforeSizing.overrides)
  await row(outer).click()
  const heading=main+"/heading"
  await row(heading).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Visibility")
  const editorLock=panel().getByRole("switch",{name:"Editor Locked"}),eye=panel().getByRole("switch",{name:"Editor Visibility"})
  const beforeFlags=await lease.store(),beforePaint=await designRaster(page)
  const locked=await act("Lock the selected heading and Container",()=>editorLock.click())
  const hidden=await act("Hide the locked selection in Design",()=>eye.click())
  for(const id of [heading,outer]){
    assert.equal(hidden.editor[id]["editor.visible"],0)
    assert.equal(hidden.editor[id]["editor.lock"],true)
    assert.equal(await row(id).getAttribute("aria-selected"),"true")
  }
  assert.deepEqual(hidden.overrides,beforeFlags.overrides)
  assert.equal(hidden.runtimeRevision,beforeFlags.runtimeRevision)
  await until(async()=>await designRaster(page)!==beforePaint,"hidden heading and Container descendants")
  await act("Undo the selected eye change",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).editor,locked.editor)
  await until(async()=>await designRaster(page)===beforePaint,"restored heading and Container descendants")
  await act("Undo selected locks",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).editor??{},beforeFlags.editor??{})
  const backdrop=main+"/backdrop",cursor=main+"/cursor"
  await opened(backdrop);await opened(cursor)
  const frame=backdrop+"/frame/left",shadow=cursor+"/shadow"
  await row(frame).click()
  await row(shadow).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Visibility")
  const parts=await act("Hide two independently owned parts",()=>panel().getByRole("switch",{name:"Editor Visibility"}).click())
  assert.equal(parts.editor[frame]["editor.visible"],0)
  assert.equal(parts.editor[shadow]["editor.visible"],0)
  await act("Reset the eye on both parts",()=>button(panel(),"Reset Editor Visibility").click())
  assert.deepEqual((await lease.store()).editor??{},beforeFlags.editor??{})
}

async function selectedActions(){
  await opened(main)
  await page.getByLabel("Search Elements",{exact:true}).fill("")
  const actions=()=>page.getByRole("region",{name:"Selected actions"})
  const copies=[]
  const {children={}}=(await lease.store()).hierarchy?.[main]??{}
  for(const child of [start,options]){
    const parents=[]
    let id=child
    for(let parent; (parent=Object.keys(children).find(key=>children[key].includes(id))); id=parent)parents.unshift(parent)
    for(const parent of parents)await opened(parent)
  }
  for(const id of [start,options]){
    await row(id).click()
    const next=await act("Duplicate the source entry for Action editing",()=>row(id).press("Control+d"))
    copies.push(next.history[next.cursor-1].element)
  }
  const before=await lease.store()
  await row(copies[0]).click()
  await row(copies[1]).click({modifiers:["Control"]})
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const target=()=>actions().getByRole("combobox",{name:"Target Screen",exact:true})
  const action=()=>actions().getByRole("combobox",{name:"Action",exact:true})
  await until(async()=>await target().innerText()==="Mixed","independent target bindings show Mixed")
  assert.ok(await button(actions(),"Open Assigned Screen").isDisabled())
  await action().click()
  const cleared=await act("Unassign both copied source Actions",()=>page.getByRole("option",{name:"Unassigned",exact:true}).click())
  for(const id of copies)assert.equal(cleared.overrides[id]["behavior.target"],undefined)
  const chooseBefore=await lease.journal()
  await action().click()
  await page.getByRole("option",{name:"Change Menu",exact:true}).click()
  assert.deepEqual(await lease.journal(),chooseBefore)
  await target().click()
  const assigned=await act("Assign the selected copies to Options",()=>page.getByRole("option",{name:"Options",exact:true}).click())
  for(const id of copies)assert.equal(assigned.overrides[id]["behavior.target"],"MENUPAGE_OPTIONS")
  await act("Undo the two target bindings",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,cleared.overrides)
  await act("Redo the two target bindings",()=>button(page,"Redo").click())
  const stored=await lease.journal()
  await editor.close()
  await connect()
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  assert.deepEqual(await lease.journal(),stored)
  for(const id of copies)assert.equal(await row(id).getAttribute("aria-selected"),"true")
  await until(async()=>await target().innerText()==="Options","restored common target")
  const reset=await act("Restore each original target from its creation binding",()=>button(actions(),"Reset Action to Creation Defaults").click())
  assert.deepEqual(reset.overrides,before.overrides)
  assert.equal(await target().innerText(),"Mixed")
  await row(start).click({modifiers:["Control"]})
  assert.equal(await row(start).getAttribute("aria-selected"),"true")
  assert.ok(await action().isEnabled())
  assert.ok(await target().isEnabled())
  assert.equal(await action().innerText(),"Change Menu")
  assert.equal(await target().innerText(),"Mixed")
  assert.ok(await button(actions(),"Open Assigned Screen").isDisabled())
  const beforePicker=await lease.journal()
  await target().click()
  await page.getByRole("option",{name:"Options",exact:true}).waitFor()
  await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(),beforePicker)
  note("Source and authored entries support a common Action with mixed targets",{source:start,copies})
}

async function selectedRowLayout(){
  const initial=await lease.store()
  const owners=[start,options]
  const search=()=>panel().getByLabel("Search Properties")
  const field=name=>panel().getByLabel(name,{exact:true})
  const combo=()=>panel().getByRole("combobox",{name:"Hit Area",exact:true})
  await inspect(start,"Padding")
  const stock=await designRaster(page)
  await act("Set stock row left padding",async()=>{
    await field("Padding Left").fill("8")
    await field("Padding Left").press("Enter")
  })
  await row(options).click({modifiers:["Control"]})
  await search().fill("Padding")
  assert.equal(await field("Padding Left").getAttribute("placeholder"),"Mixed")
  const mixed=panel().getByRole("status",{name:"Padding preview",exact:true})
  await mixed.getByText("Mixed bounds",{exact:true}).waitFor()
  assert.equal(await panel().locator(".edge-dimensions").count(),0,"Mixed offsets cannot give one common content extent")
  const before=await lease.store(),beforeRaster=await designRaster(page)
  await field("Padding Top").fill("6.125")
  await until(async()=>await designRaster(page)!==beforeRaster,"selected rows preview their top padding")
  assert.deepEqual(await lease.store(),before)
  await field("Padding Top").press("Escape")
  await until(async()=>await designRaster(page)===beforeRaster,"Escape restores both rows")
  const paddingEditor=await focusInlineEdge(page,panel(),"Padding","Top")
  await paddingEditor.panel.getByRole("status",{name:"Padding preview",exact:true}).waitFor()
  assert.equal(await paddingEditor.panel.getByLabel("Padding Left",{exact:true}).getAttribute("placeholder"),"Mixed")
  await paddingEditor.panel.screenshot({path:path.join(path.dirname(output),"selected-padding.png")})
  const padded=await act("Pad both rows with one edit",async()=>{
    await paddingEditor.input.fill("6.125")
    await paddingEditor.input.press("Enter")
  })
  await paddingEditor.close()
  for(const id of owners)assert.deepEqual(padded.overrides[id],{...before.overrides[id],"layout.paddingTop":6.13})
  await search().fill("Hit")
  const inset=await act("Use Insets on both stock rows",async()=>{
    await combo().click()
    await page.getByRole("option",{name:"Insets",exact:true}).click()
  })
  await field("Hit Inset Left").fill("16384")
  await field("Hit Inset Left").press("Tab")
  assert.equal(await field("Hit Inset Left").getAttribute("aria-invalid"),"true")
  assert.deepEqual(await lease.store(),inset)
  await field("Hit Inset Left").press("Escape")
  const insetEditor=await focusInlineEdge(page,panel(),"Hit Insets","Left")
  const left=insetEditor.input
  await insetEditor.panel.screenshot({path:path.join(path.dirname(output),"selected-hit-insets.png")})
  const edited=await act("Adjust left hit edge on both rows",async()=>{
    await left.fill("-3.125")
    await left.press("Enter")
  })
  await insetEditor.close()
  await button(panel(),"Hit Insets").press("Enter")
  for(const id of owners)assert.deepEqual(edited.overrides[id],{...inset.overrides[id],"input.insetLeft":-3.13})
  const reset=await act("Reset only the selected left hit edges",()=>button(panel(),"Reset Hit Inset Left to Original").click())
  assert.deepEqual(reset.overrides,inset.overrides)
  await act("Undo selected inset Reset",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,edited.overrides)
  const saved=await lease.journal()
  await editor.close()
  await connect()
  for(const id of owners)assert.equal(await row(id).getAttribute("aria-selected"),"true")
  await search().fill("Hit")
  assert.equal(Number(await field("Hit Inset Left").inputValue()),-3.13)
  assert.deepEqual(await lease.journal(),saved)
  await act("Redo selected inset Reset after reconnect",()=>button(page,"Redo").click())
  assert.deepEqual((await lease.store()).overrides,inset.overrides)
  await search().fill("Sizing")
  const fixed=await act("Choose Fixed for the selected rows",async()=>{
    await field("Sizing").click()
    await page.getByRole("option",{name:"Fixed",exact:true}).click()
  })
  const expectedOriginals=structuredClone(initial.originals)
  for(const owner of owners){
    for(const axis of ["layout.width","layout.height"]){
      const measured=fixed.originals[owner][axis]
      assert.ok(Number.isFinite(measured) && measured>0)
      expectedOriginals[owner][axis]??=measured
    }
  }
  assert.deepEqual(fixed.originals,expectedOriginals)
  async function commonNumber(label,value){
    await search().fill(label)
    return act("Set selected "+label,async()=>{await field(label).fill(value);await field(label).press("Enter")})
  }
  await commonNumber("Width","160")
  await commonNumber("Height","32")
  await commonNumber("Padding Left","8")
  await commonNumber("Padding Right","12")
  const diagram=panel().getByRole("img",{name:/Padding between outer bounds and content box/})
  async function contentMatches(right) {
    const [left,top,actualRight,bottom]=await Promise.all(["Left","Top","Right","Bottom"].map(async side=>
      Number(await field("Padding "+side).inputValue())))
    if(left!==8 || actualRight!==right || top!==6.13 || bottom!==0)return false
    const exact="Content "+(160-left-right)+" × "+(32-top-bottom)+" px"
    const outer=await diagram.locator(".edge-element").boundingBox(),inner=await diagram.locator(".edge-area").boundingBox()
    return await panel().locator(".edge-dimensions").innerText()===exact &&
      (await diagram.getAttribute("aria-label")).includes(exact) && outer && inner &&
      inner.x>outer.x && inner.x+inner.width<outer.x+outer.width && inner.width
  }
  const initialWidth=await until(()=>contentMatches(12),"selected 160 px rows show 140 px content")
  const beforeRight=await lease.journal()
  await field("Padding Right").fill("16")
  const narrower=await until(()=>contentMatches(16),"right padding preview shows 136 px content")
  assert.ok(narrower<initialWidth,"The schematic content narrows with the real content")
  assert.deepEqual(await lease.journal(),beforeRight)
  await field("Padding Right").press("Escape")
  assert.equal(await until(()=>contentMatches(12),"cancel restores both preview boxes"),initialWidth)
  await commonNumber("Padding Right","16")
  assert.equal(await until(()=>contentMatches(16),"shared preview follows the committed right edge"),narrower)
  while((await lease.store()).cursor>initial.cursor)await act("Undo selected layout fixture",()=>button(page,"Undo").click())
  const restored=await lease.store()
  assert.deepEqual(restored.overrides,initial.overrides)
  assert.deepEqual(restored.originals,expectedOriginals)
  await until(async()=>await designRaster(page)===stock,"Undo restores both original row captions")
  note("Selected stock rows preserved independent padding and inset edges",{owners})
}

async function selectedSizeLimits(){
  const initial=await lease.store()
  const label="Min Width",field="layout.minWidth"
  await inspect(logo,label)
  const input=()=>panel().getByLabel(label,{exact:true})
  assert.equal(await input().getAttribute("placeholder"),"Unset")
  async function setLimit(value){
    return act("Set "+label+" to "+value,async()=>{
      await input().fill(value)
      await input().press("Enter")
    })
  }
  await setLimit("0")
  assert.equal(await input().inputValue(),"0")
  const duplicated=await act("Duplicate an image with an explicit zero minimum",()=>row(logo).press("Control+d"))
  const copy=duplicated.history[duplicated.cursor-1].element
  await inspect(copy,label)
  assert.equal(await input().inputValue(),"0")
  await inspect(logo,label)
  await act("Reset the source minimum to Unset",()=>button(panel(),"Reset Min Width to Original").click())
  await row(copy).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill(label)
  assert.equal(await input().getAttribute("placeholder"),"Mixed")
  const set=await setLimit("12.125")
  for(const owner of [copy,logo])assert.equal(set.overrides[owner][field],12.13)
  const reset=await act("Restore each selected image limit",()=>button(panel(),"Reset Min Width to Each Baseline").click())
  for(const owner of [copy,logo])assert.equal(reset.overrides[owner]?.[field],undefined)
  assert.equal(await input().getAttribute("placeholder"),"Mixed")
  await act("Undo selected limit Reset",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,set.overrides)
  const bytes=await lease.journal()
  await editor.close()
  await connect()
  await panel().getByLabel("Search Properties").fill(label)
  assert.equal(await input().inputValue(),"12.13")
  assert.deepEqual(await lease.journal(),bytes)
  const redone=await act("Redo selected limit Reset",()=>button(page,"Redo").click())
  assert.deepEqual(redone.overrides,reset.overrides)
  const cursor=main+"/cursor",sprite=cursor+"/sprite",frame=main+"/backdrop/frame/left"
  await row(logo).click()
  await row(cursor).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Lock Aspect Ratio")
  const aspect=()=>panel().getByRole("switch",{name:"Lock Aspect Ratio",exact:true})
  const locked=await act("Lock the proportions of the source cursor and logo",()=>aspect().click())
  assert.equal(locked.runtimeRevision,redone.runtimeRevision)
  for(const owner of [cursor,logo])assert.equal(locked.editor[owner]["layout.aspectLock"],1)
  await act("Reset the cursor and logo aspect locks",()=>button(panel(),"Reset Lock Aspect Ratio to Original").click())
  await opened(main+"/backdrop")
  await opened(cursor)
  await row(frame).click()
  await row(sprite).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Rotation")
  const rotation=panel().getByLabel("Rotation",{exact:true})
  const rotated=await act("Rotate both painted parts",async()=>{
    await rotation.fill("21.125")
    await rotation.press("Enter")
  })
  for(const owner of [frame,sprite])assert.equal(rotated.overrides[owner]["transform.rotation"],21.13)
  await act("Reset both painted part rotations",()=>button(panel(),"Reset Rotation to Original").click())
  while((await lease.store()).cursor>initial.cursor)await act("Undo selected image limit fixture",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,initial.overrides)
  assert.deepEqual((await lease.store()).editor??{},initial.editor??{})
  note("Source Unset and copied zero minimum retained through Reset, Undo, Redo and reconnect",{owners:[logo,copy],field})
}

async function selectedVisibility(){
  const heading=main+"/heading",backdrop=main+"/backdrop",highlight=main+"/highlight"
  const owners=[heading,backdrop,highlight,highlight+"/shadow",options]
  const initial=await lease.store()
  await opened(highlight)
  await inspect(heading,"Runtime Visible")
  const stock=await designRaster(page)
  const toggle=label=>panel().getByRole("switch",{name:label,exact:true})
  await act("Hide the source heading at runtime",()=>toggle("Runtime Visible").click())
  await until(async()=>await designRaster(page)!==stock,"heading ink disappears in Design")
  await row(heading).click()
  for(const id of owners.slice(1))await row(id).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Runtime Visible")
  const mixed=panel().getByRole("checkbox",{name:"Runtime Visible",exact:true})
  assert.equal(await mixed.getAttribute("aria-checked"),"mixed")
  await booleanLayout(mixed,"runtime.visible",true)
  await act("Restore the mixed selection to visible",()=>mixed.click())
  await until(async()=>await designRaster(page)===stock,"same visible menu after mixed edit")
  const hidden=await act("Hide source groups, heading, highlight shadow and row",()=>toggle("Runtime Visible").click())
  for(const owner of owners)assert.equal(hidden.overrides[owner]["runtime.visible"],0)
  assert.deepEqual(hidden.editor??{},initial.editor??{})
  assert.equal(hidden.runtimeRevision,hidden.revision)
  await until(async()=>!(await readFocus()).includes(options),"hidden row leaves preview traversal")
  const hiddenPaint=await designRaster(page)
  assert.notEqual(hiddenPaint,stock)
  const reset=await act("Reset the selected runtime visibility",()=>button(panel(),"Reset Runtime Visible to Original").click())
  assert.deepEqual(reset.overrides,initial.overrides)
  await until(async()=>await designRaster(page)===stock,"source backdrop, shadow, row and heading restored")
  await act("Undo runtime visibility Reset",()=>button(page,"Undo").click())
  await editor.close()
  await connect()
  assert.deepEqual((await lease.store()).overrides,hidden.overrides)
  await until(async()=>await designRaster(page)===hiddenPaint,"reopened invisible selection")
  await act("Redo visibility Reset",()=>button(page,"Redo").click())
  await inspect(start,"Visibility")
  const fieldOrder=()=>panel().locator("[data-property-id]").evaluateAll(nodes=>nodes.map(node=>node.dataset.propertyId))
  const visibility=await fieldOrder(),conditionIndex=visibility.indexOf("runtime.condition")
  assert.ok(conditionIndex>=0 && ["runtime.visible","runtime.enabled","editor.visible","editor.lock"].every(field=>visibility.indexOf(field)>conditionIndex),
    "Condition precedes the visibility switches")
  await row(options).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Navigation")
  const navigation=await fieldOrder(),focusIndex=navigation.indexOf("focus.eligible")
  assert.ok(focusIndex>=0 && navigation.indexOf("focus.order")>focusIndex,"Focusable precedes Focus Order")
  note("Condition and focus dependencies determine the field order",{visibility,navigation})
  for(const [label,field] of [["Runtime Enabled","runtime.enabled"],["Focusable","focus.eligible"]]){
    await panel().getByLabel("Search Properties").fill(label)
    const value=await act("Disable selected "+label,()=>toggle(label).click())
    for(const owner of [start,options])assert.equal(value.overrides[owner][field],0)
    await until(async()=>{
      const order=await readFocus()
      return !order.includes(start) && !order.includes(options)
    },label+" removes both rows from traversal")
    await act("Reset selected "+label,()=>button(panel(),"Reset "+label+" to Original").click())
    assert.deepEqual((await lease.store()).overrides,initial.overrides)
  }
  while((await lease.store()).cursor>initial.cursor)await act("Undo selected visibility fixture",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,initial.overrides)
}

async function run(){
  await connect()
  if(focusedParent){
    const before=await lease.store()
    const container=Object.keys(before.overrides).find(id=>before.overrides[id]["core.instance"]?.preset==="container")
    assert.ok(before.hierarchy[main].children[container].includes(start))
    await opened(container)
    await inspect(start,"Parent")
    const after=await act("Reset the measured source row Parent to Original",()=>button(panel(),"Reset Parent to Original").click())
    assert.deepEqual(after.originals,before.originals)
    assert.ok(!after.hierarchy?.[main]?.children[container]?.includes(start))
    assert.ok((await parentField().innerText()).includes("Main Menu"))
    return
  }
  if(process.argv.includes("--selection-layout"))return selectedRowLayout()
  if(process.argv.includes("--selection-limits"))return selectedSizeLimits()
  if(process.argv.includes("--selection-visibility"))return selectedVisibility()
  if(focusedActions)return selectedActions()
  if(focusedNudge){
    const state=await lease.store()
    const container=Object.keys(state.overrides).find(id=>state.overrides[id]["core.instance"]?.preset==="container")
    assert.equal(state.overrides[container]["layout.x"],123.46)
    return nudgeSelected(container)
  }
  const traversal=await readFocus()
  await selectedRowLayout()
  await selectedSizeLimits()
  await selectedVisibility()
  const initial=await lease.store()
  const outer=await createContainer(main)
  const created=await lease.journal()
  await inspect(outer,"Layout")
  const clip=panel().getByRole("checkbox",{name:"Clip content",exact:true})
  await booleanLayout(clip,"layout.overflow")
  const clipBox=await clip.boundingBox(),paddingBox=await button(panel(),"Padding").boundingBox()
  assert.ok(clipBox.y>=paddingBox.y+paddingBox.height,"Clip content follows the Container padding controls")
  assert.deepEqual(await lease.journal(),created)
  await numeric(outer,"X","123.456")
  await numeric(outer,"Y",55)
  await numeric(outer,"Rotation",31)
  const inner=await createContainer(outer)
  await numeric(inner,"X",27)
  await numeric(inner,"Rotation",-15)
  await chooseZoom(page,75)
  const beforeBox=await stableBox(logo),beforeCapture=await captureRaster()
  const moved=await scopeParent(logo,inner)
  assert.deepEqual(moved.hierarchy[main].children[inner],[logo])
  assert.ok(Math.abs(moved.overrides[logo]["layout.x"]-moved.originals[logo]["layout.x"])>1)
  await opened(outer)
  await opened(inner)
  sameBox(await stableBox(logo),beforeBox)
  const afterCapture=await captureRaster()
  if(!afterCapture.equals(beforeCapture)){
    await fs.writeFile(path.join(path.dirname(output),"reparent-before.png"),beforeCapture)
    await fs.writeFile(path.join(path.dirname(output),"reparent-after.png"),afterCapture)
    const delta=rasterDelta(beforeCapture,afterCapture)
    assert.equal(delta.count,0,"Reparent changed rendered pixels: "+JSON.stringify(delta))
  }
  assert.deepEqual(await readFocus(),traversal)
  await page.mouse.click(beforeBox.x+beforeBox.width/2,beforeBox.y+beforeBox.height/2)
  assert.equal(await row(logo).getAttribute("aria-selected"),"true")
  note("The nested logo kept its raster, bounds, picking, dimensions and independent focus at 75 percent",{owner:logo,fields:["core.parent"]})
  await inspect(logo,"Visual Order")
  assert.equal(await button(panel(),"Reset Visual Order to Original").count(),0,"Only sibling already has its contextual order")
  await chooseZoom(page,100)
  const zoomed=await stableBox(logo)
  await act("Undo the whole reparent",()=>button(page,"Undo").click())
  sameBox(await stableBox(logo),zoomed)
  assert.deepEqual((await lease.store()).overrides[logo],initial.overrides[logo])
  await act("Redo the reparent",()=>button(page,"Redo").click())
  await opened(inner)
  sameBox(await stableBox(logo),zoomed)
  const local=(await lease.store()).overrides[logo]
  const containerBox=await stableBox(outer)
  // (82,14) in the outer box is above the inner's rotated top edge and clear of the logo.
  const grip=await canvas().evaluate(node=>{
    const radians=31*Math.PI/180,dx=82-160,dy=14-44
    const x=123.46+160+dx*Math.cos(radians)-dy*Math.sin(radians)
    const y=55+44+dx*Math.sin(radians)+dy*Math.cos(radians)
    const rect=node.getBoundingClientRect()
    return {x:rect.left+rect.width*(0.5+(x-320)*node.height/(480*node.width)),y:rect.top+rect.height*y/448}
  })
  const {x:px,y:py}=grip
  await act("Drag the outer Container with a nested descendant",async()=>{
    const probe=await canvas().evaluateHandle(node=>{
      const types=["pointerdown","pointermove","gotpointercapture","lostpointercapture","pointercancel","pointerup"]
      const events=[]
      const observe=event=>{
        const rect=node.getBoundingClientRect()
        events.push({type:event.type,target:event.target===node?"canvas":event.target?.tagName,
          pointer:event.pointerId,primary:event.isPrimary,button:event.button,buttons:event.buttons,
          captured:node.hasPointerCapture(event.pointerId),x:event.clientX,y:event.clientY,
          revision:node.dataset.designRevision,rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},
          selection:[...document.querySelectorAll('[data-instance-id][aria-selected="true"]')].map(item=>item.dataset.instanceId)})
      }
      for(const type of types)document.addEventListener(type,observe,true)
      return {events,stop(){for(const type of types)document.removeEventListener(type,observe,true)}}
    })
    try{
      await page.mouse.move(px,py)
      await page.mouse.down()
      assert.equal(await row(outer).getAttribute("aria-selected"),"true","Grab selected the outer Container")
      await page.mouse.move(px-18,py+12,{steps:6})
      await until(async()=>{
        const current=await bounds(outer)
        evidence.outerDrag={before:containerBox,current,grip}
        return current && Math.abs(current.x-containerBox.x+18)<0.25 && Math.abs(current.y-containerBox.y-12)<0.25
      },"continuous subtree motion")
      assert.deepEqual((await lease.store()).overrides[logo],local)
      await page.mouse.up()
    }finally{
      evidence.outerDragEvents=await probe.evaluate(record=>{record.stop();return record.events}).catch(()=>[])
      await probe.dispose()
    }
  })
  const shifted=await stableBox(logo)
  sameBox(shifted,{...zoomed,x:zoomed.x-18,y:zoomed.y+12},0.25)
  assert.deepEqual((await lease.store()).overrides[logo],local)
  await act("Undo parent motion",()=>button(page,"Undo").click())
  sameBox(await stableBox(logo),zoomed)
  // Moving a source row may convert its parent-local position while the
  // untouched next automatic row still follows the source table coordinates.
  const nextBox=await stableBox(options),firstBox=await stableBox(start)
  await row(start).click()
  await act("Drop the source row inside the nested Container",()=>row(start).dragTo(row(inner)))
  const nested=await lease.store()
  assert.ok(nested.hierarchy[main].children[inner].includes(start))
  sameBox(await stableBox(start),firstBox)
  sameBox(await stableBox(options),nextBox)
  assert.deepEqual(await readFocus(),traversal)
  await inspect(outer,"Parent")
  assert.ok(await parentField().isDisabled(),"descendant destinations unavailable")
  const denied=await lease.journal()
  await row(outer).dragTo(row(inner))
  assert.deepEqual(await lease.journal(),denied)
  await inspect(main+"/backdrop","Parent")
  assert.ok(await parentField().isDisabled(),"single original backdrop stays on its screen")
  note("The source backdrop stays on Main Menu when Containers exist",{owner:main+"/backdrop",fields:["core.parent"]})
  await editor.close()
  await connect()
  await opened(outer)
  await opened(inner)
  await inspect(start,"Parent")
  assert.ok((await parentField().innerText()).includes("Container"))
  sameBox(await stableBox(start),firstBox)
  await inspect(start,"Parent")
  await act("Reset the source row Parent to Original",()=>button(panel(),"Reset Parent to Original").click())
  sameBox(await stableBox(start),firstBox)
  const final=await lease.store()
  assert.deepEqual(final.hierarchy[main].children[inner],[logo])
  assert.deepEqual(final.originals,initial.originals)
  assert.deepEqual(await readFocus(),traversal)
  note("Reopen and scoped Parent Reset preserved the other child, game identities and navigation",{owner:start,fields:["core.parent"]})
  const childBefore=await stableBox(logo),rowBefore=await stableBox(start)
  await stableBox(outer)
  await row(start).click({modifiers:["Control"]})
  assert.equal(await row(outer).getAttribute("aria-selected"),"true")
  assert.equal(await row(start).getAttribute("aria-selected"),"true")
  const selectedBefore=await bounds(outer)
  const grab=grip
  async function dragSelected(){
    await page.mouse.move(grab.x,grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x+17,grab.y-9,{steps:5})
    await until(async()=>Math.abs((await bounds(outer)).x-selectedBefore.x-17)<0.25,"selected roots move during drag")
  }
  const beforeMotion=await lease.store()
  await dragSelected()
  await page.keyboard.press("Escape")
  await page.mouse.up()
  assert.deepEqual(await lease.store(),beforeMotion)
  await act("Move a Container and a separate source row in one gesture",async()=>{
    await dragSelected()
    await page.mouse.up()
  })
  sameBox(await stableBox(logo),{...childBefore,x:childBefore.x+17,y:childBefore.y-9},0.25)
  sameBox(await stableBox(start),{...rowBefore,x:rowBefore.x+17,y:rowBefore.y-9},0.25)
  await act("Undo the complete selection move",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,beforeMotion.overrides)
  sameBox(await stableBox(logo),childBefore)
  sameBox(await stableBox(start),rowBefore)
  await nudgeSelected(outer)
  await scopeParent(start,inner)
  const originalTree=await lease.store()
  await row(outer).click()
  const duplicated=await act("Duplicate a rotated Container with a nested Container, source logo and source menu row",
    ()=>row(outer).press("Control+d"))
  const event=duplicated.history[duplicated.cursor-1],copy=event.element
  const children=duplicated.hierarchy[main].children
  const [copyInner]=children[copy]
  const [copyLogo,copyStart]=children[copyInner]
  assert.equal(duplicated.overrides[copyLogo]["core.instance"].source,logo)
  assert.equal(duplicated.overrides[copyStart]["core.instance"].source,start)
  assert.equal(duplicated.overrides[copyStart]["behavior.target"],"MENUPAGE_NEW_GAME")
  assert.equal(duplicated.overrides[copyStart]["core.instance"].creation["input.hitBounds"],0)
  assert.deepEqual(children[inner],originalTree.hierarchy[main].children[inner])
  await opened(copy)
  await opened(copyInner)
  const copyBox=await stableBox(copyLogo)
  const beforeReconnect=await selectionFrame(copyLogo)
  const originalBox=await stableBox(logo)
  sameBox(copyBox,{...originalBox,x:copyBox.x,y:copyBox.y})
  assert.ok(Math.abs(copyBox.x-originalBox.x)>1 && Math.abs(copyBox.y-originalBox.y)>1)
  await act("Ctrl+Z restores the original hierarchy and overrides",()=>canvas().press("Control+z"))
  const undone=await lease.store()
  assert.deepEqual(undone.overrides,originalTree.overrides)
  assert.deepEqual(undone.hierarchy,originalTree.hierarchy)
  const redone=await act("Ctrl+Y restores all duplicate identities together",()=>canvas().press("Control+y"))
  await editor.close()
  await connect()
  await opened(copy)
  await opened(copyInner)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(redone.revision),"paint the restored duplicate revision")
  await stableBox(copyLogo)
  const afterReconnect=await selectionFrame(copyLogo)
  evidence.duplicateReconnect={owner:copyLogo,before:beforeReconnect,after:afterReconnect}
  assert.deepEqual((await lease.store()).hierarchy,duplicated.hierarchy)
  assert.deepEqual(afterReconnect.raster,beforeReconnect.raster)
  sameBox(afterReconnect.projected,beforeReconnect.projected)
  await inspect(copyStart,"Hit Area")
  assert.ok((await panel().getByRole("combobox",{name:"Hit Area",exact:true}).innerText()).includes("Source"))
  assert.deepEqual((await lease.store()).overrides,duplicated.overrides)
  note("The copied source row retained its hit policy and navigation target after reconnect")
  const search=page.getByLabel("Search Elements")
  const beforeRange=await lease.journal()
  await search.fill("Container")
  await row(outer).click()
  await row(copy).click({modifiers:["Shift"]})
  await search.fill("")
  await opened(outer)
  await opened(inner)
  assert.equal(await row(outer).getAttribute("aria-selected"),"true")
  assert.equal(await row(copy).getAttribute("aria-selected"),"true")
  assert.equal(await row(logo).getAttribute("aria-selected"),"false")
  assert.equal(await row(start).getAttribute("aria-selected"),"false")
  assert.deepEqual(await lease.journal(),beforeRange)
  note("Filtered range selection kept matched Containers and excluded hidden rows")
  let deepest=copyInner
  for(let depth=0;depth<8;depth++)deepest=await createContainer(deepest)
  const geometry=await row(deepest).evaluate(node=>{
    const line=node.querySelector(".element-row"),name=node.querySelector(".element-name")
    const viewport=node.closest('[data-slot="scroll-area-viewport"]')
    return {level:Number(node.getAttribute("aria-level")),path:node.getAttribute("title"),
      label:node.getAttribute("aria-label"),description:node.getAttribute("aria-description"),
      nameWidth:name.getBoundingClientRect().width,step:parseFloat(getComputedStyle(node).getPropertyValue("--tree-indent")),
      indent:parseFloat(getComputedStyle(line).paddingInlineStart),width:viewport.clientWidth,scrollWidth:viewport.scrollWidth}
  })
  assert.ok(geometry.level>=11)
  assert.equal(geometry.level,geometry.path.split(" / ").length)
  assert.ok(geometry.description.includes(geometry.path))
  assert.ok(geometry.indent<(geometry.level-1)*geometry.step)
  assert.ok(geometry.nameWidth>=42 && geometry.scrollWidth<=geometry.width+1,JSON.stringify(geometry))
  note("Deep Container preserved the accessible path, name space and logical level within the viewport",geometry)
  await selectedActions()

}
try{
  await run()
  evidence.outcome="Passed"
}catch(error){
  evidence.error=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(String)
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
