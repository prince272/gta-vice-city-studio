import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import {promisify} from "node:util"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output),screen="MENUPAGE_OUTRO",owner=screen+"/image/outro",field="sp.loading.outroImage"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  const stageCanvas=()=>page.locator('canvas[aria-label="Outro Design canvas"][data-drawn=true]')
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const panel=()=>page.getByRole("region",{name:"Selected properties"})
  const picker=()=>panel().getByRole("combobox",{name:"Outro Image",exact:true})
  async function open(){
    page=await editor.launch(path.join(dir,"stage-image-profile"));await lease.connect(page)
    await tree(screen).press("Enter");await page.locator('canvas[aria-label="Outro Design canvas"][data-drawn=true]').waitFor()
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    await tree(owner).press("Enter");await panel().getByLabel("Search Properties").fill("Outro Image")
  }
  await open();const stock=await designRaster(page),before=await lease.journal(),initial=await lease.store()
  evidence.step="Choose compatible installed artwork on the actual Outro Image owner"
  await picker().waitFor({timeout:6000})
  await picker().click();await picker().fill("SPLASH3")
  const empty=page.getByRole("option",{name:"txd/SPLASH3.TXD",exact:true})
  assert.equal(await empty.getAttribute("aria-disabled"),"true")
  await picker().fill("SPLASH1")
  const replacement=page.getByRole("option",{name:"txd/SPLASH1.TXD",exact:true})
  await replacement.waitFor()
  assert.deepEqual(await lease.journal(),before)
  await replacement.click()
  const saved=await until(async()=>{const s=await lease.store();return s.revision===initial.revision+1 && s},"One stage artwork assignment")
  assert.equal(saved.overrides[owner][field],"splash:splash1")
  const bytes=await fs.readFile(path.join(lease.folder(),"txd","SPLASH1.TXD")),offset=bytes.indexOf(Buffer.from("splash1\0"))-8
  assert.equal(bytes.readUInt32LE(offset),8)
  const width=bytes.readUInt16LE(offset+80),height=bytes.readUInt16LE(offset+82),pixels=offset+88+1028
  const target=await stageCanvas().evaluate(c=>[c.width,c.height])
  const source=bytes.subarray(offset+88,offset+88+1024).toString("base64"),indices=bytes.subarray(pixels,pixels+width*height).toString("base64")
  const exact=await page.evaluate(({width,height,target,source,indices})=>{
    const rgba=Uint8Array.from(atob(source),c=>c.charCodeAt(0)),codes=atob(indices)
    const input=document.createElement("canvas");input.width=width;input.height=height
    const ctx=input.getContext("2d"),im=ctx.createImageData(width,height)
    for(let i=0;i<codes.length;i++){const at=codes.charCodeAt(i)*4;im.data.set(rgba.subarray(at,at+3),i*4);im.data[i*4+3]=255}
    ctx.putImageData(im,0,0)
    const result=document.createElement("canvas");[result.width,result.height]=target
    const draw=result.getContext("2d"),w=result.height*4/3;draw.fillStyle="black";draw.fillRect(0,0,...target)
    draw.drawImage(input,(result.width-w)/2,0,w,result.height);return result.toDataURL()
  },{width,height,target,source,indices})
  await until(async()=>await stageCanvas().evaluate(c=>c.toDataURL())===exact,"Every stage pixel matches the independently decoded island image")
  const changed=await designRaster(page);assert.notEqual(changed,stock)
  await editor.close();await open()
  await until(async()=>await designRaster(page)===changed,"Exact authored stage frame after reopen")
  await button(panel(),"Reset Outro Image to Original").click()
  await until(async()=>await designRaster(page)===stock,"Original archived frame recovered")
  assert.equal((await lease.store()).overrides[owner]?.[field],undefined)
  await button(page,"Undo").click();await until(async()=>await designRaster(page)===changed,"Undo image reset")
  await button(page,"Redo").click();await until(async()=>await designRaster(page)===stock,"Redo image reset")
  evidence.checks.push({owner,field,stock,changed,revision:saved.revision})
  evidence.step="Import a PNG and use its exact pixels on the stage"
  const browser=page.getByRole("tablist",{name:"Interface Browser"})
  const file=path.join(dir,"Stage Sample.png")
  await fs.writeFile(file,Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGPgnX77PwAEswJ/nqL3ZwAAAABJRU5ErkJggg==","base64"))
  await browser.getByRole("tab",{name:"Assets",exact:true}).click()
  const selected=promisify(execFile)("python",["tests/e2e/folder_picker.py",String(await editor.processId()),"select",file,"Import Image"],{windowsHide:true,timeout:22000})
  await Promise.all([selected,button(page,"Import Image").click()])
  const imported=await until(async()=>{const state=await lease.store();return Object.entries(state.imageAssets??{}).find(([,asset])=>asset.label==="Stage Sample" || asset.label==="Stage Sample.png")},"Imported stage PNG")
  const [assetId,metadata]=imported
  await browser.getByRole("tab",{name:"Elements",exact:true}).click()
  await tree(owner).press("Enter");await panel().getByLabel("Search Properties").fill("Outro Image")
  await picker().click();await picker().fill(metadata.label)
  await page.getByRole("option",{name:metadata.label,exact:true}).click()
  const stage=page.locator('canvas[aria-label="Outro Design canvas"][data-drawn=true]')
  await until(async()=>await stage.evaluate(c=>[...c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data].join())==="13,151,219,255","Imported exact blue pixels")
  assert.equal((await lease.store()).overrides[owner][field],assetId)
  await editor.close();await open()
  assert.deepEqual(await stageCanvas().evaluate(c=>[...c.getContext("2d").getImageData(c.width/2,c.height/2,1,1).data]),[13,151,219,255])
  await button(panel(),"Reset Outro Image to Original").click()
  await until(async()=>await designRaster(page)===stock,"Reset imported image to original stock pixels")
  evidence.checks.push({assetId,source:metadata.source,raster:metadata.raster,pixel:[13,151,219,255]})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"stage-image-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
