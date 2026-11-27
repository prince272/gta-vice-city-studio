import assert from "node:assert/strict"
import {composeNameAcrossBlur} from "./name-composition.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {inspectMainMenuOwners} from "./main-menu-owners.mjs"

const output=process.argv[2],dir=path.dirname(output),main="MENUPAGE_START_MENU"
const lockJourney=path.basename(output,".json")==="main-menu-editor-locks"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const searchTree=()=>page.getByLabel("Search Elements",{exact:true})
const field=id=>panel().getByRole("textbox",{name:id===main?"Document Name":"Instance Name",exact:true})

async function connect(){
  page=await editor.launch(path.join(dir,"owner-metadata-profile"))
  await lease.connect(page)
  for(const id of [main,main+"/backdrop",main+"/highlight",main+"/cursor"]){
    if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
  }
}
async function add(parent,preset){
  await tree(parent).click()
  await button(page,"Add Element").click()
  const before=await lease.store()
  await elementOption(page,preset.label).click()
  const created=await until(async()=>{
    const value=await lease.store()
    assert.ok(value.revision<=before.revision+1)
    return value.revision===before.revision+1 && value
  },"Insert "+preset.label)
  const record=created.history[created.cursor-1]
  assert.equal(record.command,"insert")
  assert.equal(created.overrides[record.element]["core.instance"].parent,parent)
  return record.element
}
async function inspect(id){
  await tree(id).click()
  await panel().getByLabel("Search Properties").fill("Name")
}
function runtimeState(state){
  const {editor,history,cursor,revision,runtimeRevision,...rest}=state
  return {...rest,runtimeRevision:runtimeRevision??revision}
}
async function edit(id,expected,action,label,delta,baseline,property="core.name"){
  evidence.step=label+" on "+id
  const before=await lease.store()
  const change={...before.editor?.[id]}
  if(expected===null)delete change[property]
  else change[property]=expected
  const editorState={...before.editor,[id]:change}
  if(!Object.keys(change).length)delete editorState[id]
  await action()
  const after=await until(async()=>{
    const value=await lease.store()
    assert.ok(value.revision<=before.revision+1,evidence.step)
    return value.revision===before.revision+1 && value
  },evidence.step)
  assert.equal(after.cursor,before.cursor+delta)
  assert.deepEqual(after.editor??{},editorState)
  assert.deepEqual(runtimeState(after),baseline)
  return after.revision
}

async function auditNames(owners,baseline,runtime){
  const results=[]
  for(const {id,preset,parent} of owners){
    await inspect(id)
    const input=field(id),original=await input.inputValue()
    const alias=id===main?"É"+"🚗".repeat(127):"mÍ "+original+" É"
    const raster=await designRaster(page),before=await lease.journal()
    for(const invalid of id===main?["   "," \ufeff ","🚗".repeat(129),"A\u0007Z"]:["   "]){
      await input.fill(invalid);await input.press("Enter")
      assert.equal(await input.getAttribute("aria-invalid"),"true")
      await input.press("Escape")
      assert.equal(await input.inputValue(),original)
    }
    assert.deepEqual(await lease.journal(),before)
    const saved=await edit(id,alias,async()=>{
      if(id===main)await composeNameAcrossBlur(input,alias,()=>lease.journal())
      else if(id===main+"/entry/1"){
        await tree(id).press("Shift+F10")
        await page.getByRole("menuitem",{name:"Rename",exact:true}).press("Enter")
        const inline=page.getByRole("textbox",{name:"Rename "+original,exact:true})
        await composeNameAcrossBlur(inline,alias,()=>lease.journal())
      }else{await input.fill(alias);await input.press("Enter")}
    },"Rename",1,runtime)
    await until(async()=>await tree(id).getAttribute("aria-label")===alias,"Named tree owner")
    assert.equal(await designRaster(page),raster)
    const undone=await edit(id,null,()=>button(page,"Undo").click(),"Undo",-1,runtime)
    await until(async()=>await input.inputValue()===original,"Undo name")
    const redone=await edit(id,alias,()=>button(page,"Redo").click(),"Redo",1,runtime)
    await until(async()=>await input.inputValue()===alias,"Redo name")
    results.push({owner:id,preset,parent,original,alias,saved,undone,redone})
  }
  const namedBytes=await lease.journal()
  await editor.close();await connect();await searchTree().fill(main)
  for(const {owner:id,alias} of results){
    assert.equal(await tree(id).getAttribute("aria-label"),alias)
    await inspect(id);assert.equal(await field(id).inputValue(),alias)
  }
  assert.deepEqual(await lease.journal(),namedBytes)
  for(const owner of results){
    const {owner:id,original}=owner
    await inspect(id)
    const reset=owner.preset?"Reset Name to Creation Defaults":"Restore Original Name"
    owner.restored=await edit(id,null,()=>button(panel(),reset).click(),reset,1,runtime)
    await until(async()=>await tree(id).getAttribute("aria-label")===original && await field(id).inputValue()===original,"Restored owner")
    assert.equal(await button(panel(),reset).count(),0)
    owner.undoReset=await edit(id,owner.alias,()=>button(page,"Undo").click(),"Undo reset",-1,runtime)
    await until(async()=>await field(id).inputValue()===owner.alias,"Undo reset restored exact alias")
    owner.redoReset=await edit(id,null,()=>button(page,"Redo").click(),"Redo reset",1,runtime)
    await until(async()=>await field(id).inputValue()===original,"Redo reset restored original or creation name")
  }
  const restoredBytes=await lease.journal()
  await editor.close();await connect();await searchTree().fill(main)
  for(const record of results){
    assert.equal(await tree(record.owner).getAttribute("aria-label"),record.original)
    evidence.checks.push({id:"owner-name-recovery",...record,field:"core.name",scope:"editor",state:"normal",
      verified:["empty-name rejection","draft cancellation","one editor transaction","unchanged Design raster and runtime revision",
        "Undo","Redo","reconnect",record.preset?"Reset Name to Creation Defaults":"Restore Original Name","Undo reset","Redo reset","reopen restored"],
      ...(record.owner===main?{scalarCounts:{accepted:128,rejected:129},controlCharacterRejected:true}:{})})
  }
  assert.deepEqual(await lease.journal(),restoredBytes)
  assert.deepEqual((await lease.store()).editor??{},baseline.editor??{})
}

async function auditLocks(owners,baseline,runtime){
  const search=()=>panel().getByLabel("Search Properties")
  const locked=()=>panel().getByRole("switch",{name:"Editor Locked",exact:true})
  const records=[]
  await searchTree().fill(main)
  const elements=owners.filter(item=>item.id!==main)
  const depths=await Promise.all(elements.map(item=>tree(item.id).getAttribute("aria-level")))
  assert.ok(depths.every(level=>Number.isInteger(Number(level)) && Number(level)>1))
  // A parent lock protects its descendants. Start with the deepest actual tree level.
  const byDepth=elements.map((item,i)=>({...item,depth:Number(depths[i])})).sort((a,b)=>b.depth-a.depth)
  for(const {id,preset,parent} of byDepth){
    await inspect(id)
    const name=await field(id).inputValue()
    const command=verb=>tree(id).locator("..").getByRole("button",{name:verb+" Element · "+name,exact:true})
    const paint=await designRaster(page)
    const lock=async(value,act,label,delta=1)=>edit(id,value?true:null,act,label,delta,runtime,"editor.lock")
    const saved=await lock(true,()=>command("Lock").press("Space"),"Lock")
    await until(async()=>await field(id).isDisabled(),"Protect the inspected name")
    assert.equal(await tree(id).getAttribute("aria-selected"),"true")
    assert.equal(await designRaster(page),paint)
    const undone=await lock(false,()=>button(page,"Undo").click(),"Undo lock",-1)
    await until(async()=>await field(id).isEnabled(),"Undo unlocks the field")
    const redone=await lock(true,()=>button(page,"Redo").click(),"Redo lock")
    await until(async()=>await field(id).isDisabled(),"Redo protects the field")
    await search().fill("Editor Locked")
    assert.equal(await locked().getAttribute("aria-checked"),"true")
    records.push({owner:id,preset,parent,name,saved,undone,redone})
  }
  const lockedBytes=await lease.journal()
  await editor.close();await connect();await searchTree().fill(main)
  for(const record of records.toReversed()){
    const {owner:id}=record
    await inspect(id)
    assert.equal(await field(id).isDisabled(),true)
    await search().fill("Editor Locked")
    assert.equal(await locked().getAttribute("aria-checked"),"true")
    if(record===records.at(-1))assert.deepEqual(await lease.journal(),lockedBytes)
    record.restored=await edit(id,null,()=>locked().press("Space"),"Unlock",1,runtime,"editor.lock")
    await until(async()=>await locked().getAttribute("aria-checked")==="false","Explicit unlock")
    await search().fill("Name");assert.equal(await field(id).isEnabled(),true)
  }
  const restoredBytes=await lease.journal()
  await editor.close();await connect();await searchTree().fill(main)
  for(const record of records){
    await inspect(record.owner)
    assert.equal(await field(record.owner).isEnabled(),true)
    assert.equal(await field(record.owner).inputValue(),record.name)
    evidence.checks.push({id:"owner-lock-recovery",...record,field:"editor.lock",state:"normal",scope:"editor",
      verified:["tree lock","inspection","name protected","selection retained","unchanged Design raster and runtime revision",
        "Undo","Redo","reconnect","explicit unlock","reopen unlocked"]})
  }
  assert.deepEqual(await lease.journal(),restoredBytes)
  assert.deepEqual((await lease.store()).editor??{},baseline.editor??{})
}

try{
  await connect()
  const owners=await inspectMainMenuOwners(page)
  assert.equal(owners.length,17)
  await searchTree().fill(main)
  const catalogue=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/element-presets.json",import.meta.url),"utf8"))
  let container
  for(const parentType of ["Screen","ContainerElement"]){
    const parent=parentType==="Screen"?main:container
    for(const [key,preset] of Object.entries(catalogue)){
      if(preset.policy!=="public" || !preset.parents.includes(parentType))continue
      const id=await add(parent,preset)
      owners.push({id,preset:key,parent})
      if(key==="container" && parent===main)container=id
    }
  }
  const baseline=await lease.store(),runtime=runtimeState(baseline)
  if(lockJourney)await auditLocks(owners,baseline,runtime)
  else await auditNames(owners,baseline,runtime)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
