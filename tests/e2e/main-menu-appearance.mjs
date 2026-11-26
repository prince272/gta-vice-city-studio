import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {decodeFrame, retainFrame} from "./design-frame.mjs"
import {button, editorFailure, stoppedEditor, trackedEdits, until, privateAuthoringLease} from "./stopped-editor.mjs"

const output = process.argv[2]
const colourDiagnostic=process.argv.includes("--caption-colour-peers")
const profile = path.join(path.dirname(output), "appearance-profile")
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-appearance"), {journal,store}=lease
const edits = trackedEdits(evidence,store)
const screen = "MENUPAGE_START_MENU"
const owners = [screen+"/heading", ...[0,1,2].map(slot=>screen+"/entry/"+slot)]
const states = ["Selected", "Hovered", "Focused", "Pressed", "Disabled"]
const textColour = "text.color"
const rgb = [8, 236, 90]
const authored = [...rgb, 192]
let page, owner, initial

const tree = id=>page.locator('[data-instance-id="'+id+'"]')
const panel = ()=>page.getByRole("region",{name:"Selected properties"})
const trigger = label=>button(panel(),label)
const picker = ()=>page.locator('[data-slot="color-picker-panel"]:visible')
const hex = ()=>picker().getByRole("textbox",{name:"Hex",exact:true})
const channel = name=>picker().getByRole("spinbutton",{name,exact:true})
const search = ()=>panel().getByRole("textbox",{name:"Search Properties"})
const act = (label, perform, step)=>edits.action(owner,label,perform,step)
const reset = label=>act("Reset "+label,()=>button(panel(),`Reset ${label} to Original`).click())
const stateField = state=>`state.${state.toLowerCase()}.${textColour}`

async function open(first) {
  page = await editor.launch(profile)
  const ready = () => page.getByLabel("Installation Folder").waitFor({timeout:8000})
  try { await ready() }
  catch (error) {
    const diagnostic = await editorFailure(page)
    if(diagnostic.nativeWindow?.visible!==false || diagnostic.body || diagnostic.rendererErrors?.length) throw error
    evidence.checks.push({id:"blank-window-launch-retry",diagnostic})
    await editor.close()
    page = await editor.launch(profile)
    await ready()
  }
  await lease.connect(page)
  if (await tree(screen).getAttribute("aria-expanded")==="false") await tree(screen).locator(".disclosure").click()
}

async function select(id) {
  owner = id
  await tree(id).click()
  await search().fill("Text Colour")
  await trigger("Text Colour").waitFor()
}

async function selectState(state) {
  await panel().getByRole("combobox",{name:"State",exact:true}).click()
  await page.getByRole("option",{name:state,exact:true}).click()
}

async function sampleState(state) {
  const view = button(page,"View Options")
  const submenu = page.getByRole("menuitem",{name:"Preview State",exact:true})
  await view.press("Enter")
  await submenu.press("ArrowRight")
  const samples = page.locator('[data-slot="dropdown-menu-sub-content"]')
  const item = samples.getByRole("menuitemradio",{name:state,exact:true})
  await until(()=>samples.getByRole("menuitemradio").evaluateAll(items=>items.includes(document.activeElement)),
    "keyboard focus inside Preview State submenu")
  await page.keyboard.press("Home")
  for(const name of ["Normal",...states]) {
    if(name===state) break
    await page.keyboard.press("ArrowDown")
  }
  await until(()=>item.evaluate(node=>node===document.activeElement),`focused ${state} preview sample`)
  await page.keyboard.press("Enter")
  const open = await view.getAttribute("aria-expanded")
  if (open === "true") await page.keyboard.press("Escape")
}

async function sampleInk(solid = rgb, withFrame=false) {
  const snapshot=await page.locator("canvas.design-surface").evaluate((canvas,{solid:[red,green,blue],withFrame})=>{
    const scratch = document.createElement("canvas")
    scratch.width = canvas.width
    scratch.height = canvas.height
    const ctx = scratch.getContext("2d",{willReadFrequently:true})
    ctx.drawImage(canvas,0,0)
    const samples=[[2,75,0,640], ...[170,199,228].map(y=>[y-1,y+27,230,410])].map(([top,bottom,left,right])=>{
      const scale = canvas.height/448
      const {data} = ctx.getImageData(Math.floor(left*canvas.width/640),Math.floor(top*scale),
        Math.floor((right-left)*canvas.width/640),Math.floor((bottom-top)*scale))
      let hash = 2166136261
      let saturated = 0
      for (let at=0; at<data.length; at+=4) {
        const [r,g,b] = data.subarray(at,at+3)
        hash = Math.imul(hash^(r<<16|g<<8|b),16777619)
        if (r===red && g===green && b===blue) saturated++
      }
      return {hash,saturated}
    })
    if(!withFrame)return samples
    return {png:scratch.toDataURL("image/png"),width:canvas.width,height:canvas.height,
      metadata:{...canvas.dataset},samples}
  },{solid,withFrame})
  return withFrame?decodeFrame(snapshot):snapshot
}

async function assertInk(slot, base, changed, opaque=false, comparison) {
  let observed
  async function record() {
    for(const [label,frame] of [["expected",comparison.stockFrame],["observed",observed]]) {
      const file=owner.replaceAll("/","-")+"-"+comparison.state+"-colour-redo-"+label+".png"
      await retainFrame(output,evidence,file,frame,{owner,state:comparison.state,label,
        journalRevision:label==="observed"?comparison.revision:comparison.stockRevision,slot})
    }
  }
  try {
    const drawn = await until(async()=>{
      const measured=await sampleInk(rgb,!!comparison)
      if(comparison)observed=measured
      const samples=comparison?measured.samples:measured
      return (samples[slot].hash!==base[slot].hash)===changed && (!opaque || samples[slot].saturated>0) && samples
    },`Design ink on owner ${slot}`)
    assert.deepEqual(drawn.filter((_,i)=>i!==slot),base.filter((_,i)=>i!==slot))
    if(comparison && colourDiagnostic)await record()
    return drawn
  } catch(error) {
    if(comparison && observed) {
      try {await record()}
      catch(captureError) {evidence.frameCaptureFailure=String(captureError)}
    }
    throw error
  }
}

async function enter(label, value, bytes) {
  await trigger(label).click()
  await hex().fill(value)
  const result=await act("Set "+label,()=>hex().press("Enter"))
  const field=label==="Text Colour"?textColour:stateField(label.split(" ")[0])
  assert.deepEqual(result.overrides[owner][field],bytes)
  await hex().press("Escape")
  await picker().waitFor({state:"hidden"})
}

async function checkEscapedDraft(slot, stock) {
  evidence.step="Preserve and cancel the uncommitted Text Colour preview for "+owner
  const before=await journal()
  await trigger("Text Colour").click()
  await hex().fill("08EC5A")
  const preview=await assertInk(slot,stock,true,true)
  await hex().press("Control+a")
  await page.keyboard.insertText("#11223344x")
  assert.equal(await hex().inputValue(),"#11223344x")
  assert.deepEqual(await sampleInk(),preview)
  await hex().press("Enter")
  assert.equal(await hex().getAttribute("aria-invalid"),"true")
  assert.deepEqual(await sampleInk(),preview)
  assert.deepEqual(await journal(),before)
  await hex().fill("#")
  assert.equal(await hex().getAttribute("aria-invalid"),"true")
  assert.deepEqual(await sampleInk(),preview)
  await hex().press("Escape")
  await assertInk(slot,stock,false)
  assert.deepEqual(await journal(),before)
  await hex().press("Escape")
  await picker().waitFor({state:"hidden"})
  evidence.checks.push({id:"cancelled-hex-draft",owner,stock,preview})
}

async function checkPointerCancel(slot, stock, loseCapture = false) {
  const before=await journal()
  await trigger("Text Colour").click()
  const area=picker().locator('[data-slot="color-picker-area"]')
  const origin=await area.boundingBox()
  await area.evaluate(node=>node.addEventListener("pointerdown",event=>node.dataset.testPointer=event.pointerId,{once:true}))
  await page.mouse.move(origin.x+origin.width*0.8,origin.y+origin.height*0.2)
  await page.mouse.down()
  const preview=await assertInk(slot,stock,true)
  await area.evaluate((node, loseCapture)=>{
    const pointerId=Number(node.dataset.testPointer)
    if (loseCapture) {
      if (!node.hasPointerCapture(pointerId)) throw Error("The active drag did not capture its pointer")
      node.releasePointerCapture(pointerId)
    } else {
      node.dispatchEvent(new PointerEvent("pointercancel",{pointerId,bubbles:true}))
    }
  },loseCapture)
  if (loseCapture) await page.mouse.move(origin.x+origin.width*0.7,origin.y+origin.height*0.3)
  await page.mouse.up()
  await assertInk(slot,stock,false)
  assert.deepEqual(await journal(),before)
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  evidence.checks.push({id:loseCapture?"lost-pointer-capture":"cancelled-pointer",owner,stock,preview})
}

async function checkPointerRelease(slot, stock) {
  const label="Text Colour"
  const before=await journal()
  await trigger(label).click()
  const area=picker().locator('[data-slot="color-picker-area"]')
  const bounds=await area.boundingBox()
  assert.ok(bounds)
  const x=bounds.x+bounds.width*0.65
  await area.evaluate(node=>node.addEventListener("pointerdown",event=>{
    node.dataset.testPointer=event.pointerId
  },{once:true}))
  await page.mouse.move(x,bounds.y+bounds.height*.4)
  let preview
  const saved=await act("Release captured colour drag",async()=>{
    await page.mouse.down()
    try {
      assert.ok(await area.evaluate(node=>node.hasPointerCapture(Number(node.dataset.testPointer))))
      const first=await assertInk(slot,stock,true)
      await page.mouse.move(x,bounds.y+bounds.height+24,{steps:8})
      preview=await assertInk(slot,first,true)
      assert.deepEqual(await journal(),before)
    } catch(error) {
      await page.keyboard.press("Escape")
      throw error
    } finally {
      await page.mouse.up()
    }
  })
  assert.deepEqual(saved.overrides[owner],{[textColour]:[0,0,0,255]})
  await assertInk(slot,preview,false)
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  await reset(label)
  await assertInk(slot,stock,false)
  evidence.checks.push({id:"valid-captured-drag-release",owner,preview,rgba:saved.overrides[owner][textColour]})
}

async function chooseColourFormat(format) {
  await picker().locator('[data-slot="color-picker-format-trigger"]').click()
  await page.getByRole("menuitemradio",{name:new RegExp("^"+format+"\\b","i")}).click()
}

async function checkChannels(slot, stock) {
  const label="Text Colour"
  const baseline=await journal()
  await trigger(label).click()
  await chooseColourFormat("RGB")
  const bytes=[255,150,225,255]
  for(const [name,text] of [["Red","255.001"],["Green","-0.001"],["Opacity","100.001%"]]) {
    const input=channel(name)
    await input.fill(text)
    await input.press("Enter")
    assert.equal(await input.getAttribute("aria-invalid"),"true")
    assert.equal(await input.inputValue(),text)
    assert.deepEqual(await journal(),baseline)
    await input.press("Escape")
  }
  evidence.checks.push({id:"out-of-range-colour-drafts",owner,field:textColour})
  for(const [index,name,value] of [[0,"Red",8],[1,"Green",236],[2,"Blue",90],[3,"Opacity",75.3]]) {
    const before=await journal()
    const previous=await sampleInk()
    const input=channel(name)
    await input.fill(String(value))
    assert.deepEqual(await journal(),before)
    await assertInk(slot,previous,true,index===2)
    const result=await act("Accept "+name+" on blur",()=>input.press("Tab"))
    bytes[index]=index===3 ? 192 : value
    assert.deepEqual(result.overrides[owner],{[textColour]:bytes})
  }
  assert.equal(await channel("Opacity").inputValue(),"75.29%")
  const opacity=picker().getByRole("slider",{name:"Opacity",exact:true})
  const hue=picker().getByRole("slider",{name:"Hue",exact:true})
  const opacityText=await opacity.getAttribute("aria-valuetext")
  const hueText=await hue.getAttribute("aria-valuetext")
  assert.equal(await opacity.getAttribute("aria-valuenow"),"75.29")
  assert.equal(opacityText,"75.29%")
  assert.equal(await hue.getAttribute("aria-valuenow"),"141.58")
  assert.ok(hueText.startsWith("141.58°, "),hueText)
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  await reset(label)
  await assertInk(slot,stock,false)
  assert.deepEqual((await store()).overrides,JSON.parse(baseline).overrides)
  evidence.checks.push({id:"rgb-opacity-blur",owner,rgba:bytes,opacityText,hueText})
}

async function checkRetainedDraft(slot,stock) {
  const selected=owner
  const before=await journal()
  await trigger("Text Colour").click()
  await hex().fill("08EC5A")
  const preview=await assertInk(slot,stock,true,true)
  await hex().fill("#G")
  assert.deepEqual(await sampleInk(),preview)
  await panel().getByRole("textbox",{name:"Search Properties"}).click()
  await picker().waitFor({state:"hidden"})
  await assertInk(slot,stock,false)
  assert.deepEqual(await journal(),before)
  await select(owners[2])
  await trigger("Text Colour").click()
  assert.equal(await hex().inputValue(),"FF96E1")
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  await select(selected)
  await trigger("Text Colour").click()
  assert.equal(await hex().inputValue(),"#G")
  assert.equal(await hex().getAttribute("aria-invalid"),"true")
  await editor.close()
  await open(false)
  assert.equal(await tree(selected).getAttribute("aria-selected"),"true")
  await select(selected)
  await trigger("Text Colour").click()
  assert.equal(await hex().inputValue(),"#G")
  assert.equal(await hex().getAttribute("aria-invalid"),"true")
  await assertInk(slot,stock,false)
  await hex().press("Escape")
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  assert.deepEqual(await journal(),before)
  evidence.checks.push({id:"invalid-light-dismiss-reselect-and-reopen",owner})
}

async function checkHeldChannel(slot,stock) {
  const label="Text Colour"
  await trigger(label).click()
  await channel("Opacity").focus()
  const saved=await act("Hold the opacity step key",async()=>{
    await page.keyboard.down("ArrowDown")
    try {
      await page.keyboard.down("ArrowDown")
      await page.keyboard.down("ArrowDown")
    } finally {
      await page.keyboard.up("ArrowDown")
    }
  })
  assert.deepEqual(saved.overrides[owner],{[textColour]:[255,150,225,252]})
  await assertInk(slot,stock,true)
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  await reset(label)
  await assertInk(slot,stock,false)
  evidence.checks.push({id:"opacity-held-key",owner})
}

async function inspectSelectedPeers() {
  const outline=page.locator(`.design-selection[data-owner="${owner}"]`)
  await outline.waitFor()
  const geometry=await outline.evaluate(node=>{
    const {left,top,width,height}=node.style
    return {left,top,width,height}
  })
  await search().fill("Resolved Caption")
  const caption=await panel().locator('[data-property-id="source.resolvedCaption"] dd').innerText()
  const inspector=page.getByRole("tablist",{name:"Inspector"})
  await inspector.getByRole("tab",{name:"Actions",exact:true}).click()
  const actions=page.getByRole("region",{name:"Selected actions"})
  const action=await actions.locator('[data-property-id="behavior.action"]').getAttribute("data-action-id")
  const target=await actions.locator('[data-property-id="behavior.target"] dd').innerText()
  assert.equal(action,"MENUACTION_CHANGEMENU")
  await inspector.getByRole("tab",{name:"Properties",exact:true}).click()
  await search().fill("Text Colour")
  return {geometry,caption,action,target}
}

async function measureColourSurface() {
  const inspector=await panel().evaluate(node=>{
    const view=node.querySelector('[data-slot="scroll-area-viewport"]')
    const trigger=node.querySelector('[data-property-id="text.color"] button')
    const {left,right}=view.getBoundingClientRect()
    const bounds=trigger.getBoundingClientRect()
    return {width:node.clientWidth,windowWidth:innerWidth,scale:devicePixelRatio,
      overflow:view.scrollWidth-view.clientWidth,left,right,trigger:bounds.toJSON()}
  })
  await trigger("Text Colour").click()
  await chooseColourFormat("RGB")
  await channel("Opacity").waitFor()
  const popup=await picker().evaluate(node=>{
    const bounds=node.closest('[data-slot="popover-content"]').getBoundingClientRect()
    const channels=Array.from(node.querySelectorAll("input[data-channel]"),element=>element.getBoundingClientRect().toJSON())
    return {windowWidth:innerWidth,windowHeight:innerHeight,bounds:bounds.toJSON(),channels}
  })
  assert.ok(inspector.overflow<=1 && inspector.trigger.left>=inspector.left-1 &&
    inspector.trigger.right<=inspector.right+1,JSON.stringify(inspector))
  assert.ok(popup.bounds.left>=0 && popup.bounds.top>=0 && popup.bounds.right<=popup.windowWidth+1 &&
    popup.bounds.bottom<=popup.windowHeight+1,JSON.stringify(popup))
  assert.equal(popup.channels.length,4)
  for(const [index,field] of popup.channels.entries()) {
    assert.ok(field.width>0 && field.height>0 && field.left>=popup.bounds.left && field.right<=popup.bounds.right,
      JSON.stringify({popup,field}))
    if(index>0) assert.ok(field.left>=popup.channels[index-1].right,JSON.stringify(popup))
  }
  await page.keyboard.press("Escape")
  await picker().waitFor({state:"hidden"})
  assert.equal(await trigger("Text Colour").evaluate(node=>node===document.activeElement),true)
  return {inspector,popup}
}

async function checkResponsiveColour() {
  const before=await journal()
  const handle=page.getByRole("separator",{name:"Resize Properties pane"})
  const normal=(await panel().boundingBox()).width
  const resize=async width=>{
    const current=(await panel().boundingBox()).width
    const bounds=await handle.boundingBox()
    const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+current-width,y,{steps:8})
    await page.mouse.up()
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  }
  const measurements=[]
  for(const [theme,width] of [["Light",normal],["Light",normal*.5],["Dark",normal+120]]) {
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    await page.waitForFunction(dark=>document.documentElement.classList.contains("dark")===dark,theme==="Dark")
    if(width!==normal) await resize(width)
    measurements.push({theme,...await measureColourSurface()})
  }
  assert.ok(measurements[1].inspector.width<measurements[0].inspector.width &&
    measurements[2].inspector.width>measurements[0].inspector.width,JSON.stringify(measurements))
  await resize(normal)
  assert.deepEqual(await journal(),before)
  evidence.checks.push({id:"responsive-colour-popup",owner,measurements})
}

async function checkHeldPickerControls(slot, stock) {
  const controls=[
    ["Saturation area",'[data-slot="color-picker-area"]',"ArrowLeft",[255,161,228,255]],
    ["Hue slider",'[data-slot="color-picker-slider"][data-channel="hue"]',"ArrowRight",[255,150,218,255]],
    ["Opacity slider",'[data-slot="color-picker-slider"][data-channel="alpha"]',"ArrowLeft",[255,150,225,245]],
  ]
  for(const [name,selector,key,bytes] of controls) {
    await trigger("Text Colour").click()
    const control=picker().locator(selector)
    await control.focus()
    const before=await journal()
    let preview
    const saved=await act("Release held key on "+name,async()=>{
      await page.keyboard.down(key)
      try {
        preview=await assertInk(slot,stock,true)
        // Leave the first key pressed long enough for a premature save to surface.
        await page.waitForTimeout(500)
        assert.ok((await journal()).equals(before),"A held "+name+" key must only preview")
        for(let repeat=0;repeat<3;repeat++) {
          await page.keyboard.down(key)
          preview=await assertInk(slot,preview,true)
        }
        assert.ok((await journal()).equals(before))
      } finally {
        await page.keyboard.up(key)
      }
    })
    assert.deepEqual(saved.overrides[owner],{[textColour]:bytes})
    await assertInk(slot,preview,false)
    await page.keyboard.press("Escape")
    await picker().waitFor({state:"hidden"})
    await reset("Text Colour")
    await assertInk(slot,stock,false)
    await trigger("Text Colour").click()
    await control.focus()
    const beforeCancel=await journal()
    await page.keyboard.down(key)
    try {
      await assertInk(slot,stock,true)
      await page.keyboard.press("Escape")
      await assertInk(slot,stock,false)
    } finally {
      await page.keyboard.up(key)
    }
    await picker().waitFor({state:"hidden"})
    assert.ok((await journal()).equals(beforeCancel))
    evidence.checks.push({id:"held-colour-surface-key",owner,control:name,key,bytes,preview,escapeRestored:true})
  }
}

async function checkColourLifecycle(slot, id) {
  await select(id)
  const stockFrame=await sampleInk(rgb,true)
  const stock=stockFrame.samples, stockRevision=edits.revision
  const palette=[[8,236,90,255],[255,65,0,255],[36,190,255,255],[245,212,45,255],[210,130,250,255]]
  const cases=[{state:"Normal",label:"Text Colour",field:textColour,bytes:authored}]
  if(slot>0) for(const [index,state] of states.entries()) {
    if(colourDiagnostic && state!=="Selected")continue
    cases.push({state,label:state+" Text Colour",field:stateField(state),bytes:palette[index]})
  }
  async function show(sample) {
    if(sample!=="Normal") await selectState(sample)
    if(slot>0) await sampleState(sample)
  }
  async function reopen() {
    const saved=await journal()
    await editor.close()
    await open(false)
    assert.equal(await tree(id).getAttribute("aria-selected"),"true")
    await select(id)
    assert.deepEqual(await journal(),saved)
  }
  const overrides={}
  const recordedPaint=new Map()
  for(const {state,label,field,bytes} of cases) {
    await show(state)
    await enter(label,Buffer.from(bytes).toString("hex").toUpperCase(),bytes)
    overrides[field]=bytes
    assert.deepEqual((await store()).overrides[id],overrides)
    const paint=state==="Normal" ? await assertInk(slot,stock,true) : await until(async()=>{
      const image=await sampleInk(bytes.slice(0,3))
      return image[slot].saturated>0 && image
    },"Design pixels for "+label)
    assert.deepEqual(paint.filter((_,i)=>i!==slot).map(p=>p.hash),
      stock.filter((_,i)=>i!==slot).map(p=>p.hash))
    recordedPaint.set(field,paint[slot].hash)
  }
  assert.equal(new Set(recordedPaint.values()).size,cases.length)
  await reopen()
  for(const {state,label,field,bytes} of cases) {
    await show(state)
    const hash=recordedPaint.get(field)
    const expected=()=>until(async()=>(await sampleInk())[slot].hash===hash,"saved Design colour for "+label)
    await expected()
    assert.match(await trigger(label).innerText(),new RegExp("#"+Buffer.from(bytes.slice(0,3)).toString("hex"),"i"))
    const withField={...overrides}
    delete overrides[field]
    const removed=await reset(label)
    assert.deepEqual(removed.overrides[id]??{},overrides)
    await assertInk(slot,stock,false)
    const undone=await act("Undo Reset "+label,()=>button(page,"Undo").click(),-1)
    assert.deepEqual(undone.overrides[id],withField)
    await expected()
    const redone=await act("Redo Reset "+label,()=>button(page,"Redo").click())
    assert.deepEqual(redone.overrides[id]??{},overrides)
    await assertInk(slot,stock,false,false,{stockFrame,stockRevision,state,revision:redone.revision})
    evidence.checks.push({id:"colour-reset-undo-redo-reopen",owner:id,state,field,bytes,hash})
  }
  await reopen()
  for(const {state,label} of cases) {
    await show(state)
    await assertInk(slot,stock,false)
    await button(panel(),`Reset ${label} to Original`).waitFor({state:"hidden"})
  }
}

async function fullJourney() {
  for(const [slot,id] of owners.entries()) {
    await select(id)
    const base = await sampleInk()
    const peers=slot>0?await inspectSelectedPeers():null
    if(slot===1) {
      await checkEscapedDraft(slot,base)
      await checkPointerCancel(slot,base)
      await checkPointerCancel(slot,base,true)
      await checkPointerRelease(slot,base)
      await checkChannels(slot,base)
      await checkRetainedDraft(slot,base)
      await checkHeldChannel(slot,base)
      await checkHeldPickerControls(slot,base)
    }
    if(slot===0) await panel().getByRole("combobox",{name:"State",exact:true}).waitFor({state:"hidden"})
    await enter("Text Colour","08EC5AC0",authored)
    const paint=await assertInk(slot,base,true)
    assert.equal(paint[slot].saturated,0)
    if(peers) {
      assert.deepEqual(await inspectSelectedPeers(),peers)
      evidence.checks.push({id:"same-owner-geometry-caption-action",owner,...peers})
    }
    await reset("Text Colour")
    await assertInk(slot,base,false)
    evidence.checks.push({id:"base-colour",owner,base,paint,rgba:authored})
    if(slot===1) await checkResponsiveColour()
    if(slot===0) continue

    for(const state of states) {
      await selectState(state)
      const label=`${state} Text Colour`
      const before=await journal()
      await sampleState(state)
      await assertInk(slot,base,false)
      assert.deepEqual(await journal(),before)
      await enter(label,"08EC5A",[...rgb,255])
      await assertInk(slot,base,true,true)
      if(state==="Selected") {
        await sampleState("Focused")
        const inherited=await assertInk(slot,base,true,true)
        const record=await store()
        assert.equal(Object.hasOwn(record.overrides[owner],stateField("Focused")),false)
        evidence.checks.push({id:"sparse-state-inheritance",owner,inherited})
      }
      await reset(label)
      await assertInk(slot,base,false)
      evidence.checks.push({id:"state-colour",owner,state,field:textColour})
    }
    if(slot===1) {
      await selectState("Selected")
      await sampleState("Selected")
      await enter("Selected Text Colour","08EC5A",[...rgb,255])
      const selected=await assertInk(slot,base,true,true)
      await selectState("Focused")
      await sampleState("Pressed")
      await enter("Focused Text Colour","FF4100FF",[255,65,0,255])
      const focused=await assertInk(slot,selected,true)
      assert.notEqual(focused[slot].hash,base[slot].hash)
      assert.deepEqual((await store()).overrides[owner],{
        [stateField("Selected")]:[...rgb,255], [stateField("Focused")]:[255,65,0,255],
      })
      await reset("Focused Text Colour")
      assert.deepEqual(await assertInk(slot,base,true,true),selected)
      assert.deepEqual((await store()).overrides[owner],{[stateField("Selected")]:[...rgb,255]})
      await selectState("Selected")
      await reset("Selected Text Colour")
      await assertInk(slot,base,false)
      evidence.checks.push({id:"state-priority",owner,base,selected,focused})
    }
    await sampleState("Normal")
  }
  await select(owners[1])
  const stock=await sampleInk()
  await selectState("Selected")
  await sampleState("Selected")
  await enter("Selected Text Colour","08EC5A",[...rgb,255])
  await assertInk(1,stock,true,true)
  await reset("Selected Text Colour")
  await assertInk(1,stock,false)
  await act("Undo selected colour Reset",()=>button(page,"Undo").click(),-1)
  await assertInk(1,stock,true,true)
  const saved=await journal()
  await editor.close()
  await open(false)
  assert.equal(await tree(owners[1]).getAttribute("aria-selected"),"true")
  await select(owners[1])
  await assertInk(1,stock,false)
  await selectState("Selected")
  await sampleState("Selected")
  await assertInk(1,stock,true,true)
  assert.deepEqual(await journal(),saved)
  await act("Redo selected colour Reset",()=>button(page,"Redo").click())
  await assertInk(1,stock,false)
  evidence.checks.push({id:"selected-colour-reset-reopen",owner})
  for(const [slot,id] of owners.entries()) await checkColourLifecycle(slot,id)
}

try {
  await open(true)
  initial = await edits.start()
  assert.deepEqual(initial.overrides,{})
  if(colourDiagnostic)await checkColourLifecycle(2,owners[2])
  else await fullJourney()
  const final=await store()
  assert.deepEqual(final.overrides,initial.overrides)
  assert.deepEqual(final.editor??{},initial.editor??{})
  evidence.restoredRevision=final.revision
  await editor.close()
  evidence.outcome="Passed"
} catch (error) {
  evidence.error=String(error.stack??error)
  evidence.failure=await editorFailure(page).catch(error=>({error:String(error)}))
  if(page && !page.isClosed()) {
    evidence.context={
      expectedOwner:owner,
      selected:await page.locator("[data-instance-id][aria-selected=true]").evaluateAll(nodes=>nodes.map(node=>node.dataset.instanceId)),
      tabs:await page.getByRole("tab",{selected:true}).allTextContents(),
      stateChooser:await panel().getByRole("combobox",{name:"State",exact:true}).evaluateAll(nodes=>nodes.map(node=>node.getAttribute("aria-expanded"))),
    }
    try {
      if(await picker().isVisible()) {await page.keyboard.press("Escape");await page.keyboard.press("Escape")}
      await edits.restoreFailedEdits(page)
    } catch(error) {evidence.recoveryError=String(error.stack??error)}
  }
  process.exitCode=1
} finally {
  try {await editor.close()} catch(error) {evidence.closeError=String(error);process.exitCode=1}
  await lease.close().catch(error=>{evidence.leaseError=String(error);process.exitCode=1})
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
