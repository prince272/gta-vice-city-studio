import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppWindow, RotateCcw, Search, X } from "lucide-react"
import { Switch } from "@base-ui/react/switch"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { FontFamilyPicker } from "./font-family-picker"
import { defaultFontLabels, exactFontVariants, matchesRoleFace, textFace, type FontFaceId, type FontRole, type StudioFontFace } from "../../core/font-resources"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { NumberField, NumberFieldGroup, NumberFieldInput } from "@/components/ui/number-field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { mainBackdrop, mainHeading, elementNumbers, surfaceOpacity, textureAddress, TextureAddress, textureFilter, TextureFilter, PlacementMode, SizingMode, HitArea, hitAreaError, hitInsetFields,
  imageFit, imageAlignX, imageAlignY, imageCrop, imageCropFields, imageCropError, ImageFit, ImageAlignment,
  mainMenuHitRegion, paddingFields, paddedSize, rowContentBox, sourceProperties, validInstanceName,
  canAssignMenuNavigation, supportsCaptionTypography, changeMenuAction, supportedMenuTargets,
  type BrowserRow, type EditCommand, type ImageCrop, type MenuDocument, type NavigationBinding, type MenuGeometry, type NumberSpec, type RowHitSettings, type LayoutSize, type BoxEdges } from "../../core/menu-document"
import { designImageRaster, type HudCaptionSample } from "./design-canvas"
import { ImageResourcePicker, type ImageResourceOption, type ResourceValue } from "./image-resource-picker"
import { frontendImages, frontendMasks, imageMaskError, imageOwner, imageRepeatable, imageTileError, imageWrapError, maskField, resolveImage,
  type ImageId, type MaskId, type ImageResourceField, type ImageResourceValues, type ImageSelection } from "../../core/image-resources"
import { PropertyColour } from "./property-colour"
import { appearanceSamples, backdropColours, backdropColourFields, colourChannels, headingShadowColour, imageTint, resolveSampleField, sampleTextColour, stateField, stateTextColour, textColour, type AppearanceField,
  textBackgroundColour,textOutlineColour,textShadowColour,type AppearanceSample, type AppearanceValues, type Rgba8 } from "../../core/menu-appearance"
import { formatStudioNumber, normalizeAuthoredNumber, studioNumberFormat } from "../../core/number-format"
import {TextAlign,TextWrap,usesAuthoredCaptionTypography,textAlign,wrapRule,slant,lineHeight,lineSpace,wrapBounds,spacingFields,slantReferences,
  textAlignOptions,textWrapOptions,typographyValue,lineSpacingError,textBackground,textBackgroundOnly,textOutlineWidth,textShadowOffset,
  type TypographyField} from "../../core/caption-typography"
import { frameAxes, frameCorners, frameGeometryError, framePerimeter, framePoints, frameTexture, frameUvAxes, frameUvFields,
  type FrameColourField, type FrameNumbers } from "../../core/menu-frame"
import {backdropMotionFields,backdropPhaseLabel,motionStyle,motionStyles,transitionPhase} from "../../core/menu-backdrop"
import { captionError, captionLabels, captionModes, defaultMenuFontSize, formattedCaptionHelp, headingAnchor,
  headingShadowX, headingShadowY, isTranslationField, textSize,
  type CaptionContentField, type CaptionField, type CaptionValues, type resolveCaption } from "../../core/menu-caption"
import { defaultGameLanguage, gameLanguage, type GameTextInventory } from "../../core/game-text"

import {highlightCornerField,highlightEnabledShadow,highlightEntries,highlightFade,highlightFill,highlightGeometry,
  highlightGeometryOptions,highlightInsets,highlightMotionFields,highlightPhase,highlightShadowColour,
  highlightShadowOffset,mainHighlight,mainHighlightShadow,type HighlightReadout} from "../../core/menu-highlight"
import {cursorWidth,cursorHeight,cursorHotspotX,cursorHotspotY,cursorShadowX,cursorShadowY,cursorTint,cursorShadowTint,
  cursorVisible,cursorCondition,settledCursorCondition,cursorGeometryError,mainCursor,mainCursorSprite,mainCursorShadow,
  type CursorAppearance} from "../../core/menu-cursor"

type Category = "Position" | "Layout" | "Content" | "Typography" | "Image Resource" | "Image Layout" | "Appearance" | "Appearance States" | "Animation" | "Fill" | "Stroke" | "Geometry" | "Texture Mapping" | "Corner Colours" | "Effects" | "Pointer" | "Sprite" | "Source" | "Visibility" | "Identity" | "Original Settings" | "Game"
export interface InspectorSizing {
  mode:SizingMode
  originalMode:SizingMode
  width:number|null
  height:number|null
  measurement?:"pending"|"unavailable"
}

const placementLabels:Record<PlacementMode,string> = {
  [PlacementMode.Automatic]:"Automatic",
  [PlacementMode.Explicit]:"Explicit",
  [PlacementMode.AutomaticY]:"Automatic Y",
}

// Base UI also applies explicit fraction-digit options to untouched fields on
// blur. Keep its parser precise and normalize only a user's accepted edit.
const inputNumberFormat:Intl.NumberFormatOptions={useGrouping:studioNumberFormat.useGrouping}
const percentPresentation={scale:100,suffix:"%",description:"Percent"}
const designPixels={scale:1,suffix:"px",description:"Design pixels"}
const cropPresentation={scale:1,description:"Source texels"}
const imageFitOptions=[
  {value:ImageFit.Fit,label:"Fit"},{value:ImageFit.FillCrop,label:"Fill/Crop"},
  {value:ImageFit.Stretch,label:"Stretch"},{value:ImageFit.Center,label:"Center"},
]
const repeatableImageFitOptions=[...imageFitOptions,{value:ImageFit.Tile,label:"Tile"}]
const addressOptions=[
  {value:TextureAddress.SourceBorder,label:"Source (Clamp)",disabled:true},
  {value:TextureAddress.Clamp,label:"Clamp"},
]
const repeatableAddressOptions=[...addressOptions,{value:TextureAddress.Wrap,label:"Wrap"}]
const imageAlignmentFields=[
  {field:imageAlignX,label:"Horizontal Alignment",options:["Left","Center","Right"]},
  {field:imageAlignY,label:"Vertical Alignment",options:["Top","Middle","Bottom"]},
]
const imageCropGroups=[
  {label:"Crop Origin",axes:["x","y"]},
  {label:"Crop Size",axes:["width","height"]},
] as const
const cropFieldLabels={x:"Crop X",y:"Crop Y",width:"Crop Width",height:"Crop Height"}
const cropAxes={x:"X",y:"Y",width:"W",height:"H"}

function PropertyReset({label,disabled,reset}:{label:string;disabled:boolean;reset:()=>void}) {
  return <Tooltip disableHoverablePopup>
    <TooltipTrigger render={<Button type="button" size="icon-xs" variant="ghost"
      aria-label={label} disabled={disabled} onMouseDown={event=>event.preventDefault()} onClick={reset}/>}>
      <RotateCcw/>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
}

function useSourceSize(identity:string, image?:ImageId) {
  const [sample,setSample]=useState<{identity:string;image:ImageId;value:string}>()
  useEffect(()=>{
    if(!image)return
    let active=true
    designImageRaster(identity,{image,mask:null}).then(value=>{
      if(active)setSample({identity,image,value:formatStudioNumber(value.width)+" × "+formatStudioNumber(value.height)})
    },()=>{if(active)setSample({identity,image,value:"Unavailable"})})
    return ()=>{active=false}
  },[identity,image])
  return sample?.identity===identity && sample.image===image ? sample.value : "Reading source size…"
}

const unfinished=(text:string)=>/^[+\-−]?(?:\p{Nd}*[.,])?$/u.test(text)
function PropertyNumberField({label,marker,caption,value,spec,step=1,commit,partial,remember,preview,disabled,field,resetControl,validate,presentation}:{label:string;marker?:string;caption?:string;value:number;
  field?:string;resetControl?:ReactNode;
  validate?:(value:number)=>string|null;
  presentation?:{scale:number;suffix?:string;description:string};
  spec:NumberSpec;step?:number;commit:(value:number)=>void;partial?:string;remember:(text:string|undefined)=>void;
  preview:(next:number|null)=>void;disabled:boolean}) {
  const id=useId()
  const input=useRef<HTMLInputElement>(null)
  const discarding=useRef(false)
  const edited=useRef(false)
  const [reset,setReset]=useState(0)
  useLayoutEffect(()=>{discarding.current=false;if(reset) input.current?.focus()},[reset])
  const unitScale=presentation?.scale??1
  const unit=presentation?presentation.suffix:marker||caption?"px":null
  const displayed=value*unitScale
  const min=spec.min*unitScale,max=spec.max*unitScale
  const canonical=(next:number)=>normalizeAuthoredNumber(next/unitScale)
  const [draft,setDraft]=useState<number|null>(displayed)
  const [typing,setTyping]=useState(false)
  useEffect(()=>setDraft(displayed),[displayed])
  const inRange=(next:number|null):next is number=>next!==null && Number.isFinite(next) && next>=min && next<=max
  function candidateError(next:number|null){
    if(!inRange(next))return `Enter a number from ${formatStudioNumber(min)} to ${formatStudioNumber(max)}.`
    if(spec.integer && !Number.isInteger(next/unitScale))return "Enter a whole number."
    return validate?.(canonical(next))??null
  }
  const partialValue=partial===undefined?null:Number(partial.replaceAll(",","").replace("−","-"))
  const error=partial===undefined?null:unfinished(partial)?"Enter a complete number.":candidateError(partialValue)
  const control=<NumberField key={reset} id={id} value={draft} format={inputNumberFormat} locale="en-US"
    disabled={disabled} allowOutOfRange onValueChange={(next,details)=>{
    setDraft(next)
    if(details.reason!=="input-blur") edited.current=true
    if(details.reason==="input-change" || details.reason==="input-paste"){
      setTyping(true)
      const text=details.reason==="input-paste"?String(next):input.current?.value??""
      if(next===null || candidateError(next) || unfinished(text)){remember(text);preview(null)}
      else {remember(undefined);preview(canonical(next))}
    }else if(next!==null && candidateError(next)){
      remember(String(next));preview(null)
    }
  }} min={min} max={max}
    step={step} smallStep={!spec.integer && (marker||caption||unit==="px")?0.1:undefined} size="sm" onValueCommitted={(next,details)=>{
      if(discarding.current || !edited.current)return
      edited.current=false
      setTyping(false)
      preview(null)
      if(next===null || candidateError(next) || (partial!==undefined && (details.reason==="input-blur" || details.reason==="input-clear")))return
      remember(undefined)
      const authored=canonical(next)
      setDraft(authored*unitScale)
      if(authored!==value)commit(authored)
    }}>
    <NumberFieldGroup className="flex items-center" aria-invalid={!!error}>
      {marker && <FieldLabel className="pl-2 text-xs text-muted-foreground" htmlFor={id}>{marker}</FieldLabel>}
      <NumberFieldInput ref={input} id={id} aria-label={label} aria-description={presentation?.description??(marker||caption?"Design pixels":undefined)}
        aria-describedby={error?id+"-error":undefined}
        {...(partial!==undefined?{value:partial,"aria-invalid":true}:!typing?{value:draft===null?"":formatStudioNumber(draft)}:{})}
        onBlur={()=>{setTyping(false);preview(null)}}
        onPaste={event=>{
          // Paste into the actually displayed text at the native caret. Base
          // UI's default splice works against its internal, unrounded string.
          event.preventBaseUIHandler()
        }}
        onKeyDown={event=>{
          if(event.nativeEvent.isComposing)return
          if(event.key==="Escape"){
            event.preventDefault();event.stopPropagation()
            discarding.current=true;edited.current=false
            remember(undefined);preview(null);setDraft(displayed);setTyping(false);setReset(version=>version+1)
          }else if(event.key==="Enter"){
            event.preventDefault()
            if(!error){event.currentTarget.blur();input.current?.focus()}
          }
        }}
        onChange={event=>{
          const text=event.currentTarget.value
          edited.current=true
          setTyping(true)
          // Base UI supplies numeric changes. Keep unfinished text, including a trailing
          // decimal that could otherwise be parsed and committed as a whole number.
          remember(unfinished(text)?text:undefined)
          if(unfinished(text))preview(null)
        }}/>
      {unit && <span className="property-unit" aria-hidden="true">{unit}</span>}
    </NumberFieldGroup>
  </NumberField>
  const feedback=error && <FieldError id={id+"-error"}>{error}</FieldError>
  return marker||caption?<Field className="min-w-0" data-property-id={field} data-invalid={!!error}>
    {caption && <FieldLabel htmlFor={id}>{caption}</FieldLabel>}
    <div className="property-value-action">{control}{resetControl}</div>{feedback}
  </Field>:<Field className="property-row" data-property-id={field} data-invalid={!!error}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel><div className="property-value-action">{control}{resetControl}</div>{feedback}</Field>
}

type Choice<T> = {value:T;label:string;disabled?:boolean;reason?:string;filename?:string}

function PropertyChoice<T extends number|string>({field,label,value,options,disabled,commit,reset}:{field:string;label:string;value:T|null;
  options:Choice<T>[];disabled:boolean;commit:(value:T)=>void;reset:ReactNode}) {
  const id=useId()
  const blocked=[...new Set(options.filter(option=>option.disabled && option.reason).map(option=>option.reason))]
  return <Field className="property-row property-choice" data-property-id={field}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="property-value-action">
      <Select<T> value={value} items={options} disabled={disabled||options.length===0||options.length===1 && value!==null}
        onValueChange={next=>{if(next!==null && next!==value)commit(next)}}>
        <SelectTrigger id={id} aria-label={label} aria-describedby={blocked.length?id+"-reason":undefined}
          size="sm" className="min-w-0 flex-1"><SelectValue placeholder="Unavailable"/></SelectTrigger>
        <SelectContent><SelectGroup>{options.map(option=>
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}
            title={option.reason??option.filename} aria-description={option.reason??option.filename}>{option.label}</SelectItem>)}</SelectGroup></SelectContent>
      </Select>
      {reset}
    </div>
    {blocked.length>0 && <FieldDescription id={id+"-reason"}>{blocked.join(" ")}</FieldDescription>}
  </Field>
}

export function ElementActions({owner,screens,binding,originalBinding,disabled,edit,navigate}:{
  owner:BrowserRow;screens:MenuDocument[];binding?:NavigationBinding;originalBinding?:NavigationBinding;
  disabled:boolean;edit:(command:EditCommand)=>Promise<boolean>;navigate?:()=>void;
}) {
  const [choosingTarget,setChoosingTarget]=useState(false)
  const [saving,setSaving]=useState(false)
  const editable=canAssignMenuNavigation(owner.instance)
  const source=owner.entry
  const action=binding?.["behavior.action"]??source?.action
  const targetId=binding?.["behavior.target"]??(source?.action===changeMenuAction?source.target:undefined)
  const target=screens.find(screen=>screen.id===targetId)
  const options=editable && owner.screen?supportedMenuTargets(screens,owner.screen):[]
  const pending=choosingTarget && !binding
  const locked=disabled||saving
  const modified=binding?.["behavior.target"]!==originalBinding?.["behavior.target"]

  async function save(request:EditCommand) {
    setSaving(true)
    try {if(await edit(request))setChoosingTarget(false)}
    finally {setSaving(false)}
  }
  function assign(target:string|null) {
    if(target===null && !binding){setChoosingTarget(false);return}
    void save({command:"behavior",element:owner.id,target})
  }

  return <section className="property-fields" aria-label="Selected actions">
    <FieldGroup className="gap-2">
      {editable?<PropertyChoice field="behavior.action" label="Action"
        value={pending?changeMenuAction:action??"unassigned"} disabled={locked}
        options={[{value:"unassigned",label:"Unassigned"},
          {value:changeMenuAction,label:"Change Menu",disabled:!options.length}]}
        commit={value=>{if(value===changeMenuAction)setChoosingTarget(true);else assign(null)}}
        reset={modified?<PropertyReset label="Reset Action to Creation Defaults" disabled={locked}
          reset={()=>void save({command:"reset",element:owner.id,field:"behavior.action"})}/>:null}/>:
        <dl className="property-row" data-property-id="behavior.action" data-action-id={action}>
          <dt>Action</dt><dd>{action===changeMenuAction?"Change Menu":action??"Unassigned"}</dd>
        </dl>}
      {(pending || action===changeMenuAction) && <>
        <dl className="property-row" data-property-id="behavior.trigger"><dt>Trigger</dt><dd>Activate</dd></dl>
        {editable?<PropertyChoice field="behavior.target" label="Target Screen"
          value={target?.id??""} disabled={locked}
          options={[{value:"",label:"Choose a screen",disabled:true},
            ...options.map(screen=>({value:screen.id,label:screen.name}))]}
          commit={assign} reset={null}/>:
          <dl className="property-row" data-property-id="behavior.target"><dt>Target Screen</dt><dd>{target?.name??"Unavailable"}</dd></dl>}
        {pending && <FieldDescription>Choose a target to assign this Action.</FieldDescription>}
        {targetId!==undefined && <Button size="sm" variant="outline" disabled={!target||!navigate||saving}
          onClick={navigate}><AppWindow data-icon="inline-start"/>Open Assigned Screen</Button>}
      </>}
    </FieldGroup>
  </section>
}

export type GameLanguageInspector = {inventory:GameTextInventory;saved:string}
export function GameLanguageProperty({game,readOnly,edit}:{game:GameLanguageInspector;readOnly:boolean;edit:(command:EditCommand)=>void}) {
  const {selected,effective}=gameLanguage(game.inventory,game.saved)
  const options=game.inventory.languages.map(language=>({value:language.id,label:language.name,filename:language.filename}))
  const reset=game.saved!==defaultGameLanguage && <PropertyReset label="Reset Language to English" disabled={readOnly}
    reset={()=>edit({command:"language",value:null})}/>
  return <FieldGroup className="gap-2">
    <PropertyChoice field="game.language" label="Language" value={selected?.id??null}
      disabled={readOnly} options={options} reset={reset} commit={value=>edit({command:"language",value})}/>
    <div aria-live="polite" className="grid gap-1">
      {effective && <FieldDescription className="break-all">{effective.filename}</FieldDescription>}
      {!selected && <FieldDescription>{effective?
        `Saved language ${game.saved} is unavailable. Showing ${effective.name}.`:
        `Saved language ${game.saved} is unavailable. Restore a valid dictionary in TEXT.`}</FieldDescription>}
      {game.inventory.diagnostics.map(({filename,message})=><FieldDescription key={filename} className="break-words">
        {filename} · {message}
      </FieldDescription>)}
    </div>
  </FieldGroup>
}

type CaptionInspector = {
  original:CaptionValues
  values:CaptionValues
  resolved:ReturnType<typeof resolveCaption> & {translationFallback?:"english"|"original"}
  generatedKey?:string
  availableLanguage:boolean
  resources:Readonly<Record<string,string>>
  validate:(field:CaptionField,value:string)=>string|null
}
const contentFields = {
  literal:{field:"text.literal",label:"Text"},
  gxt:{field:"text.key",label:"Game Text Resource"},
  formatted:{field:"text.formatted",label:"Formatted Text"},
} as const
const fallbackLabel = "Fallback Text"

function CaptionResource({value,resources,unavailable,disabled,commit,reset}:{
  value:string;resources:CaptionInspector["resources"];unavailable:boolean;disabled:boolean;commit:(value:string)=>void;reset:ReactNode
}) {
  const id=useId()
  const items=useMemo(()=>Object.entries(resources).filter(([key,caption])=>
    /^[A-Za-z0-9_]{1,7}$/.test(key) && !captionError(caption,true)).map(([key,caption])=>({key,caption})),[resources])
  const selected=items.find(item=>item.key===value)??(value?{key:value,caption:""}:null)
  const errorId=unavailable?id+"-error":undefined
  return <Field className="property-row" data-property-id="text.key" data-invalid={unavailable}>
    <FieldLabel htmlFor={id}>Game Text Resource</FieldLabel>
    <div className="property-value-action">
      <Combobox items={items} value={selected} disabled={disabled} limit={80}
        itemToStringLabel={item=>item.key} itemToStringValue={item=>item.key}
        filter={(item,search)=>item.key.toLowerCase().includes(search.toLowerCase()) ||
          item.caption.toLowerCase().includes(search.toLowerCase())}
        onValueChange={item=>{if(item && item.key!==value)commit(item.key)}}>
        <ComboboxInput id={id} placeholder="Search game text" className="min-w-0 flex-1" disabled={disabled}
          aria-invalid={unavailable} aria-describedby={errorId}/>
        <ComboboxContent><ComboboxEmpty>No matching game text</ComboboxEmpty>
          <ComboboxList>{item=><ComboboxItem key={item.key} value={item}>
            <span className="shrink-0 text-xs">{item.key}</span><span className="truncate">{item.caption}</span>
          </ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {reset}
    </div>
    {unavailable && <FieldError id={errorId}>The game text resource is unavailable for this caption.</FieldError>}
  </Field>
}

function CaptionText({field,label,value,stored,partial,disabled,validate,preview,remember,commit,reset}:{
  field:CaptionContentField;label:string;value:string;stored:boolean;partial?:string;disabled:boolean
  validate:(value:string)=>string|null;preview:(value:string|null)=>void
  remember:(value:string|undefined)=>void;commit:(value:string)=>Promise<boolean>;reset:ReactNode
}) {
  const id=useId()
  const [draft,setDraft]=useState<string|null>(null)
  const [saving,setSaving]=useState(false)
  const inFlight=useRef(false)
  const composition=useRef(false)
  useEffect(()=>setDraft(null),[value,disabled])
  const text=disabled?value:draft??partial??value
  const formatted=field==="text.formatted"
  const error=!disabled && (draft!==null || partial!==undefined) ? validate(text) : null
  const changed=!stored || value!==text
  const canRetry=!disabled && !saving && !error && partial!==undefined && changed
  function update(next:string) {
    const problem=validate(next)
    remember(problem?next:undefined)
    preview(problem?null:next)
  }
  function cancel() {
    setDraft(null)
    remember(undefined)
    preview(null)
  }
  async function finish(explicit=false) {
    if(disabled || inFlight.current || composition.current ||
      draft===null && partial===undefined && (!explicit || stored))return
    const problem=validate(text)
    if(problem){remember(text);preview(null);return}
    if(!changed){cancel();return}
    inFlight.current=true
    setSaving(true)
    preview(null)
    if(await commit(text)) cancel()
    else remember(text)
    inFlight.current=false
    setSaving(false)
  }
  return <Field className="property-row" data-property-id={field} data-invalid={!!error}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="property-value-action">
      <Textarea id={id} className="min-h-8 w-full min-w-0 flex-1 resize-y text-sm" rows={formatted?3:1}
        placeholder={field==="text.fallback"?"Optional":undefined} disabled={disabled} readOnly={saving} value={text} maxLength={8192}
        aria-invalid={!!error} aria-describedby={error?id+"-error":canRetry?id+"-retry":formatted?id+"-help":undefined}
        onChange={event=>{const next=event.currentTarget.value;setDraft(next);if(!composition.current)update(next)}}
        onCompositionStart={()=>{composition.current=true}}
        onCompositionEnd={event=>{composition.current=false;update(event.currentTarget.value)}}
        onBlur={()=>{if(!canRetry)void finish()}}
        onKeyDown={event=>{
          if(event.nativeEvent.isComposing || composition.current || inFlight.current)return
          if(event.key==="Escape"){event.preventDefault();event.stopPropagation();cancel()}
          if(event.key==="Enter" && (event.ctrlKey||event.metaKey)){event.preventDefault();void finish(true)}
        }}/>
      {reset}
    </div>
    {canRetry && <FieldDescription role="status" id={id+"-retry"}>Couldn’t save this caption. Press Ctrl+Enter to retry or Esc to discard.</FieldDescription>}
    {error?<FieldError id={id+"-error"}>{error}</FieldError>:
      formatted && <FieldDescription id={id+"-help"}>{formattedCaptionHelp}</FieldDescription>}
  </Field>
}

interface PairChild {
  field:string
  label:string
  marker:string
  value:number|null
  editable:boolean
}

function PropertyPair({label,cells,missing,renderInput}:{label:string;cells:PairChild[];missing?:string;
  renderInput:(cell:PairChild & {value:number})=>ReactNode}) {
  return <FieldSet className="min-w-0 gap-0">
    <FieldLegend variant="label">{label}</FieldLegend>
    <div className="property-axes">
      {cells.map(cell=>cell.editable && cell.value!==null?renderInput({...cell,value:cell.value}):
        <Field key={cell.field} data-property-id={cell.field} className="min-w-0">
          <div className="property-calculated">
            <span>{cell.marker}</span>
            <output aria-label={cell.label} aria-description="Calculated in design pixels">{cell.value===null?missing:formatStudioNumber(cell.value)}</output>
            {cell.value!==null && <span aria-hidden="true" className="property-unit">px</span>}
          </div>
        </Field>)}
    </div>
  </FieldSet>
}

function CompoundProperty({label,summary,search,open,setOpen,preview,children}:{label:string;summary:string;search:string;
  open:boolean;setOpen:(value:boolean)=>void;preview?:ReactNode;children:ReactNode}) {
  const id=useId()
  const [collapsedSearch,setCollapsedSearch]=useState("")
  const expanded=search?search!==collapsedSearch:open
  return <Accordion value={expanded?[id]:[]} onValueChange={next=>{
    if(search)setCollapsedSearch(next.length?"":search)
    else setOpen(!!next.length)
  }}>
    <AccordionItem value={id}>
      <AccordionTrigger className="property-compound-trigger" aria-label={label} aria-describedby={id+"-summary"}>
        <span>{label}</span><span id={id+"-summary"} className="property-summary">{summary}</span>
      </AccordionTrigger>
      <AccordionContent className="property-compound-body">
        {preview}<div className="property-compound-fields">{children}</div>
      </AccordionContent>
    </AccordionItem>
  </Accordion>
}

const insetNames={left:"Left",top:"Top",right:"Right",bottom:"Bottom"} as const
type InsetEdge=keyof typeof insetNames
const insetOrder:readonly InsetEdge[]=["left","top","right","bottom"]

function insetSummary({left,top,right,bottom}:BoxEdges){
  if(left===right && top===bottom)return left===top?`All ${formatStudioNumber(left)} px`:`H ${formatStudioNumber(left)} · V ${formatStudioNumber(top)} px`
  return `L ${formatStudioNumber(left)} · T ${formatStudioNumber(top)} · R ${formatStudioNumber(right)} · B ${formatStudioNumber(bottom)} px`
}

function BoxPreview({size,inner,kind,edges,focused}:{size:LayoutSize;inner:{left:number;top:number;width:number;height:number};
  kind:"hit"|"padding";edges:BoxEdges;focused:InsetEdge|null}) {
  const right=inner.left+inner.width,bottom=inner.top+inner.height
  const x=Math.min(inner.left,0),y=Math.min(inner.top,0)
  const width=Math.max(size.width,right)-x,height=Math.max(size.height,bottom)-y
  if(width<=0 || height<=0)return <span role="status">Empty bounds</span>
  const scale=Math.min(88/width,64/height)
  const box=(l:number,t:number,w:number,h:number)=>({left:(l-x)*scale,top:(t-y)*scale,width:w*scale,height:h*scale})
  const bands={
    left:box(0,0,inner.left,size.height),right:box(right,0,Math.max(0,size.width-right),size.height),
    top:box(0,0,size.width,inner.top),bottom:box(0,bottom,size.width,Math.max(0,size.height-bottom)),
  }
  const label=kind==="padding"?"Padding between outer bounds and content box":"Hit region compared to visual bounds"
  return <div className="property-box-preview" role="img" aria-label={`${label}. ${insetSummary(edges)}.`}>
    <div style={{width:width*scale,height:height*scale}}>
      <span className="visual-bounds" data-preview={kind} style={box(0,0,size.width,size.height)}/>
      <span className={kind==="padding"?"content-bounds":"hit-bounds"} data-focus-edge={focused??undefined}
        style={box(inner.left,inner.top,inner.width,inner.height)}/>
      {kind==="padding" && focused && <span className="padding-band" data-edge={focused} style={bands[focused]}/>}
    </div>
  </div>
}

function HitRegionPreview({size,settings,focused}:{size?:LayoutSize;settings:RowHitSettings;focused:InsetEdge|null}) {
  if(!size)return <span role="status">Size unavailable</span>
  const region=mainMenuHitRegion({x:size.width/2,y:0},size,settings,0)
  if(!region || region.mode!==HitArea.Insets)return <span role="status">Hit region unavailable</span>
  return <BoxPreview kind="hit" size={size} edges={settings.insets} focused={focused}
    inner={{left:region.left,top:region.top,width:region.right-region.left,height:region.bottom-region.top}}/>
}

function PaddingPreview({size,edges,focused}:{size?:LayoutSize;edges:BoxEdges;focused:InsetEdge|null}) {
  if(!size)return <span role="status">Size unavailable</span>
  const inner=rowContentBox({x:size.width/2,y:0},size,edges)
  return <BoxPreview kind="padding" size={size} inner={inner} edges={edges} focused={focused}/>
}

function InstanceName({owner,alias,disabled,edit}:{owner:BrowserRow;alias?:string;disabled:boolean;edit:(command:EditCommand)=>void}){
  const id=useId(),[draft,setDraft]=useState<string|null>(null)
  const value=draft??owner.label
  const invalid=!validInstanceName(value)
  function commit(){
    if(draft===null || invalid)return
    if(draft!==owner.label)edit({command:"rename",element:owner.id,value:draft})
    setDraft(null)
  }
  return <Field className="property-row" data-invalid={invalid} data-property-id="core.name">
    <FieldLabel htmlFor={id}>{owner.kind==="screen"?"Document Name":"Instance Name"}</FieldLabel>
    <div className="flex items-center gap-1">
      <Input id={id} disabled={disabled} value={value} aria-invalid={invalid}
        aria-describedby={invalid?id+"-error":undefined} onChange={e=>setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setDraft(null)}
          if(e.key==="Enter"){e.preventDefault();commit()}
        }}/>
      {alias!==undefined && <Button size="icon-xs" variant="ghost"
        aria-label={owner.instance?"Reset Name to Creation Defaults":"Restore Original Name"} disabled={disabled}
        onMouseDown={e=>e.preventDefault()} onClick={()=>{setDraft(null);edit({command:"rename",element:owner.id,value:null})}}><RotateCcw/></Button>}
    </div>{invalid && <FieldError id={id+"-error"}>Enter a name with 1 to 128 characters and no control characters.</FieldError>}
  </Field>
}

export function ElementProperties({installation,owner,values,geometry,originalGeometry,sizing,hit,hitPreview,hitSize,captionFields,game,hudSample,
  padding,paddingPreview,paddingSize,contentSize,contentAtFontSize,contentAtFields,cropPreview,originalFields,appearance,edit,readOnly:modeReadOnly,drafts,setDraft,previewField,
  imageValues,imagePreview,previewImage,alias,locked,inheritedLock,fonts,fontFace,originalFace,fontAvailability,stateFaces,stateFaceOriginals,previewState,glyphCoverage,frame,backdropAlpha,headingExtent,highlightReadout,cursorReadout,cursorConditionValue}:{installation:string;owner:BrowserRow;alias?:string;
  locked:boolean;inheritedLock:boolean;
  geometry?:MenuGeometry;originalGeometry?:MenuGeometry;sizing?:InspectorSizing;originalFields?:Record<string,number>;
  hit?:RowHitSettings;hitPreview?:RowHitSettings;hitSize?:LayoutSize;
  padding?:BoxEdges;paddingPreview?:BoxEdges;paddingSize?:LayoutSize;contentSize?:LayoutSize;
  contentAtFontSize?:(size:number,sample:AppearanceSample)=>LayoutSize|undefined;
  contentAtFields?:(fields:Record<string,number>)=>LayoutSize|undefined;
  cropPreview?:ImageCrop;
  imageValues?:ImageResourceValues;imagePreview?:ImageSelection;
  previewImage:(field:ImageResourceField,value?:ResourceValue)=>void;
  captionFields?:CaptionInspector;
  hudSample?:HudCaptionSample;
  fonts?:{faces:StudioFontFace[];error?:string};fontFace?:FontFaceId;originalFace?:FontFaceId;
  fontAvailability:(face?:FontFaceId)=>string|undefined;stateFaces?:Record<string,FontFaceId>;stateFaceOriginals?:Record<string,FontFaceId>;
  previewState:AppearanceSample;glyphCoverage?:readonly string[];
  game:GameLanguageInspector;
  appearance?:{originals:AppearanceValues;values:AppearanceValues;hasStates:boolean};
  frame?:{preview?:FrameNumbers;tint:Rgba8;geometry?:Float32Array};
  backdropAlpha:number;
  headingExtent?:LayoutSize;
  highlightReadout?:HighlightReadout;
  cursorReadout?:CursorAppearance;
  cursorConditionValue?:typeof settledCursorCondition|null;
  values:Record<string,number>;edit:(command:EditCommand)=>Promise<boolean>;readOnly:boolean;
  drafts:Record<string,string>;setDraft:(field:string,text:string|undefined)=>void;previewField:(field:string,next:number|string|Rgba8|null)=>void}) {
  const id=owner.id,title=alias??(owner.kind==="screen"?owner.screen!.name:owner.label)
  const readOnly=modeReadOnly||locked
  const baseline=owner.instance?"Creation Defaults":"Original"
  const identity=sourceProperties(owner)
  const captionKey=owner.hudCaption?.key??(id===mainHeading?owner.screen?.titleKey:owner.entry?.captionKey)
  const caption=hudSample?.text??(id===mainHeading?owner.screen?.titleCaption:owner.entry?.caption)
  const resourceOwner=imageOwner(id)
  const selectedImage=resolveImage(id===mainCursorShadow?mainCursorSprite:id,imageValues)
  const sourceSize=useSourceSize(installation,imagePreview?.image??selectedImage?.image)
  const descriptor=identity.find(field=>field.id==="core.descriptor")?.value
  const [query,setQuery]=useState("")
  const [expanded,setExpanded]=useState<Category[]>(["Position","Layout","Typography","Appearance","Animation","Effects","Pointer","Sprite","Source"])
  const [appearanceState,setAppearanceState]=useState<AppearanceSample>("normal")
  const [collapsedMatches,setCollapsedMatches]=useState<Category[]>([])
  const [focusedInset,setFocusedInset]=useState<InsetEdge|null>(null)
  const [hitInsetsOpen,setHitInsetsOpen]=useState(false)
  const [focusedPadding,setFocusedPadding]=useState<InsetEdge|null>(null)
  const [paddingOpen,setPaddingOpen]=useState(false)
  const [cropOriginOpen,setCropOriginOpen]=useState(false)
  const [cropSizeOpen,setCropSizeOpen]=useState(false)
  const [openCorners,setOpenCorners]=useState<string[]>([])
  const [openCursorPairs,setOpenCursorPairs]=useState<string[]>([])
  const search=useRef<HTMLInputElement>(null)
  const normalized=query.trim().toLowerCase()
  const original=elementNumbers(id,owner.instance?.preset)
  const scale=original?.["text.scaleX"]
  const scaleValue=values["text.scaleX"]??originalFields?.["text.scaleX"]??scale?.original
  const verticalScale=original?.["text.scaleY"]
  const matches=(...labels:string[])=>labels.some(label=>label.toLowerCase().includes(normalized))
  const highlight=id===mainHighlight
  const highlightShadow=id===mainHighlightShadow
  const cursorOwner=id===mainCursor, cursorSprite=id===mainCursorSprite, cursorShadow=id===mainCursorShadow
  const paintCategory=cursorSprite?"Sprite":cursorShadow?"Effects":"Appearance"
  const polygon=!!frame || highlight
  const frameValues=polygon?{...originalFields,...values}:undefined
  const frameFill=frameValues?.["surface.fill"]
  const frameImage=imageValues?.[frameTexture] as ImageId|undefined
  const frameWrap=frameValues?.[textureAddress]===TextureAddress.Wrap
  const frameOutOfClamp=frameUvFields.some(field=>frameValues?.[field]!==undefined &&
    (frameValues[field]<0 || frameValues[field]>1))
  const frameFillColour=appearance?.values["surface.color"]??(frameFill===2?[255,255,255,255] as const:frame?.tint)
  const capturedPoints=frame && framePoints(originalFields!)
  const framePointsInPreview=frame && framePoints({...frameValues,...frame.preview}).map(([x,y],index)=>{
    const geometry=frame.geometry
    if(!geometry)return [x,y]
    const [originalX,originalY]=capturedPoints![index]
    const slot=frameCorners[index].slot*2
    return [geometry[slot]+x-originalX,geometry[slot+1]+y-originalY]
  })
  const frameBounds=framePointsInPreview && [0,1].map(axis=>{
    const coordinates=framePointsInPreview.map(point=>point[axis])
    return Math.max(...coordinates)-Math.min(...coordinates)
  })
  const borderVisible=frameValues?.["surface.border"]===1
  const visibleCorners=frame?frameCorners.filter(({label})=>matches("Geometry",label,`${label} X`,`${label} Y`)):[]
  const visibleUvCorners=polygon && frameFill===2?
    frameCorners.filter(({label})=>matches("Texture Mapping",label,`${label} U`,`${label} V`)):[]
  const visibleCornerColours=frame && frameFill!==0?
    frameCorners.filter(({label})=>matches("Corner Colours",`${label} Colour`)):[]
  const frameSource=frame?[
    {field:"core.parent",label:"Owner",value:owner.parent!},
    {field:"polygon.order",label:"Corner Order",value:framePerimeter.map(index=>frameCorners[index].label).join(" → ")},
    {field:"source.framePhase",label:"Phase",value:backdropPhaseLabel(backdropAlpha)},
    {field:"source.bounds",label:"Evaluated Bounds",value:
      `W ${formatStudioNumber(frameBounds![0])} · H ${formatStudioNumber(frameBounds![1])} px`},
  ].filter(({label,value})=>matches("Source",label,value)):[]
  const focusEntry=highlightEntries.find(({id})=>id===highlightReadout?.entry)
  const sourceBounds=highlightReadout?.bounds
  const highlightSource=highlight?[
    {field:"sp.highlight.binding",label:"Focused Entry",value:focusEntry?.label??"Unavailable"},
    {field:"source.bounds",label:"Source Bounds",value:sourceBounds?
      `X ${formatStudioNumber(sourceBounds[0])} · Y ${formatStudioNumber(sourceBounds[1])} · W ${formatStudioNumber(sourceBounds[2]-sourceBounds[0])} · H ${formatStudioNumber(sourceBounds[3]-sourceBounds[1])} px`:
      "Unavailable"},
  ].filter(({label,value})=>matches("Source",label,value)):[]
  const geometryBasis=frameValues?.[highlightGeometry]??0
  const highlightCorners=highlight && geometryBasis===1?
    frameCorners.filter(({label})=>matches("Geometry",label,`${label} X Offset`,`${label} Y Offset`)):[]
  const backdropStyle=values[motionStyle]??originalFields?.[motionStyle]??0
  const backdropStyleOptions=motionStyles.some(option=>option.value===backdropStyle)?motionStyles:
    [...motionStyles,{value:backdropStyle,label:"Unsupported Style",disabled:true,
      reason:"Design uses Source Timing for this saved style. Choose a supported style or Reset to Original."}]
  const showBackdropStyle=(id===mainBackdrop || highlight) && matches("Animation","Animation Style",...motionStyles.map(option=>option.label))
  const backdropNumbers=(highlight?highlightMotionFields:id===mainBackdrop?backdropMotionFields:[])
    .filter(([,spec])=>matches("Animation",spec.label))
  const showBackdropPhase=id===mainBackdrop && matches("Animation","Transition Phase","Evaluated Phase")
  const showHighlightPhase=highlight && matches("Animation","Evaluated Phase")
  const fontSizeSpec=original?.[textSize]
  const fontSize=values[textSize]??originalFields?.[textSize]??fontSizeSpec?.original
  const showFontSize=fontSizeSpec && fontSize!==undefined && matches("Typography","Font Size")
  const roleLabel=owner.hudCaption?"Source Font Role":"Vice City Style Preset"
  const showFontFamily=fontSizeSpec && matches("Typography","Font Family",roleLabel)
  const fontRole:FontRole|undefined=owner.hudCaption?"Bank":id===mainHeading?"Heading":owner.instance?undefined:"Standard"
  const defaultRole=fontRole??"Heading"
  const roleFace=fonts?.faces.find(face=>originalFace?face.id===originalFace:matchesRoleFace(defaultRole,face))
  const defaultFace=roleFace?`${roleFace.family} ${roleFace.style}`:originalFace?"Unavailable font":
    `${defaultFontLabels[defaultRole]} unavailable`
  const showFontScale=scale && scaleValue!==undefined && matches("Typography","Horizontal Font Scale")
  const headingOffsets=id===mainHeading?[[headingShadowX,"Heading Shadow X"],[headingShadowY,"Heading Shadow Y"]] as const:[]
  const visibleHeadingOffsets=headingOffsets.filter(([,label])=>matches("Effects",label))
  const originalHeadingShadow=appearance?.originals[headingShadowColour]
  const showHeadingShadow=originalHeadingShadow && matches("Effects","Heading Shadow Colour")
  const headingSource=id===mainHeading?[
    {field:"source.placement",label:"Source Anchor",value:`Right ${formatStudioNumber(headingAnchor.right)} · Top ${formatStudioNumber(headingAnchor.top)} px`},
    {field:"source.bounds",label:"Measured Bounds",value:headingExtent?
      `W ${formatStudioNumber(headingExtent.width)} · H ${formatStudioNumber(headingExtent.height)} px`:"Unavailable"},
  ].filter(({label,value})=>matches("Source",label,value)):[]
  const showHudScale=hudSample && matches("Typography","Source Font Scale","Horizontal Font Scale","Vertical Font Scale")
  const originalTextColour=appearance?.originals[textColour]
  const originalTint=appearance?.originals[imageTint]
  const showTextColour=originalTextColour && matches("Appearance","Text Colour")
  const showTint=originalTint && matches("Appearance","Image Tint")
  const visibleBackdropColours=backdropColourFields.filter(field=>
    appearance?.originals[field] && matches("Appearance",backdropColours[field].label))
  const opacity=original?.[surfaceOpacity]
  const opacityValue=values[surfaceOpacity]??originalFields?.[surfaceOpacity]??opacity?.original
  const showOpacity=opacityValue!==undefined && matches(paintCategory,"Opacity")
  const fitValue=original?.[imageFit] && (values[imageFit]??originalFields?.[imageFit])
  const repeatable=selectedImage && imageRepeatable(selectedImage)
  const fittingOptions=repeatable?repeatableImageFitOptions:imageFitOptions
  const showImageFit=fitValue!==undefined && matches("Image Layout","Image Fit",...fittingOptions.map(option=>option.label))
  const imageAlignment=imageAlignmentFields.filter(({label,options})=>matches("Image Layout",label,...options))
  const showImageAlignment=fitValue!==undefined && imageAlignment.length>0
  const crop=imageCrop(id,selectedImage?.image,values,originalFields)
  const cropGroups=crop?imageCropGroups.filter(({label,axes})=>matches("Image Layout",label,...axes.map(axis=>cropFieldLabels[axis]))):[]
  const filterValue=original?.[textureFilter] && (values[textureFilter]??originalFields?.[textureFilter])
  const showTextureFilter=!polygon && filterValue!==undefined && matches(paintCategory,"Texture Filter","Nearest","Linear")
  const address=originalFields?.[textureAddress]
  const addressValue=address===undefined?undefined:values[textureAddress]??address
  const addressingOptions=repeatable?repeatableAddressOptions:addressOptions
  const showAddress=!polygon && addressValue!==undefined && matches("Appearance","Texture Addressing",...addressingOptions.map(option=>option.label))
  const captionValues=captionFields && {...captionFields.original,...captionFields.values}
  const captionMode=captionValues?.["text.mode"]??"gxt"
  const captionOwner=supportsCaptionTypography(id)
  const authoredText=captionOwner && !!captionFields &&
    usesAuthoredCaptionTypography(captionFields.original,captionFields.values,!!owner.instance)
  const showVerticalScale=verticalScale && (id===mainHeading || authoredText) && matches("Typography","Vertical Font Scale")
  const getTypography=(field:TypographyField)=>typographyValue(field,values,originalFields)
  const exactCaptionFace=authoredText?(fontFace?fonts?.faces.find(face=>face.id===fontFace):roleFace):undefined
  const fontVariants=exactCaptionFace && fonts?[
    {field:"text.weight",label:"Font Weight",kind:"weight",
      faces:exactFontVariants(fonts.faces,exactCaptionFace,"weight")},
    {field:"text.style",label:"Font Style",kind:"slope",
      faces:exactFontVariants(fonts.faces,exactCaptionFace,"slope")},
  ] as const:[]
  const visibleVariants=fontVariants.filter(({label})=>matches("Typography",label))
  const captionBackgroundEnabled=authoredText && getTypography(textBackground)===1
  const captionBackground=authoredText && matches("Effects","Text Background")
  const captionBackgroundOnly=captionBackgroundEnabled && matches("Effects","Background Behind Text Only")
  const captionEffectNumbers=authoredText?([
    {field:textShadowOffset,label:"Drop Shadow Offset",step:1},
    {field:textOutlineWidth,label:"Outline Width",step:0.25},
  ] as const).filter(({label})=>matches("Effects",label)):[]
  const captionEffectColours=authoredText?([
    {field:textBackgroundColour,label:"Text Background Colour",active:captionBackgroundEnabled},
    {field:textShadowColour,label:"Shadow Colour",active:getTypography(textShadowOffset)>0},
    {field:textOutlineColour,label:"Outline Colour",active:getTypography(textOutlineWidth)>0},
  ] as const).filter(({active,label})=>active && matches("Effects",label)):[]
  const alignment=getTypography(textAlign)
  const wrapping=getTypography(wrapRule)
  const wrapBound=wrapBounds[alignment]
  const boundsDraft=wrapping!==TextWrap.NoWrap && drafts[wrapBound.field]!==undefined
  const showAlignment=authoredText && matches("Typography","Text Alignment",...textAlignOptions.map(option=>option.label))
  const showWrapping=authoredText && matches("Typography","Wrapping",...textWrapOptions.map(option=>option.label))
  const showWrapBound=authoredText && wrapping!==TextWrap.NoWrap && matches("Typography",wrapBound.label)
  const slantReferenceDraft=slantReferences.some(item=>drafts[item.field]!==undefined)
  const typographyNumbers=authoredText?[
    ...spacingFields,...(getTypography(slant)!==0?slantReferences:[]),
  ].filter(({label})=>matches("Typography",label)):[]
  const scaleY=values["text.scaleY"]??originalFields?.["text.scaleY"]??verticalScale?.original??1
  const discardBound="Save or discard the wrap edge draft before changing this option."
  const activeContent=contentFields[captionMode]
  const showMode=matches("Content","Text Mode",...Object.values(captionLabels))
  const showCaption=matches("Content","Resolved Caption",captionFields?.resolved.text??caption??"")
  const showContent=matches("Content",activeContent.label,captionValues?.[activeContent.field]??"")
  const showFallback=captionMode==="gxt" && matches("Content",fallbackLabel,captionValues?.["text.fallback"]??"")
  const placementRecords = originalGeometry && id!==mainHeading ? owner.entry ? [
    {id:"source.placementRule",label:"Placement Rule",value:placementLabels[originalGeometry.placement]},
    {id:"source.declaredLocation",label:"Declared Location",value:`X ${formatStudioNumber(owner.entry.x)} · Y ${formatStudioNumber(owner.entry.y)} px`},
    {id:"source.evaluatedLocation",label:"Evaluated Location",value:`X ${formatStudioNumber(originalGeometry.x)} · Y ${formatStudioNumber(originalGeometry.y)} px`},
    {id:"source.hitPolicy",label:"Hit Policy",value:"Source row band"},
  ] : [
    {id:"source.placement",label:"Source Placement",value:`X ${formatStudioNumber(originalGeometry.x)} · Y ${formatStudioNumber(originalGeometry.y)} px`},
  ] : hudSample?[
    {id:"source.placement",label:"Source Anchor",value:`Right ${formatStudioNumber(hudSample.right)} · Bottom ${formatStudioNumber(hudSample.bottom)} px`},
  ]:[]
  const visibleRecords=placementRecords.filter(record=>matches("Original Settings",record.label,record.value))
  const groups:Category[]=[]
  if(highlightSource.length) groups.push("Source")
  const cursorPointer=cursorOwner && matches("Pointer","Input Owner","Pointer Shown","Runtime Visible","Visibility Condition")
  const cursorSize=cursorOwner && matches("Sprite","Cursor Size","Cursor Width","Cursor Height")
  const cursorHotspot=cursorOwner && matches("Sprite","Hotspot X","Hotspot Y")
  const imageCategory=cursorSprite?"Sprite":"Image Resource"
  const imageLabel=cursorSprite?"Cursor Image":"Image"
  const showCursorTint=(cursorSprite || cursorShadow) && matches(paintCategory,cursorSprite?"Cursor Tint":"Shadow Tint")
  const cursorPaintField=cursorSprite?cursorTint:cursorShadowTint
  const cursorPaint=showCursorTint && appearance?.originals[cursorPaintField]
  const showCursorOffset=cursorShadow && matches("Effects","Shadow Offset","Shadow X Offset","Shadow Y Offset")
  const cursorSource=cursorOwner && matches("Source","Pointer Position")
  if(cursorPointer) groups.push("Pointer")
  if(original && geometry && matches("Position","Placement","Location","X","Y",...geometry.choices.map(mode=>placementLabels[mode]))) groups.push("Position")
  const insetSearch=!!normalized && matches("Hit Insets",...insetOrder.map(edge=>"Hit Inset "+insetNames[edge]))
  const paddingSearch=!!normalized && matches("Padding",...insetOrder.map(edge=>"Padding "+insetNames[edge]))
  const matchHit=hit && (matches("Layout","Hit Area","Source","Element Bounds","Insets") || hit.mode===HitArea.Insets && insetSearch)
  if(original && sizing && (matches("Layout","Sizing","Size","Dimensions","W","H","Width","Height","Content","Fixed") || matchHit || padding && paddingSearch)) groups.push("Layout")
  const showHudKey=owner.hudCaption && matches("Content","Design Sample Key",captionKey??"")
  if(captionFields ? showMode||showContent||showFallback||showCaption : captionKey && (showCaption||showHudKey)) groups.push("Content")
  if(showFontFamily || showFontSize || showFontScale || showVerticalScale || showHudScale
    || showAlignment || showWrapping || showWrapBound || typographyNumbers.length || visibleVariants.length) groups.push("Typography")
  const showImage=!!resourceOwner?.field && matches(imageCategory,imageLabel,...Object.values(frontendImages).map(item=>item.label))
  const showMask=!!resourceOwner?.field && matches(imageCategory,"Mask","No Mask",...Object.values(frontendMasks).map(item=>item.label))
  const showSourceSize=!!resourceOwner && matches(imageCategory,"Source Size",sourceSize)
  if(cursorSize || cursorHotspot || cursorSprite && (showCursorTint || showOpacity || showTextureFilter)) groups.push("Sprite")
  if(cursorShadow && (showCursorOffset || showCursorTint || showOpacity)) groups.push("Effects")
  if(visibleHeadingOffsets.length || showHeadingShadow || captionBackground || captionBackgroundOnly ||
    captionEffectNumbers.length || captionEffectColours.length) groups.push("Effects")
  if((showImage || showMask || showSourceSize) && !groups.includes(imageCategory)) groups.push(imageCategory)
  if(showImageFit || showImageAlignment || cropGroups.length) groups.push("Image Layout")
  const showHighlightFade=highlight && matches("Appearance","Highlight Fade","Settled Menu","Follow Menu Fade")
  const showShadow=highlightShadow && matches("Appearance","Shadow","Shadow Visible","Shadow Offset","Shadow X Offset","Shadow Y Offset","Shadow Colour")
  if(paintCategory==="Appearance" && (showOpacity || showTextureFilter || showAddress || showTextColour || showTint ||
    visibleBackdropColours.length || showHighlightFade || showShadow))
    groups.push("Appearance")
  if(originalTextColour && appearance?.hasStates && matches("Appearance States","State","Text Colour","Font Family","Font Size",
    ...appearanceSamples.flatMap(sample=>[sample.label,`${sample.label} Font Family`,`${sample.label} Font Size`]))) groups.push("Appearance States")
  if(polygon && matches("Fill","Fill Style","Fill Colour","Selection Fill","Transparent","Solid","Image","Background Image"))groups.push("Fill")
  if(polygon && matches("Stroke","Border Visible","Border Style","Stroke Position","Border Width","Border Colour"))groups.push("Stroke")
  const showHighlightGeometry=highlight && matches("Geometry","Geometry Basis","Source","Authored Offsets","Highlight Insets",
    ...highlightInsets.map(field=>field.replace("sp.highlight.inset","Highlight Inset ")))
  if(visibleCorners.length || showHighlightGeometry || highlightCorners.length)groups.push("Geometry")
  if(frameFill===2 && (visibleUvCorners.length || matches("Texture Addressing","Texture Filter","Wrap","Clamp","Linear","Nearest")))groups.push("Texture Mapping")
  if(visibleCornerColours.length)groups.push("Corner Colours")
  if(showBackdropStyle || backdropNumbers.length || showBackdropPhase || showHighlightPhase) groups.push("Animation")
  if(frameSource.length || cursorSource || headingSource.length)groups.push("Source")
  const visibleIdentity=identity.filter(field=>(!frame || field.id!=="core.parent") && matches("Identity",field.label,field.value))
  if(owner.screen?.id==="MENUPAGE_START_MENU" && owner.kind!=="screen" && matches("Visibility","Editor Locked","Editor Locking"))groups.push("Visibility")
  const showName=owner.screen?.id==="MENUPAGE_START_MENU" && matches("Identity","Name",title)
  if(visibleIdentity.length || showName) groups.push("Identity")
  if(visibleRecords.length && !owner.instance) groups.push("Original Settings")
  if(matches("Game","Language",...game.inventory.languages.map(language=>language.name))) groups.push("Game")
  function filter(value:string){setQuery(value);setCollapsedMatches([])}
  const set=(field:string)=>(value:number)=>{if(!readOnly)edit({command:"set",element:id,field,value})}
  const draftProps=(field:string)=>({partial:readOnly?undefined:drafts[field],remember:(text:string|undefined)=>setDraft(field,text),
    preview:(next:number|null)=>previewField(field,next),disabled:readOnly})
  function resetField(field:string,label:string,available=Object.hasOwn(values,field)){
    if(!available)return null
    return <PropertyReset label={`Reset ${label} to ${baseline}`} disabled={readOnly} reset={()=>{
      setDraft(field,undefined)
      previewField(field,null)
      edit({command:"reset",element:id,field})
    }}/>
  }
  function imagePicker(field:ImageResourceField,label:string,value:ResourceValue,items:ImageResourceOption[]){
    return <ImageResourcePicker identity={installation} field={field} label={label}
      value={value} items={items} disabled={readOnly} preview={next=>previewImage(field,next)}
      commit={next=>edit({command:"set",element:id,field,value:next})}
      reset={resetField(field,label,Object.hasOwn(imageValues??{},field))}/>
  }
  function imageOptionError(image:ImageId){
    const candidate=imageCrop(id,image,values,originalFields)
    return imageMaskError(image,selectedImage!.mask) ||
      (candidate && imageCropError(candidate,frontendImages[image])) ||
      imageSamplingError({image,mask:selectedImage!.mask})
  }
  function imageSamplingError(selection:ImageSelection){
    if(imageRepeatable(selection))return null
    if(fitValue===ImageFit.Tile)return imageTileError
    return addressValue===TextureAddress.Wrap?imageWrapError:null
  }
  function setCaption(field:CaptionField) {
    return (value:string)=>readOnly?Promise.resolve(false):edit({command:"set",element:id,field,value})
  }
  function captionReset(field:CaptionField,label:string){
    return resetField(field,label,!!captionFields && Object.hasOwn(captionFields.values,field) &&
      (!isTranslationField(field) || captionFields.availableLanguage))
  }
  function captionText(field:CaptionContentField,label:string){
    const translated=isTranslationField(field)
    return <CaptionText key={translated?field+"@"+game.saved:field} field={field} label={label} value={captionValues?.[field]??""}
      stored={!translated || Object.hasOwn(captionFields!.values,field)}
      partial={drafts[field]} disabled={readOnly || translated && !captionFields!.availableLanguage}
      validate={value=>captionFields!.validate(field,value)}
      remember={text=>setDraft(field,text)} preview={value=>previewField(field,value)} commit={setCaption(field)}
      reset={captionReset(field,label)}/>
  }
  function appearanceColour(field:AppearanceField, label:string, effective:Rgba8, inherited:string) {
    const ownValue=appearance?.values[field]
    return <PropertyColour key={field} field={field} label={label} value={ownValue??effective}
      origin={ownValue?"Instance Override":inherited} disabled={readOnly}
      drafts={drafts} setDraft={setDraft}
      preview={next=>previewField(field,next)} commit={value=>edit({command:"set",element:id,field,value})}
      reset={ownValue && <PropertyReset label={`Reset ${label} to ${baseline}`} disabled={readOnly} reset={()=>{
        for(const channel of colourChannels) setDraft(`${field}.draft.${channel}`,undefined)
        previewField(field,null)
        edit({command:"reset",element:id,field})
      }}/>}/>
  }
  function setExactCaptionFace(value:FontFaceId){
    return value===roleFace?.id ? edit({command:"reset",element:id,field:textFace}) :
      edit({command:"set",element:id,field:textFace,value})
  }
  function frameCorner(corner:(typeof frameCorners)[number],uv=false,offset=false){
    const axes=uv?frameUvAxes:frameAxes
    const fields=axes.map(axis=>offset?highlightCornerField(corner.id,axis):`${uv?"uv":"polygon"}.${corner.id}${axis}`)
    const evaluated={...frameValues,...frame?.preview}
    const summary=axes.map((axis,index)=>`${axis} ${formatStudioNumber(evaluated[fields[index]]!)}`).join(" · ")+(uv?"":" px")
    const key=fields[0]
    return <CompoundProperty key={key} label={corner.label} summary={summary} search={normalized}
      open={openCorners.includes(key)}
      setOpen={open=>setOpenCorners(previous=>open?[...previous,key]:previous.filter(id=>id!==key))}>
      <div className="property-axes property-frame-axes">
        {fields.map((field,index)=>{
          const axis=axes[index], label=`${corner.label} ${axis}${offset?" Offset":""}`
          const spec=uv && !frameWrap?{...original![field],min:0,max:1}:original![field]
          return <PropertyNumberField key={field} field={field} label={label} marker={axis}
            value={frameValues![field]} spec={spec} step={0.01}
            presentation={uv?{scale:1,description:"Normalized texture coordinate"}:undefined}
            validate={uv || offset?undefined:value=>frameGeometryError(framePoints({...frameValues,[field]:value}))}
            commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>
        })}
      </div>
    </CompoundProperty>
  }
  const validateSize=(field:string,value:number)=>{
    if(!hit || !sizing || (field!=="layout.width" && field!=="layout.height"))return null
    const width=field==="layout.width"?value:sizing.width, height=field==="layout.height"?value:sizing.height
    return hitAreaError(hit.mode,width!==null && height!==null?{width,height}:undefined,hit.insets)
  }
  const pairInput=(group:string,validate?:(field:string,value:number)=>string|null)=>(cell:PairChild & {value:number})=>
    <PropertyNumberField key={cell.field} field={cell.field} label={cell.label} marker={cell.marker}
      value={cell.value} spec={original![cell.field]} resetControl={resetField(cell.field,group?group+" "+cell.label:cell.label)}
      validate={validate?value=>validate(cell.field,value):group==="Size" && hit?value=>validateSize(cell.field,value):undefined}
      commit={set(cell.field)} {...draftProps(cell.field)}/>
  function cursorPair(label:string,fields:readonly string[],labels:readonly string[],markers:readonly string[]){
    const cells=fields.map((field,index)=>({field,label:labels[index],marker:markers[index],editable:true,
      value:values[field]??originalFields?.[field]??original![field].original!}))
    const render=pairInput("",cursorOwner?(field,value)=>cursorGeometryError({...originalFields,...values,[field]:value}):undefined)
    return <CompoundProperty label={label} search={normalized} open={openCursorPairs.includes(label)}
      summary={cells.map(cell=>`${cell.marker} ${formatStudioNumber(cell.value)}`).join(" · ")+" px"}
      setOpen={open=>setOpenCursorPairs(previous=>open?[...previous,label]:previous.filter(pair=>pair!==label))}>
      <div className="property-axes">{cells.map(render)}</div>
    </CompoundProperty>
  }
  function visibilityToggle(field:string,label:string,value:boolean){
    return <div className="property-row" data-property-id={field}>
      <span>{label}</span><div className="property-value-action">
        <Switch.Root aria-label={label} checked={value} disabled={readOnly}
          onCheckedChange={checked=>set(field)(Number(checked))}
          className="inline-flex h-5 w-9 items-center rounded-full bg-muted-foreground p-0.5 data-checked:bg-primary disabled:opacity-60">
          <Switch.Thumb className="size-4 rounded-full bg-background transition-transform data-checked:translate-x-4"/>
        </Switch.Root>
        {resetField(field,label)}
      </div>
    </div>
  }
  function edgeInputs(label:string,fields:Record<InsetEdge,string>,edges:BoxEdges,focus:(edge:InsetEdge|null)=>void,
                      validate:(next:BoxEdges)=>string|null){
    return insetOrder.map(edge=>{
      const field=fields[edge],name=label+" "+insetNames[edge]
      return <div key={field} className="min-w-0" onFocus={()=>focus(edge)} onBlur={()=>focus(null)}>
        <PropertyNumberField field={field} label={name} caption={insetNames[edge]} value={edges[edge]}
          spec={original![field]} commit={set(field)} resetControl={resetField(field,name)}
          validate={value=>validate({...edges,[edge]:value})} {...draftProps(field)}/>
      </div>
    })
  }
  function contentExtent(edges=padding,nextScale=scaleValue){
    if(!contentSize)return undefined
    const width=scaleValue && nextScale!==undefined ? contentSize.width*nextScale/scaleValue : contentSize.width
    const intrinsic={width,height:contentSize.height}
    return edges?paddedSize(intrinsic,edges):intrinsic
  }
  function validateContent(extent:LayoutSize|undefined){
    return hit?hitAreaError(hit.mode,extent,hit.insets):null
  }
  function validateCaptionLayout(field:string,value:number){
    return sizing?.mode===SizingMode.Content && hit && contentAtFields?validateContent(contentAtFields({[field]:value})):null
  }
  function captionSpacingError(changes:Record<string,number>){
    if(!captionOwner)return null
    const candidate={...values,...changes}
    const size=candidate[textSize]??fontSize??defaultMenuFontSize
    const min=appearance?.hasStates?Math.min(size,...appearanceSamples.map(({id})=>
      resolveSampleField(size,textSize,candidate,id,originalFields))):size
    return lineSpacingError(min,candidate["text.scaleY"]??scaleY,candidate[lineSpace]??getTypography(lineSpace),
      candidate[lineHeight]??getTypography(lineHeight))
  }
  function captionChoice(field:string,current:number,options:Choice<number>[]){
    return options.map(option=>{
      const reason=option.value===current?null:boundsDraft?discardBound:validateCaptionLayout(field,option.value)
      return {...option,disabled:!!reason,reason:reason??undefined}
    })
  }
  function validateFontSize(size:number,sample:AppearanceSample="normal"){
    const intrinsic=contentAtFontSize?.(size,sample)
    return validateContent(intrinsic && padding?paddedSize(intrinsic,padding):intrinsic)
  }
  function stateTypography(sample:Exclude<AppearanceSample,"normal">,label:string){
    if(!fontSizeSpec || fontSize===undefined)return null
    const sizeField=stateField(sample,textSize),faceField=stateField(sample,textFace)
    const sizeLabel=`${label} Font Size`,faceLabel=`${label} Font Family`
    const face=stateFaces?.[faceField]
    const lowerFaces={...stateFaces}
    delete lowerFaces[faceField]
    const inherited=resolveSampleField(fontFace??originalFace,textFace,lowerFaces,sample,stateFaceOriginals)
    const inheritedFace=fonts?.faces.find(item=>item.id===inherited)
    const inheritedLabel=inheritedFace?`${inheritedFace.family} ${inheritedFace.style}`:inherited?"Unavailable font":defaultFace
    return <Fragment key={sample}>
      <FontFamilyPicker identity={installation} field={faceField} fieldLabel={faceLabel} faces={fonts?.faces??[]}
        label={`${stateFaceOriginals?.[faceField]?"Creation Default":"Inherited"} · ${inheritedLabel}`}
        value={face} availability={fontAvailability(face??inherited)??fonts?.error}
        glyphCoverage={previewState===sample?glyphCoverage:undefined} disabled={readOnly||!fonts}
        reset={resetField(faceField,faceLabel,!!face)}
        commit={value=>value?edit({command:"set",element:id,field:faceField,value}):edit({command:"reset",element:id,field:faceField})}/>
      <PropertyNumberField field={sizeField} label={sizeLabel} spec={fontSizeSpec} presentation={designPixels} step={0.25}
        value={resolveSampleField<number>(fontSize,textSize,values,sample,originalFields)} commit={set(sizeField)} {...draftProps(sizeField)}
        validate={size=>captionSpacingError({[sizeField]:size})??
          (hit && sizing?.mode===SizingMode.Content?validateFontSize(size,sample):null)}
        resetControl={resetField(sizeField,sizeLabel)}/>
      <FieldDescription>{Object.hasOwn(values,sizeField)?"Font Size · Instance Override":
        originalFields?.[sizeField]!==undefined?"Font Size · Creation Default":"Font Size · Inherited"}</FieldDescription>
    </Fragment>
  }
  function validatePadding(next:BoxEdges){
    if(sizing?.mode!==SizingMode.Content)return null
    const candidate=contentAtFields?.(Object.fromEntries(insetOrder.map(edge=>[paddingFields[edge],next[edge]])))
    return validateContent(contentAtFields?candidate:contentExtent(next))
  }
  function sizingOptions():Choice<SizingMode>[]{
    const contentError=hit && sizing?.mode===SizingMode.Fixed?
      validateContent(contentAtFields?contentAtFields({"layout.sizing":SizingMode.Content}):contentExtent()):null
    let fixedError:string|null=null
    if(sizing?.mode===SizingMode.Content){
      const {width,height}=sizing
      const hasFixedAxes=Object.hasOwn(values,"layout.width") || Object.hasOwn(values,"layout.height")
      const materialize=(!!owner.entry || id===mainHeading) && !hasFixedAxes
      const nextWidth=materialize?width:values["layout.width"]??originalFields?.["layout.width"]
      const nextHeight=materialize?height:values["layout.height"]??originalFields?.["layout.height"]
      if(nextWidth==null || nextHeight==null)fixedError="Wait for Design to measure the element."
      else {
        const widthSpec=original!["layout.width"],heightSpec=original!["layout.height"]
        const within=(value:number,spec:NumberSpec)=>Number.isFinite(value) && value>=spec.min && value<=spec.max
        if(materialize && (!within(nextWidth,widthSpec) || !within(nextHeight,heightSpec))){
          fixedError="Reduce the content size or padding to fit the supported Fixed dimensions."
        }else{
          const fixed=materialize?{width:normalizeAuthoredNumber(nextWidth),height:normalizeAuthoredNumber(nextHeight)}
            :{width:nextWidth,height:nextHeight}
          fixedError=validateContent(fixed)
        }
      }
    }
    return [
      {value:SizingMode.Content,label:"Content",disabled:!!contentError,reason:contentError??undefined},
      {value:SizingMode.Fixed,label:"Fixed",disabled:!!fixedError,reason:fixedError??undefined},
    ]
  }
  return <section className="properties-panel" aria-label="Selected properties">
    <div className="property-header">
      <InputGroup><InputGroupInput ref={search} aria-label="Search Properties" placeholder="Search Properties"
        value={query} onChange={e=>filter(e.target.value)}/>
        <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon>
        {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" aria-label="Clear property search"
          onClick={()=>{filter("");search.current?.focus()}}><X/></InputGroupButton></InputGroupAddon>}</InputGroup>
      <div className="property-owner"><h2>{title}</h2><Badge variant="secondary">{descriptor}</Badge></div>
    </div>
    <ScrollArea className="min-h-0 flex-1">
      <div className="property-fields">{groups.length===0 && <p role="status">No matching properties</p>}
        <Accordion multiple value={normalized?groups.filter(c=>!collapsedMatches.includes(c)):expanded}
          onValueChange={next=>{const open=next as Category[]
            if(normalized)setCollapsedMatches(groups.filter(c=>!open.includes(c)))
            else setExpanded(open)
          }}>
          {groups.map(category=><AccordionItem key={category} value={category}>
            <AccordionTrigger>{category}</AccordionTrigger>
            <AccordionContent>{category==="Position" && original && geometry && <FieldGroup className="gap-2">
              <PropertyChoice field="layout.placement" label="Placement" value={geometry.placement}
                options={geometry.choices.map(value=>({value,label:placementLabels[value]}))}
                disabled={readOnly} commit={set("layout.placement")}
                reset={resetField("layout.placement","Placement",!!originalGeometry && originalGeometry.placement!==geometry.placement)}/>
              <PropertyPair label="Location" renderInput={pairInput("Location",validateCaptionLayout)} cells={[
                {field:"layout.x",label:"X",marker:"X",value:geometry.x,editable:geometry.placement!==PlacementMode.Automatic},
                {field:"layout.y",label:"Y",marker:"Y",value:geometry.y,editable:geometry.placement===PlacementMode.Explicit},
              ]}/>
            </FieldGroup>}{category==="Layout" && original && sizing && <FieldGroup className="gap-2">
              <PropertyChoice field="layout.sizing" label="Sizing" value={sizing.mode} commit={set("layout.sizing")} disabled={readOnly}
                options={sizingOptions()}
                reset={resetField("layout.sizing","Sizing",sizing.mode!==sizing.originalMode)}/>
              <PropertyPair label="Size" renderInput={pairInput("Size")} missing={sizing.measurement==="pending"?"Measuring…":"Unavailable"} cells={[
                {field:"layout.width",label:"Width",marker:"W",value:sizing.width,editable:sizing.mode===SizingMode.Fixed},
                {field:"layout.height",label:"Height",marker:"H",value:sizing.height,editable:sizing.mode===SizingMode.Fixed},
              ]}/>
              {hit && <PropertyChoice field="input.hitBounds" label="Hit Area" value={hit.mode} commit={set("input.hitBounds")}
                disabled={readOnly} reset={resetField("input.hitBounds","Hit Area",
                  originalFields?.["input.hitBounds"]!==undefined && originalFields["input.hitBounds"]!==hit.mode)}
                options={[{value:HitArea.Source,label:"Source"},{value:HitArea.ElementBounds,label:"Element Bounds"},{value:HitArea.Insets,label:"Insets"}]
                  .filter(option=>option.value!==HitArea.Source || !!owner.entry)
                  .map(option=>{
                    const reason=hitAreaError(option.value,hitSize,hit.insets)??undefined
                    return {...option,disabled:!!reason,reason}
                  })}/>}
              {hit?.mode===HitArea.Insets && <CompoundProperty label="Hit Insets" search={insetSearch?normalized:""}
                open={hitInsetsOpen} setOpen={setHitInsetsOpen}
                summary={insetSummary((hitPreview??hit).insets)}
                preview={<HitRegionPreview size={hitSize} settings={hitPreview??hit} focused={focusedInset}/>}>
                {edgeInputs("Hit Inset",hitInsetFields,hit.insets,setFocusedInset,next=>hitAreaError(hit.mode,hitSize,next))}
              </CompoundProperty>}
              {padding && <CompoundProperty label="Padding" search={paddingSearch?normalized:""} open={paddingOpen} setOpen={setPaddingOpen}
                summary={insetSummary(paddingPreview??padding)} preview={<PaddingPreview size={paddingSize}
                  edges={paddingPreview??padding} focused={focusedPadding}/>}>
                {edgeInputs("Padding",paddingFields,padding,setFocusedPadding,validatePadding)}
              </CompoundProperty>}
            </FieldGroup>}{category==="Content" && <FieldGroup className="gap-2">
              {captionFields && <>
                {showMode && <PropertyChoice field="text.mode" label="Text Mode" value={captionMode} disabled={readOnly}
                  commit={setCaption("text.mode")} reset={captionReset("text.mode","Text Mode")}
                  options={captionModes.map(option=>{
                    const hasDraft=drafts[activeContent.field]!==undefined || captionMode==="gxt" && drafts["text.fallback"]!==undefined ||
                      authoredText && (boundsDraft || slantReferenceDraft || spacingFields.some(item=>drafts[item.field]!==undefined))
                    const reason=option.value===captionMode?undefined:
                      hasDraft?"Save or discard the text draft before switching Text Mode.":captionFields.validate("text.mode",option.value)??undefined
                    return {...option,disabled:!!reason,reason}
                  })}/>}
                {showContent && (activeContent.field==="text.key" ?
                  <CaptionResource value={captionValues?.["text.key"]??""} resources={captionFields.resources}
                    unavailable={captionFields.resolved.unavailable} disabled={readOnly}
                    commit={setCaption("text.key")} reset={captionReset("text.key",activeContent.label)}/> :
                  captionText(activeContent.field,activeContent.label))}
                {showFallback && captionText("text.fallback",fallbackLabel)}
              </>}
              {showCaption && <dl className="property-row" data-property-id="source.resolvedCaption">
                <dt>Resolved Caption</dt>
                <dd className="whitespace-pre-wrap">{captionFields?
                  captionFields.resolved.text || (captionFields.resolved.unavailable?"Unavailable":"Empty"):
                  caption??"Unavailable"}</dd>
              </dl>}
              {showHudKey && <dl className="property-row" data-property-id="source.sampleKey">
                <dt>Design Sample Key</dt><dd>{captionKey}</dd>
              </dl>}
              {showCaption && captionFields?.resolved.usedEnglishFallback && <FieldDescription>Showing English text.</FieldDescription>}
              {showCaption && captionFields?.resolved.translationFallback && <FieldDescription role="status">
                {captionFields.resolved.translationFallback==="english"?
                  "Translation missing. Showing the English caption.":"Translation missing. Showing the original caption."}
              </FieldDescription>}
              {captionFields?.generatedKey && matches("Content","Caption Key",captionFields.generatedKey) &&
                <dl className="property-row" data-property-id="source.authoredCaptionKey">
                  <dt>Caption Key</dt><dd>{captionFields.generatedKey}</dd>
                </dl>}
            </FieldGroup>}{category===imageCategory && (showImage || showMask || showSourceSize) && <FieldGroup className="gap-2">
              {showImage && resourceOwner?.field && selectedImage && imagePicker(resourceOwner.field,imageLabel,selectedImage.image,
                Object.entries(frontendImages).map(([key,{label}])=>{
                  const image=key as ImageId
                  return {value:image,label,raster:image,error:imageOptionError(image)}
                }))}
              {showMask && selectedImage && imagePicker(maskField,"Mask",selectedImage.mask,[
                {value:null,label:"No Mask"},
                ...Object.entries(frontendMasks).map(([key,{label,carrier}])=>({
                  value:key as MaskId,label,raster:carrier as ImageId,mask:true,
                  error:imageMaskError(selectedImage.image,key as MaskId) ||
                    imageSamplingError({image:selectedImage.image,mask:key as MaskId}),
                })),
              ])}
              {showSourceSize && <dl className="property-row" data-property-id="source.rasterSize">
                <dt>Source Size</dt><dd role="status">{sourceSize}</dd>
              </dl>}
            </FieldGroup>}{category==="Typography" && <FieldGroup className="gap-2">
              {showFontFamily && <FontFamilyPicker identity={installation} label={`${defaultFace} (Default)`}
                faces={fonts?.faces??[]} value={fontFace}
                availability={fontAvailability(fontFace??originalFace)??fonts?.error} glyphCoverage={previewState==="normal"?glyphCoverage:undefined}
                disabled={readOnly||!fonts} reset={resetField(textFace,"Font Family",!!fontFace)}
                commit={face=>face?edit({command:"set",element:id,field:textFace,value:face}):
                  edit({command:"reset",element:id,field:textFace})}/>}
              {exactCaptionFace && visibleVariants.map(({field,label,kind,faces})=>{
                const original=roleFace && faces.find(face=>face[kind]===roleFace[kind] && face.id!==exactCaptionFace.id &&
                  face.family===roleFace.family && face.widthClass===roleFace.widthClass)
                return <PropertyChoice key={field} field={field} label={label} value={exactCaptionFace.id}
                  options={faces.map(face=>({value:face.id,label:kind==="weight"?formatStudioNumber(face.weight):face.slope}))}
                  disabled={readOnly} commit={setExactCaptionFace}
                  reset={original && <PropertyReset label={`Reset ${label} to ${baseline}`} disabled={readOnly}
                    reset={()=>void setExactCaptionFace(original.id)}/>}/>
              })}
              {showFontSize && <PropertyNumberField field={textSize} label="Font Size" value={fontSize} step={0.25}
                spec={fontSizeSpec} presentation={designPixels} commit={set(textSize)} {...draftProps(textSize)}
                validate={size=>captionSpacingError({[textSize]:size})??
                  (hit && sizing?.mode===SizingMode.Content?validateFontSize(size):null)}
                resetControl={resetField(textSize,"Font Size")}/>}
              {showFontFamily && fontRole && <Field className="property-row" data-property-id="text.font">
                <FieldLabel>{roleLabel}</FieldLabel>
                <span className="text-muted-foreground">{fontRole}</span>
              </Field>}
              {showHudScale && <dl className="property-row" data-property-id="source.fontScale">
                <dt>Source Font Scale</dt>
                <dd>X {formatStudioNumber(hudSample.scale.x)} · Y {formatStudioNumber(hudSample.scale.y)}</dd>
              </dl>}
              {showFontScale && <PropertyNumberField field="text.scaleX" label="Horizontal Font Scale" step={0.01}
                value={scaleValue}
                spec={scale} commit={set("text.scaleX")} {...draftProps("text.scaleX")}
                presentation={{scale:1,description:"Font scale"}}
                validate={hit && sizing?.mode===SizingMode.Content?value=>contentAtFields?
                  validateCaptionLayout("text.scaleX",value):validateContent(contentExtent(padding,value)):undefined}
                resetControl={resetField("text.scaleX","Horizontal Font Scale")}/>}
              {showVerticalScale && <PropertyNumberField field="text.scaleY" label="Vertical Font Scale" step={0.01}
                value={scaleY}
                spec={verticalScale} presentation={{scale:1,description:"Font scale"}} commit={set("text.scaleY")}
                validate={value=>captionSpacingError({"text.scaleY":value})??validateCaptionLayout("text.scaleY",value)}
                resetControl={resetField("text.scaleY","Vertical Font Scale")} {...draftProps("text.scaleY")}/>}
              {showAlignment && <PropertyChoice field={textAlign} label="Text Alignment" value={alignment}
                options={captionChoice(textAlign,alignment,textAlignOptions)}
                disabled={readOnly} commit={set(textAlign)} reset={resetField(textAlign,"Text Alignment")}/>}
              {showWrapping && <PropertyChoice field={wrapRule} label="Wrapping" value={wrapping}
                options={captionChoice(wrapRule,wrapping,textWrapOptions)}
                disabled={readOnly} commit={set(wrapRule)} reset={resetField(wrapRule,"Wrapping")}/>}
              {showWrapBound && <PropertyNumberField key={wrapBound.field} field={wrapBound.field} label={wrapBound.label}
                value={getTypography(wrapBound.field)} spec={original![wrapBound.field]} step={0.01}
                presentation={designPixels} commit={set(wrapBound.field)}
                validate={value=>geometry && (alignment===TextAlign.Left && value<=geometry.x ||
                  alignment===TextAlign.Right && value>=geometry.x)?"The wrap edge must leave room for text on the selected side.":
                    validateCaptionLayout(wrapBound.field,value)}
                resetControl={resetField(wrapBound.field,wrapBound.label)} {...draftProps(wrapBound.field)}/>}
              {typographyNumbers.map(({field,label,step})=><PropertyNumberField key={field} field={field} label={label}
                value={getTypography(field)} spec={original![field]} step={step}
                presentation={field===slant?{scale:1,description:"Slant"}:field===lineHeight?
                  {...designPixels,description:"Use zero to follow the default line height."}:designPixels}
                validate={value=>{
                  if(field===slant && slantReferenceDraft && value===0)return "Save or discard the slant reference draft first."
                  const error=field===lineSpace || field===lineHeight?captionSpacingError({[field]:value}):null
                  return error??validateCaptionLayout(field,value)
                }}
                commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>)}
            </FieldGroup>}
            {category==="Effects" && captionOwner && <FieldGroup className="gap-2">
              {visibleHeadingOffsets.map(([field,label])=><PropertyNumberField key={field} field={field} label={label}
                value={values[field]??originalFields?.[field]??original![field].original!} spec={original![field]}
                step={0.01} presentation={designPixels} commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>)}
              {showHeadingShadow && appearanceColour(headingShadowColour,"Heading Shadow Colour",originalHeadingShadow,baseline)}
              {captionBackground && visibilityToggle(textBackground,"Text Background",captionBackgroundEnabled)}
              {captionBackgroundOnly && visibilityToggle(textBackgroundOnly,"Background Behind Text Only",getTypography(textBackgroundOnly)===1)}
              {captionEffectNumbers.map(({field,label,step})=><PropertyNumberField key={field} field={field} label={label}
                value={getTypography(field)} spec={original![field]} step={step} presentation={designPixels}
                commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>)}
              {captionEffectColours.map(({field,label})=>{
                const colour=appearance?.originals[field]
                return colour && appearanceColour(field,label,colour,baseline)
              })}
            </FieldGroup>}
            {category==="Image Layout" && <FieldGroup className="gap-2">
              {showImageFit && <PropertyChoice field={imageFit} label="Image Fit" value={fitValue} disabled={readOnly}
                options={fittingOptions} commit={set(imageFit)} reset={resetField(imageFit,"Image Fit")}/>}
              {showImageAlignment && imageAlignment.map(({field,label,options})=><PropertyChoice key={field} field={field}
                label={label} value={values[field]??originalFields?.[field]??ImageAlignment.Center}
                options={options.map((label,value)=>({label,value}))} commit={set(field)}
                disabled={readOnly || fitValue===ImageFit.Stretch} reset={resetField(field,label)}/>)}
              {crop && original && cropGroups.map(({label,axes})=>{
                const origin=label==="Crop Origin"
                const displayed=cropPreview??crop
                const summary=axes.map(axis=>`${cropAxes[axis]} ${formatStudioNumber(displayed[axis])}`).join(" · ")+" texels"
                const source=frontendImages[selectedImage!.image]
                return <CompoundProperty key={label} label={label} summary={summary} search={normalized}
                  open={origin?cropOriginOpen:cropSizeOpen} setOpen={origin?setCropOriginOpen:setCropSizeOpen}>
                  {axes.map(axis=>{
                    const field=imageCropFields[axis],name=cropFieldLabels[axis]
                    return <PropertyNumberField key={field} field={field} label={name} caption={name}
                      spec={{...original[field],max:axis==="x"?source.width-1:axis==="y"?source.height-1:source[axis]}}
                      value={crop[axis]} presentation={cropPresentation}
                      validate={next=>imageCropError({...crop,[axis]:next},source)}
                      commit={set(field)} resetControl={resetField(field,name)} {...draftProps(field)}/>
                  })}
                </CompoundProperty>
              })}
            </FieldGroup>}
            {category==="Appearance" && showTextColour && appearanceColour(textColour,"Text Colour",originalTextColour,baseline)}
            {category===paintCategory && showOpacity && opacity && <PropertyNumberField field={surfaceOpacity}
              label="Opacity" value={opacityValue} spec={opacity} presentation={percentPresentation}
              commit={set(surfaceOpacity)} resetControl={resetField(surfaceOpacity,"Opacity")} {...draftProps(surfaceOpacity)}/>}
            {category==="Appearance" && showTint && appearanceColour(imageTint,"Image Tint",originalTint,baseline)}
            {category==="Appearance" && visibleBackdropColours.map(field=>
              appearanceColour(field,backdropColours[field].label,appearance!.originals[field]!,baseline))}
            {category===paintCategory && showTextureFilter && <PropertyChoice field={textureFilter}
              label="Texture Filter" value={filterValue} disabled={readOnly} commit={set(textureFilter)}
              reset={resetField(textureFilter,"Texture Filter")}
              options={[{value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}]}/>}
            {category==="Appearance" && showAddress && <PropertyChoice field={textureAddress}
              label="Texture Addressing" value={addressValue} disabled={readOnly} commit={set(textureAddress)}
              reset={resetField(textureAddress,"Texture Addressing")} options={addressingOptions}/>}
            {category==="Appearance" && showHighlightFade && <PropertyChoice field={highlightFade}
              label="Highlight Fade" value={frameValues![highlightFade]} disabled={readOnly} commit={set(highlightFade)}
              reset={resetField(highlightFade,"Highlight Fade")}
              options={[{value:0,label:"Settled Menu"},{value:1,label:"Follow Menu Fade"}]}/>}
            {category==="Appearance" && showShadow && <FieldGroup className="gap-2">
              {visibilityToggle(highlightEnabledShadow,"Shadow Visible",values[highlightEnabledShadow]===1)}
              {values[highlightEnabledShadow]===1 && <>
                <PropertyPair label="Shadow Offset" renderInput={pairInput("")} cells={highlightShadowOffset.map((field,index)=>({
                  field,label:`Shadow ${frameAxes[index]} Offset`,marker:frameAxes[index],
                  value:values[field]??originalFields![field],editable:true,
                }))}/>
                {appearance?.originals[highlightShadowColour] && appearanceColour(highlightShadowColour,"Shadow Colour",
                  appearance.originals[highlightShadowColour],baseline)}
              </>}
            </FieldGroup>}
            {category==="Appearance States" && appearance && originalTextColour && <FieldGroup className="gap-2">
              <PropertyChoice field="inspection.appearanceState" label="State" value={appearanceState} disabled={false}
                commit={setAppearanceState} options={appearanceSamples.map(sample=>({value:sample.id,label:sample.label}))} reset={null}/>
              {appearanceState==="normal" ? <FieldDescription>Edit Normal styling in Appearance and Typography.</FieldDescription> : <>
                {appearanceColour(stateTextColour(appearanceState),
                  `${appearanceSamples.find(sample=>sample.id===appearanceState)!.label} Text Colour`,
                  sampleTextColour(originalTextColour,appearance.values,appearanceState),"Inherited")}
                {stateTypography(appearanceState,appearanceSamples.find(sample=>sample.id===appearanceState)!.label)}
              </>}
            </FieldGroup>}
            {category==="Animation" && <FieldGroup className="gap-2">
              {showBackdropStyle && <PropertyChoice field={motionStyle} label="Animation Style" value={backdropStyle}
                options={backdropStyleOptions} disabled={readOnly} commit={set(motionStyle)}
                reset={resetField(motionStyle,"Animation Style")}/>}
              {backdropNumbers.map(([field,spec])=><PropertyNumberField key={field} field={field} label={spec.label}
                value={values[field]??originalFields?.[field]??spec.original} spec={spec}
                presentation={{scale:1,suffix:spec.unit==="ms"?"ms":undefined,description:spec.unit}}
                commit={set(field)} resetControl={resetField(field,spec.label)} {...draftProps(field)}/>)}
              {showBackdropPhase && <dl className="property-row" data-property-id={transitionPhase}>
                <dt>Transition Phase</dt><dd>{backdropPhaseLabel(backdropAlpha)}</dd>
              </dl>}
              {showHighlightPhase && <dl className="property-row" data-property-id={highlightPhase}>
                <dt>Evaluated Phase</dt><dd><output aria-label="Evaluated Phase">{highlightReadout?
                  `${formatStudioNumber(highlightReadout.phase*100/255)}%`:"Unavailable"}</output></dd>
              </dl>}
            </FieldGroup>}
            {category==="Fill" && polygon && <FieldGroup className="gap-2">
              {matches("Fill","Fill Style","Transparent","Solid","Image") && <PropertyChoice field="surface.fill" label="Fill Style"
                value={frameFill!} options={[{value:0,label:"Transparent"},{value:1,label:"Solid"},
                  {value:2,label:"Image",disabled:!frameImage,reason:!frameImage?"Assign a Background Image to use Image fill.":undefined}]}
                disabled={readOnly} commit={set("surface.fill")} reset={resetField("surface.fill","Fill Style")}/>}
              {frame && frameFill!==0 && matches("Fill","Fill Colour") &&
                appearanceColour("surface.color","Fill Colour",frameFillColour!,frameFill===2?"Original":"Frame Tint")}
              {highlight && frameFill!==0 && matches("Fill","Selection Fill") && appearance?.originals[highlightFill] &&
                appearanceColour(highlightFill,"Selection Fill",appearance.originals[highlightFill],baseline)}
              {matches("Fill","Background Image") && imagePicker(frameTexture,"Background Image",frameImage??null,[
                {value:null,label:"No Image",error:frameWrap?"Choose Clamp before removing the Background Image.":
                  frameFill===2?"Choose another Fill Style before removing the Background Image.":null},
                ...(Object.entries(frontendImages) as [ImageId,(typeof frontendImages)[ImageId]][]).map(([image,resource])=>
                  ({value:image,label:resource.label,raster:image,error:frameWrap && !resource.repeatable?imageWrapError:null})),
              ])}
            </FieldGroup>}
            {category==="Stroke" && polygon && <FieldGroup className="gap-2">
              {visibilityToggle("surface.border","Border Visible",borderVisible)}
              {borderVisible && <>
                {matches("Stroke","Stroke Position","Inside","Center","Outside") && <PropertyChoice field="surface.strokePosition"
                  label="Stroke Position" value={frameValues!["surface.strokePosition"]}
                  options={["Inside","Center","Outside"].map((label,value)=>({label,value}))}
                  disabled={readOnly} commit={set("surface.strokePosition")} reset={resetField("surface.strokePosition","Stroke Position")}/>}
                {matches("Stroke","Border Style") && <PropertyChoice field="surface.borderStyle" label="Border Style"
                  value={frameValues!["surface.borderStyle"]} options={["Solid","Dashed","Dotted"].map((label,value)=>({label,value}))}
                  disabled={readOnly} commit={set("surface.borderStyle")} reset={resetField("surface.borderStyle","Border Style")}/>}
                {matches("Stroke","Border Width") && <PropertyNumberField field="surface.borderWidth" label="Border Width"
                  value={values["surface.borderWidth"]??1} spec={original!["surface.borderWidth"]} step={0.25} presentation={designPixels}
                  commit={set("surface.borderWidth")} resetControl={resetField("surface.borderWidth","Border Width")}
                  {...draftProps("surface.borderWidth")}/>}
                {matches("Stroke","Border Colour") && appearanceColour("surface.borderColor","Border Colour",
                  appearance!.originals["surface.borderColor"]!,baseline)}
              </>}
            </FieldGroup>}
            {category==="Geometry" && highlight && <FieldGroup className="gap-2">
              {matches("Geometry","Geometry Basis","Authored Offsets","Source") && <PropertyChoice field={highlightGeometry}
                label="Geometry Basis" value={geometryBasis} options={highlightGeometryOptions} disabled={readOnly}
                commit={set(highlightGeometry)} reset={resetField(highlightGeometry,"Geometry Basis")}/>}
              {highlightCorners.map(corner=>frameCorner(corner,false,true))}
              {matches("Geometry","Highlight Insets",...highlightInsets.map(field=>field.replace("sp.highlight.inset","Highlight Inset "))) &&
                <CompoundProperty label="Highlight Insets" search={normalized} open={hitInsetsOpen} setOpen={setHitInsetsOpen}
                  summary={highlightInsets.map(field=>formatStudioNumber(values[field]??0)).join(" · ")+" px"}>
                  <div className="property-axes property-frame-axes">
                    {highlightInsets.map(field=>{
                      const edge=field.replace("sp.highlight.inset",""),label=`Highlight Inset ${edge}`
                      return <PropertyNumberField key={field} field={field} label={label} caption={edge}
                        value={values[field]??0} spec={original![field]} commit={set(field)}
                        resetControl={resetField(field,label)} {...draftProps(field)}/>
                    })}
                  </div>
                </CompoundProperty>}
            </FieldGroup>}
            {category==="Geometry" && visibleCorners.map(corner=>frameCorner(corner))}
            {category==="Texture Mapping" && <FieldGroup className="gap-2">
              {matches("Texture Mapping","Texture Addressing","Clamp","Wrap") && <PropertyChoice field={textureAddress}
                label="Texture Addressing" value={addressValue!} disabled={readOnly} commit={set(textureAddress)}
                reset={resetField(textureAddress,"Texture Addressing")}
                options={[
                  {value:TextureAddress.Clamp,label:"Clamp",disabled:frameOutOfClamp,
                    reason:frameOutOfClamp?"Set all texture coordinates between 0 and 1 before choosing Clamp.":undefined},
                  {value:TextureAddress.Wrap,label:"Wrap",disabled:!frameImage || !frontendImages[frameImage].repeatable,
                    reason:!frameImage || !frontendImages[frameImage].repeatable?imageWrapError:undefined},
                ]}/>}
              {matches("Texture Mapping","Texture Filter","Nearest","Linear") && <PropertyChoice field={textureFilter}
                label="Texture Filter" value={filterValue!} disabled={readOnly} commit={set(textureFilter)}
                reset={resetField(textureFilter,"Texture Filter")}
                options={[{value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}]}/>}
              {visibleUvCorners.map(corner=>frameCorner(corner,true))}
            </FieldGroup>}
            {category==="Corner Colours" && visibleCornerColours.map(({id:corner,label})=>
              appearanceColour(`color.${corner}` as FrameColourField,`${label} Colour`,frameFillColour!,"Fill Colour"))}
            {category==="Pointer" && cursorPointer && <FieldGroup className="gap-2">
              {matches("Pointer","Input Owner") && <dl className="property-row" data-property-id="source.inputOwner">
                <dt>Input Owner</dt><dd>Frontend pointer</dd>
              </dl>}
              {matches("Pointer","Pointer Shown") && <dl className="property-row" data-property-id="sp.cursor.visible">
                <dt>Pointer Shown</dt><dd><output aria-label="Pointer Shown">{cursorReadout?.shown?"Yes":"No"}</output></dd>
              </dl>}
              {matches("Pointer","Runtime Visible") &&
                visibilityToggle(cursorVisible,"Runtime Visible",(values[cursorVisible]??originalFields?.[cursorVisible]??1)===1)}
              {matches("Pointer","Visibility Condition","Source Input","Menu Settled") && <PropertyChoice field={cursorCondition}
                label="Visibility Condition" value={cursorConditionValue??"source"} disabled={readOnly}
                options={[{value:"source",label:"Source Input"},{value:settledCursorCondition,label:"Menu Settled"}]}
                commit={value=>value===settledCursorCondition?edit({command:"set",element:id,field:cursorCondition,value}):
                  edit({command:"reset",element:id,field:cursorCondition})}
                reset={resetField(cursorCondition,"Visibility Condition",!!cursorConditionValue)}/>}
            </FieldGroup>}
            {category==="Sprite" && cursorSize &&
              cursorPair("Cursor Size",[cursorWidth,cursorHeight],["Cursor Width","Cursor Height"],["W","H"])}
            {category==="Sprite" && cursorHotspot && cursorPair("Hotspot",[cursorHotspotX,cursorHotspotY],["Hotspot X","Hotspot Y"],["X","Y"])}
            {category==="Effects" && showCursorOffset &&
              cursorPair("Shadow Offset",[cursorShadowX,cursorShadowY],["Shadow X Offset","Shadow Y Offset"],["X","Y"])}
            {category===paintCategory && cursorPaint && appearanceColour(cursorPaintField,cursorSprite?"Cursor Tint":"Shadow Tint",cursorPaint,baseline)}
            {category==="Source" && cursorSource && <dl className="property-row" data-property-id="source.pointerPosition">
              <dt>Pointer Position</dt><dd><output aria-label="Pointer Position">{cursorReadout?.pointer?
                `X ${formatStudioNumber(cursorReadout.pointer.x)} · Y ${formatStudioNumber(cursorReadout.pointer.y)} px`:"Unavailable"}</output></dd>
            </dl>}
            {category==="Source" && [...frameSource,...highlightSource,...headingSource].map(({field,label,value})=><dl key={field} className="property-row" data-property-id={field}>
              <dt>{label}</dt><dd><output aria-label={label}>{value}</output></dd>
            </dl>)}
            {category==="Visibility" && <div className="property-row" data-property-id="editor.lock">
              <span>Editor Locked</span><Switch.Root aria-label="Editor Locked" checked={locked} disabled={modeReadOnly||inheritedLock}
                onCheckedChange={value=>edit({command:"lock",element:id,value})}
                className="inline-flex h-5 w-9 items-center rounded-full bg-muted-foreground p-0.5 data-checked:bg-primary disabled:opacity-60">
                <Switch.Thumb className="size-4 rounded-full bg-background transition-transform data-checked:translate-x-4"/>
              </Switch.Root>{inheritedLock && <span className="text-xs text-muted-foreground">Locked by owner</span>}
            </div>}
            {category==="Identity" && showName && <InstanceName owner={owner} alias={alias} disabled={readOnly} edit={edit}/>}
            {category==="Identity" && <dl className="property-row">
              {visibleIdentity.map(field=><div className="contents" key={field.id} data-property-id={field.id}>
                <dt>{field.label}</dt><dd>{field.value}</dd>
              </div>)}</dl>}
            {category==="Game" && <GameLanguageProperty game={game} readOnly={modeReadOnly} edit={edit}/>}
            {category==="Original Settings" && <dl className="property-row">
              {visibleRecords.map(record=><div className="contents" key={record.id} data-property-id={record.id}>
                <dt>{record.label}</dt><dd>{record.value}</dd>
              </div>)}
            </dl>}</AccordionContent>
          </AccordionItem>)}
        </Accordion>
        {(original || captionFields) && !normalized && <Button variant="outline" size="sm"
          disabled={readOnly || !(Object.keys(values).length || Object.keys(captionFields?.values??{}).length ||
            Object.keys(appearance?.values??{}).length || (resourceOwner?.field && Object.keys(imageValues??{}).length) ||
            (cursorOwner && cursorConditionValue))}
          onClick={()=>edit({command:"reset",element:id})}><RotateCcw/>Reset to {baseline}</Button>}
      </div>
    </ScrollArea>
  </section>
}
