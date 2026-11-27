import {alphaBounds,type InkBounds} from "./ink-bounds"
import type {TextDetail} from "./menu-text"
import type {ImageId,ImageSelection} from "../core/image-resources"

export type TogglePaint={mode:number;checkedImage?:ImageId|null;uncheckedImage?:ImageId|null}
export type ToggleRaster=(selection:ImageSelection)=>ImageBitmap

export function paintSettingToggle(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,style:TogglePaint,
  checked:boolean,right:number,top:number,edge:number,colour:string,alpha:number,raster?:ToggleRaster):InkBounds|undefined{
  const height=Math.max(1,Math.round(edge)),width=style.mode===2?height*2:height
  const layer=new OffscreenCanvas(width,height),paint=layer.getContext("2d")!
  paint.globalAlpha=alpha
  if(style.mode===3){
    const image=checked?style.checkedImage:style.uncheckedImage
    if(!image || !raster)return
    const bitmap=raster({image,mask:null})
    if(!bitmap)return
    const fit=Math.min(width/bitmap.width,height/bitmap.height),w=bitmap.width*fit,h=bitmap.height*fit
    paint.drawImage(bitmap,(width-w)/2,(height-h)/2,w,h)
  }else{
    const stroke=Math.max(1,height/9),inset=stroke/2
    paint.lineWidth=stroke
    paint.strokeStyle=paint.fillStyle=colour
    paint.beginPath()
    paint.roundRect(inset,inset,width-stroke,height-stroke,style.mode===2?height/2:0)
    paint.stroke()
    if(style.mode===2){
      const radius=height*0.29
      paint.beginPath();paint.arc(checked?width-height/2:height/2,height/2,radius,0,2*Math.PI);paint.fill()
    }else if(checked){
      paint.beginPath();paint.moveTo(width*0.2,height*0.52);paint.lineTo(width*0.42,height*0.72)
      paint.lineTo(width*0.8,height*0.26);paint.stroke()
    }
  }
  const left=Math.round(right)-width,y=Math.round(top)
  ctx.drawImage(layer,left,y)
  detail?.context.drawImage(layer,left,y)
  const ink=alphaBounds(paint.getImageData(0,0,width,height))
  return ink && {left:left+ink.left,top:y+ink.top,right:left+ink.right,bottom:y+ink.bottom}
}
