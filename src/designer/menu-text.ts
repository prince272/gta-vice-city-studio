import {defaultMenuFontSize,type CaptionLines} from "../core/menu-caption"
import type {FontRole} from "../core/font-resources"

export interface TextPresenter {
  HEAPF32:Float32Array
  HEAPU32:Uint32Array
  HEAPU8:Uint8Array
  _malloc(size:number):number
  _free(address:number):void
  stringToUTF8(value:string,address:number,capacity:number):void
  _studioDesignFace(address:number,length:number,index:number):number
  _studioDesignCoverage(face:number,characters:number,count:number):number
  _studioText(width:number,height:number,caption:number,x:number,y:number,scale:number,size:number,face:number):number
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

function shape(presenter:TextPresenter,raster:Raster,caption:string,x:number,y:number,scale:number,size:number,face:number){
  const capacity=new TextEncoder().encode(caption).length+1
  const address=presenter._malloc(capacity)
  if(!address) throw new Error("The presenter could not allocate the caption")
  try{
    presenter.stringToUTF8(caption,address,capacity)
    const count=presenter._studioText(raster.width,raster.height,address,x,y,scale,size,face)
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

const rowStyle = {rightAligned:false,heightScale:1,shadow:{colour:"#000000",x:2,y:2}}
const textStyles = {
  row: {...rowStyle,weight:600},
  newCaption: {...rowStyle,weight:900},
  heading: {rightAligned:true,heightScale:2,shadow:{colour:"#1e1e1e",x:-7,y:7},weight:900},
  helper: {rightAligned:true,heightScale:0.7,shadow:null,weight:600},
  sample: {rightAligned:false,heightScale:1,shadow:null,weight:600},
  bank: {...rowStyle,rightAligned:true,weight:400},
}
export type MenuTextRole = keyof typeof textStyles
export type DesignFace = number | null
export type RoleFace = (role:MenuTextRole)=>DesignFace
export const defaultRole=(role:MenuTextRole):FontRole=>
  role==="bank"?"Bank":textStyles[role].weight===900?"Heading":"Standard"

type InkBounds={left:number;top:number;right:number;bottom:number}
export interface AnchoredTextLayout {
  heightScale:number
  slant:number
  measure:(bounds:InkBounds)=>void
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
                                role:MenuTextRole,size:number,face:DesignFace) {
  if (face===null) return {width:0,height:0}
  const style=textStyles[role]
  let width=0,top=Infinity,bottom=-Infinity
  caption.forEach((line,index)=>{
    if (!line.length) return
    const y=index*size*raster.height/448*style.heightScale
    const {count,start}=shape(presenter,raster,line.map(run=>run.text).join(""),0,y,scale,size,face)
    if (!count) return
    const bounds=inkBounds(presenter,count,start)
    width=Math.max(width,(bounds.right-bounds.left)*480/raster.height)
    top=Math.min(top,y+(bounds.top-y)*style.heightScale)
    bottom=Math.max(bottom,y+(bounds.bottom-y)*style.heightScale)
  })
  return {width,height:Number.isFinite(top)?(bottom-top)*448/raster.height:0}
}

// Glyph positions, metrics, and coverage come from the C++ font engine.
// The 2D host only uploads and submits its textured rectangles.
export function textSurface(presenter:TextPresenter,roleFace:RoleFace) {
  const glyphTextures=new Map<string,HTMLCanvasElement>()
  const pixelBudget=1024*1024
  let allocatedPixels=0
  function glyphTexture(id:number,u0:number,v0:number,u1:number,v1:number,colour:string) {
    const at=presenter._studioAtlas(id)/4
    if(!at) throw new Error("The presenter released the glyph atlas")
    const [pageWidth,pageHeight,pixels]=presenter.HEAPU32.subarray(at,at+3)
    const x=Math.round(u0*pageWidth), y=Math.round(v0*pageHeight)
    const width=Math.round(u1*pageWidth)-x, height=Math.round(v1*pageHeight)-y
    if(width<=0 || height<=0) return
    const key=`${id}/${x}/${y}/${width}/${height}/${colour}`
    const cached=glyphTextures.get(key)
    if(cached) return cached

    // Canvas smoothing can read beyond a drawImage source rectangle. Give
    // each glyph a transparent border so atlas packing cannot change its ink.
    const canvas=document.createElement("canvas")
    canvas.width=width+2
    canvas.height=height+2
    const ctx=canvas.getContext("2d")!
    const rgba=ctx.createImageData(canvas.width,canvas.height)
    for(let row=0;row<height;row++){
      const source=pixels+((y+row)*pageWidth+x)*4
      rgba.data.set(presenter.HEAPU8.subarray(source,source+width*4),((row+1)*canvas.width+1)*4)
    }
    ctx.putImageData(rgba,0,0)
    ctx.globalCompositeOperation="source-in"
    ctx.fillStyle=colour
    ctx.fillRect(0,0,canvas.width,canvas.height)
    const area=canvas.width*canvas.height
    if(area<=pixelBudget){
      if(glyphTextures.size>=512 || allocatedPixels+area>pixelBudget){
        glyphTextures.clear()
        allocatedPixels=0
      }
      glyphTextures.set(key,canvas)
      allocatedPixels+=area
    }
    return canvas
  }
  return (ctx:CanvasRenderingContext2D,caption:CaptionLines,x:number,y:number,scale:number,colour:string,
           role:MenuTextRole="row",size=defaultMenuFontSize,detail?:TextDetail,face=roleFace(role),layout?:AnchoredTextLayout)=>{
    if (face===null) return 0
    const exact=face
    const raster=ctx.canvas
    const {height}=raster
    const style=textStyles[role]
    let glyphs=0
    caption.forEach((line,index)=>{
      if (!line.length) return
      const topOfLine=y+index*size*height/448*style.heightScale
      const text=line.map(run=>run.text).join("")
      function shapeLine(target:Raster,ratio:number){
        let prefix=""
        const ends=line.slice(0,-1).map(run=>{
          prefix+=run.text
          return shape(presenter,target,prefix,x*ratio,topOfLine*ratio,scale,size,exact).count
        })
        return {...shape(presenter,target,text,x*ratio,topOfLine*ratio,scale,size,exact),ends}
      }
      const logical=shapeLine(raster,1)
      if (!logical.count) return
      glyphs+=logical.count
      const ink=inkBounds(presenter,logical.count,logical.start)
      const offset=style.rightAligned?x-ink.right:0
      const stretch=layout?.heightScale??style.heightScale
      const origin=layout?ink.top:topOfLine
      const measured={left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity}
      function paintLine(target:CanvasRenderingContext2D,{count,start,ends}:ReturnType<typeof shapeLine>,
                         detailedInk?:ReturnType<typeof inkBounds>){
        const sx=detailedInk?(ink.right-ink.left)/(detailedInk.right-detailedInk.left):1
        const sy=detailedInk?(ink.bottom-ink.top)/(detailedInk.bottom-detailedInk.top):1
        for(const shadow of style.shadow?[style.shadow,null]:[null]){
          let run=0
          for(let i=0;i<count;i++){
            while(run<ends.length && i>=ends[run]) run++
            const at=start+i*9
            const [left,top,right,bottom,u0,v0,u1,v1]=presenter.HEAPF32.subarray(at,at+8)
            const image=glyphTexture(presenter.HEAPU32[at+8],u0,v0,u1,v1,shadow?.colour??line[run].colour??colour)
            if(!image) continue
            const dx=(shadow?.x??0)*height/480
            const dy=(shadow?.y??0)*height/448
            const logicalLeft=detailedInk?ink.left+(left-detailedInk.left)*sx:left
            const logicalTop=detailedInk?ink.top+(top-detailedInk.top)*sy:top
            const glyphX=logicalLeft+offset
            const glyphY=topOfLine+(logicalTop-origin)*stretch+(layout?(x-glyphX)*layout.slant:0)
            const glyphWidth=(right-left)*sx, glyphHeight=(bottom-top)*sy*stretch
            target.drawImage(image,1,1,image.width-2,image.height-2,
              glyphX+dx,glyphY+dy,glyphWidth,glyphHeight)
            if(layout && target===ctx && !shadow){
              measured.left=Math.min(measured.left,glyphX)
              measured.top=Math.min(measured.top,glyphY)
              measured.right=Math.max(measured.right,glyphX+glyphWidth)
              measured.bottom=Math.max(measured.bottom,glyphY+glyphHeight)
            }
          }
        }
      }
      paintLine(ctx,logical)
      if(layout && Number.isFinite(measured.left)) layout.measure(measured)
      if(!detail)return
      const density=detail.density
      const expanded={width:Math.round(raster.width*density),height:Math.round(height*density)}
      const higher=shapeLine(expanded,density)
      const bounds=inkBounds(presenter,higher.count,higher.start)
      // Hinting can change advances at different raster sizes. Place the
      // sharper glyph coverage inside the established logical line bounds.
      if(bounds.right>bounds.left && bounds.bottom>bounds.top) paintLine(detail.context,higher,bounds)
      else paintLine(detail.context,shapeLine(raster,1))
    })
    return glyphs
  }
}
