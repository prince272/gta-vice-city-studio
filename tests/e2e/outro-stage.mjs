import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {createHash} from "node:crypto"
import {button,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],dir=path.dirname(output),screen="MENUPAGE_OUTRO"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try {
  page=await editor.launch(path.join(dir,"outro-profile"));await lease.connect(page)
  const journal=await lease.journal()
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  evidence.step="Open the source Outro stage from Elements"
  await tree(screen).press("Enter")
  const canvas=page.locator('canvas[aria-label="Outro Design canvas"][data-drawn="true"]')
  await canvas.waitFor({timeout:8000})
  evidence.step="Check the source canvas cursor during a cancelled middle-button pan"
  const cursorStyle=()=>canvas.evaluate(target=>getComputedStyle(target).cursor)
  const idleCursor=await cursorStyle()
  const beforePan=await canvas.boundingBox()
  await canvas.hover()
  await page.mouse.down({button:"middle"})
  try{
    await until(async()=>await cursorStyle()==="grabbing","Middle-button pan displays the closed hand")
    await page.mouse.move(beforePan.x+beforePan.width/2+17,beforePan.y+beforePan.height/2+12,{steps:3})
    await until(async()=>(await canvas.boundingBox()).x>beforePan.x+12,"Preview the middle-button pan")
    await page.keyboard.press("Escape")
    await until(async()=>await cursorStyle()===idleCursor && (await canvas.boundingBox()).x===beforePan.x,
      "Escape restores the source canvas cursor and position before mouse-up")
  }finally{await page.mouse.up({button:"middle"})}
  evidence.checks.push({action:"Middle-button pan cursor and Escape recovery",idleCursor,activeCursor:"grabbing"})
  const original=await fs.readFile(path.join(lease.folder(),"txd","outro.txd"))
  const start=original.indexOf(Buffer.from("outro\0"))-8
  assert.ok(start>=0);assert.equal(original.readUInt32LE(start),8)
  assert.equal(original.readUInt32LE(start+72),0x2600)
  const w=original.readUInt16LE(start+80),h=original.readUInt16LE(start+82),palette=start+88,indices=palette+1028
  assert.equal(original.readUInt32LE(indices-4),w*h)
  const payload={w,h,palette:original.subarray(palette,palette+1024).toString("base64"),pixels:original.subarray(indices,indices+w*h).toString("base64")}
  for(const [width,height] of [[800,600],[1280,720]]){
    evidence.step="Compare the entire settled source raster and side fill at "+width+" × "+height
    await button(page,"Preview Size").click()
    await page.getByRole("menuitemradio",{name:width+" × "+height,exact:true}).click()
    const digest=await until(async()=>canvas.evaluate(async(target,{payload,width,height})=>{
      if(target.width!==width || target.height!==height)return false
      const source=document.createElement("canvas");source.width=payload.w;source.height=payload.h
      const ctx=source.getContext("2d"),data=ctx.createImageData(source.width,source.height)
      const palette=Uint8Array.from(atob(payload.palette),c=>c.charCodeAt(0)),pixels=atob(payload.pixels)
      for(let i=0;i<pixels.length;i++){const p=pixels.charCodeAt(i)*4;data.data.set(palette.subarray(p,p+3),i*4);data.data[i*4+3]=255}
      ctx.putImageData(data,0,0)
      const expected=document.createElement("canvas");expected.width=width;expected.height=height
      const frame=expected.getContext("2d");frame.fillStyle="black";frame.fillRect(0,0,width,height)
      const artWidth=height*4/3;frame.drawImage(source,(width-artWidth)/2,0,artWidth,height)
      const bytes=frame.getImageData(0,0,width,height).data,seen=target.getContext("2d").getImageData(0,0,width,height).data
      if(!bytes.every((byte,i)=>byte===seen[i]))return false
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",seen)),n=>n.toString(16).padStart(2,"0")).join("")
    },{payload,width,height}),"Settled frame matches source palette, viewport and mattes")
    evidence.checks.push({width,height,digest,source:createHash("sha256").update(original).digest("hex")})
  }
  async function phase(name,value){
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).press("Enter")
    await until(async()=>await canvas.getAttribute("data-outro-alpha")===String(value),"Select a fixed isolated fade")
    return canvas.evaluate(target=>{
      const ctx=target.getContext("2d")
      return {centre:[...ctx.getImageData(target.width/2,target.height/2,1,1).data],
        side:[...ctx.getImageData(10,target.height/2,1,1).data],digest:target.toDataURL()}
    })
  }
  const beforeFade=await phase("Settled (100%)",255),startFrame=await phase("Start (0%)",0)
  assert.notEqual(startFrame.digest,beforeFade.digest)
  const mid=await phase("Midpoint (50%)",128)
  for(const [position,source] of [["centre",beforeFade.centre],["side",[0,0,0,255]]]){
    for(let k=0;k<3;k++)
      assert.ok(Math.abs(mid[position][k]-(startFrame[position][k]*127+source[k]*128)/255)<=2,"Source alpha composition at "+position)
  }
  assert.equal((await phase("Settled (100%)",255)).digest,beforeFade.digest)
  evidence.checks.push({action:"Isolated start, midpoint and settled lifecycle samples",midpointCentre:mid.centre,midpointSide:mid.side})
  if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
  for(const id of ["image/outro","image/vc_logo","side-fill/left","side-fill/right"]){
    await tree(screen+"/"+id).press("Enter");assert.equal(await tree(screen+"/"+id).getAttribute("aria-selected"),"true")
  }
  await canvas.click();await until(async()=>await tree(screen+"/image/outro").getAttribute("aria-selected")==="true","Canvas selects the installed stage image")
  await tree(screen).press("Enter")
  const properties=page.getByRole("region",{name:"Selected properties"}),query=page.getByLabel("Search Properties")
  await query.fill("Exit Threshold")
  await properties.getByText("Exit Threshold",{exact:true}).waitFor()
  assert.match(await properties.innerText(),/750/)
  await query.fill("Outro Opacity");await properties.getByText("Outro Opacity",{exact:true}).waitFor()
  assert.match(await properties.innerText(),/255/)
  assert.deepEqual(await lease.journal(),journal)
  evidence.checks.push({action:"Stage ownership, canvas selection and source-bound lifecycle values"})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"outro-stage-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
