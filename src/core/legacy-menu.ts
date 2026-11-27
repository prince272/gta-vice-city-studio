import legacy from "../../resources/catalogue/legacy-menus.json" with {type:"json"}
import catalogue from "../../resources/catalogue/wasm-menus.json" with {type:"json"}
import type {MenuEntry} from "./menu-document"

export const legacyScreens=new Set(legacy.screens)
const flags:Readonly<Record<string,{id:string;source:string}>>=legacy.flags
export function legacyFlag(entry?:Pick<MenuEntry,"id"|"action">){
  if(entry && legacyScreens.has(entry.id.split("/")[0]))return flags[entry.action]
}
export function legacyValueParts(screen:string){
  const entries=catalogue.screens.find(page=>page.id===screen)?.entries??[]
  return entries.flatMap(entry=>{
    const flag=legacyFlag(entry)
    const parent="entry/"+entry.slot
    return flag?[{path:parent+"/value",parent,name:"Current Value",role:"Setting value",type:"Text",source:flag.source}]:[]
  })
}
