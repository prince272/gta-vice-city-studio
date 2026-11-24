import resources from "../../resources/catalogue/frontend-image-resources.json"
import {frameTexture} from "./menu-frame"
import {appearanceStates,stateField,type StateField} from "./menu-appearance"

export type ImageId = keyof typeof resources.images
export type MaskId = keyof typeof resources.masks
export type ButtonImageField = "button.art" | typeof frameTexture
export type ImageResourceField = "sp.backdrop.image.texture" | "sp.menu.logo.texture" | "sp.cursor.image.texture" | "image.source" | "image.mask" |
  ButtonImageField | StateField<ButtonImageField>
export type ImageResourceValues = Partial<Record<ImageResourceField, ImageId | MaskId | null>>
export type ImageSelection = {image: ImageId; mask: MaskId | null}
type OwnerImage = {image: ImageId|null; field: Exclude<ImageResourceField, "image.mask"> | null}

export const frontendDictionary = resources.dictionary
export const frontendImages = resources.images
export const frontendMasks = resources.masks
export const maskField = "image.mask"
export const imageSource="image.source"
const resourceFields = new Set<string>([imageSource, maskField, "button.art", frameTexture,
  ...appearanceStates.flatMap(({id})=>[stateField(id,"button.art"),stateField(id,frameTexture)]), ...Object.values(resources.owners)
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
  const originalMask=stock.field===imageSource?baseline?.[maskField]??null:frontendImages[stock.image!].embeddedMask
  return {image, mask: (mask === undefined ? originalMask : mask) as MaskId|null}
}

export function imageMaskError(image: ImageId, mask: MaskId | null) {
  if (mask === null) return null
  const source = frontendImages[image], carrier = frontendImages[frontendMasks[mask].carrier as ImageId]
  return source.width === carrier.width && source.height === carrier.height
    ? null : "The mask must match the source raster dimensions."
}

export function imageRepeatable({image,mask}: ImageSelection) {
  return frontendImages[image].repeatable && mask===null
}

export const imageTileError="Tile requires a repeatable image without a mask."
export const imageWrapError="Wrap requires a repeatable image without a mask."
