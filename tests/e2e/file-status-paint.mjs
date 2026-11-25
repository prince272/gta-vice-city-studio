import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"file-status-colours"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const props=page.getByRole("region",{name:"Selected properties"}),query=props.getByLabel("Search Properties")
  for(const [prefix,group,key] of [["SAVING","Save Game","FESZ_WR"],["DELETING","Delete Game","FEDL_WR"],["LOADING","Load Game","FELD_WR"]]){
    const id="MENUPAGE_"+prefix+"_IN_PROGRESS",panel=id+"/small-message"
    if(await tree("workflow/"+group).getAttribute("aria-expanded")==="false")await tree("workflow/"+group).locator(".disclosure").click()
    await tree(id).press("Enter")
    if(prefix==="LOADING"){
      await button(page,"View Options").press("Enter")
      await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
      await page.getByRole("menuitemradio",{name:"Game Loaded",exact:true}).press("Enter")
    }
    const canvas=page.locator('canvas[data-message-key="'+key+'"][data-drawn=true]');await canvas.waitFor()
    if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
    const stock=await designRaster(page)
    for(const [owner,field,label,hex,rgba] of [[panel,"surface.color","Fill Colour","197A9AFF",[25,122,154,255]],[panel+"/text","text.color","Text Colour","39BD48",[57,189,72,255]]]){
      evidence.step="Edit "+owner+" "+label
      if(owner!==panel && await tree(panel).getAttribute("aria-expanded")==="false")await tree(panel).locator(".disclosure").click()
      await tree(owner).press("Enter");await query.fill(label)
      const trigger=button(props,label);await trigger.waitFor({timeout:6000})
      const prior=await lease.journal(),before=await lease.store()
      await trigger.click();const input=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
      await input.fill(hex)
      const changed=await until(async()=>{const hash=await designRaster(page);return hash!==stock && hash},"Valid draft uses source owner")
      assert.deepEqual(await lease.journal(),prior)
      await input.press("Enter");if(await input.isVisible())await input.press("Escape")
      const state=await until(async()=>{const s=await lease.store();return s.revision===before.revision+1 && s},"Single colour transaction")
      assert.deepEqual(state.overrides[owner][field],rgba)
      const count=await canvas.evaluate((el,rgba)=>{
        const ctx=el.getContext("2d"),left=Math.ceil(el.width*95/640),top=Math.ceil(el.height*115/448),bottom=el.height-Math.ceil(el.height*165/448)
        const bytes=ctx.getImageData(left,top,el.width-2*left,bottom-top).data
        let n=0;for(let i=0;i<bytes.length;i+=4)if(rgba.every((v,k)=>bytes[i+k]===v))n++
        return n
      },rgba)
      assert.ok(count>(owner===panel?10000:4),"Assigned colour occurs on the real status part")
      await button(props,"Reset "+label+" to Original").click();await until(async()=>await designRaster(page)===stock,"Exact source restoration")
      await button(page,"Undo").click();await until(async()=>await designRaster(page)===changed,"Undo restores colour")
      await button(page,"Redo").click();await until(async()=>await designRaster(page)===stock,"Redo restores source")
      evidence.checks.push({owner,field,rgba,count,changed,stock})
    }
  }
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"file-paint-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
