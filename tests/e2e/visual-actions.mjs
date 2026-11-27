import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-interaction")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",heading=main+"/heading",target="MENUPAGE_OPTIONS"
const stock=stockMainMenuRaster
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const tab=id=>page.locator('[role="tab"][data-screen-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const inspector=name=>page.getByRole("tab",{name,exact:true}).click()
const actions=()=>page.getByRole("region",{name:"Selected actions"})
const picker=name=>actions().getByRole("combobox",{name,exact:true})
const record=(action,extra={})=>evidence.checks.push({action,...extra})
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
async function cancelAssignment(owners,openList){
  const action=picker("Action"),target=picker("Target Screen")
  const previous=await actions().innerText(),raw=await lease.journal(),raster=await designRaster(page)
  const order=await canvas().getAttribute("data-focus-order")
  evidence.step="Cancel an unfinished Change Menu assignment for "+owners.join(", ")
  await choose(action,"Change Menu")
  const pending=actions().getByText("Choose a target to assign this Action.",{exact:true})
  await pending.waitFor()
  if(openList){
    await target.click();await page.keyboard.press("Escape")
    await page.getByRole("listbox").waitFor({state:"hidden"})
    assert.ok(await pending.isVisible(),"Closing the target list retains the unfinished assignment")
    await until(()=>target.evaluate(node=>document.activeElement===node),"Return focus to Target Screen")
  }else await action.focus()
  await page.keyboard.press("Escape")
  await until(async()=>await actions().innerText()===previous,"Restore the previous Actions inspector")
  await until(()=>action.evaluate(node=>document.activeElement===node),"Return focus to Action")
  assert.deepEqual(await lease.journal(),raw)
  assert.equal(await canvas().getAttribute("data-focus-order"),order)
  assert.equal(await designRaster(page),raster)
  record("Escape restores the prior binding and focus",{owners,openList,raster,revision:JSON.parse(raw).revision})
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
  await cancelAssignment([id],id===logo || id===heading)
  const raw=await lease.store(),raster=await designRaster(page)
  await choose(picker("Action"),"Change Menu")
  await picker("Target Screen").click()
  assert.equal(await page.getByRole("option",{name:"Audio Setup",exact:true}).count(),0)
  assert.deepEqual(await lease.store(),raw)
  const state=await commit("Assign Options to "+id,"behavior",()=>page.getByRole("option",{name:"Options",exact:true}).click())
  assert.deepEqual(state.overrides[id],{...raw.overrides[id],"behavior.action":"MENUACTION_CHANGEMENU","behavior.target":target,"behavior.trigger":"activate"})
  assert.deepEqual(state.hierarchy,raw.hierarchy)
  await until(async()=>await designRaster(page)===raster,"Binding preserves complete raster")
  await orderHas(id,present)
  record("Binding preserves visual and typed registered target",{owner:id,raster,drawable:present,fields:["behavior.action","behavior.trigger","behavior.target"]})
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
  const centre=async()=>{const b=await page.locator(".design-hit-region").boundingBox();assert.ok(b);return {x:b.x+b.width/2,y:b.y+b.height/2}}
  const former=await centre()
  await numeric(id,"input.insetLeft","Hit Inset Left",85)
  const inside=await centre()
  if(id!==logo){
    const saved=await lease.journal()
    await editor.close();await open()
    assert.deepEqual(await lease.journal(),saved)
    await tree(id).click()
    const reopened=await centre()
    assert.ok(Math.hypot(inside.x-reopened.x,inside.y-reopened.y)<1,"The rotated rectangle reopens at the same position")
  }
  await setPreview(true)
  await page.mouse.dblclick(former.x,former.y)
  assert.equal(await tab(main).getAttribute("aria-selected"),"true","The former centre is outside the authored hit rectangle")
  await page.mouse.dblclick(inside.x,inside.y)
  await until(async()=>await tab(target).getAttribute("aria-selected")==="true","The transformed inset rectangle opens Options")
  await tree(main).click();await setPreview(false)
  await tree(id).click();await inspector("Properties")
  await search().fill("Hit Inset Left")
  await commit("Restore the artwork's left inset","reset",()=>button(properties(),"Reset Hit Inset Left to "+baseline).click())
  const undone=await commit("Undo the hit inset Reset","reset",()=>button(page,"Undo").click(),-1)
  assert.equal(undone.overrides[id]["input.insetLeft"],85)
  await commit("Redo the hit inset Reset","reset",()=>button(page,"Redo").click())
  await search().fill("Hit Area")
  await commit("Restore the artwork's Element Bounds","reset",()=>button(properties(),"Reset Hit Area to "+baseline).click())
  assert.equal(await mode().innerText(),"Element Bounds")
  record("Former and current hit locations on bound artwork",{owner:id,former,inside,baseline})
  for(const field of ["input.hitBounds","input.insetLeft"])
    record("Edited and restored the bound artwork's hit rectangle",{id:"property-observations",owner:id,field,state:"normal",scope:"instance",
      verified:["control","effective-value","setter","design","single-commit","scoped-reset",
        ...(field==="input.insetLeft"?["undo-redo"]:[]),...(id!==logo?["reopen"]:[])],
      ...(field==="input.hitBounds" && {options:["Element Bounds","Insets"]})})
}
async function insert(label){
  await tree(main).click();await button(page,"Add Element").click()
  const state=await commit("Insert "+label,"insert",()=>elementOption(page,label).click())
  return state.history.at(-1).element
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
  await assign(logo);await activate(logo);await artworkInsets(logo,"Original")
  await permission(logo,"Focusable","focus.eligible","Original")
  await select(logo)
  await commit("Reset stock Logo Action","reset",()=>button(actions(),"Reset Action to Original").click())
  await orderHas(logo,false)
  await commit("Assign a command to Logo","behavior",()=>choose(picker("Action"),"Toggle Subtitles"))
  await cancelAssignment([logo],true)
  await commit("Restore the unassigned Logo","behavior",()=>button(page,"Undo").click(),-1)
  const clone=await commit("Duplicate stock artwork","duplicate",()=>tree(logo).press("Control+d"))
  const image=clone.history.at(-1).element
  await numeric(image,"layout.x","Location",325)
  await numeric(image,"layout.y","Location",315)
  await numeric(image,"transform.rotation","Rotation",27)
  await assign(image);await activate(image,true);await artworkInsets(image,"Creation Defaults")
  await permission(image,"Runtime Enabled","runtime.enabled","Creation Defaults")
  await assign(heading);await activate(heading,true)
  await permission(heading,"Runtime Enabled","runtime.enabled","Original")
  const text=await insert("Text")
  await numeric(text,"layout.x","Location",205);await numeric(text,"layout.y","Location",285)
  await assign(text);await activate(text)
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
  const saved=await lease.journal(),raster=await designRaster(page)
  await editor.close();await open()
  assert.deepEqual(await lease.journal(),saved)
  await until(async()=>await designRaster(page)===raster,"Reconnect restores complete Design raster")
  for(const id of [image,heading])await orderHas(id,true)
  for(const id of [logo,text,blank])await orderHas(id,false)
  await select(image);assert.equal(await picker("Target Screen").innerText(),"Options")
  record("Reconnect restores bindings, eligible geometry and original type")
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
