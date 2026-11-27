export type MissionTables=Readonly<Record<string,Readonly<Record<string,string>>>>
export interface GameDictionary {
  id: string
  normalizedId: string
  filename: string
  name: string
  size: number
  sha256: string
  tables: number
  strings: Record<string,string>
  missionTables?:MissionTables
}

/** CText::Get consults MAIN first and then only the currently loaded mission. */
export function gameString(key:string,main:Readonly<Record<string,string>>,missions?:MissionTables,mission?:string) {
  if(Object.hasOwn(main,key))return {text:main[key],table:"MAIN"}
  const scoped=mission && missions && Object.hasOwn(missions,mission)?missions[mission]:undefined
  if(mission && scoped && Object.hasOwn(scoped,key))return {text:scoped[key],table:mission}
}

export interface GameTextInventory {
  languages: GameDictionary[]
  diagnostics: {filename:string;message:string;normalizedId?:string}[]
}

export const defaultGameLanguage = "american"

export function gameLanguage(inventory:GameTextInventory, savedId:string) {
  const languages=inventory.languages
  const selected=languages.find(language=>language.normalizedId===savedId)
  const english=languages.find(language=>language.normalizedId===defaultGameLanguage)
  return {selected, effective:selected??english??languages[0]}
}

export interface DictionaryAsset {
  path:string
  filename:string
  normalizedId?:string
  dictionary?:GameDictionary
  error?:string
}

export function dictionaryAssets(inventory:GameTextInventory):DictionaryAsset[] {
  return [
    ...inventory.languages.map(dictionary=>({path:"TEXT/"+dictionary.filename,filename:dictionary.filename,normalizedId:dictionary.normalizedId,dictionary})),
    ...inventory.diagnostics.map(({filename,message,normalizedId})=>({path:"TEXT/"+filename,filename,normalizedId,error:message})),
  ].sort((a,b)=>a.filename.localeCompare(b.filename))
}

export function dictionaryUses(asset:DictionaryAsset,inventory:GameTextInventory,savedId:string,englishDigest:string){
  const uses:string[]=[]
  if(asset.normalizedId===savedId)uses.push("Game Language · selected")
  if(asset.dictionary && gameLanguage(inventory,savedId).effective===asset.dictionary)uses.push("Design game text · active")
  if(asset.normalizedId===defaultGameLanguage && asset.dictionary?.sha256===englishDigest)uses.push("English caption fallback")
  return uses
}
