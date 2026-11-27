import assert from "node:assert/strict"
import {measureElementRow} from "./element-row-geometry.mjs"
import {checkCanonicalBranch,checkRejectedTreeMoves} from "./element-hierarchy.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], main="MENUPAGE_START_MENU"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence), lease=privateAuthoringLease(output,"element-tree-insertion")
let page

async function rejectMixedOwnerDrop(tree,target){
  const row=id=>tree.locator('[data-instance-id="'+id+'"]')
  const part=main+"/backdrop/image",movable=main+"/entry/1"
  const backdrop=row(main+"/backdrop"),source=row(movable),destination=row(target)
  const saved=await lease.journal()
  if(await row(main).getAttribute("aria-expanded")==="false")await row(main).locator(".disclosure").click()
  const expandBackdrop=await backdrop.getAttribute("aria-expanded")==="false"
  if(expandBackdrop)await backdrop.locator(".disclosure").click()
  try{
    assert.equal(await source.getAttribute("draggable"),"true")
    assert.equal(await row(part).getAttribute("draggable"),"false")
    await source.click()
    await row(part).click({modifiers:["Control"]})
    const selected=()=>tree.getByRole("treeitem",{selected:true})
      .evaluateAll(rows=>rows.map(item=>item.dataset.instanceId).sort())
    const expected=[part,movable].sort()
    assert.deepEqual(await selected(),expected)

    const trace=await tree.evaluateHandle(element=>{
      const events=[]
      const types=["pointerdown","dragstart","drop"]
      function record(event){events.push(event)}
      for(const type of types)element.addEventListener(type,record,true)
      return {
        read:()=>events.map(event=>({type:event.type,owner:event.target.closest("[data-instance-id]")?.dataset.instanceId,
          trusted:event.isTrusted,cancelled:event.defaultPrevented})),
        stop:()=>{for(const type of types)element.removeEventListener(type,record,true)},
      }
    })
    let events
    try{
      await source.locator(".element-name").dragTo(destination.locator(".element-name"))
      events=await trace.evaluate(value=>value.read())
    }finally{
      await trace.evaluate(value=>value.stop());await trace.dispose()
    }
    assert.ok(events.some(event=>event.type==="pointerdown" && event.owner===movable && event.trusted),JSON.stringify(events))
    assert.deepEqual(events.filter(event=>event.type==="dragstart"),[
      {type:"dragstart",owner:movable,trusted:true,cancelled:true},
    ])
    assert.equal(events.some(event=>event.type==="drop"),false)
    assert.equal(await tree.locator('[data-slot="tree-drag-line"]').count(),0)
    assert.deepEqual(await selected(),expected,"Reject the batch without dropping its protected member")
    assert.deepEqual(await lease.journal(),saved)
    return {action:"Reject a mixed hierarchy drop containing a protected internal part",owners:expected,target,events}
  }finally{
    if(expandBackdrop)await backdrop.locator(".disclosure").click()
  }
}

try{
  page=await editor.launch(path.join(path.dirname(output),"tree-insertion-profile"))
  await lease.connect(page)
  const original=await lease.store(), bytes=await lease.journal()
  const containers=original.history.filter(entry=>entry.command==="insert" && entry.after?.["core.instance"]?.preset==="container")
  const buttons=original.history.filter(entry=>entry.command==="insert" && entry.after?.["core.instance"]?.preset==="button")
  assert.equal(containers.length,15)
  assert.equal(buttons.length,2)
  const [first,last]=buttons.map(entry=>entry.element)
  const browser=page.locator(".elements-browser"), tree=browser.getByRole("tree",{name:"Elements"})
  const row=id=>page.locator('.elements-browser [data-instance-id="'+id+'"]')
  const normalized=JSON.parse(await fs.readFile(path.join(path.dirname(output),"expected-hierarchy.json"),"utf8"))
  assert.equal(normalized.revision,original.revision)
  evidence.checks.push(await checkCanonicalBranch(tree,normalized,main))
  evidence.checks.push(...await checkRejectedTreeMoves(page,tree,lease,normalized,main))
  evidence.checks.push(await rejectMixedOwnerDrop(tree,containers[0].element))
  assert.deepEqual(await lease.journal(),bytes)
  let parent=main
  for(const entry of [...containers,buttons[0]]){
    assert.equal(entry.after["core.instance"].parent,parent)
    if(await row(parent).getAttribute("aria-expanded")==="false")await row(parent).locator(".disclosure").click()
    parent=entry.element
  }
  assert.equal(buttons[1].after["core.instance"].parent,containers.at(-1).element)
  await row(last).press("Enter")
  await row(last).and(tree.locator('[aria-selected="true"]')).waitFor({timeout:3000})
  const viewport=browser.locator('[data-slot="scroll-area-viewport"]')
  assert.equal(await viewport.count(),1)
  const fullPath=await row(last).getAttribute("title")
  assert.ok(fullPath.split(" / ").length>=17,fullPath)
  async function inspectLine(virtual,action){
    await row(last).press("Control+Shift+d")
    await page.keyboard.press("ArrowUp")
    await tree.locator('[data-slot="tree-drag-line"]').waitFor()
    const metrics=await row(first).evaluate(node=>{
      const tree=node.closest('[role="tree"]'), view=tree.closest('[data-slot="scroll-area-viewport"]')
      const bounds=node.getBoundingClientRect(), line=tree.querySelector('[data-slot="tree-drag-line"]').getBoundingClientRect()
      const indent=parseFloat(getComputedStyle(node.querySelector(".element-row")).paddingInlineStart)
      return {level:Number(node.getAttribute("aria-level")), position:Number(node.getAttribute("aria-posinset")),
        siblings:Number(node.getAttribute("aria-setsize")), rowX:bounds.left, rowTop:bounds.top, rowBottom:bounds.bottom,
        rowRight:bounds.right, lineX:line.left, lineY:line.top, lineRight:line.right, indent,
        width:view.clientWidth, scrollWidth:view.scrollWidth, total:Number(tree.dataset.logicalCount),
        mounted:tree.querySelectorAll('[role="treeitem"]').length}
    })
    assert.equal(metrics.level,17)
    assert.equal(metrics.siblings,2)
    assert.equal(metrics.position,1)
    assert.ok(metrics.indent>0 && metrics.indent<=16*18)
    assert.ok(Math.abs(metrics.lineX-metrics.rowX-metrics.indent)<=2,JSON.stringify(metrics))
    assert.ok(Math.abs(metrics.lineRight-metrics.rowRight)<=2)
    assert.ok(Math.min(Math.abs(metrics.lineY-metrics.rowBottom),Math.abs(metrics.lineY-metrics.rowTop))<=2)
    assert.ok(metrics.scrollWidth<=metrics.width+1)
    assert.equal(metrics.mounted<metrics.total,virtual)
    await page.keyboard.press("Escape")
    assert.deepEqual(await lease.journal(),bytes)
    evidence.checks.push({action,...metrics})
    return metrics
  }
  const ownerRows=[
    await measureElementRow(row(containers.at(-1).element),"Container","folder"),
    await measureElementRow(row(first),"Button","mouse-pointer-click"),
  ]
  evidence.checks.push({action:"Authored Container and Button row geometry",rows:ownerRows})
  const initial=await inspectLine(false,"Nested sibling insertion")
  async function resizePane(offset){
    const pane=page.locator('.elements-browser [data-slot="scroll-area-viewport"]')
    const separator=page.getByRole("separator",{name:"Resize Elements pane"})
    const bounds=await separator.boundingBox(), start=await pane.evaluate(node=>node.clientWidth)
    assert.ok(bounds)
    const x=bounds.x+bounds.width/2, y=bounds.y+bounds.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+offset,y,{steps:8})
    await page.mouse.up()
    await until(async()=>Math.abs(await pane.evaluate(node=>node.clientWidth)-start)>20,"Elements pane resized")
  }
  await resizePane(95)
  const wide=await inspectLine(false,"Wider Elements pane")
  assert.ok(wide.width>initial.width && wide.indent>=initial.indent)
  await resizePane(-140)
  const narrow=await inspectLine(false,"Narrower Elements pane")
  assert.ok(narrow.width<wide.width && narrow.indent<wide.indent)

  await browser.getByRole("textbox",{name:"Search Elements"}).fill("Screen")
  // Search starts at the first match. Reach the deep matching owner through
  // the viewport so a virtual row can mount before focus or drag targets it.
  await viewport.hover()
  while(!await row(last).count()){
    const bounds=await viewport.evaluate(node=>({offset:node.scrollTop, maximum:node.scrollHeight-node.clientHeight}))
    assert.ok(bounds.offset<bounds.maximum,"The matching deep sibling is reachable by scrolling")
    await page.mouse.wheel(0,300)
    await until(async()=>await viewport.evaluate((node,offset)=>node.scrollTop>offset, bounds.offset),"Wheel advanced the virtual list")
  }
  assert.equal(await row(last).getAttribute("title"),fullPath)
  await inspectLine(true,"Filtered virtual insertion")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  const targetBounds=await row(first).boundingBox()
  assert.ok(targetBounds)
  await row(last).dragTo(row(first),{targetPosition:{x:targetBounds.width/2,y:1}})
  const moved=await until(async()=>{const record=await lease.store();return record.revision===original.revision+1 && record},"Drop in the measured sibling slot")
  assert.equal(moved.history.at(-1).command,"hierarchy")
  await until(async()=>await row(last).getAttribute("aria-posinset")==="1","Published sibling order")
  assert.equal(await row(last).getAttribute("aria-level"),"17")
  await button(page,"Undo").click()
  await until(async()=>await row(last).getAttribute("aria-posinset")==="2","Undo restores sibling order")
  assert.deepEqual((await lease.store()).overrides,original.overrides)
  await button(page,"Redo").click()
  await until(async()=>await row(last).getAttribute("aria-posinset")==="1","Redo restores authored order")
  const saved=await lease.journal()
  await editor.close()
  page=await editor.launch(path.join(path.dirname(output),"tree-insertion-profile"))
  await lease.connect(page)
  assert.deepEqual(await lease.journal(),saved)
  for(const id of [main,...containers.map(entry=>entry.element)]){
    if(await row(id).getAttribute("aria-expanded")==="false")await row(id).locator(".disclosure").click()
  }
  assert.equal(await row(last).getAttribute("aria-posinset"),"1")
  assert.equal(await row(last).getAttribute("title"),fullPath)
  await row(last).press("Enter")
  const properties=page.getByRole("region",{name:"Selected properties"})
  await properties.getByLabel("Search Properties").fill("Visual Order")
  assert.equal(await properties.getByLabel("Visual Order",{exact:true}).inputValue(),"0")
  await button(properties,"Reset Visual Order to Creation Defaults").click()
  await until(async()=>await row(last).getAttribute("aria-posinset")==="2","Creation order restored")
  assert.equal(await row(last).getAttribute("aria-level"),"17")
  const reset=await lease.store()
  assert.equal(reset.history.at(-1).command,"reset")
  assert.equal(reset.history.at(-1).field,"core.order")
  assert.deepEqual(reset.overrides,original.overrides)
  evidence.checks.push({action:"Move, Undo, Redo, reopen and reset deep sibling order",revision:moved.revision,resetRevision:reset.revision,fullPath})

  // On the last sibling a drop in the label area reorders within this
  // container. Only a drop on an actual ancestor guide reparents the element.
  const lastBounds=await row(last).evaluate(node=>({height:node.getBoundingClientRect().height,
    indent:parseFloat(getComputedStyle(node.querySelector(".element-row")).paddingInlineStart)}))
  async function dropBelow(x,label){
    const before=await lease.store()
    // At the viewport edge the driver can scroll the target between mouse-down
    // and its first movement. Center both siblings before starting the drag.
    await row(last).evaluate(node=>node.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}))
    const bounds=await row(first).evaluate(node=>{
      const row=node.getBoundingClientRect(), viewport=node.closest('[data-slot="scroll-area-viewport"]').getBoundingClientRect()
      return {top:row.top,bottom:row.bottom,viewTop:viewport.top,viewBottom:viewport.bottom}
    })
    assert.ok(bounds.top>=bounds.viewTop && bounds.bottom<=bounds.viewBottom,"Both siblings are in the scroll viewport")
    await row(first).dragTo(row(last),{targetPosition:{x,y:lastBounds.height-2}})
    const record=await until(async()=>{const value=await lease.store();return value.revision===before.revision+1 && value},label)
    await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(record.revision),"Published "+label)
    const snapshot=record.history.at(-1).after
    return {...snapshot.children,[main]:snapshot["core.order"]}
  }
  const firstPath=await row(first).getAttribute("title")
  const peerDrop=await dropBelow(lastBounds.indent+20,"Drop below the last deep sibling")
  assert.deepEqual(peerDrop[containers.at(-1).element],[last,first])
  assert.equal(await row(first).getAttribute("aria-level"),"17")
  await button(page,"Undo").click()
  await until(async()=>await row(first).getAttribute("aria-posinset")==="1","Undo the label drop")
  async function checkGuide(x,expectedParent){
    const indent=await row(last).evaluate(node=>parseFloat(getComputedStyle(node.querySelector(".element-row")).paddingInlineStart))
    assert.ok(x<indent,JSON.stringify({x,indent}))
    const children=await dropBelow(x,"Drop on a visible ancestor guide")
    assert.ok(!children[containers.at(-1).element].includes(first))
    assert.notEqual(await row(first).getAttribute("title"),firstPath)
    const parent=Object.keys(children).find(id=>children[id].includes(first))
    assert.equal(parent,expectedParent)
    await button(page,"Undo").click()
    await until(async()=>await row(first).getAttribute("aria-level")==="17","Undo ancestor drop")
    assert.deepEqual((await lease.store()).overrides,original.overrides)
    evidence.checks.push({action:"Drop below a deep sibling on a visible ancestor guide",lastBounds,x,indent,parent})
  }
  // At the narrow width the scrollbar can leave only the Screen guide and its child guide.
  if(lastBounds.indent<3*18){
    await checkGuide(1.5*18,main)
    await resizePane(2*18)
  }
  await checkGuide(2.5*18,containers[0].element)
  async function insert(parent,preset){
    await row(parent).click()
    await button(page,"Add Element").click()
    const before=await lease.store()
    await elementOption(page,preset).click()
    return until(async()=>{
      const state=await lease.store(),entry=state.history[state.cursor-1]
      return state.revision===before.revision+1 && entry?.command==="insert" && entry.element
    },"Insert "+preset+" in "+parent)
  }
  const empty=await insert(main,"Container")
  const emptyBytes=await lease.journal()
  const disclosure=row(empty).locator(".disclosure")
  if(await row(empty).getAttribute("aria-expanded")==="true")await disclosure.click()
  assert.equal(await row(empty).getAttribute("aria-expanded"),"false")
  await disclosure.click()
  assert.equal(await row(empty).getAttribute("aria-expanded"),"true")
  assert.deepEqual(await lease.journal(),emptyBytes)
  const child=await insert(empty,"Text")
  assert.equal((await lease.store()).overrides[child]["core.instance"].parent,empty)
  assert.equal(await row(child).getAttribute("aria-level"),"3")
  await button(page,"Undo").click();await row(child).waitFor({state:"detached"})
  await button(page,"Undo").click();await row(empty).waitFor({state:"detached"})
  assert.deepEqual((await lease.store()).overrides,original.overrides)
  evidence.checks.push({action:"Expand an empty Container, insert its first child and undo both creations",empty,child})
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  evidence.editor=await editorFailure(page).catch(String)
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed"}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
