import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2]
const profile=path.join(path.dirname(output),"hierarchy-profile")
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-hierarchy")
const main="MENUPAGE_START_MENU"
const [start,options,quit]=[0,1,2].map(index=>main+"/entry/"+index)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const rank=()=>panel().getByLabel("Visual Order",{exact:true})
const order=async()=>JSON.parse(await canvas().getAttribute("data-visual-order"))
const focus=async()=>JSON.parse(await canvas().getAttribute("data-focus-order"))
const note=(action,details={})=>evidence.checks.push({action,...details})
async function connect(){
  page=await editor.launch(profile)
  await lease.connect(page)
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await canvas().waitFor()
}
async function inspect(id){
  await tree(id).click()
  await panel().getByLabel("Search Properties").fill("Visual Order")
}
async function traceDrag(){
  await page.evaluate(()=>{
    window.hierarchyDrag=[]
    for(const type of ["dragstart","dragover","drop","dragend"]){
      document.addEventListener(type,event=>{
        const row=event.target.closest("[data-instance-id]")
        const rect=row?.getBoundingClientRect()
        const entry={type,id:row?.dataset.instanceId,offset:rect && [event.clientX-rect.x,event.clientY-rect.y],
          tag:event.target.tagName,allowed:event.defaultPrevented,effect:event.dataTransfer?.dropEffect}
        if(window.hierarchyDrag.length<200)window.hierarchyDrag.push(entry)
      })
    }
  })
}
async function expectOrder(expected){
  await until(async()=>JSON.stringify(await order())===JSON.stringify(expected),"paint order")
  const ids=await page.locator('[data-owner-screen="'+main+'"]').evaluateAll(nodes=>nodes.map(node=>node.dataset.instanceId))
  assert.deepEqual(ids.filter(id=>expected.includes(id)),expected)
}
async function transaction(label,operation){
  evidence.step=label
  const before=await lease.store()
  await operation()
  const after=await until(async()=>{
    const next=await lease.store()
    assert.ok(next.revision<=before.revision+1)
    return next.revision===before.revision+1 && next
  },label)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"published hierarchy")
  assert.deepEqual(after.overrides,before.overrides)
  assert.deepEqual(after.originals,before.originals)
  assert.deepEqual(after.editor,before.editor)
  note(label,{revision:after.revision,order:await order()})
}
async function pick(expected){
  const box=await canvas().boundingBox()
  await page.mouse.click(box.x+box.width*.52,box.y+box.height*171/448)
  await until(async()=>await tree(expected).getAttribute("aria-selected")==="true","frontmost owner "+expected)
}
try{
  await connect()
  const original=await order(), traversal=await focus(), baseline=await lease.store()
  const changed=original.slice()
  const from=original.indexOf(options),to=original.indexOf(start)
  changed.splice(from,1)
  changed.splice(to,0,options)
  await expectOrder(original)
  const raster=await designRaster(page)
  await pick(options)
  await inspect(options)
  assert.equal(await rank().inputValue(),String(from))
  await rank().fill("1.25")
  await rank().press("Tab")
  assert.equal(await rank().getAttribute("aria-invalid"),"true")
  await rank().press("Escape")
  await rank().fill(String(to))
  await until(async()=>JSON.stringify(await order())===JSON.stringify(changed),"live preview")
  assert.notEqual(await designRaster(page),raster)
  await rank().press("Escape")
  await expectOrder(original)
  assert.deepEqual(await lease.store(),baseline)
  await transaction("Commit one Visual Order edit",async()=>{await rank().fill(String(to));await rank().press("Enter")})
  await expectOrder(changed)
  await pick(start)
  assert.deepEqual(await focus(),traversal)
  await inspect(options)
  await transaction("Reset Visual Order to Original",()=>button(panel(),"Reset Visual Order to Original").click())
  await expectOrder(original)
  assert.equal(await designRaster(page),raster)
  await transaction("Undo hierarchy reset",()=>button(page,"Undo").click())
  await expectOrder(changed)
  await editor.close()
  await connect()
  await expectOrder(changed)
  await inspect(options)
  assert.equal(await rank().inputValue(),String(to))
  await transaction("Redo reset after reopening",()=>button(page,"Redo").click())
  await expectOrder(original)
  await tree(quit).click()
  await tree(quit).press("Control+Shift+d")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Escape")
  await expectOrder(original)
  await transaction("Keyboard sibling move",async()=>{
    await tree(quit).press("Control+Shift+d")
    await page.keyboard.press("ArrowUp")
    await page.keyboard.press("ArrowUp")
    await page.keyboard.press("Enter")
  })
  const keyboard=await order()
  assert.notDeepEqual(keyboard,original)
  await expectOrder(keyboard)
  await transaction("Undo keyboard move",()=>button(page,"Undo").click())
  await expectOrder(original)
  await tree(options).click()
  await transaction("Pointer sibling move",async()=>{
    await tree(options).dragTo(tree(start),{targetPosition:{x:50,y:1}})
  })
  await expectOrder(changed)
  await pick(start)
  assert.deepEqual(await focus(),traversal)
  note("Canvas pick, raster, hierarchy and independent focus agree after history and reconnect")
  const search=page.getByRole("textbox",{name:"Search Elements",exact:true})
  await traceDrag()
  await search.fill("Menu Text Button")
  const between=(source,target)=>tree(source).dragTo(tree(target),{targetPosition:{x:50,y:1}})
  const filtered=changed.filter(id=>id!==quit)
  filtered.splice(filtered.indexOf(start),0,quit)
  await transaction("Filtered pointer move at an unambiguous gap",()=>between(quit,start))
  assert.deepEqual(await order(),filtered)
  await tree(options).click()
  await tree(start).click({modifiers:["Control"]})
  assert.equal(await tree(options).getAttribute("aria-selected"),"true")
  assert.equal(await tree(start).getAttribute("aria-selected"),"true")
  await transaction("Move two filtered siblings in their canonical order",()=>between(options,quit))
  assert.deepEqual(await order(),changed)
  const beforeDenied=await lease.journal()
  await tree(quit).click()
  await between(quit,options)
  await search.fill("")
  await expectOrder(changed)
  assert.deepEqual(await lease.journal(),beforeDenied)
  note("Ambiguous filtered edge leaves the journal intact")
  for(const id of [main+"/backdrop",main+"/image/vc_logo",main+"/heading",start,options,quit]){
    await inspect(id)
    assert.equal(await rank().inputValue(),String(changed.indexOf(id)))
    await panel().getByLabel("Search Properties").fill("Parent")
    const parent=panel().getByRole("combobox",{name:"Parent",exact:true})
    assert.equal(await parent.isDisabled(),true)
    note("Instance hierarchy controls",{owner:id,fields:["core.parent","core.order"]})
  }
  for(const id of [main+"/backdrop",main+"/highlight",main+"/cursor"]){
    if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
  }
  const owned=["backdrop/image",...["left","top","bottom","right"].map(side=>"backdrop/frame/"+side),
    "highlight","highlight/shadow","cursor","cursor/sprite","cursor/shadow"]
  for(const part of owned){
    await inspect(main+"/"+part)
    assert.equal(await rank().count(),0)
    assert.ok(await panel().locator('[data-property-id="core.order"]').innerText())
    await panel().getByLabel("Search Properties").fill(part.includes("frame/")?"Owner":"")
    const parent=panel().locator('[data-property-id="core.parent"]')
    if(!(await parent.isVisible()))await button(panel(),"Identity").click()
    assert.ok((await parent.innerText()).includes(main))
    note("Guarded source parent and visual order",{owner:main+"/"+part,fields:["core.parent","core.order"]})
  }
  const image=main+"/backdrop/image"
  await button(page,"Lock Element · Background Image").click()
  await until(async()=>(await lease.store()).editor?.[image]?.["editor.lock"],"owned lock")
  await tree(main+"/backdrop").click()
  const locked=await lease.journal()
  await between(main+"/backdrop",start)
  await between(image,start)
  await between(start,main+"/backdrop/image")
  assert.deepEqual(await lease.journal(),locked)
  await button(page,"Unlock Element · Background Image").click()
  await until(async()=>!(await lease.store()).editor?.[image]?.["editor.lock"],"release owned lock")
  await button(page,"Add Element").click()
  await elementOption(page,"Image").click()
  const authored=await until(async()=>Object.keys((await lease.store()).overrides).find(key=>key.includes("/instance/")),"new Image")
  await inspect(authored)
  await panel().getByLabel("Search Properties").fill("Rotation")
  const rotation=panel().getByLabel("Rotation",{exact:true})
  const beforeRotation=await lease.store()
  await rotation.fill("123.456")
  await until(async()=>await page.locator(".design-selection").evaluate(node=>Number.isFinite(new DOMMatrix(getComputedStyle(node).transform).a) &&
    Math.abs(new DOMMatrix(getComputedStyle(node).transform).a-Math.cos(123.46*Math.PI/180))<0.00001),"normalized transform preview")
  await rotation.press("Enter")
  await until(async()=>{const state=await lease.store();return state.revision===beforeRotation.revision+1 &&
    state.overrides[authored]["transform.rotation"]===123.46},"saved transform")
  const placement=()=>page.locator(".design-selection").evaluate(node=>({
    left:node.style.left,top:node.style.top,width:node.style.width,height:node.style.height,transform:node.style.transform}))
  const originalPlacement=await placement()
  await inspect(authored)
  const creation=await rank().inputValue()
  await transaction("Authored Image visual order",async()=>{await rank().fill("2");await rank().press("Enter")})
  assert.deepEqual(await placement(),originalPlacement)
  await transaction("Reset Image order to Creation Defaults",()=>button(panel(),"Reset Visual Order to Creation Defaults").click())
  assert.equal(await rank().inputValue(),creation)
  await editor.close()
  await connect()
  await inspect(authored)
  assert.equal(await rank().inputValue(),creation)
  note("Authored Image creation order survived reconnect",{owner:authored,index:Number(creation)})
  evidence.outcome="Passed"
}catch(error){
  evidence.error=String(error.stack??error)
  evidence.drag=await page?.evaluate(()=>window.hierarchyDrag).catch(String)
  evidence.diagnostic=await editorFailure(page).catch(String)
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
if(evidence.outcome!=="Passed")process.exitCode=1
