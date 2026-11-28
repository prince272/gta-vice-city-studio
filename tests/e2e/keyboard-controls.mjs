import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const screen="MENUPAGE_KEYBOARD_CONTROLS",table=screen+"/bindings"
const rows=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/keyboard-controls.json",import.meta.url))).rows
let page
const props=()=>page.getByRole("region",{name:"Selected properties"})
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]')
const read=field=>props().locator('[data-property-id="'+field+'"] dd').innerText()
async function expand(id){
  if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
}
async function connect(){
  page=await editor.launch(path.join(folder,"bindings-profile"))
  await lease.connect(page)
  await tree(screen).press("Enter")
  await canvas().waitFor()
  await expand(screen)
  await tree(table).press("Enter")
  await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
}
async function options(){await button(page,"View Options").press("Enter")}
async function menuValue(sub,name,role){
  await options()
  await page.getByRole("menuitem",{name:sub,exact:true}).press("ArrowRight")
  await page.getByRole(role,{name,exact:true}).press("Enter")
}
async function inspect(row,col){
  await expand(table)
  await expand(table+"/"+row)
  await tree(table+"/"+row+"/"+col).press("Enter")
}
async function action(expected){
  await until(async()=>await read("setting.keyBinding")===expected,"Resolved "+expected)
}
async function inventory(classic){
  const observed=[]
  const list=rows.slice(0,classic?32:27)
  await inspect(list[0].key,"foot")
  for(const [i,row] of list.entries()){
    if(i)await canvas().press("ArrowDown")
    for(const col of ["foot","vehicle"]){
      await canvas().press(col==="foot"?"ArrowLeft":"ArrowRight")
      const id=col==="foot" && !classic && row.standardFoot?row.standardFoot:row[col]
      await action(id==="unused"?"Unused (−1)":id==="combo"?"Look Left + Right (−2)":id)
      if(["unused","combo"].includes(id)){
        await canvas().press("Enter")
        assert.equal(await read("sp.bindings.capture"),"Unavailable")
      }
      observed.push({row:row.key,column:col,action:id})
    }
  }
  assert.equal(observed.filter(item=>!["unused","combo"].includes(item.action)).length,classic?41:34)
  evidence.checks.push({method:classic?"Classic":"Standard",observed})
}
async function backPlacement(){
  const baseline=await lease.journal()
  const group=button(props(),"Back Placement")
  const right=props().getByLabel("Back Right Inset",{exact:true}),bottom=props().getByLabel("Back Bottom Inset",{exact:true})
  const search=props().getByLabel("Search Properties")
  async function resize(width){
    const current=(await props().boundingBox()).width
    if(Math.abs(current-width)<=1)return
    const handle=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=handle.x+handle.width/2,y=handle.y+handle.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+current-width,y,{steps:8})
    await page.mouse.up()
    await until(async()=>Math.abs((await props().boundingBox()).width-width)<=1,"Resize the keyboard properties")
  }
  const originalWidth=(await props().boundingBox()).width
  assert.equal(await group.count(),0)
  assert.equal(await right.inputValue(),"35")
  assert.equal(await bottom.inputValue(),"82")
  const boxes=[]
  for(const width of [520,224]){
    await resize(width)
    const [r,b]=await Promise.all([right.boundingBox(),bottom.boundingBox()])
    assert.ok(r && b)
    if(width===520)assert.ok(Math.abs(r.y-b.y)<=1 && r.x+r.width<b.x)
    else assert.ok(Math.abs(r.x-b.x)<=1 && r.y+r.height<b.y)
    boxes.push({width,right:r,bottom:b})
  }
  await search.fill("Back Placement")
  await right.waitFor();await bottom.waitFor()
  await search.fill("sp.bindings.backBottom")
  await bottom.waitFor();await right.waitFor({state:"hidden"})
  await search.fill("")
  await resize(originalWidth)
  assert.deepEqual(await lease.journal(),baseline)
  evidence.checks.push({action:"Group Back Placement, reflow its fields and find one inset without writing",owner:table,boxes})
}
try{
  evidence.step="Check the Back Placement layout before authoring"
  await connect()
  await backPlacement()
  evidence.step="Adjust column geometry"
  const baseline=await lease.store(),original=await designRaster(page)
  const field="sp.bindings.columnWidth",label="Binding Column Width"
  const input=props().getByLabel(label,{exact:true})
  await input.fill("205")
  await input.press("Enter")
  assert.equal(await input.getAttribute("aria-invalid"),"true")
  assert.equal((await lease.store()).revision,baseline.revision)
  await input.press("Escape")
  await input.fill("178.125")
  await input.press("Enter")
  const authored=await until(async()=>{const s=await lease.store();return s.overrides[table]?.[field]===178.13 && s},"Save the column width at two-decimal precision")
  const edited=await until(async()=>{const r=await designRaster(page);return r!==original && r},"Paint edited selection width")
  await editor.close()
  await connect()
  await until(async()=>await designRaster(page)===edited,"Recover edited geometry")
  await button(props(),"Reset Binding Column Width to Original").click()
  await until(async()=>await designRaster(page)===original,"Reset source width")
  const reset=await lease.store()
  assert.equal(reset.revision,authored.revision+1)
  evidence.checks.push({field,original,edited,authored:authored.revision,reset:reset.revision})

  evidence.step="Visit each Standard and Classic column and both sentinels"
  await options()
  await page.getByRole("menuitemcheckbox",{name:"Interaction Preview",exact:true}).press("Enter")
  await inventory(false)
  await menuValue("Preview State","Classic","menuitemradio")
  await inventory(true)

  evidence.step="Apply and recover one cell's selected colour"
  await inspect("FEC_FIR","foot")
  const fire=table+"/FEC_FIR/foot",colour="state.selected.text.color"
  const beforeColour=await designRaster(page)
  await button(props(),"Selected Text Colour").click()
  const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex"})
  await hex.fill("E6241C")
  await hex.press("Enter")
  await hex.press("Escape")
  const changed=await until(async()=>{const s=await lease.store();return s.overrides[fire]?.[colour]?.[0]===230 && s},"Scoped selected colour")
  assert.deepEqual(changed.overrides[fire][colour],[230,36,28,255])
  assert.equal(changed.overrides[table+"/FEC_FIR/vehicle"]?.[colour],undefined)
  const afterColour=await until(async()=>{const r=await designRaster(page);return r!==beforeColour && r},"Selected cell repainted")
  await button(props(),"Reset Selected Text Colour to Original").click()
  await until(async()=>await designRaster(page)===beforeColour,"Original cell colour")
  const sampleBaseline=await lease.store()
  evidence.checks.push({owner:fire,field:colour,beforeColour,afterColour,changed:changed.revision,reset:sampleBaseline.revision})

  evidence.step="Exercise isolated capture and shared-action clearing"
  await inspect("FEC_LEF","foot")
  await canvas().press("Enter")
  await menuValue("Sample Input","F1 (Reserved)","menuitem")
  assert.equal(await read("sp.bindings.capture"),"Conflict")
  await canvas().press("Escape")
  assert.equal(await read("sp.bindings.capture"),"Cancelled")
  await canvas().press("Backspace")
  await canvas().press("ArrowRight")
  await action("GO_LEFT")
  assert.equal((await read("sp.bindings.cellDevice")).toUpperCase(),"UNBOUND")
  await canvas().press("Escape")
  await until(async()=>await canvas().getAttribute("data-message-key")==="FEC_ERI","Source exit guard")
  await canvas().press("Escape")
  await canvas().press("Enter")
  await menuValue("Sample Input","Q","menuitem")
  await until(async()=>/KEYBOARD · Q/.test(await read("sp.bindings.cellDevice")),"Empty primary keyboard slot")
  await canvas().press("Enter")
  await menuValue("Sample Input","Space","menuitem")
  await until(async()=>/OPTIONAL_EXTRA/.test(await read("sp.bindings.cellDevice")),"Secondary keyboard slot")
  await options()
  await page.getByRole("menuitemcheckbox",{name:"16-Button Joystick Sample",exact:true}).press("Enter")
  await canvas().press("Enter")
  await menuValue("Sample Input","Left Mouse Button","menuitem")
  await canvas().press("Enter")
  await menuValue("Sample Input","Joystick Button 1","menuitem")
  assert.match(await read("sp.bindings.cellDevice"),/^KEYBOARD .*OPTIONAL_EXTRA .*MOUSE .*JOYSTICK /)
  await options()
  await page.getByRole("menuitem",{name:"Restore Sample Bindings",exact:true}).press("Enter")
  await canvas().press("Tab")
  await canvas().press("Enter")
  await page.locator('canvas[data-standard-screen="MENUPAGE_CONTROLLER_PC"][data-drawn=true]').waitFor()
  assert.deepEqual(await lease.store(),sampleBaseline)
  evidence.checks.push({sampleJournalWrites:0,backDestination:"MENUPAGE_CONTROLLER_PC"})
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  process.exitCode=1
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(folder,"keyboard-controls-failure.png")})
  }
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
