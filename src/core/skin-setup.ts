import layout from "../../resources/catalogue/skin-setup.json" with {type:"json"}
import type {MenuDocument} from "./menu-document"

export const skinLayout=layout, skinScreen=layout.screen
export type SkinAsset={id:string;name:string;key?:string;date?:string;sha256?:string;error?:string}
export type SkinModel={id:string;sha256:string;attributes:Float32Array<ArrayBuffer>;indices:Uint16Array<ArrayBuffer>}
export type SkinModelOption={id:string;name:string;sha256?:string;error?:string}
export type SkinResource=keyof typeof layout.resources
export const isSkinResource=(field:string):field is SkinResource=>Object.hasOwn(layout.resources,field)
export type SkinReferences=Partial<Record<SkinResource,string>>
export type SkinColour=keyof typeof layout.colours
export type SkinListField=keyof typeof layout.fields
export type SkinCameraField=keyof typeof layout.camera
function style(owner:string,numbers:readonly string[]){
  return {owner,fields:[...numbers,...Object.entries({...layout.colours,...layout.resources}).filter(([,spec])=>layout.screen+"/"+spec.owner===owner).map(([key])=>key)]}
}
export const skinStyles={
  "skin-list":style(layout.list,Object.keys(layout.fields)),
  "skin-scrollbar":style(layout.list+"/scrollbar",[]),
  "skin-scroll-up":style(layout.list+"/scrollbar/up",[]),
  "skin-scroll-down":style(layout.list+"/scrollbar/down",[]),
  "player-preview":style(layout.preview,Object.keys(layout.camera)),
}
export const skinPresentation=(field:string)=>field==="sp.skin.preview.tick"?{scale:1,suffix:"ms",description:"milliseconds"}:
  field==="sp.skin.preview.fov" || field==="sp.skin.preview.turn"?{scale:1,suffix:"°",description:"degrees"}:
  field.startsWith("layout.") || Object.hasOwn(layout.fields,field) && field!=="sp.skin.rows"?{scale:1,suffix:"px",description:"Design pixels"}:undefined
export const defaultSkin="models/generic/player.bmp"
export const skinParts=layout.parts
export const skinTextKeys:Readonly<Record<string,string>>=Object.fromEntries(Object.entries({
  "skin-list/name-heading":"FES_SKN","skin-list/date-heading":"FES_DAT","apply-cue":"FET_APP","use-skin":"FES_SET",
}).map(([owner,key])=>[skinScreen+"/"+owner,key]))
export const skinTextOwners=skinParts.filter(part=>part.type==="Text" || part.path==="use-skin").map(part=>skinScreen+"/"+part.path)
export function isSkinMenu(screen:MenuDocument){
  return screen.id===skinScreen && screen.titleKey==="FET_PS" && screen.entries.length===1 && screen.entries[0].action==="MENUACTION_GOBACK"
}
export const skinListValue=(values:Record<string,number>|undefined,key:SkinListField)=>values?.[key]??layout.fields[key].original
export const skinCameraValue=(values:Record<string,number>|undefined,key:SkinCameraField)=>values?.[key]??layout.camera[key].original
export function skinLayoutError(values:Record<string,number>|undefined){
  const v=(key:SkinListField)=>skinListValue(values,key)
  if(v("sp.skin.panel.left")>v("sp.skin.nameLeft") || v("sp.skin.nameLeft")>=640-v("sp.skin.dateRight") || v("sp.skin.dateRight")<v("sp.skin.panel.right"))
    return "Keep both columns in order inside the skin list."
  if(v("sp.skin.panel.top")>=v("sp.skin.bodyTop") || v("sp.skin.bodyTop")+v("sp.skin.rowHeight")>448-v("sp.skin.panel.bottom")-v("sp.skin.buttonHeight"))
    return "Keep at least one whole row between the list heading and lower scroll button."
  if(v("sp.skin.scrollWidth")+2>v("sp.skin.panel.right"))return "Keep the scrollbar inside the preview."
}
