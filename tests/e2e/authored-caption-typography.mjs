import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import fonts from "../../src/studio/main/font-library.cjs"
import {button,connect,editorFailure,journal,stoppedEditor,until} from "./stopped-editor.mjs"
import {assignResourceCaption,resolvedResourceCaption,selectCaptionDictionary} from "./resource-typography-fixture.mjs"

const output=process.argv[2], run=path.dirname(output)
const area=path.basename(output,".json")
const resourceMode=area==="main-menu-resource-typography"
const profile=path.join(run,area+"-profile")
const menu="MENUPAGE_START_MENU"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,
  area],{windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let page, installation, fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})

const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const history=()=>page.getByRole("list",{name:"Edit transactions"})
const row=field=>properties().locator(`[data-property-id="${field}"]`)
const selected=id=>page.locator(`.design-selection[data-owner="${id}"]`)
const search=label=>properties().getByLabel("Search Properties").fill(label)
const record=()=>fs.readFile(path.join(installation,".vice-city-studio","installation.json"))
const saved=async()=>JSON.parse(await record())
const raster=()=>canvas().evaluate(async node=>{
  const pixels=node.getContext("2d").getImageData(0,0,node.width,node.height).data
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",pixels))].join("/")
})
const ready=(hash,label)=>until(async()=>await raster()===hash,label)
const changed=(hash,label)=>until(async()=>{const next=await raster();return next!==hash && next},label)

async function open(first){
  page=await editor.launch(profile)
  if(first)await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if(!await history().isVisible())await page.getByRole("tab",{name:"History",exact:true}).click()
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
}

async function transact(label,action,{id,owners,field,value,delta=1}={}){
  const before=await saved()
  evidence.step=label
  await action()
  const next=await until(async()=>{
    const state=await saved()
    assert.ok(state.revision<=before.revision+1,label+" made more than one transaction")
    return state.revision===before.revision+1 && state
  },label)
  const event=next.history[Math.min(before.cursor,next.cursor)]
  assert.equal(next.cursor,before.cursor+delta)
  assert.deepEqual(next.editor??{},before.editor??{})
  assert.deepEqual(next.project??{},before.project??{})
  if(id)assert.equal(event.element,id)
  if(owners)assert.deepEqual([...event.owners].sort(),[...owners].sort())
  const edited=owners??[event.element]
  const otherOwners=state=>Object.entries(state.overrides).filter(([key])=>!edited.includes(key))
  assert.deepEqual(otherOwners(next),otherOwners(before))
  if(field)for(const owner of edited){
    const expected=structuredClone(before.overrides[owner]??{})
    if(value===undefined)delete expected[field]
    else expected[field]=value
    assert.deepEqual(next.overrides[owner]??{},expected)
  }
  await history().locator(`li[data-revision="${event.revision}"][data-applied="${delta>0}"]`).waitFor({state:"attached"})
  evidence.checks.push({id:"transaction",label,owner:event.element,owners,field,value,revision:next.revision})
  return event
}

async function insert(preset){
  const event=await transact("Insert "+preset,async()=>{
    await button(page,"Add Element").click()
    const picker=page.getByRole("dialog",{name:"Add Element"})
    await picker.getByLabel("Search Element Types").fill(preset)
    await picker.getByRole("combobox",{name:"Search Element Types"}).press("Enter")
  })
  assert.equal(event.command,"insert")
  await tree(event.element).click()
  return event.element
}

async function choice(id,field,label,name,value,storageField=field){
  await search(label)
  const control=row(field).getByLabel(label,{exact:true})
  await transact(label+" "+name,async()=>{
    await control.press("Enter")
    await page.getByRole("option",{name,exact:true}).press("Enter")
  },{id,field:storageField,value})
  await until(async()=>(await control.innerText()).trim()===name,label+" effective value")
}

async function resetLifecycle(id,field,label,value,before,after,storageField=field){
  await search(label)
  const scope=id.includes("/instance/")?"Creation Defaults":"Original"
  await transact(label+" Reset",()=>button(row(field),`Reset ${label} to ${scope}`).click(),{id,field:storageField})
  await ready(before,label+" Reset paint")
  await transact(label+" Undo",()=>button(page,"Undo").click(),{id,field:storageField,value,delta:-1})
  await ready(after,label+" Undo paint")
  await transact(label+" Redo",()=>button(page,"Redo").click(),{id,field:storageField})
  await ready(before,label+" Redo paint")
  await transact(label+" Restore edit",()=>button(page,"Undo").click(),{id,field:storageField,value,delta:-1})
  await ready(after,label+" restored paint")
}

async function number(id,field,label,draft,value,invalid){
  await search(label)
  const input=row(field).getByLabel(label,{exact:true})
  const before=await raster(), savedBefore=await record()
  await input.fill(String(draft))
  const preview=await changed(before,label+" preview")
  assert.deepEqual(await record(),savedBefore)
  await input.fill(String(invalid))
  assert.equal(await input.getAttribute("aria-invalid"),"true")
  await input.press("Enter")
  await ready(before,label+" invalid paints the saved value")
  await input.fill(String(draft))
  await ready(preview,label+" recovered preview")
  await input.press("Escape")
  await ready(before,label+" cancel paint")
  assert.deepEqual(await record(),savedBefore)
  await input.fill(String(draft))
  await transact(label+" commit",()=>input.press("Enter"),{id,field,value})
  await ready(preview,label+" committed preview")
  assert.equal(await input.inputValue(),String(value))
  return {before,preview}
}

async function caption(id,field,label,wording){
  await search(label)
  const before=await raster(), input=row(field).getByLabel(label,{exact:true})
  await transact(label+" wording",async()=>{await input.fill(wording);await input.press("Control+Enter")},{id})
  await changed(before,label+" paints original wording")
}

async function resourceCaption(id,key,wording,options){
  await transact("Assign "+key,()=>assignResourceCaption(page,key,options),{id,field:"text.key",value:key})
  await resolvedResourceCaption(page,wording)
}

async function presetResource(id,key,wording){
  await choice(id,"text.mode","Text Mode","Game Text Resource",{studiocaptions:"gxt"},"text.languageModes")
  await resourceCaption(id,key,wording)
}

async function effectSwitch(id,field,label,value){
  await search(label)
  const control=row(field).getByLabel(label,{exact:true}).and(row(field).getByRole("switch"))
  const before=await raster()
  await transact(label,()=>control.press("Space"),{id,field,value})
  await until(async()=>await control.getAttribute("aria-checked")===String(value===1),label+" effective value")
  const after=await changed(before,label+" changes the canvas")
  return {before,after}
}

async function verifyFixedSpacing(id){
  const label="Proportional Spacing",field="text.proportional"
  const width=(await selected(id).boundingBox()).width
  const {before,after}=await effectSwitch(id,field,label,0)
  assert.ok(Math.abs((await selected(id).boundingBox()).width-width)>1,
    "Fixed advances update the measured caption width")
  await resetLifecycle(id,field,label,0,before,after)
  evidence.checks.push({id:"property-observations",owner:id,field,
    verified:["control","effective-value","setter","single-commit","design","scoped-reset","undo-redo","sibling-preserved"]})
}

async function effectColour(id,field,label,value){
  await search(label)
  const preview=page.locator('[data-slot="color-picker-panel"]:visible')
  const hex=preview.getByRole("textbox",{name:"Hex",exact:true})
  const digits=value.map(byte=>byte.toString(16).padStart(2,"0")).join("")
  const before=await raster()
  await button(row(field),label).click()
  await hex.fill(digits)
  const painted=await changed(before,label+" preview")
  await transact(label,()=>hex.press("Enter"),{id,field,value})
  if(await hex.isVisible())await hex.press("Escape")
  await ready(painted,label+" accepted preview")
  await resetLifecycle(id,field,label,value,before,painted)
}

async function appearanceState(name){
  await search("Appearance States")
  await row("inspection.appearanceState").getByLabel("State",{exact:true}).press("Enter")
  await page.getByRole("option",{name,exact:true}).press("Enter")
}

async function anchored(id,alignment){
  const [surface,box]=await Promise.all([canvas().boundingBox(),selected(id).boundingBox()])
  assert.ok(Math.abs(box.x+box.width*alignment-(surface.x+surface.width/2))<1,"The measured box follows the text anchor")
  return box
}

async function verifyPresets(){
  const text=await insert("Text")
  const wording="CEDAR STUDIO PRESENTS\nLanterns at dusk"
  if(resourceMode)await presetResource(text,"ZSTAGE",wording)
  else await caption(text,"text.literal","Text",wording)
  await verifyFixedSpacing(text)
  await anchored(text,0.5)
  const centered=await raster()
  await choice(text,"text.align","Text Alignment","Right",2)
  const right=await changed(centered,"Right-aligned Text")
  await anchored(text,1)
  await resetLifecycle(text,"text.align","Text Alignment",2,centered,right)
  await choice(text,"text.wrapRule","Wrapping","Wrap",1)
  await number(text,"text.wrapRightPath","Right Text Wrap Edge",226.456,226.46,321)
  const spacing=await number(text,"text.lineSpace","Line Spacing",5.126,5.13,-25)
  await resetLifecycle(text,"text.lineSpace","Line Spacing",5.13,spacing.before,spacing.preview)
  await number(text,"text.slant","Slant",0.15,0.15,5)
  await number(text,"text.slantRefX","Slant Reference X",8.126,8.13,16385)
  await number(text,"text.slantRefY","Slant Reference Y",3.456,3.46,16385)
  await number(text,"text.scaleY","Vertical Font Scale",1.126,1.13,0)
  await number(text,"text.outlineWidth","Outline Width",2.126,2.13,17)
  await effectColour(text,"text.outlineColor","Outline Colour",[192,122,55,250])
  await effectSwitch(text,"text.background","Text Background",1)
  await effectSwitch(text,"text.backgroundOnly","Background Behind Text Only",0)
  await effectColour(text,"text.backgroundColor","Text Background Colour",[66,93,160,170])
  await number(text,"text.shadowOffset","Drop Shadow Offset",11,11,0.1)
  await effectColour(text,"text.shadowColor","Shadow Colour",[69,155,204,224])
  await search("Font Style")
  const style=row("text.style").getByLabel("Font Style",{exact:true})
  assert.equal((await style.innerText()).trim(),"Normal")
  assert.equal(await style.isDisabled(),true)
  const regular=(await fonts.listFaces()).find(face=>face.family==="Pricedown" && face.weight===400)
  assert.ok(regular)
  const blackRaster=await raster()
  await choice(text,"text.weight","Font Weight","400",regular.id,"text.face")
  const regularRaster=await changed(blackRaster,"Exact Regular weight paints original Text")
  await resetLifecycle(text,"text.weight","Font Weight",regular.id,blackRaster,regularRaster,"text.face")
  if(!resourceMode){
    await choice(text,"text.mode","Text Mode","Formatted Text","formatted")
    await caption(text,"text.formatted","Formatted Text","~g~CEDAR STUDIO~s~~n~Lanterns at dusk")
  }

  const menuButton=await insert("Menu Text Button")
  const buttonWording="FOLLOW THE LANTERN TRAIL\nA campus walk"
  if(resourceMode)await presetResource(menuButton,"ZVISIT",buttonWording)
  else await caption(menuButton,"text.literal","Text",buttonWording)
  await verifyFixedSpacing(menuButton)
  await number(menuButton,"text.lineSpace","Line Spacing",-15.126,-15.13,-25)
  await appearanceState("Focused")
  await search("Focused Font Size")
  const focused=row("state.focused.text.size").getByLabel("Focused Font Size",{exact:true})
  const beforeState=await record()
  await focused.fill("10")
  await until(async()=>await focused.getAttribute("aria-invalid")==="true","Focused size must preserve positive line spacing")
  await focused.press("Enter")
  await focused.press("Escape")
  assert.deepEqual(await record(),beforeState)
  await appearanceState("Normal")
  const baselineHeight=await number(menuButton,"text.lineHeight","Line Height",35.126,35.13,10)
  await resetLifecycle(menuButton,"text.lineHeight","Line Height",35.13,baselineHeight.before,baselineHeight.preview)
  const buttonCentered=await raster()
  await choice(menuButton,"text.align","Text Alignment","Left",0)
  await changed(buttonCentered,"Left-aligned Menu Text Button")
  const bounds=await anchored(menuButton,0)
  await tree(text).click()
  await page.mouse.click(bounds.x-5,bounds.y+bounds.height/2)
  assert.equal(await tree(text).getAttribute("aria-selected"),"true")
  await page.mouse.click(bounds.x+bounds.width*0.75,bounds.y+bounds.height/2)
  await until(async()=>await tree(menuButton).getAttribute("aria-selected")==="true","Aligned button hit selects the button")
  await choice(menuButton,"text.wrapRule","Wrapping","Ellipsis",2)
  await search("Left Text Wrap Edge")
  const edge=row("text.wrapLeftPath").getByLabel("Left Text Wrap Edge",{exact:true})
  const beforeInvalid=await record()
  await edge.fill("320.01")
  assert.equal(await edge.getAttribute("aria-invalid"),"true")
  await edge.press("Escape")
  assert.deepEqual(await record(),beforeInvalid)
  await number(menuButton,"text.wrapLeftPath","Left Text Wrap Edge",394.456,394.46,319)
  await number(menuButton,"text.charSpace","Character Spacing",2.456,2.46,257)
  await choice(menuButton,"layout.sizing","Sizing","Fixed",1)
  await number(menuButton,"layout.width","Width",45.456,45.46,-1)
  const [surface,fixed]=await Promise.all([canvas().boundingBox(),selected(menuButton).boundingBox()])
  assert.ok(Math.abs(fixed.width*480/surface.height-45.46)<0.1)
  const duplicate=await transact("Duplicate styled button",()=>tree(menuButton).press("Control+d"))
  assert.equal(duplicate.command,"duplicate")
  assert.equal(duplicate.after["core.instance"].creation["text.align"],0)
  assert.equal(duplicate.after["core.instance"].creation["text.wrapLeftPath"],410.46)
  assert.equal(duplicate.after["core.instance"].creation["text.charSpace"],2.46)
  assert.equal(duplicate.after["core.instance"].creation["text.lineHeight"],35.13)
  assert.equal(duplicate.after["core.instance"].creation["text.proportional"],0)
  await tree(duplicate.element).click()
  if(resourceMode){
    assert.equal(duplicate.after["core.instance"].creation["text.key"],"ZVISIT")
    await resolvedResourceCaption(page,buttonWording)
    const originalResource=await raster()
    await resourceCaption(duplicate.element,"ZCEDAR","CEDAR STUDIO AFTER DARK",{keyboard:false})
    const changedResource=await changed(originalResource,"Alternate resource for duplicate")
    await resetLifecycle(duplicate.element,"text.key","Game Text Resource","ZCEDAR",originalResource,changedResource)
    await resolvedResourceCaption(page,"CEDAR STUDIO AFTER DARK")
  }
  const copySpacing=await number(duplicate.element,"text.charSpace","Character Spacing",4.126,4.13,257)
  await resetLifecycle(duplicate.element,"text.charSpace","Character Spacing",4.13,copySpacing.before,copySpacing.preview)
  const duplicateSpacing=await effectSwitch(duplicate.element,"text.proportional","Proportional Spacing",1)
  await resetLifecycle(duplicate.element,"text.proportional","Proportional Spacing",1,duplicateSpacing.before,duplicateSpacing.after)
  const savedRaster=await raster(), savedJournal=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),savedJournal)
  await ready(savedRaster,"Reopened authored caption scene")
  await tree(duplicate.element).click()
  if(resourceMode)await resolvedResourceCaption(page,"CEDAR STUDIO AFTER DARK")
  await search("Character Spacing")
  assert.equal(await row("text.charSpace").getByLabel("Character Spacing",{exact:true}).inputValue(),"4.13")
  await search("Line Height")
  assert.equal(await row("text.lineHeight").getByLabel("Line Height",{exact:true}).inputValue(),"35.13")
  await search("Proportional Spacing")
  assert.equal(await row("text.proportional").getByRole("switch").getAttribute("aria-checked"),"true")
  evidence.checks.push({id:"authored-caption-layout",text,menuButton,copy:duplicate.element,
    exercised:[resourceMode?"synthetic game text resources":"literal and formatted wording","alignment","wrapping","vertical scale","line height","slanted bounds","outline","background",
      "glyph shadow","exact font weight","available font style","guarded state font size","aligned hit","fixed width","scoped creation reset","duplicate","reopen"]})
}

const stockRows=[
  {key:"FEP_STG",caption:"Start Game"},{key:"FEP_OPT",caption:"Options"},{key:"FEP_QUI",caption:"Quit Game"},
].map((row,slot)=>({...row,id:menu+"/entry/"+slot}))
const stockScales=[
  {field:"text.scaleX",label:"Horizontal Font Scale",dimension:"width",original:0.6,drafts:[0.786,0.856,0.926],
    values:[0.79,0.86,0.93],mixed:1.05},
  {field:"text.scaleY",label:"Vertical Font Scale",dimension:"height",original:1,drafts:[1.126,1.186,1.246],
    values:[1.13,1.19,1.25],mixed:1.35},
]

async function stockCaptionAndAction({key,caption}){
  await search("Text Mode")
  assert.equal(await row("text.mode").getByRole("combobox").innerText(),"Game Text Resource")
  await search("Game Text Resource")
  assert.equal(await row("text.key").getByRole("combobox").inputValue(),key)
  await resolvedResourceCaption(page,caption)
  await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const actions=page.getByRole("region",{name:"Selected actions"})
  const action=actions.locator('[data-property-id="behavior.action"]')
  assert.equal(await action.getAttribute("data-action-id"),"MENUACTION_CHANGEMENU")
  assert.equal((await action.getByLabel("Action",{exact:true}).innerText()).trim(),"Change Menu")
  assert.equal(await actions.locator('[data-property-id="behavior.trigger"] dd').innerText(),"Activate")
  assert.equal((await actions.locator('[data-property-id="behavior.target"]').getByLabel("Target Screen",{exact:true}).innerText()).trim(),caption)
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
}

async function stockFrames(){
  return canvas().evaluate(async(node,ids)=>{
    const frames=JSON.parse(node.dataset.buttonFrames)
    const ctx=node.getContext("2d")
    return Promise.all(ids.map(async(id,slot)=>{
      const {bounds:{width,height},colour}=frames[id]
      // Keep one source line band while isolating real foreground ink from the neighboring selection highlight.
      const top=Math.floor((170+slot*29)*node.height/448)
      const bottom=Math.floor((170+(slot+1)*29)*node.height/448)
      const pixels=ctx.getImageData(0,top,node.width,bottom-top).data
      const rgba=colour.slice(1).match(/../g).map(channel=>parseInt(channel,16))
      const ink=new Uint8Array(pixels.length/4)
      for(let i=0;i<ink.length;i++)if(rgba.every((value,k)=>pixels[4*i+k]===value))ink[i]=1
      if(!ink.includes(1))throw Error("No stock caption ink in "+id)
      const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",ink))
      return {width,height,sha256:Array.from(digest,byte=>byte.toString(16).padStart(2,"0")).join("")}
    }))
  },stockRows.map(item=>item.id))
}

function checkScaledRow(before,after,dimension){
  const fixed=dimension==="width"?"height":"width"
  assert.ok(after[dimension]>before[dimension],dimension+" grew")
  assert.equal(after[fixed],before[fixed],fixed+" preserved")
  assert.notEqual(after.sha256,before.sha256,"Source caption ink changed")
}

async function verifyStockScales(){
  await tree(stockRows[0].id).click()
  const original=await saved(),originalPixels=await raster(),observations=[]
  assert.deepEqual(original.overrides,{})
  for(const [slot,item] of stockRows.entries()){
    await tree(item.id).click()
    await stockCaptionAndAction(item)
    for(const axis of stockScales){
      const {field,label,dimension}=axis,value=axis.values[slot]
      await search(label)
      assert.equal(original.originals[item.id][field],axis.original)
      assert.equal(await row(field).getByLabel(label,{exact:true}).inputValue(),String(axis.original))
      const before=await stockFrames()
      const paints=await number(item.id,field,label,axis.drafts[slot],value,slot%2?16.01:0)
      const after=await stockFrames()
      checkScaledRow(before[slot],after[slot],dimension)
      for(const peer of stockRows.keys())if(peer!==slot)assert.deepEqual(after[peer],before[peer])
      await resetLifecycle(item.id,field,label,value,paints.before,paints.preview)
      observations.push({id:"property-observations",owner:item.id,field,state:"normal",scope:"instance",
        key:item.key,caption:item.caption,original:axis.original,requested:axis.drafts[slot],stored:value,
        before:before[slot],after:after[slot],verified:["control","effective-value","setter","single-commit",
          "sibling-preserved","preview","invalid-recovery","cancel","design","scoped-reset","undo-redo","reopen"]})
    }
  }
  await tree(stockRows[0].id).click()
  const authoredBytes=await record(),authoredPixels=await raster(),authoredFrames=await stockFrames()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),authoredBytes)
  await tree(stockRows[0].id).click()
  await ready(authoredPixels,"Six stock caption scales reopened")
  assert.deepEqual(await stockFrames(),authoredFrames)
  for(const [slot,item] of stockRows.entries()){
    await tree(item.id).click()
    await stockCaptionAndAction(item)
    for(const {field,label,values} of stockScales){
      await search(label)
      assert.equal(await row(field).getByLabel(label,{exact:true}).inputValue(),String(values[slot]))
    }
  }
  const owners=stockRows.map(item=>item.id)
  await tree(owners[0]).click()
  for(const id of owners.slice(1))await tree(id).click({modifiers:["Control"]})
  await properties().getByRole("heading",{name:"3 Elements Selected"}).waitFor()
  for(const {field,label,mixed,dimension} of stockScales){
    await search(label)
    const input=row(field).getByLabel(label,{exact:true})
    assert.equal(await input.getAttribute("placeholder"),"Mixed")
    assert.equal(await input.inputValue(),"")
    const before=await stockFrames(),prior=await record(),paint=await raster()
    await input.fill(String(mixed))
    const preview=await changed(paint,"Preview all three "+label+" values")
    const frames=await stockFrames()
    for(const slot of stockRows.keys())checkScaledRow(before[slot],frames[slot],dimension)
    assert.deepEqual(await record(),prior)
    await input.press("Escape")
    await ready(paint,"Cancel all three "+label+" values")
    assert.deepEqual(await record(),prior)
    await input.fill(String(mixed))
    const event=await transact("Set all three "+label+" values",()=>input.press("Enter"),{owners,field,value:mixed})
    await ready(preview,"Committed three-row "+label+" preview")
    assert.equal(await input.inputValue(),String(mixed))
    await transact("Restore the three distinct "+label+" values",()=>button(page,"Undo").click(),{owners,delta:-1})
    await ready(paint,"Restore distinct "+label+" pixels")
    assert.deepEqual((await saved()).overrides,JSON.parse(prior).overrides)
    evidence.checks.push({id:"stock-caption-scale-selection",field,owners,stored:mixed,revision:event.revision,before,after:frames})
  }
  for(const item of stockRows){
    await tree(item.id).click()
    for(const {field,label} of stockScales){
      await search(label)
      await transact("Restore stock "+item.caption+" "+label,()=>button(row(field),"Reset "+label+" to Original").click(),
        {id:item.id,field})
    }
  }
  const restored=await saved()
  assert.deepEqual(restored.overrides,original.overrides)
  assert.deepEqual(restored.originals,original.originals)
  await tree(stockRows[0].id).click()
  await ready(originalPixels,"Original GXT captions, width and height restored")
  evidence.checks.push(...observations)
}

async function verifyRows(){
  const authoredRows=[
    {slot:0,key:"ZCEDAR",mode:"literal",wording:"CEDAR STUDIO AFTER DARK",alignment:"Left",align:0,
      wrapping:"Wrap",wrap:1,field:"text.wrapLeftPath",edge:"Left Text Wrap Edge",bound:395.46,invalid:319},
    {slot:1,key:"ZTRAIL",mode:"literal",wording:"FOLLOW THE LANTERN PATH",alignment:"Right",align:2,
      wrapping:"Ellipsis",wrap:2,field:"text.wrapRightPath",edge:"Right Text Wrap Edge",bound:268.46,invalid:321},
    {slot:2,key:"ZLOFT",mode:"formatted",wording:"~g~NORTH LOFT EXHIBITION~s~~n~A cedar trail",
      alignment:"Center",align:1,wrapping:"Wrap",wrap:1,field:"text.wrapCenter",edge:"Centered Text Width",bound:54.46,invalid:0},
  ]
  for(const example of authoredRows){
    const id=menu+"/entry/"+example.slot
    await tree(id).click()
    await search("Text Alignment")
    assert.equal((await row("text.align").getByRole("combobox").innerText()).trim(),"Center")
    const resourceRaster=await raster()
    await choice(id,"text.align","Text Alignment","Left",0)
    await changed(resourceRaster,"Stock GXT row follows left alignment")
    await anchored(id,0)
    await transact("Restore the source row alignment",()=>button(row("text.align"),"Reset Text Alignment to Original").click(),
      {id,field:"text.align"})
    await ready(resourceRaster,"Original row pixels restored before changing wording")
    const literal=example.mode==="literal"
    const modeLabel=literal?"Literal Text":"Formatted Text"
    if(resourceMode)await resourceCaption(id,example.key,example.wording.replace(/~[gs]~/g,"").replace("~n~","\n"))
    else{
      await choice(id,"text.mode","Text Mode",modeLabel,example.mode)
      await caption(id,literal?"text.literal":"text.formatted",literal?"Text":"Formatted Text",example.wording)
    }
    await verifyFixedSpacing(id)
    const centered=await raster()
    if(example.align!==1){
      await choice(id,"text.align","Text Alignment",example.alignment,example.align)
      const aligned=await changed(centered,"Original wording follows the anchor")
      if(example.slot===0)await resetLifecycle(id,"text.align","Text Alignment",example.align,centered,aligned)
    }
    await anchored(id,example.align/2)
    await choice(id,"text.wrapRule","Wrapping",example.wrapping,example.wrap)
    await number(id,example.field,example.edge,example.bound-0.004,example.bound,example.invalid)
    if(example.slot===0){
      await effectSwitch(id,"text.background","Text Background",1)
      await number(id,"text.slant","Slant",-0.37,-0.37,-5)
      await number(id,"text.slantRefY","Slant Reference Y",8.126,8.13,16385)
      await number(id,"text.outlineWidth","Outline Width",2.126,2.13,17)
      await search("Font Style")
      const style=row("text.style").getByLabel("Font Style",{exact:true})
      assert.equal((await style.innerText()).trim(),"Normal")
      assert.equal(await style.isDisabled(),true)
      const regular=(await fonts.listFaces()).find(face=>face.family==="Pricedown" && face.weight===400)
      assert.ok(regular)
      const original=await raster()
      await choice(id,"text.weight","Font Weight","400",regular.id,"text.face")
      const light=await changed(original,"Recorded source row face has a real weight variant")
      await resetLifecycle(id,"text.weight","Font Weight",regular.id,original,light,"text.face")
      await transact("Restore the resource-mode face",()=>button(row("text.weight"),"Reset Font Weight to Original").click(),
        {id,field:"text.face"})
      await ready(original,"Original face restored before switching modes")
    }
    if(example.slot===1){
      const bounds=await anchored(id,1)
      const surface=await canvas().boundingBox()
      const outside={x:surface.x+12,y:bounds.y+bounds.height/2}
      await tree(menu+"/entry/0").click()
      await page.mouse.click(outside.x,outside.y)
      await until(async()=>await tree(id).getAttribute("aria-selected")==="true","Source hit still uses the original row band")
      await choice(id,"input.hitBounds","Hit Area","Element Bounds",1)
      await tree(menu+"/entry/0").click()
      await page.mouse.click(outside.x,outside.y)
      assert.equal(await tree(id).getAttribute("aria-selected"),"false")
      await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2)
      await until(async()=>await tree(id).getAttribute("aria-selected")==="true","Authored hit follows its aligned box")
    }
    const authoredRaster=await raster()
    if(resourceMode){
      await search("Game Text Resource")
      await transact("Reset the assigned resource",()=>button(row("text.key"),"Reset Game Text Resource to Original").click(),
        {id,field:"text.key"})
    }else await choice(id,"text.mode","Text Mode","Game Text Resource",undefined)
    const styledStock=await changed(authoredRaster,"Resource mode restored the stock caption with saved styling")
    assert.notEqual(styledStock,resourceRaster,"The original GXT caption retains the authored style")
    await resolvedResourceCaption(page,stockRows[example.slot].caption)
    await search("Text Alignment")
    assert.equal((await row("text.align").getByRole("combobox").innerText()).trim(),example.alignment)
    await anchored(id,example.align/2)
    assert.equal((await saved()).overrides[id][example.field],example.bound)
    if(resourceMode)
      await transact("Undo the resource Reset",()=>button(page,"Undo").click(),
        {id,field:"text.key",value:example.key,delta:-1})
    else await choice(id,"text.mode","Text Mode",modeLabel,example.mode)
    await ready(authoredRaster,"Reactivated original wording and layout")
    evidence.checks.push({id:"source-row-authored-caption",owner:id,mode:resourceMode?"gxt":example.mode,alignment:example.alignment,
      wrapping:example.wrapping,field:example.field,bound:example.bound,roundTrip:true})
    for(const field of ["text.align","text.wrapRule",example.field]){
      const options=field==="text.align"?[example.alignment]:field==="text.wrapRule"?[example.wrapping]:[]
      const verified=["control","effective-value","design","reopen"]
      if(field!=="text.align" || example.align!==1)verified.push("setter","single-commit","sibling-preserved")
      if(field===example.field)verified.push("invalid-recovery","preview","cancel")
      if(field==="text.align" && example.slot===0)verified.push("scoped-reset","undo-redo")
      evidence.checks.push({id:"property-observations",owner:id,field,options,listedOptions:options,verified})
    }
  }
  const reopenRaster=await raster(), reopenJournal=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),reopenJournal)
  await ready(reopenRaster,"Reopened original captions on all three rows")
}

try{
  const parent=await journal()
  const [message]=await Promise.race([once(messages,"line"),completed.then(code=>{throw Error(`QA fixture exited ${code}: ${fixtureErrors}`)})])
  ;({path:installation}=JSON.parse(message))
  await open(true)
  if(resourceMode){
    await tree(menu+"/entry/0").click()
    await selectCaptionDictionary(page)
    await verifyRows()
    await verifyPresets()
  }else if(area==="main-menu-stock-font-scale")await verifyStockScales()
  else if(area==="authored-row-typography")await verifyRows()
  else await verifyPresets()
  await editor.close()
  assert.deepEqual(await journal(),parent)
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Browser logs:")[0]
  evidence.diagnostics=await editorFailure(page).catch(()=>null)
  if(page && !page.isClosed())await page.screenshot({path:path.join(run,"caption-failure.png")}).catch(()=>{})
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}finally{
    fixture.stdin.end()
    assert.equal(await completed,0,fixtureErrors)
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
