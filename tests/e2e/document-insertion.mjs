import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],folder=path.dirname(output),screen="MENUPAGE_OPTIONS"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const plane=()=>page.locator('canvas[data-authored-screen="'+screen+'"][data-drawn="true"]')
async function inspect(id){
  await page.getByRole("textbox",{name:"Search Elements"}).fill(id)
  await tree(id).click()
}
async function insert(parent,label){
  await inspect(parent)
  await button(page,"Add Element").click()
  const before=await lease.store()
  await elementOption(page,label).click()
  const next=await until(async()=>{
    const state=await lease.store()
    return state.revision>before.revision && state
  },"Insert "+label+" in "+parent)
  assert.equal(next.revision,before.revision+1)
  const event=next.history[next.cursor-1]
  assert.equal(event.command,"insert")
  assert.equal(next.overrides[event.element]["core.instance"].parent,parent)
  assert.ok(event.element.startsWith(screen+"/instance/"))
  return event.element
}
async function opaquePoint(){
  return until(()=>plane().evaluate(canvas=>{
    const {width,height}=canvas,rgba=canvas.getContext("2d").getImageData(0,0,width,height).data
    const rect=canvas.getBoundingClientRect()
    for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
      const at=(y*width+x)*4
      if(rgba[at+3]===255)return {x:rect.left+(x+0.5)*rect.width/width,y:rect.top+(y+0.5)*rect.height/height,
        rgba:Array.from(rgba.slice(at,at+4))}
    }
  }),"Find painted Image artwork above the source screen")
}
try{
  const open=async()=>{
    page=await editor.launch(path.join(folder,"document-insertion"))
    await lease.connect(page)
  }
  await open()
  const group=await insert(screen,"Container"),image=await insert(group,"Image")
  await inspect(screen)
  await page.getByRole("textbox",{name:"Search Elements"}).fill("")
  const point=await opaquePoint()
  await page.mouse.click(point.x,point.y)
  await until(async()=>await tree(image).getAttribute("aria-selected")==="true","Select the foreground image through Options")
  const before=await lease.journal()
  await editor.close()
  await open()
  await inspect(image)
  const reopened=await opaquePoint()
  assert.deepEqual(reopened.rgba,point.rgba)
  assert.deepEqual(await lease.journal(),before)
  evidence.checks.push({screen,parent:group,owner:image,point,reopened})
  evidence.outcome="Passed"
}catch(error){
  process.exitCode=1;evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
}finally{
  try{await editor.close();await lease.close()}catch(error){process.exitCode=1;evidence.cleanupError=String(error);evidence.outcome="Failed"}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
