import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,expectedNumber,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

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

async function drag({name,handle,dx,dy,command,fields,cancel=false,escapeAfter=false}){
  const pose=await startPose(name)
  const grip=handle?await handle().boundingBox():pose.original
  assert.ok(grip,"The intended gesture target is visible")
  const x=grip.x+grip.width/2,y=grip.y+grip.height/2
  assert.ok(await (handle?handle():canvas()).evaluate((node,p)=>node.contains(document.elementFromPoint(p.x,p.y)),{x,y}),
    "The intended gesture target receives the pointer")
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+dx,y+dy,{steps:6})
  await settleGesture({...pose,command,fields,cancel,expectEscape:escapeAfter,release:async()=>{
    if(cancel)await page.keyboard.press("Escape")
    await page.mouse.up()
    if(escapeAfter)await page.keyboard.press("Escape")
    // Real post-release pointer moves carry buttons=0 while the service saves.
    await page.mouse.move(x+dx+11,y+dy+8,{steps:4})
  }})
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

try{
  assert.equal(process.platform,"win32")
  page=await editor.launch(path.join(path.dirname(output),"gesture-settlement-profile"))
  await lease.connect(page)
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
  await row(logo).click()
  await outline().waitFor()
  const displayScale=await page.evaluate(()=>window.devicePixelRatio)
  const zoom=[75,50,25,12.5].find(percent=>percent*displayScale<=100)
  assert.ok(zoom,"Use a zoom with only the primary canvas visible")
  await chooseZoom(page,zoom)
  await until(async()=>await canvas().getAttribute("data-detail")===null,"Paint the primary canvas without a detail layer")
  evidence.viewport={displayScale,zoom}
  await nextFrames()
  const initial=await lease.store(),initialRaster=await designRaster(page)
  await drag({name:"Escape during a logo drag",dx:34,dy:31,cancel:true})
  await drag({name:"Keep a released logo move visible",dx:48,dy:44,command:"move",fields:["layout.x","layout.y"]})
  await drag({name:"Keep a released logo rotation visible",handle:()=>button(page,"Rotate selection"),dx:39,dy:14,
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
