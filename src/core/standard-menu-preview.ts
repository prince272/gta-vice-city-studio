import sourceText from "../../resources/catalogue/standard-menu-text.json" with {type:"json"}
import type { MenuDocument, MenuEntry, Point } from "./menu-document"

import type {Rgba8} from "./menu-appearance"

export const statusPanelColour=sourceText.statusPanelColour as unknown as Rgba8
const textOwners:Readonly<Record<string,string>>=sourceText.owners
export function standardMenuTextRole(id:string){return Object.hasOwn(textOwners,id)?textOwners[id]:undefined}

const fileMessages:Readonly<Record<string,string>>=sourceText.fileMessages
export const loadProgress="MENUPAGE_LOADING_IN_PROGRESS"
export const fileMessageKey=(id:string)=>fileMessages[id]
export function fileProgressParts(id:string){
  const key=fileMessageKey(id)
  return key?[
    {path:"small-message",parent:"",name:"Status Panel",type:"Panel",role:"File operation status",source:"CMenuManager::SmallMessageScreen"},
    {path:"small-message/text",parent:"small-message",name:"Status Text",type:"Text",role:"Status message",source:"SmallMessageScreen · "+key},
  ]:[]
}

export const optionsScreen="MENUPAGE_OPTIONS"
const centeredScreens=new Set([optionsScreen,"MENUPAGE_NEW_GAME","MENUPAGE_PAUSE_MENU"])
const centeredActions=new Set(["MENUACTION_CHANGEMENU","MENUACTION_GOBACK","MENUACTION_RESUME",
  "MENUACTION_LOADRADIO","MENUACTION_PLAYERSETUP"])

// These screens use DrawStandardMenus with the common backdrop and no custom
// layout. Settings and provider-owned rows need their own presentation data.
export function hasStandardMenuPreview(screen:MenuDocument|undefined) {
  return !!screen && (!!fileMessageKey(screen.id) || hasSourcePrompt(screen) || centeredScreens.has(screen.id) && !!screen.titleKey && screen.entries.length>0 &&
    screen.entries.every((entry,slot)=>entry.slot===slot && entry.align==="MENUALIGN_CENTER" &&
      !!entry.captionKey && centeredActions.has(entry.action)))
}

const messageActions=new Set(["MENUACTION_NO","MENUACTION_YES","MENUACTION_NEWGAME","MENUACTION_CHANGEMENU",
  "MENUACTION_RESUME_FROM_SAVEZONE","MENUACTION_GOBACK","MENUACTION_DONTCANCEL","MENUACTION_CANCELGAME","MENUACTION_REJECT_RETRY"])
export function hasSourcePrompt(screen:MenuDocument){
  const [label,...choices]=screen.entries
  return !!screen.titleKey && label?.slot===0 && label.action==="MENUACTION_LABEL" && !!label.captionKey && choices.every((row,index)=>
    row.slot===index+1 && !!row.captionKey && (row.align===0 || row.align==="MENUALIGN_CENTER") && messageActions.has(row.action))
}
export const gamePromptStates=[{id:"unloaded",label:"Before a Game"},{id:"loaded",label:"Game Loaded"}] as const
export const slotPromptStates=[{id:"empty",label:"Empty Slot"},{id:"occupied",label:"Occupied Slot"},{id:"corrupt",label:"Corrupt Slot"}] as const
export type PromptState=(typeof gamePromptStates|typeof slotPromptStates)[number]["id"]
export function promptStates(id:string){
  if(id==="MENUPAGE_EXIT" || id==="MENUPAGE_LOAD_SLOT_CONFIRM" || id===loadProgress)return gamePromptStates
  if(id==="MENUPAGE_SAVE_OVERWRITE_CONFIRM")return slotPromptStates
}
export type PromptSamples=Readonly<Partial<Record<string,PromptState>>>
export function sampledPromptState(screen:string,samples?:PromptSamples) {
  const choices=promptStates(screen), saved=samples?.[screen]
  return choices?.find(choice=>choice.id===saved)?.id??choices?.[0]?.id
}
const conditionalCaptions:Readonly<Record<string,Readonly<Record<string,string>>>>=sourceText.conditionalCaptionKeys
const promptResources=new Map<string,{owner:string,state:string,key:string}>(Object.entries(conditionalCaptions).flatMap(([owner,states])=>
  Object.entries(states).map(([state,key])=>[`${owner}/caption/${key}`,{owner,state,key}] as const)))
export function promptCaptionContext(resource:string) {return promptResources.get(resource)}
export function promptCaptionOwner(owner:string,state?:PromptState) {
  const resources=conditionalCaptions[owner], key=resources?.[state??"unloaded"]
  return key?`${owner}/caption/${key}`:undefined
}
export function promptKey(screen:MenuDocument,state?:PromptState){
  const key=conditionalCaptions[screen.entries[0].id]?.[state??"unloaded"]
  if(key)return key
  if(screen.id==="MENUPAGE_LOAD_SLOT_CONFIRM" && state!=="loaded")return "FES_LCG"
  if(screen.id==="MENUPAGE_SAVE_OVERWRITE_CONFIRM"){
    if(state==="occupied")return "FESZ_QO"
    if(state==="corrupt")return "FESZ_QZ"
  }
  return screen.entries[0].captionKey
}
export function optionsAudioHelper(screen:MenuDocument,slot:number|undefined,unavailable:boolean,fade=255) {
  return screen.id===optionsScreen && unavailable && fade===255 &&
    screen.entries.some(entry=>entry.slot===slot && entry.action==="MENUACTION_LOADRADIO")?"FEA_NAH":undefined
}
export const standardMenuLineHeight=29

export function standardMenuRows(entries:readonly MenuEntry[]) {
  let previous:Point|undefined
  return entries.map((entry,index)=>{
    // DrawStandardMenus paints the first label separately before positioning
    // the first actual option. Its 100,97 origin never seeds the option list.
    if(index===0 && entry.action==="MENUACTION_LABEL")return {...entry,x:100,y:97}
    const automatic=entry.x===0 && entry.y===0
    const x=automatic?previous?.x??320:entry.x
    const y=entry.y===0?(previous?previous.y+standardMenuLineHeight:100):entry.y
    previous={x,y}
    return {...entry,x,y}
  })
}
