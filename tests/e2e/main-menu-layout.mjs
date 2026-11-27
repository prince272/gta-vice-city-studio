import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"main-menu-layout-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence), lease=privateAuthoringLease(output,"main-menu-layout")
const main="MENUPAGE_START_MENU", [start,options,quit]=[0,1,2].map(slot=>`${main}/entry/${slot}`)
const frame=`${main}/backdrop/frame/left`
const origin="First Row Origin", borders="Keep Background Borders Clear"
const [firstX,firstY,spacing,margin]=["First Row X","First Row Y","Row Spacing","Text Margin"]
let page
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const input=name=>panel().getByLabel(name,{exact:true})
const picker=name=>panel().getByRole("combobox",{name,exact:true})
const borderSwitch=()=>panel().getByRole("switch",{name:borders,exact:true})
const read=lease.store
const observe=(action,details={})=>evidence.checks.push({action,...details})

async function connect(){
  page=await editor.launch(profile)
  await lease.connect(page)
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await canvas().waitFor()
}

async function inspect(id,query=""){
  if(id===frame && await tree(`${main}/backdrop`).getAttribute("aria-expanded")==="false")
    await tree(`${main}/backdrop`).locator(".disclosure").click()
  await tree(id).click()
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await panel().getByLabel("Search Properties").fill(query)
  if(id===main && query===""){
    const toggle=button(panel(),origin)
    if(await toggle.getAttribute("aria-expanded")==="false")await toggle.click()
  }
}

async function setInspectorWidth(width){
  const current=(await panel().boundingBox()).width
  if(Math.abs(current-width)<=1)return
  const handle=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
  const x=handle.x+handle.width/2,y=handle.y+handle.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+current-width,y,{steps:6})
  await page.mouse.up()
  await until(async()=>Math.abs((await panel().boundingBox()).width-width)<=1,`${width}px Properties pane`)
}

async function checkSwitchLayout(field,label,modified,width,file){
  const row=panel().locator(`[data-property-id="${field}"]`)
  const resetLabel=`Reset ${label} to Original`
  const resetButton=button(row,resetLabel)
  const toggle=row.getByRole("switch",{name:label,exact:true})
  assert.equal(await toggle.isChecked(),modified)
  assert.equal(await resetButton.count(),modified?1:0)
  await row.scrollIntoViewIfNeeded()
  await panel().locator(".property-owner").hover()
  await page.getByRole("tooltip").waitFor({state:"hidden"})
  await row.scrollIntoViewIfNeeded()
  const geometry=await row.evaluate((element,resetLabel)=>{
    const box=element.getBoundingClientRect()
    const labelGroup=element.querySelector(".property-boolean-label").getBoundingClientRect()
    const label=element.querySelector('[data-slot="field-label"]'),range=document.createRange()
    range.selectNodeContents(label)
    const labelBox=label.getBoundingClientRect()
    const actionsNode=element.querySelector(".property-value-action")
    const actions=actionsNode.getBoundingClientRect(),text=range.getBoundingClientRect()
    const toggle=element.querySelector('[role="switch"]').getBoundingClientRect()
    const resetNode=element.querySelector(`button[aria-label="${resetLabel}"]`)
    const reset=resetNode?.getBoundingClientRect()
    const middle=rect=>rect.top+rect.height/2
    const edgeTarget=reset?document.elementFromPoint(reset.right-1,middle(reset)):null
    return {label:range.toString(),labelInset:labelBox.left-box.left,
      textEndSpace:labelGroup.right-text.right,labelGap:actions.left-labelGroup.right,
      labelAlignment:Math.abs(middle(labelGroup)-middle(toggle)),endSpace:box.right-toggle.right,
      resetGap:reset?toggle.left-reset.right:null,expectedResetGap:parseFloat(getComputedStyle(actionsNode).columnGap),
      resetAlignment:reset?Math.abs(middle(reset)-middle(toggle)):null,
      resetEdgeHit:reset?resetNode.contains(edgeTarget):null,resetSlot:resetNode?.dataset.slot,
      resetEdgeTarget:edgeTarget?.closest("[data-slot]")?.dataset.slot,
      panelWidth:element.closest('[aria-label="Selected properties"]').getBoundingClientRect().width}
  },resetLabel)
  if(file){
    assert.equal(await panel().getByLabel("Search Properties").inputValue(),"")
    await panel().screenshot({path:path.join(path.dirname(output),file),animations:"disabled"})
  }
  observe("Inspect switch row layout",{field,modified,file,...geometry})
  assert.equal(geometry.label,label)
  assert.ok(Math.abs(geometry.panelWidth-width)<=1 && Math.abs(geometry.labelInset)<=1 &&
    geometry.textEndSpace>=-1 && geometry.labelGap>=4 && geometry.labelAlignment<=1 &&
    Math.abs(geometry.endSpace)<=1,JSON.stringify(geometry))
  if(modified){
    assert.ok(geometry.resetGap>0 && Math.abs(geometry.resetGap-geometry.expectedResetGap)<=1 &&
      geometry.resetAlignment<=1 && geometry.resetEdgeHit,JSON.stringify(geometry))
    await resetButton.focus()
    await resetButton.press("Tab")
    assert.ok(await toggle.evaluate(node=>node===document.activeElement),"Tab follows Reset with the switch")
    await toggle.press("Shift+Tab")
    assert.ok(await resetButton.evaluate(node=>node===document.activeElement),"Shift+Tab returns to Reset")
  }
}

async function paint(revision){
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(revision),"painted revision "+revision)
}

async function transact(id,label,perform,step=1,fields){
  evidence.step=label
  const before=await read()
  await perform()
  const after=await until(async()=>{
    const saved=await read()
    assert.ok(saved.revision<=before.revision+1,"Expected one transaction")
    return saved.revision===before.revision+1 && saved
  },label)
  assert.equal(after.cursor,before.cursor+step)
  const event=after.history[Math.min(after.cursor,before.cursor)]
  assert.equal(event.element,id??event.element)
  const others=store=>Object.fromEntries(Object.entries(store??{}).filter(([key])=>key!==event.element))
  assert.deepEqual(others(after.overrides),others(before.overrides))
  assert.deepEqual(after.editor,before.editor)
  assert.deepEqual(after.originals,before.originals)
  const keys=[...new Set([...Object.keys(event.before),...Object.keys(event.after)])]
    .filter(field=>JSON.stringify(event.before[field])!==JSON.stringify(event.after[field]))
  if(fields)assert.deepEqual(keys,fields)
  await paint(after.revision)
  observe(label,{owner:event.element,revision:after.revision,fields:keys})
  return after
}

const write=(id,label,value,fields)=>transact(id,`Set ${label} to ${value}`,async()=>{
  const control=input(label)
  await control.fill(String(value))
  await control.press("Enter")
  await control.press("Tab")
},1,fields)
const reset=(id,label,fields)=>transact(id,`Reset ${label}`,()=>button(panel(),`Reset ${label} to Original`).click(),1,fields)
const undo=(id,fields)=>transact(id,"Undo",()=>button(page,"Undo").click(),-1,fields)
const redo=(id,fields)=>transact(id,"Redo",()=>button(page,"Redo").click(),1,fields)

async function choose(id,label,value){
  await inspect(id,label)
  await transact(id,`Choose ${value} for ${label}`,async()=>{
    const control=picker(label)
    await control.click()
    const list=await until(()=>control.getAttribute("aria-controls"),"picker list")
    await page.locator(`[id="${list}"]`).getByRole("option",{name:value,exact:true}).click()
  })
}

async function optionsAt(x,y){
  await until(async()=>Number(await canvas().getAttribute("data-options-x"))===x &&
    Number(await canvas().getAttribute("data-options-y"))===y,`Options at ${x}, ${y}`)
}

async function location(id,mode,x,y){
  await inspect(id,"Location")
  assert.equal((await picker("Placement").innerText()).trim(),mode)
  for(const [label,value] of [["X",x],["Y",y]]){
    await until(async()=>Number(await input(label).evaluate(node=>node.tagName==="OUTPUT"?node.textContent:node.value))===value,
      `${id} ${label} at ${value}`)
  }
  observe("Inspect evaluated location",{owner:id,mode,x,y})
}

async function reject(label,value,message,unchanged){
  const before=await read(), control=input(label)
  await control.fill(String(value))
  await control.press("Enter")
  assert.equal(await control.getAttribute("aria-invalid"),"true")
  await assertFieldValidation(control, message)
  await unchanged()
  await control.press("Escape")
  await until(async()=>await control.getAttribute("aria-invalid")!=="true","cleared invalid draft")
  assert.deepEqual(await read(),before)
  observe("Reject invalid draft",{label,value})
}

async function lifecycle(label,field,original,value,previous,next){
  assert.equal(Number(await input(label).inputValue()),original)
  const before=await read(), control=input(label)
  await control.fill(String(value))
  await next()
  assert.deepEqual(await read(),before)
  await control.press("Escape")
  await previous()
  await write(main,label,value,[field])
  await next()
  await reset(main,label,[field])
  await previous()
  await undo(main,[field])
  await next()
  await redo(main,[field])
  await previous()
  await write(main,label,value,[field])
  await next()
}

const previewFocus=()=>canvas().getAttribute("data-focused-row")

async function interactionPreview(enabled){
  await button(page,"View Options").click()
  await page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}).click()
  await until(async()=>Boolean(await previewFocus())===enabled,"Interaction Preview "+enabled)
}

async function hitAt(y,selected){
  if(await previewFocus()===selected){
    await canvas().press("ArrowDown")
    await until(async()=>await previewFocus()!==selected,"move focus off the test target")
  }
  const box=await canvas().boundingBox()
  await page.mouse.click(box.x+box.width*.64,box.y+box.height*y/448)
  await until(async()=>await previewFocus()===selected,`hit ${selected} at Y ${y}`)
  assert.equal(await tree(main).getAttribute("aria-selected"),"true")
  observe("Pick effective Source hit band",{owner:selected,y})
}

const common=["control","effective-value","setter","design","single-commit","scoped-reset","sibling-preserved","undo-redo","reopen"]
const report=(field,facets={})=>evidence.checks.push({id:"property-observations",owner:main,field,...facets})

try {
  await connect()
  await inspect(main)
  const initialJournal=await lease.journal()
  for(const width of [224,520,320]){
    await setInspectorWidth(width)
    await checkSwitchLayout("menu.borderPolicy",borders,false,width,width===320?"main-menu-border-switch-original.png":undefined)
  }
  const layoutOrder=await panel().locator("[data-property-id]").evaluateAll(nodes=>nodes.map(node=>node.dataset.propertyId))
  assert.ok(layoutOrder.includes("menu.xMargin") && layoutOrder.indexOf("menu.borderPolicy")>layoutOrder.indexOf("menu.xMargin"),
    "The border switch follows the text layout fields")
  assert.deepEqual(await lease.journal(),initialJournal,"Width and focus checks leave the authoring journal intact")
  assert.equal(await panel().getByText("Left/Right Helper",{exact:true}).count(),0)
  assert.equal(Number(await input(firstX).inputValue()),320)
  assert.equal(Number(await input(firstY).inputValue()),100)
  await optionsAt(320,199)
  await inspect(start,"Editor Locked")
  await checkSwitchLayout("editor.lock","Editor Locked",false,320)
  await panel().getByLabel("Search Properties").fill("")
  await location(start,"Explicit",320,170)
  await location(options,"Automatic",320,199)
  await location(quit,"Automatic",320,228)

  await inspect(main)
  await write(main,firstY,110,["menu.startY"])
  await optionsAt(320,199)
  await choose(start,"Placement","Automatic")
  await optionsAt(320,139)
  await inspect(main)
  await reset(main,firstY,["menu.startY"])
  await optionsAt(320,129)
  await reject(firstX,-1,/Enter a number from/,()=>optionsAt(320,129))
  await lifecycle(firstX,"menu.startX",320,240,()=>optionsAt(320,129),()=>optionsAt(240,129))
  await reject(firstY,65535,"Keep automatic row Y within 65535 design pixels.",()=>optionsAt(240,129))
  await lifecycle(firstY,"menu.startY",100,0,()=>optionsAt(240,129),()=>optionsAt(240,29))
  await reject(spacing,0,/Enter a number from/,()=>optionsAt(240,29))
  await reject(spacing,31.5,"Enter a whole number.",()=>optionsAt(240,29))
  await lifecycle(spacing,"menu.lineHeight",29,48,()=>optionsAt(240,29),()=>optionsAt(240,48))
  await tree(main).click()
  const beforeHitTests=await read()
  await interactionPreview(true)
  await hitAt(45,start)
  await hitAt(50,options)
  await hitAt(94,options)
  await hitAt(98,quit)
  await interactionPreview(false)
  assert.deepEqual(await read(),beforeHitTests)
  await location(start,"Automatic",240,0)
  await location(quit,"Automatic",240,96)
  await choose(options,"Placement","Automatic Y")
  await location(options,"Automatic Y",240,48)
  await write(options,"X",0,["layout.x"])
  await optionsAt(0,48)
  await location(quit,"Automatic",0,96)
  await choose(options,"Placement","Explicit")
  await write(options,"Y",0,["layout.y"])
  await optionsAt(0,0)
  await location(quit,"Automatic",0,48)
  await inspect(main)
  await write(main,firstX,0,["menu.startX"])
  await location(start,"Automatic",0,0)
  await location(options,"Explicit",0,0)
  await chooseZoom(page,75)
  await optionsAt(0,0)
  await chooseZoom(page,100)

  await inspect(main)
  const inserted=await transact(undefined,"Insert a wrapping caption",async()=>{
    await button(page,"Add Element").click()
    await elementOption(page,"Menu Text Button").click()
  })
  const authored=inserted.history.at(-1).element
  await inspect(authored,"Text")
  await transact(authored,"Write a caption",async()=>{
    const control=panel().locator('[data-property-id="text.literal"]').getByLabel("Text",{exact:true})
    await control.fill("Choose a different destination")
    await control.press("Control+Enter")
  })
  await inspect(authored,"Wrapping")
  await choose(authored,"Wrapping","Wrap")
  await location(authored,"Explicit",320,350)
  await inspect(main)
  const unwrapped=await designRaster(page)
  const matchRaster=hash=>until(async()=>await designRaster(page)===hash,"matching Design raster")
  await reject(margin,16385,/Enter a number from/,()=>matchRaster(unwrapped))
  const previewMargin=input(margin)
  await previewMargin.fill("270")
  const wrapped=await until(async()=>{
    const current=await designRaster(page)
    return current!==unwrapped && current
  },"caption wraps inside the authored margin")
  await previewMargin.press("Escape")
  await matchRaster(unwrapped)
  await lifecycle(margin,"menu.xMargin",10,270,()=>matchRaster(unwrapped),()=>matchRaster(wrapped))
  await write(main,margin,0,["menu.xMargin"])
  await matchRaster(unwrapped)
  await panel().getByText("Uses 10 px",{exact:true}).waitFor()
  await undo(main,["menu.xMargin"])
  await matchRaster(wrapped)
  await inspect(frame,"Opacity")
  await write(frame,"Opacity",80,["surface.opacity"])
  await inspect(main)
  const originalFrame=await designRaster(page)
  const turnOn=()=>transact(main,"Keep Background Borders Clear",()=>borderSwitch().click(),1,["menu.borderPolicy"])
  await turnOn()
  const clearFrame=await until(async()=>{
    const current=await designRaster(page)
    return current!==originalFrame && current
  },"cleared framing painted")
  await checkSwitchLayout("menu.borderPolicy",borders,true,320,"main-menu-border-switch-modified.png")
  await reset(main,borders,["menu.borderPolicy"])
  await matchRaster(originalFrame)
  await undo(main,["menu.borderPolicy"])
  await matchRaster(clearFrame)
  await redo(main,["menu.borderPolicy"])
  await matchRaster(originalFrame)
  await turnOn()
  await matchRaster(clearFrame)

  const saved=await lease.journal()
  await editor.close()
  await connect()
  await inspect(main)
  assert.deepEqual(await lease.journal(),saved)
  await matchRaster(clearFrame)
  assert.deepEqual(await Promise.all([firstX,firstY,spacing,margin].map(async label=>Number(await input(label).inputValue()))),[0,0,48,270])
  assert.equal(await borderSwitch().getAttribute("aria-checked"),"true")
  await location(start,"Automatic",0,0)
  await location(options,"Explicit",0,0)
  await location(quit,"Automatic",0,48)
  await location(authored,"Explicit",320,350)
  for(const id of [start,options,quit]){
    await tree(id).click()
    await page.getByRole("tab",{name:"Actions",exact:true}).click()
    assert.equal(await page.getByRole("region",{name:"Selected actions"}).locator("[data-action-id]")
      .getAttribute("data-action-id"),"MENUACTION_CHANGEMENU")
  }
  observe("Reopen retains placement distinctions, frame edits and original Action IDs")
  for(const field of ["menu.startX","menu.startY","menu.lineHeight","menu.xMargin"])
    report(field,{verified:[...common,"preview","invalid-recovery","cancel",...(field==="menu.xMargin"?[]:["derived"])]})
  report("menu.borderPolicy",{verified:common,listedOptions:["Off","On"],options:["Off","On"]})
  observe("Left/Right Helper remains absent for Main Menu")
  evidence.outcome="Passed"
} catch(error) {
  evidence.error=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(error=>String(error))
} finally {
  try {await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
