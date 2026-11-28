import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {decodeFrame,retainFrame} from "./design-frame.mjs"
import {canvasInteraction,dragRotation,rotationGeometry} from "./rotation-gesture.mjs"
import {button,chooseZoom,designRaster,editorFailure,expectedNumber,privateAuthoringLease,root,stoppedEditor,until} from "./stopped-editor.mjs"

const output=path.resolve(process.argv[2])
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo"
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const outline=()=>page.locator('.design-selection[data-owner="'+logo+'"]')
const properties=()=>page.getByRole("region",{name:"Selected properties"})
const positionX=()=>properties().getByLabel("X",{exact:true})
const boxKeys=["x","y","width","height"]
const near=(a,b,tolerance)=>boxKeys.every(key=>Math.abs(a[key]-b[key])<=tolerance)

async function published(revision){
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(revision),"Paint revision "+revision)
}

async function captureBaseline(){
  await canvas().evaluate(node=>{
    const context=node.getContext("2d")
    window.gestureSettlementBaseline=context.getImageData(0,0,node.width,node.height)
  })
}

async function watchRelease(original,draft,key){
  await canvas().evaluate((node,{original,draft,owner,key})=>{
    const context=node.getContext("2d"),viewport=node.getBoundingClientRect()
    const scaleX=node.width/viewport.width,scaleY=node.height/viewport.height
    const left=Math.max(0,Math.floor((Math.min(original.x,draft.x)-viewport.x)*scaleX)-3)
    const top=Math.max(0,Math.floor((Math.min(original.y,draft.y)-viewport.y)*scaleY)-3)
    const right=Math.min(node.width,Math.ceil((Math.max(original.x+original.width,draft.x+draft.width)-viewport.x)*scaleX)+3)
    const bottom=Math.min(node.height,Math.ceil((Math.max(original.y+original.height,draft.y+draft.height)-viewport.y)*scaleY)+3)
    const width=right-left,height=bottom-top
    const baseline=window.gestureSettlementBaseline.data
    const preview=context.getImageData(left,top,width,height).data
    const changed=[]
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const at=(y*width+x)*4,from=((top+y)*node.width+left+x)*4
      if([0,1,2].some(channel=>Math.abs(preview[at+channel]-baseline[from+channel])>32))changed.push({at,from})
    }
    if(changed.length<30)throw Error("Expected visibly different artwork before release")
    const step=Math.max(1,Math.floor(changed.length/64))
    const markers=changed.filter((_,index)=>index%step===0)
    const frames=[],interruptions=[]
    let frameId,releaseAt
    const eventType=key?"keyup":"pointerup"
    const first=event=>{
      if(key?event.key!==key:event.button!==0)return
      node.removeEventListener(eventType,first,true)
      releaseAt=performance.now()
      frameId=requestAnimationFrame(sample)
    }
    const escape=event=>{
      if(event.key==="Escape" && releaseAt!==undefined)interruptions.push({
        event:"Escape",ms:performance.now()-releaseAt,revision:Number(node.dataset.designRevision),
      })
    }
    function sample(){
      const pixels=context.getImageData(left,top,width,height).data
      const selection=document.querySelector('.design-selection[data-owner="'+owner+'"]')
      const box=selection?.getBoundingClientRect()
      const matches=(marker,reference,index)=>[0,1,2].every(channel=>
        Math.abs(pixels[marker.at+channel]-reference[marker[index]+channel])<5)
      frames.push({
        ms:performance.now()-releaseAt,revision:Number(node.dataset.designRevision),
        box:box && {x:box.x,y:box.y,width:box.width,height:box.height},
        inspectorX:key?document.querySelector('[data-property-id="layout.x"] input')?.value:undefined,
        original:markers.filter(marker=>matches(marker,baseline,"from")).length,
        preview:markers.filter(marker=>matches(marker,preview,"at")).length,
      })
      frameId=requestAnimationFrame(sample)
    }
    node.addEventListener(eventType,first,true)
    node.addEventListener("keydown",escape,true)
    window.gestureSettlementStop=()=>{
      node.removeEventListener(eventType,first,true)
      node.removeEventListener("keydown",escape,true)
      cancelAnimationFrame(frameId)
      delete window.gestureSettlementBaseline
      return {frames,markerCount:markers.length,interruptions}
    }
  },{original,draft,owner:logo,key})
}

async function nextFrames(){
  await page.evaluate(()=>new Promise(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))))
}

async function expectCursor(mode,value){
  return until(async()=>{
    const cursor=await canvas().evaluate(node=>getComputedStyle(node).cursor)
    const matches=value instanceof RegExp?value.test(cursor):value===cursor
    return matches && await canvasInteraction(page)===mode && cursor
  },`Show the ${mode} cursor (${value})`)
}

async function traceTemporaryPan(){
  await canvas().evaluate(node=>{
    const viewport=node.closest(".viewport")
    const types=["pointerdown","gotpointercapture","pointermove","pointerup","lostpointercapture","pointercancel",
      "keydown","keyup","focus","blur"]
    const records=[]
    let latestPointer,frame=0
    function state(){
      return {mode:viewport.dataset.canvasInteraction,transform:node.style.transform,
        capture:latestPointer===undefined?null:node.hasPointerCapture(latestPointer),focused:document.activeElement===node}
    }
    function sample(label){
      const {x,y,width,height}=node.getBoundingClientRect()
      return {type:label,time:performance.now(),rect:{x,y,width,height},cursor:getComputedStyle(node).cursor,...state()}
    }
    function record(event){
      if(event instanceof PointerEvent)latestPointer=event.pointerId
      if(records.length<60)records.push({type:event.type,time:performance.now(),pointer:event.pointerId,
        button:event.button,buttons:event.buttons,x:event.clientX,y:event.clientY,code:event.code,
        target:event.target instanceof Element?(event.target.getAttribute("aria-label")??event.target.tagName):"window",...state()})
      if(!frame)frame=requestAnimationFrame(()=>{
        frame=0
        if(records.length<60)records.push(sample("frame"))
      })
    }
    records.push(sample("before Space"))
    for(const type of types)window.addEventListener(type,record,true)
    window.gestureSettlementStopPanTrace=()=>{
      for(const type of types)window.removeEventListener(type,record,true)
      cancelAnimationFrame(frame)
      delete window.gestureSettlementStopPanTrace
      return [...records,sample("after release")]
    }
  })
}

async function settleGesture({name,original,before,beforeRaster,beforeJournal,command,fields,release,
  cancel=false,key,expectedX,expectEscape=false}){
  const draft=await until(async()=>{
    const box=await outline().boundingBox()
    return box && !near(original,box,3) && await designRaster(page)!==beforeRaster &&
      (expectedX===undefined || await positionX().inputValue()===expectedX) && box
  },"Show the transformed artwork and outline while held")
  assert.deepEqual(await lease.journal(),beforeJournal,"Holding the gesture does not write the journal")
  const previewRaster=await designRaster(page)
  if(cancel){
    await release()
    await until(async()=>await designRaster(page)===beforeRaster,"Escape restores the original artwork")
    await nextFrames()
    assert.ok(near(await outline().boundingBox(),original,0.25),"Escape restores the original outline")
    assert.deepEqual(await lease.journal(),beforeJournal,"A cancelled gesture leaves the journal unchanged")
    evidence.checks.push({name,owner:logo,original,draft,beforeRaster,previewRaster,cancelled:true,revision:before.revision})
    return
  }
  await watchRelease(original,draft,key)
  let after
  try{
    await release()
    after=await until(async()=>{
      const saved=await lease.store()
      assert.ok(saved.revision<=before.revision+1,"Release writes at most one transaction")
      return saved.revision===before.revision+1 && saved
    },"Persist the released gesture")
    await published(after.revision)
    await nextFrames()
  }finally{
    const trace=await page.evaluate(()=>window.gestureSettlementStop())
    evidence.release={name,owner:logo,original,draft,beforeRaster,previewRaster,beforeRevision:before.revision,...trace}
  }
  const {frames,markerCount,interruptions}=evidence.release
  const waiting=frames.filter(frame=>frame.revision===before.revision)
  assert.ok(waiting.length>0,"Observe at least one Windows frame between pointer release and revision publication")
  assert.ok(frames.some(frame=>frame.revision===after.revision),"Observe the saved revision in Design")
  if(expectEscape)assert.ok(interruptions.some(event=>event.revision===before.revision),
    "Escape arrives while the completed gesture still awaits publication")
  for(const frame of frames){
    assert.ok(frame.box && near(frame.box,draft,1.25),"The released selection outline never returns to its starting geometry")
    assert.ok(frame.original<markerCount/2,"The released artwork never returns to its starting pose")
    assert.ok(frame.preview>markerCount/2,"The visible artwork stays at the released pose")
    if(expectedX!==undefined)assert.equal(frame.inspectorX,expectedX,
      "The Inspector retains the released nudge position throughout publication")
  }
  assert.equal(after.cursor,before.cursor+1)
  const event=after.history[after.cursor-1]
  assert.equal(event.command,command)
  assert.deepEqual(event.owners??[event.element],[logo],"Only the grabbed element is written")
  for(const field of fields)assert.notEqual(after.overrides[logo]?.[field],before.overrides[logo]?.[field],field)
  for(const [owner,values] of Object.entries(after.overrides)){
    if(owner!==logo)assert.deepEqual(values,before.overrides[owner])
  }
  evidence.checks.push({...evidence.release,pendingFrames:waiting.length,
    revision:after.revision,command,fields,expectedX,afterRaster:await designRaster(page)})
  delete evidence.release
}

async function startPose(name){
  evidence.step=name
  const before=await lease.store(),beforeRaster=await designRaster(page),beforeJournal=await lease.journal()
  const original=await outline().boundingBox()
  assert.ok(original,"The logo has a visible selection outline")
  await captureBaseline()
  return {name,before,beforeRaster,beforeJournal,original}
}

async function beginDrag(target,grip,dx,dy){
  assert.ok(grip,"The intended gesture target is visible")
  const x=grip.x+grip.width/2,y=grip.y+grip.height/2
  assert.ok(await target.evaluate((node,p)=>node.contains(document.elementFromPoint(p.x,p.y)),{x,y}),
    "The intended gesture target receives the pointer")
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+dx,y+dy,{steps:6})
  return {x,y}
}

async function drag({name,handle,dx,dy,command,fields,cancel=false,escapeAfter=false}){
  const pose=await startPose(name)
  const target=handle?handle():canvas()
  const {x,y}=command==="rotate-selection"?await dragRotation(page,dx,dy):
    await beginDrag(target,handle?await target.boundingBox():pose.original,dx,dy)
  if(command==="move")await expectCursor("move","move")
  await settleGesture({...pose,command,fields,cancel,expectEscape:escapeAfter,release:async()=>{
    if(cancel)await page.keyboard.press("Escape")
    await page.mouse.up()
    if(escapeAfter)await page.keyboard.press("Escape")
    // Real post-release pointer moves carry buttons=0 while the service saves.
    await page.mouse.move(x+dx+11,y+dy+8,{steps:4})
  }})
}

async function cursorOwnership(){
  evidence.step="Keep move, marquee and temporary pan cursors through cancellation"
  const before=await lease.journal()
  const {pivot,points}=await rotationGeometry(page)
  const corner=points.find(point=>point.available)
  assert.ok(corner,"The selected logo exposes a visible rotation corner")
  const rotate=async()=>expectCursor("rotate",/^url\(/)
  const move=async()=>expectCursor("move","move")

  await page.mouse.move(pivot.x,pivot.y)
  await move()
  await page.mouse.down()
  try{
    await page.mouse.move(corner.x,corner.y,{steps:4})
    await move()
    await page.keyboard.press("Escape")
    await rotate()
  }finally{await page.mouse.up()}

  const control=button(page,"View Options"),bounds=await control.boundingBox()
  assert.ok(bounds,"The View Options control is visible outside the canvas")
  const controlPoint={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}
  const controlCursor=()=>control.evaluate((node,{x,y})=>{
    const pointed=document.elementFromPoint(x,y)
    return node.contains(pointed) && !pointed.closest(".viewport") && getComputedStyle(pointed).cursor
  },controlPoint)
  const resting=await controlCursor()
  assert.ok(resting && resting!=="move","The View Options control has its idle cursor")
  await page.mouse.move(pivot.x,pivot.y)
  await move()
  await page.mouse.down()
  try{
    await page.mouse.move(controlPoint.x,controlPoint.y,{steps:4})
    await move()
    await until(async()=>await controlCursor()==="move","Retain the move cursor over View Options while held")
    await page.keyboard.press("Escape")
    await until(async()=>await controlCursor()===resting && !await canvasInteraction(page),
      "Restore the View Options cursor immediately after Escape")
  }finally{await page.mouse.up()}
  assert.deepEqual(await lease.journal(),before,"Cancelling the cross-canvas drag leaves the journal unchanged")
  evidence.checks.push({name:"An active move owns the cursor over View Options until Escape",held:"move",restored:resting})

  await page.mouse.move(pivot.x,pivot.y)
  await move()
  await page.keyboard.down("Shift")
  try{
    await expectCursor("marquee","crosshair")
    await page.mouse.down()
    try{
      await page.mouse.move(corner.x,corner.y,{steps:4})
      await page.locator(".design-marquee").waitFor()
      await page.keyboard.up("Shift")
      await expectCursor("marquee","crosshair")
      await page.keyboard.press("Escape")
      await page.locator(".design-marquee").waitFor({state:"detached"})
      await rotate()
    }finally{await page.mouse.up()}
  }finally{await page.keyboard.up("Shift")}

  const initial=await canvas().boundingBox()
  await traceTemporaryPan()
  try{
    await page.keyboard.down("Space")
    await expectCursor("pan","grab")
    await page.mouse.down()
    try{
      await page.mouse.move(pivot.x,pivot.y,{steps:4})
      await until(async()=>!near(initial,await canvas().boundingBox(),3),"Observe the temporarily panned canvas")
      await page.keyboard.up("Space")
      await expectCursor("pan","grabbing")
      await page.keyboard.press("Escape")
      await until(async()=>near(initial,await canvas().boundingBox(),0.25),"Restore the canvas after cancelling pan")
      await move()
    }finally{await page.mouse.up()}
  }finally{
    await page.keyboard.up("Space")
    evidence.temporaryPanTrace=await page.evaluate(()=>window.gestureSettlementStopPanTrace()).catch(error=>({error:String(error)}))
  }

  await page.mouse.move(corner.x,corner.y)
  await rotate()
  await page.keyboard.down("Space")
  try{
    await expectCursor("pan","grab")
    await page.mouse.down()
    try{await expectCursor("pan","grabbing")}
    finally{await page.mouse.up()}
    await expectCursor("pan","grab")
  }finally{await page.keyboard.up("Space")}
  await rotate()
  assert.deepEqual(await lease.journal(),before,"Cancelled gestures and a stationary pan leave the journal unchanged")
  evidence.checks.push({name:"Pointer gestures recover without waiting for a mouse move",
    move:["move","move","rotate"],marquee:["crosshair","crosshair","rotate"],
    pan:["grab","grabbing","move","grab","grabbing","grab","rotate"]})
}

async function nudge(){
  const name="Keep the released Shift+Right nudge visible in the Inspector"
  await properties().getByLabel("Search Properties").fill("Location")
  await positionX().waitFor()
  const pose=await startPose(name)
  const originalX=pose.before.overrides[logo]?.["layout.x"]??pose.before.originals[logo]["layout.x"]
  const expectedX=expectedNumber(originalX+10)
  assert.equal(await positionX().inputValue(),expectedNumber(originalX))
  await canvas().focus()
  await page.keyboard.down("Shift")
  try{
    await page.keyboard.down("ArrowRight")
    await settleGesture({...pose,command:"move",fields:["layout.x"],key:"ArrowRight",expectedX,
      release:()=>page.keyboard.up("ArrowRight")})
  }finally{
    await page.keyboard.up("Shift")
  }
  assert.equal((await lease.store()).overrides[logo]["layout.x"],originalX+10)
}

async function prepareCanvas(){
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
  await row(logo).click()
  await outline().waitFor()
  const displayScale=await page.evaluate(()=>window.devicePixelRatio)
  const zoom=[75,50,25,12.5].find(percent=>percent*displayScale<=100)
  assert.ok(zoom,"Use a zoom with only the primary canvas visible")
  await chooseZoom(page,zoom)
  await until(async()=>await canvas().getAttribute("data-detail")===null,"Paint the primary canvas without a detail layer")
  await nextFrames()
  return {displayScale,zoom}
}

async function controlledLogoEdits(name,phases){
  const directory=await fs.mkdtemp(path.join(path.dirname(output),name+"-"))
  const entry=path.join(directory,"index.cjs")
  const mainEntry=path.join(root,"src/studio/main/index.cjs")
  const stages=Object.entries(phases).map(([id,{phase,command="move"}])=>({id,phase,command,
    owner:command==="move"?logo:undefined,armed:path.join(directory,id+"-armed"),
    observed:path.join(directory,id+"-observed.json"),release:path.join(directory,id+"-release")}))
  // Run the actual handler. Observe one revision-matched call per stage and
  // optionally hold its entry or its result while the next native input lands.
  const bootstrap=`
const {ipcMain}=require("electron")
const {existsSync,readFileSync,writeFileSync,renameSync}=require("node:fs")
const {setTimeout:delay}=require("node:timers/promises")
const originalHandle=ipcMain.handle
const stages=${JSON.stringify(stages)}
const observed=new Set()
function report(stage,record){
  writeFileSync(stage.observed+".tmp",JSON.stringify(record))
  renameSync(stage.observed+".tmp",stage.observed)
}
async function waitForRelease(stage){
  const deadline=Date.now()+30000
  while(!existsSync(stage.release)){
    if(Date.now()>deadline)throw Error("The controlled edit gate was not released: "+stage.id)
    await delay(20)
  }
}
ipcMain.handle=function(channel,listener){
  if(channel!=="studio:edit")return originalHandle.call(this,channel,listener)
  ipcMain.handle=originalHandle
  return originalHandle.call(this,channel,async(event,request,...args)=>{
    const revision=request?.expectedRevision??request?.revision
    const stage=stages.find(stage=>!observed.has(stage.id) && request?.command===stage.command &&
      request?.element===stage.owner && existsSync(stage.armed) && Number(readFileSync(stage.armed,"utf8"))===revision)
    if(!stage)return listener(event,request,...args)
    observed.add(stage.id)
    const record={command:request.command,owner:request.element,position:request.position,expectedRevision:revision}
    if(stage.phase==="before"){
      report(stage,record)
      await waitForRelease(stage)
    }
    const result=await listener(event,request,...args)
    if(stage.phase!=="before")report(stage,{...record,resultRevision:result.revision,canRedo:result.canRedo})
    if(stage.phase==="after")await waitForRelease(stage)
    return result
  })
}
require(${JSON.stringify(mainEntry)})
`
  await Promise.all([
    fs.writeFile(path.join(directory,"package.json"),JSON.stringify({name:"vice-city-studio",main:"index.cjs"})),
    fs.writeFile(entry,bootstrap),
  ])
  const gates=Object.fromEntries(stages.map(stage=>[stage.id,{
    arm:revision=>fs.writeFile(stage.armed,String(revision),{flag:"wx"}),
    release:()=>fs.writeFile(stage.release,""),
    receipt:()=>until(async()=>{
      try{return JSON.parse(await fs.readFile(stage.observed,"utf8"))}
      catch(error){if(error.code!=="ENOENT")throw error}
    },"Observe the real edit for "+stage.id),
  }]))
  return {directory,gates,releaseAll:()=>Promise.all(Object.values(gates).map(gate=>gate.release()))}
}

async function observeMainMenuPaint(){
  await page.evaluate(()=>{
    const prototype=CanvasRenderingContext2D.prototype
    const canvases=new WeakMap(),sources=new WeakMap()
    let canvasCount=0,sourceCount=0
    const pointTransform=context=>{
      const {a,b,c,d,e,f}=context.getTransform()
      return [a,b,c,d,e,f]
    }
    for(const method of ["clearRect","transform","rect","clip","resetTransform","drawImage"]){
      const paint=prototype[method]
      prototype[method]=function(...args){
        const node=this.canvas
        if(node.matches('canvas.design-surface[aria-label="Main Menu Design canvas"]')){
          let trace=canvases.get(node)
          if(!trace){
            trace={canvas:++canvasCount,attributes:this.getContextAttributes(),frameCount:0,frames:[]}
            canvases.set(node,trace)
          }
          if(method==="clearRect" && args[0]===0 && args[1]===0 && args[2]===node.width && args[3]===node.height){
            trace.frames.push({number:++trace.frameCount,calls:[],omitted:0})
            if(trace.frames.length>2)trace.frames.shift()
          }
          const frame=trace.frames.at(-1)
          if(frame){
            const matrix=pointTransform(this)
            const transformed=Math.abs(matrix[1])+Math.abs(matrix[2])>1e-8
            // The linked artwork uses a full source draw or a mapped scratch image.
            // Leave the untransformed cropped glyph draws out of the bounded trace.
            const croppedDraw=method==="drawImage" && args.length===9 && !transformed
            if(!croppedDraw && (method!=="rect" && method!=="clip" || transformed)){
              let details={method,matrix,args}
              if(method==="drawImage"){
                const [image,...destination]=args
                if(!sources.has(image))sources.set(image,++sourceCount)
                details={method,matrix,args:destination,source:{id:sources.get(image),kind:image.constructor.name,
                  width:image.width,height:image.height},alpha:this.globalAlpha,operation:this.globalCompositeOperation,
                  smoothing:this.imageSmoothingEnabled,quality:this.imageSmoothingQuality}
              }else if(method==="clip")details.args=args.map(item=>typeof item==="string"?item:"Path2D")
              if(frame.calls.length<96)frame.calls.push(details)
              else frame.omitted++
            }
          }
        }
        return paint.apply(this,args)
      }
    }
    window.readMainMenuPaint=node=>canvases.get(node)
  })
}

async function scopedFrame(name){
  const captured=await canvas().evaluate(node=>{
    // Reading the displayed canvas directly can change how Chromium renders it.
    const snapshot=document.createElement("canvas")
    snapshot.width=node.width
    snapshot.height=node.height
    snapshot.getContext("2d",{willReadFrequently:true}).drawImage(node,0,0)
    return {png:snapshot.toDataURL("image/png"),width:node.width,height:node.height,metadata:{...node.dataset},
      scope:document.querySelector('button[aria-label="Editing Scope"]')?.textContent.trim(),
      owner:document.querySelector('[data-instance-id][aria-selected="true"]')?.dataset.instanceId,
      inspectorX:document.querySelector('[data-property-id="layout.x"] input')?.value,
      paint:window.readMainMenuPaint?.(node)}
  })
  const frame=decodeFrame(captured)
  await retainFrame(output,evidence,`scope-${name}.png`,frame,{label:name,capture:"Detached canvas copy"})
  return frame
}

async function switchNavigationMap(open){
  const toolbar=page.locator(".design-toolbar")
  const more=button(toolbar,"More")
  if(await more.isVisible()){
    await more.press("Enter")
    await page.getByRole("menuitemcheckbox",{name:"Navigation Map",exact:true}).press("Enter")
  }else await button(toolbar,(open?"Open":"Close")+" Navigation Map").press("Enter")
  await page.getByRole("region",{name:"Navigation Map",exact:true}).waitFor({state:open?"visible":"detached"})
}

async function pendingScopeChange(){
  evidence.step="Switch to Shared Design while the local Logo move awaits its result"
  const linked=privateAuthoringLease(output,"shared-image-layout")
  const {directory,gates:{move:gate}}=await controlledLogoEdits("scope-publication",{move:{phase:"after"}})
  const profile=path.join(path.dirname(output),"gesture-scope-profile")
  try{
    page=await editor.launch(profile,directory)
    await observeMainMenuPaint()
    await linked.connect(page)
    const viewport=await prepareCanvas()
    const before=await linked.store(),beforeJournal=await linked.journal()
    await published(before.revision)
    const design=before.overrides[logo]["core.shared"]
    const peer=Object.keys(before.overrides).find(owner=>owner!==logo && before.overrides[owner]["core.shared"]===design)
    assert.ok(design && peer && before.overrides[peer]["image.source"],"A second visible Image inherits the Logo design")
    assert.ok(["layout.x","layout.y"].every(field=>!Object.hasOwn(before.overrides[peer],field)),
      "The peer can inherit both Location fields")
    const original=await scopedFrame("before")
    assert.equal(original.scope,"This Screen")
    assert.equal(original.owner,logo)
    const originalBox=await outline().boundingBox()
    await beginDrag(canvas(),originalBox,48,44)
    await until(async()=>{
      const box=await outline().boundingBox()
      return box && !near(box,originalBox,3) && await canvas().getAttribute("data-logo-x")!==original.metadata.logoX
    },"Preview the local Logo move with its pointer held")
    await nextFrames()
    const draft=await scopedFrame("held")
    assert.equal(draft.scope,"This Screen")
    assert.equal(draft.metadata.designRevision,String(before.revision))
    assert.deepEqual(await linked.journal(),beforeJournal)
    await gate.arm(before.revision)
    await page.mouse.up()
    const write=await gate.receipt(),saved=await linked.store()
    evidence.pendingScope={gate:"Real edit result held after journal publication",viewport,owner:logo,peer,design,write}
    assert.equal(saved.revision,before.revision+1)
    assert.equal(saved.cursor,before.cursor+1)
    assert.equal(write.command,"move")
    assert.equal(write.owner,logo)
    assert.equal(write.expectedRevision,before.revision)
    assert.equal(write.resultRevision,saved.revision)
    assert.equal(saved.history[saved.cursor-1].command,"move")
    assert.equal(saved.history[saved.cursor-1].element,logo)
    assert.deepEqual(saved.sharedDesigns,before.sharedDesigns)
    const expectedOverrides={...before.overrides,[logo]:{...before.overrides[logo],
      "layout.x":write.position.x,"layout.y":write.position.y}}
    assert.deepEqual(saved.overrides,expectedOverrides)
    const released=await scopedFrame("released")
    assert.equal(released.scope,"This Screen")
    assert.equal(released.metadata.designRevision,String(before.revision))
    await button(page,"Edit Shared").press("Enter")
    await until(async()=>await button(page,"Editing Scope").textContent()==="Shared Design","Enter the linked Shared Design")
    await nextFrames()
    const switched=await scopedFrame("switched-before-ack")
    assert.equal(switched.scope,"Shared Design")
    assert.equal(switched.owner,logo)
    assert.equal(switched.metadata.designRevision,String(before.revision),"Capture the new scope before the authored revision is painted")
    assert.deepEqual(await linked.store(),saved,"The scope change leaves the one saved local write intact")
    await gate.release()
    await published(saved.revision)
    await nextFrames()
    const accepted=await scopedFrame("published")
    assert.equal(accepted.scope,"Shared Design")
    await button(page,"Editing Scope").press("Enter")
    await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).press("Enter")
    await until(async()=>await button(page,"Editing Scope").textContent()==="This Screen","Return to local editing")
    await button(page,"Undo").click()
    await published(saved.revision+1)
    await nextFrames()
    const restored=await scopedFrame("restored")
    const undone=await linked.store()
    assert.equal(undone.cursor,before.cursor)
    assert.deepEqual(undone.sharedDesigns,before.sharedDesigns)
    assert.deepEqual(undone.overrides,before.overrides)
    const undoJournal=await linked.journal()
    await switchNavigationMap(true)
    await canvas().waitFor({state:"detached"})
    await switchNavigationMap(false)
    await published(undone.revision)
    await nextFrames()
    const remounted=await scopedFrame("remounted")
    assert.notEqual(remounted.paint.canvas,restored.paint.canvas,"Navigation Map remounts Design in the same renderer")
    assert.equal(remounted.owner,logo)
    assert.deepEqual(await linked.journal(),undoJournal)
    const otherZoom=[75,50,25,12.5].find(value=>value<viewport.zoom)??25
    await chooseZoom(page,otherZoom)
    await chooseZoom(page,viewport.zoom)
    await nextFrames()
    const repainted=await scopedFrame("repainted")
    assert.equal(repainted.paint.canvas,remounted.paint.canvas)
    assert.ok(repainted.paint.frameCount>remounted.paint.frameCount,"A no-write view change repaints the same canvas")
    assert.deepEqual(await linked.journal(),undoJournal)
    await editor.close()
    page=await editor.launch(profile,directory)
    await observeMainMenuPaint()
    await linked.connect(page)
    assert.deepEqual(await prepareCanvas(),viewport)
    await published(undone.revision)
    const reopened=await scopedFrame("reopened")
    assert.deepEqual(await linked.store(),undone)
    assert.notEqual(draft.sha256,original.sha256,"The held Logo move changes the scene")
    assert.equal(released.sha256,draft.sha256,"The local release retains its displayed pose")
    assert.equal(accepted.sha256,draft.sha256,"The accepted local move reproduces the preview")
    assert.equal(switched.sha256,accepted.sha256,"The pending local move keeps the Logo pose and never changes its linked peer")
    assert.equal(restored.sha256,original.sha256,"Undo exactly restores the linked scene")
    assert.equal(reopened.sha256,restored.sha256,"Reconnect preserves the restored scene")
    evidence.checks.push({name:evidence.step,...evidence.pendingScope,beforeRevision:before.revision,
      afterRevision:saved.revision,restoredRevision:undone.revision})
    delete evidence.pendingScope
  }finally{
    try{await gate.release()}
    finally{try{await editor.close()}finally{await linked.close()}}
  }
}

async function withQueuedNudgeFixture(name,phases,exercise){
  const fixture=privateAuthoringLease(output,"main-menu-placement")
  const controlled=await controlledLogoEdits(name,phases)
  try{
    page=await editor.launch(path.join(path.dirname(output),name+"-profile"),controlled.directory)
    await fixture.connect(page)
    await prepareCanvas()
    await properties().getByLabel("Search Properties").fill("Location")
    await positionX().waitFor()
    await canvas().focus()
    await exercise(fixture,controlled.gates)
  }finally{
    try{await controlled.releaseAll()}
    finally{try{await editor.close()}finally{await fixture.close()}}
  }
}

function logoPosition(record){
  const fields={...record.originals[logo],...record.overrides[logo]}
  return {x:fields["layout.x"],y:fields["layout.y"]}
}

function assertNudgeWrite(before,after,x,revision=before.revision+1){
  assert.equal(after.revision,revision)
  assert.equal(after.cursor,before.cursor+1)
  assert.equal(after.history.length,after.cursor)
  assert.deepEqual(after.history.slice(0,before.cursor),before.history.slice(0,before.cursor))
  const event=after.history[after.cursor-1]
  assert.equal(event.command,"move")
  assert.equal(event.element,logo)
  assert.deepEqual(after.overrides,{...before.overrides,[logo]:{...before.overrides[logo],"layout.x":x}})
  for(const field of ["originals","hierarchy","sharedDesigns","editor","project"])
    assert.deepEqual(after[field],before[field],"Keep the unrelated "+field+" values")
}

async function savedNudge(fixture,revision){
  return until(async()=>{
    const record=await fixture.store()
    assert.ok(record.revision<=revision,"The nudge writes exactly one revision")
    return record.revision===revision && record
  },"Save the nudge at revision "+revision)
}

async function pressNudge(key){
  assert.ok(await canvas().evaluate(node=>node===document.activeElement),"The Design canvas owns the arrow input")
  await page.keyboard.press(key)
}

async function visibleNudge(x){
  await until(async()=>await positionX().inputValue()===expectedNumber(x) &&
    Number(await canvas().getAttribute("data-logo-x"))===x,"Paint and inspect Logo X "+x)
}

async function nudgeAcrossUndo(){
  const name="Rebase a queued Logo nudge across Undo"
  evidence.step=name
  const observation=evidence.queuedNudges.undo={name}
  await withQueuedNudgeFixture("nudge-undo",{first:{phase:"after"},undo:{phase:"observe",command:"undo"},second:{phase:"after"}},
    async(fixture,{first,undo,second})=>{
      const stock=await fixture.store()
      // Seed real history so the normal Undo shortcut is eligible before the first acknowledgment.
      await pressNudge("ArrowRight")
      const baseline=await savedNudge(fixture,stock.revision+1)
      const {x,y}=logoPosition(baseline),revision=baseline.revision
      assertNudgeWrite(stock,baseline,logoPosition(stock).x+1)
      await published(revision)
      await visibleNudge(x)
      await Promise.all([first.arm(revision),undo.arm(revision+1),second.arm(revision+2)])
      await pressNudge("Shift+ArrowRight")
      observation.first=await first.receipt()
      const firstSaved=await fixture.store()
      assertNudgeWrite(baseline,firstSaved,x+10)
      assert.deepEqual(observation.first.position,{x:x+10,y})
      assert.equal(observation.first.resultRevision,revision+1)
      await visibleNudge(x+10)
      assert.equal(await canvas().getAttribute("data-design-revision"),String(revision))
      assert.equal(await button(page,"Undo").isEnabled(),true)
      await page.keyboard.press("Control+z")
      await pressNudge("Shift+ArrowLeft")
      await first.release()
      observation.undo=await undo.receipt()
      observation.second=await second.receipt()
      const final=await fixture.store(),rebased=x-10
      assert.equal(observation.undo.resultRevision,revision+2)
      assert.equal(observation.undo.canRedo,true,"Undo opens the redo branch before the next nudge")
      assert.deepEqual(observation.second.position,{x:rebased,y})
      assert.equal(observation.second.resultRevision,revision+3)
      assert.equal(observation.second.canRedo,false,"The new nudge replaces the undone branch once")
      assertNudgeWrite(baseline,final,rebased,revision+3)
      await published(revision+2)
      await nextFrames()
      const pending=await scopedFrame("nudge-after-undo-before-ack")
      observation.expectedPending={x:rebased,y,revision:revision+2}
      await second.release()
      await published(revision+3)
      await visibleNudge(rebased)
      await nextFrames()
      const accepted=await scopedFrame("nudge-after-undo-published")
      assert.deepEqual(await fixture.store(),final)
      assert.equal(pending.metadata.designRevision,String(revision+2))
      assert.equal(Number(pending.metadata.logoY),y)
      assert.equal(Number(pending.metadata.logoX),rebased,"Pending Design uses the X restored by Undo")
      assert.equal(pending.inspectorX,expectedNumber(rebased),"Pending Inspector uses the X restored by Undo")
      assert.equal(pending.sha256,accepted.sha256,"Rebased pending artwork matches the published nudge")
      evidence.checks.push(observation)
    })
}

async function nudgeAcrossRejectedWrite(){
  const name="Discard queued Logo nudges when the first save fails"
  evidence.step=name
  const observation=evidence.queuedNudges.rejected={name}
  await withQueuedNudgeFixture("nudge-rejected",{first:{phase:"before"}},async(fixture,{first})=>{
    const baseline=await fixture.store(),bytes=await fixture.journal()
    const {x,y}=logoPosition(baseline),revision=baseline.revision
    const journalPath=path.join(fixture.folder(),".vice-city-studio","installation.json")
    const pendingPath=path.join(path.dirname(journalPath),"pending-edit.json")
    const mode=(await fs.stat(journalPath)).mode
    const status=()=>page.locator('.global-toolbar [role="status"]')
    await published(revision)
    await visibleNudge(x)
    const before=await scopedFrame("nudge-before-rejected-save")
    await first.arm(revision)
    await fs.chmod(journalPath,0o444)
    let rejected,rollbackFailure
    try{
      await pressNudge("Shift+ArrowRight")
      observation.first=await first.receipt()
      assert.deepEqual(observation.first.position,{x:x+10,y})
      await visibleNudge(x+10)
      await pressNudge("ArrowRight")
      await visibleNudge(x+11)
      const queued=await scopedFrame("nudge-queued-before-rejection")
      assert.equal(queued.metadata.designRevision,String(revision))
      assert.notEqual(queued.sha256,before.sha256)
      assert.deepEqual(await fixture.journal(),bytes)
      await first.release()
      await until(async()=>await status().textContent()==="Save Failed","Report the genuine journal failure")
      const prepared=JSON.parse(await fs.readFile(pendingPath,"utf8"))
      observation.prepared={command:prepared.command,revision:prepared.revision,position:logoPosition(prepared.state)}
      assert.equal(prepared.command,"move")
      assert.equal(prepared.revision,revision)
      assertNudgeWrite(baseline,prepared.state,x+10)
      assert.deepEqual(await fixture.journal(),bytes)
      try{
        await visibleNudge(x)
        await nextFrames()
      }catch(error){rollbackFailure=error}
      rejected=await scopedFrame("nudge-after-rejected-save")
    }finally{
      await fs.chmod(journalPath,mode)
    }
    await button(page,"Discard failed edit").click()
    await until(async()=>await status().textContent()==="All Changes Saved","Discard the prepared first nudge")
    await assert.rejects(fs.stat(pendingPath),{code:"ENOENT"})
    assert.deepEqual(await fixture.journal(),bytes)
    await canvas().focus()
    await pressNudge("ArrowLeft")
    const fresh=await savedNudge(fixture,revision+1)
    assertNudgeWrite(baseline,fresh,x-1)
    await published(fresh.revision)
    await visibleNudge(x-1)
    await scopedFrame("nudge-fresh-after-discard")
    observation.fresh={revision:fresh.revision,position:logoPosition(fresh)}
    if(rollbackFailure)throw rollbackFailure
    assert.equal(rejected.metadata.designRevision,String(revision))
    assert.equal(rejected.sha256,before.sha256,"The failed save restores the last accepted artwork")
    evidence.checks.push(observation)
  })
}

try{
  assert.equal(process.platform,"win32")
  page=await editor.launch(path.join(path.dirname(output),"gesture-settlement-profile"))
  await lease.connect(page)
  evidence.viewport=await prepareCanvas()
  const initial=await lease.store(),initialRaster=await designRaster(page)
  await cursorOwnership()
  await drag({name:"Escape during a logo drag",dx:34,dy:31,cancel:true})
  await drag({name:"Keep a released logo move visible",dx:48,dy:44,command:"move",fields:["layout.x","layout.y"]})
  await drag({name:"Keep a released logo rotation visible",dx:39,dy:14,
    command:"rotate-selection",fields:["transform.rotation"],escapeAfter:true})
  await drag({name:"Keep a released logo resize visible",handle:()=>outline().locator('[data-resize-handle="1,1"]'),
    dx:31,dy:29,command:"resize",fields:["layout.width","layout.height"]})
  await nudge()
  for(let count=1;count<=4;count++){
    await button(page,"Undo").click()
    await published(initial.revision+4+count)
  }
  assert.deepEqual((await lease.store()).overrides,initial.overrides)
  assert.equal(await designRaster(page),initialRaster,"Undo all four releases restores exact Design pixels")
  evidence.checks.push({name:"Undo all four gestures restores the stock raster",owner:logo,
    revision:initial.revision+8,raster:initialRaster})
  await editor.close()
  await pendingScopeChange()
  evidence.queuedNudges={}
  const nudgeFailures=[]
  for(const journey of [nudgeAcrossUndo,nudgeAcrossRejectedWrite]){
    try{await journey()}
    catch(error){nudgeFailures.push(String(error.stack??error).split("Browser logs:")[0])}
  }
  if(nudgeFailures.length)throw Error(nudgeFailures.join("\n"))
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error).split("Browser logs:")[0]
  evidence.inspectorFailure=await editorFailure(page).catch(failure=>({error:String(failure)}))
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}
  catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
