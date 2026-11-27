import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",options="MENUPAGE_OPTIONS",source=main+"/entry/1"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const tabs=()=>page.getByRole("tablist",{name:"Open documents"})
const tab=id=>tabs().locator('[data-screen-id="'+id+'"]')
const active=()=>tabs().getByRole("tab",{selected:true}).getAttribute("data-screen-id")
const canvas=name=>page.locator('canvas.design-surface[data-drawn="true"]').and(page.getByLabel(name+" Design canvas",{exact:true}))
const focused=locator=>locator.and(page.locator(":focus"))
const y=()=>page.getByRole("region",{name:"Selected properties"}).getByLabel("Y",{exact:true})
const alert=()=>page.getByText(/Finish or cancel the invalid property value before opening/)
const documentState=()=>page.locator('.documents [role="tab"]').evaluateAll(nodes=>nodes.map(node=>({
  id:node.dataset.screenId,title:node.getAttribute("aria-label"),selected:node.getAttribute("aria-selected")==="true",
})))
async function open(){
  page=await editor.launch(path.join(directory,"transition-profile"));await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}

async function verifyTabShortcuts(target){
  const third="MENUPAGE_NEW_GAME"
  evidence.step="Prepare three real Design tabs with different view states"
  await button(tabs(),"Close Options").click()
  await tab(options).waitFor({state:"detached"})
  await tree(target).click()
  await until(async()=>await active()===options,"Reopen the Options source selection")
  await tree(third).click()
  await until(async()=>await active()===third,"Open the existing Start Game document")
  await tab(options).click();await chooseZoom(page,50)
  await tab(main).click();await chooseZoom(page,75)
  const bytes=await lease.journal(),order=(await documentState()).map(item=>item.id)
  assert.deepEqual(order,[main,options,third])
  const cycles=[
    {id:"KBD-12",shortcut:"Ctrl+Tab",key:"Control+Tab",from:main,to:options,focus:canvas("Main Menu"),name:"Options",owner:target,zoom:"0.5"},
    {id:"KBD-13",shortcut:"Ctrl+Shift+Tab",key:"Control+Shift+Tab",from:options,to:main,focus:tab(options),name:"Main Menu",owner:source,zoom:"0.75"},
    {id:"KBD-13",shortcut:"Ctrl+Shift+Tab",key:"Control+Shift+Tab",from:main,to:third,focus:tab(main)},
    {id:"KBD-12",shortcut:"Ctrl+Tab",key:"Control+Tab",from:third,to:main,focus:tab(third),name:"Main Menu",owner:source,zoom:"0.75"},
  ]
  for(const {id,shortcut,key,from,to,focus,name,owner,zoom} of cycles){
    evidence.step=`Use ${shortcut} to activate ${to} from ${from}`
    assert.equal(await active(),from)
    await focus.focus();await focused(focus).waitFor()
    await page.keyboard.press(key)
    await focused(tab(to)).waitFor()
    assert.equal(await active(),to)
    assert.deepEqual((await documentState()).map(item=>item.id),order)
    if(name){
      assert.equal(await tab(to).getAttribute("aria-label"),name)
      await canvas(name).waitFor()
      assert.equal(await canvas(name).getAttribute("data-zoom"),zoom)
      assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    }
    assert.deepEqual(await lease.journal(),bytes)
    evidence.checks.push({requirements:[id],shortcut,from,to,owner,zoom,focusRestored:true,journalUnchanged:true})
  }

  evidence.step="Keep the focused draft and documents when the text field owns shortcuts"
  const before=await documentState()
  await y().fill("-")
  assert.equal(await y().getAttribute("aria-invalid"),"true")
  const keys=["Control+Tab","Control+Shift+Tab","Control+w"]
  for(const key of keys){
    await y().focus();await focused(y()).waitFor()
    await page.keyboard.press(key)
    assert.deepEqual(await documentState(),before)
    assert.equal(await y().inputValue(),"-")
    assert.deepEqual(await lease.journal(),bytes)
  }
  evidence.checks.push({requirements:["KBD-12","KBD-13","KBD-14"],action:evidence.step,keys,owner:source,documents:before})

  evidence.step="Close only the Main Menu view and recover its invalid draft"
  await tab(main).focus();await focused(tab(main)).waitFor()
  await page.keyboard.press("Control+w")
  await tab(main).waitFor({state:"detached"})
  await focused(tab(options)).waitFor()
  assert.equal(await active(),options)
  await tree(source).click()
  assert.equal(await active(),main)
  assert.equal(await y().inputValue(),"-")
  assert.equal(await y().getAttribute("aria-invalid"),"true")
  await y().press("Escape")
  assert.deepEqual(await lease.journal(),bytes)
  evidence.checks.push({requirements:["KBD-14"],action:evidence.step,owner:source,next:options,journalUnchanged:true})

  evidence.step="Keep the active screen and open tabs while Change Game owns keyboard input"
  const beforeModal=await documentState()
  await button(page,"File").press("Enter")
  await page.getByRole("menuitem",{name:"Change Game",exact:true}).press("Enter")
  const dialog=page.getByRole("dialog",{name:"Connect Game",exact:true})
  const cancel=button(dialog,"Cancel")
  for(const key of keys){
    await cancel.focus();await focused(cancel).waitFor()
    await page.keyboard.press(key)
    assert.ok(await dialog.isVisible())
    assert.deepEqual(await documentState(),beforeModal)
    assert.deepEqual(await lease.journal(),bytes)
  }
  await cancel.click();await dialog.waitFor({state:"hidden"})
  assert.deepEqual(await documentState(),beforeModal)
  evidence.checks.push({requirements:["KBD-12","KBD-13","KBD-14"],action:evidence.step,keys,documents:beforeModal})
}

async function verifyCloseShortcut(){
  evidence.step="Close a completed Main Menu edit once with held Ctrl+W"
  const before=await lease.store(),opened=await documentState()
  const remaining=opened.filter(item=>item.id!==main)
  // Main Menu was reopened at the end. Closing it chooses the preceding tab.
  const {id:next,title:nextTitle}=remaining.at(-1)
  assert.deepEqual(opened.at(-1),{id:main,title:"Main Menu",selected:true})
  const value=243.75
  await y().fill(String(value))
  await canvas("Main Menu").focus();await focused(canvas("Main Menu")).waitFor()
  const trace=await page.evaluateHandle(()=>{
    const events=[]
    const record=event=>{
      if(event.ctrlKey && event.key.toLowerCase()==="w" && events.length<8)events.push({
        trusted:event.isTrusted,repeat:event.repeat,focused:event.target===document.activeElement,
        owner:event.target instanceof HTMLElement ? event.target.dataset.screenId??event.target.getAttribute("aria-label") : null,
      })
    }
    document.addEventListener("keydown",record,true)
    return ()=>{
      document.removeEventListener("keydown",record,true)
      return events
    }
  })
  const observed={requirements:["KBD-14"],action:evidence.step,shortcut:"Ctrl+W",closed:main,title:"Main Menu",next,nextTitle}
  evidence.checks.push(observed)
  let savedBytes
  try{
    await page.keyboard.down("Control");await page.keyboard.down("w")
    await tab(main).waitFor({state:"detached"})
    await focused(tab(next)).waitFor()
    savedBytes=await lease.journal()
    await page.keyboard.down("w")
  }finally{
    await page.keyboard.up("w");await page.keyboard.up("Control")
    observed.events=await trace.evaluate(stop=>stop());await trace.dispose()
  }
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  const saved=JSON.parse(savedBytes)
  observed.documents=await documentState()
  observed.revision=saved.revision;observed.cursor=saved.cursor
  observed.journalUnchangedAfterRepeat=(await lease.journal()).equals(savedBytes)
  assert.deepEqual(observed.events,[{trusted:true,repeat:false,focused:true,owner:"Main Menu Design canvas"},
    {trusted:true,repeat:true,focused:true,owner:next}])
  assert.deepEqual(observed.documents,remaining.map(item=>({...item,selected:item.id===next})))
  assert.ok(observed.journalUnchangedAfterRepeat)
  assert.equal(saved.revision,before.revision+1);assert.equal(saved.cursor,before.cursor+1)
  assert.deepEqual(saved.hierarchy,before.hierarchy)
  assert.deepEqual(saved.overrides,{...before.overrides,[source]:{...before.overrides[source],"layout.y":value}})

  await tree(source).click()
  await canvas("Main Menu").waitFor()
  assert.equal(await tab(main).getAttribute("aria-label"),"Main Menu")
  assert.equal(await active(),main)
  await page.locator(`canvas[data-options-y="${value}"]`).waitFor()
  await editor.close();await open()
  assert.equal(await active(),main)
  assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  assert.equal(await y().inputValue(),String(value))
  await page.locator(`canvas[data-options-y="${value}"]`).waitFor()
  assert.deepEqual(await lease.journal(),savedBytes)
  observed.reopened={screen:main,owner:source,value}
}

try{
  await open()
  await tree(options).click()
  if(await tree(options).getAttribute("aria-expanded")==="false")await tree(options).locator(".disclosure").click()
  const destination=page.locator('[data-owner-screen="'+options+'"][aria-level="2"]').first()
  const target=await destination.getAttribute("data-instance-id")
  await tree(source).click()
  await page.getByLabel("Search Properties").fill("Location")
  evidence.step="Set source Options to Explicit placement"
  const setup=await lease.store()
  await page.getByRole("combobox",{name:"Placement",exact:true}).click()
  await page.getByRole("option",{name:"Explicit",exact:true}).click()
  await until(async()=>(await lease.store()).revision===setup.revision+1,"Commit explicit placement")
  await page.locator('canvas[data-design-revision="'+(setup.revision+1)+'"]').waitFor()
  const original=await lease.journal()
  await y().fill("-");assert.equal(await y().getAttribute("aria-invalid"),"true")
  const attempts=[["screen row",()=>tree(options).click()],["entry keyboard activation",()=>destination.press("Enter")],
    ["document tab",()=>tab(options).click()],["Ctrl+Tab",()=>tab(main).press("Control+Tab")]]
  for(const [route,attempt] of attempts){
    evidence.step="Preserve invalid draft on "+route
    const started=Date.now();await attempt()
    await until(async()=>{const screen=await active();if(screen!==main)throw Error(route+" changed the active screen to "+screen)
      return await alert().isVisible()},evidence.step)
    await y().and(page.locator(":focus")).waitFor()
    assert.equal(await y().inputValue(),"-");assert.equal(await tree(source).getAttribute("aria-selected"),"true")
    assert.deepEqual(await lease.journal(),original)
    evidence.checks.push({action:evidence.step,screen:main,element:source,milliseconds:Date.now()-started})
  }
  await y().press("Escape");assert.deepEqual(await lease.journal(),original)
  const before=await lease.store()
  await y().fill("241.25")
  evidence.step="Commit valid draft once before another screen's entry is inspected"
  await destination.click()
  await until(async()=>await active()===options,evidence.step)
  assert.equal(await tree(target).getAttribute("aria-selected"),"true")
  const saved=await lease.store()
  assert.equal(saved.revision,before.revision+1);assert.equal(saved.cursor,before.cursor+1)
  assert.equal(saved.overrides[source]["layout.y"],241.25)
  assert.deepEqual(await tabs().getByRole("tab").evaluateAll(nodes=>nodes.map(n=>n.dataset.screenId)),[main,options])
  await tab(main).click()
  assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  await page.locator('canvas[data-options-y="241.25"]').waitFor()
  assert.equal(await y().inputValue(),"241.25")
  const bytes=await lease.journal()
  await editor.close();await open();assert.deepEqual(await lease.journal(),bytes)
  assert.equal(await active(),main);assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  evidence.checks.push({action:evidence.step,owner:source,destination:target,revision:saved.revision})
  evidence.step="Restore the prior element after explicitly inspecting its Screen"
  await tree(main).click()
  assert.equal(await tree(main).getAttribute("aria-selected"),"true")
  assert.equal(await tree(source).getAttribute("aria-selected"),"false")
  await editor.close();await open()
  assert.equal(await tree(main).getAttribute("aria-selected"),"true")
  await tab(options).click();await tab(main).click()
  assert.equal(await tree(source).getAttribute("aria-selected"),"true")
  assert.equal(await y().inputValue(),"241.25")
  assert.deepEqual(await lease.journal(),bytes)
  evidence.checks.push({action:evidence.step,explicit:main,restored:source,revision:saved.revision})
  evidence.step="Keep the active document when committing its valid draft on Close fails"
  const file=path.join(lease.folder(),".vice-city-studio","installation.json")
  const originalMode=(await fs.stat(file)).mode
  try{
    // The private journal stays readable, but Windows rejects its replacement.
    await fs.chmod(file,0o444)
    await y().fill("242.5")
    await tabs().getByRole("button",{name:"Close Main Menu",exact:true}).click()
    await page.getByText("Save Failed",{exact:true}).first().waitFor()
    assert.equal(await active(),main)
    assert.equal(await tree(source).getAttribute("aria-selected"),"true")
    assert.deepEqual(await lease.journal(),bytes)
  }finally{await fs.chmod(file,originalMode)}
  await page.getByRole("button",{name:"Retry",exact:true}).first().click()
  const recovered=await until(async()=>{
    const state=await lease.store()
    return state.revision===saved.revision+1 && state.overrides[source]["layout.y"]===242.5 && state
  },"retry the original field once")
  assert.equal(recovered.cursor,saved.cursor+1)
  await tabs().getByRole("button",{name:"Close Main Menu",exact:true}).click()
  await tab(main).waitFor({state:"detached"})
  assert.equal(await active(),options)
  await tree(source).click()
  assert.equal(await y().inputValue(),"242.5")
  assert.deepEqual(await lease.store(),recovered)
  evidence.checks.push({requirements:["TAB-03","TAB-04"],action:evidence.step,owner:source,revision:recovered.revision})
  await verifyTabShortcuts(target)
  await verifyCloseShortcut()
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(directory,"document-transition-failure.png")})}
  console.error(evidence.step,error);process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
