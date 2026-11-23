import fields from "../../resources/catalogue/main-menu-fields.json"
import mainMenuParts from "../../resources/catalogue/main-menu-parts.json"
import { normalizeAuthoredNumber } from "./number-format"
import type { CaptionField, CaptionValues, CaptionLines } from "./menu-caption"
import type { AppearanceField, AppearanceValues, Rgba8 } from "./menu-appearance"

export interface MenuEntry {
  id: string
  slot: number
  captionKey: string
  caption: string | null
  action: string
  target: string | number
  x: number
  y: number
  align: string | number
}

export interface MenuDocument {
  id: string
  name: string
  screenNumber: number
  titleKey: string
  titleCaption: string | null
  entries: MenuEntry[]
}
export const mainLogo = "MENUPAGE_START_MENU/image/vc_logo"
export const mainOptions = "MENUPAGE_START_MENU/entry/1"
export const mainHeading = "MENUPAGE_START_MENU/heading"
export const mainMenuTextures: Readonly<Record<string, string>> = {
  "MENUPAGE_START_MENU/backdrop/image": "background",
  [mainLogo]: "vc_logo",
  "MENUPAGE_START_MENU/cursor/sprite": "mouse",
  "MENUPAGE_START_MENU/cursor/shadow": "mouse",
}
export type MovableElement=keyof typeof fields
export function movable(id:string):id is MovableElement {return Object.hasOwn(fields,id)}
export type MenuTextRow={id:Exclude<MovableElement,typeof mainLogo>;caption:CaptionLines;x:number;y:number;scale:number;colour:string}
export interface Point {x:number;y:number}
// Stable overlay discriminants. The original menu table uses a coordinate
// sentinel; an explicit authored origin has to survive independently of it.
export enum PlacementMode { Automatic = 0, Explicit = 1, AutomaticY = 2 }
export enum SizingMode { Content = 0, Fixed = 1 }
export enum HitArea { Source = 0, ElementBounds = 1, Insets = 2 }
export const hitInsetFields = {
  left:"input.insetLeft", top:"input.insetTop", right:"input.insetRight", bottom:"input.insetBottom",
} as const
export const paddingFields = {
  left:"layout.paddingLeft", top:"layout.paddingTop", right:"layout.paddingRight", bottom:"layout.paddingBottom",
} as const
export type BoxEdges = Record<keyof typeof paddingFields,number>
export type HitInsets = BoxEdges
export interface RowHitSettings { mode:HitArea; insets:HitInsets }
export interface HitRegion { mode:HitArea; left:number; top:number; right:number; bottom:number }
export interface LayoutSize { width:number; height:number }
export interface SizeMeasurement {
  width:number
  height:number
  originalWidth:number
  originalHeight:number
  scale?:number
}
export interface MenuGeometry extends Point {
  placement: PlacementMode
  choices: PlacementMode[]
}
export type FieldValues = Record<string,Record<string,number>>

export function mainMenuGeometry(element:MovableElement, overrides:FieldValues, originals:FieldValues):MenuGeometry {
  const source = originals[element]
  const values = overrides[element] ?? {}
  const {Automatic, Explicit, AutomaticY} = PlacementMode
  // Schema-1 journals originally stored absolute axis edits without a mode.
  const placement = values["layout.placement"] ??
    ("layout.x" in values || "layout.y" in values ? Explicit : source["layout.placement"])
  const x = values["layout.x"] ?? source["layout.x"]
  const y = values["layout.y"] ?? source["layout.y"]
  const slot = mainRowIds.indexOf(element)
  const choices = slot < 0 ? [Explicit] : slot === 0 ? [Automatic, Explicit] : [Automatic, Explicit, AutomaticY]
  if (placement === Explicit || slot < 0) return {placement, choices, x, y}
  const layout = originals.MENUPAGE_START_MENU
  const previous = slot > 0 ? mainMenuGeometry(mainRowIds[slot-1], overrides, originals) : null
  return {
    placement, choices,
    x: placement === AutomaticY ? x : previous?.x ?? layout["menu.startX"],
    y: previous ? previous.y + layout["menu.lineHeight"] : layout["menu.startY"],
  }
}

// Menu order is the stable entry slot, independent of inventory/JSON key order.
const mainRowIds:readonly MovableElement[] = [
  "MENUPAGE_START_MENU/entry/0", mainOptions, "MENUPAGE_START_MENU/entry/2",
]

export function mainMenuSize(element:MovableElement, overrides:FieldValues, originals:FieldValues,
                            measurement:SizeMeasurement) {
  const values = overrides[element] ?? {}
  const source = originals[element]
  const sizing:SizingMode = values["layout.sizing"] ?? source["layout.sizing"]
  if (sizing === SizingMode.Content) {
    if (element !== mainLogo) return {sizing, ...paddedSize(measurement, mainMenuPadding(element, overrides, originals))}
    return {sizing, width:measurement.width, height:measurement.height}
  }
  return {sizing, width:values["layout.width"] ?? source["layout.width"],
    height:values["layout.height"] ?? source["layout.height"]}
}

export function mainMenuPadding(element:MenuTextRow["id"], overrides:FieldValues, originals:FieldValues):BoxEdges {
  const fields = {...originals[element], ...overrides[element]}
  return {left:fields[paddingFields.left], top:fields[paddingFields.top],
    right:fields[paddingFields.right], bottom:fields[paddingFields.bottom]}
}

export function paddedSize(intrinsic:LayoutSize, padding:BoxEdges):LayoutSize {
  return {width:intrinsic.width + padding.left + padding.right, height:intrinsic.height + padding.top + padding.bottom}
}

/** The caption remains centered horizontally and top-aligned inside the row. */
export function rowContentBox(position:Point, outer:LayoutSize, padding:BoxEdges) {
  const left = position.x - outer.width / 2 + Math.min(outer.width, padding.left)
  const top = position.y + Math.min(outer.height, padding.top)
  const width = Math.max(0, outer.width - padding.left - padding.right)
  const height = Math.max(0, outer.height - padding.top - padding.bottom)
  return {left, top, width, height, centerX:left + width / 2}
}

export function mainMenuHitSettings(element:MovableElement, overrides:FieldValues, originals:FieldValues):RowHitSettings {
  const fields = {...originals[element], ...overrides[element]}
  const {left, top, right, bottom} = hitInsetFields
  return {mode:fields["input.hitBounds"], insets:{
    left:fields[left], top:fields[top], right:fields[right], bottom:fields[bottom],
  }}
}

export function hitAreaError(mode:HitArea, size:LayoutSize|undefined, insets:HitInsets) {
  if (mode === HitArea.Source) return null
  if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height))
    return "Wait for Design to measure the row."
  if (size.width <= 0 || size.height <= 0) return "Hit Area requires a positive Width and Height."
  if (mode === HitArea.Insets) {
    if (size.width <= insets.left + insets.right) return "Left and Right insets must leave a positive hit width."
    if (size.height <= insets.top + insets.bottom) return "Top and Bottom insets must leave a positive hit height."
  }
  return null
}

/** Row anchors and visual box extents are in the parent's reference space. */
export function mainMenuHitRegion(position:Point, size:LayoutSize|undefined, settings:RowHitSettings,
                                  lineHeight:number):HitRegion|null {
  const {mode, insets} = settings
  if (mode === HitArea.Source)
    return {mode, left:-Infinity, top:position.y, right:Infinity, bottom:position.y + lineHeight}
  if (!size || hitAreaError(mode, size, insets)) return null
  const left = position.x - size.width / 2
  const rect = {mode, left, top:position.y, right:left + size.width, bottom:position.y + size.height}
  if (mode === HitArea.Insets) {
    rect.left += insets.left
    rect.top += insets.top
    rect.right -= insets.right
    rect.bottom -= insets.bottom
  }
  return rect
}

export function containsRowPoint(region:HitRegion|null, point:Point) {
  if (!region) return false
  if (region.mode === HitArea.Source) return point.y > region.top && point.y < region.bottom
  return point.x >= region.left && point.x < region.right && point.y >= region.top && point.y < region.bottom
}

export function offsetPosition(id:MovableElement,start:Point,delta:Point):Point {
  const axis=(key:"x"|"y")=>{
    const spec=fields[id][key==="x"?"layout.x":"layout.y"]
    if (delta[key]===0) return start[key]
    return normalizeAuthoredNumber(Math.max(spec.min,Math.min(spec.max,start[key]+delta[key])))
  }
  return {x:axis("x"),y:axis("y")}
}
export interface DocumentWorkspace {
  tabs: string[]
  active: string
  selection: Record<string,string>
  elementsExpanded: string[]
  numericDrafts: Record<string,Record<string,string>>
  previewSize: keyof typeof import("../../resources/catalogue/preview-sizes.json")
}
export interface CanvasView {zoom:number|null;panX:number;panY:number}
export const fitView:CanvasView={zoom:null,panX:0,panY:0}
export const zoomPresets=[0.125,0.25,0.5,0.75,1,1.5,2,3,4,8]
export interface AuthoredRevision {
  revision:number
  runtimeRevision:number
  editor:EditorProperties
  canUndo:boolean
  canRedo:boolean
  overrides:FieldValues
  originals:FieldValues
  captionOverrides:Record<string,CaptionValues>
  captionOriginals:Record<string,CaptionValues>
  appearanceOverrides:Record<string,AppearanceValues>
  appearanceOriginals:Record<string,AppearanceValues>
  history:{element:string;command:string;fields:string[];revision:number|null;time:string|null;applied:boolean}[]
}
export type EditorProperties=Record<string,{"core.name"?:string;"editor.lock"?:true}>
const mainPartParents=new Map(mainMenuParts.map(part=>["MENUPAGE_START_MENU/"+part.path,
  part.parent?"MENUPAGE_START_MENU/"+part.parent:"MENUPAGE_START_MENU"]))
export function lockingOwner(id:string, editor?:EditorProperties):string|undefined {
  for(let owner:string|undefined=id;owner;owner=mainPartParents.get(owner)){
    if(editor?.[owner]?.["editor.lock"])return owner
  }
}
export function validInstanceName(name:string) {
  return !!name.trim() && Array.from(name).length<=128 && !/[\p{Cc}\p{Cs}]/u.test(name)
}
export type EditCommand = {command:"rename";element:string;value:string|null} | {command:"lock";element:string;value:boolean} | {
  command:"set";element:string;field:CaptionField;value:string;measurement?:SizeMeasurement
} | {
  command:"set";element:string;field:AppearanceField;value:Rgba8;measurement?:SizeMeasurement
} | {
  command:"set"|"move"|"reset"|"undo"|"redo"
  element?:string
  field?:string
  value?:number
  measurement?:SizeMeasurement
  position?:{x:number;y:number}
}

// Workflow headings organize documents. Only source screens and individual
// entry occurrences participate in selection and open-document history.
export interface BrowserRow {
  id: string
  label: string
  kind: "root" | "workflow" | "screen" | "entry" | "image" | "part"
  children: string[]
  screen?: MenuDocument
  entry?: MenuEntry
  part?: typeof mainMenuParts[number]
  parent?: string
}
export function rowDescriptor(row:BrowserRow) {
  if(row.part) return row.part.type
  if(row.kind==="screen") return "Screen"
  if(row.kind==="image") return "Image"
  if(row.kind==="entry") return row.entry?.action==="MENUACTION_CHANGEMENU" ? "Menu Text Button" : "Menu Entry"
  return ""
}

export function sourceProperties(row:BrowserRow) {
  if(!row.screen) return []
  const screen=row.screen, entry=row.entry,part=row.part
  const type=part?.type??(entry?entry.action==="MENUACTION_CHANGEMENU"?"Button":"Menu Entry":"Screen")
  const descriptor=entry?.action==="MENUACTION_CHANGEMENU"?"Text / Menu Text":rowDescriptor(row)
  const source=part?.source??(entry?`${screen.id} · slot ${entry.slot} · ${entry.captionKey}`:`${screen.id} · ${screen.titleKey}`)
  const role=part?.role??(entry?entry.action:"Screen document")
  return [
    {id:"core.id",label:entry||part?"Element ID":"Screen ID",value:row.id},
    {id:"core.type",label:"Technical Type",value:type==="Screen"?type:type==="Menu Entry"?"MenuEntry":type+"Element"},
    {id:"core.source",label:"Source Identity",value:source},
    {id:"core.descriptor",label:"Type",value:descriptor},
    {id:"core.role",label:"Interaction Role",value:role},
    {id:"core.screen",label:"Screen",value:screen.name},
    ...(row.parent?[{id:"core.parent",label:"Owner",value:row.parent}]:[]),
  ]
}

export function documentRows(screens: MenuDocument[], search: string, editor?:EditorProperties) {
  const root: BrowserRow = {id: "root", label: "Elements", kind: "root", children: []}
  const rows = new Map<string, BrowserRow>([[root.id, root]])
  const query = search.toLowerCase().trim()
  for (const screen of screens) {
    const [before, after] = screen.name.split(" / ")
    const entries:BrowserRow[] = screen.entries.map(entry => ({
      id: entry.id, label: entry.caption || entry.captionKey || entry.action,
      kind: "entry" as const, children: [], screen, entry,parent:screen.id,
    }))
    const parts:BrowserRow[]=screen.id==="MENUPAGE_START_MENU"?mainMenuParts.map(part=>({
      id:screen.id+"/"+part.path, parent:part.parent?screen.id+"/"+part.parent:screen.id,
      label:part.name,kind:part.type==="Image"?"image":"part",children:[],screen,part,
    })):[]
    const children=[...parts,...entries]
    for(const child of children) child.label=editor?.[child.id]?.["core.name"]??child.label
    const byId=new Map(children.map(item=>[item.id,item]))
    for(const item of children) byId.get(item.parent!)?.children.push(item.id)
    const screenLabel = editor?.[screen.id]?.["core.name"]??after??before
    const screenMatch = (screenLabel+" "+screen.name+" Screen").toLowerCase().includes(query)
    const visible=new Set<string>()
    for(const child of children) {
      if(screenMatch || (child.label+" "+rowDescriptor(child)).toLowerCase().includes(query)){
        let ancestor:BrowserRow|undefined=child
        while(ancestor && !visible.has(ancestor.id)){visible.add(ancestor.id);ancestor=byId.get(ancestor.parent!)}
      }
    }
    const matches=children.filter(item=>visible.has(item.id))
    if (query && !screenMatch && !matches.length) continue
    let parent = root
    if (after) {
      const key = "workflow/" + before
      parent = rows.get(key) || {id:key, label:before, kind:"workflow", children:[]}
      if (!rows.has(key)) { rows.set(key,parent); root.children.push(key) }
    }
    parent.children.push(screen.id)
    rows.set(screen.id, {id:screen.id, label:screenLabel, kind:"screen",
      children:matches.filter(item=>item.parent===screen.id).map(c=>c.id), screen})
    for (const child of matches) rows.set(child.id, {...child,children:child.children.filter(id=>visible.has(id))})
  }
  return rows
}
