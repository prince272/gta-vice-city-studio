import presets from "../../resources/catalogue/preview-sizes.json" with {type:"json"}

export type PreviewFrame = {width:number;height:number}
export type PreviewSize = keyof typeof presets | PreviewFrame
export const previewFrameLimits={minWidth:320,minHeight:240,maxSide:4096,maxPixels:4096*2160}

export function validPreviewFrame(value:unknown):value is PreviewFrame {
  if(!value || typeof value!=="object" || !("width" in value) || !("height" in value))return false
  const {width,height}=value
  const {minWidth,minHeight,maxSide,maxPixels}=previewFrameLimits
  return typeof width==="number" && Number.isInteger(width) && width>=minWidth && width<=maxSide &&
    typeof height==="number" && Number.isInteger(height) && height>=minHeight && height<=maxSide && width*height<=maxPixels
}

export function readPreviewSize(value:unknown):PreviewSize {
  if(typeof value==="string" && Object.hasOwn(presets,value))return value as keyof typeof presets
  if(validPreviewFrame(value))return {width:value.width,height:value.height}
  return "standard"
}

export function previewFrame(value:PreviewSize):PreviewFrame {
  return typeof value==="string"?presets[value]:value
}
