import profile from "../../resources/catalogue/controller-settings.json" with {type:"json"}
import type {MenuDocument,MenuEntry} from "./menu-document"
import {defaultMouseSample,type MouseSample} from "./mouse-settings.ts"

export const controllerScreen=profile.screen
export const controllerLayout=profile.layout
export function controllerSetting(entry?:MenuEntry){
  if(!entry || entry.id!==controllerScreen+"/entry/"+entry.slot)return
  const record=profile.rows[entry.slot]
  return record?.key===entry.captionKey && record.action===entry.action?record:undefined
}
export function isControllerMenu(screen:MenuDocument){
  return screen.id===controllerScreen && screen.entries.length===profile.rows.length &&
    screen.entries.every((entry,slot)=>entry.slot===slot && controllerSetting(entry))
}
export function resetControllerSample(mouse:MouseSample):MouseSample{
  // Restore Defaults resets controller-manager bindings and mouse preferences;
  // the separately registered pad-look CFO is outside that reset.
  return {...defaultMouseSample,invertPadLook:mouse.invertPadLook}
}
export function controllerHelperKey(action:string|undefined,restored:boolean){
  if(restored)return "FET_HRD"
  if(action!=="MENUACTION_KEYBOARDCTRLS" && action!=="MENUACTION_RESTOREDEF")return "FET_MIG"
}
