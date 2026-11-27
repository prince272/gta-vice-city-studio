import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output)
const screen="MENUPAGE_MAP",map=screen+"/map",markers=map+"/markers",heading=map+"/legend/heading"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
let page
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const canvas=()=>page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]')
const prop=field=>panel().locator('[data-property-id="'+field+'"] dd')
async function inspect(owner,query){
  await page.getByRole("textbox",{name:"Search Elements"}).fill(owner)
  await page.locator('[data-instance-id="'+owner+'"]').click()
  await canvas().waitFor()
  await page.getByRole("tab",{name:"Properties",exact:true}).click()
  await panel().getByLabel("Search Properties").fill(query)
}
async function option(label,checked){
  await button(page,"View Options").click()
  const item=page.getByRole("menuitemcheckbox",{name:label,exact:true})
  if((await item.getAttribute("aria-checked")==="true")!==checked)await item.click()
  if(await page.getByRole("menu").count())await page.keyboard.press("Escape")
}
// Sample a tile away from the crosshair, logo, Back row, player and legend.
const tile=()=>canvas().evaluate(node=>{
  const ctx=node.getContext("2d"),x=Math.floor(node.width/2+node.height*0.14),y=Math.floor(node.height*0.38)
  return Array.from(ctx.getImageData(x,y,8,8).data)
})
try{
  page=await editor.launch(path.join(folder,"game-map"))
  await lease.connect(page)
  const baseline=await lease.journal()
  await inspect(map,"Map Half-Size")
  await option("Show Map Legend",false)
  await option("Interaction Preview",true)
  const initial=await prop("sp.map.halfExtent").innerText(),resting=await tile()
  await canvas().press("PageUp")
  const zoomed=await until(async()=>{const text=await prop("sp.map.halfExtent").innerText();return text!==initial && text},"Increase map half-size")
  const enlarged=await until(async()=>{const frame=await tile();return !frame.every((value,i)=>value===resting[i]) && frame},"Magnify the actual tile")
  evidence.checks.push({initial,zoomed,resting,enlarged})

  await inspect(markers,"Radar Entries")
  const before=await prop("sp.map.markers").innerText()
  const box=await canvas().boundingBox()
  const point={x:box.x+box.width/2+box.height*0.1,y:box.y+box.height*0.45}
  await page.mouse.click(point.x,point.y,{button:"right"})
  const placed=await until(async()=>{const text=await prop("sp.map.markers").innerText();return text.includes("radar_waypoint") && text},"Place waypoint at inverse-mapped position")
  await inspect(map+"/legend","Visible Legend Entries")
  await canvas().press("l")
  await until(async()=>(await prop("sp.legend.items").innerText()).includes("radar_waypoint"),"Collect waypoint in the legend")
  await canvas().press("l")
  assert.equal(await prop("sp.legend.items").innerText(),"Hidden")
  await inspect(markers,"Radar Entries")
  await page.mouse.click(point.x,point.y,{button:"right"})
  await until(async()=>await prop("sp.map.markers").innerText()===before,"Clear waypoint")
  assert.deepEqual(await lease.journal(),baseline)
  evidence.checks.push({before,placed})

  await option("Interaction Preview",false)
  await inspect(heading,"Heading X")
  const input=panel().getByLabel("Heading X",{exact:true})
  await input.fill("313.75")
  await input.press("Enter")
  await until(async()=>(await lease.store()).overrides[heading]?.["sp.legend.headingX"]===313.75,"Save heading position on its owner")
  await editor.close()
  page=await editor.launch(path.join(folder,"game-map"))
  await lease.connect(page)
  await inspect(heading,"Heading X")
  assert.equal(Number(await panel().getByLabel("Heading X",{exact:true}).inputValue()),313.75)
  await button(panel(),"Reset Heading X to Original").click()
  await until(async()=>!Object.hasOwn((await lease.store()).overrides[heading]??{},"sp.legend.headingX"),"Restore original position")
  evidence.checks.push({owner:heading,savedX:313.75,restored:true})
  evidence.outcome="Passed"
}catch(error){
  process.exitCode=1;evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
}finally{
  try{await editor.close();await lease.close()}catch(error){process.exitCode=1;evidence.cleanupError=String(error);evidence.outcome="Failed"}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
