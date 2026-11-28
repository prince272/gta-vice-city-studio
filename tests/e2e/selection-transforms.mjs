import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import {fileURLToPath} from "node:url"
import {promisify} from "node:util"
import {button, chooseZoom, designRaster, editorFailure, elementOption, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"
import {canvasInteraction, dragRotation, expectRotationHover, rotationCorner, rotationEndpoint, rotationGeometry, rotationSample} from "./rotation-gesture.mjs"

const output = path.resolve(process.argv[2])
const evidence = {checks: [], outcome: "Failed"}
const editor = stoppedEditor(evidence)
const lease = privateAuthoringLease(output, "selection-nudge")
const main = "MENUPAGE_START_MENU", logo = main + "/image/vc_logo", start = main + "/entry/0"
let page
const row = id => page.locator('[data-instance-id="' + id + '"]')
const outlines = () => page.locator(".design-selection:visible")
const handles = () => page.locator(".design-resize-handle:visible")
async function expand(id) {
  if (await row(id).getAttribute("aria-expanded") === "false") await row(id).locator(".disclosure").click()
}
async function single(id) {
  await row(id).click()
  const outline = outlines().and(page.locator('[data-owner="' + id + '"]'))
  await outline.waitFor()
  return outline.boundingBox()
}
async function gripCenter(direction) {
  const box=await resizeGrip(direction).boundingBox()
  assert.ok(box,"The selected image exposes its "+direction+" resize grip")
  return {x:box.x+box.width/2,y:box.y+box.height/2}
}
function resizeGrip(direction){
  return handles().and(page.locator('[data-resize-handle="'+direction+'"]'))
}
async function selectedImageCenter() {
  const [first,opposite]=await Promise.all([gripCenter("-1,-1"),gripCenter("1,1")])
  return {x:(first.x+opposite.x)/2,y:(first.y+opposite.y)/2}
}
function matches(a, b) {
  return a && b && ["x", "y", "width", "height"].every(key => Math.abs(a[key] - b[key]) < 0.25)
}
function check(name, passed, actual, expected) {
  evidence.checks.push({name, passed: Boolean(passed), actual, expected})
}
const resizeDirections=["ew-resize","nwse-resize","ns-resize","nesw-resize"]
const rotationImage=/^url\("([^"]+)"\) 12 12, default$/

async function cursorAt(page,point){
  return page.evaluate(({x,y})=>{
    const node=document.elementFromPoint(x,y)
    return node && getComputedStyle(node).cursor
  },point)
}

async function hoverCursor(page,point,expected){
  await page.mouse.move(point.x,point.y)
  return until(async()=>{
    const actual=await cursorAt(page,point)
    return (expected instanceof RegExp?expected.test(actual):actual===expected) && actual
  },`Show ${expected} at ${point.x}, ${point.y}`)
}

async function cornerCursors(page,layout){
  const corners=[]
  for(const [index,point] of layout.points.entries()){
    const vectors=[layout.points[(index+1)%4],layout.points[(index+3)%4]].map(({corner})=>{
      const x=point.corner.x-corner.x,y=point.corner.y-corner.y,span=Math.hypot(x,y)
      return {x:x/span,y:y/span}
    })
    const [first,second]=vectors
    const sectors=Math.atan2(first.y+second.y,first.x+second.x)*180/Math.PI/45
    const artwork=await hoverCursor(page,point,rotationImage)
    const svg=decodeURIComponent(rotationImage.exec(artwork)[1].split(",")[1])
    const facing=Number(/rotate\(([-\d.]+) 12 12\)/.exec(svg)?.[1])-90
    assert.equal((facing+360)%360,((Math.round(sectors)*45)+360)%360,
      "Rotation artwork follows the transformed exterior direction")
    corners.push(artwork)
  }
  assert.equal(new Set(corners).size,4,"Each visible rotation corner has distinct artwork")
  return corners
}

async function gripCursors(page,layout){
  const [origin,right,,bottom]=layout.points.map(point=>point.corner)
  const unit=point=>{
    const x=point.x-origin.x,y=point.y-origin.y,length=Math.hypot(x,y)
    return {x:x/length,y:y/length}
  }
  const horizontal=unit(right),vertical=unit(bottom)
  const grips=[]
  for(const hy of [-1,0,1]){
    for(const hx of [-1,0,1]){
      if(!hx && !hy)continue
      const handle=`${hx},${hy}`
      const x=hx*horizontal.x+hy*vertical.x,y=hx*horizontal.y+hy*vertical.y
      const cursor=resizeDirections[(Math.round(Math.atan2(y,x)*4/Math.PI)+8)%4]
      await resizeGrip(handle).hover()
      const point=await gripCenter(handle)
      let observed
      try{
        await until(async()=>{
          observed=await resizeGrip(handle).evaluate((node,{x,y})=>({
            hit:node===document.elementFromPoint(x,y),cursor:getComputedStyle(node).cursor,
            mode:node.closest(".viewport")?.dataset.canvasInteraction,
          }),point)
          return observed.hit && observed.cursor===cursor && observed.mode==="resize"
        },`Show ${cursor} on ${handle} with resize priority`)
      }catch(error){
        evidence.resizeCursorMismatch={handle,point,expected:cursor,observed}
        throw error
      }
      grips.push({handle,point,cursor})
    }
  }
  return grips
}

async function captureVisibleCursors(page,layout,grips){
  const points=layout.points.map(({x,y},index)=>[`rotate-${index+1}`,x,y])
  for(const cursor of resizeDirections){
    const {point:{x,y}}=grips.find(grip=>grip.cursor===cursor)
    points.push([cursor,x,y])
  }
  const width=await page.evaluate(()=>innerWidth)
  const helper=fileURLToPath(new URL("./native_cursor.py",import.meta.url))
  const {stdout}=await promisify(execFile)("python",[helper,String(await editor.processId()),String(width),
    path.dirname(output),JSON.stringify(points)],{timeout:15000,windowsHide:true})
  const report=JSON.parse(stdout)
  evidence.nativeCursor=report
  if(report.status==="PASS"){
    const samples=Object.values(report.samples)
    const rotation=samples.slice(0,4)
    assert.equal(samples.length,points.length)
    assert.equal(new Set(rotation.map(sample=>sample.sha256)).size,4,"Windows paints four different rotation cursors")
    assert.equal(new Set(samples.slice(4).map(sample=>sample.sha256)).size,4,"Windows paints four different resize directions")
    for(const {hotspot,width,height} of rotation){
      assert.equal(hotspot[0],hotspot[1],"The rotation hotspot remains centered on both axes")
      assert.ok(hotspot[0]>0 && hotspot[0]<Math.min(width,height),"The hotspot falls inside the visible Windows cursor")
    }
    check("Windows cursor bitmaps and hotspots are observed on the actual pointer",true,report,"four rotation and four resize bitmaps")
  }
}

async function verifyTransformedCursors(page,lease){
  const surface=page.locator("canvas.design-surface")
  const panel=page.getByRole("region",{name:"Selected properties"})
  const search=panel.getByLabel("Search Properties")
  const angle=panel.getByLabel("Rotation",{exact:true})
  const flip=panel.getByRole("switch",{name:"Flip Horizontally",exact:true})
  await chooseZoom(page,50)
  await single(logo)
  await search.fill("Rotation")
  const original=Number(await angle.inputValue())
  async function publish(edit){
    const before=await lease.store()
    await edit()
    const revision=await until(async()=>{
      const current=await lease.store()
      return current.revision===before.revision+1 && current.revision
    },"Save the cursor geometry fixture")
    await until(async()=>await surface.getAttribute("data-design-revision")===String(revision),"Paint the cursor geometry fixture")
  }
  async function setAngle(value){
    if(Number(await angle.inputValue())===value)return
    await publish(async()=>{await angle.fill(String(value));await angle.press("Enter")})
  }
  const tested=[]
  for(const value of [0,15,30,45,60,90,135,180,225,270,315,359,-45,360]){
    evidence.step=`Check cursor geometry at ${value} degrees`
    await setAngle(value)
    let layout=await rotationGeometry(page)
    if(layout.points.some(point=>!point.available)){
      await chooseZoom(page,25)
      layout=await rotationGeometry(page)
    }
    await cornerCursors(page,layout)
    await gripCursors(page,layout)
    tested.push(value)
  }
  await setAngle(45)
  await search.fill("Flip Horizontally")
  await publish(()=>flip.press("Space"))
  assert.equal(await flip.getAttribute("aria-checked"),"true")
  const reflected=await rotationGeometry(page)
  await cornerCursors(page,reflected)
  await gripCursors(page,reflected)
  await publish(()=>flip.press("Space"))
  await search.fill("Rotation")
  await setAngle(original)
  check("Cursor directions follow transformed nested image geometry",true,{angles:tested,reflected:true},
    "four rotation corners and eight resize grips at each angle and after reflection")
}

async function dragHandle(locator, dx, dy) {
  const b=await locator.boundingBox()
  assert.ok(b)
  const x=b.x+b.width/2,y=b.y+b.height/2
  const hit=await locator.evaluate((node,{x,y})=>node.contains(document.elementFromPoint(x,y)),{x,y})
  assert.ok(hit,"the intended Design handle must receive the pointer at "+x+", "+y)
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+dx,y+dy,{steps:5})
  return {x,y,endX:x+dx,endY:y+dy}
}
async function verifyCornerRotation(page,lease,angle,surface){
  await chooseZoom(page,75)
  const layout=await rotationGeometry(page),far=await rotationGeometry(page,27)
  assert.ok(layout.points.every(point=>point.available),"Four unoccluded corners are available at 75%")
  const corners=await cornerCursors(page,layout)
  const grips=await gripCursors(page,layout)
  await captureVisibleCursors(page,layout,grips)
  for(const point of far.points.filter(point=>point.available))await expectRotationHover(page,point,false)
  const handle=page.locator('[data-resize-handle="-1,-1"]:visible')
  const grip=await gripCenter("-1,-1")
  await page.mouse.move(grip.x,grip.y)
  assert.ok(await handle.evaluate((node,{x,y})=>node.contains(document.elementFromPoint(x,y)),grip))
  await until(async()=>(await canvasInteraction(page))!=="rotate","Resize grip retains priority over the rotation zone")
  assert.equal(await page.locator('.design-rotation-handle, .design-rotation-stem, button[aria-label="Rotate selection"]').count(),0)
  const start=await rotationCorner(page,0),before=await lease.journal(),pixels=await designRaster(page)
  const initial=Number(await angle.inputValue())
  assert.equal(initial,0)
  const saved=await lease.store()
  const dimensions={...saved.originals[logo],...saved.overrides[logo]}
  const [leading,across,,below]=layout.points.map(point=>point.corner)
  const scale={x:Math.hypot(across.x-leading.x,across.y-leading.y)/dimensions["layout.width"],
    y:Math.hypot(below.x-leading.x,below.y-leading.y)/dimensions["layout.height"]}
  async function read(mode,raw,expected=raw){
    const result=await until(async()=>{
      const observed=await rotationSample(page)
      return observed?.mode===mode && Math.abs(observed.raw-raw)<0.6 && Math.abs(observed.displayed-expected)<0.6 &&
        Math.abs(Number(await angle.inputValue())-expected)<0.6 && observed
    },`${mode} rotation at ${raw}°, displaying ${expected}°`)
    if(mode==="magnetic" || mode==="shift")assert.equal(result.displayed,expected,"A constrained angle is exact")
    assert.equal(await surface.evaluate(node=>getComputedStyle(node).cursor),corners[0],
      "Rotation keeps its starting artwork through movement, snapping and modifiers")
    return result
  }
  async function move(raw,mode,expected){
    const target=rotationEndpoint(layout.pivot,start,raw-initial,scale)
    await page.mouse.move(target.x,target.y,{steps:5})
    return read(mode,raw,expected)
  }
  const observed=[]
  await page.mouse.down()
  await page.mouse.move(start.x+1,start.y)
  assert.equal(Number(await angle.inputValue()),initial,"A sub-threshold pointer move leaves the angle unchanged")
  assert.equal(await designRaster(page),pixels)
  await page.mouse.up()
  assert.deepEqual(await lease.journal(),before)
  await expectRotationHover(page,start)
  await page.mouse.down()
  observed.push(await move(31,"free"),await move(43.8,"magnetic",45),await move(48,"magnetic",45),await move(51.5,"free"))
  observed.push(await move(87.8,"magnetic",90),await move(94.9,"magnetic",90))
  await page.keyboard.down("Alt")
  observed.push(await read("precision",94.9))
  await page.keyboard.down("Shift")
  observed.push(await read("precision",94.9))
  await page.keyboard.up("Alt")
  observed.push(await read("shift",94.9,90))
  await page.keyboard.up("Shift")
  observed.push(await read("free",94.9))
  observed.push(await move(90.6,"magnetic",90),await move(97.8,"free"))
  await page.mouse.move(layout.pivot.x,layout.pivot.y)
  observed.push(await read("free",97.8))
  const reentry=rotationEndpoint(layout.pivot,start,-60,scale)
  await page.mouse.move(reentry.x,reentry.y)
  observed.push(await read("free",97.8))
  const resumed=rotationEndpoint(layout.pivot,reentry,10,scale)
  await page.mouse.move(resumed.x,resumed.y,{steps:4})
  observed.push(await read("free",107.8))
  assert.equal(await canvasInteraction(page),"rotate","An active rotation keeps cursor ownership away from a corner")
  assert.deepEqual(await lease.journal(),before)
  const rotatingPixels=await designRaster(page)
  assert.notEqual(rotatingPixels,pixels)
  await surface.press("Escape")
  await page.mouse.up()
  await until(async()=>Number(await angle.inputValue())===initial && await designRaster(page)===pixels,"Cancel the magnetic rotation")
  assert.deepEqual(await lease.journal(),before)
  assert.notEqual(await surface.evaluate(node=>getComputedStyle(node).cursor),corners[0],"Escape releases the rotation cursor without another move")
  await expectRotationHover(page,layout.pivot,false)
  check("Four invisible rotation corners give resize priority and preserve free, magnetic and modifier paths",
    true,{points:layout.points,samples:observed},"primary and diagonal capture/release, Alt precedence, pivot recovery and Escape")
}
// Run inside the existing isolated selection journey with its original candidate identity.
async function exerciseArrangement(page,lease,evidence,screen){
  const row=id=>page.locator('[data-instance-id="'+id+'"]')
  const canvas=page.locator("canvas.design-surface")
  const properties=page.getByRole("region",{name:"Selected properties"})
  const fixture=[]
  async function transaction(action,command,kind="edit"){
    const before=await lease.store()
    await action()
    const next=await until(async()=>{
      const saved=await lease.store()
      assert.ok(saved.revision<=before.revision+1)
      return saved.revision===before.revision+1 && saved
    },command+" on the selected arrangement fixture")
    assert.equal(next.cursor,before.cursor+(kind==="undo"?-1:1))
    assert.equal(next.history[Math.min(before.cursor,next.cursor)].command,command)
    await until(async()=>await canvas.getAttribute("data-design-revision")===String(next.revision),"paint arrangement revision")
    return next
  }
  async function select(ids){
    await row(ids[0]).click()
    for(const id of ids.slice(1))await row(id).click({modifiers:["Control"]})
    for(const id of ids)assert.equal(await row(id).getAttribute("aria-selected"),"true")
  }
  async function menu(){
    if(await button(page,"Align").isVisible())await button(page,"Align").press("Enter")
    else {
      await button(page.locator(".design-workspace"),"More").press("Enter")
      await page.getByRole("menuitem",{name:"Align",exact:true}).press("ArrowRight")
    }
  }
  async function invoke(label){
    await menu()
    const item=page.getByRole("menuitem",{name:label,exact:true})
    await item.press("Enter")
    await item.waitFor({state:"hidden"})
  }
  await chooseZoom(page,50)
  for(const [x,y,width,height] of [[40,55,48,44],[160,95,80,32],[300,270,65,60]]){
    await row(screen).click()
    await button(page,"Add Element").click()
    const added=await transaction(()=>elementOption(page,"Image").click(),"insert")
    const id=added.history[added.cursor-1].element
    fixture.push({id,x,y,width,height})
    await row(id).click()
    for(const [group,fields] of [["Size",{Width:width,Height:height}],["Location",{X:x,Y:y}]]){
      await properties.getByLabel("Search Properties").fill(group)
      for(const [label,value] of Object.entries(fields)){
        const input=properties.getByLabel(label,{exact:true})
        if(Number(await input.inputValue())!==value){
          await transaction(async()=>{await input.fill(String(value));await input.press("Enter")},"set")
        }
      }
    }
  }
  const ids=fixture.map(item=>item.id)
  const baseline=await lease.store()
  const viewport=await canvas.evaluate(node=>({width:node.width,height:node.height}))
  const otherFields=(overrides,axis)=>Object.fromEntries(Object.entries(overrides).filter(([field])=>field!==axis))
  const commands=[
    ["Align Left","x","width","start"],["Align Center","x","width","center"],["Align Right","x","width","end"],
    ["Align Top","y","height","start"],["Align Middle","y","height","center"],["Align Bottom","y","height","end"],
    ["Distribute Horizontally","x","width","gap"],["Distribute Vertically","y","height","gap"],
  ]
  for(const [label,axis,size,mode] of commands){
    await select(ids)
    const after=await transaction(()=>invoke(label),"move")
    const spans=fixture.map(item=>item[size])
    const first=fixture[0][axis],last=fixture[2][axis]
    const end=Math.max(...fixture.map((item,index)=>item[axis]+spans[index]))
    const gap=(last-first-spans[0]-spans[1])/2
    for(const [index,item] of fixture.entries()){
      const value=mode==="start"?first:mode==="center"?(first+end-spans[index])/2:
        mode==="end"?end-spans[index]:index===1?first+spans[0]+gap:item[axis]
      const field="layout."+axis
      const previous=baseline.overrides[item.id],current=after.overrides[item.id]
      assert.equal(current[field]??current["core.instance"].creation[field],Number(value.toFixed(2)),label+" "+item.id)
      assert.deepEqual(otherFields(current,field),otherFields(previous,field))
      assert.equal(await row(item.id).getAttribute("aria-selected"),"true")
    }
    const rendered=[]
    for(const id of ids){
      const outline=await single(id)
      assert.ok(outline,label+" outline for "+id)
      rendered.push(outline)
    }
    const positions=mode==="gap"?rendered.slice(1).map((box,index)=>box[axis]-rendered[index][axis]-rendered[index][size]):
      rendered.map(box=>box[axis]+(mode==="center"?box[size]/2:mode==="end"?box[size]:0))
    assert.ok(Math.max(...positions)-Math.min(...positions)<0.15,label+" painted "+mode+" positions "+positions.join(", "))
    await select(ids)
    await invoke(label)
    // Queue an actual UI Undo. If a repeat wrote a revision, this cannot restore the original set.
    const undone=await transaction(()=>button(page,"Undo").click(),"move","undo")
    assert.equal(undone.revision,after.revision+1)
    assert.deepEqual(undone.overrides,baseline.overrides)
    const redone=await transaction(()=>button(page,"Redo").click(),"move","redo")
    assert.deepEqual(redone.overrides,after.overrides)
    await transaction(()=>button(page,"Undo").click(),"move","undo")
    evidence.checks.push({name:label+" on three unequal-sized Images",passed:true,ids,viewport,rendered,revision:after.revision})
  }
  await select(ids.slice(0,2));await menu()
  for(const name of ["Distribute Horizontally","Distribute Vertically"]){
    assert.ok(await page.getByRole("menuitem",{name,exact:true}).isDisabled())
  }
  await page.keyboard.press("Escape")
}

try {
  page = await editor.launch(path.join(path.dirname(output), "selection-profile"))
  await lease.connect(page)
  await expand(main)
  let initial = await lease.store()
  const group = Object.keys(initial.overrides).find(id => initial.overrides[id]["core.instance"]?.preset === "container")
  await expand(group)
  const backdrop=main+"/backdrop",gameCursor=main+"/cursor",surface=page.locator("canvas.design-surface")
  await chooseZoom(page,50)
  // Free flow with both axes set to Hug is the descendant-sized Container.
  // Its creation defaults instead give it a fixed box of its own.
  await single(group)
  for(const axis of ["Width","Height"]){
    const label=axis+" Policy"
    await page.getByLabel("Search Properties").fill(label)
    await page.getByRole("combobox",{name:label,exact:true}).press("Enter")
    await page.getByRole("option",{name:"Hug Contents",exact:true}).click()
    const revision=initial.revision+1
    initial=await until(async()=>{
      const saved=await lease.store()
      return saved.revision===revision && saved
    },"Save "+label)
    assert.equal(initial.overrides[group]["layout."+axis.toLowerCase()+"Policy"],0)
    await until(async()=>await surface.getAttribute("data-design-revision")===String(revision),"Paint "+label)
  }
  await page.getByLabel("Search Properties").fill("")
  const groupBounds=await single(group),childBounds=await single(logo)
  assert.ok(matches(groupBounds,childBounds),"Free/Hug Container outlines its sole child")
  await single(group)
  assert.equal(await handles().count(),8,"Free/Hug Container exposes its eligible descendant resize handles")
  await expand(backdrop)
  await expand(gameCursor)
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
  await until(async()=>await surface.getAttribute("data-pointer-shown")==="true","source pointer sample")
  for(const id of [backdrop,backdrop+"/image",...["left","right","top","bottom"].map(side=>backdrop+"/frame/"+side),gameCursor,gameCursor+"/sprite",gameCursor+"/shadow"]){
    await row(id).click()
    await until(async()=>await row(id).getAttribute("aria-selected")==="true","selected source visual "+id)
    const box=outlines().and(page.locator('[data-owner="'+id+'"]'))
    const observed=await box.waitFor({state:"visible",timeout:1500}).then(()=>box.boundingBox(),()=>null)
    check("Selected source visual exposes its resolved outline "+id,observed?.width>0 && observed?.height>0,observed,"one nonempty visual outline")
    if(id===backdrop || id===backdrop+"/image"){
      const viewport=await surface.boundingBox()
      check("Source backdrop fills its measured canvas "+id,matches(observed,viewport),observed,viewport)
    }
    if(id.startsWith(gameCursor)){
      const viewport=await surface.boundingBox()
      const {rects,w,h}=await surface.evaluate(c=>({rects:JSON.parse(c.dataset.cursorRectangles),w:c.width,h:c.height}))
      const parts=id===gameCursor?["sprite","shadow"]:[id.split("/").at(-1)]
      const left=Math.max(0,Math.min(...parts.map(part=>rects[part].x)))
      const top=Math.max(0,Math.min(...parts.map(part=>rects[part].y)))
      const right=Math.min(w,Math.max(...parts.map(part=>rects[part].x+rects.size.width)))
      const bottom=Math.min(h,Math.max(...parts.map(part=>rects[part].y+rects.size.height)))
      const expected={x:viewport.x+left*viewport.width/w,y:viewport.y+top*viewport.height/h,
        width:(right-left)*viewport.width/w,height:(bottom-top)*viewport.height/h}
      check("Fixed pointer outline matches source submission "+id,matches(observed,expected),observed,expected)
    }
    if(id!==backdrop && id!==gameCursor){
      const corner=await rotationCorner(page)
      check("Source visual exposes corner rotation "+id,true,corner,"invisible outside region")
    }
  }
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Off",exact:true}).click()
  const frame=backdrop+"/frame/left"
  await row(frame).click()
  {
    const panel=page.getByRole("region",{name:"Selected properties"})
    await panel.getByLabel("Search Properties").fill("Rotation")
    const angle=panel.getByLabel("Rotation",{exact:true})
    const originalAngle=await angle.inputValue(),originalPixels=await designRaster(page)
    const pointerTrace=await surface.evaluateHandle(canvas=>{
      const events=[],listeners=new AbortController()
      for(const type of ["pointerdown","pointermove","gotpointercapture","lostpointercapture","pointercancel","blur"]){
        window.addEventListener(type,event=>{
          if(events.length>=32)return
          const {left,top,width,height}=canvas.getBoundingClientRect()
          events.push({type,target:event.target instanceof Element?event.target.getAttribute("aria-label")??event.target.tagName:"Window",
            x:event.clientX,y:event.clientY,buttons:event.buttons,pointer:event.pointerId,
            captured:canvas.hasPointerCapture(event.pointerId),left,top,width,height,dpi:devicePixelRatio})
        },{capture:true,signal:listeners.signal})
      }
      return {events,stop:()=>listeners.abort()}
    })
    const trace=evidence.sourceFrameDraft={originalAngle,originalPixels,samples:[]}
    try{
      trace.pointer=await dragRotation(page,21,8)
      await until(async()=>{
        const sample={angle:await angle.inputValue(),pixels:await designRaster(page),revision:await surface.getAttribute("data-design-revision")}
        const previous=trace.samples.at(-1)
        if(trace.samples.length<32 && (!previous || previous.angle!==sample.angle || previous.pixels!==sample.pixels || previous.revision!==sample.revision))
          trace.samples.push(sample)
        return sample.angle!==originalAngle && sample.pixels!==originalPixels
      },"source frame draft, inspector and raster")
    }finally{
      trace.events=await pointerTrace.evaluate(({events,stop})=>{stop();return events})
      await pointerTrace.dispose()
    }
    const draft=Number(await angle.inputValue())
    assert.deepEqual(await lease.store(),initial)
    await page.mouse.up()
    await until(async()=> (await lease.store()).revision===initial.revision+1,"source frame committed once")
    const committed=await lease.store()
    assert.deepEqual(committed.overrides[frame],{...initial.overrides[frame],"transform.rotation":draft})
    await button(page,"Undo").click()
    await until(async()=> (await lease.store()).revision===committed.revision+1 && await designRaster(page)===originalPixels,"source frame Undo restored pixels")
    const undone=await lease.store()
    assert.deepEqual(undone.overrides,initial.overrides)
    initial=undone
    check("Dragging outside the source frame corner updates its raster and writes only its angle",true,draft,"one undoable rotation")
  }
  evidence.displayScale = await editor.displayScale()
  const sizes = []
  for (const zoom of [75, 100]) {
    await chooseZoom(page, zoom)
    const child = await single(logo)
    const boxes = await handles().evaluateAll(nodes => nodes.map(node => {
      const {width,height} = node.getBoundingClientRect()
      return {width,height}
    }))
    sizes.push(boxes)
    check("Eight square logo handles at " + zoom, boxes.length === 8 && boxes.every(b => Math.abs(b.width-b.height)<0.25), boxes, "eight squares")
    const corner=await rotationCorner(page)
    check("Logo exposes corner rotation at " + zoom,true,corner,"invisible outside region")
    const ancestor = await single(group)
    check("Group encloses its sole child at " + zoom, matches(ancestor,child), ancestor, child)
  }
  check("Handle size survives canvas zoom",sizes.every(items=>items.length===8) && sizes[0].every((box,index)=>
    Math.abs(box.width-sizes[1][index].width)<0.01 && Math.abs(box.height-sizes[1][index].height)<0.01),sizes,"matching sizes")
  const b = await single(start), a = await single(group)
  await row(start).click({modifiers:["Control"]})
  await until(async () => (await row(group).getAttribute("aria-selected")) === "true" && (await row(start).getAttribute("aria-selected")) === "true", "two selected owners")
  const left = Math.min(a.x,b.x), top = Math.min(a.y,b.y)
  const union = {x:left,y:top,width:Math.max(a.x+a.width,b.x+b.width)-left,height:Math.max(a.y+a.height,b.y+b.height)-top}
  const boxes = await outlines().evaluateAll(nodes => nodes.map(node => {
    const {x,y,width,height} = node.getBoundingClientRect()
    return {x,y,width,height}
  }))
  check("Group plus Start Game shows one outer union", boxes.length === 1 && matches(boxes[0],union), boxes, union)
  assert.deepEqual(await lease.store(),initial)
  await single(logo)
  {
    const panel=page.getByRole("region",{name:"Selected properties"})
    const surface=page.locator("canvas.design-surface")
    const persisted=async before=>{
      let observedRevision=before.revision
      try{
        await until(async()=>{
          observedRevision=(await lease.store()).revision
          assert.ok(observedRevision<=before.revision+1,"one edit must not publish more than one revision")
          return observedRevision===before.revision+1
        },"one committed revision")
      }catch(error){
        evidence.persistenceTimeout={before:before.revision,observed:observedRevision,
          drawn:await surface.getAttribute("data-design-revision")}
        throw error
      }
      const after=await lease.store()
      await until(async()=> await surface.getAttribute("data-design-revision")===String(after.revision),"painted revision")
      return after
    }
    await single(logo)
    await panel.getByLabel("Search Properties").fill("Rotation")
    const rotation=panel.getByLabel("Rotation",{exact:true})
    await verifyCornerRotation(page,lease,rotation,surface)
    // After reparenting the saved X is parent-local. The opposite screen corner
    // must stay anchored even when the saved reparent frame has a translation.
    const beforeNested=await outlines().boundingBox()
    const bottomGrip=page.locator('[data-resize-handle="1,1"]:visible')
    const resizeHover=await hoverCursor(page,await gripCenter("1,1"),"nwse-resize")
    await dragHandle(bottomGrip,16,10)
    await until(async()=> (await outlines().boundingBox()).width>beforeNested.width+2,"nested resize draft")
    assert.equal(await surface.evaluate(node=>getComputedStyle(node).cursor),resizeHover,
      "A held resize keeps its cursor after leaving the grip")
    const nested=await outlines().boundingBox()
    check("Nested child resize keeps its opposite corner",Math.abs(nested.x-beforeNested.x)<0.25 && Math.abs(nested.y-beforeNested.y)<0.25,
      {x:nested.x,y:nested.y},{x:beforeNested.x,y:beforeNested.y})
    await surface.press("Escape")
    await page.mouse.up()
    assert.notEqual(await canvasInteraction(page),"resize","Cancelling a resize releases its cursor without another move")
    assert.deepEqual(await lease.store(),initial)
    await dragHandle(page.locator('[data-resize-handle="1,1"]:visible'),16,10)
    await page.mouse.up()
    const savedNested=await persisted(initial)
    const reopenedBox=await outlines().boundingBox()
    check("Nested resize commits the previewed geometry",matches(nested,reopenedBox),reopenedBox,nested)
    for(const axis of ["layout.x","layout.y"])assert.deepEqual(savedNested.overrides[logo]?.[axis],initial.overrides[logo]?.[axis])
    await button(page,"Undo").click()
    const resetNested=await persisted(savedNested)
    assert.deepEqual(resetNested.overrides,initial.overrides)
    initial=resetNested
    const originalAngle=Number(await rotation.inputValue())
    const originalRaster=await designRaster(page)
    await dragRotation(page,-27,10)
    await until(async()=> Number(await rotation.inputValue())!==originalAngle,"live angle")
    await until(async()=> (await designRaster(page))!==originalRaster,"actual rotated image")
    assert.deepEqual(await lease.store(),initial)
    await surface.press("Escape")
    await page.mouse.up()
    await until(async()=>Number(await rotation.inputValue())===originalAngle && await designRaster(page)===originalRaster,"cancelled angle and content")
    check("Rotate a child then cancel",true,"restored inspector, pixels and journal","unchanged")
    const logoBox=await outlines().boundingBox()
    const logoPivot={x:logoBox.x+logoBox.width/2,y:logoBox.y+logoBox.height/2}
    const gesture=await rotationCorner(page)
    const endX=gesture.x+27,endY=gesture.y+5
    await page.mouse.down()
    await page.keyboard.down("Alt")
    await page.mouse.move(endX,endY,{steps:5})
    const originalSize={...initial.originals[logo],...initial.overrides[logo]}
    const drawX=logoBox.width/originalSize["layout.width"],drawY=logoBox.height/originalSize["layout.height"]
    const direction=(x,y)=>Math.atan2((y-logoPivot.y)/drawY,(x-logoPivot.x)/drawX)
    const delta=direction(endX,endY)-direction(gesture.x,gesture.y)
    const endpointAngle=originalAngle+Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI
    const previewAngle=await until(async()=>{
      const angle=Number(await rotation.inputValue())
      return Math.abs(angle-endpointAngle)<0.03 && angle
    },"Inspector reaches the final pointer position before release")
    await page.mouse.up()
    const rotated=await persisted(initial)
    await page.keyboard.up("Alt")
    assert.equal(rotated.overrides[logo]["transform.rotation"],previewAngle)
    await button(page,"Undo").click()
    const undone=await persisted(rotated)
    assert.deepEqual(undone.overrides,initial.overrides)
    await button(page,"Redo").click()
    const redone=await persisted(undone)
    assert.deepEqual(redone.overrides,rotated.overrides)
    check("Child rotation is one persisted undoable transaction",true,previewAngle,"matches live inspector")
    await single(group)
    const beforeSize=await outlines().boundingBox()
    await dragHandle(page.locator('[data-resize-handle="1,1"]:visible'),18,14)
    await until(async()=> (await outlines().boundingBox()).width>beforeSize.width+2,"Group resize draft")
    assert.deepEqual(await lease.store(),redone)
    await page.mouse.up()
    const resized=await persisted(redone)
    assert.notEqual(resized.overrides[logo]["layout.width"],redone.overrides[logo]["layout.width"])
    assert.deepEqual(resized.overrides[group],redone.overrides[group])
    const afterBox=await outlines().boundingBox()
    check("Group resize changes child size and derives its box",matches(afterBox,await single(logo)),afterBox,await outlines().boundingBox())
    await single(group)
    await chooseZoom(page,75)
    const groupPixels=await designRaster(page)
    const groupCorner=await rotationCorner(page)
    const groupPivot=(await rotationGeometry(page)).pivot
    const groupEnd=rotationEndpoint(groupPivot,groupCorner,34)
    await page.mouse.down()
    await page.mouse.move(groupEnd.x,groupEnd.y,{steps:8})
    evidence.groupRotationProbe={start:groupCorner,end:groupEnd,sample:await rotationSample(page)}
    await until(async()=> (await designRaster(page))!==groupPixels,"Group rotation draft")
    await page.mouse.up()
    const groupRotated=await persisted(resized)
    assert.deepEqual(groupRotated.overrides[logo],resized.overrides[logo])
    assert.notEqual(groupRotated.overrides[group]["transform.rotation"],resized.overrides[group]["transform.rotation"])
    check("Rotate Group once through its parent pose",true,groupRotated.revision,"descendant local pose unchanged")
    await row(logo).click()
    await row(logo).press("Control+d")
    const copied=await persisted(groupRotated)
    const copy=copied.history[copied.cursor-1].element
    await expand(group)
    const originalCenters={}
    for(const id of [logo,copy]){
      await single(id)
      originalCenters[id]=await selectedImageCenter()
    }
    async function selectPair(){
      await row(logo).click()
      await row(copy).click({modifiers:["Control"]})
    }
    await selectPair()
    const pair=await outlines().boundingBox()
    assert.equal(await surface.getAttribute("data-rotation-eligible"),"true","The two logo copies share a rotation basis")
    const pairCorner=await rotationCorner(page)
    const pairPivot={x:pair.x+pair.width/2,y:pair.y+pair.height/2}
    const pairEnd=rotationEndpoint(pairPivot,pairCorner,24)
    await page.mouse.down()
    await page.mouse.move(pairEnd.x,pairEnd.y,{steps:8})
    evidence.pairRotationProbe={start:pairCorner,end:pairEnd,sample:await rotationSample(page)}
    await page.mouse.up()
    const bothRotated=await persisted(copied)
    for(const id of [logo,copy])assert.notEqual(bothRotated.overrides[id]["transform.rotation"],copied.overrides[id]["transform.rotation"])
    // The pivot follows the visible union. Each image centre comes from its
    // opposite resize grips because the viewport can clip its outline.
    const angle=(bothRotated.overrides[logo]["transform.rotation"]-copied.overrides[logo]["transform.rotation"])*Math.PI/180
    const pivot={x:pair.x+pair.width/2,y:pair.y+pair.height/2}
    const rotatedBoxes={}
    for(const id of [logo,copy]){
      rotatedBoxes[id]=await single(id)
      const center=originalCenters[id]
      const dx=center.x-pivot.x,dy=center.y-pivot.y
      const target={x:pivot.x+dx*Math.cos(angle)-dy*Math.sin(angle),y:pivot.y+dx*Math.sin(angle)+dy*Math.cos(angle)}
      const actual=await selectedImageCenter()
      check("Selected image centre rotates about the common pivot "+id,
        Math.hypot(actual.x-target.x,actual.y-target.y)<0.25,actual,target)
    }
    await selectPair()
    const beforePairResize=await outlines().boundingBox()
    const corner=page.locator('[data-resize-handle="1,1"]:visible')
    await dragHandle(corner,12,8)
    await page.mouse.up()
    const bothSized=await persisted(bothRotated)
    for(const id of [logo,copy])assert.notEqual(bothSized.overrides[id]["layout.width"],bothRotated.overrides[id]["layout.width"])
    const newPair=await outlines().boundingBox()
    for(const id of [logo,copy]){
      const box=rotatedBoxes[id],after=await single(id)
      const expected={x:beforePairResize.x+(box.x+box.width/2-beforePairResize.x)*newPair.width/beforePairResize.width,
        y:beforePairResize.y+(box.y+box.height/2-beforePairResize.y)*newPair.height/beforePairResize.height}
      const actual={x:after.x+after.width/2,y:after.y+after.height/2}
      check("Selected image centre scales about the opposite corner "+id,
        Math.hypot(actual.x-expected.x,actual.y-expected.y)<0.25,actual,expected)
    }
    await button(page,"Undo").click()
    const pairUndo=await persisted(bothSized)
    assert.deepEqual(pairUndo.overrides,bothRotated.overrides)
    const copyBox=await single(copy),originalBox=await single(logo)
    const combined=await single(group)
    const edgeX=Math.min(copyBox.x,originalBox.x),edgeY=Math.min(copyBox.y,originalBox.y)
    const expectedGroup={x:edgeX,y:edgeY,width:Math.max(copyBox.x+copyBox.width,originalBox.x+originalBox.width)-edgeX,
      height:Math.max(copyBox.y+copyBox.height,originalBox.y+originalBox.height)-edgeY}
    check("New child contributes its resolved edges to Group",matches(combined,expectedGroup),combined,expectedGroup)
    const eye=row(copy).locator("..").getByRole("button",{name:/^(?:Hide|Show) in Designer · /})
    await eye.click()
    const hidden=await persisted(pairUndo)
    check("Hidden child drops out of Group bounds",matches(await single(group),originalBox),await outlines().boundingBox(),originalBox)
    await eye.click()
    const visible=await persisted(hidden)
    const lock=row(copy).locator("..").getByRole("button",{name:/^Lock Element/})
    await lock.click()
    const locked=await persisted(visible)
    await single(group)
    const lockedCorner=(await rotationGeometry(page)).points.find(point=>point.available)
    assert.ok(lockedCorner)
    await expectRotationHover(page,lockedCorner,false)
    check("Locked descendant protects Group resize and rotation",await handles().count()===0,
      {resize:await handles().count(),interaction:await canvasInteraction(page)},{resize:0,rotation:false})
    await row(copy).locator("..").getByRole("button",{name:/^Unlock Element/}).click()
    const unlocked=await persisted(locked)
    assert.deepEqual(unlocked.overrides,pairUndo.overrides)
    await single(group)
    await row(logo).click({modifiers:["Control"]})
    await until(async()=>await row(group).getAttribute("aria-selected")==="true" && await row(logo).getAttribute("aria-selected")==="true","ancestor plus child selected")
    check("Overlapping Group and child selection has one outer outline",
      await outlines().count()===1 && matches(await outlines().boundingBox(),expectedGroup),await outlines().boundingBox(),expectedGroup)
    await dragRotation(page,18,4)
    await page.mouse.up()
    const overlapped=await persisted(unlocked)
    assert.deepEqual(overlapped.overrides[logo],unlocked.overrides[logo])
    assert.deepEqual(overlapped.overrides[copy],unlocked.overrides[copy])
    assert.notEqual(overlapped.overrides[group]["transform.rotation"],unlocked.overrides[group]["transform.rotation"])
    await button(page,"Undo").click()
    const overlapUndo=await persisted(overlapped)
    assert.deepEqual(overlapUndo.overrides,unlocked.overrides)
    check("Parent plus child rotates only the parent pose",true,overlapped.revision,"both child-local poses preserved")
    await single(copy)
    await panel.getByLabel("Search Properties").fill("Parent")
    await panel.getByRole("combobox",{name:"Parent",exact:true}).click()
    await page.getByRole("option").and(page.locator('[title="'+main+'"]')).click()
    const detached=await persisted(overlapUndo)
    const remaining=await single(group)
    check("Reparenting a child out shrinks the Group to its remaining child",matches(remaining,originalBox),remaining,originalBox)
    await button(page,"Undo").click()
    const reattached=await persisted(detached)
    assert.deepEqual(reattached.hierarchy,unlocked.hierarchy)
    check("Undo reparent restores the Group union",matches(await single(group),expectedGroup),await outlines().boundingBox(),expectedGroup)
    const togglePreview=async()=>{
      await button(page,"View Options").click()
      await page.getByRole("menuitemcheckbox",{name:"Interaction Preview"}).click()
    }
    const previewCorner=(await rotationGeometry(page)).points.find(point=>point.available)
    assert.ok(previewCorner)
    await togglePreview()
    await expectRotationHover(page,previewCorner,false)
    check("Design interaction preview suppresses editing overlays",
      await outlines().count()===0 && await handles().count()===0,
      {outlines:await outlines().count(),interaction:await canvasInteraction(page),resize:await handles().count()},"no outlines, resize handles or rotation cursor")
    await togglePreview()
    await single(start)
    await panel.getByLabel("Search Properties").fill("Sizing")
    await panel.getByRole("combobox",{name:"Sizing",exact:true}).click()
    await page.getByRole("option",{name:"Fixed",exact:true}).click()
    const fixedRow=await persisted(reattached)
    const fixedHandles=await handles().count()
    check("Fixed source row exposes eight resize handles",fixedHandles===8,fixedHandles,8)
    let beforeRestore=fixedRow
    if(fixedHandles===8){
      const layout=outlines()
      const before=await layout.boundingBox()
      const grip=await gripCenter("1,1")
      assert.ok(Math.abs(grip.x-before.x-before.width)<.25 && Math.abs(grip.y-before.y-before.height)<.25,
        "A fixed row's outer outline and resize handle share the same corner")
      await dragHandle(page.locator('[data-resize-handle="0,1"]:visible'),0,8)
      const line=page.locator(".design-alignment-guide[data-axis=x]")
      await line.waitFor()
      const guide=await line.boundingBox(),box=await outlines().boundingBox()
      const guideX=guide.x+guide.width/2
      assert.ok([box.x,box.x+box.width/2,box.x+box.width].some(edge=>Math.abs(edge-guideX)<0.25))
      await surface.press("Escape");await page.mouse.up()
      assert.equal(await line.count(),0)
      assert.deepEqual(await lease.store(),fixedRow)
      check("Alignment guide follows the live caption edge or centre and clears on cancel",true,{guide,box},"same screen-space coordinate")
      const corner=page.locator('[data-resize-handle="1,1"]:visible')
      const outline=layout
      const restored=await until(async()=>{
        const box=await outline.boundingBox()
        return matches(box,before) && box
      },"Restore the fixed row after cancelling the bottom-edge drag")
      const trace=evidence.fixedRowResize={owner:start,revision:fixedRow.revision,before,restored}
      trace.pointer=await dragHandle(corner,19,11)
      const draft=await until(async()=>{
        trace.preview=await outline.boundingBox()
        return trace.preview && trace.preview.width>before.width+8 && trace.preview
      },"row visual resize")
      assert.ok(Math.abs(draft.x-before.x)<0.25 && Math.abs(draft.y-before.y)<0.25)
      assert.deepEqual(await lease.store(),fixedRow)
      await page.mouse.up()
      const changed=await persisted(fixedRow)
      assert.ok(changed.overrides[start]["layout.width"]>fixedRow.overrides[start]["layout.width"])
      for(const field of ["text.face","text.size","text.scaleX","text.scaleY","input.hitBounds","behavior.action"]){
        assert.deepEqual(changed.overrides[start][field],fixedRow.overrides[start][field])
      }
      await button(page,"Undo").click()
      beforeRestore=await persisted(changed)
      assert.deepEqual(beforeRestore.overrides,fixedRow.overrides)
      check("Fixed row resizes its layout and preserves its caption and input policy",true,draft,"opposite corner retained")
    }
    await button(page,"Undo").click()
    const restored=await persisted(beforeRestore)
    assert.deepEqual(restored.overrides,pairUndo.overrides)
    await editor.close()
    page=await editor.launch(path.join(path.dirname(output),"selection-profile"))
    const reopenedSurface=page.locator("canvas.design-surface")
    await lease.connect(page)
    await expand(main);await expand(group)
    await single(copy)
    assert.deepEqual((await lease.store()).overrides,pairUndo.overrides)
    check("Two selected nested images rotate, resize, undo and reopen",true,{pair,revision:pairUndo.revision},"both owners in each transaction")
    const cdp=await page.context().newCDPSession(page)
    try {
      const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}))
      for(const dpr of [1,1.25,1.5]){
        await cdp.send("Emulation.setDeviceMetricsOverride",{...viewport,mobile:false,deviceScaleFactor:dpr})
        const observed=await page.evaluate(()=>devicePixelRatio)
        assert.ok(Math.abs(observed-dpr)<0.001,"applied renderer DPI "+observed+" vs "+dpr)
        const exercised=[]
        for(const zoom of [12.5,25,50,75,100,150,200,300,400,500,800]){
          evidence.step=`Check resize grips and rotation bands at DPR ${observed} and ${zoom}% zoom`
          if(zoom===500){
            const viewport=await page.locator(".viewport").boundingBox()
            await page.mouse.move(viewport.x+viewport.width/2,viewport.y+viewport.height/2)
            const zoomValue=async()=>Number(await reopenedSurface.getAttribute("data-zoom"))
            const before=await zoomValue()
            const desired=Math.log2(5/before)
            await page.keyboard.down("Control")
            try{
              await page.mouse.wheel(0,-300*desired)
              const first=await until(async()=>{const value=await zoomValue();return value>before && value},"Wheel zoom advances")
              // CDP can scale wheel deltas while renderer DPR is emulated.
              // Use the actual first zoom to calibrate the correction.
              if(Math.abs(first-5)>=0.001){
                const scale=Math.log2(first/before)/desired
                await page.mouse.wheel(0,-300*Math.log2(5/first)/scale)
              }
              await until(async()=>Math.abs(await zoomValue()-5)<0.001,"Wheel zoom to 500%")
            }
            finally{await page.keyboard.up("Control")}
          }else await chooseZoom(page,zoom)
          let geometry
          const dimensions=await until(async()=>{
            geometry=await reopenedSurface.evaluate(node=>{
              const viewport=node.closest(".viewport")
              return {zoom:node.dataset.zoom,outlines:Array.from(viewport.querySelectorAll(".design-selection"),outline=>(
                {owner:outline.dataset.owner,grips:Array.from(outline.querySelectorAll("[data-resize-handle]"),grip=>{
                  const {width,height}=grip.getBoundingClientRect()
                  return {width,height}
                })}))}
            })
            const measured=geometry.outlines.find(outline=>outline.owner===copy)?.grips
            return measured?.length===8 && measured
          },"The selected image paints its eight resize grips").catch(error=>{
            evidence.zoomGripMismatch={dpr:observed,zoom,owner:copy,geometry}
            throw error
          })
          const {points}=await rotationGeometry(page),distant=(await rotationGeometry(page,27)).points
          const visible=points.findIndex((point,index)=>point.available && distant[index].available)
          // At large zooms the viewport clips remote corners, where the pointer cannot enter.
          if(visible>=0){
            await expectRotationHover(page,points[visible])
            await expectRotationHover(page,distant[visible],false)
            exercised.push(zoom)
            check("Rotation hit distance stays in CSS pixels at DPR "+observed+" and zoom "+zoom,true,
              {near:points[visible],far:distant[visible]},"12 px enters and 27 px falls outside the region")
          }
          check("Rotated image handles at renderer DPR "+observed+" and zoom "+zoom,
            dimensions.length===8 && dimensions.every(b=>Math.abs(b.width-8)<0.1 && Math.abs(b.height-8)<0.1),
            dimensions,"eight 8 × 8 CSS pixel squares")
        }
        assert.ok(exercised.length>=3,"At least three zooms expose a measurable rotation corner at DPR "+observed)
      }
    } finally {await cdp.send("Emulation.clearDeviceMetricsOverride");await cdp.detach()}

    await verifyTransformedCursors(page,lease)

  }
  await exerciseArrangement(page,lease,evidence,main)
  if(process.argv.includes("--require-native-cursor"))
    assert.equal(evidence.nativeCursor?.status,"PASS",evidence.nativeCursor?.reason ?? "Windows cursor observation is required")
  evidence.outcome = evidence.checks.every(item => item.passed) ? "Passed" : "Failed"
} catch (error) {
  evidence.error = String(error.stack ?? error)
  evidence.diagnostic = await editorFailure(page).catch(String)
} finally {
  try { await editor.close(); await lease.close() }
  catch (error) { evidence.cleanupError = String(error); evidence.outcome = "Failed" }
  await fs.writeFile(output, JSON.stringify(evidence, null, 2) + "\n")
}
if (evidence.outcome !== "Passed") process.exitCode = 1
