import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,connect,editorFailure,expectedNumber,journal,root,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output), profile=path.join(run,"heading-profile")
const menu="MENUPAGE_START_MENU", owner=menu+"/heading", backdrop=menu+"/backdrop"
const shadow="header.passColor", foreground="text.color", face="text.face"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,"main-menu-heading"],
  {windowsHide:true})
const completed=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let page, installation, fixtureErrors=""
fixture.stderr.setEncoding("utf8").on("data",text=>{fixtureErrors+=text})

const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const history=()=>page.getByRole("list",{name:"Edit transactions"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const readout=field=>row(field).locator("dd").innerText()
const input=(field,label)=>row(field).getByLabel(label,{exact:true})
const numberInput=(field,label)=>row(field).locator(`input[aria-label="${label}"]`)
const inkRect=()=>page.locator(`.design-selection[data-owner="${owner}"]`)
const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
const saved=async()=>JSON.parse(await record())
const raster=()=>canvas().evaluate(async node=>{
  const pixels=node.getContext("2d").getImageData(0,0,node.width,node.height).data
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",pixels))
  return Array.from(hash,byte=>byte.toString(16).padStart(2,"0")).join("")
})
const painted=(hash,label)=>until(async()=>await raster()===hash,label)
const changed=(hash,label)=>until(async()=>{const next=await raster();return next!==hash && next},label)
const picker=()=>page.locator('[data-slot="color-picker-panel"]:visible')
const hex=()=>picker().getByRole("textbox",{name:"Hex",exact:true})
const observe=(field,verified,options=[])=>evidence.checks.push({id:"property-observations",owner,field,verified,
  options,listedOptions:options})

async function open(first){
  page=await editor.launch(profile)
  if(first) await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false,{keyboard:true})
  if(!await history().isVisible())await page.getByRole("tab",{name:"History",exact:true}).click()
  await history().waitFor()
}

async function edit(id,field,value,perform,delta=1,related={}){
  const before=await saved(), expected=structuredClone(before.overrides)
  expected[id]??={}
  for(const [key,next] of Object.entries({...related,[field]:value})){
    if(next===undefined) delete expected[id][key]
    else expected[id][key]=next
  }
  if(!Object.keys(expected[id]).length) delete expected[id]
  evidence.step=`${field} at revision ${before.revision+1}`
  await perform()
  const after=await until(async()=>{
    const current=await saved()
    assert.ok(current.revision<=before.revision+1,evidence.step+" committed more than once")
    return current.revision===before.revision+1 && current
  },evidence.step)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.runtimeRevision,after.revision)
  const event=after.history[Math.min(before.cursor,after.cursor)]
  assert.equal(event.element,id)
  assert.deepEqual(after.overrides,expected)
  assert.deepEqual(after.editor??{},before.editor??{})
  assert.deepEqual(after.project??{},before.project??{})
  await history().locator(`li[data-revision="${event.revision}"][data-applied="${delta>0}"]`).waitFor({state:"attached"})
  evidence.checks.push({id:"transaction",owner:id,field,value,revision:after.revision})
}

async function lifecycle(field,label,value,before,authored){
  await edit(owner,field,undefined,()=>button(row(field),`Reset ${label} to Original`).click())
  await painted(before,label+" reset")
  await edit(owner,field,value,()=>button(page,"Undo").click(),-1)
  await painted(authored,label+" undo reset")
  await edit(owner,field,undefined,()=>button(page,"Redo").click())
  await painted(before,label+" redo reset")
  await edit(owner,field,value,()=>button(page,"Undo").click(),-1)
  await painted(authored,label+" retained for reopening")
}

async function ink(rgb){
  return canvas().evaluate((node,colour)=>{
    const height=Math.min(node.height,Math.ceil(node.height*100/448))
    const x0=Math.floor(node.width*0.52), width=node.width-x0
    const data=node.getContext("2d").getImageData(x0,0,width,height).data
    let count=0,left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,alpha=0
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<4 || colour.some((value,j)=>Math.abs(value-data[i+j])>4))continue
      const x=x0+(i/4)%width, y=Math.floor(i/4/width)
      count++
      left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)
      alpha=Math.max(alpha,data[i+3])
    }
    return count?{count,left,top,right,bottom,alpha}:null
  },rgb)
}

function inkBounds({left,top,right,bottom,alpha}){
  return {left,top,right,bottom,alpha}
}

async function inspectTransitionFrame(label){
  const frame=await canvas().evaluate(async node=>{
    const {width,height,dataset}=node
    const context=node.getContext("2d")
    const upper=Math.ceil(height*100/448)
    const split=Math.floor(width/2)
    const regions=[[0,0,split,upper],[split,0,width-split,upper],[0,upper,width,height-upper]]
    const read=regions.map(region=>context.getImageData(...region).data)
    return {alpha:Number(dataset.backdropAlpha),logoSubmissions:Number(dataset.logoSubmissions),canvasContextLost:context.isContextLost(),
      regions:await Promise.all(read.map(async pixels=>{
        let painted=0
        for(let index=3;index<pixels.length;index+=4)if(pixels[index]>0)painted++
        const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",pixels))
        return {painted,sha256:Array.from(hash,byte=>byte.toString(16).padStart(2,"0")).join("")}
      }))}
  })
  evidence.checks.push({id:"transition-frame",label,...frame})
  return frame
}

async function viewCommand(submenu,name){
  const view=button(page,"View Options")
  await view.click()
  for(const entry of ["Backdrop Transition",submenu])
    await page.getByRole("menuitem",{name:entry,exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name,exact:true}).press("Enter")
  await until(async()=>await view.getAttribute("aria-expanded")==="false",name+" closed View Options")
}

async function phase(label,alpha){
  await viewCommand("Fixed Phase",label)
  await until(async()=>Number(await canvas().getAttribute("data-backdrop-alpha"))===alpha,"painted phase "+alpha)
}

async function choiceMenu(field,label,options){
  await search().fill(label)
  await input(field,label).press("Enter")
  await until(async()=>await page.getByRole("option").count()===options.length,label+" choices")
  for(const option of options) assert.equal(await page.getByRole("option",{name:option,exact:true}).count(),1)
  return name=>page.getByRole("option",{name,exact:true}).press("Enter")
}

async function numericLayout(field,label,draft,value,invalid,snapshot=raster){
  evidence.step=label+" layout draft"
  await search().fill(label)
  const control=numberInput(field,label)
  const recordBefore=await record(), before=await snapshot()
  await control.fill(String(draft))
  const next=await until(async()=>{const current=await snapshot();return current!==before && current},label+" layout preview")
  assert.deepEqual(await record(),recordBefore)
  await control.fill(String(invalid))
  assert.equal(await control.getAttribute("aria-invalid"),"true")
  await control.press("Enter")
  assert.deepEqual(await record(),recordBefore)
  await until(async()=>await snapshot()===before,label+" invalid layout draft restores baseline")
  await control.fill(String(draft))
  await until(async()=>await snapshot()===next,label+" valid layout draft returns")
  await control.press("Escape")
  await until(async()=>await snapshot()===before,label+" layout cancel")
  assert.deepEqual(await record(),recordBefore)
  await control.fill(String(draft))
  await edit(owner,field,value,()=>control.press("Enter"))
  assert.equal(await control.inputValue(),String(value))
  await until(async()=>await snapshot()===next,label+" stores the preview")
  return {before,next}
}

const numbers=[
  ["header.passX","Heading Shadow X",-7,-82.456,-82.46,17000],
  ["header.passY","Heading Shadow Y",7,46.126,46.13,-17000],
  ["text.scaleX","Horizontal Font Scale",1,1.286,1.29,0],
  ["text.scaleY","Vertical Font Scale",2,1.626,1.63,17],
  ["text.size","Font Size",21,24.126,24.13,0],
]
const authoredShadow=[49,230,106,200], authoredForeground=[35,80,246,255], stockPink=[255,150,225]
const complete=["control","effective-value","setter","design","invalid-recovery","preview","cancel","single-commit",
  "scoped-reset","sibling-preserved","undo-redo","reopen"]

async function duplicateHeading(){
  const before=await saved(),stockPixels=await raster()
  await tree(owner).click()
  await tree(owner).press("Control+d")
  const duplicate=await until(async()=>{
    const next=await saved()
    return next.revision===before.revision+1 && next
  },"Ctrl+D on the source Main Menu Heading creates one duplicate")
  const event=duplicate.history[duplicate.cursor-1],copy=event.element
  assert.equal(event.command,"duplicate")
  const instance=duplicate.overrides[copy]["core.instance"]
  assert.equal(instance.source,owner)
  assert.equal(instance.creation["text.key"],"FEM_MM")
  assert.notEqual(instance.caption.key,instance.creation["text.key"])
  await tree(copy).click()
  await search().fill("Location")
  for(const [axis,value] of [["X",630],["Y",10]]){
    const field="layout."+axis.toLowerCase(),control=numberInput(field,axis)
    await control.fill(String(value))
    await edit(copy,field,value,()=>control.press("Enter"))
  }
  const eye=tree(owner).locator("..").getByRole("button",{name:"Hide in Designer · Main Menu Heading",exact:true})
  const placed=await saved()
  await eye.click()
  await until(async()=>(await saved()).editor?.[owner]?.["editor.visible"]===0,"hide original heading")
  assert.equal((await saved()).runtimeRevision,placed.runtimeRevision)
  await painted(stockPixels,"copied heading alone matches both source draw passes")
  await search().fill("Heading Shadow X")
  const offset=input("header.passX","Heading Shadow X")
  assert.equal(await offset.inputValue(),"-7")
  const baseline=await record(),foregroundBefore=inkBounds(await ink(stockPink))
  await offset.fill("-28.125")
  const draft=await changed(stockPixels,"copy shadow offset preview")
  assert.deepEqual(await record(),baseline)
  assert.deepEqual(inkBounds(await ink(stockPink)),foregroundBefore)
  await edit(copy,"header.passX",-28.13,()=>offset.press("Enter"))
  await painted(draft,"copy shadow commit")
  await edit(copy,"header.passX",undefined,()=>button(row("header.passX"),"Reset Heading Shadow X to Creation Defaults").click())
  await painted(stockPixels,"copy shadow creation reset")
  await edit(copy,"header.passX",-28.13,()=>button(page,"Undo").click(),-1)
  await painted(draft,"Undo copy shadow reset")
  const committed=await record()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),committed)
  await painted(draft,"reconnected copied heading, hidden source and saved appearance")
  await edit(copy,"header.passX",undefined,()=>button(page,"Redo").click())
  await painted(stockPixels,"Redo after reconnect")
  while((await saved()).cursor>before.cursor){
    const cursor=(await saved()).cursor
    await button(page,"Undo").click()
    await until(async()=>(await saved()).cursor===cursor-1,"Undo duplicate heading journey")
  }
  const restored=await saved()
  assert.deepEqual(restored.overrides,before.overrides)
  assert.deepEqual(restored.editor??{},before.editor??{})
  assert.deepEqual(restored.hierarchy??{},before.hierarchy??{})
  await painted(stockPixels,"original heading after Undo duplicate")
  evidence.checks.push({id:"source-heading-duplicate",owner,copy,key:instance.caption.key,stockPixels,shadowPixels:draft})
}

async function journey(){
  const parent=await journal()
  const [message]=await Promise.race([once(messages,"line"),completed.then(code=>{
    throw Error(`QA fixture exited ${code}: ${fixtureErrors}`)
  })])
  ;({path:installation}=JSON.parse(message))
  await open(true)
  if(await tree(menu).getAttribute("aria-expanded")==="false")await tree(menu).locator(".disclosure").click()
  await tree(backdrop).click()
  await search().fill("Opacity")
  const opacity=input("surface.opacity","Opacity")
  await opacity.fill("0")
  await edit(backdrop,"surface.opacity",0,()=>opacity.press("Enter"))
  const stock=await until(()=>ink(stockPink),"stock foreground ink")
  const dark=await until(()=>ink([30,30,30]),"stock separate dark pass")
  const width=await canvas().evaluate(node=>node.width)
  assert.ok(Math.abs(stock.right-(width-width*10/640))<=2)
  assert.ok(dark.right<stock.right && dark.bottom>stock.bottom)
  await duplicateHeading()
  if(process.argv.includes("--heading-duplicate")){
    await editor.close()
    assert.deepEqual(await journal(),parent)
    return
  }
  const box=await canvas().boundingBox()
  const resolution=await canvas().evaluate(node=>({w:node.width,h:node.height}))
  await page.mouse.click(box.x+(stock.right-3)*box.width/resolution.w,box.y+(stock.top+3)*box.height/resolution.h)
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","canvas heading selection")
  await search().fill("Source")
  assert.equal(await row("source.placement").count(),1)
  assert.equal(await readout("source.placement"),"Right 10 · Top 10 px")
  const measured=await readout("source.bounds")
  assert.match(measured,/^W \d+(\.\d{1,2})? · H \d+(\.\d{1,2})? px$/)
  assert.ok(await inkRect().isVisible())
  evidence.checks.push({id:"source-heading",owner,stock,dark,measured,anchor:{right:10,top:10}})
  for(const field of ["source.placement","source.bounds"]) observe(field,["control","effective-value"])

  const beforeDisclosures=await record()
  await search().fill("")
  for(const [name,child,expected] of [["Font Scale","text.scaleY","X 1× · Y 2×"],["Pass Offset","header.passY","X -7 px · Y 7 px"]]){
    const trigger=button(panel(),name)
    if(await trigger.getAttribute("aria-expanded")==="true")await trigger.press("Enter")
    assert.match(await trigger.innerText(),new RegExp(expected))
    assert.equal(await row(child).count(),0)
    await trigger.press("Space")
    await row(child).waitFor({state:"visible"})
    await trigger.press("Enter")
    await search().fill(child)
    await row(child).waitFor({state:"visible"})
    assert.equal(await trigger.getAttribute("aria-expanded"),"true")
    await search().fill("")
    assert.equal(await trigger.getAttribute("aria-expanded"),"false")
    evidence.checks.push({action:"Signed compound summary and child-ID search restore the previous disclosure",name,expected})
  }
  assert.deepEqual(await record(),beforeDisclosures)

  for(const [field,label,original,draft,value,invalid] of numbers){
    evidence.step=label+" draft"
    await search().fill(label)
    const knob=input(field,label)
    assert.equal(await knob.inputValue(),String(original))
    const prior=await record(), before=await raster(), foregroundBefore=await ink(stockPink)
    const dims=()=>inkRect().evaluate(node=>[parseFloat(node.style.width),parseFloat(node.style.height)])
    const originalSize=await dims()
    await knob.fill(String(draft))
    const preview=await changed(before,label+" preview")
    assert.deepEqual(await record(),prior)
    if(field.startsWith("header.")) assert.deepEqual(inkBounds(await ink(stockPink)),inkBounds(foregroundBefore))
    const previewSize=await dims()
    if(field==="text.scaleX") assert.equal(previewSize[1],originalSize[1])
    if(field==="text.scaleY") assert.equal(previewSize[0],originalSize[0])
    if(field.startsWith("text.")) assert.notDeepEqual(previewSize,originalSize)
    await knob.fill(String(invalid))
    assert.equal(await knob.getAttribute("aria-invalid"),"true")
    await painted(before,label+" invalid draft restores committed ink")
    await knob.press("Enter")
    assert.deepEqual(await record(),prior)
    await knob.fill(String(draft))
    await painted(preview,label+" recovers from invalid draft")
    await knob.press("Escape")
    await painted(before,label+" cancels valid draft")
    assert.deepEqual(await record(),prior)
    await knob.fill(String(draft))
    await edit(owner,field,value,()=>knob.press("Enter"))
    assert.equal(await knob.inputValue(),String(value))
    await painted(preview,label+" persists canonical preview")
    await lifecycle(field,label,value,before,preview)
  }

  for(const [field,label,value] of [[shadow,"Heading Shadow Colour",authoredShadow],[foreground,"Text Colour",authoredForeground]]){
    await search().fill(label)
    const before=await raster(), prior=await record()
    const peer=field===shadow?stockPink:authoredShadow.slice(0,3), unaffected=await ink(peer)
    const swatch=button(row(field),label), digits=value.map(byte=>byte.toString(16).padStart(2,"0")).join("")
    await swatch.click()
    await hex().fill(digits)
    const preview=await changed(before,label+" preview")
    assert.deepEqual(await ink(peer),unaffected)
    await hex().fill("#")
    assert.equal(await hex().getAttribute("aria-invalid"),"true")
    await painted(preview,label+" keeps last valid preview")
    await hex().press("Escape")
    await painted(before,label+" cancels draft")
    assert.deepEqual(await record(),prior)
    await hex().fill(digits)
    await edit(owner,field,value,()=>hex().press("Enter"))
    if(await hex().isVisible()) await hex().press("Escape")
    await painted(preview,label+" commit")
    await lifecycle(field,label,value,before,preview)

    await swatch.click()
    await picker().locator('[data-slot="color-picker-format-trigger"]').click()
    await page.getByRole("menuitemradio",{name:/^RGB\b/i}).click()
    const red=picker().getByRole("spinbutton",{name:"Red",exact:true})
    assert.equal(await red.inputValue(),String(value[0]))
    const rgb=[value[0]+20,...value.slice(1)]
    await red.fill(String(rgb[0]))
    const channelPreview=await changed(preview,label+" RGB channel preview")
    await edit(owner,field,rgb,()=>red.press("Tab"))
    await painted(channelPreview,label+" RGB channel committed")
    await page.keyboard.press("Escape")
    await picker().waitFor({state:"hidden"})
    await edit(owner,field,value,()=>button(page,"Undo").click(),-1)
    await painted(preview,label+" RGB channel undo")
  }

  await search().fill("Font Family")
  const font=panel().getByRole("combobox",{name:"Font Family",exact:true})
  await until(async()=>await font.inputValue()==="Pricedown Black","source exact heading family")
  assert.equal(await font.getAttribute("aria-description"),"Pricedown Black (Default)")
  assert.equal(await row(face).getAttribute("data-modified"),"false")
  const choice="Pricedown Semi Bold", fontBefore=await raster()
  await font.click()
  await font.fill(choice)
  const option=page.getByRole("option",{name:choice,exact:true})
  const selectedBytes=await fs.readFile(path.join(root,"resources/fonts/pricedown/Pricedown-SemiBold.ttf"))
  const selectedFace=`font:${createHash("sha256").update(selectedBytes).digest("hex")}:0`
  await edit(owner,face,selectedFace,()=>option.click())
  const fontInk=await changed(fontBefore,"exact heading face changes ink")
  assert.equal(await font.inputValue(),choice)
  assert.equal(await row(face).getAttribute("data-modified"),"true")
  await lifecycle(face,"Font Family",selectedFace,fontBefore,fontInk)

  await phase("Previous (0%)",0)
  const optionsFrame=await inspectTransitionFrame("Options phase zero")
  const previous=await until(()=>ink(stockPink),"outgoing Options title ink")
  assert.equal(previous.alpha,255)
  assert.equal(await ink(authoredForeground.slice(0,3)),null)
  assert.equal(await ink(authoredShadow.slice(0,3)),null)
  const outgoing=await raster()
  let prior=outgoing
  for(const name of ["Start Game","Quit Game"]){
    await viewCommand("Previous Screen",name)
    prior=await changed(prior,name+" outgoing caption composition")
    assert.equal((await ink(stockPink)).alpha,255)
    const frame=await inspectTransitionFrame(name+" phase zero")
    assert.deepEqual(frame.regions[0],optionsFrame.regions[0])
    assert.notDeepEqual(frame.regions[1],optionsFrame.regions[1])
    assert.notDeepEqual(frame.regions[2],optionsFrame.regions[2])
  }
  await viewCommand("Previous Screen","Options")
  await painted(outgoing,"previous Options restored")
  const restored=await inspectTransitionFrame("Options after selecting other samples")
  assert.deepEqual(restored.regions,optionsFrame.regions)
  await phase("Midpoint",128)
  const fading=[await ink(stockPink),await ink(authoredForeground.slice(0,3)),await ink(authoredShadow.slice(0,3))]
  assert.ok(fading.every(Boolean))
  assert.equal(fading[2].alpha,128)
  assert.ok(fading[0].alpha>=127 && fading[1].alpha>=128)
  await viewCommand("Previous Screen","Startup")
  await until(async()=>await ink(stockPink)===null,"startup omits outgoing captions")
  await phase("Target (100%)",255)
  await painted(fontInk,"target caption composition restored")
  assert.equal((await ink(authoredShadow.slice(0,3))).alpha,200)
  evidence.checks.push({id:"caption-crossfade",owner,previous,midpoint:fading,previousScreens:["Options","Start Game","Quit Game","Startup"]})

  const authored=await record()
  await page.screenshot({path:path.join(run,"main-menu-heading.png")})
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),authored)
  assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  await painted(fontInk,"reopened heading composite")
  for(const [field,label,,,value] of numbers){
    await search().fill(label)
    assert.equal(await input(field,label).inputValue(),String(value))
    observe(field,complete)
  }
  for(const field of [shadow,foreground]) observe(field,complete,["HEX","RGB"])
  await search().fill("Font Family")
  assert.equal(await panel().getByRole("combobox",{name:"Font Family",exact:true}).inputValue(),choice)
  assert.equal(await row(face).getAttribute("data-modified"),"true")
  observe(face,["control","effective-value","setter","single-commit","design","scoped-reset","sibling-preserved","undo-redo","reopen"])

  const placement="layout.placement",x="layout.x",y="layout.y",sizing="layout.sizing"
  const widthField="layout.width",heightField="layout.height"
  const placementChoices=["Automatic","Explicit"], sizingChoices=["Content","Fixed"]
  const measuredField=field=>row(field).locator("output").innerText()
  const selectionGeometry=()=>inkRect().evaluate(node=>JSON.stringify({left:node.style.left,top:node.style.top,
    width:node.style.width,height:node.style.height}))
  const reset=(field,label)=>button(row(field),`Reset ${label} to Original`).click()
  const layoutCanvas=await canvas().evaluate(node=>({w:node.width,zoom:Number(node.dataset.zoom)}))
  await search().fill("Location")
  assert.equal(await measuredField(x),"630")
  assert.equal(await measuredField(y),"10")
  const placementBytes=await record()
  let place=await choiceMenu(placement,"Placement",placementChoices)
  await page.keyboard.press("Escape")
  assert.deepEqual(await record(),placementBytes)
  place=await choiceMenu(placement,"Placement",placementChoices)
  await edit(owner,placement,1,()=>place("Explicit"))
  await search().fill("Location")
  assert.equal(await input(x,"X").inputValue(),"630")
  assert.equal(await input(y,"Y").inputValue(),"10")
  await painted(fontInk,"explicit source location keeps the caption")
  const xDraft=await numericLayout(x,"X",535.456,535.46,17000)
  await search().fill("Location")
  await lifecycle(x,"Location X",535.46,xDraft.before,xDraft.next)
  const yDraft=await numericLayout(y,"Y",70.126,70.13,-17000)
  await search().fill("Location")
  await lifecycle(y,"Location Y",70.13,yDraft.before,yDraft.next)
  await edit(owner,x,0,async()=>{await input(x,"X").fill("0");await input(x,"X").press("Enter")})
  await edit(owner,y,0,async()=>{await input(y,"Y").fill("0");await input(y,"Y").press("Enter")})
  assert.equal((await saved()).overrides[owner][placement],1)
  await changed(fontInk,"explicit zero does not resolve to the original anchor")
  await search().fill("Placement")
  await edit(owner,placement,0,()=>reset(placement,"Placement"))
  await painted(fontInk,"automatic placement ignores dormant explicit origin")
  assert.equal(await measuredField(x),"630")
  assert.equal(await measuredField(y),"10")
  await edit(owner,placement,1,()=>button(page,"Undo").click(),-1)
  await edit(owner,placement,0,()=>button(page,"Redo").click())
  await painted(fontInk,"placement redo restores source anchor")
  const anchorBox=await inkRect().boundingBox()
  const start={x:Math.round(anchorBox.x+anchorBox.width*0.5),y:Math.round(anchorBox.y+anchorBox.height*0.5)}
  const drag=-28
  const moved=Number(expectedNumber(630+drag/layoutCanvas.zoom*640/layoutCanvas.w))
  await edit(owner,x,moved,async()=>{
    await page.mouse.move(start.x,start.y)
    await page.mouse.down()
    await page.mouse.move(start.x+drag,start.y,{steps:4})
    await page.mouse.up()
  },1,{[placement]:1,[y]:undefined})
  await until(async()=>await input(x,"X").inputValue()===String(moved),"canvas drag acknowledged by the inspector")
  await edit(owner,x,Number(expectedNumber(moved+1)),()=>canvas().press("ArrowRight"))

  await search().fill("Sizing")
  const contentWidth=Number(await measuredField(widthField)), contentHeight=Number(await measuredField(heightField))
  assert.ok(contentWidth>0 && contentHeight>0)
  let sizeChoice=await choiceMenu(sizing,"Sizing",sizingChoices)
  const beforeCancel=await record()
  await page.keyboard.press("Escape")
  assert.deepEqual(await record(),beforeCancel)
  sizeChoice=await choiceMenu(sizing,"Sizing",sizingChoices)
  await edit(owner,sizing,1,()=>sizeChoice("Fixed"),1,{[widthField]:contentWidth,[heightField]:contentHeight})
  assert.equal(await numberInput(widthField,"Width").inputValue(),String(contentWidth))
  assert.equal(await numberInput(heightField,"Height").inputValue(),String(contentHeight))

  for(const [field,label,draft,value] of [[widthField,"Width",65.456,65.46],[heightField,"Height",12.126,12.13]]){
    const dim=await numericLayout(field,label,draft,value,-1,selectionGeometry)
    await search().fill("Sizing")
    await edit(owner,field,undefined,()=>reset(field,"Size "+label))
    const former=await saved()
    await until(async()=>await numberInput(field,label).inputValue()===expectedNumber(former.originals[owner][field]),
      label+" shows the captured original")
    const sizeRestored=await selectionGeometry()
    await edit(owner,field,value,()=>button(page,"Undo").click(),-1)
    await until(async()=>await selectionGeometry()===dim.next,label+" undo restores Fixed geometry")
    await edit(owner,field,undefined,()=>button(page,"Redo").click())
    await until(async()=>await selectionGeometry()===sizeRestored,label+" redo restores captured geometry")
    await edit(owner,field,value,()=>button(page,"Undo").click(),-1)
  }
  const fixedPixels=await raster()
  await edit(owner,sizing,undefined,()=>reset(sizing,"Sizing"))
  const reflowed=await changed(fixedPixels,"Content restores uncut label")
  assert.equal(await measuredField(widthField),String(contentWidth))
  await edit(owner,sizing,1,()=>button(page,"Undo").click(),-1)
  await painted(fixedPixels,"Sizing undo restores clipping")
  await edit(owner,sizing,undefined,()=>button(page,"Redo").click())
  await painted(reflowed,"Sizing redo restores measured content")
  for(const edge of ["Left","Top","Right","Bottom"]){
    const field="layout.padding"+edge, label="Padding "+edge
    const preview=await numericLayout(field,label,5.126,5.13,-1,selectionGeometry)
    await edit(owner,field,undefined,()=>reset(field,label))
    await until(async()=>await selectionGeometry()===preview.before,label+" scoped reset")
    await edit(owner,field,5.13,()=>button(page,"Undo").click(),-1)
    await until(async()=>await selectionGeometry()===preview.next,label+" undo")
    await edit(owner,field,undefined,()=>button(page,"Redo").click())
    await until(async()=>await selectionGeometry()===preview.before,label+" redo")
    await edit(owner,field,5.13,()=>button(page,"Undo").click(),-1)
  }
  await search().fill("Sizing")
  const restoreFixed=await choiceMenu(sizing,"Sizing",sizingChoices)
  await edit(owner,sizing,1,()=>restoreFixed("Fixed"))
  const layoutJournal=await record(), layoutPixels=await raster()
  await editor.close()
  await open(false)
  assert.deepEqual(await record(),layoutJournal)
  await painted(layoutPixels,"reopened heading placement, size and padding")
  for(const field of [x,y,widthField,heightField]) observe(field,[...complete,"derived"])
  for(const edge of ["Left","Top","Right","Bottom"]) observe("layout.padding"+edge,complete)
  const choiceJourney=["control","effective-value","setter","single-commit","design","scoped-reset","sibling-preserved",
    "undo-redo","reopen","dependent-fields","cancel"]
  observe(placement,choiceJourney,placementChoices)
  observe(sizing,choiceJourney,sizingChoices)
  evidence.checks.push({id:"heading-layout-journey",owner,source:{x:630,y:10},explicitOrigin:{x:0,y:0},drag,contentWidth,contentHeight})
  await editor.close()
  assert.deepEqual(await journal(),parent)
}
try{
  await journey()
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Browser logs:")[0]
  evidence.diagnostics=await editorFailure(page).catch(()=>null)
  if(page && !page.isClosed())await page.screenshot({path:path.join(run,"heading-failure.png")}).catch(()=>{})
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}finally{
    fixture.stdin.end()
    assert.equal(await completed,0,fixtureErrors)
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
