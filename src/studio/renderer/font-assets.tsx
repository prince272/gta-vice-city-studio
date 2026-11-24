import { useState } from "react"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { StudioFontFace } from "../../core/font-resources"
import { formatStudioNumber } from "../../core/number-format"
import { FontSample } from "./font-family-picker"

export function FontAssets({identity,faces,error}:{
  identity:string;faces?:StudioFontFace[];error?:string;
}) {
  const [query,setQuery]=useState("")
  const [selectedId,setSelectedId]=useState<string>()
  const matches=faces?.filter(({family,style})=>
    `${family} ${style} Studio`.toLowerCase().includes(query.trim().toLowerCase()))
  const selected=faces?.find(face=>face.id===selectedId)
  return <section className="flex min-w-0 flex-col gap-2 p-2" aria-label="Font assets">
    <h2 className="text-sm font-medium">Fonts</h2>
    <Input aria-label="Search font assets" placeholder="Search fonts" value={query} onChange={event=>setQuery(event.target.value)}/>
    {selected && <section aria-label="Selected font" className="min-w-0 rounded-md border p-2 text-xs">
      <p className="font-medium">{selected.family} {selected.style}</p>
      <FontSample identity={identity} face={selected}/>
      <p className="text-muted-foreground">Studio · {formatStudioNumber(selected.weight)}</p>
      {selected.notice && <details className="mt-2"><summary>License notice</summary><p className="wrap-anywhere">{selected.notice}</p></details>}
      <p>Available in Design</p>
    </section>}
    {error?<FieldError>{error}</FieldError>:!matches?<p role="status">Loading fonts…</p>:
      !faces?.length?<p role="status">No Studio fonts are available. Restore the bundled font files and reconnect.</p>:
      matches.length===0?<p className="text-xs text-muted-foreground">No matching fonts</p>:
      <ul className="grid gap-1">{matches.slice(0,60).map(face=><li key={face.id}>
        <Button type="button" variant={face.id===selectedId?"secondary":"ghost"} size="sm"
          className="w-full justify-start" aria-pressed={face.id===selectedId} onClick={()=>setSelectedId(face.id)}>
          <span className="truncate">{face.family} {face.style}</span>
        </Button>
      </li>)}</ul>}
  </section>
}
