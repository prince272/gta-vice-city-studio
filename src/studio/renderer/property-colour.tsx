import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import {PropertyLabel,propertyLabelIds,propertyPresentation} from "./property-label"
import {
  ColorPicker, ColorPickerArea, ColorPickerContent, ColorPickerFields,
  ColorPickerPanel, ColorPickerSlider, ColorPickerSwatch, ColorPickerTrigger,
} from "@/components/ui/color-picker"
import { Field, FieldError } from "@/components/ui/field"
import { colourChannels, colourHex, parsePickerColour, type Rgba8 } from "../../core/menu-appearance"
import { formatStudioNumber } from "../../core/number-format"

type ColourPropertyProps = {
  field: string
  label: string
  value: Rgba8
  mixed?: boolean
  origin: string
  disabled: boolean
  reset: ReactNode
  preview: (value: Rgba8 | null) => void
  commit: (value: Rgba8) => void
  drafts: Record<string, string>
  setDraft: (field: string, value: string | undefined) => void
}

const formats = ["hex", "rgb"] as const
const labels = {labels:{hex:"Hex", red:"Red", green:"Green", blue:"Blue", alpha:"Opacity",
  hue:"Hue", saturation:"Saturation", brightness:"Brightness", format:"Colour Format"}}

export function PropertyColour({field,label,value,mixed,origin,disabled,reset,preview,commit,drafts,setDraft}: ColourPropertyProps) {
  const id = useId()
  const [shown, setShown] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const lastPreview = useRef(preview)
  useLayoutEffect(() => { lastPreview.current = preview })
  useLayoutEffect(() => () => lastPreview.current(null), [])

  const saved = colourHex(value)
  const display = open && !disabled && shown ? shown : saved
  const current = parsePickerColour(display) ?? value
  const channelDrafts = Object.fromEntries(colourChannels.map(channel=>[channel,drafts[`${field}.draft.${channel}`]]))
  const invalid = Object.values(channelDrafts).some(value=>value!==undefined)

  function clearPreview() {
    setShown(null)
    preview(null)
  }

  function update(next: string | null) {
    const parsed = parsePickerColour(next)
    if (!parsed || disabled) return
    setShown(next)
    preview(!mixed && colourHex(parsed) === saved ? null : parsed)
  }

  function accept(next: string | null) {
    const parsed = parsePickerColour(next)
    if (open && !disabled && parsed && (mixed || colourHex(parsed) !== saved)) commit(parsed)
    clearPreview()
  }

  return <Field className="property-row" data-property-id={field} {...propertyPresentation(reset,origin)}>
    <PropertyLabel id={id} term={label}/>
    <div className="property-value-action">
      <ColorPicker id={id} value={mixed && !shown?null:display} alpha format="hex" disabled={disabled} i18n={labels}
        aria-label={label} aria-description={origin} aria-describedby={invalid?id+"-error":undefined} invalid={invalid} open={open && !disabled}
        onOpenChange={next=>{setOpen(next); if(!next)clearPreview()}}
        onValueChange={update} onValueCommit={accept}>
        <ColorPickerTrigger className="min-w-0 flex-1 justify-start gap-1.5" aria-label={label} aria-labelledby={propertyLabelIds(id,label)}>
          {(!mixed || shown) && <ColorPickerSwatch data-icon="inline-start" aria-hidden="true"/>}
          <span data-colour-value="" className="shrink-0 whitespace-nowrap text-left tabular-nums">{mixed && !shown?"Mixed":display.slice(0,7).toUpperCase()}</span>
          {(!mixed || shown) && <span className="ms-auto shrink-0 text-muted-foreground tabular-nums">{formatStudioNumber(current[3]*100/255)}%</span>}
        </ColorPickerTrigger>
        <ColorPickerContent aria-describedby={invalid?id+"-error":undefined}>
          <ColorPickerPanel>
            <ColorPickerArea/>
            <ColorPickerSlider channel="hue"/>
            <ColorPickerSlider channel="alpha"/>
            <ColorPickerFields formats={[...formats]} drafts={channelDrafts}
              onDraftChange={(channel,value)=>setDraft(`${field}.draft.${channel}`,value)}
              onDraftPreview={next=>preview(parsePickerColour(next))}/>
          </ColorPickerPanel>
        </ColorPickerContent>
      </ColorPicker>
      {reset}
    </div>
    {invalid && <FieldError className="sr-only" id={id+"-error"}>Enter 6 or 8 hex digits, 0–255 for RGB, or 0–100% for opacity.</FieldError>}
  </Field>
}
