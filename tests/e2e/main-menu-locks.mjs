import assert from "node:assert/strict"

export async function exerciseMainLocks({page,owners,store,until,reconnect}){
  const screen="MENUPAGE_START_MENU",options=screen+"/entry/1"
  const row=id=>page.locator('[data-instance-id="'+id+'"]')
  const selected=()=>page.locator('[data-instance-id][aria-selected="true"]').getAttribute("data-instance-id")
  const btn=name=>page.getByRole("button",{name,exact:true})
  const panel=page.getByRole("region",{name:"Selected properties"})
  const before=await store(),runtime=before.runtimeRevision??before.revision
  let revision=before.revision
  async function next(){
    ++revision
    return until(async()=>{
      const actual=await store()
      assert.ok(actual.revision<=revision)
      assert.deepEqual(actual.overrides,before.overrides)
      assert.equal(actual.runtimeRevision??actual.revision,runtime)
      return actual.revision===revision && actual
    },5000,"editor lock revision "+revision)
  }
  const checked=[]
  for(const branch of [screen,screen+"/backdrop",screen+"/cursor"]){
    if(await row(branch).getAttribute("aria-expanded")==="false")await row(branch).locator(".disclosure").click()
  }
  for(const {id} of owners.filter(owner=>owner.id!==screen)){
    assert.equal(before.editor?.[id]?.["editor.lock"],undefined,"Expected isolated QA lock baseline")
    const label=await row(id).getAttribute("aria-label"),wasSelected=await selected()
    await btn("Lock Element · "+label).click()
    const locked=await next()
    assert.equal(locked.editor[id]["editor.lock"],true)
    assert.equal(await selected(),wasSelected)
    await row(id).click()
    const visibility=panel.getByRole("button",{name:"Visibility",exact:true})
    if(await visibility.getAttribute("aria-expanded")!=="true")await visibility.click()
    const toggle=panel.getByRole("switch",{name:"Editor Locked"})
    assert.equal(await toggle.getAttribute("aria-checked"),"true")
    if(id===screen+"/backdrop" || id===screen+"/cursor"){
      const child=id+(id.endsWith("/cursor")?"/sprite":"/image")
      await row(child).click()
      if(await visibility.getAttribute("aria-expanded")!=="true")await visibility.click()
      assert.equal(await toggle.isDisabled(),true)
      assert.equal(await toggle.getAttribute("aria-checked"),"true")
      const ident=panel.getByRole("button",{name:"Identity",exact:true})
      if(await ident.getAttribute("aria-expanded")!=="true")await ident.click()
      assert.equal(await panel.getByRole("textbox",{name:"Instance Name"}).isDisabled(),true)
      await row(id).click()
      if(await visibility.getAttribute("aria-expanded")!=="true")await visibility.click()
    }
    if(id===options){
      await reconnect()
      assert.equal(await panel.getByLabel("Y",{exact:true}).isDisabled(),true)
      const canvas=page.locator('canvas.design-surface')
      await canvas.focus()
      await canvas.press("ArrowDown")
      const box=await canvas.boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*211/448
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+20,{steps:5});await page.mouse.up()
      await page.mouse.dblclick(x,y)
      await page.locator('[role=tab][data-screen-id=MENUPAGE_OPTIONS][aria-selected=true]').waitFor()
      assert.deepEqual(await store(),locked)
      await page.locator('[role=tab][data-screen-id=MENUPAGE_START_MENU]').click()
      await btn("Undo").click()
      await next()
      await btn("Redo").click()
      await next()
      if(await visibility.getAttribute("aria-expanded")!=="true")await visibility.click()
    }
    await toggle.click()
    const restored=await next()
    assert.deepEqual(restored.editor??{},before.editor??{})
    checked.push({id,locked:locked.revision,restored:revision})
  }
  return {owners:checked,restored:revision,runtimeRevision:runtime}
}
