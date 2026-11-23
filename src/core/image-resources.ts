import resources from "../../resources/catalogue/frontend-image-resources.json"
import {frameTexture} from "./menu-frame"

export type ImageId = keyof typeof resources.images
export type MaskId = keyof typeof resources.masks
export type ImageResourceField = "sp.backdrop.image.texture" | "sp.menu.logo.texture" | "sp.cursor.image.texture" | "image.mask" | typeof frameTexture
export type ImageResourceValues = Partial<Record<ImageResourceField, ImageId | MaskId | null>>
export type ImageSelection = {image: ImageId; mask: MaskId | null}
type OwnerImage = {image: ImageId; field: Exclude<ImageResourceField, "image.mask"> | null}

export const frontendDictionary = resources.dictionary
export const frontendImages = resources.images
export const frontendMasks = resources.masks
export const maskField = "image.mask"
const resourceFields = new Set<string>([maskField, frameTexture, ...Object.values(resources.owners)
  .flatMap(owner=>owner.field?[owner.field]:[])])

export function isImageResourceField(field:string|undefined):field is ImageResourceField {
  return field!==undefined && resourceFields.has(field)
}

export function imageOwner(owner: string): OwnerImage | undefined {
  return Object.hasOwn(resources.owners, owner)
    ? resources.owners[owner as keyof typeof resources.owners] as OwnerImage
    : undefined
}

export function resolveImage(owner: string, overrides?: ImageResourceValues): ImageSelection | undefined {
  const stock = imageOwner(owner)
  if (!stock) return
  const image = stock.field ? (overrides?.[stock.field] as ImageId | undefined) ?? stock.image : stock.image
  const mask = overrides?.[maskField]
  return {image, mask: mask === undefined ? frontendImages[stock.image].embeddedMask as MaskId | null : mask as MaskId | null}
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
