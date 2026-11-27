import {defaultMenuFontSize,headingAnchor,headingNumberFields,headingShadowX,headingShadowY,type CaptionRun,type CaptionLines} from "../core/menu-caption"
import {colourHex,sourceHeadingShadowColour} from "../core/menu-appearance"
import type {FontRole} from "../core/font-resources"
import {alphaBounds,type InkBounds} from "./ink-bounds"
import {TextAlign,TextWrap,alignmentFraction,captionLineAdvance,type CaptionTypography} from "../core/caption-typography"

export interface TextPresenter {
  HEAPF32:Float32Array
  HEAPU32:Uint32Array
  HEAPU8:Uint8Array
  _malloc(size:number):number
  _free(address:number):void
  _studioDesignFace(address:number,length:number,index:number):number
  _studioDesignCoverage(face:number,characters:number,count:number):number
  _studioText(width:number,height:number,caption:number,x:number,y:number,scale:number,size:number,face:number,
              length:number,fixed:boolean,tracking:number):number
  _studioGlyphs():number
  _studioAtlas(id:number):number
}
interface Raster { width:number; height:number }
export interface TextDetail {
  context:CanvasRenderingContext2D
  density:number
}

export function registerDesignFace(presenter:TextPresenter,bytes:Uint8Array,index:number) {
  const address=presenter._malloc(bytes.length)
  if (!address) throw new Error("Design couldn't allocate memory for this font.")
  try {
    presenter.HEAPU8.set(bytes,address)
    const face=presenter._studioDesignFace(address,bytes.length,index)
    if (!face) throw new Error("Design couldn't open this font face. Choose another face.")
    return face
  } finally { presenter._free(address) }
}

const encoder=new TextEncoder()
const graphemes=new Intl.Segmenter(undefined,{granularity:"grapheme"})

function shape(presenter:TextPresenter,raster:Raster,caption:string,x:number,y:number,scale:number,size:number,face:number,
               typography?:TextLayout){
  const fixed=typography?.proportional===false
  const text=fixed?Array.from(graphemes.segment(caption),({segment})=>segment+"\0").join(""):caption
  const bytes=encoder.encode(text)
  const address=presenter._malloc(bytes.length+1)
  if(!address) throw new Error("The presenter could not allocate the caption")
  try{
    presenter.HEAPU8.set(bytes,address)
    const count=presenter._studioText(raster.width,raster.height,address,x,y,scale,size,face,
      bytes.length,fixed,fixed?typography.characterSpacing:0)
    return {count,start:presenter._studioGlyphs()/4}
  }finally{presenter._free(address)}
}

function inkBounds(presenter:TextPresenter,count:number,start:number) {
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(let i=0;i<count;i++){
    const at=start+i*9
    const glyph=presenter.HEAPF32
    left=Math.min(left,glyph[at])
    top=Math.min(top,glyph[at+1])
    right=Math.max(right,glyph[at+2])
    bottom=Math.max(bottom,glyph[at+3])
  }
  return {left,top,right,bottom}
}

const rowStyle = {align:"center",heightScale:1,shadow:{colour:"#000000",x:2,y:2}}
const sourceHeadingShadow={colour:colourHex(sourceHeadingShadowColour),
  x:headingNumberFields[headingShadowX].original,y:headingNumberFields[headingShadowY].original}
const textStyles = {
  row: {...rowStyle,weight:900},
  saveRow: {...rowStyle,weight:600},
  heading: {align:"right",heightScale:headingNumberFields["text.scaleY"].original,shadow:sourceHeadingShadow,weight:900},
  helper: {align:"right",heightScale:0.7,shadow:null,weight:600},
  sample: {align:"center",heightScale:1,shadow:null,weight:600},
  status: {...rowStyle,heightScale:0.9,weight:600},
  prompt: {...rowStyle,align:"left",heightScale:1.2,weight:600},
  bank: {...rowStyle,align:"right",weight:400},
}
export type MenuTextRole = keyof typeof textStyles
export type DesignFace = number | null
export type RoleFace = (role:MenuTextRole)=>DesignFace
export const defaultRole=(role:MenuTextRole):FontRole=>
  role==="bank"?"Bank":textStyles[role].weight===900?"Heading":"Standard"

export interface AnchoredTextLayout {
  heightScale:number
  slant:number
}
function unionInk(a:InkBounds|undefined,b:InkBounds):InkBounds {
  return a?{left:Math.min(a.left,b.left),top:Math.min(a.top,b.top),
    right:Math.max(a.right,b.right),bottom:Math.max(a.bottom,b.bottom)}:b
}

export interface MenuTextPaint {
  observe?:(bounds:InkBounds)=>void
  fade?:number
  verticalScale?:number
  shadow?:{colour:string;x:number;y:number}|null
  typography?:TextLayout
  glyphShadow?:{colour:string;x:number;y:number}
  outline?:{colour:string;width:number}
  background?:{colour:string;tight:boolean;box?:InkBounds}
}

export type TextLayout = CaptionTypography & {anchorX:number;paddingX:number;menuCoordinates?:boolean;boxWidth?:number;sourceCentered?:boolean}

function glyphSpacing(presenter:TextPresenter,raster:Raster,count:number,start:number,typography?:TextLayout) {
  const distance=typography?.proportional?(typography.characterSpacing*raster.height/480):0
  if(distance===0 || count<2)return undefined
  const positions=Array.from({length:count},(_,index)=>({
    index,left:presenter.HEAPF32[start+index*9],
  })).sort((a,b)=>a.left-b.left)
  const offsets=new Float64Array(count)
  let offset=0
  for(let i=1;i<count;i++){
    const advance=positions[i].left-positions[i-1].left
    if(advance>0)offset+=Math.max(0.01,advance+distance)-advance
    offsets[positions[i].index]=offset
  }
  return offsets
}

function lineInk(presenter:TextPresenter,count:number,start:number,spacing:Float64Array|undefined) {
  if(!spacing)return inkBounds(presenter,count,start)
  const bounds={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity}
  const glyph=presenter.HEAPF32
  for(let i=0;i<count;i++){
    const at=start+i*9
    bounds.left=Math.min(bounds.left,glyph[at]+spacing[i])
    bounds.top=Math.min(bounds.top,glyph[at+1])
    bounds.right=Math.max(bounds.right,glyph[at+2]+spacing[i])
    bounds.bottom=Math.max(bounds.bottom,glyph[at+3])
  }
  return bounds
}

const whitespace = /^[\u0020\u1680\u2000-\u2006\u2008-\u200a\u205f\u3000]+$/u

function fittedCaption(caption:CaptionLines,layout:TextLayout|undefined,raster:Raster,measure:(text:string)=>number) {
  if(!layout || layout.wrapping===TextWrap.NoWrap)return caption
  const {align,bound,anchorX,paddingX,wrapping}=layout
  const span=align===TextAlign.Center?bound:align===TextAlign.Left?bound-anchorX:anchorX-bound
  const unit=raster.height/480
  const spanScale=align===TextAlign.Center || layout.menuCoordinates?unit:raster.width/640
  const width=Math.min(span*spanScale,(layout.boxWidth??Infinity)*unit)-paddingX*unit
  if(width<=0)return []
  const result:CaptionLines=[]
  for(const line of caption){
    const text=line.map(run=>run.text).join("")
    if(!text || measure(text)<=width){
      result.push(line)
      continue
    }
    const segments=[...graphemes.segment(text)]
    const offsets=[...segments.map(segment=>segment.index),text.length]
    const runStarts:number[]=[]
    let end=0
    for(const run of line){runStarts.push(end);end+=run.text.length}
    let runIndex=0
    function slice(from:number,to:number) {
      const selected:CaptionRun[]=[]
      while(runIndex+1<line.length && runStarts[runIndex+1]<=from)runIndex++
      for(let i=runIndex;i<line.length && runStarts[i]<to;i++){
        const run=line[i], start=runStarts[i]
        selected.push({...run,text:run.text.slice(Math.max(0,from-start),to-start)})
      }
      return selected
    }
    function fittingEnd(start:number,suffix=""){
      let low=start, high=start+1
      const fits=(index:number)=>measure(text.slice(offsets[start],offsets[index])+suffix)<=width
      // Probe near the start first so narrow columns don't shape every remaining glyph.
      while(high<segments.length && fits(high)){
        low=high
        high=Math.min(segments.length,start+2*(high-start))
      }
      if(fits(high))return high
      while(high-low>1){
        const middle=Math.floor((low+high)/2)
        if(fits(middle))low=middle
        else high=middle
      }
      return low
    }
    if(wrapping===TextWrap.Ellipsis){
      const suffix=measure("…")>0?"…":"..."
      const suffixWidth=measure(suffix)
      if(suffixWidth>0 && suffixWidth<=width){
        const finish=fittingEnd(0,suffix)
        const prefix=slice(0,offsets[finish])
        prefix.push({text:suffix,colour:prefix.at(-1)?.colour??line[0]?.colour})
        result.push(prefix)
      }else result.push([])
      continue
    }
    for(let start=0;start<segments.length;){
      const finish=Math.max(start+1,fittingEnd(start))
      let split=finish
      if(finish<segments.length && !whitespace.test(segments[finish].segment)){
        while(split>start && !whitespace.test(segments[split-1].segment))split--
        if(split===start)split=finish
      }
      let trim=split
      while(trim>start && whitespace.test(segments[trim-1].segment))trim--
      if(trim>start)result.push(slice(offsets[start],offsets[trim]))
      start=split
      while(start<segments.length && whitespace.test(segments[start].segment))start++
    }
  }
  return result
}

function textLines(presenter:TextPresenter,raster:Raster,caption:CaptionLines,scale:number,size:number,face:number,layout?:TextLayout) {
  return fittedCaption(caption,layout,raster,text=>{
    const {count,start}=shape(presenter,raster,text,0,0,scale,size,face,layout)
    const ink=lineInk(presenter,count,start,glyphSpacing(presenter,raster,count,start,layout))
    return count?ink.right-ink.left:0
  })
}

function alignedOffset(ink:InkBounds,x:number,align:TextAlign) {
  return x-ink.left-(ink.right-ink.left)*alignmentFraction(align)
}

function glyphSlant(layout:TextLayout|undefined,raster:Raster,left:number,x:number) {
  if(!layout?.slant)return 0
  return (x+layout.referenceX*raster.height/480-left)*layout.slant+layout.referenceY*raster.height/448
}

function lineAdvance(raster:Raster,size:number,verticalScale:number,layout?:TextLayout) {
  return Math.max(0.01,captionLineAdvance(size,verticalScale,layout?.lineHeight??0,layout?.lineSpacing??0))*raster.height/448
}

function verticalInk(presenter:TextPresenter,raster:Raster,count:number,start:number,ink:InkBounds,
                     spacing:Float64Array|undefined,x:number,y:number,offset:number,stretch:number,typography?:TextLayout) {
  if(!typography?.slant)return {top:y+(ink.top-y)*stretch,bottom:y+(ink.bottom-y)*stretch}
  let top=Infinity,bottom=-Infinity
  const glyph=presenter.HEAPF32
  for(let i=0;i<count;i++){
    const at=start+i*9
    const dy=glyphSlant(typography,raster,glyph[at]+(spacing?.[i]??0)+offset,x)
    top=Math.min(top,y+(glyph[at+1]-y)*stretch+dy)
    bottom=Math.max(bottom,y+(glyph[at+3]-y)*stretch+dy)
  }
  return {top,bottom}
}

function outlineOpacity(image:ImageData,radiusX:number,radiusY:number) {
  const {data,width,height}=image
  const base=new Uint8Array(width*height)
  const spread=new Uint8Array(base.length)
  const mask=new Uint8Array(base.length)
  for(let i=0;i<base.length;i++) base[i]=data[i*4+3]
  const queue=new Int32Array(Math.max(width,height))
  function expand(source:Uint8Array,target:Uint8Array,length:number,lines:number,step:number,lineStep:number,radius:number){
    for(let line=0;line<lines;line++){
      const offset=line*lineStep
      let first=0,end=0,next=0
      for(let point=0;point<length;point++){
        while(next<length && next<=point+radius){
          const alpha=source[offset+next*step]
          while(end>first && source[offset+queue[end-1]*step]<=alpha)end--
          queue[end++]=next++
        }
        while(queue[first]<point-radius)first++
        target[offset+point*step]=source[offset+queue[first]*step]
      }
    }
  }
  expand(base,spread,width,height,1,width,radiusX)
  expand(spread,mask,height,width,width,1,radiusY)
  for(let i=0;i<mask.length;i++) data[i*4+3]=mask[i]-base[i]
}

export function headingPosition({width,height}:Raster) {
  return {x:width-headingAnchor.right*width/640,y:headingAnchor.top*height/448}
}

function fadedColour(colour:string,fade:number|undefined) {
  if(fade===undefined || fade===255) return colour
  const alpha=colour.length===9?Number.parseInt(colour.slice(7),16):255
  return colour.slice(0,7)+Math.min(alpha,fade).toString(16).padStart(2,"0")
}

export function inspectMenuGlyphs(presenter:TextPresenter,text:string,face:number) {
  const characters=[...new Set(text)].filter(character=>!/[\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(character))
  if (!characters.length) return []
  const address=presenter._malloc(characters.length*4)
  if (!address) throw new Error("Design couldn’t check glyph coverage.")
  try {
    const start=address/4
    presenter.HEAPU32.set(characters.map(character=>character.codePointAt(0)!),start)
    if (!presenter._studioDesignCoverage(face,address,characters.length))
      throw new Error("Design couldn’t check glyph coverage.")
    return characters.filter((_,index)=>presenter.HEAPU32[start+index]===0)
  } finally { presenter._free(address) }
}

// Measure and paint the same foreground quads. Shadows do not enlarge layout.
export function measureMenuText(presenter:TextPresenter,raster:Raster,caption:CaptionLines,scale:number,
                                role:MenuTextRole,size:number,face:DesignFace,verticalScale=textStyles[role].heightScale,
                                typography?:TextLayout) {
  if (face===null) return {width:0,height:0,top:0,lines:0}
  let width=0,top=Infinity,bottom=-Infinity
  const lines=textLines(presenter,raster,caption,scale,size,face,typography)
  lines.forEach((line,index)=>{
    if (!line.length) return
    const y=typography?index*lineAdvance(raster,size,verticalScale,typography):index*size*raster.height/448*verticalScale
    const {count,start}=shape(presenter,raster,line.map(run=>run.text).join(""),0,y,scale,size,face,typography)
    if (!count) return
    const spacing=glyphSpacing(presenter,raster,count,start,typography)
    const bounds=lineInk(presenter,count,start,spacing)
    width=Math.max(width,(bounds.right-bounds.left)*480/raster.height)
    const offset=typography && !typography.sourceCentered?alignedOffset(bounds,0,typography.align):0
    const vertical=verticalInk(presenter,raster,count,start,bounds,spacing,0,y,offset,verticalScale,typography)
    top=Math.min(top,vertical.top)
    bottom=Math.max(bottom,vertical.bottom)
  })
  return Number.isFinite(top)?{width,lines:lines.length,height:(bottom-top)*448/raster.height,top:top*448/raster.height}:
    {width:0,height:0,top:0,lines:lines.length}
}

// Glyph positions, metrics, and coverage come from the C++ font engine.
// The 2D host only uploads and submits its textured rectangles.
export function textSurface(presenter:TextPresenter,roleFace:RoleFace) {
  const glyphTextures=new Map<string,{canvas:HTMLCanvasElement;ink:InkBounds|undefined}>()
  const pixelBudget=1024*1024
  let allocatedPixels=0
  function glyphTexture(id:number,u0:number,v0:number,u1:number,v1:number,colour:string,
                        outlineX=0,outlineY=0) {
    const at=presenter._studioAtlas(id)/4
    if(!at) throw new Error("The presenter released the glyph atlas")
    const [pageWidth,pageHeight,pixels]=presenter.HEAPU32.subarray(at,at+3)
    const x=Math.round(u0*pageWidth), y=Math.round(v0*pageHeight)
    const width=Math.round(u1*pageWidth)-x, height=Math.round(v1*pageHeight)-y
    if(width<=0 || height<=0) return
    const radiusX=Math.min(64,Math.ceil(outlineX*width)), radiusY=Math.min(64,Math.ceil(outlineY*height))
    const key=`${id}/${x}/${y}/${width}/${height}/${colour}/${radiusX}/${radiusY}`
    const cached=glyphTextures.get(key)
    if(cached) return cached

    // Canvas smoothing can read beyond a drawImage source rectangle. Give
    // each glyph a transparent border so atlas packing cannot change its ink.
    const canvas=document.createElement("canvas")
    canvas.width=width+2*(radiusX+1)
    canvas.height=height+2*(radiusY+1)
    const ctx=canvas.getContext("2d")!
    const rgba=ctx.createImageData(canvas.width,canvas.height)
    for(let row=0;row<height;row++){
      const source=pixels+((y+row)*pageWidth+x)*4
      rgba.data.set(presenter.HEAPU8.subarray(source,source+width*4),((row+1+radiusY)*canvas.width+1+radiusX)*4)
    }
    if(radiusX || radiusY)outlineOpacity(rgba,radiusX,radiusY)
    ctx.putImageData(rgba,0,0)
    ctx.globalCompositeOperation="source-in"
    ctx.fillStyle=colour
    ctx.fillRect(0,0,canvas.width,canvas.height)
    const texture={canvas,ink:alphaBounds(rgba)}
    const area=canvas.width*canvas.height
    if(area<=pixelBudget){
      if(glyphTextures.size>=512 || allocatedPixels+area>pixelBudget){
        glyphTextures.clear()
        allocatedPixels=0
      }
      glyphTextures.set(key,texture)
      allocatedPixels+=area
    }
    return texture
  }
  const draw=(ctx:CanvasRenderingContext2D,caption:CaptionLines,x:number,y:number,scale:number,colour:string,
           role:MenuTextRole="row",size=defaultMenuFontSize,detail?:TextDetail,face=roleFace(role),layout?:AnchoredTextLayout,
           paint?:MenuTextPaint)=>{
    if (face===null || paint?.fade===0) return 0
    let visible:InkBounds|undefined
    function include(box:InkBounds,tint:string){
      if(paint?.observe && !(tint.length===9 && tint.endsWith("00")))visible=unionInk(visible,box)
    }
    const exact=face
    const raster=ctx.canvas
    const {height}=raster
    const style=textStyles[role]
    const verticalScale=paint?.verticalScale??style.heightScale
    const typography=paint?.typography
    const lines=textLines(presenter,raster,caption,scale,size,exact,typography)
    const shadowPaint=paint?.shadow===undefined?style.shadow:paint.shadow
    type Pass = {type:"background";colour:string} | {type:"shadow";colour:string;x:number;y:number} |
      {type:"outline";colour:string;width:number} | {type:"foreground"}
    const passes:Pass[]=[]
    const background=paint?.background
    if(background){
      const colour=fadedColour(background.colour,paint?.fade)
      if(background.tight)passes.push({type:"background",colour})
      else if(background.box && background.box.right>background.box.left && background.box.bottom>background.box.top){
        const {left,top,right,bottom}=background.box
        include(background.box,colour)
        for(const target of detail?[ctx,detail.context]:[ctx]){
          target.save()
          target.fillStyle=colour
          target.fillRect(left,top,right-left,bottom-top)
          target.restore()
        }
      }
    }
    if(shadowPaint)passes.push({type:"shadow",...shadowPaint})
    if(paint?.glyphShadow)passes.push({type:"shadow",...paint.glyphShadow})
    if(paint?.outline)passes.push({type:"outline",...paint.outline})
    passes.push({type:"foreground"})
    // The source heading submits the full shadow caption before the foreground.
    const layers=lines.length>1 && (role==="heading" || background || paint?.outline)?passes.map(pass=>[pass]):[passes]
    let glyphs=0
    for(const layer of layers) lines.forEach((line,index)=>{
      if (!line.length) return
      const topOfLine=y+(typography?index*lineAdvance(raster,size,verticalScale,typography):index*size*height/448*verticalScale)
      const text=line.map(run=>run.text).join("")
      function shapeLine(target:Raster,ratio:number){
        let prefix=""
        const ends=line.slice(0,-1).map(run=>{
          prefix+=run.text
          return shape(presenter,target,prefix,x*ratio,topOfLine*ratio,scale,size,exact,typography).count
        })
        return {...shape(presenter,target,text,x*ratio,topOfLine*ratio,scale,size,exact,typography),ends}
      }
      const logical=shapeLine(raster,1)
      if (!logical.count) return
      if(layer.some(pass=>pass.type==="foreground"))glyphs+=logical.count
      const rawInk=inkBounds(presenter,logical.count,logical.start)
      const spacing=glyphSpacing(presenter,raster,logical.count,logical.start,typography)
      const ink=lineInk(presenter,logical.count,logical.start,spacing)
      const offset=typography && !typography.sourceCentered?alignedOffset(ink,x,typography.align):
        style.align==="right"?x-ink.right:style.align==="left"?x-ink.left:0
      const stretch=layout?.heightScale??verticalScale
      const origin=layout?ink.top:topOfLine
      if(layer[0].type==="background"){
        const {top,bottom}=verticalInk(presenter,raster,logical.count,logical.start,ink,spacing,x,topOfLine,offset,stretch,typography)
        include({left:ink.left+offset,top,right:ink.right+offset,bottom},layer[0].colour)
        for(const target of detail?[ctx,detail.context]:[ctx]){
          target.save()
          target.fillStyle=layer[0].colour
          target.fillRect(ink.left+offset,top,ink.right-ink.left,bottom-top)
          target.restore()
        }
        // A single-line caption can submit its remaining passes in the same iteration.
        if(layer.length===1)return
      }
      function paintLine(target:CanvasRenderingContext2D,{count,start,ends}:ReturnType<typeof shapeLine>,
                         detailedInk?:ReturnType<typeof inkBounds>){
        const sx=detailedInk?(rawInk.right-rawInk.left)/(detailedInk.right-detailedInk.left):1
        const sy=detailedInk?(rawInk.bottom-rawInk.top)/(detailedInk.bottom-detailedInk.top):1
        for(const pass of layer){
          if(pass.type==="background")continue
          let run=0
          for(let i=0;i<count;i++){
            while(run<ends.length && i>=ends[run]) run++
            const at=start+i*9
            const [left,top,right,bottom,u0,v0,u1,v1]=presenter.HEAPF32.subarray(at,at+8)
            const tint=fadedColour(pass.type==="foreground"?line[run].colour??colour:pass.colour,paint?.fade)
            const dx=pass.type==="shadow"?pass.x*height/480:0
            const dy=pass.type==="shadow"?pass.y*height/448:0
            const logicalLeft=detailedInk?rawInk.left+(left-detailedInk.left)*sx:left
            const logicalTop=detailedInk?rawInk.top+(top-detailedInk.top)*sy:top
            const glyphX=logicalLeft+(spacing?.[i]??0)+offset
            const glyphY=topOfLine+(logicalTop-origin)*stretch+(layout?(x-glyphX)*layout.slant:0)+
              glyphSlant(typography,raster,glyphX,x)
            const glyphWidth=(right-left)*sx, glyphHeight=(bottom-top)*sy*stretch
            if(glyphWidth<=0 || glyphHeight<=0)continue
            const outlineX=pass.type==="outline"?pass.width*height/480:0
            const outlineY=pass.type==="outline"?pass.width*height/448:0
            const texture=glyphTexture(presenter.HEAPU32[at+8],u0,v0,u1,v1,tint,outlineX/glyphWidth,outlineY/glyphHeight)
            if(!texture)continue
            const {canvas:image,ink:coverage}=texture
            const drawX=glyphX+dx-outlineX,drawY=glyphY+dy-outlineY,w=glyphWidth+2*outlineX,h=glyphHeight+2*outlineY
            target.drawImage(image,1,1,image.width-2,image.height-2,drawX,drawY,w,h)
            // At high zoom the detail surface is the displayed raster. Its
            // hinted glyphs have their own atlas coverage in logical units.
            if(paint?.observe && target===(detail?.context??ctx) && coverage){
              const sx=w/(image.width-2),sy=h/(image.height-2)
              include({left:drawX+(coverage.left-1)*sx,right:drawX+(coverage.right-1)*sx,
                top:drawY+(coverage.top-1)*sy,bottom:drawY+(coverage.bottom-1)*sy},tint)
            }
          }
        }
      }
      paintLine(ctx,logical)
      if(!detail)return
      const density=detail.density
      const expanded={width:Math.round(raster.width*density),height:Math.round(height*density)}
      const higher=shapeLine(expanded,density)
      const bounds=inkBounds(presenter,higher.count,higher.start)
      // Hinting can change advances at different raster sizes. Place the
      // sharper glyph coverage inside the established logical line bounds.
      if((!spacing || higher.count===logical.count) && bounds.right>bounds.left && bounds.bottom>bounds.top) paintLine(detail.context,higher,bounds)
      else paintLine(detail.context,shapeLine(raster,1))
    })
    if(visible)paint?.observe?.(visible)
    return glyphs
  }
  return Object.assign(draw,{width(raster:Raster,lines:CaptionLines,scale:number,role:MenuTextRole,size=defaultMenuFontSize,face=roleFace(role)){
    return measureMenuText(presenter,raster,lines,scale,role,size,face).width*raster.height/480
  }})
}
