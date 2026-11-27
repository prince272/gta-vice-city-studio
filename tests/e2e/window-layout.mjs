import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { _electron } from "playwright"

const root=path.resolve(fileURLToPath(new URL("../../",import.meta.url)))
const [flag, attempt, ...extra] = process.argv.slice(2)
if (flag !== undefined && (flag !== "--attempt" || !/^[0-9a-f]{32}$/.test(attempt) || extra.length)) {
  throw new Error("Expected --attempt <id> or no options")
}
const run=path.join(root,"out/test-runs",attempt ? `shared-gate-a/${attempt}/window-layout` : "window-layout")
await fs.mkdir(run,{recursive:true})
const output=path.join(run,"observations.json")
const previous=await fs.readFile(output,"utf8").catch(error=>{
  if(error.code!=="ENOENT") throw error
})
if(previous && JSON.parse(previous).outcome==="Passed") await fs.writeFile(path.join(run,"previous-pass.json"),previous)
const profiles=await fs.mkdtemp(path.join(run,"launches-"))
const profile=path.join(profiles,"layout")
const report={outcome:"Failed",platform:process.platform,dialogs:[]}
let app,page
async function launch(userData=profile){
  app=await _electron.launch({cwd:root,args:["--user-data-dir="+userData,"."],chromiumSandbox:true})
  page=await app.firstWindow()
}
const button=name=>page.getByRole("button",{name,exact:true})
async function shell(){
  const state=await app.evaluate(({BrowserWindow,webContents})=>{
    const windows=BrowserWindow.getAllWindows()
    return {windows:windows.length,attached:windows[0].contentView.children.length,
      otherContents:webContents.getAllWebContents().filter(c=>c!==windows[0].webContents).length}
  })
  assert.deepEqual(state,{windows:1,attached:0,otherContents:0})
  return state
}
async function dialogPath(origin,dismissal){
  if(origin!=="startup"){
    await button(origin).click()
    await page.getByRole("menu",{name:origin,exact:true}).getByRole("menuitem",{name:"Connect Game",exact:true}).click()
  }
  const dialog=page.getByRole("dialog",{name:"Connect Game",exact:true})
  await dialog.waitFor()
  assert.equal(await page.getByRole("dialog").count(),1)
  assert.equal(await dialog.getAttribute("data-slot"),"dialog-content")
  const colors=await dialog.evaluate(el=>{
    const style=getComputedStyle(el)
    const ctx=document.createElement("canvas").getContext("2d")
    function normalized(value){ctx.fillStyle=value;return ctx.fillStyle}
    return {background:normalized(style.backgroundColor),foreground:normalized(style.color),
      popover:normalized(style.getPropertyValue("--popover")),text:normalized(style.getPropertyValue("--popover-foreground"))}
  })
  assert.equal(colors.background,colors.popover)
  assert.equal(colors.foreground,colors.text)
  assert.notEqual(colors.background,colors.foreground)
  const title=dialog.getByRole("heading",{name:"Connect Game",exact:true})
  assert.equal(await title.getAttribute("data-slot"),"dialog-title")
  assert.ok(await title.locator('svg.lucide-folder-open[aria-hidden="true"]').isVisible())
  const field=dialog.getByRole("textbox",{name:"Installation Folder",exact:true})
  assert.ok(await dialog.locator('.connection-folder [data-slot="input-group-addon"] svg.lucide-folder-open').isVisible())
  assert.equal(await field.inputValue(),"")
  assert.equal(await dialog.getByRole("button",{name:"Browse",exact:true}).count(),1)
  assert.ok(await dialog.getByRole("button",{name:"Connect",exact:true}).isDisabled())
  const opened=await shell()
  await page.waitForFunction(()=>document.querySelector('[role=dialog]')?.contains(document.activeElement))
  await field.focus()
  const focus=[]
  for(const [key,expected] of [["Shift+Tab","Cancel"],["Tab","Installation Folder"],["Tab","Browse"],["Tab","Cancel"],["Tab","Installation Folder"]]){
    await page.keyboard.press(key)
    const target=expected==="Installation Folder"?field:dialog.getByRole("button",{name:expected,exact:true})
    await target.and(page.locator(":focus")).waitFor({timeout:5000})
    focus.push(expected)
  }
  if(dismissal==="Cancel") await dialog.getByRole("button",{name:"Cancel",exact:true}).click()
  else if(dismissal==="Escape") await page.keyboard.press("Escape")
  else await page.locator('[data-slot="dialog-overlay"]').click({position:{x:12,y:100}})
  await dialog.waitFor({state:"detached"})
  await page.waitForFunction(()=>document.activeElement?.matches(".global-toolbar button") && document.activeElement.textContent.includes("Not Connected"),{},{timeout:5000})
  assert.ok(await page.getByText("No Game Connected",{exact:true}).isVisible())
  assert.ok(await page.locator('.viewport [data-slot="empty-icon"] svg.lucide-folder-open[aria-hidden="true"]').isVisible())
  assert.ok(await button("Play Game").isDisabled())
  report.dialogs.push({origin,dismissal,colors,focus,opened,closed:await shell(),focusReturned:"Not Connected"})
}
const bounds=()=>app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].getNormalBounds())
async function closeWindow(){
  await Promise.all([app.waitForEvent("close"),page.getByRole("button",{name:"File",exact:true}).click()
    .then(()=>page.getByRole("menuitem",{name:"Exit",exact:true}).click())])
  app=null
}
try{
  assert.equal(process.platform,"win32")
  for(const dismissal of ["Cancel","Escape","Outside"]){
    await launch(path.join(profiles,dismissal))
    for(const origin of ["startup","Not Connected","File"]) await dialogPath(origin,dismissal)
    await closeWindow()
  }
  await launch()
  await button("Cancel").click()
  await app.evaluate(({BrowserWindow,screen})=>{
    const w=BrowserWindow.getAllWindows()[0]
    w.unmaximize()
    const area=screen.getPrimaryDisplay().workArea
    w.setBounds({x:area.x+8,y:area.y+8,width:Math.min(1160,area.width-16),height:Math.min(780,area.height-16)})
  })
  const handle=page.getByRole("separator",{name:"Resize Elements pane"})
  const settled=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  await settled()
  const before=await handle.boundingBox()
  const direction=before.x>330?-1:1
  await handle.focus()
  await handle.press(direction>0?"ArrowRight":"ArrowLeft")
  await page.waitForFunction(x=>Math.abs(document.querySelector('[aria-label="Resize Elements pane"]').getBoundingClientRect().x-x)>1,before.x)
  await settled()
  const afterKey=await handle.boundingBox()
  const x=afterKey.x+afterKey.width/2,y=afterKey.y+afterKey.height/2
  await page.mouse.move(x,y)
  await settled()
  await page.mouse.down()
  await page.mouse.move(x+direction*35,y,{steps:5})
  await settled()
  await page.mouse.up()
  await settled()
  const after=await handle.boundingBox()
  assert.ok(Math.abs(after.x-afterKey.x)>20,JSON.stringify({before,afterKey,after}))
  const normal=await bounds()
  await closeWindow()
  await launch()
  await button("Cancel").click()
  const reopened=await page.getByRole("separator",{name:"Resize Elements pane"}).boundingBox()
  assert.deepEqual(await bounds(),normal)
  assert.ok(Math.abs(after.x-reopened.x)<2,`Split moved from ${after.x} to ${reopened.x}`)
  Object.assign(report,{outcome:"Passed",normal,before:before.x,afterKeyboard:afterKey.x,
    afterPointer:after.x,reopened:reopened.x,gameViews:0})
}catch(error){report.failure=String(error).slice(0,1200);process.exitCode=1}
finally{
  if(app) await app.close()
  await fs.writeFile(output,JSON.stringify(report,null,2))
  if(report.outcome==="Passed" && path.dirname(await fs.realpath(profiles))===await fs.realpath(run))
    await fs.rm(profiles,{recursive:true,maxRetries:3})
}
console.log(report)
