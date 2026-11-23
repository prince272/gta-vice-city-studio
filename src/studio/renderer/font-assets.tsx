import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { StudioFontFace } from "../../core/font-resources"
import { formatStudioNumber } from "../../core/number-format"
import { validateDesignFont } from "./design-canvas"
import { FontSample, fontSources } from "./font-family-picker"

function ImportFont({identity,disabled,save}:{identity:string;disabled:boolean;save:(bytes:Uint8Array<ArrayBuffer>)=>Promise<boolean>}) {
  const id=useId()
  const [open,setOpen]=useState(false)
  const [file,setFile]=useState<File>()
  const [authorized,setAuthorized]=useState(false)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState("")
  function changeOpen(value:boolean) {
    if (saving) return
    setOpen(value)
    setFile(undefined)
    setAuthorized(false)
    setError("")
  }
  async function submit() {
    if (!file || !authorized || disabled || saving) return
    setSaving(true)
    setError("")
    try {
      if (file.size>32*1024*1024 || !/\.(ttf|otf)$/i.test(file.name))
        throw Error("Choose a .ttf or .otf file under 32 MB.")
      const bytes=new Uint8Array(await file.arrayBuffer())
      await validateDesignFont(identity,bytes)
      if (await save(bytes)) setOpen(false)
      else setError("Studio couldn't register this font. Check the font file and its license.")
    } catch (error) {
      setError(error instanceof Error?error.message:"Studio couldn't read this file.")
    } finally { setSaving(false) }
  }
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button size="sm" variant="outline" disabled={disabled}/>}>Import Font</DialogTrigger>
    <DialogContent>
      <DialogHeader><DialogTitle>Import Font</DialogTitle>
        <DialogDescription>Choose a TrueType or OpenType font for local project editing.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor={id}>Font file</FieldLabel>
          <Input id={id} type="file" accept=".ttf,.otf" disabled={saving} aria-invalid={!!error}
            onChange={event=>{setFile(event.target.files?.[0]);setError("")}}/>
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Field orientation="horizontal">
          <input id={id+"-license"} type="checkbox" checked={authorized} disabled={saving}
            onChange={event=>setAuthorized(event.target.checked)}/>
          <FieldLabel htmlFor={id+"-license"}>I have permission to use this font in this project.</FieldLabel>
        </Field>
      </FieldGroup>
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={()=>changeOpen(false)}>Cancel</Button>
        <Button disabled={!file||!authorized||saving||disabled} onClick={()=>void submit()}>Import</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}

export function FontAssets({identity,faces,error,disabled,save}:{
  identity:string;faces?:StudioFontFace[];error?:string;disabled:boolean;
  save:(bytes:Uint8Array<ArrayBuffer>)=>Promise<boolean>;
}) {
  const [query,setQuery]=useState("")
  const [selectedId,setSelectedId]=useState<string>()
  const matches=faces?.filter(({family,style,source})=>
    `${family} ${style} ${fontSources[source]}`.toLowerCase().includes(query.trim().toLowerCase()))
  const selected=faces?.find(face=>face.id===selectedId)
  return <section className="flex min-w-0 flex-col gap-2 p-2" aria-label="Font assets">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-medium">Fonts</h2>
      <ImportFont identity={identity} disabled={disabled} save={save}/>
    </div>
    <Input aria-label="Search font assets" placeholder="Search fonts" value={query} onChange={event=>setQuery(event.target.value)}/>
    {selected && <section aria-label="Selected font" className="min-w-0 rounded-md border p-2 text-xs">
      <p className="font-medium">{selected.family} {selected.style}</p>
      <FontSample identity={identity} face={selected}/>
      <p className="text-muted-foreground">{fontSources[selected.source]} · {formatStudioNumber(selected.weight)}</p>
      {selected.notice && <details className="mt-2"><summary>License notice</summary><p className="wrap-anywhere">{selected.notice}</p></details>}
      <p>Available in Design</p>
    </section>}
    {error?<FieldError>{error}</FieldError>:!matches?<p role="status">Loading fonts…</p>:
      matches.length===0?<p className="text-xs text-muted-foreground">No matching fonts</p>:
      <ul className="grid gap-1">{matches.slice(0,60).map(face=><li key={face.id}>
        <Button type="button" variant={face.id===selectedId?"secondary":"ghost"} size="sm"
          className="w-full justify-start" aria-pressed={face.id===selectedId} onClick={()=>setSelectedId(face.id)}>
          <span className="truncate">{face.family} {face.style}</span>
        </Button>
      </li>)}</ul>}
  </section>
}
