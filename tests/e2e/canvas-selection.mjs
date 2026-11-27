import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {PNG} from "playwright-core/lib/utilsBundle"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stockMainMenuRaster,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",heading=main+"/heading"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const record=(action,extra={})=>evidence.checks.push({action,...extra})
async function open(){
  page=await editor.launch(path.join(directory,"canvas-selection-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function selection(ids){
  const expected=[...ids].sort()
  await until(async()=>{
    const selected=await page.locator('[data-instance-id][aria-selected=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId).sort())
    return JSON.stringify(selected)===JSON.stringify(expected)
  },"Selected "+ids.join(", "))
}
async function outline(id){
  await tree(id).click()
  const view=page.locator('.design-selection[data-owner="'+id+'"]')
  await view.waitFor()
  const box=await view.boundingBox()
  assert.ok(box && box.width>0 && box.height>0)
  return box
}
async function stroke(start,end,{add=false,cancel=false,plain=false}={}){
  if(!plain)await page.keyboard.down(add?"Shift":"Control")
  try{
    await page.mouse.move(start.x,start.y);await page.mouse.down()
    await page.mouse.move(end.x,end.y,{steps:4})
    evidence.step="Display live selection rectangle"
    await until(async()=>await page.locator(".design-marquee").count()===1,evidence.step)
    if(cancel)await page.keyboard.press("Escape")
  }finally{
    await page.mouse.up()
    if(!plain)await page.keyboard.up(add?"Shift":"Control")
  }
  await until(async()=>await page.locator(".design-marquee").count()===0,"Release selection gesture")
}
async function clickAt(point,key){
  await page.keyboard.down(key)
  try{await page.mouse.click(point.x,point.y)}finally{await page.keyboard.up(key)}
}
try{
  await open();const baseline=stockMainMenuRaster
  await until(async()=>await designRaster(page)===baseline,"Original stock raster")
  await tree(logo).click();const before=await lease.store()
  evidence.step="Return to the original Logo while Duplicate is publishing"
  const started=Date.now()
  await tree(logo).press("Control+d")
  await tree(logo).press("Enter")
  const copy=await until(async()=>{const state=await lease.store();return state.revision===before.revision+1 && state.history.at(-1).element},"Duplicate stock artwork")
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(before.revision+1),"Publish Duplicate")
  evidence.selectionAfterDuplicate={milliseconds:Date.now()-started,original:logo,copy,
    selected:await page.locator('[data-instance-id][aria-selected=true]').evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId))}
  assert.deepEqual(evidence.selectionAfterDuplicate.selected,[logo],evidence.step)
  record(evidence.step,evidence.selectionAfterDuplicate)
  const a=await outline(logo),b=await outline(copy)
  const left=Math.max(a.x,b.x),top=Math.max(a.y,b.y),right=Math.min(a.x+a.width,b.x+b.width),bottom=Math.min(a.y+a.height,b.y+b.height)
  assert.ok(right-left>20 && bottom-top>20)
  const point={x:(left+right)/2,y:(top+bottom)/2},from={x:point.x-8,y:point.y-8},to={x:point.x+8,y:point.y+8}
  const original=await lease.journal(),pixels=await designRaster(page)
  await tree(main).click()
  record("Two genuine overlapping independent image owners",{owners:[logo,copy]})
  await stroke(from,to,{add:true});await selection([logo,copy])
  assert.deepEqual(await lease.journal(),original);assert.equal(await designRaster(page),pixels)
  record("Marquee selects both intersecting image bounds without authoring")
  await clickAt(point,"Control");await selection([logo])
  await clickAt(point,"Control");await selection([logo,copy])
  record("Ctrl-click toggles only the frontmost owner")
  await tree(main).click()
  await clickAt(point,"Alt");await selection([copy])
  await clickAt(point,"Alt");await selection([logo])
  assert.deepEqual(await lease.journal(),original)
  record("Overlap cycle follows actual front-to-back order")
  await tree(copy).click({button:"right"})
  await page.getByRole("menuitem",{name:"Send to Back",exact:true}).click()
  const stacked=await until(async()=>{const s=await lease.store();return s.revision===before.revision+2 && s},"Reorder overlapping artwork")
  assert.equal(stacked.history.at(-1).command,"order-selection")
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(stacked.revision),"Present new paint order")
  await tree(main).click();await clickAt(point,"Alt");await selection([logo])
  await canvas().press("Control+z")
  const restored=await until(async()=>{const s=await lease.store();return s.revision===stacked.revision+1 && s},"Restore artwork order")
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(restored.revision),"Present restored order")
  assert.equal(await designRaster(page),pixels)
  assert.deepEqual(restored.overrides,JSON.parse(original).overrides)
  const restoredBytes=await lease.journal()
  record("Picking follows reordered paint and its Undo",{owner:copy,field:"core.order"})

  await tree(heading).click()
  await stroke(to,from,{add:true,cancel:true});await selection([heading])
  assert.deepEqual(await lease.journal(),restoredBytes)
  await stroke(to,from,{add:true});await selection([heading,logo,copy])
  record("Escape cancels a captured gesture and reverse additive selection retains the prior owner")
  const rect=await canvas().boundingBox()
  const blank={x:rect.x+rect.width*.55,y:rect.y+rect.height*.94}
  await stroke(blank,{x:blank.x+9,y:blank.y+5},{plain:true});await selection([main])
  await tree(copy).click();await tree(copy).press("ArrowUp")
  assert.deepEqual(await lease.journal(),restoredBytes)
  record("Empty marquee returns to the screen and tree keyboard navigation preserves the journal")
  await tree(main).click()
  await stroke(from,to,{add:true});await selection([logo,copy])
  await editor.close();await open();await selection([logo,copy])
  assert.deepEqual(await lease.journal(),restoredBytes);assert.equal(await designRaster(page),pixels)
  record("Reconnect restores the exact selected IDs, artwork pixels and journal")
  await tree(main).click();await button(page,"Add Element").click()
  async function publish(action,perform){
    const before=await lease.store()
    evidence.step=action
    await perform()
    const state=await until(async()=>{
      const next=await lease.store();assert.ok(next.revision<=before.revision+1)
      return next.revision===before.revision+1 && next
    },action)
    await until(async()=>await canvas().getAttribute("data-design-revision")===String(state.revision),"Paint "+action)
    return state
  }
  const group=(await publish("Insert clipping Container",()=>elementOption(page,"Container").click())).history.at(-1).element
  async function property(id,search){
    await tree(id).click();await page.getByRole("tab",{name:"Properties",exact:true}).click()
    await page.getByLabel("Search Properties").fill(search)
  }
  await property(copy,"Parent")
  const parent=page.getByRole("combobox",{name:"Parent",exact:true})
  await parent.click()
  await publish("Reparent cloned logo",()=>page.getByRole("option").and(page.locator('[title="'+group+'"]')).click())
  if(await tree(group).getAttribute("aria-expanded")==="false")await tree(group).locator(".disclosure").click()
  async function number(id,field,label,value){
    await property(id,label)
    const input=page.locator('[data-property-id="'+field+'"]:visible input').first()
    if(Number(await input.inputValue())===value)return
    await input.fill(String(value));await publish("Set "+field,()=>input.press("Enter"))
  }
  await number(group,"layout.x","Location",160);await number(group,"layout.y","Location",145)
  await number(copy,"layout.x","Location",86);await number(copy,"layout.y","Location",62)
  await number(group,"transform.rotation","Rotation",20)
  async function clipped(value){
    await property(group,"Clip content")
    const clip=page.getByRole("checkbox",{name:"Clip content",exact:true})
    assert.notEqual(await clip.getAttribute("aria-checked"),String(value))
    await publish("Clip content "+value,()=>clip.click())
  }
  async function capturePixels(){
    const png=await canvas().evaluate(node=>node.toDataURL("image/png").split(",")[1])
    return PNG.sync.read(Buffer.from(png,"base64"))
  }
  async function outerFrame(){
    await tree(copy).click()
    const selected=page.locator('.design-selection[data-owner="'+copy+'"]')
    const frame=await selected.evaluate(node=>{
      const style=getComputedStyle(node),box=node.getBoundingClientRect()
      const matrix=new DOMMatrix(style.transform)
      const center={x:box.left+box.width/2,y:box.top+box.height/2}
      const grips=[...node.querySelectorAll("[data-resize-handle]")].map(handle=>{
        const [horizontal,vertical]=handle.dataset.resizeHandle.split(",").map(Number)
        const {left,top,width,height}=handle.getBoundingClientRect()
        const expected=matrix.transformPoint({x:horizontal*parseFloat(style.width)/2,y:vertical*parseFloat(style.height)/2})
        return {x:left+width/2,y:top+height/2,width,height,expectedX:center.x+expected.x,expectedY:center.y+expected.y}
      })
      return {box:box.toJSON(),grips}
    })
    assert.equal(frame.grips.length,8)
    for(const grip of frame.grips){
      assert.ok(Math.abs(grip.x-grip.expectedX)<.25 && Math.abs(grip.y-grip.expectedY)<.25,
        "Every resize grip is centred on the transformed layout outline")
      assert.ok(Math.abs(grip.width-8)<.25 && Math.abs(grip.height-8)<.25,
        "The parent transform does not scale the resize grips")
    }
    return frame
  }
  const free=await capturePixels()
  const freeFrame=await outerFrame()
  await clipped(true)
  const clippedFrame=await outerFrame()
  assert.deepEqual(clippedFrame,freeFrame,"The clip changes painted and pickable pixels without cutting the outer resize frame")
  record("Transformed child retains its layout outline and all eight grips through ancestor clipping",{owner:copy,clippedFrame})
  const masked=await capturePixels(),box=await canvas().boundingBox()
  assert.deepEqual([masked.width,masked.height],[free.width,free.height])
  // Find a patch of the real TXD artwork removed by this Container's clip.
  // Require the entire test rectangle to lie inside the changed raster.
  let patch
  for(let y=8;y<free.height-10 && !patch;y+=3){
    for(let x=8;x<free.width-10 && !patch;x+=3){
      let differs=true
      for(let dy=0;dy<9 && differs;dy++)for(let dx=0;dx<9 && differs;dx++){
        const offset=((y+dy)*free.width+x+dx)*4
        differs=[0,1,2].some(channel=>Math.abs(free.data[offset+channel]-masked.data[offset+channel])>10)
      }
      if(differs)patch={x,y}
    }
  }
  assert.ok(patch,"Transformed child has a genuinely clipped patch of stock artwork")
  const at=(dx,dy)=>({x:box.x+(patch.x+dx)*box.width/free.width,y:box.y+(patch.y+dy)*box.height/free.height})
  async function probe(expect){
    await tree(main).click()
    const bytes=await lease.journal()
    await stroke(at(1,1),at(8,8),{add:true})
    assert.equal(await tree(copy).getAttribute("aria-selected"),String(expect))
    assert.deepEqual(await lease.journal(),bytes)
  }
  await probe(false)
  await clipped(false)
  await probe(true)
  record("The same transformed artwork patch enters the marquee only while visibly outside its Container",{owner:copy,field:"layout.overflow",patch})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"canvas-selection-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
