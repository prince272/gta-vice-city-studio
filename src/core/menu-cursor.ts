import appearance from "../../resources/catalogue/main-menu-appearance.json"
import type { ImageSelection } from "./image-resources"
import type { Rgba8 } from "./menu-appearance"
import type { Point, LayoutSize, ImageLayout } from "./menu-document"

const catalogue = appearance.cursor
export const mainCursor = catalogue.owner
export const mainCursorSprite = catalogue.sprite
export const mainCursorShadow = catalogue.shadow
export const cursorNumbers = catalogue.numbers
export const cursorSpriteNumbers = catalogue.spriteNumbers
export const cursorShadowNumbers = catalogue.shadowNumbers
export const cursorGeometryPresentation = catalogue.geometryPresentation
export function cursorAxes<Field extends string>(fields: Record<Field, {label: string; marker: string}>) {
  return (Object.keys(fields) as Field[]).map(field => ({field, ...fields[field]}))
}
export const cursorColours = catalogue.colours
export const cursorWidth = "sp.cursor.width"
export const cursorHeight = "sp.cursor.height"
export const cursorHotspotX = "sp.cursor.hotX"
export const cursorHotspotY = "sp.cursor.hotY"
export const cursorShadowX = "sp.cursor.shadowX"
export const cursorShadowY = "sp.cursor.shadowY"
export const cursorTint = "sp.cursor.tint"
export const cursorShadowTint = "sp.cursor.shadow"
export const cursorVisible = "runtime.visible"
export const cursorCondition = "runtime.condition"
export const settledCursorCondition = catalogue.settledCondition as "menu.settled"

export function cursorGeometryError(values: Record<string, number | undefined>) {
  const effective = (field: keyof typeof cursorNumbers) => values[field] ?? cursorNumbers[field].original
  if (effective(cursorHotspotX) > effective(cursorWidth)) return "Hotspot X must fit within Cursor Width."
  if (effective(cursorHotspotY) > effective(cursorHeight)) return "Hotspot Y must fit within Cursor Height."
  return null
}

export type CursorAppearance = {
  pointer: Point | null
  shown: boolean
  size: LayoutSize
  hotspot: Point
  offset: Point
  resource: ImageSelection
  sprite: {tint: Rgba8; opacity: number; layout:ImageLayout}
  shadow: {tint: Rgba8; opacity: number; layout:ImageLayout}
}

export function cursorRectangles(pointer: Point, {size, hotspot, offset}: CursorAppearance, scaleX: number, scaleY: number) {
  const x = pointer.x - hotspot.x * scaleX
  const y = pointer.y - hotspot.y * scaleY
  return {
    size: {width: size.width * scaleX, height: size.height * scaleY},
    sprite: {x, y},
    shadow: {x: x + offset.x * scaleX, y: y + offset.y * scaleY},
  }
}
