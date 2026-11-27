import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { frontendImages, type ImageId, type ImageResourceField, type MaskId } from "../../core/image-resources"
import { isButtonMaskField } from "../../core/menu-button"
import { designImageRaster } from "./design-canvas"
import { propertyPresentation } from "./property-label"

export type ResourceValue = ImageId | MaskId | null
export type ImageResourceOption<Value extends string|null=ResourceValue> = {
  thumbnail?:ReactNode;value:Value; label:string; raster?:ImageId; mask?:boolean; error?:string|null
}

export function ResourceThumbnail({identity,image,mask}:{identity:string;image:ImageId;mask?:boolean}) {
  const surface=useRef<HTMLCanvasElement>(null)
  const [visible,setVisible]=useState(false)
  useEffect(()=>{
    const canvas=surface.current
    if(!canvas)return
    const observer=new IntersectionObserver(([entry])=>setVisible(entry.isIntersecting))
    observer.observe(canvas)
    return ()=>observer.disconnect()
  },[])
  const revision=frontendImages[image]?.raster,issue=frontendImages[image]?.issue
  useEffect(()=>{
    const surfaceCanvas=surface.current
    surfaceCanvas?.getContext("2d")?.clearRect(0,0,surfaceCanvas.width,surfaceCanvas.height)
    if(!visible)return
    let active=true
    designImageRaster(identity,{image,mask:null},mask).then(bitmap=>{
      const canvas=surface.current
      const context=canvas?.getContext("2d")
      if(!active || !context || !canvas) return
      const scale=Math.min(canvas.width/bitmap.width,canvas.height/bitmap.height)
      const width=bitmap.width*scale,height=bitmap.height*scale
      context.clearRect(0,0,canvas.width,canvas.height)
      context.drawImage(bitmap,(canvas.width-width)/2,(canvas.height-height)/2,width,height)
      if(mask){
        context.save()
        context.globalCompositeOperation="source-in"
        context.fillStyle="#fff"
        context.fillRect(0,0,canvas.width,canvas.height)
        context.restore()
      }
    }).catch(()=>{})
    return ()=>{active=false}
  },[identity,image,mask,revision,issue,visible])
  return <canvas ref={surface} data-resource-preview={image} data-preview-kind={mask?"mask":"image"} width={32} height={32} className="size-6 shrink-0 rounded bg-muted" aria-hidden="true"/>
}

export function ImageResourcePicker<Value extends string|null=ResourceValue>({identity,field,label,value,items,disabled,preview,commit,reset,mixed=false,inheritedLabel}:{
  identity:string;mixed?:boolean;field:ImageResourceField|"sp.loading.outroImage"|import("../../core/skin-setup").SkinResource;label:string;value:Value|undefined;items:ImageResourceOption<Value>[];
  disabled:boolean;preview:(value?:Value)=>void;commit:(value:Value)=>void;reset:ReactNode;inheritedLabel?:string;
}) {
  const id=useId()
  const option=mixed?undefined:items.find(item=>item.value===value)
  const issue=option?.error??(value && frontendImages[value as ImageId]?.issue)
  const selectedLabel=inheritedLabel??option?.label
  const [open,setOpen]=useState(false)
  // Preview repaints the parent and recomputes compatibility. Preserve the
  // selection identity so Base UI keeps the user's search through that render.
  const selected=useMemo(()=>selectedLabel?{value,label:selectedLabel}:null,[value,selectedLabel])
  const inheritedMask=isButtonMaskField(field) && value===undefined
  const unavailable=!mixed && !inheritedMask && !selected
  const error=issue || (unavailable?"The assigned resource is unavailable.":undefined)
  const repeatedNames=useMemo(()=>{
    const seen=new Set<string>(),repeated=new Set<string>()
    for(const item of items){
      if(seen.has(item.label))repeated.add(item.label)
      seen.add(item.label)
    }
    return repeated
  },[items])
  const origin=inheritedLabel?"Instance Value":undefined
  type PickerChoice=Omit<ImageResourceOption<Value>,"value"> & {value:Value|undefined}
  return <Field className="property-row" data-property-id={field} data-invalid={!!error} {...propertyPresentation(reset,origin)}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="property-value-action">
      <Combobox<PickerChoice> items={items} value={selected} disabled={disabled}
        isItemEqualToValue={(item,chosen)=>item.value===chosen.value}
        itemToStringLabel={item=>item.label} itemToStringValue={item=>item.value??""}
        filter={(item,query)=>[item.label,item.value??""].some(text=>text.toLowerCase().includes(query.toLowerCase()))}
        onItemHighlighted={item=>preview(item && !item.error?item.value:undefined)}
        onInputValueChange={(_text,details)=>{
          if(!open && details.reason==="escape-key"){
            details.cancel()
            details.allowPropagation()
          }
        }}
        onOpenChange={open=>{setOpen(open);if(!open)preview()}}
        onValueChange={item=>{if(item && item.value!==undefined && !item.error && (mixed || item.value!==value)) commit(item.value)}}>
        <ComboboxInput id={id} aria-label={label} className={"min-w-0 flex-1 "+(!open && (option?.raster || option?.thumbnail)?"picker-has-thumbnail":"")} disabled={disabled}
          title={mixed?"Mixed":selectedLabel??value??undefined}
          placeholder={mixed?"Mixed":inheritedMask?"Instance Mask":unavailable && !open?"Unavailable":"Search resources"} aria-invalid={!!error}
          aria-description={origin} aria-describedby={error?id+"-error":undefined}>
          {!open && (option?.thumbnail || option?.raster) && <span className="picker-selected-thumbnail">
            {option.thumbnail??<ResourceThumbnail key={identity+option.raster} identity={identity} image={option.raster!} mask={option.mask}/>}
          </span>}
        </ComboboxInput>
        <ComboboxContent data-property-options="" align="end" className="property-resource-options">
          <ComboboxEmpty>No matching resources</ComboboxEmpty>
          <ComboboxList>{item=><ComboboxItem key={item.value??"none"} value={item}
            aria-label={item.label} disabled={!!item.error} title={item.value??item.label}
            aria-description={item.error??item.value??undefined}>
            {item.thumbnail??(item.raster && <ResourceThumbnail identity={identity} image={item.raster} mask={item.mask}/>)}
            <span className="min-w-0">
              <span className="block wrap-anywhere">{item.label}</span>
              {repeatedNames.has(item.label) && item.value && <span className="block wrap-anywhere text-xs text-muted-foreground">{item.value}</span>}
              {item.error && <span className="block text-xs text-muted-foreground">{item.error}</span>}
            </span>
          </ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {reset}
    </div>
    {error && <FieldError className="sr-only" id={id+"-error"}>{error}</FieldError>}
  </Field>
}
