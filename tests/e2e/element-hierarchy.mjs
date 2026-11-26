import assert from "node:assert/strict"

export async function checkCanonicalBranch(tree,plan,main){
  const row=id=>tree.locator('[data-instance-id="'+id+'"]')
  const opened=[]
  const expected=[]
  async function visit(parent,level){
    const children=plan.children[parent]
    if(!children?.length)return
    const branch=row(parent)
    if(await branch.getAttribute("aria-expanded")==="false"){
      await branch.locator(".disclosure").click()
      opened.push(parent)
    }
    for(const [index,id] of children.entries()){
      expected.push({id,parent,level,position:index+1,siblings:children.length})
      await visit(id,level+1)
    }
  }
  try{
    await visit(main,2)
    const observed=await tree.locator('[data-owner-screen="'+main+'"]').evaluateAll(nodes=>nodes.map(n=>({
      id:n.dataset.instanceId,name:n.getAttribute("aria-label"),path:n.title,
      level:Number(n.getAttribute("aria-level")),position:Number(n.getAttribute("aria-posinset")),siblings:Number(n.getAttribute("aria-setsize")),
      expanded:n.getAttribute("aria-expanded"),indent:parseFloat(getComputedStyle(n.querySelector(".element-row")).paddingInlineStart),
      origin:n.querySelector(".disclosure").getBoundingClientRect().left
    })))
    assert.equal(observed[0].id,main)
    assert.deepEqual(observed.slice(1).map(n=>n.id),expected.map(n=>n.id))
    const byId=new Map(observed.map(n=>[n.id,n]))
    for(const [index,record] of expected.entries()){
      const actual=observed[index+1],parent=byId.get(record.parent)
      assert.deepEqual([actual.level,actual.position,actual.siblings],[record.level,record.position,record.siblings],actual.id)
      assert.equal(actual.path,parent.path+" / "+actual.name,actual.id)
      assert.equal(actual.expanded,plan.children[actual.id]?.length?"true":null,actual.id)
      if(actual.level<=3){
        assert.equal(actual.indent-parent.indent,18,actual.id)
        assert.equal(actual.origin-parent.origin,18,actual.id)
      }
    }
    return {action:"Match every Main Menu tree row to its canonical parent, slot and sibling order",revision:plan.revision,observed}
  }finally{
    for(const id of opened.reverse())await row(id).locator(".disclosure").click()
  }
}

export async function checkRejectedTreeMoves(page,tree,lease,plan,main) {
  const row=id=>tree.locator('[data-instance-id="'+id+'"]')
  const outer=plan.children[main].find(id=>plan.children[id]?.length && id.includes("/instance/"))
  const inner=plan.children[outer][0]
  const entry=main+"/entry/2",destination="MENUPAGE_EXIT"
  const saved=await lease.journal(),opened=[],observations=[]
  const children=async id=>{
    if(await row(id).getAttribute("aria-expanded")==="false"){
      await row(id).locator(".disclosure").click()
      opened.push(id)
    }
  }
  await children(main)
  await children(outer)
  await children(main+"/backdrop")
  const trace=await page.evaluateHandle(()=>{
    const events={}
    function record(e){
      const id=e.target?.closest?.("[data-instance-id]")?.dataset.instanceId
      if(id)(events[e.type]??=new Set()).add(id)
    }
    const types=["pointerdown","pointerup","dragstart","dragover","drop"]
    for(const type of types)document.addEventListener(type,record,true)
    return {read(){const result=Object.fromEntries(Object.entries(events).map(([key,v])=>[key,[...v]]));for(const key of types)delete events[key];return result},stop(){for(const type of types)document.removeEventListener(type,record,true)}}
  })
  try{
    const image=main+"/backdrop/image"
    const attempts=[
      ["Container into its own child",outer,inner,true],
      ["Detach source-owned backdrop artwork",image,outer,false],
      ["Use a navigation destination as an element child",destination,entry,false],
      ["Move an authored element onto another Screen",outer,destination,true],
    ]
    for(const [action,from,to,draggable] of attempts){
      const source=row(from),target=row(to)
      assert.equal(await source.getAttribute("draggable"),String(draggable),from)
      await tree.evaluate((tree,[from,to])=>{
        const rect=id=>tree.querySelector('[data-instance-id="'+id+'"]').getBoundingClientRect()
        const a=rect(from),b=rect(to),view=tree.closest('[data-slot="scroll-area-viewport"]'),v=view.getBoundingClientRect()
        view.scrollBy({top:(Math.min(a.top,b.top)+Math.max(a.bottom,b.bottom)-v.top-v.bottom)/2,behavior:"instant"})
      },[from,to])
      await source.dragTo(target)
      const events=await trace.evaluate(t=>t.read())
      assert.ok(events.pointerdown?.includes(from),JSON.stringify({action,events}))
      if(draggable){
        assert.ok(events.dragstart?.includes(from),JSON.stringify({action,events}))
        assert.ok(events.dragover?.includes(to),JSON.stringify({action,events}))
      }else{
        assert.equal(events.dragstart?.includes(from)??false,false)
        assert.ok(events.pointerup?.includes(to),JSON.stringify({action,events}))
      }
      assert.deepEqual(await lease.journal(),saved,action)
      observations.push({action,from,to,draggable,events})
    }
    await children(destination)
    await row(outer).click()
    await row(destination+"/entry/0").click({modifiers:["Control"]})
    assert.equal(await tree.locator('[role="treeitem"][aria-selected=true]').getAttribute("data-instance-id"),outer)
    assert.equal(await tree.getByRole("status").filter({hasText:"Choose elements on the same screen."}).count(),1)
    assert.deepEqual(await lease.journal(),saved)
    observations.push({action:"Keep a mixed-screen selection out of a group move",owner:outer,rejected:destination+"/entry/0"})
    return observations
  }finally{
    await trace.evaluate(t=>t.stop());await trace.dispose()
    for(const id of opened.reverse())await row(id).locator(".disclosure").click()
  }
}