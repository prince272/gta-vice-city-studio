import fields from "../../resources/catalogue/main-menu-fields.json"
import mainMenuParts from "../../resources/catalogue/main-menu-parts.json"
import presets from "../../resources/catalogue/element-presets.json"
import appearance from "../../resources/catalogue/main-menu-appearance.json"
import { formatStudioNumber, normalizeAuthoredNumber } from "./number-format"
import { frameFields, spriteUvNumbers, type FrameNumbers, type FramePoint } from "./menu-frame"
import { backdropMotionNumbers } from "./menu-backdrop"
import {highlightNumbers,highlightShadowNumbers,mainHighlight,mainHighlightShadow} from "./menu-highlight"
import {cursorNumbers,cursorShadowNumbers,cursorSpriteNumbers,mainCursor,mainCursorShadow,mainCursorSprite,
  type settledCursorCondition} from "./menu-cursor"
import { hudBankFontSize, hudBankOwner, hudBankOwners, hudScreen } from "./hud-bank-captions"
import type { CaptionField, CaptionValues, CaptionLines, LocalizedCaption } from "./menu-caption"
import {captionTypographyNumbers} from "./caption-typography"
import type { AppearanceField, AppearanceValues, Rgba8, SharedButtonColour, StateField } from "./menu-appearance"
import { stockImages, frontendImages, imageOwner, type ImageId, type MaskId, type ImageResourceField, type ImageResourceValues, type ImageSelection } from "./image-resources"
import {buttonNumbers,type ButtonNumberField,type ButtonResourceField,type ButtonStateNumber,type SharedButtonField} from "./menu-button"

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
export const mainMenu = "MENUPAGE_START_MENU"
export const mainOptions = "MENUPAGE_START_MENU/entry/1"
export const mainHeading = "MENUPAGE_START_MENU/heading"
export const mainBackdrop = `${mainMenu}/backdrop`
export const mainBackground = `${mainBackdrop}/image`
// Frame order matches StudioPresentation::frame.
export {frameOwners as mainFrames} from "./menu-frame"
export const surfaceOpacity = "surface.opacity"
export const textureFilter = "image.filter"
export enum TextureFilter { Nearest = 0, Linear = 1 }
export const textureAddress = "image.address"
// RenderWare address values. The frontend sets Clamp before binding a raster;
// the texture's Border declaration is the captured source rule for Reset.
export enum TextureAddress { Wrap = 1, Clamp = 3, SourceBorder = 4 }
export const imageFit = "image.fit"
export const imageAlignX = "image.alignX"
export const imageAlignY = "image.alignY"
export const imageRotation = "transform.rotation"
export const imageFlipX = "transform.flipX"
export const imageFlipY = "transform.flipY"
export const imageOverflow = "layout.overflow"
export const editorVisibility = "editor.visible"
export const runtimeVisibility = "runtime.visible"
const interactionNumbers=appearance.interaction.numbers
export const runtimeEnabled="runtime.enabled"
export const runtimeCondition="runtime.condition"
export const focusable="focus.eligible"
export const focusOrder="focus.order"
export const focusInitial="focus.initial"
export const focusDirections=appearance.interaction.directions as {
  ArrowUp:"focus.up";ArrowDown:"focus.down";ArrowLeft:"focus.left";ArrowRight:"focus.right"
}
export type FocusKey=keyof typeof focusDirections
export type FocusNeighbor=(typeof focusDirections)[FocusKey]
export type FocusReference=FocusNeighbor|typeof focusInitial
export const settledMenuCondition=appearance.interaction.condition as "menu.settled"
export type InteractionReferences=Partial<Record<FocusReference,string|null> &
  Record<typeof runtimeCondition,typeof settledMenuCondition|null>>
export function interactionReferences(original:InteractionReferences|undefined,override:InteractionReferences|undefined):InteractionReferences {
  return {...original,...override}
}
export const imageSizeLimits=appearance.imageGeometry.sizeLimits
export const sharedImageProperties=appearance.imageGeometry.sharedFields
export type SharedImageField=keyof typeof sharedImageProperties
export function sharedImageOwner(id:string,preset?:ElementPresetId){return id===mainLogo || id===mainBackground || preset==="image"}
export type ImageSurfaceField=Exclude<Extract<SharedImageField,`surface.${string}`>,"surface.opacity">
export function isImageSurfaceField(field:string):field is ImageSurfaceField {
  return field.startsWith("surface.") && field!=="surface.opacity" && isSharedImageField(field)
}
export function isSharedImageField(field:string):field is SharedImageField {return Object.hasOwn(sharedImageProperties,field)}
export const imageLimitFields=[
  {axis:"width",min:"layout.minWidth",max:"layout.maxWidth",label:"Width"},
  {axis:"height",min:"layout.minHeight",max:"layout.maxHeight",label:"Height"},
] as const
export function isImageSizeLimit(field:string):field is keyof typeof imageSizeLimits {
  return Object.hasOwn(imageSizeLimits,field)
}
export type ImageSizeBounds={min:LayoutSize;max:LayoutSize}
export function imageSizeBounds(values:FrameNumbers):ImageSizeBounds {
  function limit(field:keyof typeof imageSizeLimits){return values[field]??imageSizeLimits[field].original}
  return {min:{width:limit("layout.minWidth"),height:limit("layout.minHeight")},
    max:{width:limit("layout.maxWidth"),height:limit("layout.maxHeight")}}
}
export const aspectLock = "layout.aspectLock"
export const layoutAnchorX = "layout.anchorX"
export const layoutAnchorY = "layout.anchorY"
export enum LayoutAnchor { Start = 0, Center = 1, End = 2, Source = 3 }
export const surfaceCorner = "surface.corner"
export const surfaceRadius = "surface.radius"
export enum ImageOverflow { Visible = 0, Clip = 1 }
export const imageCropFields = {
  x:"image.cropX", y:"image.cropY", width:"image.cropWidth", height:"image.cropHeight",
} as const
export type ImageCrop = Point & LayoutSize
export enum ImageFit { Stretch = 0, Fit = 1, FillCrop = 2, Center = 3, Tile = 4 }
export enum ImageAlignment { Start = 0, Center = 1, End = 2 }
export type ImageTransform={rotation:number;flipX:boolean;flipY:boolean}
export function imageTransformFor(values:Record<string,number|undefined>):ImageTransform {
  return {rotation:values[imageRotation]??0,flipX:values[imageFlipX]===1,flipY:values[imageFlipY]===1}
}
export type SurfaceStroke={colour:Rgba8;width:number;style:number;position:number}
export type ImageSurface={fill?:Rgba8;background?:ImageSelection;radius:number;stroke?:SurfaceStroke}
export type ImageLayout={fit:ImageFit;alignX:ImageAlignment;alignY:ImageAlignment;filter:TextureFilter;
  address:TextureAddress;crop?:ImageCrop;tint?:Rgba8;transform?:ImageTransform;overflow?:ImageOverflow;surface?:ImageSurface;
  uvs?:FramePoint[];uvBias?:number;visible?:boolean}
export const stockImageLayout:ImageLayout={
  fit:ImageFit.Stretch,alignX:ImageAlignment.Center,alignY:ImageAlignment.Center,filter:TextureFilter.Linear,
  address:TextureAddress.SourceBorder,
}
export function imageCrop(owner:string, image:ImageId|undefined, values:Record<string,number>|undefined,
                          originals:Record<string,number>|undefined,baseline?:ImageResourceValues):ImageCrop|undefined {
  const {x,y,width,height}=imageCropFields
  if(!image || originals?.[width]===undefined) return
  const raster=image!==imageOwner(owner,baseline)?.image || frontendImages[image].raster && Object.hasOwn(stockImages,image) ? frontendImages[image] : undefined
  return {
    x:values?.[x]??(raster?0:originals[x]), y:values?.[y]??(raster?0:originals[y]),
    width:values?.[width]??raster?.width??originals[width], height:values?.[height]??raster?.height??originals[height],
  }
}

export function imageCropError(crop:ImageCrop,source:LayoutSize) {
  if(crop.x+crop.width>source.width) return "Crop X and Crop Width must fit within the source width."
  if(crop.y+crop.height>source.height) return "Crop Y and Crop Height must fit within the source height."
  return null
}
export function imageCropLimit(axis:keyof ImageCrop,crop:ImageCrop,source:LayoutSize) {
  if(axis==="x")return source.width-crop.width
  if(axis==="y")return source.height-crop.height
  return source[axis]-crop[axis==="width"?"x":"y"]
}

export function imageSizeFields(owner:string,preset?:ElementPresetId) {
  if(owner===mainLogo || preset==="image") return ["layout.width","layout.height"] as const
  if(owner===mainCursor) return ["sp.cursor.width","sp.cursor.height"] as const
  return undefined
}

export function lockedDimensionEdit(owner:string,field:string,value:number,values:Record<string,number>) {
  if(values[aspectLock]!==1) return undefined
  const axes=imageSizeFields(owner,authoredInstance(owner)?"image":undefined)
  if(!axes?.some(axis=>axis===field))return undefined
  const peer=axes.find(axis=>axis!==field)!
  const current=values[field], other=values[peer]
  return {field:peer,value:current>0 && other>0 && value>0?value*(other/current):0}
}
export const elementPresets = presets
export type ElementPresetId=keyof typeof elementPresets
export type InstanceId=`${typeof mainMenu}/instance/${string}`
export type AuthoredInstance={parent:string;source?:string;screen?:string;preset:ElementPresetId;name:string;
  explicitSizeLimits?:readonly (keyof typeof imageSizeLimits)[]}
export type AuthoredInstances=Record<string,AuthoredInstance>
export type AffineFrame=readonly [number,number,number,number,number,number]
export type MenuHierarchy={
  duplicable:string[]
  parent:string;order:string[];baseline:Record<string,number>;movable:string[];available:string[];parts:Record<string,string[]>
  children:Record<string,string[]>;parents:Record<string,string>;preorder:string[];creationParents:Record<string,string>
  groupWorld:Record<string,AffineFrame>;frames:Record<string,AffineFrame>
}
export function hierarchyAncestors(id:string,parents:Record<string,string>){
  const result:string[]=[]
  for(let parent=parents[id];parent;parent=parents[parent])result.push(parent)
  return result
}
export function hierarchyMoveRoots(hierarchy:MenuHierarchy,ids:string[]){
  return hierarchy.preorder.filter(id=>ids.includes(id) && !hierarchyAncestors(id,hierarchy.parents).some(parent=>ids.includes(parent)))
}
export function eligibleHierarchyParent(hierarchy:MenuHierarchy,ids:string[],parent:string,editor?:EditorProperties){
  if(!hierarchy.children[parent] || lockingOwner(parent,editor,hierarchy) || !ids.length ||
    !ids.every(id=>hierarchy.available.includes(id)) || ids.includes(mainBackdrop) && parent!==hierarchy.parent)return false
  const ancestors=hierarchyAncestors(parent,hierarchy.parents)
  return ids.every(id=>id!==parent && !ancestors.includes(id))
}
export function hierarchyPaintOrder(hierarchy:MenuHierarchy,owner?:string,index?:number){
  if(owner===undefined || index===undefined || !hierarchy.parents[owner])return hierarchy.preorder
  const parent=hierarchy.parents[owner]
  const siblings=hierarchy.children[parent].filter(key=>key!==owner)
  siblings.splice(index,0,owner)
  const order:string[]=[]
  const queue=[...(parent===hierarchy.parent?siblings:hierarchy.order)].reverse()
  while(queue.length){
    const key=queue.pop()!
    order.push(key)
    queue.push(...[...(key===parent?siblings:hierarchy.children[key]??[])].reverse())
  }
  return order
}
export function authoredInstance(id:string):id is InstanceId {
  return /^MENUPAGE_START_MENU\/instance\/[a-f0-9]{32}$/u.test(id)
}
export function eligiblePresets(parent:string,instances?:AuthoredInstances) {
  const contract=instances?.[parent]?.preset==="group"?"ContainerElement":parent
  return (Object.keys(elementPresets) as ElementPresetId[]).filter(id=>
    elementPresets[id].policy==="public" && elementPresets[id].parents.includes(contract))
}
export function isMenuTextButton(instance?:AuthoredInstance) {
  return instance?.preset==="menu-text-button"
}
export function canAssignMenuNavigation(instance?:AuthoredInstance) {
  return !!instance && elementPresets[instance.preset].capabilities.some(capability=>capability==="registered-navigation")
}
export type NumberSpec={original?:number;min:number;max:number;integer?:boolean}
type SourceMovable = {[Id in keyof typeof fields]: "layout.x" extends keyof (typeof fields)[Id] ? Id : never}[keyof typeof fields]
export type MovableElement=SourceMovable|InstanceId
const sourceNumbers:Partial<Record<string,Record<string,NumberSpec>>>=fields
const imageGeometry=appearance.imageGeometry
const {["surface.border"]:border,["surface.strokePosition"]:strokePosition,
  ["surface.borderStyle"]:borderStyle,["surface.borderWidth"]:borderWidth}=appearance.frames.numbers
const imagePartNumbers={...imageGeometry.transform,...imageGeometry.visibility}
const visibilityNumber={[runtimeVisibility]:imageGeometry.visibility[runtimeVisibility]}
const imageAppearanceNumbers={...imagePartNumbers,...imageGeometry.overflow,...imageGeometry.rectangleAppearance,...spriteUvNumbers,
  "surface.border":border,"surface.strokePosition":strokePosition,"surface.borderStyle":borderStyle,"surface.borderWidth":borderWidth}
// Menu order is the stable entry slot, independent of inventory/JSON key order.
const mainRowIds:readonly MovableElement[] = [
  "MENUPAGE_START_MENU/entry/0", mainOptions, "MENUPAGE_START_MENU/entry/2",
]
export function mainMenuInteractionOwner(id:string,preset?:ElementPresetId){
  return mainRowIds.some(row=>row===id) || authoredInstance(id) && preset!==undefined && presets[preset].type==="ButtonElement"
}
export function hasButtonArtwork(preset?:ElementPresetId) {
  const spec=preset && presets[preset]
  return !!spec && "artwork" in spec && spec.artwork
}
export function mainMenuRowPermission(id:string,values:FieldValues,originals:FieldValues){
  const value=(field:string)=>(values[id]?.[field]??originals[id]?.[field]??1)===1
  return {visible:value(runtimeVisibility),enabled:value(runtimeEnabled),focusable:value(focusable)}
}
export function previewFocusOrder(order:string[],id:string,index:number|undefined,eligible:ReadonlySet<string>) {
  if(index===undefined || !eligible.has(id))return order
  const peers=order.filter(element=>eligible.has(element))
  const target=peers[index],current=peers.indexOf(id)
  if(!target || target===id)return order
  const next=order.filter(element=>element!==id)
  next.splice(next.indexOf(target)+Number(index>current),0,id)
  return next
}
export function initialMenuFocus(eligible:readonly string[],preferred?:string|null) {
  if(preferred && eligible.includes(preferred))return preferred
  return mainRowIds.find(row=>eligible.includes(row))??eligible[0]
}
export function nextMenuFocus(eligible:readonly string[],current:string|undefined,key:FocusKey,preferred?:string|null){
  if(preferred && eligible.includes(preferred))return preferred
  const index=current===undefined?-1:eligible.indexOf(current)
  if(index<0)return eligible[0]
  if(key==="ArrowLeft" || key==="ArrowRight")return current
  return eligible[(index+eligible.length+(key==="ArrowDown"?1:-1))%eligible.length]
}
export type CaptionTypographyOwner = typeof mainHeading | MenuTextRow["id"]
export function supportsCaptionTypography(id:string,preset?:ElementPresetId):id is CaptionTypographyOwner {
  return id===mainHeading || authoredInstance(id) && preset!=="image" && preset!=="group" || mainRowIds.some(entry=>entry===id)
}
export function movable(id:string):id is MovableElement {
  return authoredInstance(id) || Object.hasOwn(sourceNumbers[id]??{}, "layout.x")
}
const presetNumbers=Object.fromEntries((Object.keys(presets) as ElementPresetId[]).map(id=>[id,
  id==="group"?{...Object.fromEntries(Object.entries(sourceNumbers[mainLogo]??{}).filter(([field])=>field==="layout.x" || field==="layout.y")), ...imageGeometry.transform,...imageGeometry.visibility}:
  id==="image"?{...sourceNumbers[mainLogo],...imageAppearanceNumbers,...imageGeometry.aspectLock,...imageGeometry.logoAnchors,...imageSizeLimits}:
  {...Object.fromEntries(Object.entries(fields["MENUPAGE_START_MENU/entry/0"])
    .filter(([field])=>Object.hasOwn(presets[id].defaults,field))),...captionTypographyNumbers,...visibilityNumber,[surfaceOpacity]:buttonNumbers[surfaceOpacity],
    ...(presets[id].type==="ButtonElement"?{...interactionNumbers,...buttonNumbers}:{})}]))
export function elementNumbers(id:MovableElement,preset?:ElementPresetId):Record<string,NumberSpec>
export function elementNumbers(id:string,preset?:ElementPresetId):Record<string,NumberSpec>|undefined
export function elementNumbers(id:string,preset:ElementPresetId="text"):Record<string,NumberSpec>|undefined {
  if (hudBankOwner(id)) return {"text.size":hudBankFontSize}
  if (authoredInstance(id)) return presetNumbers[preset]
  if (Object.hasOwn(frameFields,id)) return {...sourceNumbers[id],...frameFields[id],...imagePartNumbers}
  if (id===mainBackdrop) return {...sourceNumbers[id],...backdropMotionNumbers,...visibilityNumber}
  if (id===mainHeading) return {...sourceNumbers[id],...visibilityNumber}
  if (id===mainHighlight) return {...highlightNumbers,...visibilityNumber}
  if (id===mainHighlightShadow) return {...highlightShadowNumbers,...visibilityNumber}
  if (id===mainCursor) return {...cursorNumbers,...imageGeometry.aspectLock,...imageSizeLimits}
  if (id===mainCursorSprite) return {...cursorSpriteNumbers,...imageAppearanceNumbers}
  if (id===mainCursorShadow) return {...cursorShadowNumbers,...imagePartNumbers}
  if (id===mainBackground || id===mainLogo) return {...sourceNumbers[id],...imageAppearanceNumbers,
    ...(id===mainLogo?{...imageGeometry.aspectLock,...imageGeometry.logoAnchors,...imageSizeLimits}:{})}
  if (mainMenuInteractionOwner(id)) return {...sourceNumbers[id],...captionTypographyNumbers,...interactionNumbers,...buttonNumbers}
  return Object.hasOwn(sourceNumbers,id)?sourceNumbers[id]:undefined
}
export type MenuTextRow={id:Exclude<MovableElement,typeof mainLogo|typeof mainHeading>;caption:CaptionLines;x:number;y:number;scale:number;size:number;colour:string;face?:number|null}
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
export type LayoutBox=Point & LayoutSize
export function logoViewProjection(view:LayoutSize, horizontal:LayoutAnchor, vertical:LayoutAnchor) {
  const uniform=Math.min(view.width/640,view.height/448)
  const axis=(extent:number,reference:number,anchor:LayoutAnchor)=>anchor===LayoutAnchor.Source
    ?{scale:extent/reference,offset:0}
    :{scale:uniform,offset:(extent-reference*uniform)*anchor/2}
  return {x:axis(view.width,640,horizontal),y:axis(view.height,448,vertical)}
}
export interface SizeMeasurement {
  face?:import("./font-resources").FontFaceId
  width:number
  height:number
  originalWidth:number
  originalHeight:number
  scale?:number
  size?:number
}
export interface MenuGeometry extends Point {
  placement: PlacementMode
  choices: PlacementMode[]
}
export type FieldValues = Record<string,Record<string,number>>

export const firstRowOrigin = ["menu.startX", "menu.startY"] as const
export const menuRowSpacing = "menu.lineHeight"
export const menuTextMargin = "menu.xMargin"
export const menuBorderPolicy = "menu.borderPolicy"
export const defaultMenuTextMargin = fields[mainMenu][menuTextMargin].original
const maxMenuRowY = fields[mainMenu][firstRowOrigin[1]].max

export function mainMenuLayout(overrides:FieldValues, originals:FieldValues) {
  const fields = {...originals[mainMenu], ...overrides[mainMenu]}
  return {
    x:fields[firstRowOrigin[0]], y:fields[firstRowOrigin[1]],
    spacing:fields[menuRowSpacing], margin:fields[menuTextMargin] || defaultMenuTextMargin,
    clearBorders:fields[menuBorderPolicy] === 1,
  }
}

export function sourceLayoutPoint(element:string,point:Point,hierarchy?:MenuHierarchy):Point{
  const frame=hierarchy?.frames[element]
  return frame?new DOMMatrix([...frame]).inverse().transformPoint(point):point
}
function localLayoutPoint(element:string,point:Point,hierarchy?:MenuHierarchy):Point{
  const frame=hierarchy?.frames[element]
  return frame?new DOMMatrix([...frame]).transformPoint(point):point
}

export function mainMenuLayoutError(overrides:FieldValues, originals:FieldValues,hierarchy?:MenuHierarchy) {
  const outside = mainRowIds.some(id=>{
    const point=mainMenuGeometry(id,overrides,originals,hierarchy)
    return point.placement!==PlacementMode.Explicit && sourceLayoutPoint(id,point,hierarchy).y>maxMenuRowY
  })
  return outside ? "Keep automatic row Y within 65535 design pixels." : null
}

// Calculated axes are captured from the same pre-edit revision for every
// owner. In particular, a preceding source row can also be in the selection.
export function selectionLayoutEdit(owners:readonly string[],field:string,value:number|undefined,
                                    overrides:FieldValues,originals:FieldValues,hierarchy?:MenuHierarchy){
  const fields={...overrides}
  for(const owner of owners){
    if(!originals[owner])return {fields,error:"Select elements with editable properties."}
    if(!movable(owner) && (!(field in imageSizeLimits || field in imageGeometry.transform || field===imageOverflow || field===runtimeVisibility ||
        field===imageFit || field===imageAlignX || field===imageAlignY || field===textureFilter || field===textureAddress ||
        Object.hasOwn(spriteUvNumbers,field) || Object.values<string>(imageCropFields).includes(field)) ||
        !Object.hasOwn(elementNumbers(owner)??{},field)))return {fields,error:"This property is unavailable for part of the selection."}
    const next={...overrides[owner]}
    fields[owner]=next
    if(value===undefined){delete next[field];continue}
    if(field==="layout.placement"){
      if(!movable(owner))return {fields,error:"Select elements with editable positions."}
      const current=mainMenuGeometry(owner,overrides,originals,hierarchy)
      for(const axis of ["x","y"] as const){
        const key="layout."+axis
        const writable=(mode:PlacementMode)=>mode===PlacementMode.Explicit || axis==="x" && mode===PlacementMode.AutomaticY
        if(writable(current.placement) || !writable(value) || Object.hasOwn(next,key))continue
        const spec=elementNumbers(owner)[key],coordinate=current[axis]
        if(coordinate<spec.min || coordinate>spec.max)return {fields,error:
          `Calculated ${axis.toUpperCase()} is ${formatStudioNumber(coordinate)} px. Adjust the preceding row before changing Placement.`}
        next[key]=normalizeAuthoredNumber(coordinate)
      }
    }
    next[field]=value
  }
  return {fields,error:mainMenuLayoutError(fields,originals,hierarchy)}
}

export function mainMenuGeometry(element:MovableElement, overrides:FieldValues, originals:FieldValues,hierarchy?:MenuHierarchy):MenuGeometry {
  const source = originals[element]
  const values = overrides[element] ?? {}
  const {Automatic, Explicit, AutomaticY} = PlacementMode
  const placement = values["layout.placement"] ?? source["layout.placement"]
  const x = values["layout.x"] ?? source["layout.x"]
  const y = values["layout.y"] ?? source["layout.y"]
  if(element===mainHeading){
    const point=placement===Explicit?{x,y}:localLayoutPoint(element,{x:source["layout.x"],y:source["layout.y"]},hierarchy)
    return {placement,choices:[Automatic,Explicit],x:point.x,y:point.y}
  }
  const slot = mainRowIds.indexOf(element)
  const choices = slot < 0 ? [Explicit] : slot === 0 ? [Automatic, Explicit] : [Automatic, Explicit, AutomaticY]
  if (placement === Explicit || slot < 0) return {placement, choices, x, y}
  const layout = mainMenuLayout(overrides, originals)
  const prior=mainRowIds[slot-1]
  const previous=slot>0?sourceLayoutPoint(prior,mainMenuGeometry(prior,overrides,originals,hierarchy),hierarchy):undefined
  const point=localLayoutPoint(element,{x:previous?.x??layout.x,y:previous?previous.y+layout.spacing:layout.y},hierarchy)
  return {placement,choices,x:placement===AutomaticY?x:point.x,y:point.y}
}

export function mainMenuSize(element:MovableElement, overrides:FieldValues, originals:FieldValues,
                            measurement:LayoutSize) {
  const values = overrides[element] ?? {}
  const source = originals[element]
  const sizing:SizingMode = values["layout.sizing"] ?? source["layout.sizing"]
  if (sizing === SizingMode.Content) {
    if (element !== mainLogo && !Object.hasOwn(source,imageFit)) return {sizing, ...paddedSize(measurement, mainMenuPadding(element, overrides, originals))}
    return {sizing, width:measurement.width, height:measurement.height}
  }
  return {sizing, width:values["layout.width"] ?? source["layout.width"],
    height:values["layout.height"] ?? source["layout.height"]}
}

export function mainMenuPadding(element:MenuTextRow["id"]|typeof mainHeading, overrides:FieldValues, originals:FieldValues):BoxEdges {
  const fields = {...originals[element], ...overrides[element]}
  return {left:fields[paddingFields.left], top:fields[paddingFields.top],
    right:fields[paddingFields.right], bottom:fields[paddingFields.bottom]}
}

export function paddedSize(intrinsic:LayoutSize, padding:BoxEdges):LayoutSize {
  return {width:intrinsic.width + padding.left + padding.right, height:intrinsic.height + padding.top + padding.bottom}
}

/** Resolve the content rectangle and its text anchor in the parent's coordinates. */
export function rowContentBox(position:Point, outer:LayoutSize, padding:BoxEdges, alignment=0.5) {
  const left = position.x - outer.width * alignment + Math.min(outer.width, padding.left)
  const top = position.y + Math.min(outer.height, padding.top)
  const width = Math.max(0, outer.width - padding.left - padding.right)
  const height = Math.max(0, outer.height - padding.top - padding.bottom)
  return {left, top, width, height, anchorX:left + width * alignment}
}

export function mainMenuHitSettings(element:MovableElement, overrides:FieldValues, originals:FieldValues):RowHitSettings {
  const fields = {...originals[element], ...overrides[element]}
  const {left, top, right, bottom} = hitInsetFields
  return {mode:fields["input.hitBounds"]??HitArea.ElementBounds, insets:{
    left:fields[left]??0, top:fields[top]??0, right:fields[right]??0, bottom:fields[bottom]??0,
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
                                  lineHeight:number,alignment=0.5):HitRegion|null {
  const {mode, insets} = settings
  if (mode === HitArea.Source)
    return {mode, left:-Infinity, top:position.y, right:Infinity, bottom:position.y + lineHeight}
  if (!size || hitAreaError(mode, size, insets)) return null
  const left = position.x - size.width * alignment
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
    const spec=elementNumbers(id)[key==="x"?"layout.x":"layout.y"]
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
  selectionBatch?:{primary:string;ids:string[]}
  previewSize: keyof typeof import("../../resources/catalogue/preview-sizes.json")
}
export interface CanvasView {zoom:number|null;panX:number;panY:number;smartGuides?:boolean}
export const fitView:CanvasView={zoom:null,panX:0,panY:0}
export const zoomPresets=[0.125,0.25,0.5,0.75,1,1.5,2,3,4,8]
export const changeMenuAction="MENUACTION_CHANGEMENU"
export type NavigationBinding={
  "behavior.action":typeof changeMenuAction;
  "behavior.trigger":"activate";
  "behavior.target":string;
}
export type NavigationBindings=Record<string,NavigationBinding>
export function supportedMenuTargets(screens:MenuDocument[],owner:MenuDocument) {
  const ids=new Set(owner.entries.filter(entry=>entry.action===changeMenuAction).map(entry=>entry.target))
  return screens.filter(screen=>ids.has(screen.id))
}

export function resolveDesignNavigationTarget(screens:MenuDocument[],row:BrowserRow,binding?:NavigationBinding) {
  const action=row.entry?.action??binding?.["behavior.action"]
  if(action==="MENUACTION_GOBACK") return {status:"unavailable" as const,reason:"Back depends on the active game screen."}
  if(action!==changeMenuAction) return {status:"none" as const}
  const target=row.entry?.target??(binding?.["behavior.trigger"]==="activate"?binding["behavior.target"]:undefined)
  if(!row.entry && (!row.screen || !supportedMenuTargets(screens,row.screen).some(screen=>screen.id===target))){
    return {status:"unavailable" as const,reason:"The assigned screen is unavailable in this installation."}
  }
  const screen=screens.find(screen=>screen.id===target)
  return screen?{status:"ready" as const,screen}:
    {status:"unavailable" as const,reason:"The assigned screen is unavailable in this installation."}
}

export interface AuthoredRevision {
  cursorCondition?: typeof settledCursorCondition | null
  interactionOverrides:Record<string,InteractionReferences>
  interactionOriginals:Record<string,InteractionReferences>
  focusOrder:string[]
  focusOrderOverrides:string[]
  revision:number
  runtimeRevision:number
  language:string
  editor:EditorProperties
  hierarchy:MenuHierarchy
  instances:AuthoredInstances
  canUndo:boolean
  canRedo:boolean
  overrides:FieldValues
  originals:FieldValues
  captionOverrides:Record<string,CaptionValues>
  captionOriginals:Record<string,CaptionValues>
  localizedCaptions:Record<string,LocalizedCaption>
  appearanceOverrides:Record<string,AppearanceValues>
  appearanceOriginals:Record<string,AppearanceValues>
  imageAssets:Partial<Record<ImageId,import("./image-resources").ImportedImage>>
  imageUses:Record<string,import("./image-resources").ImageUse[]>
  imageIssues?:Record<string,string>
  imageOverrides:Record<string,ImageResourceValues>
  imageOriginals:Record<string,ImageResourceValues>
  fontOverrides:Record<string,import("./font-resources").FontFaceId>
  fontOriginals:Record<string,import("./font-resources").FontFaceId>
  sharedDesigns:Record<string,SharedDesign>
  sharedLinks:Record<string,string>
  sharedInherited:Record<string,SharedValues>
  sharedBaseline:Record<string,string[]>
  stateFontOverrides:Record<string,Record<string,import("./font-resources").FontFaceId>>
  stateFontOriginals:AuthoredRevision["stateFontOverrides"]
  bindings:NavigationBindings
  bindingOriginals:NavigationBindings
  history:{element:string;owners?:string[];command:string;fields:string[];revision:number|null;time:string|null;applied:boolean;resetTarget?:string|null}[]
}
export type SharedCaptionField="text.scaleX"|"text.scaleY"|"text.size"|"text.face"|StateField<"text.size">|StateField<"text.face">|SharedButtonField
export type SharedCaptionFields=Partial<Record<"text.scaleX"|"text.scaleY"|"text.size"|StateField<"text.size">|ButtonNumberField|ButtonStateNumber,number> &
  Record<"text.face"|StateField<"text.face">,import("./font-resources").FontFaceId> & Record<SharedButtonColour,Rgba8> &
  Record<ButtonResourceField,ImageId|null>>
export interface SharedCaptionDesign {
  kind:"caption"|"button-caption"
  name:string
  fields:SharedCaptionFields
  baseline:SharedCaptionFields
}
type ImageColourField="image.tint"|"surface.color"|"surface.borderColor"
type SharedImageValues=Partial<Record<Exclude<SharedImageField,ImageColourField|"surface.backImage"|"image.source"|"image.mask">,number> &
  Record<ImageColourField,Rgba8> & Record<"image.source"|"surface.backImage",ImageId|null> & Record<"image.mask",MaskId|null>>
export type SharedValues=SharedCaptionFields & SharedImageValues
export type SharedDesign=SharedCaptionDesign | {kind:"image";name:string;fields:SharedImageValues;baseline:SharedImageValues}
export type EditorProperties=Record<string,{"core.name"?:string;"editor.lock"?:true;"editor.visible"?:0;"layout.aspectLock"?:1}>
const mainPartParents=new Map(mainMenuParts.map(part=>["MENUPAGE_START_MENU/"+part.path,
  part.parent?"MENUPAGE_START_MENU/"+part.parent:"MENUPAGE_START_MENU"]))
export function lockingOwner(id:string, editor?:EditorProperties,hierarchy?:MenuHierarchy):string|undefined {
  for(let owner:string|undefined=id;owner;owner=hierarchy?.parents[owner]??(authoredInstance(owner)?mainMenu:mainPartParents.get(owner))){
    if(editor?.[owner]?.["editor.lock"])return owner
  }
}
export function validInstanceName(name:string) {
  return !!name.trim() && Array.from(name).length<=128 && !/[\p{Cc}\p{Cs}]/u.test(name)
}
export type SelectionTransform = LayoutBox | (Point & {rotation:number}) | {rotation:number}
export type TransformCommand = {command:"rotate-selection"|"resize-selection";elements:string[];expectedRevision:number;transforms:Record<string,SelectionTransform>}
export type EditCommand = TransformCommand | {command:"image-import"} | {command:"image-delete"|"image-replace"|"image-restore";asset:string} | {command:"language";value:string|null} |
  {command:"resize";element:MovableElement;box:LayoutBox} |
  {command:"shared-create";element:string;value:string} |
  {command:"shared-apply";element:string;design:string;measurements?:Record<string,SizeMeasurement>} |
  {command:"shared-detach";element:string} |
  {command:"shared-rename";design:string;value:string} |
  {command:"shared-duplicate";design:string;value:string} |
  {command:"shared-delete";design:string} |
  {command:"shared-set";design:string;field:SharedCaptionField|SharedImageField;value:number|Rgba8|ImageId|MaskId|null|import("./font-resources").FontFaceId;measurements?:Record<string,SizeMeasurement>} |
  {command:"shared-reset";design:string;field:SharedCaptionField|SharedImageField;measurements?:Record<string,SizeMeasurement>} |
  {command:"set";element:string;field:typeof runtimeCondition;value:typeof settledMenuCondition|null;measurement?:SizeMeasurement} |
  {command:"set";element:string;field:FocusReference;value:string|null;measurement?:SizeMeasurement} |
  {command:"behavior";element:string;target:string|null} |
  {command:"behavior";elements:string[];expectedRevision:number;target:string|null} |
  {command:"insert";parent:string;preset:ElementPresetId;language:string;sharedDesign?:string} |
  {command:"duplicate";element:string} |
  {command:"hierarchy";elements:string[];parent:string;index:number;expectedRevision:number} |
  {command:"lock";elements:string[];value:boolean;expectedRevision:number} |
  {command:"rename";element:string;value:string|null} | {command:"lock";element:string;value:boolean} | {
  command:"set";element:string;field:"text.face"|StateField<"text.face">;value:import("./font-resources").FontFaceId;measurement?:SizeMeasurement
} | {
  command:"set";element:string;field:CaptionField;value:string;language?:string;measurement?:SizeMeasurement
} | {
  command:"set";element:string;field:AppearanceField;value:Rgba8;measurement?:SizeMeasurement
} | {
  command:"set";element:string;field:ImageResourceField;value:ImageId|MaskId|null;measurement?:SizeMeasurement
} | {
  command:"set"|"move"|"reset"|"undo"|"redo"
  element?:string
  field?:string
  value?:number|Rgba8|ImageId|null
  language?:string
  resetTarget?:"baseline"|"shared"
  measurement?:SizeMeasurement
  position?:Point
  moves?:Record<string,{position:Point;measurement?:SizeMeasurement}>
  measurements?:Record<string,SizeMeasurement>
  elements?:string[]
  expectedRevision?:number
}

// Workflow headings organize documents. Only source screens and individual
// entry occurrences participate in selection and open-document history.
export interface BrowserRow {
  id: string
  label: string
  kind: "root" | "workflow" | "screen" | "entry" | "image" | "part" | "instance"
  children: string[]
  screen?: MenuDocument
  entry?: MenuEntry
  part?: typeof mainMenuParts[number]
  hudCaption?: NonNullable<ReturnType<typeof hudBankOwner>>
  instance?: AuthoredInstance
  parent?: string
}
export function rowDescriptor(row:BrowserRow) {
  if(row.hudCaption) return "Text"
  if(row.instance) return isMenuTextButton(row.instance)?presets["menu-text-button"].visualDescriptor:presets[row.instance.preset].label
  if(row.part) return row.part.type
  if(row.kind==="screen") return "Screen"
  if(row.kind==="image") return "Image"
  if(row.kind==="entry") return row.entry?.action==="MENUACTION_CHANGEMENU" ? "Menu Text Button" : "Menu Entry"
  return ""
}

export function sourceProperties(row:BrowserRow) {
  if(!row.screen) return []
  const screen=row.screen, entry=row.entry,part=row.part,instance=row.instance
  const type=part?.type??(row.hudCaption?"Text":entry?entry.action==="MENUACTION_CHANGEMENU"?"Button":"Menu Entry":"Screen")
  const menuButton=isMenuTextButton(instance)
  const descriptor=menuButton || entry?.action===changeMenuAction?"Text / Menu Text":rowDescriptor(row)
  const source=instance?"Created in Studio":row.hudCaption?.source??part?.source??
    (entry?`${screen.id} · slot ${entry.slot} · ${entry.captionKey}`:screen.titleKey?`${screen.id} · ${screen.titleKey}`:screen.id)
  const role=instance?(presets[instance.preset].type==="ButtonElement"?"Activation":"Display"):
    part?.role??(row.hudCaption?"Display":entry?entry.action:"Screen document")
  return [
    {id:"core.id",label:row.kind==="screen"?"Screen ID":"Element ID",value:row.id},
    {id:"core.type",label:"Technical Type",value:instance?presets[instance.preset].type:
      type==="Screen"?type:type==="Menu Entry"?"MenuEntry":type+"Element"},
    {id:"core.source",label:"Source Identity",value:source},
    {id:"core.descriptor",label:"Type",value:descriptor},
    ...(instance?[{id:"core.preset",label:"Preset",value:presets[instance.preset].label}]:[]),
    {id:"core.role",label:"Interaction Role",value:role},
    {id:"core.screen",label:"Screen",value:screen.name},
    ...(row.parent?[{id:"core.parent",label:row.part?.parent?"Owner":"Parent",value:row.parent}]:[]),
  ]
}

export function documentRows(screens: MenuDocument[], search: string, editor?:EditorProperties, instances?:AuthoredInstances, hierarchy?:MenuHierarchy) {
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
    const authored:BrowserRow[]=Object.entries(instances??{}).filter(([,item])=>(item.screen??item.parent)===screen.id).map(([id,instance])=>({
      id, label:instance.name, kind:"instance", children:[], parent:instance.parent, screen, instance,
    }))
    const hud:BrowserRow[]=screen.id===hudScreen?hudBankOwners.map(([id,hudCaption])=>({
      id,label:hudCaption.name,kind:"part",children:[],parent:screen.id,screen,hudCaption,
    })):[]
    const children=[...parts,...entries,...authored,...hud]
    for(const child of children){
      child.label=editor?.[child.id]?.["core.name"]??child.label
      child.parent=hierarchy?.parents[child.id]??child.parent
    }
    const byId=new Map(children.map(item=>[item.id,item]))
    for(const item of children) byId.get(item.parent!)?.children.push(item.id)
    if(hierarchy?.parent===screen.id)for(const [parent,ids] of Object.entries({...hierarchy.children,...hierarchy.parts})){
      const row=byId.get(parent)
      if(row)row.children=ids
    }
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
    const direct=hierarchy?.parent===screen.id?hierarchy.order.filter(id=>visible.has(id)):
      matches.filter(item=>item.parent===screen.id).map(c=>c.id)
    if (query && !screenMatch && !matches.length) continue
    let parent = root
    if (after) {
      const key = "workflow/" + before
      parent = rows.get(key) || {id:key, label:before, kind:"workflow", children:[]}
      if (!rows.has(key)) { rows.set(key,parent); root.children.push(key) }
    }
    parent.children.push(screen.id)
    rows.set(screen.id, {id:screen.id, label:screenLabel, kind:"screen",
      children:direct, screen})
    for (const child of matches) rows.set(child.id, {...child,children:child.children.filter(id=>visible.has(id))})
  }
  return rows
}
