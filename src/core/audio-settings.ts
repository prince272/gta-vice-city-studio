import profile from "../../resources/catalogue/audio-settings.json" with {type:"json"}
import {helperFadeAlpha} from "./menu-helper.ts"
import {settingCaptionLabels} from "./setting-value-captions.ts"
import type {MenuEntry} from "./menu-document"

export const audioScreen=profile.screen,radioLayout=profile.radio
export const radioOwner=audioScreen+"/entry/6"
export const radioStations=new Set(radioLayout.textures.map(texture=>radioOwner+"/"+texture))
export function stationProperty<Field extends string>(owner:string,field:Field):Field|`sp.radio.${string}.texture`{
  return field==="image.source" && radioStations.has(owner)?`sp.radio.${owner.slice(radioOwner.length+1)}.texture`:field
}
export type StationField=keyof typeof radioLayout.stationLayout
export const selectedStationArt="state.selected.image.source"
export const stationTints=["image.tint","state.selected.image.tint"] as const
export function isRadioRootField(field:string):field is RadioField|RadioColour {
  return Object.hasOwn(radioLayout.fields,field) || Object.hasOwn(radioLayout.colours,field)
}
export const audioSliders=profile.rows.flatMap((row,i)=>row.type==="Slider"?[audioScreen+"/entry/"+i]:[])
export const audioValueOwners=profile.rows.flatMap((row,i)=>row.id?[audioScreen+"/entry/"+i+"/value"]:[])
export const audioParts=profile.rows.flatMap((row,slot)=>{
  const parent="entry/"+slot
  const parts=row.id?[{path:parent+"/value",parent,name:"Setting Value",type:"Text",role:"Setting value",source:"CMenuManager::DrawStandardMenus"}]:[]
  if(row.type==="Slider")parts.push({path:parent+"/bars",parent,name:"Segments",type:"Segmented Meter",role:"Gain display",source:"CMenuManager::DisplaySlider"})
  if(row.type==="Radio Selector"){
    const labels=settingCaptionLabels(radioOwner)
    for(const [index,texture] of radioLayout.textures.entries()){
      const name=labels[index].label.replace(/ Label$/," Artwork")
      parts.push({path:parent+"/"+texture,parent,name,type:"Image",role:"Station artwork",source:"CMenuManager::PrintRadioSelector"})
    }
  }
  if(row.type==="Radio Selector")for(const [part,{name}] of Object.entries(radioLayout.polygons))parts.push({path:parent+"/"+part,parent,name,type:"Polygon",role:"Carousel artwork",source:"CMenuManager::PrintRadioSelector"})
  return parts
})
export function audioSetting(entry?:MenuEntry){
  if(!entry || entry.id!==audioScreen+"/entry/"+entry.slot)return
  const row=profile.rows[entry.slot]
  return row?.key===entry.captionKey && row.action===entry.action?row:undefined
}
export function isAudioMenu(screen:string,entries:readonly MenuEntry[]){
  return screen===audioScreen && entries.length===profile.rows.length && entries.every((row,i)=>row.slot===i && audioSetting(row))
}
export type AudioSample={
  values:Readonly<Record<string,number>>
  hardware:boolean
  mp3:boolean
  provider:number
  pending:number
  providers:readonly string[]
  failedApply:boolean
  helper:"apply"|"rejected"|"restored"|"reverted"|undefined
  helperStarted?:number
  radioStarted?:number
  direction?:1|-1
}
export const defaultAudioSample:AudioSample={
  values:Object.fromEntries(profile.rows.flatMap(row=>row.id && row.initial!==undefined?[[row.id,row.initial]]:[])),
  hardware:true,mp3:false,providers:["OPENAL SOFT"],provider:0,pending:0,failedApply:false,helper:undefined,
}
export function audioAvailability(sample:AudioSample,hardware:boolean,mp3:boolean):AudioSample{
  const station=sample.values["setting.radioStation"]
  const provider=hardware===sample.hardware?sample.provider:hardware?0:-3
  return {...sample,hardware,mp3,provider,pending:hardware===sample.hardware?sample.pending:provider,helper:undefined,
    values:station===9 && !mp3?{...sample.values,"setting.radioStation":0}:sample.values,
    radioStarted:undefined,direction:undefined}
}
export function audioProgress(entry:MenuEntry,sample:AudioSample){
  const row=audioSetting(entry)
  if(row?.type==="Slider" && row.id && sample.hardware && (entry.slot!==2 || sample.mp3))return sample.values[row.id]/64
}
export function excludedProvider(name:string){
  return ["MILES FAST 2D POSITIONAL AUDIO","AUREAL A3D 2.0 (TM)","AUREAL A3D INTERACTIVE (TM)"].includes(name.toUpperCase())
}
export function audioHelperAlpha(sample:AudioSample,now:number){
  if(sample.helperStarted===undefined || !sample.helper || sample.helper==="apply")return 255
  return helperFadeAlpha(sample.helperStarted,now)
}
export function audioValue(entry:MenuEntry,sample:AudioSample):{key?:string;text?:string}|undefined{
  const row=audioSetting(entry)
  if(!row?.id)return
  const value=sample.values[row.id]
  switch(row.id){
    case "setting.musicVolume":case "setting.effectsVolume":return sample.hardware?undefined:{key:"FEA_NAH"}
    case "setting.mp3Boost":return sample.mp3?undefined:{key:"FEA_NM3"}
    case "setting.audioProvider":return !sample.hardware?{key:"FEA_NAH"}:sample.pending===-1?
      {key:"FEA_ADP"}:{text:sample.providers[sample.pending]?.toUpperCase().replace(/^DIRECTSOUND3D (HARDWARE SUPPORT|SOFTWARE EMULATION)$/,"DSOUND3D $1")}
    case "setting.speakerLayout":if(!sample.hardware)return {key:"FEA_NAH"}
  }
  const key=row.choices?.[value]
  if(key)return {key}
}
export function audioHelperKey(slot:number,sample=defaultAudioSample){
  if(sample.helper)return {apply:"FET_APP",restored:"FET_HRD",reverted:"FET_RSO",rejected:"FET_RSC"}[sample.helper]
  if(slot===7)return undefined
  return !sample.hardware && slot<=4?"FEH_NA":"FET_MIG"
}
export type RadioField=keyof typeof radioLayout.fields
export type RadioColour=keyof typeof radioLayout.colours
export type RadioPolygon=keyof typeof radioLayout.polygons
const corners=["topLeft","topRight","bottomLeft","bottomRight"]
type RadioCoordinate={label:string;original:number;min:number;max:number}
export const radioPolygons:Record<string,Record<string,RadioCoordinate>>={}
for(const [part,{points}] of Object.entries(radioLayout.polygons)){
  const fields:Record<string,RadioCoordinate>={}
  points.forEach((point,i)=>{
    for(const [component,axis] of ["X","Y"].entries()){
      fields["polygon."+corners[i]+axis]={label:"Vertex "+(i+1)+" "+axis,original:point[component],min:-16384,max:16384}
    }
  })
  radioPolygons[radioOwner+"/"+part]=fields
}
export function radioField(fields:Readonly<Record<string,number>>|undefined,field:RadioField){
  return fields?.[field]??radioLayout.fields[field].original
}
export function radioMotion(sample:AudioSample,now:number,pitch:number){
  if(sample.radioStarted===undefined || !sample.direction)return 0
  return sample.direction*Math.max(0,pitch-6*Math.floor(Math.max(0,now-sample.radioStarted)/18))
}
export function radioSettled(sample:AudioSample,now:number,pitch:number){
  return sample.radioStarted!==undefined && Math.floor(Math.max(0,now-sample.radioStarted)/18)>Math.ceil(pitch/6)
}
export function radioPolygonPoints(part:RadioPolygon,fields:Readonly<Record<string,number>>|undefined){
  return radioLayout.polygons[part].points.map(([x,y],i)=>({
    x:fields?.["polygon."+corners[i]+"X"]??x,y:fields?.["polygon."+corners[i]+"Y"]??y,
  }))
}
export function radioPolygonError(part:RadioPolygon,fields:Readonly<Record<string,number>>){
  const points=radioPolygonPoints(part,fields)
  const edges=(points.length===3?[0,1,2]:[0,1,3,2]).map(i=>points[i])
  return edges.some((p,i)=>{
    const b=edges[(i+1)%edges.length],c=edges[(i+2)%edges.length]
    return (b.x-p.x)*(c.y-b.y)<=(b.y-p.y)*(c.x-b.x)
  })?"Keep the carousel polygon convex and preserve its winding.":null
}
export function stepAudioSample(entry:MenuEntry,sample:AudioSample,input:"select"|1|-1,now:number):AudioSample{
  const row=audioSetting(entry)
  if(row?.action==="MENUACTION_RESTOREDEF" && input==="select")
    return {...sample,provider:sample.hardware?0:-3,pending:sample.hardware?0:-3,helper:"restored",helperStarted:now,
      radioStarted:undefined,direction:undefined,values:{...defaultAudioSample.values,"setting.radioStation":7,"setting.dynamicAcoustics":sample.values["setting.dynamicAcoustics"]}}
  if(!row?.id)return sample
  const direction=input==="select"?1:input,old=sample.values[row.id]
  let next=old
  if(row.type==="Slider"){
    if(input==="select" || audioProgress(entry,sample)===undefined)return sample
    next=Math.min(65,Math.max(0,old+direction*4))
  }else if(row.id==="setting.audioProvider"){
    if(!sample.hardware)return sample
    if(input==="select"){
      const provider=sample.failedApply?sample.provider:sample.pending===-1?0:sample.pending
      return {...sample,pending:provider,provider,helper:sample.failedApply?"rejected":undefined,helperStarted:now}
    }
    const candidates=[-1,...sample.providers.flatMap((name,i)=>excludedProvider(name)?[]:[i])]
    const count=candidates.length
    const pending=candidates[(candidates.indexOf(sample.pending)+direction+count)%count]
    return {...sample,pending,helper:pending===sample.provider?undefined:"apply"}
  }else if(row.id==="setting.speakerLayout"){
    if(!sample.hardware)return sample
    next=input==="select"?(old+2)%3:Math.max(0,Math.min(2,old-direction))
  }else if(row.id==="setting.dynamicAcoustics")next=old?0:1
  else if(row.id==="setting.radioStation"){
    if(sample.radioStarted!==undefined)return sample
    const count=sample.mp3?10:9
    next=(old+direction+count)%count
    return {...sample,values:{...sample.values,[row.id]:next},radioStarted:now,direction}
  }else return sample
  return {...sample,values:{...sample.values,[row.id]:next}}
}
