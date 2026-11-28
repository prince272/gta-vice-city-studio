import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {numericJourney,selectorJourney} from "./geometry-field-journeys.mjs"
import {button, chooseZoom, designRaster, editorFailure, expectedNumber, stoppedEditor, trackedEdits, until, privateAuthoringLease} from "./stopped-editor.mjs"

const output = process.argv[2]
const profile = path.join(path.dirname(output), "placement-profile")
const evidence = {outcome:"Failed", gameplaySessionsStarted:null, checks:[]}
const editor = stoppedEditor(evidence)
const main = "MENUPAGE_START_MENU"
const owners = [
  {id:main+"/image/vc_logo", x:27, y:8, mode:"Explicit", options:["Explicit"]},
  {id:main+"/entry/0", x:320, y:170, mode:"Explicit", options:["Automatic","Explicit"]},
  {id:main+"/entry/1", x:320, y:199, mode:"Automatic", options:["Automatic","Explicit"]},
  {id:main+"/entry/2", x:320, y:228, mode:"Automatic", options:["Automatic","Explicit"]},
]
const optionsId = owners[2].id
const lease=privateAuthoringLease(output,"main-menu-placement"), {journal,store}=lease
const edits=trackedEdits(evidence,store)
let page, baseline, selected
const treeRow = id => page.locator('[data-instance-id="'+id+'"]')
const canvas = () => page.locator("canvas.design-surface")
const panel = () => page.getByRole("region",{name:"Selected properties"})
const placement = () => panel().getByRole("combobox",{name:"Placement",exact:true})
const axis = name => panel().getByLabel(name,{exact:true})
const resetButton = name => button(panel(), "Reset "+name+" to Original")

async function openSession(reopen=false) {
  page = await editor.launch(profile)
  await lease.connect(page)
  if (await treeRow(main).getAttribute("aria-expanded")==="false") await treeRow(main).locator(".disclosure").click()
}

async function select(id) {
  await treeRow(id).click()
  selected = id
  await placement().waitFor()
}
async function reopenOwner() {
  await editor.close()
  await openSession(true)
  assert.equal(await treeRow(selected).getAttribute("aria-selected"),"true")
}

const action = (label,perform,historyStep) => edits.action(selected,label,perform,historyStep)

async function axes(mode, x, y) {
  await until(async () => (await placement().innerText()).trim()===mode,"Placement "+mode)
  for (const [name,value,editable] of [["X",x,mode!=="Automatic"],["Y",y,mode==="Explicit"]]) {
    const field = panel().locator('[data-property-id="layout.'+name.toLowerCase()+'"]')
    const input = field.locator('[data-slot="number-field-input"]')
    await field.waitFor()
    assert.equal(await input.count(),editable ? 1 : 0)
    await until(async () => (await axis(name).evaluate(node =>
      node.tagName==="OUTPUT" ? node.textContent.trim() : node.value))===expectedNumber(value),name+" = "+value)
    if (editable) assert.ok(await input.isEditable())
    assert.match(await field.innerText(),/\bpx\b/i)
  }
}

async function choose(mode) {
  const saved=await action("Select "+mode,async () => {
    await placement().click()
    await page.getByRole("option",{name:mode,exact:true}).click()
  })
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(saved.revision) &&
    (await placement().innerText()).trim()===mode,"published Placement "+mode)
}
async function setAxis(name,value) {
  return action("Set "+name+" = "+value,async () => {
    const field = axis(name).and(page.locator("input"))
    await field.fill(String(value))
    await field.press("Enter")
    await field.press("Tab")
  })
}
const reset = name => action("Reset "+name,()=>resetButton(name).click())
const undo = () => action("Undo",()=>button(page,"Undo").click(),-1)
const redo = () => action("Redo",()=>button(page,"Redo").click())

const zoom = percent => chooseZoom(page,percent)
const raster = () => designRaster(page)

async function optionsPainted(x,y) {
  await page.locator('canvas.design-surface[data-options-x="'+x+'"][data-options-y="'+y+'"]').waitFor()
}
async function ink(y) {
  return canvas().evaluate((node,y) => {
    const top = Math.floor(y*node.height/448), height=Math.floor(28*node.height/448)
    const pixels = node.getContext("2d").getImageData(0,top,node.width,height).data
    let left=node.width, right=-1, count=0
    for (let i=0;i<pixels.length;i+=4) {
      if (pixels[i]>248 && Math.abs(pixels[i+1]-150)<5 && Math.abs(pixels[i+2]-225)<5) {
        const px=(i/4)%node.width
        left=Math.min(left,px)
        right=Math.max(right,px)
        count++
      }
    }
    return {left,right,count,height:node.height,zoom:Number(node.dataset.zoom),displayedWidth:node.getBoundingClientRect().width}
  },y)
}
async function compareAtZoom(percent,originalX,y,newX,commit) {
  await zoom(percent)
  await optionsPainted(originalX,y)
  const original=await ink(y)
  assert.ok(original.count>10)
  const before=await journal()
  await axis("X").fill(String(newX))
  await optionsPainted(newX,y)
  const moved=await ink(y)
  const expected=(newX-originalX)*original.height/480
  assert.ok(moved.count>10 && Math.abs((moved.left-original.left)-expected)<2 && Math.abs((moved.right-original.right)-expected)<2,
    JSON.stringify({original,moved,expected}))
  assert.deepEqual(await journal(),before)
  if (commit) {
    await action("Commit previewed X = "+newX,async()=>{
      await axis("X").press("Enter")
      await axis("X").press("Tab")
    })
  } else {
    await axis("X").press("Escape")
    await optionsPainted(originalX,y)
    assert.deepEqual(await ink(y),original)
    assert.deepEqual(await journal(),before)
  }
  evidence.checks.push({owner:selected,action:"Painted X and unchanged Y",percent,original,moved,commit})
}

async function optionsLifecycle(x,y) {
  const raw=await journal()
  const before=await raster()
  await axis("X").fill("17001")
  await axis("X").press("Tab")
  assert.equal(await axis("X").inputValue(),"17001")
  assert.equal(await axis("X").getAttribute("aria-invalid"),"true")
  const errorId=await axis("X").getAttribute("aria-describedby")
  assert.match(await page.evaluate(ids=>ids.split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(" "),errorId),/16384/)
  assert.equal(await raster(),before)
  await axis("X").press("Escape")
  await axes("Explicit",x,y)
  assert.deepEqual(await journal(),raw)
  await compareAtZoom(50,x,y,367.5,false)
  await compareAtZoom(75,x,y,363.25,true)
  await optionsPainted(363.25,y)
  const afterCommit=await raster()
  await editor.close()
  await openSession(true)
  assert.equal(await treeRow(selected).getAttribute("aria-selected"),"true")
  await axes("Explicit",363.25,y)
  assert.equal(await canvas().getAttribute("data-zoom"),"0.75")
  assert.equal(await raster(),afterCommit)

  await reset("Location X")
  await optionsPainted(x,y)
  assert.equal(await raster(),before)
  await undo()
  await optionsPainted(363.25,y)
  assert.equal(await raster(),afterCommit)
  await redo()
  await optionsPainted(x,y)
  assert.equal(await raster(),before)
  const afterReset=await journal()
  await editor.close()
  await openSession(true)
  await axes("Explicit",x,y)
  assert.equal(await raster(),before)
  assert.deepEqual(await journal(),afterReset)
  evidence.checks.push({owner:selected,action:"Scoped X Reset, Undo, Redo and reopen",before,afterCommit,reset:await raster(),y})

  await setAxis("X",0)
  await setAxis("Y",0)
  await axes("Explicit",0,0)
  await optionsPainted(0,0)
  await choose("Automatic")
  await axes("Automatic",320,199)
  await optionsPainted(320,199)
  await choose("Explicit")
  await axes("Explicit",0,0)
  await optionsPainted(0,0)
  await reset("Location X")
}

async function originalSettings(owner) {
  const raw=await journal()
  const group=button(panel(),"Original Settings")
  if (await group.getAttribute("aria-expanded")!=="true") await group.click()
  const stock="X "+owner.x+" · Y "+owner.y+" px"
  const fields=owner.id===owners[0].id ? {"source.placement":stock} : {
    "source.placementRule":owner.mode,
    "source.declaredLocation":owner.mode==="Automatic" ? "X 0 · Y 0 px" : stock,
    "source.evaluatedLocation":stock,
    "source.hitPolicy":"Source row band",
  }
  for (const [id,value] of Object.entries(fields)) {
    assert.equal(await panel().locator('[data-property-id="'+id+'"] dd').innerText(),value)
    evidence.checks.push({id:"original-source-value",owner:owner.id,field:id,value})
  }
  assert.deepEqual(await journal(),raw)
}

async function exercise(owner) {
  const {id,x,y,mode,options} = owner
  await select(id)
  await axes(mode,x,y)
  const order=await panel().locator('[data-property-id^="layout."]').evaluateAll(nodes=>nodes.map(n=>n.dataset.propertyId))
  const at=order.indexOf("layout.placement")
  assert.ok(at>=0)
  assert.deepEqual(order.slice(at,at+3),["layout.placement","layout.x","layout.y"])
  assert.equal(await placement().isDisabled(),options.length===1)
  if (options.length>1) {
    const before=await journal()
    await placement().click()
    const names=await page.getByRole("option").allTextContents()
    assert.deepEqual(names.map(label=>label.trim()).sort(),[...options].sort())
    await page.keyboard.press("Escape")
    assert.deepEqual(await journal(),before)
  }
  evidence.checks.push({owner:id,action:"Stock controls and available options",mode,options,x,y})
  if (mode==="Automatic") await choose("Explicit")
  await axes("Explicit",x,y)
  await setAxis("Y",y+37)
  await axes("Explicit",x,y+37)
  await originalSettings(owner)
  if (id===optionsId) {
    await optionsPainted(x,y+37)
    await optionsLifecycle(x,y+37)
  } else {
    const before=await raster()
    await setAxis("X",x+44)
    await axes("Explicit",x+44,y+37)
    const after=await until(async()=>{const v=await raster();return v!==before && v},"Design horizontal movement")
    await reset("Location X")
    await axes("Explicit",x,y+37)
    await until(async()=>await raster()===before,"restored Design X")
    evidence.checks.push({owner:id,action:"Scoped X Reset preserves Y",before,after,y:y+37})
  }
  await reset("Location Y")
  await axes("Explicit",x,y)
  if (id===owners[1].id) {
    await choose("Automatic")
    await axes("Automatic",320,100)
    await optionsPainted(320,129)
    await reset("Placement")
  } else if (mode==="Automatic") {
    await reset("Placement")
  }
  await axes(mode,x,y)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(edits.revision),"Paint the restored placement")
  assert.deepEqual((await store()).overrides,baseline.overrides)
  const geometry=["control","effective-value","setter","single-commit","scoped-reset","sibling-preserved",...(id!==owners[0].id ? ["derived"] : [])]
  evidence.checks.push({
    id:"property-observations",owner:id,field:"layout.placement",listedOptions:options,options,
    verified:options.length===1 ? ["control","effective-value"] :
      ["control","effective-value","setter","single-commit","scoped-reset","dependent-fields","derived","cancel"],
  },{
    id:"property-observations",owner:id,field:"layout.x",
    verified:[...geometry,"design",...(id===optionsId ? ["preview","invalid-recovery","cancel","undo-redo","reopen"] : [])],
  },{
    id:"property-observations",owner:id,field:"layout.y",
    verified:[...geometry,...(id===optionsId ? ["design","reopen"] : [])],
  })
  if (mode==="Automatic") await choose("Explicit")
  // Stock caption outlines measure rasterized glyphs, whose edges can round
  // to a different backing pixel at the current zoom and display scale.
  const journey={page:()=>page,owner:id,act:action,reopen:reopenOwner,evidence,lease,
    previewTolerance:id===owners[0].id?undefined:1}
  for (const [name,original,sibling] of [["X",x,"Y"],["Y",y,"X"]]) {
    await numericJourney({...journey,name,sibling,original,property:"layout."+name.toLowerCase(),
      resetLabel:"Location "+name,invalid:"17001"})
  }
  if (mode==="Automatic") await reset("Placement")
  if (options.length>1) {
    const alternate=mode==="Automatic" ? "Explicit" : "Automatic"
    await selectorJourney({...journey,name:"Placement",property:"layout.placement",original:mode,changed:alternate,
      choose:async next=>{
        await choose(next)
        if (next==="Explicit") await setAxis("X",x+43)
      },
      inspect:async next=>{
        const effectiveX=next===alternate && next==="Explicit" ? x+43 : x
        const effectiveY=next===alternate && next==="Automatic" ? 100 : y
        await axes(next,effectiveX,effectiveY)
        return {x:effectiveX,y:effectiveY,mode:next}
      }})
    if (mode==="Automatic") {
      await choose("Explicit")
      await reset("Location X")
      await reset("Placement")
    }
  }
  assert.deepEqual((await store()).overrides,baseline.overrides)
}

async function automaticDependencies() {
  const start=owners[1],options=owners[2],quit=owners[3]
  await select(start.id)
  await setAxis("X",381)
  await setAxis("Y",193)
  await select(options.id)
  await axes("Automatic",381,222)
  await optionsPainted(381,222)
  await select(quit.id)
  await axes("Automatic",381,251)
  await select(start.id)
  await reset("Location X")
  await reset("Location Y")
  await select(options.id)
  await axes("Automatic",320,199)
  assert.deepEqual((await store()).overrides,baseline.overrides)
  evidence.checks.push({owner:options.id,action:"Automatic rows follow their predecessor on both axes",revision:edits.revision})
}

async function dragStockRows(){
  const rows=owners.slice(1)
  const measureRows=()=>Promise.all(rows.map(row=>ink(row.y)))
  for(const [owner,delta] of [[rows[0],42],[rows[1],-42]]){
    await select(owner.id)
    await axes(owner.mode,owner.x,owner.y)
    const original=await measureRows(), originalRaster=await raster(), originalJournal=await journal()
    assert.ok(original.every(row=>row.count>10),"All three stock captions have identifiable painted ink")
    const outline=page.locator('.design-selection[data-owner="'+owner.id+'"]')
    await outline.waitFor()
    const box=await outline.boundingBox(),view=await canvas().boundingBox()
    assert.ok(box && view,"The selected caption has a resolved canvas outline")
    const grab=await canvas().evaluate((node,box)=>{
      const view=node.getBoundingClientRect(),scaleX=node.width/view.width,scaleY=node.height/view.height
      const left=Math.max(0,Math.floor((box.x-view.x)*scaleX)),top=Math.max(0,Math.floor((box.y-view.y)*scaleY))
      const right=Math.min(node.width,Math.ceil((box.x+box.width-view.x)*scaleX))
      const bottom=Math.min(node.height,Math.ceil((box.y+box.height-view.y)*scaleY))
      const width=right-left, height=bottom-top
      if(width<=0 || height<=0)return null
      const {data}=node.getContext("2d").getImageData(left,top,width,height)
      let best=null, nearest=Infinity
      for(let i=0;i<data.length;i+=4){
        if(data[i]!==255 || data[i+1]!==150 || data[i+2]!==225 || data[i+3]!==255)continue
        const dx=(i/4)%width+0.5,dy=Math.floor(i/4/width)+0.5
        const distance=(dx-width/2)**2+(dy-height/2)**2
        if(distance<nearest){
          nearest=distance
          best={x:view.x+(left+dx)/scaleX,y:view.y+(top+dy)/scaleY}
        }
      }
      return best
    },box)
    assert.ok(grab,"The drag starts on visible stock caption ink")
    const scale=view.height/480
    const moving=rows.indexOf(owner)
    const frames=[]
    let held=false
    try{
      await page.mouse.move(grab.x,grab.y)
      await page.mouse.down()
      held=true
      evidence.dragProbe={owner:owner.id,grab,box,view,original}
      for(const distance of [delta/2,delta]){
        evidence.step="Preview drag of "+owner.id+" at "+distance+" design px"
        await page.mouse.move(grab.x+distance*scale,grab.y,{steps:4})
        const next=await until(async()=>{
          const actual=await measureRows(),shift=distance*original[moving].height/480
          evidence.dragProbe.measured={distance,expectedShift:shift,actual}
          return Math.abs(actual[moving].left-original[moving].left-shift)<2 && actual
        },evidence.step)
        frames.push(next)
        evidence.dragPreview={owner:owner.id,original,frames}
        for(const [i,peer] of rows.entries()){
          if(peer!==owner)assert.deepEqual(next[i],original[i],peer.id+" stays fixed when dragging "+owner.id)
        }
        assert.deepEqual(await journal(),originalJournal,"Pointer movement leaves the journal untouched")
      }
      const saved=await action("Release a drag of the stock caption",()=>page.mouse.up())
      held=false
      await until(async()=>await canvas().getAttribute("data-design-revision")===String(saved.revision),"Publish the drag")
      const final=await measureRows(),finalRaster=await raster()
      for(const [i,peer] of rows.entries()){
        if(peer!==owner)assert.deepEqual(final[i],original[i],peer.id+" stays fixed after saving")
      }
      assert.ok(Math.abs(final[moving].left-frames.at(-1)[moving].left)<2,"The saved caption matches the drag preview")
      assert.equal(saved.history[saved.cursor-1].command,"move")
      await undo()
      await until(async()=>await raster()===originalRaster,"Undo restores all three stock positions")
      await redo()
      await until(async()=>await raster()===finalRaster,"Redo restores only the dragged position")
      const finalJournal=await journal()
      await reopenOwner()
      await until(async()=>await raster()===finalRaster,"Reopen retains the isolated result")
      assert.deepEqual(await journal(),finalJournal)
      evidence.checks.push({owner:owner.id,action:"Pointer drag moves only the grabbed stock caption",
        distance:delta,grab,original,frames,final,revision:saved.revision,undoRedo:true,reopened:true})
      delete evidence.dragPreview
      delete evidence.dragProbe
      await undo()
      await until(async()=>await raster()===originalRaster,"Restore the stock placement fixture")
      assert.deepEqual((await store()).overrides,baseline.overrides)
    }finally{
      if(held){
        await page.keyboard.press("Escape")
        await page.mouse.up()
      }
    }
  }
}

try {
  assert.equal(process.platform,"win32")
  await openSession()
  baseline=await edits.start()
  // Exercise stock geometry in the dedicated authoring fixture. Leave any
  // pre-existing held edit or user override available for inspection.
  for (const owner of owners) assert.equal(baseline.overrides[owner.id],undefined,"Expected stock QA placement for "+owner.id)
  if (process.argv[3]==="--publication-diagnostic") {
    evidence.scope="diagnostic"
    await select(optionsId)
    await axes("Automatic",320,199)
    await choose("Explicit")
    await setAxis("X",363)
    await optionsPainted(363,199)
    await reset("Location X")
    await reset("Placement")
    assert.deepEqual((await store()).overrides,baseline.overrides)
  } else {
    const sourceRaster=await raster()
    await dragStockRows()
    await automaticDependencies()
    for (const owner of owners) await exercise(owner)
    assert.equal(await raster(),sourceRaster)
    await treeRow(optionsId).dblclick()
    await page.locator('.documents [role="tab"][data-screen-id="MENUPAGE_OPTIONS"][aria-selected="true"]').waitFor()
    assert.equal((await store()).revision,edits.revision)
    evidence.checks.push({action:"Restored QA geometry and preserved Options Design navigation",revision:edits.revision,sourceRaster})
  }
  evidence.outcome="Passed"
  delete evidence.step
} catch (error) {
  evidence.failure=String(error).split("Browser logs:")[0]
  process.exitCode=1
  evidence.inspectorFailure=await editorFailure(page).catch(error=>({error:String(error)}))
  console.error(evidence.step,error)
  try {
    if (page?.isClosed()) await openSession(true)
    await edits.restoreFailedEdits(page)
  }
  catch (recovery) { evidence.recoveryFailure=String(recovery); console.error(recovery) }
} finally {
  try {
    await editor.close()
  } finally {
    const final=await store().catch(()=>undefined)
    evidence.finalRevision=final?.revision
    evidence.finalOverrides=final?.overrides
    await lease.close().catch(error=>{evidence.leaseError=String(error);process.exitCode=1})
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
