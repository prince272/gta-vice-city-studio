import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {editorFailure,privateAuthoringLease,profileEditorStep,stoppedEditor} from "./stopped-editor.mjs"
import {inspectStockControls} from "./stock-control-inventory.mjs"

const output=process.argv[2],evidence={outcome:"Failed",gameplaySessionsStarted:null,screens:[]}
const lease=privateAuthoringLease(output,"main-menu-placement"),editor=stoppedEditor(evidence)
const survey=path.basename(output)==="stock-control-inventory.json"
const inspect = profileEditorStep(evidence,"Read selected stock inspector",inspectStockControls)
const catalogue=async name=>JSON.parse(await fs.readFile(new URL("../../resources/catalogue/"+name+".json",import.meta.url)))
let page

async function run(){
  const [menu,hud,mainParts,text,names]=await Promise.all(["wasm-menus","hud-bank-captions","main-menu-parts","standard-menu-text","menu-entry-names"].map(catalogue))
  const expected=[...menu.screens,hud.screen]
  page=await editor.launch(path.join(path.dirname(output),"screen-discovery-profile"))
  await lease.connect(page)
  const tree=page.getByRole("tree",{name:"Elements",exact:true}),row=id=>tree.locator('[data-instance-id="'+id+'"]')
  // The stock survey uses keyboard activation on the same native disclosure buttons as its inspector.
  const toggle = item => survey ? item.locator(".disclosure").press("Enter") : item.locator(".disclosure").click()
  const saved=await lease.journal()
  const selected=()=>tree.getByRole("treeitem",{selected:true}).getAttribute("data-instance-id")
  const initial=await selected(),groups=new Set(expected.filter(s=>s.name.includes(" / ")).map(s=>s.name.split(" / ")[0]))
  const openedGroups=[]
  for(const name of groups){
    const group=row("workflow/"+name)
    if(await group.getAttribute("aria-expanded")==="false"){
      await toggle(group)
      openedGroups.push(group)
    }
  }
  const expanded=[]
  for(const screen of expected){
    const root=row(screen.id)
    if(await root.getAttribute("aria-expanded")==="true"){
      await toggle(root)
      expanded.push(root)
    }
  }
  const seen=await tree.getByRole("treeitem").evaluateAll(nodes=>nodes.map(n=>n.dataset.instanceId))
  const roots=[...expected.map(s=>s.id),...Array.from(groups,n=>"workflow/"+n)]
  assert.deepEqual(seen.sort(),roots.sort(),"One visible row per connected screen or reviewed workflow")
  assert.ok(!expected.some(screen=>screen.id.includes("LANGUAGE")), "Language screens are excluded")
  const forbidden=menu.screens.flatMap(screen=>screen.entries.filter(entry=>/LANGUAGE|CHANGELANG/.test(entry.action+" "+entry.target)))
  assert.deepEqual(forbidden,[])
  for(const screen of expected){
    evidence.step=screen.id
    const root=row(screen.id),owner=screen.id
    const parts=[]
    if(owner==="MENUPAGE_START_MENU")parts.push(...mainParts)
    if(owner==="MENUPAGE_OUTRO"){
      for(const suffix of ["image/vc_logo","side-fill/left","side-fill/right","image/outro"])parts.push({path:suffix})
    }
    if(text.fileMessages[owner])parts.push({path:"small-message"},{path:"small-message/text",parent:"small-message"})
    if(text.owners[owner+"/heading"]==="heading")parts.push({path:"heading"})
    if(owner===hud.screen.id)for(const id of Object.keys(hud.owners))parts.push({path:id.slice(owner.length+1)})
    const records=new Map(screen.entries.map(entry=>[entry.id,owner]))
    for(const part of parts)records.set(owner+"/"+part.path,part.parent?owner+"/"+part.parent:owner)
    assert.equal(await root.getAttribute("title"),screen.name)
    const logicalDepth=screen.name.includes(" / ")?2:1
    assert.equal(await root.getAttribute("aria-level"),String(logicalDepth))
    assert.equal(await root.getAttribute("aria-expanded"),records.size?"false":null,owner)
    if(records.size)await toggle(root)
    const parents=[...new Set([...records.values()].filter(parent=>parent!==owner))]
    for(const parent of parents){
      if(await row(parent).getAttribute("aria-expanded")==="false")await toggle(row(parent))
    }
    const rendered=await tree.locator('[data-owner-screen="'+owner+'"]').evaluateAll(nodes=>nodes.map(node=>({
      id:node.dataset.instanceId,name:node.getAttribute("aria-label"),path:node.title,depth:Number(node.getAttribute("aria-level")),
      expanded:node.getAttribute("aria-expanded"),glyph:node.querySelector(".element-glyph svg")?.getAttribute("class"),
      previews:node.querySelectorAll('img,canvas,[data-slot=skeleton]').length,
      background:getComputedStyle(node).backgroundImage
    })))
    const byId=new Map(rendered.map(item=>[item.id,item]))
    assert.deepEqual(rendered.map(r=>r.id).sort(),[owner,...records.keys()].sort(),owner)
    assert.deepEqual(rendered.filter(r=>records.has(r.id) && r.id.startsWith(owner+"/entry/")).map(r=>r.id),screen.entries.map(entry=>entry.id))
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
        const target = row(item.id)
        await target.press("Enter")
        // A cross-screen selection can finish asynchronously. Bind both panels to this owner.
        await target.and(tree.getByRole("treeitem",{selected:true})).waitFor()
        item.inspector=await inspect(page,item.id)
      }
    }
    for(const parent of parents.reverse())await toggle(row(parent))
    if(records.size)await toggle(root)
  }
  for(const root of expanded)await toggle(root)
  for(const group of openedGroups.reverse())await toggle(group)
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
