const { app, BrowserWindow, WebContentsView, ipcMain, dialog, nativeTheme, Menu, crashReporter, screen } = require("electron")
const path = require("node:path")
const fs = require("node:fs/promises")
const { pathToFileURL } = require("node:url")
const { randomUUID, createHash } = require("node:crypto")
const { spawn } = require("node:child_process")
const { createInterface } = require("node:readline")
const { formatStudioNumber } = require("../../core/number-format.ts")
const { openHost } = require("../runtime-host/server.cjs")
const propertyCatalogue = require("../../../resources/catalogue/main-menu-fields.json")
const mainMenuParts = require("../../../resources/catalogue/main-menu-parts.json")
const menuAppearance = require("../../../resources/catalogue/main-menu-appearance.json")
const previewSizes = require("../../../resources/catalogue/preview-sizes.json")
const log = require("pino")({ name: "vice-city-studio" })

const workspace = path.resolve(__dirname, "../../..")
const shellFile = path.join(workspace, "out/studio-build/renderer/index.html")
const locked = { nodeIntegration: false, contextIsolation: true, sandbox: true }
crashReporter.start({uploadToServer:false})
let win, connection, guest, host, connecting, starting = false
let editing = false
let dialogLease
let generation = 0
let prefs = { theme: "system", width: 1380, height: 860, recent: "", layouts:{}, documentViews:{}, workspaces:{} }
const paneIds={across:["browser","documents","inspector"],down:["work","dock"]}
function validLayout(group,value) {
  const ids=paneIds[group]
  return Array.isArray(ids) && value && Object.keys(value).length===ids.length &&
    ids.every(id=>Number.isFinite(value[id])&&value[id]>=0&&value[id]<=100) &&
    Math.abs(ids.reduce((sum,id)=>sum+value[id],0)-100)<0.05
}
let preferencesWrite = Promise.resolve()
const prefsPath = () => path.join(app.getPath("userData"), "studio-preferences.json")
function persist() {
  const value = JSON.stringify(prefs)
  preferencesWrite = preferencesWrite.then(async () => {
    const tmp = prefsPath() + ".new"
    await fs.writeFile(tmp, value)
    await fs.rename(tmp, prefsPath())
  }).catch(err => log.error({ err }, "Could not save window preferences"))
}

function python(script, args, input, signal, onCheck) {
  return new Promise((resolve, reject) => {
    const proc = spawn("python", [path.join(workspace, script), ...args], {
      cwd: workspace, windowsHide: true, signal, env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    })
    let output = "", error = ""
    proc.stdout.setEncoding("utf8").on("data", data => { output += data })
    proc.stderr.setEncoding("utf8")
    if (onCheck) {
      createInterface({input:proc.stderr}).on("line", line => {
        const check = /^studio-check:(folder|executable)$/.exec(line)?.[1]
        if (check) onCheck(check)
        else error += line + "\n"
      })
    } else proc.stderr.on("data", data => { error += data })
    proc.once("error", reject)
    proc.once("close", code => {
      const failure = error.trim() || "Game file validation failed"
      let result
      try { result = JSON.parse(output) }
      catch (parseError) { return reject(code === 0 ? parseError : new Error(failure)) }
      if (code !== 0) {
        const parts = result?.numericDiagnostic
        const hasNumbers = Array.isArray(parts) && parts.every(part => typeof part === "string" || Number.isFinite(part))
        const message = hasNumbers ? parts.map(part => typeof part === "number" ? formatStudioNumber(part) : part).join("") : failure
        return reject(new Error(message))
      }
      resolve(result)
    })
    proc.stdin.on("error", reject)
    proc.stdin.end(input ? JSON.stringify(input) : undefined)
  })
}

function restrict(wc) {
  wc.setWindowOpenHandler(() => ({ action: "deny" }))
  wc.on("will-navigate", event => event.preventDefault())
  wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  wc.session.setPermissionCheckHandler(() => false)
}

function stop() {
  generation++
  dialogLease=undefined
  if (guest) {
    win.contentView.removeChildView(guest)
    if (!guest.webContents.isDestroyed()) guest.webContents.close()
    guest = undefined
  }
  host?.close()
  host = undefined
}

function bounds(b) {
  if (!guest || !b || !["x", "y", "width", "height"].every(k => Number.isFinite(b[k]))) return
  const [w, h] = win.getContentSize()
  const x = Math.max(0, Math.min(Math.round(b.x), w))
  const y = Math.max(32, Math.min(Math.round(b.y), h))
  guest.setBounds({ x, y, width: Math.max(0, Math.min(w-x, Math.round(b.width))),
    height: Math.max(0, Math.min(h-y, Math.round(b.height))) })
}

function overlay() {
  const dark = nativeTheme.shouldUseDarkColors
  // sRGB of the base-nova neutral --background / --foreground tokens.
  return { color: dark ? "#0a0a0a" : "#ffffff", symbolColor: dark ? "#fafafa" : "#0a0a0a", height: 36 }
}

function appearance() { return {theme:prefs.theme, dark:nativeTheme.shouldUseDarkColors} }
let lastAppearance
function refreshAppearance() {
  if (!win || win.isDestroyed()) return
  const current=appearance()
  if(lastAppearance?.theme===current.theme && lastAppearance.dark===current.dark) return
  lastAppearance=current
  const colors=overlay()
  win.setTitleBarOverlay(colors)
  log.info({appearance:current,overlay:colors},"Applied native caption")
  win.webContents.send("studio:appearance",current)
}

function restoreBounds() {
  if (!Number.isInteger(prefs.x) || !Number.isInteger(prefs.y)) return
  // At fractional Windows DPI, Chromium can round the frame outward during
  // both construction and SetBounds. Correct against the measured frame.
  const target={x:prefs.x,y:prefs.y,width:prefs.width,height:prefs.height}
  const request={...target}
  for(let i=0;i<4;i++){
    win.setBounds(request)
    const actual=win.getNormalBounds()
    if(Object.keys(target).every(key=>actual[key]===target[key])) break
    for(const key of Object.keys(target)) request[key]+=target[key]-actual[key]
  }
}
function expose(command, handler) {
  ipcMain.handle("studio:" + command, (event, ...args) => {
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
        event.senderFrame.url !== pathToFileURL(shellFile).href) throw new Error("Unknown Studio sender")
    return handler(...args)
  })
}
expose("preferences", () => ({ ...prefs, dark: nativeTheme.shouldUseDarkColors }))
expose("layout",(group,value)=>{
  if (!validLayout(group,value)) throw new Error("Invalid pane sizes")
  prefs.layouts[group]=value
  persist()
})
function validCamera(view) {
  return view && (view.zoom===null || Number.isFinite(view.zoom)&&view.zoom>=0.125&&view.zoom<=8) &&
    ["panX","panY"].every(key=>Number.isFinite(view[key])&&Math.abs(view[key])<=100000)
}
expose("camera",(session,id,view)=>{
  if (!connection || session!==connection.session || !connection.manifest.screens.some(screen=>screen.id===id) ||
      !validCamera(view)) throw new Error("Invalid document view")
  const cameras=prefs.documentViews[connection.folderId]??={}
  cameras[id]={zoom:view.zoom,panX:view.panX,panY:view.panY}
  persist()
})
function restoreDocuments(saved, screens) {
  const ids=new Set(screens.map(screen=>screen.id))
  const tabs=Array.isArray(saved?.tabs) ? [...new Set(saved.tabs.filter(id=>ids.has(id)))] : ["MENUPAGE_START_MENU"]
  const active=tabs.includes(saved?.active) ? saved.active : tabs[0] || ""
  const selection={}
  for(const screen of screens){
    const id=saved?.selection?.[screen.id]
    if(id===screen.id || screen.entries.some(entry=>entry.id===id) ||
       (screen.id==="MENUPAGE_START_MENU" && mainMenuParts.some(part=>id===screen.id+"/"+part.path))) selection[screen.id]=id
  }
  const branches=new Set(ids)
  if(ids.has("MENUPAGE_START_MENU")){
    for(const part of mainMenuParts) if(part.parent) branches.add("MENUPAGE_START_MENU/"+part.parent)
  }
  for(const screen of screens){
    const [group,layout]=screen.name.split(" / ")
    if(layout) branches.add("workflow/"+group)
  }
  const elementsExpanded=Array.isArray(saved?.elementsExpanded) ?
    [...new Set(saved.elementsExpanded.filter(id=>branches.has(id)))] : ["MENUPAGE_START_MENU"]
  const numericDrafts={}
  for(const [element,specs] of Object.entries(propertyCatalogue)){
    for(const field of Object.keys(specs)){
      const text=saved?.numericDrafts?.[element]?.[field]
      if(typeof text==="string" && text.length<=128) (numericDrafts[element]??={})[field]=text
    }
  }
  const captions=screens.find(screen=>screen.id==="MENUPAGE_START_MENU")
  if(captions){
    const elements=[captions.id+"/heading",...captions.entries.map(entry=>entry.id)]
    for(const element of elements){
      for(const field of ["text.literal","text.formatted","text.fallback"]){
        const text=saved?.numericDrafts?.[element]?.[field]
        if(typeof text==="string" && text.length<=8192) (numericDrafts[element]??={})[field]=text
      }
      const appearanceFields=[menuAppearance.baseField]
      if(element!==captions.id+"/heading"){
        appearanceFields.push(...menuAppearance.states.map(state=>`state.${state.id}.${menuAppearance.baseField}`))
      }
      for(const field of appearanceFields){
        for(const channel of ["hex","red","green","blue","alpha"]){
          const key=`${field}.draft.${channel}`
          const text=saved?.numericDrafts?.[element]?.[key]
          if(typeof text==="string" && text.length<=9) (numericDrafts[element]??={})[key]=text
        }
      }
    }
  }
  const previewSize=Object.hasOwn(previewSizes,saved?.previewSize)?saved.previewSize:"standard"
  return {tabs,active,selection,elementsExpanded,numericDrafts,previewSize}
}
expose("documentWorkspace",(session,state)=>{
  if(!connection || session!==connection.session) throw new Error("The document workspace changed")
  prefs.workspaces[connection.folderId]=restoreDocuments(state,connection.manifest.screens)
  persist()
})
expose("theme", theme => {
  if (!["system", "light", "dark"].includes(theme)) throw new Error("Unknown theme")
  nativeTheme.themeSource = prefs.theme = theme
  log.info({theme,connectionId:connection?.session},"Theme preference selected")
  refreshAppearance()
  persist()
  return appearance()
})
expose("browse", async () => {
  const choice = await dialog.showOpenDialog(win, { title: "Installation Folder", properties: ["openDirectory"] })
  return choice.canceled ? null : choice.filePaths[0]
})
expose("droppedFolder",async selected=>{
  if(typeof selected!=="string" || !path.isAbsolute(selected)) throw new Error("Drop a local installation folder.")
  const folder=await fs.lstat(selected).catch(()=>null)
  if(!folder?.isDirectory() || folder.isSymbolicLink()) throw new Error("Drop the installation folder itself.")
  return path.normalize(selected)
})
expose("cancelConnection", id => {
  const pending = connecting
  if (!pending || pending.id !== id || pending.committing) return false
  connecting = undefined
  pending.controller.abort()
  return true
})
expose("connect", async (selected,id) => {
  if (connecting) throw new Error("A connection is already in progress")
  if (starting || editing || guest?.getVisible() || typeof selected !== "string" || !path.isAbsolute(selected))
    throw new Error("Select an installation folder")
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid connection operation")
  const pending = { id, controller:new AbortController(), committing:false }
  connecting = pending
  try {
    const root = path.resolve(selected)
    const manifest = await python("src/services/connect.py", ["validate",root,"--report-checks"], null, pending.controller.signal, check => {
      if (connecting === pending && !pending.controller.signal.aborted && !win.isDestroyed() && !win.webContents.isDestroyed()) {
        win.webContents.send("studio:connectionCheck",{id,check})
      }
    })
    const directory=await fs.stat(root,{bigint:true})
    const folderId=createHash("sha256").update(directory.ino ? directory.dev+"/"+directory.ino : root.toLowerCase()).digest("hex")
    if (connecting !== pending || pending.controller.signal.aborted) return null
    pending.committing = true
    win.webContents.send("studio:connectionCommit",id)
    manifest.authored = await python("src/services/connect.py", ["initialize",root],
      {directory:manifest.directory,sha256:manifest.sha256})
    manifest.revision = manifest.authored.runtimeRevision
    if (win.isDestroyed() || win.webContents.isDestroyed()) return null
    stop()
    connection = { root, manifest,session:randomUUID(),folderId }
    prefs.recent = root
    persist()
    log.info({connectionId:connection.session,assets:manifest.sha256,files:manifest.files},"Connected installation")
    return { name: path.basename(root), files: manifest.files, identity: connection.session,
      screens: manifest.screens, englishText:manifest.englishText,
      authored: manifest.authored,views:prefs.documentViews[folderId]??{},
      documents:restoreDocuments(prefs.workspaces[folderId],manifest.screens) }
  } catch(error) {
    if (pending.controller.signal.aborted) return null
    throw error
  } finally { if (connecting === pending) connecting = undefined }
})
expose("disconnect",session=>{
  if(!connection || session!==connection.session || starting || connecting || editing || dialogLease)
    throw new Error("The connection is changing")
  stop()
  connection=undefined
  win.webContents.focus()
  log.info({connectionId:session},"Disconnected installation")
})
expose("play", async rect => {
  if (!connection || starting || connecting || editing || dialogLease) throw new Error("Connect a compatible installation and close its dialog before playing")
  const preview=prefs.workspaces[connection.folderId]?.previewSize
  connection.manifest.preview=previewSizes[Object.hasOwn(previewSizes,preview)?preview:"standard"]
  if (guest) {
    await guest.webContents.executeJavaScript("globalThis.studioReady.then(() => globalThis.studioApplyRevision())")
    bounds(rect); guest.setVisible(true); guest.webContents.setAudioMuted(false); guest.webContents.focus(); return
  }
  starting = true
  const request = generation
  try {
    await fs.access(path.join(workspace, "out/game-builds/wasm-release/src/reVC.wasm"))
    const { base, copied, reused } = await python("tools/asset_base.py", [connection.root], connection.manifest)
    if (generation !== request) throw new Error("Game start was cancelled")
    host = await openHost({ workspace, base, manifest: connection.manifest })
    const sessionId = randomUUID()
    guest = new WebContentsView({ webPreferences: { ...locked, partition: "game-" + sessionId,
      backgroundThrottling: false, autoplayPolicy: "no-user-gesture-required" } })
    restrict(guest.webContents)
    guest.webContents.on("console-message", details => {
      if (details.message) log.info({ sessionId, game: details.message.replace(/(127\.0\.0\.1:\d+\/)[a-f0-9]{64}/g, "$1[redacted]") })
    })
    const attached = guest
    guest.webContents.on("render-process-gone", (_e, detail) => {
      if (attached !== guest) return
      if (!win.isDestroyed()) win.webContents.send("studio:gameFailure", detail.reason)
      stop()
    })
    win.contentView.addChildView(guest)
    bounds(rect)
    await guest.webContents.loadURL(host.url)
    guest.webContents.focus()
    log.info({ sessionId, copied, reused, baseIdentity:connection.manifest.sha256,
      revision:connection.manifest.authored.runtimeRevision }, "Embedded game view attached")
  } catch (error) { stop(); throw error } finally { starting = false }
})
expose("bounds", bounds)
expose("edit", async request => {
  if (!connection || starting || connecting || editing || dialogLease || guest?.getVisible())
    throw new Error("Return to Design to edit the connected installation")
  if (!request || request.identity !== connection.session ||
      request.revision !== connection.manifest.authored.revision)
    throw new Error("The selected document changed. Reopen the current revision.")
  editing = true
  try {
    const authored = await python("src/services/authoring.py", [connection.root], {...request,identity:connection.manifest.sha256})
    connection.manifest.authored = authored
    connection.manifest.revision = authored.runtimeRevision
    return authored
  } finally { editing = false }
})
expose("design", async () => {
  if (!connection) throw new Error("Connect an installation to open Design")
  const {root,manifest} = connection
  const resource = manifest.entries.find(e => e.path.toLowerCase() === "models/fronten1.txd")
  const asset = path.resolve(root,resource.path)
  if (await fs.realpath(asset) !== asset) throw new Error("The frontend texture path changed")
  const dictionary = await fs.readFile(asset)
  if (createHash("sha256").update(dictionary).digest("hex") !== resource.sha256)
    throw new Error("The frontend texture dictionary changed. Reconnect to refresh it.")
  const module = await fs.readFile(path.join(workspace,"out/game-builds/wasm-release/src/studio-design.wasm"))
  return {module,dictionary}
})
async function parkGuest(view) {
  await view.webContents.executeJavaScript("globalThis.studioPause()")
  if(guest!==view || view.webContents.isDestroyed()) return
  view.webContents.setAudioMuted(true)
  view.setVisible(false)
  win.webContents.focus()
}
expose("hide",async()=>{ if(guest && !dialogLease) await parkGuest(guest) })
expose("beginGameDialog",async session=>{
  if(!connection || session!==connection.session || connecting || starting || editing || dialogLease)
    throw new Error("The connection is changing")
  if(!guest?.getVisible()) return null
  const lease={token:randomUUID(),session,view:guest}
  dialogLease=lease
  try {
    await parkGuest(lease.view)
    return dialogLease===lease ? lease.token : null
  } catch(error) { if(dialogLease===lease) dialogLease=undefined; throw error }
})
expose("endGameDialog",async(token,rect)=>{
  const lease=dialogLease
  if(!lease || token!==lease.token || connection?.session!==lease.session || guest!==lease.view || connecting) return false
  await lease.view.webContents.executeJavaScript("globalThis.studioReady.then(()=>globalThis.studioResume())")
  if(dialogLease!==lease || guest!==lease.view) return false
  bounds(rect)
  guest.setVisible(true)
  guest.webContents.setAudioMuted(false)
  guest.webContents.focus()
  dialogLease=undefined
  return true
})
expose("stop", stop)
expose("exit", () => win.close())

app.whenReady().then(async () => {
  try {
    const saved=JSON.parse(await fs.readFile(prefsPath(), "utf8"))
    if (["system","dark","light"].includes(saved.theme)) prefs.theme=saved.theme
    if (typeof saved.recent==="string") prefs.recent=saved.recent
    for (const name of Object.keys(paneIds))
      if(validLayout(name,saved.layouts?.[name])) prefs.layouts[name]=saved.layouts[name]
    for(const [folder,state] of Object.entries(saved.workspaces??{})){
      if(/^[0-9a-f]{64}$/.test(folder) && Array.isArray(state?.tabs)) prefs.workspaces[folder]=state
    }
    for(const [folder,views] of Object.entries(saved.documentViews??{})){
      if(!/^[0-9a-f]{64}$/.test(folder)||!views||typeof views!=="object") continue
      const checked=Object.fromEntries(Object.entries(views).filter(([id,view])=>/^MENUPAGE_[A-Z0-9_]+$/.test(id)&&validCamera(view)))
      if(Object.keys(checked).length) prefs.documentViews[folder]=checked
    }
    if (Number.isInteger(saved.width) && Number.isInteger(saved.height) && saved.width>=780 && saved.height>=480) {
      const bounds={width:saved.width,height:saved.height,x:saved.x,y:saved.y}
      const placed=Number.isInteger(bounds.x)&&Number.isInteger(bounds.y)
      const area=(placed ? screen.getDisplayMatching(bounds) : screen.getPrimaryDisplay()).workArea
      prefs.width=Math.min(bounds.width,area.width); prefs.height=Math.min(bounds.height,area.height)
      if (placed) {
        prefs.x=Math.min(Math.max(area.x,bounds.x),area.x+area.width-prefs.width)
        prefs.y=Math.min(Math.max(area.y,bounds.y),area.y+area.height-prefs.height)
      }
      prefs.maximized=saved.maximized===true
    }
  } catch (e) { if (e.code !== "ENOENT") log.warn({ err: e }, "Could not load preferences") }
  nativeTheme.themeSource = prefs.theme
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({ show:false,width: prefs.width, height: prefs.height, x:prefs.x,y:prefs.y,minWidth: 780, minHeight: 480,
    title: "Vice City Studio", titleBarStyle: "hidden", titleBarOverlay: overlay(),
    backgroundColor: overlay().color, webPreferences: { ...locked, preload: path.join(__dirname, "../preload/bridge.cjs") } })
  restrict(win.webContents)
  restoreBounds()
  if (prefs.maximized) win.maximize()
  lastAppearance=appearance()
  nativeTheme.on("updated",refreshAppearance)
  win.on("close", () => {
    if (connecting && !connecting.committing) connecting.controller.abort()
    const size = win.getNormalBounds()
    Object.assign(prefs, size, {maximized:win.isMaximized()})
    persist()
    stop()
  })
  await win.loadFile(shellFile)
  win.show()
})
app.on("window-all-closed", () => preferencesWrite.finally(() => app.quit()))
