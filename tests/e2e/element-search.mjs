import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {editorFailure,privateAuthoringLease,stoppedEditor} from "./stopped-editor.mjs"

// Follow source-owned layouts and select the precise instance consumed by the
// subsequent persisted edit, first-frame, hit-testing and reset checks.
export async function findMenuEntry(page) {
  const browser=page.locator(".elements-browser")
  const view=browser.locator('[data-slot="scroll-area-viewport"]')
  const row=id=>browser.locator('[data-instance-id="'+id+'"]')
  const query=browser.getByRole("textbox",{name:"Search Elements"})
  const tabs=page.getByRole("tablist",{name:"Open documents"})
  const group=row("workflow/Save Game")
  const logo=row("MENUPAGE_START_MENU/image/vc_logo")
  const option=row("MENUPAGE_START_MENU/entry/1")
  await logo.click()
  const original=await tabs.getByRole("tab").allTextContents()
  if(await group.getAttribute("aria-expanded")==="true") await group.click()
  await group.click()
  assert.deepEqual(await tabs.getByRole("tab").allTextContents(),original)
  assert.equal(await logo.getAttribute("aria-selected"),"true")
  const layouts=[["MENUPAGE_CHOOSE_SAVE_SLOT","Save Game / Choose Slot"],["MENUPAGE_SAVE_OVERWRITE_CONFIRM","Save Game / Confirm Overwrite"]]
  const geometry=[]
  for(const [id,title] of layouts){
    const screen=row(id)
    await screen.click()
    assert.equal(await tabs.getByRole("tab",{name:title,exact:true}).getAttribute("aria-selected"),"true")
    if(await screen.getAttribute("aria-expanded")!=="true") await screen.locator(".disclosure").click()
    assert.equal(await row(id+"/entry/0").getAttribute("data-owner-screen"),id)
    assert.equal(await screen.getAttribute("aria-selected"),"true")
    const metrics=await screen.evaluate(el=>{
      const parts=Array.from(el.querySelector(".element-row").children,child=>child.getBoundingClientRect())
      const [chevron,icon,name,type]=parts
      return {chevronWidth:chevron.width,iconWidth:icon.width,ordered:chevron.right<=icon.left&&icon.right<=name.left&&name.right<=type.left+1,
        type:el.querySelector(".element-descriptor").textContent,
        centered:Math.max(...parts.map(r=>r.y+r.height/2))-Math.min(...parts.map(r=>r.y+r.height/2))<2,
        fullWidth:Math.abs(type.right-el.getBoundingClientRect().right)<10,
        previews:el.querySelectorAll("canvas,img").length}
    })
    assert.ok(metrics.ordered && metrics.centered && metrics.fullWidth && metrics.type==="Screen" && !metrics.previews,JSON.stringify(metrics))
    geometry.push(metrics)
  }
  await logo.click()
  const header=page.getByRole("tab",{name:"Elements",exact:true})
  const fixed=[await header.boundingBox(),await query.boundingBox()]
  await view.hover()
  const {start,maximum}=await view.evaluate(el=>({start:el.scrollTop,maximum:el.scrollHeight-el.clientHeight}))
  assert.ok(maximum>30,"The Elements fixture must have scrollable rows")
  await page.mouse.wheel(0,start>maximum/2?-450:450)
  // Wait for the observable displacement. Wheel input can finish before a separately
  // dispatched page.evaluate installs a scrollend listener.
  await page.waitForFunction(initial=>{
    const el=document.querySelector('.elements-browser [data-slot="scroll-area-viewport"]')
    return el && Math.abs(el.scrollTop-initial)>15
  },start)
  await view.evaluate(el=>new Promise(resolve=>{
    let previous=el.scrollTop,stable=0
    function frame(){
      const offset=el.scrollTop
      stable=offset===previous?stable+1:0
      previous=offset
      if(stable>=3)resolve();else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }))
  assert.deepEqual([await header.boundingBox(),await query.boundingBox()],fixed)
  const beforeFilter=await view.evaluate(v=>v.scrollTop)
  await query.fill("Menu Text Button")
  assert.equal(await logo.count(),0)
  assert.equal(await option.getAttribute("aria-label"),"Options")
  assert.equal(await option.locator(".element-descriptor").innerText(),"Menu Text")
  assert.equal(await option.getAttribute("aria-description"),"Menu Text · Main Menu / Options")
  assert.equal(await option.getAttribute("title"),"Main Menu / Options")
  assert.equal(await option.getAttribute("data-owner-screen"),"MENUPAGE_START_MENU")
  assert.equal(await row("MENUPAGE_START_MENU").getAttribute("aria-expanded"),"true")
  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  await header.click()
  assert.equal(await query.inputValue(),"Menu Text Button")
  await option.focus()
  assert.equal(await option.getAttribute("aria-selected"),"false")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  assert.equal(await logo.getAttribute("aria-selected"),"true")
  assert.equal(await group.getAttribute("aria-expanded"),"true")
  assert.ok(Math.abs(await view.evaluate(v=>v.scrollTop)-beforeFilter)<3)
  await query.fill("Confirm Overwrite")
  await row("MENUPAGE_SAVE_OVERWRITE_CONFIRM").waitFor()
  await group.waitFor()
  await browser.getByRole("button",{name:"Reveal selected element"}).click()
  await logo.and(page.locator(":focus")).waitFor()
  assert.equal(await query.inputValue(),"")
  await query.fill("Options")
  await option.press("Enter")
  assert.equal(await option.getAttribute("aria-selected"),"true")
  assert.equal(await tabs.getByRole("tab",{selected:true}).getAttribute("aria-label"),"Main Menu")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  return {layouts:layouts.map(([id])=>id),geometry,selected:await option.getAttribute("data-instance-id"),
    filterRestored:true,revealFocused:true,tabLocalSearch:true}
}

export async function checkTreeKeyboard(page) {
  const browser=page.locator(".elements-browser")
  const tree=browser.getByRole("tree",{name:"Elements",exact:true})
  const row=id=>browser.locator('[data-instance-id="'+id+'"]')
  const menu="MENUPAGE_START_MENU",logo=row(menu+"/image/vc_logo"),option=row(menu+"/entry/1"),backdrop=row(menu+"/backdrop")
  const query=browser.getByRole("textbox",{name:"Search Elements"})
  const selected=()=>browser.locator('[role=treeitem][aria-selected=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId))
  const tabs=page.getByRole("tablist",{name:"Open documents"}).getByRole("tab")
  await option.click()
  const before={selected:await selected(),tabs:await tabs.allTextContents()}
  const visible=await browser.getByRole("treeitem").count()
  await option.pressSequentially("vice")
  await logo.and(page.locator(":focus")).waitFor({timeout:2500})
  assert.equal(await tree.count(),1)
  assert.equal(await logo.getAttribute("data-search-match"),"true")
  assert.deepEqual(await selected(),before.selected)
  assert.equal(await query.inputValue(),"")
  assert.equal(await tree.getByRole("treeitem").count(),visible)
  await page.keyboard.press("Escape")
  assert.equal(await logo.getAttribute("data-search-match"),"false")
  const candidates=await tree.getByRole("treeitem").evaluateAll(nodes=>nodes.filter(n=>n.getAttribute("aria-label").toLowerCase().startsWith("o")).map(n=>n.dataset.instanceId))
  assert.ok(candidates.length>=2)
  for(const id of candidates.slice(0,2)){
    await page.keyboard.press("o")
    await row(id).and(page.locator(":focus")).waitFor({timeout:2500})
  }
  await page.keyboard.press("Home")
  await tree.getByRole("treeitem").first().and(page.locator(":focus")).waitFor({timeout:2500})
  const expanded=await backdrop.getAttribute("aria-expanded")==="true"
  const disclosure=action=>backdrop.getByRole("button",{name:action+" Menu Backdrop",exact:true})
  await disclosure(expanded?"Collapse":"Expand").press("Space")
  assert.equal(await backdrop.getAttribute("aria-expanded"),String(!expanded))
  await disclosure(expanded?"Expand":"Collapse").press("Enter")
  assert.equal(await backdrop.getAttribute("aria-expanded"),String(expanded))
  assert.deepEqual(await tabs.allTextContents(),before.tabs)
  assert.deepEqual(await selected(),before.selected)
  await query.fill("Options")
  assert.equal(await query.inputValue(),"Options")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  return {action:"Keyboard typeahead, named tree and independent disclosure",selected:before.selected,matching:candidates.slice(0,2),visible}
}

export async function checkElementsHeader(page) {
  const tabs=page.getByRole("tablist",{name:"Interface Browser",exact:true})
  const add=page.getByRole("button",{name:"Add Element",exact:true})
  const query=page.getByRole("textbox",{name:"Search Elements"})
  const box=async locator=>{const rect=await locator.boundingBox();assert.ok(rect);return rect}
  const [strip,trigger,search,pane]=await Promise.all([box(tabs),box(add),box(query.locator('..')),box(page.locator(".elements-browser"))])
  const center=r=>r.y+r.height/2
  const geometry={offset:center(trigger)-center(strip),rightGap:pane.x+pane.width-trigger.x-trigger.width,
    searchInset:search.x-pane.x,searchEndInset:pane.x+pane.width-search.x-search.width}
  assert.ok(Math.abs(geometry.offset)<=3,JSON.stringify(geometry))
  assert.ok(geometry.rightGap>=0 && geometry.rightGap<=12,JSON.stringify(geometry))
  assert.ok(Math.abs(geometry.searchInset-geometry.searchEndInset)<=2,JSON.stringify(geometry))
  assert.ok(search.y>=strip.y+strip.height-1)
  assert.equal(await add.evaluate(el=>!!el.closest('[role=tablist]')),false)
  await add.press("Enter")
  const popup=page.getByRole("dialog",{name:"Add Element",exact:true})
  const filter=popup.getByRole("textbox",{name:"Search Element Types"})
  await filter.and(page.locator(":focus")).waitFor({timeout:3000})
  const bounds=await box(popup)
  assert.ok(Math.abs(bounds.y-trigger.y-trigger.height)<=12,JSON.stringify({bounds,trigger}))
  await filter.fill("Image")
  assert.equal(await popup.getByRole("button",{name:"Image",exact:true}).count(),1)
  assert.equal(await popup.getByRole("button",{name:"Text",exact:true}).count(),0)
  await filter.press("Escape")
  await add.and(page.locator(":focus")).waitFor({timeout:3000})
  await tabs.getByRole("tab",{name:"Assets",exact:true}).click()
  assert.equal(await add.count(),0)
  await tabs.getByRole("tab",{name:"Elements",exact:true}).click()
  assert.equal(await add.count(),1)
  return {action:"Elements header, full-width search and anchored insertion",geometry}
}

if(import.meta.main){
  const output=process.argv[2]
  const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
  const lease=privateAuthoringLease(output,"element-search"),editor=stoppedEditor(evidence)
  let page
  try{
    page=await editor.launch(path.join(path.dirname(output),"elements-profile"))
    await lease.connect(page)
    const main=page.locator('[data-instance-id="MENUPAGE_START_MENU"]')
    if(await main.getAttribute("aria-expanded")==="false")await main.locator(".disclosure").click()
    const before=await lease.journal()
    const errors=[]
    for(const check of [checkTreeKeyboard,checkElementsHeader]){
      try{evidence.checks.push(await check(page))}
      catch(error){errors.push(String(error.stack??error))}
    }
    assert.deepEqual(errors,[])
    const observed=await findMenuEntry(page)
    assert.deepEqual(await lease.journal(),before)
    evidence.checks.push({action:"Filtered Elements selection, layout and focus restoration",...observed})
    evidence.outcome="Passed"
  }catch(error){
    evidence.error=String(error.stack??error)
    evidence.diagnostic=await editorFailure(page).catch(String)
  }finally{
    try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
    await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
  }
  if(evidence.outcome!=="Passed")process.exitCode=1
}
