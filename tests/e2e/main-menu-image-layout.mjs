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
import {frontendTextures} from "../../src/designer/texture-dictionary.ts"

const output=process.argv[2]
const run=path.dirname(output)
const profile=path.join(run,"image-layout-profile")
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
const background=backdrop+"/image"
const logo=main+"/image/vc_logo"
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})
const search=()=>panel().getByLabel("Search Properties")
const combo=({label})=>panel().getByLabel(label,{exact:true}).and(panel().getByRole("combobox"))
const surface=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn="true"]')
const fit={field:"image.fit",label:"Image Fit",choices:[["Fit",1],["Fill/Crop",2],["Stretch",0],["Center",3]],
  original:"Stretch"}
const horizontal={field:"image.alignX",label:"Horizontal Alignment",choices:[["Left",0],["Center",1],["Right",2]],
  original:"Center"}
const vertical={field:"image.alignY",label:"Vertical Alignment",choices:[["Top",0],["Middle",1],["Bottom",2]],
  original:"Middle"}
const filter={field:"image.filter",label:"Texture Filter",choices:[["Nearest",0],["Linear",1]],original:"Linear"}
const address={field:"image.address",label:"Texture Addressing",choices:[["Source (Clamp)",4],["Clamp",3]],original:"Source (Clamp)"}
const repeatableAddress={...address,choices:[...address.choices,["Wrap",1]]}
const edgeTestLogoHeight=448
const repeatableFit={...fit,choices:[...fit.choices,["Tile",4]]}
const cropFields=Object.entries({x:"X",y:"Y",width:"Width",height:"Height"}).map(([axis,name])=>({
  axis, field:"image.crop"+name,label:"Crop "+name,
}))
const cropControl=field=>panel().getByLabel(field.label,{exact:true})

async function sample() {
  const png=await surface().evaluate(canvas=>canvas.toDataURL("image/png"))
  const bytes=Buffer.from(png.split(",")[1],"base64")
  return {png,bytes,hash:createHash("sha256").update(bytes).digest("hex")}
}

async function pixelDifference(before,after,owner) {
  return page.evaluate(async({before,after,logo})=>{
    const read=async src=>{
      const image=new Image()
      image.src=src
      await image.decode()
      const context=new OffscreenCanvas(image.width,image.height).getContext("2d",{willReadFrequently:true})
      context.drawImage(image,0,0)
      return context.getImageData(0,0,image.width,image.height)
    }
    const [first,second]=await Promise.all([read(before),read(after)])
    const {width,height}=first
    let changed=0,other=0
    for(let at=0;at<first.data.length;at+=4){
      if([0,1,2,3].every(channel=>first.data[at+channel]===second.data[at+channel]))continue
      changed++
      const x=(at/4)%width,y=Math.floor(at/4/width)
      // The lease seeds X 42.5, Y remains 8, and the test sets 216 × 100.
      if(logo){
        const left=width*42.5/640,top=height*8/448
        if(x<left-2 || x>left+216*height/480+2 || y<top-2 || y>top+100*height/448+2)other++
      }else if(x<40*width/640 && y>170*height/448 && y<250*height/448)other++
    }
    return {changed,other}
  },{before:before.png,after:after.png,logo:owner===logo})
}

async function decodedCrop(before,after,source,crop,isLogo,center=false) {
  return page.evaluate(async({before,after,source,crop,isLogo,center})=>{
    async function decode(src){
      const image=new Image()
      image.src=src
      await image.decode()
      const ctx=new OffscreenCanvas(image.width,image.height).getContext("2d")
      ctx.drawImage(image,0,0)
      return ctx.getImageData(0,0,image.width,image.height)
    }
    const [stock,observed]=await Promise.all([decode(before),decode(after)])
    const {width,height}=stock
    const pixels=new ImageData(Uint8ClampedArray.from(atob(source.rgba),byte=>byte.charCodeAt(0)),source.width,source.height)
    const sourceWidth=isLogo?216:640,sourceHeight=isLogo?100:448
    const rect=isLogo?[width*42.5/640,height*8/448,216*height/480,100*height/448]:[0,0,width,height]
    function draw(region,centered){
      const selected=new OffscreenCanvas(region.width,region.height)
      selected.getContext("2d").putImageData(pixels,-region.x,-region.y)
      const ctx=new OffscreenCanvas(width,height).getContext("2d")
      const [x,y,w,h]=rect
      if(centered){
        const sw=w*region.width/sourceWidth,sh=h*region.height/sourceHeight
        ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
        ctx.drawImage(selected,x+(w-sw)/2-sw/1024,y+(h-sh)/2-sh/1024,sw,sh)
      }else ctx.drawImage(selected,x-w/1024,y-h/1024,w,h)
      return ctx.getImageData(0,0,width,height).data
    }
    const full=draw({x:0,y:0,width:source.width,height:source.height},false)
    const expected=draw(crop,center)
    const same=(a,b,at)=>[0,1,2,3].every(channel=>Math.abs(a[at+channel]-b[at+channel])<=2)
    let eligible=0,matching=0
    for(let at=0;at<full.length;at+=4){
      // Compare opaque source pixels confirmed unobstructed in the control render.
      if(full[at+3]!==255 || expected[at+3]!==255 || !same(full,stock.data,at) || same(full,expected,at))continue
      eligible++
      if(same(expected,observed.data,at))matching++
    }
    return {eligible,matching}
  },{before:before.png,after:after.png,source,crop,isLogo,center})
}

async function addressedEdges(clamped,wrapped,texture,owner){
  return page.evaluate(async({clamped,wrapped,texture,isLogo,logoHeight})=>{
    async function read(src){
      const image=new Image()
      image.src=src
      await image.decode()
      const context=new OffscreenCanvas(image.width,image.height).getContext("2d")
      context.drawImage(image,0,0)
      return context.getImageData(0,0,image.width,image.height)
    }
    const [clamp,wrap]=await Promise.all([read(clamped),read(wrapped)])
    const {width,height}=clamp
    const [x,y,w,h]=isLogo?[width*42.5/640,0,216*height/480,logoHeight*height/448]:[0,0,width,height]
    const {width:tw,height:th}=texture
    const texels=Uint8Array.from(atob(texture.rgba),byte=>byte.charCodeAt(0))
    const index=(i,n,repeated)=>repeated?(i+n)%n:Math.max(0,Math.min(n-1,i))
    function rgb(u,v,repeated){
      const sx=Math.floor(u),sy=Math.floor(v),fx=u-sx,fy=v-sy
      const channels=[0,0,0]
      for(let row=0;row<2;row++)for(let column=0;column<2;column++){
        const weight=(row?fy:1-fy)*(column?fx:1-fx)
        const at=(index(sy+row,th,repeated)*tw+index(sx+column,tw,repeated))*4
        for(let c=0;c<3;c++)channels[c]+=texels[at+c]*weight
      }
      return channels
    }
    const same=(pixel,data,at)=>pixel.every((channel,c)=>Math.abs(channel-data[at+c])<=5)
    let outside=0,eligible=0,matches=0
    for(let py=0;py<height;py++)for(let px=0;px<width;px++){
      const at=(py*width+px)*4
      if(![0,1,2,3].some(c=>clamp.data[at+c]!==wrap.data[at+c]))continue
      const nearX=Math.min(Math.abs(px+.5-x),Math.abs(px+.5-x-w))<2+w/tw+w/1024
      const nearY=Math.min(Math.abs(py+.5-y),Math.abs(py+.5-y-h))<2+h/th+h/1024
      if(!(nearX && py+.5>=y-1 && py+.5<=y+h+1 || nearY && px+.5>=x-1 && px+.5<=x+w+1))outside++
    }
    for(let py=Math.ceil(y);py+1<=y+h;py++)for(let px=Math.ceil(x);px+1<=x+w;px++){
      const u=((px+.5-x)/w+1/1024)*tw-.5,v=((py+.5-y)/h+1/1024)*th-.5
      if(u>=0 && u<tw-1 && v>=0 && v<th-1)continue
      const a=rgb(u,v,false),b=rgb(u,v,true),at=(py*width+px)*4
      if(!a.some((channel,c)=>Math.abs(channel-b[c])>12) || !same(a,clamp.data,at))continue
      eligible++
      if(same(b,wrap.data,at))matches++
    }
    return {outside,eligible,matches}
  },{clamped:clamped.png,wrapped:wrapped.png,texture,isLogo:owner===logo,logoHeight:edgeTestLogoHeight})
}

async function repeatedCrop(tiled,empty,source,crop,owner){
  return page.evaluate(async({tiled,empty,source,crop,isLogo})=>{
    async function read(src){
      const image=new Image()
      image.src=src
      await image.decode()
      const ctx=new OffscreenCanvas(image.width,image.height).getContext("2d")
      ctx.drawImage(image,0,0)
      return ctx.getImageData(0,0,image.width,image.height)
    }
    const [frame,behind]=await Promise.all([read(tiled),read(empty)])
    const {width,height,data}=frame
    const rgba=atob(source.rgba)
    const scaleX=width/640,scaleY=height/448
    const left=isLogo?42.5*scaleX:0,top=isLogo?8*scaleY:0
    const imageScaleX=isLogo?height/480:scaleX
    const logicalWidth=isLogo?216:640,logicalHeight=isLogo?100:448
    let matches=0,total=0,outside=0
    const visibleTiles=new Set()
    for(let y=0;y<height;y++){
      for(let x=0;x<width;x++){
        const at=(y*width+x)*4
        const u=(x+0.5-left)/imageScaleX,v=(y+0.5-top)/scaleY
        if(u<1 || v<1 || u>=logicalWidth-1 || v>=logicalHeight-1){
          if((u<-1 || v<-1 || u>=logicalWidth+1 || v>=logicalHeight+1) &&
              [0,1,2,3].some(c=>data[at+c]!==behind.data[at+c]))outside++
          if(isLogo)continue
        }
        if(!isLogo && behind.data[at+3]!==0)continue
        // Exact sample boundaries can round to either adjacent texel.
        if(Math.abs(u-Math.round(u))<0.00001 || Math.abs(v-Math.round(v))<0.00001)continue
        const texel=((crop.y+Math.floor(v)%crop.height)*source.width+crop.x+Math.floor(u)%crop.width)*4
        if([0,1,2,3].every(c=>data[at+c]===rgba.charCodeAt(texel+c)))matches++
        total++
        visibleTiles.add(Math.floor(u/crop.width)+","+Math.floor(v/crop.height))
      }
    }
    return {matches,total,tiles:visibleTiles.size,...(isLogo?{outside}:{})}
  },{tiled:tiled.png,empty:empty.png,source,crop,isLogo:owner===logo})
}

try {
  const parent=await journal()
  const [line]=await Promise.race([once(messages,"line"),complete.then(code=>{
    throw Error("The QA fixture exited before Connect Game ("+code+"): "+fixtureErrors)
  })])
  const {path:installation}=JSON.parse(line)
  const record=()=>fs.readFile(path.join(installation,".vice-city-studio/installation.json"))
  // The decoder runs in Node for the reference. The observed pixels come from
  // the actual stopped Electron renderer connected to this same leased TXD.
  globalThis.ImageData??=class {
    constructor(width,height){Object.assign(this,{width,height,data:new Uint8ClampedArray(width*height*4)})}
  }
  const resources=JSON.parse(await fs.readFile(new URL("../../resources/catalogue/frontend-image-resources.json",import.meta.url)))
  const images=Object.fromEntries(Object.entries(resources.images).filter(([id])=>id.startsWith("FRONTEN1/")))
  const textures=frontendTextures(await fs.readFile(path.join(installation,resources.dictionary)),images,resources.masks)
  page=await editor.launch(profile)
  await page.getByLabel("Installation Folder").fill(installation)
  await connect(page,false)
  await chooseZoom(page,50)
  if(await tree(backdrop).getAttribute("aria-expanded")==="false")await tree(backdrop).locator(".disclosure").click()

  async function changed(from,label) {
    return until(async()=>{
      const current=await sample()
      return current.hash!==from.hash && current
    },label)
  }
  async function waitPaint(hash,label) {
    await until(async()=>(await sample()).hash===hash,label)
  }
  async function value(property,label) {
    await until(async()=>await combo(property).innerText()===label,property.label+" = "+label)
  }
  async function edit(owner,field,action,expected,delta=1) {
    const before=JSON.parse(await record())
    const overrides={...before.overrides}
    const fields={...overrides[owner]}
    if(expected===undefined)delete fields[field]
    else fields[field]=expected
    if(Object.keys(fields).length)overrides[owner]=fields
    else delete overrides[owner]
    evidence.step=owner+" "+field+" revision "+(before.revision+1)
    await action()
    const next=await until(async()=>{
      const state=JSON.parse(await record())
      assert.ok(state.revision<=before.revision+1)
      return state.revision===before.revision+1 && state
    },evidence.step)
    assert.equal(next.cursor,before.cursor+delta)
    assert.equal(next.runtimeRevision,before.runtimeRevision+1)
    assert.deepEqual(next.overrides,overrides)
    assert.deepEqual(next.editor??{},before.editor??{})
    assert.deepEqual(next.project??{},before.project??{})
  }
  async function activeOptions(property) {
    const trigger=combo(property)
    const popup=await until(async()=>await trigger.getAttribute("aria-expanded")==="true" &&
      await trigger.getAttribute("aria-controls"),property.label+" open listbox")
    return page.locator(`[id="${popup}"]`)
  }
  async function choose(owner,property,label,choice) {
    await edit(owner,property.field,async()=>{
      await combo(property).click()
      await (await activeOptions(property)).getByRole("option",{name:label,exact:true}).click()
    },label===property.original?undefined:choice)
    await value(property,label)
  }
  async function pick(owner,property,field,label,choice){
    await edit(owner,field,async()=>{
      const input=combo(property)
      await input.click()
      if(await input.getAttribute("aria-expanded")!=="true")await input.press("ArrowDown")
      await page.getByRole("option",{name:label,exact:true}).click()
    },choice)
    await until(async()=>await combo(property).inputValue()===label,property.label+" = "+label)
  }
  async function listAndCancel(property,current) {
    const before=await record()
    await combo(property).click()
    const options=(await activeOptions(property)).getByRole("option")
    await options.first().waitFor()
    assert.deepEqual(await options.allTextContents(),property.choices.map(([label])=>label))
    await page.keyboard.press("Escape")
    await value(property,current)
    assert.deepEqual(await record(),before)
  }
  async function resetAndReplay(owner,property,label,choice,authored,original) {
    await edit(owner,property.field,()=>button(panel(),"Reset "+property.label+" to Original").click(),undefined)
    await value(property,property.original)
    await waitPaint(original.hash,"reset "+property.label)
    await edit(owner,property.field,()=>button(page,"Undo").click(),choice,-1)
    await value(property,label)
    await waitPaint(authored.hash,"undo "+property.label)
    await edit(owner,property.field,()=>button(page,"Redo").click(),undefined)
    await value(property,property.original)
    await waitPaint(original.hash,"redo "+property.label)
  }
  async function proveChange(owner,before,after,label,filename) {
    const difference=await pixelDifference(before,after,owner)
    evidence.checks.push({id:"image-layout-raster",owner,label,before:before.hash,after:after.hash,...difference})
    assert.ok(difference.changed>500,JSON.stringify({label,...difference}))
    assert.equal(difference.other,0,JSON.stringify({label,...difference}))
    await fs.writeFile(path.join(run,filename+".png"),after.bytes)
  }

  async function checkCrop(owner,prefix,stock){
    const {width,height,data}=textures.get(resources.owners[owner].image)
    assert.deepEqual([width,height],owner===logo?[256,256]:[512,512])
    const source={width,height,rgba:Buffer.from(data).toString("base64")}
    const original={x:0,y:0,width,height}
    const crop={width:width/2+16,height:height*3/4,x:width-(width/2+16),y:height/4}
    const [x,y,w,h]=cropFields
    const origin=()=>button(panel(),"Crop Origin"),size=()=>button(panel(),"Crop Size")
    const isExpanded=control=>control.getAttribute("aria-expanded")
    await search().fill("Image Layout")
    await until(async()=>await isExpanded(origin())==="true" && await isExpanded(size())==="true","both crop disclosures")
    await origin().press("Space")
    await until(async()=>await isExpanded(origin())==="false","collapsed Crop Origin")
    assert.equal(await isExpanded(size()),"true")
    await origin().press("Space")
    await until(async()=>await isExpanded(origin())==="true","reopened Crop Origin")
    for(const property of cropFields){
      const field=cropControl(property)
      assert.equal(await field.inputValue(),String(original[property.axis]))
      assert.equal(await field.getAttribute("aria-description"),"Source texels")
      assert.equal(JSON.parse(await record()).originals[owner][property.field],original[property.axis])
    }
    async function reject(property,number,message,command="set"){
      const saved=await record()
      const request={command,element:owner,field:property.field,value:number,identity:await until(()=>editor.connectionId(),"connected crop owner"),
        revision:JSON.parse(saved).revision}
      await assert.rejects(page.evaluate(value=>window.studio.edit(value),request),message)
      assert.deepEqual(await record(),saved)
    }
    async function invalid(property,number,expected,message,raster){
      evidence.step=owner+" rejected "+property.label+" "+number
      const field=cropControl(property),saved=await record()
      await field.fill(String(number))
      await until(async()=>await field.getAttribute("aria-invalid")==="true",property.label+" invalid draft")
      await assertFieldValidation(field, message)
      await field.press("Enter")
      await waitPaint(raster.hash,"invalid "+property.label+" preserved committed raster")
      await field.press("Escape")
      await until(async()=>await field.inputValue()===String(expected),property.label+" recovered")
      assert.deepEqual(await record(),saved)
      await reject(property,number,message)
      evidence.checks.push({id:"crop-rejection",owner,field:property.field,value:number,message:message.source})
    }
    const acrossWidth=/must fit within the source width/
    const acrossHeight=/must fit within the source height/
    await invalid(x,1,0,acrossWidth,stock)
    await invalid(y,1,0,acrossHeight,stock)
    await invalid(w,0,width,/Enter a number/,stock)
    await invalid(h,0,height,/Enter a number/,stock)
    await invalid(w,crop.width+0.004,width,/Enter a whole number/,stock)
    let current=stock
    for(const property of [w,h,x,y]){
      const {axis,label,field}=property,input=cropControl(property),number=crop[axis],before=await record()
      evidence.step=owner+" preview "+label
      await input.fill(String(number))
      const draft=await changed(current,label+" draft raster")
      assert.deepEqual(await record(),before)
      await input.press("Escape")
      await until(async()=>await input.inputValue()===String(original[axis]),"canceled "+label)
      await waitPaint(current.hash,"canceled "+label+" raster")
      await edit(owner,field,async()=>{await input.fill(String(number));await input.press("Enter")},number)
      await waitPaint(draft.hash,"committed "+label+" matches its draft")
      await proveChange(owner,current,draft,label,prefix+"-"+propertyFile(label))
      current=draft
    }
    for(const [property,message] of [[x,acrossWidth],[y,acrossHeight],[w,acrossWidth],[h,acrossHeight]]){
      const number=crop[property.axis]
      await invalid(property,number+1,number,message,current)
    }
    for(const [property,message] of [[w,acrossWidth],[h,acrossHeight]]){
      await reject(property,undefined,message,"reset")
      await waitPaint(current.hash,"rejected Reset preserved raster")
    }
    async function proveDecoded(raster,center){
      const result=await decodedCrop(stock,raster,source,crop,owner===logo,center)
      assert.ok(result.eligible>250 && result.matching>=result.eligible*0.95,JSON.stringify({owner,center,...result}))
      evidence.checks.push({id:"decoded-source-crop",owner,crop,source:[width,height],fit:center?"Center":"Stretch",raster:raster.hash,...result})
    }
    await proveDecoded(current,false)
    await choose(owner,fit,"Center",3)
    const fitted=await changed(current,"Center fits the cropped source rectangle")
    await proveDecoded(fitted,true)
    await proveChange(owner,current,fitted,"Crop before Center fit",prefix+"-crop-center")
    const saved=await record()
    await editor.close()
    page=await editor.launch(profile)
    await connect(page,false)
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    await search().fill("Image Layout")
    for(const property of cropFields)assert.equal(await cropControl(property).inputValue(),String(crop[property.axis]))
    await value(fit,"Center")
    await waitPaint(fitted.hash,"reopened crop and Center fit")
    assert.deepEqual(await record(),saved)
    await edit(owner,fit.field,()=>button(panel(),"Reset Image Fit to Original").click(),undefined)
    await waitPaint(current.hash,"original Stretch with retained crop")
    for(const property of cropFields){
      const {axis,field,label}=property,input=cropControl(property)
      await edit(owner,field,()=>button(panel(),`Reset ${label} to Original`).click(),undefined)
      const reset=await changed(current,"Reset "+label+" raster")
      await until(async()=>await input.inputValue()===String(original[axis]),"reset "+label+" value")
      await edit(owner,field,()=>button(page,"Undo").click(),crop[axis],-1)
      await waitPaint(current.hash,"Undo crop Reset")
      await until(async()=>await input.inputValue()===String(crop[axis]),"Undo "+label+" value")
      await edit(owner,field,()=>button(page,"Redo").click(),undefined)
      await waitPaint(reset.hash,"Redo crop Reset")
      await until(async()=>await input.inputValue()===String(original[axis]),"Redo "+label+" value")
      current=reset
      evidence.checks.push({id:"property-observations",owner,field,verified:["control","effective-value","setter",
        "design","invalid-recovery","preview","cancel","single-commit","scoped-reset","sibling-preserved","undo-redo","reopen"]})
    }
    assert.equal(current.hash,stock.hash)
  }

  async function checkLogoTile(stock){
    const imageField="sp.menu.logo.texture",maskField="image.mask"
    const image={label:"Image"},mask={label:"Mask"}
    const resource="FRONTEN1/background"
    const crop={x:32,y:16,width:64,height:32}
    const {width,data}=textures.get(resource)
    const source={width,rgba:Buffer.from(data).toString("base64")}
    async function reset(field,label){
      await edit(logo,field,()=>button(panel(),"Reset "+label+" to Original").click(),undefined)
    }

    await search().fill("Image Resource")
    await pick(logo,mask,maskField,"No Mask",null)
    await waitPaint(stock.hash,"clearing the embedded mask preserves source alpha")
    await pick(logo,image,imageField,"Background",resource)
    await search().fill("Image Layout")
    await listAndCancel(repeatableFit,"Stretch")
    for(const property of [cropFields[2],cropFields[3],cropFields[0],cropFields[1]]){
      const input=cropControl(property),number=crop[property.axis]
      await edit(logo,property.field,async()=>{await input.fill(String(number));await input.press("Enter")},number)
      await until(async()=>await input.inputValue()===String(number),property.label+" on the logo replacement")
    }
    await search().fill("Texture Filter")
    await choose(logo,filter,"Nearest",0)
    await search().fill("Image Layout")
    const stretched=await changed(stock,"logo replacement in the original destination")
    await choose(logo,fit,"Tile",4)
    await choose(logo,horizontal,"Left",0)
    const centeredY=await changed(stretched,"Tile enabled on the logo")
    await choose(logo,vertical,"Top",0)
    const tiled=await changed(centeredY,"top-aligned repeat on the logo")
    await proveChange(logo,stretched,tiled,"Tile on compatible logo replacement","logo-tile")

    await search().fill("Opacity")
    const opacity=panel().getByLabel("Opacity",{exact:true})
    await edit(logo,"surface.opacity",async()=>{await opacity.fill("0");await opacity.press("Enter")},0)
    const empty=await changed(tiled,"peer layers beneath the tiled logo")
    const repeat=await repeatedCrop(tiled,empty,source,crop,logo)
    assert.ok(repeat.total>2000 && repeat.matches/repeat.total>0.98 && repeat.tiles>=9,JSON.stringify(repeat))
    assert.equal(repeat.outside,0)
    await reset("surface.opacity","Opacity")
    await waitPaint(tiled.hash,"logo Tile after opacity Reset")

    const saved=await record()
    await editor.close()
    page=await editor.launch(profile)
    await connect(page,false)
    assert.equal(await tree(logo).getAttribute("aria-selected"),"true")
    await search().fill("Image Layout")
    await value(fit,"Tile")
    for(const property of cropFields)assert.equal(await cropControl(property).inputValue(),String(crop[property.axis]))
    await waitPaint(tiled.hash,"reopened logo Tile")
    assert.deepEqual(await record(),saved)

    await search().fill("Image Resource")
    await button(panel(),"Reset Image to Original").click()
    await page.getByRole("alert").filter({hasText:"Tile requires a repeatable image without a mask."}).waitFor()
    assert.equal(await combo(image).inputValue(),"Background")
    assert.deepEqual(await record(),saved)
    await waitPaint(tiled.hash,"incompatible Image Reset preserved logo Tile")
    await search().fill("Image Layout")
    await resetAndReplay(logo,fit,"Tile",4,tiled,stretched)
    await search().fill("Image Resource")
    await reset(imageField,"Image")
    await until(async()=>await combo(image).inputValue()==="Vice City Logo","stock logo resource after fit Reset")
    const croppedStock=await changed(stretched,"stock artwork with the retained crop")
    await edit(logo,imageField,()=>button(page,"Undo").click(),resource,-1)
    await waitPaint(stretched.hash,"Undo restored the stretched replacement")
    await edit(logo,imageField,()=>button(page,"Redo").click(),undefined)
    await waitPaint(croppedStock.hash,"Redo restored the cropped stock logo")
    await reset(maskField,"Mask")
    await search().fill("Texture Filter")
    await reset(filter.field,filter.label)
    await search().fill("Image Layout")
    for(const property of cropFields)await reset(property.field,property.label)
    await waitPaint(stock.hash,"fully restored stock logo in its original destination")
    await listAndCancel(fit,"Stretch")
    evidence.checks.push({id:"independent-tile-raster",owner:logo,source:resource,crop,...repeat,hash:tiled.hash,
      incompatibleImageReset:"Rejected",reopen:"Exact raster and journal",restoredStock:stock.hash})
    evidence.checks.push({id:"property-observations",owner:logo,field:fit.field,options:["Tile"],listedOptions:["Tile"]})
  }

  async function checkTextureAddress(owner,stock){
    const isLogo=owner===logo
    const frames=isLogo?[]:["left","top","bottom","right"].map(side=>backdrop+"/frame/"+side)
    const resource="FRONTEN1/background",imageField="sp.menu.logo.texture",maskField="image.mask"
    const {width,height,data}=textures.get(resource)
    const source={width,height,rgba:Buffer.from(data).toString("base64")}
    await search().fill(address.label)
    await listAndCancel(isLogo?address:repeatableAddress,address.original)
    await choose(owner,address,"Clamp",3)
    await waitPaint(stock.hash,"explicit Clamp matches the source sampler")
    await resetAndReplay(owner,address,"Clamp",3,stock,stock)

    if(isLogo){
      const saved=await record(),identity=await until(()=>editor.connectionId(),"image editor identity")
      await assert.rejects(page.evaluate(request=>window.studio.edit(request),{
        command:"set",element:owner,field:address.field,value:1,identity,revision:JSON.parse(saved).revision,
      }),/Wrap requires a repeatable image without a mask/)
      assert.deepEqual(await record(),saved)
      await search().fill("Image Resource")
      await pick(owner,{label:"Mask"},maskField,"No Mask",null)
      await pick(owner,{label:"Image"},imageField,"Background",resource)
      // Place the horizontal edges on integral framebuffer rows for the
      // independent bilinear comparison, without partial clip coverage.
      for(const [label,field,number] of [["Y","layout.y",0],["Height","layout.height",edgeTestLogoHeight]]){
        await search().fill(label==="Y"?"Location":"Size")
        const input=panel().getByLabel(label,{exact:true})
        await edit(owner,field,async()=>{await input.fill(String(number));await input.press("Enter")},number)
      }
    }else{
      for(const frame of frames){
        await tree(frame).click()
        await search().fill("Opacity")
        const opacity=panel().getByLabel("Opacity",{exact:true})
        await edit(frame,"surface.opacity",async()=>{await opacity.fill("0");await opacity.press("Enter")},0)
      }
      await tree(owner).click()
    }
    const clamped=await changed(stock,"unobstructed clamp edges")
    await search().fill(address.label)
    await listAndCancel(repeatableAddress,address.original)
    await choose(owner,repeatableAddress,"Wrap",1)
    const wrapped=await changed(clamped,"Wrap samples opposite edge texels")
    const edges=await addressedEdges(clamped,wrapped,source,owner)
    evidence.checks.push({id:"texture-address-edges",owner,...edges,clamp:clamped.hash,wrap:wrapped.hash})
    const prefix=isLogo?"logo":"background"
    await fs.writeFile(path.join(run,prefix+"-clamp.png"),clamped.bytes)
    await fs.writeFile(path.join(run,prefix+"-wrap.png"),wrapped.bytes)
    assert.equal(edges.outside,0,JSON.stringify(edges))
    assert.ok(edges.eligible>12 && edges.matches/edges.eligible>=0.9,JSON.stringify(edges))

    const saved=await record()
    await editor.close()
    page=await editor.launch(profile)
    await connect(page,false)
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    await search().fill(address.label)
    await value(address,"Wrap")
    await waitPaint(wrapped.hash,"reopened Wrap on the same image")
    assert.deepEqual(await record(),saved)
    if(isLogo){
      await search().fill("Image Resource")
      await button(panel(),"Reset Image to Original").click()
      await page.getByRole("alert").filter({hasText:"Wrap requires a repeatable image without a mask."}).waitFor()
      assert.deepEqual(await record(),saved)
      await waitPaint(wrapped.hash,"rejected Image Reset preserved the Wrap raster")
    }
    await search().fill(address.label)
    await resetAndReplay(owner,address,"Wrap",1,wrapped,clamped)
    if(isLogo){
      await search().fill("Image Resource")
      await edit(owner,imageField,()=>button(panel(),"Reset Image to Original").click(),undefined)
      await edit(owner,maskField,()=>button(panel(),"Reset Mask to Original").click(),undefined)
      await search().fill("Location")
      await edit(owner,"layout.y",()=>button(panel(),"Reset Location Y to Original").click(),undefined)
      await search().fill("Size")
      const height=panel().getByLabel("Height",{exact:true})
      await edit(owner,"layout.height",async()=>{await height.fill("100");await height.press("Enter")},100)
    }else{
      for(const frame of frames){
        await tree(frame).click()
        await search().fill("Opacity")
        await edit(frame,"surface.opacity",()=>button(panel(),"Reset Opacity to Original").click(),undefined)
      }
      await tree(owner).click()
    }
    await waitPaint(stock.hash,"the original image and peer layers were restored")
    const options=repeatableAddress.choices.map(([label])=>label)
    evidence.checks.push({id:"property-observations",owner,field:address.field,options,listedOptions:options,
      verified:["control","effective-value","setter","single-commit","design","dependent-fields","cancel",
        "scoped-reset","sibling-preserved","undo-redo","reopen"]})
  }

  for(const [owner,prefix] of [[logo,"logo"],[background,"background"]]){
    await tree(owner).click()
    if(owner===logo){
      await search().fill("Size")
      for(const [label,amount] of [["Width",216],["Height",100]]){
        const field=panel().getByLabel(label,{exact:true})
        await edit(owner,"layout."+label.toLowerCase(),async()=>{
          await field.fill(String(amount));await field.press("Enter")
        },amount)
        await until(async()=>await field.inputValue()===String(amount),label)
      }
    }
    await search().fill("Image Layout")
    await value(fit,"Stretch")
    assert.equal(await combo(horizontal).count(),0)
    assert.equal(await combo(vertical).count(),0)
    const contextualFit=owner===background?repeatableFit:fit
    await listAndCancel(contextualFit,"Stretch")
    const initial=await record()
    const identity=await until(()=>editor.connectionId(),"editor identity")
    const rejected={command:"set",identity,revision:JSON.parse(initial).revision,element:owner,field:horizontal.field,value:2}
    await assert.rejects(page.evaluate(request=>window.studio.edit(request),rejected),/before editing image alignment/)
    assert.deepEqual(await record(),initial)
    if(owner===logo){
      await assert.rejects(page.evaluate(request=>window.studio.edit(request),
        {...rejected,field:fit.field,value:4}),/requires a repeatable image without a mask/)
      assert.deepEqual(await record(),initial)
    }
    const stock=await sample()
    await checkTextureAddress(owner,stock)
    await search().fill("Image Layout")
    let last=stock,center
    for(const [label,choice] of [...fit.choices.slice(0,2),fit.choices[3],fit.choices[2],fit.choices[3]]){
      await choose(owner,fit,label,choice)
      const current=await changed(last,label+" pixels")
      if(label!=="Stretch"){
        assert.equal(await combo(horizontal).isEnabled(),true)
        assert.equal(await combo(vertical).isEnabled(),true)
        if(label==="Fit" && owner===logo){
          const before=await record(),ordinary=(await panel().boundingBox()).width
          const group=panel().getByRole("group",{name:"Image Alignment",exact:true})
          const separator=page.getByRole("separator",{name:"Resize Properties pane"})
          for(const width of [520,224,ordinary]){
            const current=(await panel().boundingBox()).width,handle=await separator.boundingBox()
            const x=handle.x+handle.width/2,y=handle.y+handle.height/2
            await page.mouse.move(x,y)
            await page.mouse.down()
            await page.mouse.move(x+current-width,y,{steps:8})
            await page.mouse.up()
            await until(async()=>Math.abs((await panel().boundingBox()).width-width)<=1,"Resize image inspector to "+width)
            if(width!==520 && width!==224)continue
            const first=await group.getByRole("combobox",{name:"X "+horizontal.label,exact:true}).boundingBox()
            const second=await group.getByRole("combobox",{name:"Y "+vertical.label,exact:true}).boundingBox()
            assert.ok(width===520?Math.abs(first.y-second.y)<=1 && first.x+first.width<=second.x+1:
              first.y+first.height<=second.y+1)
            const overflow=await group.evaluate(node=>node.scrollWidth-node.clientWidth)
            assert.ok(overflow<=1)
            evidence.checks.push({action:"Direct Image Alignment axes",owner,width,first,second,overflow})
          }
          for(const query of ["Image Alignment",horizontal.field,vertical.label]){
            await search().fill(query)
            assert.equal(await group.getByRole("combobox").count(),2)
          }
          await search().fill("Image Layout")
          assert.deepEqual(await record(),before)
        }
        await proveChange(owner,stock,current,label,prefix+"-"+propertyFile(label))
      }else assert.equal(current.hash,stock.hash)
      if(label==="Center")center=current
      last=current
    }

    const journey=[[horizontal,[["Left",0],["Right",2]]],[vertical,[["Top",0],["Bottom",2]]]]
    for(const [property,choices] of journey){
      await listAndCancel(property,property.original)
      let previous=center,authored
      for(const [label,choice] of choices){
        await choose(owner,property,label,choice)
        authored=await changed(previous,label+" geometry")
        await proveChange(owner,center,authored,label,prefix+"-"+propertyFile(label))
        previous=authored
      }
      await resetAndReplay(owner,property,...choices.at(-1),authored,center)
    }
    await choose(owner,horizontal,"Right",2)
    await choose(owner,vertical,"Bottom",2)
    await search().fill("Texture Filter")
    await choose(owner,filter,"Nearest",0)
    const persisted=await changed(center,"combined fitted alignment and sampler")
    const saved=await record()
    await editor.close()
    page=await editor.launch(profile)
    await connect(page,false)
    assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
    await search().fill("Image Layout")
    await value(fit,"Center")
    await value(horizontal,"Right")
    await value(vertical,"Bottom")
    await search().fill("Texture Filter")
    await value(filter,"Nearest")
    await waitPaint(persisted.hash,"reopened fitted alignment and sampler")
    assert.deepEqual(await record(),saved)
    await edit(owner,filter.field,()=>button(panel(),"Reset Texture Filter to Original").click(),undefined)
    await value(filter,"Linear")
    await search().fill("Image Layout")
    for(const [property] of journey){
      await edit(owner,property.field,()=>button(panel(),"Reset "+property.label+" to Original").click(),undefined)
      await value(property,property.original)
    }
    await waitPaint(center.hash,"reopened Center with original alignments and sampler")
    await resetAndReplay(owner,fit,"Center",3,center,stock)

    await search().fill("Texture Filter")
    await value(filter,"Linear")
    await listAndCancel(filter,"Linear")
    await choose(owner,filter,"Nearest",0)
    const nearest=await changed(stock,"Nearest pixels")
    await proveChange(owner,stock,nearest,"Nearest",prefix+"-nearest")
    await resetAndReplay(owner,filter,"Nearest",0,nearest,stock)
    for(const property of [fit,horizontal,vertical,filter]){
      const options=property.choices.map(([label])=>label)
      const verified=["control","effective-value","setter","single-commit","design","cancel","scoped-reset",
        "sibling-preserved","undo-redo","reopen"]
      if(property===fit)verified.push("dependent-fields")
      evidence.checks.push({id:"property-observations",owner,field:property.field,listedOptions:options,options,verified})
    }
    await checkCrop(owner,prefix,stock)
    if(owner===logo)await checkLogoTile(stock)
    if(owner===background){
      await search().fill("Image Layout")
      await choose(owner,fit,"Tile",4)
      await choose(owner,horizontal,"Left",0)
      await choose(owner,vertical,"Top",0)
      await search().fill("Texture Filter")
      await choose(owner,filter,"Nearest",0)
      await search().fill("Image Layout")
      for(const [property,number] of [[cropFields[2],128],[cropFields[3],112]]){
        const input=cropControl(property)
        await edit(owner,property.field,async()=>{await input.fill(String(number));await input.press("Enter")},number)
        await until(async()=>await input.inputValue()===String(number),property.label)
      }
      const tiled=await changed(stock,"repeated cropped image")
      await search().fill("Opacity")
      const opacity=panel().getByLabel("Opacity",{exact:true})
      await edit(owner,"surface.opacity",async()=>{await opacity.fill("0");await opacity.press("Enter")},0)
      const empty=await changed(tiled,"unchanged layers without the tiled image")
      const {width,data}=textures.get(resources.owners[owner].image)
      const source={width,rgba:Buffer.from(data).toString("base64")}
      const repeat=await repeatedCrop(tiled,empty,source,{x:0,y:0,width:128,height:112},owner)
      assert.ok(repeat.total>10000 && repeat.matches/repeat.total>0.98 && repeat.tiles>=8,JSON.stringify(repeat))
      await fs.writeFile(path.join(run,"background-tile.png"),tiled.bytes)
      await edit(owner,"surface.opacity",()=>button(panel(),"Reset Opacity to Original").click(),undefined)
      await waitPaint(tiled.hash,"tiled image after opacity Reset")
      const saved=await record()
      await editor.close()
      page=await editor.launch(profile)
      await connect(page,false)
      assert.equal(await tree(owner).getAttribute("aria-selected"),"true")
      await search().fill("Image Layout")
      await value(fit,"Tile")
      await waitPaint(tiled.hash,"Tile reopened with its crop, phase and sampler")
      assert.deepEqual(await record(),saved)
      await edit(owner,fit.field,()=>button(panel(),"Reset Image Fit to Original").click(),undefined)
      const stretch=await changed(tiled,"scoped Reset removes repetition")
      await edit(owner,fit.field,()=>button(page,"Undo").click(),4,-1)
      await waitPaint(tiled.hash,"Undo restored repeated crop")
      await edit(owner,fit.field,()=>button(page,"Redo").click(),undefined)
      await waitPaint(stretch.hash,"Redo removed repetition")
      evidence.checks.push({id:"independent-tile-raster",owner,...repeat,hash:tiled.hash})
      evidence.checks.push({id:"property-observations",owner,field:fit.field,options:["Tile"],listedOptions:["Tile"]})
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

function propertyFile(label) {return label.toLowerCase().replace("/","-")}
