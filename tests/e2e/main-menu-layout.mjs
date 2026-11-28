import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,root,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], profile=path.join(path.dirname(output),"main-menu-layout-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence), lease=privateAuthoringLease(output,"main-menu-layout")
const main="MENUPAGE_START_MENU", [start,options,quit]=[0,1,2].map(slot=>`${main}/entry/${slot}`)
const frame=`${main}/backdrop/frame/left`
const display="MENUPAGE_DISPLAY_SETTINGS"
const detailedScreenOwners=[main,"MENUPAGE_OPTIONS",display,"MENUPAGE_GRAPHICS_SETTINGS","MENUPAGE_KEYBOARD_CONTROLS","MENUPAGE_LOADING_IN_PROGRESS"]
const screenLayoutFields={
  "menu.startX":"First Row X",
  "menu.startY":"First Row Y",
  "menu.lineHeight":"Row Spacing",
  "menu.xMargin":"Text Margin",
  "menu.borderPolicy":"Keep Background Borders Clear",
  "menu.leftRightHelp":"Left/Right Helper",
}
const removedLabels=["First Row Origin",...Object.values(screenLayoutFields)]
const removedFields=Object.keys(screenLayoutFields)
const removedRows=removedFields.map(field=>`[data-property-id="${field}"]`).join(",")
let page
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const input=name=>panel().getByLabel(name,{exact:true})
const picker=name=>panel().getByRole("combobox",{name,exact:true})
const elementsSearch=()=>page.getByLabel("Search Elements",{exact:true})
const propsSearch=()=>panel().getByLabel("Search Properties",{exact:true})
const read=lease.store
const observe=(action,details={})=>evidence.checks.push({action,...details})

async function connect(){
  page=await editor.launch(profile)
  await lease.connect(page)
  await selectScreen(main)
  await elementsSearch().fill("")
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await canvas().waitFor()
}

async function inspect(id,query=""){
  if(id===frame && await tree(`${main}/backdrop`).getAttribute("aria-expanded")==="false")
    await tree(`${main}/backdrop`).locator(".disclosure").click()
  await tree(id).click()
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await propsSearch().fill(query)
}

async function selectScreen(id){
  await elementsSearch().fill(id)
  const title=await tree(id).getAttribute("title")
  await inspect(id)
  await panel().locator(".property-owner").getByRole("heading",{name:title,exact:true}).waitFor()
  await panel().locator('.property-owner [data-slot="badge"][title="Screen"]').waitFor()
}

async function assertNoScreenLayout(){
  assert.equal(await panel().locator(".property-section-heading").filter({hasText:/^Layout$/}).count(),0)
  assert.equal(await panel().locator(removedRows).count(),0)
  for(const label of removedLabels)assert.equal(await panel().getByText(label,{exact:true}).count(),0,label)
}

async function checkScreenLayoutAbsence(id,stage){
  evidence.step=`Inspect ${id} Screen Properties`
  await selectScreen(id)
  await assertNoScreenLayout()
  const sections=await panel().evaluate(region=>{
    const viewport=region.querySelector('[data-slot="scroll-area-viewport"]')
    viewport.scrollTop=0
    let previousBottom=viewport.getBoundingClientRect().top
    return [...viewport.querySelectorAll('.property-fields > [data-slot="accordion"] > [data-slot="accordion-item"]')].map(item=>{
      const heading=item.querySelector(".property-section-heading")
      const {top,bottom}=item.getBoundingClientRect()
      const section={label:heading?.textContent, gap:top-previousBottom}
      previousBottom=bottom
      return section
    })
  })
  assert.ok(sections.length && sections.every(({label,gap})=>label && Math.abs(gap-8)<=1),JSON.stringify(sections))
  const searches=["Layout",...removedLabels,...removedFields]
  for(const query of searches){
    evidence.step=`Search ${id} Properties for ${query}`
    await propsSearch().fill(query)
    if(query==="Layout")await assertNoScreenLayout()
    else await panel().getByRole("status").filter({hasText:/^No matching properties$/}).waitFor()
  }
  await propsSearch().fill("Identity")
  assert.equal(await button(panel(),"Identity").getAttribute("aria-expanded"),"true")
  assert.equal((await panel().locator('[data-property-id="core.id"] dd').innerText()).trim(),id)
  await propsSearch().fill("")
  observe("Screen Properties omit Layout and its search results",{id:"screen-layout-absence",owner:id,stage,sections,searches,fields:removedFields})
}

async function checkConnectedScreenLayouts(){
  const catalogue=async name=>JSON.parse(await fs.readFile(new URL(`../../resources/catalogue/${name}.json`,import.meta.url),"utf8"))
  const [menu,hud]=await Promise.all([catalogue("wasm-menus"),catalogue("hud-bank-captions")])
  for(const {id} of [...menu.screens,hud.screen]){
    if(detailedScreenOwners.includes(id)){
      await checkScreenLayoutAbsence(id,"stock")
      continue
    }
    evidence.step=`Inspect ${id} Screen Properties`
    await selectScreen(id)
    await assertNoScreenLayout()
    await propsSearch().fill("Layout")
    await assertNoScreenLayout()
    observe("Screen Properties omit Layout and its search results",{id:"screen-layout-absence",owner:id,stage:"stock",searches:["Layout"],fields:removedFields})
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
  assert.equal(await toggle.isChecked(),!modified)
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
    assert.equal(await propsSearch().inputValue(),label)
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
const undo=(id,fields)=>transact(id,"Undo",()=>button(page,"Undo").click(),-1,fields)
const redo=(id,fields)=>transact(id,"Redo",()=>button(page,"Redo").click(),1,fields)

async function choose(id,label,value,supported){
  await inspect(id,label)
  await transact(id,`Choose ${value} for ${label}`,async()=>{
    const control=picker(label)
    await control.click()
    const list=await until(()=>control.getAttribute("aria-controls"),"picker list")
    const popup=page.locator(`[id="${list}"]`)
    const option=popup.getByRole("option",{name:value,exact:true})
    await option.waitFor()
    if(supported){
      assert.equal(await popup.getByRole("option").count(),supported.length)
      for(const name of supported)assert.equal(await popup.getByRole("option",{name,exact:true}).count(),1)
      observe("Inspect supported Placement choices",{owner:id,choices:supported})
    }
    await option.click()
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

async function checkElementLayout(){
  evidence.step="Inspect element Layout and Editor Visibility"
  await inspect(start)
  await button(panel(),"Layout").waitFor()
  await propsSearch().fill("Layout")
  assert.equal(await button(panel(),"Layout").getAttribute("aria-expanded"),"true")
  await picker("Sizing").waitFor()
  observe("Element Properties retain Layout and its search results",{owner:start,field:"layout.sizing"})

  const label="Editor Visibility",field="editor.visible"
  await propsSearch().fill(label)
  for(const width of [224,520,320]){
    await setInspectorWidth(width)
    await checkSwitchLayout(field,label,false,width)
  }
  const before=await read()
  await panel().getByRole("switch",{name:label,exact:true}).press("Space")
  await until(async()=>(await read()).editor?.[start]?.[field]===0,"Save hidden Editor Visibility")
  await checkSwitchLayout(field,label,true,320,"main-menu-element-visibility-modified.png")
  await button(panel(),`Reset ${label} to Original`).click()
  const restored=await until(async()=>{
    const saved=await read()
    return saved.revision===before.revision+2 && saved
  },"Restore Editor Visibility")
  assert.deepEqual(restored.editor??{},before.editor??{})
  assert.deepEqual(restored.overrides,before.overrides)
  assert.equal(restored.runtimeRevision,before.runtimeRevision)
}

async function seedSavedLayout(){
  // Open an existing record with screen values through the same authoring service used by Studio.
  const fields={
    [main]:{"menu.startX":240,"menu.startY":0,"menu.lineHeight":48,"menu.xMargin":270,"menu.borderPolicy":1},
    [display]:{"menu.leftRightHelp":0},
  }
  const {base:identity,revision:initial}=await read()
  let revision=initial
  for(const [element,values] of Object.entries(fields)){
    for(const [field,value] of Object.entries(values)){
      execFileSync("python",["src/services/authoring.py",lease.folder()],{
        cwd:root,input:JSON.stringify({command:"set",identity,revision,element,field,value}),
        stdio:["pipe","ignore","pipe"],windowsHide:true,
      })
      revision++
    }
  }
  const saved=await read()
  assert.equal(saved.revision,revision)
  for(const [owner,values] of Object.entries(fields))assert.deepEqual(saved.overrides[owner],values)
  observe("Prepare saved screen values in the private installation",{id:"saved-screen-layout",fields,revision})
  return lease.journal()
}

try {
  await connect()
  assert.equal((await read()).revision,0,"The lease opens a fresh project")
  const initialJournal=await lease.journal()
  await checkConnectedScreenLayouts()
  await selectScreen(display)
  await elementsSearch().fill("")
  if(await tree(display).getAttribute("aria-expanded")==="false")await tree(display).locator(".disclosure").click()
  await location(display+"/entry/10","Explicit",320,328)
  await location(display+"/entry/11","Explicit",320,353)
  assert.deepEqual(await lease.journal(),initialJournal,"Screen inspection and search preserve the journal")
  await selectScreen(main)
  await elementsSearch().fill("")
  await panel().screenshot({path:path.join(path.dirname(output),"main-menu-screen-without-layout.png"),animations:"disabled"})
  await checkElementLayout()
  await optionsAt(320,199)
  await location(start,"Explicit",320,170)
  await location(options,"Automatic",320,199)
  await location(quit,"Automatic",320,228)

  await choose(start,"Placement","Automatic")
  await optionsAt(320,129)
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
  await choose(authored,"Wrapping","Wrap")
  await location(authored,"Explicit",320,350)
  await inspect(frame,"Opacity")
  await write(frame,"Opacity",80,["surface.opacity"])
  await inspect(main)
  const stockLayout=await designRaster(page)
  await editor.close()
  evidence.step="Prepare saved screen layout values"
  const seeded=await seedSavedLayout()
  await connect()
  await optionsAt(240,48)
  await checkScreenLayoutAbsence(main,"reopened authored record")
  await checkScreenLayoutAbsence(display,"reopened authored record")
  assert.deepEqual(await lease.journal(),seeded,"Reopen and screen search preserve the authored values")
  await selectScreen(main)
  await elementsSearch().fill("")
  await optionsAt(240,48)
  const paintedLayout=await designRaster(page)
  assert.notEqual(paintedLayout,stockLayout)
  observe("Paint saved screen values after reopen",{owner:main,stockLayout,paintedLayout})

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
  await choose(options,"Placement","Explicit",["Automatic","Explicit"])
  await location(options,"Explicit",240,48)
  await write(options,"X",0,["layout.x"])
  await optionsAt(0,48)
  await location(quit,"Automatic",0,96)
  await location(options,"Explicit",0,48)
  await write(options,"Y",0,["layout.y"])
  await optionsAt(0,0)
  await location(quit,"Automatic",0,48)
  await undo(options,["layout.y"])
  await optionsAt(0,48)
  await redo(options,["layout.y"])
  await optionsAt(0,0)
  await chooseZoom(page,75)
  await optionsAt(0,0)
  await chooseZoom(page,100)
  await inspect(main)
  const finalRaster=await designRaster(page)
  const saved=await lease.journal()
  await editor.close()
  await connect()
  assert.deepEqual(await lease.journal(),saved)
  await until(async()=>await designRaster(page)===finalRaster,"matching Design raster after reconnect")
  await location(start,"Automatic",240,0)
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
  delete evidence.step
  evidence.outcome="Passed"
} catch(error) {
  evidence.error=String(error.stack??error)
  evidence.diagnostic=await editorFailure(page).catch(error=>String(error))
} finally {
  try {await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
