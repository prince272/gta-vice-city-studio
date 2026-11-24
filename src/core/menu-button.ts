import appearance from "../../resources/catalogue/main-menu-appearance.json"
import {frontendImages,type ButtonImageField,type ImageId,type ImageSelection,type MaskId} from "./image-resources"
import {appearanceStates,fieldState,isSharedButtonColour,stateField,type SharedButtonColour,type StateField} from "./menu-appearance"

export const buttonAppearance=appearance.button
export const buttonNumbers=buttonAppearance.numbers
export type ButtonNumberField=keyof typeof buttonNumbers
export type ButtonOptionsField=keyof typeof buttonAppearance.options
export type ButtonStateNumber = StateField<"surface.fill"|"surface.opacity">
export type ButtonResourceField = ButtonImageField | StateField<ButtonImageField>
export type SharedButtonField = ButtonNumberField | ButtonStateNumber | ButtonResourceField | SharedButtonColour
const buttonStateNumbers=appearanceStates.flatMap(({id})=>[stateField(id,"surface.fill"),stateField(id,"surface.opacity")])
export function isButtonResource(field:string):field is ButtonResourceField {
  return field==="button.art" || field==="surface.backImage" || !!fieldState(field,"button.art") || !!fieldState(field,"surface.backImage")
}
export function isButtonArtworkField(field:string) {
  return field==="button.art" || field==="button.arrange" || field==="button.gap" || field==="image.tint" ||
    !!fieldState(field,"button.art") || !!fieldState(field,"image.tint")
}
export function isSharedButtonField(field:string):field is SharedButtonField {
  return Object.hasOwn(buttonNumbers,field) || buttonStateNumbers.some(key=>key===field) ||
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
