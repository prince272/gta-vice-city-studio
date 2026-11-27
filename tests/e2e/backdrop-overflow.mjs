import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"backdrop-overflow-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  for(const owner of [main,backdrop]){
    if(await tree(owner).getAttribute("aria-expanded")==="false")await tree(owner).locator(".disclosure").click()
  }
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-pointer-shown")==="true","Fixed pointer sample")
}
async function select(id,query=""){await tree(id).click();await search(query)}
async function commit(action,command,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const received=await lease.store()
    assert.ok(received.revision<=before.revision+1,action)
    return received.revision===before.revision+1 && received
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+action)
  evidence.checks.push({action,revision:after.revision,command})
  return after
}
async function size(w,h){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:w+" × "+h,exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-raster")===w+"x"+h,"Preview "+w+" × "+h)
}
async function selectionBounds(owner){
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const surface=document.querySelector("canvas.design-surface"),view=surface.getBoundingClientRect(),box=node.getBoundingClientRect()
    return {x:(box.left-view.left)*surface.width/view.width,y:(box.top-view.top)*surface.height/view.height,
      width:box.width*surface.width/view.width,height:box.height*surface.height/view.height}
  })
}
const frame=backdrop+"/frame/left",heading=main+"/heading",key="layout.overflow"
const choice=()=>field(key).getByRole("combobox",{name:"Overflow",exact:true})
const px=()=>canvas().evaluateHandle(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data)
async function same(digest,label){await until(async()=>await designRaster(page)===digest,label)}
async function choose(key,label,name){
  await field(key).getByRole("combobox",{name:label,exact:true}).click()
  return commit("Choose "+name+" "+label,"set",()=>page.getByRole("option",{name,exact:true}).click())
}
async function number(owner,id,label,value){
  await select(owner,label)
  const input=field(id).getByLabel(label,{exact:true}).and(page.locator("input"))
  await input.fill(String(value))
  return commit("Set "+owner+" "+label+" = "+value,"set",()=>input.press("Enter"))
}
async function inspect(){
  await select(backdrop,"Overflow")
  evidence.step="Find Overflow on Menu Backdrop"
  await until(async()=>await choice().count()===1,evidence.step)
}
try{
  await open();await size(1280,720);await chooseZoom(page,25);await inspect()
  assert.equal((await choice().innerText()).trim(),"Clip")
  const baseline=await lease.store(),stock=await designRaster(page),raw=await lease.journal()
  await choice().click()
  const options=(await page.getByRole("option").allTextContents()).map(s=>s.trim())
  assert.deepEqual(new Set(options),new Set(["Clip","Visible"]))
  await choice().press("Escape");assert.deepEqual(await lease.journal(),raw)
  await select(backdrop,"Sizing");await choose("layout.sizing","Sizing","Fixed")
  await number(backdrop,"layout.width","Width",320);await number(backdrop,"layout.height","Height",224)
  await number(backdrop,"layout.x","X",160);await number(backdrop,"layout.y","Y",112)
  await number(image,"transform.rotation","Rotation",32)
  await number(frame,"transform.rotation","Rotation",19)
  await number(backdrop,"surface.opacity","Opacity",60)
  const clipped=await designRaster(page),clipPixels=await px()
  await select(image);const clippedBox=await selectionBounds(image)
  const peers={}
  for(const owner of [logo,heading]){await select(owner);peers[owner]=await selectionBounds(owner)}
  await inspect();const before=await lease.store()
  const changed=await choose(key,"Overflow","Visible")
  assert.deepEqual(changed.overrides,{...before.overrides,[backdrop]:{...before.overrides[backdrop],[key]:0}})
  const visible=await until(async()=>{const next=await designRaster(page);return next!==clipped && next},"Paint Overflow outside the root")
  evidence.step="Compare the clipped and visible backdrop pixels"
  const observed=await canvas().evaluate((c,clip)=>{
    const next=c.getContext("2d").getImageData(0,0,c.width,c.height).data
    let exterior=0,interior=0,insideErrors=0,interiorMaxDifference=0,exteriorMaxAlpha=0
    const examples=[]
    for(let y=0;y<c.height;y+=2)for(let x=0;x<c.width;x+=2){
      const at=(c.width*y+x)*4
      if(x>322 && x<958 && y>182 && y<538){
        interior++
        const difference=Math.max(...[0,1,2,3].map(k=>Math.abs(next[at+k]-clip[at+k])))
        interiorMaxDifference=Math.max(interiorMaxDifference,difference)
        if(difference>1){
          insideErrors++
          if(examples.length<4)examples.push({x,y,clip:[...clip.slice(at,at+4)],visible:[...next.slice(at,at+4)]})
        }
      }else if((x<318 || x>962 || y<178 || y>542) && clip[at+3]===0 && next[at+3]){
        exterior++;exteriorMaxAlpha=Math.max(exteriorMaxAlpha,next[at+3])
      }
    }
    return {exterior,interior,insideErrors,interiorMaxDifference,exteriorMaxAlpha,examples}
  },clipPixels)
  await clipPixels.dispose()
  evidence.overflowPixels=observed
  assert.ok(observed.exterior>300 && observed.interior>300,JSON.stringify(observed))
  assert.equal(observed.insideErrors,0);assert.ok(Math.abs(observed.exteriorMaxAlpha-153)<=1,JSON.stringify(observed))
  evidence.checks.push({id:"overflow-pixel-comparison",...observed})
  await select(image);const box=await selectionBounds(image)
  assert.deepEqual(box,clippedBox,"Overflow changes painted pixels without changing the Image layout outline")
  evidence.checks.push({id:"selection-layout-independent-of-overflow",owner:image,clippedBox,box})
  for(const id of [logo,heading]){await select(id);assert.deepEqual(await selectionBounds(id),peers[id])}
  const journal=await lease.journal()
  await editor.close();await open();await inspect();await same(visible,"Reopen unclipped backdrop")
  assert.deepEqual(await lease.journal(),journal);assert.equal((await choice().innerText()).trim(),"Visible")
  await commit("Reset only backdrop Overflow","reset",()=>button(page,"Reset Overflow to Original").click())
  await same(clipped,"Reset the clip boundary")
  await commit("Undo Overflow Reset","reset",()=>button(page,"Undo").click(),-1);await same(visible,"Undo restores overflow")
  await commit("Redo Overflow Reset","reset",()=>button(page,"Redo").click());await same(clipped,"Redo clip")
  await select(backdrop);await tree(logo).click({modifiers:["Control"]});await search("Overflow")
  const multi=await choose(key,"Overflow","Visible")
  for(const id of [backdrop,logo])assert.equal(multi.overrides[id][key],0)
  const toggle=()=>tree(image).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock the source child","lock",()=>toggle().click())
  await inspect();assert.ok(await choice().isDisabled())
  await search("");assert.ok(await button(page,"Reset to Original").isDisabled())
  await commit("Unlock the source child","lock",()=>toggle().click())
  for(const id of [backdrop,logo,image,frame]){
    await select(id);await commit("Reset "+id,"reset",()=>button(page,"Reset to Original").click())
  }
  await same(stock,"Root and owned part Reset restores the stock source composition")
  assert.deepEqual((await lease.store()).overrides,baseline.overrides)
  evidence.checks.push({id:"property-observations",owner:backdrop,field:key,state:"normal",scope:"instance",options,listedOptions:options,
    verified:["control","effective-value","setter","design","single-commit","cancel","scoped-reset","undo-redo","reopen","sibling-preserved"]})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"backdrop-overflow-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
