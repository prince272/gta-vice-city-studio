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
