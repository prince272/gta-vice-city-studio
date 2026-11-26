import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button, chooseZoom, designRaster, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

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
function matches(a, b) {
  return a && b && ["x", "y", "width", "height"].every(key => Math.abs(a[key] - b[key]) < 0.25)
}
function check(name, passed, actual, expected) {
  evidence.checks.push({name, passed: Boolean(passed), actual, expected})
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
    await page.getByRole("option",{name:"Hug",exact:true}).click()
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
      const count=await page.getByRole("button",{name:"Rotate selection"}).count()
      check("Source visual with authored rotation has a rotation grip "+id,count===1,count,1)
    }
  }
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Off",exact:true}).click()
  const frame=backdrop+"/frame/left"
  await row(frame).click()
  const sourceGrip=page.getByRole("button",{name:"Rotate selection"})
  if(await sourceGrip.count()){
    const panel=page.getByRole("region",{name:"Selected properties"})
    await panel.getByLabel("Search Properties").fill("Rotation")
    const angle=panel.getByLabel("Rotation",{exact:true})
    const originalAngle=await angle.inputValue(),originalPixels=await designRaster(page)
    await dragHandle(sourceGrip,21,8)
    await until(async()=>await angle.inputValue()!==originalAngle && await designRaster(page)!==originalPixels,"source frame draft, inspector and raster")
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
    check("Dragging the source frame rotation grip updates its raster and writes only its angle",true,draft,"one undoable rotation")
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
    const rotate = await page.locator(".design-rotation-handle:visible,[data-handle=rotate]:visible,[aria-label*=Rotate i].design-handle:visible").count()
    check("Logo rotation handle at " + zoom, rotate === 1, rotate, 1)
    const ancestor = await single(group)
    check("Group encloses its sole child at " + zoom, matches(ancestor,child), ancestor, child)
  }
  check("Handle size survives canvas zoom", sizes[0].length === 8 && JSON.stringify(sizes[0]) === JSON.stringify(sizes[1]), sizes, "matching sizes")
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
  if (await page.getByRole("button",{name:"Rotate selection"}).count()) {
    const panel=page.getByRole("region",{name:"Selected properties"})
    const surface=page.locator("canvas.design-surface")
    const persisted=async before=>{
      await until(async()=> (await lease.store()).revision===before.revision+1,"one committed revision")
      const after=await lease.store()
      await until(async()=> await surface.getAttribute("data-design-revision")===String(after.revision),"painted revision")
      return after
    }
    await single(logo)
    await panel.getByLabel("Search Properties").fill("Rotation")
    const rotation=panel.getByLabel("Rotation",{exact:true})
    const rotate=page.getByRole("button",{name:"Rotate selection"})
    // After reparenting the saved X is parent-local. The opposite screen corner
    // must stay anchored even when the saved reparent frame has a translation.
    const beforeNested=await outlines().boundingBox()
    await dragHandle(page.locator('[data-resize-handle="1,1"]:visible'),16,10)
    await until(async()=> (await outlines().boundingBox()).width>beforeNested.width+2,"nested resize draft")
    const nested=await outlines().boundingBox()
    check("Nested child resize keeps its opposite corner",Math.abs(nested.x-beforeNested.x)<0.25 && Math.abs(nested.y-beforeNested.y)<0.25,
      {x:nested.x,y:nested.y},{x:beforeNested.x,y:beforeNested.y})
    await surface.press("Escape")
    await page.mouse.up()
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
    await dragHandle(rotate,27,5)
    await until(async()=> Number(await rotation.inputValue())!==originalAngle,"live angle")
    await until(async()=> (await designRaster(page))!==originalRaster,"actual rotated image")
    assert.deepEqual(await lease.store(),initial)
    await surface.press("Escape")
    await page.mouse.up()
    await until(async()=>Number(await rotation.inputValue())===originalAngle && await designRaster(page)===originalRaster,"cancelled angle and content")
    check("Rotate a child then cancel",true,"restored inspector, pixels and journal","unchanged")
    const logoBox=await outlines().boundingBox()
    const logoPivot={x:logoBox.x+logoBox.width/2,y:logoBox.y+logoBox.height/2}
    const gesture=await dragHandle(rotate,27,5)
    // The menu projects 480 horizontal units and 448 vertical units per raster height.
    const direction=(x,y)=>Math.atan2((y-logoPivot.y)*448/480,x-logoPivot.x)
    const endpointAngle=originalAngle+(direction(gesture.endX,gesture.endY)-direction(gesture.x,gesture.y))*180/Math.PI
    const previewAngle=await until(async()=>{
      const angle=Number(await rotation.inputValue())
      return Math.abs(angle-endpointAngle)<0.03 && angle
    },"Inspector reaches the final pointer position before release")
    await page.mouse.up()
    const rotated=await persisted(initial)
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
    await dragHandle(rotate,23,4)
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
    const originalBoxes={[logo]:await single(logo),[copy]:await single(copy)}
    async function selectPair(){
      await row(logo).click()
      await row(copy).click({modifiers:["Control"]})
    }
    await selectPair()
    const pair=await outlines().boundingBox()
    await dragHandle(rotate,20,5)
    await page.mouse.up()
    const bothRotated=await persisted(copied)
    for(const id of [logo,copy])assert.notEqual(bothRotated.overrides[id]["transform.rotation"],copied.overrides[id]["transform.rotation"])
    // Project both centres independently through the common logical pivot.
    const angle=(bothRotated.overrides[logo]["transform.rotation"]-copied.overrides[logo]["transform.rotation"])*Math.PI/180
    const pivot={x:pair.x+pair.width/2,y:pair.y+pair.height/2},axialRatio=480/448
    const rotatedBoxes={}
    for(const id of [logo,copy]){
      const box=originalBoxes[id],after=rotatedBoxes[id]=await single(id)
      const dx=box.x+box.width/2-pivot.x,dy=(box.y+box.height/2-pivot.y)/axialRatio
      const target={x:pivot.x+dx*Math.cos(angle)-dy*Math.sin(angle),y:pivot.y+(dx*Math.sin(angle)+dy*Math.cos(angle))*axialRatio}
      const actual={x:after.x+after.width/2,y:after.y+after.height/2}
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
    check("Locked descendant protects Group resize and rotation",await handles().count()===0 && await rotate.count()===0,
      {resize:await handles().count(),rotate:await rotate.count()},{resize:0,rotate:0})
    await row(copy).locator("..").getByRole("button",{name:/^Unlock Element/}).click()
    const unlocked=await persisted(locked)
    assert.deepEqual(unlocked.overrides,pairUndo.overrides)
    await single(group)
    await row(logo).click({modifiers:["Control"]})
    await until(async()=>await row(group).getAttribute("aria-selected")==="true" && await row(logo).getAttribute("aria-selected")==="true","ancestor plus child selected")
    check("Overlapping Group and child selection has one outer outline",
      await outlines().count()===1 && matches(await outlines().boundingBox(),expectedGroup),await outlines().boundingBox(),expectedGroup)
    await dragHandle(rotate,18,4)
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
    await togglePreview()
    check("Design interaction preview suppresses editing overlays",
      await outlines().count()===0 && await rotate.count()===0 && await handles().count()===0,
      {outlines:await outlines().count(),rotate:await rotate.count(),resize:await handles().count()},"all zero")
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
      const before=await outlines().boundingBox()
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
      const outline=outlines().and(page.locator('[data-owner="'+start+'"]'))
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
    await lease.connect(page)
    await expand(main);await expand(group)
    await single(copy)
    assert.deepEqual((await lease.store()).overrides,pairUndo.overrides)
    check("Two selected nested images rotate, resize, undo and reopen",true,{pair,revision:pairUndo.revision},"both owners in each transaction")
    const cdp=await page.context().newCDPSession(page)
    try {
      const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}))
      for(const dpr of [1,1.5]){
        await cdp.send("Emulation.setDeviceMetricsOverride",{...viewport,mobile:false,deviceScaleFactor:dpr})
        const observed=await page.evaluate(()=>devicePixelRatio)
        assert.ok(Math.abs(observed-dpr)<0.001,"applied renderer DPI "+observed+" vs "+dpr)
        for(const zoom of [12.5,25,50,75,100,150,200,300,400,800]){
          await chooseZoom(page,zoom)
          const dimensions=await handles().evaluateAll(nodes=>nodes.map(node=>{
            const {width,height}=node.getBoundingClientRect()
            return {width,height}
          }))
          const grip=await page.getByRole("button",{name:"Rotate selection"}).boundingBox()
          const outline=await outlines().boundingBox()
          check("Rotation grip stays centred above the selection at DPR "+observed+" and zoom "+zoom,
            grip && Math.abs(grip.width-10)<0.1 && Math.abs(grip.height-10)<0.1 &&
            Math.abs(grip.x+grip.width/2-outline.x-outline.width/2)<0.3 && grip.y+grip.height<outline.y,
            {grip,outline},"10 × 10 CSS pixels above the outer edge")
          check("Rotated image handles at renderer DPR "+observed+" and zoom "+zoom,
            dimensions.length===8 && dimensions.every(b=>Math.abs(b.width-8)<0.1 && Math.abs(b.height-8)<0.1),
            dimensions,"eight 8 × 8 CSS pixel squares")
        }
      }
    } finally {await cdp.send("Emulation.clearDeviceMetricsOverride");await cdp.detach()}

  }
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
