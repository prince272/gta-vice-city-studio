import profile from "../../resources/catalogue/menu-navigation-profile.json" with {type:"json"}
import type {AuthoredRevision, BrowserRow, EditorProperties, MenuDocument, NavigationBindings} from "./menu-document"

export interface ScreenNode {
  id:string
  label:string
  sourceLine?:number
  workflow?:string
  roots:string[]
  rootDistance?:number
}
export interface NavigationEdge {
  id:string
  owner:string
  source:string
  target:string
  action:string
  label:string
  sourceCaption?:string
  caption?:string
  kind:"forward"|"back"|"confirmation"|"lifecycle"
  condition?:string
  conditionLine?:number
  unavailable?:string
  gameState?:"loaded"|"unloaded"
  sourceLine?:number
  dispatchLine?:number
}
export interface NavigationNotice {
  owner:string
  screen:string
  action:string
  message:string
  sourceLine?:number
  dispatchLine?:number
}
type RouteState=Pick<AuthoredRevision,"overrides"|"originals"|"interactionOriginals"|"interactionOverrides">
export type NavigationGraph={nodes:ScreenNode[];edges:NavigationEdge[];notices:NavigationNotice[]}

const start="MENUPAGE_START_MENU", pause="MENUPAGE_PAUSE_MENU"
export function compiledMenuTargets(screen:MenuDocument):string[]{
  return screen.navigationTargets??[...new Set(screen.entries.flatMap(entry=>
    entry.action==="MENUACTION_CHANGEMENU" && typeof entry.target==="string"?[entry.target]:[]))]
}

export function effectiveMenuAction(row:BrowserRow,binding?:NavigationBindings[string]){
  if(binding)return binding["behavior.action"]??undefined
  return row.entry?.action==="MENUACTION_LABEL"?undefined:row.entry?.action
}
function registered(screen:MenuDocument){
  return screen.screenNumber>=0 && screen.id!=="MENUPAGE_NONE" && screen.id!=="MENUPAGE_DISABLED" && screen.id!=="MENUPAGE_LANGUAGE_SETTINGS"
}
const unavailableBack=new Set([start,pause,"MENUPAGE_CHOOSE_SAVE_SLOT","MENUPAGE_SAVE_CHEAT_WARNING",
  "MENUPAGE_SAVING_IN_PROGRESS","MENUPAGE_DELETING_IN_PROGRESS","MENUPAGE_OUTRO"])
if(profile.features.MISSION_REPLAY)unavailableBack.add("MENUPAGE_MISSION_RETRY")

// The initializer supplies screen, row and target identities. A target member alone does
// not imply navigation. Only the corresponding CMenuManager dispatch path may emit an edge.
export function navigationGraph(screens:MenuDocument[],rows:ReadonlyMap<string,BrowserRow>,editor?:EditorProperties,
                                bindings?:NavigationBindings,state?:RouteState,captionFor?:(id:string)=>string|undefined):NavigationGraph {
  const active=screens.filter(registered)
  const registry=new Set(active.map(screen=>screen.id))
  const nodes:ScreenNode[]=active.map(screen=>({id:screen.id,label:editor?.[screen.id]?.["core.name"]??screen.name,
    sourceLine:screen.sourceLine,workflow:screen.name.includes(" / ")?screen.name.split(" / ")[0]:undefined,roots:[]}))
  const edges:NavigationEdge[]=[],notices:NavigationNotice[]=[]
  for(const screen of active){
    const emit=(owner:string,action:string,label:string,target:unknown,kind:NavigationEdge["kind"],
                sourceLine?:number,dispatchLine?:number,condition?:string,gameState?:NavigationEdge["gameState"])=>{
      if(typeof target!=="string" || !registry.has(target)){
        notices.push({owner,screen:screen.id,action,sourceLine,message:"Destination unavailable: "+String(target)})
        return
      }
      const requiresBindings=kind==="back" && screen.id==="MENUPAGE_KEYBOARD_CONTROLS" && action!=="MENUACTION_DONTCANCEL"
      if(requiresBindings)condition=[condition,"All required controls have a key binding"].filter(Boolean).join(" · ")
      edges.push({id:[owner,action,target].join("|"),owner,source:screen.id,target,action,label,kind,condition,
        sourceCaption:rows.get(owner)?.entry?.caption??undefined,
        conditionLine:requiresBindings?5241:undefined,gameState,sourceLine,dispatchLine})
    }
    function back(owner:string,action:string,label:string,sourceLine?:number){
      // SwitchToNewScreen(-2) uses the current page's previous-page member. DrawFrontEnd
      // resolves NONE to Start or Pause according to whether a game has been loaded.
      if(screen.previous==="MENUPAGE_NONE"){
        emit(owner,action,label,start,"back",sourceLine,573,"Before a game has loaded","unloaded")
        emit(owner,action,label,pause,"back",sourceLine,573,"While a game is loaded","loaded")
      }else emit(owner,action,label,screen.previous,"back",sourceLine,573)
    }
    for(const entry of screen.entries){
      const {id,action,sourceLine}=entry
      const assigned=action==="MENUACTION_CHANGEMENU"?bindings?.[id]:undefined
      if(assigned && assigned["behavior.action"]!==action)continue
      const target=assigned?.["behavior.target"]??entry.target
      if(assigned && (assigned["behavior.trigger"]!=="activate" || typeof target!=="string" || !compiledMenuTargets(screen).includes(target))){
        notices.push({owner:id,screen:screen.id,action,sourceLine,message:"The assigned destination is unavailable on this screen."})
        continue
      }
      const label=rows.get(id)?.label??entry.caption??entry.captionKey
      switch(action){
        case "MENUACTION_CHANGEMENU":
        case "MENUACTION_NO":
        case "MENUACTION_YES":
          emit(id,action,label,target,action==="MENUACTION_CHANGEMENU"?"forward":"confirmation",sourceLine,4916,
            target==="MENUPAGE_NEW_GAME_RELOAD"?"While a game is loaded":undefined,target==="MENUPAGE_NEW_GAME_RELOAD"?"loaded":undefined)
          if(target==="MENUPAGE_NEW_GAME_RELOAD")
            notices.push({owner:id,screen:screen.id,action,sourceLine,message:"Before a game has loaded, starts a game directly."})
          break
        case "MENUACTION_GOBACK":
        case "MENUACTION_DONTCANCEL":
          back(id,action,label,sourceLine)
          break
        case "MENUACTION_LOADRADIO":
          emit(id,action,label,"MENUPAGE_SOUND_SETTINGS","forward",sourceLine,4990,"Audio provider available")
          break
        case "MENUACTION_KEYBOARDCTRLS":
          emit(id,action,label,"MENUPAGE_KEYBOARD_CONTROLS","forward",sourceLine,5026)
          break
        case "MENUACTION_PLAYERSETUP":
          emit(id,action,label,"MENUPAGE_SKIN_SELECT","forward",sourceLine,5090)
          break
        case "MENUACTION_CANCELGAME":
          emit(id,action,label,"MENUPAGE_OUTRO","lifecycle",sourceLine,5039)
          break
        case "MENUACTION_CHECKSAVE":
          if((entry.saveSlotValue??0)>=2 && (entry.saveSlotValue??0)<=9){
            if(screen.id==="MENUPAGE_CHOOSE_LOAD_SLOT")emit(id,action,label,"MENUPAGE_LOAD_SLOT_CONFIRM","confirmation",sourceLine,4969,"Valid occupied slot")
            if(screen.id==="MENUPAGE_CHOOSE_DELETE_SLOT")emit(id,action,label,"MENUPAGE_DELETE_SLOT_CONFIRM","confirmation",sourceLine,4971,"Valid occupied slot")
          }
          break
        case "MENUACTION_NEWGAME":
          notices.push({owner:id,screen:screen.id,action,sourceLine,message:"Starts a new game."})
          break
        case "MENUACTION_RESUME":
        case "MENUACTION_RESUME_FROM_SAVEZONE":
          notices.push({owner:id,screen:screen.id,action,sourceLine,message:"Closes the menu and returns control to the game."})
          break
        case "MENUACTION_REJECT_RETRY":
        case "MENUACTION_UNK114":
          notices.push({owner:id,screen:screen.id,action,sourceLine,message:action==="MENUACTION_REJECT_RETRY"?
            "Dismisses the mission retry and returns to the game.":"Restarts the mission and closes the menu."})
          break
        case "MENUACTION_SAVEGAME":
          if((entry.saveSlotValue??0)>=2 && (entry.saveSlotValue??0)<=9)
            emit(id,action,label,"MENUPAGE_SAVE_OVERWRITE_CONFIRM","confirmation",sourceLine,5013,"Selected save slot 1–8")
          break
      }
    }
    if(!unavailableBack.has(screen.id))back(screen.id+"/back","Back","Back",screen.sourceLine)
    const lifecycle=(target:string,line:number,reason:string)=>emit(screen.id+"/process-file-actions","ProcessFileActions",
      reason,target,"lifecycle",screen.sourceLine,line,reason)
    if(screen.id==="MENUPAGE_LOADING_IN_PROGRESS"){
      const notice=(dispatchLine:number,message:string)=>notices.push({owner:screen.id+"/process-file-actions",
        screen:screen.id,action:"ProcessFileActions",sourceLine:screen.sourceLine,dispatchLine,message})
      notice(5684,"Valid save data requests loading the selected game.")
      if(profile.features.MISSION_REPLAY){
        notice(5662,"Skipping a mission closes the menu.")
        notice(5666,"A pending mission retry invokes restart before the save slot is checked.")
      }
      lifecycle("MENUPAGE_NEW_GAME",5686,"Invalid save data")
    }
    if(screen.id==="MENUPAGE_DELETING_IN_PROGRESS"){
      lifecycle("MENUPAGE_DELETE_SUCCESSFUL",5701,"Delete succeeded")
      lifecycle("MENUPAGE_SAVE_CUSTOM_WARNING",5703,"Delete failed")
    }
    if(screen.id==="MENUPAGE_SAVING_IN_PROGRESS"){
      if(profile.features.XBOX_MESSAGE_SCREEN){
        notices.push({owner:screen.id,screen:screen.id,action:"ProcessFileActions",sourceLine:screen.sourceLine,
          message:"A successful save dismisses the save dialog and closes the menu."})
        lifecycle("MENUPAGE_SAVE_CUSTOM_WARNING",5734,"Save failed")
      }else{
        lifecycle("MENUPAGE_SAVE_SUCCESSFUL",5760,"Save succeeded")
        lifecycle("MENUPAGE_SAVE_CUSTOM_WARNING",5756,"Save failed")
      }
    }
  }
  for(const [owner,binding] of Object.entries(bindings??{})){
    const row=rows.get(owner)
    if(!row?.screen || !registry.has(row.screen.id))continue
    if(row.entry)continue
    if(binding["behavior.action"]!=="MENUACTION_CHANGEMENU")continue
    const action=binding["behavior.action"],target=binding["behavior.target"]
    if(binding["behavior.trigger"]!=="activate" || !registry.has(target) || !compiledMenuTargets(row.screen).includes(target)){
      notices.push({owner,screen:row.screen.id,action,message:"Assigned destination unavailable: "+target})
      continue
    }
    edges.push({id:[owner,action,target].join("|"),owner,source:row.screen.id,target,action,label:row.label,
      kind:"forward",dispatchLine:4916,
      ...(target==="MENUPAGE_NEW_GAME_RELOAD"?{condition:"While a game is loaded",gameState:"loaded" as const}:{})})
  }
  const byId=new Map(nodes.map(node=>[node.id,node]))
  const outgoing=new Map<string,NavigationEdge[]>()
  for(const edge of edges){
    edge.caption=captionFor?.(edge.owner)??edge.sourceCaption
    // A hidden visual parent suppresses its descendants. Enabled belongs to the
    // actionable owner. Editor visibility and keyboard focus never disable a route.
    if(state){
      let owner=rows.get(edge.owner)
      const visited=new Set<string>()
      while(owner && !visited.has(owner.id)){
        const id=owner.id
        visited.add(id)
        const numeric=(key:string)=>state.overrides[id]?.[key]??state.originals[id]?.[key]
        if(numeric("runtime.visible")===0)edge.unavailable=owner.label+" is hidden in the game"
        else if(id===edge.owner && numeric("runtime.enabled")===0)edge.unavailable=owner.label+" is disabled"
        if(edge.unavailable)break
        const local=state.interactionOverrides[id]
        const condition=local && Object.hasOwn(local,"runtime.condition")?local["runtime.condition"]:
          state.interactionOriginals[id]?.["runtime.condition"]
        if(condition==="menu.settled" && !edge.condition?.includes("Menu settled"))
          edge.condition=[edge.condition,"Menu settled"].filter(Boolean).join(" · ")
        owner=owner.parent?rows.get(owner.parent):undefined
      }
    }
    if(edge.unavailable)continue
    const targets=outgoing.get(edge.source)??[]
    targets.push(edge)
    outgoing.set(edge.source,targets)
  }
  for(const root of [start,pause,"MENUPAGE_CHOOSE_SAVE_SLOT","MENUPAGE_SAVE_CHEAT_WARNING"]){
    if(!registry.has(root))continue
    const distances=new Map([[root,0]])
    for(const [id,distance] of distances){
      const node=byId.get(id)!
      node.roots.push(root)
      node.rootDistance=Math.min(node.rootDistance??distance,distance)
      for(const edge of outgoing.get(id)??[]){
        if(edge.gameState && edge.gameState!==(root===start?"unloaded":"loaded"))continue
        if(!distances.has(edge.target))distances.set(edge.target,distance+1)
      }
    }
  }
  return {nodes,edges,notices}
}

type RegistryEntry={screen:MenuDocument;entry:MenuDocument["entries"][number];edges:NavigationEdge[];notices:NavigationNotice[]}

export interface StoppedMenuState {
  gameState?:"unloaded"|"loaded"
  slot?:"empty"|"occupied"|"corrupt"
  audioAvailable:boolean
  bindingsComplete:boolean
}

/** Evaluate only transitions between documents in the isolated menu sample. */
export function stoppedMenuDestination(graph:NavigationGraph,owner:string,sample:StoppedMenuState){
  const candidates=graph.edges.filter(edge=>{
    if(edge.owner!==owner || edge.kind==="lifecycle" || edge.unavailable)return false
    if(edge.gameState && edge.gameState!==sample.gameState)return false
    if(edge.action==="MENUACTION_LOADRADIO" && !sample.audioAvailable)return false
    if(edge.action==="MENUACTION_CHECKSAVE" && sample.slot!=="occupied")return false
    if(edge.conditionLine===5241 && !sample.bindingsComplete)return false
    return true
  })
  if(candidates.length===1)return candidates[0].target
}

export function stoppedEntryOnArrival(screen:MenuDocument,previous:string,back:boolean,bindings?:NavigationBindings){
  if(screen.id==="MENUPAGE_CHOOSE_SAVE_SLOT")return screen.entries.find(row=>row.slot===8)?.id
  if(back){
    // GetPreviousPageOption skips negative custom-option discriminants.
    const parentRow=screen.entries.find(row=>{
      if(row.action.startsWith("MENUACTION_CFO_"))return false
      const assigned=bindings?.[row.id]
      return (assigned?assigned["behavior.target"]:row.target)===previous
    })
    if(parentRow)return parentRow.id
  }
  return screen.entries.find(row=>!!row.captionKey && row.action!=="MENUACTION_LABEL" && row.action!=="MENUACTION_NOTHING")?.id
}
const compiledEntries=new WeakMap<MenuDocument[],Map<string,RegistryEntry>>()

function sourceEntries(screens:MenuDocument[]){
  const existing=compiledEntries.get(screens)
  if(existing)return existing
  const graph=navigationGraph(screens,new Map())
  const active=new Set(graph.nodes.map(node=>node.id))
  const entries=new Map<string,RegistryEntry>()
  for(const screen of screens){
    if(active.has(screen.id))for(const entry of screen.entries)
      entries.set(entry.id,{screen,entry,edges:[],notices:[]})
  }
  for(const edge of graph.edges)entries.get(edge.owner)?.edges.push(edge)
  for(const notice of graph.notices)entries.get(notice.owner)?.notices.push(notice)
  compiledEntries.set(screens,entries)
  return entries
}

type DesignTarget=
  | {status:"none"}
  | {status:"unavailable";reason:string}
  | {status:"ready";screen:MenuDocument;sourceLine?:number;dispatchLine?:number}

export function resolveDesignNavigationTarget(screens:MenuDocument[],row:BrowserRow,binding?:NavigationBindings[string]):DesignTarget{
  const source=row.entry?sourceEntries(screens).get(row.id):undefined
  if(row.entry && (!source || source.screen.id!==row.screen?.id || source.entry.action!==row.entry.action || source.entry.target!==row.entry.target))
    return {status:"unavailable",reason:"This control's source binding is unavailable in the current screen registry."}
  if(!source || binding && source.entry.action==="MENUACTION_CHANGEMENU"){
    if(!binding || binding["behavior.action"]!=="MENUACTION_CHANGEMENU")return {status:"none"}
    const owner=screens.find(screen=>registered(screen) && screen.id===row.screen?.id)
    const target=binding["behavior.target"]
    const match=binding["behavior.trigger"]==="activate" && owner && compiledMenuTargets(owner).includes(target)
    const screen=match?screens.find(screen=>registered(screen) && screen.id===target):undefined
    if(screen?.id==="MENUPAGE_NEW_GAME_RELOAD")return {status:"unavailable",reason:"Required condition · While a game is loaded."}
    return screen?{status:"ready",screen}:{status:"unavailable",reason:"The assigned screen is unavailable in this installation."}
  }
  const {edges,notices}=source
  if(source.entry.action==="MENUACTION_GOBACK" || source.entry.action==="MENUACTION_DONTCANCEL")
    return {status:"unavailable",reason:"Back depends on the active game screen."}
  if(!edges.length)return notices.length?{status:"unavailable",reason:notices[0].message}:{status:"none"}
  const route=edges[0]
  if(route.kind==="lifecycle")return {status:"unavailable",reason:"This Action changes game state."}
  if(route.condition || edges.length!==1)
    return {status:"unavailable",reason:route.condition?"Required condition · "+route.condition+".":"More than one source destination is possible."}
  const screen=screens.find(screen=>screen.id===route.target)
  return screen?{status:"ready",screen,sourceLine:route.sourceLine,dispatchLine:route.dispatchLine}:
    {status:"unavailable",reason:"The assigned screen is unavailable in this installation."}
}
