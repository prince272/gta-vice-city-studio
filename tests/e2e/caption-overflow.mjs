import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"caption-overflow-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await search("")}
async function commit(action,command,perform,delta=1,measuredOwner){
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
  const expected=structuredClone(before.originals)
  if(measuredOwner && expected[measuredOwner] && expected[measuredOwner]["layout.width"]===undefined){
    for(const key of ["layout.width","layout.height"]){
      const value=after.originals[measuredOwner][key]
      assert.ok(Number.isFinite(value) && value>0,"Capture the original caption extent")
      expected[measuredOwner][key]=value
    }
  }
  assert.deepEqual(after.originals,expected)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+action)
  evidence.checks.push({action,revision:after.revision,command})
  return after
}
async function instanceScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function add(preset){
  await select(main)
  await button(page,"Add Element").click()
  const added=await commit("Add "+preset,"insert",()=>elementOption(page,preset).click())
  return added.history.at(-1).element
}
async function create(source,name){
  await select(source)
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  await button(page,"Return to Properties").click()
  return created.history.at(-1).element
}
async function link(id,name){
  await select(id)
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link "+id,"shared-apply",()=>button(page,"Apply Shared Design").click())
}

const overflow="layout.overflow", choices=["Visible","Clip"]
const control=()=>field(overflow).getByRole("combobox",{name:"Overflow",exact:true})
async function choose(label,option){
  await page.getByRole("combobox",{name:label,exact:true}).press("Enter")
  await page.getByRole("option",{name:option,exact:true}).click()
}
async function setOverflow(option,command="set"){
  return commit("Choose "+option+" overflow",command,()=>choose("Overflow",option))
}
async function modes(owner){
  await select(owner)
  await search("Overflow")
  assert.equal(await control().count(),0,"Content caption has no overflow choice")
  await search("Sizing")
  await commit("Fix "+owner+" bounds","set",()=>choose("Sizing","Fixed"),1,owner)
  await search("Width")
  const width=field("layout.width").getByLabel("Width",{exact:true})
  await width.fill("14.25")
  await commit("Narrow "+owner,"set",()=>width.press("Enter"))
  await search("Overflow")
  evidence.step="Inspect Fixed Overflow on "+owner
  assert.equal(await control().count(),1,evidence.step)
}
async function listOptions(){
  const saved=await lease.journal(),paint=await designRaster(page)
  await control().press("Enter")
  await page.getByRole("option",{name:"Clip",exact:true}).waitFor()
  assert.deepEqual((await page.getByRole("option").allTextContents()).map(text=>text.trim()),choices)
  await page.keyboard.press("Escape")
  assert.deepEqual(await lease.journal(),saved)
  assert.equal(await designRaster(page),paint)
}
async function picture(){
  return canvas().evaluate(node=>node.toDataURL("image/png"))
}
async function difference(owner,before){
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(async(node,previous)=>{
    const canvas=document.querySelector("canvas.design-surface"),view=canvas.getBoundingClientRect(),outline=node.getBoundingClientRect()
    const x=(outline.left-view.left)*canvas.width/view.width,y=(outline.top-view.top)*canvas.height/view.height
    const w=outline.width*canvas.width/view.width,h=outline.height*canvas.height/view.height
    const image=new Image()
    image.src=previous
    await image.decode()
    const reference=document.createElement("canvas")
    reference.width=canvas.width
    reference.height=canvas.height
    const saved=reference.getContext("2d")
    saved.drawImage(image,0,0)
    const a=saved.getImageData(0,0,canvas.width,canvas.height).data,b=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data
    let outside=0,inside=0
    for(let i=0;i<a.length;i+=4){
      if(a[i]===b[i] && a[i+1]===b[i+1] && a[i+2]===b[i+2] && a[i+3]===b[i+3])continue
      const px=i/4%canvas.width,py=Math.floor(i/4/canvas.width)
      if(px<x-2 || px>x+w+2 || py<y-2 || py>y+h+2)outside++
      else inside++
    }
    return {outside,inside,box:{x,y,w,h}}
  },before)
}
async function frame(owner){
  return canvas().evaluate((node,id)=>JSON.parse(node.dataset.buttonFrames)[id],owner)
}
async function exercise(owner){
  await modes(owner)
  const original=owner===heading?"Clip":"Visible",alternate=owner===heading?"Visible":"Clip"
  assert.equal((await control().innerText()).trim(),original)
  await listOptions()
  const originalPicture=await picture(),originalHash=await designRaster(page),before=await lease.store()
  const originalFrame=owner===heading?null:await frame(owner)
  const changed=await setOverflow(alternate)
  assert.equal(changed.overrides[owner][overflow],choices.indexOf(alternate))
  for(const id of [heading,...rows].filter(id=>id!==owner))assert.deepEqual(changed.overrides[id],before.overrides[id])
  const changedHash=await designRaster(page),diff=await difference(owner,originalPicture)
  assert.ok(diff.outside>0,JSON.stringify({owner,diff}))
  if(originalFrame){
    const active=await frame(owner)
    assert.deepEqual(active.hit,originalFrame.hit)
    assert.deepEqual(active.bounds,originalFrame.bounds)
    assert.deepEqual([active.hit.left,active.hit.right],[null,null])
  }
  const saved=await lease.journal()
  await editor.close()
  await open()
  await select(owner)
  await search("Overflow")
  assert.equal((await control().innerText()).trim(),alternate)
  assert.equal(await designRaster(page),changedHash)
  assert.deepEqual(await lease.journal(),saved)
  await setOverflow(original)
  assert.equal(await designRaster(page),originalHash)
  await setOverflow(alternate)
  await commit("Reset source overflow","reset",()=>button(field(overflow),"Reset Overflow to Original").click())
  assert.equal(await designRaster(page),originalHash)
  await commit("Undo source Reset","reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),changedHash)
  await commit("Redo source Reset","reset",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),originalHash)
  evidence.checks.push({id:"property-observations",owner,field:overflow,state:"normal",scope:"instance",options:choices,listedOptions:choices,
    verified:["control","effective-value","setter","design","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved","cancel"],diff})
}
async function shared(source,owners,newUsers){
  const name="Overflow "+source.split("/").at(-1),design=await create(source,name)
  for(const id of [...owners,...newUsers])await link(id,name)
  await select(source)
  await button(page,"Edit Shared").click()
  await search("Overflow")
  assert.equal((await control().innerText()).trim(),source===heading?"Mixed":"Visible")
  await listOptions()
  const original=await designRaster(page)
  const clipped=await setOverflow("Clip","shared-set")
  assert.equal(clipped.sharedDesigns[design].fields[overflow],1)
  const clipHash=await designRaster(page)
  await setOverflow("Visible","shared-set")
  const visibleHash=await designRaster(page)
  assert.notEqual(clipHash,visibleHash)
  await commit("Reset definition overflow","shared-reset",()=>button(field(overflow),"Reset Overflow to Creation Defaults").click())
  assert.equal(await designRaster(page),original)
  await commit("Undo definition Reset","shared-reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),visibleHash)
  await commit("Redo definition Reset","shared-reset",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),original)
  await setOverflow("Clip","shared-set")
  await instanceScope()
  const saved=await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await lease.journal(),saved)
  for(const owner of owners){
    await select(owner)
    await search("Overflow")
    assert.equal((await control().innerText()).trim(),"Clip")
    evidence.checks.push({id:"property-observations",owner,field:overflow,state:"normal",scope:"shared-definition",options:choices,listedOptions:choices,
      verified:["control","effective-value","setter","design","single-commit","scoped-reset","undo-redo","reopen","cancel"]})
  }
  const owner=owners[0]
  await select(owner)
  await search("Overflow")
  const pinned=await setOverflow("Visible")
  assert.equal(pinned.overrides[owner][overflow],0)
  await button(field(overflow),"Reset Overflow").click()
  await commit("Inherit shared overflow","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal((await control().innerText()).trim(),"Clip")
}
async function sourceBand(){
  const owner=rows[2]
  await select(owner)
  await search("Overflow")
  await setOverflow("Clip")
  await chooseZoom(page,50)
  const row=await frame(owner),box=await canvas().boundingBox()
  await select(main)
  const saved=await lease.journal()
  await page.mouse.click(box.x+box.width*0.18,box.y+box.height*(row.hit.top+10)/448)
  await until(async()=>await tree(owner).getAttribute("aria-selected")==="true","Source band receives input outside the fixed caption")
  assert.deepEqual(await lease.journal(),saved)
  await search("Overflow")
  await setOverflow("Visible")
  evidence.checks.push({owner,action:"Selected the clipped-width row through its original full-width input band",hit:row.hit})
}
async function mixedSelection(){
  await select(rows[0])
  await search("Overflow")
  await setOverflow("Clip")
  await tree(rows[1]).click({modifiers:["Control"]})
  await search("Overflow")
  assert.equal((await control().innerText()).trim(),"Mixed")
  const result=await setOverflow("Clip")
  for(const owner of rows.slice(0,2))assert.equal(result.overrides[owner][overflow],1)
  const cleared=await setOverflow("Visible")
  for(const owner of rows.slice(0,2))assert.equal(cleared.overrides[owner]?.[overflow],undefined)
}
try{
  await open()
  for(const owner of [heading,...rows])await exercise(owner)
  await mixedSelection()
  await sourceBand()
  const text=await add("Text"),buttonId=await add("Button"),menuText=await add("Menu Text Button")
  for(const id of [text,buttonId,menuText]){
    await modes(id)
    assert.equal((await control().innerText()).trim(),"Visible")
  }
  await shared(heading,[heading],[text])
  await shared(rows[0],rows,[buttonId,menuText])
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"caption-overflow-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
