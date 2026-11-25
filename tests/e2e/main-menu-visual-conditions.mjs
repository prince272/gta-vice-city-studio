import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"visual-conditions-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence), lease=privateAuthoringLease(output,"main-menu-interaction")
const main="MENUPAGE_START_MENU", key="runtime.condition", settled="menu.settled"
const visualParts=["highlight","highlight/shadow","cursor/sprite","cursor/shadow","backdrop","backdrop/image",
  ...["left","top","bottom","right"].map(side=>"backdrop/frame/"+side),"image/vc_logo","heading"]
const sources=visualParts.map(part=>main+"/"+part), start=main+"/entry/0"
const options=["Source","Menu Settled"]
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=query=>panel().getByLabel("Search Properties").fill(query)
const choice=()=>panel().getByRole("combobox",{name:"Condition",exact:true})
const value=(state,id)=>state.overrides[id]?.[key]
const effective=(state,id)=>Object.hasOwn(state.overrides[id]??{},key)?value(state,id):
  state.overrides[id]?.["core.instance"]?.creation?.[key]
const observe=(owner,verified,exercised=[],listed=[])=>evidence.checks.push({
  id:"property-observations",owner,field:key,state:"normal",scope:"instance",verified,options:exercised,listedOptions:listed})
const paint=()=>designRaster(page)
const same=(expected,why)=>until(async()=>await paint()===expected,why)

async function openGroup(id){
  if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
}
async function connect(){
  page=await editor.launch(profile)
  await lease.connect(page)
  for(const id of [main,...["backdrop","highlight","cursor"].map(part=>main+"/"+part)])await openGroup(id)
}
async function inspect(ids,query="Condition"){
  const owners=Array.isArray(ids)?ids:[ids]
  await tree(owners[0]).click()
  for(const owner of owners.slice(1))await tree(owner).click({modifiers:["Control"]})
  await until(async()=>await tree(owners.at(-1)).getAttribute("aria-selected")==="true","select "+owners.at(-1))
  await search(query)
}
async function choose(label){
  await choice().click()
  await page.getByRole("option",{name:label,exact:true}).click()
}
async function view(menus,label){
  await button(page,"View Options").click()
  for(const menu of menus)await page.getByRole("menuitem",{name:menu,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:label,exact:true}).click()
  await until(async()=>await button(page,"View Options").getAttribute("aria-expanded")==="false","sample "+label)
}
async function phase(alpha){
  await view(["Backdrop Transition","Fixed Phase"],alpha===255?"Target (100%)":"Midpoint")
  await until(async()=>await canvas().getAttribute("data-backdrop-alpha")===String(alpha),"drawn phase "+alpha)
}
async function transact(label,command,operation,direction=1){
  evidence.step=label
  const before=await lease.store()
  await operation()
  const after=await until(async()=>{
    const current=await lease.store()
    assert.ok(current.revision<=before.revision+1,label+" must commit once")
    return current.revision===before.revision+1 && current
  },label)
  assert.equal(after.cursor,before.cursor+direction)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.command,command)
  assert.deepEqual(after.originals,before.originals)
  assert.deepEqual(after.sharedDesigns,before.sharedDesigns)
  assert.deepEqual(after.project,before.project)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"paint "+label)
  evidence.checks.push({action:label,command,revision:after.revision,owner:event.element})
  return after
}
const undo=command=>transact("Undo "+command,command,()=>button(page,"Undo").click(),-1)
const redo=command=>transact("Redo "+command,command,()=>button(page,"Redo").click())
const reset=scope=>transact("Reset condition to "+scope,"reset",()=>button(panel(),"Reset Condition to "+scope).click())
const restrict=label=>transact(label,"set",()=>choose("Menu Settled"))
function peers(before,after,owners){
  for(const id of new Set([...Object.keys(before.overrides),...Object.keys(after.overrides)])){
    if(!owners.includes(id))assert.deepEqual(after.overrides[id],before.overrides[id],"preserve "+id)
  }
}
async function conditionJourney(id,scope="Original"){
  await inspect(id)
  assert.equal((await choice().innerText()).trim(),"Source")
  const clean=await lease.store()
  await choice().click()
  assert.deepEqual(await page.getByRole("option").allTextContents(),options)
  await page.keyboard.press("Escape")
  assert.deepEqual(await lease.store(),clean)
  const middle=await paint()
  await phase(255)
  const target=await paint()
  const changed=await restrict("Restrict "+id)
  assert.equal(value(changed,id),settled)
  peers(clean,changed,[id])
  await same(target,"preserve the settled source paint of "+id)
  await phase(128)
  const hidden=await until(async()=>{const image=await paint();return image!==middle&&image},"condition changes midpoint paint of "+id)
  const bytes=await lease.journal()
  await phase(255)
  await same(target,"restore the visible source at the target phase for "+id)
  await phase(128)
  await same(hidden,"repeat the conditioned phase of "+id)
  assert.deepEqual(await lease.journal(),bytes)
  const source=await transact("Choose Source on "+id,"set",()=>choose("Source"))
  assert.equal(value(source,id),undefined)
  await same(middle,"explicit Source reveals "+id)
  await undo("set")
  await same(hidden,"Undo Source on "+id)
  const restored=await reset(scope)
  assert.deepEqual(restored.overrides,clean.overrides)
  await same(middle,"Reset reveals "+id)
  await undo("reset");await same(hidden,"Undo Reset on "+id)
  await redo("reset");await same(middle,"Redo Reset on "+id)
  evidence.checks.push({action:"Matched source and conditioned phase pixels",owner:id,middle,hidden,target})
  observe(id,["control","setter","single-commit","effective-value","design","cancel","sibling-preserved","scoped-reset","undo-redo"],options,options)
}

async function run(){
  await connect()
  await inspect(main,"Condition")
  assert.equal(await choice().count(),0)
  await inspect(main+"/highlight/shadow","Shadow Visible")
  await transact("Enable the authored highlight shadow","set",()=>panel().getByRole("switch",{name:"Shadow Visible"}).click())
  await view(["Game Cursor"],"Fixed Pointer")
  await phase(128)
  await inspect(main+"/highlight","Highlight Fade")
  const guarded=await paint()
  await transact("Expose the highlight during a transition","set",async()=>{
    await panel().getByRole("combobox",{name:"Highlight Fade",exact:true}).click()
    await page.getByRole("option",{name:"Follow Menu Fade",exact:true}).click()
  })
  assert.notEqual(await paint(),guarded,"Source hides the highlight until the transition settles")
  for(const id of sources)await conditionJourney(id)

  // One persisted selection covers protected parts and their parents, with both
  // fixed samples applied again through the same controls after restarting Studio.
  const original=await lease.store(),middle=await paint()
  await inspect(sources)
  const selected=await restrict("Restrict all selected visual owners in one revision")
  assert.deepEqual([...selected.history.at(-1).owners].sort(),[...sources].sort())
  for(const id of sources)assert.equal(value(selected,id),settled)
  peers(original,selected,sources)
  const hidden=await paint()
  assert.notEqual(hidden,middle)
  const bytes=await lease.journal()
  await editor.close();await connect()
  await view(["Game Cursor"],"Fixed Pointer")
  await phase(128)
  assert.deepEqual(await lease.journal(),bytes)
  await same(hidden,"reopened visual predicates paint at the same fixed samples")
  for(const id of sources){
    await inspect(id)
    assert.equal((await choice().innerText()).trim(),"Menu Settled")
    observe(id,["reopen"])
  }
  await inspect(sources)
  const resetAll=await reset("Original")
  assert.deepEqual(resetAll.overrides,original.overrides)
  await same(middle,"one selection Reset restores the visible parts")

  await inspect(main,"")
  const insertion=await transact("Insert a Container for an actionable child","insert",async()=>{
    await button(page,"Add Element").click()
    await button(page.getByRole("dialog"),"Container").click()
  })
  const container=insertion.history.at(-1).element
  await inspect(start,"Parent")
  await transact("Move Start Game into the Container","hierarchy",async()=>{
    await panel().getByRole("combobox",{name:"Parent",exact:true}).click()
    await page.getByRole("option").and(page.locator('[title="'+container+'"]')).click()
  })
  await openGroup(container)
  const rows=async name=>JSON.parse(await canvas().getAttribute(name))
  await inspect(container)
  const baseline=await paint()
  await restrict("Restrict the parent of Start Game")
  assert.ok(!(await rows("data-visible-rows")).includes(start))
  assert.ok(!(await rows("data-focus-order")).includes(start))
  assert.notEqual(await paint(),baseline)
  await phase(255)
  assert.ok((await rows("data-visible-rows")).includes(start))
  assert.ok((await rows("data-focus-order")).includes(start))
  await phase(128)
  await reset("Creation Defaults")
  await same(baseline,"restoring the parent reveals its child")
  await inspect(start)
  await restrict("Guard Start Game itself")
  assert.ok((await rows("data-visible-rows")).includes(start))
  assert.ok(!(await rows("data-focus-order")).includes(start))
  await reset("Original")

  const heading=main+"/heading"
  await inspect(heading)
  await restrict("Give the source heading a captured creation predicate")
  const duplicated=await transact("Duplicate the guarded heading","duplicate",()=>tree(heading).press("Control+d"))
  const copy=duplicated.history.at(-1).element
  assert.equal(duplicated.overrides[copy]["core.instance"].creation[key],settled)
  await inspect(copy)
  await transact("Use the source predicate on the copy","set",()=>choose("Source"))
  assert.equal(value(await lease.store(),copy),null)
  await inspect([heading,copy])
  assert.match(await choice().innerText(),/Mixed/)
  const mixed=await restrict("Set a mixed source and duplicate selection")
  assert.equal(effective(mixed,copy),settled)
  await reset("Each Baseline")
  const restored=await lease.store()
  assert.equal(effective(restored,heading),undefined)
  assert.equal(effective(restored,copy),settled)
  await inspect(heading)
  await restrict("Mark only the heading condition for element Reset")
  await search("")
  const whole=await transact("Restore the selected heading to Original","reset",()=>button(panel(),"Reset to Original").click())
  assert.equal(value(whole,heading),undefined)
  assert.equal(effective(whole,copy),settled)
  await inspect(main,"")
  const unbound=await transact("Create an unbound Button","insert",async()=>{
    await button(page,"Add Element").click()
    await button(page.getByRole("dialog"),"Menu Text Button").click()
  })
  const id=unbound.history.at(-1).element
  await inspect(id)
  assert.ok(await choice().isDisabled())
  await inspect([id,copy])
  assert.ok(await choice().isDisabled())
  evidence.checks.push({action:"Preserved Button restrictions and per-owner creation defaults",container,copy,unbound:id})
}

async function authoredVisuals(){
  await connect()
  const owners=[]
  for(const label of ["Text","Image"]){
    await inspect(main,"")
    const addition=await transact("Create a decorative "+label,"insert",async()=>{
      await button(page,"Add Element").click()
      await button(page.getByRole("dialog",{name:"Add Element"}),label).click()
    })
    const id=addition.history.at(-1).element
    owners.push(id)
    if(label==="Image"){
      await inspect(id,"Image")
      const asset=await transact("Paint the fresh Image using the installed logo","set",async()=>{
        await panel().getByRole("combobox",{name:"Image",exact:true}).fill("Vice City Logo")
        await page.getByRole("option",{name:"Vice City Logo",exact:true}).click()
      })
      assert.equal(asset.overrides[id]["image.source"],"FRONTEN1/vc_logo")
    }
  }
  await phase(128)
  for(const owner of owners)await conditionJourney(owner,"Creation Defaults")
  const copies=[]
  for(const owner of owners){
    await inspect(owner)
    await restrict("Capture the condition on "+owner)
    const hidden=await paint()
    const created=await transact("Duplicate the guarded visual","duplicate",()=>tree(owner).press("Control+d"))
    const copy=created.history.at(-1).element
    copies.push(copy)
    assert.equal(effective(created,copy),settled)
    await same(hidden,"a guarded copy remains hidden at midpoint")
    await inspect(copy)
    const clear=await transact("Use Source on the new copy","set",()=>choose("Source"))
    assert.equal(value(clear,copy),null)
    assert.equal(value(clear,owner),settled)
    assert.notEqual(await paint(),hidden)
    await reset("Creation Defaults")
    await same(hidden,"Reset restores the copy's captured predicate")
    await undo("reset")
  }
  const bytes=await lease.journal(), visibleCopies=await paint()
  await editor.close();await connect();await phase(128)
  await same(visibleCopies,"reopen preserves both explicit Source copies")
  assert.deepEqual(await lease.journal(),bytes)
  for(const owner of owners){
    await inspect(owner)
    assert.equal((await choice().innerText()).trim(),"Menu Settled")
    observe(owner,["reopen"])
  }
  for(const copy of copies){
    await inspect(copy)
    assert.equal((await choice().innerText()).trim(),"Source")
  }
  await inspect([...owners,...copies])
  assert.match(await choice().innerText(),/Mixed/)
  const clean=await reset("Creation")
  for(const owner of owners)assert.equal(effective(clean,owner),undefined)
  for(const copy of copies)assert.equal(effective(clean,copy),settled)
  await undo("reset")
  await same(visibleCopies,"Undo the mixed creation Reset across Text and Image")
  await redo("reset")
  evidence.checks.push({action:"Preserved original and captured creation predicates",owners,copies})
}
try{
  if(path.basename(output,".json")==="authored-visual-conditions")await authoredVisuals()
  else await run()
  await editor.close()
  assert.equal(evidence.gameplaySessionsStarted,0)
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(error=>String(error))
  console.error(evidence.step,evidence.failure)
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2))
}
if(evidence.outcome!=="Passed")process.exitCode=1
