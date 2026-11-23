import type { FramePoint } from "../core/menu-frame"
import type { Rgba8 } from "../core/menu-appearance"
import type { PaintContext } from "./menu-image"

export type FrameTexture={image:ImageBitmap;uvs:FramePoint[];wrap:boolean;linear:boolean}
const textures=new WeakMap<ImageBitmap,ImageData>()
const layers=new WeakMap<PaintContext,OffscreenCanvasRenderingContext2D>()
const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value))

function texels(image:ImageBitmap){
  const cached=textures.get(image)
  if(cached)return cached
  const context=new OffscreenCanvas(image.width,image.height).getContext("2d",{willReadFrequently:true})!
  context.drawImage(image,0,0)
  const pixels=context.getImageData(0,0,image.width,image.height)
  textures.set(image,pixels)
  return pixels
}

function triangle(a:FramePoint,b:FramePoint,c:FramePoint){
  const bx=b[0]-a[0], by=b[1]-a[1], cx=c[0]-a[0], cy=c[1]-a[1]
  const area=bx*cy-by*cx
  return (x:number,y:number,out:Float64Array)=>{
    const px=x-a[0], py=y-a[1]
    out[1]=(px*cy-py*cx)/area
    out[2]=(bx*py-by*px)/area
    out[0]=1-out[1]-out[2]
  }
}

function sample(source:ImageData,wrap:boolean,linear:boolean,u:number,v:number,out:Float64Array){
  const {data,width,height}=source
  const address=(value:number,size:number)=>wrap?((value%size)+size)%size:clamp(value,0,size-1)
  const x=u*width, y=v*height
  if(!linear){
    const i=4*(address(Math.floor(y),height)*width+address(Math.floor(x),width))
    for(let channel=0;channel<4;channel++)out[channel]=data[i+channel]/255
    return
  }
  const startX=Math.floor(x-0.5), startY=Math.floor(y-0.5)
  const left=address(startX,width), right=address(startX+1,width)
  const top=address(startY,height)*width, bottom=address(startY+1,height)*width
  const dx=x-0.5-startX, dy=y-0.5-startY
  const a=4*(top+left), b=4*(top+right), c=4*(bottom+left), d=4*(bottom+right)
  for(let channel=0;channel<4;channel++){
    const upper=data[a+channel]*(1-dx)+data[b+channel]*dx
    const lower=data[c+channel]*(1-dx)+data[d+channel]*dx
    out[channel]=(upper*(1-dy)+lower*dy)/255
  }
}

export function paintFrameFill(ctx:PaintContext,path:Path2D,points:FramePoint[],colours:Rgba8[],texture?:FrameTexture){
  const left=clamp(Math.floor(Math.min(...points.map(point=>point[0]))),0,ctx.canvas.width)
  const top=clamp(Math.floor(Math.min(...points.map(point=>point[1]))),0,ctx.canvas.height)
  const width=clamp(Math.ceil(Math.max(...points.map(point=>point[0]))),0,ctx.canvas.width)-left
  const height=clamp(Math.ceil(Math.max(...points.map(point=>point[1]))),0,ctx.canvas.height)-top
  if(width<=0 || height<=0)return
  // Source triangle fan C, D, B, A. The two triangles share the C–B edge.
  const first=[1,0,2], second=[1,2,3]
  const abc=triangle(points[1],points[0],points[2]), acd=triangle(points[1],points[2],points[3])
  const weights=new Float64Array(3), texel=new Float64Array(4).fill(1)
  const source=texture && texels(texture.image)
  let layer=layers.get(ctx)
  if(!layer){
    layer=new OffscreenCanvas(width,height).getContext("2d")!
    layers.set(ctx,layer)
  }
  if(layer.canvas.width!==width)layer.canvas.width=width
  if(layer.canvas.height!==height)layer.canvas.height=height
  const pixels=layer.createImageData(width,height)
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      const px=left+x+0.5, py=top+y+0.5
      abc(px,py,weights)
      let indices=first
      if(weights[1]<0){
        indices=second
        acd(px,py,weights)
      }
      // Extend edge samples to partially covered pixels. The path clips
      // coverage after interpolation so fractional boundaries keep their alpha.
      if(weights.some(weight=>weight<0)){
        for(let i=0;i<3;i++)weights[i]=Math.max(0,weights[i])
        const sum=weights[0]+weights[1]+weights[2]
        for(let i=0;i<3;i++)weights[i]/=sum
      }
      const [a,b,c]=indices,w0=weights[0],w1=weights[1],w2=weights[2]
      if(texture && source){
        const [ua,va]=texture.uvs[a], [ub,vb]=texture.uvs[b], [uc,vc]=texture.uvs[c]
        sample(source,texture.wrap,texture.linear,ua*w0+ub*w1+uc*w2,va*w0+vb*w1+vc*w2,texel)
      }
      const offset=4*(y*width+x)
      for(let i=0;i<4;i++)pixels.data[offset+i]=(colours[a][i]*w0+colours[b][i]*w1+colours[c][i]*w2)*texel[i]
    }
  }
  layer.putImageData(pixels,0,0)
  ctx.save()
  ctx.clip(path)
  ctx.drawImage(layer.canvas,left,top)
  ctx.restore()
}
