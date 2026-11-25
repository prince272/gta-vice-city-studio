export interface GameDictionary {
  id: string
  normalizedId: string
  filename: string
  name: string
  size: number
  sha256: string
  tables: number
  strings: Record<string,string>
}

export interface GameTextInventory {
  languages: GameDictionary[]
  diagnostics: {filename:string;message:string}[]
}

export const defaultGameLanguage = "american"

export function gameLanguage(inventory:GameTextInventory, saved:string) {
  const languages=inventory.languages
  const selected=languages.find(language=>language.id.toLowerCase()===saved.toLowerCase())
  const english=languages.find(language=>language.id.toLowerCase()===defaultGameLanguage)
  return {selected, effective:selected??english??languages[0]}
}

export interface DictionaryAsset {
  path:string
  filename:string
  dictionary?:GameDictionary
  error?:string
}

export function dictionaryAssets(inventory:GameTextInventory):DictionaryAsset[] {
  return [
    ...inventory.languages.map(dictionary=>({path:"TEXT/"+dictionary.filename,filename:dictionary.filename,dictionary})),
    ...inventory.diagnostics.map(({filename,message})=>({path:"TEXT/"+filename,filename,error:message})),
  ].sort((a,b)=>a.filename.localeCompare(b.filename))
}

export function dictionaryUses(asset:DictionaryAsset,inventory:GameTextInventory,saved:string,englishDigest:string){
  const uses:string[]=[]
  const id=asset.filename.replace(/\.gxt$/i,"").toLowerCase()
  if(id===saved.toLowerCase())uses.push("Game Language · selected")
  if(asset.dictionary && gameLanguage(inventory,saved).effective===asset.dictionary)uses.push("Design game text · active")
  if(id===defaultGameLanguage && asset.dictionary?.sha256===englishDigest)uses.push("English caption fallback")
  return uses
}
