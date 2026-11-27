import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {fileURLToPath} from "node:url"
import {promisify} from "node:util"
import {_electron} from "playwright"
import {PNG} from "playwright-core/lib/utilsBundle"

const root=path.resolve(fileURLToPath(new URL("../../",import.meta.url)))
const [flag, attempt, ...extra] = process.argv.slice(2)
if (flag !== undefined && (flag !== "--attempt" || !/^[0-9a-f]{32}$/.test(attempt) || extra.length)) {
  throw new Error("Expected --attempt <id> or no options")
}
const run=path.join(root,"out/test-runs",attempt ? `shared-gate-a/${attempt}/window-caption` : "window-caption")
await fs.mkdir(run,{recursive:true})
const previous=await fs.readFile(path.join(run,"observations.json"),"utf8").catch(e=>{
  if(e.code!=="ENOENT")throw e
})
if(previous && JSON.parse(previous).outcome==="Passed"){
  const backup=path.join(run,"previous-pass")
  await fs.mkdir(backup,{recursive:true})
  for(const name of await fs.readdir(run))
    if(name==="observations.json" || name.endsWith(".png")) await fs.copyFile(path.join(run,name),path.join(backup,name))
}
const report={platform:process.platform,outcome:"Failed",cases:{}}
let app
function measure(picture,start,end,background,height=picture.height) {
  const counts=new Map()
  for(let y=3;y<height-3;y++)
    for(let x=Math.ceil(start+2);x<end-2;x++){
      const i=(y*picture.width+x)*4
      const color=picture.data.subarray(i,i+3).toString("hex")
      counts.set(color,(counts.get(color)||0)+1)
    }
  const ordered=[...counts].sort((a,b)=>b[1]-a[1])
  const gray=hex=>parseInt(hex.slice(0,2),16)
  const contrasting=ordered.filter(([hex])=>Math.abs(gray(hex)-gray(background))>140)
  return {rest:ordered[0][0],restPixels:ordered[0][1],symbol:contrasting[0]?.[0],
    symbolPixels:contrasting.reduce((sum,[,n])=>sum+n,0)}
}
function glyph(picture,start,end,height) {
  const rest=measure(picture,start,end,"000000",height).rest
  const shade=Number.parseInt(rest.slice(0,2),16)
  let left=picture.width,right=-1,top=height,bottom=-1,pixels=0
  for(let y=4;y<height-4;y++) for(let x=Math.ceil(start+4);x<end-4;x++){
    if(Math.abs(picture.data[(y*picture.width+x)*4]-shade)<96) continue
    pixels++;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
  }
  assert.ok(pixels>=5,JSON.stringify({start,end,height,rest}))
  return {left,right,top,bottom,pixels,width:right-left+1,height:bottom-top+1,cx:(left+right)/2,cy:(top+bottom)/2}
}
try {
  assert.equal(process.platform,"win32")
  app=await _electron.launch({cwd:root,args:["--user-data-dir="+path.join(run,"profile"),"."],chromiumSandbox:true})
  let log=""
  app.process().stdout.on("data",chunk=>{log+=chunk})
  const page=await app.firstWindow()
  await page.getByRole("button",{name:"Cancel",exact:true}).click()
  const target=await app.evaluate(({BrowserWindow,webContents})=>{
    const [w]=BrowserWindow.getAllWindows()
    if(BrowserWindow.getAllWindows().length!==1 || webContents.getAllWebContents().length!==1)throw Error("Expected only Studio")
    w.focus()
    const bytes=w.getNativeWindowHandle()
    return {hwnd:(bytes.length===8?bytes.readBigUInt64LE():BigInt(bytes.readUInt32LE())).toString(),pid:process.pid}
  })
  const theme=page.getByRole("button",{name:"Theme",exact:true})
  await theme.click()
  await page.getByRole("menuitemradio",{name:"Dark",exact:true}).click()
  await page.getByRole("menu").waitFor({state:"hidden"})
  for(const label of ["Light","Dark","System"]){
    const value=label.toLowerCase()
    await theme.click()
    await page.getByRole("menuitemradio",{name:label,exact:true}).click()
    await page.getByRole("menu").waitFor({state:"hidden"})
    await page.waitForFunction(async value=>{
      const p=await window.studio.preferences()
      return p.theme===value && document.documentElement.classList.contains("dark")===p.dark &&
        getComputedStyle(document.documentElement).colorScheme===(p.dark?"dark":"light")
    },value)
    await theme.click()
    assert.equal(await page.getByRole("menuitemradio",{name:label,exact:true}).getAttribute("aria-checked"),"true")
    await page.keyboard.press("Escape")
    await page.getByRole("menu").waitFor({state:"hidden"})
    await page.mouse.move(90,85)
    const geometry=await page.evaluate(()=>{
      const wco=navigator.windowControlsOverlay
      const rect=wco.getTitlebarAreaRect()
      const trigger=document.querySelector('button[aria-label="Theme"]')
      const button=trigger.getBoundingClientRect().toJSON()
      const icon=trigger.querySelector("svg").getBoundingClientRect().toJSON()
      const ctx=document.createElement("canvas").getContext("2d")
      const color=property=>{
        ctx.fillStyle=getComputedStyle(document.querySelector(".caption"))[property]
        ctx.fillRect(0,0,1,1)
        return Array.from(ctx.getImageData(0,0,1,1).data.subarray(0,3),v=>v.toString(16).padStart(2,"0")).join("")
      }
      return {available:rect.toJSON(),visible:wco.visible,zoom:devicePixelRatio,innerWidth,button,icon,
        background:color("backgroundColor"),foreground:color("color")}
    })
    assert.ok(geometry.visible)
    const {available,button,zoom,background}=geometry
    assert.ok(Math.abs(available.width-button.right)<2 && Math.abs(available.height-button.height)<2,JSON.stringify(geometry))
    const file=path.join(run,value+".png")
    const native=JSON.parse((await promisify(execFile)("python",[path.join(root,"tests/e2e/native_caption.py"),
      target.hwnd,String(target.pid),String(zoom),String(available.height),file,"full"],{windowsHide:true})).stdout)
    const bytes=await fs.readFile(file)
    const picture=PNG.sync.read(bytes)
    const edge=available.width*zoom,block=(picture.width-edge)/3
    const chrome=measure(picture,edge-150*zoom,edge-64*zoom,background,native.captionHeight)
    const buttons=Array.from({length:3},(_,i)=>measure(picture,edge+i*block,edge+(i+1)*block,background,native.captionHeight))
    const result={native,geometry,chrome,buttons,sha256:createHash("sha256").update(bytes).digest("hex")}
    report.cases[value]=result
    const applied=log.split("\n").filter(line=>line.includes('"Applied native caption"')).map(line=>JSON.parse(line)).at(-1)
    assert.equal(applied?.appearance.theme,value)
    result.applied=applied.overlay
    assert.equal(result.applied.color,"#"+background)
    assert.equal(result.applied.symbolColor,"#"+geometry.foreground)
    assert.equal(chrome.rest,background,JSON.stringify(result))
    assert.ok(buttons.every(b=>b.rest===background && b.symbolPixels>=5),JSON.stringify(result))
    const nativeGlyphs=Array.from({length:3},(_,i)=>glyph(picture,edge+i*block,edge+(i+1)*block,native.captionHeight))
    const iconBox=glyph(picture,button.left*zoom,button.right*zoom,native.captionHeight)
    const {icon}=geometry
    assert.ok(Math.abs(icon.x+icon.width/2-button.x-button.width/2)<1)
    assert.ok(Math.abs(icon.y+icon.height/2-button.y-button.height/2)<1)
    assert.ok(Math.abs(iconBox.cx-(button.x+button.width/2)*zoom)<2 && Math.abs(iconBox.cy-native.captionHeight/2)<2)
    assert.ok(iconBox.width>=nativeGlyphs[1].width*.7 && iconBox.width<=nativeGlyphs[1].width*1.4)
    assert.ok(nativeGlyphs[0].height<nativeGlyphs[1].height/2)
    const targets=[8,9,20].map(code=>native.hits.find(span=>span.code===code))
    if(targets.every(Boolean)){
      assert.ok(targets[0].right<=targets[1].left && targets[1].right<=targets[2].left)
      assert.ok(Math.abs(targets[0].left-edge)<=2)
      assert.ok(Math.abs((targets[0].right-targets[0].left)/zoom-button.width)<3)
    }
    // Individual glyph centres give an independent spacing measurement even
    // if Windows reports HTCLIENT for a framework-owned caption hit area.
    const pitch=nativeGlyphs[1].cx-nativeGlyphs[0].cx
    assert.ok(Math.abs(button.width-pitch/zoom)<3)
    result.alignment={iconBox,nativeGlyphs,pitch,individualHitTests:targets.every(Boolean)}
    if(value==="dark"){
      await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].blur())
      const backgroundFile=path.join(run,"dark-inactive.png")
      const inactive=JSON.parse((await promisify(execFile)("python",[path.join(root,"tests/e2e/native_caption.py"),
        target.hwnd,String(target.pid),String(zoom),String(available.height),backgroundFile],{windowsHide:true})).stdout)
      const bytes=await fs.readFile(backgroundFile)
      const rest=measure(PNG.sync.read(bytes),edge,edge+block,background)
      assert.equal(inactive.foreground,false)
      assert.equal(rest.rest,background)
      result.inactive={native:inactive,rest,sha256:createHash("sha256").update(bytes).digest("hex")}
      await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus())
    }
    result.systemCommands=JSON.parse((await promisify(execFile)("python",[path.join(root,"tests/e2e/native_caption.py"),
      target.hwnd,String(target.pid),"cycle"],{windowsHide:true})).stdout)
  }
  const statePictures={}
  async function captureThemeState(state){
    const {geometry,alignment}=report.cases.system
    const file=path.join(run,state+".png")
    const native=JSON.parse((await promisify(execFile)("python",[path.join(root,"tests/e2e/native_caption.py"),
      target.hwnd,String(target.pid),String(geometry.zoom),String(geometry.available.height),file,"full"],{windowsHide:true})).stdout)
    const bytes=await fs.readFile(file)
    const box=glyph(PNG.sync.read(bytes),geometry.button.left*geometry.zoom,geometry.button.right*geometry.zoom,native.captionHeight)
    assert.ok(Math.abs(box.cx-alignment.iconBox.cx)<2 && Math.abs(box.cy-alignment.iconBox.cy)<2)
    statePictures[state]={box,sha256:createHash("sha256").update(bytes).digest("hex")}
  }
  await theme.hover()
  const tip=page.getByRole("tooltip",{name:"Theme",exact:true})
  await tip.waitFor()
  await captureThemeState("hover")
  await tip.hover()
  assert.ok(await tip.isVisible())
  await page.mouse.move(90,85)
  await tip.waitFor({state:"hidden"})
  await page.getByRole("button",{name:"Help",exact:true}).focus()
  await page.keyboard.press("Tab")
  await theme.and(page.locator(":focus")).waitFor()
  await tip.waitFor()
  await captureThemeState("focus")
  await page.keyboard.press("Escape")
  await tip.waitFor({state:"hidden"})
  assert.ok(await theme.evaluate(el=>el===document.activeElement))
  await page.keyboard.press("Space")
  await page.getByRole("menu",{name:"Theme",exact:true}).waitFor()
  await page.keyboard.press("Home")
  await page.keyboard.press("ArrowDown")
  await page.getByRole("menuitemradio",{name:"Dark",exact:true}).and(page.locator(":focus")).waitFor()
  await page.keyboard.press("Enter")
  await page.getByRole("menu").waitFor({state:"hidden"})
  await page.waitForFunction(async()=>(await window.studio.preferences()).theme==="dark")
  await app.close()
  app=await _electron.launch({cwd:root,args:["--user-data-dir="+path.join(run,"profile"),"."],chromiumSandbox:true})
  const reopened=await app.firstWindow()
  await reopened.getByRole("dialog",{name:"Connect Game"}).waitFor()
  assert.equal(await reopened.evaluate(async()=>(await window.studio.preferences()).theme),"dark")
  assert.ok(await reopened.evaluate(()=>document.documentElement.classList.contains("dark")))
  report.interaction={statePictures,hover:true,keyboard:true,escapeRetainedFocus:true,reopenedTheme:"dark"}
  report.outcome="Passed"
}catch(error){report.failure=String(error);process.exitCode=1}
finally{if(app) await app.close();await fs.writeFile(path.join(run,"observations.json"),JSON.stringify(report,null,2))}
console.log(report.outcome,report.failure??Object.keys(report.cases))
