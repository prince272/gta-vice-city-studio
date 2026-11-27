import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import fs from "node:fs/promises"
import {createHash} from "node:crypto"
import {once} from "node:events"
import path from "node:path"
import {createInterface} from "node:readline"
import {isDeepStrictEqual} from "node:util"
import {fileURLToPath} from "node:url"
import {_electron} from "playwright"

export const root = fileURLToPath(new URL("../../", import.meta.url))
export const qa = path.join(root, "out/qa-installation")
export const journal = () => fs.readFile(path.join(qa, ".vice-city-studio/installation.json"))
// 800 × 600 with the three source Heading faces. See docs/input-validation.md.
export const stockMainMenuRaster = "3780864da8f3c1df8fec4598bf10a2a0995159a827a38a9c4f1b3a9425ad382f"
export const button = (page, name) => page.getByRole("button", {name, exact:true})
export const elementOption = (page, name) => page.getByRole("dialog", {name:"Add Element", exact:true})
  .getByRole("option", {name, exact:true})

// Timings are diagnostic only. Keep each interval around its existing assertions.
export function profileEditorStep(evidence, name, operation) {
  return async (...args) => {
    const start = performance.now()
    try {
      return await operation(...args)
    } finally {
      evidence.timings ??= {}
      const timing = evidence.timings[name] ??= {calls:0, milliseconds:0}
      timing.calls++
      timing.milliseconds += performance.now() - start
    }
  }
}

export function privateAuthoringLease(output, scenario) {
  let fixture, closed, installation, parent
  let errors=""
  const read=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  return {
    journal:read,
    folder:()=>installation,
    store:async()=>JSON.parse(await read()),
    async connect(page) {
      if(!fixture){
        parent=await journal()
        const helper=fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url))
        fixture=spawn("python",[helper,path.dirname(output),scenario],{windowsHide:true})
        fixture.stderr.setEncoding("utf8").on("data",chunk=>{errors+=chunk})
        closed=once(fixture,"close").then(([code])=>code)
        const lines=createInterface({input:fixture.stdout})
        const [message]=await Promise.race([once(lines,"line"),closed.then(code=>{
          throw Error(`QA fixture exited ${code}: ${errors}`)
        })])
        installation=JSON.parse(message).path
      }
      const folder=page.getByLabel("Installation Folder")
      await folder.or(button(page,"Not Connected")).first().waitFor()
      if(!await folder.isVisible()){
        await button(page,"File").press("Enter")
        await page.getByRole("menuitem",{name:"Connect Game",exact:true}).press("Enter")
      }
      await folder.fill(installation)
      await connect(page,false,{keyboard:true})
    },
    async close() {
      if(!fixture) return
      fixture.stdin.end()
      assert.equal(await closed,0,errors)
      assert.deepEqual(await journal(),parent,"The parent QA journal changed.")
    },
  }
}
// Independent presentation oracle for the Windows checks. Raw journal and
// Design assertions continue to compare their unformatted numeric values.
const plainNumber=new Intl.NumberFormat("en",{useGrouping:false,maximumFractionDigits:2})
export function expectedNumber(value) {
  const display=plainNumber.format(value)
  return display==="-0" ? "0" : display
}
const rendererErrors=new WeakMap()
const windowStatus=new WeakMap()

// Observe every WebContents created throughout each connected editor session,
// including a view that might be created and destroyed between UI assertions.
export function stoppedEditor(evidence) {
  let app, connectionId, monitoring = false, previousStarts = 0
  return {
    connectionId:()=>connectionId,
    processId:()=>app.evaluate(()=>process.pid),
    async displayScale() {
      return app.evaluate(({BrowserWindow,screen})=>screen.getDisplayMatching(BrowserWindow.getAllWindows()[0].getBounds()).scaleFactor)
    },
    async constrainWindow(zoomFactor) {
      return app.evaluate(({BrowserWindow,screen},zoomFactor)=>{
        const win=BrowserWindow.getAllWindows()[0]
        const before=win.getBounds()
        const {workArea,scaleFactor}=screen.getDisplayMatching(before)
        const [width,height]=win.getMinimumSize()
        win.unmaximize()
        win.setBounds({x:workArea.x+8,y:workArea.y+8,width,height})
        win.webContents.setZoomFactor(zoomFactor)
        return {before,requested:{width,height},actual:win.getBounds(),content:win.getContentBounds(),scaleFactor,zoomFactor}
      },zoomFactor)
    },
    async launch(profile, studioRoot=".", scaleFactor) {
      evidence.gameplaySessionsStarted = null
      const args=["--user-data-dir="+profile]
      if(scaleFactor!==undefined)args.push("--force-device-scale-factor="+scaleFactor)
      args.push(studioRoot)
      app = await _electron.launch({cwd:root,args,chromiumSandbox:true})
      connectionId=undefined
      const logs=createInterface({input:app.process().stdout})
      logs.on("line",line=>{
        if(line.includes('"Connected installation"')) connectionId=JSON.parse(line).connectionId
      })
      const page = await app.firstWindow()
      windowStatus.set(page,()=>app.evaluate(({BrowserWindow})=>{
        const win=BrowserWindow.getAllWindows()[0]
        return win && {visible:win.isVisible(),focused:win.isFocused(),bounds:win.getBounds()}
      }))
      const errors=[]
      rendererErrors.set(page,errors)
      function captureError(message) {
        if (errors.length===12) errors.shift()
        errors.push(message.slice(0,3000))
      }
      page.on("pageerror",error=>captureError(String(error.stack??error)))
      page.on("console",message=>{if (message.type()==="error") captureError(message.text())})
      await page.evaluate(()=>{
        const events=[]
        const describe=node=>node?.closest?.('[aria-label]')?.getAttribute("aria-label")||
          node?.closest?.("button")?.textContent.trim()||node?.id||node?.tagName
        for(const type of ["pointerdown","pointerup","click","submit","focusin","keydown"])
          document.addEventListener(type,event=>{
            events.push({type,target:describe(event.target),x:event.clientX,y:event.clientY,key:event.key})
            if(events.length>30)events.shift()
          },true)
        globalThis.editorTestInputEvents=events
      })
      const initial = await app.evaluate(({app,BrowserWindow,webContents}) => {
        const shell = BrowserWindow.getAllWindows()[0].webContents
        const views = {created:[], initial:webContents.getAllWebContents().filter(view=>view!==shell).map(view=>view.getType())}
        app.on("web-contents-created", (_event,view)=>views.created.push(view.getType()))
        globalThis.editorOnlyTestViews = views
        return views.initial
      })
      monitoring = true
      assert.deepEqual(initial,[])
      return page
    },
    async close() {
      const running = app
      if (!running) return
      try {
        if (monitoring) {
          const views = await running.evaluate(()=>globalThis.editorOnlyTestViews)
          evidence.gameplaySessionsStarted = previousStarts + views.initial.length + views.created.length
          previousStarts = evidence.gameplaySessionsStarted
          assert.deepEqual(views,{initial:[],created:[]})
        }
      } finally {
        app = undefined
        monitoring = false
        await running.close()
      }
    },
  }
}

export async function editorFailure(page) {
  if (!page || page.isClosed()) return {closed:true}
  return {
    ...await page.evaluate(()=>({body:document.body.innerText.slice(0,1800),
      active:document.activeElement?.outerHTML.slice(0,300),events:globalThis.editorTestInputEvents})),
    nativeWindow:await windowStatus.get(page)(),rendererErrors:rendererErrors.get(page),
  }
}

export async function connect(page, fill, {keyboard=false}={}) {
  const folder=page.getByLabel("Installation Folder")
  if (fill) await folder.fill(qa)
  const requested=await folder.inputValue()
  if(process.argv.includes("--require-qa-lease")){
    const run=await fs.realpath(path.dirname(process.argv[2]))
    const installation=await fs.realpath(requested)
    const relative=path.relative(run,installation)
    assert.ok(relative && !path.isAbsolute(relative) && relative.split(path.sep)[0]!=="..",
      "Connect Game requires an isolated installation inside this area’s run directory")
  }
  const windowBefore=await windowStatus.get(page)()
  await page.evaluate(()=>{
    const log=[]
    const describe=node=>node instanceof Element ? (node.getAttribute("aria-label")||node.id||
      node.closest("button")?.textContent.trim()||node.tagName) : null
    const events=["pointerdown","pointerup","click","submit","focusin","keydown"]
    const record=event=>{
      log.push({type:event.type,target:describe(event.target),focus:describe(document.activeElement),
        x:event.clientX,y:event.clientY,key:event.key,windowX:window.screenX,windowY:window.screenY})
      if(log.length>40)log.shift()
    }
    events.forEach(type=>document.addEventListener(type,record,true))
    let dialogOpen=true
    const observer=new MutationObserver(()=>{
      const state=!!document.querySelector('[role=dialog]')?.getClientRects().length
      if (state!==dialogOpen) {dialogOpen=state;log.push({dialogOpen:state,focus:describe(document.activeElement)})}
    })
    observer.observe(document.body,{subtree:true,childList:true,attributes:true})
    globalThis.finishEditorConnectTrace=()=>{
      observer.disconnect()
      events.forEach(type=>document.removeEventListener(type,record,true))
      return log
    }
  })
  if(keyboard) await folder.press("Enter")
  else await button(page,"Connect").click()
  const result=await page.waitForFunction(submitted=>{
    const canvas=document.querySelector('canvas.design-surface[data-drawn="true"]')
    if (canvas?.getClientRects().length) return "drawn"
    const invalid=document.querySelector('[role=dialog] #installation[aria-invalid=true]')
    if (invalid?.getClientRects().length) return "rejected"
    if (Date.now()-submitted>3000 && !document.querySelector('[role=dialog]') &&
        (!document.body.innerText.trim() || document.body.innerText.includes("No Game Connected"))) return "disconnected"
    return false
  },Date.now(),{timeout:90000}).then(handle=>handle.jsonValue(),error=>String(error))
  const events=await page.evaluate(()=>globalThis.finishEditorConnectTrace())
  if (result!=="drawn") {
    const diagnostic=await page.evaluate(()=>({
      folder:document.querySelector("#installation")?.value,
      status:document.querySelector("#connection-status")?.textContent.trim(),
      tab:document.querySelector('.documents [role=tab][aria-selected=true]')?.textContent.trim(),
      body:document.body.innerText.slice(0,1200),
      alerts:Array.from(document.querySelectorAll('[role=alert]')).filter(node=>node.getClientRects().length).map(node=>node.textContent.trim()),
    }))
    throw Error("Connect Game did not reach Main Menu Design "+JSON.stringify({requested,result,...diagnostic,events,
      windowBefore,windowAfter:await windowStatus.get(page)(),rendererErrors:rendererErrors.get(page)}))
  }
}

export async function until(check, description) {
  const end = Date.now()+10000
  while (Date.now()<end) {
    const value = await check()
    if (value) return value
    await new Promise(resolve=>setTimeout(resolve,50))
  }
  throw Error("Timed out waiting for "+description)
}

export const store = async () => JSON.parse(await journal())

export function trackedEdits(evidence, readRecord=store) {
  let revision, baseline, pendingAction
  function withoutSelected(overrides,selected) {
    return Object.fromEntries(Object.entries(overrides).filter(([id])=>id!==selected))
  }

  async function action(selected, label, perform, historyStep=1) {
    evidence.step = label+" for "+selected
    const before = await readRecord()
    assert.equal(before.revision,revision)
    const expected = before.revision+1
    pendingAction={expected,element:selected,historyStep,label}
    await perform()
    const after = await until(async () => {
      const record = await readRecord()
      assert.ok(record.revision<=expected,"More than one accepted transaction for "+label)
      return record.revision===expected && record
    },label+" at revision "+expected)
    revision = expected
    assert.equal(after.cursor,before.cursor+historyStep)
    assert.deepEqual(withoutSelected(after.overrides,selected),withoutSelected(before.overrides,selected))
    assert.deepEqual(after.editor??{},before.editor??{})
    evidence.checks.push({owner:selected,action:label,revision,fields:after.overrides[selected]??{}})
    pendingAction=undefined
    return after
  }

  async function restoreFailedEdits(page) {
    if (!baseline) return
    let current=await readRecord()
    if (current.revision===baseline.revision) return
    // Only reverse our uninterrupted transaction sequence. A concurrent edit,
    // an unknown redo branch or a changed earlier history must survive a failure.
    assert.ok(current.revision===revision || current.revision===pendingAction?.expected)
    assert.deepEqual(current.history.slice(0,baseline.cursor),baseline.history.slice(0,baseline.cursor))
    const ours=current.history.slice(baseline.cursor,current.cursor)
    for (const event of ours) {
      const issued=evidence.checks.find(item=>item.revision===event.revision && item.owner===event.element)
      assert.ok(issued || (event.revision===pendingAction?.expected && event.element===pendingAction.element),
        "Refusing to undo an unrecognized QA transaction")
    }
    while (current.cursor>baseline.cursor && !isDeepStrictEqual(current.overrides,baseline.overrides)) {
      const {revision:previous,cursor}=current
      await button(page,"Undo").click()
      current=await until(async()=>{
        const saved=await readRecord()
        assert.ok(saved.revision<=previous+1)
        return saved.revision===previous+1 && saved
      },"undo failed QA edit")
      assert.equal(current.cursor,cursor-1)
    }
    assert.deepEqual(current.overrides,baseline.overrides)
    assert.deepEqual(current.editor??{},baseline.editor??{})
    evidence.recoveredRevision=current.revision
  }

  return {
    async start() {
      baseline = await readRecord()
      revision = baseline.revision
      evidence.initialRevision=revision
      return baseline
    },
    get revision() { return revision },
    action, restoreFailedEdits,
  }
}

export async function chooseZoom(page,percent) {
  await button(page,"Zoom").click()
  await page.getByRole("menuitem",{name:percent+"%",exact:true}).click()
  await page.locator('canvas.design-surface[data-zoom="'+percent/100+'"]').waitFor()
}
export async function designRaster(page) {
  const uri = await page.locator("canvas.design-surface").evaluate(node=>node.toDataURL("image/png"))
  return createHash("sha256").update(Buffer.from(uri.slice(uri.indexOf(",")+1),"base64")).digest("hex")
}
