import assert from "node:assert/strict"
import {button,designRaster,until} from "./stopped-editor.mjs"
import {assertBox,assertSharedConstraintReferences,constraintJourney,horizontal,label,main,response,vertical} from "./constraint-journey.mjs"

const journey=constraintJourney(process.argv[2],"caption-constraints-profile")
const {evidence,editor,lease,tree,field,search,select,open,size,bounds,controlText,diagramValue,visual,commit,choose,list,resetAll,insert,observe}=journey
const heading=main+"/heading",rows=[0,1,2].map(index=>main+"/entry/"+index)
const axes=[horizontal,vertical],raster=()=>designRaster(journey.page)
const facets=["control","effective-value","setter","single-commit","design","sibling-preserved","cancel","scoped-reset","undo-redo","reopen"]
const stockSize=()=>size(800,600)

async function sourceCaption(owner,id){
  await stockSize();await select(owner)
  const initial=await lease.store(),base=await bounds(owner),pixels=await raster()
  assert.equal(await controlText(id),id===horizontal?"Left":"Top")
  await list(id)
  assert.deepEqual((await lease.store()).overrides,initial.overrides)
  for(const mode of [1,2,3,4]){
    const state=await choose(id,mode,"set",mode===1)
    assert.equal(state.overrides[owner][id],mode)
    assert.deepEqual(Object.fromEntries(Object.entries(state.overrides).filter(([key])=>key!==owner)),
      Object.fromEntries(Object.entries(initial.overrides).filter(([key])=>key!==owner)))
    assertBox(await bounds(owner),base,"The current caption box stays in place")
  }
  await size(1280,720)
  const coordinate=id===horizontal?"x":"y",extent=id===horizontal?"width":"height"
  const expected=response(base,id,4,id===horizontal?800:600,id===horizontal?1280:720)
  const actual=await bounds(owner)
  evidence.checks.push({id:"responsive-caption-box",owner,field:id,base,expected,actual})
  assertBox(actual,{[coordinate]:expected[coordinate],[extent]:expected[extent]},"Scale caption position and bounds in the preview")
  const saved=await lease.journal(),shifted=await raster()
  await editor.close();await open();await size(1280,720);await select(owner)
  assert.deepEqual(await lease.journal(),saved)
  await until(async()=>await raster()===shifted,"Reopen the saved responsive caption")
  await stockSize();await resetAll()
  await until(async()=>await raster()===pixels,"Reset preserves the current caption appearance")
  await commit("Undo the caption constraint reset","reset-constraints",()=>button(journey.page,"Undo").click(),-1)
  assert.equal(await controlText(id),"Scale")
  await commit("Redo the caption constraint reset","reset-constraints",()=>button(journey.page,"Redo").click())
  assert.equal(await controlText(id),id===horizontal?"Left":"Top")
  observe(owner,id,"instance",facets)
}

async function multipleCaptions(){
  await size(1280,720);await select(rows[0]);await choose(horizontal,1)
  await tree(rows[1]).click({modifiers:["Control"]});await search(label(horizontal))
  assert.equal(await controlText(horizontal),"Mixed")
  assert.equal(await diagramValue(horizontal),"mixed")
  const state=await choose(horizontal,2)
  for(const owner of rows.slice(0,2))assert.equal(state.overrides[owner][horizontal],2)
  await resetAll()
}

async function nestedCaption(){
  const page=journey.page
  await stockSize()
  const parent=await insert(main,"Container"),child=await insert(parent,"Button")
  await select(child)
  assert.equal(await controlText(horizontal),"Left")
  assert.equal(await controlText(vertical),"Top")
  await choose(horizontal,2);await choose(vertical,1)
  const before=await bounds(child)
  async function resize(axis,extent){
    await select(parent,axis)
    const input=field("layout."+axis.toLowerCase()).getByLabel(axis,{exact:true})
    await input.fill(String(extent))
    await commit(`Set parent ${axis}`,"set",()=>input.press("Enter"))
  }
  await resize("Width",400);await resize("Height",128)
  await select(child)
  const after=await bounds(child)
  assertBox(after,{...before,x:before.x+80,y:before.y+20},"Use the immediate parent size")
  await select(parent,"Flow")
  await commit("Arrange the caption in a column","set",()=>button(field("layout.flow"),"Column").click())
  await select(child)
  assert.equal(await field(horizontal).count(),0)
  assert.equal(await field(vertical).count(),0)
  await search("Ignore Auto Layout")
  const toggle=page.getByRole("switch",{name:"Ignore Auto Layout",exact:true})
  await commit("Ignore Auto Layout for the caption","set",()=>toggle.press("Space"))
  await search("Constraints")
  assert.ok(await visual(horizontal,2).isEnabled())
  assert.equal(await controlText(horizontal),"Right")
  assert.equal(await controlText(vertical),"Center")
  assertBox(await bounds(child),after,"Restore the saved freely positioned geometry")
  evidence.checks.push({id:"constraint-flow-applicability",parent,child,before,after})
}

async function sharedCaptions(){
  const page=journey.page
  await stockSize();await select(rows[0],"")
  await tree(rows[0]).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  const name="Responsive Menu Text"
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture the source caption","shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  await button(page,"Return to Properties").click()
  await select(rows[2],"")
  await commit("Clear the third row’s local capture before linking","reset",()=>button(page,"Reset to Original").click())
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link the third row","shared-apply",()=>button(page,"Apply Shared Design").click())
  await button(page,"Edit Shared").click();await search("Constraints")
  for(const id of axes){
    const beforeOpen=await lease.journal()
    await list(id)
    assert.deepEqual(await lease.journal(),beforeOpen)
    for(const mode of [1,2,3,4,0]){
      const after=await choose(id,mode,"shared-set",mode===0)
      assert.equal(after.sharedDesigns[design].fields[id],mode)
      assert.equal(after.overrides[rows[2]]["core.shared"],design)
      assert.equal(after.overrides[rows[2]][id],undefined)
    }
  }
  await choose(horizontal,2,"shared-set");await choose(vertical,2,"shared-set")
  await size(1280,720)
  const owner=rows[2],moved=await bounds(owner),beforeScale=await lease.store()
  const changeMode=await choose(horizontal,4,"shared-set")
  assertBox(await bounds(owner),moved,"Changing a shared axis preserves the current linked caption")
  assertSharedConstraintReferences(beforeScale,changeMode,[owner],{[horizontal]:1280})
  const verticalScale=await choose(vertical,4,"shared-set")
  assertSharedConstraintReferences(changeMode,verticalScale,[owner],{[vertical]:720})
  await size(1920,1080)
  const resized=await bounds(owner)
  assertBox(resized,response(response(moved,horizontal,4,1280,1920),vertical,4,720,1080),"The shared change responds proportionally to resizing")
  const resetBoth=await resetAll()
  assertSharedConstraintReferences(verticalScale,resetBoth,[owner],{[horizontal]:1920,[vertical]:1080})
  for(const id of axes){
    assert.equal(resetBoth.sharedDesigns[design].fields[id]??0,0)
    assert.equal(resetBoth.overrides[owner][id],undefined)
    assert.equal(await controlText(id),label(id).startsWith("Horizontal")?"Left":"Top")
  }
  assertBox(await bounds(owner),resized,"Reset preserves the current linked caption")
  const undone=await commit("Undo the shared constraint reset","reset-constraints",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(undone.overrides,verticalScale.overrides)
  assert.deepEqual(undone.sharedDesigns,verticalScale.sharedDesigns)
  assert.equal(await controlText(horizontal),"Scale")
  assertBox(await bounds(owner),resized,"Undo restores shared modes and their references together")
  const redone=await commit("Redo the shared constraint reset","reset-constraints",()=>button(page,"Redo").click())
  assert.deepEqual(redone.overrides,resetBoth.overrides)
  assert.deepEqual(redone.sharedDesigns,resetBoth.sharedDesigns)
  assertBox(await bounds(owner),resized,"Redo restores shared defaults and their references together")
  evidence.checks.push({id:"shared-responsive-pose",owner,moved,resized})
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  const saved=await lease.journal(),restoredRaster=await raster()
  await editor.close();await open();await size(1920,1080);await select(owner)
  assert.deepEqual(await lease.journal(),saved)
  assertBox(await bounds(owner),resized,"Reopen preserves the shared constraint reference")
  await until(async()=>await raster()===restoredRaster,"Reopen preserves the shared reset raster")
  for(const id of axes)observe(owner,id,"shared-definition",facets)
}

await journey.run(async()=>{
  for(const owner of [heading,...rows])for(const id of axes)await sourceCaption(owner,id)
  await multipleCaptions()
  await nestedCaption()
  await sharedCaptions()
})
