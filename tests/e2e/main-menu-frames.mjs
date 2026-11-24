import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {once} from "node:events"
import fs from "node:fs/promises"
import path from "node:path"
import {createInterface} from "node:readline"
import {fileURLToPath} from "node:url"
import {button,connect,designRaster,editorFailure,expectedNumber,journal,profileEditorStep,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2], run=path.dirname(output)
const backdrop="MENUPAGE_START_MENU/backdrop"
const sides=["left","top","bottom","right"]
const owners=sides.map(side=>backdrop+"/frame/"+side)
const names=["Top Left","Top Right","Bottom Left","Bottom Right"]
const corners=["topLeft","topRight","bottomLeft","bottomRight"]
// Independent source oracle: the eight pinned random samples evaluated
// against MenuFrame.h, in the inspector's TL, TR, BL, BR order.
const bases=[
  [[0,0],[82,25],[0,448],[55,393]],
  [[0,0],[640,0],[82,25],[594,51]],
  [[55,393],[602,366],[0,448],[640,448]],
  [[594,51],[640,0],[602,366],[640,448]],
]
const perimeter=[1,0,2,3]
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence)
const fixture=spawn("python",[fileURLToPath(new URL("./caption-fallback-fixture.py",import.meta.url)),run,"main-menu-frames"],
  {windowsHide:true})
const done=once(fixture,"close").then(([code])=>code)
const lines=createInterface({input:fixture.stdout})
let fixtureErrors="", page
fixture.stderr.setEncoding("utf8").on("data",chunk=>{fixtureErrors+=chunk})

const tree=id=>page.locator(`[data-instance-id="${id}"]`)
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const row=field=>panel().locator(`[data-property-id="${field}"]`)
const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const palette=()=>page.locator('[data-slot="color-picker-panel"]:visible')
const hex=()=>palette().getByRole("textbox",{name:"Hex",exact:true})
const fingerprint=profileEditorStep(evidence,"Design raster fingerprint",()=>designRaster(page))
const equalRaster=(previous,label)=>until(async()=>await fingerprint()===previous,label)
const differentRaster=(previous,label,pixelsMatch=()=>true)=>until(async()=>{
  if(!await pixelsMatch())return false
  const next=await fingerprint()
  return next!==previous && next
},label)

async function paintedRaster(){
  await canvas().evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  return fingerprint()
}

function containsOpaqueColour(value){
  return canvas().evaluate((node,expected)=>{
    const pixels=node.getContext("2d").getImageData(0,0,node.width,node.height).data
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i+3]===255 && Math.abs(pixels[i]-expected[0])<=1 &&
        Math.abs(pixels[i+1]-expected[1])<=1 && Math.abs(pixels[i+2]-expected[2])<=1)return true
    }
    return false
  },value)
}

function edges(quad){
  return perimeter.map((index,i)=>{
    const [x,y]=quad[index], [xx,yy]=quad[perimeter[(i+1)%4]]
    const dx=xx-x,dy=yy-y,length=Math.hypot(dx,dy)
    return ([px,py])=>(dy*(px-x)-dx*(py-y))/length
  })
}
function covers(quads,point){
  const margin=Math.max(...quads.map(quad=>Math.min(...quad.map(distance=>distance(point)))))
  return margin>=2?1:margin<=-2?0:-1
}

function vertexMove(ownerIndex,corner,axis){
  const stock=bases.map(edges)
  const testPoints=[]
  for(let y=4;y<448;y+=8)for(let x=4;x<640;x+=8)testPoints.push([x,y])
  const before=testPoints.map(point=>covers(stock,point))
  const value=bases[ownerIndex][corner][axis]
  let best
  const offsets=ownerIndex===0 && corner===1 && axis===0?[123.456-value]:
    [20.456,-20.456,40.456,-40.456,60.456,-60.456]
  for(const offset of offsets){
    const candidate=structuredClone(bases[ownerIndex])
    const typed=value+offset, rounded=Number(expectedNumber(typed))
    candidate[corner][axis]=rounded
    const edge=edges(candidate)
    const valid=perimeter.every((index,i)=>edge[i](candidate[perimeter[(i+2)%4]])>0)
    if(!valid)continue
    const shapes=stock.map((quad,i)=>i===ownerIndex?edge:quad)
    const changed=testPoints.flatMap((point,i)=>{
      const after=covers(shapes,point)
      return before[i]>=0 && after>=0 && before[i]!==after?[{point,covered:after===1}]:[]
    })
    if(changed.length>(best?.changed.length??0))best={typed,rounded,changed}
  }
  assert.ok(best,`Missing observable move for ${ownerIndex}/${corner}/${axis}`)
  return best
}

async function pixels(points){
  return canvas().evaluate((node,points)=>{
    const ctx=node.getContext("2d")
    return points.map(([x,y])=>Array.from(ctx.getImageData(Math.floor(x*node.width/640),Math.floor(y*node.height/448),1,1).data))
  },points)
}
const black=pixel=>pixel[3]===255 && pixel.slice(0,3).every(channel=>channel===0)

try {
  const parent=await journal()
  const [message]=await Promise.race([once(lines,"line"),done.then(code=>{throw Error(`QA fixture exited ${code}: ${fixtureErrors}`)})])
  const {path:installation}=JSON.parse(message)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  const state=async()=>JSON.parse(await record())
  const pristine=await record()
  for(const owner of owners)assert.deepEqual(JSON.parse(pristine).originals[owner],{"surface.opacity":1})

  const launch=profileEditorStep(evidence,"Launch and connect",async()=>{
    page=await editor.launch(path.join(run,"frames-profile"))
    await page.getByLabel("Installation Folder").fill(installation)
    await connect(page,false,{keyboard:true})
  })
  async function select(owner){
    if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()
    await tree(owner).click()
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
  }
  const transaction=profileEditorStep(evidence,"Edit through painted revision",async(owner,field,value,perform,delta=1)=>{
    const before=await state(), overrides=structuredClone(before.overrides)
    overrides[owner]??={}
    if(value===undefined)delete overrides[owner][field]
    else overrides[owner][field]=value
    if(!Object.keys(overrides[owner]).length)delete overrides[owner]
    evidence.step=`${owner} ${field} revision ${before.revision+1}`
    await perform()
    const after=await until(async()=>{
      const current=await state()
      assert.ok(current.revision<=before.revision+1)
      return current.revision===before.revision+1 && current
    },evidence.step)
    assert.equal(after.cursor,before.cursor+delta)
    assert.equal(after.runtimeRevision,before.runtimeRevision+1)
    assert.equal(after.history[Math.min(before.cursor,after.cursor)].element,owner)
    assert.deepEqual(after.overrides,overrides)
    assert.deepEqual(after.editor??{},before.editor??{})
    assert.deepEqual(after.project??{},before.project??{})
    await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),
      `painted frame revision ${after.revision}`)
    evidence.checks.push({id:"journal-transaction",owner,field,value,revision:after.revision,
      cursor:after.cursor,runtimeRevision:after.runtimeRevision})
  })
  async function reset(owner,field,label){
    await search().fill(label)
    await transaction(owner,field,undefined,()=>button(row(field),`Reset ${label} to Original`).click())
  }
  async function lifecycle(owner,field,label,value,authored,baseline){
    await reset(owner,field,label)
    await equalRaster(baseline,"scoped Reset pixels")
    await transaction(owner,field,value,()=>button(page,"Undo").click(),-1)
    await equalRaster(authored,"Undo restored authored pixels")
    await transaction(owner,field,undefined,()=>button(page,"Redo").click())
    await equalRaster(baseline,"Redo restored Reset pixels")
  }
  function observed(owner,field,...verified){
    const entry={id:"property-observations",owner,field,verified}
    evidence.checks.push(entry)
    return entry
  }
  async function setNumber(owner,field,label,typed,stored=Number(expectedNumber(typed))){
    await search().fill(label)
    const input=row(field).getByLabel(label,{exact:true})
    await input.fill(String(typed))
    await transaction(owner,field,stored,()=>input.press("Enter"))
    return input
  }
  async function choose(owner,field,label,option,value){
    await search().fill(label)
    const trigger=row(field).getByLabel(label,{exact:true})
    await trigger.press("Enter")
    await transaction(owner,field,value,()=>page.getByRole("option",{name:option,exact:true}).click())
  }
  async function setColour(owner,field,label,value,{cancel=false}={}){
    await search().fill(label)
    await button(row(field),label).click()
    const before=await record(), original=await paintedRaster()
    const text=value.map(channel=>channel.toString(16).padStart(2,"0")).join("")
    await hex().fill(text)
    const preview=await differentRaster(original,label+" preview",
      field==="surface.borderColor"?()=>containsOpaqueColour(value):undefined)
    assert.deepEqual(await record(),before)
    if(cancel){
      await hex().fill("#G")
      assert.equal(await hex().getAttribute("aria-invalid"),"true")
      await equalRaster(preview,"Invalid colour retained the last valid preview")
      await hex().press("Escape")
      await equalRaster(original,"Colour draft cancellation")
      assert.deepEqual(await record(),before)
      if(await palette().count())await page.keyboard.press("Escape")
      await button(row(field),label).click()
      await hex().fill(text)
      await equalRaster(preview,"Recovered colour preview")
    }
    await transaction(owner,field,value,()=>hex().press("Enter"))
    if(await palette().count())await page.keyboard.press("Escape")
    await equalRaster(preview,label+" commit")
    return preview
  }
  async function chooseImage(owner,value,label){
    await search().fill("Background Image")
    const image=row("surface.backImage").getByRole("combobox")
    await image.fill(label)
    await image.press("ArrowDown")
    await transaction(owner,"surface.backImage",value,()=>image.press("Enter"))
  }
  async function retain(name){
    const data=await canvas().evaluate(node=>node.toDataURL("image/png"))
    await fs.writeFile(path.join(run,name+".png"),Buffer.from(data.split(",")[1],"base64"))
  }

  await launch()
  assert.deepEqual(await record(),pristine)
  await retain("frames-stock")
  const stock=await fingerprint()
  for(const [ownerIndex,owner] of owners.entries()){
    evidence.step="Source readouts for "+owner
    await select(owner)
    await search().fill("Owner")
    assert.equal(await row("core.parent").getByLabel("Owner",{exact:true}).innerText(),backdrop)
    observed(owner,"core.parent","control","effective-value")
    await search().fill("Corner Order")
    assert.equal(await row("polygon.order").getByLabel("Corner Order",{exact:true}).innerText(),
      "Top Right → Top Left → Bottom Left → Bottom Right")
    await search().fill("Phase")
    assert.equal(await row("source.framePhase").getByLabel("Phase",{exact:true}).innerText(),"Target (100%)")
    observed(owner,"source.framePhase","control","effective-value")
    await search().fill("Evaluated Bounds")
    const [width,height]=[0,1].map(axis=>{
      const coordinates=bases[ownerIndex].map(point=>point[axis])
      return Math.max(...coordinates)-Math.min(...coordinates)
    })
    assert.equal(await row("source.bounds").getByLabel("Evaluated Bounds",{exact:true}).innerText(),`W ${width} · H ${height} px`)
    observed(owner,"source.bounds","control","effective-value")
    observed(owner,"polygon.order","control","effective-value")
    await search().fill("Texture Mapping")
    await panel().getByText("No matching properties",{exact:true}).waitFor()

    for(const [index,corner] of corners.entries()){
      for(const [axis,key] of ["X","Y"].entries()){
        const field=`polygon.${corner}${key}`, label=`${names[index]} ${key}`
        evidence.step="Geometry preview "+owner+" "+field
        await search().fill(label)
        const input=row(field).getByLabel(label,{exact:true})
        const original=bases[ownerIndex][index][axis]
        assert.equal(await input.inputValue(),String(original))
        const {typed,rounded,changed}=vertexMove(ownerIndex,index,axis)
        const before=await record()
        await input.fill(String(typed))
        const preview=await differentRaster(stock,label+" preview")
        const painted=await pixels(changed.map(sample=>sample.point))
        const matching=painted.filter((pixel,i)=>black(pixel)===changed[i].covered).length
        assert.ok(matching>=Math.max(1,changed.length*0.8),JSON.stringify({matching,changed:changed.length}))
        assert.deepEqual(await record(),before)
        await input.fill("16385")
        assert.equal(await input.getAttribute("aria-invalid"),"true")
        await equalRaster(stock,"Rejected draft left committed pixels")
        await input.press("Escape")
        assert.equal(await input.inputValue(),String(original))
        await input.fill(String(typed))
        await equalRaster(preview,"Recovered geometry preview")
        await transaction(owner,field,rounded,()=>input.press("Enter"))
        assert.equal(await input.inputValue(),expectedNumber(rounded))
        await equalRaster(preview,"Committed geometry matches preview")
        await lifecycle(owner,field,label,rounded,preview,stock)
        const observation=observed(owner,field,"control","effective-value","setter","design","invalid-recovery","preview","cancel",
          "single-commit","scoped-reset","sibling-preserved","undo-redo")
        observation.geometry={original,typed,rounded,matchingPixels:matching,predictedPixels:changed.length,
          authoredSha256:preview,resetSha256:stock}
      }
    }
    const identity=await until(()=>editor.connectionId(),"connected identity")
    const saved=await state()
    await assert.rejects(page.evaluate(request=>window.studio.edit(request),{
      identity,revision:saved.revision,command:"set",element:owner,field:"polygon.topLeftX",value:16384,
    }),/source order/)
    assert.equal((await state()).revision,saved.revision)

    const samplePoint=[[10,220],[330,10],[330,438],[630,220]][ownerIndex]
    const fill=[72,128,215,255]
    const filled=await setColour(owner,"surface.color","Fill Colour",fill,{cancel:true})
    assert.deepEqual((await pixels([samplePoint]))[0],fill)
    await lifecycle(owner,"surface.color","Fill Colour",fill,filled,stock)
    observed(owner,"surface.color","control","effective-value","setter","design","preview","cancel","invalid-recovery",
      "single-commit","scoped-reset","sibling-preserved","undo-redo").pixel=fill
    for(const [index,corner] of corners.entries()){
      const field=`color.${corner}`,label=names[index]+" Colour"
      const colour=[192,64,128,index%2===0?128:255]
      const painted=await setColour(owner,field,label,colour,{cancel:true})
      await lifecycle(owner,field,label,colour,painted,stock)
      observed(owner,field,"control","effective-value","setter","design","preview","cancel","invalid-recovery",
        "single-commit","scoped-reset","sibling-preserved","undo-redo").authoredSha256=painted
    }
    await choose(owner,"surface.fill","Fill Style","Transparent",0)
    const transparent=await differentRaster(stock,"Transparent frame")
    assert.ok(!black((await pixels([samplePoint]))[0]))
    await lifecycle(owner,"surface.fill","Fill Style",0,transparent,stock)

    await search().fill("Border Visible")
    await transaction(owner,"surface.border",1,()=>row("surface.border").getByRole("switch").click())
    const plainBorder=await paintedRaster()
    const border=await setColour(owner,"surface.borderColor","Border Colour",[248,79,133,255])
    await setNumber(owner,"surface.borderWidth","Border Width",9.456)
    const wide=await differentRaster(border,"Increased inside border width")
    await lifecycle(owner,"surface.borderWidth","Border Width",9.46,wide,border)
    await choose(owner,"surface.strokePosition","Stroke Position","Center",1)
    const centered=await differentRaster(border,"Centered stroke")
    await choose(owner,"surface.strokePosition","Stroke Position","Outside",2)
    const outside=await differentRaster(centered,"Outside stroke")
    await lifecycle(owner,"surface.strokePosition","Stroke Position",2,outside,border)
    await choose(owner,"surface.borderStyle","Border Style","Dashed",1)
    const dashed=await differentRaster(border,"Dashed stroke")
    await choose(owner,"surface.borderStyle","Border Style","Dotted",2)
    const dotted=await differentRaster(dashed,"Dotted stroke")
    await lifecycle(owner,"surface.borderStyle","Border Style",2,dotted,border)
    await lifecycle(owner,"surface.borderColor","Border Colour",[248,79,133,255],border,plainBorder)
    await reset(owner,"surface.border","Border Visible")
    await equalRaster(stock,"Reset restored the original border")
    for(const field of ["surface.border","surface.borderColor","surface.borderWidth","surface.borderStyle","surface.strokePosition"])
      observed(owner,field,"control","setter","single-commit","scoped-reset","sibling-preserved")

    await chooseImage(owner,"FRONTEN1/background","Background")
    await choose(owner,"surface.fill","Fill Style","Image",2)
    const textured=await differentRaster(stock,"Textured frame")
    await retain("texture-"+sides[ownerIndex])
    for(const [index,corner] of corners.entries()){
      for(const [axis,key] of ["U","V"].entries()){
        const field=`uv.${corner}${key}`, label=names[index]+" "+key
        const typed=(axis===0?index%2:Math.floor(index/2))===0?.2456:.7544
        await search().fill(label)
        const input=row(field).getByLabel(label,{exact:true})
        const original=axis===0?index%2:Math.floor(index/2)
        assert.equal(await input.inputValue(),String(original))
        const before=await record()
        await input.fill(String(typed))
        const painted=await differentRaster(textured,"UV preview "+field)
        await input.fill("1.001")
        assert.equal(await input.getAttribute("aria-invalid"),"true")
        await equalRaster(textured,"Invalid Clamp UV draft")
        assert.deepEqual(await record(),before)
        await input.press("Escape")
        assert.equal(await input.inputValue(),String(original))
        await input.fill(String(typed))
        await equalRaster(painted,"Recovered UV preview")
        const rounded=Number(expectedNumber(typed))
        await transaction(owner,field,rounded,()=>input.press("Enter"))
        await lifecycle(owner,field,label,rounded,painted,textured)
        observed(owner,field,"control","effective-value","setter","design","preview","cancel","invalid-recovery",
          "single-commit","scoped-reset","sibling-preserved","undo-redo").authoredSha256=painted
      }
    }
    await choose(owner,"image.filter","Texture Filter","Nearest",0)
    const nearest=await differentRaster(textured,"Nearest sampling")
    await lifecycle(owner,"image.filter","Texture Filter",0,nearest,textured)
    await choose(owner,"image.address","Texture Addressing","Wrap",1)
    await canvas().waitFor()
    const wrapUnit=await paintedRaster()
    await setNumber(owner,"uv.topLeftU","Top Left U",-1.254)
    const wrapped=await differentRaster(textured,"Wrap outside normalized coordinates")
    await search().fill("Texture Addressing")
    const address=row("image.address").getByLabel("Texture Addressing",{exact:true})
    await address.press("Enter")
    assert.equal(await page.getByRole("option",{name:"Clamp",exact:true}).getAttribute("aria-disabled"),"true")
    await page.keyboard.press("Escape")
    await lifecycle(owner,"uv.topLeftU","Top Left U",-1.25,wrapped,wrapUnit)
    await reset(owner,"image.address","Texture Addressing")
    await lifecycle(owner,"surface.fill","Fill Style",2,textured,stock)
    await reset(owner,"surface.backImage","Background Image")
    await equalRaster(stock,"Texture and Fill Resets restored the stock raster")

    for(const field of ["surface.fill","surface.backImage","image.filter","image.address"])
      observed(owner,field,"control","setter","design","single-commit","scoped-reset","sibling-preserved")

    // Reopen with geometry, paint and sampling overrides in the same record.
    // The small moves keep every intermediate winding valid while editing one axis.
    const retainedNumbers=[]
    for(const [index,corner] of corners.entries()){
      for(const [axis,key] of ["X","Y"].entries()){
        const field=`polygon.${corner}${key}`, label=names[index]+" "+key
        const value=bases[ownerIndex][index][axis]+5.46
        await setNumber(owner,field,label,value)
        retainedNumbers.push({field,label,value})
      }
    }
    await chooseImage(owner,"FRONTEN1/vc_logo","Vice City Logo")
    const untextured=await paintedRaster()
    await choose(owner,"surface.fill","Fill Style","Image",2)
    const replacement=await differentRaster(untextured,"Compatible transparent artwork")
    await chooseImage(owner,"FRONTEN1/mouse","Mouse")
    await differentRaster(replacement,"Second compatible artwork")
    await chooseImage(owner,"FRONTEN1/background","Background")
    await choose(owner,"image.filter","Texture Filter","Nearest",0)
    await choose(owner,"image.address","Texture Addressing","Wrap",1)
    for(const [index,corner] of corners.entries()){
      for(const [axis,key] of ["U","V"].entries()){
        const field=`uv.${corner}${key}`, label=names[index]+" "+key
        const value=(axis===0?index%2:Math.floor(index/2))===0?.12:.86
        await setNumber(owner,field,label,value)
        retainedNumbers.push({field,label,value})
      }
    }
    const paintFields=[
      ["surface.color","Fill Colour",[216,244,180,174]],
      ...corners.map((corner,index)=>[`color.${corner}`,names[index]+" Colour",[116+index*21,91,218-index*13,215]]),
      ["surface.borderColor","Border Colour",[230,91,57,255]],
    ]
    await search().fill("Border Visible")
    await transaction(owner,"surface.border",1,()=>row("surface.border").getByRole("switch").click())
    await choose(owner,"surface.strokePosition","Stroke Position","Outside",2)
    await choose(owner,"surface.borderStyle","Border Style","Dotted",2)
    const moreNumbers=[
      {field:"surface.borderWidth",label:"Border Width",value:9.46},
      {field:"surface.opacity",label:"Opacity",value:73},
    ]
    await setNumber(owner,moreNumbers[0].field,moreNumbers[0].label,moreNumbers[0].value)
    for(const [field,label,value] of paintFields)await setColour(owner,field,label,value)
    const opaque=await fingerprint()
    await setNumber(owner,"surface.opacity","Opacity",73.456,.73)
    const authored=await differentRaster(opaque,"Frame opacity on the composed fill and stroke")
    const before=await record()
    await retain("reopen-"+sides[ownerIndex])
    await editor.close()
    await launch()
    await select(owner)
    await equalRaster(authored,"Reopened authored frame")
    assert.deepEqual(await record(),before)
    evidence.checks.push({id:"reopened-composition",owner,authoredSha256:authored,stockSha256:stock,
      overrides:(await state()).overrides[owner]})
    for(const {field,label,value} of [...retainedNumbers,...moreNumbers]){
      await search().fill(label)
      assert.equal(await row(field).getByLabel(label,{exact:true}).inputValue(),expectedNumber(value))
      observed(owner,field,"reopen")
      await reset(owner,field,label)
    }
    for(const [field,label,value] of paintFields){
      await search().fill(label)
      const rgb=value.slice(0,3).map(channel=>channel.toString(16).padStart(2,"0")).join("").toUpperCase()
      assert.ok((await row(field).innerText()).includes("#"+rgb))
      observed(owner,field,"reopen")
      await reset(owner,field,label)
    }
    for(const [field,label,option] of [
      ["surface.strokePosition","Stroke Position","Outside"],["surface.borderStyle","Border Style","Dotted"],
      ["image.filter","Texture Filter","Nearest"],["image.address","Texture Addressing","Wrap"],
      ["surface.fill","Fill Style","Image"],
    ]){
      await search().fill(label)
      assert.equal((await row(field).getByLabel(label,{exact:true}).innerText()).trim(),option)
      observed(owner,field,"reopen")
      await reset(owner,field,label)
    }
    await search().fill("Background Image")
    assert.equal(await row("surface.backImage").getByRole("combobox").inputValue(),"Background")
    observed(owner,"surface.backImage","reopen")
    await reset(owner,"surface.backImage","Background Image")
    await search().fill("Border Visible")
    assert.equal(await row("surface.border").getByRole("switch").getAttribute("aria-checked"),"true")
    observed(owner,"surface.border","reopen")
    await reset(owner,"surface.border","Border Visible")
    await equalRaster(stock,"Reopened frame Reset")
  }
  assert.deepEqual((await state()).overrides,JSON.parse(pristine).overrides)
  assert.deepEqual(await journal(),parent)
  delete evidence.step
  await editor.close()
  evidence.outcome="Passed"
} catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    if(await canvas().count())await page.screenshot({path:path.join(run,"frame-failure.png")})
  }
  process.exitCode=1
  console.error(error)
} finally {
  try {await editor.close()}
  finally {
    fixture.stdin.end()
    if(await done!==0){
      evidence.outcome="Failed"
      evidence.fixtureFailure=fixtureErrors
      process.exitCode=1
    }
    await fs.writeFile(output,JSON.stringify(evidence,null,2))
  }
}
