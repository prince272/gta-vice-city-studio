import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import {fileURLToPath} from "node:url"
import {promisify} from "node:util"
import {_electron} from "playwright"
import {PNG} from "playwright-core/lib/utilsBundle"

const root = fileURLToPath(new URL("../../", import.meta.url))
const parent = path.join(root, "out/test-runs/studio-brand")
await fs.mkdir(parent, {recursive:true})
const run = await fs.mkdtemp(path.join(parent, "windows-"))
const report = {outcome:"FAIL", observations:[]}
const exec = promisify(execFile)
let app
function rosePixels(data) {
  let count = 0
  for (let i=0; i<data.length; i+=4) {
    if (data[i]>232 && data[i+1]>55 && data[i+1]<164 && data[i+2]>106 &&
        data[i+2]<211 && data[i+3]===255) count++
  }
  return count
}
try {
  app = await _electron.launch({cwd:root, args:["--user-data-dir="+path.join(run,"profile"), "."], chromiumSandbox:true})
  const page = await app.firstWindow()
  page.setDefaultTimeout(12000)
  await page.getByRole("button",{name:"Cancel",exact:true}).click()
  const native = await app.evaluate(({BrowserWindow,app})=>{
    const windows = BrowserWindow.getAllWindows()
    if (windows.length!==1) throw Error("Expected one primary Studio window")
    const handle = windows[0].getNativeWindowHandle()
    return {hwnd:handle.readUIntLE(0,Math.min(6,handle.length)), pid:process.pid, version:app.getVersion()}
  })
  const helper = name=>path.join(root,"tests/e2e",name)
  await exec("powershell.exe",["-NoProfile","-ExecutionPolicy","Bypass","-File",helper("studio-window-icons.ps1"),
    native.hwnd,native.pid,run].map(String),{windowsHide:true})
  for (const type of [0,1]) {
    const frame = PNG.sync.read(await fs.readFile(path.join(run,"window-icon-"+type+".png")))
    const accent = rosePixels(frame.data)
    assert.ok(accent>0,"Window HICON carries the Studio accent")
    report.observations.push({nativeIcon:type,width:frame.width,height:frame.height,accent})
  }
  for (const theme of ["Light","Dark"]) {
    await page.getByRole("button",{name:"Theme",exact:true}).click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    await page.waitForFunction(dark=>document.documentElement.classList.contains("dark")===dark,theme==="Dark")
    await page.getByRole("button",{name:"Help",exact:true}).click()
    await page.getByRole("menuitem",{name:"About",exact:true}).click()
    const about = page.locator(".about")
    assert.match(await about.innerText(),new RegExp(native.version.replaceAll(".","\\.")))
    const mark = page.locator(".caption img")
    assert.equal(await mark.getAttribute("src"),await about.locator("img").getAttribute("src"))
    const file = path.join(run,theme+"-about.png")
    const picture = PNG.sync.read(await about.screenshot({path:file}))
    assert.ok(rosePixels(picture.data)>0,"About contains the rose ribbon")
    const brand = PNG.sync.read(await about.locator("img").screenshot({path:path.join(run,theme+"-mark.png")}))
    // Coordinate (37,30) in the 128-unit master is inside the rear V.
    const i = 4*(Math.floor(brand.height*30/128)*brand.width+Math.floor(brand.width*37/128))
    const sample = Array.from(brand.data.subarray(i,i+3))
    assert.ok(sample.every(c=>c>205),
      "Dark brand face in "+theme+" interface: "+sample)
    const tile = 4 * (Math.floor(brand.height * 23 / 128) * brand.width + Math.floor(brand.width * 20 / 128))
    assert.ok(brand.data.subarray(tile,tile+3).every(c=>c<15), "Black brand tile in "+theme+" interface")
    const geometry = await page.evaluate(()=>({scale:devicePixelRatio,height:document.querySelector(".caption").offsetHeight}))
    const capture = await exec("python",[helper("native_caption.py"),native.hwnd,native.pid,
      geometry.scale,geometry.height,path.join(run,theme+"-caption.png")].map(String),{windowsHide:true})
    const caption = PNG.sync.read(await fs.readFile(path.join(run,theme+"-caption.png")))
    assert.ok(rosePixels(caption.data)>0,"Native caption contains the "+theme+" mark")
    report.observations.push({theme,...geometry,capture:JSON.parse(capture.stdout),aboutAccent:rosePixels(picture.data),sample})
    await about.getByRole("button",{name:"Dismiss"}).click()
  }
  report.outcome = "PASS"
} catch (error) {
  report.failure = String(error.stack || error)
  process.exitCode = 1
} finally {
  if (app) await app.close()
  await fs.writeFile(path.join(run,"report.json"),JSON.stringify(report,null,2))
  console.log(run,report.outcome,report.failure || "")
}
