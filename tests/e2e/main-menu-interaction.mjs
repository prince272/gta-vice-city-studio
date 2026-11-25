import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2]
const profile=path.join(path.dirname(output),"interaction-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-interaction")
const main="MENUPAGE_START_MENU"
const originals=[0,1,2].map(slot=>main+"/entry/"+slot)
const [start,options,quit]=originals
const targets=["MENUPAGE_NEW_GAME","MENUPAGE_OPTIONS","MENUPAGE_EXIT"]
const directions=["Up","Down","Left","Right"]
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const tab=id=>page.locator('[role="tab"][data-screen-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const actions=()=>page.getByRole("region",{name:"Selected actions"})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const field=(label,role="combobox",within=panel())=>within.getByRole(role,{name:label==="Default Selection"?"Default Focus Default Selection":label,exact:true})
const rankInput=()=>panel().getByLabel("Focus Order",{exact:true})
const option=label=>page.getByRole("option",{name:label,exact:true})
const observe=(action,details={})=>evidence.checks.push({action,...details})
const read=lease.store

async function connect(){
  page=await editor.launch(profile)
  await lease.connect(page)
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function inspect(id,query){
  await tree(id).click()
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await panel().getByLabel("Search Properties").fill(query)
}
async function transact(owner,label,operation,change=1){
  evidence.step=label
  const before=await read()
  await operation()
  const after=await until(async()=>{
    const state=await read()
    assert.ok(state.revision<=before.revision+1,"Expected one transaction")
    return state.revision===before.revision+1 && state
  },label)
  assert.equal(after.cursor,before.cursor+change)
  const event=after.history[Math.min(after.cursor,before.cursor)]
  if(owner)assert.equal(event.element,owner)
  const otherOwners=store=>Object.fromEntries(Object.entries(store??{}).filter(([id])=>id!==event.element))
  assert.deepEqual(otherOwners(after.overrides),otherOwners(before.overrides))
  assert.deepEqual(otherOwners(after.editor),otherOwners(before.editor))
  assert.deepEqual(after.originals,before.originals)
  assert.deepEqual(after.project,before.project)
  assert.deepEqual(after.sharedDesigns,before.sharedDesigns)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"painted revision "+after.revision)
  const fields=[...new Set([...Object.keys(event.before),...Object.keys(event.after)])]
    .filter(field=>JSON.stringify(event.before[field])!==JSON.stringify(event.after[field]))
  observe(label,{owner:event.element,revision:after.revision,fields})
  return after
}
async function choose(control,label){
  await control.click()
  const listId=await until(()=>control.getAttribute("aria-controls"),"open "+label+" picker")
  await page.locator('[id="'+listId+'"]').getByRole("option",{name:label,exact:true}).click()
}
const reset=(id,label,scope="Original")=>transact(id,"Reset "+label,()=>button(panel(),"Reset "+label+" to "+scope).click())
const toggle=(id,label)=>transact(id,"Toggle "+label,()=>field(label,"switch").click())
const currentOrder=async()=>JSON.parse(await canvas().getAttribute("data-focus-order")??"null")
const expectOrder=ids=>until(async()=>JSON.stringify(await currentOrder())===JSON.stringify(ids),"eligible order "+ids.join(", "))
const expectFocus=id=>until(async()=>await canvas().getAttribute("data-focused-row")===(id??""),"preview focus "+(id??"none"))
const expectVisible=(id,shown)=>until(async()=>{
  const ids=JSON.parse(await canvas().getAttribute("data-visible-rows")??"null")
  return ids?.includes(id)===shown
},"Design visibility "+id)
async function preview(){
  await button(page,"View Options").click()
  await page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}).click()
}
async function phase(label,alpha){
  await button(page,"View Options").click()
  for(const name of ["Backdrop Transition","Fixed Phase"])await page.getByRole("menuitem",{name,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:label,exact:true}).click()
  await until(async()=>Number(await canvas().getAttribute("data-backdrop-alpha"))===alpha,"painted backdrop phase")
}
async function sourcePoint(id){
  const box=await canvas().boundingBox()
  const y=id===options?Number(await canvas().getAttribute("data-options-y")):id===start?170:228
  return {x:box.x+box.width*.54,y:box.y+box.height*((y+11)/448)}
}
async function rankJourney(id,scope){
  await inspect(id,"Focus Order")
  const rank=rankInput()
  const order=await currentOrder()
  const from=order.indexOf(id), to=from===0?order.length-1:0
  const moved=order.filter(element=>element!==id)
  moved.splice(to,0,id)
  assert.equal(await rank.inputValue(),String(from))
  const before=await read()
  await rank.fill("1.25")
  await rank.press("Tab")
  assert.equal(await rank.getAttribute("aria-invalid"),"true")
  await expectOrder(order)
  await rank.press("Escape")
  await rank.fill(String(to))
  await expectOrder(moved)
  await rank.press("Escape")
  await expectOrder(order)
  assert.deepEqual(await read(),before)
  await transact(id,"Move Focus Order",async()=>{await rank.fill(String(to));await rank.press("Enter")})
  await expectOrder(moved)
  await reset(id,"Focus Order",scope)
  await expectOrder(order)
  await transact(id,"Undo Focus Order reset",()=>button(page,"Undo").click(),-1)
  await expectOrder(moved)
  await transact(id,"Redo Focus Order reset",()=>button(page,"Redo").click())
  await expectOrder(order)
  observe("Focus Order applied, cancelled and restored without paint reordering",{owner:id})
}
async function booleanJourney(id,label,key,scope){
  await inspect(id,label)
  const control=field(label,"switch")
  await until(async()=>await control.getAttribute("aria-checked")==="true",label+" is initially on")
  const raster=await designRaster(page)
  const order=await currentOrder()
  const changed=await toggle(id,label)
  assert.equal(changed.overrides[id][key],0)
  await expectOrder(order.filter(item=>item!==id))
  await expectVisible(id,key!=="runtime.visible")
  if(key!=="focus.eligible")assert.notEqual(await designRaster(page),raster)
  await reset(id,label,scope)
  await expectOrder(order)
  await expectVisible(id,true)
  assert.equal(await designRaster(page),raster)
  await transact(id,"Undo "+label+" reset",()=>button(page,"Undo").click(),-1)
  await expectOrder(order.filter(item=>item!==id))
  await transact(id,"Redo "+label+" reset",()=>button(page,"Redo").click())
  await expectOrder(order)
}

try {
  await connect()
  await canvas().waitFor()
  await expectOrder(originals)
  const clean=await read()
  for(const [index,id] of originals.entries()){
    await tree(id).click()
    await page.getByRole("tab",{name:"Actions",exact:true}).click()
    assert.equal(await actions().locator('[data-action-id]').getAttribute("data-action-id"),"MENUACTION_CHANGEMENU")
    await button(actions(),"Open Assigned Screen").click()
    await until(async()=>await tab(targets[index]).getAttribute("aria-selected")==="true","opened source Action target")
    observe("Inspected source Action and opened its Design document",{owner:id,target:targets[index],
      fields:["behavior.action","behavior.trigger","behavior.target"]})
  }
  assert.deepEqual(await read(),clean)
  await tree(main).click()
  await preview()
  await expectFocus(start)
  const startingFocus=await designRaster(page)
  await canvas().press("ArrowLeft")
  await expectFocus(start)
  await canvas().press("ArrowUp")
  await expectFocus(quit)
  assert.notEqual(await designRaster(page),startingFocus)
  await canvas().press("ArrowDown")
  await expectFocus(start)
  const pointer=await sourcePoint(options)
  await page.mouse.click(pointer.x,pointer.y)
  await expectFocus(options)
  assert.equal(await tab(main).getAttribute("aria-selected"),"true")
  await canvas().press("Enter")
  await until(async()=>await tab(targets[1]).getAttribute("aria-selected")==="true","Enter opens Options Design")
  assert.deepEqual(await read(),clean)
  await tree(main).click()
  await preview()
  observe("Pointer selection and arrow traversal preview open only a Design document")

  await button(page,"Add Element").click()
  const inserted=await transact(undefined,"Insert authored Button",()=>button(page,"Menu Text Button").click())
  const authored=inserted.history.at(-1).element
  await inspect(authored,"Runtime Enabled")
  assert.equal(await field("Runtime Enabled","switch").isDisabled(),true)
  await inspect(authored,"Focusable")
  assert.equal(await field("Focusable","switch").isDisabled(),true)
  await inspect(main,"Default Selection")
  await field("Default Selection").click()
  assert.equal(await option("Menu Text Button (Unavailable)").isDisabled(),true)
  await page.keyboard.press("Escape")
  await tree(authored).click()
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const action=field("Action","combobox",actions())
  const target=field("Target Screen","combobox",actions())
  await choose(action,"Change Menu")
  await transact(authored,"Assign a typed navigation Action",()=>choose(target,"Options"))
  await expectOrder([...originals,authored])
  const peers=[...originals,authored]
  const labels=["Start Game","Options","Quit Game","Menu Text Button"]

  for(const id of peers){
    const scope=id===authored?"Creation Defaults":"Original"
    await booleanJourney(id,"Runtime Visible","runtime.visible",scope)
    await booleanJourney(id,"Runtime Enabled","runtime.enabled",scope)
    await booleanJourney(id,"Focusable","focus.eligible",scope)
    await rankJourney(id,scope)
    await inspect(id,"Condition")
    await transact(id,"Restrict interaction to Menu Settled",()=>choose(field("Condition"),"Menu Settled"))
    await phase("Midpoint",128)
    await expectOrder(peers.filter(item=>item!==id))
    await expectVisible(id,true)
    await phase("Target (100%)",255)
    await expectOrder(peers)
    await reset(id,"Condition",scope)

    await inspect(main,"Default Selection")
    if(id!==start)await transact(main,"Select focus source",()=>choose(field("Default Selection"),labels[peers.indexOf(id)]))
    await preview()
    await expectFocus(id)
    await inspect(id,"Navigation")
    const destination=peers[(peers.indexOf(id)+1)%peers.length]
    for(const direction of directions){
      const label="Focus "+direction
      await transact(id,"Assign "+label,()=>choose(field(label),labels[peers.indexOf(destination)]))
      await canvas().press("Arrow"+direction)
      await expectFocus(destination)
      await canvas().press("ArrowUp")
      await expectFocus(id)
      await reset(id,label,scope)
      observe("Directional target controls Design focus",{owner:id,field:"focus."+direction.toLowerCase()})
    }
    await preview()
    if(id!==start){
      await inspect(main,"Default Selection")
      await reset(main,"Default Selection")
    }
  }

  await inspect(main,"Default Selection")
  await transact(main,"Choose authored Button as Default Selection",()=>choose(field("Default Selection"),"Menu Text Button"))
  await preview()
  await expectFocus(authored)
  const boundPreview=await read()
  await canvas().press("Enter")
  await until(async()=>await tab(targets[1]).getAttribute("aria-selected")==="true","authored Button opens Options Design")
  assert.deepEqual(await read(),boundPreview)
  await tree(main).click()
  await expectFocus(authored)
  await inspect(authored,"Runtime Enabled")
  await toggle(authored,"Runtime Enabled")
  await expectFocus(start)
  await inspect(main,"Default Selection")
  assert.equal((await field("Default Selection").innerText()).trim(),"Menu Text Button (Unavailable)")
  await inspect(authored,"Runtime Enabled")
  await reset(authored,"Runtime Enabled","Creation Defaults")
  await expectFocus(authored)
  await inspect(main,"Default Selection")
  await reset(main,"Default Selection")
  await expectFocus(start)
  await transact(main,"Undo Default Selection reset",()=>button(page,"Undo").click(),-1)
  await expectFocus(authored)
  await transact(main,"Redo Default Selection reset",()=>button(page,"Redo").click())
  await expectFocus(start)

  await inspect(start,"Focus Right")
  await transact(start,"Route Right to Quit Game",()=>choose(field("Focus Right"),"Quit Game"))
  await canvas().press("ArrowRight")
  await expectFocus(quit)
  await canvas().press("ArrowDown")
  await expectFocus(authored)
  await canvas().press("ArrowDown")
  await expectFocus(start)
  await inspect(quit,"Runtime Visible")
  await toggle(quit,"Runtime Visible")
  await canvas().press("ArrowRight")
  await expectFocus(start)
  const guarded=await read()
  await phase("Midpoint",128)
  await canvas().press("Enter")
  assert.equal(await tab(main).getAttribute("aria-selected"),"true")
  assert.deepEqual(await read(),guarded)
  await phase("Target (100%)",255)
  await reset(quit,"Runtime Visible")
  await canvas().press("ArrowRight")
  await expectFocus(quit)
  observe("Directional links resume when the target is available; the source transition guards activation")

  await inspect(options,"Editor Visibility")
  const beforeEditor=await read()
  const hidden=await toggle(options,"Editor Visibility")
  assert.equal(hidden.runtimeRevision,beforeEditor.runtimeRevision)
  assert.deepEqual(hidden.overrides,beforeEditor.overrides)
  await expectVisible(options,false)
  await reset(options,"Editor Visibility")
  await expectVisible(options,true)
  await inspect(options,"Focus Order")
  const rank=rankInput()
  await rank.fill("9.25")
  await rank.press("Tab")
  const invalid=await read()
  await tree(options).click({button:"right"})
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).click()
  await until(async()=>await page.getByText(/Finish or cancel the invalid property value/).isVisible(),"guarded Design navigation")
  assert.deepEqual(await read(),invalid)
  await rank.press("Escape")
  await tree(options).click({button:"right"})
  await page.getByRole("menuitem",{name:"Open Assigned Screen",exact:true}).click()
  await until(async()=>await tab(targets[1]).getAttribute("aria-selected")==="true","safe route after cancel")
  assert.deepEqual(await read(),invalid)
  observe("An invalid Focus Order draft blocks safe Design navigation and cancellation restores it")
  await tree(main).click()

  for(const id of peers){
    await inspect(id,"Runtime Visible")
    await toggle(id,"Runtime Visible")
    await expectVisible(id,false)
  }
  await expectOrder([])
  await expectFocus()
  await canvas().press("Enter")
  assert.equal(await tab(main).getAttribute("aria-selected"),"true")
  for(const id of peers){
    await inspect(id,"Runtime Visible")
    await reset(id,"Runtime Visible",id===authored?"Creation Defaults":"Original")
  }
  observe("All-hidden Main Menu has no remaining focus or activation target")

  await inspect(authored,"Focus Order")
  await transact(authored,"Save authored focus rank for reopen",async()=>{await rankInput().fill("0");await rankInput().press("Enter")})
  await inspect(quit,"Condition")
  await transact(quit,"Save Condition for reopen",()=>choose(field("Condition"),"Menu Settled"))
  await inspect(main,"Default Selection")
  await transact(main,"Save Default Selection for reopen",()=>choose(field("Default Selection"),"Quit Game"))
  await inspect(options,"Focusable")
  await toggle(options,"Focusable")
  await inspect(authored,"Runtime Visible")
  await toggle(authored,"Runtime Visible")
  for(const id of peers){
    await inspect(id,"Runtime Enabled")
    await toggle(id,"Runtime Enabled")
  }
  await expectOrder([])
  await expectFocus()
  await canvas().press("Enter")
  assert.equal(await tab(main).getAttribute("aria-selected"),"true")
  observe("All-disabled Main Menu has an explicit empty focus state")
  await editor.close()
  await connect()
  await expectOrder([])
  await expectVisible(authored,false)
  await preview()
  await expectFocus()
  for(const id of peers){
    await inspect(id,"Runtime Enabled")
    assert.equal(await field("Runtime Enabled","switch").getAttribute("aria-checked"),"false")
    await reset(id,"Runtime Enabled",id===authored?"Creation Defaults":"Original")
  }
  await expectOrder([start,quit])
  await expectFocus(quit)
  await inspect(main,"Default Selection")
  assert.equal((await field("Default Selection").innerText()).trim(),"Quit Game")
  await reset(main,"Default Selection")
  await inspect(quit,"Condition")
  assert.equal((await field("Condition").innerText()).trim(),"Menu Settled")
  await reset(quit,"Condition")
  await inspect(options,"Focusable")
  assert.equal(await field("Focusable","switch").getAttribute("aria-checked"),"false")
  await reset(options,"Focusable")
  await inspect(authored,"Runtime Visible")
  assert.equal(await field("Runtime Visible","switch").getAttribute("aria-checked"),"false")
  await reset(authored,"Runtime Visible","Creation Defaults")
  await expectOrder([authored,...originals])
  await inspect(authored,"Focus Order")
  assert.equal(await rankInput().inputValue(),"0")
  await reset(authored,"Focus Order","Creation Defaults")
  await expectOrder(peers)
  await inspect(start,"Focus Right")
  assert.equal((await field("Focus Right").innerText()).trim(),"Quit Game")
  await reset(start,"Focus Right")
  await inspect(authored,"Focusable")
  assert.equal(await field("Focusable","switch").getAttribute("aria-checked"),"true")
  observe("Reopen restores source and authored restrictions, a directional target, and each reset scope")

  await tree(authored).click()
  const duplicated=await transact(undefined,"Duplicate the authored Button",()=>tree(authored).press("Control+d"))
  const duplicate=duplicated.history.at(-1).element
  await expectOrder([...peers,duplicate])
  assert.equal(duplicated.overrides[duplicate]["behavior.target"],"MENUPAGE_OPTIONS")
  await inspect(main,"Default Selection")
  await transact(main,"Select the second Button with the same name",()=>choose(field("Default Selection"),"Menu Text Button (2)"))
  await expectFocus(duplicate)
  await reset(main,"Default Selection")
  await expectFocus(start)
  evidence.outcome="Passed"
} catch(error) {
  evidence.error=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(error=>String(error))
} finally {
  try {await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
