import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],profile=path.join(path.dirname(output),"containers-profile")
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const focusedNudge=process.argv.includes("--selection-nudge")
const focusedActions=process.argv.includes("--selection-actions")
const lease=privateAuthoringLease(output,focusedNudge || focusedActions?"selection-nudge":"main-menu-containers"),editor=stoppedEditor(evidence)
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",start=main+"/entry/0",options=main+"/entry/1"
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const bounds=id=>page.locator('.design-selection[data-owner="'+id+'"]').boundingBox()
const parentField=()=>panel().getByRole("combobox",{name:"Parent",exact:true})
const note=(action,details={})=>evidence.checks.push({action,...details})
const readFocus=async()=>JSON.parse(await canvas().getAttribute("data-focus-order"))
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
async function createGroup(parent){
  await row(parent).click()
  const after=await act("Create a Group in "+parent,async()=>{
    await button(page,"Add Element").click()
    await button(page.getByRole("dialog"),"Group").click()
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
async function nudgeSelected(outer){
  await row(outer).click()
  await row(start).click({modifiers:["Control"]})
  await panel().getByLabel("Search Properties").fill("Location")
  const x=panel().getByLabel("X",{exact:true}),y=panel().getByLabel("Y",{exact:true})
  const placement=panel().getByRole("combobox",{name:"Placement",exact:true})
  note("Inspect Group and Start Game together",{selected:await Promise.all([outer,start].map(id=>row(id).getAttribute("aria-selected"))),
    x:await x.inputValue(),y:await y.inputValue(),placement:await placement.innerText()})
  assert.equal(await x.getAttribute("placeholder"),"Mixed")
  const initial=await lease.store()
  const beforeBox=await bounds(outer)
  await x.fill("149.235")
  await until(async()=>Math.abs((await bounds(outer)).x-beforeBox.x)>1,"multi-selection Location preview")
  assert.deepEqual(await lease.store(),initial)
  const set=await act("Set X for the Group and Start Game",()=>x.press("Enter"))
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
  await act("Choose Automatic Y for two source menu rows",async()=>{
    await choose.click()
    await page.getByRole("option",{name:"Automatic Y",exact:true}).click()
  })
  const editableX=panel().getByLabel("X",{exact:true}),derivedY=panel().getByLabel("Y",{exact:true})
  assert.ok(await editableX.isEditable())
  assert.ok(await derivedY.isDisabled())
  assert.equal(await derivedY.getAttribute("placeholder"),"Mixed")
  const onlyX=await act("Change only X with two calculated Y coordinates",async()=>{
    await editableX.fill("40.355")
    await editableX.press("Enter")
  })
  for(const id of [options,quit]){
    assert.equal(onlyX.overrides[id]["layout.x"],40.36)
    assert.equal(onlyX.overrides[id]["layout.y"],sourceRows.overrides[id]?.["layout.y"])
  }
  await act("Undo both X changes",()=>button(page,"Undo").click())
  await act("Undo both Automatic Y changes",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).overrides,sourceRows.overrides)
  await opened(outer)
  const innerGroups=(sourceRows.hierarchy?.[main]?.children?.[outer]??[]).filter(id=>sourceRows.overrides[id]?.["core.instance"]?.preset==="group")
  for(const id of innerGroups)await opened(id)
  await inspect(outer,"Flip Horizontally")
  const originalTransforms=await lease.store()
  await act("Flip the Group horizontally",()=>panel().getByRole("switch",{name:"Flip Horizontally"}).click())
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
  await act("Undo initial Group flip",()=>button(page,"Undo").click())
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
  const locked=await act("Lock the selected heading and Group",()=>editorLock.click())
  const hidden=await act("Hide the locked selection in Design",()=>eye.click())
  for(const id of [heading,outer]){
    assert.equal(hidden.editor[id]["editor.visible"],0)
    assert.equal(hidden.editor[id]["editor.lock"],true)
    assert.equal(await row(id).getAttribute("aria-selected"),"true")
  }
  assert.deepEqual(hidden.overrides,beforeFlags.overrides)
  assert.equal(hidden.runtimeRevision,beforeFlags.runtimeRevision)
  await until(async()=>await designRaster(page)!==beforePaint,"hidden heading and Group descendants")
  await act("Undo the selected eye change",()=>button(page,"Undo").click())
  assert.deepEqual((await lease.store()).editor,locked.editor)
  await until(async()=>await designRaster(page)===beforePaint,"restored heading and Group descendants")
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
  assert.equal(await action().count(),0)
  assert.equal(await target().count(),0)
  assert.equal(await actions().locator('[data-property-id="behavior.target"] dd').innerText(),"Mixed")
  note("Source and authored selection retained mixed read-only bindings",{copies})
}

async function run(){
  await connect()
  if(focusedActions)return selectedActions()
  if(focusedNudge){
    const state=await lease.store()
    const group=Object.keys(state.overrides).find(id=>state.overrides[id]["core.instance"]?.preset==="group")
    assert.equal(state.overrides[group]["layout.x"],123.46)
    return nudgeSelected(group)
  }
  const initial=await lease.store(),traversal=await readFocus()
  const outer=await createGroup(main)
  await numeric(outer,"X","123.456")
  await numeric(outer,"Y",55)
  await numeric(outer,"Rotation",31)
  const inner=await createGroup(outer)
  await numeric(inner,"X",27)
  await numeric(inner,"Rotation",-15)
  await chooseZoom(page,75)
  const beforeBox=await stableBox(logo),beforeRaster=await designRaster(page)
  const moved=await scopeParent(logo,inner)
  assert.deepEqual(moved.hierarchy[main].children[inner],[logo])
  assert.ok(Math.abs(moved.overrides[logo]["layout.x"]-moved.originals[logo]["layout.x"])>1)
  await opened(outer)
  await opened(inner)
  sameBox(await stableBox(logo),beforeBox)
  assert.equal(await designRaster(page),beforeRaster)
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
  const groupBox=await stableBox(outer)
  sameBox(groupBox,zoomed)
  const px=groupBox.x+groupBox.width/2,py=groupBox.y+groupBox.height/2
  await act("Drag the outer Group with a nested descendant",async()=>{
    await page.mouse.move(px,py)
    await page.mouse.down()
    await page.mouse.move(px-18,py+12,{steps:6})
    await until(async()=>Math.abs((await bounds(outer)).x-groupBox.x+18)<0.25,"continuous subtree motion")
    assert.deepEqual((await lease.store()).overrides[logo],local)
    await page.mouse.up()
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
  await act("Drop the source row inside the nested Group",()=>row(start).dragTo(row(inner)))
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
  note("The source backdrop stays on Main Menu when Groups exist",{owner:main+"/backdrop",fields:["core.parent"]})
  await editor.close()
  await connect()
  await opened(outer)
  await opened(inner)
  await inspect(start,"Parent")
  assert.ok((await parentField().innerText()).includes("Group"))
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
  const parentBefore=await stableBox(outer)
  await row(start).click({modifiers:["Control"]})
  assert.equal(await row(outer).getAttribute("aria-selected"),"true")
  assert.equal(await row(start).getAttribute("aria-selected"),"true")
  const selectedBefore=await bounds(outer)
  const grab={x:parentBefore.x+parentBefore.width/2,y:parentBefore.y+parentBefore.height/2}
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
  await act("Move a Group and a separate source row in one gesture",async()=>{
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
  const duplicated=await act("Duplicate a rotated Group with a nested Group, source logo and source menu row",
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
  const copyBox=await stableBox(copyLogo),originalBox=await stableBox(logo)
  sameBox(copyBox,{...originalBox,x:copyBox.x,y:copyBox.y})
  assert.ok(Math.abs(copyBox.x-originalBox.x)>1 && Math.abs(copyBox.y-originalBox.y)>1)
  await act("Ctrl+Z restores the original hierarchy and overrides",()=>canvas().press("Control+z"))
  const undone=await lease.store()
  assert.deepEqual(undone.overrides,originalTree.overrides)
  assert.deepEqual(undone.hierarchy,originalTree.hierarchy)
  await act("Ctrl+Y restores all duplicate identities together",()=>canvas().press("Control+y"))
  await editor.close()
  await connect()
  await opened(copy)
  await opened(copyInner)
  sameBox(await stableBox(copyLogo),copyBox)
  await inspect(copyStart,"Hit Area")
  assert.ok((await panel().getByRole("combobox",{name:"Hit Area",exact:true}).innerText()).includes("Source"))
  assert.deepEqual((await lease.store()).overrides,duplicated.overrides)
  note("The copied source row retained its hit policy and navigation target after reconnect")
  const search=page.getByLabel("Search Elements")
  const beforeRange=await lease.journal()
  await search.fill("Group")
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
  note("Filtered range selection kept matched Groups and excluded hidden rows")
  let deepest=copyInner
  for(let depth=0;depth<8;depth++)deepest=await createGroup(deepest)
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
  note("Deep Group preserved the accessible path, name space and logical level within the viewport",geometry)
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
