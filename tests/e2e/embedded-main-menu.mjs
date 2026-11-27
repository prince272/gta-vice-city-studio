import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"

const screen = "MENUPAGE_START_MENU"
const main = 29, options = 27, start = 1, quit = 28
const checksum = bytes => createHash("sha256").update(bytes).digest("hex")

// Imported only by the authorized embedded runner after opening ordinary Studio.
export async function exerciseMainMenu({app,page,run,authored,lease,record,contents,until}) {
  const button = name => page.getByRole("button", {name, exact:true})
  const canvas = page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
  const editorCanvas = checkpoint => canvas.and(page.locator(`[data-design-revision="${checkpoint.revision}"]`))
  let guest
  const inspect = expression => app.evaluate(async ({BrowserWindow}, {id,expression}) => {
    const view = BrowserWindow.getAllWindows()[0].contentView.children.find(item => item.webContents?.id === id)
    if (!view) throw Error("The game is no longer attached to Studio.")
    return view.webContents.executeJavaScript(expression)
  }, {id:guest.id,expression})
  const state = () => inspect(`(() => { const e=globalThis.__studioEngine; return e && {
    screen:e._ViceMenuScreen(), active:e._ViceMenuActive(), fade:e._ViceMenuFade(),
    revision:e._StudioDrawnRevision(), firstRevision:e._StudioFirstMainRevision(), revisionRaster:e._StudioRevisionRaster(),
    logic:e._ViceLogicFrame(), raster:e._StudioRasterSubmissions(), width:e._ViceRasterW(), height:e._ViceRasterH(),
    glyphs:e._StudioTextSubmissions(), focused:e._StudioFocusedEntry(), optionsActions:e._StudioOptionsActions(),
    isolated:crossOriginIsolated
  } })()`)
  const ready = (target,timeout=20000) => until(async () => {
    const current = await state()
    return current?.screen === target && current.active && current.fade === 255 && current.raster > 0 && current
  },timeout,"embedded screen " + target)
  const send = input => app.evaluate(({BrowserWindow}, {id,input}) => {
    const view = BrowserWindow.getAllWindows()[0].contentView.children.find(item => item.webContents?.id === id)
    if (!view) throw Error("The game is no longer attached to Studio.")
    view.webContents.sendInputEvent(input)
  },{id:guest.id,input})
  const renderAfter = current => until(async() => {
    const later = await state()
    return later?.raster > current.raster + 3 && later.logic > current.logic && later
  },5000,"native input processed by the game")
  const key = async keyCode => {
    const before = await state()
    await send({type:"keyDown",keyCode})
    await renderAfter(before)
    await send({type:"keyUp",keyCode})
  }
  const pointer = async (y,row) => {
    const bounds = await inspect("document.querySelector('canvas').getBoundingClientRect().toJSON()")
    const position = {x:Math.round(bounds.x+bounds.width*.35),y:Math.round(bounds.y+bounds.height*y/448)}
    const before = await state()
    await send({type:"mouseMove",...position})
    await renderAfter(before)
    const result = await state()
    if (row !== undefined) await until(async() => (await state()).focused === row,5000,"source focus for row " + row)
    return {position,result}
  }
  const click = async position => {
    const before = await state()
    await send({type:"mouseDown",...position,button:"left",clickCount:1})
    await renderAfter(before)
    await send({type:"mouseUp",...position,button:"left",clickCount:1})
  }
  const capture = async (name,bytes) => {
    await fs.writeFile(path.join(run,name+".png"),bytes)
    return checksum(bytes)
  }
  const gameFrame = async name => {
    const b64 = await until(() => app.evaluate(async ({BrowserWindow}, id) => {
      const view = BrowserWindow.getAllWindows()[0].contentView.children.find(item => item.webContents?.id === id)
      if (!view) throw Error("The game is no longer attached to Studio.")
      const frame = await view.webContents.capturePage()
      const pixels = frame.resize({width:64,height:48}).toBitmap()
      const colors = new Set()
      for (let y=4;y<44;y++) for (let x=4;x<60;x++) colors.add(pixels.readUIntLE((y*64+x)*4,3))
      return colors.size>=64 && frame.toPNG().toString("base64")
    },guest.id),10000,"composited embedded pixels for " + name)
    return capture(name,Buffer.from(b64,"base64"))
  }
  const journal = folder => fs.readFile(path.join(folder,".vice-city-studio/installation.json"))
  const connect = async checkpoint => {
    const {folder,close} = await lease("embedded-screen",checkpoint)
    const before = await journal(folder)
    assert.equal(checksum(before),checkpoint.sha256)
    const data = JSON.parse(before)
    assert.equal(data.revision,checkpoint.revision)
    assert.equal(data.runtimeRevision,checkpoint.runtimeRevision)
    assert.equal(data.base,checkpoint.base)
    const field = page.getByLabel("Installation Folder",{exact:true})
    if (!await field.isVisible()) {
      await button("Not Connected").click()
      await page.getByRole("menuitem",{name:"Connect Game",exact:true}).click()
    }
    await field.fill(folder)
    await button("Connect").click()
    await page.getByRole("dialog",{name:"Connect Game"}).waitFor({state:"hidden",timeout:90000})
    const design = editorCanvas(checkpoint)
    await design.waitFor({timeout:20000})
    assert.deepEqual(await journal(folder),before)
    assert.equal((await contents()).length,1)
    return {folder,before,design,close}
  }
  const play = async (variant,fixture,checkpoint) => {
    const design = await fixture.design.evaluate(el=>el.toDataURL("image/png").split(",")[1])
    const designCapture = await capture(variant+"-design",Buffer.from(design,"base64"))
    const y = Number(await fixture.design.getAttribute("data-options-y"))
    await button("Play Game").click()
    guest = await until(async() => (await contents()).find(item=>item.game),120000,"native embedded game view")
    const initial = await ready(main,180000)
    assert.equal(initial.revision,checkpoint.runtimeRevision)
    assert.equal(initial.firstRevision,checkpoint.runtimeRevision)
    assert.ok(initial.isolated && initial.glyphs>0 && initial.revisionRaster>0 && initial.revisionRaster<=initial.raster)
    assert.deepEqual([initial.width,initial.height],[800,600])
    const frame = await gameFrame(variant+"-play")
    return {designCapture,frame,y,initial,journal:checkpoint.sha256}
  }
  const returnToDesign = async fixture => {
    await button("Return to Design").click()
    await fixture.design.waitFor({timeout:20000})
    assert.deepEqual(await journal(fixture.folder),fixture.before)
    await button("Stop").click()
    assert.equal((await contents()).length,1)
    await button("File").click()
    await page.getByRole("menuitem",{name:"Disconnect Game",exact:true}).click()
    await page.getByText("No Game Connected",{exact:true}).waitFor()
    await fixture.close()
  }

  const edited = await connect(authored.edited)
  const changed = await play("edited",edited,authored.edited)
  const beforeEdit = await pointer(210)
  assert.notEqual(beforeEdit.result.focused,1,"The former Options hit position is still active.")
  await click(beforeEdit.position)
  const ignored = await renderAfter(beforeEdit.result)
  assert.equal(ignored.screen,main)
  assert.equal(ignored.optionsActions,changed.initial.optionsActions)
  assert.ok(changed.y > 280,"The accepted Options revision must move the hit point beyond the original rows.")
  const moved = await pointer(changed.y+10,1)
  await click(moved.position)
  const reachedOptions = await ready(options)
  assert.equal(reachedOptions.optionsActions,changed.initial.optionsActions+1)
  await key("Escape")
  await ready(main)
  record("options-pointer",{owner:screen+"/entry/1",source:main,target:reachedOptions.screen,
    input:"native-pointer-and-escape",former:ignored.optionsActions,actionDelta:reachedOptions.optionsActions-ignored.optionsActions,
    revision:changed.initial.revision,back:main})
  await returnToDesign(edited)

  const restored = await connect(authored.restored)
  const original = await play("restored",restored,authored.restored)
  assert.equal(original.y,199)
  await pointer(210,1)
  const startHit = await pointer(181,0)
  await click(startHit.position)
  const reachedStart = await ready(start)
  await key("Escape")
  await ready(main)
  record("start-pointer",{owner:screen+"/entry/0",source:main,target:reachedStart.screen,
    input:"native-pointer-and-escape",revision:original.initial.revision,back:main})
  const quitHit = await pointer(240,2)
  await click(quitHit.position)
  const reachedQuit = await ready(quit)
  const cancelled = await pointer(211,1)
  await click(cancelled.position)
  await ready(main)
  record("quit-confirmation",{owner:screen+"/entry/2",source:main,target:reachedQuit.screen,
    input:"native-pointer",choice:"No",revision:original.initial.revision,back:main})
  await returnToDesign(restored)
  record("accepted-revisions",{edited:changed,restored:original,returnsToDesign:2,cleanStop:true})

  // Restrict the measurement to the caption band. The background and cursor have separate acceptance cases.
  const ink = (name,y) => app.evaluate(({nativeImage},{file,y})=>{
    const image=nativeImage.createFromPath(file)
    const {width,height}=image.getSize(), pixels=image.toBitmap()
    const scale=Math.min(width/800,height/600), x0=(width-800*scale)/2, y0=(height-600*scale)/2
    let left=width,right=-1,top=height,bottom=-1,count=0
    for(let row=Math.max(0,Math.floor(y0+(y-1)*600/448*scale));row<Math.min(height,y0+(y+32)*600/448*scale);row++){
      for(let x=Math.floor(x0+800*.30*scale);x<x0+800*.70*scale;x++){
        const i=4*(row*width+x), b=pixels[i],g=pixels[i+1],r=pixels[i+2]
        if(r>195 && b>155 && r-g>45 && b-g>28){
          left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,row);bottom=Math.max(bottom,row);count++
        }
      }
    }
    return {count,left:(left-x0)/scale,top:(top-y0)/scale,width:(right-left+1)/scale,height:(bottom-top+1)/scale}
  },{file:path.join(run,name+".png"),y})
  const boxes = {}
  for (const [variant,{y}] of Object.entries({edited:changed,restored:original})) {
    const design = await ink(variant+"-design",y), play = await ink(variant+"-play",y)
    boxes[variant] = {design,play}
    assert.ok(design.count>50 && play.count>50,JSON.stringify(boxes))
    for (const metric of ["left","top","width","height"]) {
      assert.ok(Math.abs(design[metric]-play[metric])<5,
        `Options ${variant} caption ${metric} differs between Design and Play: ${JSON.stringify(boxes)}`)
    }
  }
  assert.ok(boxes.edited.design.width>boxes.restored.design.width+5,"The accepted typography edit did not visibly change caption width.")
  assert.ok(boxes.edited.play.width>boxes.restored.play.width+5,"The game did not render the accepted typography edit.")
  record("options-geometry",{boxes,viewports:{design:[800,600],play:[800,600]},tolerance:5})
}
