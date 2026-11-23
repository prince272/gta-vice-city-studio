import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppWindow, RotateCcw, Search, X } from "lucide-react"
import { Switch } from "@base-ui/react/switch"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { FontFamilyPicker } from "./font-family-picker"
import { defaultFontLabels, matchesRoleFace, textFace, type FontFaceId, type FontRole, type StudioFontFace } from "../../core/font-resources"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { NumberField, NumberFieldGroup, NumberFieldInput } from "@/components/ui/number-field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { mainHeading, elementNumbers, surfaceOpacity, textureFilter, TextureFilter, PlacementMode, SizingMode, HitArea, hitAreaError, hitInsetFields,
  imageFit, imageAlignX, imageAlignY, imageCrop, imageCropFields, imageCropError, ImageFit, ImageAlignment,
  mainMenuHitRegion, paddingFields, paddedSize, rowContentBox, sourceProperties, validInstanceName,
  canAssignMenuNavigation, changeMenuAction, supportedMenuTargets,
  type BrowserRow, type EditCommand, type ImageCrop, type MenuDocument, type NavigationBinding, type MenuGeometry, type NumberSpec, type RowHitSettings, type LayoutSize, type BoxEdges } from "../../core/menu-document"
import { designImageRaster, type HudCaptionSample } from "./design-canvas"
import { ImageResourcePicker, type ImageResourceOption, type ResourceValue } from "./image-resource-picker"
import { frontendImages, frontendMasks, imageMaskError, imageOwner, imageRepeatable, imageTileError, maskField, resolveImage,
  type ImageId, type MaskId, type ImageResourceField, type ImageResourceValues, type ImageSelection } from "../../core/image-resources"
import { PropertyColour } from "./property-colour"
import { appearanceSamples, colourChannels, imageTint, resolveSampleField, sampleTextColour, stateField, stateTextColour, textColour, type AppearanceField,
  type AppearanceSample, type AppearanceValues, type Rgba8 } from "../../core/menu-appearance"
import { formatStudioNumber, normalizeAuthoredNumber, studioNumberFormat } from "../../core/number-format"
import { captionError, captionLabels, captionModes, formattedCaptionHelp, isTranslationField, textSize,
  type CaptionContentField, type CaptionField, type CaptionValues, type resolveCaption } from "../../core/menu-caption"
import { defaultGameLanguage, gameLanguage, type GameTextInventory } from "../../core/game-text"

type Category = "Position" | "Layout" | "Content" | "Typography" | "Image Resource" | "Image Layout" | "Appearance" | "Appearance States" | "Visibility" | "Identity" | "Original Settings" | "Game"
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
  return <Tooltip>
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
  padding,paddingPreview,paddingSize,contentSize,contentAtFontSize,cropPreview,originalFields,appearance,edit,readOnly:modeReadOnly,drafts,setDraft,previewField,
  imageValues,imagePreview,previewImage,alias,locked,inheritedLock,fonts,fontFace,originalFace,fontAvailability,stateFaces,stateFaceOriginals,previewState,glyphCoverage}:{installation:string;owner:BrowserRow;alias?:string;
  locked:boolean;inheritedLock:boolean;
  geometry?:MenuGeometry;originalGeometry?:MenuGeometry;sizing?:InspectorSizing;originalFields?:Record<string,number>;
  hit?:RowHitSettings;hitPreview?:RowHitSettings;hitSize?:LayoutSize;
  padding?:BoxEdges;paddingPreview?:BoxEdges;paddingSize?:LayoutSize;contentSize?:LayoutSize;
  contentAtFontSize?:(size:number,sample:AppearanceSample)=>LayoutSize|undefined;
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
  values:Record<string,number>;edit:(command:EditCommand)=>Promise<boolean>;readOnly:boolean;
  drafts:Record<string,string>;setDraft:(field:string,text:string|undefined)=>void;previewField:(field:string,next:number|string|Rgba8|null)=>void}) {
  const id=owner.id,title=alias??(owner.kind==="screen"?owner.screen!.name:owner.label)
  const readOnly=modeReadOnly||locked
  const baseline=owner.instance?"Creation Defaults":"Original"
  const identity=sourceProperties(owner)
  const captionKey=owner.hudCaption?.key??(id===mainHeading?owner.screen?.titleKey:owner.entry?.captionKey)
  const caption=hudSample?.text??(id===mainHeading?owner.screen?.titleCaption:owner.entry?.caption)
  const resourceOwner=imageOwner(id)
  const selectedImage=resolveImage(id,imageValues)
  const sourceSize=useSourceSize(installation,imagePreview?.image??selectedImage?.image)
  const descriptor=identity.find(field=>field.id==="core.descriptor")?.value
  const [query,setQuery]=useState("")
  const [expanded,setExpanded]=useState<Category[]>(["Position","Layout","Typography","Appearance"])
  const [appearanceState,setAppearanceState]=useState<AppearanceSample>("normal")
  const [collapsedMatches,setCollapsedMatches]=useState<Category[]>([])
  const [focusedInset,setFocusedInset]=useState<InsetEdge|null>(null)
  const [hitInsetsOpen,setHitInsetsOpen]=useState(false)
  const [focusedPadding,setFocusedPadding]=useState<InsetEdge|null>(null)
  const [paddingOpen,setPaddingOpen]=useState(false)
  const [cropOriginOpen,setCropOriginOpen]=useState(false)
  const [cropSizeOpen,setCropSizeOpen]=useState(false)
  const search=useRef<HTMLInputElement>(null)
  const normalized=query.trim().toLowerCase()
  const original=elementNumbers(id,owner.instance?.preset)
  const scale=original?.["text.scaleX"]
  const scaleValue=values["text.scaleX"]??originalFields?.["text.scaleX"]??scale?.original
  const matches=(...labels:string[])=>labels.some(label=>label.toLowerCase().includes(normalized))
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
  const showHudScale=hudSample && matches("Typography","Source Font Scale","Horizontal Font Scale","Vertical Font Scale")
  const originalTextColour=appearance?.originals[textColour]
  const originalTint=appearance?.originals[imageTint]
  const showTextColour=originalTextColour && matches("Appearance","Text Colour")
  const showTint=originalTint && matches("Appearance","Image Tint")
  const opacity=original?.[surfaceOpacity]
  const opacityValue=values[surfaceOpacity]??originalFields?.[surfaceOpacity]??opacity?.original
  const showOpacity=opacityValue!==undefined && matches("Appearance","Opacity")
  const fitValue=original?.[imageFit] && (values[imageFit]??originalFields?.[imageFit])
  const fittingOptions=selectedImage && imageRepeatable(selectedImage)?repeatableImageFitOptions:imageFitOptions
  const showImageFit=fitValue!==undefined && matches("Image Layout","Image Fit",...fittingOptions.map(option=>option.label))
  const imageAlignment=imageAlignmentFields.filter(({label,options})=>matches("Image Layout",label,...options))
  const showImageAlignment=fitValue!==undefined && imageAlignment.length>0
  const crop=imageCrop(id,selectedImage?.image,values,originalFields)
  const cropGroups=crop?imageCropGroups.filter(({label,axes})=>matches("Image Layout",label,...axes.map(axis=>cropFieldLabels[axis]))):[]
  const filterValue=original?.[textureFilter] && (values[textureFilter]??originalFields?.[textureFilter])
  const showTextureFilter=filterValue!==undefined && matches("Appearance","Texture Filter","Nearest","Linear")
  const captionValues=captionFields && {...captionFields.original,...captionFields.values}
  const captionMode=captionValues?.["text.mode"]??"gxt"
  const activeContent=contentFields[captionMode]
  const showMode=matches("Content","Text Mode",...Object.values(captionLabels))
  const showCaption=matches("Content","Resolved Caption",captionFields?.resolved.text??caption??"")
  const showContent=matches("Content",activeContent.label,captionValues?.[activeContent.field]??"")
  const showFallback=captionMode==="gxt" && matches("Content",fallbackLabel,captionValues?.["text.fallback"]??"")
  const placementRecords = originalGeometry ? owner.entry ? [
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
  if(original && geometry && matches("Position","Placement","Location","X","Y",...geometry.choices.map(mode=>placementLabels[mode]))) groups.push("Position")
  const insetSearch=!!normalized && matches("Hit Insets",...insetOrder.map(edge=>"Hit Inset "+insetNames[edge]))
  const paddingSearch=!!normalized && matches("Padding",...insetOrder.map(edge=>"Padding "+insetNames[edge]))
  const matchHit=hit && (matches("Layout","Hit Area","Source","Element Bounds","Insets") || hit.mode===HitArea.Insets && insetSearch)
  if(original && sizing && (matches("Layout","Sizing","Size","Dimensions","W","H","Width","Height","Content","Fixed") || matchHit || padding && paddingSearch)) groups.push("Layout")
  const showHudKey=owner.hudCaption && matches("Content","Design Sample Key",captionKey??"")
  if(captionFields ? showMode||showContent||showFallback||showCaption : captionKey && (showCaption||showHudKey)) groups.push("Content")
  if(showFontFamily || showFontSize || showFontScale || showHudScale) groups.push("Typography")
  const showImage=!!resourceOwner?.field && matches("Image Resource","Image",...Object.values(frontendImages).map(item=>item.label))
  const showMask=!!resourceOwner?.field && matches("Image Resource","Mask","No Mask",...Object.values(frontendMasks).map(item=>item.label))
  const showSourceSize=!!resourceOwner && matches("Image Resource","Source Size",sourceSize)
  if(showImage || showMask || showSourceSize) groups.push("Image Resource")
  if(showImageFit || showImageAlignment || cropGroups.length) groups.push("Image Layout")
  if(showOpacity || showTextureFilter || showTextColour || showTint) groups.push("Appearance")
  if(originalTextColour && appearance?.hasStates && matches("Appearance States","State","Text Colour","Font Family","Font Size",
    ...appearanceSamples.flatMap(sample=>[sample.label,`${sample.label} Font Family`,`${sample.label} Font Size`]))) groups.push("Appearance States")
  const visibleIdentity=identity.filter(field=>matches("Identity",field.label,field.value))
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
      (fitValue===ImageFit.Tile && !imageRepeatable({image,mask:selectedImage!.mask}) ? imageTileError : null)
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
  const validateSize=(field:string,value:number)=>{
    if(!hit || !sizing || (field!=="layout.width" && field!=="layout.height"))return null
    const width=field==="layout.width"?value:sizing.width, height=field==="layout.height"?value:sizing.height
    return hitAreaError(hit.mode,width!==null && height!==null?{width,height}:undefined,hit.insets)
  }
  const pairInput=(group:string)=>(cell:PairChild & {value:number})=>
    <PropertyNumberField key={cell.field} field={cell.field} label={cell.label} marker={cell.marker}
      value={cell.value} spec={original![cell.field]} resetControl={resetField(cell.field,group+" "+cell.label)}
      validate={group==="Size" && hit?value=>validateSize(cell.field,value):undefined}
      commit={set(cell.field)} {...draftProps(cell.field)}/>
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
        validate={hit && sizing?.mode===SizingMode.Content?size=>validateFontSize(size,sample):undefined}
        resetControl={resetField(sizeField,sizeLabel)}/>
      <FieldDescription>{Object.hasOwn(values,sizeField)?"Font Size · Instance Override":
        originalFields?.[sizeField]!==undefined?"Font Size · Creation Default":"Font Size · Inherited"}</FieldDescription>
    </Fragment>
  }
  function validatePadding(next:BoxEdges){
    return sizing?.mode===SizingMode.Content?validateContent(contentExtent(next)):null
  }
  function sizingOptions():Choice<SizingMode>[]{
    const contentError=hit && sizing?.mode===SizingMode.Fixed?validateContent(contentExtent()):null
    let fixedError:string|null=null
    if(sizing?.mode===SizingMode.Content){
      const {width,height}=sizing
      const hasFixedAxes=Object.hasOwn(values,"layout.width") || Object.hasOwn(values,"layout.height")
      const materialize=!!owner.entry && !hasFixedAxes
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
              <PropertyPair label="Location" renderInput={pairInput("Location")} cells={[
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
                    const hasDraft=drafts[activeContent.field]!==undefined || captionMode==="gxt" && drafts["text.fallback"]!==undefined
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
            </FieldGroup>}{category==="Image Resource" && <FieldGroup className="gap-2">
              {showImage && resourceOwner?.field && selectedImage && imagePicker(resourceOwner.field,"Image",selectedImage.image,
                Object.entries(frontendImages).map(([key,{label}])=>{
                  const image=key as ImageId
                  return {value:image,label,raster:image,error:imageOptionError(image)}
                }))}
              {showMask && selectedImage && imagePicker(maskField,"Mask",selectedImage.mask,[
                {value:null,label:"No Mask"},
                ...Object.entries(frontendMasks).map(([key,{label,carrier}])=>({
                  value:key as MaskId,label,raster:carrier as ImageId,mask:true,
                  error:imageMaskError(selectedImage.image,key as MaskId) ||
                    (fitValue===ImageFit.Tile ? imageTileError : null),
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
              {showFontSize && <PropertyNumberField field={textSize} label="Font Size" value={fontSize} step={0.25}
                spec={fontSizeSpec} presentation={designPixels} commit={set(textSize)} {...draftProps(textSize)}
                validate={hit && sizing?.mode===SizingMode.Content?validateFontSize:undefined}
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
                validate={hit && sizing?.mode===SizingMode.Content?value=>validateContent(contentExtent(padding,value)):undefined}
                resetControl={resetField("text.scaleX","Horizontal Font Scale")}/>}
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
            {category==="Appearance" && showOpacity && opacity && <PropertyNumberField field={surfaceOpacity}
              label="Opacity" value={opacityValue} spec={opacity} presentation={percentPresentation}
              commit={set(surfaceOpacity)} resetControl={resetField(surfaceOpacity,"Opacity")} {...draftProps(surfaceOpacity)}/>}
            {category==="Appearance" && showTint && appearanceColour(imageTint,"Image Tint",originalTint,baseline)}
            {category==="Appearance" && showTextureFilter && <PropertyChoice field={textureFilter}
              label="Texture Filter" value={filterValue} disabled={readOnly} commit={set(textureFilter)}
              reset={resetField(textureFilter,"Texture Filter")}
              options={[{value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}]}/>}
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
          disabled={readOnly||!Object.keys(values).length && !Object.keys(captionFields?.values??{}).length}
          onClick={()=>edit({command:"reset",element:id})}><RotateCcw/>Reset to {baseline}</Button>}
      </div>
    </ScrollArea>
  </section>
}
