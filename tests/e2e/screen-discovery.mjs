import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {editorFailure,privateAuthoringLease,profileEditorStep,stoppedEditor} from "./stopped-editor.mjs"
import {menuSourceOwners} from "./menu-source-owners.mjs"
import {inspectStockControls} from "./stock-control-inventory.mjs"

const output=process.argv[2],evidence={outcome:"Failed",gameplaySessionsStarted:null,screens:[]}
const lease=privateAuthoringLease(output,"main-menu-placement"),editor=stoppedEditor(evidence)
const scope=path.basename(output)
const mainSurvey=scope==="main-menu-stock-controls.json"
const survey=mainSurvey || scope==="stock-control-inventory.json"
const inspect = profileEditorStep(evidence,"Read selected stock inspector",inspectStockControls)
const catalogue=async name=>JSON.parse(await fs.readFile(new URL("../../resources/catalogue/"+name+".json",import.meta.url)))
let page

async function run(){
  const [menu,hud,names]=await Promise.all(["wasm-menus","hud-bank-captions","menu-entry-names"].map(catalogue))
  const expected=[...menu.screens,hud.screen]
  page=await editor.launch(path.join(path.dirname(output),"screen-discovery-profile"))
  await lease.connect(page)
  const tree=page.getByRole("tree",{name:"Elements",exact:true}),row=id=>tree.locator('[data-instance-id="'+id+'"]')
  const viewport=tree.locator('xpath=ancestor::*[@data-slot="scroll-area-viewport"][1]')
  const offsets=new Map()
  async function scroll(top){
    return viewport.evaluate(async(element,top)=>{
      element.scrollTop=top
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
      return {at:element.scrollTop,step:Math.max(1,Math.floor(element.clientHeight*0.75)),
        end:element.scrollTop+element.clientHeight>=element.scrollHeight-1}
    },top)
  }
  async function scan({owner,target}={}){
    const found=new Map()
    let top=0
    while(true){
      const position=await scroll(top)
      const state=await tree.evaluate(node=>{
        const viewport=node.closest('[data-slot="scroll-area-viewport"]'),outer=viewport.getBoundingClientRect()
        const rows=Array.from(node.querySelectorAll('[data-instance-id]'),(row,i)=>({
          id:row.dataset.instanceId,owner:row.dataset.ownerScreen,index:Number(row.closest("[data-index]")?.dataset.index??i),
          offset:row.getBoundingClientRect().top-outer.top+viewport.scrollTop,
          name:row.getAttribute("aria-label"),path:row.title,depth:Number(row.getAttribute("aria-level")),
          expanded:row.getAttribute("aria-expanded"),glyph:row.querySelector(".element-glyph svg")?.getAttribute("class"),
          previews:row.querySelectorAll('img,canvas,[data-slot=skeleton]').length,background:getComputedStyle(row).backgroundImage,
        }))
        return {count:Number(node.dataset.logicalCount),rows}
      })
      for(const item of state.rows){
        offsets.set(item.id,item.offset)
        if(!owner || item.owner===owner)found.set(item.id,item)
      }
      if(target && found.has(target) || position.end || state.rows.length===state.count)break
      top=position.at+position.step
    }
    return [...found.values()].sort((a,b)=>a.index-b.index)
  }
  async function reveal(id){
    const item=row(id)
    if(!await item.count() && offsets.has(id))await scroll(offsets.get(id))
    if(!await item.count())await scan({target:id})
    assert.equal(await item.count(),1,"Reach logical tree row "+id)
    return item
  }
  // The stock survey uses keyboard activation on the same native disclosure buttons as its inspector.
  const toggle = item => survey ? item.locator(".disclosure").press("Enter") : item.locator(".disclosure").click()
  const saved=await lease.journal()
  const selected=()=>tree.getByRole("treeitem",{selected:true}).getAttribute("data-instance-id")
  const initial=await selected(),groups=new Set(expected.filter(s=>s.name.includes(" / ")).map(s=>s.name.split(" / ")[0]))
  const openedGroups=[]
  for(const name of groups){
    const group=await reveal("workflow/"+name)
    if(await group.getAttribute("aria-expanded")==="false"){
      await toggle(group)
      openedGroups.push("workflow/"+name)
    }
  }
  const expanded=[]
  for(const screen of expected){
    const root=await reveal(screen.id)
    if(await root.getAttribute("aria-expanded")==="true"){
      await toggle(root)
      expanded.push(screen.id)
    }
  }
  const seen=(await scan()).map(item=>item.id)
  const roots=[...expected.map(s=>s.id),...Array.from(groups,n=>"workflow/"+n)]
  assert.deepEqual(seen.sort(),roots.sort(),"One visible row per connected screen or reviewed workflow")
  assert.ok(!expected.some(screen=>screen.id.includes("LANGUAGE")), "Language screens are excluded")
  const forbidden=menu.screens.flatMap(screen=>screen.entries.filter(entry=>/LANGUAGE|CHANGELANG/.test(entry.action+" "+entry.target)))
  assert.deepEqual(forbidden,[])
  const inspectedScreens=mainSurvey ? expected.filter(screen=>screen.id==="MENUPAGE_START_MENU") : expected
  assert.ok(inspectedScreens.length,"The selected stock Inspector survey must have a source screen.")
  for(const screen of inspectedScreens){
    evidence.step=screen.id
    const root=await reveal(screen.id),owner=screen.id
    const {records}=menuSourceOwners(screen)
    assert.equal(await root.getAttribute("title"),screen.name)
    const logicalDepth=screen.name.includes(" / ")?2:1
    assert.equal(await root.getAttribute("aria-level"),String(logicalDepth))
    assert.equal(await root.getAttribute("aria-expanded"),records.size?"false":null,owner)
    if(records.size)await toggle(root)
    const parents=[...new Set([...records.values()].filter(parent=>parent!==owner))]
      .sort((a,b)=>a.split("/").length-b.split("/").length)
    for(const parent of parents){
      const branch=await reveal(parent)
      if(await branch.getAttribute("aria-expanded")==="false")await toggle(branch)
    }
    const rendered=(await scan({owner})).map(({offset,index,owner,...reading})=>reading)
    const byId=new Map(rendered.map(item=>[item.id,item]))
    assert.deepEqual(rendered.map(r=>r.id).sort(),[owner,...records.keys()].sort(),owner)
    assert.deepEqual(rendered.filter(r=>records.get(r.id)===owner && r.id.startsWith(owner+"/entry/")).map(r=>r.id),screen.entries.map(entry=>entry.id))
    for(const entry of screen.entries){
      const slot=/^SAVESLOT_([1-8])$/.exec(entry.saveSlot)
      const expectedName=slot?"Save Slot "+slot[1]:entry.id==="MENUPAGE_SAVE_CUSTOM_WARNING/entry/0"?"Save Message":names[entry.captionKey]
      assert.ok(expectedName,"Review the Studio name for "+entry.id)
      assert.equal(byId.get(entry.id).name,expectedName,entry.id)
    }
    assert.ok(byId.get(owner).glyph?.split(" ").includes("lucide-app-window"))
    for(const node of rendered){
      assert.equal(node.previews,0)
      assert.ok(!node.background.includes("url("))
      const parent=byId.get(records.get(node.id))
      if(parent){
        assert.equal(node.depth,parent.depth+1,node.id)
        assert.equal(node.path,parent.path+" / "+node.name,node.id)
        assert.equal(node.expanded,parents.includes(node.id)?"true":null,node.id)
      }
    }
    evidence.screens.push({id:owner,name:screen.name,sourceLine:screen.sourceLine,rows:rendered})
    if(survey){
      for(const item of rendered){
        evidence.step="Inspect "+item.id
        const target = await reveal(item.id)
        await target.press("Enter")
        // A cross-screen selection can finish asynchronously. Bind both panels to this owner.
        await target.and(tree.getByRole("treeitem",{selected:true})).waitFor()
        item.inspector=await inspect(page,item.id)
      }
    }
    for(const parent of parents.reverse())await toggle(await reveal(parent))
    if(records.size)await toggle(await reveal(owner))
  }
  for(const root of expanded)await toggle(await reveal(root))
  for(const group of openedGroups.reverse())await toggle(await reveal(group))
  if(survey){
    const properties = page.getByRole("tab",{name:"Properties",exact:true})
    if(await properties.getAttribute("aria-selected") !== "true") await properties.press("Enter")
    await page.getByRole("region",{name:"Selected properties"}).waitFor()
    evidence.ownersInspected=evidence.screens.reduce((sum,s)=>sum+s.rows.length,0)
    evidence.revision=(await lease.store()).revision
  }else assert.equal(await selected(),initial)
  assert.deepEqual(await lease.journal(),saved)
}
try{await run();delete evidence.step;evidence.outcome="Passed"}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.diagnostic=await editorFailure(page).catch(String)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
