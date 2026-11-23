import assert from "node:assert/strict"

export async function exerciseMainNames({page,owners,store,until,play,ready,point,send,reconnect}) {
  const screen="MENUPAGE_START_MENU",option=screen+"/entry/1"
  const row=id=>page.locator('[data-instance-id="'+id+'"]')
  const panel=page.getByRole("region",{name:"Selected properties"})
  const identity=panel.getByRole("button",{name:"Identity",exact:true})
  const button=name=>page.getByRole("button",{name,exact:true})
  const before=await store(), runtime=before.runtimeRevision??before.revision
  for(const {id} of owners) assert.equal(before.editor?.[id]?.["core.name"],undefined,"Expected the isolated QA alias baseline")
  let revision=before.revision
  async function saved(){
    ++revision
    return until(async()=>{
      const next=await store()
      assert.ok(next.revision<=revision)
      assert.deepEqual(next.overrides,before.overrides)
      assert.equal(next.runtimeRevision??next.revision,runtime)
      return next.revision===revision && next
    },6000,"editor transaction "+revision)
  }
  const checked=[]
  for(const {id} of owners){
    for(const branch of [screen,screen+"/backdrop",screen+"/cursor"]){
      if(await row(branch).getAttribute("aria-expanded")==="false")await row(branch).locator(".disclosure").click()
    }
    await row(id).click()
    if(await identity.getAttribute("aria-expanded")!=="true")await identity.click()
    const field=panel.getByRole("textbox",{name:id===screen?"Document Name":"Instance Name",exact:true})
    const original=await field.inputValue()
    const pixels=()=>page.locator("canvas.design-surface").evaluate(c=>c.toDataURL())
    const beforeRename=id===option?await pixels():null
    const alias="Prueba É "+id.split("/").at(-1)+" 🚗"
    if(id===option){
      await field.fill(" ")
      await field.press("Enter")
      assert.equal(await field.getAttribute("aria-invalid"),"true")
      await field.press("Escape")
      assert.equal(await field.inputValue(),original)
      assert.equal((await store()).revision,revision)
      await row(id).click({button:"right"})
      await page.getByRole("menuitem",{name:"Rename",exact:true}).click()
      const inline=page.getByRole("textbox",{name:"Rename "+original,exact:true})
      await inline.fill(alias)
      await inline.press("Enter")
    }else{
      await field.fill(alias)
      await field.press("Enter")
    }
    const renamed=await saved()
    assert.equal(renamed.editor[id]["core.name"],alias)
    await panel.getByRole("heading",{name:alias,exact:true}).waitFor()
    assert.equal(await row(id).getAttribute("aria-label"),alias)
    if(id===screen)await page.getByRole("tab",{name:alias,exact:true}).waitFor()
    if(id===option){
      assert.equal(await pixels(),beforeRename,"Renaming changed the painted row caption")
      await reconnect()
      await panel.getByRole("heading",{name:alias,exact:true}).waitFor()
      await play()
      const main=await until(ready(29),180000,"renamed row in saved game")
      assert.equal(main.revision,runtime)
      const pos=await point(211,main.height)
      await send("mouseDown",pos,"left")
      await new Promise(resolve=>setTimeout(resolve,90))
      await send("mouseUp",pos,"left")
      await until(ready(27),20000,"Options assigned target after rename")
      await button("Stop").click()
      await row(id).click()
      if(await identity.getAttribute("aria-expanded")!=="true")await identity.click()
      await button("Undo").click()
      await saved()
      await panel.getByRole("heading",{name:original,exact:true}).waitFor()
      await button("Redo").click()
      await saved()
      await panel.getByRole("heading",{name:alias,exact:true}).waitFor()
    }
    await panel.getByRole("button",{name:"Restore Original Name"}).click()
    const restored=await saved()
    assert.deepEqual(restored.editor??{},before.editor??{})
    await panel.getByRole("heading",{name:original,exact:true}).waitFor()
    checked.push({id,original,alias,revision:renamed.revision})
  }
  return {owners:checked,runtimeRevision:runtime,restored:revision,optionsTarget:27}
}
