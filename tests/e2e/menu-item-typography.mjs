import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,editorFailure,privateAuthoringLease,stoppedEditor} from "./stopped-editor.mjs"

const output=path.resolve(process.argv[2]),directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-imported-images")
const main="MENUPAGE_START_MENU",mouse="MENUPAGE_MOUSE_CONTROLS"
let page,context

const item=(name,role="menuitem")=>page.getByRole(role,{name,exact:true})
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const inspector=()=>page.getByRole("region",{name:"Selected properties"})
const menus=()=>page.getByRole("menu")
const closeEnough=(value,expected,tolerance=0.25)=>Math.abs(value-expected)<=tolerance

async function closeMenu(){
  await page.keyboard.press("Escape")
  if(await menus().first().isVisible())await page.keyboard.press("Escape")
  await menus().first().waitFor({state:"hidden"})
}

async function measure(scope,locator,{glyph,trailing,checked,labelSelector}={}){
  await locator.waitFor()
  const row=await locator.evaluate(async (node,labelSelector)=>{
    const popup=node.closest('[role="menu"]')
    await Promise.all((popup?.getAnimations()??[]).map(animation=>animation.finished))
    const rect=element=>element.getBoundingClientRect().toJSON()
    const lead=node.querySelector(":scope > svg:not(.lucide-chevron-right)")
    const end=node.querySelector(":scope > svg.lucide-chevron-right, :scope > [data-slot$='item-indicator'] svg")
    const style=getComputedStyle(node),label=[]
    const walker=document.createTreeWalker(labelSelector?node.querySelector(labelSelector):node,NodeFilter.SHOW_TEXT)
    while(walker.nextNode()){
      const text=walker.currentNode
      if(!text.textContent.trim() || text.parentElement.closest("svg, [aria-hidden=true], [data-slot$='shortcut']"))continue
      const range=document.createRange()
      range.selectNodeContents(text)
      label.push(...Array.from(range.getClientRects(),box=>box.toJSON()))
    }
    return {fontSize:parseFloat(style.fontSize),lineHeight:parseFloat(style.lineHeight),weight:style.fontWeight,
      bounds:rect(node),label,role:node.getAttribute("role"),checked:node.getAttribute("aria-checked"),
      disabled:node.getAttribute("aria-disabled"),focused:node===document.activeElement,
      leading:lead && {bounds:rect(lead),className:lead.getAttribute("class"),hidden:lead.getAttribute("aria-hidden")},
      trailing:end && {bounds:rect(end),className:end.getAttribute("class")}}
  },labelSelector)
  const name=(await locator.innerText()).trim()
  evidence.checks.push({scope,context,name,...row})
  const message=scope+" · "+name+" at "+JSON.stringify(context)
  assert.ok(closeEnough(row.fontSize,12),message+" font size "+row.fontSize)
  assert.ok(closeEnough(row.lineHeight,20),message+" line height "+row.lineHeight)
  assert.ok(closeEnough(row.bounds.height,28,1),message+" row height "+row.bounds.height)
  assert.ok(row.label.length>0 && row.label.every(box=>closeEnough(box.y,row.label[0].y,1)),message+" single label line")
  for(const box of row.label){
    assert.ok(box.left>=row.bounds.left && box.right<=row.bounds.right+1,message+" label fits its row")
    if(row.leading)assert.ok(box.left>=row.leading.bounds.right,message+" label is clear of the leading glyph")
    if(row.trailing)assert.ok(box.right<=row.trailing.bounds.left,message+" label is clear of the trailing indicator")
  }
  if(glyph){
    assert.ok(row.leading?.className.split(" ").includes("lucide-"+glyph),message+" expected "+glyph)
    assert.equal(row.leading.hidden,"true",message)
  }
  if(trailing)assert.ok(row.trailing?.className.split(" ").includes("lucide-"+trailing),message+" expected "+trailing)
  if(checked!==undefined)assert.equal(row.checked,String(checked),message)
  for(const icon of [row.leading,row.trailing].filter(Boolean)){
    assert.ok(closeEnough(icon.bounds.width,16,1) && closeEnough(icon.bounds.height,16,1),message+" glyph size")
    const center=rect=>rect.top+rect.height/2
    assert.ok(closeEnough(center(icon.bounds),center(row.bounds),1),message+" glyph centre")
  }
  return row
}

async function setTheme(theme){
  await button(page,"Theme").press("Enter")
  await item(theme,"menuitemradio").press("Enter")
  await menus().first().waitFor({state:"hidden"})
  await page.waitForFunction(async value=>{
    const state=await window.studio.preferences()
    return state.theme===value && document.documentElement.classList.contains("dark")===state.dark
  },theme.toLowerCase())
}

async function measureMenus(theme,resetOwner){
  for(const [trigger,name,glyph] of [
    ["File","Change Game","folder-open"],["Edit","Undo","undo-2"],["Help","About","app-window"],
  ]){
    evidence.step=trigger
    await button(page,trigger).press("Enter")
    await measure(trigger,item(name),{glyph})
    await closeMenu()
  }

  evidence.step="View and Theme"
  await button(page,"View").press("Enter")
  const themeSub=item("Theme")
  await measure("View",themeSub,{glyph:"monitor",trailing:"chevron-right"})
  await themeSub.press("ArrowRight")
  const themeGlyphs={System:"monitor",Light:"sun",Dark:"moon"}
  await measure("View / Theme",item(theme,"menuitemradio"),{glyph:themeGlyphs[theme],trailing:"check",checked:true})
  const unchecked=theme==="System"?"Light":"System"
  const radio=await measure("View / Theme",item(unchecked,"menuitemradio"),{glyph:themeGlyphs[unchecked],checked:false})
  assert.equal(radio.trailing,null)
  await closeMenu()

  evidence.step="View Options"
  await tree(main).press("Enter")
  await button(page,"View Options").press("Enter")
  await measure("View Options",item("Preview State"),{glyph:"eye",trailing:"chevron-right"})
  await measure("View Options",item("Smart Guides","menuitemcheckbox"),{glyph:"magnet",trailing:"check",checked:true})
  const guide=item("Grid and Guides")
  await measure("View Options",guide,{glyph:"grid-2x2",trailing:"chevron-right"})
  await guide.press("ArrowRight")
  await measure("Grid and Guides",item("Add Horizontal Guide"),{glyph:"separator-horizontal"})
  await measure("Grid and Guides",item("Show Drawing Guides","menuitemcheckbox"),{glyph:"eye",trailing:"check",checked:true})
  if(context.scale===1.25)await page.screenshot({path:path.join(directory,`menu-typography-${theme.toLowerCase()}.png`)})
  await closeMenu()

  evidence.step="Element context and inspector Reset"
  await tree(resetOwner).click({button:"right"})
  await measure("Elements context",item("Rename"),{glyph:"pencil"})
  await closeMenu()
  await tree(resetOwner).press("Enter")
  await inspector().getByLabel("Search Properties",{exact:true}).fill("Image Resource")
  const propertyLabel=inspector().locator('[data-property-id="image.source"] [data-slot="field-label"]')
  const propertyFont=await propertyLabel.evaluate(node=>getComputedStyle(node).fontSize)
  evidence.checks.push({scope:"Inspector field label",context,fontSize:propertyFont})
  assert.equal(propertyFont,"13px")
  await button(inspector(),"Reset Image").press("Enter")
  await measure("Inspector Reset",item("Reset to Creation Defaults"),{glyph:"rotate-ccw"})
  await measure("Inspector Reset",item("Reset to Shared"),{glyph:"link-2"})
  await closeMenu()
}

try{
  page=await editor.launch(path.join(directory,"menu-item-typography-profile"))
  await lease.connect(page)
  evidence.windowsDisplayScale=await editor.displayScale()
  const initial=await lease.journal(),state=await lease.store()
  const resetOwner=Object.entries(state.editor).find(([,fields])=>fields["core.name"]==="Reset fixture")?.[0]
  assert.ok(resetOwner,"The private fixture supplies a linked Image with a local override")
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  const {width,height,deviceScale}=await page.evaluate(()=>({width:innerWidth,height:innerHeight,deviceScale:devicePixelRatio}))
  const cdp=await page.context().newCDPSession(page)
  try{
    for(const scale of [1,1.25,1.5]){
      const native=closeEnough(deviceScale,scale,0.001)
      if(native)await cdp.send("Emulation.clearDeviceMetricsOverride")
      else await cdp.send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:scale,mobile:false})
      const measured=await page.evaluate(()=>devicePixelRatio)
      assert.ok(closeEnough(measured,scale,0.001))
      for(const theme of ["System","Light","Dark"]){
        context={theme,scale,measured,native}
        await setTheme(theme)
        await measureMenus(theme,resetOwner)
      }
    }
    evidence.step="Colour channel format"
    await tree(main+"/entry/1").press("Enter")
    await inspector().getByLabel("Search Properties",{exact:true}).fill("Text Colour")
    await button(inspector(),"Text Colour").click()
    const picker=page.locator('[data-slot="color-picker-panel"]:visible')
    await picker.locator('[data-slot="color-picker-format-trigger"]').click()
    await measure("Colour format",page.getByRole("menuitemradio",{name:/^HEX\b/i}),
      {trailing:"check",checked:true,labelSelector:":scope > .font-medium"})
    await closeMenu()
    await page.keyboard.press("Escape")
    await picker.waitFor({state:"hidden"})

    evidence.step="Mouse Settings group label"
    await tree(mouse).press("Enter")
    await page.locator(`canvas[data-standard-screen="${mouse}"][data-drawn=true]`).waitFor()
    await button(page,"View Options").press("Enter")
    await item("Mouse Settings Sample").press("ArrowRight")
    const group=page.locator('[data-slot="dropdown-menu-label"]').filter({hasText:"Mouse Sensitivity"})
    const groupSize=await group.evaluate(node=>getComputedStyle(node).fontSize)
    evidence.checks.push({scope:"Mouse Settings group label",context,fontSize:groupSize})
    assert.equal(groupSize,"12px")
    const invert=item("Invert Mouse Vertically","menuitemcheckbox")
    await measure("Mouse Settings Sample",invert,{glyph:"mouse",checked:false})
    await invert.press("Enter")
    await measure("Mouse Settings Sample",invert,{glyph:"mouse",trailing:"check",checked:true})
    await closeMenu()
  }finally{
    await cdp.send("Emulation.clearDeviceMetricsOverride")
    await cdp.detach()
  }
  assert.deepEqual(await lease.journal(),initial)
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"menu-item-typography-failure.png")}).catch(()=>{})
  }
  process.exitCode=1
  console.error(error)
}finally{
  for(const close of [()=>editor.close(),()=>lease.close()]){
    try{await close()}catch(error){
      evidence.outcome="Failed"
      ;(evidence.cleanup??=[]).push(String(error))
      process.exitCode=1
    }
  }
  await fs.writeFile(output,JSON.stringify(evidence,null,2))
}
