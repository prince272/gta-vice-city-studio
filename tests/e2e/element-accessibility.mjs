import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import {fileURLToPath} from "node:url"
import {promisify} from "node:util"
import fs from "node:fs/promises"
import path from "node:path"
import {button, editorFailure, privateAuthoringLease, stoppedEditor} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence), lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU", start=main+"/entry/0", options=main+"/entry/1"
let page

async function inspectRow(row, expected, forced) {
  await row.scrollIntoViewIfNeeded()
  const sample=await row.evaluate(node=>{
    const view=node.closest('[data-slot="scroll-area-viewport"]')
    const track=node.closest('[data-slot="scroll-area"]').querySelector('[data-slot="scroll-area-scrollbar"]')
    const content=node.querySelector(".element-row")
    const [chevron,glyph,name]=content.children
    const limits=el=>{const {left,right,top,bottom,width,height}=el.getBoundingClientRect();return {left,right,top,bottom,width,height}}
    const controls=Array.from(node.parentElement.querySelectorAll(":scope > button"))
    const targets=[node,glyph,...controls].map(el=>{
      const r=limits(el)
      return {rect:r,hit:el.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))}
    })
    const palette=document.createElement("span")
    palette.style.cssText="position:absolute;pointer-events:none;forced-color-adjust:none;color:HighlightText;background-color:Highlight"
    view.append(palette)
    const system=[getComputedStyle(palette).backgroundColor,getComputedStyle(palette).color]
    palette.remove()
    const css=getComputedStyle(node)
    return {id:node.dataset.instanceId, name:node.getAttribute("aria-label"),description:node.getAttribute("aria-description"),
      selected:node.getAttribute("aria-selected")==="true",focused:node.matches(":focus-visible"),
      viewport:[view.clientWidth,view.scrollWidth],track:track&&limits(track),row:limits(node),
      slotWidths:[getComputedStyle(chevron).width,getComputedStyle(glyph).flexBasis],
      chevron:limits(chevron),glyph:limits(glyph),label:limits(name),textOverflow:getComputedStyle(name).textOverflow,
      visibleText:content.innerText.trim(),nameColor:getComputedStyle(name).color,slots:content.childElementCount,
      focusStyle:css.outlineStyle,outlineColor:css.outlineColor,colors:[css.backgroundColor,css.color],system,
      targets,controls:controls.map(el=>el.getAttribute("aria-label"))}
  })
  assert.equal(sample.name,expected)
  assert.equal(sample.visibleText,expected)
  assert.equal(sample.slots,3)
  assert.ok(sample.viewport[1]<=sample.viewport[0]+1)
  assert.ok(sample.chevron.right<=sample.glyph.left && sample.glyph.right<=sample.label.left)
  assert.deepEqual(sample.slotWidths,["20px","20px"])
  // Fractional Electron zoom can introduce float error when Chromium converts the rectangle back to CSS pixels.
  for(const slot of [sample.glyph,sample.chevron])assert.ok(Math.abs(slot.width-20)<0.001,JSON.stringify(slot))
  assert.ok(sample.label.width>0 && sample.textOverflow==="ellipsis")
  assert.ok(Math.abs(sample.row.right-sample.label.right)<=8)
  assert.ok(sample.targets.every(target=>target.hit),JSON.stringify(sample))
  const last=sample.controls.length?sample.targets.at(-1).rect:sample.row
  if(sample.track)assert.ok(last.right<=sample.track.left+1,JSON.stringify({last,track:sample.track}))
  if(sample.focused)assert.notEqual(sample.focusStyle,"none")
  else if(forced)assert.equal(sample.focusStyle,"none")
  if(forced && sample.selected){
    assert.deepEqual(sample.colors,sample.system)
    assert.equal(sample.nameColor,sample.colors[1])
    if(sample.focused)assert.equal(sample.outlineColor,sample.colors[1])
  }
  return sample
}

async function setPaneWidth(requested) {
  const view=page.locator('.elements-browser [data-slot="scroll-area-viewport"]')
  const startWidth=await view.evaluate(v=>v.clientWidth)
  const handle=page.getByRole("separator",{name:"Resize Elements pane"}), bounds=await handle.boundingBox()
  const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2
  await page.mouse.move(x,y);await page.mouse.down()
  await page.mouse.move(Math.max(0,x+requested-startWidth),y,{steps:9});await page.mouse.up()
  return view.evaluate(v=>v.clientWidth)
}

async function inspectLayout(theme,layout,forced=false) {
  const browser=page.locator(".elements-browser"), tree=browser.getByRole("tree",{name:"Elements"})
  const row=id=>tree.locator('[data-instance-id="'+id+'"]')
  const query=browser.getByRole("textbox",{name:"Search Elements"})
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
  await row(main).click()
  const screen=await inspectRow(row(main),"Main Menu",forced)
  assert.equal(screen.selected,true)
  await row(start).click()
  await row(start).press("ArrowDown");await row(options).and(page.locator(":focus")).waitFor()
  await query.hover()
  const selected=await inspectRow(row(start),"Start Game",forced)
  await row(start).hover()
  const hovered=await inspectRow(row(start),"Start Game",forced)
  for(const key of ["row","label","controls","targets"])
    assert.deepEqual(hovered[key],selected[key],"Hover keeps the same "+key)
  const focus=await inspectRow(row(options),"Options",forced)
  assert.ok(selected.selected && !selected.focused && !focus.selected && focus.focused)
  if(theme==="Light" && layout==="normal"){
    const probe=fileURLToPath(new URL("./element-accessibility.ps1",import.meta.url))
    const {stdout}=await promisify(execFile)("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass",
      "-File",probe,String(await editor.processId())],{windowsHide:true,timeout:20000})
    const native=JSON.parse(stdout.trim())
    evidence.checks.push({action:"Read selection and keyboard focus through Windows UI Automation",ratio:await page.evaluate(()=>devicePixelRatio),native})
    assert.equal(native.name,"Elements")
    assert.equal(native.type,"ControlType.Tree")
    assert.ok(native.rows.some(r=>r.name==="Start Game" && r.selected && !r.focused),JSON.stringify(native))
    assert.ok(native.rows.some(r=>r.name==="Options" && !r.selected && r.focused && r.focusable),JSON.stringify(native))
    assert.ok(native.rows.some(r=>r.name==="Main Menu" && r.expanded==="Expanded"),JSON.stringify(native))
  }
  assert.deepEqual(selected.controls,["Hide in Designer · Start Game","Lock Element · Start Game"])
  assert.equal(selected.row.height,focus.row.height)
  assert.ok(screen.description.split(" · ").includes("Screen"))
  assert.ok(selected.description.split(" · ").includes("Menu Text"))
  let focusedSelection
  if(forced){
    await row(options).press("ArrowUp")
    await row(start).and(page.locator(":focus")).waitFor()
    focusedSelection=await inspectRow(row(start),"Start Game",true)
    assert.ok(focusedSelection.focused && focusedSelection.selected)
    if(layout==="minimum"){
      const ratio=await page.evaluate(()=>devicePixelRatio)
      await browser.screenshot({path:path.join(directory,"elements-forced-"+ratio+".png")})
    }
  }
  assert.equal(await tree.locator("button button").count(),0)
  await query.fill("Start Game")
  const filtered=await inspectRow(row(start),"Start Game",forced)
  assert.equal(filtered.selected,true)
  await query.fill("")
  evidence.checks.push({theme,layout,forced,ratio:await page.evaluate(()=>devicePixelRatio),screen,selected,hovered,focus,filtered,focusedSelection})
}

try {
  const tested=new Set()
  for(const scaleFactor of [undefined,1,1.25,1.5]){
    if(tested.has(scaleFactor))continue
    page=await editor.launch(path.join(directory,"elements-scale-"+(scaleFactor??"system")),".",scaleFactor)
    await lease.connect(page)
    const original=await lease.journal()
    const ratio=await page.evaluate(()=>devicePixelRatio),displayScale=await editor.displayScale()
    assert.equal(ratio,scaleFactor??displayScale)
    tested.add(ratio)
    evidence.checks.push({action:"Windows display scale for this Electron process",
      requestedScale:scaleFactor??"Windows setting",ratio,displayScale})
    for(const theme of ["Light","Dark"]){
      await button(page,"Theme").click()
      await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
      await page.waitForFunction(dark=>document.documentElement.classList.contains("dark")===dark,theme==="Dark")
      const widths=[]
      for(const [layout,target] of [["minimum",0],["normal",280],["wide",385]]){
        widths.push(await setPaneWidth(target))
        await inspectLayout(theme,layout)
      }
      assert.ok(widths[0]<widths[1] && widths[1]<widths[2],JSON.stringify(widths))
    }
    await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"})
    await setPaneWidth(0)
    await inspectLayout("Dark","minimum",true)
    assert.equal(await page.evaluate(()=>matchMedia("(prefers-reduced-motion: reduce)").matches),true)
    const window=await editor.constrainWindow(1.25)
    await inspectLayout("Dark","enlarged",true)
    evidence.checks.push({action:"Enlarged Electron contents in a minimum-size window",window})
    assert.deepEqual(await lease.journal(),original)
    await editor.close()
  }
  for(const ratio of [1,1.25,1.5])assert.ok(tested.has(ratio))
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.diagnostic=await editorFailure(page).catch(String)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
