import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {editorFailure,privateAuthoringLease,stoppedEditor} from "./stopped-editor.mjs"

// Follow source-owned layouts and select the precise instance consumed by the
// subsequent persisted edit, first-frame, hit-testing and reset checks.
export async function findMenuEntry(page) {
  const browser=page.locator(".elements-browser")
  const view=browser.locator('[data-slot="scroll-area-viewport"]')
  const row=id=>browser.locator('[data-instance-id="'+id+'"]')
  const query=browser.getByRole("textbox",{name:"Search Elements"})
  const tabs=page.getByRole("tablist",{name:"Open documents"})
  const group=row("workflow/Save Game")
  const logo=row("MENUPAGE_START_MENU/image/vc_logo")
  const option=row("MENUPAGE_START_MENU/entry/1")
  await logo.click()
  const original=await tabs.getByRole("tab").allTextContents()
  if(await group.getAttribute("aria-expanded")==="true") await group.click()
  await group.click()
  assert.deepEqual(await tabs.getByRole("tab").allTextContents(),original)
  assert.equal(await logo.getAttribute("aria-selected"),"true")
  const layouts=[["MENUPAGE_CHOOSE_SAVE_SLOT","Save Game / Choose Slot"],["MENUPAGE_SAVE_OVERWRITE_CONFIRM","Save Game / Confirm Overwrite"]]
  const geometry=[]
  for(const [id,title] of layouts){
    const screen=row(id)
    await screen.click()
    assert.equal(await tabs.getByRole("tab",{name:title,exact:true}).getAttribute("aria-selected"),"true")
    if(await screen.getAttribute("aria-expanded")!=="true") await screen.locator(".disclosure").click()
    assert.equal(await row(id+"/entry/0").getAttribute("data-owner-screen"),id)
    assert.equal(await screen.getAttribute("aria-selected"),"true")
    const metrics=await screen.evaluate(el=>{
      const parts=Array.from(el.querySelector(".element-row").children,child=>child.getBoundingClientRect())
      const [chevron,icon,name,type]=parts
      return {chevronWidth:chevron.width,iconWidth:icon.width,ordered:chevron.right<=icon.left&&icon.right<=name.left&&name.right<=type.left+1,
        type:el.querySelector(".element-descriptor").textContent,
        centered:Math.max(...parts.map(r=>r.y+r.height/2))-Math.min(...parts.map(r=>r.y+r.height/2))<2,
        fullWidth:Math.abs(type.right-el.getBoundingClientRect().right)<10,
        previews:el.querySelectorAll("canvas,img").length}
    })
    assert.ok(metrics.ordered && metrics.centered && metrics.fullWidth && metrics.type==="Screen" && !metrics.previews,JSON.stringify(metrics))
    geometry.push(metrics)
  }
  await logo.click()
  const header=page.getByRole("tab",{name:"Elements",exact:true})
  const fixed=[await header.boundingBox(),await query.boundingBox()]
  const scrollStart=await view.evaluate(v=>v.scrollTop)
  await view.hover()
  const scrollFinished=view.evaluate(v=>new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error("Elements viewport did not finish scrolling")),5000)
    v.addEventListener("scrollend",()=>{clearTimeout(timeout);resolve()},{once:true})
  }))
  await page.mouse.wheel(0,scrollStart>50?-450:450)
  await scrollFinished
  await page.waitForFunction(start=>Math.abs(document.querySelector('.elements-browser [data-slot="scroll-area-viewport"]').scrollTop-start)>15,scrollStart)
  assert.deepEqual([await header.boundingBox(),await query.boundingBox()],fixed)
  const beforeFilter=await view.evaluate(v=>v.scrollTop)
  await query.fill("Menu Text Button")
  assert.equal(await logo.count(),0)
  assert.equal(await option.getAttribute("aria-description"),"Menu Text Button · "+await option.getAttribute("title"))
  assert.equal(await option.getAttribute("data-owner-screen"),"MENUPAGE_START_MENU")
  assert.equal(await row("MENUPAGE_START_MENU").getAttribute("aria-expanded"),"true")
  await page.getByRole("tab",{name:"Assets",exact:true}).click()
  await header.click()
  assert.equal(await query.inputValue(),"Menu Text Button")
  await option.focus()
  assert.equal(await option.getAttribute("aria-selected"),"false")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  assert.equal(await logo.getAttribute("aria-selected"),"true")
  assert.equal(await group.getAttribute("aria-expanded"),"true")
  assert.ok(Math.abs(await view.evaluate(v=>v.scrollTop)-beforeFilter)<3)
  await query.fill("Confirm Overwrite")
  await row("MENUPAGE_SAVE_OVERWRITE_CONFIRM").waitFor()
  await group.waitFor()
  await browser.getByRole("button",{name:"Reveal selected element"}).click()
  await logo.and(page.locator(":focus")).waitFor()
  assert.equal(await query.inputValue(),"")
  await query.fill("Options")
  await option.press("Enter")
  assert.equal(await option.getAttribute("aria-selected"),"true")
  assert.equal(await tabs.getByRole("tab",{selected:true}).getAttribute("aria-label"),"Main Menu")
  await browser.getByRole("button",{name:"Clear element search"}).click()
  return {layouts:layouts.map(([id])=>id),geometry,selected:await option.getAttribute("data-instance-id"),
    filterRestored:true,revealFocused:true,tabLocalSearch:true}
}

if(import.meta.main){
  const output=process.argv[2]
  const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null}
  const lease=privateAuthoringLease(output,"element-search"),editor=stoppedEditor(evidence)
  let page
  try{
    page=await editor.launch(path.join(path.dirname(output),"elements-profile"))
    await lease.connect(page)
    const main=page.locator('[data-instance-id="MENUPAGE_START_MENU"]')
    if(await main.getAttribute("aria-expanded")==="false")await main.locator(".disclosure").click()
    const before=await lease.journal()
    const observed=await findMenuEntry(page)
    assert.deepEqual(await lease.journal(),before)
    evidence.checks.push({action:"Filtered Elements selection, layout and focus restoration",...observed})
    evidence.outcome="Passed"
  }catch(error){
    evidence.error=String(error.stack??error)
    evidence.diagnostic=await editorFailure(page).catch(String)
  }finally{
    try{await editor.close();await lease.close()}catch(error){evidence.outcome="Failed";evidence.cleanupError=String(error)}
    await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
  }
  if(evidence.outcome!=="Passed")process.exitCode=1
}
