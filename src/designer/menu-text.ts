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

// Use the submitted foreground quads on the active raster. Paint effects such
// as the separate shadow pass do not enlarge the content layout.
export function measureMenuText(presenter:TextPresenter,raster:Raster,caption:string,scale:number) {
  const {count,start}=shape(presenter,raster,caption,0,0,scale)
  if(!count)return {width:0,height:0}
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
  for(let i=0;i<count;i++){
    const at=start+i*9
    const glyph=presenter.HEAPF32
    left=Math.min(left,glyph[at])
    top=Math.min(top,glyph[at+1])
    right=Math.max(right,glyph[at+2])
    bottom=Math.max(bottom,glyph[at+3])
  }
  return {width:(right-left)*480/raster.height,height:(bottom-top)*448/raster.height}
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
  return (ctx:CanvasRenderingContext2D,caption:string,x:number,y:number,scale:number,colour:string)=>{
    const {height}=ctx.canvas
    const {count,start}=shape(presenter,ctx.canvas,caption,x,y,scale)
    for(const shadow of [true,false]){
        for(let i=0;i<count;i++){
          const at=start+i*9
          const [left,top,right,bottom,u0,v0,u1,v1]=presenter.HEAPF32.subarray(at,at+8)
          const image=atlas(presenter.HEAPU32[at+8],shadow?"#000000":colour)
          ctx.drawImage(image,u0*image.width,v0*image.height,(u1-u0)*image.width,(v1-v0)*image.height,
            left+(shadow?2*height*4/3/640:0),top+(shadow?2*height/448:0),right-left,bottom-top)
        }
    }
    return count
  }
}
