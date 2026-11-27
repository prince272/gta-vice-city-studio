import { useRef, useState, type ComponentProps } from "react"
import { ListFilter, Search, X } from "lucide-react"
import {DropdownMenu,DropdownMenuContent,DropdownMenuRadioGroup,DropdownMenuRadioItem,DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {assetFilters,assetMatcher,indexedUsage,type AssetFilter} from "../../core/asset-search"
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

type BrowserProps = Omit<ComponentProps<typeof ImageAssets>, "matches" | "usage" | "sourceOnScreen"> &
  Pick<ComponentProps<typeof FontAssets>, "faces" | "error" | "ownerName"> & {
    inventory:GameTextInventory;englishDigest:string;stageTarget:boolean;screen:string
    ownerInfo:Parameters<typeof indexedUsage>[2];screenImages:ReadonlySet<string>;screenLanguages:()=>ReadonlySet<string>
  }

export function AssetsBrowser({faces,error,ownerName,ownerInfo,screen,screenImages,screenLanguages,inventory,englishDigest,stageTarget,...images}: BrowserProps) {
  const [query, setQuery] = useState("")
  const [filter,setFilter]=useState<AssetFilter>("All Assets")
  const matches=assetMatcher(query,filter)
  const usage=(uses:Parameters<typeof indexedUsage>[0])=>indexedUsage(uses,screen,ownerInfo)
  const input = useRef<HTMLInputElement>(null)
  return <div className="flex h-full min-h-0 min-w-0 flex-col">
    <div className="m-2">
      <InputGroup>
        <InputGroupInput ref={input} aria-label="Search Assets" placeholder="Search Assets"
          value={query} onChange={event => setQuery(event.target.value)}/>
        <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon>
        <InputGroupAddon align="inline-end">
          {query && <InputGroupButton aria-label="Clear asset search" onClick={() => {
            setQuery("")
            input.current?.focus()
          }}><X/></InputGroupButton>}
          <DropdownMenu><DropdownMenuTrigger render={<InputGroupButton size="icon-xs" aria-label="Filter assets"
            title={filter} variant={filter==="All Assets"?"ghost":"secondary"}/>}>
            <ListFilter/>
          </DropdownMenuTrigger><DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuRadioGroup value={filter} onValueChange={value=>{
              const choice=assetFilters.find(item=>item===value)
              if(choice)setFilter(choice)
            }}>{assetFilters.map(item=><DropdownMenuRadioItem key={item} value={item} closeOnClick
              disabled={item==="Used on Current Screen" && !screen}>{item}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
          </DropdownMenuContent></DropdownMenu>
        </InputGroupAddon>
      </InputGroup>
    </div>
    <ScrollArea className="min-h-0 flex-1">
      <ImageAssets {...images} matches={matches} usage={usage} sourceOnScreen={screenImages}/>
      <SplashAssets outroImage={images.saved.outroImage} disabled={images.disabled}
        useImage={stageTarget?value=>images.edit({command:"set",element:outroArt,field:outroImageField,value}):undefined} matches={matches} screen={screen} identity={images.identity} inspect={images.inspect} selection={images.selection} properties={images.properties}/>
      <DictionaryAssets savedLanguageId={images.saved.languageId} englishDigest={englishDigest} matches={matches}
        screenLanguages={filter==="Used on Current Screen"?screenLanguages():new Set()} inventory={inventory}
        inspect={images.inspect} selection={images.selection} properties={images.properties}/>
      <FontAssets saved={images.saved} ownerName={ownerName} identity={images.identity} faces={faces} error={error} matches={matches} usage={usage}
        inspect={images.inspect} selection={images.selection} properties={images.properties}/>
    </ScrollArea>
  </div>
}

