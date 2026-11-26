import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {chooseZoom, designRaster, editorFailure, privateAuthoringLease, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2], directory=path.dirname(output)
const lease=privateAuthoringLease(output,"main-menu-placement")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const main="MENUPAGE_START_MENU", options="MENUPAGE_OPTIONS"
let page
const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const surface=()=>page.locator("canvas.design-surface")
const outline=id=>page.locator(`.design-selection[data-owner="${id}"]`)

async function select(id){
  await tree(id).click()
  await outline(id).waitFor()
  await page.locator('canvas.design-surface[data-drawn="true"]').waitFor()
}

async function centerVertically(id){
  const region=page.locator(".viewport")
  const view=await region.boundingBox()
  const x=view.x+view.width*0.66, y=view.y+view.height/2
  for(let step=0;step<5;step++){
    const box=await outline(id).boundingBox()
    const shift=Math.round(y-box.y-box.height/2)
    if(Math.abs(shift)<=2)return
    const move=Math.sign(shift)*Math.min(Math.abs(shift),Math.floor(view.height/2)-12)
    const previous=Number(await surface().getAttribute("data-pan-y"))
    await page.mouse.move(x,y)
    await page.mouse.down({button:"middle"})
    await page.mouse.move(x,y+move,{steps:3})
    await page.mouse.up({button:"middle"})
    await until(async()=>Math.abs(Number(await surface().getAttribute("data-pan-y"))-previous-move)<0.5,
      "saved Design pan")
  }
  assert.fail("The selected caption did not pan into view")
}

async function sample(id,label,percent){
  const result=await outline(id).evaluate(node=>{
    const base=document.querySelector("canvas.design-surface")
    const detail=document.querySelector("canvas.design-detail:not([hidden])")
    const layout=node.getBoundingClientRect(), view=base.offsetParent.getBoundingClientRect()
    const zoom=Number(base.dataset.zoom)
    const logicalWidth=parseFloat(node.style.width)/zoom, logicalHeight=parseFloat(node.style.height)/zoom
    if(!detail)return {logicalWidth,logicalHeight,density:1}
    const src=base.getBoundingClientRect(), clip=detail.getBoundingClientRect()
    const device=detail.width/clip.width
    const left=Math.max(0,Math.floor((layout.left-clip.left)*device))
    const top=Math.max(0,Math.floor((layout.top-clip.top)*device))
    const right=Math.min(detail.width,Math.ceil((layout.right-clip.left)*device))
    const bottom=Math.min(detail.height,Math.ceil((layout.bottom-clip.top+4*zoom)*device))
    const width=right-left,height=bottom-top
    const image=document.createElement("canvas")
    image.width=width
    image.height=height
    const actual=image.getContext("2d",{willReadFrequently:true})
    actual.drawImage(detail,-left,-top)
    const current=actual.getImageData(0,0,width,height).data
    const capture=image.toDataURL()
    actual.clearRect(0,0,width,height)
    actual.setTransform(zoom*device,0,0,zoom*device,(src.left-clip.left)*device-left,(src.top-clip.top)*device-top)
    actual.drawImage(base,0,0)
    const reference=actual.getImageData(0,0,width,height).data
    let changed=0
    function strongEdges(bytes){
      let edges=0
      for(let y=1;y<height;y++)for(let x=1;x<width;x++){
        const at=(y*width+x)*4
        if(Math.abs(bytes[at]-bytes[at-4])>48 || Math.abs(bytes[at]-bytes[at-4*width])>48)edges++
      }
      return edges
    }
    for(let at=0;at<current.length;at+=4){
      if(Math.abs(current[at]-reference[at])>8)changed++
    }
    return {logicalWidth,logicalHeight,capture,width,height,changed,detailEdges:strongEdges(current),
      stretchedEdges:strongEdges(reference),density:Number(detail.dataset.density),
      viewWidth:view.width,viewHeight:view.height,clipWidth:clip.width,clipHeight:clip.height}
  })
  if(result.capture){
    const encoded=Buffer.from(result.capture.split(",")[1],"base64")
    const name=`${label}-${percent}.png`
    await fs.writeFile(path.join(directory,name),encoded)
    delete result.capture
    result.image={name,sha256:createHash("sha256").update(encoded).digest("hex")}
  }
  return result
}

try{
  page=await editor.launch(path.join(directory,"design-density-profile"))
  await lease.connect(page)
  const before=await lease.journal()
  for(const screen of [main,options]){
    await tree(screen).click()
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    const rows=screen===main?[["main-options",main+"/entry/1"]]:
      [["options-graphics",options+"/entry/3"],["options-display",options+"/entry/2"]]
    for(const [name,id] of rows){
      await chooseZoom(page,100)
      await select(id)
      await centerVertically(id)
      const baseline=await sample(id,name,100)
      const baseHash=await designRaster(page)
      evidence.checks.push({caption:name,zoom:100,...baseline,baseHash})
      for(const zoom of [400,800]){
        evidence.step=name+" at "+zoom+"%"
        await chooseZoom(page,zoom)
        await centerVertically(id)
        await until(async()=>Number(await page.locator(".design-detail").getAttribute("data-density"))>=zoom/100,
          "high density text surface")
        const result=await sample(id,name,zoom)
        evidence.checks.push({caption:name,zoom,...result})
        assert.equal(await designRaster(page),baseHash,"Fixed preview raster is unchanged by camera")
        assert.ok(Math.abs(result.logicalWidth-baseline.logicalWidth)<0.005)
        assert.ok(Math.abs(result.logicalHeight-baseline.logicalHeight)<0.005)
        assert.ok(result.clipWidth<=result.viewWidth+2 && result.clipHeight<=result.viewHeight+2)
        assert.ok(result.changed>100,"Visible text has new glyph coverage")
        assert.ok(result.detailEdges>result.stretchedEdges,"High-density text has sharper glyph edges")
        const selected=await outline(id).boundingBox()
        await tree(screen+"/entry/0").click()
        assert.equal(await tree(id).getAttribute("aria-selected"),"false")
        await page.mouse.click(selected.x+selected.width/2,selected.y+selected.height/2)
        assert.equal(await tree(id).getAttribute("aria-selected"),"true")
      }
    }
  }
  assert.deepEqual(await lease.journal(),before)
  assert.deepEqual((await editorFailure(page)).rendererErrors,[])
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error).split("Call log:")[0]
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
}finally{
  try{await editor.close()}
  catch(error){evidence.outcome="Failed";evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}
  catch(error){evidence.outcome="Failed";evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2))
}
