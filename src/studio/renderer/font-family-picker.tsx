import { createContext,useContext,useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { TriangleAlert } from "lucide-react"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { formatStudioNumber } from "../../core/number-format"
import { textFace, unavailableAssignedFace, type FontFaceId, type StudioFontFace } from "../../core/font-resources"
import { paintFontChoice,paintFontSample } from "./design-canvas"
import { propertyPresentation } from "./property-label"

type Choice={id:FontFaceId|null;label:string;face?:StudioFontFace}
export const FocusedFontEditor=createContext(false)

function FontChoicePreview({identity,face,label}:{identity:string;face:StudioFontFace;label:string}){
  const surface=useRef<HTMLCanvasElement>(null)
  const [rendered,setRendered]=useState<"name"|"specimen">()
  const name=face.family+" "+face.style
  useEffect(()=>{
    const controller=new AbortController()
    const decorative=face.family==="Kaushan Script" || face.weight<200
    paintFontChoice(identity,face.id,surface.current!,name,decorative,controller.signal)
      .then(mode=>{if(!controller.signal.aborted)setRendered(mode)})
      .catch(()=>{if(!controller.signal.aborted)setRendered(undefined)})
    return ()=>controller.abort()
  },[identity,face.id,face.family,face.weight,name])
  const designation=label.replace(name,"").replace(/[·()]/g,"").trim()
  return <span className="font-choice-preview" data-font-display={rendered} title={[name,designation].filter(Boolean).join(" · ")} aria-hidden="true">
    {rendered!=="name" && <span>{name}</span>}
    <canvas ref={surface} data-font-preview={face.id} hidden={!rendered} className="brightness-0 dark:brightness-100"/>
    {designation && <small>{designation}</small>}
  </span>
}

export function FontSample({identity,face}:{identity:string;face:StudioFontFace}) {
  const sampleCanvas=useRef<HTMLCanvasElement>(null)
  const [sampleError,setSampleError]=useState("")
  useEffect(()=>{
    setSampleError("")
    const canvas=sampleCanvas.current
    if (!canvas) return
    const controller=new AbortController()
    canvas.getContext("2d")?.clearRect(0,0,canvas.width,canvas.height)
    paintFontSample(identity,face.id,canvas,"#fff",controller.signal).catch(()=>{
      if (!controller.signal.aborted) setSampleError("Sample unavailable")
    })
    return ()=>controller.abort()
  },[identity,face.id])
  return <div className="flex min-w-0 flex-col">
    <canvas data-font-sample={face.id} width={168} height={30} ref={sampleCanvas}
      className="max-w-full brightness-0 dark:brightness-100"
      role="img" aria-label={`${face.family} ${face.style} sample. Options Aa 123`}/>
    {sampleError && <span className="text-xs text-muted-foreground">{sampleError}</span>}
  </div>
}

export function FontFamilyPicker({identity,label,field=textFace,fieldLabel="Font Family",caption=fieldLabel,defaultFace,faces,value,mixed=false,origin,availability,glyphCoverage,disabled,commit,reset}:{
  identity:string;label:string;field?:string;fieldLabel?:string;caption?:string;defaultFace?:StudioFontFace;faces:readonly StudioFontFace[];value?:FontFaceId;availability?:string;
  glyphCoverage?:readonly string[];mixed?:boolean;origin?:string;disabled:boolean;commit:(value:FontFaceId|null)=>Promise<boolean>;reset:ReactNode;
}) {
  const id=useId()
  const [highlight,setHighlight]=useState<Choice>()
  const [saving,setSaving]=useState(false)
  const [open,setOpen]=useState(false)
  const focused=useContext(FocusedFontEditor)
  const defaultName=defaultFace?defaultFace.family+" "+defaultFace.style:undefined
  const defaultLabel=defaultName && !label.includes(defaultName)?defaultName+" ("+label+")":label
  const items=useMemo<Choice[]>(()=>[{id:null,label:defaultLabel},
    ...faces.map(face=>({id:face.id,label:`${face.family} ${face.style}`,face}))],[faces,defaultLabel])
  const selected=useMemo<Choice>(()=>items.find(item=>item.id===(value??null))??
    {id:value??null,label:"Unavailable font"},[items,value])
  const preview=highlight??selected
  const sample=preview.id===null?defaultFace:preview.face
  const selectedFace=selected.id===null?defaultFace:selected.face
  const error=availability??(value && !selected.face && !disabled?unavailableAssignedFace:undefined)
  const provenance=origin??(selected.id===null && !mixed?label:undefined)
  const describedBy=[error && id+"-error",glyphCoverage?.length && id+"-coverage"].filter(Boolean).join(" ")
  const diagnosis=[error,...glyphCoverage??[]].filter(Boolean).join(" ")
  return <Field className="property-row" data-property-id={field} data-invalid={!!error} {...propertyPresentation(reset,provenance)}>
    <FieldLabel htmlFor={id} title={diagnosis||undefined}>{caption}
      {diagnosis && <TriangleAlert aria-hidden="true" className="inline-block size-3 shrink-0"/>}
    </FieldLabel>
    <div className="property-value-action">
      <Combobox<Choice> items={items} value={mixed?null:selected} disabled={disabled||saving} limit={32}
        isItemEqualToValue={(item,current)=>item.id===current.id}
        itemToStringLabel={item=>item.id===null && defaultName?defaultName:item.label} itemToStringValue={item=>item.id??""}
        filter={(item,query)=>`${item.label} ${item.face?.weight??""} ${item.face?"Studio":""}`
          .toLowerCase().includes(query.trim().toLowerCase())}
        onItemHighlighted={item=>setHighlight(item??undefined)}
        onInputValueChange={(_text,details)=>{
          if(!open && details.reason==="escape-key"){
            details.cancel()
            details.allowPropagation()
          }
        }}
        onOpenChange={open=>{setOpen(open);if(!open)setHighlight(undefined)}}
        onValueChange={item=>{
          if (!item || !mixed && item.id===selected.id) return
          setSaving(true)
          void commit(item.id).finally(()=>setSaving(false))
        }}>
        <ComboboxInput id={id} aria-label={fieldLabel} className="min-w-0 flex-1" title={diagnosis || (mixed?"Mixed":selected.label)}
          placeholder={mixed && !open?"Mixed":"Search fonts"} disabled={disabled||saving}
          aria-invalid={!!error} aria-description={provenance} aria-describedby={describedBy||undefined}>
          {!open && !mixed && selectedFace && !error &&
            <span className="font-selected-choice" aria-hidden="true">
              <FontChoicePreview key={identity+selectedFace.id} identity={identity} face={selectedFace}
                label={selectedFace.family+" "+selectedFace.style}/>
            </span>}
        </ComboboxInput>
        <ComboboxContent data-property-options="" align="end" className="property-font-options">
          <ComboboxEmpty>No matching fonts</ComboboxEmpty>
          <ComboboxList>{(item:Choice)=><ComboboxItem key={item.id??"role"} value={item} aria-label={item.label}>
            <span className="min-w-0">
              {item.face || defaultFace?<FontChoicePreview key={identity+(item.face??defaultFace)!.id}
                identity={identity} face={(item.face??defaultFace)!} label={item.label}/>:<span className="block truncate">{item.label}</span>}
              {item.face && <span className="block text-xs text-muted-foreground">
                Studio · {formatStudioNumber(item.face.weight)}
              </span>}
            </span>
          </ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {reset}
    </div>
    {focused && sample && (!mixed || highlight) && <FontSample key={identity+sample.id} identity={identity} face={sample}/>}
    {error && <FieldError className="sr-only" id={id+"-error"}>{error}</FieldError>}
    {!!glyphCoverage?.length && <FieldDescription className="sr-only" id={id+"-coverage"} data-font-coverage>
      {glyphCoverage.join(" ")}
    </FieldDescription>}
  </Field>
}
