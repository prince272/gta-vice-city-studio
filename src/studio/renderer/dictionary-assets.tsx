import { FileText } from "lucide-react"
import { createPortal } from "react-dom"
import { Button } from "@/components/ui/button"
import { formatStudioNumber } from "../../core/number-format"
import {SourceAssetUses} from "./source-asset-uses"
import { dictionaryUses, dictionaryAssets, type GameTextInventory } from "../../core/game-text"
import type { AssetInspection } from "./assets-browser"
import { PropertyOwner } from "./property-owner"

export function DictionaryAssets({inventory,savedLanguageId,englishDigest,matches,screenLanguages,selection,inspect,properties}:AssetInspection & {
  inventory:GameTextInventory;savedLanguageId:string;englishDigest:string;matches:import("../../core/asset-search").AssetMatch;screenLanguages:ReadonlySet<string>
}) {
  const items=dictionaryAssets(inventory)
  const selected=selection?.kind==="dictionary"?items.find(item=>item.path===selection.id):undefined
  const visible=items.filter(item=>matches({terms:[item.path,item.dictionary?.name,"GXT Game Text",item.error && "Unavailable",
    item.error,...dictionaryUses(item,inventory,savedLanguageId,englishDigest)],issue:item.error,
    onScreen:!!item.dictionary && screenLanguages.has(item.dictionary.normalizedId)}))
  return <section className="flex min-w-0 flex-col gap-2 p-2" aria-label="Game text assets">
    <h2 className="text-sm font-medium">Game Text</h2>
    {selected && properties && createPortal(<section aria-label="Selected game text" className="min-w-0 rounded-md border p-2 text-xs">
      <PropertyOwner name={selected.filename} descriptor="Game Text"/>
      <p className="break-all">{selected.path}</p>
      {selected.dictionary?<dl className="mt-2 space-y-1">
        {[
          ["Language",selected.dictionary.name],["Format","GXT"],
          ["File Size",formatStudioNumber(selected.dictionary.size)+" bytes"],
          ["Tables",formatStudioNumber(selected.dictionary.tables)],["SHA-256",selected.dictionary.sha256],
        ].map(([label,value])=><div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-all">{value}</dd></div>)}
      </dl>:<><p className="mt-2 font-medium">Unavailable</p><p>{selected.error}</p></>}
      <SourceAssetUses key={selected.path} uses={dictionaryUses(selected,inventory,savedLanguageId,englishDigest)}/>
    </section>,properties)}
    {visible.length?<ul className="grid gap-1">{visible.map(item=><li key={item.path}>
      <Button type="button" variant={item.path===selected?.path?"default":"ghost"} size="sm" className="w-full justify-start"
        aria-pressed={item.path===selected?.path} onClick={()=>inspect({kind:"dictionary",id:item.path})}>
        <FileText aria-hidden="true"/><span className="truncate">{item.filename}</span>
      </Button>
    </li>)}</ul>:<p className="text-xs text-muted-foreground">No matching dictionaries</p>}
  </section>
}
