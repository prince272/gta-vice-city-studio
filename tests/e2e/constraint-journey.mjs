import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,editorFailure,elementOption,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

export const main="MENUPAGE_START_MENU"
export const horizontal="layout.constraintX",vertical="layout.constraintY"
export const constraintAxes={
  [horizontal]:{direction:"Horizontal",start:"x",length:"width",choices:["Left","Center","Right","Left and right","Scale"],
    buttons:["Left","Horizontal center","Right"]},
  [vertical]:{direction:"Vertical",start:"y",length:"height",choices:["Top","Center","Bottom","Top and bottom","Scale"],
    buttons:["Top","Vertical center","Bottom"]},
}
export const label=field=>`${constraintAxes[field].direction} Constraint`
export const optionOrder=field=>[0,2,3,1,4].map(value=>constraintAxes[field].choices[value])

export function assertBox(actual,expected,message,tolerance=0.2){
  for(const key of Object.keys(expected))
    assert.ok(Math.abs(actual[key]-expected[key])<tolerance,`${message} ${key}: expected ${expected[key]}, received ${actual[key]}`)
}

export function response(box,field,mode,reference,extent){
  const {start,length}=constraintAxes[field],delta=extent-reference
  return {
    ...box,
    [start]:mode===4?box[start]*extent/reference:box[start]+(mode===1?delta/2:mode===2?delta:0),
    [length]:mode===4?box[length]*extent/reference:mode===3?box[length]+delta:box[length],
  }
}

export function assertSharedConstraintReferences(before,after,owners,parents){
  const basisField="core.sharedConstraintBasis",others={...after.overrides}
  for(const owner of owners){
    const {[basisField]:previous={},...beforeLocal}=before.overrides[owner]
    const {[basisField]:references,...afterLocal}=after.overrides[owner]
    assert.deepEqual(afterLocal,beforeLocal)
    const siblings={...references}
    for(const [axis,parent] of Object.entries(parents)){
      assert.equal(afterLocal[axis],undefined)
      const reference=references?.[axis]
      assert.ok(reference,`Capture the ${axis} reference for ${owner}`)
      assert.deepEqual(Object.keys(reference).sort(),["offset","parent","sizeOffset"])
      assert.equal(reference.parent,parent)
      assert.ok(Number.isFinite(reference.offset) && Number.isFinite(reference.sizeOffset))
      delete siblings[axis]
    }
    assert.deepEqual(siblings,Object.fromEntries(Object.entries(previous).filter(([axis])=>!Object.hasOwn(parents,axis))))
    others[owner]=before.overrides[owner]
  }
  assert.deepEqual(others,before.overrides)
}

export function constraintJourney(output,profile){
  const directory=path.dirname(output)
  const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
  const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
  let page
  const tree=id=>page.locator(`[data-instance-id="${id}"]`)
  const canvas=()=>page.locator("canvas.design-surface")
  const field=id=>page.locator(`[data-property-id="${id}"]:visible`)
  const search=text=>page.getByLabel("Search Properties").fill(text)
  const combo=id=>field(id).getByRole("combobox",{name:label(id),exact:true})
  const controlText=id=>combo(id).locator('[data-slot="select-value"]').innerText()
  const diagram=()=>page.getByRole("group",{name:"Constraint diagram",exact:true})
  const visual=(id,value)=>button(diagram(),constraintAxes[id].buttons[value])
  const diagramValue=id=>diagram().getAttribute("data-constraint-"+constraintAxes[id].direction.toLowerCase())
  const expand=async id=>{if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()}
  const select=async(id,filter="Constraints")=>{await tree(id).click();await search(filter)}
  async function open(){
    page=await editor.launch(path.join(directory,profile))
    await lease.connect(page)
    await canvas().filter({visible:true}).waitFor()
    await until(async()=>await canvas().getAttribute("data-drawn")==="true","Design is drawn")
    await expand(main)
  }
  async function size(width,height){
    await button(page,"Preview Size").click()
    await page.getByRole("menuitemradio",{name:`${width} × ${height}`,exact:true}).click()
    await until(async()=>await canvas().getAttribute("data-raster")===`${width}x${height}`,`Render preview ${width} × ${height}`)
  }
  async function bounds(id){
    return page.locator(`.design-selection[data-owner="${id}"]`).evaluate(node=>{
      const surface=document.querySelector("canvas.design-surface"),view=surface.getBoundingClientRect(),box=node.getBoundingClientRect()
      return {x:(box.left-view.left)*surface.width/view.width,y:(box.top-view.top)*surface.height/view.height,
        width:box.width*surface.width/view.width,height:box.height*surface.height/view.height}
    })
  }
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
    await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),`Paint ${action}`)
    evidence.checks.push({action,revision:after.revision,command})
    return after
  }
  async function choose(id,value,command="set",useDropdown=false){
    const name=constraintAxes[id].choices[value]
    useDropdown ||= value>=3
    if(useDropdown)await combo(id).press("Enter")
    const state=await commit(`Set ${label(id)} to ${name}`,command,()=>useDropdown?
      page.getByRole("option",{name,exact:true}).click():visual(id,value).press("Space"))
    assert.equal(await controlText(id),name)
    assert.equal(await diagramValue(id),String(value))
    return state
  }
  async function list(id){
    await combo(id).press("Enter")
    assert.deepEqual(await page.getByRole("option").allTextContents(),optionOrder(id))
    await page.keyboard.press("Escape")
  }
  function resetAll(){
    return commit("Reset both constraints","reset-constraints",()=>button(page,"Reset constraints").click())
  }
  async function insert(parent,name){
    await select(parent,"")
    await button(page,"Add Element").click()
    const state=await commit(`Insert ${name}`,"insert",()=>elementOption(page,name).click())
    const owner=state.history.at(-1).element
    await expand(parent)
    assert.equal(state.overrides[owner]["core.instance"].parent,parent)
    return owner
  }
  function observe(owner,id,scope,verified){
    const options=optionOrder(id)
    evidence.checks.push({id:"property-observations",owner,field:id,scope,state:"normal",verified,options,listedOptions:options})
  }
  async function run(work){
    try{
      await open();await work()
      await editor.close()
      assert.equal(evidence.gameplaySessionsStarted,0)
      evidence.outcome="Passed";delete evidence.step
    }catch(error){
      evidence.failure=String(error.stack??error)
      if(page && !page.isClosed()){
        evidence.editor=await editorFailure(page)
        await page.screenshot({path:path.join(directory,`${profile}-failure.png`)})
      }
      console.error(evidence.step,error);process.exitCode=1
    }finally{
      try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
      try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
      await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
    }
  }
  return {get page(){return page},evidence,editor,lease,tree,canvas,field,search,select,expand,open,size,bounds,
    combo,controlText,diagram,diagramValue,visual,commit,choose,list,resetAll,insert,observe,run}
}
