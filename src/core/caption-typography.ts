import {headingNumberFields, type CaptionValues} from "./menu-caption"

export const textAlign = "text.align"
export const wrapRule = "text.wrapRule"
export const charSpace = "text.charSpace"
export const proportionalSpacing = "text.proportional"
export const lineHeight = "text.lineHeight"
export const lineSpace = "text.lineSpace"
export const slant = "text.slant"
export const slantRefX = "text.slantRefX"
export const slantRefY = "text.slantRefY"
export const textBackground = "text.background"
export const textBackgroundOnly = "text.backgroundOnly"
export const textShadowOffset = "text.shadowOffset"
export const textOutlineWidth = "text.outlineWidth"
export enum TextAlign { Left, Center, Right }
export enum TextWrap { NoWrap, Wrap, Ellipsis }

export const textAlignOptions = [
  {value:TextAlign.Left,label:"Left"},
  {value:TextAlign.Center,label:"Center"},
  {value:TextAlign.Right,label:"Right"},
]
export const textWrapOptions = [
  {value:TextWrap.NoWrap,label:"No Wrap"},
  {value:TextWrap.Wrap,label:"Wrap"},
  {value:TextWrap.Ellipsis,label:"Ellipsis"},
]
export const wrapBounds = [
  {field:"text.wrapLeftPath",label:"Left Text Wrap Edge"},
  {field:"text.wrapCenter",label:"Centered Text Width"},
  {field:"text.wrapRightPath",label:"Right Text Wrap Edge"},
] as const
export const spacingFields = [
  {field:charSpace,label:"Character Spacing",step:0.1},
  {field:lineHeight,label:"Line Height",step:0.25},
  {field:lineSpace,label:"Line Spacing",step:0.1},
  {field:slant,label:"Slant",step:0.01},
] as const
export const selectionCaptionMetrics = [
  {field:"text.size",label:"Font Size",step:0.25},
  {field:"text.scaleX",label:"Horizontal Font Scale",step:0.01},
  {field:"text.scaleY",label:"Vertical Font Scale",step:0.01},
  ...spacingFields,
] as const
export const slantReferences = [
  {field:slantRefX,label:"Slant Reference X",step:0.01},
  {field:slantRefY,label:"Slant Reference Y",step:0.01},
] as const
type NumericField = (typeof wrapBounds | typeof spacingFields | typeof slantReferences)[number]["field"]
export type TypographyField = NumericField | typeof textAlign | typeof wrapRule | typeof proportionalSpacing | typeof textBackground |
  typeof textBackgroundOnly | typeof textShadowOffset | typeof textOutlineWidth
export const captionTypographyFields = [
  textAlign,wrapRule,proportionalSpacing,...wrapBounds.map(({field})=>field),...spacingFields.map(({field})=>field),
  ...slantReferences.map(({field})=>field),textBackground,textBackgroundOnly,textShadowOffset,textOutlineWidth,"text.scaleY",
] as const
export const captionTypographyNumbers = Object.fromEntries(captionTypographyFields.map(field=>[field,headingNumberFields[field]]))

export function usesAuthoredCaptionTypography(original:CaptionValues, values?:CaptionValues, instance=false,sourceKey?:string) {
  const mode=values?.["text.mode"]??original["text.mode"]
  if(mode==="literal" || mode==="formatted")return true
  const key=values?.["text.key"]??original["text.key"]
  return mode==="gxt" && (sourceKey?!!key && key!==sourceKey:instance || !!key && key!==original["text.key"])
}

export function typographyValue(field:TypographyField, values?:Record<string,number>, originals?:Record<string,number>) {
  return values?.[field]??originals?.[field]??headingNumberFields[field].original
}

export type CaptionTypography = {
  align:TextAlign
  wrapping:TextWrap
  bound:number
  characterSpacing:number
  proportional:boolean
  lineHeight:number
  lineSpacing:number
  slant:number
  referenceX:number
  referenceY:number
}

export function captionTypography(values:Record<string,number>|undefined, originals?:Record<string,number>):CaptionTypography {
  const get=(field:TypographyField)=>typographyValue(field,values,originals)
  const align=get(textAlign) as TextAlign
  return {align,wrapping:get(wrapRule),bound:get(wrapBounds[align].field),
    characterSpacing:get(charSpace),proportional:get(proportionalSpacing)===1,
    lineHeight:get(lineHeight),lineSpacing:get(lineSpace),
    slant:get(slant),referenceX:get(slantRefX),referenceY:get(slantRefY)}
}

export function captionLineAdvance(size:number, scaleY:number, height:number, spacing:number) {
  return (height || size*scaleY)+spacing
}

export function lineSpacingError(size:number, scaleY:number, spacing:number, height=0) {
  return captionLineAdvance(size,scaleY,height,spacing)>0 ? null :
    "Line Height and Line Spacing must leave a positive distance between baselines."
}

export function alignmentFraction(align:TextAlign) {
  return align/2
}
