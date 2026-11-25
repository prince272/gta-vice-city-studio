import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {PNG} from "playwright-core/lib/utilsBundle"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-interaction")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface[data-drawn=true]")
const tab=id=>page.locator('[data-screen-id="'+id+'"][role=tab]')
const order=async()=>JSON.parse(await canvas().getAttribute("data-focus-order"))
const focused=()=>canvas().getAttribute("data-focused-row")
const record=(action,extra={})=>evidence.checks.push({action,...extra})
async function open(){
  page=await editor.launch(path.join(directory,"clipped-focus-profile"))
  await lease.connect(page);await canvas().waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function edit(action,operation,delta=1){
  evidence.step=action
  const before=await lease.store()
  await operation()
  const state=await until(async()=>{const next=await lease.store();assert.ok(next.revision<=before.revision+1)
    return next.revision===before.revision+1 && next},action)
  assert.equal(state.cursor,before.cursor+delta);assert.deepEqual(state.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(state.revision),"Paint "+action)
  return state
}
async function property(id,name){
  await tree(id).click();await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await page.getByLabel("Search Properties").fill(name)
}
async function set(id,field,label,value){
  await property(id,label)
  const input=page.locator('[data-property-id="'+field+'"]:visible input').first()
  assert.notEqual(Number(await input.inputValue()),value)
  await input.fill(String(value));await edit(field+" "+value,()=>input.press("Enter"))
}
async function clip(value){
  await property(group,"Clip content")
  const control=page.getByRole("checkbox",{name:"Clip content",exact:true})
  assert.notEqual(await control.getAttribute("aria-checked"),String(value))
  await edit("Container clipping "+value,()=>control.click())
}
async function preview(){
  await button(page,"View Options").click()
  await page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}).click()
}
async function focusChild(){
  const candidates=await order()
  for(let i=0;i<candidates.length && await focused()!==child;i++)await canvas().press("ArrowDown")
  assert.equal(await focused(),child)
}
let group,child
try{
  await open()
  const stock="eee55ad5f490bbf53a0baa06ab772e8c6630b93b4808973555c15223825770d6"
  await until(async()=>await designRaster(page)===stock,"Original Design")
  await tree(main).click();await button(page,"Add Element").click()
  group=(await edit("Insert Container",()=>button(page.getByRole("dialog"),"Container").click())).history.at(-1).element
  await tree(logo).click()
  child=(await edit("Duplicate real TXD logo",()=>tree(logo).press("Control+d"))).history.at(-1).element
  await property(child,"Parent");await page.getByRole("combobox",{name:"Parent",exact:true}).click()
  await edit("Reparent Image",()=>page.getByRole("option").and(page.locator('[title="'+group+'"]')).click())
  if(await tree(group).getAttribute("aria-expanded")==="false")await tree(group).locator(".disclosure").click()
  await set(group,"layout.x","Location",165);await set(group,"layout.y","Location",150)
  await set(child,"layout.x","Location",65);await set(child,"layout.y","Location",56)
  await set(group,"transform.rotation","Rotation",18)
  await tree(child).click();await page.getByRole("tab",{name:"Actions",exact:true}).click()
  const actions=()=>page.getByRole("region",{name:"Selected actions"})
  await actions().getByRole("combobox",{name:"Action",exact:true}).click()
  await page.getByRole("option",{name:"Change Menu",exact:true}).click()
  await actions().getByRole("combobox",{name:"Target Screen",exact:true}).click()
  await edit("Bind artwork to Options",()=>page.getByRole("option",{name:"Options",exact:true}).click())
  await clip(true);await preview();await focusChild()
  const raw=await lease.journal()
  await canvas().press("Enter")
  await until(async()=>await tab("MENUPAGE_OPTIONS").getAttribute("aria-selected")==="true","Open visible partial Image")
  assert.deepEqual(await lease.journal(),raw);record("Visible portion remains eligible and activates the genuine target")
  await tree(main).click();await preview()
  await set(child,"layout.y","Location",176)
  evidence.step="Exclude wholly clipped interactive artwork from traversal"
  await until(async()=>!(await order()).includes(child),evidence.step)
  await preview()
  const seen=new Set()
  for(let i=0;i<(await order()).length+1;i++){seen.add(await focused());await canvas().press("ArrowDown")}
  assert.ok(!seen.has(child));assert.deepEqual([...seen].sort(),[...(await order())].sort())
  await preview();record("Wholly clipped transformed Image is skipped by actual arrow traversal",{owner:child})
  const cropped=await designRaster(page)
  await clip(false)
  await until(async()=>(await order()).includes(child),"Visible overflow restores focus eligibility")
  assert.notEqual(await designRaster(page),cropped)
  await preview();await focusChild();await preview()
  await edit("Undo visible overflow",()=>button(page,"Undo").click(),-1)
  assert.ok(!(await order()).includes(child))
  const saved=await lease.journal()
  await editor.close();await open();assert.deepEqual(await lease.journal(),saved)
  await until(async()=>!(await order()).includes(child),"Reconnected clip filter")
  await tree(child).click();await page.getByRole("tab",{name:"Actions",exact:true}).click()
  assert.equal(await actions().getByRole("combobox",{name:"Target Screen",exact:true}).innerText(),"Options")
  record("Overflow, Undo and reconnect preserve the binding and resolved focus range",{owner:child})
  await set(child,"layout.y","Location",56);await tree(group).click()
  const groupBox=await page.locator('.design-selection[data-owner="'+group+'"]').boundingBox()
  const screen=await canvas().boundingBox()
  assert.ok(groupBox && screen)
  await preview();await focusChild()
  async function pixels(){
    const encoded=await canvas().evaluate(node=>node.toDataURL("image/png").split(",")[1])
    return PNG.sync.read(Buffer.from(encoded,"base64"))
  }
  const ink=await pixels(),highlight=tree(main+"/highlight")
  // The eye is the pressed-state button on this row; locking is independent.
  const eye=highlight.locator("..").getByRole("button",{name:/^(?:Editor Visibility|Hide in Designer|Show in Designer) · Selection Highlight$/})
  await edit("Hide source focus artwork",()=>eye.click())
  assert.equal(await focused(),child)
  const without=await pixels()
  let changed=0,outside=0
  for(let i=0;i<ink.data.length;i+=4){
    if(ink.data[i]===without.data[i] && ink.data[i+1]===without.data[i+1] && ink.data[i+2]===without.data[i+2])continue
    changed++
    const index=i/4,x=screen.x+(index%ink.width+.5)*screen.width/ink.width,y=screen.y+(Math.floor(index/ink.width)+.5)*screen.height/ink.height
    if(x<groupBox.x-2 || y<groupBox.y-2 || x>groupBox.x+groupBox.width+2 || y>groupBox.y+groupBox.height+2)outside++
  }
  assert.ok(changed>0,"The visible part retained genuine focus artwork")
  assert.equal(outside,0,"The focused child's source highlight respects its parent's clip")
  await edit("Show source focus artwork",()=>eye.click())
  record("Actual focus pixels stay inside the transformed Container",{owner:child,changed,outside})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"clipped-focus-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
