import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],run=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"shared-image-design")
const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo",backdrop=main+"/backdrop",background=backdrop+"/image"
const owners=[main+"/entry/0",main+"/entry/1"],opacity="surface.opacity",radius="surface.radius",corner="surface.corner"
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const search=text=>page.getByLabel("Search Properties").fill(text)
const panel=()=>page.getByRole("region",{name:/^(Selected properties|Shared Design Properties)$/i})
const row=id=>panel().locator('[data-property-id="'+id+'"]')
const input=(id,label)=>row(id).getByLabel(label,{exact:true})
const pair=()=>panel().getByRole("group",{name:"Opacity and Corner Radius",exact:true})
const raster=()=>designRaster(page)
async function launch(){
  page=await editor.launch(path.join(run,"appearance-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
}
async function select(id){
  for(const parent of [backdrop,main+"/cursor"]){
    if(id.startsWith(parent+"/") && await tree(parent).getAttribute("aria-expanded")==="false")await tree(parent).locator(".disclosure").click()
  }
  await tree(id).click()
  await search("")
}
async function commit(command,action,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const state=await lease.store()
    assert.ok(state.revision<=before.revision+1)
    return state.revision===before.revision+1 && state
  },action)
  assert.deepEqual(after.originals,before.originals)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
  await until(async()=>await page.locator("canvas.design-surface").getAttribute("data-design-revision")===String(after.revision),"Paint "+action)
  evidence.checks.push({action,command,revision:after.revision})
  return after
}
async function choose(field,label,option){
  await search(label)
  const select=row(field).getByRole("combobox")
  await select.press("Enter")
  return commit("set","Choose "+option,()=>page.getByRole("option",{name:option,exact:true}).click())
}
async function checkPair(label,stack=false){
  evidence.step="Inspect both appearance values on "+label
  assert.equal(await pair().count(),1,evidence.step)
  const a=await row(opacity).boundingBox(),b=await row(radius).boundingBox()
  assert.ok(a && b && (stack?a.y+a.height<=b.y+1 && Math.abs(a.x-b.x)<=1:
    a.x+a.width<=b.x+1 && Math.abs(a.y-b.y)<=1),JSON.stringify({a,b}))
  assert.ok(await pair().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  const blend=row("surface.blend")
  assert.equal(await blend.locator("dd").innerText(),"Normal")
  assert.equal(await blend.locator("button,input,[role=combobox]").count(),0)
  const bounds=await blend.boundingBox()
  assert.ok(bounds && Math.max(a.y+a.height,b.y+b.height)<=bounds.y+1,label+" Blend follows Opacity and Corner Radius")
  evidence.checks.push({action:evidence.step,opacity:a,radius:b})
}
async function inspectBlend(owner,scope,visible=true){
  const journal=await lease.journal()
  const blend=row("surface.blend")
  for(const term of ["Blend","Blend Mode","surface.blend"]){
    evidence.step=`Inspect ${term} on ${owner} in ${scope}`
    await search(term)
    assert.equal(await blend.count(),Number(visible),evidence.step)
    if(visible){
      assert.equal(await blend.locator("dt").innerText(),"Blend")
      assert.equal(await blend.locator("dd").innerText(),"Normal")
      assert.equal(await blend.locator("button,input,select,[role=combobox],[tabindex]").count(),0)
    }
  }
  await search("")
  assert.deepEqual(await lease.journal(),journal)
  if(!visible || Array.isArray(owner))evidence.checks.push({action:"Inspect Blend applicability",owner,scope,visible})
  else evidence.checks.push({id:"property-observations",owner,field:"surface.blend",state:"normal",scope,
    verified:["control","effective-value","read-only","search","zero-writes"]})
}
async function inspectDefinition(owner){
  await select(owner)
  await tree(owner).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  const name="Blend "+owner.split("/").at(-1)
  await page.getByLabel("New Design Name").fill(name)
  const saved=await commit("shared-create","Capture "+name,()=>button(page,"Create Shared Design").click())
  await button(page,"Edit Shared").click()
  await inspectBlend(saved.history.at(-1).element,"shared-definition")
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
async function capture(){
  const original=(await panel().boundingBox()).width,bytes=await lease.journal()
  const disclosure=button(panel(),"Individual Corners")
  async function checkCompoundStyle(theme,width){
    const style=await disclosure.evaluate(node=>{
      const trigger=getComputedStyle(node),summary=getComputedStyle(node.querySelector(".property-summary"))
      const reference=document.createElement("span")
      reference.style.cssText="position:fixed;visibility:hidden;border-top:1px solid"
      document.body.append(reference)
      const expectedSummaryBorder=parseFloat(getComputedStyle(reference).borderTopWidth)*devicePixelRatio
      reference.remove()
      return {border:trigger.borderTopWidth,summaryBorder:summary.borderTopWidth,summaryBorderStyle:summary.borderTopStyle,
        summaryBorderPhysical:parseFloat(summary.borderTopWidth)*devicePixelRatio,expectedSummaryBorder,dpr:devicePixelRatio,
        outline:trigger.outlineStyle,shadow:trigger.boxShadow,keyboard:node.matches(":focus-visible"),
        labelDecoration:getComputedStyle(node.firstElementChild).textDecorationLine}
    })
    assert.equal(style.border,"0px")
    assert.equal(style.summaryBorderStyle,"solid")
    assert.ok(style.expectedSummaryBorder>0 && Math.abs(style.summaryBorderPhysical-style.expectedSummaryBorder)<0.01,
      "The summary border matches a one-CSS-pixel border at the current scale: "+JSON.stringify(style))
    assert.equal(style.outline,"none")
    assert.equal(style.shadow,"none")
    assert.ok(style.keyboard,"The keyboard toggle keeps visible focus")
    assert.equal(style.labelDecoration,"underline")
    evidence.checks.push({action:"Keyboard disclosure focus without an outer border",theme,width,...style})
  }
  async function resize(width){
    const current=(await panel().boundingBox()).width
    if(Math.abs(current-width)<=1)return
    const handle=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=handle.x+handle.width/2,y=handle.y+handle.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+current-width,y,{steps:8})
    await page.mouse.up()
    await until(async()=>Math.abs((await panel().boundingBox()).width-width)<=1,"Resize Properties pane")
  }
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    for(const width of [520,320,224]){
      await resize(width)
      await checkPair(theme+" "+width,width===224)
      const blend=await row("surface.blend").boundingBox(),box=await pair().boundingBox()
      assert.ok(box.y+box.height<=blend.y+1)
      assert.equal(await row("surface.blend").locator("dd").innerText(),"Normal")
      await panel().screenshot({path:path.join(run,`appearance-${theme.toLowerCase()}-${width}.png`)})
      assert.equal(await readCornerSummary(),"Uniform · 0 px")
      await openCorners()
      const paneBox=await panel().boundingBox()
      const corners=[]
      for(const key of cornerFields){
        const box=await row(key).boundingBox()
        assert.ok(box && box.x>=paneBox.x-1 && box.x+box.width<=paneBox.x+paneBox.width+1)
        const presentation=await row(key).evaluate(node=>{
          const label=node.querySelector("label").getBoundingClientRect()
          const field=node.querySelector(".property-value-action").getBoundingClientRect()
          return label.bottom<=field.top && Math.abs(label.left-field.left)<=1
        })
        assert.ok(presentation,"Corner label above its editor")
        corners.push(box.x)
      }
      assert.equal(new Set(corners.map(Math.round)).size,width===520?4:width===320?2:1)
      assert.ok(await panel().evaluate(node=>node.scrollWidth<=node.clientWidth+1))
      await panel().screenshot({path:path.join(run,`individual-corners-${theme.toLowerCase()}-${width}.png`)})
      await disclosure.press("Space")
      await row(cornerFields[0]).waitFor({state:"hidden"})
      await checkCompoundStyle(theme,width)
      if(width===320)await disclosure.screenshot({path:path.join(run,`corners-focused-${theme.toLowerCase()}.png`)})

    }
  }
  await resize(520)
  await search("Top Left Radius")
  await row(cornerFields[0]).waitFor()
  const filtered=await row(cornerFields[0]).evaluate(node=>({
    field:node.getBoundingClientRect().width,
    group:node.closest(".property-grid-edges").getBoundingClientRect().width,
  }))
  assert.ok(Math.abs(filtered.field-filtered.group)<=1,"A filtered corner uses the available group width")
  evidence.checks.push({action:"A filtered corner fills its row",...filtered})
  await search("Appearance")
  await resize(original)
  assert.deepEqual(await lease.journal(),bytes)
}
const cornerLabels=["Top Left Radius","Top Right Radius","Bottom Right Radius","Bottom Left Radius"]
const cornerFields=["surface.radiusTopLeft","surface.radiusTopRight","surface.radiusBottomRight","surface.radiusBottomLeft"]
async function readCornerSummary(){
  return button(panel(),"Individual Corners").evaluate(node=>document.getElementById(node.getAttribute("aria-describedby"))?.innerText)
}
async function measureNumber(field,label){
  return input(field,label).evaluate(node=>{
    const style=getComputedStyle(node)
    return {weight:Number(style.fontWeight),fontSize:style.fontSize,height:node.getBoundingClientRect().height}
  })
}
async function openCorners(){
  const disclosure=button(panel(),"Individual Corners")
  evidence.step="Open Individual Corners on a rounded selection"
  assert.equal(await disclosure.count(),1,evidence.step)
  if(await disclosure.getAttribute("aria-expanded")!=="true")await disclosure.press("Space")
  for(const [index,id] of cornerFields.entries()){
    await input(id,cornerLabels[index]).waitFor()
    assert.equal(await row(id).locator("label").innerText(),cornerLabels[index].replace(" Radius",""))
  }
}
async function cornerPixels(){
  const bytes=await page.locator("canvas.design-surface").evaluate(node=>{
    const context=node.getContext("2d"),x=node.height/480,y=node.height/448
    return [[160,180],[456,180],[456,244],[160,244],[276,207]].map(([left,top])=>Array.from(
      context.getImageData(Math.round(node.width/2+(left-320)*x),Math.round(top*y),Math.round(24*x),Math.round(24*y)).data))
  })
  return bytes.map(sample=>createHash("sha256").update(Buffer.from(sample)).digest("hex"))
}
async function checkSourceBlend(background){
  async function colour(id,rgba){
    await select(id);await search("Fill Colour")
    await button(row("surface.color"),"Fill Colour").click()
    const hex=page.locator('[data-slot="color-picker-panel"]:visible').getByRole("textbox",{name:"Hex",exact:true})
    await hex.fill(rgba.map(channel=>channel.toString(16).padStart(2,"0")).join(""))
    await commit("set","Set RGBA "+rgba,()=>hex.press("Enter"))
    if(await hex.isVisible())await hex.press("Escape")
  }
  const sample=()=>page.locator("canvas.design-surface").evaluate(node=>Array.from(node.getContext("2d").getImageData(
    Math.round(node.width/2),Math.round(224*node.height/448),1,1).data))
  const light=[232,224,208,255],dark=[24,32,48,255],over=[228,50,142,128]
  await colour(background,light)
  assert.deepEqual(await sample(),light)
  await select(main);await button(page,"Add Element").click()
  const added=await commit("insert","Add overlapping Container",()=>elementOption(page,"Container").click())
  const foreground=added.history.at(-1).element
  await select(foreground)
  await inspectBlend(foreground,"instance",false)
  await tree(background).click({modifiers:["Control"]})
  await inspectBlend([foreground,background],"selection",false)
  await select(foreground);await search("Location")
  for(const [axis,value] of [["X",160],["Y",180]]){
    const input=panel().getByLabel(axis,{exact:true})
    await input.fill(String(value))
    await commit("set","Place overlapping Container "+axis,()=>input.press("Enter"))
  }
  await choose("surface.fill","Fill Style","Solid")
  await colour(foreground,over)
  for(const [index,base] of [light,dark].entries()){
    if(index)await colour(background,base)
    await select(foreground)
    await inspectBlend(foreground,"instance")
    const pixel=await sample()
    const expected=base.map((c,i)=>i===3?255:Math.round((over[i]*over[3]+c*(255-over[3]))/255))
    assert.ok(pixel.every((channel,i)=>Math.abs(channel-expected[i])<=1),JSON.stringify({base,over,expected,pixel}))
    evidence.checks.push({action:"Compare source-over paint",base,over,expected,pixel})
  }
  await tree(background).click({modifiers:["Control"]})
  await inspectBlend([foreground,background],"selection")
  await inspectDefinition(foreground)
}
async function checkContainerCorners(){
  await select(main)
  await button(page,"Add Element").click()
  const added=await commit("insert","Add a rectangular Container",()=>elementOption(page,"Container").click())
  const id=added.history.at(-1).element
  await select(id)
  await search("Location")
  for(const [label,value] of [["X","160"],["Y","180"]]){
    const field=panel().getByLabel(label,{exact:true})
    await field.fill(value)
    await commit("set","Place Container "+label,()=>field.press("Enter"))
  }
  await choose("surface.fill","Fill Style","Solid")
  await choose(corner,"Corner Shape","Rounded")
  await search("Appearance")
  await openCorners()
  const original=await cornerPixels()
  for(let index=0;index<cornerFields.length;index++){
    const field=cornerFields[index],label=cornerLabels[index],value=input(field,label)
    const before=await cornerPixels(),bytes=await lease.journal()
    const canvas=page.locator("canvas.design-surface")
    const frame=()=>canvas.evaluate(node=>node.toDataURL("image/png").split(",")[1])
    const previousFrame=await frame()
    evidence.step="Compare independent regions for "+label
    await value.fill("24.126")
    const preview=await until(async()=>{const sample=await cornerPixels();return sample[index]!==before[index] && sample},"Preview "+label)
    if(preview.some((hash,i)=>i!==index && hash!==before[i])){
      await fs.writeFile(path.join(run,"corner-before.png"),Buffer.from(previousFrame,"base64"))
      await fs.writeFile(path.join(run,"corner-preview.png"),Buffer.from(await frame(),"base64"))
      evidence.regionFailure={owner:id,field,index,before,preview,canvas:await canvas.evaluate(node=>({width:node.width,height:node.height})),
        values:await Promise.all(cornerFields.map((key,i)=>input(key,cornerLabels[i]).inputValue()))}
    }
    assert.deepEqual(preview.filter((_,i)=>i!==index),before.filter((_,i)=>i!==index))
    assert.deepEqual(await lease.journal(),bytes)
    const changed=await commit("set","Round only the "+label,()=>value.press("Enter"))
    assert.equal(changed.overrides[id][field],24.13)
    assert.deepEqual(await cornerPixels(),preview)
  }
  const allRounded=await cornerPixels()
  const saved=await lease.journal()
  const last=cornerFields.at(-1),label=cornerLabels.at(-1)
  await input(last,label).fill("64")
  assert.equal(await input(last,label).getAttribute("aria-invalid"),"true")
  await editor.close()
  await launch()
  await select(id)
  await search(label)
  assert.equal(await input(last,label).inputValue(),"64")
  assert.deepEqual(await lease.journal(),saved)
  assert.deepEqual(await cornerPixels(),allRounded)
  await input(last,label).press("Escape")
  await commit("reset","Reset Bottom Left Radius",()=>button(row(last),"Reset Bottom Left Radius to Creation Defaults").click())
  const restored=await cornerPixels()
  assert.equal(restored[3],original[3])
  assert.deepEqual(restored.slice(0,3),allRounded.slice(0,3))
  await commit("reset","Undo individual radius Reset",()=>button(page,"Undo").click(),-1)
  assert.deepEqual(await cornerPixels(),allRounded)
  await commit("reset","Redo individual radius Reset",()=>button(page,"Redo").click())
  assert.deepEqual(await cornerPixels(),restored)
  evidence.checks.push({action:"All four corner regions and unaffected interior",owner:id,original,allRounded,restored})
  await checkSourceBlend(id)
}
try{
  await launch()
  for(const owner of [...owners,main+"/entry/2",logo,background,...["left","top","right","bottom"].map(side=>backdrop+"/frame/"+side),
      main+"/cursor/sprite",main+"/cursor/shadow"]){
    await select(owner)
    await inspectBlend(owner,"source")
  }
  await select(main+"/heading")
  await inspectBlend(main+"/heading","source",false)
  await tree(owners[0]).click({modifiers:["Control"]})
  await inspectBlend([main+"/heading",owners[0]],"selection",false)
  await select(logo)
  await search("Appearance")
  assert.equal(await row(radius).count(),0)
  await choose(corner,"Corner Shape","Rounded")
  await search("Appearance")
  await capture()
  const bytesBeforeDisclosure=await lease.journal()
  await openCorners()
  assert.deepEqual(await lease.journal(),bytesBeforeDisclosure)
  assert.deepEqual(await Promise.all(cornerFields.map((field,i)=>input(field,cornerLabels[i]).inputValue())),["0","0","0","0"])

  const square=input(cornerFields[2],cornerLabels[2])
  const originalStyle=await measureNumber(cornerFields[2],cornerLabels[2])
  assert.equal(originalStyle.weight,400,"An inherited corner value has regular weight")
  await square.fill("0.00")
  const pinnedSquare=await commit("set","Pin a square corner at the displayed uniform value",()=>square.press("Enter"))
  assert.equal(pinnedSquare.overrides[logo][cornerFields[2]],0)
  assert.equal(await readCornerSummary(),"Bottom Right 0 px · Other corners 0 px")
  const pinnedStyle=await measureNumber(cornerFields[2],cornerLabels[2])
  assert.ok(pinnedStyle.weight>=600,"An explicitly pinned zero is visibly modified")
  assert.equal(pinnedStyle.fontSize,originalStyle.fontSize)
  assert.equal(pinnedStyle.height,originalStyle.height)
  assert.deepEqual(await measureNumber(cornerFields[0],cornerLabels[0]),originalStyle)
  await commit("reset","Release the square corner pin",()=>button(row(cornerFields[2]),"Reset Bottom Right Radius to Original").click())
  assert.deepEqual(await measureNumber(cornerFields[2],cornerLabels[2]),originalStyle)
  evidence.checks.push({action:"Equal-value corner pin and reset preserve control size and independent sibling weight",originalStyle,pinnedStyle})
  const before=await lease.journal(),stock=await raster()
  await input(opacity,"Opacity").fill("64")
  await until(async()=>await raster()!==stock,"Opacity draft paints the logo")
  await input(opacity,"Opacity").press("Escape")
  await until(async()=>await raster()===stock,"Escape restores source logo")
  assert.deepEqual(await lease.journal(),before)
  await input(opacity,"Opacity").fill("64")
  const faded=await commit("set","Save 64 percent opacity",()=>input(opacity,"Opacity").press("Enter"))
  assert.equal(faded.overrides[logo][opacity],0.64)
  await input(radius,"Corner Radius").fill("9999")
  assert.equal(await input(radius,"Corner Radius").getAttribute("aria-invalid"),"true")
  await input(radius,"Corner Radius").press("ArrowLeft")
  assert.equal(await input(radius,"Corner Radius").inputValue(),"9999","The focus check preserves the invalid draft")
  const invalidFocus=await input(radius,"Corner Radius").evaluate(el=>{
    const group=el.closest('[data-slot="number-field-group"]')
    const spread=control=>Math.max(0,...Array.from(getComputedStyle(control).boxShadow.matchAll(/0px 0px 0px ([\d.]+)px/g),match=>Number(match[1])))
    const forced=matchMedia("(forced-colors: active)").matches
    // Compare resolved widths at the current Windows scale, including fractional DPI.
    const reference=document.createElement("span")
    reference.style.cssText="position:fixed;visibility:hidden;outline:1px solid"
    document.body.append(reference)
    const expectedOutline=getComputedStyle(reference).outlineWidth
    reference.remove()
    const style=getComputedStyle(group)
    return {keyboard:el.matches(":focus-visible"),forced,groupSpread:spread(group),inputSpread:spread(el),
      outline:style.outlineStyle,outlineWidth:style.outlineWidth,expectedOutline}
  })
  assert.equal(invalidFocus.keyboard,true)
  assert.equal(invalidFocus.inputSpread,0)
  if(invalidFocus.forced){
    assert.equal(invalidFocus.outline,"solid")
    assert.equal(invalidFocus.outlineWidth,invalidFocus.expectedOutline)
  }else assert.equal(invalidFocus.groupSpread,1)
  evidence.checks.push({action:"Invalid Corner Radius has one keyboard focus indicator on the numeric group",...invalidFocus})
  const saved=await lease.journal()
  await editor.close()
  await launch()
  await select(logo)
  await search("Appearance")
  assert.equal(await input(radius,"Corner Radius").inputValue(),"9999")
  assert.deepEqual(await lease.journal(),saved)
  await input(radius,"Corner Radius").press("Escape")
  await input(radius,"Corner Radius").fill("15.126")
  const rounded=await commit("set","Save rounded radius",()=>input(radius,"Corner Radius").press("Enter"))
  assert.equal(rounded.overrides[logo][radius],15.13)
  const roundedPixels=await raster()
  await commit("reset","Reset only opacity",()=>button(row(opacity),"Reset Opacity to Original").click())
  assert.equal((await lease.store()).overrides[logo][radius],15.13)
  await commit("reset","Undo opacity Reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await raster(),roundedPixels)
  await commit("reset","Redo opacity Reset",()=>button(page,"Redo").click())
  assert.equal((await lease.store()).overrides[logo][opacity],undefined)
  assert.equal((await lease.store()).overrides[logo][radius],15.13)
  await commit("reset","Recover the faded logo",()=>button(page,"Undo").click(),-1)
  assert.equal(await raster(),roundedPixels)
  await select(background)
  await choose(corner,"Corner Shape","Rounded")
  await tree(logo).click({modifiers:["Control"]})
  await search("Appearance")
  await checkPair("mixed Image selection")
  assert.equal(await input(radius,"Corner Radius").getAttribute("placeholder"),"Mixed")
  await openCorners()
  assert.equal(await input(cornerFields[0],cornerLabels[0]).getAttribute("placeholder"),"Mixed")
  assert.equal(await readCornerSummary(),"Uniform · Mixed")
  await input(cornerFields[0],cornerLabels[0]).fill("0")
  const pinned=await commit("set","Keep the top left square on both Images",()=>input(cornerFields[0],cornerLabels[0]).press("Enter"))
  for(const id of [logo,background])assert.equal(pinned.overrides[id][cornerFields[0]],0)
  assert.equal(await readCornerSummary(),"Top Left 0 px · Other corners Mixed")
  for(const owner of owners){
    await select(owner)
    await choose("button.treatment","Button Style","Filled")
  }
  await select(owners[0])
  await tree(owners[1]).click({modifiers:["Control"]})
  await choose(corner,"Corner Shape","Rounded")
  await search("Appearance")
  await checkPair("source Button selection")
  await input(radius,"Corner Radius").fill("4.126")
  const changed=await commit("set","Round both content-sized Buttons",()=>input(radius,"Corner Radius").press("Enter"))
  for(const owner of owners)assert.equal(changed.overrides[owner][radius],4.13)
  await select(owners[0])
  await search("Appearance")
  await checkPair("rounded Button")
  await tree(owners[0]).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  const name="Shared Button corners"
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("shared-create","Capture rounded Button",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  await button(page,"Return to Properties").click()
  const peer=main+"/entry/2"
  await select(peer)
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("shared-apply","Link Button",()=>button(page,"Apply Shared Design").click())
  await button(page,"Edit Shared").click()
  await inspectBlend(design,"shared-definition")
  await search("Appearance")
  await checkPair("shared Button definition")
  assert.equal(await readCornerSummary(),"Uniform · 4.13 px")
  const sharedBefore=await raster()
  await input(radius,"Corner Radius").fill("5.5")
  const sharedPreview=await until(async()=>{const painted=await raster();return painted!==sharedBefore && painted},"Preview linked Button radius")
  const definition=await commit("shared-set","Edit shared radius",()=>input(radius,"Corner Radius").press("Enter"))
  assert.equal(definition.sharedDesigns[design].fields[radius],5.5)
  assert.equal(await readCornerSummary(),"Uniform · 5.5 px")
  assert.equal(definition.overrides[peer][radius],undefined)
  assert.equal(await raster(),sharedPreview)
  await commit("shared-reset","Reset shared radius",()=>button(row(radius),"Reset Corner Radius to Creation Defaults").click())
  assert.equal((await lease.store()).sharedDesigns[design].fields[radius],4.13)
  assert.equal(await raster(),sharedBefore)
  await openCorners()
  const sharedCorner=input(cornerFields[1],cornerLabels[1])
  assert.equal(await sharedCorner.inputValue(),"4.13")
  await sharedCorner.fill("0")
  const pinnedDefinition=await commit("shared-set","Square the linked Button top right",()=>sharedCorner.press("Enter"))
  assert.equal(pinnedDefinition.sharedDesigns[design].fields[cornerFields[1]],0)
  assert.equal(pinnedDefinition.sharedDesigns[design].fields[radius],4.13)
  await commit("shared-reset","Restore linked top right inheritance",()=>button(row(cornerFields[1]),"Reset Top Right Radius to Creation Defaults").click())
  assert.equal(await sharedCorner.inputValue(),"4.13")
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  await checkContainerCorners()
  await inspectDefinition(logo)
  await inspectDefinition(backdrop+"/frame/left")
  for(const field of [opacity,radius])evidence.checks.push({id:"property-observations",owner:logo,field,state:"normal",scope:"instance",
    verified:field===opacity?["control","setter","preview","cancel","single-commit","scoped-reset","undo-redo"]:["control","setter","single-commit","invalid-recovery"]})
  delete evidence.step
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(run,"appearance-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
