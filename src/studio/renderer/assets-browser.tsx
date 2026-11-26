import { useRef, useState, type ComponentProps } from "react"
import { Search, X } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ImageAssets } from "./image-assets"
import { SplashAssets } from "./splash-assets"
import { DictionaryAssets } from "./dictionary-assets"
import {outroArt,outroImageField} from "../../core/outro-stage"
import type {GameTextInventory} from "../../core/game-text"
import { FontAssets } from "./font-assets"

export type AssetSelection = {kind:"image" | "mask" | "font" | "dictionary" | "splash"; id:string}
export type AssetInspection = {
  selection?: AssetSelection
  inspect: (asset:AssetSelection)=>void
  properties: HTMLDivElement | null
}

type BrowserProps = Omit<ComponentProps<typeof ImageAssets>, "query"> &
  Pick<ComponentProps<typeof FontAssets>, "faces" | "error" | "ownerName"> & {inventory:GameTextInventory;englishDigest:string;stageTarget:boolean}

export function AssetsBrowser({faces, error, ownerName, inventory, englishDigest, stageTarget, ...images}: BrowserProps) {
  const [query, setQuery] = useState("")
  const input = useRef<HTMLInputElement>(null)
  return <div className="flex h-full min-h-0 min-w-0 flex-col">
    <div className="m-2">
      <InputGroup>
        <InputGroupInput ref={input} aria-label="Search Assets" placeholder="Search Assets"
          value={query} onChange={event => setQuery(event.target.value)}/>
        <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon>
        {query && <InputGroupAddon align="inline-end">
          <InputGroupButton aria-label="Clear asset search" onClick={() => {
            setQuery("")
            input.current?.focus()
          }}><X/></InputGroupButton>
        </InputGroupAddon>}
      </InputGroup>
    </div>
    <ScrollArea className="min-h-0 flex-1">
      <ImageAssets {...images} query={query}/>
      <SplashAssets outroImage={images.saved.outroImage} disabled={images.disabled}
        useImage={stageTarget?value=>images.edit({command:"set",element:outroArt,field:outroImageField,value}):undefined} query={query} identity={images.identity} inspect={images.inspect} selection={images.selection} properties={images.properties}/>
      <DictionaryAssets savedLanguageId={images.saved.languageId} englishDigest={englishDigest} query={query} inventory={inventory} inspect={images.inspect} selection={images.selection} properties={images.properties}/>
      <FontAssets saved={images.saved} ownerName={ownerName} identity={images.identity} faces={faces} error={error} query={query}
        inspect={images.inspect} selection={images.selection} properties={images.properties}/>
    </ScrollArea>
  </div>
}

