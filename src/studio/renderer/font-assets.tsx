import {useState} from "react"
import {Search} from "lucide-react"
import type {AuthoredRevision} from "../../core/menu-document"
import {createPortal} from "react-dom"
import type {AssetInspection} from "./assets-browser"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import type { StudioFontFace } from "../../core/font-resources"
import { formatStudioNumber } from "../../core/number-format"
import { FontSample } from "./font-family-picker"
import type {AssetMatch,UsageSearch} from "../../core/asset-search"
import {PropertyOwner} from "./property-owner"

export function FontAssets({matches,usage,identity,faces,error,selection,inspect,properties,saved,ownerName}:AssetInspection & {
  matches:AssetMatch;usage:UsageSearch;identity:string;faces?:StudioFontFace[];error?:string;saved:AuthoredRevision;ownerName:(id:string)=>string|undefined;
}) {
  const selectedId=selection?.kind==="font"?selection.id:undefined
  const [expanded,setExpanded]=useState<string>()
  const installed=new Map(faces?.map(face=>[face.id as string,face]))
  const unavailable=faces?Object.keys(saved.fontUses).filter(id=>!installed.has(id)):[]
  const visible=faces?.filter(face=>{
    const refs=usage(saved.fontUses[face.id]??[])
    return matches({terms:[face.family,face.style,face.id,"Studio Font",...refs.terms],onScreen:refs.onScreen})
  })
  const missing=unavailable.filter(id=>{
    const refs=usage(saved.fontUses[id])
    return matches({terms:["Unavailable font",id,...refs.terms],onScreen:refs.onScreen,issue:true})
  })
  const selected=selectedId?installed.get(selectedId):undefined
  const uses=selectedId?saved.fontUses[selectedId]??[]:[]
  const showUses=!!selectedId && expanded===selectedId
  return <section className="flex min-w-0 flex-col gap-2 p-2" aria-label="Font assets">
    <h2 className="text-sm font-medium">Fonts</h2>
    {selectedId && (selected || unavailable.includes(selectedId)) && properties && createPortal(<section aria-label="Selected font" className="min-w-0 rounded-md border p-2 text-xs">
      <PropertyOwner name={selected?`${selected.family} ${selected.style}`:"Unavailable font"} descriptor="Font"/>
      {selected?<>
        <FontSample identity={identity} face={selected}/>
        <p className="text-muted-foreground">Studio · {formatStudioNumber(selected.weight)}</p>
        {selected.notice && <details className="mt-2"><summary>License notice</summary><p className="wrap-anywhere">{selected.notice}</p></details>}
        <p>Available in Design</p></>:<>
        <p className="break-all">{selectedId}</p><p>Restore the Studio font file and reconnect, or choose another face.</p></>}
      <Button size="sm" variant="ghost" aria-expanded={showUses} onClick={()=>setExpanded(showUses?undefined:selectedId)}>
        <Search data-icon="inline-start" aria-hidden/>Find Uses
      </Button>
      {showUses && <><h3>Uses ({formatStudioNumber(uses.length)})</h3>
        {uses.length?<ul aria-label="Font uses">{uses.map(({owner,field,scope})=>{
          const name=saved.sharedDesigns[owner]?.name??ownerName(owner)??owner
          return <li key={JSON.stringify([owner,field,scope])} className="mb-1 break-all"><strong>{name}</strong>
            {name!==owner && <div>{owner}</div>}<div>{scope} · {field}</div></li>
        })}</ul>:<p>No uses</p>}</>}
    </section>,properties)}
    {!error && faces?.length===0 && <p role="status">No Studio fonts are available. Restore the bundled font files and reconnect.</p>}
    {error?<FieldError>{error}</FieldError>:!visible?<p role="status">Loading fonts…</p>:
      visible.length===0 && !missing.length?(!!faces?.length && <p className="text-xs text-muted-foreground">No matching fonts</p>):
      <ul className="grid gap-1">{visible.map(face=><li key={face.id}>
        <Button type="button" variant={face.id===selectedId?"default":"ghost"} size="sm"
          className="w-full justify-start" aria-pressed={face.id===selectedId} onClick={()=>inspect({kind:"font",id:face.id})}>
          <span className="truncate">{face.family} {face.style}</span>
        </Button>
      </li>)}{missing.map(id=><li key={id}><Button type="button" variant={id===selectedId?"default":"ghost"} size="sm"
        className="w-full justify-start" aria-pressed={id===selectedId} onClick={()=>inspect({kind:"font",id})}>
        <span className="truncate">Unavailable font · {id}</span></Button></li>)}</ul>}
  </section>
}
