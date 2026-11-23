import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { formatStudioNumber } from "../../core/number-format"
import { textFace, type FontFaceId, type StudioFontFace } from "../../core/font-resources"
import { paintFontSample } from "./design-canvas"

export const fontSources={project:"Studio",legacy:"Saved copy"}
type Choice={id:FontFaceId|null;label:string;face?:StudioFontFace}

export function FontSample({identity,face}:{identity:string;face:StudioFontFace}) {
  const sampleCanvas=useRef<HTMLCanvasElement>(null)
  const [sampleError,setSampleError]=useState("")
  const saved=face.source==="legacy"
  useEffect(()=>{
    setSampleError("")
    const canvas=sampleCanvas.current
    if (!canvas) return
    const controller=new AbortController()
    canvas.getContext("2d")?.clearRect(0,0,canvas.width,canvas.height)
    paintFontSample(identity,face.id,canvas,"#fff",controller.signal,saved).catch(()=>{
      if (!controller.signal.aborted) setSampleError("Sample unavailable")
    })
    return ()=>controller.abort()
  },[identity,face.id,saved])
  return <div className="flex min-w-0 flex-col">
    <canvas data-font-sample={face.id} width={168} height={30} ref={sampleCanvas}
      className="max-w-full brightness-0 dark:brightness-100"
      role="img" aria-label={`${face.family} ${face.style} sample. Options Aa 123`}/>
    {sampleError && <span className="text-xs text-muted-foreground">{sampleError}</span>}
  </div>
}

export function FontFamilyPicker({identity,label,field=textFace,fieldLabel="Font Family",faces,value,availability,glyphCoverage,disabled,commit,reset}:{
  identity:string;label:string;field?:string;fieldLabel?:string;faces:readonly StudioFontFace[];value?:FontFaceId;availability?:string;
  glyphCoverage?:readonly string[];disabled:boolean;commit:(value:FontFaceId|null)=>Promise<boolean>;reset:ReactNode;
}) {
  const id=useId()
  const [highlight,setHighlight]=useState<Choice>()
  const [saving,setSaving]=useState(false)
  const items=useMemo<Choice[]>(()=>[{id:null,label},
    ...faces.filter(face=>face.source!=="legacy")
      .map(face=>({id:face.id,label:`${face.family} ${face.style}`,face}))],[faces,label])
  const savedFace=faces.find(face=>face.id===value)
  const selected=items.find(item=>item.id===(value??null))??{
    id:value!,label:savedFace?`${savedFace.family} ${savedFace.style}`:"Unavailable font",face:savedFace,
  }
  const sample=highlight?.face??selected.face
  const error=availability??(value && !selected.face && faces.length?"Restore the assigned font or choose another face.":undefined)
  const describedBy=[error && id+"-error",glyphCoverage?.length && id+"-coverage"].filter(Boolean).join(" ")
  return <Field className="property-row" data-property-id={field} data-invalid={!!error}>
    <FieldLabel htmlFor={id}>{fieldLabel}</FieldLabel>
    <div className="property-value-action">
      <Combobox<Choice> items={items} value={selected} disabled={disabled||saving} limit={32}
        isItemEqualToValue={(item,current)=>item.id===current.id}
        itemToStringLabel={item=>item.label} itemToStringValue={item=>item.id??""}
        filter={(item,query)=>`${item.label} ${item.face?.weight??""} ${item.face?fontSources[item.face.source]:""}`
          .toLowerCase().includes(query.trim().toLowerCase())}
        onItemHighlighted={item=>setHighlight(item??undefined)}
        onOpenChange={open=>{if(!open)setHighlight(undefined)}}
        onValueChange={item=>{
          if (!item || item.id===selected.id) return
          setSaving(true)
          void commit(item.id).finally(()=>setSaving(false))
        }}>
        <ComboboxInput id={id} className="min-w-0 flex-1" placeholder="Search fonts" disabled={disabled||saving}
          aria-invalid={!!error} aria-describedby={describedBy||undefined}/>
        <ComboboxContent>
          <ComboboxEmpty>No matching fonts</ComboboxEmpty>
          <ComboboxList>{(item:Choice)=><ComboboxItem key={item.id??"role"} value={item} aria-label={item.label}>
            <span className="min-w-0">
              <span className="block truncate">{item.label}</span>
              {item.face && <span className="block text-xs text-muted-foreground">
                {fontSources[item.face.source]} · {formatStudioNumber(item.face.weight)}
              </span>}
            </span>
          </ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {reset}
    </div>
    {sample && <FontSample identity={identity} face={sample}/>}
    {error && <FieldError id={id+"-error"}>{error}</FieldError>}
    {!!glyphCoverage?.length && <FieldDescription id={id+"-coverage"} data-font-coverage>
      {glyphCoverage.join(" ")}
    </FieldDescription>}
  </Field>
}
