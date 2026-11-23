import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createHash} from "node:crypto"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button, chooseZoom, connect, editorFailure, journal, stoppedEditor, until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output)
const profile=path.join(run,"image-resources-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),
  run,"main-menu-image-resources"],{windowsHide:true})
const complete=once(fixture,"close").then(([code])=>code)
const messages=createInterface({input:fixture.stdout})
let fixtureErrors="",page
fixture.stderr.setEncoding("utf8").on("data",data=>{fixtureErrors+=data})
const main="MENUPAGE_START_MENU", backdrop=main+"/backdrop"
const logo=main+"/image/vc_logo", background=backdrop+"/image"
const imageFields={
  [logo]:"sp.menu.logo.texture",
  [background]:"sp.backdrop.image.texture",
}
const mask="image.mask"
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const combo=label=>panel().getByRole("combobox",{name:label,exact:true})
const option=label=>page.getByRole("option",{name:label,exact:true})
const size=()=>panel().locator('[data-property-id="source.rasterSize"] dd')
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const sha=bytes=>createHash("sha256").update(bytes).digest("hex")

async function sample() {
  const png=await canvas().evaluate(node=>node.toDataURL("image/png"))
  const bytes=Buffer.from(png.split(",")[1],"base64")
  return {png,bytes,hash:sha(bytes)}
}

async function logoDifference(before,after) {
  return page.evaluate(async({before,after})=>{
    const read=async src=>{
      const image=new Image()
      image.src=src
      await image.decode()
      const context=new OffscreenCanvas(image.width,image.height).getContext("2d")
      context.drawImage(image,0,0)
      return context.getImageData(0,0,image.width,image.height)
    }
    const [a,b]=await Promise.all([read(before),read(after)])
    const {width,height}=a
    const left=width*42.5/640,top=height*8/448
    let changed=0,outside=0
    for(let at=0;at<a.data.length;at+=4){
      if([0,1,2,3].every(i=>a.data[at+i]===b.data[at+i]))continue
      changed++
      const x=(at/4)%width,y=Math.floor(at/4/width)
      if(x<left-2 || x>left+130*height/480+2 || y<top-2 || y>top+130*height/448+2)outside++
    }
    return {changed,outside}
  },{before:before.png,after:after.png})
}

try {
  const parent=await journal()
  const [line]=await Promise.race([once(messages,"line"),complete.then(code=>{
    throw Error("The QA fixture exited before Connect Game ("+code+"): "+fixtureErrors)
  })])
  const {path:installation}=JSON.parse(line)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()
  async function launch(first=false) {
    page=await editor.launch(profile)
    if(first)await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false)
    if(first)await chooseZoom(page,50)
    const expand=button(page,"Expand output dock")
    if(await expand.isVisible())await expand.click()
  }
  async function select(owner) {
    if(owner===background && await tree(backdrop).getAttribute("aria-expanded")==="false")
      await tree(backdrop).locator(".disclosure").click()
    await tree(owner).click()
    await search().fill("Image Resource")
  }
  async function expectSize(expected) {
    await until(async()=>await size().textContent()===expected,expected+" connected source size")
  }
  async function expectValue(label,expected) {
    await until(async()=>await combo(label).inputValue()===expected,label+" displays "+expected)
  }
  async function waitPaint(expected,label) {
    await until(async()=>(await sample()).hash===expected.hash,label)
  }
  async function open(label,firstOption) {
    await combo(label).click()
    if(await combo(label).getAttribute("aria-expanded")!=="true")await combo(label).press("ArrowDown")
    await option(firstOption).waitFor({state:"visible"})
  }
  async function one(owner,field,value,action,delta=1) {
    const before=await state()
    const expected=structuredClone(before.overrides)
    expected[owner]??={}
    if(value===undefined)delete expected[owner][field]
    else expected[owner][field]=value
    if(!Object.keys(expected[owner]).length)delete expected[owner]
    evidence.step=owner+" "+field+" revision "+(before.revision+1)
    await action()
    const after=await until(async()=>{
      const current=await state()
      assert.ok(current.revision<=before.revision+1)
      return current.revision===before.revision+1 && current
    },evidence.step)
    assert.equal(after.cursor,before.cursor+delta)
    assert.equal(after.runtimeRevision,before.runtimeRevision+1)
    assert.deepEqual(after.overrides,expected)
    assert.deepEqual(after.editor??{},before.editor??{})
    assert.deepEqual(after.project??{},before.project??{})
    // The file is published before the edit IPC returns. Observe Studio's
    // history acknowledgement before sending another guarded command.
    const event=after.history[Math.min(before.cursor,after.cursor)]
    await page.getByRole("list",{name:"Edit transactions"})
      .locator('li[data-revision="'+event.revision+'"][data-applied="'+(delta>0)+'"]')
      .waitFor({state:"attached"})
    return after
  }
  async function choose(owner,label,field,name,value) {
    await open(label,name)
    return one(owner,field,value,()=>option(name).click())
  }
  async function keyboardChoose(owner,label,field,name,value) {
    const input=combo(label)
    await input.fill(name)
    const target=option(name)
    await target.waitFor({state:"visible"})
    const targetId=await target.getAttribute("id")
    if(await input.getAttribute("aria-activedescendant")!==targetId)await input.press("ArrowDown")
    await until(async()=>await input.getAttribute("aria-activedescendant")===targetId,"keyboard highlight "+name)
    assert.equal(await input.inputValue(),name,"preview preserves the search query")
    return one(owner,field,value,()=>input.press("Enter"))
  }
  async function reject(owner,field,value,expected,command="set") {
    const before=await record()
    const request={command,element:owner,field,value,revision:JSON.parse(before).revision,
      identity:await until(()=>editor.connectionId(),"connected authoring owner")}
    await assert.rejects(page.evaluate(request=>window.studio.edit(request),request),expected)
    assert.deepEqual(await record(),before)
    evidence.checks.push({id:"image-resource-rejection",owner,field,value,command})
  }
  async function save(label,raster) {
    const png=label+".png"
    await fs.writeFile(path.join(run,png),raster.bytes)
    return {path:png,sha256:raster.hash}
  }

  evidence.step="connect legacy resource baselines"
  await launch(true)
  assert.deepEqual(await record(),pristine)
  await select(logo)
  await expectSize("256 × 256")
  await expectValue("Image","Vice City Logo")
  await expectValue("Mask","Vice City Logo Mask")
  const stock=await sample()
  await open("Image","Background")
  assert.equal(await option("Background").getAttribute("aria-disabled"),"true")
  await combo("Image").press("Escape")
  await reject(logo,imageFields[logo],"FRONTEN1/background",/mask must match/)
  await reject(logo,mask,"FRONTEN1/mousea",/mask must match/)
  await reject(logo,imageFields[logo],"FRONTEN1/vc_logom",/compatible image or mask/)
  await reject(logo,mask,"../mousea",/compatible image or mask/)
  await open("Mask","No Mask")
  assert.equal(await option("Mouse Mask").getAttribute("aria-disabled"),"true")
  await option("No Mask").hover()
  await waitPaint(stock,"optional mask preview kept the stock raster alpha")
  await combo("Mask").press("Escape")
  await expectValue("Mask","Vice City Logo Mask")
  assert.deepEqual(await record(),pristine)
  const cleared=await choose(logo,"Mask",mask,"No Mask",null)
  assert.equal(cleared.history.at(-1).after[mask],null)
  await expectValue("Mask","No Mask")
  await waitPaint(stock,"clearing own mask retains the decoded alpha")
  const clearBytes=await record()

  evidence.step="preview and cancel a replacement in Design"
  await open("Image","Background")
  await option("Background").hover()
  await expectSize("512 × 512")
  const preview=await until(async()=>{
    const current=await sample()
    return current.hash!==stock.hash && current
  },"actual Design replacement preview")
  assert.deepEqual(await record(),clearBytes)
  await combo("Image").press("Escape")
  await expectSize("256 × 256")
  await expectValue("Image","Vice City Logo")
  await waitPaint(stock,"Escape restored stock pixels")
  assert.deepEqual(await record(),clearBytes)
  await choose(logo,"Image",imageFields[logo],"Background","FRONTEN1/background")
  await expectSize("512 × 512")
  await waitPaint(preview,"committed replacement matches the preview")
  const difference=await logoDifference(stock,preview)
  assert.ok(difference.changed>500)
  assert.equal(difference.outside,0)
  evidence.checks.push({id:"image-resource-raster",owner:logo,...difference,
    original:await save("logo-stock",stock),replacement:await save("logo-background",preview)})

  await search().fill("Crop Width")
  const width=panel().getByLabel("Crop Width",{exact:true})
  await until(async()=>await width.inputValue()==="512","replacement default crop")
  await one(logo,"image.cropWidth",400,async()=>{await width.fill("400");await width.press("Enter")})
  await reject(logo,imageFields[logo],undefined,/must fit within the source width/,"reset")
  await reject(logo,imageFields[logo],"FRONTEN1/mouse",/must fit within the source width/)
  await one(logo,"image.cropWidth",undefined,()=>button(page,"Undo").click(),-1)
  await waitPaint(preview,"Undo returned to the full replacement raster")

  await search().fill("Image Resource")
  await one(logo,imageFields[logo],undefined,()=>button(panel(),"Reset Image to Original").click())
  await waitPaint(stock,"scoped Image reset retained the cleared mask and destination")
  await one(logo,imageFields[logo],"FRONTEN1/background",()=>button(page,"Undo").click(),-1)
  await waitPaint(preview,"Undo restored the replacement")
  await one(logo,imageFields[logo],undefined,()=>button(page,"Redo").click())
  await waitPaint(stock,"Redo restored stock artwork")
  await keyboardChoose(logo,"Image",imageFields[logo],"Mouse","FRONTEN1/mouse")
  await expectSize("32 × 32")
  const mouse=await until(async()=>{
    const current=await sample()
    return current.hash!==stock.hash && current
  },"Mouse in the logo destination")
  const mouseDiff=await logoDifference(stock,mouse)
  assert.ok(mouseDiff.changed>300)
  assert.equal(mouseDiff.outside,0)
  await choose(logo,"Mask",mask,"Mouse Mask","FRONTEN1/mousea")
  await waitPaint(mouse,"Mouse Mask reused the selected Mouse raster alpha")
  const saved=await record()
  await editor.close()
  await launch()
  await search().fill("Image Resource")
  await expectValue("Image","Mouse")
  await expectValue("Mask","Mouse Mask")
  await expectSize("32 × 32")
  await waitPaint(mouse,"reopened logo assignment")
  assert.deepEqual(await record(),saved)
  await reject(logo,mask,undefined,/mask must match/,"reset")
  await choose(logo,"Mask",mask,"No Mask",null)
  await one(logo,imageFields[logo],undefined,()=>button(panel(),"Reset Image to Original").click())
  await one(logo,mask,undefined,()=>button(panel(),"Reset Mask to Original").click())
  await expectValue("Mask","Vice City Logo Mask")
  await waitPaint(stock,"mask reset did not double embedded alpha")
  await one(logo,mask,null,()=>button(page,"Undo").click(),-1)
  await expectValue("Mask","No Mask")
  await waitPaint(stock,"Undo kept the embedded alpha")
  await one(logo,mask,undefined,()=>button(page,"Redo").click())
  await expectValue("Mask","Vice City Logo Mask")

  await select(background)
  await expectSize("512 × 512")
  await expectValue("Mask","No Mask")
  const backgroundBaseline=await record()
  await open("Image","Vice City Logo")
  await option("Vice City Logo").hover()
  await expectSize("256 × 256")
  const backdropDraft=await until(async()=>{
    const current=await sample()
    return current.hash!==stock.hash && current
  },"backdrop assignment preview")
  await combo("Image").press("Escape")
  await expectSize("512 × 512")
  await waitPaint(stock,"backdrop preview cancelled")
  assert.deepEqual(await record(),backgroundBaseline)
  await reject(background,imageFields[background],"FRONTEN1/vc_logom",/compatible image or mask/)
  await choose(background,"Image",imageFields[background],"Vice City Logo","FRONTEN1/vc_logo")
  await expectSize("256 × 256")
  const authored=await until(async()=>{
    const current=await sample()
    return current.hash!==stock.hash && current
  },"connected background replacement")
  assert.equal(authored.hash,backdropDraft.hash)
  await reject(background,mask,"FRONTEN1/mousea",/mask must match/)
  const maskDraftBaseline=await record()
  await open("Mask","Vice City Logo Mask")
  assert.equal(await option("Mouse Mask").getAttribute("aria-disabled"),"true")
  await option("Vice City Logo Mask").hover()
  await waitPaint(authored,"mask draft used source alpha once")
  await combo("Mask").press("Escape")
  await expectValue("Mask","No Mask")
  assert.deepEqual(await record(),maskDraftBaseline)
  await choose(background,"Mask",mask,"Vice City Logo Mask","FRONTEN1/vc_logom")
  await waitPaint(authored,"assignment reused embedded alpha")
  await one(background,mask,undefined,()=>button(panel(),"Reset Mask to Original").click())
  await waitPaint(authored,"mask reset used the source's own alpha")
  await one(background,mask,"FRONTEN1/vc_logom",()=>button(page,"Undo").click(),-1)
  await waitPaint(authored,"mask Undo preserved the raster")
  await one(background,mask,undefined,()=>button(page,"Redo").click())
  await waitPaint(authored,"mask Redo preserved the raster")
  await choose(background,"Mask",mask,"Vice City Logo Mask","FRONTEN1/vc_logom")
  await choose(background,"Mask",mask,"No Mask",undefined)
  await waitPaint(authored,"explicit clear used the source's own alpha")
  const backgroundSaved=await record()
  await editor.close()
  await launch()
  await search().fill("Image Resource")
  await expectValue("Image","Vice City Logo")
  await expectValue("Mask","No Mask")
  await expectSize("256 × 256")
  await waitPaint(authored,"background assignment reopened")
  assert.deepEqual(await record(),backgroundSaved)
  await one(background,imageFields[background],undefined,()=>button(panel(),"Reset Image to Original").click())
  await waitPaint(stock,"background scoped Reset")
  await one(background,imageFields[background],"FRONTEN1/vc_logo",()=>button(page,"Undo").click(),-1)
  await waitPaint(authored,"background Undo")
  await one(background,imageFields[background],undefined,()=>button(page,"Redo").click())
  await waitPaint(stock,"background Redo")
  await keyboardChoose(background,"Image",imageFields[background],"Mouse","FRONTEN1/mouse")
  await expectSize("32 × 32")
  const mouseBackdrop=await until(async()=>{
    const current=await sample()
    return current.hash!==stock.hash && current
  },"Mouse on the backdrop")
  assert.notEqual(mouseBackdrop.hash,authored.hash)
  await choose(background,"Mask",mask,"Mouse Mask","FRONTEN1/mousea")
  await waitPaint(mouseBackdrop,"background Mouse Mask applied the existing embedded alpha once")
  await choose(background,"Mask",mask,"No Mask",undefined)
  await choose(background,"Image",imageFields[background],"Background",undefined)
  await waitPaint(stock,"original background through the picker")
  evidence.checks.push({id:"image-resource-raster",owner:background,
    logo:await save("background-logo",authored),mouse:await save("background-mouse",mouseBackdrop)})

  for(const owner of [logo,background]){
    for(const [field,options] of [[imageFields[owner],["FRONTEN1/background","FRONTEN1/vc_logo","FRONTEN1/mouse"]],
      [mask,["No Mask","FRONTEN1/vc_logom","FRONTEN1/mousea"]]]){
      evidence.checks.push({id:"property-observations",owner,field,listedOptions:options,options,
        verified:["control","effective-value","setter","design","invalid-recovery","preview","cancel","single-commit",
          "scoped-reset","sibling-preserved","undo-redo","reopen"]})
    }
  }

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
