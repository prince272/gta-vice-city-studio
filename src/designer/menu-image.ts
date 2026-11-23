import type { LayoutSize, Point, ImageCrop, ImageLayout } from "../core/menu-document"
import { ImageFit, TextureAddress, TextureFilter } from "../core/menu-document"
import type { Rgba8 } from "../core/menu-appearance"

export type PaintContext=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D

type Raster=ImageBitmap|OffscreenCanvas
const croppedImages=new WeakMap<ImageBitmap,{crop:ImageCrop;source:OffscreenCanvas}>()
const paddedImages=new WeakMap<Raster,{wrap:boolean;source:OffscreenCanvas}>()
const tintedImages=new WeakMap<Raster,{
  context:OffscreenCanvasRenderingContext2D;original:ImageData;output:ImageData;rgb:string
}>()
const white:Rgba8=[255,255,255,255]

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

function addressedImage(source:Raster,wrap:boolean) {
  const cached=paddedImages.get(source)
  if(cached?.wrap===wrap)return cached.source
  const {width,height}=source
  const padded=new OffscreenCanvas(width+2,height+2)
  const context=padded.getContext("2d")!
  // One texel on each edge supplies both the source UV offset and the
  // neighboring sample for linear filtering, including at the corners.
  const columns=[[wrap?width-1:0,1,0],[0,width,1],[wrap?0:width-1,1,width+1]]
  const rows=[[wrap?height-1:0,1,0],[0,height,1],[wrap?0:height-1,1,height+1]]
  for(const [sourceY,h,y] of rows){
    for(const [sourceX,w,x] of columns)context.drawImage(source,sourceX,sourceY,w,h,x,y,w,h)
  }
  paddedImages.set(source,{wrap,source:padded})
  return padded
}

function tintImage(source:Raster,tint:Rgba8,ownerTint:Rgba8):Raster {
  const r=tint[0]*ownerTint[0]/65025
  const g=tint[1]*ownerTint[1]/65025
  const b=tint[2]*ownerTint[2]/65025
  if(r===1 && g===1 && b===1) return source
  const rgb=`${r}/${g}/${b}`
  let cached=tintedImages.get(source)
  if(!cached){
    const {width,height}=source
    const context=new OffscreenCanvas(width,height).getContext("2d",{willReadFrequently:true})!
    context.drawImage(source,0,0)
    cached={context,original:context.getImageData(0,0,width,height),
      output:context.createImageData(width,height),rgb:""}
    tintedImages.set(source,cached)
  }
  if(cached.rgb!==rgb){
    const {original,output,context}=cached
    // The decoder has already applied the chosen mask. Preserve its alpha
    // while multiplying the straight sRGB channels of the sampled texels.
    const input=original.data, result=output.data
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
                              logicalSize:LayoutSize,layout:ImageLayout,ownerTint=white){
  if(destination.width<=0 || destination.height<=0 || logicalSize.width<=0 || logicalSize.height<=0) return
  const tint=layout.tint??white
  const tintAlpha=tint[3]*ownerTint[3]/65025
  if(tintAlpha===0) return
  const {x,y}=origin
  const sample=sampleImage(image,layout.crop)
  const tile=layout.fit===ImageFit.Tile
  const raster=tile?sample:addressedImage(sample,layout.address===TextureAddress.Wrap)
  const source=tintImage(raster,tint,ownerTint)
  const fitX=logicalSize.width/sample.width, fitY=logicalSize.height/sample.height
  const naturalSize=layout.fit===ImageFit.Center || tile
  const fit=naturalSize?1:layout.fit===ImageFit.Fit?Math.min(fitX,fitY):Math.max(fitX,fitY)
  const stretch=layout.fit===ImageFit.Stretch
  const width=stretch?destination.width:sample.width*fit*destination.width/logicalSize.width
  const height=stretch?destination.height:sample.height*fit*destination.height/logicalSize.height
  const left=x+(destination.width-width)*layout.alignX/2
  const top=y+(destination.height-height)*layout.alignY/2
  ctx.save()
  if(tintAlpha!==1) ctx.globalAlpha*=tintAlpha
  ctx.imageSmoothingEnabled=layout.filter===TextureFilter.Linear
  ctx.beginPath()
  const clipX=tile?x:Math.max(x,left),clipY=tile?y:Math.max(y,top)
  const clipRight=tile?x+destination.width:Math.min(x+destination.width,left+width)
  const clipBottom=tile?y+destination.height:Math.min(y+destination.height,top+height)
  ctx.rect(clipX,clipY,clipRight-clipX,clipBottom-clipY)
  ctx.clip()
  if(tile){
    // Tile lays out repeated copies at their natural size, independently of
    // the source sprite's UV bias used by the other fitting modes.
    const pattern=ctx.createPattern(source,"repeat")
    if(pattern){
      pattern.setTransform(new DOMMatrix().translate(left,top).scale(width/sample.width,height/sample.height))
      ctx.fillStyle=pattern
      ctx.fillRect(x,y,destination.width,destination.height)
    }
  }else{
    // Stock sprite vertices map the same destination to UVs from 1/1024
    // through 1 + 1/1024. Move the sampled raster, leaving geometry fixed.
    const texelX=width/sample.width,texelY=height/sample.height
    ctx.drawImage(source,left-width/1024-texelX,top-height/1024-texelY,
      width+2*texelX,height+2*texelY)
  }
  ctx.restore()
}
