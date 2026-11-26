import format from "../../resources/catalogue/menu-caption-format.json"
import numberFields from "../../resources/catalogue/main-menu-fields.json"
import {formatStudioNumber} from "./number-format"

export const textSize = "text.size"
export const defaultMenuFontSize = 21
export const headingShadowX = "header.passX"
export const headingShadowY = "header.passY"
export const headingNumberFields = numberFields["MENUPAGE_START_MENU/heading"]
export const headingAnchor = {right:640-headingNumberFields["layout.x"].original, top:headingNumberFields["layout.y"].original}

export type CaptionMode = "literal" | "gxt" | "formatted"
export type CaptionField = "text.mode" | "text.key" | "text.literal" | "text.formatted" | "text.fallback"
export type CaptionWordingField = Exclude<CaptionField,"text.mode">
export type CaptionContentField = "text.literal" | "text.formatted" | "text.fallback"
export type CaptionValues = Partial<Record<Exclude<CaptionField,"text.mode">,string>> & {
  "text.mode"?:CaptionMode
  "text.languageModes"?:Record<string,CaptionMode>
}
export type TranslationField = Exclude<CaptionContentField,"text.fallback">
export const translationFields = ["text.literal", "text.formatted"] as const
export function isTranslationField(field:string|undefined):field is TranslationField {
  return field==="text.literal" || field==="text.formatted"
}
export function isLocalizedCaptionField(field:string|undefined):field is TranslationField|"text.mode" {
  return field==="text.mode" || isTranslationField(field)
}
type Translation = {field:TranslationField;values:Partial<Record<TranslationField,string>>}
export type LocalizedCaption = {
  key:string
  original:{language:string;field:TranslationField;value:string}
  translations:Record<string,Translation>
}

export type CaptionFallback = {field:TranslationField;value:string;source:"english"|"original"}

type ResourceWording = {field:TranslationField;value:string;source?:"english"|"original"}

export function studioCaptionResources(captions:Record<string,LocalizedCaption>,language:string) {
  const result = new Map<string,ResourceWording>()
  for (const caption of Object.values(captions)) {
    const active = caption.translations[language]
    const variant = active ?? caption.translations.american
    if (variant) {
      const value = variant.values[variant.field]
      if (value!==undefined) result.set(caption.key,{field:variant.field,value,source:active?undefined:"english"})
    } else {
      result.set(caption.key,{...caption.original,source:"original"})
    }
  }
  return result
}

export function captionContent(mode:CaptionMode|undefined):TranslationField|undefined {
  if(mode==="literal") return "text.literal"
  if(mode==="formatted") return "text.formatted"
}

export function localizeCaption(values:CaptionValues, caption:LocalizedCaption|undefined, language:string) {
  const local={...values}
  delete local["text.languageModes"]
  const englishVariant=caption?.translations.american
  if(language!=="american") {
    const modes=values["text.languageModes"]
    if(modes && Object.hasOwn(modes,language)) local["text.mode"]=modes[language]
  }
  Object.assign(local,caption?.translations[language]?.values)
  function fallback():CaptionFallback|undefined {
    if(language!=="american" && englishVariant) {
      const field=captionContent(values["text.mode"])??englishVariant.field
      const english=englishVariant.values
      if(english[field]!==undefined)
        return {field,value:english[field],source:"english"} as const
    }
    if(caption && caption.original.language!==language)
      return {...caption.original,source:"original"} as const
  }
  return {local,fallback}
}
export type CaptionTreatment={"text.caption"?:LocalizedCaption}

export function projectCaptionTreatment(definition:{content?:CaptionTreatment;baselineContent?:CaptionTreatment;
    fields:Partial<Record<CaptionWordingField,string>>;baseline:Partial<Record<CaptionWordingField,string>>},language:string,change?:{field:CaptionWordingField;value?:string}){
  const layer=structuredClone(definition.content??{})
  const resources:CaptionValues={"text.key":definition.fields["text.key"],"text.fallback":definition.fields["text.fallback"]}
  if(!change)return {layer,resources}
  const {field}=change
  const baseline=definition.baselineContent
  if(field==="text.key" || field==="text.fallback"){
    resources[field]=change.value??definition.baseline[field]
  }else{
    const value=change.value??baseline?.["text.caption"]?.translations[language]?.values[field]
    if(value!==undefined){
      const caption=layer["text.caption"]??={key:"",original:baseline?.["text.caption"]?.original??{language,field,value},translations:{}}
      const variant=caption.translations[language]??={field,values:{}}
      variant.values[field]=value
      variant.field=field
    }else{
      const caption=layer["text.caption"]
      const variant=caption?.translations[language]
      if(caption && variant){
        delete variant.values[field]
        const remaining=translationFields.find(key=>variant.values[key]!==undefined)
        if(!remaining)delete caption.translations[language]
        else if(variant.field===field)variant.field=remaining
        if(!Object.keys(caption.translations).length)delete layer["text.caption"]
      }
    }
  }
  return {layer,resources}
}

export const captionLabels:Record<CaptionMode,string> = {
  literal:"Literal Text", gxt:"Game Text Resource", formatted:"Formatted Text",
}
export const captionModes = (format.modes as CaptionMode[]).map(value=>({value,label:captionLabels[value]}))
export const captionWordingFields = ["text.key","text.literal","text.formatted","text.fallback"] as const
export function isCaptionWordingField(field:string|undefined):field is CaptionWordingField {
  return captionWordingFields.some(key=>key===field)
}
export function isCaptionField(field:string|undefined):field is CaptionField {
  return field==="text.mode" || isCaptionWordingField(field)
}
const colours:Readonly<Record<string,string>> = format.colours
export type CaptionRun = {text:string;colour?:string}
export type CaptionLines = CaptionRun[][]
const encoding = new TextEncoder()
const formattingError = "Use a supported formatting code or enter ~~ for a literal tilde."

function parseCaption(value:string, formatted:boolean):CaptionLines {
  if (!formatted) return value.split("\n").map(text=>text ? [{text}] : [])
  const lines:CaptionLines = [[]]
  let colour:string|undefined
  let index=0
  function add(text:string) {
    if (!text) return
    const line=lines[lines.length-1]
    const last=line[line.length-1]
    if (last?.colour===colour && last) last.text+=text
    else line.push({text,colour})
  }
  for (let start=0; start<value.length; start=index) {
    const char=value[start]
    index=start+1
    if (char==="\n") {
      lines.push([])
    } else if (char!=="~") {
      while (index<value.length && value[index]!=="~" && value[index]!=="\n") index++
      add(value.slice(start,index))
    } else if (value[index]==="~") {
      add("~")
      index++
    } else {
      const token=value[index]
      if (value[index+1]!=="~") throw new Error(formattingError)
      if (token===format.lineBreak) lines.push([])
      else if (token===format.resetColour) colour=undefined
      else if (Object.hasOwn(colours,token)) colour=colours[token]
      else throw new Error(formattingError)
      index+=2
    }
  }
  return lines
}

export function captionError(value:string, formatted:boolean) {
  if ([...value].some(char=>char!=="\n" && /[\p{Cc}\p{Cs}]/u.test(char)))
    return "Enter text without unsupported control characters."
  if (encoding.encode(value).length>format.maxBytes)
    return "Enter at most "+formatStudioNumber(format.maxBytes)+" UTF-8 bytes."
  if (formatted) {
    try { parseCaption(value,true) }
    catch { return formattingError }
  }
  return null
}

export function resolveCaption(values:CaptionValues, dictionary:Readonly<Record<string,string>>,
                               fallback?:Readonly<Record<string,string>>, fallbackWording?:CaptionFallback,
                               studioResources?:ReadonlyMap<string,ResourceWording>) {
  const mode=values["text.mode"]??"gxt"
  const key=values["text.key"]??""
  const studio=mode==="gxt"?studioResources?.get(key):undefined
  const localized=mode==="gxt" && Object.hasOwn(dictionary,key) ? dictionary[key] : undefined
  const primary=localized!==undefined && !captionError(localized,true) ? localized : undefined
  const english=fallback && Object.hasOwn(fallback,key) ? fallback[key] : undefined
  const fromResource=primary??(english!==undefined && !captionError(english,true) ? english : undefined)
  const unavailable=mode==="gxt" && !studio && fromResource===undefined
  // A missing translation displays its source wording with its original formatting.
  const wording=mode==="gxt"?studio:fallbackWording
  const text=wording?wording.value:mode==="literal" ? values["text.literal"]??"" :
    mode==="formatted" ? values["text.formatted"]??"" : fromResource??values["text.fallback"]??""
  const lines=parseCaption(text,wording?wording.field==="text.formatted":mode!=="literal" && !unavailable)
  return {mode,key,lines,text:lines.map(line=>line.map(run=>run.text).join("")).join("\n"),unavailable,
    usedEnglishFallback:!studio && mode==="gxt" && primary===undefined && fromResource!==undefined,
    translationFallback:wording?.source}
}

export const formattedCaptionHelp = "Use ~n~ for a new line, ~~ for a tilde, and ~s~ to restore the text colour. Colour codes: "+
  Object.keys(colours).map(code=> "~"+code+"~").join(", ")+"."
