import type { LayoutSize, Point, ImageCrop, ImageLayout } from "../core/menu-document"
import { ImageFit, TextureFilter } from "../core/menu-document"
import type { Rgba8 } from "../core/menu-appearance"

export type PaintContext=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D

type Raster=ImageBitmap|OffscreenCanvas
const croppedImages=new WeakMap<ImageBitmap,{crop:ImageCrop;source:OffscreenCanvas}>()
const tintedImages=new WeakMap<Raster,{
  context:OffscreenCanvasRenderingContext2D;original:ImageData;output:ImageData;rgb:number
}>()

function sampleImage(image:ImageBitmap,crop?:ImageCrop) {
  if(!crop || crop.x===0 && crop.y===0 && crop.width===image.width && crop.height===image.height) return image
  const {x,y,width,height}=crop
  const cached=croppedImages.get(image)
  if(cached && cached.crop.x===x && cached.crop.y===y && cached.crop.width===width && cached.crop.height===height)
    return cached.source
  // Isolate the source texels before scaling so linear sampling at the crop
  // edges cannot bleed in neighboring artwork from the original image.
  const source=new OffscreenCanvas(width,height)
  const context=source.getContext("2d")!
  context.drawImage(image,x,y,width,height,0,0,width,height)
  croppedImages.set(image,{crop,source})
  return source
}

function tintImage(source:Raster,[red,green,blue]:Rgba8):Raster {
  if(red===255 && green===255 && blue===255) return source
  const rgb=(red<<16)|(green<<8)|blue
  let cached=tintedImages.get(source)
  if(!cached){
    const {width,height}=source
    const context=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true})!
    context.drawImage(source,0,0)
    cached={context,original:context.getImageData(0,0,width,height),
      output:context.createImageData(width,height),rgb:-1}
    tintedImages.set(source,cached)
  }
  if(cached.rgb!==rgb){
    const {original,output,context}=cached
    // The decoder has already applied the chosen mask. Preserve its alpha
    // while multiplying the straight sRGB channels of the sampled texels.
    const input=original.data, result=output.data
    const r=red/255,g=green/255,b=blue/255
    for(let i=0;i<input.length;i+=4){
      result[i]=input[i]*r
      result[i+1]=input[i+1]*g
      result[i+2]=input[i+2]*b
      result[i+3]=input[i+3]
    }
    context.putImageData(output,0,0)
    cached.rgb=rgb
  }
  return cached.context.canvas
}

export function drawMenuImage(ctx:PaintContext,image:ImageBitmap,origin:Point,destination:LayoutSize,
                              logicalSize:LayoutSize,layout:ImageLayout){
  if(destination.width<=0 || destination.height<=0 || logicalSize.width<=0 || logicalSize.height<=0) return
  const tint=layout.tint
  if(tint?.[3]===0) return
  const {x,y}=origin
  const sample=sampleImage(image,layout.crop)
  const source=tint?tintImage(sample,tint):sample
  ctx.save()
  if(tint && tint[3]!==255) ctx.globalAlpha*=tint[3]/255
  ctx.imageSmoothingEnabled=layout.filter===TextureFilter.Linear
  if(layout.fit===ImageFit.Stretch){
    ctx.drawImage(source,x,y,destination.width,destination.height)
  }else{
    const fitX=logicalSize.width/source.width, fitY=logicalSize.height/source.height
    const naturalSize=layout.fit===ImageFit.Center || layout.fit===ImageFit.Tile
    const fit=naturalSize?1:layout.fit===ImageFit.Fit?Math.min(fitX,fitY):Math.max(fitX,fitY)
    const width=source.width*fit*destination.width/logicalSize.width
    const height=source.height*fit*destination.height/logicalSize.height
    const offsetX=(destination.width-width)*layout.alignX/2
    const offsetY=(destination.height-height)*layout.alignY/2
    ctx.beginPath()
    ctx.rect(x,y,destination.width,destination.height)
    ctx.clip()
    if(layout.fit===ImageFit.Tile){
      const pattern=ctx.createPattern(source,"repeat")
      if(pattern){
        pattern.setTransform(new DOMMatrix().translate(x+offsetX,y+offsetY).scale(width/source.width,height/source.height))
        ctx.fillStyle=pattern
        ctx.fillRect(x,y,destination.width,destination.height)
      }
    }else{
      ctx.drawImage(source,x+offsetX,y+offsetY,width,height)
    }
  }
  ctx.restore()
}
