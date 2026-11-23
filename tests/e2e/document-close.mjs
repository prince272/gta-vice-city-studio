import assert from "node:assert/strict"

export async function closeDocuments(page, readJournal) {
  const strip=page.getByRole("tablist",{name:"Open documents"})
  const main="MENUPAGE_START_MENU", option=main+"/entry/1"
  const row=id=>page.locator('[data-instance-id="'+id+'"]')
  const tab=id=>strip.locator('[role="tab"][data-screen-id="'+id+'"]')
  const order=()=>strip.getByRole("tab").evaluateAll(nodes=>nodes.map(node=>node.dataset.screenId))
  const active=()=>strip.getByRole("tab",{selected:true}).getAttribute("data-screen-id")
  const y=page.getByLabel("Y",{exact:true})
  const before=await readJournal()
  const closed=[]

  async function close(id,route) {
    const prior=await order(), selected=await active(), remaining=prior.filter(item=>item!==id)
    const next=selected!==id ? selected : remaining[Math.min(prior.indexOf(id),remaining.length-1)]
    const target=tab(id), title=await target.getAttribute("aria-label")
    if(route==="button") await strip.getByRole("button",{name:"Close "+title,exact:true}).click()
    else if(route==="shortcut") await target.press("Control+w")
    else {
      if(route==="mouse-menu") await target.click({button:"right"})
      else await target.press("Shift+F10")
      const item=page.getByRole("menu",{name:title}).getByRole("menuitem",{name:"Close",exact:true})
      await item.waitFor()
      // The modal menu removes the workspace from the accessibility tree.
      assert.equal(await page.locator('.documents [role="tab"][aria-selected="true"]').getAttribute("data-screen-id"),selected)
      if(route==="mouse-menu") await item.click()
      else {
        await page.keyboard.press("ArrowDown")
        await item.and(page.locator(":focus")).waitFor()
        await page.keyboard.press("Enter")
      }
    }
    await target.waitFor({state:"detached"})
    assert.deepEqual(await order(),remaining)
    if(next) {
      await tab(next).and(page.locator(":focus")).waitFor()
      assert.equal(await active(),next)
    }else await page.getByRole("textbox",{name:"Search Elements"}).and(page.locator(":focus")).waitFor()
    closed.push({route,active:id===selected,id,next:next??null})
  }

  assert.equal(await y.inputValue(),"-")
  const initial=await order()
  assert.equal(await active(),main)
  const background=initial.filter(id=>id!==main)
  assert.ok(background.length>=2)
  await close(background[0],"mouse-menu")
  await close(background[1],"button")
  await close(main,"keyboard-menu")
  await row(option).click()
  await row(option).press("Enter")
  assert.equal(await tab(main).count(),1)
  assert.equal(await y.inputValue(),"-")
  await y.press("Control+w")
  assert.equal(await active(),main)
  await close(main,"shortcut")
  for(const id of await order()) await close(id,"button")
  await row(option).click()
  assert.equal(await y.inputValue(),"-")
  assert.equal(await readJournal(),before)
  // Leaving a complete edit by closing its owner commits exactly once. The
  // caller checks that revision in the journal, after Undo and in real Play.
  await y.fill("241")
  await close(main,"button")
  await row(option).click()
  await page.locator('canvas[data-options-y="241"]').waitFor()
  assert.equal(await y.inputValue(),"241")
  return {closed,restoredElement:await row(option).getAttribute("aria-selected"),initial,final:await order()}
}
