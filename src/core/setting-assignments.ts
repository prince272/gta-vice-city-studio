import type {MenuDocument,MenuEntry} from "./menu-document"
import {controllerSetting} from "./controller-settings.ts"
import {defaultGraphicsSample,graphicsSetting,graphicsValue,stepGraphicsSample,type GraphicsSample} from "./graphics-settings.ts"
import {audioProgress,audioSetting,audioValue,stepAudioSample,type AudioSample} from "./audio-settings.ts"
import {displayProgress,displaySetting,displayValueKey,stepDisplaySample,type DisplaySample} from "./display-settings.ts"
import {mouseSetting,mouseValue,stepMouseSample,toggleMouseSample,type MouseSample} from "./mouse-settings.ts"

export const settingField="behavior.setting"
export type SettingBindings=Readonly<Record<string,string>>
export function sourceSetting(entry?:MenuEntry){
  const row=mouseSetting(entry)??displaySetting(entry)??audioSetting(entry)??controllerSetting(entry)??graphicsSetting(entry)
  if(row?.id)return {id:row.id,type:row.type}
}
export function settingRegistry(screens:readonly MenuDocument[]){
  const byId=new Map<string,MenuEntry>()
  for(const screen of screens)for(const entry of screen.entries){
    const source=sourceSetting(entry)
    if(source)byId.set(source.id,entry)
  }
  return byId
}
export function boundSetting(entry:MenuEntry,bindings:SettingBindings,registry:ReadonlyMap<string,MenuEntry>){
  const key=bindings[entry.id]
  if(key===undefined)return entry
  const provider=registry.get(key)
  if(provider && sourceSetting(provider)?.type===sourceSetting(entry)?.type)return provider
}
type Samples={mouse:MouseSample;display:DisplaySample;audio:AudioSample;graphics?:GraphicsSample}
type Changes={mouse:(sample:MouseSample)=>void;display:(sample:DisplaySample)=>void;audio:(sample:AudioSample)=>void;graphics?:(sample:GraphicsSample)=>void}
export function settingSample(entry:MenuEntry,{mouse,display,audio,graphics=defaultGraphicsSample}:Samples){
  const source=sourceSetting(entry)
  if(!source)return
  const checked=mouseValue(entry,mouse),audioLabel=audioValue(entry,audio),graphicsLabel=graphicsValue(entry,graphics)
  const key=source.id==="setting.controlMethod"?(mouse.classic?"FET_CTI":"FET_STI"):
    graphicsLabel?.key??audioLabel?.key??(checked===undefined?displayValueKey(entry,display):checked?"FEM_ON":"FEM_OFF")
  const progress=source.id==="setting.mouseSensitivity"?mouse.horizontal*200:displayProgress(entry,display)??audioProgress(entry,audio)
  const disabled=!!graphicsLabel?.disabled || source.id==="setting.mouseSteering" && mouse.classic
  const adjustable=!disabled && (source.type!=="Slider" || progress!==undefined) &&
    ((source.id!=="setting.audioProvider" && source.id!=="setting.speakerLayout") || audio.hardware) &&
    (source.id!=="setting.radioStation" || audio.radioStarted===undefined)
  return {key,text:graphicsLabel?.text??audioLabel?.text,graphics:graphicsLabel,progress,repeatArrow:source.type==="Slider" || !!audioSetting(entry),disabled,adjustable}
}
export function adjustSetting(entry:MenuEntry,input:"select"|1|-1,samples:Samples,change:Changes){
  const mouse=mouseSetting(entry)
  if(controllerSetting(entry)?.id==="setting.controlMethod")change.mouse({...samples.mouse,classic:!samples.mouse.classic})
  else if(graphicsSetting(entry))change.graphics?.(stepGraphicsSample(entry,samples.graphics??defaultGraphicsSample,input))
  else if(mouse){
    if(mouse.type==="Toggle")change.mouse(toggleMouseSample(entry,samples.mouse))
    else if(input!=="select")change.mouse(stepMouseSample(samples.mouse,input))
  }else if(audioSetting(entry))change.audio(stepAudioSample(entry,samples.audio,input,performance.now()))
  else{
    const source=displaySetting(entry)
    if(source && (input!=="select" || source.type!=="Slider"))
      change.display(stepDisplaySample(entry,samples.display,input==="select"?1:input))
  }
}
export type SettingSample=NonNullable<ReturnType<typeof settingSample>>
