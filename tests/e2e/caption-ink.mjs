import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",checks:[]},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",row=main+"/entry/1"
let page
try{
  page=await editor.launch(path.join(directory,"caption-ink-profile"))
  await lease.connect(page)
  const canvas=page.locator("canvas.design-surface"),tree=id=>page.locator('[data-instance-id="'+id+'"]')
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
  await tree(row).click()
  const panel=page.getByRole("region",{name:"Selected properties"})
  const search=label=>panel.getByLabel("Search Properties").fill(label)
  const field=id=>panel.locator('[data-property-id="'+id+'"]')
  const outline=page.locator('.design-selection[data-owner="'+row+'"]')
  async function edit(step,act){
    evidence.step=step
    const revision=(await lease.store()).revision
    await act()
    await until(async()=>await canvas.getAttribute("data-design-revision")===String(revision+1),step)
  }
  async function choice(id,label,value){
    await search(label)
    const combo=field(id).getByRole("combobox")
    await combo.click()
    await edit(label+" "+value,()=>page.getByRole("option",{name:value,exact:true}).click())
  }
  async function number(id,label,value){
    await search(label)
    const input=field(id).getByLabel(label,{exact:true})
    await input.fill(String(value));await edit(label+" "+value,()=>input.press("Enter"))
  }
  async function wording(value){
    await search("Content")
    const input=field("text.literal").locator("textarea")
    await input.fill(value);await edit(value,()=>input.press("Control+Enter"))
  }
  async function compare(label){
    evidence.step=label
    await outline.waitFor()
    const edges=await outline.evaluate(node=>{
      const canvas=document.querySelector("canvas.design-surface")
      const rect=canvas.getBoundingClientRect(),box=node.getBoundingClientRect()
      return [(box.left-rect.left)*canvas.width/rect.width,(box.top-rect.top)*canvas.height/rect.height,
        (box.right-rect.left)*canvas.width/rect.width,(box.bottom-rect.top)*canvas.height/rect.height]
    })
    const visible=await canvas.evaluateHandle(c=>c.getContext("2d").getImageData(0,0,c.width,c.height))
    // A zero-opacity draft isolates this owner without reflowing its siblings.
    await search("Opacity")
    const opacity=field("surface.opacity").getByLabel("Opacity",{exact:true})
    await opacity.fill("0")
    await outline.waitFor({state:"detached"})
    const pixels=await canvas.evaluate((c,image)=>{
      const {width:w,height:h,data}=c.getContext("2d").getImageData(0,0,c.width,c.height)
      let left=w,top=h,right=0,bottom=0
      for(let i=0;i<data.length;i+=4){
        if(data[i]===image.data[i] && data[i+1]===image.data[i+1] && data[i+2]===image.data[i+2] && data[i+3]===image.data[i+3])continue
        const x=(i/4)%w,y=Math.floor(i/(4*w))
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+1);bottom=Math.max(bottom,y+1)
      }
      return [left,top,right,bottom]
    },visible)
    await visible.dispose();await opacity.press("Escape");await outline.waitFor()
    evidence.checks.push({step:label,edges,pixels})
    assert.ok(pixels[2]>pixels[0] && pixels[3]>pixels[1],label+" visible")
    assert.ok(edges.every((v,i)=>Math.abs(v-pixels[i])<=1),label+" outline "+edges+" vs pixels "+pixels)
    return pixels[3]-pixels[1]
  }
  await chooseZoom(page,75)
  await search("Language");await panel.getByRole("combobox",{name:"Language",exact:true}).click()
  await edit("French",()=>page.getByRole("option",{name:"French",exact:true}).click())
  await choice("text.mode","Content","Literal Text")
  await wording("Rester ~ ici")
  const rotate=page.getByRole("button",{name:"Rotate selection"})
  await rotate.locator("svg").waitFor()
  await page.screenshot({path:path.join(directory,"french-selection.png")})
  await compare("French menu choice with stock shadow")
  const beforeRotate=await lease.store(),original=await designRaster(page)
  for(const dx of [-20,20]){
    const b=await rotate.boundingBox(),x=b.x+3,y=b.y+b.height/2
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+4,{steps:5})
    await until(async()=>await designRaster(page)!==original,"rotate French choice from button padding")
    assert.deepEqual(await lease.store(),beforeRotate)
    if(dx<0){await canvas.press("Escape");await page.mouse.up()}
    else{
      await edit("Rotate French choice clockwise",()=>page.mouse.up())
      const saved=await lease.store()
      assert.ok(saved.overrides[row]["transform.rotation"]>0)
      await edit("Undo rotation",()=>button(page,"Undo").click())
    }
    await until(async()=>await designRaster(page)===original,"restored French menu raster")
  }
  // Isolate the wrapped owner on transparency. An overlapping sibling or the
  // opaque backdrop can absorb a low-alpha edge under RGB subtraction.
  for(const id of [main+"/backdrop",main+"/highlight",main+"/entry/0",main+"/entry/2"]){
    const eye=tree(id).locator("..").getByRole("button",{name:/^Hide in Designer/})
    await edit("Isolate caption from "+id,()=>eye.click())
  }
  await tree(row).click()
  await search("Font Family")
  const family=panel.getByRole("combobox",{name:"Font Family",exact:true})
  await family.click();await family.fill("Bowlby")
  await edit("Bowlby One",()=>page.getByRole("option",{name:"Bowlby One Regular",exact:true}).click())
  await wording("gyp")
  const single=await compare("Descenders at 75%")
  await chooseZoom(page,150);await compare("Descenders at 150%")
  await wording("Été gyp long g")
  await choice("text.wrapRule","Wrapping","Wrap")
  await number("text.wrapCenter","Centered Text Width",65)
  assert.ok(await compare("Accented text wrapping onto a final line with g")>single)
  await number("transform.rotation","Rotation",23)
  await compare("Rotated wrapped caption")
  await choice("layout.sizing","Sizing","Fixed")
  await number("layout.height","Height",16)
  await compare("Fixed clipped caption")
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"caption-ink-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
