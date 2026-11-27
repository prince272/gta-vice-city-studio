import {barDirection,type BarValues,type settingBarRects} from "./segmented-slider.ts"
import type {MenuEntry} from "./menu-document"
import profile from "../../resources/catalogue/mouse-settings.json" with {type:"json"}

export const mouseScreen=profile.screen
export function mouseSetting(entry?:MenuEntry){
  if(!entry || entry.id!==mouseScreen+"/entry/"+entry.slot)return
  const record=profile.rows[entry.slot]
  return record?.id && record.key===entry.captionKey && record.action===entry.action?record:undefined
}
export function isMouseMenu(id:string,entries:readonly MenuEntry[]){
  return id===mouseScreen && entries.length===5 && entries.slice(0,4).every(row=>!!mouseSetting(row)) &&
    entries[4].action==="MENUACTION_GOBACK"
}
export const mouseParts=[
  {path:"entry/0/bars",parent:"entry/0",name:"Segments",type:"Segmented Meter",role:"Sensitivity display",source:"CMenuManager::DisplaySlider"},
  ...[1,2,3].map(slot=>({path:`entry/${slot}/value`,parent:`entry/${slot}`,name:"Setting Value",type:"Text",role:"Setting value",source:"CMenuManager::DrawStandardMenus"})),
]
export const mouseValueOwners=mouseParts.filter(part=>part.type==="Text").map(part=>mouseScreen+"/"+part.path)
export const sensitivityRange={min:Math.fround(1/3200),max:Math.fround(1/200),
  step:Math.fround(Math.fround(1/200)/15),initial:Math.fround(0.0025)}
export interface MouseSample {
  horizontal:number
  invertVertically:boolean
  invertPadLook:boolean
  disableMouseSteering:boolean
  classic:boolean
}
export const defaultMouseSample:MouseSample={horizontal:sensitivityRange.initial,invertVertically:true,invertPadLook:false,disableMouseSteering:true,classic:false}
export function stepMouseSample(sample:MouseSample,direction:1|-1):MouseSample {
  const {min,max,step}=sensitivityRange
  return {...sample,horizontal:Math.min(max,Math.max(min,Math.fround(sample.horizontal+step*direction)))}
}
export function mouseValue(entry:MenuEntry,sample:MouseSample){
  switch(mouseSetting(entry)?.id){
    case "setting.invertMouseY":return !sample.invertVertically
    case "setting.invertPadLook":return sample.invertPadLook
    case "setting.mouseSteering":return !sample.disableMouseSteering
  }
}
export function toggleMouseSample(entry:MenuEntry,sample:MouseSample):MouseSample {
  switch(mouseSetting(entry)?.id){
    case "setting.invertMouseY":return {...sample,invertVertically:!sample.invertVertically}
    case "setting.invertPadLook":return {...sample,invertPadLook:!sample.invertPadLook}
    case "setting.mouseSteering":return sample.classic?sample:{...sample,disableMouseSteering:!sample.disableMouseSteering}
    default:return sample
  }
}

export function mouseBarDirection(width:number,height:number,rowY:number,x:number,y:number,sample:MouseSample,values?:BarValues,
                                  rects?:ReturnType<typeof settingBarRects>){
  return barDirection(width,height,rowY,x,y,sample.horizontal*200,values,rects)
}
