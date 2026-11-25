import type { LayoutSize, LayoutBox, Point, ImageCrop, ImageLayout, ImageTransform, ImageSurface, ImageSizeBounds } from "../core/menu-document"
import { ImageFit, ImageOverflow, TextureAddress, TextureFilter } from "../core/menu-document"
import { fittedRadius,largestRadius,type RectangleRadius } from "../core/rectangle-radius"
import { colourHex, type Rgba8 } from "../core/menu-appearance"
import type { ImageSelection } from "../core/image-resources"
import type { FramePoint } from "../core/menu-frame"
import { normalizeAuthoredNumber } from "../core/number-format"
import { spriteUvBias } from "../core/menu-frame"
import { sampleTexture, texturePixels } from "./texture-sampling"

export type PaintContext=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D

type Raster=ImageBitmap|OffscreenCanvas
const croppedImages=new WeakMap<ImageBitmap,{crop:ImageCrop;source:OffscreenCanvas}>()
const paddedImages=new WeakMap<Raster,{wrap:boolean;source:OffscreenCanvas}>()
const tintedImages=new WeakMap<Raster,{
  context:OffscreenCanvasRenderingContext2D;original:ImageData;output:ImageData;rgb:string
}>()
const white:Rgba8=[255,255,255,255]
const surfaceLayers=new WeakMap<PaintContext,OffscreenCanvasRenderingContext2D>()
const mappedLayers=new WeakMap<PaintContext,OffscreenCanvasRenderingContext2D>()

export function imageTransformMatrix(center:Point,scale:LayoutSize,transform?:ImageTransform) {
  if(!transform || (!transform.rotation && !transform.flipX && !transform.flipY)) return undefined
  return new DOMMatrix().translate(center.x,center.y).scale(scale.width,scale.height)
    .rotate(transform.rotation).scale(transform.flipX?-1:1,transform.flipY?-1:1)
    .scale(1/scale.width,1/scale.height).translate(-center.x,-center.y)
}

export function imageRectMatrix(origin:Point,destination:LayoutSize,logicalSize:LayoutSize,transform?:ImageTransform) {
  if(destination.width<=0 || destination.height<=0 || logicalSize.width<=0 || logicalSize.height<=0) return undefined
  return imageTransformMatrix({x:origin.x+destination.width/2,y:origin.y+destination.height/2},
    {width:destination.width/logicalSize.width,height:destination.height/logicalSize.height},transform)
}

export function transformImageQuad(points:FramePoint[],scale:LayoutSize,transform?:ImageTransform):FramePoint[] {
  const center=points.reduce(({x,y},[px,py])=>({x:x+px/points.length,y:y+py/points.length}),{x:0,y:0})
  const matrix=imageTransformMatrix(center,scale,transform)
  return matrix?points.map(([x,y])=>{
    const point=matrix.transformPoint({x,y})
    return [point.x,point.y]
  }):points
}

export type ResizeAxis=-1|0|1

export function resizeImageBox(box:LayoutBox, delta:Point, handle:readonly [ResizeAxis,ResizeAxis],
                               transform:ImageTransform|undefined, aspectLocked:boolean, anchorScale:Point,
                               minimumSize:number,bounds:ImageSizeBounds):LayoutBox {
  const [hx,hy]=handle
  const matrix=imageTransformMatrix({x:0,y:0},{width:1,height:1},transform)
  const local=matrix?.inverse().transformPoint(delta)??delta
  const minWidth=Math.max(0.01,minimumSize,bounds.min.width),minHeight=Math.max(0.01,minimumSize,bounds.min.height)
  const {width:maxWidth,height:maxHeight}=bounds.max
  const clamp=(value:number,lower:number,upper:number)=>Math.min(upper,Math.max(lower,value))
  if(((hx || aspectLocked) && minWidth>maxWidth) || ((hy || aspectLocked) && minHeight>maxHeight))return box
  let width=hx?clamp(box.width+local.x*hx,minWidth,maxWidth):box.width
  let height=hy?clamp(box.height+local.y*hy,minHeight,maxHeight):box.height
  if(aspectLocked){
    const x=local.x*hx/box.width,y=local.y*hy/box.height
    const min=Math.max(minWidth/box.width,minHeight/box.height)
    const max=Math.min(maxWidth/box.width,maxHeight/box.height)
    if(min>max)return box
    const requested=1+(Math.abs(x)>=Math.abs(y)?x:y)
    const scale=clamp(requested,min,max)
    width=box.width*scale
    height=box.height*scale
  }
  const dw=width-box.width,dh=height-box.height
  const localShift={x:hx*dw/2,y:hy*dh/2}
  const shift=matrix?.transformPoint(localShift)??localShift
  const x=box.x+(shift.x-dw/2)*anchorScale.x
  const y=box.y+(shift.y-dh/2)*anchorScale.y
  if(Math.abs(x)>16384 || Math.abs(y)>16384) return box
  const preserve=(next:number,original:number)=>Math.abs(next-original)<1e-9?original:normalizeAuthoredNumber(next)
  return {x:preserve(x,box.x),y:preserve(y,box.y),width:preserve(width,box.width),height:preserve(height,box.height)}
}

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

export function tintImage(source:Raster,tint:Rgba8,ownerTint:Rgba8=[255,255,255,255]):Raster {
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

function drawMappedImage(ctx:PaintContext, raster:Raster, box:LayoutBox, area:LayoutBox,
                         layout:ImageLayout, tint:Rgba8, ownerTint:Rgba8) {
  const matrix=ctx.getTransform(), inverse=matrix.inverse()
  const corners=[[area.x,area.y],[area.x+area.width,area.y],
    [area.x,area.y+area.height],[area.x+area.width,area.y+area.height]]
    .map(([x,y])=>matrix.transformPoint({x,y}))
  const left=Math.max(0,Math.floor(Math.min(...corners.map(point=>point.x))))
  const top=Math.max(0,Math.floor(Math.min(...corners.map(point=>point.y))))
  const width=Math.min(ctx.canvas.width,Math.ceil(Math.max(...corners.map(point=>point.x))))-left
  const height=Math.min(ctx.canvas.height,Math.ceil(Math.max(...corners.map(point=>point.y))))-top
  if(width<=0 || height<=0)return
  let layer=mappedLayers.get(ctx)
  if(!layer){
    layer=new OffscreenCanvas(width,height).getContext("2d")!
    mappedLayers.set(ctx,layer)
  }
  if(layer.canvas.width!==width)layer.canvas.width=width
  if(layer.canvas.height!==height)layer.canvas.height=height
  const pixels=layer.createImageData(width,height)
  const source=texturePixels(raster), texel=new Float64Array(4)
  const tile=layout.fit===ImageFit.Tile, wrap=tile || layout.address===TextureAddress.Wrap
  const linear=layout.filter===TextureFilter.Linear
  const [[u0,v0],[u1,v1],[u2,v2],[u3,v3]]=layout.uvs!
  const red=tint[0]*ownerTint[0]/255,green=tint[1]*ownerTint[1]/255,blue=tint[2]*ownerTint[2]/255
  for(let y=0;y<height;y++){
    const start=inverse.transformPoint({x:left+0.5,y:top+y+0.5})
    for(let x=0;x<width;x++){
      let s=(start.x+inverse.a*x-box.x)/box.width
      let t=(start.y+inverse.b*x-box.y)/box.height
      if(tile){s-=Math.floor(s);t-=Math.floor(t)}
      else {s=Math.max(0,Math.min(1,s));t=Math.max(0,Math.min(1,t))}
      // The two triangles share the top-right to bottom-left diagonal.
      const u=s+t<=1?u0+(u1-u0)*s+(u2-u0)*t:u3+(u2-u3)*(1-s)+(u1-u3)*(1-t)
      const v=s+t<=1?v0+(v1-v0)*s+(v2-v0)*t:v3+(v2-v3)*(1-s)+(v1-v3)*(1-t)
      sampleTexture(source,wrap,linear,u,v,texel)
      const offset=(y*width+x)*4
      pixels.data[offset]=texel[0]*red
      pixels.data[offset+1]=texel[1]*green
      pixels.data[offset+2]=texel[2]*blue
      pixels.data[offset+3]=texel[3]*255
    }
  }
  layer.putImageData(pixels,0,0)
  ctx.resetTransform()
  ctx.drawImage(layer.canvas,left,top)
}

export function drawMenuImage(ctx:PaintContext,image:ImageBitmap|undefined,origin:Point,destination:LayoutSize,
                              logicalSize:LayoutSize,layout:ImageLayout,ownerTint=white,getRaster?:(selection:ImageSelection)=>ImageBitmap){
  if(layout.visible===false || destination.width<=0 || destination.height<=0 || logicalSize.width<=0 || logicalSize.height<=0) return
  if(layout.surface){
    drawImageSurface(ctx,image,origin,destination,logicalSize,layout,layout.surface,ownerTint,getRaster)
    return
  }
  if(!image)return
  const tint=layout.tint??white
  const tintAlpha=tint[3]*ownerTint[3]/65025
  if(tintAlpha===0) return
  const {x,y}=origin
  const sample=sampleImage(image,layout.crop)
  const tile=layout.fit===ImageFit.Tile
  const fitX=logicalSize.width/sample.width, fitY=logicalSize.height/sample.height
  const naturalSize=layout.fit===ImageFit.Center || tile
  const fit=naturalSize?1:layout.fit===ImageFit.Fit?Math.min(fitX,fitY):Math.max(fitX,fitY)
  const stretch=layout.fit===ImageFit.Stretch
  const width=stretch?destination.width:sample.width*fit*destination.width/logicalSize.width
  const height=stretch?destination.height:sample.height*fit*destination.height/logicalSize.height
  const left=x+(destination.width-width)*layout.alignX/2
  const top=y+(destination.height-height)*layout.alignY/2
  ctx.save()
  const matrix=imageRectMatrix(origin,destination,logicalSize,layout.transform)
  if(matrix) ctx.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f)
  if(tintAlpha!==1) ctx.globalAlpha*=tintAlpha
  ctx.imageSmoothingEnabled=layout.filter===TextureFilter.Linear
  // The fitted image always has its own texel boundary. Overflow can reveal
  // centered artwork outside the destination; Fill/Crop and Tile fill the box.
  const clipDestination=layout.overflow!==ImageOverflow.Visible || layout.fit===ImageFit.FillCrop
  ctx.beginPath()
  const clipX=tile?x:clipDestination?Math.max(x,left):left
  const clipY=tile?y:clipDestination?Math.max(y,top):top
  const clipRight=tile?x+destination.width:clipDestination?Math.min(x+destination.width,left+width):left+width
  const clipBottom=tile?y+destination.height:clipDestination?Math.min(y+destination.height,top+height):top+height
  ctx.rect(clipX,clipY,clipRight-clipX,clipBottom-clipY)
  ctx.clip()
  if(layout.uvs){
    drawMappedImage(ctx,sample,{x:left,y:top,width,height},
      {x:clipX,y:clipY,width:clipRight-clipX,height:clipBottom-clipY},layout,tint,ownerTint)
  }else if(tile){
    // Tile lays out repeated copies at their natural size, independently of
    // the source sprite's UV bias used by the other fitting modes.
    const pattern=ctx.createPattern(tintImage(sample,tint,ownerTint),"repeat")
    if(pattern){
      pattern.setTransform(new DOMMatrix().translate(left,top).scale(width/sample.width,height/sample.height))
      ctx.fillStyle=pattern
      ctx.fillRect(x,y,destination.width,destination.height)
    }
  }else{
    // Stock sprite vertices map the same destination to UVs from 1/1024
    // through 1 + 1/1024. Move the sampled raster, leaving geometry fixed.
    const texelX=width/sample.width,texelY=height/sample.height
    const source=tintImage(addressedImage(sample,layout.address===TextureAddress.Wrap),tint,ownerTint)
    const bias=layout.uvBias??spriteUvBias
    ctx.drawImage(source,left-width*bias-texelX,top-height*bias-texelY,
      width+2*texelX,height+2*texelY)
  }
  ctx.restore()
}

// Canvas rasterizes a fully square rect and a partly rounded rect differently
// at their square vertices. Clip each curved corner locally so editing it cannot
// change antialiasing at an unrelated corner.
function rectangleCornerCuts(width:number,height:number,radius:RectangleRadius):Path2D[] {
  if(!largestRadius(radius))return []
  const padding=Math.max(width,height,1)
  const radii=typeof radius==="number"?[radius,radius,radius,radius]:radius
  const cuts:Path2D[]=[]
  radii.forEach((r,index)=>{
    if(!r)return
    const local=new Path2D()
    local.moveTo(-padding,-padding)
    local.lineTo(r,-padding)
    local.lineTo(r,0)
    local.arcTo(0,0,0,r,r)
    local.lineTo(-padding,r)
    local.closePath()
    const right=index===1 || index===2,bottom=index>=2
    const cut=new Path2D()
    cut.addPath(local,new DOMMatrix([right?-1:1,0,0,bottom?-1:1,right?width:0,bottom?height:0]))
    cuts.push(cut)
  })
  return cuts
}

export function rectangleOutline(width:number,height:number,radius:RectangleRadius) {
  const corner=new Path2D()
  const [tl,tr,br,bl]=typeof radius==="number"?[radius,radius,radius,radius]:radius
  corner.moveTo(width/2,0)
  // A straight Bézier keeps the square outline on the same canvas raster path as a curved outline.
  corner.quadraticCurveTo((width/2+width-tr)/2,0,width-tr,0)
  if(tr)corner.arcTo(width,0,width,tr,tr)
  corner.lineTo(width,height-br)
  if(br)corner.arcTo(width,height,width-br,height,br)
  corner.lineTo(bl,height)
  if(bl)corner.arcTo(0,height,0,height-bl,bl)
  corner.lineTo(0,tl)
  if(tl)corner.arcTo(0,0,tl,0,tl)
  corner.closePath()
  return corner
}

function drawImageSurface(ctx:PaintContext,image:ImageBitmap|undefined,origin:Point,destination:LayoutSize,
                          logical:LayoutSize,layout:ImageLayout,surface:ImageSurface,ownerTint:Rgba8,
                          raster?:(selection:ImageSelection)=>ImageBitmap) {
  const {stroke,fill,background}=surface
  const alpha=ctx.globalAlpha
  if(alpha===0)return
  const {width,height}=logical
  const radius=fittedRadius(surface.radius,width,height)
  const cuts=rectangleCornerCuts(width,height,radius)
  const composite=!!fill || !!stroke || cuts.length>0
  let target=ctx
  if(composite){
    let layer=surfaceLayers.get(ctx)
    if(!layer || layer.canvas.width!==ctx.canvas.width || layer.canvas.height!==ctx.canvas.height){
      layer=new OffscreenCanvas(ctx.canvas.width,ctx.canvas.height).getContext("2d")!
      surfaceLayers.set(ctx,layer)
    }
    layer.resetTransform()
    layer.clearRect(0,0,layer.canvas.width,layer.canvas.height)
    layer.setTransform(ctx.getTransform())
    target=layer
  }
  const matrix=imageRectMatrix(origin,destination,logical,layout.transform)
  const bounds=new Path2D()
  bounds.rect(0,0,width,height)
  const position={x:0,y:0}
  const inner={...layout,transform:undefined,surface:undefined}
  target.save()
  if(matrix)target.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f)
  target.translate(origin.x,origin.y)
  target.scale(destination.width/width,destination.height/height)
  target.save()
  if(fill){
    if(background && raster){
      target.save()
      target.clip(bounds)
      drawMenuImage(target,raster(background),position,logical,logical,{
        ...inner,crop:undefined,uvs:undefined,tint:fill,overflow:ImageOverflow.Clip,
      })
      target.restore()
    }else{
      target.fillStyle=colourHex(fill)
      target.fill(bounds)
    }
  }
  if(largestRadius(radius)>0)target.clip(bounds)
  drawMenuImage(target,image,position,logical,logical,inner,ownerTint)
  target.restore()
  if(cuts.length){
    target.save()
    target.globalCompositeOperation="destination-out"
    target.fillStyle="#000"
    for(const cut of cuts)target.fill(cut)
    target.restore()
  }
  if(stroke){
    // Preserve the native perimeter's dash phase on dashed and dotted strokes.
    const corner=stroke.style?new Path2D():rectangleOutline(width,height,radius)
    if(stroke.style)corner.roundRect(0,0,width,height,radius)
    if(stroke.position===0)target.clip(corner)
    if(stroke.position===2){
      const outside=new Path2D()
      const padding=stroke.width*2
      outside.rect(-padding,-padding,width+padding*2,height+padding*2)
      outside.addPath(corner)
      target.clip(outside,"evenodd")
    }
    const weight=stroke.width
    target.lineWidth=weight*(stroke.position===1?1:2)
    target.strokeStyle=colourHex(stroke.colour)
    target.setLineDash(stroke.style===1?[3*weight,2*weight]:stroke.style===2?[weight,weight]:[])
    target.stroke(corner)
  }
  target.restore()
  if(composite){
    ctx.save()
    ctx.resetTransform()
    ctx.drawImage(target.canvas,0,0)
    ctx.restore()
  }
}
