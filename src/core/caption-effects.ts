import {textBackground,textBackgroundOnly,textOutlineWidth,textShadowOffset} from "./caption-typography"
import {headingShadowColour,textBackgroundColour,textOutlineColour,textShadowColour,fieldState} from "./menu-appearance"
import {headingShadowX,headingShadowY} from "./menu-caption"

export const captionEffectSwitches=[
  {field:textBackground,label:"Text Background"},
  {field:textBackgroundOnly,label:"Background Behind Text Only",requires:textBackground},
] as const
export const captionEffectNumbers=[
  {field:textShadowOffset,label:"Drop Shadow Offset",step:1},
  {field:textOutlineWidth,label:"Outline Width",step:0.25},
] as const
export const headingPassOffsets=[
  {field:headingShadowX,label:"Heading Shadow X",step:0.01},
  {field:headingShadowY,label:"Heading Shadow Y",step:0.01},
] as const
export const captionEffectColours=[
  {field:textBackgroundColour,label:"Text Background Colour",requires:textBackground},
  {field:textShadowColour,label:"Shadow Colour",requires:textShadowOffset},
  {field:textOutlineColour,label:"Outline Colour",requires:textOutlineWidth},
] as const
export type CaptionEffectNumber=(typeof captionEffectNumbers|typeof captionEffectSwitches|typeof headingPassOffsets)[number]["field"]
export function isCaptionEffectNumber(field:string):field is CaptionEffectNumber {
  return [...captionEffectNumbers,...captionEffectSwitches,...headingPassOffsets].some(item=>item.field===field)
}
export function isCaptionEffect(field:string) {
  return isCaptionEffectNumber(field) || field===headingShadowColour ||
    captionEffectColours.some(item=>field===item.field || fieldState(field,item.field))
}
