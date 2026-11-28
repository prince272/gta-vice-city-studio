import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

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
const directionsTrigger=()=>button(panel(),"Focus Directions")
const option=label=>page.getByRole("option",{name:label,exact:true})
const observe=(action,details={})=>evidence.checks.push({action,...details})
const read=lease.store
async function observeRoute(owner,target){
  const bar=page.locator(".design-toolbar"),more=button(bar,"More")
  async function toggle(open){
    if(await more.isVisible()){
      await more.press("Enter")
      await page.getByRole("menuitemcheckbox",{name:"Navigation Map",exact:true}).press("Enter")
    }else await button(bar,(open?"Open":"Close")+" Navigation Map").press("Enter")
  }
  await toggle(true)
  const map=page.getByRole("region",{name:"Navigation Map",exact:true})
  await map.locator('.react-flow__node[data-id="'+main+'"]').waitFor()
  const routeIds=await map.locator('.react-flow__edge[data-id^="'+owner+'|"]').evaluateAll(edges=>edges.map(edge=>edge.dataset.id))
  assert.deepEqual(routeIds,target?[[owner,"MENUACTION_CHANGEMENU",target].join("|")]:[])
  await toggle(false)
  observe("Navigation Map reflects the current assignment",{owner,target,routeIds})
}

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
async function directionSummary(){
  const id=await directionsTrigger().getAttribute("aria-describedby")
  assert.ok(id,"Focus Directions describes its current values")
  return (await panel().locator(`[id="${id}"]`).textContent()).trim()
}
async function auditDirectionArrangement(owners,checkWidths=false){
  evidence.step="Check the Focus Directions arrangement"
  const before=await lease.journal()
  const heading=button(panel(),"Navigation"),trigger=directionsTrigger()
  if(await heading.getAttribute("aria-expanded")==="false")await heading.click()
  assert.equal(await trigger.getAttribute("aria-expanded"),"false")
  assert.equal(await directionSummary(),"Automatic")
  assert.equal(await field("Focusable","switch").isVisible(),true)
  assert.equal(await rankInput().isVisible(),true)
  for(const direction of directions)assert.equal(await field("Focus "+direction).isVisible(),false)
  const section=panel().locator('[data-slot="accordion-item"]').filter({has:button(page,"Navigation")})
  if(checkWidths)await section.screenshot({path:path.join(path.dirname(output),"focus-directions-collapsed.png")})

  await trigger.press("Enter")
  assert.equal(await trigger.getAttribute("aria-expanded"),"true")
  const id=await trigger.getAttribute("aria-controls")
  assert.ok(id,"Focus Directions controls its compound editor")
  const editor=panel().locator(`[id="${id}"]`)
  const rows=editor.locator('[data-property-id^="focus."]')
  assert.deepEqual(await rows.evaluateAll(elements=>elements.map(element=>element.dataset.propertyId)),
    directions.map(direction=>"focus."+direction.toLowerCase()))
  for(const direction of directions)assert.equal((await field("Focus "+direction).innerText()).trim(),"Automatic")

  async function resize(width){
    const current=(await panel().boundingBox()).width
    if(Math.abs(current-width)<=1)return
    const handle=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=handle.x+handle.width/2,y=handle.y+handle.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+current-width,y,{steps:8})
    await page.mouse.up()
    await until(async()=>Math.abs((await panel().boundingBox()).width-width)<=1,"Resize Navigation inspector to "+width)
  }
  const originalWidth=(await panel().boundingBox()).width
  if(checkWidths)for(const width of [520,224]){
    await resize(width)
    const bounds=await Promise.all(directions.map(direction=>field("Focus "+direction).boundingBox()))
    const [up,down,left,right]=bounds
    const sameLine=(first,second)=>Math.abs(first.y-second.y)<=1 && first.x+first.width<=second.x+1
    const nextLine=(first,second)=>first.y+first.height<=second.y+1 && Math.abs(first.x-second.x)<=1
    assert.ok(width===520?sameLine(up,down) && sameLine(left,right) && nextLine(up,left):
      nextLine(up,down) && nextLine(down,left) && nextLine(left,right),JSON.stringify({width,bounds}))
    const overflow=await editor.evaluate(element=>element.scrollWidth-element.clientWidth)
    assert.ok(overflow<=1,JSON.stringify({width,overflow}))
    observe("Focus Directions reflows in the established field order",{owners,width,bounds,overflow})
    await section.screenshot({path:path.join(path.dirname(output),`focus-directions-${width}.png`)})
  }
  await field("Focus Up").focus()
  await page.keyboard.press("Escape")
  assert.equal(await trigger.getAttribute("aria-expanded"),"false")
  assert.equal(await trigger.evaluate(element=>element===document.activeElement),true)

  if(checkWidths)await resize(520)
  await panel().getByLabel("Search Properties").fill("focus.left")
  await field("Focus Left").waitFor()
  assert.deepEqual(await rows.evaluateAll(elements=>elements.map(element=>element.dataset.propertyId)),["focus.left"])
  const match=await rows.boundingBox(),body=await editor.locator(".property-compound-fields").boundingBox()
  assert.ok(Math.abs(match.x-body.x)<=1 && Math.abs(match.width-body.width)<=1,JSON.stringify({match,body}))
  assert.equal(await trigger.getAttribute("aria-expanded"),"true")
  if(checkWidths)await resize(originalWidth)
  await panel().getByLabel("Search Properties").fill("")
  assert.deepEqual(await lease.journal(),before)
  observe("Focus Directions disclosure, Escape and exact field search preserve the journal",{owners,match,body})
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
  const members=typeof owner==="function"?owner(before,after):Array.isArray(owner)?owner:[event.element]
  if(Array.isArray(owner) || typeof owner==="function")assert.ok(members.includes(event.element))
  else if(owner)assert.equal(event.element,owner)
  const otherOwners=store=>Object.fromEntries(Object.entries(store??{}).filter(([id])=>!members.includes(id)))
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
async function preview(enabled){
  await button(page,"View Options").click()
  const item=page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true})
  if(enabled===undefined || (await item.getAttribute("aria-checked")==="true")!==enabled)await item.click()
  else await item.press("Escape")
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

async function auditInteraction(){
  await canvas().waitFor()
  await expectOrder(originals)
  const clean=await read()
  await inspect(start,"")
  await auditDirectionArrangement([start],true)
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
  await preview(true)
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
  await preview(false)
  await expectFocus()
  observe("Pointer selection and arrow traversal preview open only a Design document")

  for (const [index,id] of originals.entries()){
    await tree(id).click()
    await page.getByRole("tab",{name:"Actions",exact:true}).click()
    const action=field("Action","combobox",actions())
    const destination=field("Target Screen","combobox",actions())
    await transact(id,"Change stock navigation target",async()=>{
      await destination.click()
      await option(["Start Game","Options","Quit Game"][(index+1)%3]).click()
    })
    await observeRoute(id,targets[(index+1)%3])
    await button(actions(),"Open Assigned Screen").click()
    await until(async()=>await tab(targets[(index+1)%3]).getAttribute("aria-selected")==="true","Open edited target")
    await tree(id).click()
    await transact(id,"Assign a command to the stock Button",()=>choose(action,"Toggle Subtitles"))
    assert.equal(await destination.count(),0)
    await observeRoute(id,null)
    await transact(id,"Unassign stock Button",()=>choose(action,"Unassigned"))
    await expectOrder(originals.filter(peer=>peer!==id))
    const restored=await transact(id,"Reset stock Action",()=>button(actions(),"Reset Action to Original").click())
    assert.equal(Object.hasOwn(restored.overrides[id]??{},"behavior.action"),false)
    await observeRoute(id,targets[index])
    await expectOrder(originals)
    await transact(id,"Undo stock Action reset",()=>button(page,"Undo").click(),-1)
    await expectOrder(originals.filter(peer=>peer!==id))
    await transact(id,"Redo stock Action reset",()=>button(page,"Redo").click())
    await button(actions(),"Open Assigned Screen").click()
    await until(async()=>await tab(targets[index]).getAttribute("aria-selected")==="true","Open original target")
    observe("Restored stock Action assignment",{owner:id,target:targets[index],fields:["behavior.action","behavior.trigger","behavior.target"]})
  }
  await tree(main).click()
  await button(page,"Add Element").click()
  const inserted=await transact(undefined,"Insert authored Button",()=>elementOption(page,"Menu Text Button").click())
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
  await preview(true)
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
  assert.match(await directionSummary(),/Right/i)
  await panel().getByLabel("Search Properties").fill("focus.left")
  assert.match(await directionSummary(),/Right/i)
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
}

async function auditSelectionNavigation(){
  const presets=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/element-presets.json",import.meta.url),"utf8"))
  const search=page.getByLabel("Search Elements",{exact:true})
  const logo=main+"/image/vc_logo",heading=main+"/heading"
  const assignable=[logo,heading]
  await search.fill(main)
  async function select(ids,query){
    await tree(ids[0]).click()
    for(const id of ids.slice(1))await tree(id).click({modifiers:["Control"]})
    await page.getByRole("tab",{name:"Properties",exact:true}).click()
    await panel().getByRole("heading",{name:ids.length+" Elements Selected"}).waitFor()
    await panel().getByLabel("Search Properties").fill(query)
    for(const id of ids)assert.equal(await tree(id).getAttribute("aria-selected"),"true")
  }
  const paint=async()=>JSON.parse(await canvas().getAttribute("data-visual-order"))
  await select([start,options],"")
  await auditDirectionArrangement([start,options])
  await select([start,options],"Navigation")
  assert.equal(await rankInput().getAttribute("placeholder"),"Mixed")
  for(const dir of directions)assert.equal((await field("Focus "+dir).innerText()).trim(),"Automatic")
  for(const [,spec] of Object.entries(presets)){
    if(spec.policy!=="public" || !spec.capabilities.includes("registered-navigation"))continue
    await tree(main).click()
    await button(page,"Add Element").click()
    const state=await transact(undefined,"Insert "+spec.label,()=>elementOption(page,spec.label).click())
    const id=state.history.at(-1).element
    if(spec.type==="ImageElement"){
      await inspect(id,"Fill Style")
      if((await field("Fill Style").innerText()).trim()!=="Solid")
        await transact(id,"Give the authored image a visible surface",()=>choose(field("Fill Style"),"Solid"))
    }
    assignable.push(id)
  }
  await select(assignable,"Focus Order")
  assert.equal(await rankInput().isDisabled(),true)
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  await choose(field("Action","combobox",actions()),"Change Menu")
  await transact(assignable,"Assign navigation to selected source and inserted visuals",()=>choose(field("Target Screen","combobox",actions()),"Options"))
  const baseline=await currentOrder()
  assert.deepEqual(new Set(baseline),new Set([...originals,...assignable]))
  const owners=[start,...assignable]
  const originalPaint=await paint()
  await select(owners,"Focus Order")
  const max=baseline.length-owners.length
  const group=baseline.filter(id=>owners.includes(id)),others=baseline.filter(id=>!owners.includes(id))
  const atRank=index=>[...others.slice(0,index),...group,...others.slice(index)]
  for(let index=0;index<max;index++){
    await transact(owners,"Choose selected starting rank "+index,async()=>{
      await rankInput().fill(String(index));await rankInput().press("Enter")
    })
    await expectOrder(atRank(index))
    assert.deepEqual(await paint(),originalPaint)
  }
  await transact(owners,"Restore traversal before the recovery journey",()=>button(panel(),"Reset Focus Order to Each Baseline").click())
  await expectOrder(baseline)
  const original=await lease.journal()
  const moved=atRank(max)
  for(const invalid of ["-1","0.5",String(max+1)]){
    await rankInput().fill(invalid)
    await rankInput().press("Tab")
    assert.equal(await rankInput().getAttribute("aria-invalid"),"true")
    await rankInput().press("Escape")
  }
  await rankInput().fill(String(max))
  await expectOrder(moved)
  assert.deepEqual(await paint(),originalPaint)
  await rankInput().press("Escape")
  await expectOrder(baseline)
  assert.deepEqual(await lease.journal(),original)
  const setRank=async()=>{await rankInput().fill(String(max));await rankInput().press("Enter")}
  await transact(owners,"Commit selected focus rank",setRank)
  await expectOrder(moved)
  assert.equal(await rankInput().inputValue(),"")
  const stable=await lease.journal()
  await setRank()
  assert.equal(await rankInput().inputValue(),"")
  assert.deepEqual(await lease.journal(),stable)
  await transact(owners,"Undo selected focus rank",()=>button(page,"Undo").click(),-1)
  await expectOrder(baseline)
  await transact(owners,"Redo selected focus rank",()=>button(page,"Redo").click())
  await expectOrder(moved)
  const saved=await lease.journal()
  await editor.close()
  await connect()
  await page.getByLabel("Search Elements",{exact:true}).fill(main)
  await select(owners,"Focus Order")
  assert.deepEqual(await lease.journal(),saved)
  await expectOrder(moved)
  await transact(owners,"Restore each focus rank",()=>button(panel(),"Reset Focus Order to Each Baseline").click())
  await expectOrder(baseline)
  await transact(owners,"Undo selected focus reset",()=>button(page,"Undo").click(),-1)
  await expectOrder(moved)
  await transact(owners,"Redo selected focus reset",()=>button(page,"Redo").click())
  await expectOrder(baseline)
  observe("Selection focus rank recovery",{id:"selection-focus-order",owners,field:"focus.order",scope:"selection",baseline,moved,paint:originalPaint})
  for(const direction of directions){
    const label="Focus "+direction, key="focus."+direction.toLowerCase()
    await select(owners,label)
    for(const choice of ["Options","Automatic"]){
      await transact(owners,"Choose "+choice+" for "+label,()=>choose(field(label),choice))
      assert.equal((await field(label).innerText()).trim(),choice)
      await expectOrder(baseline)
      assert.deepEqual(await paint(),originalPaint)
    }
    await inspect(start,label)
    await transact(start,"Give Start Game a different starting neighbor",()=>choose(field(label),"Options"))
    await select(owners,label)
    assert.equal((await field(label).innerText()).trim(),"Mixed")
    await field(label).press("Enter")
    const names=await page.getByRole("listbox").getByRole("option").allTextContents()
    assert.deepEqual(new Set(names.map(name=>name.trim())),new Set(["Automatic","Options","Quit Game"]))
    await page.keyboard.press("Escape")
    await transact(owners,"Set "+label+" on the selection",()=>choose(field(label),"Quit Game"))
    assert.equal((await field(label).innerText()).trim(),"Quit Game")
    const beforePreview=await lease.journal()
    await preview()
    await expectFocus(start)
    const beforePixels=await designRaster(page)
    await canvas().press("Arrow"+direction)
    await expectFocus(quit)
    assert.notEqual(await designRaster(page),beforePixels)
    await preview()
    assert.deepEqual(await lease.journal(),beforePreview)
    for(const owner of owners){
      await inspect(owner,label)
      assert.equal((await field(label).innerText()).trim(),"Quit Game")
    }
    await select(owners,label)
    await transact(owners,"Undo selected "+label,()=>button(page,"Undo").click(),-1)
    assert.equal((await field(label).innerText()).trim(),"Mixed")
    await transact(owners,"Redo selected "+label,()=>button(page,"Redo").click())
    const journal=await lease.journal()
    await editor.close()
    await connect()
    await page.getByLabel("Search Elements",{exact:true}).fill(main)
    await select(owners,label)
    assert.deepEqual(await lease.journal(),journal)
    assert.equal((await field(label).innerText()).trim(),"Quit Game")
    await transact(owners,"Restore selected "+label,()=>button(panel(),"Reset "+label+" to Each Baseline").click())
    assert.equal((await field(label).innerText()).trim(),"Automatic")
    await transact(owners,"Undo reset of "+label,()=>button(page,"Undo").click(),-1)
    await transact(owners,"Redo reset of "+label,()=>button(page,"Redo").click())
    assert.equal((await field(label).innerText()).trim(),"Automatic")
    assert.deepEqual(await paint(),originalPaint)
    await expectOrder(baseline)
    observe("Selection direction recovery",{id:"selection-focus-direction",owners,field:key,scope:"selection",choices:names,target:quit})
  }
  const resetJournal=await lease.journal()
  await editor.close()
  await connect()
  await page.getByLabel("Search Elements",{exact:true}).fill(main)
  assert.deepEqual(await lease.journal(),resetJournal)
  await expectOrder(baseline)
  await select(owners,"Navigation")
  assert.equal(await button(panel(),"Reset Focus Order to Each Baseline").count(),0)
  for(const direction of directions)assert.equal((await field("Focus "+direction).innerText()).trim(),"Automatic")
  async function container(parent){
    await tree(parent).click()
    await button(page,"Add Element").click()
    const state=await transact(undefined,"Insert nested focus Container",()=>elementOption(page,"Container").click())
    return state.history.at(-1).element
  }
  const outer=await container(main)
  const inner=await container(outer)
  await inspect(options,"Parent")
  await transact([main,options],"Move Options into the nested Container",async()=>{
    await field("Parent").press("Enter")
    await page.getByRole("option").and(page.locator('[title="'+inner+'"]')).click()
  })
  await inspect(main,"Default Selection")
  await transact(main,"Set nested Options as Default Selection",()=>choose(field("Default Selection"),"Options"))
  await inspect(start,"Focus Down")
  await transact(start,"Point a direction into the nested Container",()=>choose(field("Focus Down"),"Options"))
  async function inspectNestedFocus(hidden,editorOnly=false){
    await expectOrder(hidden?baseline.filter(id=>id!==options):baseline)
    await inspect(main,"Default Selection")
    await field("Default Selection").click()
    const target=page.getByRole("option",{name:!editorOnly && hidden?"Options (Unavailable)":"Options",exact:true})
    assert.equal(await target.isDisabled(),hidden && !editorOnly)
    await page.keyboard.press("Escape")
    await select([start,options],"Focus Order")
    assert.equal(await rankInput().isDisabled(),hidden && !editorOnly)
  }
  await inspect(outer,"Runtime Visible")
  await toggle(outer,"Runtime Visible")
  await inspectNestedFocus(true)
  await preview()
  await expectFocus(start)
  await canvas().press("ArrowDown")
  await expectFocus(quit)
  await preview()
  const hiddenJournal=await lease.journal()
  await editor.close()
  await connect()
  await page.getByLabel("Search Elements",{exact:true}).fill(main)
  assert.deepEqual(await lease.journal(),hiddenJournal)
  await inspectNestedFocus(true)
  await inspect(outer,"Runtime Visible")
  await reset(outer,"Runtime Visible","Creation Defaults")
  await inspectNestedFocus(false)
  await preview()
  await expectFocus(options)
  await preview()
  await inspect(outer,"Editor Visibility")
  await toggle(outer,"Editor Visibility")
  await inspectNestedFocus(true,true)
  await inspect(outer,"Editor Visibility")
  await toggle(outer,"Editor Visibility")
  await inspectNestedFocus(false)
  observe("Ancestor visibility and retained navigation",{id:"focus-ancestor-recovery",owner:options,ancestors:[inner,outer],
    fields:["runtime.visible","focus.initial","focus.down","focus.order"],baseline,default:options})

  const originalsByTarget=[[heading,"Options"],[logo,"Quit Game"]]
  for(const [id,target] of originalsByTarget){
    await inspect(id,"Focus Right")
    await transact(id,"Set the direction captured on duplicate",()=>choose(field("Focus Right"),target))
  }
  await select([heading,logo],"Focus Right")
  const beforeCopy=await lease.store()
  const newOwners=(before,after)=>Object.keys(after.overrides).filter(id=>!Object.hasOwn(before.overrides,id))
  const copied=await transact(newOwners,"Duplicate the two directional owners",()=>tree(heading).press("Control+d"))
  const copies=Object.keys(copied.overrides).filter(id=>!beforeCopy.overrides[id] && copied.overrides[id]["core.instance"])
  assert.equal(copies.length,2)
  const copyTargets=new Map(copies.map(id=>[id,copied.overrides[id]["core.instance"].creation["focus.right"]]))
  assert.deepEqual(new Set(copyTargets.values()),new Set([options,quit]))
  await select(copies,"Focus Right")
  assert.equal((await field("Focus Right").innerText()).trim(),"Mixed")
  assert.match(await directionSummary(),/Mixed/)
  await transact(copies,"Set Automatic over two copied neighbors",()=>choose(field("Focus Right"),"Automatic"))
  const copyReset=()=>button(panel(),"Reset Focus Right to Creation Defaults")
  await transact(copies,"Restore distinct copied neighbor baselines",()=>copyReset().click())
  assert.equal((await field("Focus Right").innerText()).trim(),"Mixed")
  assert.equal(await copyReset().count(),0)
  await transact(copies,"Undo copied neighbor Reset",()=>button(page,"Undo").click(),-1)
  assert.equal((await field("Focus Right").innerText()).trim(),"Automatic")
  await transact(copies,"Redo copied neighbor Reset",()=>button(page,"Redo").click())
  const afterCopyReset=await lease.journal()
  await editor.close()
  await connect()
  await page.getByLabel("Search Elements",{exact:true}).fill(main)
  assert.deepEqual(await lease.journal(),afterCopyReset)
  for(const [id,target] of copyTargets){
    await inspect(id,"Focus Right")
    assert.equal((await field("Focus Right").innerText()).trim(),target===options?"Options":"Quit Game")
  }
  observe("Creation Reset restores distinct copied directions",{id:"selection-focus-direction",owners:copies,scope:"selection",
    field:"focus.right",targets:Object.fromEntries(copyTargets)})

}

try {
  await connect()
  if(path.basename(output)==="main-menu-selection-navigation.json")await auditSelectionNavigation()
  else await auditInteraction()
  evidence.outcome="Passed"
} catch(error) {
  evidence.error=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(error=>String(error))
} finally {
  try {await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
