import {isLayoutConstraint,layoutConstraintX,layoutConstraintY} from "./layout-constraints"
export {isLayoutConstraint,layoutConstraintX,layoutConstraintY,LayoutConstraint} from "./layout-constraints"
import {authoredInstance,documentScreens,type InstanceId} from "./document-identity"
export {authoredInstance,type InstanceId} from "./document-identity"
import compiledMenus from "../../resources/catalogue/wasm-menus.json" with {type:"json"}
import visualCommands from "../../resources/catalogue/menu-commands.json" with {type:"json"}
import {compiledMenuTargets} from "./navigation-graph"
import {checkedPlacementMode,isPlacementMode,PlacementMode} from "./menu-placement.ts"
import {displaySetting,settingSliders} from "./display-settings.ts"
import {graphicsSetting} from "./graphics-settings.ts"
import {ordinaryScreenSpecs} from "./standard-screen-layout.ts"
import {legacyFlag,legacyScreens} from "./legacy-menu.ts"
import {audioSetting,radioLayout,radioOwner,radioPolygons,radioStations,selectedStationArt,stationTints,type RadioField,type RadioColour} from "./audio-settings.ts"
export {PlacementMode}
import sourceEntryNames from "../../resources/catalogue/menu-entry-names.json" with {type:"json"}
import {briefsLayout,statisticsLayout,fileProgressParts,helperFields,helperMessageParents,isStandardRow,standardMenuTextRole,type HelperInset} from "./standard-menu-preview"
import {slotLayout,slotPanel} from "./file-slots"
import {barLayout} from "./segmented-slider"
import {settingCaptionParents,togglePresentation,toggleSpec,toggleRow,valueLayoutSpecs,type ToggleImage,type ValueLayoutField} from "./setting-value-captions"
import {mouseSetting} from "./mouse-settings"
import {controllerSetting} from "./controller-settings.ts"
import {highlightOwners,highlightParents,highlightShadows,ordinaryHighlightParts} from "./standard-menu-parts.ts"
import type {RectangleRadius} from "./rectangle-radius"
import type {FrameColourField,PolygonField} from "./menu-frame"
import fields from "../../resources/catalogue/main-menu-fields.json"
import {outroParts,outroScreen} from "./outro-stage"
import mainMenuParts from "../../resources/catalogue/main-menu-parts.json"
import {skinLayout,skinStyles,type SkinCameraField,type SkinListField,type SkinColour,type SkinResource,type SkinReferences} from "./skin-setup"
import {keyboardLayout,keyboardStyle,keyboardTable,type KeyboardField,type KeyboardColour} from "./keyboard-controls"
import {mapStyles,mapParents,mapFields,mapTiles,mapLegendHeading,type MapHeadingField,type MapField,type MapColour} from "./game-map"
import presets from "../../resources/catalogue/element-presets.json"
import appearance from "../../resources/catalogue/main-menu-appearance.json"
import { formatStudioNumber, normalizeAuthoredNumber } from "./number-format"
import type {FontFaceId} from "./font-resources"
import { frameFields, frameGeometryError, framePoints, frameVertexFields, spriteUvNumbers, type FrameNumbers, type FramePoint } from "./menu-frame"
import { backdropMotionNumbers } from "./menu-backdrop"
import {highlightNumbers,highlightShadowNumbers} from "./menu-highlight"
import {cursorNumbers,cursorShadowNumbers,cursorSpriteNumbers,cursorTint,cursorShadowTint,cursorShadowX,cursorShadowY,mainCursor,mainCursorShadow,mainCursorSprite,
  type settledCursorCondition} from "./menu-cursor"
import { hudBankFontSize, hudBankOwner, hudBankOwners, hudScreen } from "./hud-bank-captions"
import type { CaptionField, CaptionWordingField, CaptionMode, CaptionValues, CaptionLines, LocalizedCaption, CaptionTreatment, CaptionFallback } from "./menu-caption"
import type {CaptionEffectNumber} from "./caption-effects"
import {captionTypographyNumbers,type SharedCaptionLayoutField} from "./caption-typography"
import type { AppearanceField, AppearanceSample, AppearanceValues, Rgba8, SharedButtonColour, StateField } from "./menu-appearance"
import { stockImages, frontendImages, imageMaskError, imageOwner, type ImageId, type MaskId, type ImageResourceField, type ImageResourceValues, type ImageSelection } from "./image-resources"
import {buttonNumbers,buttonImageLayoutFields,buttonSampler,buttonReferences,type ButtonSamplerField,type ButtonNumberField,type ButtonResourceField,type ButtonStateNumber,type SharedButtonField} from "./menu-button"

export interface MenuEntry {
  sourceLine?:number
  saveSlotValue?:number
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
  sourceLine?:number
  previous?:string|number
  id: string
  name: string
  screenNumber: number
  titleKey: string
  titleCaption: string | null
  navigationTargets?:string[]
  entries: MenuEntry[]
}

const entryNames:Readonly<Record<string,string>>=sourceEntryNames
function sourceEntryName(entry:MenuEntry) {
  // The compiled save-slot enum reserves two values before the eight physical slots.
  const slot=entry.saveSlotValue
  if(slot!==undefined && slot>=2 && slot<=9)return `Save Slot ${slot-1}`
  if(entry.id==="MENUPAGE_SAVE_CUSTOM_WARNING/entry/0")return "Save Message"
  return entryNames[entry.captionKey]??`Menu Entry ${entry.slot+1}`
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
export type TransformField=typeof imageRotation|typeof imageFlipX|typeof imageFlipY
export function isTransformField(field:string):field is TransformField {
  return field===imageRotation || field===imageFlipX || field===imageFlipY
}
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
export const containerLayout=appearance.containerLayout
export type ContainerField=keyof typeof containerLayout.container|keyof typeof containerLayout.axis|
  "layout.paddingLeft"|"layout.paddingTop"|"layout.paddingRight"|"layout.paddingBottom"|typeof imageOverflow|typeof layoutConstraintX|typeof layoutConstraintY
export function isSharedContainerField(field:string):field is ContainerField{
  return field===imageOverflow || isLayoutConstraint(field) || Object.hasOwn(containerLayout.container,field) || Object.hasOwn(containerLayout.axis,field) || Object.values<string>(paddingFields).includes(field)
}
export const imageSizeLimits=appearance.imageGeometry.sizeLimits
export const sharedImageProperties=appearance.imageGeometry.sharedFields
export type SharedImageField=keyof typeof sharedImageProperties
export function surfaceBackingError(image:ImageId|null,fields:{"image.fit"?:number;"image.address"?:number}) {
  if(!image)return "Assign a Background Image to use Image fill."
  if(!frontendImages[image]?.repeatable && (fields[imageFit]===ImageFit.Tile || fields[textureAddress]===TextureAddress.Wrap))
    return "Choose a repeatable Background Image for the current sampling options."
  return null
}
export function sharedImageOwner(id:string,preset?:ElementPresetId){return !!imageOwner(id) || preset==="image"}
export function sharedImageTarget(owner:string,field:string) {
  if(field.startsWith("state.") && owner!==mainLogo && !authoredInstance(owner))return undefined
  if(["layout.x","layout.y","layout.sizing","layout.width","layout.height"].includes(field) && owner!==mainLogo && owner!==mainBackground && !authoredInstance(owner))return undefined
  if(field===cursorShadowX || field===cursorShadowY)return owner===mainCursorShadow?field:undefined
  if(owner===mainCursorShadow && field!=="image.tint" && field!==surfaceOpacity &&
      !Object.hasOwn(appearance.imageGeometry.transform,field))return undefined
  if(field==="image.source")return imageOwner(owner)?.field??field
  if(field==="image.tint"){
    if(owner===mainCursorSprite)return cursorTint
    if(owner===mainCursorShadow)return cursorShadowTint
  }
  return field
}
export type ImageSurfaceField=Exclude<Extract<SharedImageField,`surface.${string}`>,"surface.opacity">
export function isImageSurfaceField(field:string):field is ImageSurfaceField {
  return field.startsWith("surface.") && field!=="surface.opacity" && isSharedImageField(field)
}
export function isSharedContainerSurfaceField(field:string) {
  return isSharedContainerField(field) || field===imageFit || field===surfaceOpacity || isImageSurfaceField(field) || isImageSizeLimit(field)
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
export type ImageSurface={fill?:Rgba8;background?:ImageSelection;radius:RectangleRadius;stroke?:SurfaceStroke}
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

export function buttonStateImages(values:ImageResourceValues,original?:ImageResourceValues){
  return [...new Set(buttonReferences(values,original).map(ref=>ref.image))].filter((id):id is ImageId=>!!id)
}

export function buttonCrop(image:ImageId,values:FrameNumbers):ImageCrop {
  const resource=frontendImages[image]
  return {x:values[imageCropFields.x]??0,y:values[imageCropFields.y]??0,
    width:values[imageCropFields.width]??resource.width,height:values[imageCropFields.height]??resource.height}
}
export function buttonCropLimits(images:ImageId[],values:FrameNumbers):ImageCrop{
  const sources=images.map(image=>({crop:buttonCrop(image,values),source:frontendImages[image]}))
  const limit=(axis:keyof ImageCrop)=>Math.min(...sources.map(({crop,source})=>imageCropLimit(axis,crop,source)))
  return {x:limit("x"),y:limit("y"),width:limit("width"),height:limit("height")}
}
export function buttonLayoutError(values:FrameNumbers,references:ReturnType<typeof buttonReferences>,allowEmpty=false){
  const sampler=buttonSampler(references)
  if(values[textureAddress]===TextureAddress.Wrap){
    if(!sampler && !allowEmpty)return "Choose Clamp before clearing the last Button Image used by Wrap."
    if(sampler?.wrapError)return sampler.wrapError
  }
  if(values[imageFit]===ImageFit.Tile){
    if(!sampler && !allowEmpty)return "Choose another Image Fit before clearing the last Button Image used by Tile."
    if(sampler?.tileError)return sampler.tileError
  }
  for(const {image,mask,explicitMask} of references){
    if(!image){
      if(!allowEmpty && mask && explicitMask)return "Clear the mask before removing its Button Image."
      continue
    }
    const maskError=imageMaskError(image,mask)
    if(maskError)return maskError
    const error=imageCropError(buttonCrop(image,values),frontendImages[image])
    if(error)return frontendImages[image].label+" · "+error
  }
  return null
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

export function sizeAxes(owner:string) {
  return owner===mainCursor?["sp.cursor.width","sp.cursor.height"] as const:["layout.width","layout.height"] as const
}

export function lockedDimensionEdit(owner:string,field:string,value:number,values:Record<string,number>) {
  if(values[aspectLock]!==1) return undefined
  const axes=sizeAxes(owner)
  if(!axes.some(axis=>axis===field))return undefined
  const peer=axes.find(axis=>axis!==field)!
  const current=values[field], other=values[peer]
  return {field:peer,value:current>0 && other>0 && value>0?value*(other/current):0}
}
export const elementPresets = presets
export type ElementPresetId=keyof typeof elementPresets
export type ButtonPresetId="button"|"image-button"|"menu-text-button"
export type AuthoredInstance={parent:string;source?:string;screen?:string;preset:ElementPresetId;name:string;
  explicitSizeLimits?:readonly (keyof typeof imageSizeLimits)[]}
export type AuthoredInstances=Record<string,AuthoredInstance>
export type AffineFrame=readonly [number,number,number,number,number,number]
export type MenuHierarchy={
  screens?:Record<string,MenuHierarchy>
  removed?:string[];deletable?:string[]
  duplicable:string[]
  parent:string;order:string[];baseline:Record<string,number>;movable:string[];available:string[];parts:Record<string,string[]>
  children:Record<string,string[]>;parents:Record<string,string>;preorder:string[];creationParents:Record<string,string>
  containerWorld:Record<string,AffineFrame>;frames:Record<string,AffineFrame>
}
export function screenHierarchy(hierarchy:MenuHierarchy|undefined,screen:string){
  return hierarchy?.parent===screen?hierarchy:hierarchy?.screens?.[screen]
}
export function emptyScreenHierarchy(screen:string):MenuHierarchy{
  return {parent:screen,order:[],baseline:{},duplicable:[],movable:[],available:[],parts:{},
    children:{[screen]:[]},parents:{},preorder:[],creationParents:{},containerWorld:{[screen]:[1,0,0,1,0,0]},frames:{}}
}
export function hierarchyAncestors(id:string,parents:Record<string,string>){
  const result:string[]=[]
  for(let parent=parents[id];parent;parent=parents[parent])result.push(parent)
  return result
}
export function hierarchyParentPaths(hierarchy:MenuHierarchy,owners:ReadonlyMap<string,BrowserRow>){
  const targets=Object.keys(hierarchy.children)
  const names=new Map(targets.map(id=>[id,owners.get(id)?.label??id]))
  for(const children of Object.values(hierarchy.children)){
    const siblings=new Map<string,string[]>()
    for(const id of children){
      const name=names.get(id)
      if(name===undefined)continue
      const peers=siblings.get(name)
      if(peers)peers.push(id)
      else siblings.set(name,[id])
    }
    for(const [name,peers] of siblings){
      if(peers.length<2)continue
      const tokens=peers.map(id=>id.split("/").at(-1)!)
      const prefixes=tokens.map(token=>token.slice(0,8))
      for(const [index,id] of peers.entries()){
        const prefix=prefixes[index]
        const suffix=prefixes.indexOf(prefix)===prefixes.lastIndexOf(prefix)?prefix:tokens[index]
        names.set(id,name+" · "+suffix)
      }
    }
  }
  const paths=new Map<string,string>()
  const byPath=new Map<string,string[]>()
  for(const id of targets){
    const trail=[...hierarchyAncestors(id,hierarchy.parents).reverse(),id]
    const path=trail.map(owner=>names.get(owner)??owner).join(" / ")
    paths.set(id,path)
    const peers=byPath.get(path)
    if(peers)peers.push(id)
    else byPath.set(path,[id])
  }
  // A name may itself contain the displayed path separator or an ID suffix.
  const used=new Set(byPath.keys())
  for(const [path,peers] of byPath){
    if(peers.length<2)continue
    for(const id of peers){
      let label=path+" · "+id
      while(used.has(label))label+=" · "+id
      paths.set(id,label)
      used.add(label)
    }
  }
  return paths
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
export function canResetHierarchyParents(hierarchy:MenuHierarchy,ids:string[],editor?:EditorProperties){
  const changed=ids.filter(id=>hierarchy.parents[id]!==hierarchy.creationParents[id])
  if(!changed.length || ids.some(id=>!hierarchy.available.includes(id)))return false
  const parents={...hierarchy.parents}
  for(const id of changed){
    const target=hierarchy.creationParents[id]
    if(!hierarchy.children[target] || lockingOwner(target,editor,hierarchy))return false
    parents[id]=target
  }
  const checked=new Set([hierarchy.parent])
  for(const id of changed){
    const trail=new Set<string>()
    let node=id
    while(!checked.has(node)){
      if(trail.has(node))return false
      trail.add(node)
      node=parents[node]
    }
    for(const visited of trail)checked.add(visited)
  }
  return true
}
function siblingGroups(hierarchy:MenuHierarchy,owners:string[]){
  const groups=new Map<string,string[]>()
  for(const id of owners){
    const parent=hierarchy.parents[id]
    if(!parent)continue
    const group=groups.get(parent)
    if(group)group.push(id)
    else groups.set(parent,[id])
  }
  return groups
}
export function hierarchyOrderGroups(hierarchy:MenuHierarchy,ids:string[]){
  return siblingGroups(hierarchy,hierarchyMoveRoots(hierarchy,ids))
}
export function canResetHierarchyOrder(hierarchy:MenuHierarchy,ids:string[]){
  if(ids.some(id=>!hierarchy.available.includes(id)))return false
  const selected=new Set(ids)
  for(const [parent,group] of siblingGroups(hierarchy,hierarchy.preorder.filter(id=>selected.has(id)))){
    const current=hierarchy.children[parent]
    const restored=current.filter(id=>!selected.has(id))
    let next=0
    for(const id of group.sort((a,b)=>hierarchy.baseline[a]-hierarchy.baseline[b])){
      const index=Math.min(Math.max(hierarchy.baseline[id],next),restored.length)
      restored.splice(index,0,id)
      next=index+1
    }
    if(current.some((id,index)=>id!==restored[index]))return true
  }
  return false
}
export function hierarchyPaintOrder(hierarchy:MenuHierarchy,owners?:string|string[],index?:number){
  const ids=typeof owners==="string"?[owners]:owners
  if(!ids?.length || index===undefined)return hierarchy.preorder
  const children={...hierarchy.children}
  for(const [parent,group] of hierarchyOrderGroups(hierarchy,ids)){
    const moving=new Set(group)
    const remaining=children[parent].filter(id=>!moving.has(id))
    if(!Number.isInteger(index) || index<0 || index>remaining.length)return hierarchy.preorder
    children[parent]=[...remaining.slice(0,index),...group,...remaining.slice(index)]
  }
  const order:string[]=[]
  const queue=[...children[hierarchy.parent]].reverse()
  while(queue.length){
    const key=queue.pop()!
    order.push(key)
    const nested=children[key]??[]
    for(let child=nested.length-1;child>=0;child--)queue.push(nested[child])
  }
  return order
}
export function eligiblePresets(parent:string,instances?:AuthoredInstances) {
  const preset=instances?.[parent]?.preset
  const contract=preset?elementPresets[preset].type:documentScreens.has(parent)?"Screen":""
  return (Object.keys(elementPresets) as ElementPresetId[]).filter(id=>
    elementPresets[id].policy==="public" && elementPresets[id].parents.includes(contract))
}
export function isContainerPreset(preset?:ElementPresetId) {
  return preset==="container"
}
export function isMenuTextButton(instance?:AuthoredInstance) {
  return instance?.preset==="menu-text-button"
}
const navigationRows=new Set(compiledMenus.screens.flatMap(screen=>screen.entries.filter(entry=>entry.action==="MENUACTION_CHANGEMENU").map(entry=>entry.id)))
export function canAssignMenuNavigation(owner:string,instance?:AuthoredInstance,capability:"registered-navigation"|"registered-command"="registered-navigation") {
  const preset=instance?.preset??(navigationRows.has(owner)?"menu-text-button":owner===mainLogo?"image":owner===mainHeading?"text":undefined)
  return !!preset && elementPresets[preset].capabilities.some(value=>value===capability)
}
export type NumberSpec={original?:number;min:number;max:number;integer?:boolean}
type SourceMovable = {[Id in keyof typeof fields]: "layout.x" extends keyof (typeof fields)[Id] ? Id : never}[keyof typeof fields]
export type MovableElement=SourceMovable|InstanceId
const sourceNumbers:Partial<Record<string,Record<string,NumberSpec>>>=fields
const imageGeometry=appearance.imageGeometry
export const imageAlignmentPresentation=imageGeometry.alignmentPresentation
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
export function previewSelectionFocusOrder(order:string[],ids:readonly string[],index:number,eligible:ReadonlySet<string>){
  const selected=new Set(ids)
  const group=order.filter(id=>selected.has(id) && eligible.has(id))
  const peers=order.filter(id=>eligible.has(id) && !selected.has(id))
  if(group.length!==selected.size || !Number.isInteger(index) || index<0 || index>peers.length)return order
  const traversal=order.filter(id=>eligible.has(id))
  if(group.every((id,offset)=>traversal[index+offset]===id))return order
  let following=peers[index], next=order
  for(const id of following?[...group].reverse():group){
    const others=next.filter(peer=>eligible.has(peer) && peer!==id)
    next=previewFocusOrder(next,id,following?others.indexOf(following):others.length,eligible)
    if(following)following=id
  }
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
  return id===mainHeading || authoredInstance(id) && preset!=="image" && !isContainerPreset(preset) || mainRowIds.some(entry=>entry===id)
}
export function movable(id:string):id is MovableElement {
  return authoredInstance(id) || Object.hasOwn(sourceNumbers[id]??{}, "layout.x")
}
const containerNumbers={...containerLayout.container,...containerLayout.axis,...imageGeometry.overflow,
  ...Object.fromEntries(Object.entries(fields["MENUPAGE_START_MENU/entry/0"]).filter(([field])=>field.startsWith("layout.padding")))}
const visualPermissions={[runtimeEnabled]:interactionNumbers[runtimeEnabled],[focusable]:interactionNumbers[focusable],
  ...Object.fromEntries(Object.entries(fields["MENUPAGE_START_MENU/entry/0"]).filter(([key])=>key.startsWith("input.inset")))}
const childNumbers=containerLayout.child
const artworkNumbers={
  ...Object.fromEntries(buttonImageLayoutFields.map(key=>[key,fields[mainLogo][key]])),...spriteUvNumbers,
  [textureFilter]:fields[mainLogo][textureFilter],
  [textureAddress]:{...fields[mainLogo][textureAddress],original:TextureAddress.Clamp,choices:[TextureAddress.Clamp,TextureAddress.Wrap]},
}
export const presetNumbers:Record<string,Record<string,NumberSpec>>=Object.fromEntries((Object.keys(presets) as ElementPresetId[]).map(id=>[id,
  id==="container"?{...containerNumbers,...childNumbers,...imageGeometry.layoutConstraints,...Object.fromEntries(Object.entries({...sourceNumbers[mainLogo],...imageAppearanceNumbers,...imageGeometry.aspectLock,...imageSizeLimits})
    .filter(([field])=>Object.hasOwn(presets.container.defaults,field)))}:
  id==="image"?{...visualPermissions,...childNumbers,...sourceNumbers[mainLogo],...imageAppearanceNumbers,...imageGeometry.aspectLock,...imageGeometry.layoutConstraints,...imageSizeLimits}:
  {...childNumbers,...imageGeometry.transform,...imageGeometry.overflow,...imageGeometry.layoutConstraints,...Object.fromEntries(Object.entries(fields["MENUPAGE_START_MENU/entry/0"])
    .filter(([field])=>Object.hasOwn(presets[id].defaults,field))),...captionTypographyNumbers,...imageSizeLimits,...imageGeometry.aspectLock,...visibilityNumber,[surfaceOpacity]:buttonNumbers[surfaceOpacity],
    ...(presets[id].type==="ButtonElement"?{...interactionNumbers,...buttonNumbers,...artworkNumbers}:visualPermissions)}]))
export function containerElementNumbers(){return presetNumbers.container}
export function elementNumbers(id:MovableElement,preset?:ElementPresetId):Record<string,NumberSpec>
export function elementNumbers(id:string,preset?:ElementPresetId):Record<string,NumberSpec>|undefined
export function elementNumbers(id:string,preset:ElementPresetId="text"):Record<string,NumberSpec>|undefined {
  const screenSpecs=ordinaryScreenSpecs(id)
  if(screenSpecs)return screenSpecs
  if(id===briefsLayout.owner)return briefsLayout.fields
  if(id===keyboardTable)return keyboardLayout.fields
  if(mapFields[id])return id===mapLegendHeading?{...mapFields[id],"text.size":fields[mainOptions]["text.size"]}:mapFields[id]
  if(mapTiles.has(id))return {...imageAppearanceNumbers,...Object.fromEntries(Object.entries(fields[mainLogo]).filter(([field])=>!field.startsWith("layout.")))}
  if(id===skinLayout.list)return skinLayout.fields
  if(id===skinLayout.preview)return skinLayout.camera
  if(id===statisticsLayout.owner)return statisticsLayout.fields
  if(Object.hasOwn(radioPolygons,id))return radioPolygons[id]
  if(radioStations.has(id))return {...radioLayout.stationLayout,...imageGeometry.transform}
  if(id===radioOwner)return {...radioLayout.fields,"text.size":fields[mainOptions]["text.size"],
    "layout.x":fields[mainOptions]["layout.x"],"layout.y":fields[mainOptions]["layout.y"]}
  if(barLayout.owners.includes(id))return barLayout.fields
  if(slotLayout.screens.some(screen=>slotPanel(screen)===id))return slotLayout.fields
  if (standardMenuTextRole(id)) return {"text.size":fields[mainOptions]["text.size"],...valueLayoutSpecs(id),...(toggleRow(id)===id && {[togglePresentation]:toggleSpec}),...(standardMenuTextRole(id)==="helper" && helperFields),...(isStandardRow(id) && {
    "layout.x":{min:fields[mainOptions]["layout.x"].min,max:fields[mainOptions]["layout.x"].max},
    "layout.y":{min:fields[mainOptions]["layout.y"].min,max:fields[mainOptions]["layout.y"].max},
    ...(settingSliders.has(id) && {"layout.width":fields[mainOptions]["layout.width"],"layout.height":fields[mainOptions]["layout.height"],...imageGeometry.overflow}),
  })}
  if (hudBankOwner(id)) return {"text.size":hudBankFontSize}
  if (authoredInstance(id)) return presetNumbers[preset]
  if (Object.hasOwn(frameFields,id)) return {...sourceNumbers[id],...frameFields[id],...imagePartNumbers}
  if (id===mainBackdrop) return {...sourceNumbers[id],...imageGeometry.overflow,...imageGeometry.aspectLock,...imageSizeLimits,...imageGeometry.layoutConstraints,...imageGeometry.transform,...backdropMotionNumbers,...visibilityNumber}
  if (id===mainHeading) return {...visualPermissions,...childNumbers,...imageGeometry.transform,...imageGeometry.overflow,...imageGeometry.layoutConstraints,...sourceNumbers[id],...visibilityNumber,...imageSizeLimits,...imageGeometry.aspectLock}
  if (highlightOwners.has(id)) return {...highlightNumbers,...visibilityNumber}
  if (highlightShadows.has(id)) return {...highlightShadowNumbers,...visibilityNumber}
  if (id===mainCursor) return {...cursorNumbers,...imageGeometry.aspectLock,...imageSizeLimits}
  if (id===mainCursorSprite) return {...cursorSpriteNumbers,...imageAppearanceNumbers}
  if (id===mainCursorShadow) return {...cursorShadowNumbers,...imagePartNumbers}
  if (id===mainBackground || id===mainLogo) return {...sourceNumbers[id],...imageGeometry.layoutConstraints,...imageAppearanceNumbers,
    ...imageGeometry.aspectLock,...imageSizeLimits,...(id===mainLogo?{...childNumbers,...visualPermissions}:{})}
  if (mainMenuInteractionOwner(id)) return {...childNumbers,...imageGeometry.transform,...imageGeometry.overflow,...imageGeometry.layoutConstraints,...sourceNumbers[id],...captionTypographyNumbers,...interactionNumbers,...buttonNumbers,...artworkNumbers,...imageSizeLimits,...imageGeometry.aspectLock}
  return Object.hasOwn(sourceNumbers,id)?sourceNumbers[id]:undefined
}
export type MenuTextRow={id:Exclude<MovableElement,typeof mainLogo|typeof mainHeading>;caption:CaptionLines;x:number;y:number;scale:number;size:number;colour:string;face?:number|null}
export interface Point {x:number;y:number}
export enum SizingMode { Content = 0, Fixed = 1 }
export enum HitArea { Source = 0, ElementBounds = 1, Insets = 2 }
export const hitInsetFields = {
  left:"input.insetLeft", top:"input.insetTop", right:"input.insetRight", bottom:"input.insetBottom",
} as const
export const paddingFields = {
  left:"layout.paddingLeft", top:"layout.paddingTop", right:"layout.paddingRight", bottom:"layout.paddingBottom",
} as const
export type PaddingField=(typeof paddingFields)[keyof typeof paddingFields]
export function isPaddingField(field:string):field is PaddingField {
  return Object.values<string>(paddingFields).includes(field)
}
export function paddingAxisFields(field:string):PaddingField[] {
  if(field==="layout.paddingHorizontal")return [paddingFields.left,paddingFields.right]
  if(field==="layout.paddingVertical")return [paddingFields.top,paddingFields.bottom]
  return []
}
export type BoxEdges = Record<keyof typeof paddingFields,number>
export type HitInsets = BoxEdges
export interface RowHitSettings { mode:HitArea; insets:HitInsets }
export interface HitRegion { mode:HitArea; left:number; top:number; right:number; bottom:number }
export interface LayoutSize { width:number; height:number }
export type LayoutBox=Point & LayoutSize
export interface SizeMeasurement {
  face?:import("./font-resources").FontFaceId
  width:number
  height:number
  originalWidth:number
  originalHeight:number
  scale?:number
  verticalScale?:number
  size?:number
}
type SharedButtonMeasurements = {
  measurements?: Record<string,SizeMeasurement>
  sampleMeasurements?: Record<string,Partial<Record<AppearanceSample,SizeMeasurement>>>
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
  const frame=screenHierarchy(hierarchy,element.split("/",1)[0])?.frames[element]
  return frame?new DOMMatrix([...frame]).inverse().transformPoint(point):point
}
function localLayoutPoint(element:string,point:Point,hierarchy?:MenuHierarchy):Point{
  const frame=screenHierarchy(hierarchy,element.split("/",1)[0])?.frames[element]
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
    if(radioStations.has(owner) && Object.hasOwn(elementNumbers(owner)??{},field)){
      const next={...overrides[owner]}
      if(value===undefined)delete next[field]
      else next[field]=normalizeAuthoredNumber(value)
      fields[owner]=next
      continue
    }
    if(frameVertexFields.includes(field)){
      if(!Object.hasOwn(frameFields,owner))return {fields,error:"Select framing polygons to edit a source corner."}
      const next={...overrides[owner]}
      if(value===undefined)delete next[field]
      else next[field]=normalizeAuthoredNumber(value)
      const error=frameGeometryError(framePoints({...originals[owner],...next}))
      if(error)return {fields,error}
      fields[owner]=next
      continue
    }
    if(!movable(owner) && (!(field in imageSizeLimits || field in imageGeometry.transform || field===imageOverflow || field===runtimeVisibility ||
        field===imageFit || field===imageAlignX || field===imageAlignY || field===textureFilter || field===textureAddress ||
        Object.hasOwn(spriteUvNumbers,field) || Object.values<string>(imageCropFields).includes(field)) ||
        !Object.hasOwn(elementNumbers(owner)??{},field)))return {fields,error:"This property is unavailable for part of the selection."}
    const next={...overrides[owner]}
    fields[owner]=next
    if(value===undefined){delete next[field];clearMainMenuRowFlow(next,field);continue}
    if(field==="layout.placement"){
      if(!movable(owner))return {fields,error:"Select elements with editable positions."}
      if(!isPlacementMode(value))return {fields,error:"Choose Automatic or Explicit placement."}
      const current=mainMenuGeometry(owner,overrides,originals,hierarchy)
      for(const axis of ["x","y"] as const){
        const key="layout."+axis
        if(current.placement===PlacementMode.Explicit || value!==PlacementMode.Explicit || Object.hasOwn(next,key))continue
        const spec=elementNumbers(owner)[key],coordinate=current[axis]
        if(coordinate<spec.min || coordinate>spec.max)return {fields,error:
          `Calculated ${axis.toUpperCase()} is ${formatStudioNumber(coordinate)} px. Adjust the preceding row before changing Placement.`}
        next[key]=normalizeAuthoredNumber(coordinate)
      }
    }
    if((next[field]??originals[owner][field])!==value)clearMainMenuRowFlow(next,field)
    next[field]=value
  }
  return {fields,error:mainMenuLayoutError(fields,originals,hierarchy)}
}

const rowFlowX="layout.flowX", rowFlowY="layout.flowY", rowFlowAuto="layout.flowAuto"

export function clearMainMenuRowFlow(values:Record<string,number>,field:string){
  if(field!=="layout.x" && field!=="layout.y" && field!=="layout.placement")return
  if(field==="layout.x" || field==="layout.placement")delete values[rowFlowX]
  if(field==="layout.y" || field==="layout.placement")delete values[rowFlowY]
  const keep=field==="layout.x"?2:field==="layout.y"?1:0
  const automatic=(values[rowFlowAuto]??0)&keep
  if(automatic)values[rowFlowAuto]=automatic
  else delete values[rowFlowAuto]
}

function mainMenuAutomaticPoint(slot:number,overrides:FieldValues,originals:FieldValues,hierarchy?:MenuHierarchy):Point{
  const layout=mainMenuLayout(overrides,originals)
  if(!slot)return {x:layout.x,y:layout.y}
  const prior=mainRowIds[slot-1],fields=overrides[prior]
  const visible=sourceLayoutPoint(prior,mainMenuGeometry(prior,overrides,originals,hierarchy),hierarchy)
  const axes=fields?.[rowFlowAuto]??0
  const base=axes?mainMenuAutomaticPoint(slot-1,overrides,originals,hierarchy):visible
  return {x:fields?.[rowFlowX]??(axes&1?base.x:visible.x),y:(fields?.[rowFlowY]??(axes&2?base.y:visible.y))+layout.spacing}
}

export function mainMenuGeometry(element:MovableElement, overrides:FieldValues, originals:FieldValues,hierarchy?:MenuHierarchy):MenuGeometry {
  const source = originals[element]
  const values = overrides[element] ?? {}
  const {Automatic, Explicit} = PlacementMode
  const placement = checkedPlacementMode(values["layout.placement"] ?? source["layout.placement"])
  const x = values["layout.x"] ?? source["layout.x"]
  const y = values["layout.y"] ?? source["layout.y"]
  if(element===mainHeading){
    const point=placement===Explicit?{x,y}:localLayoutPoint(element,{x:source["layout.x"],y:source["layout.y"]},hierarchy)
    return {placement,choices:[Automatic,Explicit],x:point.x,y:point.y}
  }
  const slot = mainRowIds.indexOf(element)
  const choices = slot < 0 ? [Explicit] : [Automatic, Explicit]
  if (placement === Explicit || slot < 0) return {placement, choices, x, y}
  const point=localLayoutPoint(element,mainMenuAutomaticPoint(slot,overrides,originals,hierarchy),hierarchy)
  return {placement,choices,x:point.x,y:point.y}
}

export function mainMenuSize(element:MovableElement, overrides:FieldValues, originals:FieldValues,
                            measurement?:LayoutSize) {
  const values = overrides[element] ?? {}
  const source = originals[element]
  const sizing:SizingMode = values["layout.sizing"] ?? source["layout.sizing"]
  if (sizing === SizingMode.Content) {
    if (!measurement) return
    if (element !== mainLogo && (element === mainBackdrop || mainMenuInteractionOwner(element) || Object.hasOwn(source, "text.scaleX")))
      return {sizing, ...paddedSize(measurement, mainMenuPadding(element, overrides, originals))}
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
  tabScrollLeft?: number
  selection: Record<string,string>
  inspectingScreen?:boolean
  elementsExpanded: string[]
  numericDrafts: Record<string,Record<string,string>>
  selectionBatch?:{primary:string;ids:string[]}
  previewSize: import("./preview-frame").PreviewSize
}
export interface CanvasView {
  tool?:"selection"|"pan"
  zoom:number|null;panX:number;panY:number;smartGuides?:boolean
  gridlines?:boolean;rulers?:boolean;snapGrid?:boolean;snapObjects?:boolean;snapGuides?:boolean;guidesVisible?:boolean
  drawingGuides?:import("./drawing-guides").DrawingGuide[]
}
export const fitView:CanvasView={zoom:null,panX:0,panY:0}
export const zoomPresets=[0.125,0.25,0.5,0.75,1,1.5,2,3,4,8]
export const changeMenuAction="MENUACTION_CHANGEMENU"
export type VisualCommandId=keyof typeof visualCommands
export const registeredVisualCommands=visualCommands
export function isVisualCommand(value:string|undefined):value is VisualCommandId {
  return !!value && Object.hasOwn(visualCommands,value)
}
export type NavigationBinding={
  "behavior.action":typeof changeMenuAction;
  "behavior.trigger":"activate";
  "behavior.target":string;
} | {
  "behavior.action":VisualCommandId;
  "behavior.trigger":"activate";
  "behavior.target"?:never;
} | {
  "behavior.action":null;
  "behavior.trigger"?:never;
  "behavior.target"?:never;
}
export type NavigationBindings=Record<string,NavigationBinding>
export function supportedMenuTargets(screens:MenuDocument[],owner:MenuDocument) {
  const ids=new Set(compiledMenuTargets(owner))
  return screens.filter(screen=>ids.has(screen.id))
}

export {resolveDesignNavigationTarget} from "./navigation-graph"

export type AssetUse = {owner:string;field:string;scope:string}

export interface AuthoredRevision {
  cursorCondition?: typeof settledCursorCondition | null
  interactionOverrides:Record<string,InteractionReferences>
  interactionOriginals:Record<string,InteractionReferences>
  focusOrder:string[]
  documentFocusOrders?:Record<string,string[]>
  focusOrderOverrides:string[]
  revision:number
  runtimeRevision:number
  language:string
  languageId:string
  editor:EditorProperties
  hierarchy:MenuHierarchy
  instances:AuthoredInstances
  canUndo:boolean
  canRedo:boolean
  baselineIdentity?:string
  designIdentity?:string
  checkpoints?:{name:string;revision:number;changes:{scope:string;owner:string;fields:{
    field:string;checkpoint:unknown;current:unknown;hadCheckpoint:boolean;hasCurrent:boolean
  }[]}[]}[]
  overrides:FieldValues
  originals:FieldValues
  captionIndependent?:Record<string,{values:CaptionValues;caption?:LocalizedCaption}>
  captionLocalFields?:Record<string,CaptionField[]>
  captionModeBaselines:Partial<Record<string,CaptionMode>>
  captionWordingResets:Record<string,Partial<Record<"baseline"|"shared",{value:string}|CaptionFallback>>>
  captionOverrides:Record<string,CaptionValues>
  captionOriginals:Record<string,CaptionValues>
  localizedCaptions:Record<string,LocalizedCaption>
  sharedPaints:Record<string,Partial<Record<AppearanceSample,AppearanceValues>>>
  selectionPaints:Record<string,Partial<Record<AppearanceSample,AppearanceValues>>>
  appearanceOverrides:Record<string,AppearanceValues>
  appearanceOriginals:Record<string,AppearanceValues>
  imageAssets:Partial<Record<ImageId,import("./image-resources").ImportedImage>>
  imageUses:Record<string,AssetUse[]>
  outroImage:import("./outro-stage").StageImageRef
  skinResources:Record<string,SkinReferences>
  skinResourceOverrides:Record<string,SkinReferences>
  fontUses:Record<string,AssetUse[]>
  imageIssues?:Record<string,string>
  imageOverrides:Record<string,ImageResourceValues>
  imageOriginals:Record<string,ImageResourceValues>
  fontOverrides:Record<string,import("./font-resources").FontFaceId>
  fontOriginals:Record<string,import("./font-resources").FontFaceId>
  sharedDesigns:Record<string,SharedDesign>
  sharedLinks:Record<string,string>
  sharedInherited:Record<string,SharedValues>
  sharedFixedSizes?:Record<string,Record<"layout.width"|"layout.height",number>>
  sharedBaseline:Record<string,string[]>
  stateFontOverrides:Record<string,Record<string,import("./font-resources").FontFaceId>>
  stateFontOriginals:AuthoredRevision["stateFontOverrides"]
  bindings:NavigationBindings
  bindingOriginals:NavigationBindings
  settingBindings?:import("./setting-assignments").SettingBindings
  history:{element:string;owners?:string[];roots?:string[];command:string;fields:string[];revision:number|null;time:string|null;applied:boolean;resetTarget?:string|null}[]
}
export type CaptionPositionField="layout.placement"|"layout.x"|"layout.y"
type CaptionSizeField="layout.sizing"|"layout.width"|"layout.height"
export type SharedCaptionField=MapHeadingField|RadioField|RadioColour|ValueLayoutField|typeof togglePresentation|ToggleImage|HelperInset|CaptionWordingField|CaptionPositionField|CaptionSizeField|TransformField|PaddingField|typeof imageOverflow|typeof layoutConstraintX|typeof layoutConstraintY|keyof typeof imageSizeLimits|SharedCaptionLayoutField|CaptionEffectNumber|"header.passColor"|"text.size"|"text.face"|StateField<"text.size">|StateField<"text.face">|SharedButtonField
export type SharedCaptionFields=Partial<Record<RadioColour,Rgba8> & Record<MapHeadingField|RadioField,number> & Record<CaptionWordingField,string>> & Partial<Record<ValueLayoutField|typeof togglePresentation|HelperInset|CaptionPositionField|CaptionSizeField|TransformField|PaddingField|typeof imageOverflow|typeof layoutConstraintX|typeof layoutConstraintY|keyof typeof imageSizeLimits|SharedCaptionLayoutField|CaptionEffectNumber|"text.size"|StateField<"text.size">|ButtonNumberField|ButtonStateNumber|ButtonSamplerField,number> &
  Record<"text.face"|StateField<"text.face">,import("./font-resources").FontFaceId> & Record<SharedButtonColour|"header.passColor",Rgba8> &
  Record<ToggleImage|Exclude<ButtonResourceField,"image.mask"|StateField<"image.mask">>,ImageId|null> & Record<"image.mask"|StateField<"image.mask">,MaskId|null>>
export interface SharedCaptionDesign {
  insertionPreset?:ButtonPresetId
  kind:"caption"|"button-caption"
  name:string
  content?:CaptionTreatment
  baselineContent?:CaptionTreatment
  fields:SharedCaptionFields
  baseline:SharedCaptionFields
}
type ImageColourField="image.tint"|"surface.color"|"surface.borderColor"
type SharedImageValues=Partial<Record<Exclude<SharedImageField,ImageColourField|"surface.backImage"|"image.source"|"image.mask">,number> &
  Record<ImageColourField,Rgba8> & Record<"image.source"|"surface.backImage",ImageId|null> & Record<"image.mask",MaskId|null>>
type SharedPolygonValues=Partial<Record<Exclude<PolygonField,FrameColourField|"surface.backImage">,number> &
  Record<FrameColourField,Rgba8> & Record<"surface.backImage",ImageId|null>>
export type SharedPolygonDesign={kind:"polygon";source:string;name:string;fields:SharedPolygonValues;baseline:SharedPolygonValues}
export const sourceStyleKinds={...appearance.sharedSourceStyles,...skinStyles,...keyboardStyle,...mapStyles,
  "radio-station":{owner:radioOwner+"/"+radioLayout.textures[0],fields:[...Object.keys(radioLayout.stationLayout),...Object.keys(imageGeometry.transform),"image.source","image.mask",selectedStationArt,...stationTints]},
  slider:{owner:barLayout.owners[0],
  fields:[...Object.keys(barLayout.fields),...Object.keys(barLayout.colours),...Object.keys(barLayout.images)]}}
export type SourceStyleKind=keyof typeof sourceStyleKinds
export function isSourceStyleKind(kind:string):kind is SourceStyleKind{return Object.hasOwn(sourceStyleKinds,kind)}
export function sourceStyleKind(owner:string){
  if(highlightOwners.has(owner))return "highlight"
  if(highlightShadows.has(owner))return "highlight-shadow"
  if(radioStations.has(owner))return "radio-station"
  if(barLayout.owners.includes(owner))return "slider"
  return (Object.keys(sourceStyleKinds) as SourceStyleKind[]).find(kind=>sourceStyleKinds[kind].owner===owner)
}
export type SourceStyleColour=typeof stationTints[number]|MapColour|KeyboardColour|SkinColour|keyof typeof barLayout.colours|"surface.borderColor"|keyof typeof appearance.backdrop.colours|keyof typeof appearance.highlight.colours|keyof typeof appearance.highlight.shadowColours
type HighlightCorner="topLeft"|"topRight"|"bottomLeft"|"bottomRight"
export type SourceStyleNumber=MapField|KeyboardField|SkinCameraField|SkinListField|keyof typeof barLayout.fields|`sp.highlight.${HighlightCorner}.delta${"X"|"Y"}`|`sp.highlight.inset${"Left"|"Top"|"Right"|"Bottom"}`|
  "sp.highlight.geometry"|keyof typeof appearance.frames.numbers|`uv.${HighlightCorner}${"U"|"V"}`|Exclude<CaptionPositionField,"layout.placement">|CaptionSizeField|TransformField|PaddingField|typeof imageOverflow|typeof layoutConstraintX|typeof layoutConstraintY|"motion.style"|"surface.opacity"|keyof typeof appearance.backdrop.motionNumbers|
  keyof typeof appearance.highlight.motionNumbers|keyof typeof appearance.highlight.numbers|
  keyof typeof appearance.highlight.shadowNumbers|Exclude<keyof typeof appearance.cursor.numbers,"runtime.visible">|keyof typeof imageSizeLimits
export type SourceStyleField="image.source"|"image.mask"|typeof selectedStationArt|SourceStyleNumber|SourceStyleColour|SkinResource|keyof typeof barLayout.images|"surface.backImage"
export function isSourceStyleField(kind:string,field:string):field is SourceStyleField{
  return isSourceStyleKind(kind) && sourceStyleKinds[kind].fields.includes(field)
}
type SourceStyleValues=SkinReferences & Partial<Record<SourceStyleNumber,number> & Record<SourceStyleColour,Rgba8> & Record<"image.source"|typeof selectedStationArt|"surface.backImage"|keyof typeof barLayout.images,ImageId|null> & Record<"image.mask",MaskId|null>>
export type SourceStyleDesign={ [K in SourceStyleKind]:{kind:K;name:string;fields:SourceStyleValues;baseline:SourceStyleValues} }[SourceStyleKind]
export function isSourceStyleDefinition(definition:SharedDesign):definition is SourceStyleDesign{return isSourceStyleKind(definition.kind)}
export type SharedValues=SourceStyleValues & SharedCaptionFields & SharedImageValues & SharedPolygonValues & Partial<Record<ContainerField,number>>
type SharedSurfaceDesign<K extends "image"|"container">={kind:K;name:string;fields:SharedImageValues & Partial<Record<ContainerField,number>>;baseline:SharedImageValues & Partial<Record<ContainerField,number>>}
export type SharedDesign=SourceStyleDesign | SharedCaptionDesign | SharedPolygonDesign | SharedSurfaceDesign<"image"> | SharedSurfaceDesign<"container">
export type EditorProperties=Record<string,{"core.name"?:string;"editor.lock"?:true;"editor.visible"?:0;"layout.aspectLock"?:1}>
const mainPartParents=new Map(mainMenuParts.map(part=>["MENUPAGE_START_MENU/"+part.path,
  part.parent?"MENUPAGE_START_MENU/"+part.parent:"MENUPAGE_START_MENU"]))
const keyboardParents=new Map(keyboardLayout.parts.map(part=>[keyboardLayout.screen+"/"+part.path,
  part.parent?keyboardLayout.screen+"/"+part.parent:keyboardLayout.screen]))
const skinParents=new Map(skinLayout.parts.map(part=>[skinLayout.screen+"/"+part.path,
  part.parent?skinLayout.screen+"/"+part.parent:skinLayout.screen]))
export function lockingOwner(id:string, editor?:EditorProperties,hierarchy?:MenuHierarchy):string|undefined {
  const screen=id.split("/",1)[0]
  const parents=screenHierarchy(hierarchy,screen)?.parents
  for(let owner:string|undefined=id;owner;owner=parents?.[owner]??(authoredInstance(owner)?screen:
      radioStations.has(owner) || Object.hasOwn(radioPolygons,owner)?radioOwner:
      mainPartParents.get(owner)??mapParents.get(owner)??skinParents.get(owner)??keyboardParents.get(owner)??settingCaptionParents.get(owner)??helperMessageParents.get(owner)??highlightParents.get(owner))){
    if(editor?.[owner]?.["editor.lock"])return owner
  }
}
export const nameValidationMessage="Enter a name with 1 to 128 characters and no control characters."
export function validInstanceName(name:string) {
  return !!name.trim() && Array.from(name).length<=128 && !/[\p{Cc}\p{Cs}]/u.test(name)
}
export type SelectionTransform = LayoutBox | (Point & {rotation:number}) | {rotation:number}
export type TransformCommand = {command:"rotate-selection"|"resize-selection";elements:string[];expectedRevision:number;transforms:Record<string,SelectionTransform>}
export type CanvasGeometryGesture="move"|"resize"|"rotate"
export type ColourMembers=Record<string,AppearanceField[]>
type ReplaceColourCommand={command:"replace-colour";elements:string[];expectedRevision:number;sample:AppearanceSample;source:Rgba8;members:ColourMembers} &
  ({value:Rgba8}|{resetTarget:"baseline"|"shared"})
type SharedReplaceColourCommand={command:"shared-replace-colour";design:string;sample:AppearanceSample;source:Rgba8;fields:AppearanceField[]} &
  ({value:Rgba8}|{resetTarget:"baseline"})
type SharedConstraintReferences={
  constraintBases?:Record<string,Partial<Record<typeof layoutConstraintX|typeof layoutConstraintY,import("./layout-constraints").ConstraintBasis>>>
  expectedRevision?:number
}
export type EditCommand = {command:"checkpoint-create"|"checkpoint-remove"|"checkpoint-rollback";name:string;expectedRevision:number} |
  ({command:"reset-constraints";constraintBases?:Record<string,
    Record<typeof layoutConstraintX|typeof layoutConstraintY,import("./layout-constraints").ConstraintBasis>>} &
    ({element:string}|{elements:string[];expectedRevision:number})) |
  ({command:"reset-constraints";design:string} & SharedConstraintReferences) |
  {command:"set";element:string;field:SkinResource;value:string;measurement?:SizeMeasurement} |
  ({command:"set";field:"behavior.setting";value:string;expectedRevision:number;measurements?:Record<string,SizeMeasurement>} &
    ({element:string;measurement?:SizeMeasurement}|{elements:string[]})) |
  {command:"set";element:string;field:"sp.loading.outroImage";value:import("./outro-stage").StageImageRef} | SharedReplaceColourCommand | TransformCommand | ReplaceColourCommand | {command:"image-import"} | {command:"image-delete"|"image-replace"|"image-restore";asset:string} | {command:"language";value:string|null} |
  {command:"set-fields";element:string;fields:Record<string,number>} |
  {command:"set-fields";elements:string[];expectedRevision:number;fields:Record<string,number>} |
  ({command:"shared-set-fields";design:string;fields:Record<string,number>;element?:string;gesture?:CanvasGeometryGesture;expectedRevision?:number} & SharedButtonMeasurements) |
  {command:"resize";element:MovableElement;box:LayoutBox;expectedRevision?:number} |
  {command:"shared-create";element:string;value:string;captionOwner?:string} |
  ({command:"shared-apply";element:string;design:string} & SharedButtonMeasurements) |
  {command:"shared-detach";element:string} |
  {command:"shared-rename";design:string;value:string} |
  {command:"shared-duplicate";design:string;value:string} |
  {command:"shared-delete";design:string} |
  ({command:"shared-set";design:string;language?:string;field:SourceStyleField|SharedCaptionField|SharedImageField|ContainerField|PolygonField;value:number|string|Rgba8|null} & SharedButtonMeasurements & SharedConstraintReferences) |
  ({command:"shared-reset";design:string;language?:string;field:SourceStyleField|SharedCaptionField|SharedImageField|ContainerField|PolygonField} & SharedButtonMeasurements) |
  {command:"set";element:string;field:typeof runtimeCondition;value:typeof settledMenuCondition|null;measurement?:SizeMeasurement} |
  {command:"set";elements:string[];expectedRevision:number;field:typeof runtimeCondition;value:typeof settledMenuCondition|null} |
  {command:"set";elements:string[];expectedRevision:number;field:"text.face"|StateField<"text.face">;
    faceValues:Record<string,FontFaceId|null>;value?:never;resetTarget?:"baseline"|"shared";measurements?:Record<string,SizeMeasurement>} |
  {command:"set";element:string;field:FocusReference;value:string|null;measurement?:SizeMeasurement} |
  {command:"set";elements:string[];expectedRevision:number;field:FocusNeighbor;value:string|null} |
  ({command:"behavior";measurements?:Record<string,SizeMeasurement>} & ({element:string;expectedRevision?:number}|{elements:string[];expectedRevision:number}) &
    ({target:string|null;action?:never}|{action:VisualCommandId;target?:never})) |
  {command:"insert";parent:string;preset:ElementPresetId;language:string;sharedDesign?:string;sharedInsertion?:"linked"|"copy";position?:Point;expectedRevision?:number} |
  {command:"delete";elements:string[];expectedRevision:number} | {command:"duplicate";element:string} | {command:"duplicate";elements:string[];expectedRevision:number} | {command:"paste";parent:string;token:string} |
  {command:"hierarchy";elements:string[];parent:string;index:number;expectedRevision:number} |
  ({command:"order-selection";elements:string[];expectedRevision:number} & ({edge:"front"|"back";index?:never}|{index:number;edge?:never})) |
  {command:"lock";elements:string[];value:boolean;expectedRevision:number} |
  {command:"rename";element:string;value:string|null} | {command:"lock";element:string;value:boolean} | {
  command:"set";element:string;field:"text.face"|StateField<"text.face">;value:import("./font-resources").FontFaceId;measurement?:SizeMeasurement
} | {
  command:"set";element:string;field:CaptionField;value:string;language?:string;measurement?:SizeMeasurement
} | {
  command:"set";elements:string[];expectedRevision:number;field:CaptionField;value:string;language?:string;measurements?:Record<string,SizeMeasurement>
} | {
  command:"set";element:string;field:AppearanceField;value:Rgba8;measurement?:SizeMeasurement
} | {
  command:"set";element:string;field:ImageResourceField;value:ImageId|MaskId|null;measurement?:SizeMeasurement
} | {
  command:"set"|"move"|"reset"|"undo"|"redo"
  element?:string
  field?:string
  value?:number|Rgba8|ImageId|MaskId|null
  language?:string
  resetTarget?:"baseline"|"shared"
  measurement?:SizeMeasurement
  position?:Point
  moves?:Record<string,{position:Point;measurement?:SizeMeasurement}>
  preserveRowFlow?:true
  constraintBasis?:Record<string,import("./layout-constraints").ConstraintBasis>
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
  workflow?: string
  entry?: MenuEntry
  part?: typeof mainMenuParts[number]
  hudCaption?: NonNullable<ReturnType<typeof hudBankOwner>>
  instance?: AuthoredInstance
  parent?: string
}
function rowPreset(row:BrowserRow){
  return row.instance?.preset??(row.entry?.action===changeMenuAction?"menu-text-button":undefined)
}
export function rowDescriptor(row:BrowserRow) {
  if(legacyFlag(row.entry))return "Toggle"
  if(row.entry?.action==="MENUACTION_GETKEY")return "Key Capture Field"
  const setting=mouseSetting(row.entry)??displaySetting(row.entry)??audioSetting(row.entry)??controllerSetting(row.entry)??graphicsSetting(row.entry)
  if(setting)return setting.type
  const id=rowPreset(row), preset=id && presets[id]
  if(preset && "visualDescriptor" in preset)return preset.visualDescriptor
  if(row.hudCaption || row.entry?.action==="MENUACTION_LABEL" || standardMenuTextRole(row.id)==="heading") return "Text"
  if(row.instance) return isContainerPreset(row.instance.preset)?"Container":presets[row.instance.preset].label
  if(row.part) return row.part.type
  if(row.kind==="screen") return "Screen"
  if(row.kind==="image") return "Image"
  if(row.kind==="entry") return "Menu Entry"
  return ""
}

export function sourceProperties(row:BrowserRow, editor?:EditorProperties) {
  if(!row.screen) return []
  const screen=row.screen, entry=row.entry,part=row.part,instance=row.instance
  const sourceLabel=entry?.action==="MENUACTION_LABEL" || standardMenuTextRole(row.id)==="heading"
  const type=part?.type??(legacyFlag(entry)?"Toggle":entry?.action==="MENUACTION_GETKEY"?"KeyCaptureField":undefined)??mouseSetting(entry)?.type??displaySetting(entry)?.type??audioSetting(entry)?.type??controllerSetting(entry)?.type??graphicsSetting(entry)?.type??(row.hudCaption||sourceLabel?"Text":entry?entry.action==="MENUACTION_CHANGEMENU"?"Button":"Menu Entry":"Screen")
  const menuButton=isMenuTextButton(instance)
  const descriptor=menuButton || entry?.action===changeMenuAction?"Text / Menu Text":rowDescriptor(row)
  const source=instance?"Created in Studio":row.hudCaption?.source??part?.source??
    (entry?`${screen.id} · slot ${entry.slot} · ${entry.captionKey}`:screen.titleKey?`${screen.id} · ${screen.titleKey}`:screen.id)
  const role=instance?(presets[instance.preset].type==="ButtonElement"?"Activation":"Display"):
    part?.role??(row.hudCaption||sourceLabel?"Display":entry?entry.action:"Screen document")
  return [
    {id:"core.id",label:row.kind==="screen"?"Screen ID":"Element ID",value:row.id},
    {id:"core.type",label:"Technical Type",value:instance?presets[instance.preset].type:
      type==="Screen"?type:type==="Menu Entry"?"MenuEntry":type+"Element"},
    {id:"core.source",label:"Source Identity",value:source},
    ...(legacyScreens.has(screen.id)?[{id:"source.route",label:"Game Route",value:"Legacy declaration with no incoming menu row"}]:[]),
    ...(legacyFlag(entry)?[{id:"source.setting",label:"Source Setting",value:legacyFlag(entry)!.id},
      {id:"source.provider",label:"Value Source",value:legacyFlag(entry)!.source}]:[]),
    {id:"core.descriptor",label:"Type",value:descriptor},
    ...(instance?[{id:"core.preset",label:"Preset",value:presets[instance.preset].label}]:[]),
    {id:"core.role",label:"Interaction Role",value:role},
    {id:"core.screen",label:"Screen",value:screen.id,displayName:editor?.[screen.id]?.["core.name"]??screen.name},
    ...(row.parent?[{id:"core.parent",label:row.part?.parent?"Owner":"Parent",value:row.parent}]:[]),
  ]
}

export function documentRows(screens: MenuDocument[], search: string, editor?:EditorProperties, instances?:AuthoredInstances, documentHierarchy?:MenuHierarchy) {
  const root: BrowserRow = {id: "root", label: "Elements", kind: "root", children: []}
  const rows = new Map<string, BrowserRow>([[root.id, root]])
  const query = search.toLowerCase().trim()
  for (const screen of screens) {
    const hierarchy=screenHierarchy(documentHierarchy,screen.id)
    const [before, after] = screen.name.split(" / ")
    const entries:BrowserRow[] = screen.entries.map(entry => ({
      id: entry.id, label: sourceEntryName(entry),
      kind: "entry" as const, children: [], screen, entry,parent:screen.id,
    }))
    const sourceParts=screen.id==="MENUPAGE_START_MENU"?mainMenuParts:screen.id===outroScreen?outroParts:
      [...fileProgressParts(screen.id),...ordinaryHighlightParts(screen.id)]
    const parts:BrowserRow[]=sourceParts.map(part=>({
      id:screen.id+"/"+part.path, parent:part.parent?screen.id+"/"+part.parent:screen.id,
      label:part.name,kind:part.type==="Image"?"image":"part",children:[],screen,part,
    }))
    const authored:BrowserRow[]=Object.entries(instances??{}).filter(([,item])=>(item.screen??item.parent)===screen.id).map(([id,instance])=>({
      id, label:instance.name, kind:"instance", children:[], parent:instance.parent, screen, instance,
    }))
    const hud:BrowserRow[]=screen.id===hudScreen?hudBankOwners.map(([id,hudCaption])=>({
      id,label:hudCaption.name,kind:"part",children:[],parent:screen.id,screen,hudCaption,
    })):[]
    if(standardMenuTextRole(screen.id+"/heading")==="heading"){
      parts.push({id:screen.id+"/heading",label:"Screen Heading",kind:"part",children:[],screen,parent:screen.id})
    }
    const children=[...parts,...entries,...authored,...hud].filter(row=>!hierarchy?.removed?.includes(row.id))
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
    const screenMatch = [screenLabel,screen.name,screen.id,screen.titleKey,"Screen"].join(" ").toLowerCase().includes(query)
    const visible=new Set<string>()
    for(const child of children) {
      const preset=rowPreset(child)
      const names=[child.label,rowDescriptor(child),child.id,child.entry?.captionKey,child.entry?.action,child.part?.source,
        ...(preset?[presets[preset].label,presets[preset].type]:[])]
      if(screenMatch || names.join(" ").toLowerCase().includes(query)){
        let ancestor:BrowserRow|undefined=child
        while(ancestor && !visible.has(ancestor.id)){visible.add(ancestor.id);ancestor=byId.get(ancestor.parent!)}
      }
    }
    const matches=children.filter(item=>visible.has(item.id))
    const rootChildren=matches.filter(item=>item.parent===screen.id)
    const direct=hierarchy?[
      ...rootChildren.filter(item=>!Object.hasOwn(hierarchy.parents,item.id)).map(item=>item.id),
      ...hierarchy.order.filter(id=>visible.has(id)),
    ]:rootChildren.map(item=>item.id)
    if (query && !screenMatch && !matches.length) continue
    root.children.push(screen.id)
    rows.set(screen.id, {id:screen.id, label:screenLabel, kind:"screen",
      children:direct, screen, workflow:after?before:undefined})
    for (const child of matches) rows.set(child.id, {...child,children:child.children.filter(id=>visible.has(id))})
  }
  return rows
}
