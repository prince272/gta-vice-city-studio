import resources from "../../resources/catalogue/frontend-image-resources.json"
import {toggleImageFields,type ToggleImage} from "./setting-value-captions"
import {frameTexture} from "./menu-frame"
import {appearanceStates,stateField,type StateField} from "./menu-appearance"

export type ImportedImageId = `image/${string}`
export type ImageId = keyof typeof resources.images | ImportedImageId
export type ImportedImage = {label:string;source:string;raster:string;width:number;height:number;size:number;repeatable:boolean;alpha:boolean}
type RasterMetadata = {entry:string;label:string;width:number;height:number;compression:number;embeddedMask:string|null;repeatable:boolean;raster?:string;issue?:string}
export type MaskId = keyof typeof resources.masks
export type ButtonImageField = "button.art" | "image.mask" | typeof frameTexture
export type ImageResourceField = "state.selected.image.source" | `sp.map.${string}.texture` | `sp.radio.${string}.texture` | ToggleImage | import("./segmented-slider").MeterImage | "sp.backdrop.image.texture" | "sp.menu.logo.texture" | "sp.cursor.image.texture" | "image.source" | "image.mask" |
  ButtonImageField | StateField<ButtonImageField>
export type ImageResourceValues = Partial<Record<ImageResourceField, ImageId | MaskId | null>>
export type ImageSelection = {image: ImageId; mask: MaskId | null}
type OwnerImage = {image: ImageId|null; field: Exclude<ImageResourceField, "image.mask"> | null}

export const frontendDictionary = resources.dictionary
export function imageDictionary(id:string){return id.startsWith("HUD/")?resources.hudDictionary:id.startsWith("FRONTEN2/")?resources.radioDictionary:frontendDictionary}
export const stockImages = resources.images
export let frontendImages:Record<ImageId,RasterMetadata> = {...stockImages}
export function installImageCatalogue(assets:Partial<Record<ImageId,ImportedImage>>,issues?:Record<string,string>) {
  frontendImages = {...stockImages}
  for(const [id,asset] of Object.entries(assets)){
    if(!asset)continue
    frontendImages[id as ImageId]={...asset,entry:id,issue:issues?.[id],embeddedMask:null,compression:0}
  }
}
export const frontendMasks = resources.masks
export const maskField = "image.mask"
export const imageSource="image.source"
const resourceFields = new Set<string>([imageSource, maskField, "state.selected.image.source","button.art", frameTexture,"meter.trackImage","meter.fillImage","meter.thumbImage",
  ...toggleImageFields,
  ...appearanceStates.flatMap(({id})=>[stateField(id,"button.art"),stateField(id,"image.mask"),stateField(id,frameTexture)]), ...Object.values(resources.owners)
  .flatMap(owner=>owner.field?[owner.field]:[])])

export function isImageResourceField(field:string|undefined):field is ImageResourceField {
  return field!==undefined && resourceFields.has(field)
}

export function imageOwner(owner: string, baseline?:ImageResourceValues): OwnerImage | undefined {
  if(baseline && Object.hasOwn(baseline,imageSource))return {field:imageSource,image:baseline[imageSource] as ImageId|null}
  return Object.hasOwn(resources.owners, owner)
    ? resources.owners[owner as keyof typeof resources.owners] as OwnerImage
    : undefined
}

export function resolveImage(owner: string, overrides?: ImageResourceValues, baseline?:ImageResourceValues): ImageSelection | undefined {
  const stock = imageOwner(owner,baseline)
  if (!stock) return
  const image = stock.field && overrides && Object.hasOwn(overrides,stock.field)?overrides[stock.field] as ImageId|null:stock.image
  if(!image)return
  const mask = overrides?.[maskField]
  const originalMask=stock.field===imageSource?baseline?.[maskField]??null:stockImages[stock.image as keyof typeof stockImages].embeddedMask
  return {image, mask: (mask === undefined ? originalMask : mask) as MaskId|null}
}

export function imageMaskError(image: ImageId, mask: MaskId | null) {
  if (mask === null) return null
  const source = frontendImages[image], carrier = stockImages[frontendMasks[mask].carrier as keyof typeof stockImages]
  return source.width === carrier.width && source.height === carrier.height
    ? null : "The mask must match the source raster dimensions."
}

export function imageRepeatable({image,mask}: ImageSelection) {
  return frontendImages[image].repeatable && mask===null
}

export const imageTileError="Tile requires a repeatable image without a mask."
export const imageWrapError="Wrap requires a repeatable image without a mask."
