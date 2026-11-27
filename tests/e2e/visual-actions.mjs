import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-interaction")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",heading=main+"/heading",target="MENUPAGE_OPTIONS"
const sourceRows=["Start Game","Options","Quit Game"].map((label,index)=>({owner:main+"/entry/"+index,label}))
const stockActionOwners=new Set([logo,heading,...sourceRows.map(({owner})=>owner)])
const stock=stockMainMenuRaster
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const tab=id=>page.locator('[role="tab"][data-screen-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const inspector=name=>page.getByRole("tab",{name,exact:true}).click()
const actions=()=>page.getByRole("region",{name:"Selected actions"})
const picker=name=>actions().getByRole("combobox",{name,exact:true})
const trigger=()=>actions().locator('[data-property-id="behavior.trigger"]')
const kind=()=>actions().locator('[data-property-id="behavior.kind"]')
const record=(action,extra={})=>evidence.checks.push({action,...extra})
const recordKind=(action,owner,verified,extra={})=>record(action,{id:"property-observations",owner,
  field:"behavior.kind",state:"normal",scope:"instance",verified,...extra})
async function open(){
  page=await editor.launch(path.join(directory,"visual-actions-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await inspector("Actions")}
async function commit(action,command,op,delta=1){
  evidence.step=action
  const before=await lease.store()
  await op()
  const after=await until(async()=>{
    const state=await lease.store()
    assert.ok(state.revision<=before.revision+1,action)
    return state.revision===before.revision+1 && state
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(after.cursor,before.cursor)].command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),action+" painted")
  record(action,{command,revision:after.revision});return after
}
async function choose(control,label){
  await control.click();await page.getByRole("option",{name:label,exact:true}).click()
}
async function assertKind(expected){
  assert.equal(await kind().locator("dt").innerText(),"Binding Kind")
  assert.equal(await kind().locator("dd").innerText(),expected)
  assert.equal(await kind().locator('button,input,select,textarea,[role="combobox"],[contenteditable="true"]').count(),0)
}
async function cancelAssignment(owners,openList){
  const action=picker("Action"),target=picker("Target Screen")
  const previous=await actions().innerText(),raw=await lease.journal(),raster=await designRaster(page)
  const previousKind=await kind().locator("dd").innerText()
  const owner=owners.length===1 && stockActionOwners.has(owners[0])?owners[0]:null
  const order=await canvas().getAttribute("data-focus-order")
  evidence.step="Cancel an unfinished Change Menu assignment for "+owners.join(", ")
  await choose(action,"Change Menu")
  const pending=actions().getByText("Choose a target to assign this Action.",{exact:true})
  await pending.waitFor()
  await assertKind("Navigation")
  assert.deepEqual(await lease.journal(),raw)
  let rejectedTarget
  if(openList){
    await target.click()
    const targetPopupId=await target.getAttribute("aria-controls")
    assert.ok(targetPopupId,"Target Screen identifies its own popup")
    const targetPopup=page.locator(`[id=${JSON.stringify(targetPopupId)}][aria-label="Target Screen"]`)
    await targetPopup.getByRole("listbox").waitFor()
    if(owner && previousKind==="Command"){
      rejectedTarget="MENUPAGE_SOUND_SETTINGS"
      const filter=targetPopup.getByLabel("Search Target Screen",{exact:true})
      await filter.fill(rejectedTarget)
      await targetPopup.getByText("No matches",{exact:true}).waitFor()
      assert.equal(await targetPopup.getByRole("option").count(),0)
      assert.deepEqual(await lease.journal(),raw)
      await filter.fill("")
    }
    await page.keyboard.press("Escape")
    await targetPopup.waitFor({state:"hidden"})
    assert.ok(await pending.isVisible(),"Closing the target list retains the unfinished assignment")
    await until(()=>target.evaluate(node=>document.activeElement===node),"Return focus to Target Screen")
  }else await action.focus()
  await page.keyboard.press("Escape")
  await until(async()=>await actions().innerText()===previous,"Restore the previous Actions inspector")
  await assertKind(previousKind)
  await until(()=>action.evaluate(node=>document.activeElement===node),"Return focus to Action")
  assert.deepEqual(await lease.journal(),raw)
  assert.equal(await canvas().getAttribute("data-focus-order"),order)
  assert.equal(await designRaster(page),raster)
  const revision=JSON.parse(raw).revision
  record("Escape restores the prior binding and focus",{owners,openList,raster,revision})
  if(owner)recordKind("Binding Kind follows a pending and cancelled Change Menu assignment",owner,
    ["control","effective-value","read-only","pending","cancel",...(rejectedTarget?["validation"]:[])],
    {previousKind,pendingKind:"Navigation",restoredKind:previousKind,rejectedTarget,revision})
}
async function orderHas(id,present){
  await until(async()=>JSON.parse(await canvas().getAttribute("data-focus-order")??"[]").includes(id)===present,"Focus membership "+id)
}
async function setPreview(on){
  await button(page,"View Options").click()
  const item=page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true})
  if((await item.getAttribute("aria-checked")==="true")!==on)await item.click()
  else await page.keyboard.press("Escape")
  await until(async()=>!!(await canvas().getAttribute("data-focused-row"))===on,"Interaction Preview "+on)
}
async function ownerPoint(id){
  const outline=page.locator('.design-selection[data-owner="'+id+'"]')
  await outline.waitFor()
  const box=await outline.boundingBox()
  assert.ok(box && box.width>0 && box.height>0,id)
  return {x:box.x+box.width/2,y:box.y+box.height/2}
}
async function assign(id,present=true){
  await select(id)
  evidence.step="Find editable Action for "+id
  await until(async()=>await picker("Action").count()===1,evidence.step)
  assert.equal(await picker("Action").innerText(),"Unassigned")
  assert.equal(await trigger().count(),0)
  await cancelAssignment([id],id===logo || id===heading)
  const raw=await lease.store(),raster=await designRaster(page)
  await choose(picker("Action"),"Change Menu")
  await picker("Target Screen").click()
  assert.equal(await page.locator('[role="option"][title="MENUPAGE_SOUND_SETTINGS"]').count(),0)
  assert.deepEqual(await lease.store(),raw)
  const state=await commit("Assign Options to "+id,"behavior",()=>page.getByRole("option",{name:"Options",exact:true}).click())
  assert.deepEqual(state.overrides,{...raw.overrides,[id]:{...raw.overrides[id],
    "behavior.action":"MENUACTION_CHANGEMENU","behavior.target":target,"behavior.trigger":"activate"}})
  assert.deepEqual(state.hierarchy,raw.hierarchy)
  await assertOptionsBinding()
  await until(async()=>await designRaster(page)===raster,"Binding preserves complete raster")
  await orderHas(id,present)
  record("Binding preserves visual and typed registered target",{owner:id,raster,drawable:present,fields:["behavior.action","behavior.trigger","behavior.target"]})
}
async function assertOptionsBinding(){
  await assertKind("Navigation")
  assert.equal(await picker("Action").innerText(),"Change Menu")
  assert.equal(await picker("Target Screen").innerText(),"Options")
  assert.equal(await trigger().locator("dt").innerText(),"Trigger")
  assert.equal(await trigger().locator("dd").innerText(),"Activate")
  assert.equal(await trigger().locator("input, button, textarea, select, [role=combobox]").count(),0)
}
async function exerciseKindHistory(owner,command,label,originalTarget){
  await select(owner)
  const baseline=originalTarget?"Navigation":"Unassigned"
  await assertKind(baseline)
  if(originalTarget)assert.equal(await picker("Target Screen").innerText(),originalTarget)
  const before=await lease.store()
  const assigned=await commit("Assign "+label+" to "+owner,"behavior",()=>choose(picker("Action"),label))
  assert.deepEqual(assigned.overrides,{...before.overrides,[owner]:{...before.overrides[owner],
    "behavior.action":command,"behavior.trigger":"activate"}})
  await assertKind("Command")
  assert.equal(await picker("Action").innerText(),label)
  assert.equal(await trigger().locator("dd").innerText(),"Activate")
  assert.equal(await picker("Target Screen").count(),0)
  await cancelAssignment([owner],true)

  const beforeReset=originalTarget?await commit("Unassign the stock Action on "+owner,"behavior",
    ()=>choose(picker("Action"),"Unassigned")):assigned
  const undoKind=originalTarget?"Unassigned":"Command"
  await assertKind(undoKind)
  assert.equal(await picker("Target Screen").count(),0)
  if(originalTarget){
    assert.deepEqual(beforeReset.overrides,{...before.overrides,[owner]:{...before.overrides[owner],"behavior.action":null}})
    assert.equal(await trigger().count(),0)
  }
  const resetAction=()=>button(actions(),"Reset Action to Original").click()
  const reset=await commit("Reset Action to Original on "+owner,"reset",resetAction)
  assert.deepEqual(reset.overrides,before.overrides)
  await assertKind(baseline)
  const undone=await commit("Undo Action Reset on "+owner,"reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(undone.overrides,beforeReset.overrides)
  await assertKind(undoKind)
  const redone=await commit("Redo Action Reset on "+owner,"reset",()=>button(page,"Redo").click())
  assert.deepEqual(redone.overrides,before.overrides)
  assert.deepEqual(redone.hierarchy,before.hierarchy)
  assert.deepEqual(redone.sharedDesigns,before.sharedDesigns)
  await assertKind(baseline)
  if(originalTarget)assert.equal(await picker("Target Screen").innerText(),originalTarget)
  else assert.equal(await trigger().count(),0)
  recordKind("Binding Kind follows the saved command and contextual Action history",owner,
    ["control","effective-value","read-only","single-commit","scoped-reset","undo-redo","sibling-preserved"],
    {baseline,command,undoKind,resetRevision:reset.revision,redoRevision:redone.revision})
}
async function activate(id,pointer=false){
  await select(id);const point=await ownerPoint(id),before=await lease.journal()
  await setPreview(true)
  const first=await designRaster(page)
  await page.mouse.click(point.x,point.y)
  await until(async()=>await canvas().getAttribute("data-focused-row")===id,"Focus measured geometry "+id)
  assert.notEqual(await designRaster(page),first);assert.equal(await tab(main).getAttribute("aria-selected"),"true")
  await canvas().press("ArrowDown")
  await until(async()=>await canvas().getAttribute("data-focused-row")!==id,"Leave visual focus")
  await canvas().press("ArrowUp")
  await until(async()=>await canvas().getAttribute("data-focused-row")===id,"Return visual focus")
  if(pointer)await page.mouse.dblclick(point.x,point.y)
  else await canvas().press("Space")
  await until(async()=>await tab(target).getAttribute("aria-selected")==="true","Open exactly the registered Design screen")
  assert.equal(await tab(target).count(),1);assert.deepEqual(await lease.journal(),before)
  await tree(main).click();await setPreview(false)
  record("Pointer focus, keyboard traversal and isolated activation",{owner:id,method:pointer?"double click":"Space"})
}
async function numeric(id,field,label,value){
  await tree(id).click();await inspector("Properties")
  await page.getByLabel("Search Properties").fill(label)
  const input=page.locator('[data-property-id="'+field+'"]:visible input').first()
  assert.notEqual(Number(await input.inputValue()),value,"Fixture must change the effective "+field)
  await input.fill(String(value));await commit("Set "+id+" "+field,"set",()=>input.press("Enter"))
}
async function permission(id,label,key,scope){
  await tree(id).click();await inspector("Properties")
  const properties=page.getByRole("region",{name:"Selected properties"})
  await properties.getByLabel("Search Properties").fill(label)
  const control=properties.getByRole("switch",{name:label,exact:true})
  assert.equal(await control.getAttribute("aria-checked"),"true")
  const changed=await commit("Disable "+label+" for "+id,"set",()=>control.click())
  assert.equal(changed.overrides[id][key],0);await orderHas(id,false)
  await commit("Reset "+label+" for "+id,"reset",()=>button(properties,"Reset "+label+" to "+scope).click())
  await orderHas(id,true);record("Interaction permission and contextual Reset",{owner:id,field:key})
}
async function focusedOpacity(id,baseline){
  await tree(id).click();await inspector("Properties")
  const properties=page.getByRole("region",{name:"Selected properties"})
  await properties.getByLabel("Search Properties").fill("Appearance States")
  await choose(properties.getByRole("combobox",{name:"State",exact:true}),"Focused")
  const field="state.focused.surface.opacity"
  const control=properties.locator('[data-property-id="'+field+'"] input').first()
  const point=await ownerPoint(id),normal=await designRaster(page)
  const prior=await lease.store()
  async function focusRaster(matches){
    await setPreview(true)
    await page.mouse.click(point.x,point.y)
    await until(async()=>await canvas().getAttribute("data-focused-row")===id,"Focus "+id)
    const observed=await until(async()=>{
      const raster=await designRaster(page)
      return matches(raster) && raster
    },"Focused opacity raster for "+id)
    await setPreview(false)
    await until(async()=>await designRaster(page)===normal,"Restore Normal raster of "+id)
    return observed
  }
  const original=await focusRaster(()=>true)
  await control.fill("64")
  const changed=await commit("Set Focused Opacity on "+id,"set",()=>control.press("Enter"))
  assert.deepEqual(changed.overrides,{...prior.overrides,[id]:{...prior.overrides[id],[field]:0.64}})
  const dimmed=await focusRaster(raster=>raster!==normal && raster!==original)
  const undone=await commit("Undo Focused Opacity on "+id,"set",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(undone.overrides,prior.overrides)
  await focusRaster(raster=>raster===original)
  await commit("Redo Focused Opacity on "+id,"set",()=>button(page,"Redo").click())
  await focusRaster(raster=>raster===dimmed)
  const restored=await commit("Reset Focused Opacity on "+id,"reset",
    ()=>button(properties,"Reset Focused Opacity to "+baseline).click())
  assert.deepEqual(restored.overrides,prior.overrides)
  await focusRaster(raster=>raster===original)
  record("Bound visual focus changes only the sampled opacity",{id:"property-observations",owner:id,
    field:"surface.opacity",state:"focused",scope:"instance",baseline,original,dimmed,
    verified:["control","effective-value","setter","design","single-commit","scoped-reset","undo-redo","sibling-preserved"]})
}
async function artworkInsets(id,baseline){
  await tree(id).click();await inspector("Properties")
  const properties=()=>page.getByRole("region",{name:"Selected properties"})
  const search=()=>properties().getByLabel("Search Properties")
  await search().fill("Hit Area")
  const mode=()=>properties().getByRole("combobox",{name:"Hit Area",exact:true})
  assert.equal(await mode().innerText(),"Element Bounds")
  await mode().click()
  assert.equal(await page.getByRole("option",{name:"Source",exact:true}).count(),0)
  await commit("Use the bound artwork's Insets","set",()=>page.getByRole("option",{name:"Insets",exact:true}).click())
  const rectangle=async()=>{const box=await page.locator(".design-hit-region").boundingBox();assert.ok(box);return box}
  const centre=box=>({x:box.x+box.width/2,y:box.y+box.height/2})
  const originalBox=await rectangle(),former=centre(originalBox)
  const edges=Object.entries({Left:85,Top:8,Right:10,Bottom:8})
  for(const [edge,value] of edges)await numeric(id,"input.inset"+edge,"Hit Inset "+edge,value)
  const insetBox=await rectangle(),inside=centre(insetBox)
  assert.ok(insetBox.width<originalBox.width && insetBox.height<originalBox.height,"All four edges shrink the measured hit rectangle")
  const effective=(await lease.store()).overrides[id]
  for(const [edge,value] of edges)assert.equal(effective["input.inset"+edge],value)
  if(id!==logo){
    const saved=await lease.journal()
    await editor.close();await open()
    assert.deepEqual(await lease.journal(),saved)
    await tree(id).click()
    const reopened=centre(await rectangle())
    assert.ok(Math.hypot(inside.x-reopened.x,inside.y-reopened.y)<1,"The rotated rectangle reopens at the same position")
  }
  await setPreview(true)
  await page.mouse.dblclick(former.x,former.y)
  assert.equal(await tab(main).getAttribute("aria-selected"),"true","The former centre is outside the authored hit rectangle")
  await page.mouse.dblclick(inside.x,inside.y)
  await until(async()=>await tab(target).getAttribute("aria-selected")==="true","The transformed inset rectangle opens Options")
  await tree(main).click();await setPreview(false)
  await tree(id).click();await inspector("Properties")
  for(const [edge,value] of edges){
    const label="Hit Inset "+edge,field="input.inset"+edge
    await search().fill(label)
    const restored=await commit("Restore "+label,"reset",()=>button(properties(),"Reset "+label+" to "+baseline).click())
    assert.equal(restored.overrides[id]?.[field],undefined)
    const undone=await commit("Undo "+label+" Reset","reset",()=>button(page,"Undo").click(),-1)
    assert.equal(undone.overrides[id][field],value)
    const redone=await commit("Redo "+label+" Reset","reset",()=>button(page,"Redo").click())
    assert.equal(redone.overrides[id]?.[field],undefined)
  }
  await search().fill("Hit Area")
  await commit("Restore the artwork's Element Bounds","reset",()=>button(properties(),"Reset Hit Area to "+baseline).click())
  assert.equal(await mode().innerText(),"Element Bounds")
  record("Former and current hit locations on bound artwork",{owner:id,former,inside,baseline})
  for(const field of ["input.hitBounds",...edges.map(([edge])=>"input.inset"+edge)])
    record("Edited and restored the bound artwork's hit rectangle",{id:"property-observations",owner:id,field,state:"normal",scope:"instance",
      verified:["control","effective-value","setter","design","single-commit","scoped-reset",
        ...(field!=="input.hitBounds"?["undo-redo"]:[]),...(id!==logo?["reopen"]:[])],
      ...(field==="input.hitBounds" && {options:["Element Bounds","Insets"]})})
}
async function insert(label){
  await tree(main).click();await button(page,"Add Element").click()
  const state=await commit("Insert "+label,"insert",()=>elementOption(page,label).click())
  return state.history.at(-1).element
}
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const definition=()=>page.getByRole("region",{name:"Shared Design Properties"})
const colourPanel=()=>page.locator('[data-slot="color-picker-panel"]:visible')
const hex=()=>colourPanel().getByRole("textbox",{name:"Hex",exact:true})
const hexString=rgba=>rgba.map(value=>value.toString(16).padStart(2,"0")).join("").toUpperCase()

async function inspectHover(panel,label){
  await panel().getByLabel("Search Properties").fill("Appearance States")
  const state=panel().getByRole("combobox",{name:"State",exact:true})
  if(await state.innerText()!=="Hovered")await choose(state,"Hovered")
  await button(panel(),label).waitFor()
}
async function selectProperties(owner){
  await tree(owner).click();await inspector("Properties")
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","Selected "+owner)
}
async function sampleHover(state){
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:state,exact:true}).click()
  await canvas().evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  return designRaster(page)
}
async function paintedHover(owner){
  await selectProperties(owner)
  const raster=await sampleHover("Hovered")
  await sampleHover("Normal")
  return raster
}
async function enterColour(panel,label,rgba){
  await button(panel(),label).click()
  await hex().fill(hexString(rgba))
  await hex().press("Enter")
  if(await hex().isVisible())await hex().press("Escape")
  await colourPanel().waitFor({state:"hidden"})
}
async function invalidColour(panel,label,paint,draft){
  const saved=await lease.journal()
  await button(panel(),label).click()
  await hex().fill(hexString(draft))
  const preview=await until(async()=>{
    const raster=await designRaster(page)
    return raster!==paint && raster
  },"Preview "+label+" before saving")
  assert.deepEqual(await lease.journal(),saved)
  await hex().fill("#G")
  await hex().press("Enter")
  assert.equal(await hex().getAttribute("aria-invalid"),"true",label)
  assert.deepEqual(await lease.journal(),saved)
  assert.equal(await designRaster(page),preview,"Invalid input preserves the last valid preview")
  await hex().press("Escape")
  if(await hex().isVisible())await hex().press("Escape")
  await colourPanel().waitFor({state:"hidden"})
  assert.deepEqual(await lease.journal(),saved)
  await until(async()=>await designRaster(page)===paint,"Escape restores the saved "+label)
  return preview
}
async function linkDesign(source,instance,name){
  await selectProperties(source)
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByRole("textbox",{name:"New Design Name",exact:true}).fill(name)
  const created=await commit("Create "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  await button(page,"Return to Properties").click()
  for(const owner of [source,instance]){
    await selectProperties(owner)
    await properties().getByLabel("Search Properties").fill("")
    const choice=page.getByRole("combobox",{name:"Shared Design",exact:true})
    await choice.fill(name)
    await page.getByRole("option",{name,exact:true}).click()
    const linked=await commit("Link "+owner+" to "+name,"shared-apply",()=>button(page,"Apply Shared Design").click())
    assert.equal(linked.overrides[owner]["core.shared"],design)
  }
  return design
}
async function colourReadout(panel,field,label){
  await inspectHover(panel,label)
  const row=panel().locator('[data-property-id="'+field+'"]')
  return row.locator("[data-colour-value]").evaluate(value=>({
    origin:value.closest("[data-property-id]").dataset.origin,
    hex:value.textContent,
    opacity:value.nextElementSibling?.textContent,
  }))
}
function expectedColour(rgba,origin){
  return {origin,hex:"#"+hexString(rgba).slice(0,6),opacity:Math.round(rgba[3]*10000/255)/100+"%"}
}
async function verifyColour(owner,field,label,rgba,origin){
  await selectProperties(owner)
  assert.deepEqual(await colourReadout(properties,field,label),expectedColour(rgba,origin))
}
async function enterDefinition(){
  await properties().getByLabel("Search Properties").fill("")
  await button(properties(),"Edit Shared").click()
  await definition().waitFor()
}
async function leaveDefinition(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  await properties().waitFor()
}
async function hoveredColourPair({source,instance,name,field,label,shared,local}){
  const owners=[source,instance],key="state.hovered."+field
  evidence.step="Prepare "+label+" on the two bound owners"
  for(const owner of owners){
    await select(owner)
    if(await picker("Action").innerText()==="Unassigned")await assign(owner)
  }
  const design=await linkDesign(source,instance,name)
  async function ownerSamples(expected){
    const samples={}
    for(const owner of owners){
      await selectProperties(owner)
      const readout=await colourReadout(properties,key,label),raster=await paintedHover(owner)
      samples[owner]={readout,raster}
    }
    if(expected)assert.deepEqual(samples,expected)
    return samples
  }
  const originals=await ownerSamples()
  const before=await lease.store()
  assert.equal(before.sharedDesigns[design].baseline[key],undefined,"The definition begins without a sparse Hovered colour")
  await enterDefinition()
  const initialReadout=await colourReadout(definition,key,label)
  assert.equal(initialReadout.origin,"Inherited")
  const normal=await designRaster(page)
  const originalPaint=await sampleHover("Hovered")
  assert.equal(originalPaint,originals[instance].raster)
  evidence.step="Preview and cancel shared "+label
  const preview=await invalidColour(definition,label,originalPaint,shared)
  assert.deepEqual(await colourReadout(definition,key,label),initialReadout)

  const stored=await commit("Set shared "+label,"shared-set",()=>enterColour(definition,label,shared))
  assert.deepEqual(stored.overrides,before.overrides)
  assert.deepEqual(stored.sharedDesigns,{...before.sharedDesigns,[design]:{...before.sharedDesigns[design],
    fields:{...before.sharedDesigns[design].fields,[key]:shared}}})
  const sharedReadout=expectedColour(shared,"Shared Design")
  assert.deepEqual(await colourReadout(definition,key,label),sharedReadout)
  await until(async()=>await designRaster(page)===preview,"Shared Hovered paint matches the cancelled draft")
  assert.equal(await sampleHover("Normal"),normal,"Shared Hovered paint leaves Normal unchanged")
  await leaveDefinition()
  const sharedSamples=await ownerSamples()
  for(const owner of owners){
    assert.deepEqual(sharedSamples[owner].readout,sharedReadout)
    assert.notEqual(sharedSamples[owner].raster,originals[owner].raster,"The shared Hovered value paints "+owner)
  }
  await enterDefinition()
  await inspectHover(definition,label)
  const reset=await commit("Reset shared "+label+" to Creation Defaults","shared-reset",
    ()=>button(definition(),"Reset "+label+" to Creation Defaults").click())
  assert.deepEqual(reset.sharedDesigns,before.sharedDesigns)
  assert.deepEqual(reset.overrides,before.overrides)
  assert.deepEqual(await colourReadout(definition,key,label),initialReadout)
  await leaveDefinition()
  await ownerSamples(originals)
  for(const [action,delta,journal,samples] of [["Undo",-1,stored,sharedSamples],["Redo",1,reset,originals],["Undo",-1,stored,sharedSamples]]){
    const state=await commit(action+" shared "+label+" Reset","shared-reset",()=>button(page,action).click(),delta)
    assert.deepEqual(state.sharedDesigns,journal.sharedDesigns)
    assert.deepEqual(state.overrides,before.overrides)
    await ownerSamples(samples)
  }
  const inherited=Object.fromEntries(owners.map(owner=>[owner,sharedSamples[owner].raster]))
  record("Shared Hovered draft, Creation Defaults and history update both inheritors",{field:key,design,
    originals,preview,sharedSamples,setRevision:stored.revision,resetRevision:reset.revision})

  for(const [index,owner] of owners.entries()){
    const peer=owners[1-index]
    evidence.step="Exercise independent "+label+" on "+owner
    await verifyColour(owner,key,label,shared,"Shared Design")
    const normal=await designRaster(page)
    assert.equal(await sampleHover("Hovered"),inherited[owner])
    await invalidColour(properties,label,inherited[owner],local)
    const prior=await lease.store()
    const edited=await commit("Override "+label+" on "+owner,"set",()=>enterColour(properties,label,local))
    assert.deepEqual(edited.overrides,{...prior.overrides,[owner]:{...prior.overrides[owner],[key]:local}})
    assert.deepEqual(edited.sharedDesigns,prior.sharedDesigns)
    const ownPaint=await designRaster(page)
    assert.notEqual(ownPaint,inherited[owner])
    assert.equal(await sampleHover("Normal"),normal,"Normal paint ignores the Hovered edit")
    assert.equal(await paintedHover(peer),inherited[peer],"The peer keeps its inherited paint")

    await select(owner)
    const unbound=await commit("Clear Action with "+label+" authored on "+owner,"behavior",
      ()=>choose(picker("Action"),"Unassigned"))
    assert.deepEqual(unbound.overrides[owner][key],local,"Clear preserves the dormant sparse state value")
    assert.deepEqual(unbound.sharedDesigns,prior.sharedDesigns)
    await orderHas(owner,false)
    assert.equal(await picker("Action").innerText(),"Unassigned")
    assert.equal(await trigger().count(),0)
    assert.equal(await picker("Target Screen").count(),0)
    await selectProperties(owner)
    await properties().getByLabel("Search Properties").fill("Appearance States")
    await properties().getByRole("combobox",{name:"State",exact:true}).waitFor({state:"hidden"})
    assert.equal(await designRaster(page),normal,"An unbound owner continues painting its normal value")
    await assign(owner)
    await verifyColour(owner,key,label,local,"Instance Override")
    assert.equal(await paintedHover(owner),ownPaint,"Reassignment recovers the persisted Hovered paint")

    const restored=await commit("Reset "+label+" to Shared on "+owner,"reset",async()=>{
      await button(properties(),"Reset "+label).click()
      await page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click()
    })
    assert.equal(restored.overrides[owner]["core.shared"],design)
    assert.equal(restored.overrides[owner][key],undefined)
    assert.deepEqual(restored.sharedDesigns,prior.sharedDesigns)
    await verifyColour(owner,key,label,shared,"Shared Design")
    assert.equal(await paintedHover(owner),inherited[owner])
    await commit("Undo Reset to Shared on "+owner,"reset",()=>button(page,"Undo").click(),-1)
    assert.equal(await paintedHover(owner),ownPaint)
    await commit("Redo Reset to Shared on "+owner,"reset",()=>button(page,"Redo").click())
    assert.equal(await paintedHover(owner),inherited[owner])
    if(owner===instance){
      const undone=await commit("Retain the authored local "+label+" for reopen","reset",()=>button(page,"Undo").click(),-1)
      assert.deepEqual(undone.overrides[owner][key],local)
    }
  }
  return {source,instance,field,key,label,shared,local,design,inherited}
}
async function reopenHover(probes){
  evidence.step="Capture the complete authored scene before reopening"
  const bytes=await lease.journal()
  // The raster covers the whole scene. Sample after both colour pairs have
  // completed, so each reopened capture compares to the same saved journal.
  const beforeReopen={}
  for(const {source,instance} of probes){
    beforeReopen[source]=await paintedHover(source)
    beforeReopen[instance]=await paintedHover(instance)
  }
  assert.deepEqual(await lease.journal(),bytes)
  record("Captured the four Hovered samples on the final revision",{beforeReopen})
  evidence.step="Reopen the shared and independent Hovered colour values"
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),bytes)
  for(const probe of probes){
    for(const [owner,colour,origin] of [[probe.source,probe.shared,"Shared Design"],[probe.instance,probe.local,"Instance Override"]]){
      await verifyColour(owner,probe.key,probe.label,colour,origin)
      const reopenedRaster=await paintedHover(owner)
      assert.equal(reopenedRaster,beforeReopen[owner],"Reopen restores "+probe.label+" for "+owner)
      record("Hover paint, linked scope, invalid input and recovered Action binding",{
        id:"property-observations",owner,field:probe.field,state:"hovered",scope:"instance",shared:probe.design,
        inheritedRaster:probe.inherited[owner],reopenedRaster,
        verified:["control","effective-value","setter","preview","design","single-commit","scoped-reset",
          "invalid-recovery","cancel","undo-redo","reopen","sibling-preserved"],
      })
      await select(owner)
      await assertOptionsBinding()
      for(const field of ["behavior.action","behavior.target","behavior.trigger"]){
        record("Visual Action clears and reopens with its registered binding",{
          id:"property-observations",owner,field,state:"normal",scope:"instance",
          verified:field==="behavior.trigger"?["control","effective-value","read-only","reopen"]:
            ["control","effective-value","setter","design","single-commit","cancel","reopen","sibling-preserved"],
        })
      }
    }
    await selectProperties(probe.source)
    await enterDefinition()
    assert.deepEqual(await colourReadout(definition,probe.key,probe.label),expectedColour(probe.shared,"Shared Design"))
    await leaveDefinition()
    record("Edited shared Hovered paint and observed both bound inheritors",{
      id:"property-observations",owner:probe.source,field:probe.field,state:"hovered",scope:"shared-definition",
      shared:probe.design,inheritors:[probe.source,probe.instance],verified:["control","effective-value","preview","invalid-recovery",
        "cancel","setter","design","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved"],
    })
  }
}
try{
  await open()
  await until(async()=>await designRaster(page)===stock,"Original stock raster")
  evidence.stockRaster=stock
  await select(logo);await orderHas(logo,false)
  const point=await ownerPoint(logo),original=await lease.journal()
  await setPreview(true);await page.mouse.dblclick(point.x,point.y)
  assert.equal(await tab(main).getAttribute("aria-selected"),"true");assert.deepEqual(await lease.journal(),original)
  await setPreview(false);record("Unassigned stock artwork has no activation")
  await assign(logo);await activate(logo);await focusedOpacity(logo,"Original");await artworkInsets(logo,"Original")
  await permission(logo,"Focusable","focus.eligible","Original")
  await select(logo)
  await commit("Reset stock Logo Action","reset",()=>button(actions(),"Reset Action to Original").click())
  await assertKind("Unassigned")
  await orderHas(logo,false)
  await exerciseKindHistory(logo,"MENUACTION_SUBTITLES","Toggle Subtitles")
  const clone=await commit("Duplicate stock artwork","duplicate",()=>tree(logo).press("Control+d"))
  const image=clone.history.at(-1).element
  await numeric(image,"layout.x","Location",325)
  await numeric(image,"layout.y","Location",315)
  await numeric(image,"transform.rotation","Rotation",27)
  await assign(image);await activate(image,true);await focusedOpacity(image,"Creation Defaults");await artworkInsets(image,"Creation Defaults")
  await permission(image,"Runtime Enabled","runtime.enabled","Creation Defaults")
  await exerciseKindHistory(heading,"MENUACTION_LEGENDS","Toggle Map Legend")
  await assign(heading);await activate(heading,true);await focusedOpacity(heading,"Original")
  await permission(heading,"Runtime Enabled","runtime.enabled","Original")
  const text=await insert("Text")
  await numeric(text,"layout.x","Location",205);await numeric(text,"layout.y","Location",285)
  await assign(text);await activate(text);await focusedOpacity(text,"Creation Defaults")
  await permission(text,"Focusable","focus.eligible","Creation Defaults")
  const blank=await insert("Image");await assign(blank,false)
  await select(text)
  await commit("Clear Text Action","behavior",()=>choose(picker("Action"),"Unassigned"))
  await orderHas(text,false)
  await commit("Undo clearing Text","behavior",()=>button(page,"Undo").click(),-1)
  await orderHas(text,true)
  await commit("Redo clearing Text","behavior",()=>button(page,"Redo").click())
  await orderHas(text,false)
  async function mixedSelection(){
    await select(heading);await tree(text).click({modifiers:["Control"]})
    await inspector("Actions")
    await until(async()=>await picker("Action").innerText()==="Mixed","Mixed typed visual Actions")
  }
  await mixedSelection()
  await cancelAssignment([heading,text],true)
  await choose(picker("Action"),"Change Menu")
  const mixed=await commit("Assign one registered destination to Heading and Text","behavior",()=>choose(picker("Target Screen"),"Quit Game"))
  for(const id of [heading,text])assert.equal(mixed.overrides[id]["behavior.target"],"MENUPAGE_EXIT")
  const reset=await commit("Reset both typed visual Actions to their own baselines","reset",()=>button(actions(),"Reset Action to Each Baseline").click())
  for(const id of [heading,text])assert.equal(reset.overrides[id]?.["behavior.target"],undefined)
  await commit("Undo mixed source and creation Reset","reset",()=>button(page,"Undo").click(),-1)
  const recovered=await commit("Undo changing both visual destinations","behavior",()=>button(page,"Undo").click(),-1)
  assert.equal(recovered.overrides[heading]["behavior.target"],target)
  assert.equal(recovered.overrides[text]?.["behavior.target"],undefined)
  await select(heading)
  await commit("Lock Heading","lock",()=>tree(heading).locator("..").getByRole("button",{name:/^Lock Element/}).click())
  await mixedSelection()
  const locked=await lease.journal()
  assert.equal(await picker("Action").isDisabled(),true)
  assert.deepEqual(await lease.journal(),locked)
  await select(heading)
  await commit("Unlock Heading","lock",()=>tree(heading).locator("..").getByRole("button",{name:/^Unlock Element/}).click())
  record("Mixed source and authored Actions, individual baselines and locked selection verified")
  for(const id of [main+"/backdrop",main+"/cursor"]){
    await select(id);assert.equal(await picker("Action").count(),0)
  }
  await select(main+"/entry/0")
  assert.equal(await picker("Action").innerText(),"Change Menu")
  assert.equal(await picker("Target Screen").innerText(),"Start Game")
  record("Decorative groups retain their roles and Start Game retains its own assigned destination")
  for(const {owner,label} of sourceRows)await exerciseKindHistory(owner,"MENUACTION_SUBTITLES","Toggle Subtitles",label)
  const saved=await lease.journal(),raster=await designRaster(page)
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),saved)
  await until(async()=>await designRaster(page)===raster,"Reconnect restores complete Design raster")
  for(const id of [image,heading])await orderHas(id,true)
  for(const id of [logo,text,blank])await orderHas(id,false)
  for(const {owner,label} of [...sourceRows,{owner:heading,label:"Options"},{owner:logo}]){
    await select(owner)
    const expected=label?"Navigation":"Unassigned"
    await assertKind(expected)
    if(label)assert.equal(await picker("Target Screen").innerText(),label)
    else assert.equal(await picker("Target Screen").count(),0)
    assert.deepEqual(await lease.journal(),saved)
    recordKind("Reconnect restores the effective Binding Kind",owner,["control","effective-value","read-only","reopen"],
      {kind:expected,target:label,revision:JSON.parse(saved).revision})
  }
  await select(image);assert.equal(await picker("Target Screen").innerText(),"Options")
  record("Reconnect restores bindings, eligible geometry and original type")
  const imageHover=await hoveredColourPair({source:logo,instance:image,name:"Hovered Artwork",
    field:"image.tint",label:"Hovered Image Tint",shared:[50,190,121,238],local:[212,87,152,200]})
  const textHover=await hoveredColourPair({source:heading,instance:text,name:"Hovered Lettering",
    field:"text.color",label:"Hovered Text Colour",shared:[91,212,177,255],local:[234,110,77,218]})
  await reopenHover([imageHover,textHover])
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"visual-actions-failure.png")})
  }
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
