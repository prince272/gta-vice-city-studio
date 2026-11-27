import {authoredInstance} from "./document-identity.ts"
import text from "../../resources/catalogue/standard-menu-text.json" with {type:"json"}
import mainParts from "../../resources/catalogue/main-menu-parts.json" with {type:"json"}
import audio from "../../resources/catalogue/audio-settings.json" with {type:"json"}

// Dedicated drawers (Skin, Keyboard, file progress and Outro) have no
// ordinary selectable row in the connected presentation catalogue.
const ordinaryScreens=new Set(Object.entries(text.owners)
  .filter(([id,role])=>(role==="row" || role==="slot") && id.includes("/entry/"))
  .map(([id])=>id.split("/")[0]))
const highlightParts=mainParts.filter(part=>part.path==="highlight" || part.parent==="highlight")
export function ordinaryHighlightParts(screen:string){
  return ordinaryScreens.has(screen)?highlightParts:[]
}
export function ordinaryHighlight(screen:string){
  if(ordinaryScreens.has(screen))return screen+"/highlight"
}
export const highlightOwners=new Set(["MENUPAGE_START_MENU/highlight",...Array.from(ordinaryScreens,screen=>screen+"/highlight")])
export const highlightShadows=new Set(Array.from(highlightOwners,owner=>owner+"/shadow"))
export const highlightParents=new Map([...highlightOwners,...highlightShadows].map(id=>[id,id.slice(0,id.lastIndexOf("/"))]))
const radioOwner=audio.screen+"/entry/6"
export const radioDrawables=new Set([...audio.radio.textures,...Object.keys(audio.radio.polygons)].map(part=>radioOwner+"/"+part))
export const hasMenuEditorFlags=(owner:string)=>authoredInstance(owner) || owner.startsWith("MENUPAGE_START_MENU/") || highlightParents.has(owner) || radioDrawables.has(owner)
