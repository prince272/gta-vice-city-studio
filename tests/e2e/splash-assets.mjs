import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {createHash} from "node:crypto"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output),evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"splash-assets")
let page
try{
  page=await editor.launch(path.join(dir,"splash-assets-profile"))
  evidence.step="Reconnect through File after dismissing the initial connection prompt"
  const folder=page.getByLabel("Installation Folder")
  await folder.or(button(page,"Not Connected")).first().waitFor()
  if(await folder.isVisible())await folder.press("Escape")
  await folder.waitFor({state:"hidden"})
  await lease.connect(page)
  const initial=await lease.journal(),stock=await designRaster(page)
  const assets=page.getByRole("region",{name:"Splash image assets"}),details=page.getByRole("region",{name:"Selected splash"})
  await page.getByRole("tablist",{name:"Interface Browser"}).getByRole("tab",{name:"Assets",exact:true}).click()
  const filter=page.getByRole("textbox",{name:"Search Assets",exact:true})
  async function select(file){
    await filter.fill(file)
    assert.equal(await assets.getByRole("button").count(),1,"The exact splash dictionary has a searchable row")
    await button(assets,file).press("Enter")
    await details.getByText(file,{exact:true}).first().waitFor()
  }
  for(const file of ["txd/LOADSC0.TXD","txd/SPLASH1.TXD"]){
    evidence.step="Compare actual miniatures for "+file
    await select(file)
    const bytes=await fs.readFile(path.join(lease.folder(),file)),name=path.parse(file).name.toLowerCase()
    const offset=bytes.indexOf(Buffer.from(name+"\0"))-8
    assert.ok(offset>=0);assert.equal(bytes.readUInt32LE(offset),8);assert.equal(bytes.readUInt32LE(offset+72),0x2600)
    const width=bytes.readUInt16LE(offset+80),height=bytes.readUInt16LE(offset+82)
    const palette=offset+88,first=palette+1024+4
    assert.equal(bytes.readUInt32LE(first-4),width*height)
    const expected=await page.evaluate(({palette,indices,width,height})=>{
      const rgb=Uint8Array.from(atob(palette),c=>c.charCodeAt(0)),pixels=atob(indices)
      const source=document.createElement("canvas");source.width=width;source.height=height
      const context=source.getContext("2d"),image=context.createImageData(width,height)
      for(let i=0;i<pixels.length;i++){
        image.data.set(rgb.subarray(4*pixels.charCodeAt(i),4*pixels.charCodeAt(i)+3),4*i);image.data[4*i+3]=255
      }
      context.putImageData(image,0,0)
      const thumb=document.createElement("canvas");thumb.width=Math.min(320,width);thumb.height=Math.round(height*thumb.width/width)
      thumb.getContext("2d").drawImage(source,0,0,thumb.width,thumb.height);return thumb.toDataURL("image/png")
    },{palette:bytes.subarray(palette,first-4).toString("base64"),indices:bytes.subarray(first,first+width*height).toString("base64"),width,height})
    const picture=details.getByRole("img",{name:name+" splash preview"})
    await until(async()=>await picture.getAttribute("src")===expected,"Actual selected splash equals independently decoded source pixels")
    assert.equal(await button(assets,file).locator("img").getAttribute("src"),expected)
    const sha=createHash("sha256").update(bytes).digest("hex")
    await details.getByText(sha,{exact:true}).waitFor()
    evidence.checks.push({file,width,height,sha,thumbnail:createHash("sha256").update(expected).digest("hex")})
  }
  await select("txd/SPLASH3.TXD");await details.getByText(/Unavailable.*no texture named/i).waitFor()
  assert.equal(await details.locator("img").count(),0)
  evidence.step="Detect and recover a changed palette in the separate writable fixture file"
  const changedFile="txd/LOADSC0.TXD";await select(changedFile)
  const sourcePath=path.join(lease.folder(),changedFile),info=await fs.stat(sourcePath)
  assert.equal(info.nlink,1,"The mutation fixture owns a separate file")
  const original=await fs.readFile(sourcePath),changed=Buffer.from(original);changed[changed.length-1]^=1
  try{
    await fs.writeFile(sourcePath,changed)
    await details.getByText(/Unavailable.*changed/i).waitFor()
    assert.equal(await details.locator("img").count(),0)
  }finally{await fs.writeFile(sourcePath,original)}
  const recovered=details.getByRole("img",{name:"loadsc0 splash preview"});await recovered.waitFor()
  assert.equal(createHash("sha256").update(await recovered.getAttribute("src")).digest("hex"),evidence.checks[0].thumbnail)
  assert.deepEqual(await lease.journal(),initial);assert.equal(await designRaster(page),stock)
  evidence.checks.push({action:"Empty member, live changed-source diagnostic and original-pixel recovery",file:changedFile})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"splash-assets-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
