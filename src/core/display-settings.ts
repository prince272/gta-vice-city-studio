import profile from "../../resources/catalogue/display-settings.json" with {type:"json"}
import type {MenuEntry} from "./menu-document"
import {audioSliders} from "./audio-settings.ts"

export const displayScreen=profile.screen
export const displayLayout=profile.layout
export const settingSliders=new Set([...audioSliders,...profile.rows.flatMap((row,slot)=>row.type==="Slider"?[displayScreen+"/entry/"+slot]:[])])
export type DisplaySample=Readonly<Record<string,number>>
export const defaultDisplaySample:DisplaySample=Object.fromEntries(profile.rows.flatMap(row=>
  row.id && row.initial!==undefined?[[row.id,row.initial]]:[]))

export function displaySetting(entry?:MenuEntry){
  if(!entry || entry.id!==displayScreen+"/entry/"+entry.slot)return
  const setting=profile.rows[entry.slot]
  return setting?.key===entry.captionKey && setting.action===entry.action?setting:undefined
}
export function isDisplayMenu(screen:string,entries:readonly MenuEntry[]){
  return screen===displayScreen && entries.length===profile.rows.length && entries.every((row,i)=>row.slot===i && displaySetting(row))
}
export const displayParts=profile.rows.flatMap((row,slot)=>{
  const parent="entry/"+slot
  if(row.type==="Slider")return [{path:parent+"/bars",parent,name:"Segments",type:"Segmented Meter",role:"Slider value",source:"CMenuManager::DisplaySlider"}]
  return row.choices?[{path:parent+"/value",parent,name:"Current Value",type:"Text",role:"Setting value",source:"CMenuManager::DrawStandardMenus"}]:[]
})
export const displayValueOwners=displayParts.filter(part=>part.type==="Text").map(part=>displayScreen+"/"+part.path)

export function displayProgress(entry:MenuEntry,sample:DisplaySample){
  const row=displaySetting(entry)
  if(!row?.id || row.min===undefined || row.max===undefined)return
  return (sample[row.id]-row.min)/(row.max-row.min)
}
export function displayValueKey(entry:MenuEntry,sample:DisplaySample){
  const row=displaySetting(entry)
  return row?.id?row.choices?.[sample[row.id]]:undefined
}
export function stepDisplaySample(entry:MenuEntry,sample:DisplaySample,direction:-1|1):DisplaySample{
  const row=displaySetting(entry)
  if(row?.key==="FET_DEF")return defaultDisplaySample
  if(!row?.id)return sample
  if(row.choices){
    const count=row.choices.length
    return {...sample,[row.id]:(sample[row.id]+direction+count)%count}
  }
  if(row.min===undefined || row.max===undefined)return sample
  // CheckSliderMovement uses sixteen logical steps even if the bar artwork changes.
  const step=(row.max-row.min)/16
  return {...sample,[row.id]:Math.max(row.min,Math.min(row.max,sample[row.id]+direction*step))}
}
