import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output),screen="MENUPAGE_OUTRO"
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  async function open(){page=await editor.launch(path.join(dir,"stage-paint-profile"));await lease.connect(page)}
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const surface=()=>page.locator('canvas[aria-label="Outro Design canvas"][data-drawn="true"]')
  const properties=()=>page.getByRole("region",{name:"Selected properties"})
  async function stage(){
    await tree(screen).press("Enter");await surface().waitFor()
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    if(await surface().getAttribute("data-raster")!=="1280x720"){
      await button(page,"Preview Size").click()
      await page.getByRole("menuitemradio",{name:"1280 × 720",exact:true}).click()
    }
    assert.equal(await page.getByRole("menuitem",{name:"Change Game",exact:true}).count(),0,"Connecting preserves the selected stage keyboard target")
    await until(async()=>await surface().getAttribute("data-raster")==="1280x720","Use wide stage")
  }
  async function select(id,label){
    await tree(id).press("Enter")
    await properties().getByLabel("Search Properties").fill(label)
    const trigger=button(properties(),label);await trigger.waitFor({timeout:6000})
    return trigger
  }
  async function pixels(){return surface().evaluate(canvas=>{
    const ctx=canvas.getContext("2d"),y=canvas.height/2
    return [10,canvas.width/2,canvas.width-10].map(x=>[...ctx.getImageData(x,y,1,1).data])
  })}
  await open();await stage();const base=await designRaster(page),original=await pixels()
  for(const [suffix,field,label,colour,index] of [
    ["side-fill/left","sp.outro.sides","Side Fill","18B063",0],
    ["side-fill/right","sp.outro.sides","Side Fill","D6297C",2],
    ["image/outro","sp.loading.imageTint","Stage Image Tint","6488BF",1],
  ]){
    const id=screen+"/"+suffix
    evidence.step="Edit "+label+" on "+id
    const trigger=await select(id,label),prior=await lease.journal(),state=await lease.store()
    await trigger.click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(colour)
    await until(async()=>(await pixels())[index].some((v,k)=>v!==original[index][k]),"Isolated colour draft")
    assert.deepEqual(await lease.journal(),prior)
    await hex.press("Enter")
    if(await hex.isVisible())await hex.press("Escape")
    const rgba=colour.match(/../g).map(s=>parseInt(s,16)).concat(255)
    const saved=await until(async()=>{const s=await lease.store();return s.revision===state.revision+1 && s},"One stage paint transaction")
    assert.deepEqual(saved.overrides[id][field],rgba)
    const changed=await designRaster(page),sample=await pixels()
    if(index!==1)assert.deepEqual(sample[index],rgba)
    else for(let k=0;k<3;k++)assert.ok(Math.abs(sample[1][k]-Math.round(original[1][k]*rgba[k]/255))<=2)
    for(const n of [0,1,2])if(n!==index)assert.deepEqual(sample[n],original[n])
    await editor.close();await open();await stage()
    await until(async()=>await designRaster(page)===changed,"Reopened exact authored frame")
    await select(id,label);await button(properties(),"Reset "+label+" to Original").click()
    await until(async()=>await designRaster(page)===base,"Restore exact source pixels")
    assert.equal((await lease.store()).overrides[id]?.[field],undefined)
    await button(page,"Undo").click();await until(async()=>await designRaster(page)===changed,"Undo reset")
    await button(page,"Redo").click();await until(async()=>await designRaster(page)===base,"Redo reset")
    evidence.checks.push({id,field,rgba,sample,base,changed})
  }
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"stage-paint-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
