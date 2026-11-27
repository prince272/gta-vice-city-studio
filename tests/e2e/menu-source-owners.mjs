import {readFileSync} from "node:fs"

const catalogue=name=>JSON.parse(readFileSync(new URL("../../resources/catalogue/"+name+".json",import.meta.url),"utf8"))
const keyboard=catalogue("keyboard-controls"),skin=catalogue("skin-setup"),map=catalogue("game-map")
const stats=catalogue("statistics-layout"),briefs=catalogue("briefs-layout"),slots=catalogue("file-slot-layout")
const audio=catalogue("audio-settings"),display=catalogue("display-settings"),mouse=catalogue("mouse-settings")
const graphics=catalogue("graphics-settings"),controller=catalogue("controller-settings")
const helper=catalogue("menu-helper-layout"),labels=catalogue("setting-value-captions")
const mainParts=catalogue("main-menu-parts"),hud=catalogue("hud-bank-captions")
const centered=["MENUPAGE_OPTIONS","MENUPAGE_NEW_GAME","MENUPAGE_PAUSE_MENU"]
const fileMessages={MENUPAGE_LOADING_IN_PROGRESS:"FELD_WR",MENUPAGE_DELETING_IN_PROGRESS:"FEDL_WR",MENUPAGE_SAVING_IN_PROGRESS:"FESZ_WR"}
const legacyScreens=new Set(["MENUPAGE_DEBUG_MENU","MENUPAGE_CONTROLLER_PC_OLD1","MENUPAGE_CONTROLLER_PC_OLD2",
  "MENUPAGE_CONTROLLER_PC_OLD3","MENUPAGE_CONTROLLER_PC_OLD4","MENUPAGE_CONTROLLER_DEBUG"])
const debugFlags=new Set(["MENUACTION_SETDBGFLAG","MENUACTION_SWITCHBIGWHITEDEBUGLIGHT","MENUACTION_COLLISIONPOLYS","MENUACTION_SHOWHEADBOB"])
const providers=[audio,display,mouse,graphics,controller]
const helperScreens=["MENUPAGE_OPTIONS","MENUPAGE_STATS",...providers.map(p=>p.screen)]

// Derive expected occurrences from compiled rows and each CMenuManager drawer's
// source contract. This fixture never imports the tree builder or Design evaluator.
export function menuSourceOwners(screen){
  const root=screen.id,records=new Map(screen.entries.map(row=>[row.id,root]))
  const roles={},partRoles={}
  function part(path,parent="",role){
    records.set(root+"/"+path,parent?root+"/"+parent:root)
    if(role)roles[root+"/"+path]=role
  }
  function parts(items){for(const item of items)part(item.path,item.parent)}
  function heading(){part("heading","","heading")}
  const profile=providers.find(p=>p.screen===root)
  if(root==="MENUPAGE_START_MENU")parts(mainParts)
  else if(root==="MENUPAGE_OUTRO"){
    for(const path of ["image/vc_logo","side-fill/left","side-fill/right","image/outro"])part(path)
  }else if(root===hud.screen.id){
    for(const id of Object.keys(hud.owners))records.set(id,root)
  }else if(root===keyboard.screen){
    heading()
    parts(keyboard.parts)
    for(const item of keyboard.parts)if(item.face)partRoles[root+"/"+item.path]=item.face
  }else if(root===skin.screen){
    heading()
    parts(skin.parts)
    for(const item of skin.parts){
      if(item.path==="use-skin")roles[root+"/"+item.path]="skin-command"
      else if(item.type==="Text")roles[root+"/"+item.path]=["skin-list/name","skin-list/date"].includes(item.path)?"skin-row":"skin-heading"
    }
    for(const row of screen.entries)roles[row.id]="skin-command"
  }else if(root===map.screen){
    heading()
    parts(map.parts)
    for(const tile of map.tiles)part("map/"+tile,"map")
    for(const [path,role] of Object.entries(map.roles))roles[root+"/"+path]=role
  }else if(legacyScreens.has(root)){
    heading()
    for(const entry of screen.entries){
      roles[entry.id]="row"
      if(!debugFlags.has(entry.action))continue
      const row="entry/"+entry.slot,value=row+"/value"
      part(value,row,"setting-value")
      for(const key of ["FEM_OFF","FEM_ON"])part(value+"/caption/"+key,value)
    }
  }else if(fileMessages[root]){
    heading();part("small-message");part("small-message/text","small-message","message")
  }else if(profile || centered.includes(root) || slots.screens.includes(root) ||
      root==="MENUPAGE_BRIEFS" || root==="MENUPAGE_STATS" || screen.entries[0]?.action==="MENUACTION_LABEL"){
    heading()
    if(slots.screens.includes(root))part("slot-panel")
    for(const entry of screen.entries){
      const path="entry/"+entry.slot,numbered=entry.saveSlotValue>=2 && entry.saveSlotValue<=9
      roles[entry.id]=numbered?"slot":entry.action==="MENUACTION_LABEL"?"prompt":"row"
      if(numbered)part(path+"/date",path,"slot-date")
      const provider=profile?.rows[entry.slot]
      if(!provider)continue
      if(provider.type==="Slider")part(path+"/bars",path)
      if(!provider.id || profile===controller || [display,mouse].includes(profile) && provider.type==="Slider")continue
      part(path+"/value",path,"setting-value")
      const value=entry.id+"/value"
      for(const choice of labels.choices[value]??(labels.toggleOwners.includes(value)?labels.toggle:[])){
        part(path+"/value/caption/"+choice.key,path+"/value")
      }
      if(provider.type==="Radio Selector"){
        for(const child of [...audio.radio.textures,...Object.keys(audio.radio.polygons)])part(path+"/"+child,path)
      }
    }
    if(helperScreens.includes(root)){
      part("helper","","helper")
      for(const key of Object.keys(helper.messages[root+"/helper"]??{}))part("helper/caption/"+key,"helper")
    }
    if(root==="MENUPAGE_STATS"){
      part("statistics");parts(stats.parts)
      for(const item of stats.parts)if(item.type==="Text")roles[root+"/"+item.path]=item.source==="CRIMRA"?"rating-heading":"stat"
    }
    if(root==="MENUPAGE_BRIEFS"){
      part("previous-messages")
      for(let i=0;i<briefs.slots;i++)part("previous-messages/slot/"+i,"previous-messages","brief")
    }
  }
  if(screen.entries.some(row=>["row","slot"].includes(roles[row.id]))){
    part("highlight");part("highlight/shadow","highlight")
  }
  return {records,roles,partRoles}
}
