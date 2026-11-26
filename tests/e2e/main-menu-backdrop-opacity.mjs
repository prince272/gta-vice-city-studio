import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, chooseZoom, connect, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2]
const run=path.dirname(output)
const profile=path.join(run,"backdrop-opacity-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  run,"main-menu-backdrop-opacity"],{windowsHide:true})
const complete=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let fixtureErrors="", page
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})

const main="MENUPAGE_START_MENU"
const backdrop=main+"/backdrop"
const backdropImage=backdrop+"/image"
const frameId=side=>backdrop+"/frame/"+side
const field="surface.opacity"
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const row=()=>panel().locator('[data-property-id="'+field+'"]')
const input=()=>row().getByLabel("Opacity",{exact:true})
const surface=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')

// Derive the stopped sample's convex polygon boundaries from the pinned C++ corners.
const topLeft=[82,25], topRight=[594,51], bottomLeft=[55,393], bottomRight=[602,366]
const polygons={
  left:[[0,0],topLeft,bottomLeft,[0,448]],
  top:[[0,0],[640,0],topRight,topLeft],
  bottom:[[0,448],bottomLeft,bottomRight,[640,448]],
  right:[[640,0],[640,448],bottomRight,topRight],
}

async function sample() {
  const {width,height,png}=await surface().evaluate(canvas=>({
    width:canvas.width,height:canvas.height,png:canvas.toDataURL("image/png"),
  }))
  const bytes=Buffer.from(png.slice(png.indexOf(",")+1),"base64")
  return {width,height,png,hash:createHash("sha256").update(bytes).digest("hex")}
}

async function measure([full,half,clear],kind) {
  return page.evaluate(async({captures,kind,polygons})=>{
    const {width,height}=captures[0]
    const pixels=await Promise.all(captures.map(async({png})=>{
      const image=new Image()
      image.src=png
      await image.decode()
      const context=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true})
      context.drawImage(image,0,0)
      return context.getImageData(0,0,width,height).data
    }))
    const [full,half,clear]=pixels
    const contains=(polygon,x,y,margin)=>polygon.every(([ax,ay],index)=>{
      const [bx,by]=polygon[(index+1)%polygon.length]
      return ((bx-ax)*(y-ay)-(by-ay)*(x-ax))/Math.hypot(bx-ax,by-ay)>=margin
    })
    const frames=Object.values(polygons)
    const changedAt=(at)=>[0,1,2,3].some(channel=>full[at+channel]!==clear[at+channel] ||
      full[at+channel]!==half[at+channel])
    const premultiplied=(raster,at,channel)=>channel===3?raster[at+3]:raster[at+channel]*raster[at+3]/255
    let changed=0,outside=0,unchangedOpaque=0,maxMidpointError=0
    for(let at=0;at<full.length;at+=4){
      if(!changedAt(at)){
        if(full[at+3]===255)unchangedOpaque++
        continue
      }
      changed++
      const x=((at/4)%width+0.5)*640/width
      const y=(Math.floor(at/4/width)+0.5)*448/height
      if(kind==="image" && frames.some(polygon=>contains(polygon,x,y,3)) ||
          polygons[kind] && !contains(polygons[kind],x,y,-3))outside++
      for(const channel of [0,1,2,3]){
        const expected=(premultiplied(full,at,channel)+premultiplied(clear,at,channel))/2
        maxMidpointError=Math.max(maxMidpointError,Math.abs(premultiplied(half,at,channel)-expected))
      }
    }
    const point=(Math.floor(220*height/448)*width+Math.floor(15*width/640))*4
    return {width,height,changed,outside,unchangedOpaque,maxMidpointError,overlap:pixels.map(raster=>raster[point+3])}
  },{captures:[full,half,clear],kind,polygons})
}

try {
  const parent=await journal()
  const [line]=await Promise.race([once(messages,"line"),complete.then(code=>{
    throw Error("The QA fixture exited before Connect Game ("+code+"): "+fixtureErrors)
  })])
  const {path:installation,overrides}=JSON.parse(line)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const legacy=await record()
  assert.equal(JSON.parse(legacy).originals[backdrop],undefined)
  assert.equal(JSON.parse(legacy).originals[backdropImage],undefined)
  page=await editor.launch(profile)
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  assert.deepEqual(await record(),legacy)
  await chooseZoom(page,50)
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()

  async function opacity(value) {
    await search().fill("Opacity")
    await input().waitFor()
    assert.match(await row().innerText(),/%/u)
    await until(async()=>await input().inputValue()===String(value),"effective Opacity "+value)
  }

  async function paint(condition,description) {
    return until(async()=>{
      const current=await sample()
      return condition(current.hash) && current
    },description)
  }

  let canonicalOriginals
  async function edit(owner,label,perform,value,cursorDelta=1) {
    evidence.step=owner+" "+label
    const before=JSON.parse(await record())
    const expected={...before.overrides}
    if(value===undefined)delete expected[owner]
    else expected[owner]={[field]:value}
    await perform()
    const state=await until(async()=>{
      const next=JSON.parse(await record())
      assert.ok(next.revision<=before.revision+1,"More than one transaction for "+label)
      return next.revision===before.revision+1 && next
    },label)
    assert.equal(state.cursor,before.cursor+cursorDelta)
    // Runtime edits publish the journal revision, including any intervening editor-only entries.
    assert.equal(state.runtimeRevision,state.revision)
    assert.equal(state.originals[owner][field],1)
    if(!canonicalOriginals){
      // The first edit publishes the upgraded source baselines from this legacy fixture.
      canonicalOriginals=state.originals
      assert.equal(canonicalOriginals[backdrop]["layout.x"],0)
      assert.equal(canonicalOriginals[backdrop]["layout.y"],0)
      assert.equal(canonicalOriginals[backdrop]["layout.placement"],1)
    }
    assert.deepEqual(state.originals,canonicalOriginals)
    assert.deepEqual(state.overrides,expected)
    assert.deepEqual(state.editor??{},before.editor??{})
    assert.deepEqual(state.project??{},before.project??{})
    evidence.checks.push({owner,label,revision:state.revision,cursor:state.cursor,value:value??1})
  }

  const select=async owner=>{
    await tree(owner).click()
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  }
  const setOpacity=async value=>{
    await input().fill(value)
    await input().press("Enter")
  }
  async function inspectSourcePlacement(){
    await search().fill("Placement")
    const placement=panel().getByRole("combobox",{name:"Placement",exact:true})
    assert.equal((await placement.innerText()).trim(),"Explicit")
    assert.ok(await placement.isDisabled())
    await search().fill("Location")
    for(const axis of ["X","Y"]){
      const coordinate=panel().getByLabel(axis,{exact:true}).and(page.locator("input"))
      assert.equal(await coordinate.inputValue(),"0")
      assert.ok(await coordinate.isEnabled())
    }
  }
  evidence.step="Inspect root placement on the fresh legacy opacity fixture"
  const probeStart=performance.now(),unchanged=await record()
  await select(backdrop);await inspectSourcePlacement()
  assert.deepEqual(await record(),unchanged)
  evidence.checks.push({id:"source-backdrop-placement",owner:backdrop,placement:"Explicit",x:0,y:0,
    fromConnectedSeconds:(performance.now()-probeStart)/1000})
  const children=[["image",backdropImage],...Object.keys(polygons).map(side=>[side,frameId(side)])]
  for(const [kind,owner] of [...children,["container",backdrop]]){
    evidence.step=owner+" select and inspect"
    if(kind==="container"){
      // Leave two translucent draws overlapping to distinguish a true group
      // composite from multiplying every child by the parent's opacity.
      for(const child of [backdropImage,frameId("left")]){
        await select(child)
        await opacity(100)
        await edit(child,"Keep translucent for group overlap",()=>setOpacity("50"),0.5)
        await opacity(50)
      }
    }
    await select(owner)
    evidence.step=owner+" inspect geometry before opacity edits"
    const togglePartLock=async value=>{
      const before=JSON.parse(await record())
      const toggle=tree(backdropImage).locator("..").getByRole("button",{name:value?/^Lock Element/:/^Unlock Element/})
      await toggle.click()
      await until(async()=>{
        const next=JSON.parse(await record())
        assert.ok(next.revision<=before.revision+1)
        if(next.revision!==before.revision+1)return false
        assert.deepEqual(next.overrides,before.overrides)
        assert.equal(next.runtimeRevision,before.runtimeRevision??before.revision)
        assert.equal(!!next.editor?.[backdropImage]?.["editor.lock"],value)
        return true
      },"Background Image lock "+value)
    }
    const movableOwner=kind==="container" || kind==="image"
    if(movableOwner){
      await inspectSourcePlacement()
      await togglePartLock(true)
      await select(owner);await search().fill("Location")
      assert.ok(await panel().getByLabel("X",{exact:true}).and(page.locator("input")).isDisabled())
    }else{
      for(const label of ["Placement","Sizing"]){
        await search().fill(label)
        await panel().getByText("No matching properties",{exact:true}).waitFor()
      }
    }
    const protectedBefore=await record()
    await surface().press("ArrowRight")
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    const {revision}=JSON.parse(protectedBefore)
    const identity=await until(()=>editor.connectionId(),"connected editor identity")
    const move={command:"move",identity,revision,element:owner,position:{x:12,y:34}}
    await assert.rejects(page.evaluate(request=>window.studio.edit(request),move),
      kind==="container"?/Unlock the Menu Backdrop and its parts/:kind==="image"?/Unlock the element or its owner/:/unavailable for the selected element/)
    assert.deepEqual(await record(),protectedBefore)
    if(movableOwner){
      await togglePartLock(false)
      await select(owner)
    }

    const before=await record()
    await opacity(100)
    const full=await sample()
    evidence.step=owner+" invalid draft"
    await input().fill("101")
    assert.equal(await input().getAttribute("aria-invalid"),"true")
    await assertFieldValidation(input(), "Enter a number from 0 to 100.")
    await input().press("Enter")
    await paint(hash=>hash===full.hash,"invalid draft leaves the full backdrop")
    assert.deepEqual(await record(),before)

    evidence.step=owner+" preview and cancel"
    await input().fill("50.4")
    const half=await paint(hash=>hash!==full.hash,"50% preview")
    assert.deepEqual(await record(),before)
    await input().press("Escape")
    await paint(hash=>hash===full.hash,"Escape restores full paint")
    await opacity(100)

    await edit(owner,"Commit zero opacity",()=>setOpacity("0"),0)
    const clear=await paint(hash=>hash!==full.hash && hash!==half.hash,"0% paint")
    await opacity(0)
    const measured=await measure([full,half,clear],kind)
    const captures=[]
    for(const [value,raster] of [[100,full],[50,half],[0,clear]]){
      const file=kind+"-"+value+".png"
      await fs.writeFile(path.join(run,file),Buffer.from(raster.png.split(",")[1],"base64"))
      captures.push({value,file,sha256:raster.hash})
    }
    evidence.checks.push({id:"opacity-composition",owner,kind,captures,...measured})
    assert.ok(measured.changed>1000 && measured.unchangedOpaque>100,JSON.stringify(measured))
    assert.equal(measured.outside,0,JSON.stringify(measured))
    assert.ok(measured.maxMidpointError<=3,JSON.stringify(measured))
    if(kind==="container"){
      assert.ok(Math.abs(measured.overlap[0]-191)<=1,JSON.stringify(measured))
      assert.ok(Math.abs(measured.overlap[1]-96)<=1,JSON.stringify(measured))
      assert.equal(measured.overlap[2],0)
    }

    await edit(owner,"Commit the canonical half opacity",()=>setOpacity("50.4"),0.5)
    await opacity(50)
    const saved=await record()
    await editor.close()
    page=await editor.launch(profile)
    await connect(page,false)
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    await opacity(50)
    await paint(hash=>hash===half.hash,"reopened half paint")
    assert.deepEqual(await record(),saved)

    await edit(owner,"Scoped Reset to Original",()=>button(row(),"Reset Opacity to Original").click(),undefined)
    await opacity(100)
    await paint(hash=>hash===full.hash,"Reset restores the initial paint")
    await edit(owner,"Undo Reset",()=>button(page,"Undo").click(),0.5,-1)
    await opacity(50)
    await paint(hash=>hash===half.hash,"Undo restores half paint")
    await edit(owner,"Redo Reset",()=>button(page,"Redo").click(),undefined)
    await opacity(100)
    await paint(hash=>hash===full.hash,"Redo restores the initial paint")
    evidence.checks.push({id:"property-observations",owner,field,verified:["control","effective-value","setter",
      "single-commit","design","preview","invalid-recovery","cancel","geometry-guard","scoped-reset",
      "sibling-preserved","undo-redo","reopen"]})
  }
  assert.deepEqual(JSON.parse(await record()).overrides,{...overrides,
    [backdropImage]:{[field]:0.5},[frameId("left")]:{[field]:0.5}})
  assert.deepEqual(await journal(),parent)
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
} catch(error) {
  evidence.failure=String(error)
  if(page && !page.isClosed())evidence.editor=await editorFailure(page)
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await complete!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
