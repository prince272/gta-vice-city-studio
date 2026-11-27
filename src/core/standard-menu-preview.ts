import sourceText from "../../resources/catalogue/standard-menu-text.json" with {type:"json"}
import helperLayout from "../../resources/catalogue/menu-helper-layout.json" with {type:"json"}
import briefLayout from "../../resources/catalogue/briefs-layout.json" with {type:"json"}
import statsLayout from "../../resources/catalogue/statistics-layout.json" with {type:"json"}
import fileSlotLayout from "../../resources/catalogue/file-slot-layout.json" with {type:"json"}
import {isMouseMenu,mouseParts,mouseScreen} from "./mouse-settings.ts"
import {controllerHelperKey,controllerScreen,isControllerMenu} from "./controller-settings.ts"
import {defaultGraphicsSample,graphicsHelperKey,graphicsParts,graphicsScreen,isGraphicsMenu,type GraphicsSample} from "./graphics-settings.ts"
import {standardMenuLayout} from "./standard-screen-layout.ts"
import {legacyScreens,legacyValueParts} from "./legacy-menu.ts"
export {ordinaryScreenSpecs,standardMenuLayout,standardMenuLineHeight} from "./standard-screen-layout.ts"
import type {FieldValues,MenuDocument,MenuEntry,MenuGeometry,Point} from "./menu-document"
import {PlacementMode} from "./menu-placement.ts"
import {displayParts,displayScreen,isDisplayMenu} from "./display-settings.ts"
import {audioParts,audioScreen,audioHelperKey,isAudioMenu,type AudioSample} from "./audio-settings.ts"
import {formatStudioNumber} from "./number-format.ts"

import type {Rgba8} from "./menu-appearance"
import {isSkinMenu,skinParts,skinScreen} from "./skin-setup.ts"
import {isMapMenu,mapParts,mapScreen,mapRoles} from "./game-map.ts"
import {isKeyboardMenu,keyboardLayouts,keyboardParts,keyboardScreen,keyboardTextRoles} from "./keyboard-controls.ts"
import {gameString,type MissionTables} from "./game-text.ts"
import {settingCaptionParts} from "./setting-value-captions.ts"

export const statusPanelColour=sourceText.statusPanelColour as unknown as Rgba8
const textOwners:Readonly<Record<string,string>>={...sourceText.owners,...keyboardTextRoles,...mapRoles}
export function standardMenuTextRole(id:string){return Object.hasOwn(textOwners,id)?textOwners[id]:undefined}

const fileMessages:Readonly<Record<string,string>>=sourceText.fileMessages
const helperKeys:Readonly<Record<string,string>>={...sourceText.helperKeys,[mapScreen+"/helper"]:"FEH_MPH"}
export const helperFields=helperLayout.fields
export type HelperInset=keyof typeof helperFields
export const isHelperInset=(field:string):field is HelperInset=>Object.hasOwn(helperFields,field)
export const helperSourceKey=(owner:string)=>helperKeys[owner]
export const helperOwner=(screen:string)=>helperSourceKey(screen+"/helper")?screen+"/helper":undefined
const conditionalHelp:Readonly<Record<string,Readonly<Record<string,string>>>>=helperLayout.messages
export const helperMessageParents=new Map(Object.entries(conditionalHelp).flatMap(([owner,options])=>
  Object.keys(options).map(key=>[owner+"/caption/"+key,owner] as const)))
export function helperMessages(owner:string){
  return Object.entries(conditionalHelp[owner]??{}).map(([key,label])=>({owner:owner+"/caption/"+key,key,label,field:"text.key"}))
}
export const loadProgress="MENUPAGE_LOADING_IN_PROGRESS"
export const fileMessageKey=(id:string)=>fileMessages[id]
export function fileProgressParts(id:string){
  if(legacyScreens.has(id))return [...legacyValueParts(id),...settingCaptionParts(id)]
  if(id===mapScreen)return mapParts
  if(id===keyboardScreen)return keyboardParts
  if(id===skinScreen)return skinParts
  if(helperOwner(id) && id!==statsScreen){
    const helper={path:"helper",parent:"",name:id===graphicsScreen?"Graphics Setup Help":id===displayScreen?"Display Setup Help":id===mouseScreen || id===controllerScreen?"Controls Help":"Audio Setup Help",type:"Text",role:"Contextual help",source:"CMenuManager::DisplayHelperText"}
    const options=helperMessages(id+"/helper").map(part=>({path:part.owner.slice(id.length+1),parent:"helper",name:part.label,
      type:"Text",role:"Contextual help message",source:"CMenuManager::DisplayHelperText · "+part.key}))
    return [...(id===graphicsScreen?graphicsParts:id===displayScreen?displayParts:id===mouseScreen?mouseParts:id===audioScreen?audioParts:[]),...settingCaptionParts(id),helper,...options]
  }
  if(fileSlotLayout.screens.includes(id))return [{path:"slot-panel",parent:"",name:"Slot Panel",type:"Polygon",role:"Save-slot backdrop",source:"CMenuManager::DrawStandardMenus"},
    ...Array.from({length:8},(_,i)=>({path:`entry/${i}/date`,parent:`entry/${i}`,name:"Date and Time",type:"Text",role:"Slot timestamp",source:"GetSavedGameDateAndTime"}))]
  if(id===statsScreen)return [{path:"statistics",parent:"",name:"Statistics List",type:"Statistics",role:"Generated statistics",source:"CStats::ConstructStatLine"},...statsLayout.parts,
    {path:"helper",parent:"",name:"Statistics Help",type:"Text",role:"Contextual help",source:"CMenuManager::DisplayHelperText"}]
  if(id===briefsScreen)return [{path:"previous-messages",parent:"",name:"Previous Messages",type:"Briefs",role:"Previous message provider",source:"CMessages::PreviousBriefs"},
    ...briefMessageOwners.map((owner,slot)=>({path:owner.slice(id.length+1),parent:"previous-messages",name:`Message ${slot+1}`,type:"Text",
      role:"Previous message text",source:`CMessages::PreviousBriefs[${slot}]`})) ]
  const key=fileMessageKey(id)
  return key?[
    {path:"small-message",parent:"",name:"Status Panel",type:"Panel",role:"File operation status",source:"CMenuManager::SmallMessageScreen"},
    {path:"small-message/text",parent:"small-message",name:"Status Text",type:"Text",role:"Status message",source:"SmallMessageScreen · "+key},
  ]:[]
}

export const optionsScreen="MENUPAGE_OPTIONS"
export const briefsScreen="MENUPAGE_BRIEFS"
export const briefsLayout=briefLayout
export const statsScreen="MENUPAGE_STATS"
export const statisticsLayout=statsLayout
export const statisticTextOwners=statsLayout.parts.filter(part=>part.type==="Text").map(part=>statsScreen+"/"+part.path)
const statsStates=[{id:"statsPaused",label:"Paused Sample"},{id:"statsScrolling",label:"Scrolling Sample"}] as const
export const briefMessageOwners=Array.from({length:briefLayout.slots},(_,slot)=>briefLayout.owner+"/slot/"+slot)
export type BriefEntry={key:string;mission?:string;numbers?:readonly number[];substitution?:string}
export type BriefSample={key:string;table:string;text:string;usedEnglishFallback:boolean}
export const sampleBriefs:readonly BriefEntry[]=[
  {key:"ASM4_6"},{key:"ASM4_5"},{key:"DODO_FT",numbers:[18]},{key:"ANSWER"},{key:"ASM4_10",mission:"ASSIN4"},
]
export function briefText(entry:BriefEntry,dictionary:Readonly<Record<string,string>>,english:Readonly<Record<string,string>>,
                          controlName:(action:string)=>string|undefined,missions?:MissionTables,englishMissions?:MissionTables):BriefSample|undefined{
  const active=gameString(entry.key,dictionary,missions,entry.mission)
  const resolved=active??gameString(entry.key,english,englishMissions,entry.mission)
  if(!resolved)return
  let index=0
  const text=resolved.text.replace(/~1~/g,()=>String(entry.numbers?.[Math.min(index++,5)]??-1))
    .replace(/~a~/g,()=>entry.substitution??"")
    .replace(/~k~~([^~]+)~/g,(_,action:string)=>controlName(action)??"")
    .replace(/~[^~]*~/g,"")
  return {key:entry.key,table:resolved.table,text,usedEnglishFallback:!active}
}
const briefStates=[{id:"emptyBriefs",label:"Empty History"},{id:"sampleBriefs",label:"Mission Message Sample"}] as const
export const saveMessageScreen="MENUPAGE_SAVE_CUSTOM_WARNING"
const centeredScreens=new Set([optionsScreen,"MENUPAGE_NEW_GAME","MENUPAGE_PAUSE_MENU"])
const centeredActions=new Set(["MENUACTION_CHANGEMENU","MENUACTION_GOBACK","MENUACTION_RESUME",
  "MENUACTION_LOADRADIO","MENUACTION_PLAYERSETUP"])

// These screens use DrawStandardMenus with the common backdrop and no custom
// layout. Settings and provider-owned rows need their own presentation data.
export function hasStandardMenuPreview(screen:MenuDocument|undefined) {
  return !!screen && (legacyScreens.has(screen.id) || !!fileMessageKey(screen.id) || isMapMenu(screen) || isGraphicsMenu(screen) || isKeyboardMenu(screen) || isControllerMenu(screen) || isSkinMenu(screen) || hasSourcePrompt(screen) || isMouseMenu(screen.id,screen.entries) || isDisplayMenu(screen.id,screen.entries) || isAudioMenu(screen.id,screen.entries) ||
    fileSlotLayout.screens.includes(screen.id) && screen.entries.length===9 && screen.entries.slice(0,8).every((row,i)=>row.saveSlotValue===i+2) ||
    (screen.id===briefsScreen || screen.id===statsScreen) && !!screen.titleKey && screen.entries.length===1 &&
      screen.entries[0].action==="MENUACTION_GOBACK" && screen.entries[0].align==="MENUALIGN_RIGHT" ||
    centeredScreens.has(screen.id) && !!screen.titleKey && screen.entries.length>0 &&
    screen.entries.every((entry,slot)=>entry.slot===slot && entry.align==="MENUALIGN_CENTER" &&
      !!entry.captionKey && centeredActions.has(entry.action)))
}

const messageActions=new Set(["MENUACTION_NO","MENUACTION_YES","MENUACTION_NEWGAME","MENUACTION_CHANGEMENU",
  "MENUACTION_RESUME_FROM_SAVEZONE","MENUACTION_GOBACK","MENUACTION_DONTCANCEL","MENUACTION_CANCELGAME","MENUACTION_REJECT_RETRY"])
export function hasSourcePrompt(screen:MenuDocument){
  const [label,...choices]=screen.entries
  return !!screen.titleKey && label?.slot===0 && label.action==="MENUACTION_LABEL" && (!!label.captionKey || !!conditionalCaptions[label.id]) && choices.every((row,index)=>
    row.slot===index+1 && !!row.captionKey && (row.align===0 || row.align==="MENUALIGN_CENTER") && messageActions.has(row.action))
}
export const gamePromptStates=[{id:"unloaded",label:"Before a Game"},{id:"loaded",label:"Game Loaded"}] as const
export const slotPromptStates=[{id:"empty",label:"Empty Slot"},{id:"occupied",label:"Occupied Slot"},{id:"corrupt",label:"Corrupt Slot"}] as const
const fileFailureStates=[{id:"saveFailed",label:"Save Failed"},{id:"deleteFailed",label:"Delete Failed"}] as const
export type PromptState=(typeof gamePromptStates|typeof slotPromptStates|typeof fileFailureStates|typeof briefStates|typeof statsStates|typeof keyboardLayouts)[number]["id"]
export function promptStates(id:string){
  if(id===keyboardScreen || id===controllerScreen)return keyboardLayouts
  if(id===briefsScreen)return briefStates
  if(id===statsScreen)return statsStates
  if(id===saveMessageScreen)return fileFailureStates
  if(id==="MENUPAGE_EXIT" || id==="MENUPAGE_LOAD_SLOT_CONFIRM" || id===loadProgress)return gamePromptStates
  if(id==="MENUPAGE_SAVE_OVERWRITE_CONFIRM")return slotPromptStates
}
export type PromptSamples=Readonly<Partial<Record<string,PromptState>>>
export function sampledPromptState(screen:string,samples?:PromptSamples) {
  const choices=promptStates(screen), saved=samples?.[screen]
  return choices?.find(choice=>choice.id===saved)?.id??choices?.[0]?.id
}
const conditionalCaptions:Readonly<Record<string,Readonly<Record<string,string>>>>=sourceText.conditionalCaptionKeys
const promptResources=new Map<string,{owner:string,label:string,key:string}>()
for(const [owner,states] of Object.entries(conditionalCaptions)){
  const samples=promptStates(owner.split("/")[0])
  for(const key of new Set(Object.values(states))){
    const label=samples?.filter(sample=>states[sample.id]===key).map(sample=>sample.label).join(" / ")??key
    promptResources.set(`${owner}/caption/${key}`,{owner,label,key})
  }
}
export function promptCaptionContext(resource:string) {return promptResources.get(resource)}
export function conditionalCaptionKey(owner:string,state?:PromptState){
  const sample=state??promptStates(owner.split("/")[0])?.[0]?.id
  return sample?conditionalCaptions[owner]?.[sample]:undefined
}
export function promptCaptionOwner(owner:string,state?:PromptState) {
  const key=conditionalCaptionKey(owner,state)
  return key?`${owner}/caption/${key}`:undefined
}
export function promptKey(screen:MenuDocument,state?:PromptState){
  return conditionalCaptionKey(screen.entries[0].id,state)??screen.entries[0].captionKey
}
export function standardHelperKey(screen:MenuDocument,slot:number|undefined,unavailable:boolean,fade=255,audio?:AudioSample,controllerRestored=false,graphics:GraphicsSample=defaultGraphicsSample,screenFields?:FieldValues) {
  if(fade!==255)return
  const helper=(key:string|undefined)=>key==="FET_MIG" && !standardMenuLayout(screen.id,screenFields).helper?undefined:key
  if(screen.id===statsScreen)return helper(helperSourceKey(screen.id+"/helper"))
  if(screen.id===mapScreen)return helper(helperSourceKey(screen.id+"/helper"))
  if(screen.id===graphicsScreen)return helper(graphicsHelperKey(graphics))
  if(screen.id===audioScreen)return helper(audioHelperKey(slot??0,audio))
  if(screen.id===controllerScreen)return helper(controllerHelperKey(screen.entries[slot??0]?.action,controllerRestored))
  if(screen.id===mouseScreen || screen.id===displayScreen || screen.id===optionsScreen && unavailable &&
    screen.entries.some(entry=>entry.slot===slot && entry.action==="MENUACTION_LOADRADIO"))
    return helper(helperSourceKey(screen.id+"/helper"))
}
export function standardMenuRows(entries:readonly MenuEntry[],overrides?:FieldValues) {
  let previous:Point|undefined,previousSource:Point|undefined
  const page=entries[0]?.id.split("/")[0]
  const source=standardMenuLayout(page),start=standardMenuLayout(page,overrides)
  return entries.map((entry,index)=>{
    // DrawStandardMenus paints the first label separately before positioning
    // the first actual option. Its 100,97 origin never seeds the option list.
    if(index===0 && entry.action==="MENUACTION_LABEL")return {...entry,x:100,y:97,placement:PlacementMode.Explicit,choices:[PlacementMode.Explicit]}
    const sourceMode=entry.y!==0?PlacementMode.Explicit:entry.x===0?PlacementMode.Automatic:PlacementMode.AutomaticY
    const sourceX=sourceMode===PlacementMode.Automatic?previousSource?.x??source.x:entry.x
    const sourceY=sourceMode===PlacementMode.Explicit?entry.y:previousSource?previousSource.y+source.spacing:source.y
    const fields=isStandardRow(entry.id)?overrides?.[entry.id]:undefined
    const placement=(fields?.["layout.placement"]??sourceMode) as PlacementMode
    const x=placement===PlacementMode.Automatic?previous?.x??start.x:fields?.["layout.x"]??sourceX
    const y=placement===PlacementMode.Explicit?fields?.["layout.y"]??sourceY:previous?previous.y+start.spacing:start.y
    const choices=previous || sourceMode===PlacementMode.AutomaticY?[PlacementMode.Automatic,PlacementMode.Explicit,PlacementMode.AutomaticY]:
      [PlacementMode.Automatic,PlacementMode.Explicit]
    previousSource={x:sourceX,y:sourceY}
    previous={x,y}
    return {...entry,x,y,placement,choices}
  })
}

export function standardRowGeometry(screen:MenuDocument|undefined,owner:string,overrides?:FieldValues):MenuGeometry|undefined{
  if(!screen || !isStandardRow(owner))return
  return standardMenuRows(screen.entries,overrides).find(row=>row.id===owner)
}
export function isStandardRow(owner:string){
  const role=standardMenuTextRole(owner)
  return role==="row" || role==="slot"
}
export function standardMenuLayoutError(screen:MenuDocument|undefined,overrides:FieldValues){
  if(screen && standardMenuRows(screen.entries,overrides).some(row=>row.placement!==PlacementMode.Explicit && row.y>65535))
    return "Keep automatic row Y within 65535 design pixels."
  return null
}

export function standardPlacementDraft(geometry:MenuGeometry,fields:Record<string,number>|undefined,mode:number,
                                       limits:Record<string,{min:number;max:number}>){
  const captured:Record<string,number>={}
  for(const axis of ["x","y"] as const){
    const key="layout."+axis
    const writable=(placement:number)=>placement===PlacementMode.Explicit || placement===PlacementMode.AutomaticY && axis==="x"
    if(writable(geometry.placement) || !writable(mode) || Object.hasOwn(fields??{},key))continue
    const value=geometry[axis],{min,max}=limits[key]
    if(value<min || value>max)return {captured,error:`Calculated ${axis.toUpperCase()} is ${formatStudioNumber(value)} px. Adjust the preceding row before changing Placement.`}
    captured[key]=value
  }
  return {captured,error:null}
}
