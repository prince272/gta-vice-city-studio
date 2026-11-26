import assert from "node:assert/strict"
import {measureElementRow} from "./element-row-geometry.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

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
    if(await screen.getAttribute("aria-expanded")==="true") await screen.locator(".disclosure").click()
    const collapsed=await measureElementRow(screen,"Screen","app-window")
    assert.equal(await screen.getAttribute("aria-expanded"),"false")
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
    const expanded=await measureElementRow(screen,"Screen","app-window")
    assert.equal(expanded.row.height,collapsed.row.height)
    const hitSurface=await screen.evaluate(node=>{
      const {left,right,top,height}=node.getBoundingClientRect()
      const bar=node.closest('[data-slot="scroll-area"]').querySelector('[data-slot="scroll-area-scrollbar"][data-orientation="vertical"]')
      const y=top+height/2,track=bar?.getBoundingClientRect()
      const end=track && track.width && y>=track.top && y<track.bottom ? Math.min(right,track.left) : right
      const misses=[]
      for(let x=Math.ceil(left)+1;x<Math.floor(end);x++){
        if(!node.contains(document.elementFromPoint(x,y))) misses.push(x)
      }
      return {left,end,right,misses,labelEnd:node.querySelector(".element-descriptor").getBoundingClientRect().right}
    })
    assert.ok(hitSurface.end>=hitSurface.labelEnd-1,JSON.stringify(hitSurface))
    assert.deepEqual(hitSurface.misses,[])
    await screen.press("ArrowDown")
    const firstChild=id+(id==="MENUPAGE_CHOOSE_SAVE_SLOT"?"/entry/0":"/heading")
    await row(firstChild).and(page.locator(":focus")).waitFor({timeout:3000})
    const focused=await row(firstChild).getAttribute("data-instance-id")
    assert.equal(await screen.getAttribute("aria-selected"),"true")
    geometry.push({...metrics,collapsed,expanded,hitSurface,focused})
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
  const inViewport=()=>logo.evaluate(node=>{
    const row=node.getBoundingClientRect(),viewport=node.closest('[data-slot="scroll-area-viewport"]').getBoundingClientRect()
    return row.bottom>viewport.top && row.top<viewport.bottom
  })
  await logo.press("Home")
  await browser.getByRole("treeitem").first().and(page.locator(":focus")).waitFor()
  if(await inViewport()){
    await page.keyboard.press("End")
    await browser.getByRole("treeitem").last().and(page.locator(":focus")).waitFor()
  }
  assert.equal(await inViewport(),false,"The selected logo starts outside the scrolled viewport")
  await query.fill("Confirm Overwrite")
  await row("MENUPAGE_SAVE_OVERWRITE_CONFIRM").waitFor()
  await group.waitFor()
  await browser.getByRole("button",{name:"Reveal selected element"}).click()
  await logo.and(page.locator(":focus")).waitFor()
  assert.equal(await query.inputValue(),"")
  const cursor=row("MENUPAGE_START_MENU/cursor")
  const revealedTabs=await tabs.getByRole("tab").allTextContents()
  assert.equal(await inViewport(),true)
  assert.equal(await logo.getAttribute("tabindex"),"0","Reveal restores the tree's keyboard position")
  await page.keyboard.press("ArrowDown")
  await cursor.and(page.locator(":focus")).waitFor()
  assert.equal(await cursor.getAttribute("tabindex"),"0")
  assert.equal(await cursor.getAttribute("aria-selected"),"false")
  assert.equal(await logo.getAttribute("aria-selected"),"true")
  await page.keyboard.press("ArrowUp")
  await logo.and(page.locator(":focus")).waitFor()
  assert.deepEqual(await tabs.getByRole("tab").allTextContents(),revealedTabs)
  await query.fill("Options")
  await option.press("Enter")
  assert.equal(await option.getAttribute("aria-selected"),"true")
  assert.equal(await tabs.getByRole("tab",{selected:true}).getAttribute("aria-label"),"Main Menu")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  return {layouts:layouts.map(([id])=>id),geometry,selected:await option.getAttribute("data-instance-id"),
    filterRestored:true,revealFocused:true,revealNext:await cursor.getAttribute("data-instance-id"),tabLocalSearch:true}
}

async function checkWorkflowHeadings(page) {
  const catalogue=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/wasm-menus.json",import.meta.url),"utf8"))
  const groups=[
    ["Save Game","MENUPAGE_SAVE_FAILED_2","Alternate Save Failure"],
    ["Load Game","MENUPAGE_LOAD_FAILED","Load Failed"],
    ["Delete Game","MENUPAGE_DELETE_SUCCESSFUL","Delete Successful"],
    ["Controller Setup","MENUPAGE_CONTROLLER_PC_OLD2","Legacy Empty Layout 2"],
  ]
  const browser=page.locator(".elements-browser"),query=browser.getByRole("textbox",{name:"Search Elements"})
  const tabs=page.getByRole("tablist",{name:"Open documents"})
  const before=await tabs.getByRole("tab").allTextContents()
  const active=await tabs.getByRole("tab",{selected:true}).getAttribute("aria-label")
  const observations=[]
  for(const [workflow,id,label] of groups){
    const source=catalogue.screens.find(screen=>screen.id===id)
    assert.equal(source?.name,workflow+" / "+label)
    await query.fill(label)
    const group=browser.getByRole("treeitem",{name:workflow,exact:true})
    const layout=browser.getByRole("treeitem",{name:label,exact:true})
    await layout.waitFor()
    assert.equal(await group.count(),1)
    assert.equal(await group.getAttribute("data-instance-id"),"workflow/"+workflow)
    assert.equal(await layout.getAttribute("data-instance-id"),id)
    assert.equal(await layout.getAttribute("title"),source.name)
    assert.equal(await layout.getAttribute("aria-description"),"Screen · "+source.name)
    await group.getByRole("button",{name:"Collapse "+workflow,exact:true}).press("Enter")
    await layout.waitFor({state:"detached"})
    await group.getByRole("button",{name:"Expand "+workflow,exact:true}).press("Enter")
    await layout.waitFor()
    assert.deepEqual(await tabs.getByRole("tab").allTextContents(),before)
    assert.equal(await tabs.getByRole("tab",{selected:true}).getAttribute("aria-label"),active)
    observations.push({workflow,id,title:source.name,titleKey:source.titleKey,sourceLine:source.sourceLine})
  }
  const menu=catalogue.screens.find(screen=>screen.id==="MENUPAGE_START_MENU")
  const start=menu.entries.find(entry=>entry.captionKey==="FEP_STG")
  assert.equal(start.id,"MENUPAGE_START_MENU/entry/0")
  await query.fill("Start Game")
  const instance=browser.locator('[data-instance-id="'+start.id+'"]')
  assert.equal(await instance.getAttribute("aria-label"),"Start Game")
  assert.equal(await instance.locator(".element-descriptor").innerText(),"Menu Text")
  await instance.press("Enter")
  assert.equal(await instance.getAttribute("aria-selected"),"true")
  assert.equal(await tabs.getByRole("tab",{selected:true}).getAttribute("aria-label"),"Main Menu")
  assert.deepEqual(await tabs.getByRole("tab").allTextContents(),before)
  await browser.getByRole("button",{name:"Clear element search"}).click()
  return {action:"Four workflow headings expand independently of open documents; inspect the Main Menu Start Game source occurrence",
    workflows:observations,element:start.id,captionKey:start.captionKey,destination:start.target}
}

async function browseStructuralScreens(page){
  const browser=page.locator(".elements-browser"),query=browser.getByRole("textbox",{name:"Search Elements"})
  const group=browser.locator('[data-instance-id="workflow/Save Game"]')
  const screen=browser.locator('[data-instance-id="MENUPAGE_CHOOSE_SAVE_SLOT"]')
  const tabs=page.getByRole("tablist",{name:"Open documents"})
  const documents=()=>tabs.getByRole("tab").evaluateAll(nodes=>nodes.map(tab=>[tab.getAttribute("aria-label"),tab.getAttribute("aria-selected")]))
  const selected=()=>browser.getByRole("treeitem",{selected:true}).getAttribute("data-instance-id")
  const before={documents:await documents(),owner:await selected()}
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  await settle()
  const monitor=await page.evaluateHandle(()=>{
    const calls=[],restore=[]
    function count(target,key,include=()=>true){
      const original=target[key]
      target[key]=function(...args){
        if(include.call(this))calls.push(key)
        return Reflect.apply(original,this,args)
      }
      restore.push(()=>{target[key]=original})
    }
    count(CanvasRenderingContext2D.prototype,"clearRect",function(){return this.canvas.matches("canvas.design-surface")})
    count(OffscreenCanvas.prototype,"getContext")
    count(HTMLCanvasElement.prototype,"getContext",function(){return !this.isConnected || !!this.closest(".elements-browser")})
    for(const method of ["toDataURL","toBlob"])count(HTMLCanvasElement.prototype,method)
    for(const method of ["convertToBlob","transferToImageBitmap"])count(OffscreenCanvas.prototype,method)
    count(globalThis,"createImageBitmap")
    return ()=>{restore.forEach(undo=>undo());return calls}
  })
  let operations
  try{
    if(await group.getAttribute("aria-expanded")==="true")await group.click()
    await group.click()
    if(await screen.getAttribute("aria-expanded")==="true")await screen.locator(".disclosure").click()
    await screen.locator(".disclosure").click()
    await screen.getByRole("button",{name:/Collapse/}).waitFor()
    await query.fill("Screen")
    await browser.locator('[data-slot="scroll-area-viewport"]').hover()
    await page.mouse.wheel(0,900)
    await page.waitForFunction(()=>document.querySelector('.elements-browser [data-slot="scroll-area-viewport"]').scrollTop>500)
    assert.equal(await browser.locator("img,canvas,[data-slot=skeleton]").count(),0)
    await query.fill("")
    await settle()
  }finally{
    operations=await monitor.evaluate(stop=>stop())
    await monitor.dispose()
  }
  assert.deepEqual(operations,[])
  assert.deepEqual(await documents(),before.documents)
  assert.equal(await selected(),before.owner)
  assert.equal(await screen.getAttribute("aria-expanded"),"true")
  return {action:"Browse, filter and scroll structural Screens without drawing or capturing an image",
    ...before,operations,expanded:["workflow/Save Game","MENUPAGE_CHOOSE_SAVE_SLOT"]}
}

async function checkVirtualHierarchy(page) {
  const browser = page.locator(".elements-browser")
  const query = browser.getByRole("textbox", {name:"Search Elements"})
  const tree = browser.getByRole("tree", {name:"Elements"})
  const view = browser.locator('[data-slot="scroll-area-viewport"]')
  const tabs = page.getByRole("tablist", {name:"Open documents"}).getByRole("tab")
  const open = await tabs.allTextContents()
  const row = id => tree.locator('[data-instance-id="'+id+'"]')
  async function measure() {
    return tree.evaluate(element => {
      const viewport = element.closest('[data-slot="scroll-area-viewport"]')
      const rect = viewport.getBoundingClientRect()
      const items = Array.from(element.querySelectorAll('[role="treeitem"]'))
      const visible = items.filter(item => {
        const bounds = item.getBoundingClientRect()
        return bounds.top >= rect.top - 1 && bounds.bottom <= rect.bottom + 1
      })
      return {total:Number(element.dataset.logicalCount), mounted:items.length, offset:viewport.scrollTop,
        content:viewport.scrollHeight, height:viewport.clientHeight, visible:visible.map(item => item.dataset.instanceId)}
    })
  }
  const header=page.getByRole("tablist",{name:"Interface Browser",exact:true})
  const controls=()=>Promise.all([header.boundingBox(),query.boundingBox(),view.boundingBox()])
  await query.fill("Screen")
  const first = row("MENUPAGE_STATS"), last = row("HUD/vehicle-name"), previous = row("HUD/zone-name")
  await first.waitFor()
  const initial = await measure()
  const fixedControls=await controls()
  assert.ok(initial.total > 150 && initial.mounted < initial.total / 2, JSON.stringify(initial))
  assert.ok(initial.content > initial.height * 3)
  assert.equal(await view.count(), 1)
  await view.hover()
  await page.mouse.wheel(0, Math.round(initial.content / 2))
  await page.waitForFunction(() => document.querySelector('.elements-browser [data-slot="scroll-area-viewport"]').scrollTop > 500)
  const middle = await measure()
  assert.deepEqual(await controls(),fixedControls)
  assert.ok(middle.visible.length && middle.visible.every(id => !initial.visible.includes(id)))
  assert.ok(middle.mounted < middle.total / 2)
  await row(middle.visible[0]).press("End")
  await last.and(page.locator(":focus")).waitFor()
  assert.ok((await measure()).visible.includes("HUD/vehicle-name"))
  const lastPosition = Number(await last.getAttribute("aria-posinset"))
  assert.equal(lastPosition, Number(await last.getAttribute("aria-setsize")))
  await last.press("ArrowUp")
  await previous.and(page.locator(":focus")).waitFor()
  assert.equal(Number(await previous.getAttribute("aria-posinset")), lastPosition - 1)
  assert.equal(await previous.getAttribute("aria-level"), await last.getAttribute("aria-level"))
  await previous.press("Home")
  await first.and(page.locator(":focus")).waitFor()
  assert.ok((await measure()).visible.includes("MENUPAGE_STATS"))
  await first.click({button:"right"})
  await page.getByRole("menuitem", {name:"Rename", exact:true}).click()
  const draft = tree.getByRole("textbox", {name:"Rename Stats", exact:true})
  await draft.fill("   ")
  assert.equal(await draft.getAttribute("aria-invalid"), "true")
  await view.hover()
  await page.mouse.wheel(0, Math.round(initial.content / 2))
  await page.waitForFunction(() => document.querySelector('.elements-browser [data-slot="scroll-area-viewport"]').scrollTop > 500)
  const scrolledDraft = await measure()
  assert.equal(scrolledDraft.visible.includes("MENUPAGE_STATS"), false)
  assert.equal(await draft.inputValue(), "   ")
  await draft.and(page.locator(":focus")).waitFor()
  await page.keyboard.press("Escape")
  await draft.waitFor({state:"detached"})
  assert.deepEqual(await tabs.allTextContents(), open)
  await browser.getByRole("button", {name:"Clear element search"}).click()
  return {action:"Scroll the filtered hierarchy and navigate beyond mounted rows", initial, middle, lastPosition, fixedControls,
    retainedRename:{owner:"MENUPAGE_STATS", offset:scrolledDraft.offset}}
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

async function checkSpecializedRows(page) {
  const browser=page.locator(".elements-browser"), search=browser.getByRole("textbox",{name:"Search Elements"})
  const selected=browser.locator('[role="treeitem"][aria-selected=true]')
  const original=await selected.getAttribute("data-instance-id")
  const row=id=>browser.locator('[data-instance-id="'+id+'"]')
  const properties=page.getByRole("region",{name:"Selected properties"})
  const filter=properties.getByLabel("Search Properties")
  const originalFilter=await filter.inputValue()
  const observations=[]
  try {
    for(const [id,name,descriptor,glyph,type,role] of [
      ["MENUPAGE_START_MENU/entry/0","Start Game","Menu Text","type","ButtonElement","MENUACTION_CHANGEMENU"],
      ["MENUPAGE_LOADING_IN_PROGRESS/small-message","Status Panel","Panel","square","PanelElement","File operation status"],
      ["MENUPAGE_EXIT/entry/1","No","Menu Entry","list","MenuEntry","MENUACTION_DONTCANCEL"],
    ]){
      await search.fill(name)
      const item=row(id)
      await item.waitFor()
      const geometry=await measureElementRow(item,descriptor,glyph)
      await item.press("Enter")
      const values={}
      for(const [field,label,expected] of [["core.type","Technical Type",type],["core.role","Interaction Role",role]]){
        await filter.fill(label)
        const readout=properties.locator('[data-property-id="'+field+'"] dd')
        await readout.waitFor()
        values[field]=await readout.innerText()
        assert.equal(values[field],expected)
      }
      observations.push({geometry,values})
    }
    await search.fill("")
    const main=row("MENUPAGE_START_MENU")
    if(await main.getAttribute("aria-expanded")==="false")await main.locator(".disclosure").click()
    const backdrop=row("MENUPAGE_START_MENU/backdrop")
    const expanded=await backdrop.getAttribute("aria-expanded")
    await backdrop.locator(".element-name").click()
    assert.equal(await backdrop.getAttribute("aria-expanded"),expanded)
    const tabs=page.getByRole("tablist",{name:"Open documents"}).getByRole("tab")
    const opened=await tabs.allTextContents()
    for(const key of ["F2","Control+a"]){
      await backdrop.press(key)
      assert.equal(await backdrop.getByRole("textbox").count(),0)
      assert.deepEqual(await selected.evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId)),["MENUPAGE_START_MENU/backdrop"])
    }
    await backdrop.locator(".element-name").dblclick()
    assert.equal(await backdrop.getByRole("textbox").count(),0)
    assert.equal(await backdrop.getAttribute("aria-expanded"),expanded)
    assert.deepEqual(await tabs.allTextContents(),opened)
    observations.push({owner:"MENUPAGE_START_MENU/backdrop",expanded,opened,keys:["F2","Control+a"],doubleClickRename:false})
  } finally {
    await filter.fill(originalFilter)
    await search.fill("")
    await row(original).press("Enter")
  }
  return {action:"Compare specialized row glyphs to their technical types and source roles",observations}
}

async function checkStockRowGeometry(page) {
  const browser = page.locator(".elements-browser"), main = "MENUPAGE_START_MENU"
  const row = id => browser.locator('[data-instance-id="'+id+'"]')
  const branches = [main, ...["backdrop","highlight","cursor"].map(suffix => main+"/"+suffix)]
  const expanded = []
  const selected = await browser.getByRole("treeitem",{selected:true}).getAttribute("data-instance-id")
  try {
    for (const id of branches) {
      if (await row(id).getAttribute("aria-expanded") === "false") {
        await row(id).locator(".disclosure").click()
        expanded.push(id)
      }
    }
    const rows = []
    for (const [suffix, descriptor, glyph] of [
      ["","Screen","app-window"], ["/entry/0","Menu Text","type"], ["/heading","Text","type"],
      ["/image/vc_logo","Image","image"], ["/backdrop","Backdrop","layers"],
      ["/backdrop/frame/left","Polygon","pentagon"], ["/highlight","Highlight","focus"],
      ["/highlight/shadow","Shadow","layers"], ["/cursor","Cursor","mouse-pointer-2"], ["/cursor/sprite","Image","image"],
    ]) {
      rows.push(await measureElementRow(row(main+suffix), descriptor, glyph))
    }
    const entry = row(main+"/entry/0")
    const menu = page.getByRole("menu",{name:"Start Game",exact:true})
    await entry.press("Shift+F10")
    await menu.waitFor()
    const commands = await menu.getByRole("menuitem").allTextContents()
    assert.ok(commands.includes("Open Assigned Screen"))
    await page.keyboard.press("Escape")
    await entry.click({button:"right"})
    await menu.waitFor()
    assert.deepEqual(await menu.getByRole("menuitem").allTextContents(), commands)
    await page.keyboard.press("Escape")
    assert.equal(await browser.getByRole("treeitem",{selected:true}).getAttribute("data-instance-id"),selected)
    return {action:"Source row glyphs, geometry and contextual commands", rows, commands}
  } finally {
    for (const id of expanded.reverse()) await row(id).locator(".disclosure").click()
  }
}

export async function checkPaneIndicators(list){
  const tabs=list.getByRole("tab")
  const markers=await until(async()=>{
    const rows=await tabs.evaluateAll(nodes=>nodes.map(tab=>{
      const line=getComputedStyle(tab,"::after"),rect=tab.getBoundingClientRect()
      return {name:tab.textContent,active:tab.getAttribute("aria-selected")==="true",
        opacity:Number(line.opacity),height:parseFloat(line.height),width:parseFloat(line.width),
        tabWidth:rect.width,bottom:parseFloat(line.bottom),clip:line.clipPath,ink:line.backgroundColor,
        label:getComputedStyle(tab).color}
    }))
    return rows.length>=2 && rows.every(row=>row.opacity===Number(row.active)) && rows
  },"The selected tab alone shows its line indicator")
  for(const marker of markers){
    assert.equal(marker.height,2)
    assert.ok(marker.width>marker.height && marker.width<=marker.tabWidth && marker.bottom>=0,JSON.stringify(marker))
    assert.equal(marker.clip,"none")
    if(marker.active)assert.equal(marker.ink,marker.label)
  }
  return markers
}

export async function checkElementsHeader(page) {
  const tabs=page.getByRole("tablist",{name:"Interface Browser",exact:true})
  const add=page.getByRole("button",{name:"Add Element",exact:true})
  const query=page.getByRole("textbox",{name:"Search Elements"})
  const box=async locator=>{const rect=await locator.boundingBox();assert.ok(rect);return rect}
  const elementsMarker=await checkPaneIndicators(tabs)
  const tabOrder=await tabs.getByRole("tab").allTextContents()
  assert.deepEqual(tabOrder,["Elements","Assets"])
  assert.equal(await tabs.getByRole("tab",{selected:true}).innerText(),"Elements")
  assert.equal(await tabs.getAttribute("data-slot"),"tabs-list")
  assert.equal(await add.count(),1)
  assert.equal(await add.locator("svg.lucide-plus").count(),1)
  assert.equal(await page.getByRole("tab",{name:"Layers",exact:true}).count(),0)
  assert.equal(await page.locator(".elements-browser [data-slot=card]").count(),0)
  assert.equal(await query.getAttribute("data-slot"),"input-group-control")
  const leadingSearchIcon=await query.evaluate(input=>{
    const addon=input.nextElementSibling
    return addon?.matches('[data-slot="input-group-addon"][data-align="inline-start"]') &&
      !!addon.querySelector("svg.lucide-search") && addon.getBoundingClientRect().right<=input.getBoundingClientRect().left+1
  })
  assert.equal(leadingSearchIcon,true)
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
  const assetsMarker=await checkPaneIndicators(tabs)
  await tabs.getByRole("tab",{name:"Elements",exact:true}).click()
  assert.equal(await add.count(),1)
  return {action:"Elements header, full-width search and anchored insertion",geometry,tabOrder,leadingSearchIcon,elementsMarker,assetsMarker}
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
    for(const check of [checkTreeKeyboard,checkElementsHeader,checkStockRowGeometry,checkWorkflowHeadings,checkVirtualHierarchy]){
      try{evidence.checks.push(await check(page))}
      catch(error){errors.push(String(error.stack??error))}
    }
    assert.deepEqual(errors,[])
    const observed=await findMenuEntry(page)
    assert.deepEqual(await lease.journal(),before)
    evidence.checks.push({action:"Filtered Elements selection, layout and focus restoration",...observed})
    const browsing=await browseStructuralScreens(page)
    await editor.close()
    page=await editor.launch(path.join(path.dirname(output),"elements-profile"))
    await lease.connect(page)
    for(const id of browsing.expanded){
      assert.equal(await page.locator('[data-instance-id="'+id+'"]').getAttribute("aria-expanded"),"true")
    }
    assert.deepEqual(await lease.journal(),before)
    evidence.checks.push({...browsing,expansionRestored:true})
    evidence.checks.push(await checkSpecializedRows(page))
    assert.deepEqual(await lease.journal(),before)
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
