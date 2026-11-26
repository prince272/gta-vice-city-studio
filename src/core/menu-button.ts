import {frameUvFields,frameUvs,spriteUvBias,spriteUvNumbers,spriteUvValues,type FrameNumbers} from "./menu-frame"
import appearance from "../../resources/catalogue/main-menu-appearance.json"
import {frontendImages,imageRepeatable,type ButtonImageField,type ImageResourceValues,type ImageId,type ImageSelection,type MaskId} from "./image-resources"
import {appearanceStates,appearanceSamples,resolveStateField,sampleLayers,type AppearanceState,fieldState,isSharedButtonColour,stateField,type SharedButtonColour,type StateField} from "./menu-appearance"

export const buttonAppearance=appearance.button
export const buttonNumbers=buttonAppearance.numbers
export type ButtonNumberField=keyof typeof buttonNumbers
export type ButtonOptionsField=keyof typeof buttonAppearance.options
export type ButtonStateNumber = StateField<"surface.fill"|"surface.opacity">
export type ButtonResourceField = ButtonImageField | StateField<ButtonImageField>
export const buttonImageLayoutFields=["image.fit","image.alignX","image.alignY","image.cropX","image.cropY","image.cropWidth","image.cropHeight"] as const
export function isButtonImageLayoutField(field:string){return buttonImageLayoutFields.some(key=>key===field)}
export type ButtonSamplerField = (typeof buttonImageLayoutFields)[number] | "image.filter" | "image.address" | Extract<keyof typeof appearance.imageGeometry.sharedFields,`uv.${string}`>
export type SharedButtonField = ButtonSamplerField | ButtonNumberField | ButtonStateNumber | ButtonResourceField | SharedButtonColour
const buttonStateNumbers=appearanceStates.flatMap(({id})=>[stateField(id,"surface.fill"),stateField(id,"surface.opacity")])
export function isButtonResource(field:string):field is ButtonResourceField {
  return isButtonMaskField(field) || field==="button.art" || field==="surface.backImage" || !!fieldState(field,"button.art") || !!fieldState(field,"surface.backImage")
}
export function isButtonMaskField(field:string){return field==="image.mask" || !!fieldState(field,"image.mask")}
export function isButtonArtworkField(field:string) {
  return isButtonMaskField(field) || isButtonImageLayoutField(field) || frameUvFields.includes(field) || field==="image.filter" || field==="image.address" || field==="button.art" || field==="button.arrange" || field==="button.gap" || field==="image.tint" ||
    !!fieldState(field,"button.art") || !!fieldState(field,"image.tint")
}
export function isSharedButtonField(field:string):field is SharedButtonField {
  return isButtonImageLayoutField(field) || frameUvFields.includes(field) || field==="image.filter" || field==="image.address" || Object.hasOwn(buttonNumbers,field) || buttonStateNumbers.some(key=>key===field) ||
    isButtonResource(field) || isSharedButtonColour(field)
}
export enum ButtonTreatment { Transparent, Flat, Filled }
export enum ButtonArrangement { Before, After, Above, Below, Overlay }
export enum ButtonTransition { Immediate, Fade, Scale }
export enum ButtonEasing { Linear, EaseInOut }

export function buttonOptions(field:ButtonOptionsField) {
  return buttonAppearance.options[field].map((label,value)=>({label,value}))
}

export function buttonImage(image:ImageId|null):ImageSelection|undefined {
  if(image)return {image,mask:frontendImages[image].embeddedMask as MaskId|null}
}

export function buttonCoordinatesOutsideClamp(original:FrameNumbers,values:FrameNumbers){
  return frameUvFields.some(field=>{
    const uv=values[field]??original[field]
    return uv!==undefined && (uv<0 || uv>1) && (values[field]!==undefined || uv!==spriteUvNumbers[field].original)
  })
}

export function buttonArtworkMapping(original:FrameNumbers,values:FrameNumbers) {
  const coordinates=spriteUvValues(original,values,0)
  // Keep the native scaling path for both historical sprite UVs and the new unit quad.
  for(const bias of [0,spriteUvBias]){
    if(frameUvFields.every(field=>coordinates[field]===spriteUvNumbers[field].original-spriteUvBias+bias))return {uvBias:bias}
  }
  return {uvs:frameUvs(coordinates)}
}

export const buttonWrapError="Wrap requires a repeatable, unmasked Button Image in every state."
export type ButtonArtworkReference={image:ImageId|null;mask:MaskId|null}
export function buttonArtworkReference(values:ImageResourceValues,active:readonly AppearanceState[],original?:ImageResourceValues):ButtonArtworkReference{
  const image=resolveStateField<ImageId|MaskId|null>(null,"button.art",values,active,original) as ImageId|null
  const embedded=image?frontendImages[image].embeddedMask as MaskId|null:null
  return {image,mask:resolveStateField<ImageId|MaskId|null>(embedded,"image.mask",values,active,original) as MaskId|null}
}
export function buttonReferences(values:ImageResourceValues,original?:ImageResourceValues){
  return appearanceSamples.map(({id})=>({...buttonArtworkReference(values,sampleLayers(id),original),
    explicitMask:id==="normal" || Object.hasOwn(values,stateField(id,"image.mask")) || Object.hasOwn(original??{},stateField(id,"image.mask"))}))
}
export function buttonSampler(references:ButtonArtworkReference[]){
  const assigned=references.filter((ref):ref is ImageSelection=>!!ref.image)
  if(!assigned.length)return
  const repeatable=assigned.every(imageRepeatable)
  return {tileError:repeatable?null:"Tile requires a repeatable, unmasked Button Image in every state.",clampError:null,wrapError:repeatable?null:buttonWrapError}
}

export function buttonImageWrapError(fields:ImageResourceValues,original?:ImageResourceValues){
  const sampler=buttonSampler(buttonReferences(fields,original))
  return sampler?sampler.wrapError:"Choose Clamp before clearing the last Button Image used by Wrap."
}

type Size={width:number;height:number}
type Box=Size & {left:number;top:number}

export function buttonArtworkSize(image:ImageSelection|undefined,caption:Size) {
  if(!image)return {width:0,height:0}
  const {width,height}=frontendImages[image.image]
  const scale=Math.min(1,Math.max(caption.height,16)/Math.max(width,height))
  return {width:width*scale,height:height*scale}
}

export function buttonContentSize(caption:Size,artwork:Size,arrangement:ButtonArrangement,gap:number):Size {
  if(!artwork.width)return caption
  if(arrangement===ButtonArrangement.Before || arrangement===ButtonArrangement.After)
    return {width:caption.width+gap+artwork.width,height:Math.max(caption.height,artwork.height)}
  if(arrangement===ButtonArrangement.Above || arrangement===ButtonArrangement.Below)
    return {width:Math.max(caption.width,artwork.width),height:caption.height+gap+artwork.height}
  return {width:Math.max(caption.width,artwork.width),height:Math.max(caption.height,artwork.height)}
}

/** Reserve enough content space for every state without moving the hit area on hover or press. */
export function buttonContentEnvelope(caption:Size,images:readonly ImageId[],arrangement:ButtonArrangement,gap:number):Size {
  let width=caption.width, height=caption.height
  for(const image of images){
    const content=buttonContentSize(caption,buttonArtworkSize(buttonImage(image),caption),arrangement,gap)
    width=Math.max(width,content.width)
    height=Math.max(height,content.height)
  }
  return {width,height}
}

export function arrangeButtonContent(box:Box,artwork:Size,arrangement:ButtonArrangement,gap:number,align:number) {
  const text={...box}
  const image={...artwork,left:box.left+(box.width-artwork.width)*align,top:box.top+(box.height-artwork.height)/2}
  if(arrangement===ButtonArrangement.Before || arrangement===ButtonArrangement.After){
    text.width=Math.max(0,box.width-artwork.width-gap)
    if(arrangement===ButtonArrangement.Before){
      image.left=box.left
      text.left+=artwork.width+gap
    }else image.left=box.left+box.width-artwork.width
  }else if(arrangement===ButtonArrangement.Above || arrangement===ButtonArrangement.Below){
    text.height=Math.max(0,box.height-artwork.height-gap)
    if(arrangement===ButtonArrangement.Above){
      image.top=box.top
      text.top+=artwork.height+gap
    }else image.top=box.top+box.height-artwork.height
  }
  return {text:{...text,anchorX:text.left+text.width*align},image}
}

export function buttonTransitionPhase(start:number,now:number,duration:number,easing:ButtonEasing) {
  const t=duration===0?1:Math.max(0,Math.min(1,(now-start)/duration))
  return easing===ButtonEasing.Linear?t:t*t*(3-2*t)
}
