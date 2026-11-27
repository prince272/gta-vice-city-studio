import {meterArtworkFrame,type settingBarRects,type BarValues} from "../core/segmented-slider"
import type {ImageResourceValues} from "../core/image-resources"
import type {Point,LayoutBox} from "../core/menu-document"

export type FixedDisplaySlider=LayoutBox & {clip:boolean}
export function displaySliderPixels(box:FixedDisplaySlider,width:number,height:number){
  const left=width/2+(box.x-320)*height/480,top=box.y*height/448
  return {left,top,right:left+box.width*height/480,bottom:top+box.height*height/448}
}

/** Logical bounds of the caption and its owned meter, including the meter shadow. */
export function displaySliderBox(meter:typeof settingBarRects,row:Point,caption:{width:number;height:number;top:number},fields?:BarValues,images?:ImageResourceValues){
  let left=row.x,right=row.x+caption.width,top=row.y+caption.top,bottom=top+caption.height
  // At 640×480 horizontal menu units equal raster pixels. Vertical menu units use 448.
  for(const rect of meter(640,480,row.y,1,fields)){
    const offset=rect.shadow?rect.offset:0
    left=Math.min(left,rect.x+Math.min(0,offset))
    right=Math.max(right,rect.x+rect.width+Math.max(0,offset))
    top=Math.min(top,(rect.y+Math.min(0,offset))*448/480)
    bottom=Math.max(bottom,(rect.y+rect.height+Math.max(0,offset))*448/480)
  }
  if(images?.["meter.trackImage"] || images?.["meter.fillImage"] || images?.["meter.thumbImage"]){
    const frame=meterArtworkFrame(640,480,row.y,1,fields)
    left=Math.min(left,frame.x)
    right=Math.max(right,frame.x+frame.w)
    top=Math.min(top,frame.y*448/480)
    bottom=Math.max(bottom,(frame.y+frame.h)*448/480)
  }
  return {x:left,y:top,width:right-left,height:bottom-top}
}
