import assert from "node:assert/strict"
import fs from "node:fs/promises"
import {execFile} from "node:child_process"
import {promisify} from "node:util"
import {fileURLToPath} from "node:url"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

async function compiledRouteObservations(graph,screens){
  const nodes=await graph.locator(".react-flow__node[data-id]").evaluateAll(elements=>elements.map(el=>el.dataset.id))
  assert.deepEqual(nodes.toSorted(),screens.map(screen=>screen.id).toSorted(),"All and only compiled screens appear once")
  const ids=new Set(nodes)
  const routes=await graph.locator(".react-flow__edge[data-id]").evaluateAll(elements=>elements.map(el=>{
    const path=el.querySelector(".react-flow__edge-path")
    return {id:el.dataset.id,name:el.getAttribute("aria-label"),dashes:path.style.strokeDasharray}
  }))
  const byId=new Map(routes.map(route=>[route.id,route]))
  assert.equal(byId.size,routes.length,"Each route has a stable unique identifier")
  const byOwner=new Map()
  for(const route of routes){
    const [owner,action,target]=route.id.split("|")
    assert.ok(ids.has(owner.split("/")[0]) && ids.has(target),route.id)
    if(!byOwner.has(owner))byOwner.set(owner,[])
    byOwner.get(owner).push([action,target])
  }
  let direct=0,fixedReturns=0,contextualReturns=0
  for(const screen of screens)for(const row of screen.entries){
    const {id,action,target}=row
    if(["MENUACTION_CHANGEMENU","MENUACTION_YES","MENUACTION_NO"].includes(action)){
      assert.deepEqual(byOwner.get(id),[[action,target]],id)
      direct++
    }else if(["MENUACTION_GOBACK","MENUACTION_DONTCANCEL"].includes(action)){
      const contextual=screen.previous==="MENUPAGE_NONE"
      const targets=contextual?["MENUPAGE_START_MENU","MENUPAGE_PAUSE_MENU"]:[screen.previous]
      assert.deepEqual(byOwner.get(id)?.map(pair=>pair.join("|")).sort(),targets.map(t=>action+"|"+t).sort(),id)
      for(const destination of targets){
        const route=byId.get([id,action,destination].join("|"))
        assert.ok(route.name.includes(screen.id+" to "+destination+" · back"),route.name)
        assert.match(route.dashes,/^6(?:,?\s+)4$/)
        if(contextual)assert.ok(route.name.includes(destination==="MENUPAGE_PAUSE_MENU"?"While a game is loaded":"Before a game has loaded"),route.name)
      }
      if(contextual)contextualReturns++;else fixedReturns++
    }
  }
  return {screens:nodes.length,routes:routes.length,direct,fixedReturns,contextualReturns}
}

async function observeTabAndBackgroundPan(page,graph,node,matrix){
  const main=node("MENUPAGE_START_MENU")
  const edge=graph.locator(".react-flow__edge[data-id]").first()
  const traversal=[]
  for(const locator of [main,edge]){
    const start=await locator.getAttribute("data-id")
    await locator.focus()
    await page.keyboard.press("Tab")
    const next=await page.evaluate(()=>document.activeElement?.getAttribute("data-id"))
    assert.ok(next && next!==start,"Tab advances from "+start+" to a graph item")
    await page.keyboard.press("Shift+Tab")
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("data-id")),start)
    traversal.push({start,next})
  }
  await graph.focus()
  const before=await matrix()
  await page.keyboard.press("ArrowRight")
  const after=await until(async()=>{const now=await matrix();return Math.abs(now.x-before.x+48)<.01 && now},"Background Right pans 48 CSS pixels")
  assert.equal(after.y,before.y);assert.equal(after.zoom,before.zoom)
  assert.equal(await graph.evaluate(el=>document.activeElement===el),true)
  await page.keyboard.press("ArrowLeft")
  await until(async()=>Math.abs((await matrix()).x-before.x)<.01,"Background Left restores the viewport")
  return {traversal,before,after}
}

async function observeBindingAndLoadDetails(graph,node,missionReplay){
  const details=graph.getByRole("region",{name:"Navigation details"})
  const backId="MENUPAGE_KEYBOARD_CONTROLS/back|Back|MENUPAGE_CONTROLLER_PC"
  const route=graph.locator('.react-flow__edge[data-id="'+backId+'"]')
  await route.press("Space")
  const guard="All required controls have a key binding"
  assert.ok((await route.getAttribute("aria-label")).includes(guard))
  await details.getByText("Back · "+guard,{exact:true}).waitFor()
  await details.getByText("Condition · Frontend.cpp · line 5225",{exact:true}).waitFor()
  await node("MENUPAGE_LOADING_IN_PROGRESS").press("Space")
  const handoffs=["Valid save data requests loading the selected game."]
  if(missionReplay)handoffs.push("Skipping a mission closes the menu.","A pending mission retry invokes restart before the save slot is checked.")
  for(const message of handoffs)await details.getByText(message,{exact:true}).waitFor()
  const invalid=graph.locator('.react-flow__edge[data-id="MENUPAGE_LOADING_IN_PROGRESS/process-file-actions|ProcessFileActions|MENUPAGE_NEW_GAME"]')
  await invalid.press("Space")
  await details.getByText("ProcessFileActions · Invalid save data",{exact:true}).waitFor()
  return {backId,guard,handoffs,invalid:await invalid.getAttribute("data-id")}
}

async function revealPointerTarget(page,graph,target){
  // Bring the node into view with the graph's keyboard pan.
  const goal=await graph.evaluate(el=>{
    const b=el.getBoundingClientRect()
    const left=Math.max(0,b.left),right=Math.min(innerWidth,b.right)
    const top=Math.max(0,b.top),bottom=Math.min(innerHeight,b.bottom)
    // The bottom-left details can grow on the first click of a double click.
    const details=el.querySelector('[aria-label="Navigation details"]')
    return {x:details?right-4:(left+right)/2,y:(top+bottom)/2,details:!!details}
  })
  const box=await target.boundingBox()
  assert.ok(box)
  await graph.focus()
  for(const [axis,size,negative,positive] of [["x","width","ArrowRight","ArrowLeft"],["y","height","ArrowDown","ArrowUp"]]){
    const delta=goal[axis]-box[axis]-box[size]/2
    for(let i=0;i<Math.round(Math.abs(delta)/48);i++)await page.keyboard.press(delta<0?negative:positive)
  }
  return until(()=>target.evaluate((el,inspecting)=>{
    const box=el.getBoundingClientRect()
    const graph=el.closest(".navigation-map").getBoundingClientRect()
    const left=Math.max(0,graph.left,box.left),right=Math.min(innerWidth,graph.right,box.right)
    const top=Math.max(0,graph.top,box.top),bottom=Math.min(innerHeight,graph.bottom,box.bottom)
    const hits=(x,y)=>document.elementFromPoint(x,y)?.closest(".react-flow__node")===el
    const cx=(left+right)/2,cy=(top+bottom)/2
    if(right<=left || bottom<=top)return null
    if(!inspecting && hits(cx,cy))return {x:cx,y:cy}
    // Compact details can cover the centre while leaving the node's side visible.
    for(let x=right-2;x>left;x-=3){
      if(hits(x,cy))return {x,y:cy}
      for(let y=top+1;y<bottom;y+=3)if(hits(x,y))return {x,y}
    }
  },goal.details),"Target node is visible for a real pointer gesture")
}

async function clickedRouteObservations(page,graph,node,source,edge){
  const details=graph.getByRole("region",{name:"Navigation details"})
  const point=await revealPointerTarget(page,graph,node(source))
  await page.mouse.move(point.x,point.y)
  assert.equal(await details.count(),0)
  const paths=graph.locator(".react-flow__edge[data-id]")
  const originalPaths=await paths.elementHandles()
  assert.ok(originalPaths.length>0)
  await page.mouse.click(point.x,point.y)
  await until(async()=>await node(source).getAttribute("aria-pressed")==="true","Click inspects the requested node")
  await details.getByText("Options",{exact:true}).waitFor()
  const mounted=await page.evaluate(nodes=>nodes.every(node=>node.isConnected),originalPaths)
  assert.ok(mounted,"Inspecting a node preserves every mounted route and its accessible identity")
  const selected=await paths.evaluateAll(elements=>elements.map(el=>({
    id:el.dataset.id,width:parseFloat(getComputedStyle(el.querySelector(".react-flow__edge-path")).strokeWidth)
  })))
  const emphasized=[]
  for(const {id,width} of selected){
    const [owner,,target]=id.split("|")
    const incident=owner.split("/")[0]===source || target===source
    assert.equal(width>2,incident,id)
    if(incident)emphasized.push(id)
  }
  assert.ok(emphasized.includes(edge))
  const blank=await graph.evaluate(el=>{
    const box=el.getBoundingClientRect()
    for(let y=box.top+15;y<box.bottom;y+=20)for(let x=box.left+15;x<box.right;x+=20){
      if(document.elementFromPoint(x,y)?.classList.contains("react-flow__pane"))return {x,y}
    }
  })
  assert.ok(blank,"A blank pane position is reachable")
  await page.mouse.click(blank.x,blank.y)
  await details.waitFor({state:"detached"})
  assert.equal(await node(source).getAttribute("aria-pressed"),"false")
  return {source,mountedRoutes:originalPaths.length,inspectedPaths:emphasized}
}

const output=process.argv[2],dir=path.dirname(output),main="MENUPAGE_START_MENU",options="MENUPAGE_OPTIONS"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"map-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]'),launcher=page.locator('.design-toolbar [data-command="map"]')
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await tree(main+"/entry/1").click()
  const initial=await lease.journal(),stock=await designRaster(page)
  const designState=()=>page.evaluate(()=>({
    viewport:[...document.querySelectorAll("canvas.design-surface")].map(el=>[el.getAttribute("aria-label"),el.dataset.zoom,el.dataset.panX,el.dataset.panY]),
    tabs:[...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map(el=>[el.dataset.screenId,el.textContent]),
    selected:[...document.querySelectorAll('[role="treeitem"][aria-selected="true"]')].map(el=>el.dataset.instanceId)
  }))
  const originalDesign=await designState()
  assert.equal(originalDesign.viewport.length,1)
  assert.ok(originalDesign.selected.includes(main+"/entry/1"))
  const tabs=page.getByRole("tablist",{name:"Open documents"})
  const before=await tabs.getByRole("tab").evaluateAll(nodes=>nodes.map(n=>n.dataset.screenId))
  evidence.step="Find the Navigation Map command on the stopped Design toolbar"
  const bar=page.locator(".design-toolbar")
  const more=bar.getByRole("button",{name:"More",exact:true})
  async function activateMap(){
    if(await more.isVisible()){
      assert.equal(await launcher.count(),0)
      await more.press("Enter")
      const item=page.getByRole("menuitemcheckbox",{name:"Navigation Map",exact:true})
      assert.equal(await item.count(),1,"Exactly one compact Navigation Map command")
      await item.press("Enter")
    }else{
      assert.equal(await launcher.count(),1,"Exactly one Navigation Map command")
      assert.equal(await launcher.evaluate(el=>!!el.closest(".design-toolbar")),true)
      await launcher.press("Enter")
    }
  }
  const openName=await launcher.count()?await launcher.getAttribute("aria-label"):null
  if(openName){
    assert.equal(await launcher.locator("svg.lucide-workflow").count(),1)
    assert.equal((await launcher.innerText()).trim(),"","Toolbar entry is icon-only")
    await launcher.hover()
    await page.locator('[data-slot="tooltip-content"]').filter({hasText:/^Navigation Map$/}).waitFor()
    await launcher.click()
  }else await activateMap()
  const graph=page.getByRole("region",{name:"Navigation Map"}),node=id=>graph.locator('.react-flow__node[data-id="'+id+'"]')
  await node(main).waitFor({timeout:20000})
  const compiled=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/wasm-menus.json",import.meta.url),"utf8"))
  evidence.checks.push({action:"Compiled screens, ordinary forward/confirmation targets and previous-page returns",...await compiledRouteObservations(graph,compiled.screens)})
  const screens=await graph.locator(".react-flow__node").evaluateAll(nodes=>nodes.map(n=>n.dataset.id))
  assert.equal(new Set(screens).size,screens.length)
  for(const id of [main,options,"MENUPAGE_PAUSE_MENU","MENUPAGE_MAP"])assert.ok(screens.includes(id),id)
  for(const id of ["MENUPAGE_NONE","MENUPAGE_DISABLED","MENUPAGE_LANGUAGE_SETTINGS"])assert.ok(!screens.includes(id))
  const edge=main+"/entry/1|MENUACTION_CHANGEMENU|"+options
  const arrow=graph.locator('.react-flow__edge[data-id="'+edge+'"] path.react-flow__edge-path')
  await arrow.waitFor({state:"attached"});assert.ok(await arrow.getAttribute("marker-end"))
  evidence.checks.push({action:"Source-backed screen IDs and directed Options connector",screens,edge})
  const matrix=()=>graph.locator(".react-flow__viewport").evaluate(el=>{
    const m=new DOMMatrixReadOnly(getComputedStyle(el).transform)
    return {x:m.e,y:m.f,zoom:m.a}
  })
  await until(()=>graph.evaluate(async el=>{
    if(document.activeElement!==el)return false
    const view=el.querySelector(".react-flow__viewport")
    const first=getComputedStyle(view).transform
    await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame)
    return first===getComputedStyle(view).transform
  }),"The map has focused its region and fitted the initial viewport")
  const point=await graph.evaluate(el=>{
    const bounds=el.getBoundingClientRect()
    for(let y=bounds.top+30;y<bounds.bottom-65;y+=15)for(let x=bounds.left+30;x<bounds.right-65;x+=15){
      if(document.elementFromPoint(x,y)?.classList.contains("react-flow__pane"))return {x,y}
    }
  })
  assert.ok(point,"A visible blank graph area is available for panning")
  const nodePositions=()=>graph.locator(".react-flow__node").evaluateAll(nodes=>nodes.map(n=>[n.dataset.id,n.style.transform]))
  const positions=await nodePositions(),beforeDrag=await matrix()
  await page.mouse.move(point.x,point.y);await page.mouse.down()
  try{await page.mouse.move(point.x+40,point.y+30,{steps:6})}finally{await page.mouse.up()}
  const dragged=await until(async()=>{const v=await matrix();return Math.abs(v.x-beforeDrag.x)>15 && v},"Primary background drag pans the graph")
  assert.deepEqual(await nodePositions(),positions)
  assert.equal(dragged.zoom,beforeDrag.zoom)
  const pointer={x:point.x+50,y:point.y+40}
  await page.mouse.move(pointer.x,pointer.y,{steps:3})
  assert.deepEqual(await matrix(),dragged,"Releasing the pointer ends the pan")
  await page.mouse.wheel(0,120)
  const wheeled=await until(async()=>{const v=await matrix();return Math.abs(v.y-dragged.y)>2 && v},"Wheel pans the graph")
  assert.equal(wheeled.zoom,dragged.zoom)
  await page.keyboard.down("Control")
  try{await page.mouse.wheel(0,-90)}finally{await page.keyboard.up("Control")}
  const zoomed=await until(async()=>{const v=await matrix();return v.zoom>wheeled.zoom+.001 && v},"Ctrl+wheel zooms the graph")
  assert.deepEqual(await nodePositions(),positions)
  const flowBounds=await graph.locator(".react-flow").boundingBox()
  const x=pointer.x-flowBounds.x,y=pointer.y-flowBounds.y
  const anchorDrift=Math.hypot(zoomed.x+zoomed.zoom*(x-wheeled.x)/wheeled.zoom-x,
    zoomed.y+zoomed.zoom*(y-wheeled.y)/wheeled.zoom-y)
  assert.ok(anchorDrift<2,"Ctrl+wheel keeps the graph point under the pointer, drift "+anchorDrift)
  evidence.checks.push({action:"Primary drag and release, wheel pan and pointer-anchored Ctrl+wheel zoom",beforeDrag,dragged,wheeled,zoomed,anchorDrift})
  await button(bar,"Zoom").click()
  await page.getByRole("menuitem",{name:"100%",exact:true}).click()
  await until(async()=>(await matrix()).zoom===1,"Toolbar changes graph zoom to 100%")
  const layout=await graph.evaluate(region=>{
    const nodes=[...region.querySelectorAll(".react-flow__node")].map(el=>{
      const box=el.getBoundingClientRect(),name=el.getAttribute("aria-label")
      return {id:el.dataset.id,name,left:box.left,right:box.right,top:box.top,bottom:box.bottom}
    })
    const overlaps=[]
    for(const [i,a] of nodes.entries())for(const b of nodes.slice(i+1)){
      if(a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom)overlaps.push([a.id,b.id])
    }
    const horizontal=[],vertical=[]
    const elements=new Map([...region.querySelectorAll(".react-flow__node[data-id]")].map(node=>[node.dataset.id,node]))
    let largestPortGap=0
    for(const edge of region.querySelectorAll(".react-flow__edge")){
      const path=edge.querySelector("path.react-flow__edge-path")
      if(!path?.getAttribute("marker-end"))throw Error("Missing arrow for "+edge.dataset.id)
      const [owner,,target]=edge.dataset.id.split("|")
      const from=elements.get(owner.split("/")[0]).querySelector(".source"),to=elements.get(target).querySelector(".target")
      for(const [handle,length] of [[from,0],[to,path.getTotalLength()]]){
        const bounds=handle.getBoundingClientRect()
        const point=path.getPointAtLength(length).matrixTransform(path.getScreenCTM())
        const gap=Math.hypot(point.x-bounds.left-bounds.width/2,point.y-bounds.top-bounds.height/2)
        if(gap>2)throw Error("Detached route endpoint for "+edge.dataset.id+" ("+gap+" CSS pixels)")
        largestPortGap=Math.max(largestPortGap,gap)
      }
      let previous
      for(const [,op,x,y] of path.getAttribute("d").matchAll(/([ML])(-?[\d.]+),(-?[\d.]+)/g)){
        const point={x:Number(x),y:Number(y)}
        if(op==="L" && previous){
          const segment={id:edge.dataset.id,start:previous,end:point}
          if(previous.x===point.x)vertical.push(segment)
          else if(previous.y===point.y)horizontal.push(segment)
          else throw Error("Non-orthogonal edge segment for "+edge.dataset.id)
        }
        previous=point
      }
    }
    const crossings=new Set()
    let intersectingPairs=0
    for(const h of horizontal)for(const v of vertical){
      const x=v.start.x,y=h.start.y
      if(h.id!==v.id && x>Math.min(h.start.x,h.end.x) && x<Math.max(h.start.x,h.end.x) &&
        y>Math.min(v.start.y,v.end.y) && y<Math.max(v.start.y,v.end.y)){
        crossings.add(x+","+y);intersectingPairs++
      }
    }
    return {nodes,overlaps,largestPortGap,horizontal:horizontal.length,vertical:vertical.length,crossingLocations:crossings.size,intersectingPairs}
  })
  evidence.layout=layout
  evidence.step="Measure actual Windows graph geometry for the registered menu entry points"
  assert.deepEqual(layout.overlaps,[])
  assert.ok(layout.horizontal>0 && layout.vertical>0)
  for(const [root,destination] of [[main,options],[main,"MENUPAGE_NEW_GAME"],[main,"MENUPAGE_EXIT"],["MENUPAGE_PAUSE_MENU","MENUPAGE_MAP"]]){
    const source=layout.nodes.find(node=>node.id===root),target=layout.nodes.find(node=>node.id===destination)
    assert.ok(source.right<target.left,root+" must be left of "+destination)
  }
  evidence.checks.push({action:"Root directions, disjoint screen boxes and orthogonal route crossings at 100%",layout})
  if(openName!==null){
    assert.equal(openName,"Open Navigation Map")
    assert.equal(await button(bar,"Close Navigation Map").getAttribute("aria-pressed"),"true")
  }
  delete evidence.layout
  await button(bar,"Fit").click()
  await until(async()=>(await matrix()).zoom<1,"Fit presents the complete graph")
  const routes=await graph.locator(".react-flow__edge[data-id]").evaluateAll(elements=>elements.map(el=>{
    const [owner,,target]=el.dataset.id.split("|")
    return [owner.split("/")[0],target]
  }))
  evidence.checks.push({action:"Forward/reverse Tab from a node and edge, graph-local arrow pan",...await observeTabAndBackgroundPan(page,graph,node,matrix)})
  const directions=[]
  for(const source of [main,options]){
    const neighbors=new Set(routes.filter(([from,to])=>from===source || to===source).map(([from,to])=>from===source?to:from))
    const here=layout.nodes.find(n=>n.id===source)
    for(const [key,dx,dy] of [["ArrowLeft",-1,0],["ArrowRight",1,0],["ArrowUp",0,-1],["ArrowDown",0,1]]){
      const eligible=layout.nodes.filter(n=>neighbors.has(n.id) &&
        (n.left+n.right-here.left-here.right)*dx+(n.top+n.bottom-here.top-here.bottom)*dy>0.01).map(n=>n.id)
      await node(source).press(key)
      const focused=await page.evaluate(()=>document.activeElement?.getAttribute("data-id"))
      const observation={source,key,eligible,focused}
      directions.push(observation)
      assert.ok(eligible.length?eligible.includes(focused):focused===source,JSON.stringify(observation))
    }
  }
  assert.equal(await graph.getByRole("region",{name:"Navigation details"}).count(),0)
  assert.deepEqual(await nodePositions(),positions)
  assert.deepEqual(await lease.journal(),initial)
  evidence.checks.push({action:"Arrow keys focus a connected screen in the indicated direction",directions})
  evidence.checks.push({action:"Hover and click inspect exactly the incident routes",...await clickedRouteObservations(page,graph,node,options,edge)})
  assert.deepEqual(await lease.journal(),initial)
  await node(options).focus();await node(options).press("Space")
  await until(async()=>Number(await arrow.evaluate(el=>getComputedStyle(el).strokeWidth.replace("px","")))>2,"Options selection emphasizes the real incoming path")
  await graph.getByRole("region",{name:"Navigation details"}).getByText("Options",{exact:true}).waitFor()
  assert.deepEqual(await tabs.getByRole("tab").evaluateAll(nodes=>nodes.map(n=>n.dataset.screenId)),before)
  assert.equal(await tree(main+"/entry/1").getAttribute("aria-selected"),"true")
  const profile=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/menu-navigation-profile.json",import.meta.url),"utf8"))
  const handoffs=await observeBindingAndLoadDetails(graph,node,profile.features.MISSION_REPLAY)
  assert.deepEqual(await lease.journal(),initial)
  assert.deepEqual(await tabs.getByRole("tab").evaluateAll(nodes=>nodes.map(n=>n.dataset.screenId)),before)
  evidence.checks.push({action:"Inspect the binding-dependent Back and load result without navigation",...handoffs})
  await node(options).press("Space")
  evidence.step="Read the selected Options node and directed routes through Windows UI Automation"
  const probe=fileURLToPath(new URL("./navigation-accessibility.ps1",import.meta.url))
  const {stdout}=await promisify(execFile)("powershell.exe",["-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass",
    "-File",probe,String(await editor.processId())],{windowsHide:true,timeout:20000})
  const uia=JSON.parse(stdout.trim())
  assert.equal(uia.name,"Options");assert.equal(uia.control,"ControlType.Button")
  assert.equal(uia.keyboardFocusable,true);assert.equal(uia.toggle,"On")
  for(const name of ["Options","Main Menu","Pause Menu"])assert.ok(uia.buttons.includes(name),name)
  assert.ok(uia.buttons.some(name=>name.includes("MENUPAGE_OPTIONS to MENUPAGE_PAUSE_MENU") && name.includes("back")))
  evidence.checks.push({action:"Windows UI Automation node, selected state and contextual Back meaning",uia})
  await fs.writeFile(path.join(dir,"navigation-map.png"),await graph.screenshot())
  await node(options).press("Shift+F10")
  const context=page.getByRole("menuitem",{name:"Open Screen",exact:true})
  await context.waitFor();await context.press("Escape")
  await node(options).focus();await node(options).press("Escape")
  await launcher.or(more).and(page.locator(":focus")).waitFor()
  await until(async()=>await designRaster(page)===stock,"Return to the previous source Design raster")
  assert.deepEqual(await lease.journal(),initial)
  assert.deepEqual(await designState(),originalDesign,"Design viewport, inspector tab, document and Elements selection survive the map")
  if(openName){
    await launcher.press("Space");await node(options).waitFor()
    assert.equal(await node(options).getAttribute("aria-pressed"),"true")
    await launcher.click();await graph.waitFor({state:"detached"})
    await until(async()=>await designRaster(page)===stock,"Toolbar toggle restores the source raster")
    assert.deepEqual(await designState(),originalDesign);assert.deepEqual(await lease.journal(),initial)
  }
  const bounds=await editor.constrainWindow(1.25)
  await more.waitFor()
  assert.equal(await launcher.count(),0)
  evidence.checks.push({action:"Single compact toolbar command after native resize",bounds})
  await activateMap();await node(options).waitFor()
  await graph.getByRole("region",{name:"Navigation details"}).getByText("Options",{exact:true}).waitFor()
  await node(options).focus();await node(options).press("Enter")
  await tabs.locator('[data-screen-id="'+options+'"][aria-selected=true]').waitFor()
  assert.deepEqual(await lease.journal(),initial)
  assert.equal(await graph.count(),0)
  evidence.checks.push({action:"Inspect, dismiss, reopen and deliberately open one source document",screen:options})
  for(const [target,gesture] of [["MENUPAGE_NEW_GAME","double click"],[options,"context menu"]]){
    await activateMap();await node(target).waitFor()
    const point=await revealPointerTarget(page,graph,node(target))
    if(gesture==="double click")await page.mouse.dblclick(point.x,point.y)
    else{
      await page.mouse.click(point.x,point.y,{button:"right"})
      await page.getByRole("menuitem",{name:"Open Screen",exact:true}).click()
    }
    await tabs.locator('[data-screen-id="'+target+'"][aria-selected=true]').waitFor()
    assert.equal(await tabs.locator('[data-screen-id="'+target+'"]').count(),1)
    assert.equal(await tree(target).getAttribute("aria-selected"),"true")
    const name=compiled.screens.find(screen=>screen.id===target).name
    await page.locator('canvas.design-surface[aria-label="'+name+' Design canvas"]').waitFor()
    assert.equal(await graph.count(),0)
    assert.deepEqual(await lease.journal(),initial)
    evidence.checks.push({action:"Open the inspected node in its one source Design document",target,gesture})
  }
  evidence.step="Publish and recover an assigned Logo route through Actions, Undo, Redo and reconnect"
  const logo=main+"/image/vc_logo",assignedEdge=logo+"|MENUACTION_CHANGEMENU|"+options
  await tabs.locator('[data-screen-id="'+main+'"]').press("Enter")
  await tree(logo).click();await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const actions=page.getByRole("region",{name:"Selected actions"})
  await actions.getByRole("combobox",{name:"Action",exact:true}).click()
  await page.getByRole("option",{name:"Change Menu",exact:true}).click()
  await actions.getByRole("combobox",{name:"Target Screen",exact:true}).click()
  await page.getByRole("option",{name:"Options",exact:true}).click()
  const initialRevision=JSON.parse(initial).revision
  const revision=async expected=>until(async()=>{
    const saved=await lease.store();return saved.revision===expected && saved
  },"Journal reached "+expected)
  const assigned=await revision(initialRevision+1)
  assert.equal(assigned.overrides[logo]["behavior.target"],options)
  async function observeRoute(expected){
    const toolbar=page.locator(".design-toolbar"),menu=button(toolbar,"More")
    if(await menu.isVisible()){
      await menu.press("Enter");await page.getByRole("menuitemcheckbox",{name:"Navigation Map",exact:true}).press("Enter")
    }else await button(toolbar,"Open Navigation Map").press("Enter")
    const map=page.getByRole("region",{name:"Navigation Map"})
    await map.locator('.react-flow__edge[data-id="'+edge+'"] path').first().waitFor({state:"attached"})
    const route=map.locator('.react-flow__edge[data-id="'+assignedEdge+'"]')
    assert.equal(await route.count(),Number(expected))
    const focus=map.locator('.react-flow__node[data-id="'+main+'"]')
    if(expected){
      await route.focus();await route.press("Space")
      const details=map.getByRole("region",{name:"Navigation details"})
      await details.getByText("Vice City Logo",{exact:true}).waitFor()
      await details.getByText("Frontend.cpp · line 4900",{exact:true}).waitFor()
    }
    const before=await lease.journal()
    await focus.focus();await focus.press("Control+z");await focus.press("Delete");await focus.press("Escape")
    await map.waitFor({state:"detached"})
    assert.deepEqual(await lease.journal(),before)
  }
  await observeRoute(true)
  await button(page,"Undo").click()
  const undone=await revision(initialRevision+2)
  assert.equal(undone.overrides[logo]?.["behavior.target"],undefined)
  await observeRoute(false)
  await button(page,"Redo").click()
  const redone=await revision(initialRevision+3)
  assert.equal(redone.overrides[logo]["behavior.target"],options)
  await observeRoute(true)
  await editor.close();page=await editor.launch(path.join(dir,"map-profile"));await lease.connect(page)
  await page.getByRole("tablist",{name:"Open documents"}).locator('[data-screen-id="'+main+'"]').press("Enter")
  await observeRoute(true)
  assert.deepEqual(await lease.store(),redone)
  evidence.checks.push({action:"Authored Logo route, graph shortcut isolation, Undo, Redo and reconnect",assignedEdge,
    revisions:[assigned.revision,undone.revision,redone.revision]})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"navigation-map-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}

