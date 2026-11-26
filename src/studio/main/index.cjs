const { app, BrowserWindow, WebContentsView, ipcMain, dialog, nativeTheme, Menu, crashReporter, screen, clipboard, ClipboardItem } = require("electron")
const path = require("node:path")
const {listSplashAssets,readSplashPixels}=require("./splash-assets.cjs")
const { watch } = require("node:fs")
const fs = require("node:fs/promises")
const { pathToFileURL } = require("node:url")
const { randomUUID, createHash } = require("node:crypto")
const { spawn, execFile } = require("node:child_process")
const { promisify } = require("node:util")
const { createInterface } = require("node:readline")
const { formatStudioNumber } = require("../../core/number-format.ts")
const { openHost } = require("../runtime-host/server.cjs")
const fonts = require("./font-library.cjs")
const propertyCatalogue = require("../../../resources/catalogue/main-menu-fields.json")
const elementPresets = require("../../../resources/catalogue/element-presets.json")
const mainMenuParts = require("../../../resources/catalogue/main-menu-parts.json")
const hudBank = require("../../../resources/catalogue/hud-bank-captions.json")
const standardText = require("../../../resources/catalogue/standard-menu-text.json")
const { dictionary: frontendDictionary, owners: frontendImageOwners } = require("../../../resources/catalogue/frontend-image-resources.json")
const menuAppearance = require("../../../resources/catalogue/main-menu-appearance.json")
const fontFaceFields = new Set(["text.face", ...menuAppearance.states.map(({id})=>`state.${id}.text.face`)])
const previewSizes = require("../../../resources/catalogue/preview-sizes.json")
const log = require("pino")({ name: "vice-city-studio" })

const workspace = path.resolve(__dirname, "../../..")
const shellFile = path.join(workspace, "out/studio-build/renderer/index.html")
const developmentDesktop = process.platform === "win32" && !app.isPackaged
const studioIcon = path.join(workspace, "build/icon.ico")
const developmentAppId = "com.electron.vice-city-studio.development"
async function developmentTaskbarIcon() {
  // Explorer caches relaunch icons by path and index, even after an ICO is replaced.
  try {
    const bytes = await fs.readFile(studioIcon)
    const digest = createHash("sha256").update(bytes).digest("hex")
    const directory = path.join(process.env.LOCALAPPDATA || app.getPath("appData"), "Vice City Studio", "ShellIcons")
    const target = path.join(directory, `studio-${digest}.ico`)
    try {
      if ((await fs.readFile(target)).equals(bytes)) return target
    } catch (error) {
      if (error.code !== "ENOENT") throw error
    }
    await fs.mkdir(directory, {recursive:true})
    const temporary = path.join(directory, `${randomUUID()}.tmp`)
    try {
      await fs.writeFile(temporary, bytes, {flag:"wx"})
      await fs.rename(temporary, target)
    } finally {
      await fs.rm(temporary, {force:true})
    }
    return target
  } catch (err) {
    log.warn({err}, "Could not prepare the Windows taskbar icon")
    return studioIcon
  }
}
if (process.platform === "win32") {
  app.setAppUserModelId(app.isPackaged ? "com.electron.vice-city-studio" : developmentAppId)
}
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

function watchGameText(owner) {
  const folder = path.join(owner.root, "TEXT")
  const snapshotKey = ({languages,diagnostics}) => JSON.stringify([
    languages.map(({filename,sha256})=>[filename,sha256]),diagnostics,
  ])
  let signature = snapshotKey(owner.gameText)
  let watcher, timer, closed = false
  let changes = 0
  let readRetryDelay = 500

  function schedule(delay=200) {
    if (closed) return
    clearTimeout(timer)
    timer = setTimeout(refresh, delay)
  }

  async function refresh() {
    timer = undefined
    if (closed) return
    if (owner.gameTextRefresh || editing || connecting) { schedule(); return }
    if (!watcher) {
      try {
        watcher = watch(folder, (_event, filename) => {
          if (!filename || /\.gxt$/i.test(filename)) {
            changes++
            readRetryDelay = 500
            schedule()
          }
        })
        watcher.on("error", () => {
          watcher?.close()
          watcher = undefined
          changes++
          schedule()
        })
      } catch {
        // The directory may be temporarily unavailable during a replacement.
      }
    }
    const startedAt = changes
    owner.gameTextRefresh = python("src/services/connect.py", ["dictionaries",owner.root],
      {directory:owner.manifest.directory,projectIdentity:owner.manifest.projectIdentity})
      .catch(error=>({languages:[],diagnostics:[{filename:"TEXT",message:error.message}]}))
    try {
      const gameText = await owner.gameTextRefresh
      if (closed || connection !== owner || win.isDestroyed() || startedAt !== changes) return
      // Windows may emit its last change while a copying process still holds
      // the file exclusively. Releasing the handle need not emit another event.
      if (gameText.diagnostics.some(diagnostic=>diagnostic.retryRead)) {
        schedule(readRetryDelay)
        readRetryDelay = Math.min(30000, readRetryDelay * 2)
      } else {
        readRetryDelay = 500
      }
      const next = snapshotKey(gameText)
      if (next === signature) return
      signature = next
      owner.gameText = gameText
      win.webContents.send("studio:gameText", {identity:owner.session, gameText})
    } finally {
      owner.gameTextRefresh = undefined
      if (!watcher && !timer) schedule(1000)
    }
  }

  schedule()
  return () => {
    closed = true
    clearTimeout(timer)
    watcher?.close()
  }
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
  return view && (view.smartGuides===undefined || typeof view.smartGuides==="boolean") && (view.zoom===null || Number.isFinite(view.zoom)&&view.zoom>=0.125&&view.zoom<=8) &&
    ["panX","panY"].every(key=>Number.isFinite(view[key])&&Math.abs(view[key])<=100000)
}
expose("camera",(session,id,view)=>{
  if (!connection || session!==connection.session || !connection.manifest.screens.some(screen=>screen.id===id) ||
      !validCamera(view)) throw new Error("Invalid document view")
  const cameras=prefs.documentViews[connection.folderId]??={}
  cameras[id]={zoom:view.zoom,panX:view.panX,panY:view.panY,...(view.smartGuides!==undefined && {smartGuides:view.smartGuides})}
  persist()
})
function restoreDocuments(saved, screens, authored) {
  const {instances,sharedDesigns}=authored
  const ids=new Set(screens.map(screen=>screen.id))
  const tabs=Array.isArray(saved?.tabs) ? [...new Set(saved.tabs.filter(id=>ids.has(id)))] : ["MENUPAGE_START_MENU"]
  const active=tabs.includes(saved?.active) ? saved.active : tabs[0] || ""
  const inspectingScreen=!!active && saved?.inspectingScreen===true
  const selection={}
  for(const screen of screens){
    const id=saved?.selection?.[screen.id]
    if(id===screen.id || (instances[id]?.screen??instances[id]?.parent)===screen.id || screen.entries.some(entry=>entry.id===id) ||
       (id===screen.id+"/heading" && standardText.owners[id]==="heading") ||
       (screen.id==="MENUPAGE_START_MENU" && mainMenuParts.some(part=>id===screen.id+"/"+part.path)) ||
       (screen.id===hudBank.screen.id && Object.hasOwn(hudBank.owners,id))) selection[screen.id]=id
  }
  const containerOwners=new Set(Object.keys(instances).filter(id=>instances[id].preset==="container"))
  const branches=new Set([...ids,...containerOwners])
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
  const authoredCatalogue=Object.fromEntries(Object.entries(instances).map(([element,item])=>[element,
    Object.fromEntries(Object.entries(propertyCatalogue["MENUPAGE_START_MENU/entry/0"]).filter(([field])=>
      Object.hasOwn(elementPresets[item.preset].defaults,field)))]))
  const hudCatalogue=Object.fromEntries(Object.keys(hudBank.owners).map(id=>[id,{"text.size":hudBank.fontSize}]))
  const layoutOwners=new Set([...Object.keys(instances),...Object.keys(propertyCatalogue).filter(id=>
    Object.hasOwn(propertyCatalogue[id],"layout.x"))])
  const containerDraftFields=new Set(["layout.gap","layout.gridColumns","layout.rowGap","layout.columnGap",
    "layout.paddingHorizontal","layout.paddingVertical"])
  const paddingSides=Object.keys(propertyCatalogue["MENUPAGE_START_MENU/entry/0"]).filter(field=>field.startsWith("layout.padding"))
  const marginFields=Object.keys(menuAppearance.containerLayout.child).filter(field=>field.startsWith("layout.margin"))
  const menuOwners=new Set([...layoutOwners,...mainMenuParts.map(part=>"MENUPAGE_START_MENU/"+part.path)])
  const validOwners=(ids,supported)=>Array.isArray(ids) && ids.length>1 && ids.length<=supported.size &&
    ids.every(id=>supported.has(id)) && new Set(ids).size===ids.length
  const captionMetrics=["text.size","text.scaleX","text.scaleY","text.charSpace","text.lineHeight","text.lineSpace","text.slant","text.slantRefX","text.slantRefY",
    "text.wrapLeftPath","text.wrapCenter","text.wrapRightPath"]
  const captions=screens.find(screen=>screen.id==="MENUPAGE_START_MENU")
  const captionOwners=new Set(captions?[captions.id+"/heading",...captions.entries.map(entry=>entry.id),
    ...Object.keys(instances).filter(id=>["TextElement","ButtonElement"].includes(elementPresets[instances[id].preset].type))]:[])
  const headingOwners=new Set([...captionOwners].filter(id=>id===captions.id+"/heading" || instances[id]?.source===captions.id+"/heading"))
  const buttonOwners=new Set([...captionOwners].filter(id=>!headingOwners.has(id) && (!instances[id] || elementPresets[instances[id].preset].type==="ButtonElement")))
  const effectNumbers=["text.shadowOffset","text.outlineWidth"]
  const passNumbers=["header.passX","header.passY"]
  const effectColours=Object.keys(menuAppearance.heading.captionColours)
  const stateColours=effectColours.flatMap(field=>menuAppearance.states.map(({id})=>`state.${id}.${field}`))
  function draftColour(field){
    return field.match(/^(.+)\.draft\.(hex|red|green|blue|alpha)$/)?.[1]
  }
  function registeredDraft(owner,key){
    const colour=draftColour(key),field=colour??key
    const scoped=field.match(/^state\.([^.]+)\.(.+)$/)
    const base=scoped?scoped[2]:field
    if(scoped && (!buttonOwners.has(owner) || !menuAppearance.states.some(state=>state.id===scoped[1]) ||
        !menuAppearance.button.stateFields.includes(base) && base!=="text.size"))return false
    const value=(colour?authored.appearanceOriginals:authored.originals)?.[owner]?.[base]
    return colour?Array.isArray(value) && value.length===4:typeof value==="number"
  }
  const sourceTextOwners=Object.keys(standardText.owners).filter(owner=>ids.has(owner.split("/")[0]))
  const nameOwners=new Set([...ids,...screens.flatMap(screen=>screen.entries.map(entry=>entry.id)),...menuOwners,
    ...sourceTextOwners,...Object.keys(hudBank.owners)])
  for(const owner of nameOwners){
    const name=saved?.numericDrafts?.[owner]?.["core.name"]
    if(typeof name==="string")(numericDrafts[owner]??={})["core.name"]=name
  }
  for(const [owner,fields] of Object.entries(saved?.numericDrafts??{})){
    if(!menuOwners.has(owner) || !fields || typeof fields!=="object")continue
    for(const [key,text] of Object.entries(fields)){
      const match=key.match(/^([^@]+)@(\[.*\])$/)
      if(typeof text!=="string" || text.length>(draftColour(key.split("@")[0])?9:128))continue
      if(!match){
        if(registeredDraft(owner,key))(numericDrafts[owner]??={})[key]=text
        continue
      }
      const [,field,selectionKey]=match
      const colour=draftColour(field)
      const supported=passNumbers.includes(field) || colour==="header.passColor"?headingOwners:
        stateColours.includes(colour)?buttonOwners:effectColours.includes(colour) || effectNumbers.includes(field)?captionOwners:
        containerDraftFields.has(field)?containerOwners:marginFields.includes(field)?layoutOwners:captionMetrics.includes(field)?captionOwners:
        /^(?:layout\.(?:x|y|width|height|(?:min|max)(?:Width|Height)|padding(?:Left|Top|Right|Bottom))|input\.inset(?:Left|Top|Right|Bottom)|transform\.rotation)$/.test(field)?menuOwners:null
      let ids
      try{ids=JSON.parse(selectionKey)}catch{continue}
      const palette=field.match(/^selectionColour\.(normal|selected|hovered|focused|pressed|disabled)\.([0-9a-f]{8})\.draft\.(hex|red|green|blue|alpha)$/)
      if(palette){
        if(Array.isArray(ids) && ids.length && ids.length<=menuOwners.size && ids[0]===owner &&
            ids.every(id=>menuOwners.has(id)) && new Set(ids).size===ids.length && JSON.stringify(ids.sort())===selectionKey &&
            ids.some(id=>Object.values(authored.selectionPaints?.[id]?.[palette[1]]??{}).some(colour=>
              colour.map(channel=>channel.toString(16).padStart(2,"0")).join("")===palette[2])))
          (numericDrafts[owner]??={})[key]=text
        continue
      }
      if(validOwners(ids,supported??menuOwners) && (supported || ids.every(id=>registeredDraft(id,field))) && ids[0]===owner && JSON.stringify(ids.sort())===selectionKey)
        (numericDrafts[owner]??={})[key]=text
    }
  }
  const batch=saved?.selectionBatch
  const selectionBatch=!inspectingScreen && validOwners(batch?.ids,menuOwners) && batch.ids.includes(batch.primary) &&
    selection[active]===batch.primary?{primary:batch.primary,ids:batch.ids}:undefined
  function restoreNumberDrafts(element,fields){
    for(const field of fields){
      const text=saved?.numericDrafts?.[element]?.[field]
      if(typeof text==="string" && text.length<=128) (numericDrafts[element]??={})[field]=text
    }
  }
  for(const [element,specs] of Object.entries({...propertyCatalogue,...authoredCatalogue,...hudCatalogue}))
    restoreNumberDrafts(element,Object.keys(specs))
  for(const element of layoutOwners)restoreNumberDrafts(element,marginFields)
  for(const element of containerOwners)restoreNumberDrafts(element,containerDraftFields)
  for(const [design,definition] of Object.entries(sharedDesigns)){
    for(const [sample,colours] of Object.entries(authored.sharedPaints?.[design]??{})){
      const fields=Object.values(colours).map(value=>"selectionColour."+sample+"."+value.map(v=>v.toString(16).padStart(2,"0")).join(""))
      restoreColourDrafts(design,fields)
    }
    const examples=Object.keys(authored.sharedLinks??{}).filter(id=>authored.sharedLinks[id]===design)
    if(definition.source)examples.push(definition.source)
    for(const [key,text] of Object.entries(saved?.numericDrafts?.[design]??{})){
      const colour=draftColour(key),field=colour??key
      const value=definition.fields[field]??definition.baseline[field]
      const registered=colour?Array.isArray(value) && value.length===4:typeof value==="number"
      if(typeof text==="string" && text.length<=(colour?9:128) && (registered || examples.some(id=>registeredDraft(id,key))))
        (numericDrafts[design]??={})[key]=text
    }
    if(definition.kind==="container")restoreNumberDrafts(design,[...containerDraftFields,...paddingSides])
    if(definition.kind==="caption" || definition.kind==="button-caption"){
      restoreNumberDrafts(design,[...captionMetrics,...effectNumbers])
      restoreColourDrafts(design,effectColours)
      if(definition.kind==="button-caption")restoreColourDrafts(design,stateColours)
      if(definition.kind==="caption"){
        restoreNumberDrafts(design,passNumbers)
        restoreColourDrafts(design,["header.passColor"])
      }
      if(definition.kind==="button-caption")restoreNumberDrafts(design,menuAppearance.states.map(({id})=>`state.${id}.text.size`))
    }
  }
  function restoreColourDrafts(element,fields){
    for(const field of fields){
      for(const channel of ["hex","red","green","blue","alpha"]){
        const key=`${field}.draft.${channel}`
        const text=saved?.numericDrafts?.[element]?.[key]
        if(typeof text==="string" && text.length<=9) (numericDrafts[element]??={})[key]=text
      }
    }
  }
  const transformFields=Object.keys(menuAppearance.imageGeometry.transform)
  const spriteUvFields=menuAppearance.frames.corners.flatMap(({id})=>["U","V"].map(axis=>`uv.${id}${axis}`))
  const rectangleNumbers=[...Object.keys(menuAppearance.imageGeometry.rectangleAppearance),"surface.borderWidth",...spriteUvFields]
  const imageLimits=Object.keys(menuAppearance.imageGeometry.sizeLimits)
  const cursor=menuAppearance.cursor
  for(const [element,resource] of Object.entries(frontendImageOwners)){
    restoreNumberDrafts(element,transformFields)
    if(resource.field){
      restoreNumberDrafts(element,rectangleNumbers)
      restoreColourDrafts(element,[menuAppearance.imageTint.field,"surface.color","surface.borderColor"])
    }
  }
  const logo="MENUPAGE_START_MENU/image/vc_logo"
  restoreNumberDrafts(logo,imageLimits)
  restoreNumberDrafts(cursor.owner,imageLimits)
  for(const [element,item] of Object.entries(instances)){
    if(!["image","container"].includes(item.preset))continue
    restoreNumberDrafts(element,[...Object.keys(propertyCatalogue[logo]),...transformFields,...rectangleNumbers,...imageLimits])
    restoreColourDrafts(element,[menuAppearance.imageTint.field,"surface.color","surface.borderColor"])
  }
  restoreNumberDrafts(cursor.owner,Object.keys(cursor.numbers))
  restoreNumberDrafts(cursor.sprite,Object.keys(cursor.spriteNumbers))
  restoreNumberDrafts(cursor.shadow,Object.keys(cursor.shadowNumbers))
  restoreColourDrafts(menuAppearance.backdrop.owner,Object.keys(menuAppearance.backdrop.colours))
  const frameNumericFields=[...transformFields,...Object.keys(menuAppearance.frames.numbers),
    ...menuAppearance.frames.corners.flatMap(({id})=>[
      ...["X","Y"].map(axis=>`polygon.${id}${axis}`),...["U","V"].map(axis=>`uv.${id}${axis}`),
    ])]
  for(const side of Object.keys(menuAppearance.frames.sample)){
    const element=menuAppearance.backdrop.owner+"/frame/"+side
    restoreColourDrafts(element,Object.keys(menuAppearance.frames.colours))
    restoreNumberDrafts(element,frameNumericFields)
  }
  if(captions){
    for(const element of captionOwners){
      restoreNumberDrafts(element,[...imageLimits,...captionMetrics,...effectNumbers])
      if(headingOwners.has(element))restoreNumberDrafts(element,passNumbers)
      const appearanceFields=[menuAppearance.baseField,...effectColours]
      if(headingOwners.has(element))appearanceFields.push("header.passColor")
      if(buttonOwners.has(element)){
        appearanceFields.push(...stateColours,...menuAppearance.states.map(state=>`state.${state.id}.${menuAppearance.baseField}`))
      }
      restoreColourDrafts(element,appearanceFields)
    }
  }
  // Per-language wording drafts belong to the inspected row. A conditional
  // prompt also qualifies the field with its actual source resource.
  function restoreCaptionDrafts(owner, prefix=""){
    for(const [key,text] of Object.entries(saved?.numericDrafts?.[owner]??{})){
      if(!key.startsWith(prefix) || typeof text!=="string" || text.length>8192)continue
      const field=key.slice(prefix.length)
      if(["text.literal","text.formatted","text.fallback","text.key"].includes(field) || /^text\.(literal|formatted)@.{1,502}$/u.test(field))
        (numericDrafts[owner]??={})[key]=text
    }
  }
  for(const element of sourceTextOwners){
    const numbers=Object.entries(authored.originals?.[element]??{}).filter(([,value])=>typeof value==="number")
    restoreNumberDrafts(element,numbers.map(([field])=>field))
  }
  for(const element of new Set([...captionOwners,...sourceTextOwners]))restoreCaptionDrafts(element)
  for(const [owner,states] of Object.entries(standardText.conditionalCaptionKeys)){
    for(const resource of Object.values(states)){
      const id=owner+"/caption/"+resource
      if(authored.captionOriginals?.[id])restoreCaptionDrafts(owner,id+"/")
    }
  }
  const previewSize=Object.hasOwn(previewSizes,saved?.previewSize)?saved.previewSize:"standard"
  return {tabs,active,selection,...(inspectingScreen && {inspectingScreen:true}),selectionBatch,elementsExpanded,numericDrafts,previewSize}
}
expose("documentWorkspace",(session,state)=>{
  if(!connection || session!==connection.session) throw new Error("The document workspace changed")
  prefs.workspaces[connection.folderId]=restoreDocuments(state,connection.manifest.screens,connection.manifest.authored)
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
function nativeWindowHandle(window) {
  const handle = window.getNativeWindowHandle()
  return String(handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE())
}

async function choosePath(options) {
  if (!developmentDesktop) {
    const choice = await dialog.showOpenDialog(win, options)
    return choice.canceled ? null : choice.filePaths[0]
  }
  const owner = win
  const controller = new AbortController()
  const closed = () => controller.abort()
  owner.once("closed", closed)
  try {
    return await python("src/studio/main/windows-picker.py", [nativeWindowHandle(owner)], options, controller.signal)
  } finally {
    owner.removeListener("closed", closed)
  }
}
expose("browse", () => choosePath({title:"Installation Folder", properties:["openDirectory"]}))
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
    const [directory,studioFaces]=await Promise.all([fs.stat(root,{bigint:true}),fonts.discoverStudioFaces()])
    const folderId=createHash("sha256").update(directory.ino ? directory.dev+"/"+directory.ino : root.toLowerCase()).digest("hex")
    if (connecting !== pending || pending.controller.signal.aborted) return null
    pending.committing = true
    win.webContents.send("studio:connectionCommit",id)
    await connection?.gameTextRefresh
    manifest.authored = await python("src/services/connect.py", ["initialize",root],
      {directory:manifest.directory,projectIdentity:manifest.projectIdentity})
    manifest.authored.imageIssues = await inspectImageFiles(root,manifest.authored.imageAssets)
    manifest.revision = manifest.authored.runtimeRevision
    if (win.isDestroyed() || win.webContents.isDestroyed()) return null
    stop()
    connection?.closeWatchers()
    connection = { root, manifest, studioFaces, gameText:manifest.gameText, session:randomUUID(), folderId }
    const closeGameText = watchGameText(connection)
    const closeImages = watchImageFiles(connection)
    const owner=connection
    connection.closeWatchers = ()=>{closeGameText();closeImages();owner.splashDirectoryWatcher?.()}
    prefs.recent = root
    persist()
    log.info({connectionId:connection.session,assets:manifest.sha256,files:manifest.files},"Connected installation")
    return { name: path.basename(root), files: manifest.files, identity: connection.session,
      screens: manifest.screens, englishText:manifest.englishText, gameText:manifest.gameText,
      authored: manifest.authored,views:prefs.documentViews[folderId]??{},
      documents:restoreDocuments(prefs.workspaces[folderId],manifest.screens,manifest.authored) }
  } catch(error) {
    if (pending.controller.signal.aborted) return null
    throw error
  } finally { if (connecting === pending) connecting = undefined }
})
expose("disconnect",session=>{
  if(!connection || session!==connection.session || starting || connecting || editing || dialogLease)
    throw new Error("The connection is changing")
  stop()
  connection.closeWatchers()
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
const elementFormat='electron application/osclipboard;format="application/x-vice-city-studio-elements"'

async function clipboardContainsElements(expected){
  if(!await clipboard.has(elementFormat))return false
  const entries=await clipboard.read()
  const item=entries.find(entry=>entry.types.includes(elementFormat))
  if(!item)return false
  const blob=await item.getType(elementFormat)
  // A native Windows format can include trailing NUL padding in its storage.
  return (await blob.text()).replace(/\0+$/u,"")===expected
}
const copyBeforePaste="Copy an eligible element in this installation before pasting."
expose("copyElements", async (session,revision,elements) => {
  const active=connection
  if(!active || active.session!==session || active.manifest.authored.revision!==revision ||
      starting || connecting || editing || dialogLease || guest?.getVisible())
    throw new Error("Return to the current Design selection before copying.")
  editing=true
  try {
    await active.gameTextRefresh
    const snapshot=await python("src/services/authoring.py",[active.root],
      {command:"copy-elements",identity:active.manifest.projectIdentity,revision,elements})
    if(connection!==active)throw new Error("The connected installation changed.")
    const token=randomUUID()
    const data=JSON.stringify({token,snapshot})
    await clipboard.write([new ClipboardItem({[elementFormat]:data})])
    if(!await clipboardContainsElements(data))throw new Error("Windows could not retain the element. Copy it again.")
    active.elementClipboard={token,data}
    return token
  } finally { editing=false }
})
expose("edit", async request => {
  if (!connection || starting || connecting || editing || dialogLease || guest?.getVisible())
    throw new Error("Return to Design to edit the connected installation")
  if (!request || request.identity !== connection.session ||
      request.revision !== connection.manifest.authored.revision)
    throw new Error("The selected document changed. Reopen the current revision.")
  editing = true
  try {
    await connection.gameTextRefresh
    if (request.command === "language" && request.value !== null &&
        !connection.gameText.languages.some(language=>language.id === request.value))
      throw new Error("This language is unavailable. Choose a validated dictionary.")
    if ((request.command === "set" || request.command === "shared-set") && fontFaceFields.has(request.field)) {
      const assigned = request.command === "set" && Array.isArray(request.elements) && request.faceValues
        ? request.elements.map(owner => request.faceValues[owner]) : [request.value]
      for (const face of new Set(assigned)) {
        if (face === null && request.faceValues && ["baseline", "shared"].includes(request.resetTarget)) continue
        fonts.requireStudioFace(connection.studioFaces,face)
      }
    }
    let selected
    if (request.command === "image-import" || request.command === "image-replace") {
      selected = await choosePath({title:request.command === "image-import" ? "Import Image" : "Replace Image",
        properties:["openFile"], filters:[{name:"Non-interlaced 8-bit RGB or RGBA PNG",extensions:["png"]}]})
      if (!selected) return connection.manifest.authored
    }
    if(request.command==="copy-elements")throw new Error("Use Copy on an eligible selection.")
    if(request.command==="paste"){
      const saved=connection.elementClipboard
      if(!saved || saved.token!==request.token || !await clipboardContainsElements(saved.data))
        throw new Error(copyBeforePaste)
      request={...request,clipboard:JSON.parse(saved.data).snapshot}
    }
    const history=connection.manifest.authored.history
    const replay=request.command==="undo"?history.findLast(event=>event.applied):request.command==="redo"?history.find(event=>!event.applied):undefined
    const needsStageSources=request.field==="sp.loading.outroImage" || replay?.fields.includes("sp.loading.outroImage")
    const stageSources=needsStageSources?(await splashIndex(connection)).filter(asset=>!asset.error)
      .map(({path,sha256})=>({path,sha256})):undefined
    const authored = await python("src/services/authoring.py", [connection.root],
      {...request,selected,stageSources,identity:connection.manifest.projectIdentity,imageDictionary:frontendResource(connection.manifest).sha256})
    const previous=connection.manifest.authored
    const changedImages=Object.fromEntries(Object.entries(authored.imageAssets).filter(([id,asset])=>
      asset.source!==previous.imageAssets[id]?.source || asset.raster!==previous.imageAssets[id]?.raster ||
      request.command==="image-replace" && request.asset===id))
    const checked=await inspectImageFiles(connection.root,changedImages)
    authored.imageIssues=Object.fromEntries(Object.entries(previous.imageIssues??{}).filter(([id])=>
      Object.hasOwn(authored.imageAssets,id) && !Object.hasOwn(changedImages,id)))
    Object.assign(authored.imageIssues,checked)
    connection.manifest.authored = authored
    connection.manifest.revision = authored.runtimeRevision
    return authored
  } finally { editing = false }
})
async function imageFile(root,hash,suffix,size) {
  if(!/^[0-9a-f]{64}$/.test(hash)) throw Error("Invalid imported image revision.")
  const location=path.join(root,".vice-city-studio","assets",hash+suffix)
  if(await fs.realpath(location)!==location) throw Error("The Studio image path changed.")
  const stat=await fs.stat(location)
  if(!stat.isFile() || stat.nlink!==1 || stat.size!==size) throw Error("The saved image size changed.")
  const bytes=await fs.readFile(location)
  if(createHash("sha256").update(bytes).digest("hex")!==hash)throw Error("The saved image content changed.")
  return bytes
}
function watchImageFiles(owner) {
  let timer,closed=false,checking=false
  const changed=new Set()
  async function refresh(){
    if(closed)return
    if(editing || connecting || checking){schedule();return}
    const saved=owner.manifest.authored
    const affected=Object.fromEntries(Object.entries(saved.imageAssets).filter(([,asset])=>
      changed.has("*") || changed.has(asset.source) || changed.has(asset.raster)))
    changed.clear()
    if(!Object.keys(affected).length)return
    checking=true
    let checked
    try {checked=await inspectImageFiles(owner.root,affected)}
    finally {checking=false}
    if(closed || owner!==connection)return
    if(saved!==owner.manifest.authored){
      for(const asset of Object.values(affected))changed.add(asset.source)
      schedule()
      return
    }
    const issues={...saved.imageIssues}
    for(const id of Object.keys(affected)){
      if(checked[id])issues[id]=checked[id]
      else delete issues[id]
    }
    if(JSON.stringify(issues)!==JSON.stringify(saved.imageIssues)){
      saved.imageIssues=issues
      win.webContents.send("studio:imageIssues",{identity:owner.session,revision:saved.revision,issues})
    }
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(refresh,150)}
  const watcher=watch(path.join(owner.root,".vice-city-studio"),{recursive:true},(_,filename)=>{
    const parts=filename?.split(/[\\/]/)
    if(parts && parts[0]!=="assets")return
    changed.add(parts?.[1]?.split(".")[0]??"*")
    schedule()
  })
  watcher.on("error",()=>{changed.add("*");schedule()})
  return ()=>{closed=true;clearTimeout(timer);watcher.close()}
}
async function inspectImageFiles(root,assets) {
  const issues={}
  for(const [key,asset] of Object.entries(assets)){
    try {
      await imageFile(root,asset.raster,".rgba",asset.width*asset.height*4)
      await imageFile(root,asset.source,".png",asset.size)
    } catch {
      issues[key]=asset.label+" has missing or changed saved bytes. Use Replace Image with an intact PNG to repair it. Review Find Uses for affected properties. The saved files are "+asset.source+".png and "+asset.raster+".rgba."
    }
  }
  return issues
}
expose("imagePixels",async(session,id,raster)=>{
  const asset=connection?.manifest.authored.imageAssets[id]
  if(!connection || session!==connection.session || !asset || raster!==asset.raster)throw Error("The image selection changed.")
  let bytes
  try {
    bytes=await imageFile(connection.root,asset.raster,".rgba",asset.width*asset.height*4)
  } catch {
    try {
      const source=await imageFile(connection.root,asset.source,".png",asset.size)
      const restored=await python("src/services/imported_images.py",[],{source:source.toString("base64"),raster})
      bytes=Buffer.from(restored,"base64")
    } catch {
      return {width:asset.width,height:asset.height,bytes:null}
    }
  }
  return {bytes,width:asset.width,height:asset.height}
})
async function splashIndex(owner){
  if(!owner.splashDirectoryWatcher){
    const file=owner.manifest.entries.find(entry=>/^txd\//i.test(entry.path))
    if(file){
      let delayed
      const directory=path.join(owner.root,path.dirname(file.path))
      try{
        const watcher=watch(directory,(_event,name)=>{
          if(name && !/\.txd$/i.test(String(name)))return
          clearTimeout(delayed)
          delayed=setTimeout(()=>{
            if(owner!==connection)return
            owner.splashIndex=undefined
            win.webContents.send("studio:splashChange",{identity:owner.session})
          },120)
        })
        watcher.on("error",error=>log.warn({error:String(error)},"Splash directory watch failed"))
        owner.splashDirectoryWatcher=()=>{clearTimeout(delayed);watcher.close()}
      }catch(error){log.warn({error:String(error)},"Splash directory watch unavailable")}
    }
  }
  owner.splashIndex??=listSplashAssets(owner.root,owner.manifest.entries).catch(error=>{owner.splashIndex=undefined;throw error})
  return owner.splashIndex
}
expose("splashAssets",async session=>{
  const owner=connection
  if(!owner || owner.session!==session)throw Error("Reconnect to inspect splash images.")
  const items=await splashIndex(owner)
  if(owner!==connection)throw Error("The connected installation changed.")
  return items
})
expose("splashPixels",async(session,id)=>{
  const owner=connection
  if(!owner || owner.session!==session)throw Error("Reconnect to inspect splash images.")
  const item=(await splashIndex(owner)).find(asset=>asset.id===id)
  if(!item)throw Error("The selected splash is unavailable.")
  const raster=await readSplashPixels(owner.root,item)
  if(owner!==connection)throw Error("The connected installation changed.")
  return raster
})
function frontendResource(manifest) {
  return manifest.entries.find(entry => entry.path.toLowerCase() === frontendDictionary)
}
expose("fontFaces",session=>{
  if (!connection || connection.session!==session)
    throw new Error("Reconnect the installation to see the Studio fonts.")
  return fonts.listFaces(connection.studioFaces)
})
expose("design", async session => {
  if (!connection) throw new Error("Connect an installation to open Design")
  if (session!==connection.session) throw new Error("Reconnect the installation to open Design")
  const {root,manifest,studioFaces} = connection
  const resource = frontendResource(manifest)
  const asset = path.resolve(root,resource.path)
  if (await fs.realpath(asset) !== asset) throw new Error("The frontend texture path changed")
  const dictionary = await fs.readFile(asset)
  if (createHash("sha256").update(dictionary).digest("hex") !== resource.sha256)
    throw new Error("The frontend texture dictionary changed. Reconnect to refresh it.")
  const module=await fs.readFile(path.join(workspace,"out/game-builds/wasm-release/src/studio-design.wasm"))
  return {module,dictionary,fonts:studioFaces}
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
  win = new BrowserWindow({ show:false,opacity:developmentDesktop ? 0 : 1,width: prefs.width, height: prefs.height, x:prefs.x,y:prefs.y,minWidth: 780, minHeight: 480,
    icon: app.isPackaged ? await app.getFileIcon(process.execPath, {size:"large"}) : studioIcon,
    title: "Vice City Studio", titleBarStyle: "hidden", titleBarOverlay: overlay(),
    backgroundColor: overlay().color, webPreferences: { ...locked, preload: path.join(__dirname, "../preload/bridge.cjs") } })
  restrict(win.webContents)
  if (developmentDesktop) {
    win.setAppDetails({appId:developmentAppId, appIconPath:await developmentTaskbarIcon(), appIconIndex:0,
      relaunchCommand:`"${process.execPath}" "${workspace}"`, relaunchDisplayName:"Vice City Studio"})
    // Explorer registers visible top-level windows. Keep this one transparent
    // and click-through until Windows confirms its Task View desktop.
    win.setIgnoreMouseEvents(true)
    win.showInactive()
    try {
      await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
        "-File", path.join(__dirname, "development-desktop.ps1"), nativeWindowHandle(win)], {windowsHide:true, timeout:75000})
    } catch (err) {
      log.error({err}, "Could not open the Vice City Studio development desktop")
      app.exit(1)
      return
    }
  }
  restoreBounds()
  if (prefs.maximized) win.maximize()
  lastAppearance=appearance()
  nativeTheme.on("updated",refreshAppearance)
  win.on("close", () => {
    if (connecting && !connecting.committing) connecting.controller.abort()
    connection?.closeWatchers()
    const size = win.getNormalBounds()
    Object.assign(prefs, size, {maximized:win.isMaximized()})
    persist()
    stop()
  })
  await win.loadFile(shellFile)
  if (developmentDesktop) {
    win.setIgnoreMouseEvents(false)
    win.setOpacity(1)
  } else win.show()
})
app.on("window-all-closed", () => preferencesWrite.finally(() => app.quit()))
