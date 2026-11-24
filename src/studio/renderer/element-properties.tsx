import {eligibleHierarchyParent,hierarchyAncestors,type EditorProperties as HierarchyEditor} from "../../core/menu-document"
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical,
  AlignStartHorizontal, AlignStartVertical, AppWindow, RotateCcw, Search, X } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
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
  imageFit, imageAlignX, imageAlignY, imageCrop, imageCropFields, imageCropError, imageCropLimit, ImageFit, ImageAlignment,
  imageRotation, imageFlipX, imageFlipY, imageTransformFor, imageOverflow, ImageOverflow, aspectLock, imageSizeFields, lockedDimensionEdit,
  surfaceRadius, surfaceCorner, mainBackground, layoutAnchorX, layoutAnchorY, LayoutAnchor,
  editorVisibility, runtimeVisibility, isImageSizeLimit, imageLimitFields, imageSizeBounds, imageSizeLimits, mainLogo,
  runtimeEnabled, runtimeCondition, focusable, focusOrder, focusInitial, focusDirections, settledMenuCondition,
  mainMenuInteractionOwner, mainMenu, firstRowOrigin, menuRowSpacing, menuTextMargin, menuBorderPolicy, defaultMenuTextMargin,
  resolveDesignNavigationTarget, type FocusReference, type InteractionReferences,
  sharedImageProperties, isSharedImageField, isImageSurfaceField, type ImageSurfaceField, type SharedImageField, type SharedCaptionField,type SharedCaptionFields,
  mainMenuHitRegion, paddingFields, paddedSize, rowContentBox, sourceProperties, validInstanceName,
  canAssignMenuNavigation, supportsCaptionTypography, changeMenuAction, supportedMenuTargets, hasButtonArtwork,
  type BrowserRow, type EditCommand, type ImageCrop, type MenuDocument, type NavigationBinding, type MenuGeometry, type NumberSpec, type RowHitSettings, type LayoutSize, type BoxEdges,
  type SharedDesign, type SharedValues } from "../../core/menu-document"
import { designImageRaster, type HudCaptionSample } from "./design-canvas"
import { transformImageQuad } from "../../designer/menu-image"
import { ImageResourcePicker, type ImageResourceOption, type ResourceValue } from "./image-resource-picker"
import { frontendImages, frontendMasks, imageMaskError, imageOwner, imageRepeatable, imageTileError, imageWrapError, maskField, resolveImage,
  type ImageId, type MaskId, type ImageResourceField, type ImageResourceValues, type ImageSelection } from "../../core/image-resources"
import { PropertyColour } from "./property-colour"
import { appearanceSamples, backdropColours, backdropColourFields, colourChannels, colourHex, fieldState, headingShadowColour, imageTint, isAppearanceField, isSharedButtonColour, resolveSampleField, sampleTextColour, stateField, stateTextColour, textColour, type AppearanceField,type ButtonColourField,
  textBackgroundColour,textOutlineColour,textShadowColour,type AppearanceSample, type AppearanceValues, type Rgba8 } from "../../core/menu-appearance"
import { formatStudioNumber, normalizeAuthoredNumber, studioNumberFormat } from "../../core/number-format"
import {buttonAppearance,buttonNumbers,buttonOptions,isButtonArtworkField,isSharedButtonField,ButtonArrangement,ButtonTransition,ButtonTreatment,
  type ButtonNumberField,type ButtonResourceField,type ButtonStateNumber} from "../../core/menu-button"
import {TextAlign,TextWrap,usesAuthoredCaptionTypography,textAlign,wrapRule,proportionalSpacing,slant,lineHeight,lineSpace,wrapBounds,spacingFields,slantReferences,selectionCaptionMetrics,
  textAlignOptions,textWrapOptions,typographyValue,lineSpacingError,textBackground,textBackgroundOnly,textOutlineWidth,textShadowOffset,
  type TypographyField} from "../../core/caption-typography"
import { clampUvError, editedOutsideClamp, frameAxes, frameCorners, frameGeometryError, framePerimeter, framePoints, frameTexture, frameUvAxes, frameUvFields, spriteUvValues, spriteUvBias, spriteUvNumbers,
  type FrameColourField, type FrameNumbers, type FramePoint } from "../../core/menu-frame"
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

type Category = "Position" | "Layout" | "Content" | "Typography" | "Image Resource" | "Image Layout" | "Appearance" | "Appearance States" | "Animation" | "Fill" | "Stroke" | "Geometry" | "Texture Mapping" | "Corner Colours" | "Effects" | "Pointer" | "Sprite" | "Source" | "Visibility" | "Navigation" | "Identity" | "Original Settings" | "Game"
const focusLabels={
  [focusInitial]:"Default Selection",
  [focusDirections.ArrowUp]:"Focus Up",
  [focusDirections.ArrowDown]:"Focus Down",
  [focusDirections.ArrowLeft]:"Focus Left",
  [focusDirections.ArrowRight]:"Focus Right",
}
type InteractionInspector={
  row?:{bound:boolean;visible:boolean;enabled:boolean;focusable:boolean}
  choices:{id:string;label:string;eligible:boolean}[]
  order:string[]
  local?:InteractionReferences
  values:InteractionReferences
  ordered:boolean
}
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
const buttonImageOptions=():ImageResourceOption[]=>[{value:null,label:"No Image"},...Object.entries(frontendImages)
  .map(([image,info])=>({value:image as ImageId,label:info.label,raster:image as ImageId}))]
const degrees={scale:1,suffix:"°",description:"Degrees clockwise"}
const cropPresentation={scale:1,description:"Source texels"}
const uvPresentation={scale:1,description:"Normalized texture coordinate"}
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
const anchorChoices={
  [layoutAnchorX]:[
    {label:"Left",Icon:AlignStartVertical},{label:"Center",Icon:AlignCenterVertical},{label:"Right",Icon:AlignEndVertical},
  ],
  [layoutAnchorY]:[
    {label:"Top",Icon:AlignStartHorizontal},{label:"Middle",Icon:AlignCenterHorizontal},{label:"Bottom",Icon:AlignEndHorizontal},
  ],
} as const

function AnchorStrip({field,label,value,disabled,commit,reset,emptyLabel="Mixed",origin}:{
  field:keyof typeof anchorChoices;emptyLabel?:string;origin?:string;label:string;value:number|null;disabled:boolean;commit:(value:number)=>void;reset:ReactNode;
}){
  const labelId=useId()
  return <Field data-property-id={field} className="min-w-0 gap-1">
    <span id={labelId} className="text-xs">{label}</span>
    <div className="flex items-center gap-1">
      <ToggleGroup aria-labelledby={labelId} value={value===null || value===LayoutAnchor.Source?[]:[String(value)]} disabled={disabled}
        onValueChange={next=>{if(next.length)commit(Number(next[0]))}} className="flex items-center gap-0.5">
        {anchorChoices[field].map(({label,Icon},index)=><Toggle key={label} value={String(index)} aria-label={label} title={label}
          render={<Button type="button" size="icon-xs" variant="outline"
            className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"/>}><Icon/></Toggle>)}
      </ToggleGroup>
      {value===null && <span className="text-xs text-muted-foreground">{emptyLabel}</span>}
      {reset}
    </div>
    {origin && <FieldDescription>{origin}</FieldDescription>}
  </Field>
}

function PropertyReset({label,disabled,reset}:{label:string;disabled:boolean;reset:()=>void}) {
  return <Tooltip disableHoverablePopup>
    <TooltipTrigger render={<Button type="button" size="icon-xs" variant="ghost"
      aria-label={label} disabled={disabled} onMouseDown={event=>event.preventDefault()} onClick={reset}/>}>
      <RotateCcw/>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
}

function NumericSwitch({field,label,value,mixedNext=true,disabled,problem,commit,reset,origin}:{field:string;label:string;value:boolean|null;mixedNext?:boolean;
  disabled:boolean;problem?:string|null;commit:(value:number)=>void;reset:ReactNode;origin?:string}) {
  const id=useId(),issueId=id+"-issue"
  const restoreFocus=useRef(false)
  useLayoutEffect(()=>{
    if(restoreFocus.current && value!==null){
      if(document.activeElement===document.body)document.getElementById(id)?.focus()
      restoreFocus.current=false
    }
  },[id,value])
  const props={id,"aria-label":label,"aria-describedby":problem?issueId:undefined,disabled:disabled||!!problem}
  return <Field className="property-row" data-property-id={field}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel><div className="property-value-action">
      {value===null?<><Checkbox {...props} checked={!mixedNext} indeterminate onCheckedChange={()=>{
        restoreFocus.current=document.activeElement?.id===id
        commit(Number(mixedNext))
      }}/><span>Mixed</span></>:<Switch {...props} checked={value} onCheckedChange={checked=>commit(Number(checked))}/>}
      {reset}
    </div>
    {problem && <FieldDescription id={issueId}>{problem}</FieldDescription>}
    {origin && <FieldDescription>{origin}</FieldDescription>}
  </Field>
}

type SharedOption={id:string;name:string}
export function SharedDesignPicker({items,value,select,disabled,label="Shared Design"}:{
  items:SharedOption[];value:string;select:(value:string)=>void;disabled:boolean;label?:string;
}){
  const id=useId()
  return <Field className="property-row" data-property-id={label==="Shared Design"?"core.shared":undefined}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Combobox items={items} value={items.find(item=>item.id===value)??null} disabled={disabled}
      itemToStringLabel={item=>item.name} itemToStringValue={item=>item.id}
      isItemEqualToValue={(item,current)=>item.id===current.id}
      onValueChange={item=>select(item?.id??"")}>
      <ComboboxInput id={id} placeholder="Search Shared Designs" disabled={disabled}/>
      <ComboboxContent><ComboboxEmpty>No matching Shared Designs</ComboboxEmpty>
        <ComboboxList>{item=><ComboboxItem key={item.id} value={item}>{item.name}</ComboboxItem>}</ComboboxList>
      </ComboboxContent>
    </Combobox>
  </Field>
}

type SurfaceValues=Pick<SharedValues,ImageSurfaceField|"image.fit"|"image.address">
type SurfaceValue=number|Rgba8|ImageId|null
type SurfaceItem={fields:SurfaceValues; radiusLimit:number}
const surfaceChoices={
  "surface.fill":["Transparent","Solid","Image"],
  "surface.strokePosition":["Inside","Center","Outside"],
  "surface.borderStyle":["Solid","Dashed","Dotted"],
  "surface.corner":["Square","Rounded"],
} as const

function surfaceBackingError(image:ImageId|null,fields:SurfaceValues) {
  if(!image)return "Assign a Background Image to use Image fill."
  if(!frontendImages[image]?.repeatable && (fields[imageFit]===ImageFit.Tile || fields[textureAddress]===TextureAddress.Wrap))
    return "Choose a repeatable Background Image for the current sampling options."
  return null
}

function SurfaceProperty({field,items,installation,disabled,origin,reset,drafts,remember,commit,preview,dependencies}:{
  field:ImageSurfaceField;items:SurfaceItem[];dependencies?:SurfaceItem[];installation:string;disabled:boolean;
  origin:string;reset:ReactNode;drafts:Record<string,string>;remember:(key:string,value?:string)=>void;
  commit:(value:SurfaceValue)=>void;preview:(value?:SurfaceValue)=>void
}){
  const label=sharedImageProperties[field]
  const first=items[0].fields
  const mixed=items.some(({fields})=>JSON.stringify(fields[field])!==JSON.stringify(first[field]))
  const affected=dependencies??items
  if(field===frameTexture){
    const options=buttonImageOptions().map(item=>({...item,error:affected.map(({fields})=>
      fields["surface.fill"]===2?surfaceBackingError(item.value as ImageId|null,fields):null).find(Boolean)}))
    return <ImageResourcePicker identity={installation} field={field} label={label} items={options} mixed={mixed}
      value={first[field]??null} disabled={disabled} preview={value=>preview(value as ImageId|null|undefined)}
      commit={value=>commit(value as ImageId|null)} reset={reset}/>
  }
  if(field==="surface.color" || field==="surface.borderColor"){
    if(items.some(({fields})=>!fields[field==="surface.color"?"surface.fill":"surface.border"]))return null
    const fallback:Rgba8=field==="surface.color"?[255,255,255,255]:[0,0,0,255]
    return <PropertyColour field={field} label={label} value={first[field]??fallback} mixed={mixed}
      origin={origin} disabled={disabled} drafts={drafts} setDraft={remember} reset={reset}
      commit={commit} preview={value=>preview(value??undefined)}/>
  }
  if(field==="surface.border")return <NumericSwitch field={field} label={label} value={mixed?null:first[field]===1}
    disabled={disabled} origin={origin} commit={commit} reset={reset}/>
  if((field==="surface.strokePosition" || field==="surface.borderStyle" || field==="surface.borderWidth") &&
      items.some(({fields})=>!fields["surface.border"]))return null
  if(field==="surface.radius" && items.some(({fields})=>!fields[surfaceCorner]))return null
  if(field==="surface.radius" || field==="surface.borderWidth"){
    const spec=elementNumbers(mainLogo)[field]
    const max=field===surfaceRadius?Math.min(spec.max,...affected.map(item=>item.radiusLimit)):spec.max
    return <PropertyNumberField field={field} label={label} value={mixed?null:first[field]??(field===surfaceRadius?0:1)}
      mixed={mixed} spec={{...spec,max}} step={0.25} presentation={designPixels} origin={origin}
      disabled={disabled} partial={drafts[field]} remember={value=>remember(field,value)} resetControl={reset}
      preview={value=>preview(value??undefined)} commit={commit}/>
  }
  const options=surfaceChoices[field].map((label,value)=>{
    const error=field==="surface.fill" && value===2?affected.map(({fields})=>surfaceBackingError(fields[frameTexture]??null,fields)).find(Boolean):null
    return {label,value,disabled:!!error,reason:error??undefined}
  })
  return <PropertyChoice field={field} label={label} value={mixed?null:first[field]??0} mixed={mixed}
    options={options} disabled={disabled} origin={origin} commit={commit} reset={reset}/>
}

export function SharedDesignProperties({design,definition,installation,fonts,disabled,edit,preview,uses,leave,resourceError,samplingError,uvWrap,cropLimit,surfaceUses,limitUsers,scaleError,verticalScaleError,numericPreview,sample,setSample}:{
  design:string;definition:SharedDesign;installation:string;fonts?:readonly StudioFontFace[];
  disabled:boolean;edit:(command:EditCommand)=>Promise<boolean>;
  sample:AppearanceSample;setSample:(sample:AppearanceSample)=>void;
  resourceError:(field:"image.source"|"image.mask",value:ResourceValue)=>string|null;
  samplingError:(mode:"tileError"|"wrapError"|"clampError")=>string|null;uvWrap:(field:string)=>boolean;
  numericPreview?:{field:string;value:number};
  cropLimit:(axis:keyof ImageCrop)=>number;surfaceUses:(field:ImageSurfaceField)=>SurfaceItem[];
  limitUsers:(field:keyof typeof imageSizeLimits)=>Record<string,number>[];scaleError:(value:number)=>string|null;
  verticalScaleError:(value:number)=>string|null;
  preview:(field:string,value:number|Rgba8|ImageId|MaskId|null|undefined)=>void;uses:ReactNode;leave?:()=>void;
}){
  const nameId=useId()
  const [name,setName]=useState<string>()
  const [showUses,setShowUses]=useState(false)
  const [openBounds,setOpenBounds]=useState({min:false,max:false})

  const [drafts,setDrafts]=useState<Record<string,string>>({})
  const remember=(field:string,value:string|undefined)=>setDrafts(previous=>{
    const next={...previous}
    if(value===undefined)delete next[field]
    else next[field]=value
    return next
  })
  const faceField=sample==="normal"?textFace:stateField(sample,textFace)
  const sizeField=sample==="normal"?textSize:stateField(sample,textSize)
  const sampleLabel=appearanceSamples.find(state=>state.id===sample)!.label
  const faceLabel=sample==="normal"?"Font Family":sampleLabel+" Font Family"
  const sizeLabel=sample==="normal"?"Font Size":sampleLabel+" Font Size"
  const reset=(field:SharedCaptionField|SharedImageField,label:string)=>(
    JSON.stringify((definition.fields as SharedValues)[field])!==JSON.stringify((definition.baseline as SharedValues)[field]) && <PropertyReset
      label={`Reset ${label} to Creation Defaults`} disabled={disabled} reset={()=>{
        remember(field,undefined)
        if(field===imageTint || isSharedButtonColour(field))for(const channel of colourChannels)remember(`${field}.draft.${channel}`,undefined)
        preview(field,undefined)
        void edit({command:"shared-reset",design,field})
      }}/>)
  function sharedButtonStyle(fields:SharedCaptionFields) {
    const normal=sample==="normal"
    const label=(name:string)=>normal?name:sampleLabel+" "+name
    function choose(field:ButtonNumberField|ButtonStateNumber,name:string,value:number,options:Choice<number>[]) {
      return <PropertyChoice field={field} label={name} value={value} options={options} disabled={disabled}
        commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,name)}/>
    }
    function number(base:ButtonNumberField,name:string,value:number,presentation=designPixels,step=1,field:ButtonNumberField|ButtonStateNumber=base) {
      return <PropertyNumberField field={field} label={name} value={value} spec={buttonNumbers[base]} disabled={disabled}
        presentation={presentation} step={step} origin={Object.hasOwn(fields,field)?"Shared Design":"Inherited"}
        partial={drafts[field]} remember={value=>remember(field,value)} preview={value=>preview(field,value??undefined)}
        commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,name)}/>
    }
    function resource(field:ButtonResourceField,name:string,value:ImageId|null) {
      return <ImageResourcePicker identity={installation} field={field} label={name} value={value} items={buttonImageOptions()}
        disabled={disabled} preview={next=>preview(field,next as ImageId|null|undefined)}
        commit={value=>void edit({command:"shared-set",design,field,value:value as ImageId|null})} reset={reset(field,name)}/>
    }
    const treatment=fields["button.treatment"]??ButtonTreatment.Transparent
    const surface=treatment!==ButtonTreatment.Transparent
    const border=(fields["surface.border"]??Number(treatment===ButtonTreatment.Flat))===1
    const fill=resolveSampleField(treatment===ButtonTreatment.Filled?1:0,"surface.fill",fields as Record<string,number>,sample)
    const opacity=resolveSampleField(1,"surface.opacity",fields as Record<string,number>,sample)
    const artAt=(state:AppearanceSample)=>resolveSampleField<ImageId|null>(null,"button.art",fields as Record<string,ImageId|null>,state)
    const artwork=artAt(sample)
    const hasArtwork=appearanceSamples.some(({id})=>artAt(id)!==null)
    const background=resolveSampleField<ImageId|null>(null,"surface.backImage",fields as Record<string,ImageId|null>,sample)
    const layout=fields["button.arrange"]??0
    const transition=fields["state.transition"]??ButtonTransition.Immediate
    return <>
      {normal && choose("button.treatment","Button Style",treatment,buttonOptions("button.treatment"))}
      {resource(normal?"button.art":stateField(sample,"button.art"),label("Button Image"),artwork)}
      {normal && hasArtwork && <>
        <FieldDescription>Artwork applies to Buttons with an artwork part.</FieldDescription>
        {choose("button.arrange","Text and Image Layout",layout,buttonOptions("button.arrange"))}
        {layout!==ButtonArrangement.Overlay && number("button.gap","Text and Image Spacing",fields["button.gap"]??0)}
      </>}
      {number("surface.opacity",label("Opacity"),opacity,percentPresentation,1,normal?"surface.opacity":stateField(sample,"surface.opacity"))}
      {surface && <>
        {choose(normal?"surface.fill":stateField(sample,"surface.fill"),label("Fill Style"),fill,[
          {value:0,label:"Transparent"},{value:1,label:"Solid"},
          {value:2,label:"Image",disabled:!background,reason:!background?"Assign a Background Image first.":undefined}])}
        {resource(normal?frameTexture:stateField(sample,frameTexture),label("Background Image"),background)}
        {normal && <>
          <NumericSwitch field="surface.border" label="Border Visible" value={border} disabled={disabled}
            commit={value=>void edit({command:"shared-set",design,field:"surface.border",value})}
            reset={reset("surface.border","Border Visible")}/>
          {border && <>
            {choose("surface.borderStyle","Border Style",fields["surface.borderStyle"]??0,
              ["Solid","Dashed","Dotted"].map((label,value)=>({label,value})))}
            {number("surface.borderWidth","Border Width",fields["surface.borderWidth"]??1,designPixels,0.25)}
          </>}
          {choose("surface.corner","Corner Shape",fields["surface.corner"]??0,[{value:0,label:"Square"},{value:1,label:"Rounded"}])}
          {fields["surface.corner"]===1 && number("surface.radius","Corner Radius",fields["surface.radius"]??0,designPixels,0.25)}
        </>}
      </>}
      {normal && <>
        {choose("state.transition","Transition",transition,buttonOptions("state.transition"))}
        {transition!==ButtonTransition.Immediate && <>
          {number("state.time","Duration",fields["state.time"]??120,{scale:1,suffix:"ms",description:"Milliseconds"})}
          {choose("state.easing","Easing",fields["state.easing"]??1,buttonOptions("state.easing"))}
          {transition===ButtonTransition.Scale && <dl className="property-row" data-property-id="state.pressScale">
            <dt>Pressed Scale</dt><dd>{formatStudioNumber(buttonAppearance.pressedScale*100)}%</dd>
          </dl>}
        </>}
      </>}
    </>
  }
  return <ScrollArea className="h-full" role="region" aria-label="Shared Design Properties">
    <div className="property-fields">
      <FieldGroup className="gap-2">
        <Field className="property-row">
          <FieldLabel htmlFor={nameId}>Name</FieldLabel>
          <Input id={nameId} value={name??definition.name} disabled={disabled} maxLength={128}
            onChange={event=>setName(event.target.value)} onKeyDown={event=>{
              if(event.key==="Enter" && !event.nativeEvent.isComposing)event.currentTarget.blur()
              if(event.key==="Escape")setName(undefined)
            }}
            onBlur={async()=>{
              if(name===undefined)return
              if(name===definition.name || validInstanceName(name) && await edit({command:"shared-rename",design,value:name}))
                setName(undefined)
            }}/>
          {name!==undefined && !validInstanceName(name) && <FieldError>Enter a design name.</FieldError>}
        </Field>
        {definition.kind==="image"? (Object.keys(sharedImageProperties) as SharedImageField[]).map(field=>{
          const label=sharedImageProperties[field], resetControl=reset(field,label)
          const commit=(value:number|Rgba8)=>{void edit({command:"shared-set",design,field,value})}
          const previewValue=(value:number|Rgba8|null)=>preview(field,value??undefined)
          if(field===layoutAnchorY)return null
          if(field===layoutAnchorX)return <div key={field} className="grid grid-cols-2 gap-2">
            {([layoutAnchorX,layoutAnchorY] as const).map(key=><AnchorStrip key={key} field={key} label={sharedImageProperties[key]}
              value={definition.fields[key]??null} emptyLabel="Instance Value" disabled={disabled}
              commit={value=>void edit({command:"shared-set",design,field:key,value})} reset={reset(key,sharedImageProperties[key])}/>)}
          </div>
          if(isImageSizeLimit(field)){
            const group=sizeLimitGroups.find(item=>item.fields[0].field===field)
            if(!group)return null
            const {fields,kind}=group
            const summary=fields.every(item=>definition.fields[item.field]===undefined)?"Unset":fields.map(({field,axis})=>{
              const value=numericPreview?.field===field?numericPreview.value:definition.fields[field]
              return (axis==="width"?"W ":"H ")+(value===undefined?"Unset":formatStudioNumber(value)+" px")
            }).join(" · ")
            return <CompoundProperty key={kind} label={group.label} summary={summary} search="" open={openBounds[kind]}
              setOpen={open=>setOpenBounds(previous=>({...previous,[kind]:open}))}>
              <div className="property-axes">{fields.map(({field:key,label})=><PropertyNumberField key={key} field={key}
                label={label} caption={label} value={definition.fields[key]??null} placeholder="Unset" spec={imageSizeLimits[key]}
                disabled={disabled} presentation={designPixels} partial={drafts[key]} remember={value=>remember(key,value)}
                validate={value=>{
                  const bounds=Object.fromEntries(Object.keys(imageSizeLimits).filter(isImageSizeLimit).map(field=>[field,definition.fields[field]]))
                  for(const use of [bounds,...limitUsers(key)]){
                    const error=sizeLimitError(use,key,value)
                    if(error)return error
                  }
                  return null
                }}
                preview={value=>preview(key,value??undefined)} commit={value=>void edit({command:"shared-set",design,field:key,value})}
                resetControl={reset(key,label)}/>)}</div>
            </CompoundProperty>
          }
          if(isImageSurfaceField(field)){
            const item={fields:definition.fields,radiusLimit:elementNumbers(mainLogo)[surfaceRadius].max}
            return <SurfaceProperty key={field} field={field} installation={installation} items={[item]}
              dependencies={[item,...surfaceUses(field)]} origin="Shared Design" disabled={disabled} reset={resetControl}
              drafts={drafts} remember={remember} preview={value=>preview(field,value)}
              commit={value=>void edit({command:"shared-set",design,field,value})}/>
          }
          if(field==="image.source" || field==="image.mask"){
            const items:ImageResourceOption[]=field==="image.source"
              ?[{value:null,label:"Instance Source"},...buttonImageOptions().slice(1)]
              :[{value:null,label:"No Mask"},...Object.entries(frontendMasks).map(([key,mask])=>({
                value:key as MaskId,label:mask.label,raster:mask.carrier as ImageId,mask:true}))]
            return <ImageResourcePicker key={field} identity={installation} field={field} label={label} items={items.map(item=>({...item,error:resourceError(field,item.value)}))}
              value={definition.fields[field]??null} disabled={disabled} preview={value=>preview(field,value)}
              commit={value=>void edit({command:"shared-set",design,field,value})} reset={resetControl}/>
          }
          if(field===imageTint)return <PropertyColour key={field} field={field} label={label}
            value={definition.fields[field]??[255,255,255,255]} origin="Shared Design" disabled={disabled}
            drafts={drafts} setDraft={remember} reset={resetControl} commit={commit} preview={previewValue}/>
          if(field===imageFit || field===textureAddress){
            const options=field===imageFit?repeatableImageFitOptions:repeatableAddressOptions.filter(option=>option.value!==TextureAddress.SourceBorder)
            return <PropertyChoice key={field} field={field} label={label} value={definition.fields[field]??null} placeholder="Instance Value"
              disabled={disabled} options={options.map(option=>{
                const reason=field===textureAddress?samplingError(option.value===TextureAddress.Wrap?"wrapError":"clampError"):
                  option.value===ImageFit.Tile?samplingError("tileError"):null
                return reason?{...option,disabled:true,reason}:option
              })} commit={commit} reset={resetControl}/>
          }
          if(field.startsWith("image.crop")){
            const group=imageCropGroups.find(group=>imageCropFields[group.axes[0]]===field)
            if(!group)return null
            return <CropPair key={field} group={group} summary={axis=>{
              const key=imageCropFields[axis],value=numericPreview?.field===key?numericPreview.value:definition.fields[key]
              return value===undefined?"Instance Value":formatStudioNumber(value)
            }} render={axis=>{
              const key=imageCropFields[axis],label=cropFieldLabels[axis]
              return <PropertyNumberField key={key} field={key} label={label} caption={label}
                value={definition.fields[key]??null} placeholder="Instance Value" disabled={disabled}
                spec={{...elementNumbers(mainLogo)[key],max:cropLimit(axis)}} presentation={cropPresentation}
                partial={drafts[key]} remember={value=>remember(key,value)} preview={value=>preview(key,value??undefined)}
                commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,label)}/>
            }}/>
          }
          if(field.startsWith("uv.")){
            const corner=frameCorners.find(corner=>field==="uv."+corner.id+"U")
            if(!corner)return null
            return <TextureCoordinatePair key={field} corner={corner} summary={key=>numericPreview?.field===key?formatStudioNumber(numericPreview.value):(
              definition.fields[key]===undefined?"Instance Value":formatStudioNumber(definition.fields[key]))}
              render={(key,axis)=><PropertyNumberField key={key} field={key} label={sharedImageProperties[key]} marker={axis}
                value={definition.fields[key]??null} placeholder="Instance Value" disabled={disabled}
                spec={uvWrap(key)?spriteUvNumbers[key]:{min:0,max:1}} step={0.01} presentation={uvPresentation}
                partial={drafts[key]} remember={value=>remember(key,value)} preview={value=>preview(key,value??undefined)}
                commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,sharedImageProperties[key])}/>}/>
          }
          if(field===imageAlignX || field===imageAlignY){
            const alignment=imageAlignmentFields.find(item=>item.field===field)!
            return <PropertyChoice key={field} field={field} label={label} value={definition.fields[field]??null} placeholder="Instance Value"
              disabled={disabled||definition.fields[imageFit]===ImageFit.Stretch} options={alignment.options.map((label,value)=>({label,value}))}
              commit={commit} reset={resetControl}/>
          }
          const spec=elementNumbers(mainLogo)[field], value=definition.fields[field]??spec.original!
          if(field===imageFlipX || field===imageFlipY)return <NumericSwitch key={field} field={field} label={label}
            value={value===1} disabled={disabled} commit={commit} reset={resetControl}/>
          if(field===imageOverflow || field===textureFilter)return <PropertyChoice key={field} field={field} label={label}
            value={value} options={field===imageOverflow?[{value:0,label:"Visible"},{value:1,label:"Clip"}]:
              [{value:0,label:"Nearest"},{value:1,label:"Linear"}]} disabled={disabled} commit={commit} reset={resetControl}/>
          return <PropertyNumberField key={field} field={field} label={label} value={value} spec={spec} disabled={disabled}
            presentation={field===surfaceOpacity?percentPresentation:degrees}
            partial={drafts[field]} remember={value=>remember(field,value)} preview={previewValue}
            commit={commit} resetControl={resetControl}/>
        }):<>
        {definition.kind==="button-caption" && <PropertyChoice field="inspection.sharedAppearanceState"
          label="State" value={sample} options={appearanceSamples.map(state=>({value:state.id,label:state.label}))}
          disabled={disabled} commit={setSample} reset={null}/>}
        <FontFamilyPicker key={faceField} identity={installation} field={faceField} fieldLabel={faceLabel}
          label="Creation Default" faces={fonts??[]} value={definition.fields[faceField]} disabled={disabled||!fonts}
          commit={value=>value?edit({command:"shared-set",design,field:faceField,value}):edit({command:"shared-reset",design,field:faceField})}
          reset={reset(faceField,faceLabel)}/>
        <PropertyNumberField key={sizeField} label={sizeLabel} value={definition.fields[sizeField]??definition.fields[textSize]??defaultMenuFontSize} field={sizeField}
          spec={elementNumbers("MENUPAGE_START_MENU/entry/0")[textSize]} presentation={designPixels} step={0.25}
          partial={drafts[sizeField]} remember={value=>remember(sizeField,value)}
          disabled={disabled} preview={value=>preview(sizeField,value??undefined)}
          commit={value=>{void edit({command:"shared-set",design,field:sizeField,value})}}
          resetControl={reset(sizeField,sizeLabel)}/>
        {sample==="normal" && <PropertyNumberField field="text.scaleX" label="Horizontal Font Scale" value={definition.fields["text.scaleX"]??null}
          placeholder="Instance Value" spec={elementNumbers("MENUPAGE_START_MENU/entry/0")["text.scaleX"]} step={0.01}
          presentation={{scale:1,description:"Font scale"}} disabled={disabled} validate={scaleError}
          partial={drafts["text.scaleX"]} remember={value=>remember("text.scaleX",value)} preview={value=>preview("text.scaleX",value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:"text.scaleX",value})} resetControl={reset("text.scaleX","Horizontal Font Scale")}/>}
        {definition.kind==="caption" && <PropertyNumberField field="text.scaleY" label="Vertical Font Scale" value={definition.fields["text.scaleY"]??null}
          placeholder="Instance Value" spec={elementNumbers(mainHeading)["text.scaleY"]} step={0.01}
          presentation={{scale:1,description:"Font scale"}} disabled={disabled} validate={verticalScaleError}
          partial={drafts["text.scaleY"]} remember={value=>remember("text.scaleY",value)} preview={value=>preview("text.scaleY",value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:"text.scaleY",value})} resetControl={reset("text.scaleY","Vertical Font Scale")}/>}
        {definition.kind==="caption" && <PropertyNumberField field={surfaceOpacity} label="Opacity"
          value={definition.fields[surfaceOpacity]??null} placeholder="Instance Value" spec={buttonNumbers[surfaceOpacity]}
          presentation={percentPresentation} disabled={disabled} partial={drafts[surfaceOpacity]}
          remember={value=>remember(surfaceOpacity,value)} preview={value=>preview(surfaceOpacity,value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:surfaceOpacity,value})} resetControl={reset(surfaceOpacity,"Opacity")}/>}
        {definition.kind==="button-caption" && sharedButtonStyle(definition.fields)}
        {([
          [textColour,"Text Colour",[255,150,225,255]],
          [textBackgroundColour,"Text Background Colour",[128,128,128,128]],
          [textShadowColour,"Text Shadow Colour",[0,0,0,255]],
          [textOutlineColour,"Text Outline Colour",[0,0,0,255]],
          ["surface.color","Background Colour",buttonAppearance.colours["surface.color"]],
          ["surface.borderColor","Border Colour",buttonAppearance.colours["surface.borderColor"]],
          [imageTint,"Image Tint",buttonAppearance.colours[imageTint]],
        ] as const).map(([base,label,fallback])=>{
          if(definition.kind==="caption" && base!==textColour)return null
          if(base===imageTint && !resolveSampleField<ImageId|null>(null,"button.art",definition.fields as Record<string,ImageId|null>,sample))
            return null
          const field=sample==="normal"?base:stateField(sample,base)
          const name=sample==="normal"?label:sampleLabel+" "+label
          return <PropertyColour key={field} field={field} label={name}
            value={resolveSampleField(fallback as Rgba8,base,definition.fields as AppearanceValues,sample)} disabled={disabled}
            origin={Object.hasOwn(definition.fields,field)?"Shared Design":"Inherited"}
            drafts={drafts} setDraft={remember} reset={reset(field,name)} preview={value=>preview(field,value??undefined)}
            commit={value=>edit({command:"shared-set",design,field,value})}/>
        })}
        </>}
        <Button variant="outline" size="sm" onClick={()=>setShowUses(value=>!value)} aria-expanded={showUses}>Find Uses</Button>
        {showUses && uses}
        {leave && <Button size="sm" variant="ghost" onClick={leave}>This Screen</Button>}
      </FieldGroup>
    </div>
  </ScrollArea>
}

function useSourceSize(identity:string, image?:ImageId) {
  const content=image && frontendImages[image]?.raster
  const [sample,setSample]=useState<{identity:string;image:ImageId;value:string}>()
  useEffect(()=>{
    if(!image)return
    let active=true
    designImageRaster(identity,{image,mask:null}).then(value=>{
      if(active)setSample({identity,image,value:formatStudioNumber(value.width)+" × "+formatStudioNumber(value.height)})
    },()=>{if(active)setSample({identity,image,value:"Unavailable"})})
    return ()=>{active=false}
  },[identity,image,content])
  return sample?.identity===identity && sample.image===image ? sample.value : "Reading source size…"
}

const unfinished=(text:string)=>/^[+\-−]?(?:\p{Nd}*[.,])?$/u.test(text)
function PropertyNumberField({label,marker,caption,value,spec,step=1,commit,partial,remember,preview,disabled,field,resetControl,validate,presentation,origin,mixed,placeholder="Unset"}:{label:string;marker?:string;caption?:string;value:number|null;origin?:string;mixed?:boolean;placeholder?:string;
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
  const displayed=value===null?null:value*unitScale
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
      <NumberFieldInput ref={input} id={id} aria-label={label} placeholder={mixed?"Mixed":value===null?placeholder:undefined}
        aria-description={presentation?.description??(marker||caption?"Design pixels":undefined)}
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
    <FieldLabel htmlFor={id}>{label}</FieldLabel><div className="property-value-action">{control}{resetControl}</div>{feedback}
    {origin && <FieldDescription>{origin}</FieldDescription>}</Field>
}

type Choice<T> = {value:T;label:string;disabled?:boolean;reason?:string;filename?:string}

function PropertyChoice<T extends number|string>({field,label,value,options,disabled,commit,reset,origin,mixed,placeholder="Unavailable"}:{field:string;label:string;value:T|null;origin?:string;mixed?:boolean;placeholder?:string;
  options:Choice<T>[];disabled:boolean;commit:(value:T)=>void;reset:ReactNode}) {
  const id=useId()
  const blocked=[...new Set(options.filter(option=>option.disabled && option.reason).map(option=>option.reason))]
  return <Field className="property-row property-choice" data-property-id={field}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="property-value-action">
      <Select<T> value={value} items={options} disabled={disabled||options.length===0||options.length===1 && value!==null}
        onValueChange={next=>{if(next!==null && next!==value)commit(next)}}>
        <SelectTrigger id={id} aria-label={label} aria-describedby={blocked.length?id+"-reason":undefined}
          size="sm" className="min-w-0 flex-1"><SelectValue placeholder={mixed?"Mixed":placeholder}/></SelectTrigger>
        <SelectContent><SelectGroup>{options.map(option=>
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}
            title={option.reason??option.filename} aria-description={option.reason??option.filename}>{option.label}</SelectItem>)}</SelectGroup></SelectContent>
      </Select>
      {reset}
    </div>
    {blocked.length>0 && <FieldDescription id={id+"-reason"}>{blocked.join(" ")}</FieldDescription>}
    {origin && <FieldDescription>{origin}</FieldDescription>}
  </Field>
}

type ActionOwner={owner:BrowserRow;binding?:NavigationBinding;originalBinding?:NavigationBinding}

export function ElementActions({selection,revision,screens,disabled,edit,navigate}:{
  selection:ActionOwner[];revision:number;screens:MenuDocument[];
  disabled:boolean;edit:(command:EditCommand)=>Promise<boolean>;navigate?:()=>void;
}) {
  const [choosingTarget,setChoosingTarget]=useState(false)
  const [saving,setSaving]=useState(false)
  const editable=selection.every(({owner})=>canAssignMenuNavigation(owner.instance))
  const actions=selection.map(({owner,binding})=>owner.entry?.action??binding?.["behavior.action"])
  const action=actions[0],mixedAction=actions.some(value=>value!==action)
  const kinds=actions.map(value=>value===changeMenuAction?"Navigation":value?"Source Action":"Unassigned")
  const resolutions=selection.map(({owner,binding})=>resolveDesignNavigationTarget(screens,owner,binding))
  const resolution=resolutions[0]
  const targets=resolutions.map(result=>result.status==="ready"?result.screen:undefined)
  const mixedTarget=targets.some(screen=>screen?.id!==targets[0]?.id)
  const target=mixedTarget?undefined:targets[0]
  const {owner}=selection[0]
  const options=editable && owner.screen && selection.every(item=>item.owner.screen?.id===owner.screen?.id)?supportedMenuTargets(screens,owner.screen):[]
  const pending=choosingTarget && (mixedAction || action!==changeMenuAction)
  const locked=disabled||saving
  const modified=selection.some(({binding,originalBinding})=>binding?.["behavior.target"]!==originalBinding?.["behavior.target"])
  const address=selection.length===1?{element:owner.id}:{elements:selection.map(({owner})=>owner.id),expectedRevision:revision}

  async function save(request:EditCommand) {
    setSaving(true)
    try {if(await edit(request))setChoosingTarget(false)}
    finally {setSaving(false)}
  }
  function assign(target:string|null) {
    if(target===null && !selection.some(item=>item.binding)){setChoosingTarget(false);return}
    void save({command:"behavior",...address,target})
  }

  return <section className="property-fields" aria-label="Selected actions">
    <FieldGroup className="gap-2">
      <dl className="property-row" data-property-id="behavior.kind"><dt>Binding Kind</dt>
        <dd>{pending?"Navigation":kinds.every(kind=>kind===kinds[0])?kinds[0]:"Mixed"}</dd></dl>
      {editable?<PropertyChoice field="behavior.action" label="Action"
        value={pending?changeMenuAction:mixedAction?null:action??"unassigned"} mixed={mixedAction && !pending} disabled={locked}
        options={[{value:"unassigned",label:"Unassigned"},
          {value:changeMenuAction,label:"Change Menu",disabled:!options.length}]}
        commit={value=>{if(value===changeMenuAction)setChoosingTarget(true);else assign(null)}}
        reset={modified?<PropertyReset label="Reset Action to Creation Defaults" disabled={locked}
          reset={()=>void save({command:"reset",...address,field:"behavior.action"})}/>:null}/>:
        <dl className="property-row" data-property-id="behavior.action" data-action-id={mixedAction?undefined:action}>
          <dt>Action</dt><dd>{mixedAction?"Mixed":action===changeMenuAction?"Change Menu":action??"Unassigned"}</dd>
        </dl>}
      {(pending || !mixedAction && action===changeMenuAction) && <>
        <dl className="property-row" data-property-id="behavior.trigger"><dt>Trigger</dt><dd>Activate</dd></dl>
        {editable?<PropertyChoice field="behavior.target" label="Target Screen"
          value={mixedTarget?null:target?.id??""} mixed={mixedTarget} disabled={locked}
          options={[{value:"",label:"Choose a screen",disabled:true},
            ...options.map(screen=>({value:screen.id,label:screen.name}))]}
          commit={assign} reset={null}/>:
          <dl className="property-row" data-property-id="behavior.target"><dt>Target Screen</dt><dd>{mixedTarget?"Mixed":target?.name??"Unavailable"}</dd></dl>}
        {pending && <FieldDescription>Choose a target to assign this Action.</FieldDescription>}
        {!pending && <Button size="sm" variant="outline" disabled={!target||!navigate||saving}
          onClick={navigate}><AppWindow data-icon="inline-start"/>Open Assigned Screen</Button>}
      </>}
      {!mixedAction && !mixedTarget && resolution.status==="unavailable" && <FieldDescription>{resolution.reason}</FieldDescription>}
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

export interface SelectedLayout {
  id:string
  geometry?:MenuGeometry
  specs:Record<string,NumberSpec>
  localFields:readonly string[]
  overrides:Record<string,number>
  original:Record<string,number>
  effective:Record<string,number>
  previewValues:Record<string,number>
  previewSize?:LayoutSize
  sharedImage:boolean
  linkedCaption:boolean
  linkedTextCaption:boolean
  captionColours?:{original:AppearanceValues;values:AppearanceValues}
  authoredTypography:boolean
  heading:boolean
  inherited:SharedValues
  surface?:SurfaceItem
  pinned:readonly string[]
  created:boolean
  explicitSizeLimits?:readonly (keyof typeof imageSizeLimits)[]
  size?:LayoutSize
  contentSize?:LayoutSize
  hit?:RowHitSettings
  sourceHit:boolean
  sampling?:{tileError:string|null;wrapError:string|null;clampError:string|null}
  uvs?:Record<string,number|undefined>
  previewUvs?:Record<string,number|undefined>
  crop?:{source:LayoutSize;values:ImageCrop;preview:ImageCrop}
  interaction?:{bound:boolean;enabled:boolean;focusable:boolean}
  minimumSize:number
  imageAxes?:ReturnType<typeof imageSizeFields>
}

function dimensionError(id:string,axes:ReturnType<typeof imageSizeFields>,previous:Record<string,number>,
                        specs:Record<string,NumberSpec>,minimumSize:number,field:string,value:number){
  const effective={...previous,[field]:value}
  const peer=lockedDimensionEdit(id,field,value,previous)
  if(peer){
    if(normalizeAuthoredNumber(peer.value)<=0)return "Locked proportions require positive dimensions."
    if(peer.value<specs[peer.field].min || peer.value>specs[peer.field].max)
      return "The proportional dimension must stay within its allowed range."
    effective[peer.field]=normalizeAuthoredNumber(peer.value)
  }
  if(minimumSize>0 && axes?.some(axis=>effective[axis]<minimumSize))return "Corner Radius must fit within half the shorter side."
  const limits=imageSizeBounds(effective)
  for(const [index,{axis,label}] of imageLimitFields.entries()){
    const key=axes?.[index]
    if(key && effective[key]!==previous[key] && (effective[key]<limits.min[axis] || effective[key]>limits.max[axis]))
      return `${label} must fit within its size limits.`
  }
  return id===mainCursor?cursorGeometryError(effective):null
}

const sizeLimitGroups=(["min","max"] as const).map(kind=>({
  kind,label:kind==="min"?"Minimum Size":"Maximum Size",
  fields:imageLimitFields.map(item=>({field:item[kind],axis:item.axis,label:`${kind==="min"?"Min":"Max"} ${item.label}`}))
}))

function sizeLimitValue(field:keyof typeof imageSizeLimits,values:Record<string,number>,original?:Record<string,number>,
                        explicit?:readonly (keyof typeof imageSizeLimits)[]){
  const baseline=original?.[field]
  return values[field]??(baseline===imageSizeLimits[field].original && !explicit?.includes(field)?null:baseline??null)
}

function sizeLimitError(values:FrameNumbers,field:string,value:number){
  const limits=imageSizeBounds({...values,[field]:value})
  for(const {axis,label} of imageLimitFields){
    if(limits.min[axis]>limits.max[axis])return `Min ${label} must be at most Max ${label}.`
  }
  return null
}

export function SelectionProperties({count,layouts,installation,previewSurface,editorFlags,changeLock,locked,readOnly,drafts,remember,preview,validate,change}:{
  installation:string;previewSurface:(field:ImageSurfaceField|typeof textColour|ReturnType<typeof stateTextColour>,value?:SurfaceValue)=>void;
  count:number;layouts:SelectedLayout[];locked:boolean;readOnly:boolean;drafts:Record<string,string>;
  editorFlags:{visible:boolean;locked:boolean;inherited:boolean;externalLock:boolean}[];changeLock:(value:boolean)=>void;
  remember:(field:string,text?:string)=>void;preview:(field:string,value:number|null)=>void;
  validate:(field:string,value:number)=>string|null;change:(field:string,value?:SurfaceValue,target?:"baseline"|"shared")=>Promise<boolean>
}){
  const [query,setQuery]=useState("")
  const [appearanceState,setAppearanceState]=useState<AppearanceSample>("normal")
  const [paddingOpen,setPaddingOpen]=useState(false)
  const [insetsOpen,setInsetsOpen]=useState(false)
  const [focusedEdge,setFocusedEdge]=useState<string|null>(null)
  const [openLimits,setOpenLimits]=useState({min:false,max:false})
  const disabled=locked||readOnly
  const common=layouts.length===count && layouts.length>0
  const baseline=layouts.every(item=>item.created)?"Creation":layouts.every(item=>!item.created)?"Original":"Each Baseline"
  const matches=(...labels:string[])=>labels.some(label=>label.toLowerCase().includes(query.trim().toLowerCase()))
  const showEye=editorFlags.length===count && matches("Visibility","Editor Visibility")
  const showLock=editorFlags.length===count && matches("Visibility","Editor Locked","Editor Locking")
  function flag(field:"editor.visible"|"editor.lock"){
    const lock=field==="editor.lock",label=lock?"Editor Locked":"Editor Visibility"
    const current=editorFlags.map(item=>lock?item.locked:item.visible)
    const mixed=current.some(value=>value!==current[0])
    const protectedValue=(next:boolean)=>lock && editorFlags.some(item=>next?item.inherited:item.externalLock)
    const update=(value:number)=>lock?changeLock(value===1):void change(editorVisibility,value)
    const resetControl=!lock && current.includes(false) && <PropertyReset label="Reset Editor Visibility"
      disabled={readOnly} reset={()=>void change(editorVisibility)}/>
    const next=mixed?!protectedValue(true):!current[0]
    return <NumericSwitch field={field} label={label} value={mixed?null:current[0]} mixedNext={next} disabled={readOnly}
      commit={update} reset={resetControl} problem={protectedValue(next)?"Unlock the parent before changing this selection.":undefined}/>
  }
  const position=common && layouts.every(item=>item.geometry) && matches("Position","Placement","Location","X","Y")
  const sizing=common && layouts.every(item=>!!item.specs["layout.width"] && !!item.specs["layout.height"]) &&
    matches("Layout","Sizing","Size","Width","Height","Content","Fixed")
  function sizingProblem(mode:SizingMode){
    for(const item of layouts){
      if(item.effective["layout.sizing"]===mode)continue
      const capture=!item.created && !item.imageAxes && !Object.hasOwn(item.overrides,"layout.width") && !Object.hasOwn(item.overrides,"layout.height")
      const size=mode===SizingMode.Content?item.contentSize:capture?item.size:{
        width:item.effective["layout.width"],height:item.effective["layout.height"]}
      if(!size || !Number.isFinite(size.width) || !Number.isFinite(size.height))return "Wait for Design to measure the selected elements."
      for(const axis of ["width","height"] as const){
        const spec=item.specs["layout."+axis]
        if(mode===SizingMode.Fixed && (size[axis]<spec.min || size[axis]>spec.max))return "Reduce the content size or padding to fit the supported Fixed dimensions."
      }
      if(Math.min(size.width,size.height)<item.minimumSize)return "Corner Radius must fit within half the shorter side."
      if(item.hit){
        const problem=hitAreaError(item.hit.mode,size,item.hit.insets)
        if(problem)return problem
      }
    }
    return null
  }
  const transforms=([
    [imageRotation,"Rotation"],[imageFlipX,"Flip Horizontally"],[imageFlipY,"Flip Vertically"],
  ] as const).filter(([field,label])=>common && matches("Position",label) && layouts.every(item=>!!item.specs[field]))
  function reset(field:string,label:string,eligible=true){
    const local=layouts.some(item=>item.localFields.includes(field) || item.pinned.includes(field))
    const inherited=layouts.some(item=>Object.hasOwn(item.inherited,field))
    const changed=field==="layout.placement"?layouts.some(item=>item.geometry?.placement!==item.original[field]):local || inherited
    async function restore(target:"baseline"|"shared"){
      if(await change(field,undefined,target)){
        remember(field)
        if(isAppearanceField(field))for(const channel of colourChannels)remember(field+".draft."+channel)
        preview(field,null)
      }
    }
    if(!changed)return null
    if(isSharedImageField(field) && layouts.every(item=>item.sharedImage) ||
        field===surfaceOpacity && layouts.every(item=>item.sharedImage || item.linkedCaption) ||
        field==="text.scaleY" && layouts.every(item=>item.linkedTextCaption) ||
        (field===textSize || field==="text.scaleX" || field===textColour || fieldState(field,textColour) || fieldState(field,surfaceOpacity)) && layouts.every(item=>item.linkedCaption))return <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Reset ${label}`}
        disabled={disabled||!eligible} onMouseDown={event=>event.preventDefault()}/>}><RotateCcw/></DropdownMenuTrigger>
      <DropdownMenuContent align="end"><DropdownMenuGroup>
        <DropdownMenuItem onClick={()=>void restore("baseline")}>Reset to {baseline}</DropdownMenuItem>
        <DropdownMenuItem disabled={!local} onClick={()=>void restore("shared")}>Reset to Shared</DropdownMenuItem>
      </DropdownMenuGroup></DropdownMenuContent></DropdownMenu>
    return <PropertyReset label={`Reset ${label} to ${baseline}`} disabled={disabled||!eligible} reset={()=>void restore("baseline")}/>
  }
  function axis(name:"x"|"y"|"width"|"height"){
    const field="layout."+name,label=name[0].toUpperCase()+name.slice(1)
    const dimension=name==="width" || name==="height"
    const values=layouts.map(item=>dimension?item.size?.[name]:item.geometry?.[name])
    const first=values[0],mixed=values.some(value=>value!==first)
    const writable=layouts.every(item=>dimension?item.effective["layout.sizing"]===SizingMode.Fixed:
      item.geometry?.placement===PlacementMode.Explicit || name==="x" && item.geometry?.placement===PlacementMode.AutomaticY)
    const problem=dimension?"Choose Fixed sizing to edit this dimension.":"Calculated for part of the selection. Change Placement to edit."
    return <PropertyNumberField field={field} label={label} marker={label[0]} mixed={mixed} value={mixed?null:first??null}
      disabled={disabled||!writable} partial={drafts[field]} remember={text=>remember(field,text)}
      presentation={{...designPixels,description:writable?"Design pixels":problem}}
      spec={{min:Math.max(...layouts.map(item=>item.specs[field].min)),max:Math.min(...layouts.map(item=>item.specs[field].max))}}
      validate={value=>{
        if(dimension)for(const item of layouts){
          const error=dimensionError(item.id,item.imageAxes,item.effective,item.specs,item.minimumSize,field,value)
          if(error)return error
          if(item.hit && item.size){
            const size={...item.size,[name]:value}
            if(Math.min(size.width,size.height)<item.minimumSize)return "Corner Radius must fit within half the shorter side."
            const hitProblem=hitAreaError(item.hit.mode,size,item.hit.insets)
            if(hitProblem)return hitProblem
          }
        }
        return validate(field,value)
      }} preview={value=>preview(field,value)}
      commit={async value=>{if(!await change(field,value))remember(field,String(value))}}
      resetControl={reset(field,(dimension?"Size ":"Location ")+label,writable)}/>
  }
  const mode=layouts[0]?.geometry?.placement??null
  const mixedMode=layouts.some(item=>item.geometry?.placement!==mode)
  const choices=layouts[0]?.geometry?.choices.filter(choice=>layouts.every(item=>item.geometry?.choices.includes(choice)))??[]
  const anchors=([layoutAnchorX,layoutAnchorY] as const).filter(field=>common && layouts.every(item=>item.specs[field]) &&
    matches("Position",field===layoutAnchorX?"Horizontal Anchor":"Vertical Anchor",...anchorChoices[field].map(choice=>choice.label)))
  const overflow=common && layouts.every(item=>item.specs[imageOverflow]) && matches("Layout","Overflow","Clip","Visible")
  const permissions=([
    [runtimeVisibility,"Runtime Visible","Visibility"],[runtimeEnabled,"Runtime Enabled","Visibility"],[focusable,"Focusable","Navigation"],
  ] as const).filter(([field,label,group])=>common && matches(group,label) &&
    layouts.every(item=>item.specs[field] && (field===runtimeVisibility || !!item.interaction)))
  const imageSizeControls=common && layouts.every(item=>item.imageAxes && (item.id===mainCursor || item.effective["layout.sizing"]===SizingMode.Fixed))
  const lockAspect=imageSizeControls && matches("Layout","Lock Aspect Ratio")
  function commonValue(field:string){
    const first=layouts[0].effective[field]
    return layouts.every(item=>item.effective[field]===first)?first:null
  }
  function selectionOrigin(field:string){
    return [...new Set(layouts.map(item=>Object.hasOwn(item.inherited,field)?"Shared Design":
      item.localFields.includes(field) || item.pinned.includes(field)?"Instance Override":item.created?"Creation":"Original"))].join(" · ")
  }
  const colourOwners=layouts.flatMap(item=>item.captionColours?[item.captionColours]:[])
  const buttonStates=common && layouts.every(item=>item.hit)
  const sample=buttonStates?appearanceState:"normal"
  const colourField=sample==="normal"?textColour:stateTextColour(sample)
  const colourLabel=sample==="normal"?"Text Colour":appearanceSamples.find(item=>item.id===sample)!.label+" Text Colour"
  const colours=common && colourOwners.length===count && matches("Appearance","State","Text Colour",colourLabel)?
    colourOwners.map(item=>resolveSampleField(item.original[textColour]!,textColour,item.values,sample,item.original)):[]
  const opacityField=sample==="normal"?surfaceOpacity:stateField(sample,surfaceOpacity)
  const opacityLabel=sample==="normal"?"Opacity":appearanceSamples.find(item=>item.id===sample)!.label+" Opacity"
  const opacities=common && layouts.every(item=>!!item.specs[surfaceOpacity]) && matches("Appearance","Opacity",opacityLabel)?
    layouts.map(item=>resolveSampleField(item.original[surfaceOpacity],surfaceOpacity,item.effective,sample,item.original)):[]
  const metrics=common?selectionCaptionMetrics.filter(({field,label})=>matches("Typography",label) && layouts.every(item=>
    !!item.geometry && !!item.specs[field] && (field===textSize || field==="text.scaleX" ||
      field==="text.scaleY" && item.heading || item.authoredTypography))):[]
  function metric({field,label,step}:typeof selectionCaptionMetrics[number]){
    const value=commonValue(field)
    const presentation=field==="text.scaleX" || field==="text.scaleY"?{scale:1,description:"Font scale"}:
      field===slant?{scale:1,description:"Slant"}:field===lineHeight?{...designPixels,description:"Use zero to follow the default line height."}:designPixels
    return <PropertyNumberField key={field} field={field} label={label} value={value} mixed={value===null} disabled={disabled}
      origin={selectionOrigin(field)} presentation={presentation} step={step}
      spec={{min:Math.max(...layouts.map(item=>item.specs[field].min)),max:Math.min(...layouts.map(item=>item.specs[field].max))}}
      partial={drafts[field]} remember={value=>remember(field,value)} preview={value=>preview(field,value)}
      validate={value=>{
        if(field===textSize || field==="text.scaleY" || field===lineHeight || field===lineSpace){
          for(const item of layouts){
            const next={...item.effective,[field]:value},size=next[textSize]
            const smallest=item.hit?Math.min(size,...appearanceSamples.map(({id})=>
              resolveSampleField(size,textSize,next,id,item.original))):size
            const error=lineSpacingError(smallest,next["text.scaleY"],next[lineSpace],next[lineHeight])
            if(error)return error
          }
        }
        return validate(field,value)
      }} commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,label)}/>
  }
  const surfaces=layouts.flatMap(item=>item.surface?[item.surface]:[])
  const surfaceFields=common && surfaces.length===count?Object.keys(sharedImageProperties).filter(isImageSurfaceField)
    .filter(field=>matches(sharedImageProperties[field],field===surfaceCorner || field===surfaceRadius?"Geometry":
      field==="surface.fill" || field==="surface.color" || field===frameTexture?"Fill":"Stroke")):[]
  const sampled=common && layouts.every(item=>item.sampling)
  const uvCorners=sampled?frameCorners.filter(({label})=>matches("Texture Mapping",label,label+" U",label+" V")):[]
  const cropGroups=common && layouts.every(item=>item.crop)?imageCropGroups.filter(({label,axes})=>
    matches("Image Layout",label,...axes.map(axis=>cropFieldLabels[axis]))):[]
  function selectedCrop(axis:keyof ImageCrop,preview=false){
    const values=layouts.map(item=>item.crop![preview?"preview":"values"][axis])
    return values.every(value=>value===values[0])?values[0]:null
  }
  function selectedUv(field:string,preview=false){
    const values=layouts.map(item=>(preview?item.previewUvs:item.uvs)?.[field])
    return values.every(value=>value===values[0])?values[0]??null:null
  }
  const tileError=layouts.find(item=>item.sampling?.tileError)?.sampling?.tileError
  const sampleChoices=sampled?[
    {field:imageFit,label:"Image Fit",category:"Image Layout",options:repeatableImageFitOptions.map(option=>
      option.value===ImageFit.Tile && tileError?{...option,disabled:true,reason:tileError}:option),disabled:false},
    ...imageAlignmentFields.map(item=>({...item,category:"Image Layout",options:item.options.map((label,value)=>({label,value})),
      disabled:layouts.some(owner=>owner.effective[imageFit]===ImageFit.Stretch)})),
    {field:textureFilter,label:"Texture Filter",category:"Appearance",options:[
      {value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}],disabled:false},
    {field:textureAddress,label:"Texture Addressing",category:"Appearance",disabled:false,
      options:repeatableAddressOptions.filter(option=>option.value!==TextureAddress.SourceBorder || layouts.some(item=>item.effective[textureAddress]===TextureAddress.SourceBorder))
        .map(option=>{
          const key=option.value===TextureAddress.Wrap?"wrapError":"clampError"
          const reason=layouts.find(item=>item.sampling?.[key])?.sampling?.[key]
          return reason && option.value!==TextureAddress.SourceBorder?{...option,disabled:true,reason}:option
        })},
  ].filter(item=>matches(item.category,item.label,...item.options.map(option=>option.label))):[]
  const padding=common && layouts.every(item=>Object.hasOwn(item.original,paddingFields.left)) &&
    matches("Layout","Padding",...insetOrder.map(edge=>"Padding "+insetNames[edge]))
  const hit=common && layouts.every(item=>item.hit) && matches("Layout","Hit Area","Source","Element Bounds","Insets",
    ...insetOrder.map(edge=>"Hit Inset "+insetNames[edge]))
  const hitMode=common?layouts[0].hit?.mode:undefined
  const mixedHit=layouts.some(item=>item.hit?.mode!==hitMode)
  const limits=imageSizeControls && layouts.every(item=>item.specs["layout.minWidth"])
    ?sizeLimitGroups.filter(group=>matches("Layout","Size Limits",group.label,...group.fields.map(item=>item.label))):[]
  function limitGroup({kind,label,fields}:typeof sizeLimitGroups[number]){
    const cells=fields.map(item=>{
      const values=layouts.map(owner=>owner.inherited[item.field]??sizeLimitValue(item.field,owner.overrides,owner.original,owner.explicitSizeLimits))
      return {...item,value:values[0],mixed:values.some(value=>value!==values[0])}
    })
    const summary=cells.every(cell=>!cell.mixed && cell.value===null)?"Unset":cells.map(({axis,mixed,value})=>
      `${axis==="width"?"W":"H"} ${mixed?"Mixed":value===null?"Unset":formatStudioNumber(value)+" px"}`).join(" · ")
    return <CompoundProperty key={kind} label={label} summary={summary} search={query.trim()} open={openLimits[kind]}
      setOpen={open=>setOpenLimits(before=>({...before,[kind]:open}))}>
      <div className="property-axes">{cells.map(({field,label,value,mixed})=><PropertyNumberField key={field} field={field}
        label={label} caption={label} value={mixed?null:value} mixed={mixed} disabled={disabled} origin={selectionOrigin(field)} spec={imageSizeLimits[field]}
        presentation={designPixels} partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
        validate={value=>{
          for(const owner of layouts){
            const error=sizeLimitError(owner.effective,field,value)
            if(error)return error
          }
          return null
        }}
        commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,label)}/>)}</div>
    </CompoundProperty>
  }
  function edges(label:"Padding"|"Hit Insets",fields:typeof paddingFields|typeof hitInsetFields,open:boolean,setOpen:(value:boolean)=>void){
    const names=insetOrder.map(edge=>label==="Padding"?"Padding "+insetNames[edge]:"Hit Inset "+insetNames[edge])
    const cells=insetOrder.map((edge,index)=>{
      const field=fields[edge],first=layouts[0].effective[field]
      return {edge,field,name:names[index],first,mixed:layouts.some(item=>item.effective[field]!==first)}
    })
    const first=layouts[0].previewValues
    const edges:BoxEdges={left:first[fields.left],top:first[fields.top],right:first[fields.right],bottom:first[fields.bottom]}
    const mixedEdges=insetOrder.filter(edge=>layouts.some(item=>item.previewValues[fields[edge]]!==edges[edge]))
    const summary=mixedEdges.length?insetOrder.map(edge=>insetNames[edge][0]+" "+
      (mixedEdges.includes(edge)?"Mixed":formatStudioNumber(edges[edge]))).join(" · ")+" px":insetSummary(edges)
    const size=layouts[0].previewSize
    const mixedBox=layouts.some(item=>item.previewSize?.width!==size?.width || item.previewSize?.height!==size?.height)
    const focused=insetOrder.find(edge=>fields[edge]===focusedEdge)??null
    const diagram=layouts.some(item=>!item.previewSize)?<span role="status">Size unavailable</span>:
      mixedEdges.length || mixedBox?<span role="status" aria-label={label+" preview"}>Mixed</span>:
      label==="Padding"?<PaddingPreview size={size} edges={edges} focused={focused}/>:
      <HitRegionPreview size={size} settings={{mode:HitArea.Insets,insets:edges}} focused={focused}/>
    return <CompoundProperty label={label} summary={summary} search={matches(label,...names)?query.trim():""} open={open} setOpen={setOpen} preview={diagram}>
      {cells.map(({edge,field,name,first,mixed})=><div key={field} className="min-w-0" onFocus={()=>setFocusedEdge(field)} onBlur={()=>setFocusedEdge(null)}>
        <PropertyNumberField field={field} label={name} caption={insetNames[edge]} value={mixed?null:first}
        mixed={mixed} disabled={disabled} spec={layouts[0].specs[field]} presentation={designPixels} partial={drafts[field]}
        remember={text=>remember(field,text)} validate={value=>validate(field,value)} preview={value=>preview(field,value)}
        commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,name)}/></div>)}
    </CompoundProperty>
  }
  return <section className="properties-panel" aria-label="Selected properties">
    <div className="property-header"><InputGroup><InputGroupInput aria-label="Search Properties" placeholder="Search Properties"
      value={query} onChange={event=>setQuery(event.target.value)}/><InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon></InputGroup>
      <div className="property-owner"><h2>{count} Elements Selected</h2></div></div>
    <ScrollArea className="min-h-0 flex-1"><div className="property-fields">
      {locked && common && position && <p role="status">Unlock the selected elements and their protected hierarchy to edit position.</p>}
      {position || sizing || padding || hit || overflow || lockAspect || permissions.length>0 || anchors.length>0 || limits.length>0 || transforms.length>0 || sampleChoices.length>0 || surfaceFields.length>0 || metrics.length>0 || colours.length>0 || opacities.length>0 || uvCorners.length>0 || cropGroups.length>0 || showEye || showLock?<FieldGroup>
        {anchors.map(field=>{
          const label=field===layoutAnchorX?"Horizontal Anchor":"Vertical Anchor"
          return <AnchorStrip key={field} field={field} label={label} value={commonValue(field)} disabled={disabled} origin={selectionOrigin(field)}
            commit={value=>void change(field,value)} reset={reset(field,label)}/>
        })}
        {position && <><PropertyChoice field="layout.placement" label="Placement" mixed={mixedMode}
        value={mixedMode?null:mode} disabled={disabled} commit={value=>void change("layout.placement",value)}
        options={choices.map(value=>{const reason=validate("layout.placement",value)??undefined
          return {value,label:placementLabels[value],disabled:!!reason,reason}})} reset={reset("layout.placement","Placement")}/>
        <FieldSet><FieldLegend variant="label">Location</FieldLegend><div className="property-axes">{axis("x")}{axis("y")}</div></FieldSet></>}
        {sizing && <>
          <PropertyChoice field="layout.sizing" label="Sizing" disabled={disabled} mixed={layouts.some(item=>item.effective["layout.sizing"]!==layouts[0].effective["layout.sizing"])}
            value={layouts.every(item=>item.effective["layout.sizing"]===layouts[0].effective["layout.sizing"])?layouts[0].effective["layout.sizing"]:null}
            options={[{value:SizingMode.Content,label:"Content"},{value:SizingMode.Fixed,label:"Fixed"}].map(option=>{
              const reason=sizingProblem(option.value)??undefined
              return {...option,disabled:!!reason,reason}
            })}
            commit={value=>void change("layout.sizing",value)} reset={reset("layout.sizing","Sizing")}/>
          <FieldSet><FieldLegend variant="label">Size</FieldLegend><div className="property-axes">{axis("width")}{axis("height")}</div></FieldSet>
        </>}
        {lockAspect && <NumericSwitch field={aspectLock} label="Lock Aspect Ratio" disabled={disabled}
          value={commonValue(aspectLock)===null?null:commonValue(aspectLock)===1}
          problem={commonValue(aspectLock)!==1 && layouts.some(item=>item.imageAxes?.some(axis=>item.effective[axis]<=0))
            ?"Locked proportions require positive dimensions.":undefined}
          commit={value=>void change(aspectLock,value)} reset={layouts.some(item=>item.effective[aspectLock]===1) &&
            <PropertyReset label={`Reset Lock Aspect Ratio to ${baseline}`} disabled={disabled} reset={()=>void change(aspectLock)}/>}/>}
        {hit && <PropertyChoice field="input.hitBounds" label="Hit Area" mixed={mixedHit} value={mixedHit?null:hitMode??null}
          disabled={disabled} options={[{value:HitArea.Source,label:"Source"},{value:HitArea.ElementBounds,label:"Element Bounds"},
            {value:HitArea.Insets,label:"Insets"}].filter(option=>option.value!==HitArea.Source || layouts.every(item=>item.sourceHit))
            .map(option=>{const reason=validate("input.hitBounds",option.value)??undefined;return {...option,disabled:!!reason,reason}})}
          commit={value=>void change("input.hitBounds",value)} reset={reset("input.hitBounds","Hit Area")}/>}
        {hit && !mixedHit && hitMode===HitArea.Insets && edges("Hit Insets",hitInsetFields,insetsOpen,setInsetsOpen)}
        {padding && edges("Padding",paddingFields,paddingOpen,setPaddingOpen)}
        {overflow && <PropertyChoice field={imageOverflow} label="Overflow" value={commonValue(imageOverflow)} mixed={commonValue(imageOverflow)===null}
          options={[{value:ImageOverflow.Visible,label:"Visible"},{value:ImageOverflow.Clip,label:"Clip"}]}
          disabled={disabled} commit={value=>void change(imageOverflow,value)} reset={reset(imageOverflow,"Overflow")}/>}
        {metrics.map(metric)}
        {buttonStates && (colours.length>0 || opacities.length>0) && <PropertyChoice field="inspection.selectionAppearanceState" label="State" value={appearanceState}
          options={appearanceSamples.map(({id,label})=>({value:id,label}))} commit={setAppearanceState} disabled={disabled} reset={null}/>}
        {opacities.length>0 && <PropertyNumberField field={opacityField} label={opacityLabel}
          value={opacities.every(value=>value===opacities[0])?opacities[0]:null} mixed={opacities.some(value=>value!==opacities[0])}
          origin={selectionOrigin(opacityField)} spec={buttonNumbers[surfaceOpacity]} presentation={percentPresentation}
          disabled={disabled} partial={drafts[opacityField]} remember={value=>remember(opacityField,value)}
          preview={value=>preview(opacityField,value)} commit={value=>void change(opacityField,value)} resetControl={reset(opacityField,opacityLabel)}/>}
        {colours.length>0 && <PropertyColour key={colourField} field={colourField} label={colourLabel} value={colours[0]}
            mixed={colours.some(value=>colourHex(value)!==colourHex(colours[0]))} origin={selectionOrigin(colourField)}
            disabled={disabled} drafts={drafts} setDraft={remember} reset={reset(colourField,colourLabel)}
            preview={value=>previewSurface(colourField,value??undefined)} commit={value=>void change(colourField,value)}/>}
        {surfaceFields.map(field=><SurfaceProperty key={field} field={field} items={surfaces} installation={installation}
          origin={selectionOrigin(field)} disabled={disabled} reset={reset(field,sharedImageProperties[field])}
          drafts={drafts} remember={remember} preview={value=>previewSurface(field,value)}
          commit={value=>void change(field,value)}/>)}
        {limits.map(limitGroup)}
        {cropGroups.map(group=><CropPair key={group.label} group={group} search={query.trim()}
          summary={axis=>{const value=selectedCrop(axis,true);return value===null?"Mixed":formatStudioNumber(value)}}
          render={axis=>{
            const field=imageCropFields[axis],label=cropFieldLabels[axis],value=selectedCrop(axis)
            const max=Math.min(...layouts.map(item=>imageCropLimit(axis,item.crop!.values,item.crop!.source)))
            return <PropertyNumberField key={field} field={field} label={label} caption={label}
              value={value} mixed={value===null} disabled={disabled} spec={{...layouts[0].specs[field],max}} presentation={cropPresentation}
              origin={selectionOrigin(field)} partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
              commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,label)}/>
          }}/>)}
        {uvCorners.map(corner=><TextureCoordinatePair key={corner.id} corner={corner} search={query.trim()}
          summary={field=>{const value=selectedUv(field,true);return value===null?"Mixed":formatStudioNumber(value)}}
          render={(field,axis)=><PropertyNumberField key={field} field={field} label={sharedImageProperties[field]} marker={axis}
            value={selectedUv(field)} mixed={selectedUv(field)===null} disabled={disabled} presentation={uvPresentation} step={0.01}
            spec={layouts.every(item=>item.effective[textureAddress]===TextureAddress.Wrap)?spriteUvNumbers[field]:{min:0,max:1}}
            origin={selectionOrigin(field)} partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
            commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,sharedImageProperties[field])}/>}/>)}
        {sampleChoices.map(item=><PropertyChoice key={item.field} field={item.field} label={item.label}
          value={commonValue(item.field)} mixed={commonValue(item.field)===null} options={item.options} origin={selectionOrigin(item.field)}
          disabled={disabled||item.disabled} commit={value=>void change(item.field,value)} reset={reset(item.field,item.label)}/>)}
        {transforms.map(([field,label])=>{
          const first=layouts[0].effective[field],mixed=layouts.some(item=>item.effective[field]!==first)
          const origin=selectionOrigin(field)
          const control=reset(field,label)
          if(field===imageRotation)return <PropertyNumberField key={field} field={field} label={label} mixed={mixed} value={mixed?null:first}
            spec={layouts[0].specs[field]} presentation={degrees} disabled={disabled} origin={origin} resetControl={control}
            partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
            commit={async value=>{if(!await change(field,value))remember(field,String(value))}}/>
          return <NumericSwitch key={field} field={field} label={label} value={mixed?null:first===1} disabled={disabled} origin={origin}
            commit={value=>void change(field,value)} reset={control}/>
        })}
        {permissions.map(([field,label])=>{
          const unbound=field!==runtimeVisibility && layouts.some(item=>!item.interaction?.bound)
          const enabled=layouts.map(item=>field===runtimeVisibility?item.effective[field]!==0:
            !!item.interaction?.bound && (field===focusable?item.interaction.focusable:item.interaction.enabled))
          const mixed=enabled.some(value=>value!==enabled[0])
          return <NumericSwitch key={field} label={label} field={field} value={mixed?null:enabled[0]} disabled={disabled}
            problem={unbound?"Assign an Action to each selected button before editing interaction.":undefined}
            commit={value=>void change(field,value)} reset={reset(field,label,!unbound)}/>
        })}
        {showEye && flag(editorVisibility)}
        {showLock && flag("editor.lock")}
        </FieldGroup>:<p role="status">No matching properties</p>}
    </div></ScrollArea>
  </section>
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

type SharedUvField=Extract<SharedImageField,`uv.${string}`>
function CropPair({group,summary,render,search=""}:{group:typeof imageCropGroups[number];search?:string;
  summary:(axis:keyof ImageCrop)=>string;render:(axis:keyof ImageCrop)=>ReactNode}){
  const [open,setOpen]=useState(false)
  return <CompoundProperty label={group.label} summary={group.axes.map(axis=>cropAxes[axis]+" "+summary(axis)).join(" · ")+" texels"}
    search={search} open={open} setOpen={setOpen}>{group.axes.map(render)}</CompoundProperty>
}
function TextureCoordinatePair({corner,summary,render,search=""}:{corner:typeof frameCorners[number];search?:string;
  summary:(field:SharedUvField)=>string;render:(field:SharedUvField,axis:"U"|"V")=>ReactNode}){
  const [open,setOpen]=useState(false)
  const cells=frameUvAxes.map(axis=>({axis,field:`uv.${corner.id}${axis}` as SharedUvField}))
  return <CompoundProperty label={corner.label} summary={cells.map(({axis,field})=>axis+" "+summary(field)).join(" · ")}
    search={search} open={open} setOpen={setOpen}><div className="property-axes property-frame-axes">
    {cells.map(({axis,field})=>render(field,axis))}</div></CompoundProperty>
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

export function ElementProperties({installation,owner,hierarchy,hierarchyRows,hierarchyEditor,revision,previewOrder,values,geometry,originalGeometry,sizing,minimumSize,hit,hitPreview,hitSize,captionFields,game,hudSample,shared,interaction,validateRowLayout,
  padding,paddingPreview,paddingSize,contentSize,contentAtFontSize,contentAtFields,cropPreview,imageUvPreview,originalFields,appearance,edit,readOnly:modeReadOnly,drafts,setDraft,previewField,
  imageValues,imageOriginals,imagePreview,previewImage,alias,locked,inheritedLock,fonts,fontFace,originalFace,fontAvailability,stateFaces,stateFaceOriginals,previewState,glyphCoverage,frame,backdropAlpha,headingExtent,highlightReadout,cursorReadout,cursorConditionValue}: {hierarchyRows:Map<string,BrowserRow>;hierarchyEditor?:HierarchyEditor;hierarchy?:import("../../core/menu-document").MenuHierarchy;revision:number;previewOrder:(index:number|null)=>void;installation:string;owner:BrowserRow;alias?:string;
  locked:boolean;inheritedLock:boolean;
  shared?:{controls:ReactNode;linked:boolean;inherited:SharedValues;local:string[];kind:SharedDesign["kind"]};
  interaction?:InteractionInspector;
  validateRowLayout?:(field:string,value:number)=>string|null;
  geometry?:MenuGeometry;originalGeometry?:MenuGeometry;sizing?:InspectorSizing;originalFields?:Record<string,number>;
  minimumSize:number;
  hit?:RowHitSettings;hitPreview?:RowHitSettings;hitSize?:LayoutSize;
  padding?:BoxEdges;paddingPreview?:BoxEdges;paddingSize?:LayoutSize;contentSize?:LayoutSize;
  contentAtFontSize?:(size:number,sample:AppearanceSample)=>LayoutSize|undefined;
  contentAtFields?:(fields:Record<string,number>)=>LayoutSize|undefined;
  cropPreview?:ImageCrop;
  imageUvPreview?:FrameNumbers;
  imageValues?:ImageResourceValues;imageOriginals?:ImageResourceValues;imagePreview?:ImageSelection;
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
  const authoredImage=owner.instance?.preset==="image"
  const resourceOwner=imageOwner(id,imageOriginals)
  const selectedImage=resolveImage(id===mainCursorShadow?mainCursorSprite:id,imageValues,imageOriginals)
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
  const [firstOriginOpen,setFirstOriginOpen]=useState(false)
  const [cropOriginOpen,setCropOriginOpen]=useState(false)
  const [cropSizeOpen,setCropSizeOpen]=useState(false)
  const [openCorners,setOpenCorners]=useState<string[]>([])
  const [openCursorPairs,setOpenCursorPairs]=useState<string[]>([])
  const [openSizeLimits,setOpenSizeLimits]=useState({min:false,max:false})
  const search=useRef<HTMLInputElement>(null)
  const normalized=query.trim().toLowerCase()
  const headingInstance=owner.instance?.source===mainHeading
  const headingOwner=id===mainHeading || headingInstance
  const original=headingInstance?elementNumbers(mainHeading):elementNumbers(id,owner.instance?.preset)
  const button=!!appearance?.hasStates
  const artworkEligible=hasButtonArtwork(owner.instance?.preset)
  const buttonNumber=(field:ButtonNumberField,sample:AppearanceSample="normal",fallback=buttonNumbers[field].original)=>
    resolveSampleField(fallback,field,values,sample,originalFields)
  const treatment=buttonNumber("button.treatment")
  const buttonTransition=buttonNumber("state.transition")
  const buttonSurface=button && treatment!==ButtonTreatment.Transparent
  const buttonFill=(sample:AppearanceSample)=>buttonNumber("surface.fill",sample,treatment===ButtonTreatment.Filled?1:0)
  const buttonBorder=buttonNumber("surface.border","normal",treatment===ButtonTreatment.Flat?1:0)===1
  const buttonResource=(field:"button.art"|"surface.backImage",sample:AppearanceSample)=>
    resolveSampleField<ResourceValue>(null,field,imageValues,sample,imageOriginals)
  const hasButtonImage=appearanceSamples.some(({id})=>!!buttonResource("button.art",id))
  const screenLayout=id===mainMenu && owner.kind==="screen" && originalFields
  const scale=original?.["text.scaleX"]
  const scaleValue=values["text.scaleX"]??originalFields?.["text.scaleX"]??scale?.original
  const verticalScale=original?.["text.scaleY"]
  const matches=(...labels:string[])=>labels.some(label=>label.toLowerCase().includes(normalized))
  const highlight=id===mainHighlight
  const highlightShadow=id===mainHighlightShadow
  const cursorOwner=id===mainCursor, cursorSprite=id===mainCursorSprite, cursorShadow=id===mainCursorShadow
  const paintCategory=cursorSprite?"Sprite":cursorShadow?"Effects":"Appearance"
  const polygon=!!frame || highlight
  const rectangleSurface=!button && !!original?.[surfaceCorner]
  const styledSurface=polygon || rectangleSurface
  const frameValues=styledSurface?{...originalFields,...values}:undefined
  const frameFill=frameValues?.["surface.fill"]
  const frameImage=({...imageOriginals,...imageValues})[frameTexture] as ImageId|null|undefined
  const frameWrap=frameValues?.[textureAddress]===TextureAddress.Wrap
  const frameOutOfClamp=frameUvFields.some(field=>frameValues?.[field]!==undefined &&
    (frameValues[field]<0 || frameValues[field]>1))
  const frameFillColour=rectangleSurface?appearance?.originals["surface.color"]:
    appearance?.values["surface.color"]??(frameFill===2?[255,255,255,255] as const:frame?.tint)
  const capturedPoints=frame && framePoints(originalFields!)
  const evaluatedFrame={...frameValues,...frame?.preview}
  const framePointsInPreview=frame && framePoints(evaluatedFrame).map(([x,y],index):FramePoint=>{
    const geometry=frame.geometry
    if(!geometry)return [x,y]
    const [originalX,originalY]=capturedPoints![index]
    const slot=frameCorners[index].slot*2
    return [geometry[slot]+x-originalX,geometry[slot+1]+y-originalY]
  })
  const paintedFrame=framePointsInPreview && transformImageQuad(framePointsInPreview,{width:1,height:1},imageTransformFor(evaluatedFrame))
  const frameBounds=paintedFrame && [0,1].map(axis=>{
    const coordinates=paintedFrame.map(point=>point[axis])
    return Math.max(...coordinates)-Math.min(...coordinates)
  })
  const borderVisible=frameValues?.["surface.border"]===1
  const radius=frameValues?.[surfaceRadius]??0
  const rounded=frameValues?.[surfaceCorner]===1
  const shortSide=id===mainBackground?448:cursorSprite?Math.min(cursorReadout?.size.width??0,cursorReadout?.size.height??0):
    Math.min(sizing?.width??0,sizing?.height??0)
  const radiusError="Corner Radius must fit within half the shorter side."
  const visibleCorners=frame?frameCorners.filter(({label})=>matches("Geometry",label,`${label} X`,`${label} Y`)):[]
  const visibleUvCorners=rectangleSurface && selectedImage || polygon && frameFill===2?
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
  const fontRole:FontRole|undefined=owner.hudCaption?"Bank":headingOwner?"Heading":owner.instance?undefined:"Standard"
  const defaultRole=fontRole??"Heading"
  const roleFace=fonts?.faces.find(face=>originalFace?face.id===originalFace:matchesRoleFace(defaultRole,face))
  const defaultFace=roleFace?`${roleFace.family} ${roleFace.style}`:originalFace?"Unavailable font":
    `${defaultFontLabels[defaultRole]} unavailable`
  const showFontScale=scale && scaleValue!==undefined && matches("Typography","Horizontal Font Scale")
  const headingOffsets=headingOwner?[[headingShadowX,"Heading Shadow X"],[headingShadowY,"Heading Shadow Y"]] as const:[]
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
  const showTint=!button && originalTint && matches("Appearance","Image Tint")
  const visibleBackdropColours=backdropColourFields.filter(field=>
    appearance?.originals[field] && matches("Appearance",backdropColours[field].label))
  const opacity=original?.[surfaceOpacity]
  const opacityValue=values[surfaceOpacity]??originalFields?.[surfaceOpacity]??opacity?.original
  const showOpacity=!button && opacityValue!==undefined && matches(paintCategory,"Opacity")
  const fitValue=original?.[imageFit] && (values[imageFit]??originalFields?.[imageFit])
  const repeatable=selectedImage && imageRepeatable(selectedImage)
  const backingRestricted=rectangleSurface && frameFill===2 && frameImage && !frontendImages[frameImage].repeatable
  const fittingOptions=repeatable?repeatableImageFitOptions.map(option=>option.value===ImageFit.Tile && backingRestricted?
    {...option,disabled:true,reason:"Tile requires a repeatable Background Image."}:option):imageFitOptions
  const sourcePaint=!!selectedImage || frameFill===2
  const showImageFit=sourcePaint && fitValue!==undefined && matches("Image Layout","Image Fit",...fittingOptions.map(option=>option.label))
  const imageAlignment=imageAlignmentFields.filter(({label,options})=>matches("Image Layout",label,...options))
  const showImageAlignment=sourcePaint && fitValue!==undefined && imageAlignment.length>0
  const crop=imageCrop(id,selectedImage?.image,values,originalFields,imageOriginals)
  const cropGroups=crop?imageCropGroups.filter(({label,axes})=>matches("Image Layout",label,...axes.map(axis=>cropFieldLabels[axis]))):[]
  const filterValue=original?.[textureFilter] && (values[textureFilter]??originalFields?.[textureFilter])
  const showTextureFilter=sourcePaint && !polygon && filterValue!==undefined && matches(paintCategory,"Texture Filter","Nearest","Linear")
  const address=originalFields?.[textureAddress]
  const addressValue=address===undefined?undefined:values[textureAddress]??address
  const spriteOutOfClamp=rectangleSurface && editedOutsideClamp(values,originalFields??{})
  const addressingOptions=(repeatable?repeatableAddressOptions:addressOptions).filter(option=>
    !authoredImage || option.value!==TextureAddress.SourceBorder).map(option=>{
    if(option.value===TextureAddress.Wrap && backingRestricted)
      return {...option,disabled:true,reason:"Wrap requires a repeatable Background Image."}
    if(option.value===TextureAddress.Clamp && spriteOutOfClamp)
      return {...option,disabled:true,reason:clampUvError}
    return option
  })
  const tileBias=fitValue===ImageFit.Tile && !authoredImage?spriteUvBias:0
  const spriteUvs=rectangleSurface?spriteUvValues(originalFields??{},values,tileBias):undefined
  const previewSpriteUvs=imageUvPreview && spriteUvs?
    spriteUvValues(originalFields??{},imageUvPreview,tileBias):spriteUvs
  const showAddress=sourcePaint && !polygon && addressValue!==undefined && matches(paintCategory,"Texture Addressing",...addressingOptions.map(option=>option.label))
  const showRotation=!!original?.[imageRotation] && matches("Position","Rotation")
  const showAnchorX=!!original?.[layoutAnchorX] && matches("Position","Horizontal Anchor","Left","Center","Right")
  const showAnchorY=!!original?.[layoutAnchorY] && matches("Position","Vertical Anchor","Top","Middle","Bottom")
  const showFlipX=!!original?.[imageFlipX] && matches("Position","Flip Horizontally","Flip X")
  const showFlipY=!!original?.[imageFlipY] && matches("Position","Flip Vertically","Flip Y")
  const showOverflow=!!original?.[imageOverflow] && matches("Layout","Overflow","Clip Content","Visible")
  const sizeLimits=(cursorOwner || sizing?.mode===SizingMode.Fixed) && original?.["layout.minWidth"]
    ?sizeLimitGroups.filter(group=>matches("Layout","Size Limits",group.label,...group.fields.map(item=>item.label))):[]
  const ownedSize=id===mainBackground?{width:640,height:448}:
    cursorSprite || cursorShadow?cursorReadout?.size:undefined
  const showOwnedSize=ownedSize && matches("Layout","Size","Width","Height")
  const showAspectLock=!!original?.[aspectLock] && matches(cursorOwner?"Sprite":"Layout","Lock Aspect Ratio")
  const showBlend=(!!resourceOwner || !!frame) && matches(paintCategory,"Blend","Blend Mode","Normal")
  const showCorner=rectangleSurface && matches(paintCategory,"Corner Shape","Square","Rounded")
  const showRadius=rectangleSurface && rounded && matches(paintCategory,"Corner Radius")
  const captionValues=captionFields && {...captionFields.original,...captionFields.values}
  const captionMode=captionValues?.["text.mode"]??"gxt"
  const captionOwner=supportsCaptionTypography(id,owner.instance?.preset)
  const authoredText=captionOwner && !!captionFields &&
    usesAuthoredCaptionTypography(captionFields.original,captionFields.values,!!owner.instance,headingOwner?owner.screen?.titleKey:undefined)
  const showVerticalScale=verticalScale && (headingOwner || authoredText) && matches("Typography","Vertical Font Scale")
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
  const showProportionalSpacing=authoredText && matches("Typography","Proportional Spacing")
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
  const showLocation=geometry && matches("Position","Placement","Location","X","Y",...geometry.choices.map(mode=>placementLabels[mode]))
  if(showLocation || showAnchorX || showAnchorY || showRotation || showFlipX || showFlipY) groups.push("Position")
  const insetSearch=!!normalized && matches("Hit Insets",...insetOrder.map(edge=>"Hit Inset "+insetNames[edge]))
  const paddingSearch=!!normalized && matches("Padding",...insetOrder.map(edge=>"Padding "+insetNames[edge]))
  const matchHit=hit && (matches("Layout","Hit Area","Source","Element Bounds","Insets") || hit.mode===HitArea.Insets && insetSearch)
  const showFirstOrigin=screenLayout && matches("Layout","First Row Origin","First Row X","First Row Y")
  const showRowSpacing=screenLayout && matches("Layout","Row Spacing")
  const showTextMargin=screenLayout && matches("Layout","Text Margin")
  const showClearBorders=screenLayout && matches("Layout","Keep Background Borders Clear")
  if(showFirstOrigin || showRowSpacing || showTextMargin || showClearBorders ||
    showOverflow || sizeLimits.length || showOwnedSize || !cursorOwner && showAspectLock || original && sizing &&
    (matches("Layout","Sizing","Size","Dimensions","W","H","Width","Height","Content","Fixed") || matchHit || padding && paddingSearch)) groups.push("Layout")
  const showHudKey=owner.hudCaption && matches("Content","Design Sample Key",captionKey??"")
  if(captionFields ? showMode||showContent||showFallback||showCaption : captionKey && (showCaption||showHudKey)) groups.push("Content")
  if(showFontFamily || showFontSize || showFontScale || showVerticalScale || showHudScale
    || showAlignment || showWrapping || showWrapBound || showProportionalSpacing || typographyNumbers.length || visibleVariants.length) groups.push("Typography")
  const showImage=!!resourceOwner?.field && matches(imageCategory,imageLabel,...Object.values(frontendImages).map(item=>item.label))
  const showMask=!!resourceOwner?.field && matches(imageCategory,"Mask","No Mask",...Object.values(frontendMasks).map(item=>item.label))
  const showSourceSize=!!resourceOwner && matches(imageCategory,"Source Size",sourceSize)
  if(cursorSize || cursorHotspot || cursorOwner && showAspectLock ||
    cursorSprite && (showCursorTint || showOpacity || showTextureFilter || showAddress || showBlend || showCorner || showRadius)) groups.push("Sprite")
  if(cursorShadow && (showCursorOffset || showCursorTint || showOpacity || showBlend)) groups.push("Effects")
  if(visibleHeadingOffsets.length || showHeadingShadow || captionBackground || captionBackgroundOnly ||
    captionEffectNumbers.length || captionEffectColours.length) groups.push("Effects")
  if((showImage || showMask || showSourceSize) && !groups.includes(imageCategory)) groups.push(imageCategory)
  if(showImageFit || showImageAlignment || cropGroups.length) groups.push("Image Layout")
  const showHighlightFade=highlight && matches("Appearance","Highlight Fade","Settled Menu","Follow Menu Fade")
  const showShadow=highlightShadow && matches("Appearance","Shadow","Shadow Visible","Shadow Offset","Shadow X Offset","Shadow Y Offset","Shadow Colour")
  if(paintCategory==="Appearance" && (button && matches("Appearance","Button Style","Button Image","Text and Image Layout",
    "Text and Image Spacing","Image Tint","Fill Style","Background Image","Background Colour","Border Visible","Border Width",
    "Border Style","Border Colour","Corner Shape","Corner Radius","Opacity",...buttonAppearance.options["button.treatment"]) ||
    showOpacity || showTextureFilter || showAddress || showTextColour || showTint || showBlend || showCorner || showRadius ||
    visibleBackdropColours.length || showHighlightFade || showShadow))
    groups.push("Appearance")
  if(originalTextColour && appearance?.hasStates && matches("Appearance States","State","Text Colour","Font Family","Font Size",
    "Transition","Duration","Easing","Pressed Scale","Button Image","Image Tint","Opacity","Fill Style","Background Colour","Border Colour",
    ...buttonAppearance.options["state.transition"],
    ...appearanceSamples.flatMap(sample=>[sample.label,`${sample.label} Font Family`,`${sample.label} Font Size`]))) groups.push("Appearance States")
  if(styledSurface && matches("Fill","Fill Style","Fill Colour","Selection Fill","Transparent","Solid","Image","Background Image"))groups.push("Fill")
  if(styledSurface && matches("Stroke","Border Visible","Border Style","Stroke Position","Border Width","Border Colour"))groups.push("Stroke")
  const showHighlightGeometry=highlight && matches("Geometry","Geometry Basis","Source","Authored Offsets","Highlight Insets",
    ...highlightInsets.map(field=>field.replace("sp.highlight.inset","Highlight Inset ")))
  if(visibleCorners.length || showHighlightGeometry || highlightCorners.length)groups.push("Geometry")
  if(visibleUvCorners.length || polygon && frameFill===2 && matches("Texture Addressing","Texture Filter","Wrap","Clamp","Linear","Nearest"))
    groups.push("Texture Mapping")
  if(visibleCornerColours.length)groups.push("Corner Colours")
  if(showBackdropStyle || backdropNumbers.length || showBackdropPhase || showHighlightPhase) groups.push("Animation")
  if(frameSource.length || cursorSource || headingSource.length)groups.push("Source")
  const parent=hierarchy?.parents[id]
  const siblings=parent && hierarchy?.children[parent]
  const order=siblings?siblings.indexOf(id):-1
  const siblingOrder=owner.parent && owner.screen?.id===hierarchy?.parent && order<0?
    hierarchy?.parts[owner.parent]?.indexOf(id)??-1:order
  const editableOrder=hierarchy?.movable.includes(id)??false
  const showOrder=siblingOrder>=0 && matches("Identity","Visual Order",String(siblingOrder))
  const parentOptions=hierarchy && editableOrder?Object.keys(hierarchy.children).filter(target=>target===parent ||
    eligibleHierarchyParent(hierarchy,[id],target,hierarchyEditor)).map(target=>{
      const trail=[...hierarchyAncestors(target,hierarchy.parents).reverse(),target]
      const labels=trail.map(owner=>hierarchyRows.get(owner)?.label??owner)
      const sameName=Object.keys(hierarchy.children).some(other=>other!==target &&
        hierarchy.parents[other]===hierarchy.parents[target] && hierarchyRows.get(other)?.label===hierarchyRows.get(target)?.label)
      return {value:target,label:labels.join(" / ")+(sameName?" · "+target.split("/").at(-1)!.slice(0,8):""),filename:target}
    }):[]
  const showParent=editableOrder && matches("Identity","Parent",owner.screen?.name??"")
  const visibleIdentity=identity.filter(field=>(!frame && !editableOrder || field.id!=="core.parent") && matches("Identity",field.label,field.value))
  const showEditorLock=owner.screen?.id==="MENUPAGE_START_MENU" && owner.kind!=="screen" && matches("Visibility","Editor Locked","Editor Locking")
  const showEditorVisibility=owner.screen?.id===mainMenu && owner.kind!=="screen" && matches("Visibility","Editor Visibility")
  const showRuntimeVisibility=!cursorOwner && !!original?.[runtimeVisibility] && matches("Visibility","Runtime Visible")
  const showRuntimeEnabled=!!interaction?.row && matches("Visibility","Runtime Enabled")
  const showCondition=!!interaction?.row && matches("Visibility","Condition","Source","Menu Settled")
  if(showEditorLock || showEditorVisibility || showRuntimeVisibility || showRuntimeEnabled || showCondition)groups.push("Visibility")
  const showFocus=!!interaction?.row && matches("Navigation","Focusable")
  const showFocusOrder=!!interaction?.row && matches("Navigation","Focus Order")
  const interactionFocusFields:FocusReference[]=interaction?.row?Object.values(focusDirections):[focusInitial]
  const focusFields=interaction?interactionFocusFields
    .filter(field=>matches("Navigation",focusLabels[field],...interaction.choices.map(choice=>choice.label))):[]
  if(showFocus || showFocusOrder || focusFields.length)groups.push("Navigation")
  const showName=owner.screen?.id==="MENUPAGE_START_MENU" && matches("Identity","Name",title)
  if(visibleIdentity.length || showName || showOrder || showParent) groups.push("Identity")
  if(visibleRecords.length && !owner.instance) groups.push("Original Settings")
  if(matches("Game","Language",...game.inventory.languages.map(language=>language.name))) groups.push("Game")
  function filter(value:string){setQuery(value);setCollapsedMatches([])}
  const set=(field:string)=>(value:number)=>{if(!readOnly)edit({command:"set",element:id,field,value})}
  const draftProps=(field:string)=>({partial:readOnly?undefined:drafts[field],remember:(text:string|undefined)=>setDraft(field,text),
    preview:(next:number|null)=>previewField(field,next),disabled:readOnly})
  function resetField(field:string,label:string,available=Object.hasOwn(values,field),clearDraft?:()=>void){
    const hasSharedScope=shared?.linked && (shared.kind==="image"?(isSharedImageField(field) || field===resourceOwner?.field):
      field===textSize || field==="text.scaleX" || shared.kind==="caption" && field==="text.scaleY" || field===textFace || field===textColour || field===surfaceOpacity || fieldState(field,textSize) || fieldState(field,textFace) ||
      shared.kind==="button-caption" && isSharedButtonField(field) && (!isButtonArtworkField(field) || artworkEligible))
    const local=hasSharedScope && shared.local.includes(field)
    const inherited=hasSharedScope && Object.hasOwn(shared.inherited,field)
    function reset(resetTarget:"baseline"|"shared"){
      clearDraft?.()
      setDraft(field,undefined)
      previewField(field,null)
      void edit({command:"reset",element:id,field,resetTarget})
    }
    if(hasSharedScope && (local || inherited)){
      return <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Reset ${label}`}
          disabled={readOnly} onMouseDown={event=>event.preventDefault()}/>}><RotateCcw/></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuGroup>
          <DropdownMenuItem onClick={()=>reset("baseline")}>Reset to {baseline}</DropdownMenuItem>
          <DropdownMenuItem disabled={!local} onClick={()=>reset("shared")}>Reset to Shared</DropdownMenuItem>
        </DropdownMenuGroup></DropdownMenuContent>
      </DropdownMenu>
    }
    return !hasSharedScope && available?<PropertyReset label={`Reset ${label} to ${baseline}`}
      disabled={readOnly} reset={()=>reset("baseline")}/>:null
  }
  function sharedOrigin(field:string){
    if(shared?.local.includes(field))return "Instance Override"
    if(shared && Object.hasOwn(shared.inherited,field))return "Shared Design"
  }
  const imageValueOrigin=(field:string)=>shared?.kind==="image" && shared.linked && isSharedImageField(field)?sharedOrigin(field):undefined
  function imagePicker(field:ImageResourceField,label:string,value:ResourceValue,items:ImageResourceOption[],guarded=false){
    return <ImageResourcePicker identity={installation} field={field} label={label}
      value={value} items={items} disabled={readOnly || guarded} preview={next=>previewImage(field,next)}
      commit={next=>edit({command:"set",element:id,field,value:next})}
      reset={resetField(field,label,Object.hasOwn(imageValues??{},field))}/>
  }
  function imageOptionError(image:ImageId){
    const candidate=imageCrop(id,image,values,originalFields,imageOriginals)
    const source=frontendImages[image]
    const mask=selectedImage?.mask??null
    return imageMaskError(image,mask) ||
      (candidate && imageCropError(candidate,source)) ||
      (sizing?.mode===SizingMode.Content && Math.min(source.width,source.height)<minimumSize?radiusError:null) ||
      imageSamplingError({image,mask})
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
      origin={sharedOrigin(field)??(ownValue?"Instance Override":inherited)} disabled={readOnly}
      drafts={drafts} setDraft={setDraft}
      preview={next=>previewField(field,next)} commit={value=>edit({command:"set",element:id,field,value})}
      reset={resetField(field,label,!!ownValue,()=>{
        for(const channel of colourChannels) setDraft(`${field}.draft.${channel}`,undefined)
      })}/>
  }
  function buttonStyleRows(sample:AppearanceSample) {
    const normal=sample==="normal"
    const category=normal?"Appearance":"Appearance States"
    const prefix=normal?"":appearanceSamples.find(state=>state.id===sample)!.label+" "
    const numberRow=(field:ButtonNumberField,label:string,value:number,presentation=designPixels,step?:number,
                     validate?:(value:number)=>string|null)=>{
      const key=normal?field:stateField(sample,field)
      return matches(category,label) && <PropertyNumberField field={key} label={prefix+label} value={value}
        spec={buttonNumbers[field]} presentation={presentation} step={step} validate={validate}
        commit={set(key)} resetControl={resetField(key,prefix+label)} origin={sharedOrigin(key)} {...draftProps(key)}/>
    }
    const choice=(field:ButtonNumberField,label:string,value:number,options:Choice<number>[])=>{
      const key=normal?field:stateField(sample,field)
      return matches(category,label,...options.map(option=>option.label)) && <PropertyChoice field={key} label={prefix+label}
        value={value} options={options} disabled={readOnly} commit={set(key)} reset={resetField(key,prefix+label)} origin={sharedOrigin(key)}/>
    }
    const colour=(field:ButtonColourField,label:string)=>{
      const key=normal?field:stateField(sample,field)
      const base=appearance?.originals[field]
      const effective=base && resolveSampleField(base,field,appearance.values,sample,appearance.originals)
      return effective && matches(category,label) && appearanceColour(key,prefix+label,effective,normal?baseline:"Inherited")
    }
    const artwork=buttonResource("button.art",sample)
    const background=buttonResource("surface.backImage",sample)
    const arrangement=buttonNumber("button.arrange")
    const fill=buttonFill(sample)
    const radiusLimit=Math.min(sizing?.width??0,sizing?.height??0)/2
    return <>
      {normal && choice("button.treatment","Button Style",treatment,buttonOptions("button.treatment"))}
      {(artworkEligible || normal) && matches(category,"Button Image") &&
        imagePicker(normal?"button.art":stateField(sample,"button.art"),prefix+"Button Image",artwork,buttonImageOptions(),!artworkEligible)}
      {normal && !artworkEligible && matches(category,"Button Image") && <FieldDescription>This Menu Text Button uses a text-only source role.</FieldDescription>}
      {normal && hasButtonImage && <>
        {choice("button.arrange","Text and Image Layout",arrangement,buttonOptions("button.arrange"))}
        {arrangement!==ButtonArrangement.Overlay && numberRow("button.gap","Text and Image Spacing",buttonNumber("button.gap"))}
      </>}
      {!!artwork && colour(imageTint,"Image Tint")}
      {numberRow("surface.opacity","Opacity",buttonNumber("surface.opacity",sample),percentPresentation)}
      {buttonSurface && <>
        {choice("surface.fill","Fill Style",fill,[{value:0,label:"Transparent"},{value:1,label:"Solid"},
          {value:2,label:"Image",disabled:!background,reason:!background?"Assign a Background Image first.":undefined}])}
        {fill!==0 && colour("surface.color","Background Colour")}
        {matches(category,"Background Image") && imagePicker(normal?frameTexture:stateField(sample,frameTexture),prefix+"Background Image",background,buttonImageOptions())}
        {normal && matches(category,"Border Visible") && visibilityToggle("surface.border","Border Visible",buttonBorder)}
        {buttonBorder && <>
          {normal && choice("surface.borderStyle","Border Style",buttonNumber("surface.borderStyle"),
            ["Solid","Dashed","Dotted"].map((label,value)=>({label,value})))}
          {normal && numberRow("surface.borderWidth","Border Width",buttonNumber("surface.borderWidth"),designPixels,0.25)}
          {colour("surface.borderColor","Border Colour")}
        </>}
        {normal && choice("surface.corner","Corner Shape",buttonNumber("surface.corner"),[{value:0,label:"Square"},{value:1,label:"Rounded"}])}
        {normal && buttonNumber("surface.corner")===1 && numberRow("surface.radius","Corner Radius",buttonNumber("surface.radius"),
          designPixels,0.25,value=>value>radiusLimit?"Corner Radius must fit within half the shorter side.":null)}
      </>}
      {!normal && authoredText && getTypography(textBackground)===1 && colour(textBackgroundColour,"Text Background Colour")}
      {!normal && authoredText && getTypography(textShadowOffset)>0 && colour(textShadowColour,"Text Shadow Colour")}
      {!normal && authoredText && getTypography(textOutlineWidth)>0 && colour(textOutlineColour,"Text Outline Colour")}
    </>
  }
  function buttonTransitionRows() {
    return <>
      {matches("Appearance States","Transition",...buttonAppearance.options["state.transition"]) &&
        <PropertyChoice field="state.transition" label="Transition" value={buttonTransition} options={buttonOptions("state.transition")}
          disabled={readOnly} commit={set("state.transition")} reset={resetField("state.transition","Transition")}/>}
      {buttonTransition!==ButtonTransition.Immediate && <>
        {matches("Appearance States","Duration") && <PropertyNumberField field="state.time" label="Duration"
          value={buttonNumber("state.time")} spec={buttonNumbers["state.time"]} presentation={{scale:1,suffix:"ms",description:"Milliseconds"}}
          step={1} commit={set("state.time")} resetControl={resetField("state.time","Duration")}
          origin={sharedOrigin("state.time")} {...draftProps("state.time")}/>}
        {matches("Appearance States","Easing",...buttonAppearance.options["state.easing"]) &&
          <PropertyChoice field="state.easing" label="Easing" value={buttonNumber("state.easing")} options={buttonOptions("state.easing")}
            disabled={readOnly} commit={set("state.easing")} reset={resetField("state.easing","Easing")}/>}
        {buttonTransition===ButtonTransition.Scale && matches("Appearance States","Pressed Scale") &&
          <dl className="property-row" data-property-id="state.pressScale">
            <dt>Pressed Scale</dt><dd>{formatStudioNumber(buttonAppearance.pressedScale*100)}%</dd>
          </dl>}
      </>}
    </>
  }
  function setExactCaptionFace(value:FontFaceId){
    return value===roleFace?.id ? edit({command:"reset",element:id,field:textFace}) :
      edit({command:"set",element:id,field:textFace,value})
  }
  function frameCorner(corner:(typeof frameCorners)[number],uv=false,offset=false){
    const axes=uv?frameUvAxes:frameAxes
    const fields=axes.map(axis=>offset?highlightCornerField(corner.id,axis):`${uv?"uv":"polygon"}.${corner.id}${axis}`)
    const evaluated=uv && previewSpriteUvs?previewSpriteUvs:{...frameValues,...frame?.preview}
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
            value={(uv && spriteUvs?spriteUvs:frameValues)![field]!} spec={spec} step={0.01}
            presentation={uv?uvPresentation:undefined} origin={uv?imageValueOrigin(field):undefined}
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
    const render=pairInput("",cursorOwner?validateImageDimension:undefined)
    return <CompoundProperty label={label} search={normalized} open={openCursorPairs.includes(label)}
      summary={cells.map(cell=>`${cell.marker} ${formatStudioNumber(cell.value)}`).join(" · ")+" px"}
      setOpen={open=>setOpenCursorPairs(previous=>open?[...previous,label]:previous.filter(pair=>pair!==label))}>
      <div className="property-axes">{cells.map(render)}</div>
    </CompoundProperty>
  }
  function validateImageDimension(field:string,value:number){
    return dimensionError(id,imageSizeFields(id,owner.instance?.preset),{...originalFields,...values},
      original!,minimumSize,field,value)
  }
  function validateSizeLimit(field:string,value:number){
    return sizeLimitError({...originalFields,...values},field,value)
  }
  function authoredSizeLimit(field:keyof typeof imageSizeLimits){
    return sizeLimitValue(field,values,originalFields,owner.instance?.explicitSizeLimits)
  }
  function aspectControl(){
    const enabled=(values[aspectLock]??originalFields?.[aspectLock])===1
    const dimensions={...originalFields,...values}
    const error=!enabled && imageSizeFields(id,owner.instance?.preset)?.some(field=>dimensions[field]<=0)
      ?"Locked proportions require positive dimensions.":null
    return visibilityToggle(aspectLock,"Lock Aspect Ratio",enabled,error)
  }
  function visibilityToggle(field:string,label:string,value:boolean,problem?:string|null){
    return <NumericSwitch field={field} label={label} value={value} disabled={readOnly}
      problem={problem} commit={set(field)} reset={resetField(field,label)} origin={imageValueOrigin(field)}/>
  }
  const bindingProblem=interaction?.row && !interaction.row.bound?"Assign an Action to configure interaction.":undefined
  const focusIndex=interaction?.order.indexOf(id)??-1
  const focusProblem=bindingProblem??(focusIndex<0?"Make this element visible, enabled and focusable to configure navigation.":undefined)
  function focusTarget(field:FocusReference){
    if(!interaction)return null
    const current=interaction.values[field]??"automatic"
    const label=focusLabels[field]
    const inactive="Choose a visible, enabled and focusable element."
    const options:Choice<string>[]=[
      {value:"automatic",label:field===focusInitial?"Source Selected":"Automatic"},
      ...interaction.choices.filter(choice=>choice.id!==id).map(choice=>({
        value:choice.id,label:choice.eligible?choice.label:choice.label+" (Unavailable)",
        disabled:!choice.eligible,reason:choice.eligible?undefined:inactive,
      })),
    ]
    if(!options.some(option=>option.value===current))options.push({value:current,label:"Unavailable element",disabled:true})
    return <PropertyChoice key={field} field={field} label={label} value={current} options={options}
      disabled={readOnly || field!==focusInitial && focusIndex<0}
      commit={value=>{
        if(field===focusInitial && value==="automatic")void edit({command:"reset",element:id,field})
        else void edit({command:"set",element:id,field,value:value==="automatic"?null:value})
      }}
      reset={resetField(field,label,Object.hasOwn(interaction.local??{},field))}/>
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
    const layoutError=(field==="layout.x" || field==="layout.y" || field==="layout.placement") && validateRowLayout?.(field,value)
    return layoutError || (sizing?.mode===SizingMode.Content && hit && contentAtFields?validateContent(contentAtFields({[field]:value})):null)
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
        defaultFace={inherited?inheritedFace:roleFace} value={face} availability={fontAvailability(face??inherited)??fonts?.error}
        glyphCoverage={previewState===sample?glyphCoverage:undefined} disabled={readOnly||!fonts}
        reset={resetField(faceField,faceLabel,!!face)}
        commit={value=>value?edit({command:"set",element:id,field:faceField,value}):edit({command:"reset",element:id,field:faceField})}/>
      <PropertyNumberField field={sizeField} label={sizeLabel} spec={fontSizeSpec} presentation={designPixels} step={0.25}
        value={resolveSampleField<number>(fontSize,textSize,values,sample,originalFields)} commit={set(sizeField)} {...draftProps(sizeField)}
        validate={size=>captionSpacingError({[sizeField]:size})??
          (hit && sizing?.mode===SizingMode.Content?validateFontSize(size,sample):null)}
        resetControl={resetField(sizeField,sizeLabel)}/>
      <FieldDescription>{sharedOrigin(sizeField)?`Font Size · ${sharedOrigin(sizeField)}`:Object.hasOwn(values,sizeField)?"Font Size · Instance Override":
        originalFields?.[sizeField]!==undefined?"Font Size · Creation Default":"Font Size · Inherited"}</FieldDescription>
    </Fragment>
  }
  function validatePadding(next:BoxEdges){
    if(sizing?.mode!==SizingMode.Content)return null
    const candidate=contentAtFields?.(Object.fromEntries(insetOrder.map(edge=>[paddingFields[edge],next[edge]])))
    return validateContent(contentAtFields?candidate:contentExtent(next))
  }
  function sizingOptions():Choice<SizingMode>[]{
    let contentError=hit && sizing?.mode===SizingMode.Fixed?
      validateContent(contentAtFields?contentAtFields({"layout.sizing":SizingMode.Content}):contentExtent()):null
    if(rectangleSurface && selectedImage && minimumSize>0){
      const {width,height}=frontendImages[selectedImage.image]
      if(Math.min(width,height)<minimumSize) contentError=radiusError
    }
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
          if(rectangleSurface && Math.min(fixed.width,fixed.height)<minimumSize) fixedError=radiusError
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
      <div className="property-fields">{matches("Shared Design") && shared?.controls}
        {groups.length===0 && !(matches("Shared Design") && shared?.controls) && <p role="status">No matching properties</p>}
        <Accordion multiple value={normalized?groups.filter(c=>!collapsedMatches.includes(c)):expanded}
          onValueChange={next=>{const open=next as Category[]
            if(normalized)setCollapsedMatches(groups.filter(c=>!open.includes(c)))
            else setExpanded(open)
          }}>
          {groups.map(category=><AccordionItem key={category} value={category}>
            <AccordionTrigger>{category}</AccordionTrigger>
            <AccordionContent>{category==="Position" && original && <FieldGroup className="gap-2">
              {(showAnchorX || showAnchorY) && <div className="grid grid-cols-2 gap-2">
                {showAnchorX && <AnchorStrip field={layoutAnchorX} label="Horizontal Anchor"
                  value={values[layoutAnchorX]??originalFields?.[layoutAnchorX]??LayoutAnchor.Source}
                  disabled={readOnly} origin={imageValueOrigin(layoutAnchorX)} commit={set(layoutAnchorX)} reset={resetField(layoutAnchorX,"Horizontal Anchor")}/>}
                {showAnchorY && <AnchorStrip field={layoutAnchorY} label="Vertical Anchor"
                  value={values[layoutAnchorY]??originalFields?.[layoutAnchorY]??LayoutAnchor.Source}
                  disabled={readOnly} origin={imageValueOrigin(layoutAnchorY)} commit={set(layoutAnchorY)} reset={resetField(layoutAnchorY,"Vertical Anchor")}/>}
              </div>}
              {showLocation && geometry && <>
              <PropertyChoice field="layout.placement" label="Placement" value={geometry.placement}
                options={geometry.choices.map(value=>{
                  const reason=value!==geometry.placement?validateRowLayout?.("layout.placement",value)??undefined:undefined
                  return {value,label:placementLabels[value],disabled:!!reason,reason}
                })}
                disabled={readOnly} commit={set("layout.placement")}
                reset={resetField("layout.placement","Placement",!!originalGeometry && originalGeometry.placement!==geometry.placement)}/>
              <PropertyPair label="Location" renderInput={pairInput("Location",validateCaptionLayout)} cells={[
                {field:"layout.x",label:"X",marker:"X",value:geometry.x,editable:geometry.placement!==PlacementMode.Automatic},
                {field:"layout.y",label:"Y",marker:"Y",value:geometry.y,editable:geometry.placement===PlacementMode.Explicit},
              ]}/>
              </>}
              {showRotation && <PropertyNumberField field={imageRotation} label="Rotation"
                value={values[imageRotation]??originalFields?.[imageRotation]??0} spec={original[imageRotation]}
                step={1} presentation={degrees} commit={set(imageRotation)} resetControl={resetField(imageRotation,"Rotation")}
                origin={imageValueOrigin(imageRotation)}
                {...draftProps(imageRotation)}/>}
              {showFlipX && visibilityToggle(imageFlipX,"Flip Horizontally",(values[imageFlipX]??originalFields?.[imageFlipX])===1)}
              {showFlipY && visibilityToggle(imageFlipY,"Flip Vertically",(values[imageFlipY]??originalFields?.[imageFlipY])===1)}
            </FieldGroup>}{category==="Layout" && original && <FieldGroup className="gap-2">
              {screenLayout && <>
                {showFirstOrigin && <CompoundProperty label="First Row Origin" search={normalized}
                  open={firstOriginOpen} setOpen={setFirstOriginOpen}
                  summary={`X ${formatStudioNumber(values[firstRowOrigin[0]]??screenLayout[firstRowOrigin[0]])} · Y ${formatStudioNumber(values[firstRowOrigin[1]]??screenLayout[firstRowOrigin[1]])} px`}>
                  <div className="property-axes">
                    {firstRowOrigin.map((field,index)=>{
                      const marker=index===0?"X":"Y"
                      return pairInput("",validateRowLayout)({field,label:`First Row ${marker}`,marker,
                        value:values[field]??screenLayout[field],editable:true})
                    })}
                  </div>
                </CompoundProperty>}
                {showRowSpacing && <PropertyNumberField field={menuRowSpacing} label="Row Spacing" spec={original[menuRowSpacing]}
                  value={values[menuRowSpacing]??screenLayout[menuRowSpacing]} presentation={designPixels}
                  commit={set(menuRowSpacing)} validate={value=>validateRowLayout?.(menuRowSpacing,value)??null}
                  resetControl={resetField(menuRowSpacing,"Row Spacing")} {...draftProps(menuRowSpacing)}/>}
                {showTextMargin && <PropertyNumberField field={menuTextMargin} label="Text Margin" spec={original[menuTextMargin]}
                  value={values[menuTextMargin]??screenLayout[menuTextMargin]} presentation={designPixels}
                  origin={(values[menuTextMargin]??screenLayout[menuTextMargin])===0?`Uses ${formatStudioNumber(defaultMenuTextMargin)} px`:undefined}
                  commit={set(menuTextMargin)} resetControl={resetField(menuTextMargin,"Text Margin")} {...draftProps(menuTextMargin)}/>}
                {showClearBorders && visibilityToggle(menuBorderPolicy,"Keep Background Borders Clear",(values[menuBorderPolicy]??screenLayout[menuBorderPolicy])===1)}
              </>}
              {sizing && <>
              <PropertyChoice field="layout.sizing" label="Sizing" value={sizing.mode} commit={set("layout.sizing")} disabled={readOnly}
                options={sizingOptions()}
                reset={resetField("layout.sizing","Sizing",sizing.mode!==sizing.originalMode)}/>
              <PropertyPair label="Size" renderInput={pairInput("Size",original[aspectLock]?validateImageDimension:undefined)} missing={sizing.measurement==="pending"?"Measuring…":"Unavailable"} cells={[
                {field:"layout.width",label:"Width",marker:"W",value:sizing.width,editable:sizing.mode===SizingMode.Fixed},
                {field:"layout.height",label:"Height",marker:"H",value:sizing.height,editable:sizing.mode===SizingMode.Fixed},
              ]}/>
              {showAspectLock && sizing.mode===SizingMode.Fixed && aspectControl()}
              {hit && <PropertyChoice field="input.hitBounds" label="Hit Area" value={hit.mode} commit={set("input.hitBounds")}
                disabled={readOnly} reset={resetField("input.hitBounds","Hit Area",
                  originalFields?.["input.hitBounds"]!==undefined && originalFields["input.hitBounds"]!==hit.mode)}
                options={[{value:HitArea.Source,label:"Source"},{value:HitArea.ElementBounds,label:"Element Bounds"},{value:HitArea.Insets,label:"Insets"}]
                  .filter(option=>option.value!==HitArea.Source || !!owner.entry || (!!owner.instance?.source && mainMenuInteractionOwner(owner.instance.source)))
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
              </>}
              {showOverflow && <PropertyChoice field={imageOverflow} label="Overflow"
                value={values[imageOverflow]??originalFields?.[imageOverflow]??ImageOverflow.Clip}
                options={[{value:ImageOverflow.Visible,label:"Visible"},{value:ImageOverflow.Clip,label:"Clip"}]}
                disabled={readOnly} commit={set(imageOverflow)} reset={resetField(imageOverflow,"Overflow")}
                origin={imageValueOrigin(imageOverflow)}/>}
              {showOwnedSize && <PropertyPair label="Size" renderInput={pairInput("Size")} cells={[
                {field:"layout.width",label:"Width",marker:"W",value:ownedSize.width,editable:false},
                {field:"layout.height",label:"Height",marker:"H",value:ownedSize.height,editable:false},
              ]}/>}
              {sizeLimits.map(({kind,label,fields})=><CompoundProperty key={kind} label={label} search={normalized}
                open={openSizeLimits[kind]} setOpen={open=>setOpenSizeLimits(previous=>({...previous,[kind]:open}))}
                summary={fields.every(({field})=>authoredSizeLimit(field)===null)?"Unset":fields.map(({field,axis})=>{
                  const value=authoredSizeLimit(field)
                  return `${axis==="width"?"W":"H"} ${value===null?"Unset":formatStudioNumber(value)+" px"}`
                }).join(" · ")}>
                <div className="property-axes">{fields.map(({field,label})=><PropertyNumberField key={field} field={field}
                  label={label} caption={label} value={authoredSizeLimit(field)} spec={imageSizeLimits[field]} presentation={designPixels}
                  origin={imageValueOrigin(field)} validate={value=>validateSizeLimit(field,value)} commit={set(field)} resetControl={resetField(field,label)}
                  {...draftProps(field)}/>)}</div>
              </CompoundProperty>)}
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
              {showImage && resourceOwner?.field && imagePicker(resourceOwner.field,imageLabel,selectedImage?.image??null,[
                ...(authoredImage?[{value:null,label:"No Image",error:selectedImage?.mask?"Clear the mask first.":
                  fitValue===ImageFit.Tile?imageTileError:addressValue===TextureAddress.Wrap?imageWrapError:
                  sizing?.mode===SizingMode.Content && minimumSize>0?radiusError:null}]:[]),
                ...Object.entries(frontendImages).map(([key,{label}])=>{
                  const image=key as ImageId
                  return {value:image,label,raster:image,error:imageOptionError(image)}
                }),
              ])}
              {showMask && selectedImage && imagePicker(maskField,"Mask",selectedImage.mask,[
                {value:null,label:"No Mask"},
                ...Object.entries(frontendMasks).map(([key,{label,carrier}])=>({
                  value:key as MaskId,label,raster:carrier as ImageId,mask:true,
                  error:imageMaskError(selectedImage.image,key as MaskId) ||
                    imageSamplingError({image:selectedImage.image,mask:key as MaskId}),
                })),
              ])}
              {showSourceSize && <dl className="property-row" data-property-id="source.rasterSize">
                <dt>Source Size</dt><dd role="status">{selectedImage || imagePreview?sourceSize:"Unassigned"}</dd>
              </dl>}
            </FieldGroup>}{category==="Typography" && <FieldGroup className="gap-2">
              {showFontFamily && <FontFamilyPicker identity={installation} label={`${defaultFace} (Default)`}
                faces={fonts?.faces??[]} defaultFace={roleFace} value={fontFace}
                availability={fontAvailability(fontFace??originalFace)??fonts?.error} glyphCoverage={previewState==="normal"?glyphCoverage:undefined}
                disabled={readOnly||!fonts} reset={resetField(textFace,"Font Family",!!fontFace)}
                commit={face=>face?edit({command:"set",element:id,field:textFace,value:face}):
                  edit({command:"reset",element:id,field:textFace})}/>}
              {showFontFamily && sharedOrigin(textFace) && <FieldDescription>Font Family · {sharedOrigin(textFace)}</FieldDescription>}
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
              {showFontSize && sharedOrigin(textSize) && <FieldDescription>Font Size · {sharedOrigin(textSize)}</FieldDescription>}
              {showFontFamily && fontRole && <Field className="property-row" data-property-id="text.font">
                <FieldLabel>{roleLabel}</FieldLabel>
                <span className="text-muted-foreground">{fontRole}</span>
              </Field>}
              {showHudScale && <dl className="property-row" data-property-id="source.fontScale">
                <dt>Source Font Scale</dt>
                <dd>X {formatStudioNumber(hudSample.scale.x)} · Y {formatStudioNumber(hudSample.scale.y)}</dd>
              </dl>}
              {showFontScale && <PropertyNumberField field="text.scaleX" label="Horizontal Font Scale" step={0.01}
                value={scaleValue} origin={sharedOrigin("text.scaleX")}
                spec={scale} commit={set("text.scaleX")} {...draftProps("text.scaleX")}
                presentation={{scale:1,description:"Font scale"}}
                validate={hit && sizing?.mode===SizingMode.Content?value=>contentAtFields?
                  validateCaptionLayout("text.scaleX",value):validateContent(contentExtent(padding,value)):undefined}
                resetControl={resetField("text.scaleX","Horizontal Font Scale")}/>}
              {showVerticalScale && <PropertyNumberField field="text.scaleY" label="Vertical Font Scale" step={0.01}
                value={scaleY} origin={sharedOrigin("text.scaleY")}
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
              {showProportionalSpacing && visibilityToggle(proportionalSpacing,"Proportional Spacing",
                getTypography(proportionalSpacing)===1,validateCaptionLayout(proportionalSpacing,1-getTypography(proportionalSpacing)))}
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
                options={fittingOptions} origin={imageValueOrigin(imageFit)} commit={set(imageFit)} reset={resetField(imageFit,"Image Fit")}/>}
              {showImageAlignment && imageAlignment.map(({field,label,options})=><PropertyChoice key={field} field={field}
                label={label} value={values[field]??originalFields?.[field]??ImageAlignment.Center}
                options={options.map((label,value)=>({label,value}))} commit={set(field)}
                disabled={readOnly || fitValue===ImageFit.Stretch} origin={imageValueOrigin(field)} reset={resetField(field,label)}/>)}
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
                      origin={imageValueOrigin(field)}
                      validate={next=>imageCropError({...crop,[axis]:next},source)}
                      commit={set(field)} resetControl={resetField(field,name)} {...draftProps(field)}/>
                  })}
                </CompoundProperty>
              })}
            </FieldGroup>}
            {category==="Appearance" && button && buttonStyleRows("normal")}
            {category==="Appearance" && showTextColour && appearanceColour(textColour,"Text Colour",originalTextColour,baseline)}
            {category===paintCategory && showOpacity && opacity && <PropertyNumberField field={surfaceOpacity}
              label="Opacity" value={opacityValue} spec={opacity} presentation={percentPresentation}
              commit={set(surfaceOpacity)} resetControl={resetField(surfaceOpacity,"Opacity")}
              origin={sharedOrigin(surfaceOpacity)} {...draftProps(surfaceOpacity)}/>}
            {category===paintCategory && showCorner && <PropertyChoice field={surfaceCorner} label="Corner Shape"
              value={rounded?1:0} options={[{value:0,label:"Square"},{value:1,label:"Rounded",
                disabled:radius>shortSide/2,reason:radius>shortSide/2?radiusError:undefined}]}
              disabled={readOnly} commit={set(surfaceCorner)} reset={resetField(surfaceCorner,"Corner Shape")}/>}
            {category===paintCategory && showRadius && <PropertyNumberField field={surfaceRadius}
              label="Corner Radius" value={radius} spec={original![surfaceRadius]} presentation={designPixels} step={0.25}
              validate={value=>value>shortSide/2?radiusError:null}
              commit={set(surfaceRadius)} resetControl={resetField(surfaceRadius,"Corner Radius")} {...draftProps(surfaceRadius)}/>}
            {category===paintCategory && showBlend && <dl className="property-row" data-property-id="surface.blend">
              <dt>Blend</dt><dd>Normal</dd>
            </dl>}
            {category==="Appearance" && showTint && appearanceColour(imageTint,"Image Tint",originalTint,baseline)}
            {category==="Appearance" && visibleBackdropColours.map(field=>
              appearanceColour(field,backdropColours[field].label,appearance!.originals[field]!,baseline))}
            {category===paintCategory && showTextureFilter && <PropertyChoice field={textureFilter}
              label="Texture Filter" value={filterValue} disabled={readOnly} commit={set(textureFilter)}
              origin={imageValueOrigin(textureFilter)}
              reset={resetField(textureFilter,"Texture Filter")}
              options={[{value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}]}/>}
            {category===paintCategory && showAddress && <PropertyChoice field={textureAddress}
              label="Texture Addressing" value={addressValue} disabled={readOnly} commit={set(textureAddress)}
              origin={imageValueOrigin(textureAddress)} reset={resetField(textureAddress,"Texture Addressing")} options={addressingOptions}/>}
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
                {buttonStyleRows(appearanceState)}
              </>}
              {buttonTransitionRows()}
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
            {category==="Fill" && styledSurface && <FieldGroup className="gap-2">
              {matches("Fill","Fill Style","Transparent","Solid","Image") && <PropertyChoice field="surface.fill" label="Fill Style"
                value={frameFill!} options={[{value:0,label:"Transparent"},{value:1,label:"Solid"},
                  {value:2,label:"Image",disabled:!frameImage || rectangleSurface && frameImage && !frontendImages[frameImage].repeatable &&
                    (frameWrap || fitValue===ImageFit.Tile),reason:!frameImage?"Assign a Background Image to use Image fill.":
                    rectangleSurface && !frontendImages[frameImage].repeatable && (frameWrap || fitValue===ImageFit.Tile)?
                      "Choose a repeatable Background Image for the current sampling options.":undefined}]}
                disabled={readOnly} commit={set("surface.fill")} reset={resetField("surface.fill","Fill Style")}/>}
              {(frame || rectangleSurface) && frameFill!==0 && frameFillColour && matches("Fill","Fill Colour") &&
                appearanceColour("surface.color","Fill Colour",frameFillColour,rectangleSurface || frameFill===2?"Original":"Frame Tint")}
              {highlight && frameFill!==0 && matches("Fill","Selection Fill") && appearance?.originals[highlightFill] &&
                appearanceColour(highlightFill,"Selection Fill",appearance.originals[highlightFill],baseline)}
              {matches("Fill","Background Image") && imagePicker(frameTexture,"Background Image",frameImage??null,[
                {value:null,label:"No Image",error:polygon && frameWrap?"Choose Clamp before removing the Background Image.":
                  frameFill===2?"Choose another Fill Style before removing the Background Image.":null},
                ...(Object.entries(frontendImages) as [ImageId,(typeof frontendImages)[ImageId]][]).map(([image,resource])=>
                  ({value:image,label:resource.label,raster:image,error:resource.repeatable?null:
                    polygon && frameWrap?imageWrapError:rectangleSurface && frameFill===2 && (frameWrap || fitValue===ImageFit.Tile)?
                      "Choose a repeatable Background Image for the current sampling options.":null})),
              ])}
            </FieldGroup>}
            {category==="Stroke" && styledSurface && <FieldGroup className="gap-2">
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
                  value={values["surface.borderWidth"]??(authoredImage?originalFields?.["surface.borderWidth"]??1:1)}
                  spec={original!["surface.borderWidth"]} step={0.25} presentation={designPixels}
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
              {polygon && matches("Texture Mapping","Texture Addressing","Clamp","Wrap") && <PropertyChoice field={textureAddress}
                label="Texture Addressing" value={addressValue!} disabled={readOnly} commit={set(textureAddress)}
                reset={resetField(textureAddress,"Texture Addressing")}
                options={[
                  {value:TextureAddress.Clamp,label:"Clamp",disabled:frameOutOfClamp,
                    reason:frameOutOfClamp?"Set all texture coordinates between 0 and 1 before choosing Clamp.":undefined},
                  {value:TextureAddress.Wrap,label:"Wrap",disabled:!frameImage || !frontendImages[frameImage].repeatable,
                    reason:!frameImage || !frontendImages[frameImage].repeatable?imageWrapError:undefined},
                ]}/>}
              {polygon && matches("Texture Mapping","Texture Filter","Nearest","Linear") && <PropertyChoice field={textureFilter}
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
            {category==="Sprite" && cursorOwner && showAspectLock && aspectControl()}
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
            {category==="Visibility" && showEditorVisibility && <NumericSwitch field={editorVisibility} label="Editor Visibility"
              value={values[editorVisibility]!==0} disabled={modeReadOnly}
              commit={value=>void edit({command:"set",element:id,field:editorVisibility,value})}
              reset={values[editorVisibility]===0 && <PropertyReset label={`Reset Editor Visibility to ${baseline}`} disabled={modeReadOnly}
                reset={()=>void edit({command:"reset",element:id,field:editorVisibility})}/>}/>}
            {category==="Visibility" && showRuntimeVisibility &&
              visibilityToggle(runtimeVisibility,"Runtime Visible",(values[runtimeVisibility]??originalFields?.[runtimeVisibility]??1)===1)}
            {category==="Visibility" && showRuntimeEnabled &&
              visibilityToggle(runtimeEnabled,"Runtime Enabled",interaction!.row!.bound && interaction!.row!.enabled,bindingProblem)}
            {category==="Visibility" && showCondition && <PropertyChoice field={runtimeCondition}
              label="Condition" value={interaction!.values[runtimeCondition]??"source"} disabled={readOnly||!!bindingProblem}
              options={[{value:"source",label:"Source"},{value:settledMenuCondition,label:"Menu Settled"}]}
              commit={value=>void edit({command:"set",element:id,field:runtimeCondition,value:value==="source"?null:value})}
              reset={resetField(runtimeCondition,"Condition",Object.hasOwn(interaction!.local??{},runtimeCondition))}/>}
            {category==="Visibility" && showEditorLock && <div className="property-row" data-property-id="editor.lock">
              <span>Editor Locked</span><Switch aria-label="Editor Locked" checked={locked} disabled={modeReadOnly||inheritedLock}
                onCheckedChange={value=>void edit({command:"lock",element:id,value})}/>
              {inheritedLock && <span className="text-xs text-muted-foreground">Locked by owner</span>}
            </div>}
            {category==="Navigation" && <>
              {showFocus && visibilityToggle(focusable,"Focusable",interaction!.row!.bound && interaction!.row!.focusable,bindingProblem)}
              {showFocusOrder && <PropertyNumberField field={focusOrder} label="Focus Order" value={focusIndex<0?null:focusIndex}
                spec={{min:0,max:Math.max(0,interaction!.order.length-1),integer:true}}
                commit={set(focusOrder)} resetControl={resetField(focusOrder,"Focus Order",interaction!.ordered)}
                origin={focusProblem} {...draftProps(focusOrder)}
                validate={focusIndex<0?()=>focusProblem??null:undefined}
                disabled={readOnly || focusIndex<0 && drafts[focusOrder]===undefined}/>}
              {focusFields.map(focusTarget)}
            </>}
            {category==="Identity" && showName && <InstanceName owner={owner} alias={alias} disabled={readOnly} edit={edit}/>}
            {category==="Identity" && showParent && hierarchy && parent && <PropertyChoice field="core.parent" label="Parent"
              value={parent} options={parentOptions}
              origin={parent} disabled={readOnly || !hierarchy.available.includes(id)}
              reset={resetField("core.parent","Parent",parent!==hierarchy.creationParents[id] && parentOptions.some(option=>option.value===hierarchy.creationParents[id]))}
              commit={target=>void edit({command:"hierarchy",elements:[id],parent:target,index:hierarchy.children[target].length,expectedRevision:revision})}/>}
            {category==="Identity" && showOrder && (editableOrder && hierarchy && parent && siblings?
              <PropertyNumberField field="core.order" label="Visual Order" value={order}
                spec={{min:0,max:siblings.length-1,integer:true}} disabled={readOnly || !hierarchy.available.includes(id)}
                origin={!readOnly && !hierarchy.available.includes(id)?"Unlock the owned parts to change Visual Order.":undefined}
                partial={drafts["core.order"]} remember={text=>setDraft("core.order",text)} preview={previewOrder}
                commit={index=>void edit({command:"hierarchy",parent,elements:[id],index,expectedRevision:revision})}
                resetControl={resetField("core.order","Visual Order",hierarchy.available.includes(id) && order!==Math.min(hierarchy.baseline[id],siblings.length-1))}/>:
              <dl className="property-row" data-property-id="core.order"><dt>Visual Order</dt><dd>{siblingOrder}</dd></dl>)}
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
        {(original || captionFields || interaction) && !normalized && <Button variant="outline" size="sm"
          disabled={readOnly || !(Object.keys(values).length || Object.keys(captionFields?.values??{}).length ||
            Object.keys(appearance?.values??{}).length || (resourceOwner?.field && Object.keys(imageValues??{}).length) ||
            (cursorOwner && cursorConditionValue) || interaction?.ordered || Object.keys(interaction?.local??{}).length)}
          onClick={()=>edit({command:"reset",element:id})}><RotateCcw/>Reset to {baseline}</Button>}
      </div>
    </ScrollArea>
  </section>
}
