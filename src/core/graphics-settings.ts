import profile from "../../resources/catalogue/graphics-settings.json" with {type:"json"}
import type {MenuDocument,MenuEntry} from "./menu-document"
import {helperFadeAlpha} from "./menu-helper.ts"

export const graphicsScreen=profile.screen
export const graphicsLayout=profile.layout
export const graphicsParts=profile.rows.flatMap((row,slot)=>row.id?[{
  path:"entry/"+slot+"/value",parent:"entry/"+slot,name:"Current Value",type:"Text",role:"Setting value",
  source:row.action==="MENUACTION_CFO_DYNAMIC"?"MultiSamplingDraw":"CMenuManager::DrawStandardMenus"
}]:[])
export const graphicsValueOwners=graphicsParts.map(part=>graphicsScreen+"/"+part.path)
export function graphicsSetting(entry?:MenuEntry){
  if(!entry || entry.id!==graphicsScreen+"/entry/"+entry.slot)return
  const row=profile.rows[entry.slot]
  return row?.key===entry.captionKey && row.action===entry.action?row:undefined
}
export function isGraphicsMenu(screen:MenuDocument){
  return screen.id===graphicsScreen && screen.entries.length===profile.rows.length &&
    screen.entries.every((entry,index)=>index===entry.slot && !!graphicsSetting(entry))
}

export type GraphicsSample={
  applied:Readonly<Record<string,number>>
  pending?:{setting:string;index:number}
  loaded:boolean
  maxSamples:number
  activeVsync:number
  restoredAt?:number
}
export const defaultGraphicsSample:GraphicsSample={
  applied:{...Object.fromEntries(profile.rows.flatMap(row=>row.id && row.initial!==undefined?[[row.id,row.initial]]:[])),
    "setting.resolution":browserResolutionIndex(null,null)},
  loaded:false,maxSamples:1,activeVsync:0,
}

// The SDL2 browser table contains canvas backing sizes. Native RenderWare modes are a separate provider.
export function browserResolutionIndex(storedMode:string|null,storedAspect:string|null){
  const mode=parseInt(storedMode??"",10)
  return mode>=0 && mode<profile.resolutionModes.length?mode:storedAspect==="4:3"?2:6
}
export function graphicsOptions(entry:MenuEntry,sample:GraphicsSample):string[]{
  const row=graphicsSetting(entry)
  if(row?.id==="setting.resolution")return profile.resolutionModes.map(([w,h])=>w+" X "+h)
  if(row?.id==="setting.msaa")return Array.from({length:1+Math.floor(Math.log2(sample.maxSamples))},
    (_,i)=>i===0?"FEM_OFF":2**i+"X")
  return row?.choices??[]
}
export function graphicsValue(entry:MenuEntry,sample:GraphicsSample){
  const row=graphicsSetting(entry)
  if(!row?.id)return
  const options=graphicsOptions(entry,sample),applied=sample.applied[row.id]
  const current=sample.pending?.setting===row.id?sample.pending.index:applied
  const value=options[current]
  return {key:value?.startsWith("FE")?value:undefined,text:value?.startsWith("FE")?undefined:value,
    current,applied,options,deferred:!!row.deferred,disabled:!!row.beforeLoad && sample.loaded,
    active:row.id==="setting.frameSync"?sample.activeVsync:undefined}
}
export function focusGraphicsSample(sample:GraphicsSample,providerId?:string,now=performance.now()):GraphicsSample{
  if(!sample.pending || sample.pending.setting===providerId)return sample
  return {...sample,pending:undefined,restoredAt:now}
}
export function graphicsHelperAlpha(sample:GraphicsSample,now=performance.now()){
  return sample.restoredAt===undefined?255:helperFadeAlpha(sample.restoredAt,now)
}
export function graphicsHelperKey(sample:GraphicsSample,now=performance.now()){
  if(sample.pending)return "FET_APP"
  return sample.restoredAt!==undefined && graphicsHelperAlpha(sample,now)>0?"FET_RSO":"FET_MIG"
}
export function resetGraphicsSample(sample:GraphicsSample):GraphicsSample{
  const applied={...sample.applied}
  for(const row of profile.rows)if(row.id && row.reset!==undefined)applied[row.id]=row.reset
  return {...sample,applied,activeVsync:1,pending:undefined,restoredAt:undefined}
}
export function stepGraphicsSample(entry:MenuEntry,sample:GraphicsSample,input:"select"|1|-1):GraphicsSample{
  const row=graphicsSetting(entry)
  if(row?.key==="FET_DEF")return input==="select"?resetGraphicsSample(sample):sample
  if(!row?.id || row.beforeLoad && sample.loaded)return sample
  const {current,applied,options}=graphicsValue(entry,sample)!
  if(input==="select" && row.deferred){
    if(current===applied)return sample
    return {...sample,applied:{...sample.applied,[row.id]:current},pending:undefined,restoredAt:undefined}
  }
  if(input==="select" && row.id==="setting.aspectRatio")return sample
  const index=(current+(input==="select"?1:input)+options.length)%options.length
  if(row.deferred)return {...sample,pending:index===applied?undefined:{setting:row.id,index},restoredAt:undefined}
  return {...sample,applied:{...sample.applied,[row.id]:index},pending:undefined,restoredAt:undefined}
}
export function setGraphicsCapabilities(sample:GraphicsSample,loaded:boolean,maxSamples:number):GraphicsSample{
  if(!Number.isSafeInteger(maxSamples) || maxSamples<1 || maxSamples>2**30)return sample
  const cap=Math.floor(Math.log2(maxSamples))
  const applied=sample.applied["setting.msaa"]>cap?{...sample.applied,"setting.msaa":0}:sample.applied
  return {...sample,applied,loaded,maxSamples,pending:undefined,restoredAt:undefined,
    activeVsync:loaded && !sample.loaded?applied["setting.frameSync"]:sample.activeVsync}
}
