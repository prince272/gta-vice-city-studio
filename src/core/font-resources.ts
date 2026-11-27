import sourceFaces from "../../resources/catalogue/font-roles.json" with {type:"json"}
import type {BrowserRow,MenuEntry} from "./menu-document"
import standardText from "../../resources/catalogue/standard-menu-text.json" with {type:"json"}

export function menuEntryTextRole(entry:Pick<MenuEntry,"action"|"saveSlotValue">) {
  if(entry.action==="MENUACTION_LABEL")return "prompt"
  // SAVESLOT_NONE and SAVESLOT_0 precede the eight numbered file slots.
  const slot=entry.saveSlotValue??0
  return slot>=2 && slot<=9?"saveRow":"row"
}

export function sourceFontRole(owner:BrowserRow|undefined):FontRole|undefined {
  if(!owner)return undefined
  if(owner.hudCaption)return "Bank"
  if(owner.id.startsWith("MENUPAGE_KEYBOARD_CONTROLS/") && (owner.id.endsWith("-heading") || owner.id.endsWith("/back")))return "Heading"
  if(owner.id.startsWith("MENUPAGE_SKIN_SELECT/") && (owner.id.endsWith("-heading") || owner.id.endsWith("/use-skin") || owner.id.endsWith("/apply-cue")))return "Heading"
  if((standardText.owners as Readonly<Record<string,string>>)[owner.id]==="setting-value")return "Heading"
  if(owner.id.endsWith("/heading") || owner.id==="MENUPAGE_STATS/statistics/rating-heading" || owner.instance?.source?.endsWith("/heading"))return "Heading"
  if(owner.instance)return undefined
  if(owner.entry && menuEntryTextRole(owner.entry)==="row")return "Heading"
  return "Standard"
}

export const textFace = "text.face"
export type FontFaceId = `font:${string}:${number}`
export type FontRole = "Standard" | "Heading" | "Bank"

export const defaultFaceIds=sourceFaces as Record<FontRole,FontFaceId>

export const unavailableAssignedFace = "The assigned face is unavailable. Restore the Studio font file and reconnect, or choose another face."
export const defaultFontLabels = {
  Standard:"Pricedown SemiBold",
  Heading:"Pricedown Black",
  Bank:"Kaushan Script Regular",
} satisfies Record<FontRole,string>

export function matchesRoleFace(role:FontRole,face:StudioFontFace) {
  return face.id===defaultFaceIds[role]
}

export interface StudioFontFace {
  id:FontFaceId
  sha256:string
  index:number
  family:string
  style:string
  weight:number
  slope:"Normal"|"Italic"|"Oblique"
  widthClass:number
  embedding:number
  notice:string|null
  licenseUrl:string|null
  targets:{design:true;embedded:"pending";web:"unlicensed"}
}

export function exactFontVariants(faces:readonly StudioFontFace[], selected:StudioFontFace, field:"weight"|"slope") {
  const siblings=new Map<number|string,StudioFontFace>([[selected[field],selected]])
  for(const face of faces){
    if(face.family!==selected.family || face.widthClass!==selected.widthClass ||
      (field==="weight"?face.slope!==selected.slope:face.weight!==selected.weight))continue
    if(!siblings.has(face[field]))siblings.set(face[field],face)
  }
  return [...siblings.values()].sort(field==="weight"?(a,b)=>a.weight-b.weight:
    (a,b)=>Number(b.slope==="Normal")-Number(a.slope==="Normal") || a.slope.localeCompare(b.slope))
}

export type StudioFontData = StudioFontFace & {bytes:Uint8Array<ArrayBuffer>}
