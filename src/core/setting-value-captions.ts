import options from "../../resources/catalogue/setting-value-captions.json" with {type:"json"}
import text from "../../resources/catalogue/standard-menu-text.json" with {type:"json"}

type LabelSpec={key:string;field:string;label:string}
const roles:Readonly<Record<string,string>>=text.owners
const choices:Readonly<Record<string,readonly LabelSpec[]>>=options.choices
const toggles=new Set(options.toggleOwners.filter(owner=>roles[owner]==="setting-value"))
export const togglePresentation="toggle.presentation"
export const toggleSpec=options.presentation
export const valueLayoutFields=options.layout
export type ValueLayoutField=keyof typeof valueLayoutFields
export const isValueLayoutField=(field:string|undefined):field is ValueLayoutField=>!!field && Object.hasOwn(valueLayoutFields,field)
export function valueLayoutSpecs(owner:string):Record<string,(typeof valueLayoutFields)[ValueLayoutField]>{
  if(roles[owner]==="setting-value")return valueLayoutFields
  if(roles[owner]==="slot-date")return {"value.align":valueLayoutFields["value.align"]}
  return {}
}
export const toggleImages=options.images
export type ToggleImage=keyof typeof toggleImages
export const toggleImageFields=Object.keys(toggleImages) as ToggleImage[]
export const isToggleImage=(field:string|undefined):field is ToggleImage=>!!field && Object.hasOwn(toggleImages,field)
export const toggleRow=(id:string)=>toggles.has(id+"/value")?id:id.endsWith("/value") && toggles.has(id)?id.slice(0,-6):undefined
export const incompleteToggleImages="Choose both a Checked Image and an Unchecked Image for State Images."

export function settingCaptionLabels(owner:string){
  const value=owner.endsWith("/value")?owner:owner+"/value"
  if(roles[value]!=="setting-value")return []
  return (choices[value]??(toggles.has(value)?options.toggle:[])).map(spec=>({...spec,owner:value+"/caption/"+spec.key}))
}
export function settingCaptionParts(screen:string){
  return Object.entries(roles).filter(([owner,role])=>role==="setting-value" && owner.startsWith(screen+"/"))
    .flatMap(([value])=>settingCaptionLabels(value).map(spec=>({path:spec.owner.slice(screen.length+1),
      parent:value.slice(screen.length+1),name:spec.label,type:"Text",role:"Setting option label",source:spec.key})))
}
export const settingCaptionParents=new Map<string,string>()
for(const owner of Object.keys(roles)){
  if(!owner.endsWith("/value"))continue
  const labels=settingCaptionLabels(owner)
  if(roles[owner]!=="setting-value")continue
  const row=owner.slice(0,-6)
  settingCaptionParents.set(row,row.split("/")[0])
  settingCaptionParents.set(owner,row)
  for(const label of labels)settingCaptionParents.set(label.owner,owner)
}
