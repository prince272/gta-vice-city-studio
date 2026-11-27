import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { execFile, spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { promisify } from "node:util"
import { _electron } from "playwright"
import { findMenuEntry } from "./element-search.mjs"
import { closeDocuments } from "./document-close.mjs"
import { inspectMainMenuOwners } from "./main-menu-owners.mjs"
import { exerciseMainRows } from "./main-menu-rows.mjs"
import { exerciseMainNames } from "./main-menu-names.mjs"
import { exerciseMainLocks } from "./main-menu-locks.mjs"

const root = path.resolve(fileURLToPath(new URL("../../", import.meta.url)))
const mainMenu = "MENUPAGE_START_MENU"
const argv = process.argv.slice(2)
const [mode, selection, flag, attempt] = argv
const shellOnly = mode === "--shell" && argv.length === 3 && selection === "--attempt"
const shared = mode === "--shared" && argv.length === 3 && selection === "--attempt"
const screen = mode === "--screen" && (argv.length === 2 || argv.length === 4 && flag === "--attempt") ? selection : null
const nonce = shared || shellOnly ? flag : screen ? attempt : null
const screenArgs = screen ? ["--screen", screen] : []
function studio(args, read = false) {
  const env = {...process.env}
  // Internal dispatch data must not change the stopped-editor host identity.
  delete env.STUDIO_GATE_EDITOR_AUTHORED
  // npm.cmd exposes an absolute Node path. The verifier fingerprints the actual executable.
  if (env.npm_lifecycle_event === "test:engine" && env.NODE_EXE &&
      path.resolve(env.NODE_EXE).toLowerCase() === process.execPath.toLowerCase()) delete env.NODE_EXE
  const gate = spawnSync("python", ["tools/studio.py", ...args],
    {cwd:root, env, stdio:read ? ["inherit","pipe","inherit"] : "inherit", encoding:"utf8", windowsHide:true})
  if (gate.error) throw gate.error
  return gate
}
if (argv.length === 0 || screen && nonce === undefined) {
  const gate = studio(["verify", "--embedded-play", "--screen", screen ?? mainMenu, "--fresh"])
  process.exit(gate.status ?? 1)
}
if ((!shared && !screen && !shellOnly) || !/^[0-9a-f]{32}$/.test(nonce) || screen && !/^[A-Z0-9_]+$/.test(screen)) {
  console.error("Expected --screen <source-screen-id> or a verifier-authorized attempt.")
  process.exit(2)
}
const checkpoint = screen ? ["--embedded-play", ...screenArgs] : ["--gate", "A"]
const authorized = studio(["gate-prerequisite", ...checkpoint, "--attempt", nonce],true)
if (authorized.status !== 0) {
  if (authorized.stdout) console.log(authorized.stdout.trim())
  process.exit(authorized.status ?? 1)
}
const permission = JSON.parse(authorized.stdout)
if (permission.status !== "Ready" || permission.gate !== (screen ? "play" : "A") || permission.screen !== screen) {
  throw new Error("The host authorization does not match this embedded verification scope.")
}
if (screen && screen !== mainMenu) throw new Error(`No embedded journey is registered for ${screen}.`)
if (process.env.STUDIO_TEST_INSTALL) throw new Error("Embedded verification requires the protected installation and isolated QA.")
const run = path.join(root,"out/test-runs",screen ? path.join("embedded-play",screen,nonce) :
  shellOnly ? path.join("shared-gate-a",nonce,"shell") : path.join("shared-gate-a",nonce))
const authored = screen && permission.authored
if (screen && (!authored?.edited?.path || !authored?.restored?.path)) throw new Error("The accepted editor checkpoints are unavailable.")
await fs.mkdir(run,{recursive:true})
const profile = path.join(run, "profile")
const launch = () => _electron.launch({ cwd: root, args: ["--user-data-dir=" + profile,
  ...(shared?["--lang=fr-FR","--accept-lang=fr-FR,fr"]:[]), "."],
  timeout: 60000, chromiumSandbox: true })
let app
const leases = []
const evidence = { platform: process.platform, run:nonce, scope:shellOnly ? "shell" : shared ? "shared" : "screen",
  screen, host:"Windows Electron Studio", checks: [], outcome: "Failed" }
if (screen) evidence.editorAuthored = authored
const output = path.join(run, "observations.json")
const fingerprint = bytes => createHash("sha256").update(bytes).digest("hex")
const log = await fs.open(path.join(run,"studio.log"),"wx")
function attachLog() {
  const proc=app.process()
  proc.on("exit",(code,signal)=>console.log("Electron process exit",code,signal))
  for (const stream of [proc.stdout, proc.stderr]) stream?.on("data", data => {
    log.write(data.toString().replace(/(127\.0\.0\.1:\d+\/)[a-f0-9]{64}/g, "$1[redacted]")).catch(console.error)
  })
}
const record = (id, values) => { evidence.checks.push({ id, ...values }); console.log(id, values) }

async function lease(scenario, checkpoint) {
  const args = [path.join(root,"tests/e2e/caption-fallback-fixture.py"), run, scenario]
  if (checkpoint) args.push(path.join(root,checkpoint.path))
  const worker = spawn("python", args, {cwd:root,windowsHide:true})
  let errors=""
  worker.stderr.setEncoding("utf8").on("data",chunk=>{errors+=chunk})
  const closed=once(worker,"close").then(([code])=>code)
  let cleanup
  const close=()=>cleanup??=(async()=>{
    worker.stdin.end()
    assert.equal(await closed,0,errors)
  })()
  leases.push(close)
  const lines=createInterface({input:worker.stdout})
  const [message]=await Promise.race([once(lines,"line"),closed.then(code=>{
    throw Error(`QA fixture exited ${code}: ${errors}`)
  })])
  return {folder:JSON.parse(message).path,close}
}
const contents = () => app.evaluate(({BrowserWindow,webContents}) => {
  const [window]=BrowserWindow.getAllWindows()
  const shell=window.webContents
  const children=window.contentView.children.filter(view=>view.webContents && view.webContents!==shell)
  const attached=[{id:shell.id,game:false},...children.map(view=>({id:view.webContents.id,game:true}))]
  const otherCount=webContents.getAllWebContents().length-attached.length
  return [...attached,...Array.from({length:otherCount},()=>({game:false,unattached:true}))]
})
async function until(fn, timeout, label) {
  const end = Date.now() + timeout
  let last
  do {
    last = await fn()
    if (last) return last
    await new Promise(resolve => setTimeout(resolve, 220))
  } while (Date.now() < end)
  throw new Error("Timed out waiting for " + label)
}

try {
  assert.equal(process.platform, "win32")
  app = await launch()
  attachLog()
  let page = await app.firstWindow()
  page.on("pageerror", e => console.error(e.message))
  await page.getByRole("dialog", {name:"Connect Game"}).waitFor()
  assert.equal((await contents()).length, 1)
  await page.getByRole("button", {name:"Cancel", exact:true}).click()
  assert.equal(await page.getByRole("button", {name:"Play Game", exact:true}).isDisabled(), true)
  await page.getByText("No Game Connected", {exact:true}).waitFor()
  record("startup", { windows: 1, gameViews: 0, playDisabled: true })
  const open = async () => {
    await page.getByRole("button", {name:"Not Connected"}).click()
    await page.getByRole("menu",{name:"Not Connected",exact:true}).getByRole("menuitem",{name:"Connect Game",exact:true}).click()
  }
  await open()
  await page.getByLabel("Installation Folder", {exact:true}).fill(path.join(run, "missing-installation"))
  await page.getByRole("button", {name:"Connect",exact:true}).click()
  await until(async () => (await page.locator("#connection-status").textContent()).includes("Checking") ?
    false : await page.getByRole("button", {name:"Connect",exact:true}).isEnabled(), 15000, "invalid path rejection")
  assert.ok(await page.locator("#connection-status").innerText())
  assert.equal((await contents()).length, 1)
  record("invalid-connection", { dialogRetained: true, gameViews: 0 })
  if (screen) {
    const { exerciseMainMenu } = await import("./embedded-main-menu.mjs")
    evidence.engine=JSON.parse(await fs.readFile(path.join(root,"docs/local-state/engine-build.json")))
    evidence.studio=JSON.parse(await fs.readFile(path.join(root,"docs/local-state/studio-build.json")))
    await exerciseMainMenu({app,page,run,authored,lease,record,contents,until})
  }
  if (shared) {
    evidence.engine=JSON.parse(await fs.readFile(path.join(root,"docs/local-state/engine-build.json")))
    evidence.studio=JSON.parse(await fs.readFile(path.join(root,"docs/local-state/studio-build.json")))
    const folder = path.resolve(process.env.STUDIO_TEST_INSTALL || path.join(root,"game-data"))
    await app.evaluate(({app})=>{
      app.on("session-created",session=>session.setUserAgent(session.getUserAgent(),"fr-FR,fr"))
    })
    const field = page.getByLabel("Installation Folder",{exact:true})
    const dropPaths=async files=>{
      const target=await field.boundingBox()
      assert.ok(target)
      const cdp=await page.context().newCDPSession(page)
      try{
        // Chromium creates disk-backed Files from these OS paths, including directory entries.
        const input={x:target.x+target.width/2,y:target.y+target.height/2,
          data:{items:[],files,dragOperationsMask:1}}
        for(const type of ["dragEnter","dragOver","drop"]) await cdp.send("Input.dispatchDragEvent",{type,...input})
      }finally{await cdp.detach()}
    }
    const droppedCandidate=path.join(run,"Vice City — Prueba de instalación")
    await fs.mkdir(droppedCandidate,{recursive:true})
    const previousField=await field.inputValue()
    await dropPaths([path.join(root,"README.md")])
    await page.getByText("Drop the installation folder itself.",{exact:true}).waitFor()
    assert.equal(await field.inputValue(),previousField)
    await dropPaths([droppedCandidate,path.join(root,"README.md")])
    await page.getByText("Drop one installation folder.",{exact:true}).waitFor()
    assert.equal(await field.inputValue(),previousField)
    await dropPaths([droppedCandidate])
    await until(async()=>await field.inputValue()===droppedCandidate,4000,"one native directory selected")
    assert.equal((await contents()).length,1)
    assert.deepEqual(await fs.readdir(droppedCandidate),[])
    record("folder-drop",{method:"Chromium file-backed Windows drag",preservedOnFile:true,preservedOnMultiple:true,
      unicodePath:true,pendingOnly:true,gameViews:0})
    const translated=await fs.mkdtemp(path.join(run,"translated-"))
    const textDir=path.join(translated,"TEXT")
    const wrongFile=path.join(textDir,"AMERICAN.GXT")
    await fs.mkdir(textDir)
    await fs.copyFile(path.join(root,"game-data","TEXT","french.gxt"),wrongFile)
    try{
      const checksum=fingerprint(await fs.readFile(wrongFile))
      await field.fill(translated)
      await page.getByRole("button",{name:"Connect",exact:true}).click()
      await page.getByText(/TEXT\/AMERICAN\.GXT contains French text/).waitFor()
      assert.deepEqual(await fs.readdir(translated),["TEXT"])
      assert.equal(fingerprint(await fs.readFile(wrongFile)),checksum)
      assert.equal((await contents()).length,1)
      record("translated-candidate",{checksum,metadataCreated:false,gameViews:0})
    }finally{
      await fs.unlink(wrongFile);await fs.rmdir(textDir);await fs.rmdir(translated)
    }
    const qaCandidate=path.join(root,"out","qa-installation")
    const recordFor=folder=>fs.readFile(path.join(folder,".vice-city-studio","installation.json")).then(fingerprint).catch(error=>{
      if(error.code==="ENOENT") return null
      throw error
    })
    const priorRecord=await recordFor(qaCandidate)
    await field.fill(qaCandidate)
    await page.getByRole("button",{name:"Connect",exact:true}).click()
    await page.locator('.connection-folder[data-state="validating"]').waitFor()
    assert.ok(await page.getByRole("button",{name:"Cancel",exact:true}).isEnabled())
    const duplicate=await page.evaluate(async folder=>{
      try{await window.studio.connect(folder,crypto.randomUUID());return "accepted"}
      catch(error){return String(error)}
    },qaCandidate)
    assert.match(duplicate,/connection is already in progress/)
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({state:"detached"})
    assert.ok(await page.getByText("No Game Connected",{exact:true}).isVisible())
    assert.equal((await contents()).length,1)
    assert.equal(await recordFor(qaCandidate),priorRecord)
    record("cancel-validation",{duplicateRejected:true,recordUnchanged:true,gameViews:0})
    await open()
    const mainPid = await app.evaluate(() => process.pid)
    const native = async mode => {
      const watcher = promisify(execFile)("python",[path.join(root,"tests/e2e/folder_picker.py"),
        String(mainPid),mode,folder],{windowsHide:true,timeout:20000})
      await Promise.all([watcher,page.getByRole("button",{name:"Browse",exact:true}).click()])
    }
    const before = await field.inputValue()
    await native("cancel")
    assert.equal(await field.inputValue(),before)
    await native("select")
    await until(async () => (await field.inputValue())===folder,5000,"selected native folder")
    record("native-picker",{cancelPreservedPath:true,selected:true,gameViews:0})
    await page.evaluate(()=>{
      window.commitObservation=new Promise((resolve,reject)=>{
        const off=window.studio.connectionCommit(id=>{
          off()
          const refusal=window.studio.cancelConnection(id)
          const inspect=()=>{
            const status=document.querySelector("#connection-status")
            if(status?.textContent!=="Opening Studio data…") return
            observer.disconnect()
            const dialog=status.closest('[role=dialog]')
            const cancel=[...dialog.querySelectorAll("button")].find(b=>b.textContent==="Cancel")
            const disabled=cancel.disabled
            cancel.click()
            dialog.dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,key:"Escape",code:"Escape"}))
            refusal.then(accepted=>resolve({accepted,disabled,open:dialog.hasAttribute("data-open")}),reject)
          }
          const observer=new MutationObserver(inspect)
          observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true})
          inspect()
        })
      })
    })
    await page.getByRole("button",{name:"Connect",exact:true}).click()
    await page.getByRole("dialog").waitFor({state:"hidden",timeout:90000})
    assert.equal((await contents()).length, 1)
    const commit=await page.evaluate(()=>Promise.race([window.commitObservation,
      new Promise((_,reject)=>setTimeout(()=>reject(new Error("Missing commit dismissal observation")),3000))]))
    assert.deepEqual(commit,{accepted:false,disabled:true,open:true})
    record("commit-guard",commit)
    record("connect", { gameViews:0 })
    const retailRecord=path.join(folder,".vice-city-studio","installation.json")
    const retailBeforeDocuments=fingerprint(await fs.readFile(retailRecord))
    const sourceRow=id=>page.locator('[data-instance-id="'+id+'"]')
    const workspaceState=()=>page.evaluate(()=>{
      const strip=document.querySelector('[role="tablist"][aria-label="Open documents"]')
      const tabs=Array.from(strip.querySelectorAll('[role="tab"]'))
      const canvas=document.querySelector("canvas.design-surface")
      return {names:tabs.map(t=>t.getAttribute("aria-label")),active:tabs.find(t=>t.ariaSelected==="true")?.getAttribute("aria-label"),
        selected:document.querySelector('[data-instance-id][aria-selected="true"]')?.getAttribute("data-instance-id"),
        camera:canvas?[canvas.dataset.zoom,canvas.dataset.panX,canvas.dataset.panY]:null}
    })
    await sourceRow("MENUPAGE_START_MENU").click()
    const design = page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
    await design.waitFor({timeout:20000})
    const designPng = await design.evaluate(canvas => canvas.toDataURL("image/png").split(",")[1])
    const designBytes = Buffer.from(designPng,"base64")
    await fs.writeFile(path.join(run,"design-backdrop.png"),designBytes)
    const colors = await design.evaluate(canvas => {
      const p = canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data
      const palette=new Set()
      for (let i=0;i<p.length;i+=4*97) palette.add((p[i]<<16)|(p[i+1]<<8)|p[i+2])
      return palette.size
    })
    assert.ok(colors>64)
    const logoSubmissions=Number(await design.getAttribute("data-logo-submissions"))
    assert.ok(logoSubmissions>0,"RmlUi submitted no logo geometry")
    record("design-backdrop",{capture:fingerprint(designBytes), sampledColors:colors,logoSubmissions, gameViews:0})
    const row = page.locator('[data-instance-id="MENUPAGE_START_MENU/entry/1"]')
    await row.click()
    assert.equal(await row.getAttribute("aria-label"),"Options")
    assert.equal(await page.locator('[data-instance-id="MENUPAGE_LANGUAGE_SETTINGS"]').count(),0)
    await page.getByText("Text / Menu Text",{exact:true}).waitFor()
    await row.dblclick()
    const tabs = page.getByLabel("Open documents")
    await tabs.getByRole("tab",{name:"Options",exact:true}).waitFor()
    assert.equal(await tabs.getByRole("tab",{name:"Options",exact:true}).getAttribute("aria-selected"),"true")
    await tabs.getByRole("tab",{name:"Main Menu",exact:true}).click()
    assert.equal(await row.getAttribute("aria-selected"),"true")
    await tabs.getByRole("button",{name:"Close Options"}).click()
    assert.equal(await tabs.getByRole("tab",{name:"Options",exact:true}).count(),0)
    await row.dblclick()
    assert.equal(await tabs.getByRole("tab",{name:"Options",exact:true}).count(),1)
    await tabs.getByRole("tab",{name:"Main Menu",exact:true}).click()
    assert.equal((await contents()).length,1)
    record("design-navigation", {owner:"MENUPAGE_START_MENU", instance:"MENUPAGE_START_MENU/entry/1",
      destination:"MENUPAGE_OPTIONS", restoredSelection:true, gameViews:0})
    await page.getByRole("button",{name:"Fit",exact:true}).click()
    await design.focus()
    const fit=Number(await design.getAttribute("data-zoom"))
    await page.keyboard.press("Control+Equal")
    await until(async()=>Number(await design.getAttribute("data-zoom"))>fit,3000,"canvas zoom shortcut")
    const chosenZoom=Number(await design.getAttribute("data-zoom"))
    const area=await page.locator(".viewport").boundingBox()
    const panStart={x:area.x+area.width*.49,y:area.y+area.height*.49}
    await page.mouse.move(panStart.x,panStart.y)
    await page.mouse.down({button:"middle"})
    await page.mouse.move(panStart.x+30,panStart.y+15,{steps:5})
    await page.mouse.up({button:"middle"})
    await until(async()=>Number(await design.getAttribute("data-pan-x"))===30,3000,"canvas pan")
    const tabOrder=()=>tabs.getByRole("tab").evaluateAll(items=>items.map(t=>({id:t.dataset.screenId,name:t.ariaLabel,active:t.ariaSelected==="true"})))
    const beforeCycle=await tabOrder()
    const nextTab=beforeCycle[(beforeCycle.findIndex(t=>t.active)+1)%beforeCycle.length]
    await design.press("Control+Tab")
    await until(async()=>await tabs.getByRole("tab",{name:nextTab.name,exact:true}).getAttribute("aria-selected")==="true",4000,"next open document")
    await page.keyboard.press("Control+Shift+Tab")
    await design.waitFor()
    assert.equal(Number(await design.getAttribute("data-zoom")),chosenZoom)
    assert.equal(Number(await design.getAttribute("data-pan-x")),30)
    await page.getByRole("button",{name:"Fit",exact:true}).click()
    await until(async()=>Number(await design.getAttribute("data-pan-x"))===0,3000,"Fit reset pan")
    assert.equal((await contents()).length,1)
    record("canvas-view",{fit,chosenZoom,pan:[30,15],tabRoundTrip:true,gameViews:0})
    const extraScreens=["MENUPAGE_STATS","MENUPAGE_BRIEFS","MENUPAGE_MAP","MENUPAGE_SOUND_SETTINGS",
      "MENUPAGE_GRAPHICS_SETTINGS","MENUPAGE_NEW_GAME_RELOAD","MENUPAGE_KEYBOARD_CONTROLS","MENUPAGE_MOUSE_CONTROLS"]
    for(const id of extraScreens) await sourceRow(id).click()
    const order=await tabOrder(),lastTab=order.at(-1)
    const activeTab=tabs.getByRole("tab",{selected:true})
    await activeTab.focus()
    await page.keyboard.press("Home")
    await page.keyboard.press("Enter")
    assert.equal(await activeTab.getAttribute("aria-label"),order[0].name)
    await page.keyboard.press("End")
    await page.keyboard.press("Space")
    assert.equal(await activeTab.getAttribute("aria-label"),lastTab.name)
    const geometry=await activeTab.evaluate(tab=>{
      const viewport=tab.closest('[data-slot="scroll-area-viewport"]')
      const bounds=viewport.getBoundingClientRect(),pair=tab.parentElement.getBoundingClientRect()
      const siblings=Array.from(tab.closest('[role="tablist"]').querySelectorAll('.document-tab'))
      const panel=document.getElementById(tab.getAttribute("aria-controls"))
      return {width:viewport.clientWidth,content:viewport.scrollWidth,pairVisible:pair.left>=bounds.left-1&&pair.right<=bounds.right+1,
        oneRow:siblings.every(t=>Math.abs(t.getBoundingClientRect().top-pair.top)<1),
        panelLinked:panel?.getAttribute("role")==="tabpanel"&&panel.getAttribute("aria-labelledby")===tab.id,
        namedClose:tab.nextElementSibling?.getAttribute("aria-label")}
    })
    assert.ok(geometry.content>geometry.width && geometry.oneRow && geometry.pairVisible && geometry.panelLinked,JSON.stringify(geometry))
    assert.equal(geometry.namedClose,"Close "+lastTab.name)
    const stripBytes=await page.locator(".documents").screenshot()
    await fs.writeFile(path.join(run,"document-strip.png"),stripBytes)
    await page.keyboard.press("Control+w")
    await activeTab.and(page.locator(":focus")).waitFor()
    assert.equal(await activeTab.getAttribute("aria-label"),order.at(-2).name)
    await sourceRow(lastTab.id).click()
    assert.equal(await tabs.getByRole("tab",{name:lastTab.name,exact:true}).count(),1)
    await row.click()
    const retailWorkspace=await workspaceState()
    assert.equal(retailWorkspace.selected,"MENUPAGE_START_MENU/entry/1")
    assert.equal(new Set(retailWorkspace.names).size,retailWorkspace.names.length)
    assert.equal(fingerprint(await fs.readFile(retailRecord)),retailBeforeDocuments)
    assert.equal((await contents()).length,1)
    record("document-strip",{geometry,names:retailWorkspace.names,keyboardClose:true,capture:fingerprint(stripBytes),gameViews:0})
    await page.getByRole("button",{name:"Play Game"}).click()
    const attached = () => until(async () => (await contents()).find(view=>view.game), 120000, "real game view")
    let game = await attached()
    // Execute only in the native child view actually attached to the Studio window.
    const inspect = expression => app.evaluate(async ({ BrowserWindow }, {id,expression}) => {
      const attached = BrowserWindow.getAllWindows()[0].contentView.children.find(v=>v.webContents?.id === id)
      if (!attached) throw new Error("Game guest detached")
      return attached.webContents.executeJavaScript(expression)
    }, {id:game.id,expression})
    const state = () => inspect(`(() => { const e = globalThis.__studioEngine; return e && {
      logic:e._ViceLogicFrame(), render:e._StudioRasterSubmissions(), screen:e._ViceMenuScreen(),
      active:e._ViceMenuActive(), fade:e._ViceMenuFade(), ack:e._StudioMenuAck(),
      width:e._ViceRasterW(), height:e._ViceRasterH(), isolated:crossOriginIsolated,
      revision:e._StudioDrawnRevision(), glyphFrames:e._StudioTextSubmissions(),
      firstMainRevision:e._StudioFirstMainRevision(), revisionRaster:e._StudioRevisionRaster(),
      focused:e._StudioFocusedEntry(),optionsActions:e._StudioOptionsActions()
    }})()`)
    const ready = screen => async () => {
      const s = await state()
      return s && s.screen === screen && s.active && s.fade === 255 && s.render > 0 && s
    }
    const main = await until(ready(29),180000,"source Main Menu after initial fade")
    assert.ok(main.isolated && main.width > 0 && main.height > 0)
    assert.deepEqual([main.width,main.height],[800,600])
    assert.ok(main.glyphFrames>0)
    record("main-menu", main)
    const registered=await inspect("__studioEngine.studioMenuCatalogue")
    const compiled=JSON.parse(await fs.readFile(path.join(root,"resources/catalogue/wasm-menus.json"),"utf8"))
    assert.equal(registered.screens.length,Math.max(...compiled.screens.map(s=>s.screenNumber))+1)
    for(const screen of compiled.screens){
      const observed=registered.screens[screen.screenNumber]
      assert.equal(observed.screenNumber,screen.screenNumber)
      assert.equal(observed.titleKey,screen.titleKey,screen.id)
      assert.equal(observed.previous,screen.previousValue,screen.id)
      const alignments={MENUALIGN_LEFT:1,MENUALIGN_RIGHT:2,MENUALIGN_CENTER:3}
      const expected=screen.entries.map(row=>({slot:row.slot,captionKey:row.captionKey,action:row.actionValue,
        target:row.targetValue,save:row.saveSlotValue,x:row.x,y:row.y,align:alignments[row.align]??row.align}))
      assert.deepEqual(observed.entries,expected,screen.id)
    }
    assert.equal(registered.screens[5].titleKey,"")
    assert.deepEqual(registered.screens[5].entries,[])
    assert.deepEqual(registered.screens[33].entries,[])
    assert.equal(registered.added,0)
    const catalogueBytes=JSON.stringify(registered,null,2)
    await fs.writeFile(path.join(run,"registered-menus.json"),catalogueBytes)
    const readCaption=slot=>inspect(`__studioEngine._StudioInspectMenuCaption(${slot}) && __studioEngine.studioMenuCaption`)
    const menuCaption=await readCaption(1)
    assert.deepEqual(menuCaption,{key:"FEP_OPT",text:"Options",screen:29,slot:1,language:0})
    const browserLanguage=await inspect("navigator.language")
    assert.match(browserLanguage,/^fr\b/i)
    const frame = async name => {
      const b64 = await until(()=>app.evaluate(async ({webContents},id) => {
        const image = await webContents.fromId(id).capturePage()
        const pixels = image.resize({width:64,height:48}).toBitmap()
        const levels = new Set()
        // The guest can report a submitted menu raster before the compositor
        // replaces its previous loading surface. Sample inside the game area.
        for(let y=4;y<44;y++) for(let x=4;x<60;x++)
          levels.add(pixels.readUIntLE((y*64+x)*4,3))
        if (levels.size<64) return null
        return image.toPNG().toString("base64")
      },game.id),10000,"composited game image for "+name)
      const bytes = Buffer.from(b64,"base64")
      await fs.writeFile(path.join(run,name + ".png"),bytes)
      return fingerprint(bytes)
    }
    const original = await frame("main-menu")
    assert.equal(await inspect("__studioEngine._StudioMenuRequest(1, 29, 1)"),1)
    const options = await until(ready(27),20000,"Options navigation")
    assert.ok(options.render > main.render && options.logic > main.logic)
    assert.equal(options.ack,1)
    const changed = await frame("options")
    const optionsTitle=await readCaption(-1)
    assert.deepEqual(optionsTitle,{key:"FET_OPT",text:"OPTIONS",screen:27,slot:-1,language:0})
    record("english-catalogue",{browserLanguage,menuCaption,optionsTitle,screenSlots:registered.screens.length,
      layouts:compiled.screens.length,rows:registered.screens.reduce((n,s)=>n+s.entries.length,0),
      runtimeAdditions:registered.added,table:fingerprint(catalogueBytes)})
    assert.notEqual(original, changed)
    record("options", { ...options, mainCapture:original, optionsCapture:changed })
    assert.equal(await inspect("__studioEngine._StudioMenuRequest(1, 27, 2)"),0)
    assert.equal(await inspect("__studioEngine._StudioMenuRequest(2, 27, 2)"),1)
    const back = await until(ready(29),20000,"Back to Main Menu")
    assert.equal(back.ack,2)
    record("back",back)
    const originalGuest=game.id
    const modal=page.getByRole("dialog",{name:"Connect Game"})
    const guestFlags=()=>app.evaluate(({BrowserWindow},id)=>{
      const v=BrowserWindow.getAllWindows()[0].contentView.children.find(view=>view.webContents?.id===id)
      return v && {visible:v.getVisible(),muted:v.webContents.isAudioMuted(),focused:v.webContents.isFocused()}
    },originalGuest)
    const connections=async()=>(await fs.readFile(path.join(run,"studio.log"),"utf8")).split("\n")
      .filter(line=>line.includes('"Connected installation"')).map(line=>JSON.parse(line).connectionId)
    const originalConnection=(await connections()).at(-1)
    assert.ok(originalConnection)
    const originalRecord=path.join(folder,".vice-city-studio","installation.json")
    const originalJournal=await fs.readFile(originalRecord)
    const guestAppearance=()=>inspect(`(()=>{
      const c=document.querySelector("canvas"),style=getComputedStyle(c)
      return [c.width,c.height,style.filter,style.opacity,style.backgroundColor,c.className,document.documentElement.className]
    })()`)
    const initialAppearance=await guestAppearance()
    const beforeTheme=await state()
    const gameSessions=async()=>(await fs.readFile(path.join(run,"studio.log"),"utf8"))
      .split("\n").filter(line=>line.includes('"Embedded game view attached"')).map(line=>JSON.parse(line).sessionId)
    const initialSessions=await gameSessions()
    assert.ok(initialSessions.at(-1))
    const initialViews=await contents()
    await inspect("performance.setResourceTimingBufferSize(8192)")
    const revisionReads=()=>inspect('performance.getEntriesByType("resource").filter(entry=>new URL(entry.name).pathname.endsWith("/revision")).length')
    const initialReads=await revisionReads()
    const themeCount=async()=>(await fs.readFile(path.join(run,"studio.log"),"utf8")).split("\n")
      .filter(line=>line.includes('"Theme preference selected"')).length
    const initialThemeCount=await themeCount()
    const themeRuns=[]
    const initialTheme=await page.evaluate(async()=>(await window.studio.preferences()).theme)
    const choices=["light","dark","system"].filter(choice=>choice!==initialTheme).concat(initialTheme)
    for(const [index,choice] of choices.entries()){
      const label=choice[0].toUpperCase()+choice.slice(1)
      const trigger=index===1?"View":"Theme"
      await page.getByRole("button",{name:trigger,exact:true}).click()
      await page.getByRole("menu",{name:trigger,exact:true}).waitFor()
      if(trigger==="View") await page.getByRole("menuitem",{name:"Theme",exact:true}).hover()
      const radio=page.getByRole("menuitemradio",{name:label,exact:true})
      await radio.waitFor()
      assert.deepEqual(await guestFlags(),{visible:false,muted:true,focused:false})
      const parked=await state()
      await radio.click()
      await page.getByRole("menu",{name:trigger,exact:true}).waitFor({state:"hidden"})
      await until(async()=>{
        const flags=await guestFlags(),current=await state()
        return flags?.visible && flags.focused && !flags.muted && current.render>parked.render
      },8000,"guest input and raster after choosing "+label)
      const after=await state()
      for(const key of ["screen","revision","ack","optionsActions","revisionRaster"])
        assert.equal(after[key],beforeTheme[key],key)
      assert.equal(await page.evaluate(async()=>(await window.studio.preferences()).theme),choice)
      assert.deepEqual(await contents(),initialViews)
      assert.deepEqual(await gameSessions(),initialSessions)
      assert.equal(await themeCount(),initialThemeCount+index+1)
      assert.equal(await revisionReads(),initialReads)
      assert.deepEqual(await connections(),[originalConnection])
      assert.deepEqual(await guestAppearance(),initialAppearance)
      assert.deepEqual(await fs.readFile(originalRecord),originalJournal)
      themeRuns.push({choice,trigger,parked:parked.render,resumed:after.render,focused:true})
    }
    record("theme-live",{guest:originalGuest,connection:originalConnection,session:initialSessions.at(-1),revision:beforeTheme.revision,
      journal:fingerprint(originalJournal),guestAppearance:initialAppearance,starts:initialSessions.length,choices:themeRuns})
    await page.getByRole("button",{name:"File",exact:true}).click()
    await page.getByRole("menuitem",{name:"Change Game",exact:true}).click()
    await modal.waitFor()
    const parked=await state()
    const flags=await guestFlags()
    assert.ok(!flags.visible && flags.muted && !flags.focused)
    assert.equal(await inspect("document.pointerLockElement===null"),true)
    await dropPaths([droppedCandidate])
    await until(async()=>await field.inputValue()===droppedCandidate,4000,"invalid folder pending explicit submission")
    assert.deepEqual(await connections(),[originalConnection])
    assert.deepEqual(await state(),parked)
    await modal.getByRole("button",{name:"Connect",exact:true}).click()
    await until(async()=>await modal.getByRole("button",{name:"Connect",exact:true}).isEnabled() &&
      !/Checking/.test(await modal.getByRole("status").innerText()) && (await modal.getByRole("status").innerText()).trim(),
      10000,"rejected candidate in active session")
    assert.deepEqual(await state(),parked)
    assert.deepEqual(await connections(),[originalConnection])
    await field.press("Escape")
    await modal.waitFor({state:"hidden"})
    const resumedModal=await until(async()=>{
      const g=await guestFlags(),s=await state()
      return g?.visible && !g.muted && g.focused && s.render>parked.render && s
    },10000,"restore original live guest and input focus")
    assert.equal(resumedModal.screen,back.screen)
    assert.equal(resumedModal.revision,parked.revision)
    assert.equal(resumedModal.optionsActions,parked.optionsActions)
    assert.equal(resumedModal.ack,parked.ack)
    assert.deepEqual(await fs.readFile(originalRecord),originalJournal)
    assert.deepEqual(await fs.readdir(droppedCandidate),[])
    // The pending replacement owns a private journal and read-only aliases.
    // The retail session has already prepared its ordinary runtime base.
    const {folder:qa} = await lease("embedded-shared")
    const readRecord=()=>recordFor(qa)
    const logoId = "MENUPAGE_START_MENU/image/vc_logo"
    const store = async () => JSON.parse(await fs.readFile(path.join(qa,".vice-city-studio","installation.json")))
    const savedRevision=expected=>until(async()=>{
      const record=await store()
      assert.ok(record.revision<=expected,"Unexpected extra journal transaction")
      return record.revision===expected && record
    },5000,"saved QA revision "+expected)
    const changeFolder = async (candidate,drop=false) => {
      await page.getByRole("button",{name:"File",exact:true}).click()
      await page.getByRole("menuitem",{name:"Change Game",exact:true}).click()
      if(drop){
        const prior=await connections()
        await dropPaths([candidate])
        await until(async()=>await field.inputValue()===candidate,4000,"valid replacement pending explicit submission")
        assert.deepEqual(await connections(),prior)
        assert.ok(await page.getByRole("dialog").isVisible())
      }else await page.getByLabel("Installation Folder",{exact:true}).fill(candidate)
      await page.getByRole("button",{name:"Connect",exact:true}).click()
      await page.getByRole("dialog").waitFor({state:"hidden",timeout:90000})
    }
    const connectQA = async (drop=false) => {
      await changeFolder(qa,drop)
      await page.locator('[data-instance-id="'+logoId+'"]').click()
    }
    const waitDesign = async x => {
      const canvas = page.locator('canvas[data-drawn=true][data-logo-x="'+x+'"][data-logo-y="8"]')
      await canvas.waitFor({timeout:15000})
      return Buffer.from(await canvas.evaluate(c=>c.toDataURL("image/png").split(",")[1]),"base64")
    }
    const button = name => page.getByRole("button",{name,exact:true})
    const choosePreview=async(width,height)=>{
      await button("Preview Size").click()
      await page.getByRole("menuitemradio",{name:width+" × "+height,exact:true}).click()
      await page.locator('canvas.design-surface[width="'+width+'"][height="'+height+'"]').waitFor()
    }
    const beforeReplacement=await readRecord()
    const previousStarts=await gameSessions()
    await connectQA(true)
    assert.deepEqual(await gameSessions(),previousStarts)
    if(beforeReplacement!==null) assert.equal(await readRecord(),beforeReplacement)
    else {
      const initialized=await store()
      assert.equal(initialized.revision,0)
      assert.deepEqual(initialized.overrides,{})
    }
    assert.equal((await contents()).length,1)
    const committed=await connections()
    assert.equal(committed.length,2)
    assert.notEqual(committed[1],originalConnection)
    const beforeStale=await store()
    await assert.rejects(page.evaluate(({identity,revision})=>window.studio.edit({
      command:"set",element:"MENUPAGE_START_MENU/entry/1",field:"layout.y",value:199,identity,revision}),
      {identity:originalConnection,revision:beforeStale.revision}),/selected document changed/)
    assert.deepEqual(await store(),beforeStale)
    assert.deepEqual(await fs.readFile(originalRecord),originalJournal)
    record("change-game-modal",{originalGuest,oldSession:originalConnection,newSession:committed[1],
      parked,resumed:resumedModal,hiddenMuted:true,acceptedConnections:committed.length,gameViewsAfterChange:0,
      staleRejected:true,invalidDropRecovered:true,validDropAcceptedOnce:true,qaRecordUnchanged:true,
      originalJournal:fingerprint(originalJournal)})
    await assert.rejects(page.evaluate(session=>window.studio.documentWorkspace(session,{tabs:[],active:"",selection:{}}),
      originalConnection),/document workspace changed/)
    await sourceRow("MENUPAGE_SOUND_SETTINGS").click()
    await sourceRow(logoId).click()
    const qaWorkspace=await workspaceState()
    assert.notDeepEqual(qaWorkspace.names,retailWorkspace.names)
    await changeFolder(folder)
    await page.locator("canvas[data-drawn=true]").waitFor()
    assert.deepEqual(await workspaceState(),retailWorkspace)
    await changeFolder(qa)
    await page.locator("canvas[data-drawn=true]").waitFor()
    assert.deepEqual(await workspaceState(),qaWorkspace)
    assert.deepEqual(await store(),beforeStale)
    assert.equal((await contents()).length,1)
    const inspector=page.getByRole("region",{name:"Selected properties"})
    const optionRow=page.locator('[data-instance-id="MENUPAGE_START_MENU/entry/1"]')
    await optionRow.click()
    const search=inspector.getByRole("textbox",{name:"Search Properties"})
    const position=inspector.getByRole("button",{name:"Position",exact:true})
    const scaleField=inspector.getByLabel("Horizontal Font Scale",{exact:true})
    const inspectorInitial=await store()
    await position.click()
    assert.equal(await position.getAttribute("aria-expanded"),"false")
    await search.fill("location")
    await inspector.getByLabel("X",{exact:true}).waitFor()
    assert.equal(await scaleField.count(),0)
    await inspector.getByRole("button",{name:"Clear property search"}).click()
    assert.equal(await position.getAttribute("aria-expanded"),"false")
    assert.ok(await search.evaluate(el=>el===document.activeElement))
    await position.click()
    await search.fill("typography")
    await scaleField.waitFor()
    assert.equal(await position.count(),0)
    await search.fill("unknown property")
    await inspector.getByText("No matching properties").waitFor()
    await page.locator('[data-instance-id="'+logoId+'"]').click()
    assert.equal(await search.inputValue(),"")
    assert.equal(await scaleField.count(),0)
    await optionRow.click()
    await scaleField.waitFor()
    const paneHandle=page.getByRole("separator",{name:"Resize Properties pane"})
    const initialWidth=(await inspector.boundingBox()).width
    const resizeInspector=async width=>{
      const current=(await inspector.boundingBox()).width
      const split=await paneHandle.boundingBox()
      const x=split.x+split.width/2,y=split.y+split.height/2
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+current-width,y,{steps:8})
      await page.mouse.up()
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    }
    const measureInspector=async()=>inspector.evaluate(panel=>{
      const box=el=>el.getBoundingClientRect().toJSON()
      const axis=id=>box(panel.querySelector('input[aria-label="'+id+'"]'))
      const viewport=panel.querySelector('[data-slot=scroll-area-viewport]')
      return {width:panel.clientWidth,x:axis("X"),y:axis("Y"),overflow:viewport.scrollWidth-viewport.clientWidth,
        header:box(panel.querySelector(".property-header")),search:box(panel.querySelector('[aria-label="Search Properties"]')),
        owner:box(panel.querySelector(".property-owner"))}
    })
    await resizeInspector(320)
    const comfortable=await measureInspector()
    assert.ok(comfortable.width>245 && Math.abs(comfortable.x.top-comfortable.y.top)<2 &&
      comfortable.y.left>comfortable.x.right,JSON.stringify(comfortable))
    await resizeInspector(218)
    const narrow=await measureInspector()
    assert.ok(narrow.width<=245 && narrow.y.top>narrow.x.bottom && Math.abs(narrow.y.left-narrow.x.left)<2,JSON.stringify(narrow))
    assert.ok([narrow,comfortable].every(g=>g.overflow<=1 && g.search.bottom<=g.owner.top+1),JSON.stringify({narrow,comfortable}))
    await resizeInspector(initialWidth)
    await page.locator('[data-instance-id="'+logoId+'"]').click()
    assert.equal((await store()).revision,inspectorInitial.revision)
    assert.equal((await contents()).length,1)
    record("property-inspector",{comfortable,narrow,searchByCategory:true,searchByField:true,
      restoredCollapsed:true,clearedOnSelection:true,revision:inspectorInitial.revision,gameViews:0})
    await choosePreview(1280,720)
    let baseline = await store()
    if (baseline.overrides[logoId]) {
      await button("Reset to Original").click()
      await waitDesign(27)
      baseline=await store()
    }
    const stockDesign = fingerprint(await waitDesign(27))
    const x = page.getByLabel("X",{exact:true})
    await x.fill("127")
    await x.press("Tab")
    const movedDesignBytes = await waitDesign(127)
    const movedDesign = fingerprint(movedDesignBytes)
    assert.notEqual(stockDesign,movedDesign)
    const changedState = await savedRevision(baseline.revision+1)
    assert.equal(changedState.revision,baseline.revision+1)
    assert.deepEqual(changedState.overrides,{...baseline.overrides,[logoId]:{"layout.x":127}})
    const event=changedState.history[changedState.cursor-1]
    assert.equal(event.revision,changedState.revision)
    assert.ok(Number.isFinite(Date.parse(event.time)))
    const historyRow=()=>page.getByRole("list",{name:"Edit transactions"}).locator('li[data-revision="'+event.revision+'"]')
    await button("Expand output dock").click()
    await historyRow().waitFor()
    assert.ok((await historyRow().innerText()).includes("Vice City Logo · X"))
    assert.equal(await historyRow().locator("time").getAttribute("datetime"),event.time)
    await fs.writeFile(path.join(run,"design-logo-moved.png"),movedDesignBytes)
    await design.focus()
    await page.keyboard.press("Control+z")
    assert.equal(fingerprint(await waitDesign(27)),stockDesign)
    assert.deepEqual((await store()).overrides,baseline.overrides)
    assert.equal(await historyRow().getAttribute("data-applied"),"false")
    await page.keyboard.press("Control+y")
    assert.equal(fingerprint(await waitDesign(127)),movedDesign)
    assert.equal(await historyRow().getAttribute("data-applied"),"true")
    await button("Collapse output dock").click()
    await connectQA()
    assert.equal(fingerprint(await waitDesign(127)),movedDesign)
    const saved = await store()
    assert.equal(saved.revision,baseline.revision+3)
    await button("Zoom").click()
    await page.getByRole("menuitem",{name:"75%",exact:true}).click()
    await page.locator('canvas[data-zoom="0.75"]').waitFor()
    const savedWorkspace=await workspaceState()
    await app.close()
    app=await launch()
    attachLog()
    page=await app.firstWindow()
    const installation=page.getByLabel("Installation Folder",{exact:true})
    await installation.waitFor()
    assert.equal(await installation.inputValue(),qa)
    assert.equal(await page.getByRole("tablist",{name:"Open documents"}).count(),0)
    await button("Connect").click()
    await page.getByRole("dialog").waitFor({state:"hidden",timeout:90000})
    await page.locator('canvas[data-drawn=true][data-zoom="0.75"]').waitFor()
    assert.deepEqual(await workspaceState(),savedWorkspace)
    assert.equal(fingerprint(await waitDesign(127)),movedDesign)
    assert.equal((await store()).revision,saved.revision)
    assert.equal((await contents()).length,1)
    await button("Expand output dock").click()
    await historyRow().waitFor()
    await page.getByLabel("Filter History").fill("Vice City Logo")
    assert.equal(await historyRow().locator("time").getAttribute("datetime"),event.time)
    assert.equal(await historyRow().getAttribute("data-applied"),"true")
    await button("Collapse output dock").click()
    record("history-dock",{revision:event.revision,time:event.time,undo:true,redo:true,restored:true})
    record("design-authoring",{stockDesign,movedDesign,initialRevision:baseline.revision,savedRevision:saved.revision,
      undo:true,redo:true,reconnected:true,reopenedApplication:true,gameViews:0})
    const playAndCapture = async (name,revision) => {
      await button("Play Game").click()
      game = await attached()
      const rendered = await until(async () => {
        const frame = await ready(29)()
        return frame && frame.revision === revision && frame
      },180000,"authored Main Menu revision "+revision)
      const capture = await frame(name)
      return {capture,rendered}
    }
    const moved = await playAndCapture("play-logo-moved",saved.revision)
    const pausedGuest = game.id
    await button("Return to Design").click()
    await page.locator('canvas[data-drawn=true][data-zoom="0.75"]').waitFor()
    assert.deepEqual(await workspaceState(),savedWorkspace)
    assert.deepEqual(await store(),saved)
    record("document-workspace",{retail:retailWorkspace,qa:savedWorkspace,restoredAfterChange:true,
      restoredAfterRestart:true,returnedFromPlay:true,staleRejected:true,unchangedRevision:saved.revision})
    await button("Fit").click()
    await button("Play Game").waitFor()
    const paused = await state()
    await new Promise(resolve=>setTimeout(resolve,450))
    assert.deepEqual(await state(),paused)
    await button("Reset to Original").click()
    assert.equal(fingerprint(await waitDesign(27)),stockDesign)
    const reset = await store()
    assert.equal(reset.revision,saved.revision+1)
    assert.deepEqual(reset.overrides,baseline.overrides)
    const restored = await playAndCapture("play-logo-restored",reset.revision)
    assert.equal(game.id,pausedGuest)
    assert.ok(restored.rendered.logic>paused.logic && restored.rendered.render>paused.render)
    record("return-to-design",{logic:paused.logic,render:paused.render,sameGuest:true,
      resumedRevision:reset.revision,elapsedMs:450})
    await button("Stop").click()
    assert.equal((await contents()).length,1)
    const logoInk = async name => {
      const file = path.join(run,name+".png")
      return app.evaluate(({nativeImage},file)=>{
        const image=nativeImage.createFromPath(file)
        const {width,height}=image.getSize()
        const b=image.toBitmap()
        let sx=0,sy=0,count=0
        for(let y=0;y<height*0.38;y++) for(let x=Math.ceil(width*0.025);x<width*0.50;x++){
          const i=4*(y*width+x), blue=b[i], green=b[i+1], red=b[i+2]
          if(red>210 && blue>145 && red-green>35 && blue-green>14){
            sx+=x; sy+=y; count++
          }
        }
        const scale=Math.min(width/1280,height/720)
        return {width,height,count,x:(sx/count-(width-1280*scale)/2)/scale,
          y:(sy/count-(height-720*scale)/2)/scale}
      },file)
    }
    const inkBefore=await logoInk("play-logo-restored"), inkAfter=await logoInk("play-logo-moved")
    const delta=inkAfter.x-inkBefore.x
    assert.ok(inkBefore.count>200 && inkAfter.count>200)
    assert.ok(Math.abs(delta-1280*100/640)<3,`Logo ink moved ${delta} game pixels`)
    assert.ok(Math.abs(inkAfter.y-inkBefore.y)<2,JSON.stringify({inkBefore,inkAfter}))
    record("embedded-logo",{moved,restored,inkBefore,inkAfter,horizontalDelta:delta})
    const restarted=await playAndCapture("play-logo-restarted",reset.revision)
    assert.notEqual(game.id,pausedGuest)
    await button("Stop").click()
    assert.equal((await contents()).length,1)
    record("restart",{...restarted,gameViewsAfterStop:0})
    const optionId="MENUPAGE_START_MENU/entry/1"
    const selectOption=()=>page.locator('[data-instance-id="'+optionId+'"]').click()
    const optionDesign=(y,scale)=>page.locator('canvas[data-options-y="'+y+'"][data-options-scale="'+scale+'"]')
    const editField=async (label,value)=>{
      const before=await store()
      const input=page.getByLabel(label,{exact:true})
      await input.fill(String(value))
      await input.press("Tab")
      await savedRevision(before.revision+1)
    }
    const browseBefore=await store()
    const startsBeforeBrowse=await gameSessions()
    const found=await findMenuEntry(page)
    assert.deepEqual(await store(),browseBefore)
    assert.deepEqual(await gameSessions(),startsBeforeBrowse)
    assert.equal((await contents()).length,1)
    record("element-search",{...found,revision:browseBefore.revision,gameViews:0})
    if ((await store()).overrides[optionId]) await button("Reset to Original").click()
    const originalCanvas=optionDesign(199,0.6)
    await originalCanvas.waitFor()
    assert.equal(Number(await originalCanvas.getAttribute("data-glyphs")),7)
    const stockRowBytes=Buffer.from(await originalCanvas.evaluate(c=>c.toDataURL("image/png").split(",")[1]),"base64")
    await fs.writeFile(path.join(run,"design-options-restored.png"),stockRowBytes)
    const draftBaseline=await store(),draftJournal=await readRecord(),draftStarts=await gameSessions()
    const yField=page.getByLabel("Y",{exact:true})
    const documentTabs=page.getByRole("tablist",{name:"Open documents"})
    await yField.fill("-")
    await documentTabs.getByRole("tab",{name:"Save Game / Choose Slot",exact:true}).click()
    await documentTabs.getByRole("tab",{name:"Main Menu",exact:true}).click()
    assert.equal(await yField.inputValue(),"-")
    await documentTabs.getByRole("button",{name:"Close Main Menu"}).click()
    assert.equal(await documentTabs.getByRole("tab",{name:"Main Menu",exact:true}).count(),0)
    await selectOption()
    assert.equal(await yField.inputValue(),"-")
    assert.equal(await page.getByLabel("X",{exact:true}).inputValue(),"320")
    await sourceRow(logoId).click()
    assert.equal(await yField.inputValue(),"8")
    await selectOption()
    assert.equal(await yField.inputValue(),"-")
    await changeFolder(folder)
    await selectOption()
    assert.equal(await yField.inputValue(),"199")
    await changeFolder(qa)
    assert.equal(await yField.inputValue(),"-")
    assert.equal(await readRecord(),draftJournal)
    assert.deepEqual(await fs.readFile(originalRecord),originalJournal)
    assert.deepEqual(await gameSessions(),draftStarts)
    const closes=await closeDocuments(page,readRecord)
    assert.deepEqual(await gameSessions(),draftStarts)
    await optionDesign(241,0.6).waitFor()
    const corrected=await savedRevision(draftBaseline.revision+1)
    assert.equal(corrected.revision,draftBaseline.revision+1)
    assert.equal(corrected.cursor,draftBaseline.cursor+1)
    assert.deepEqual(corrected.overrides,{...draftBaseline.overrides,[optionId]:{"layout.y":241}})
    await button("Undo").click()
    await originalCanvas.waitFor()
    const undone=await store()
    assert.equal(undone.revision,corrected.revision+1)
    assert.deepEqual(undone.overrides,draftBaseline.overrides)
    await changeFolder(qa)
    await originalCanvas.waitFor()
    assert.equal(await yField.inputValue(),"199")
    assert.deepEqual(await store(),undone)
    const draftPlay=await playAndCapture("play-options-draft-undo",undone.revision)
    assert.equal(draftPlay.rendered.firstMainRevision,undone.revision)
    await button("Stop").click()
    record("numeric-draft",{element:optionId,field:"layout.y",partial:"-",journal:draftJournal,
      corrected:corrected.revision,baseline:draftBaseline.revision,undone:undone.revision,play:draftPlay,
      recoveredAfterClose:true,isolatedByOwner:true,reconnected:true})
    record("safe-document-close",{...closes,unchangedJournal:draftJournal,gameStarts:0,
      validCommit:corrected.revision,restoredRevision:draftPlay.rendered.firstMainRevision})
    const beforeRow=await store()
    await editField("Y",280)
    await optionDesign(280,0.6).waitFor()
    await editField("Horizontal Font Scale",0.96)
    await optionDesign(280,0.96).waitFor()
    await button("Undo").click()
    await optionDesign(280,0.6).waitFor()
    await button("Redo").click()
    await optionDesign(280,0.96).waitFor()
    const rowRevision=await store()
    assert.equal(rowRevision.revision,beforeRow.revision+4)
    assert.deepEqual(rowRevision.overrides,{...beforeRow.overrides,[optionId]:{"layout.y":280,"text.scaleX":0.96}})
    await app.close()
    app=await launch()
    attachLog()
    page=await app.firstWindow()
    await button("Connect").click()
    await page.getByRole("dialog").waitFor({state:"hidden",timeout:90000})
    await selectOption()
    const rowCanvas=optionDesign(280,0.96)
    await rowCanvas.waitFor()
    assert.equal((await contents()).length,1)
    const rowDesignPng=Buffer.from(await rowCanvas.evaluate(c=>c.toDataURL("image/png").split(",")[1]),"base64")
    await fs.writeFile(path.join(run,"design-options-edited.png"),rowDesignPng)
    const editedRow=await playAndCapture("play-options-edited",rowRevision.revision)
    assert.equal(editedRow.rendered.firstMainRevision,rowRevision.revision)
    assert.ok(editedRow.rendered.revisionRaster>0 && editedRow.rendered.revisionRaster<=editedRow.rendered.render)
    const send=async(type,position,buttonName)=>app.evaluate(({webContents},{id,type,position,buttonName})=>{
      const wc=webContents.fromId(id)
      wc.sendInputEvent({type,...position,...(buttonName?{button:buttonName,clickCount:1}:{})})
    },{id:game.id,type,position,buttonName})
    const pointer=async(y,rasterHeight=720)=>{
      const bounds=await inspect("document.querySelector('canvas').getBoundingClientRect().toJSON()")
      const position={x:Math.round(bounds.x+bounds.width*0.35),y:Math.round(bounds.y+bounds.height*y/448)}
      await send("mouseMove",position)
      await until(async()=>{
        const current=await inspect("__studioEngine._ViceDrawnMouseY()")
        return Math.abs(current-y*rasterHeight/448)<5
      },6000,"source cursor at row "+y)
      return position
    }
    const formerLocation=await pointer(210)
    await send("mouseDown",formerLocation,"left")
    await new Promise(resolve=>setTimeout(resolve,85))
    await send("mouseUp",formerLocation,"left")
    const earlier=await state()
    await until(async()=>(await state()).render>earlier.render+3,5000,"processed former row click")
    const former=await state()
    assert.equal(former.screen,29)
    assert.equal(former.optionsActions,editedRow.rendered.optionsActions)
    assert.notEqual(former.focused,1)
    const hit=await pointer(290)
    await until(async()=>(await state()).focused===1,6000,"moved row focus")
    await send("mouseDown",hit,"left")
    await new Promise(resolve=>setTimeout(resolve,85))
    await send("mouseUp",hit,"left")
    const navigated=await until(ready(27),20000,"actual pointer Options action")
    assert.equal(navigated.optionsActions,editedRow.rendered.optionsActions+1)
    await button("Stop").click()
    await button("Reset to Original").click()
    await optionDesign(199,0.6).waitFor()
    const resetRow=await store()
    assert.deepEqual(resetRow.overrides,beforeRow.overrides)
    const warmInputs=async()=>JSON.parse((await promisify(execFile)("python",[path.join(root,"tests/e2e/warm_inputs.py")],
      {cwd:root,windowsHide:true,timeout:120000})).stdout)
    const warmBefore=await warmInputs()
    const restoredRow=await playAndCapture("play-options-restored",resetRow.revision)
    await pointer(210)
    await until(async()=>(await state()).focused===1,6000,"original row focus")
    await button("Stop").click()
    const ink=async(name,y,rasterWidth=1280,rasterHeight=720)=>app.evaluate(({nativeImage},{file,y,rasterWidth,rasterHeight})=>{
      const image=nativeImage.createFromPath(file)
      const {width,height}=image.getSize(), bytes=image.toBitmap()
      const scale=Math.min(width/rasterWidth,height/rasterHeight), marginX=(width-rasterWidth*scale)/2, marginY=(height-rasterHeight*scale)/2
      let left=width,top=height,right=-1,bottom=-1,count=0
      for(let row=Math.max(0,Math.floor(marginY+(y-1)*rasterHeight/448*scale));row<marginY+(y+28)*rasterHeight/448*scale;row++)
        for(let col=Math.floor(marginX+rasterWidth*.33*scale);col<marginX+rasterWidth*.68*scale;col++){
          const i=4*(row*width+col), b=bytes[i],g=bytes[i+1],r=bytes[i+2]
          if(r>195 && b>155 && r-g>45 && b-g>28){
            left=Math.min(left,col);right=Math.max(right,col);top=Math.min(top,row);bottom=Math.max(bottom,row);count++
          }
        }
      return {count,left:(left-marginX)/scale,top:(top-marginY)/scale,width:(right-left+1)/scale,height:(bottom-top+1)/scale}
    },{file:path.join(run,name+".png"),y,rasterWidth,rasterHeight})
    const inkBoxes={}
    for(const [name,y] of [["design-options-edited",280],["play-options-edited",280],
                           ["design-options-restored",199],["play-options-restored",199]]) {
      inkBoxes[name]=await ink(name,y)
      assert.ok(inkBoxes[name].count>50,JSON.stringify({name,box:inkBoxes[name]}))
    }
    for(const state of ["edited","restored"]){
      const design=inkBoxes["design-options-"+state], play=inkBoxes["play-options-"+state]
      for(const field of ["left","top","width","height"]) assert.ok(Math.abs(design[field]-play[field])<5,
        JSON.stringify({state,field,design,play}))
    }
    assert.ok(inkBoxes["play-options-edited"].width>1.5*inkBoxes["play-options-restored"].width)
    record("options-row",{edited:editedRow,restored:restoredRow,designCapture:fingerprint(rowDesignPng),
      stockDesignCapture:fingerprint(stockRowBytes),inkBoxes,
      formerFocus:former.focused,pointerActionCount:navigated.optionsActions,restoredFocus:1,
      original:beforeRow.revision,undoRedo:true,reopened:true})
    assert.equal((await contents()).filter(view=>view.game).length,0)
    const repeatedRow=await playAndCapture("play-options-repeat",resetRow.revision)
    await pointer(210)
    await until(async()=>(await state()).focused===1,6000,"repeated original row focus")
    await button("Stop").click()
    assert.equal((await contents()).filter(view=>view.game).length,0)
    const dragStart=await store()
    const cleanDesign=optionDesign(199,0.6)
    await cleanDesign.waitFor()
    const box=await cleanDesign.boundingBox()
    const startX=box.x+box.width/2,startY=box.y+box.height*210/448
    const beginDrag=async()=>{
      await page.mouse.move(startX,startY)
      await page.mouse.down()
      await page.mouse.move(startX,startY+box.height*85/448,{steps:6})
      await until(async()=>Number(await page.locator("canvas.design-surface").getAttribute("data-options-y"))>270,
        5000,"live canvas drag")
      assert.equal((await store()).revision,dragStart.revision)
    }
    await beginDrag()
    await page.keyboard.press("Escape")
    await page.mouse.up()
    await cleanDesign.waitFor()
    assert.equal((await store()).revision,dragStart.revision)
    await beginDrag()
    await page.mouse.up()
    const afterDrag=await until(async()=>{const s=await store();return s.revision===dragStart.revision+1&&s},5000,"one drag transaction")
    const newY=afterDrag.overrides[optionId]["layout.y"]
    assert.deepEqual(afterDrag.overrides[optionId],{"layout.y":newY})
    const appliedDrag=await playAndCapture("play-options-dragged",afterDrag.revision)
    assert.equal(appliedDrag.rendered.firstMainRevision,afterDrag.revision)
    await pointer(210)
    await until(async()=>(await state()).focused!==1,6000,"old row no longer focused after drag")
    const drop=await pointer(newY+10)
    await until(async()=>(await state()).focused===1,6000,"dragged row focus")
    await send("mouseDown",drop,"left")
    await new Promise(resolve=>setTimeout(resolve,85))
    await send("mouseUp",drop,"left")
    const arrived=await until(ready(27),20000,"dragged Options action")
    assert.equal(arrived.optionsActions,1)
    await button("Stop").click()
    assert.equal((await contents()).filter(view=>view.game).length,0)
    const warmAfter=await warmInputs()
    assert.deepEqual(warmAfter,warmBefore)
    const boundsBefore=await ink("play-options-repeat",199)
    const boundsAfter=await ink("play-options-dragged",newY)
    assert.ok(boundsBefore.count>50 && boundsAfter.count>50)
    assert.ok(Math.abs(boundsBefore.top-inkBoxes["play-options-restored"].top)<3)
    assert.ok(Math.abs(boundsAfter.top-boundsBefore.top-(newY-199)*720/448)<4)
    await button("Undo").click()
    await cleanDesign.waitFor()
    assert.deepEqual((await store()).overrides,dragStart.overrides)
    const sessions=(await fs.readFile(path.join(run,"studio.log"),"utf8")).split("\n").flatMap(line=>{
      if(!line.includes("Embedded game view attached")) return []
      try{const x=JSON.parse(line);return [{id:x.sessionId,copied:x.copied,reused:x.reused,
        base:x.baseIdentity,revision:x.revision}]}catch{return []}
    })
    assert.ok(sessions.length>=5)
    assert.equal(new Set(sessions.map(s=>s.id)).size,sessions.length)
    assert.ok(sessions.slice(1).every(s=>s.copied===0 && s.reused>0))
    record("drag-transaction",{fromY:199,toY:newY,startRevision:dragStart.revision,endRevision:afterDrag.revision,
      cancelledWithoutWrite:true,appliedDrag,pointerActionCount:arrived.optionsActions,sessions})
    const warmRuns=sessions.slice(-3)
    assert.deepEqual(warmRuns.map(s=>s.revision),[resetRow.revision,resetRow.revision,afterDrag.revision])
    assert.ok(warmRuns.every(s=>s.base===warmBefore.retail && s.reused===warmBefore.bytes && s.copied===0))
    record("clean-01",{sessions:warmRuns,before:warmBefore,after:warmAfter,boundsBefore,boundsAfter,
      repeatedCapture:repeatedRow.capture,dragCapture:appliedDrag.capture,pointerActions:arrived.optionsActions})
    await page.locator('[data-instance-id="'+logoId+'"]').click()
    const beforeDisconnectEdit=await store()
    await editField("X",77)
    const savedPixels=fingerprint(await waitDesign(77))
    const currentDesign=page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
    const generation=Number(await currentDesign.getAttribute("data-resource-generation"))
    const savedRecord=await store()
    assert.equal(savedRecord.revision,beforeDisconnectEdit.revision+1)
    const beforeDisconnect=await playAndCapture("play-before-disconnect",savedRecord.revision)
    const oldUrl=await inspect("location.href")
    await button("Return to Design").click()
    await currentDesign.waitFor()
    const sessionBefore=(await connections()).at(-1)
    await button("File").click()
    await page.getByRole("menuitem",{name:"Disconnect Game"}).click()
    await page.getByText("No Game Connected",{exact:true}).waitFor()
    assert.equal((await contents()).length,1)
    assert.equal(await currentDesign.count(),0)
    assert.equal(await page.locator("[data-instance-id]").count(),0)
    assert.equal(await page.locator(".documents .document-tab").count(),0)
    assert.equal(await page.getByRole("region",{name:"Selected properties"}).count(),0)
    assert.ok(await button("Play Game").isDisabled())
    assert.ok(await button("Undo").isDisabled())
    await assert.rejects(page.evaluate(()=>window.studio.design()),/Connect an installation/)
    await assert.rejects(page.evaluate(()=>window.studio.play({x:0,y:0,width:100,height:100})),/Connect a compatible/)
    await assert.rejects(page.evaluate(({identity,revision})=>window.studio.edit({command:"undo",identity,revision}),
      {identity:sessionBefore,revision:savedRecord.revision}),/Return to Design/)
    await assert.rejects(fetch(oldUrl,{signal:AbortSignal.timeout(3000)}),e=>e.cause?.code==="ECONNREFUSED")
    assert.deepEqual(await store(),savedRecord)
    await open()
    await page.getByLabel("Installation Folder",{exact:true}).fill(qa)
    await button("Connect").click()
    await page.getByRole("dialog").waitFor({state:"hidden",timeout:90000})
    assert.equal(fingerprint(await waitDesign(77)),savedPixels)
    const reloadedGeneration=Number(await currentDesign.getAttribute("data-resource-generation"))
    assert.ok(reloadedGeneration>generation)
    const sessionAfter=(await connections()).at(-1)
    assert.notEqual(sessionAfter,sessionBefore)
    assert.deepEqual(await store(),savedRecord)
    assert.equal((await contents()).length,1)
    await button("Undo").click()
    await waitDesign(27)
    assert.deepEqual((await store()).overrides,beforeDisconnectEdit.overrides)
    record("disconnect",{before:sessionBefore,after:sessionAfter,savedRevision:savedRecord.revision,
      oldGuestReleased:true,hostClosed:true,readEditPlayRejected:true,generation,reloadedGeneration,
      restoredPixels:savedPixels,beforeDisconnect})
    const beforeSize=await store(), startsBeforeSize=await gameSessions()
    await choosePreview(800,600)
    await button("Zoom").click()
    await page.getByRole("menuitem",{name:"50%",exact:true}).click()
    const standardSurface=page.locator('canvas.design-surface[width="800"][height="600"][data-zoom="0.5"]')
    const standardBounds=await standardSurface.boundingBox()
    assert.ok(Math.abs(standardBounds.width-400)<1 && Math.abs(standardBounds.height-300)<1)
    const grab={x:Math.round(standardBounds.x+standardBounds.width*.55),y:Math.round(standardBounds.y+standardBounds.height*210/448)}
    await page.mouse.move(grab.x,grab.y)
    await page.mouse.down()
    await page.mouse.move(grab.x+20,grab.y+45,{steps:6})
    assert.deepEqual(await store(),beforeSize)
    await page.mouse.up()
    const geometryEdit=await until(async()=>{const s=await store();return s.revision===beforeSize.revision+1 && s},5000,"4:3 drag commit")
    const location=geometryEdit.overrides[optionId]
    assert.ok(Math.abs(location["layout.x"]-352)<1 && Math.abs(location["layout.y"]-266.2)<1,JSON.stringify(location))
    assert.equal(await sourceRow(optionId).getAttribute("aria-selected"),"true")
    await changeFolder(qa)
    await standardSurface.waitFor()
    assert.equal(Number((await page.getByLabel("Y",{exact:true}).inputValue()).replace(",",".")),location["layout.y"])
    assert.deepEqual(await store(),geometryEdit)
    assert.deepEqual(await gameSessions(),startsBeforeSize)
    const samples=[]
    let sizedGuest
    for(const [width,height] of [[800,600],[1280,720]]){
      const key=width+"x"+height
      if(width===1280) await choosePreview(width,height)
      const drawn=page.locator('canvas[data-raster="'+key+'"][data-options-y="'+location["layout.y"]+'"]')
      const designBytes=Buffer.from(await drawn.evaluate(c=>c.toDataURL("image/png").split(",")[1]),"base64")
      await fs.writeFile(path.join(run,"design-viewport-"+key+".png"),designBytes)
      await button("Play Game").click()
      game=await attached()
      if(sizedGuest) assert.equal(game.id,sizedGuest)
      sizedGuest=game.id
      const sized=await until(async()=>{
        const s=await ready(29)()
        return s && s.width===width && s.height===height && s.revision===geometryEdit.revision && s
      },180000,"real "+key+" revised camera raster")
      const guestBounds=await inspect("document.querySelector('canvas').getBoundingClientRect().toJSON()")
      assert.ok(Math.abs(guestBounds.width/guestBounds.height-width/height)<.005)
      const emptyBand=await pointer(210,height)
      await send("mouseDown",emptyBand,"left")
      await new Promise(resolve=>setTimeout(resolve,85))
      await send("mouseUp",emptyBand,"left")
      const releaseFrame=(await state()).render
      await until(async()=>(await state()).render>releaseFrame+3,5000,"processed former-band click at "+key)
      const noAction=await state()
      assert.equal(noAction.screen,29)
      assert.equal(noAction.optionsActions,sized.optionsActions)
      await pointer(182,height)
      await until(async()=>(await state()).focused===0,5000,"matching unselected Options appearance at "+key)
      const capture=await frame("play-viewport-"+key)
      const d=await ink("design-viewport-"+key,location["layout.y"],width,height)
      const p=await ink("play-viewport-"+key,location["layout.y"],width,height)
      assert.ok(d.count>50 && p.count>50,JSON.stringify({d,p,key}))
      for(const field of ["left","top","width","height"]) assert.ok(Math.abs(d[field]-p[field])<5,JSON.stringify({field,d,p,key}))
      const hitPoint=await pointer(location["layout.y"]+10,height)
      await until(async()=>(await state()).focused===1,5000,"moved row under pointer at "+key)
      samples.push({width,height,guestBounds,raster:sized,design:fingerprint(designBytes),capture,designInk:d,playInk:p})
      if(width===800) await button("Return to Design").click()
      else{
        await send("mouseDown",hitPoint,"left")
        await new Promise(resolve=>setTimeout(resolve,85))
        await send("mouseUp",hitPoint,"left")
        const arrival=await until(ready(27),15000,"Options action after resizing the same guest")
        assert.equal(arrival.optionsActions,sized.optionsActions+1)
        await button("Stop").click()
      }
    }
    assert.equal((await gameSessions()).length,startsBeforeSize.length+1)
    assert.deepEqual(await store(),geometryEdit)
    await button("Undo").click()
    await cleanDesign.waitFor()
    const sizeUndo=await store()
    assert.equal(sizeUndo.revision,geometryEdit.revision+1)
    assert.deepEqual(sizeUndo.overrides,beforeSize.overrides)
    await button("Fit").click()
    record("preview-sizes",{initial:[main.width,main.height],samples,location,guest:sizedGuest,guestStarts:1,
      baseRevision:beforeSize.revision,editedRevision:geometryEdit.revision,undoRevision:sizeUndo.revision,optionsActions:1})
    const canvas=()=>page.locator("canvas.design-surface")
    await sourceRow("MENUPAGE_START_MENU").click()
    await canvas().press("Shift+ArrowUp")
    assert.deepEqual(await store(),sizeUndo)
    await sourceRow(logoId).click()
    await editField("X",16384)
    await waitDesign(16384)
    const atLimit=await store()
    await canvas().press("ArrowRight")
    await canvas().press("Shift+ArrowLeft")
    await waitDesign(16374)
    const insideLimit=await until(async()=>{const s=await store();return s.overrides[logoId]?.["layout.x"]===16374&&s},5000,"bounded logo nudge")
    assert.equal(insideLimit.revision,atLimit.revision+1)
    assert.deepEqual(insideLimit.overrides[logoId],{"layout.x":16374})
    await button("Undo").click()
    await waitDesign(16384)
    await button("Undo").click()
    await waitDesign(27)
    const beforeField=await store()
    assert.deepEqual(beforeField.overrides,sizeUndo.overrides)
    await selectOption()
    await sourceRow(optionId).press("ArrowDown")
    assert.deepEqual(await store(),beforeField)
    // The number field owns its own arrow. This is a set on X, independently
    // undoable, even though the same instance is selected on the canvas.
    await page.getByLabel("X",{exact:true}).press("ArrowUp")
    const stepped=await until(async()=>{const s=await store();return s.revision===beforeField.revision+1&&s},5000,"number field step")
    assert.equal(stepped.history[stepped.cursor-1].command,"set")
    assert.deepEqual(stepped.overrides[optionId],{"layout.x":321})
    await button("Undo").click()
    await page.locator('canvas[data-options-x="320"]').waitFor()
    const nudgeBase=await store()
    const previews=async(x,y)=>page.locator('canvas[data-options-x="'+x+'"][data-options-y="'+y+'"]').waitFor()
    await canvas().focus()
    await page.keyboard.down("ArrowLeft")
    await previews(319,199)
    await page.keyboard.press("Escape")
    await page.keyboard.up("ArrowLeft")
    await previews(320,199)
    await page.keyboard.down("ArrowUp")
    await previews(320,198)
    await page.getByLabel("Search Properties",{exact:true}).focus()
    await page.keyboard.up("ArrowUp")
    await previews(320,199)
    assert.deepEqual(await store(),nudgeBase)
    await canvas().focus()
    for(let i=0;i<3;i++) await page.keyboard.down("ArrowRight")
    await previews(323,199)
    assert.deepEqual(await store(),nudgeBase)
    await page.keyboard.up("ArrowRight")
    await page.keyboard.press("ArrowRight")
    await page.keyboard.press("ArrowRight")
    const fine=await until(async()=>{const s=await store();return s.revision===nudgeBase.revision+3&&s},5000,"three fine key releases")
    assert.deepEqual(fine.history.slice(fine.cursor-3,fine.cursor).map(e=>e.after["layout.x"]),[323,324,325])
    await page.keyboard.down("Shift")
    for(let i=0;i<6;i++) await page.keyboard.down("ArrowDown")
    await previews(325,259)
    assert.deepEqual(await store(),fine)
    await page.keyboard.up("ArrowDown")
    await page.keyboard.up("Shift")
    const coarse=await until(async()=>{const s=await store();return s.revision===fine.revision+1&&s},5000,"one coarse burst")
    assert.deepEqual(coarse.overrides,{...nudgeBase.overrides,[optionId]:{"layout.x":325,"layout.y":259}})
    await button("Undo").click()
    await previews(325,199)
    await button("Redo").click()
    await previews(325,259)
    const savedNudge=await store()
    assert.equal(savedNudge.revision,coarse.revision+2)
    await app.close()
    app=await launch()
    attachLog()
    page=await app.firstWindow()
    await button("Connect").click()
    await page.getByRole("dialog").waitFor({state:"hidden",timeout:90000})
    await previews(325,259)
    assert.equal(await sourceRow(optionId).getAttribute("aria-selected"),"true")
    assert.deepEqual(await store(),savedNudge)
    const nudgePlay=await playAndCapture("play-keyboard-move",savedNudge.revision)
    assert.equal(nudgePlay.rendered.firstMainRevision,savedNudge.revision)
    await pointer(182)
    await until(async()=>(await state()).focused===0,5000,"stock Start Game band")
    await pointer(210)
    assert.equal((await state()).focused,0)
    const nudgeHit=await pointer(269)
    await until(async()=>(await state()).focused===1,5000,"keyboard-moved Options band")
    await send("mouseDown",nudgeHit,"left")
    await new Promise(resolve=>setTimeout(resolve,85))
    await send("mouseUp",nudgeHit,"left")
    const nudgeAction=await until(ready(27),15000,"keyboard-moved Options action")
    assert.equal(nudgeAction.optionsActions,nudgePlay.rendered.optionsActions+1)
    assert.deepEqual(await store(),savedNudge)
    await button("Stop").click()
    for(const [x,y] of [[325,199],[324,199],[323,199],[320,199]]){
      await button("Undo").click()
      await previews(x,y)
    }
    const restoredNudge=await store()
    assert.deepEqual(restoredNudge.overrides,nudgeBase.overrides)
    assert.equal(restoredNudge.cursor,nudgeBase.cursor)
    record("keyboard-move",{baseline:nudgeBase.revision,fine:fine.revision,coarse:coarse.revision,saved:savedNudge.revision,
      restored:restoredNudge.revision,cancelled:true,fieldStep:stepped.revision,geometry:savedNudge.overrides[optionId],
      play:nudgePlay,optionsActions:nudgeAction.optionsActions})
    const entry=page.getByLabel("Y",{exact:true}), beforeTyping=await readRecord()
    await entry.fill("17001")
    await entry.press("Tab")
    assert.equal(await entry.inputValue(),"17001")
    const errorId=await entry.getAttribute("aria-describedby")
    assert.ok(errorId)
    assert.match(await page.evaluate(id=>document.getElementById(id)?.textContent,errorId),/from -16384 to 16384/)
    assert.equal(await entry.getAttribute("aria-invalid"),"true")
    await sourceRow("MENUPAGE_STATS").click()
    await selectOption()
    await previews(320,199)
    assert.equal(await entry.inputValue(),"17001")
    await entry.press("Enter")
    assert.equal(await readRecord(),beforeTyping)
    await entry.press("Escape")
    await entry.and(page.locator(":focus")).waitFor()
    assert.equal(await entry.inputValue(),"199")
    assert.equal(await entry.getAttribute("aria-describedby"),null)
    await entry.fill("235.75")
    await previews(320,235.75)
    assert.equal(await readRecord(),beforeTyping)
    await entry.press("Escape")
    await previews(320,199)
    assert.equal(await readRecord(),beforeTyping)
    await entry.fill("241.75")
    await previews(320,241.75)
    assert.equal(await readRecord(),beforeTyping)
    await entry.press("Enter")
    await entry.press("Tab")
    const typed=await until(async()=>{const s=await store();return s.overrides[optionId]?.["layout.y"]===241.75&&s},5000,"one Enter commit")
    assert.equal(typed.revision,restoredNudge.revision+1)
    assert.equal(typed.cursor,restoredNudge.cursor+1)
    await button("Undo").click()
    await previews(320,199)
    await button("Redo").click()
    await previews(320,241.75)
    const published=await store()
    assert.equal(published.revision,typed.revision+2)
    await changeFolder(qa)
    await previews(320,241.75)
    assert.deepEqual(await store(),published)
    const typedPlay=await playAndCapture("play-typed-position",published.revision)
    assert.equal(typedPlay.rendered.firstMainRevision,published.revision)
    await button("Stop").click()
    await button("Undo").click()
    await previews(320,199)
    assert.deepEqual((await store()).overrides,restoredNudge.overrides)
    record("number-entry",{invalid:"17001",initial:restoredNudge.revision,uncommittedJournal:beforeTyping,
      preview:235.75,escaped:true,committed:typed.revision,value:241.75,published:published.revision,play:typedPlay})
    const mainId="MENUPAGE_START_MENU"
    const assignedId=compiled.screens.find(screen=>screen.id===mainId).entries.find(e=>e.id===optionId).target
    assert.equal(assignedId,"MENUPAGE_OPTIONS")
    const documentTab=id=>page.locator('.documents [role="tab"][data-screen-id="'+id+'"]')
    const openScreenIds=()=>page.locator('.documents [role="tab"]').evaluateAll(nodes=>nodes.map(n=>n.dataset.screenId))
    const boundPoint=async()=>{
      const box=await canvas().boundingBox()
      const y=Number(await canvas().getAttribute("data-options-y"))
      return [box.x+box.width*.55,box.y+box.height*(y+12)/448]
    }
    async function atTarget(expected){
      await documentTab(assignedId).and(page.locator('[aria-selected="true"]')).waitFor()
      assert.deepEqual(await openScreenIds(),expected)
      assert.equal(await documentTab(assignedId).count(),1)
    }
    const navBase=await store(), navRuns=[]
    for(const mode of ["stopped","paused"]){
      let parked,resumed,guestId,actualTarget,reconnected=false
      if(mode==="paused"){
        await button("Play Game").click()
        game=await attached()
        await until(ready(29),180000,"Main Menu before Design navigation")
        guestId=game.id
        await button("Return to Design").click()
        await canvas().waitFor()
        parked=await state()
        assert.equal(parked.revision,(await store()).revision)
      }
      const starts=await gameSessions(), before=await store(), journal=await readRecord()
      if(await documentTab(assignedId).count()) await button("Close Options").click()
      const initialTabs=await openScreenIds(), withTarget=[...initialTabs,assignedId]
      await sourceRow(logoId).click()
      if(mode==="stopped"){
        await entry.fill("17001")
        await sourceRow(optionId).dblclick()
        await entry.and(page.locator(":focus")).waitFor()
        assert.equal(await sourceRow(logoId).getAttribute("aria-selected"),"true")
        assert.equal(await entry.inputValue(),"17001")
        assert.deepEqual(await openScreenIds(),initialTabs)
        await entry.press("Escape")
      }
      await page.mouse.click(...await boundPoint())
      assert.equal(await sourceRow(optionId).getAttribute("aria-selected"),"true")
      assert.equal(await documentTab(mainId).getAttribute("aria-selected"),"true")
      assert.deepEqual(await openScreenIds(),initialTabs)
      await entry.fill("-")
      if(mode==="stopped") await sourceRow(optionId).dblclick()
      else await page.mouse.dblclick(...await boundPoint())
      await page.getByRole("alert").filter({hasText:"before opening Options"}).waitFor()
      assert.equal(await entry.inputValue(),"-")
      assert.equal(await entry.getAttribute("aria-invalid"),"true")
      assert.deepEqual(await openScreenIds(),initialTabs)
      assert.equal(await readRecord(),journal)
      await entry.press("Escape")
      const editedY=mode==="stopped"?229:242
      await entry.fill(String(editedY))
      await previews(320,editedY)
      if(mode==="stopped") await sourceRow(optionId).dblclick()
      else await page.mouse.dblclick(...await boundPoint())
      await atTarget(withTarget)
      const after=await store(), committedJournal=await readRecord()
      assert.equal(after.revision,before.revision+1)
      assert.equal(after.cursor,before.cursor+1)
      assert.equal(after.history[after.cursor-1].command,"set")
      assert.deepEqual(after.overrides,{...before.overrides,[optionId]:{"layout.y":editedY}})
      await documentTab(mainId).click()
      await previews(320,editedY)
      const [hitX,hitY]=await boundPoint(),bounds=await canvas().boundingBox()
      await page.mouse.dblclick(hitX,bounds.y+bounds.height*210/448)
      assert.equal(await documentTab(mainId).getAttribute("aria-selected"),"true")
      // A threshold-crossing second press that returns exactly to its origin
      // must consume the trailing activation even though the drag is a no-op.
      await page.mouse.click(hitX,hitY)
      await page.mouse.down({clickCount:2})
      await page.mouse.move(hitX+16,hitY,{steps:3})
      await page.mouse.move(hitX,hitY,{steps:3})
      await page.mouse.up({clickCount:2})
      assert.equal(await documentTab(mainId).getAttribute("aria-selected"),"true")
      assert.equal(await readRecord(),committedJournal)
      await page.mouse.dblclick(...await boundPoint())
      await atTarget(withTarget)
      await documentTab(mainId).click()
      await sourceRow(optionId).press("Shift+F10")
      await page.keyboard.press("ArrowDown")
      await page.getByRole("menuitem",{name:"Open Assigned Screen"}).and(page.locator(":focus")).waitFor()
      await page.keyboard.press("Enter")
      await atTarget(withTarget)
      assert.equal(await readRecord(),committedJournal)
      assert.deepEqual(await gameSessions(),starts)
      if(parked){
        assert.deepEqual(await state(),parked)
        assert.equal((await attached()).id,guestId)
        await button("Play Game").click()
        resumed=await until(async()=>{const s=await ready(29)();return s?.revision===after.revision && s.logic>parked.logic && s},20000,"explicit resume at edited revision")
        assert.equal((await attached()).id,guestId)
        assert.equal(resumed.optionsActions,parked.optionsActions)
        assert.deepEqual(await gameSessions(),starts)
        const movedHit=await pointer(editedY+12,resumed.height)
        await until(async()=>(await state()).focused===1,5000,"authored Options row focused in Play")
        await send("mouseDown",movedHit,"left")
        await new Promise(resolve=>setTimeout(resolve,85))
        await send("mouseUp",movedHit,"left")
        actualTarget=await until(ready(compiled.screens.find(s=>s.id===assignedId).screenNumber),15000,"assigned destination in Play")
        assert.equal(actualTarget.optionsActions,resumed.optionsActions+1)
        assert.equal(await readRecord(),committedJournal)
        await button("Stop").click()
      }else {
        await changeFolder(qa)
        await atTarget(withTarget)
        assert.equal(await readRecord(),committedJournal)
        assert.deepEqual(await gameSessions(),starts)
        assert.equal((await contents()).length,1)
        reconnected=true
      }
      navRuns.push({mode,initial:before.revision,committed:after.revision,target:assignedId,tabCount:withTarget.length,
        invalidRecovered:true,startsDuringNavigation:0,parked,resumed,guestId,actualTarget,reconnected})
      await documentTab(mainId).click()
      await previews(320,editedY)
      assert.equal(await sourceRow(optionId).getAttribute("aria-selected"),"true")
      assert.equal(await entry.inputValue(),String(editedY))
      await button("Undo").click()
      await previews(320,199)
      assert.deepEqual((await store()).overrides,navBase.overrides)
    }
    record("bound-design-navigation",{owner:mainId,instance:optionId,cases:navRuns,restored:(await store()).revision})
    const ownerJournal=await readRecord(),beforeOwners=await gameSessions()
    const inspected=await inspectMainMenuOwners(page)
    assert.equal(await readRecord(),ownerJournal)
    assert.deepEqual(await gameSessions(),beforeOwners)
    record("main-menu-owners",{owners:inspected,journal:ownerJournal,gameStarts:0})
    const sharedRows=await exerciseMainRows({page,store,until,state,ready,point:pointer,send,frame,run,play:async()=>{
      await button("Play Game").click()
      game=await attached()
    }})
    record("main-menu-row-metrics",{rows:sharedRows})
    record("main-menu-editor-names",await exerciseMainNames({page,owners:inspected,store,until,ready,point:pointer,send,
      reconnect:()=>changeFolder(qa),play:async()=>{await button("Play Game").click();game=await attached()}}))
    record("main-menu-editor-locks",await exerciseMainLocks({page,owners:inspected,store,until,reconnect:()=>changeFolder(qa)}))
    evidence.engine = JSON.parse(await fs.readFile(path.join(root,"docs/local-state/engine-build.json")))
  }
  evidence.outcome = "Passed"
} catch(error) {
  evidence.failure = String(error).split("Browser logs:")[0].slice(0,3000)
  process.exitCode = 1
  console.error(error)
} finally {
  const cleanup = []
  try {
    await app?.close()
  } catch(error) {
    cleanup.push(String(error))
  }
  for (const result of await Promise.allSettled(leases.map(close=>close()))) {
    if (result.status === "rejected") cleanup.push(String(result.reason))
  }
  if (cleanup.length) {
    evidence.outcome="Failed"
    evidence.cleanupError=cleanup.join("\n")
    process.exitCode=1
    console.error(evidence.cleanupError)
  }
  await log.close()
  await fs.writeFile(output,JSON.stringify(evidence,null,2))
}
