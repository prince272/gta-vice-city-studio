import type { CaptionLines } from "../core/menu-caption"

export interface TextPresenter {
  HEAPF32:Float32Array
  HEAPU32:Uint32Array
  HEAPU8:Uint8Array
  _malloc(size:number):number
  _free(address:number):void
  stringToUTF8(value:string,address:number,capacity:number):void
  _studioText(width:number,height:number,caption:number,x:number,y:number,scale:number):number
  _studioGlyphs():number
  _studioAtlas(id:number):number
}
interface Raster { width:number; height:number }

function shape(presenter:TextPresenter,raster:Raster,caption:string,x:number,y:number,scale:number){
  const capacity=new TextEncoder().encode(caption).length+1
  const address=presenter._malloc(capacity)
  if(!address) throw new Error("The presenter could not allocate the caption")
  try{
    presenter.stringToUTF8(caption,address,capacity)
    const count=presenter._studioText(raster.width,raster.height,address,x,y,scale)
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

const lineSpacing = 21
// Measure and paint the same foreground quads. Shadows do not enlarge layout.
export function measureMenuText(presenter:TextPresenter,raster:Raster,caption:CaptionLines,scale:number) {
  let width=0,top=Infinity,bottom=-Infinity
  caption.forEach((line,index)=>{
    if (!line.length) return
    const y=index*lineSpacing*raster.height/448
    const {count,start}=shape(presenter,raster,line.map(run=>run.text).join(""),0,y,scale)
    if (!count) return
    const bounds=inkBounds(presenter,count,start)
    width=Math.max(width,(bounds.right-bounds.left)*480/raster.height)
    top=Math.min(top,bounds.top)
    bottom=Math.max(bottom,bounds.bottom)
  })
  return {width,height:Number.isFinite(top)?(bottom-top)*448/raster.height:0}
}

// Glyph positions, metrics, and coverage come from the C++ font engine.
// The 2D host only uploads and submits its textured rectangles.
export function textSurface(presenter:TextPresenter) {
  const textures=new Map<string,HTMLCanvasElement>()
  function atlas(id:number,colour:string) {
    const key=id+"/"+colour
    let canvas=textures.get(key)
    if(canvas) return canvas
    const at=presenter._studioAtlas(id)/4
    if(!at) throw new Error("The presenter released the glyph atlas")
    const [width,height,pixels]=presenter.HEAPU32.subarray(at,at+3)
    canvas=document.createElement("canvas")
    canvas.width=width; canvas.height=height
    const ctx=canvas.getContext("2d")!
    const rgba=ctx.createImageData(width,height)
    rgba.data.set(presenter.HEAPU8.subarray(pixels,pixels+width*height*4))
    ctx.putImageData(rgba,0,0)
    ctx.globalCompositeOperation="source-in"
    ctx.fillStyle=colour;ctx.fillRect(0,0,width,height)
    if(textures.size>=32) textures.clear()
    textures.set(key,canvas)
    return canvas
  }
  return (ctx:CanvasRenderingContext2D,caption:CaptionLines,x:number,y:number,scale:number,colour:string,heading=false)=>{
    const {height}=ctx.canvas
    let glyphs=0
    caption.forEach((line,index)=>{
      if (!line.length) return
      const topOfLine=y+index*lineSpacing*height/448*(heading?2:1)
      const text=line.map(run=>run.text).join("")
      let prefix=""
      const ends=line.slice(0,-1).map(run=>{
        prefix+=run.text
        return shape(presenter,ctx.canvas,prefix,x,topOfLine,scale).count
      })
      const {count,start}=shape(presenter,ctx.canvas,text,x,topOfLine,scale)
      if (!count) return
      glyphs+=count
      const offset=heading?x-inkBounds(presenter,count,start).right:0
      for(const shadow of [true,false]){
        let run=0
        for(let i=0;i<count;i++){
          while(run<ends.length && i>=ends[run]) run++
          const at=start+i*9
          const [left,top,right,bottom,u0,v0,u1,v1]=presenter.HEAPF32.subarray(at,at+8)
          const image=atlas(presenter.HEAPU32[at+8],shadow?(heading?"#1e1e1e":"#000000"):line[run].colour??colour)
          const dx=shadow?(heading?-7:2)*height/480:0
          const dy=shadow?(heading?7:2)*height/448:0
          const stretch=heading?2:1
          ctx.drawImage(image,u0*image.width,v0*image.height,(u1-u0)*image.width,(v1-v0)*image.height,
            left+offset+dx,topOfLine+(top-topOfLine)*stretch+dy,right-left,(bottom-top)*stretch)
        }
      }
    })
    return glyphs
  }
}
