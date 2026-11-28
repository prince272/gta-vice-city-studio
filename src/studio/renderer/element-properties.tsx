import {isMapHeadingField,mapLegendHeading,mapFields,mapLayout,mapLayoutError,mapOwner,mapPart,type MapColour,type MapField,type MapSpec} from "../../core/game-map"
import {legendEntries,mapTraces,type GameMapPreview} from "../../designer/game-map"
import {radarSprites} from "../../core/map-radar"
import {briefsLayout,statisticsLayout,helperFields,helperMessageParents,helperMessages,isHelperInset,helperSourceKey,standardMenuTextRole} from "../../core/standard-menu-preview"
import {effectiveMenuAction} from "../../core/navigation-graph"
import {slotLayout,validSlotPanel,type slotSample} from "../../core/file-slots"
import {barChange,barError,barField,barLayout,isMeterImage,segmentOnly,type BarColour,type MeterImage} from "../../core/segmented-slider"
import {mouseSetting,mouseValue,type MouseSample} from "../../core/mouse-settings"
import {sourceSetting,settingRegistry} from "../../core/setting-assignments"
import {hasMenuEditorFlags,highlightOwners,highlightShadows} from "../../core/standard-menu-parts"
import {incompleteToggleImages,isToggleImage,settingCaptionLabels,settingCaptionParents,toggleImageFields,toggleImages,togglePresentation,toggleRow,toggleSpec,valueLayoutFields,type ToggleImage,type ValueLayoutField} from "../../core/setting-value-captions"
import {isSkinResource,skinLayout,skinLayoutError,skinPresentation,skinScreen,type SkinCameraField,type SkinColour,type SkinListField,type SkinModelOption,type SkinResource} from "../../core/skin-setup"
import {bindingText,captureSamples,keyboardCell,keyboardCellStates,keyboardDeviceValues,keyboardLayout,keyboardLayoutError,keyboardScreen,keyboardTable,type ControlLayout,type KeyboardColour,type KeyboardField,type KeyboardSample} from "../../core/keyboard-controls"
import {type SkinPreview} from "./skin-preview"
import {displayProgress,displaySetting,settingSliders} from "../../core/display-settings"
import {AudioSampleControl,DisplaySampleControl,type AudioSampleEditor,type DisplaySampleEditor,type SettingNumberProps} from "./display-sample"
import {audioProgress,audioSetting,isRadioRootField,radioField,radioLayout,radioOwner,radioPolygonError,radioPolygons,radioStations,selectedStationArt,stationProperty,stationTints,type RadioColour,type RadioField,type RadioPolygon,type StationField} from "../../core/audio-settings"
import {cornerRadiusFields,isCornerRadius,effectiveCorner,requiredRadius,type CornerRadiusField} from "../../core/rectangle-radius"
import {SelectionColourRows,type SelectionPaint} from "./selection-colours"
import {rowDescriptor,canResetHierarchyOrder,canResetHierarchyParents,hierarchyOrderGroups,eligibleHierarchyParent,hierarchyMoveRoots,hierarchyParentPaths,imageAlignmentPresentation,isContainerPreset,type EditorProperties as HierarchyEditor,type MenuHierarchy} from "../../core/menu-document"
import { Children, Fragment, createContext, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { AppWindow, Link2, RotateCcw, Search, X } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@base-ui/react/toggle"
import { ToggleGroup } from "@base-ui/react/toggle-group"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { PropertyOwner } from "./property-owner"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxTrigger } from "@/components/ui/combobox"
import { DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FontFamilyPicker } from "./font-family-picker"
import inspectorPresentation from "../../../resources/catalogue/inspector-presentation.json"
import {axisSummary,matchesPropertySearch,shortPropertyLabel} from "../../core/inspector-presentation"
import {PropertyLabel,propertyLabelIds,propertyPresentation,PropertyRestoreMenu} from "./property-label"
import { defaultFontLabels, exactFontVariants, matchesRoleFace, sourceFontRole, textFace, type FontFaceId, type StudioFontFace } from "../../core/font-resources"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { NumberField, NumberFieldGroup, NumberFieldInput } from "@/components/ui/number-field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { isSourceStyleDefinition,isSourceStyleKind,isSourceStyleField,sourceStyleKinds,type SourceStyleDesign,type SourceStyleField,type SourceStyleNumber, mainBackdrop, mainHeading, elementNumbers, surfaceOpacity, textureAddress, TextureAddress, textureFilter, TextureFilter, PlacementMode, SizingMode, HitArea, hitAreaError, hitInsetFields,
  containerElementNumbers,isSharedContainerField,type ContainerField,imageFit, imageAlignX, imageAlignY, buttonStateImages,buttonCrop,buttonLayoutError,imageCrop, imageCropFields, imageCropError, imageCropLimit, ImageFit, ImageAlignment,
  isTransformField, imageRotation, imageFlipX, imageFlipY, imageTransformFor, imageOverflow, ImageOverflow, aspectLock, sizeAxes, lockedDimensionEdit,
  surfaceRadius, surfaceCorner, mainBackground, layoutConstraintX, layoutConstraintY, isLayoutConstraint, LayoutConstraint,
  editorVisibility, runtimeVisibility, isImageSizeLimit, imageLimitFields, imageSizeBounds, imageSizeLimits, mainLogo,
  runtimeEnabled, runtimeCondition, focusable, focusOrder, focusInitial, focusDirections, settledMenuCondition,
  mainMenuInteractionOwner, mainMenu,
  resolveDesignNavigationTarget, type FocusNeighbor, type FocusReference, type InteractionReferences,
  sharedImageProperties, surfaceBackingError, isSharedImageField, isSharedContainerSurfaceField, isImageSurfaceField, type ImageSurfaceField, type SharedImageField, type SharedCaptionField,type SharedCaptionFields,
  mainMenuHitRegion, paddingFields, paddedSize, rowContentBox, isPaddingField, paddingAxisFields, sourceLayoutPoint, sourceProperties, validInstanceName, nameValidationMessage,
  canAssignMenuNavigation, isVisualCommand, registeredVisualCommands, supportsCaptionTypography, changeMenuAction, supportedMenuTargets,
  type BrowserRow, type EditCommand, type ImageCrop, type MenuDocument, type NavigationBinding, type MenuGeometry, type NumberSpec, type RowHitSettings, type LayoutSize, type BoxEdges,
  type SharedPolygonDesign, type SharedDesign, type SharedValues } from "../../core/menu-document"
import { designImageRaster, type HudCaptionSample } from "./design-canvas"
import { transformImageQuad } from "../../designer/menu-image"
import { ImageResourcePicker, type ImageResourceOption, type ResourceValue } from "./image-resource-picker"
import { frontendImages, frontendMasks, imageMaskError, imageOwner, imageRepeatable, imageTileError, imageWrapError, maskField, resolveImage,
  type ImageId, type MaskId, type ImageResourceField, type ImageResourceValues, type ImageSelection } from "../../core/image-resources"
import { PropertyColour } from "./property-colour"
import { appearanceSamples, backdropColours, backdropColourFields, colourChannels, colourHex, fieldState, headingShadowColour, headingCaptionColours,sourceHeadingShadowColour, imageTint, isAppearanceField, isVisualStateField, visualStateColours, type VisualStateKind, type StateField, resolveSampleField, sampleLayers, stateField, stateTextColour, textColour, type AppearanceField,type ButtonColourField,
  textBackgroundColour,textOutlineColour,textShadowColour,type AppearanceSample, type AppearanceValues, type Rgba8 } from "../../core/menu-appearance"
import { formatStudioNumber, geometryDraftLimit, normalizeAuthoredNumber, parsePropertyNumberDraft, supportsLayoutExpression } from "../../core/number-format"
import {useCompositionBlur} from "./lib/composition-blur"
import {buttonAppearance,buttonNumbers,buttonOptions,isButtonArtworkField,isSharedButtonField,ButtonArrangement,ButtonTransition,ButtonTreatment,
  buttonSampler,buttonReferences,buttonArtworkReference,isButtonMaskField,buttonCoordinatesOutsideClamp,isButtonImageLayoutField,type ButtonNumberField,type ButtonResourceField,type ButtonStateNumber} from "../../core/menu-button"
import {captionEffectNumbers as effectNumbers,captionEffectSwitches,captionEffectColours as effectColours,headingPassOffsets,isCaptionEffect,isCaptionEffectNumber} from "../../core/caption-effects"
import {TextAlign,TextWrap,textAlign,textAlignOptions,wrapRule,proportionalSpacing,slant,lineHeight,lineSpace,wrapBounds,spacingFields,captionScaleFields,slantReferences,selectionCaptionMetrics,sharedCaptionLayoutMetrics,isSharedCaptionLayoutField,
  activeWrapBound,captionLayoutChoices,captionWrapError,isCaptionWrapField,typographyValue,lineSpacingError,textBackground,textBackgroundOnly,textOutlineWidth,textShadowOffset,
  type TypographyField} from "../../core/caption-typography"
import { type FrameVertexField, clampUvError, editedOutsideClamp, frameCornerColour, isSharedPolygonField, type PolygonField, frameAxes, frameCorners, frameGeometryError, frameOwners, framePerimeter, framePoints, frameTexture, frameUvAxes, frameUvFields, spriteUvValues, spriteUvBias, spriteUvNumbers,
  type FrameColourField, type FrameNumbers, type FramePoint } from "../../core/menu-frame"
import {backdropMotionFields,backdropPhaseLabel,motionStyle,motionStyles,transitionPhase} from "../../core/menu-backdrop"
import { captionLabels, captionModes, defaultMenuFontSize, formattedCaptionHelp, headingAnchor,
  headingShadowX, headingShadowY, isCaptionWordingField, isLocalizedCaptionField, isTranslationField, textSize,
  type CaptionContentField, type CaptionWordingField, type CaptionField, type CaptionMode, type CaptionValues, type resolveCaption } from "../../core/menu-caption"
import { defaultGameLanguage, gameLanguage, type GameTextInventory } from "../../core/game-text"

import {highlightCornerField,highlightEnabledShadow,highlightFade,highlightFill,highlightGeometry,
  highlightGeometryOptions,highlightInsets,highlightMotion,highlightMotionFields,highlightPhase,highlightShadowColour,
  highlightShadowOffset,mainHighlight,mainHighlightShadow,type HighlightReadout} from "../../core/menu-highlight"
import {cursorGeometryPresentation,cursorAxes,cursorShadowX,cursorShadowY,cursorShadowNumbers,cursorTint,cursorShadowTint,
  cursorVisible,cursorCondition,settledCursorCondition,cursorGeometryError,mainCursor,mainCursorSprite,mainCursorShadow,
  type CursorAppearance} from "../../core/menu-cursor"

import {OutroImagePicker} from "./outro-image-picker"
import {outroArt,outroImageField,stockOutroImage,type StageImageRef,outroPaintProperty,outroProperties,outroScreen} from "../../core/outro-stage"

const ModifiedProperties=createContext<ReadonlySet<string>>(new Set())

type SourceGeometryGroup={label:string;fields:readonly string[]}
const keyboardGeometryGroups:readonly SourceGeometryGroup[]=[
  {label:"Back Placement",fields:["sp.bindings.backRight","sp.bindings.backBottom"]},
  {label:"Panel Insets",fields:["sp.bindings.panel.left","sp.bindings.panel.top","sp.bindings.panel.right","sp.bindings.panel.bottom"]},
]
const skinGeometryGroups:readonly SourceGeometryGroup[]=[
  {label:"Panel Insets",fields:["sp.skin.panel.left","sp.skin.panel.top","sp.skin.panel.right","sp.skin.panel.bottom"]},
  {label:"Model Position",fields:["sp.skin.preview.x","sp.skin.preview.y","sp.skin.preview.z"]},
]
const highlightJitterFields=["sp.highlight.jitterX","sp.highlight.jitterY"] as const
const highlightJitterGroup:SourceGeometryGroup={label:"Highlight Jitter",fields:highlightJitterFields}

function sourceGeometryGroup(groups:readonly SourceGeometryGroup[],field:string){
  return groups.find(group=>group.fields.includes(field))
}

function SourceGeometryFields<Field extends string,Spec>({items,groups,render}:{
  items:readonly (readonly [Field,Spec])[];groups:readonly SourceGeometryGroup[];
  render:(field:Field,spec:Spec)=>ReactNode
}){
  return items.map(([field,spec])=>{
    const group=sourceGeometryGroup(groups,field)
    if(!group)return render(field,spec)
    const members=items.filter(([member])=>group.fields.includes(member))
    if(field!==members[0][0])return null
    return <div key={group.label} className="property-axes">
      {members.map(([member,record])=>render(member,record))}
    </div>
  })
}

function KeyboardGeometryFields({fields,render}:{fields:KeyboardField[];render:(field:KeyboardField)=>ReactNode}){
  const sides=fields.filter(field=>field.startsWith("sp.bindings.panel."))
  const inOrder=[...fields.filter(field=>!sides.includes(field)),...sides]
  return <SourceGeometryFields items={inOrder.map(field=>[field,keyboardLayout.fields[field]])}
    groups={keyboardGeometryGroups} render={render}/>
}

function mapControls(owner:string,matches:(...terms:string[])=>boolean){
  const numbers=(Object.entries(mapFields[owner]??{}) as [MapField,MapSpec][]).filter(([key,spec])=>matches("Layout",spec.label,key,...(owner===mapLegendHeading?["Heading Position"]:[])))
  const colours=(Object.keys(mapLayout.colours) as MapColour[]).filter(key=>{
    const spec=mapLayout.colours[key]
    return owner===mapPart(spec.owner) && matches("Appearance",spec.label,key)
  })
  return {numbers,colours}
}

function MapNumber({field,spec,values,local,owner,disabled,partial,remember,preview,commit,reset,origin}:{
  field:MapField;spec:MapSpec;values:Record<string,number>;local?:Record<string,number>;owner:string;disabled:boolean;
  partial?:string;remember:(text:string|undefined)=>void;preview:(value:number|null)=>void;commit:(value:number)=>void;reset:ReactNode;origin?:string
}){
  const value=values[field]??spec.original
  if(field==="sp.map.viewportClip")return <NumericSwitch field={field} label={spec.label} value={value===1} disabled={disabled}
    origin={origin} commit={commit} reset={reset}/>
  if(field==="sp.map.filter")return <PropertyChoice field={field} label={spec.label} value={value}
    options={[{label:"Linear",value:0},{label:"Nearest",value:1}]} disabled={disabled} origin={origin} commit={commit} reset={reset}/>
  return <PropertyNumberField field={field} label={spec.label} value={value} spec={spec} step={spec.step}
    presentation={field.endsWith("Ms")?{scale:1,suffix:"ms",description:"milliseconds"}:designPixels}
    disabled={disabled} origin={origin} partial={partial} remember={remember} preview={preview} commit={commit} resetControl={reset}
    validate={next=>mapLayoutError(owner,{...values,[field]:next})??mapLayoutError(owner,{...values,[field]:next,...local})}/>
}

type MeterField=keyof typeof barLayout.fields
const meterHeightLabel="Height Range"
const meterShadowLabel="Bar Shadow"
const meterShadowOffset="sp.bars.shadowOffset"
const meterShadowColour="sp.bars.shadow"
const fadeBoundsLabel="Fade Bounds"
const fadeBoundsFields=["sp.stats.fadeTop","sp.stats.fadeBottom"] as const
const isFadeBound=(field:string)=>fadeBoundsFields.some(bound=>bound===field)
const isMeterHeight=(field:MeterField)=>field==="sp.bars.smallHeight" || field==="sp.bars.bigHeight"

function MeterGeometryFields({fields,segments,render}:{
  fields:MeterField[];segments:boolean;render:(field:MeterField)=>ReactNode
}){
  const heights=segments?fields.filter(isMeterHeight):[]
  return fields.map(field=>{
    if(!segments || !isMeterHeight(field))return render(field)
    if(field!==heights[0])return null
    return <div key={meterHeightLabel} className="property-axes">{heights.map(render)}</div>
  })
}

function MeterShadow({offset,colour,search,children}:{offset:number;colour:Rgba8;search:string;children:ReactNode}){
  const [open,setOpen]=useState(false)
  const summary=[formatStudioNumber(offset)+" px",colourHex(colour).toUpperCase()]
  return <CompoundProperty label={meterShadowLabel} valueFields={[meterShadowOffset,meterShadowColour]} swatch={colour}
    summary={summary.join(" · ")} segments={summary} search={search} open={open} setOpen={setOpen}>
    {children}
  </CompoundProperty>
}

function mapReadings(id:string,map:GameMapPreview){
  const point=(p:{x:number;y:number})=>[p.x,p.y].map(value=>formatStudioNumber(value)).join(", ")
  const sprite=(id:number)=>radarSprites[id]??(id===-2?"Entity marker":"Coordinate marker")
  if(id===mapOwner)return [
    ["sp.map.centerX","Map Centre X",formatStudioNumber(map.view.cx)+" px"],
    ["sp.map.centerY","Map Centre Y",formatStudioNumber(map.view.cy)+" px"],
    ["sp.map.halfExtent","Map Half-Size",formatStudioNumber(map.view.radius)+" px"],
  ]
  if(id===mapOwner+"/here")return [["sp.here.world","Player Marker Origin",map.snapshot.player?point(map.snapshot.player):"Unavailable"]]
  if(id===mapOwner+"/markers")return [["sp.map.markers","Radar Entries",mapTraces(map).map(trace=>sprite(trace.sprite)+" ("+point(trace.world)+")").join(" · ")||"None"]]
  if(id===mapOwner+"/legend")return [["sp.legend.items","Visible Legend Entries",map.legend?legendEntries(map).map(sprite).join(" · ")||"None":"Hidden"]]
  return []
}

const highlightInsetAxes=highlightInsets.map(field=>{
  const edge=field.replace("sp.highlight.inset","")
  return {field,label:"Highlight Inset "+edge,marker:edge[0]}
})

function pixelAxesSummary(axes:readonly {field:string;marker:string}[],read:(field:string)=>number){
  const summary=axes.map(({field,marker})=>marker+" "+formatStudioNumber(read(field))).join(" · ")+" px"
  return {summary,segments:summary.split(" · ")}
}

type Category = "Preview" | "Resources" | "Carousel Layout" | "Station Appearance" | "Station Provider" | "Lifecycle" | "Position" | "Constraints" | "Layout" | "Content" | "Typography" | "Image Resource" | "Image Layout" | "Appearance" | "Appearance States" | "Animation" | "Fill" | "Stroke" | "Geometry" | "Texture Mapping" | "Corner Colours" | "Effects" | "Pointer" | "Sprite" | "Source" | "Visibility" | "Navigation" | "Identity" | "Original Settings" | "Selection Colours" | "Parts" | "Children" | "Game"
const focusLabels={
  [focusInitial]:"Default Selection",
  [focusDirections.ArrowUp]:"Focus Up",
  [focusDirections.ArrowDown]:"Focus Down",
  [focusDirections.ArrowLeft]:"Focus Left",
  [focusDirections.ArrowRight]:"Focus Right",
}
const focusDirectionLabel="Focus Directions"
type InteractionInspector={
  row?:{bound:boolean;visible:boolean;enabled:boolean;focusable:boolean}
  choices:{id:string;label:string;eligible:boolean}[]
  order:string[]
  local?:InteractionReferences
  values:InteractionReferences
  ordered:boolean
}
type SelectionNavigation={
  order:string[];choices:InteractionInspector["choices"]
  members:{id:string;values:InteractionReferences;local?:InteractionReferences;ordered:boolean}[]
}
function focusTargetOptions(choices:InteractionInspector["choices"],owners:readonly string[],field:FocusReference,current?:string){
  const options:Choice<string>[]=[{value:"automatic",label:field===focusInitial?"Source Selected":"Automatic"},
    ...choices.filter(choice=>!owners.includes(choice.id)).map(choice=>({
      value:choice.id,label:choice.eligible?choice.label:choice.label+" (Unavailable)",disabled:!choice.eligible,
      reason:choice.eligible?undefined:"Choose a visible, enabled and focusable element.",
    }))]
  if(current && !options.some(option=>option.value===current))options.push({value:current,label:"Unavailable element",disabled:true})
  return options
}
type ConditionValue=typeof settledMenuCondition|null
type ConditionInspector={value:ConditionValue;local:boolean}
const conditionOptions:Choice<"source"|typeof settledMenuCondition>[]=[
  {value:"source",label:"Source"},{value:settledMenuCondition,label:"Menu Settled"},
]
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
}
const placementOptions=[PlacementMode.Automatic,PlacementMode.Explicit] as const

// Base UI also applies explicit fraction-digit options to untouched fields on
// blur. Keep its parser precise and normalize only a user's accepted edit.
const inputNumberFormat:Intl.NumberFormatOptions={useGrouping:true}
const percentPresentation={scale:100,suffix:"%",description:"Percent"}
const designPixels={scale:1,suffix:"px",description:"Design pixels"}
const fontUnits={scale:1,suffix:"units",description:"Logical font units"}
const buttonImageOptions=():ImageResourceOption[]=>[{value:null,label:"No Image"},...Object.entries(frontendImages)
  .map(([image,info])=>({value:image as ImageId,label:info.label,raster:image as ImageId}))]
const buttonMaskOptions=():ImageResourceOption[]=>[{value:null,label:"No Mask"},...Object.entries(frontendMasks)
  .map(([key,mask])=>({value:key as MaskId,label:mask.label,raster:mask.carrier as ImageId,mask:true}))]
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
type ImageAlignmentField=keyof typeof imageAlignmentPresentation.axes
const imageAlignmentFields=([imageAlignX,imageAlignY] as const).map(field=>({field,...imageAlignmentPresentation.axes[field]}))
function alignmentMatches(matches:(...names:string[])=>boolean){
  return matches(imageAlignmentPresentation.label,imageAlignmentPresentation.section,
    ...imageAlignmentFields.flatMap(axis=>[axis.label,axis.field,...axis.options]))
}
function ImageAlignmentPair({disabled,value,origin,commit,reset}:{
  disabled:boolean;value:(field:ImageAlignmentField)=>number|"mixed"|undefined;origin:(field:ImageAlignmentField)=>string|undefined
  commit:(field:ImageAlignmentField,value:number)=>void;reset:(field:ImageAlignmentField,label:string)=>ReactNode
}){
  return <Field className="property-row property-alignment" aria-label={imageAlignmentPresentation.label}><span>{imageAlignmentPresentation.label}</span>
    <div className="property-alignment-axes">{imageAlignmentFields.map(({field,label,axis,options})=>{
      const effective=value(field)
      return <PropertyChoice key={field} field={field} label={label} rowLabel={axis} value={typeof effective==="number"?effective:null}
        mixed={effective==="mixed"} placeholder="Instance Value" disabled={disabled} origin={origin(field)}
        options={options.map((label,value)=>({label,value}))} commit={next=>commit(field,next)} reset={reset(field,label)}/>
    })}</div></Field>
}
const imageCropGroups=[
  {label:"Crop Origin",axes:["x","y"]},
  {label:"Crop Size",axes:["width","height"]},
] as const
const cropFieldLabels={x:"Crop X",y:"Crop Y",width:"Crop Width",height:"Crop Height"}
type ConstraintField=typeof layoutConstraintX|typeof layoutConstraintY
type ConstraintReading=number|"Mixed"
const constraintAxes=[
  {field:layoutConstraintX,direction:"horizontal",label:"Horizontal Constraint",start:"Left",end:"Right",both:"Left and right",dimension:"width"},
  {field:layoutConstraintY,direction:"vertical",label:"Vertical Constraint",start:"Top",end:"Bottom",both:"Top and bottom",dimension:"height"},
] as const
type ConstraintAxis=typeof constraintAxes[number]
const constraintGuides=[
  {id:"left",field:layoutConstraintX,mode:LayoutConstraint.Start,label:"Left",help:"Keep the left margin. Hold Shift to toggle the left edge.",x1:8,y1:48,x2:25,y2:48},
  {id:"right",field:layoutConstraintX,mode:LayoutConstraint.End,label:"Right",help:"Keep the right margin. Hold Shift to toggle the right edge.",x1:71,y1:48,x2:88,y2:48},
  {id:"top",field:layoutConstraintY,mode:LayoutConstraint.Start,label:"Top",help:"Keep the top margin. Hold Shift to toggle the top edge.",x1:48,y1:8,x2:48,y2:25},
  {id:"bottom",field:layoutConstraintY,mode:LayoutConstraint.End,label:"Bottom",help:"Keep the bottom margin. Hold Shift to toggle the bottom edge.",x1:48,y1:71,x2:48,y2:88},
  {id:"horizontal-center",field:layoutConstraintX,mode:LayoutConstraint.Center,label:"Horizontal center",help:"Keep the horizontal offset from the parent’s center.",x1:48,y1:29,x2:48,y2:67},
  {id:"vertical-center",field:layoutConstraintY,mode:LayoutConstraint.Center,label:"Vertical center",help:"Keep the vertical offset from the parent’s center.",x1:29,y1:48,x2:67,y2:48},
] as const
type ConstraintGuide=typeof constraintGuides[number]

function activeConstraintGuide(guide:ConstraintGuide,value:ConstraintReading){
  return guide.mode===value || value===LayoutConstraint.Opposite && guide.mode!==LayoutConstraint.Center
}

function toggledConstraintGuide(guide:ConstraintGuide,value:ConstraintReading,shift:boolean){
  if(!shift || guide.mode===LayoutConstraint.Center)return guide.mode
  if(value===LayoutConstraint.Opposite)return guide.mode===LayoutConstraint.Start?LayoutConstraint.End:LayoutConstraint.Start
  if((value===LayoutConstraint.Start || value===LayoutConstraint.End) && guide.mode!==value)return LayoutConstraint.Opposite
  return guide.mode
}

function constraintModes(axis:ConstraintAxis){
  return [
    {value:LayoutConstraint.Start,label:axis.start,mark:"start",help:`Keep the ${axis.start.toLowerCase()} margin.`},
    {value:LayoutConstraint.End,label:axis.end,mark:"end",help:`Keep the ${axis.end.toLowerCase()} margin.`},
    {value:LayoutConstraint.Opposite,label:axis.both,mark:"opposite",help:`Resize ${axis.dimension} to keep both margins.`},
    {value:LayoutConstraint.Center,label:"Center",mark:"center",help:`Keep the ${axis.direction} offset from the parent’s center.`},
    {value:LayoutConstraint.Scale,label:"Scale",mark:"scale",help:`Scale ${axis.direction} position and ${axis.dimension} with the parent.`},
  ]
}

function visibleConstraints(matches:(...labels:string[])=>boolean,supports:(field:ConstraintField)=>boolean){
  return constraintAxes.filter(axis=>supports(axis.field) && matches("Constraints",axis.field,axis.label,...constraintModes(axis).map(mode=>mode.label)))
}

function commonConstraint(values:readonly (number|undefined)[]):ConstraintReading {
  const first=values[0]??LayoutConstraint.Start
  return values.some(value=>(value??LayoutConstraint.Start)!==first)?"Mixed":first
}

function ConstraintControls({axes,value,origin,disabled,commit}:{
  axes:ConstraintAxis[];value:(field:ConstraintField)=>ConstraintReading;origin:(field:ConstraintField)=>string|undefined;
  disabled:boolean|((field:ConstraintField)=>boolean);commit:(field:ConstraintField,value:number)=>void;
}){
  const changed=useContext(ModifiedProperties)
  const locked=(field:ConstraintField)=>typeof disabled==="function"?disabled(field):disabled
  const guides=constraintGuides.filter(guide=>axes.some(axis=>axis.field===guide.field))
  function axisState(field:ConstraintField){
    if(!axes.some(axis=>axis.field===field))return undefined
    const reading=value(field)
    return reading==="Mixed"?"mixed":reading
  }
  function activateGuide(guide:ConstraintGuide,shift:boolean){
    const reading=value(guide.field),next=toggledConstraintGuide(guide,reading,shift)
    if(!locked(guide.field) && next!==reading)commit(guide.field,next)
  }
  return <div className="property-constraint-controls">
    <div className="constraint-diagram" role="group" aria-label="Constraint diagram"
      data-constraint-horizontal={axisState(layoutConstraintX)} data-constraint-vertical={axisState(layoutConstraintY)}>
      <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
        <rect className="constraint-parent" x="1" y="1" width="94" height="94" rx="5"/>
        <rect className="constraint-child" x="25" y="25" width="46" height="46" rx="2"/>
        {guides.map(guide=>{
          const {id,field,mode,x1,y1,x2,y2}=guide,reading=value(field)
          const state=reading===LayoutConstraint.Scale && mode!==LayoutConstraint.Center?"scale":activeConstraintGuide(guide,reading)?"selected":"neutral"
          return <line key={id} className="constraint-line" data-guide={id} data-state={state} data-disabled={locked(field)||undefined}
            x1={x1} y1={y1} x2={x2} y2={y2}/>
        })}
      </svg>
      {guides.map(guide=><Tooltip key={guide.id} disableHoverablePopup>
        <TooltipTrigger render={<button type="button" className="constraint-hit" data-guide={guide.id}
          aria-label={guide.label} aria-description={guide.help} aria-pressed={activeConstraintGuide(guide,value(guide.field))}
          disabled={locked(guide.field)} onClick={event=>activateGuide(guide,event.shiftKey)}
          onKeyDown={event=>{
            if(!event.shiftKey || (event.key!==" " && event.key!=="Enter"))return
            event.preventDefault()
            if(!event.repeat)activateGuide(guide,true)
          }}/>}/>
        <TooltipContent>{guide.label}. {guide.help}</TooltipContent>
      </Tooltip>)}
    </div>
    <div className="property-constraint-selects">{axes.map(axis=>{
      const {field,label,direction}=axis,reading=value(field),fieldOrigin=origin(field)
      const current=reading==="Mixed"?null:reading
      const options=constraintModes(axis)
      const selected=options.find(option=>option.value===current)
      return <Field className="property-row property-constraint-choice" key={field} data-property-id={field}
        data-origin={fieldOrigin} data-modified={changed.has(field)}>
        <Select<number> value={current} items={options} disabled={locked(field)} onValueChange={next=>{
          if(next!==null && next!==current)commit(field,next)
        }}>
          <SelectTrigger size="sm" className="constraint-select-trigger" aria-label={label} aria-description={fieldOrigin}
            title={[selected?.label??"Mixed",selected?.help,fieldOrigin].filter(Boolean).join(" · ")}>
            <span className="constraint-mode-icon" data-axis={direction} data-mode={selected?.mark} aria-hidden="true"><span/></span>
            <SelectValue placeholder="Mixed">{selected?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent data-property-options="" className="property-choice-list">
            <SelectGroup>{options.map(option=><SelectItem key={option.value} value={option.value} aria-label={option.label}
              aria-description={option.help} title={option.help}>{option.label}</SelectItem>)}</SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    })}</div>
  </div>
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

function NumericSwitch({field,label,value,mixedNext=true,emptyLabel="Mixed",disabled,problem,commit,reset,origin}:{field:string;label:string;value:boolean|null;mixedNext?:boolean;emptyLabel?:string;
  disabled:boolean;problem?:string|null;commit:(value:number)=>void;reset:ReactNode;origin?:string}) {
  const id=useId(),issueId=id+"-issue"
  const controlRef=useRef<HTMLSpanElement>(null)
  const restoreFocus=useRef(false)
  useLayoutEffect(()=>{
    if(restoreFocus.current && value!==null){
      if(document.activeElement===document.body)controlRef.current?.focus()
      restoreFocus.current=false
    }
  },[value])
  const props={id,ref:controlRef,"aria-label":label,"aria-labelledby":propertyLabelIds(id,label),"aria-describedby":problem?issueId:undefined,disabled:disabled||!!problem}
  return <Field className="property-row property-boolean" data-property-id={field} {...propertyPresentation(reset,origin)}>
    <div className="property-boolean-label">
      <PropertyLabel id={id} term={label}/>
      {value===null && <span className="property-boolean-status">{emptyLabel}</span>}
    </div>
    <div className="property-value-action">
      {reset}
      {value===null?<Checkbox {...props} checked={!mixedNext} indeterminate onCheckedChange={()=>{
        restoreFocus.current=document.activeElement===controlRef.current
        commit(Number(mixedNext))
      }}/>:<Switch {...props} checked={value} onCheckedChange={checked=>commit(Number(checked))}/>}
    </div>
    {problem && <span id={issueId} className="sr-only">{problem}</span>}
  </Field>
}

type SharedOption={id:string;name:string}
export function SharedDesignUses({uses,owners,select}:{
  uses:readonly string[];owners:ReadonlyMap<string,BrowserRow>;select:(element:string)=>void
}){
  const nameCounts=new Map<string,number>()
  const rows=uses.map(id=>{
    const owner=owners.get(id),name=owner?.label??id
    nameCounts.set(name,(nameCounts.get(name)??0)+1)
    return {id,owner,name}
  })
  const labelCounts=new Map<string,number>()
  const results=rows.map(({id,owner,name})=>{
    let label=name
    if((nameCounts.get(name)??0)>1){
      for(let parent=owner?.parent;parent;parent=owners.get(parent)?.parent){
        label=(owners.get(parent)?.label??parent)+" / "+label
      }
    }
    labelCounts.set(label,(labelCounts.get(label)??0)+1)
    return {id,owner,label}
  })
  return <ul aria-label="Shared Design Uses">{results.map(({id,owner,label})=>{
    const text=(labelCounts.get(label)??0)>1?label+" · "+id:label
    return <li key={id}><Button variant="ghost" size="sm" className="h-auto max-w-full whitespace-normal break-words text-left"
      title={text} disabled={!owner?.screen} onClick={()=>select(id)}>{text}</Button></li>
  })}</ul>
}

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
      <ComboboxInput id={id} aria-label={label} placeholder="Search Shared Designs" disabled={disabled}/>
      <ComboboxContent data-property-options=""><ComboboxEmpty>No matching Shared Designs</ComboboxEmpty>
        <ComboboxList>{item=><ComboboxItem key={item.id} value={item}>{item.name}</ComboboxItem>}</ComboboxList>
      </ComboboxContent>
    </Combobox>
  </Field>
}

type SurfaceValues=Pick<SharedValues,ImageSurfaceField|"image.fit"|"image.address">
type SurfaceValue=number|Rgba8|ResourceValue
export type SurfaceItem={fields:SurfaceValues;radiusLimit:number;polygon?:boolean;button?:boolean;requiresBackground?:boolean}
const surfaceChoices={
  "surface.fill":["Transparent","Solid","Image"],
  "surface.strokePosition":["Inside","Center","Outside"],
  "surface.borderStyle":["Solid","Dashed","Dotted"],
  "surface.corner":["Square","Rounded"],
} as const

export type VisualStateSource={kind:VisualStateKind;fields:Record<string,unknown>}
type StateColour=StateField<ButtonColourField>
type StateOpacity=StateField<"surface.opacity">
const visualPaintLabels:Record<ButtonColourField,string>={"text.color":"Text Colour","text.backgroundColor":"Text Background Colour",
  "text.shadowColor":"Text Shadow Colour","text.outlineColor":"Text Outline Colour","image.tint":"Image Tint",
  "surface.color":"Fill Colour","surface.borderColor":"Border Colour"}
const paintDependencies:Partial<Record<ButtonColourField,string>>={"text.backgroundColor":"text.background","text.shadowColor":"text.shadowOffset",
  "text.outlineColor":"text.outlineWidth","surface.color":"surface.fill","surface.borderColor":"surface.border"}
function VisualStateRows({sources,search,disabled,drafts,remember,previewColour,previewNumber,commitColour,commitNumber,origin,reset}:{
  sources:VisualStateSource[];search:string;disabled:boolean;drafts:Record<string,string>;remember:(key:string,value?:string)=>void;
  previewColour:(field:StateColour,value:Rgba8|null)=>void;previewNumber:(field:StateOpacity,value:number|null)=>void;
  commitColour:(field:StateColour,value:Rgba8)=>void;commitNumber:(field:StateOpacity,value:number)=>void;
  origin:(field:StateColour|StateOpacity)=>string|undefined;reset:(field:StateColour|StateOpacity,label:string)=>ReactNode;
}){
  const [sample,setSample]=useState<AppearanceSample>("normal")
  if(!sources.length)return null
  const colours=visualStateColours(sources[0].kind).filter(base=>sources.every(({kind,fields})=>{
    const dependency=paintDependencies[base]
    return visualStateColours(kind).includes(base) && Array.isArray(fields[base]) && (!dependency || Number(fields[dependency])>0)
  }))
  const matches=(...words:string[])=>matchesPropertySearch(search,"Appearance States",...words)
  if(!matches("State","Opacity",...appearanceSamples.map(item=>item.label),...colours.flatMap(base=>[base,visualPaintLabels[base]])))return null
  const name=appearanceSamples.find(item=>item.id===sample)!.label
  const opacities=sources.map(({fields})=>resolveSampleField(1,surfaceOpacity,fields as Record<string,number>,sample))
  const mixedOpacity=opacities.some(value=>value!==opacities[0])
  return <FieldGroup className="gap-2">
    <PropertyChoice field="inspection.appearanceState" label="State" value={sample}
      options={appearanceSamples.map(({id,label})=>({value:id,label}))} commit={setSample} reset={null} disabled={false}/>
    {sample==="normal"?<FieldDescription>Edit Normal styling in Appearance and Effects.</FieldDescription>:<>
      {colours.map(base=>{
        const field=stateField(sample,base),label=name+" "+visualPaintLabels[base]
        if(!matches(label,base,field))return null
        const values=sources.map(({fields})=>resolveSampleField(fields[base] as Rgba8,base,fields as AppearanceValues,sample))
        const mixed=values.some(value=>colourHex(value)!==colourHex(values[0]))
        return <PropertyColour key={field} field={field} label={label} value={values[0]} mixed={mixed}
          origin={origin(field)??"Inherited"} disabled={disabled} drafts={drafts} setDraft={remember} reset={reset(field,label)}
          preview={value=>previewColour(field,value)} commit={value=>commitColour(field,value)}/>
      })}
      {matches("Opacity",name+" Opacity",stateField(sample,surfaceOpacity)) && <PropertyNumberField field={stateField(sample,surfaceOpacity)}
        label={name+" Opacity"} value={mixedOpacity?null:opacities[0]} mixed={mixedOpacity} disabled={disabled} spec={buttonNumbers[surfaceOpacity]}
        presentation={percentPresentation} origin={origin(stateField(sample,surfaceOpacity))??"Inherited"} partial={drafts[stateField(sample,surfaceOpacity)]}
        remember={text=>remember(stateField(sample,surfaceOpacity),text)} preview={value=>previewNumber(stateField(sample,surfaceOpacity),value)}
        commit={value=>commitNumber(stateField(sample,surfaceOpacity),value)} resetControl={reset(stateField(sample,surfaceOpacity),name+" Opacity")}/>}
    </>}
  </FieldGroup>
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
    const options=buttonImageOptions().map(item=>({...item,error:affected.map(({fields,polygon,button,requiresBackground})=>
      button?requiresBackground && !item.value?"Choose another Fill Style before removing the Background Image.":null:
      fields["surface.fill"]===2 || polygon && fields[textureAddress]===TextureAddress.Wrap?surfaceBackingError(item.value as ImageId|null,fields):null).find(Boolean)}))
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
  if((field===surfaceRadius || isCornerRadius(field)) && items.some(({fields})=>!fields[surfaceCorner]))return null
  if(field===surfaceRadius || isCornerRadius(field) || field==="surface.borderWidth"){
    const spec=elementNumbers(mainLogo)[field]
    const readings=items.map(({fields})=>isCornerRadius(field)?effectiveCorner(fields[field],fields[surfaceRadius]??0):fields[field]??(field===surfaceRadius?0:1))
    const differs=readings.some(value=>value!==readings[0])
    const max=field!=="surface.borderWidth"?Math.min(spec.max,...affected.map(item=>item.radiusLimit)):spec.max
    return <PropertyNumberField field={field} label={label} value={differs?null:readings[0]}
      mixed={differs} commitUnchanged={isCornerRadius(field) && items.some(item=>(item.fields[field]??-1)===-1)} spec={{...spec,max}} step={0.25} presentation={designPixels} origin={origin}
      disabled={disabled} partial={drafts[field]} remember={value=>remember(field,value)} resetControl={reset}
      preview={value=>preview(value??undefined)} commit={commit}/>
  }
  const options=surfaceChoices[field].map((label,value)=>{
    const error=field==="surface.fill" && value===2?affected.map(({fields,button})=>surfaceBackingError(fields[frameTexture]??null,button?{}:fields)).find(Boolean):
      field===surfaceCorner && value===1 && affected.some(item=>requiredRadius(true,item.fields[surfaceRadius]??0,item.fields)>item.radiusLimit)
        ?"Corner Radius must fit within half the shorter side.":null
    return {label,value,disabled:!!error,reason:error??undefined}
  })
  return <PropertyChoice field={field} label={label} value={mixed?null:first[field]??0} mixed={mixed}
    options={options} disabled={disabled} origin={origin} commit={commit} reset={reset}/>
}

const fontAxes=[
  {field:"text.weight",label:"Font Weight",kind:"weight"},
  {field:"text.style",label:"Font Style",kind:"slope"},
] as const
function FontVariants({faces,selected,original,axes=fontAxes,sample="normal",disabled,origin,commit,reset}:{
  faces:readonly StudioFontFace[];selected?:StudioFontFace;original?:StudioFontFace;axes?:readonly (typeof fontAxes)[number][];
  sample?:AppearanceSample;disabled:boolean;origin?:string;commit:(face:FontFaceId)=>void;
  reset:(label:string,target:StudioFontFace|undefined,kind:"weight"|"slope")=>ReactNode;
}){
  const stateLabel=appearanceSamples.find(state=>state.id===sample)!.label
  return axes.map(axis=>{
    const label=sample==="normal"?axis.label:stateLabel+" "+axis.label
    const siblings=selected?exactFontVariants(faces,selected,axis.kind):[]
    const target=original && siblings.find(face=>face[axis.kind]===original[axis.kind] &&
      face.id!==selected?.id && face.family===original.family && face.widthClass===original.widthClass)
    return <PropertyChoice key={axis.field} field={sample==="normal"?axis.field:stateField(sample,axis.field)} rowLabel={axis.kind==="weight"?"Weight":"Style"}
      label={label} value={selected?.id??null} placeholder="Choose a Font Family" origin={origin}
      options={siblings.map(face=>({value:face.id,label:axis.kind==="weight"?formatStudioNumber(face.weight):face.slope}))}
      disabled={disabled || !selected} commit={commit} reset={reset(label,target,axis.kind)}/>
  })
}

export function SharedDesignProperties({keyboardCells,visualSources,paint,design,definition,sourceStyles,captionContent,polygonUses,frameTint,headingUse,shadowValues,alignmentUses,captionPositions,positionSources,sizeUsers,artworkPreview,captionSources,captionPaddingSizes,containerUsers,constraintUsers,layoutDrafts,rememberLayout,installation,fonts,effectiveFace,effectiveSizes,resetFaces,mixedFaces,disabled,edit,preview,uses,leave,resourceError,buttonImageError,linkedArtworkLayout,linkedArtworkGaps,linkedTints,cropReading,imageReading,inheritedResources,samplingError,uvWrap,cropLimit,surfaceUses,limitUsers,captionMetricError,numericPreview,sample,setSample}:{
  keyboardCells?:boolean;
  visualSources:VisualStateSource[];
  sourceStyles?:{numeric:Record<string,number>;colour:AppearanceValues;local:Record<string,number>;
    geometryLocked:(field:string)=>boolean;measureBackdrop:(values:Record<string,number>)=>LayoutSize|undefined};
  captionContent:{language:string;ready:boolean;resources:Readonly<Record<string,string>>;
    uses:CaptionValues[];validate:(field:CaptionWordingField,value:string)=>string|null};
  paint?:SelectionPaint;polygonUses:(field:PolygonField)=>PolygonContext[];frameTint:Rgba8;
  layoutDrafts:Record<string,string>;rememberLayout:(field:string,value?:string)=>void;
  design:string;definition:SharedDesign;headingUse:boolean;shadowValues?:Record<string,number>;alignmentUses:Record<string,number>[];containerUsers:LayoutInspectorOwner[];installation:string;fonts?:readonly StudioFontFace[];
  constraintUsers:{inFlow:boolean}[];
  captionPositions?:MenuGeometry[];positionSources?:Record<string,number>[];
  sizeUsers:(LayoutSize & {sizing:SizingMode;limits:ReturnType<typeof imageSizeBounds>;minimum:number;fixedWidth:number;fixedHeight:number;inheritsSizing:boolean;inheritsWidth:boolean;inheritsHeight:boolean})[];
  effectiveFace?:FontFaceId;effectiveSizes:number[];resetFaces:FontFaceId[];mixedFaces:boolean;captionSources:Record<string,number>[];
  disabled:boolean;edit:(command:EditCommand)=>Promise<boolean>;
  sample:AppearanceSample;setSample:(sample:AppearanceSample)=>void;
  resourceError:(field:"image.source"|"image.mask",value:ResourceValue)=>string|null;
  inheritedResources:(field:"image.mask"|"image.source")=>ResourceValue[];
  linkedArtworkLayout:number[];linkedArtworkGaps:number[];linkedTints:Rgba8[];cropReading:(axis:keyof ImageCrop)=>number|"Mixed"|"Instance Value";imageReading:(field:string)=>number|"Mixed"|"Instance Value";
  buttonImageError:(field:ButtonResourceField,image:ResourceValue)=>string|null;
  samplingError:(mode:"tileError"|"wrapError"|"clampError")=>string|null;uvWrap:(field:string)=>boolean;
  artworkPreview?:{field:string;image:ImageId|null};
  captionPaddingSizes:(LayoutSize|undefined)[];numericPreview?:{field:string;value:number};
  cropLimit:(axis:keyof ImageCrop)=>number;surfaceUses:(field:ImageSurfaceField)=>SurfaceItem[];
  limitUsers:(field:keyof typeof imageSizeLimits)=>Record<string,number>[];
  captionMetricError:(field:string,value:number|undefined)=>string|null;
  preview:(field:string,value:number|string|Rgba8|null|undefined)=>void;uses:ReactNode;leave?:()=>void;
}){
  const nameId=useId()
  const name=layoutDrafts["core.name"]
  const setName=(text:string|undefined)=>rememberLayout("core.name",text)
  const nameComposition=useCompositionBlur()
  const invalidName=name!==undefined && !validInstanceName(name)
  const [showUses,setShowUses]=useState(false)
  const [openSourceGroups,setOpenSourceGroups]=useState<string[]>([])
  const [fontOpen,setFontOpen]=useState(false)
  const [query,setQuery]=useState("")
  const search=query.trim().toLowerCase()
  const paintSample=definition.kind==="button-caption"?sample:"normal"
  const groups=paint?.groups(paintSample,search)??[]
  const paintRows=useCaptionPaintRows(search)
  const matches=(...names:string[])=>matchesPropertySearch(search,...names)

  const drafts=layoutDrafts,remember=rememberLayout
  const definitionLayout=definition.kind==="container"?containerElementNumbers():undefined
  const faceField=sample==="normal"?textFace:stateField(sample,textFace)
  const sizeField=sample==="normal"?textSize:stateField(sample,textSize)
  const linkedButtonArtwork=linkedArtworkLayout.length>0
  const sampleLabel=appearanceSamples.find(state=>state.id===sample)!.label
  const faceLabel=sample==="normal"?"Font Family":sampleLabel+" Font Family"
  const selectedFace=fonts?.find(face=>face.id===effectiveFace)
  const sharedSize=effectiveSizes.length===1?effectiveSizes[0]:undefined
  const defaults=(fonts??[]).filter(face=>resetFaces.includes(face.id))
  const sizeLabel=sample==="normal"?"Font Size":sampleLabel+" Font Size"
  const captionDefinition=definition.kind==="caption" || definition.kind==="button-caption"?definition:undefined
  function sharedContent() {
    if(!captionDefinition)return null
    const {language,ready,resources,uses,validate}=captionContent
    const saved={...captionDefinition.fields,...captionDefinition.content?.["text.caption"]?.translations[language]?.values}
    const baseline={...captionDefinition.baseline,...captionDefinition.baselineContent?.["text.caption"]?.translations[language]?.values}
    function reading(field:CaptionWordingField) {
      if(saved[field]!==undefined)return {value:saved[field],mixed:false}
      const options=new Set(uses.map(values=>values[field]??""))
      return {value:options.size>1?undefined:Array.from(options)[0],mixed:options.size>1}
    }
    function restore(field:CaptionWordingField,label:string) {
      if(saved[field]===baseline[field])return null
      return <PropertyReset label={`Reset ${label} to Creation Defaults`} disabled={disabled || !ready}
        reset={()=>{remember(field+"@"+language,undefined);preview(field,undefined);void edit({command:"shared-reset",design,field,language})}}/>
    }
    const set=(field:CaptionWordingField,value:string)=>edit({command:"shared-set",design,field,value,language})
    const source=(field:CaptionWordingField)=>saved[field]!==undefined?"Shared Design":"Instance Value"
    const visible=(field:CaptionWordingField,label:string)=>matches("Content",field,label)
    const text=(field:CaptionContentField,label:string)=>{
      if(!visible(field,label))return null
      const {value,mixed}=reading(field),key=field+"@"+language
      return <CaptionText key={key} field={field} label={label} value={value??""} stored={saved[field]!==undefined}
        origin={source(field)} mixed={mixed} partial={drafts[key]} disabled={disabled || !ready}
        validate={value=>validate(field,value)} remember={value=>remember(key,value)}
        preview={value=>preview(field,value??undefined)} commit={value=>set(field,value)} reset={restore(field,label)}/>
    }
    const key=reading("text.key")
    const resource=visible("text.key","Game Text Resource") && <CaptionResource
      value={key.value??""} mixed={key.mixed} origin={source("text.key")} resources={resources}
      unavailable={!!key.value && !Object.hasOwn(resources,key.value)} disabled={disabled || !ready}
      validate={value=>validate("text.key",value)} commit={value=>void set("text.key",value)} reset={restore("text.key","Game Text Resource")}/>
    const literal=text("text.literal","Text"),formatted=text("text.formatted","Formatted Text"),fallback=text("text.fallback","Fallback Text")
    if(!resource && !literal && !formatted && !fallback)return null
    return <InspectorSection label="Content" search={search}>
      {resource}{fallback}{literal}{formatted}
    </InspectorSection>
  }
  function sourceProperties(style:SourceStyleDesign){
    if(!sourceStyles)return null
    const {numeric,colour,local}=sourceStyles
    const info=sourceStyleKinds[style.kind]
    const spec=elementNumbers(info.owner)??{}
    const saved=style.fields
    const effective={...numeric}
    for(const [key,value] of Object.entries(saved))if(typeof value==="number")effective[key]=value
    const origin=(field:SourceStyleField)=>saved[field]===undefined?"Original":"Shared Design"
    function change(field:SourceStyleField,value:number|Rgba8){void edit({command:"shared-set",design,field,value})}
    function validateCursor(key:SourceStyleNumber,value:number){
      if(style.kind!=="cursor")return null
      for(const target of [{...effective,[key]:value},{...effective,[key]:value,...local}]){
        for(const [axis,length] of [["X","Width"],["Y","Height"]] as const){
          const dim=length==="Width"?"sp.cursor.width":"sp.cursor.height"
          if(target[`sp.cursor.hot${axis}`]>target[dim])return `Hotspot ${axis} must fit within Cursor ${length}.`
          const lower=target[`layout.min${length}`],upper=target[`layout.max${length}`]
          if(lower>upper)return `Min ${length} must be at most Max ${length}.`
          if(key===dim && (target[dim]<lower || target[dim]>upper))return `${length} must fit within its size limits.`
        }
      }
      return null
    }
    const groups=new Map<string,ReactNode[]>()
    const titles:Record<string,string>={"motion.style":"Animation Style","surface.opacity":"Opacity","sp.highlight.fade":"Highlight Fade",
      "sp.highlight.fill":"Fill Colour","highlight.shadow":"Shadow Visible","surface.shadowOffsetX":"Shadow X Offset",
      "surface.shadowOffsetY":"Shadow Y Offset","surface.shadowColor":"Shadow Colour","layout.minWidth":"Min Width",
      "layout.maxWidth":"Max Width","layout.minHeight":"Min Height","layout.maxHeight":"Max Height"}
    for(const [key,{label}] of [...backdropMotionFields,...highlightMotionFields,...Object.entries(backdropColours),
      ...Object.entries(cursorGeometryPresentation.size.fields),...Object.entries(cursorGeometryPresentation.hotspot.fields)])titles[key]=label
    if(mapFields[info.owner]){
      const {numbers,colours}=mapControls(info.owner,matches)
      return <>{numbers.length>0 && <InspectorSection label="Layout" search={search}>{numbers.map(([field,spec])=><MapNumber key={field}
        field={field} owner={info.owner} values={effective} local={local} spec={spec} disabled={disabled} origin={origin(field)}
        partial={drafts[field]} remember={next=>remember(field,next)} preview={next=>preview(field,next??undefined)}
        commit={next=>change(field,next)} reset={reset(field,spec.label)}/>)}</InspectorSection>}
        {colours.length>0 && <InspectorSection label="Appearance" search={search}>{colours.map(field=>{
          const {label,original}=mapLayout.colours[field]
          return <PropertyColour key={field} field={field} label={label} value={saved[field]??colour[field]??original as unknown as Rgba8}
            disabled={disabled} origin={origin(field)} drafts={drafts} setDraft={remember} preview={next=>preview(field,next??undefined)}
            commit={next=>change(field,next)} reset={reset(field,label)}/>
        })}</InspectorSection>}</>
    }
    if(style.kind==="key-binding-table"){
      const fields=(Object.keys(keyboardLayout.fields) as KeyboardField[]).filter(field=>
        matches("Layout",field,keyboardLayout.fields[field].label,sourceGeometryGroup(keyboardGeometryGroups,field)?.label??""))
      const colours=(Object.keys(keyboardLayout.colours) as KeyboardColour[]).filter(field=>matches("Appearance",field,keyboardLayout.colours[field].label))
      return <>{fields.length>0 && <InspectorSection label="Layout" search={search}><KeyboardGeometryFields fields={fields} render={field=>{
        const spec=keyboardLayout.fields[field]
        return <PropertyNumberField key={field} field={field} label={spec.label} spec={spec} step={spec.step} value={effective[field]??spec.original}
          presentation={field==="sp.bindings.flash"?{scale:1,suffix:"ms",description:"milliseconds"}:designPixels} disabled={disabled} origin={origin(field)}
          partial={drafts[field]} remember={next=>remember(field,next)} preview={next=>preview(field,next??undefined)}
          validate={next=>keyboardLayoutError({...effective,[field]:next})??keyboardLayoutError({...effective,[field]:next,...local})??null}
          commit={next=>change(field,next)} resetControl={reset(field,spec.label)}/>
      }}/></InspectorSection>}{colours.length>0 && <InspectorSection label="Appearance" search={search}>{colours.map(field=>
        <PropertyColour key={field} field={field} label={keyboardLayout.colours[field].label}
          value={saved[field]??colour[field]??keyboardLayout.colours[field].original as unknown as Rgba8} disabled={disabled} origin={origin(field)}
          drafts={drafts} setDraft={remember} preview={next=>preview(field,next??undefined)} commit={next=>change(field,next)}
          reset={reset(field,keyboardLayout.colours[field].label)}/>)}</InspectorSection>}</>
    }
    if(style.kind==="slider"){
      const numbers=Object.fromEntries(Object.entries(saved).filter((entry):entry is [string,number]=>typeof entry[1]==="number"))
      const segments=barField(numbers,"meter.presentation")===0
      const fields=(Object.keys(barLayout.fields) as MeterField[]).filter(field=>field!==meterShadowOffset &&
        (segments || !segmentOnly(field)) && matches("Geometry",field,barLayout.fields[field].label,
          ...(segments && isMeterHeight(field)?[meterHeightLabel]:[])))
      const paints=(Object.keys(barLayout.colours) as BarColour[]).filter(field=>field!==meterShadowColour && matches("Appearance",field,barLayout.colours[field].label))
      const showShadowOffset=matches("Appearance",meterShadowLabel,meterShadowOffset,barLayout.fields[meterShadowOffset].label)
      const showShadowColour=matches("Appearance",meterShadowLabel,meterShadowColour,barLayout.colours[meterShadowColour].label)
      const artwork=(Object.keys(barLayout.images) as MeterImage[]).filter(key=>matches("Image Resource",key,barLayout.images[key]))
      const paintValue=(field:BarColour)=>saved[field]??colour[field]??barLayout.colours[field].original as unknown as Rgba8
      const paint=(field:BarColour)=><PropertyColour key={field} field={field} label={barLayout.colours[field].label}
        value={paintValue(field)} origin={origin(field)} disabled={disabled} drafts={drafts} setDraft={remember}
        preview={next=>preview(field,next??undefined)} commit={next=>change(field,next)} reset={reset(field,barLayout.colours[field].label)}/>
      const fieldControl=(field:MeterField)=>{
        const spec=barLayout.fields[field],value=barField(numbers,field),label=spec.label
        if("labels" in spec)return <PropertyChoice key={field} field={field} label={label} value={value}
          options={spec.labels.map((label,i)=>{
            const issue=barError(barChange(numbers,field,i))
            return {value:i,label,disabled:!!issue,reason:issue??undefined}
          })} disabled={disabled} origin={origin(field)}
          commit={next=>change(field,next)} reset={reset(field,label)}/>
        return <PropertyNumberField key={field} field={field} label={label} value={value} spec={spec} disabled={disabled}
          partial={drafts[field]} remember={next=>remember(field,next)} preview={next=>preview(field,next??undefined)}
          presentation={field==="sp.bars.count"?undefined:designPixels} step={field==="sp.bars.count"?1:0.1}
          validate={next=>barError(barChange(numbers,field,next))} commit={next=>change(field,next)} resetControl={reset(field,label)}/>
      }
      return <>{fields.length>0 && <InspectorSection label="Geometry" search={search}>
        <MeterGeometryFields fields={fields} segments={segments} render={fieldControl}/>
        </InspectorSection>}
        {(paints.length>0 || showShadowOffset || showShadowColour) && <InspectorSection label="Appearance" search={search}>
          {paints.map(paint)}{(showShadowOffset || showShadowColour) && <MeterShadow search={search}
            offset={barField(numbers,meterShadowOffset)} colour={paintValue(meterShadowColour)}>
            {showShadowOffset && fieldControl(meterShadowOffset)}{showShadowColour && paint(meterShadowColour)}
          </MeterShadow>}
        </InspectorSection>}
        {artwork.length>0 && <InspectorSection label="Image Resource" search={search}>{artwork.map(field=>
          <ImageResourcePicker key={field} field={field} label={barLayout.images[field]} identity={installation}
            value={saved[field]??null} items={buttonImageOptions()} disabled={disabled} preview={value=>preview(field,value)}
            commit={value=>edit({command:"shared-set",design,field,value})} reset={reset(field,barLayout.images[field])}/>)}</InspectorSection>}</>
    }
    if(style.kind==="skin-list" || style.kind==="skin-scrollbar" || style.kind==="player-preview" || style.kind==="skin-scroll-up" || style.kind==="skin-scroll-down"){
      const section=style.kind==="player-preview"?"Preview":"Layout"
      const specs=style.kind==="skin-list"?skinLayout.fields:style.kind==="player-preview"?skinLayout.camera:{}
      const numbers=(Object.entries(specs) as [SkinCameraField|SkinListField,typeof skinLayout.fields["sp.skin.rows"] |
        typeof skinLayout.camera["sp.skin.preview.fov"]][]).filter(([key,spec])=>
        matches(section,key,spec.label,sourceGeometryGroup(skinGeometryGroups,key)?.label??""))
      const paints=(Object.keys(skinLayout.colours) as SkinColour[]).filter(key=>info.fields.includes(key) && matches("Appearance",key,skinLayout.colours[key].label))
      const refs=info.fields.filter(isSkinResource).filter(field=>matches("Resources",field,skinLayout.resources[field].label))
      return <>{numbers.length>0 && <InspectorSection label={section} search={search}>
        <SourceGeometryFields items={numbers} groups={skinGeometryGroups} render={(field,spec)=>
        field==="sp.skin.preview.clip"?<NumericSwitch key={field} field={field} label={spec.label} value={effective[field]===1} origin={origin(field)}
          disabled={disabled} commit={next=>change(field,next)} reset={reset(field,spec.label)}/>:
        <PropertyNumberField key={field} field={field} label={spec.label} value={effective[field]??spec.original} spec={spec} disabled={disabled}
          partial={drafts[field]} remember={next=>remember(field,next)} preview={next=>preview(field,next??undefined)} origin={origin(field)}
          presentation={skinPresentation(field)} step={spec.step} validate={style.kind==="skin-list"?next=>
            skinLayoutError({...effective,[field]:next})??skinLayoutError({...effective,[field]:next,...local})??null:undefined}
          commit={next=>change(field,next)} resetControl={reset(field,spec.label)}/>}/></InspectorSection>}
        {refs.length>0 && <InspectorSection label="Resources" search={search}>{refs.map(field=><SkinResourcePicker key={field} identity={installation}
          field={field} value={saved[field]??skinLayout.resources[field].original} disabled={disabled} preview={next=>preview(field,next)}
          commit={next=>void edit({command:"shared-set",design,field,value:next})} reset={reset(field,skinLayout.resources[field].label)}/>)}</InspectorSection>}
        {paints.length>0 && <InspectorSection label="Appearance" search={search}>{paints.map(field=><PropertyColour key={field}
          field={field} label={skinLayout.colours[field].label} value={saved[field]??colour[field]??skinLayout.colours[field].original as unknown as Rgba8}
          origin={origin(field)} disabled={disabled} drafts={drafts} setDraft={remember} preview={next=>preview(field,next??undefined)}
          commit={next=>change(field,next)} reset={reset(field,skinLayout.colours[field].label)}/>)}</InspectorSection>}</>
    }
    if(style.kind==="radio-station"){
      return <InspectorSection label="Station Artwork" search={search}>
        {(["image.source","image.mask"] as const).map(field=>{
          const label=field==="image.source"?"Station Image":"Mask"
          const items=field==="image.source"?[{value:null,label:"Instance Source"},...buttonImageOptions().slice(1)]:buttonMaskOptions()
          const sources=saved[field]===undefined?[...new Set(inheritedResources(field))]:[]
          return matches("Station Artwork",label,field) && <ImageResourcePicker key={field} field={field} label={label}
            identity={installation} value={saved[field]} inheritedLabel={sources.length>1?"Mixed":items.find(item=>item.value===sources[0])?.label}
            items={items.map(item=>({...item,error:resourceError(field,item.value)}))}
            disabled={disabled} preview={value=>preview(field,value)} commit={value=>edit({command:"shared-set",design,field,value})}
            reset={reset(field,label)}/>
        })}
        {matches("Station Artwork","Selected Image",selectedStationArt) && <ImageResourcePicker field={selectedStationArt} label="Selected Image"
          identity={installation} value={saved[selectedStationArt]??null} items={selectedStationOptions()} disabled={disabled}
          preview={value=>preview(selectedStationArt,value)} commit={value=>edit({command:"shared-set",design,field:selectedStationArt,value})}
          reset={reset(selectedStationArt,"Selected Image")}/>}
        {stationTints.map((field,i)=>{
          const label=i?"Selected Image Tint":"Image Tint"
          return matches("Appearance",label,field) && <PropertyColour key={field} field={field} label={label}
            value={saved[field]??colour[field]??[255,255,255,255]} origin={origin(field)} disabled={disabled}
            drafts={drafts} setDraft={remember} preview={value=>preview(field,value??undefined)} commit={value=>change(field,value)}
            reset={reset(field,label)}/>
        })}
        <StationGeometry search={search} render={field=>{
          const spec=radioLayout.stationLayout[field]
          return <PropertyNumberField key={field} field={field} label={spec.label} value={effective[field]} spec={spec}
            origin={origin(field)} disabled={disabled} partial={drafts[field]} remember={next=>remember(field,next)}
            presentation={designPixels} preview={next=>preview(field,next??undefined)} commit={next=>change(field,next)} resetControl={reset(field,spec.label)}/>
        }}/>
        {matches("Position","Rotation",imageRotation) && <PropertyNumberField field={imageRotation} label="Rotation" value={effective[imageRotation]}
          spec={spec[imageRotation]} disabled={disabled} presentation={degrees} origin={origin(imageRotation)} partial={drafts[imageRotation]}
          remember={next=>remember(imageRotation,next)} preview={next=>preview(imageRotation,next??undefined)}
          commit={next=>change(imageRotation,next)} resetControl={reset(imageRotation,"Rotation")}/>}
        {([imageFlipX,imageFlipY] as const).map(field=>{
          const label=field===imageFlipX?"Flip Horizontally":"Flip Vertically"
          return matches("Position",field,label) && <NumericSwitch key={field} field={field} label={label} value={effective[field]===1} origin={origin(field)}
            disabled={disabled} commit={next=>change(field,next)} reset={reset(field,label)}/>
        })}
      </InspectorSection>
    }
    if(style.kind==="backdrop"){
      const measured=sourceStyles.measureBackdrop(effective)
      const fixed=effective["layout.sizing"]===SizingMode.Fixed
      const locked=(field:string)=>disabled || sourceStyles.geometryLocked(field)
      const visible=(label:string,...fields:string[])=>matches(label,...fields)
      function number(field:SourceStyleNumber,label:string,marker?:string){
        return <PropertyNumberField key={field} field={field} label={label} marker={marker} value={effective[field]} spec={spec[field]}
          origin={origin(field)} presentation={field===imageRotation?degrees:designPixels} disabled={locked(field)}
          validate={value=>{
            for(const target of [effective,{...effective,...local}]){
              if(isImageSizeLimit(field)){const message=sizeLimitError(target,field,value);if(message)return message}
              if(field==="layout.width" || field==="layout.height"){
                const axis=field==="layout.width"?"Width":"Height"
                if(value<target[`layout.min${axis}`] || value>target[`layout.max${axis}`])return axis+" must fit within its size limits."
              }
            }
            return null
          }}
          partial={drafts[field]} remember={text=>remember(field,text)} preview={v=>preview(field,v??undefined)}
          commit={v=>change(field,v)} resetControl={reset(field,label)}/>
      }
      const position:ReactNode[]=[]
      if(visible("Position","Location","X","Y","layout.x","layout.y"))position.push(<PropertyPair key="location" label="Location"
        cells={([{field:"layout.x",label:"X",marker:"X"},{field:"layout.y",label:"Y",marker:"Y"}] as const)
          .map(cell=>({...cell,value:effective[cell.field],editable:true}))}
        renderInput={cell=>number(cell.field as "layout.x"|"layout.y",cell.label,cell.marker)}/>)
      if(visible("Position",imageRotation,"Rotation"))position.push(number(imageRotation,"Rotation"))
      for(const [field,label] of [[imageFlipX,"Flip Horizontally"],[imageFlipY,"Flip Vertically"]] as const)
        if(visible("Position",label,field))position.push(<NumericSwitch key={field} field={field} label={label} value={effective[field]===1}
          origin={origin(field)} disabled={locked(field)} commit={v=>change(field,v)} reset={reset(field,label)}/>)
      if(position.length)groups.set("Position",position)
      const constraints=visibleConstraints(matches,field=>!!spec[field])
      if(constraints.length)groups.set("Constraints",[<ConstraintControls key="constraints" axes={constraints}
        value={field=>saved[field]??LayoutConstraint.Start} disabled={locked}
        origin={field=>saved[field]===undefined?undefined:"Shared Design"} commit={(field,value)=>change(field,value)}/>])
      const layout:ReactNode[]=[]
      if(visible("Layout","Sizing","layout.sizing","Fixed","Content"))layout.push(<PropertyChoice key="sizing" field="layout.sizing"
        label="Sizing" value={effective["layout.sizing"]} options={[{label:"Content",value:SizingMode.Content},{label:"Fixed",value:SizingMode.Fixed}]}
        origin={origin("layout.sizing")} disabled={locked("layout.sizing")} commit={v=>change("layout.sizing",v)} reset={reset("layout.sizing","Sizing")}/>)
      if(visible("Layout","Size","Width","Height","layout.width","layout.height"))layout.push(<PropertyPair key="size" label="Size" missing="Unavailable"
        cells={([{field:"layout.width",label:"Width",marker:"W",axis:"width"},{field:"layout.height",label:"Height",marker:"H",axis:"height"}] as const)
          .map(cell=>({...cell,value:fixed?effective[cell.field]:measured?.[cell.axis]??null,editable:fixed}))}
        renderInput={cell=>number(cell.field as "layout.width"|"layout.height",cell.label,cell.marker)}/>)
      if(fixed)for(const {kind,label,fields} of sizeLimitGroups){
        if(!visible("Layout",label,...fields.flatMap(item=>[item.field,item.label])))continue
        layout.push(<div key={kind} className="property-axes">
          {fields.map(item=>number(item.field,item.label,item.axis==="width"?"W":"H"))}
        </div>)
      }
      if(visible("Layout",imageOverflow,"Overflow","Visible","Clip"))layout.push(<PropertyChoice key="overflow" field={imageOverflow}
        label="Overflow" value={effective[imageOverflow]} origin={origin(imageOverflow)} disabled={locked(imageOverflow)} options={overflowChoices}
        commit={v=>change(imageOverflow,v)} reset={reset(imageOverflow,"Overflow")}/>)
      if(visible("Layout","Padding","Sides","Axes","Padding Horizontal","Padding Vertical",...Object.values(paddingFields),
          ...Object.keys(paddingFields).map(edge=>"Padding "+edge)))layout.push(<SpacingEdges key="padding" label="Padding"
        owners={[{values:effective,specs:spec,size:measured,preview:numericPreview?Object.fromEntries(
          (isPaddingField(numericPreview.field)?[numericPreview.field]:paddingAxisFields(numericPreview.field)).map(f=>[f,numericPreview.value])):{}}]}
        search={search} drafts={drafts} disabled={disabled || Object.values(paddingFields).some(sourceStyles.geometryLocked)}
        remember={remember} preview={(field,v)=>preview(field,v??undefined)} pair={fields=>void edit({command:"shared-set-fields",design,fields})}
        number={(field,label,caption)=>isPaddingField(field)?number(field,label,caption):null}/>)
      if(layout.length)groups.set("Layout",layout)
    }
    if(style.kind==="cursor"){
      for(const [group,cells] of [[cursorGeometryPresentation.size,cursorAxes(cursorGeometryPresentation.size.fields)],
        [cursorGeometryPresentation.hotspot,cursorAxes(cursorGeometryPresentation.hotspot.fields)]] as const){
        if(!matches(group.section,group.label,...cells.flatMap(cell=>[cell.label,cell.field])))continue
        const rows=groups.get(group.section)??[]
        rows.push(<div key={group.label} className="property-axes">{cells.map(({field,label})=><PropertyNumberField key={field} field={field}
            label={label} spec={spec[field]} value={effective[field]} origin={origin(field)}
            presentation={{...designPixels,description:group.space}} disabled={disabled} validate={v=>validateCursor(field,v)}
            partial={drafts[field]} remember={v=>remember(field,v)} preview={v=>preview(field,v??undefined)}
            commit={v=>change(field,v)} resetControl={reset(field,label)}/>)}</div>)
        groups.set(group.section,rows)
      }
    }
    if(style.kind==="highlight"){
      const geometry:ReactNode[]=[]
      if(matches("Geometry","Geometry Basis",highlightGeometry,"Source","Authored Offsets"))geometry.push(
        <PropertyChoice key={highlightGeometry} field={highlightGeometry} label="Geometry Basis" value={effective[highlightGeometry]}
          origin={origin(highlightGeometry)} options={highlightGeometryOptions} disabled={disabled} commit={v=>change(highlightGeometry,v)}
          reset={reset(highlightGeometry,"Geometry Basis")}/>)
      function group(label:string,axes:{field:string;label:string;marker:string}[],inactive=false){
        if(!matches("Geometry",label,...axes.flatMap(cell=>[cell.field,cell.label])))return
        geometry.push(<CompoundProperty key={label} label={label} valueFields={axes.map(axis=>axis.field)} search={search} open={openSourceGroups.includes(label)}
          setOpen={open=>setOpenSourceGroups(previous=>open?[...previous,label]:previous.filter(key=>key!==label))}
          {...pixelAxesSummary(axes,field=>numericPreview?.field===field?numericPreview.value:effective[field])}>
          <div className="property-axes">{axes.map(({field,label,marker})=>{
            if(!isSourceStyleField("highlight",field))return null
            return <PropertyNumberField key={field} field={field} label={label} marker={marker} value={effective[field]}
              spec={spec[field]} step={0.01} presentation={designPixels} origin={origin(field)} disabled={disabled || inactive}
              partial={drafts[field]} remember={v=>remember(field,v)} preview={v=>preview(field,v??undefined)}
              commit={v=>change(field,v)} resetControl={reset(field,label)}/>
          })}</div></CompoundProperty>)
      }
      if(effective[highlightGeometry]===1)for(const corner of frameCorners)group(corner.label,frameAxes.map(axis=>({
        field:highlightCornerField(corner.id,axis),label:corner.label+" "+axis+" Offset",marker:axis
      })),local[highlightGeometry]===0)
      group("Highlight Insets",highlightInsetAxes)
      if(geometry.length)groups.set("Geometry",geometry)
    }
    for(const key of info.fields){
      if(style.kind==="cursor" && key.startsWith("sp.cursor."))continue
      if(style.kind==="highlight" && highlightJitterGroup.fields.includes(key)){
        if(key!==highlightJitterFields[0])continue
        const items=highlightJitterFields.map(field=>[field,highlightMotion[field]] as const)
          .filter(([field,number])=>matches("Animation",highlightJitterGroup.label,field,number.label))
        if(!items.length)continue
        const rows=groups.get("Animation")??[]
        rows.push(<SourceGeometryFields key={highlightJitterGroup.label} items={items} groups={[highlightJitterGroup]}
          render={(field,number)=><PropertyNumberField key={field} field={field} label={number.label}
            value={effective[field]??number.original} spec={number} origin={origin(field)} disabled={disabled}
            presentation={{scale:1,description:number.unit}} partial={drafts[field]} remember={value=>remember(field,value)}
            preview={value=>preview(field,value??undefined)} commit={value=>change(field,value)} resetControl={reset(field,number.label)}/>}/>)
        groups.set("Animation",rows)
        continue
      }
      if(key===frameTexture || style.kind==="highlight" && (key===highlightGeometry || key.startsWith("sp.highlight.inset") ||
        key.includes(".delta") || isSharedPolygonField(key) && key!==surfaceOpacity))continue
      if(style.kind==="backdrop" && (key.startsWith("layout.") || key.startsWith("transform.")))continue
      if(!isSourceStyleField(style.kind,key) || key===frameTexture || key===selectedStationArt || key==="image.source" || key==="image.mask" || isMeterImage(key) || isSkinResource(key))continue
      const section=key==="motion.style" || backdropMotionFields.some(([f])=>f===key) || highlightMotionFields.some(([f])=>f===key)?"Animation":
        style.kind==="cursor"?key.startsWith("layout.")?"Layout":"Sprite":"Appearance"
      const label=titles[key]
      if(!matches(section,key,label))continue
      if(style.kind==="highlight-shadow" && key!=="highlight.shadow" && !effective["highlight.shadow"] || key===highlightFill && !effective["surface.fill"])continue
      let control:ReactNode
      if(isAppearanceField(key)){
        const value=saved[key]??colour[key]
        if(!value)continue
        control=<PropertyColour key={key} field={key} label={label} value={value} origin={origin(key)}
          disabled={disabled} drafts={drafts} setDraft={remember} reset={reset(key,label)}
          preview={v=>preview(key,v??undefined)} commit={v=>change(key,v)}/>
      }else if(key==="motion.style" || key==="sp.highlight.fade"){
        const current=saved[key]??numeric[key]
        const styles=motionStyles.some(option=>option.value===current)?motionStyles:
          [...motionStyles,{value:current,label:"Unsupported Style",disabled:true,reason:"Design uses Source Timing for this saved style."}]
        const options=key==="motion.style"?styles:[{value:0,label:"Settled Menu"},{value:1,label:"Follow Menu Fade"}]
        control=<PropertyChoice key={key} field={key} label={label} value={saved[key]??numeric[key]} options={options}
          origin={origin(key)} commit={v=>change(key,v)} reset={reset(key,label)} disabled={disabled}/>
      }else if(key==="highlight.shadow"){
        control=<NumericSwitch key={key} field={key} label={label} value={(saved[key]??numeric[key])===1} origin={origin(key)}
          commit={v=>change(key,v)} reset={reset(key,label)} disabled={disabled}/>
      }else{
        const number=spec[key]
        if(!number)continue
        control=<PropertyNumberField key={key} field={key} label={label} value={saved[key]??numeric[key]}
          spec={number} step={key===surfaceOpacity?0.01:number.integer?1:0.25} origin={origin(key)} disabled={disabled}
          presentation={key===surfaceOpacity?percentPresentation:section==="Animation"?
            {scale:1,suffix:[...backdropMotionFields,...highlightMotionFields].find(([field])=>field===key)?.[1].unit==="ms"?"ms":undefined,
              description:[...backdropMotionFields,...highlightMotionFields].find(([field])=>field===key)?.[1].unit??""}:section==="Sprite" || section==="Layout" || key.startsWith("surface.shadowOffset")?designPixels:undefined}
          validate={v=>validateCursor(key,v)} partial={drafts[key]} remember={v=>remember(key,v)} preview={v=>preview(key,v??undefined)}
          commit={v=>change(key,v)} resetControl={reset(key,label)}/>
      }
      const rows=groups.get(section)??[]
      rows.push(control);groups.set(section,rows)
    }
    const constraintReset=groups.has("Constraints") && <PropertyReset label="Reset constraints"
      disabled={disabled || constraintAxes.some(({field})=>sourceStyles.geometryLocked(field)) ||
        constraintAxes.every(({field})=>(style.fields[field]??LayoutConstraint.Start)===LayoutConstraint.Start)}
      reset={()=>void edit({command:"reset-constraints",design})}/>
    return <>{Array.from(groups,([section,rows])=><InspectorSection key={section} label={section} search={search}
      action={section==="Constraints"?constraintReset:undefined}>{rows}</InspectorSection>)}
      {style.kind==="highlight" && <SharedPolygonProperties definition={style} users={polygonUses} tint={colour[highlightFill]??[25,130,70,255]}
        search={search} installation={installation} disabled={disabled} drafts={drafts} remember={remember} preview={preview}
        numericPreview={numericPreview} commit={(field,value)=>edit({command:"shared-set",design,field,value})} reset={reset}/>}</>
  }
  function definitionMetric({field}:{field:string}):number|"Mixed"|"Instance Value"{
    const explicit=(captionDefinition?.fields as Record<string,number>|undefined)?.[field]
    if(explicit!==undefined)return explicit
    const values=[...new Set(captionSources.map(source=>source[field]).filter(value=>value!==undefined))]
    return values.length>1?"Mixed":values[0]??"Instance Value"
  }
  const captionOverflow=definitionMetric({field:imageOverflow})
  function metricDisplay(field:string){
    const resolved=definitionMetric({field})
    const defined=Object.hasOwn(captionDefinition!.fields,field)
    return {value:typeof resolved==="number"?resolved:null,mixed:resolved==="Mixed",
      commitUnchanged:!defined,origin:defined?"Shared Design":"Instance Value"}
  }
  const mapHeadingFields=Object.entries(mapLayout.fields["map/legend/heading"]).flatMap(([field,spec])=>
    isMapHeadingField(field) && matches("Heading Position",field,spec.label)?[{field,spec}]:[])
  const headingPass=captionDefinition?.kind==="caption" && (headingUse || [captionDefinition.fields,captionDefinition.baseline]
    .some(fields=>Object.hasOwn(fields,headingShadowX) || Object.hasOwn(fields,headingShadowY) || Object.hasOwn(fields,headingShadowColour)))
  const sharedAlignment=definitionMetric({field:textAlign}),sharedWrapping=definitionMetric({field:wrapRule})
  const definitionBound=sharedAlignment!=="Mixed" && typeof sharedWrapping==="number"?
    activeWrapBound(typeof sharedAlignment==="number"?sharedAlignment:TextAlign.Center,sharedWrapping):undefined
  const boundDraft=!!definitionBound && layoutDrafts[definitionBound.field]!==undefined
  function enabledMetric(field:string,unboundDefault=0){
    const value=definitionMetric({field})
    if(value==="Mixed")return captionSources.every(source=>!!source[field])
    return typeof value==="number"?value!==0:unboundDefault!==0
  }
  const reset=(field:SourceStyleField|SharedCaptionField|SharedImageField|ContainerField|PolygonField,label:string)=>(
    JSON.stringify((definition.fields as SharedValues)[field])!==JSON.stringify((definition.baseline as SharedValues)[field]) && <PropertyReset
      label={`Reset ${label} to Creation Defaults`} disabled={disabled || (field.startsWith("layout.") || isTransformField(field)) && !!sourceStyles?.geometryLocked(field) || ((field===textAlign || field===wrapRule) && boundDraft) ||
        (captionDefinition && (field==="layout.x" || field==="layout.y" || field==="layout.placement" || field==="layout.sizing" || field==="layout.width" || field==="layout.height" || isPaddingField(field) || isCaptionWrapField(field) || field===textSize || !!fieldState(field,textSize)) &&
          !!captionMetricError(field,(captionDefinition.baseline as Record<string,number>)[field])) ||
        (field===slant && !(definition.baseline as SharedValues)[slant] &&
        slantReferences.some(ref=>layoutDrafts[ref.field]!==undefined))} reset={()=>{
        remember(field,undefined)
        if(isAppearanceField(field))for(const channel of colourChannels)remember(`${field}.draft.${channel}`,undefined)
        preview(field,undefined)
        void edit({command:"shared-reset",design,field})
      }}/>)
  function sharedPadding(){
    if(!captionDefinition)return null
    const spec=elementNumbers(mainHeading)
    const sources=captionSources.length?captionSources:[{} as Record<string,number>]
    const owners=sources.map((source,index)=>{
      const values={...source}
      for(const field of Object.values(paddingFields)){
        const value=captionDefinition.fields[field]
        if(value!==undefined)values[field]=value
      }
      const previewValues:Record<string,number>={}
      if(numericPreview){
        for(const key of isPaddingField(numericPreview.field)?[numericPreview.field]:paddingAxisFields(numericPreview.field)){
          previewValues[key]=numericPreview.value
        }
      }
      return {values,specs:spec,size:captionPaddingSizes[index],preview:previewValues}
    })
    return <SpacingEdges label="Padding" owners={owners} search={search} drafts={drafts} disabled={disabled}
      remember={remember} preview={(field,value)=>preview(field,value??undefined)}
      validate={captionMetricError} pair={fields=>void edit({command:"shared-set-fields",design,fields})}
      number={(field,label,caption)=>{
        if(!isPaddingField(field))return null
        const value=definitionMetric({field})
        return <PropertyNumberField field={field} label={label} caption={caption} spec={spec[field]} presentation={designPixels}
          value={typeof value==="number"?value:null} mixed={value==="Mixed"} placeholder={value==="Instance Value"?value:undefined}
          origin={Object.hasOwn(captionDefinition.fields,field)?"Shared Design":"Instance Value"} disabled={disabled}
          partial={drafts[field]} remember={text=>remember(field,text)} validate={next=>captionMetricError(field,next)}
          preview={next=>preview(field,next??undefined)} commit={next=>void edit({command:"shared-set",design,field,value:next})}
          resetControl={reset(field,label)}/>
      }}/>
  }
  function captionPositionControls(){
    if(!captionDefinition || !captionPositions ||
        !matches("Position","Placement","Location","X","Y","Explicit","Automatic","layout.x","layout.y"))return null
    const modes=[...new Set(captionPositions.map(geometry=>geometry.placement))]
    const value=captionDefinition.fields["layout.placement"]??(modes.length===1?modes[0]:null)
    const options=placementOptions.map(option=>{
      const conflict=captionPositions.some(geometry=>!geometry.choices.includes(option))
      const reason=conflict?"This placement is unavailable on at least one linked caption.":captionMetricError("layout.placement",option)
      return {value:option,label:placementLabels[option],disabled:!!reason,reason:reason??undefined}
    })
    return <>
      <PropertyChoice field="layout.placement" label="Placement" value={value} mixed={value===null && modes.length>1}
        placeholder="Instance Value" options={options} disabled={disabled}
        origin={captionDefinition.fields["layout.placement"]===undefined?"Instance Value":"Shared Design"}
        commit={mode=>void edit({command:"shared-set",design,field:"layout.placement",value:mode})}
        reset={reset("layout.placement","Placement")}/>
      <FieldSet className="min-w-0 gap-0"><FieldLegend variant="label">Location</FieldLegend><div className="property-axes">
        {(["x","y"] as const).map(axis=>{
          const field=`layout.${axis}` as const,label=axis.toUpperCase()
          const readings=[...new Set(captionPositions.map(position=>position[axis]))]
          const activeModes=value===null?modes:[value]
          const adjustable=activeModes.length>0 && activeModes.every(mode=>mode===PlacementMode.Explicit)
          const written=adjustable?captionDefinition.fields[field]:undefined
          const number=written??(readings.length===1?readings[0]:null)
          if(!adjustable)return <Field key={field} data-property-id={field} className="min-w-0">
            <CalculatedNumber label={label} marker={label} value={number} missing={readings.length?"Mixed":"Instance Value"} reset={reset(field,label)}/>
          </Field>
          return <PropertyNumberField key={field} field={field} label={label} marker={label} spec={elementNumbers(mainHeading)[field]}
            value={number} mixed={written===undefined && readings.length>1} placeholder="Instance Value" presentation={designPixels}
            origin={written===undefined?"Instance Value":"Shared Design"} disabled={disabled} validate={n=>captionMetricError(field,n)}
            partial={drafts[field]} remember={text=>remember(field,text)} preview={n=>preview(field,n??undefined)}
            commit={n=>void edit({command:"shared-set",design,field,value:n})} resetControl={reset(field,label)}/>
        })}
      </div></FieldSet>
    </>
  }
  function sharedSizeLimits({fields,kind,label}:typeof sizeLimitGroups[number]){
    if(definition.kind==="polygon")return null
    if(!matches(label,...fields.flatMap(item=>[item.field,item.label])))return null
    return <div key={kind} className="property-axes">{fields.map(({field:key,label})=><PropertyNumberField key={key} field={key}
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
  }
  function sharedButtonFill(fields:SharedCaptionFields){
    const filled=fields["button.treatment"]===ButtonTreatment.Filled
    return resolveSampleField(filled?1:0,"surface.fill",fields as Record<string,number>,sample)
  }
  function sharedButtonStyle(fields:SharedCaptionFields) {
    const normal=sample==="normal"
    const label=(name:string)=>normal?name:sampleLabel+" "+name
    function choose(field:ButtonNumberField|ButtonStateNumber,name:string,value:number,options:Choice<number>[]) {
      if(!matches("Appearance",name,field))return null
      return <PropertyChoice field={field} label={name} value={value} options={options} disabled={disabled}
        origin={Object.hasOwn(fields,field)?"Shared Design":"Inherited"}
        commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,name)}/>
    }
    function number(base:ButtonNumberField,name:string,value:number,presentation=designPixels,step=1,field:ButtonNumberField|ButtonStateNumber=base) {
      if(!isCornerRadius(base) && !matches("Appearance",name,field))return null
      const maximum=base===surfaceRadius || isCornerRadius(base)?Math.min(buttonNumbers[base].max,...surfaceUses(base)
        .filter(item=>item.fields[surfaceCorner]).map(item=>item.radiusLimit)):buttonNumbers[base].max
      return <PropertyNumberField field={field} label={name} value={value} commitUnchanged={isCornerRadius(base) && (fields[base]??-1)===-1} spec={{...buttonNumbers[base],max:maximum}} disabled={disabled}
        presentation={presentation} step={step} origin={Object.hasOwn(fields,field)?"Shared Design":"Inherited"}
        partial={drafts[field]} remember={value=>remember(field,value)} preview={value=>preview(field,value??undefined)}
        commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,name)}/>
    }
    function resource(field:ButtonResourceField,name:string,value:ResourceValue|undefined) {
      if(!matches("Appearance",name,field))return null
      const options=(isButtonMaskField(field)?buttonMaskOptions():buttonImageOptions()).map(item=>({...item,error:isButtonArtworkField(field)?buttonImageError(field,item.value):undefined}))
      return <ImageResourcePicker identity={installation} field={field} label={name} value={value} items={options}
        disabled={disabled} preview={next=>preview(field,next)}
        commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,name)}/>
    }
    const treatment=fields["button.treatment"]??ButtonTreatment.Transparent
    const surface=treatment!==ButtonTreatment.Transparent
    const fill=sharedButtonFill(fields)
    const opacity=resolveSampleField(1,"surface.opacity",fields as Record<string,number>,sample)
    const artAt=(state:AppearanceSample)=>resolveSampleField<ImageId|null>(null,"button.art",fields as Record<string,ImageId|null>,state)
    const artwork=artAt(sample)
    const previewArtwork=artworkPreview?resolveSampleField<ImageId|null>(null,"button.art",
      {...fields,[artworkPreview.field]:artworkPreview.image} as Record<string,ImageId|null>,sample):artwork
    const hasArtwork=appearanceSamples.some(({id})=>artAt(id)!==null)
    const background=resolveSampleField<ImageId|null>(null,"surface.backImage",fields as Record<string,ImageId|null>,sample)
    const sampler=buttonSampler(buttonReferences(fields))
    const sampling=!!sampler || linkedButtonArtwork
    const filter=definitionMetric({field:textureFilter}),address=definitionMetric({field:textureAddress})
    const wrapProblem=sampler?.wrapError??samplingError("wrapError"),clampProblem=samplingError("clampError")
    const arrangements=new Set(linkedArtworkLayout),gaps=new Set(linkedArtworkGaps)
    const layout=fields["button.arrange"]??(arrangements.size>1?null:linkedArtworkLayout[0]??0)
    const gap=fields["button.gap"]??(gaps.size>1?null:linkedArtworkGaps[0]??0)
    const transition=fields["state.transition"]??ButtonTransition.Immediate
    const duration=normal && transition!==ButtonTransition.Immediate &&
      number("state.time","Duration",fields["state.time"]??120,{scale:1,suffix:"ms",description:"Milliseconds"})
    const easing=normal && transition!==ButtonTransition.Immediate &&
      choose("state.easing","Easing",fields["state.easing"]??1,buttonOptions("state.easing"))
    return <>
      {normal && choose("button.treatment","Button Style",treatment,buttonOptions("button.treatment"))}
      {resource(normal?"button.art":stateField(sample,"button.art"),label("Button Image"),artwork)}
      {(artwork || linkedTints.length>0) && resource(normal?maskField:stateField(sample,maskField),label("Mask"),
        artwork?buttonArtworkReference(fields,sampleLayers(sample)).mask:resolveSampleField<ResourceValue|undefined>(undefined,maskField,fields as ImageResourceValues,sample))}
      {previewArtwork && matches("Appearance","Button Image","Source Size","source.rasterSize",label("Source Size")) &&
        <ArtworkSourceSize installation={installation} images={[previewArtwork]} sample={sample}/>}
      {normal && sampling && matches("Appearance","Texture Filter",textureFilter,"Nearest","Linear") &&
        <PropertyChoice field={textureFilter} label="Texture Filter" value={typeof filter==="number"?filter:null} placeholder={typeof filter==="string"?filter:undefined}
          options={[{value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}]} disabled={disabled}
          commit={value=>void edit({command:"shared-set",design,field:textureFilter,value})} reset={reset(textureFilter,"Texture Filter")}/>}
      {normal && sampling && matches("Appearance","Texture Addressing",textureAddress,"Clamp","Wrap") &&
        <PropertyChoice field={textureAddress} label="Texture Addressing" value={typeof address==="number"?address:null} placeholder={typeof address==="string"?address:undefined}
          options={[{value:TextureAddress.Clamp,label:"Clamp",disabled:!!clampProblem,reason:clampProblem??undefined},{value:TextureAddress.Wrap,label:"Wrap",disabled:!!wrapProblem,reason:wrapProblem??undefined}]} disabled={disabled}
          commit={value=>void edit({command:"shared-set",design,field:textureAddress,value})} reset={reset(textureAddress,"Texture Addressing")}/>}
      {normal && (hasArtwork || linkedButtonArtwork) && <>
        {matches("Appearance","Text and Image Layout","button.arrange",...buttonAppearance.options["button.arrange"]) && <PropertyChoice field="button.arrange" label="Text and Image Layout" value={layout} mixed={layout===null}
          options={buttonOptions("button.arrange").map(choice=>{const error=captionMetricError("button.arrange",choice.value);return {...choice,disabled:!!error,reason:error??undefined}})}
          disabled={disabled} commit={value=>void edit({command:"shared-set",design,field:"button.arrange",value})} reset={reset("button.arrange","Text and Image Layout")}/>}
        {layout!==ButtonArrangement.Overlay && !arrangements.has(ButtonArrangement.Overlay) && matches("Appearance","Text and Image Spacing","button.gap") &&
          <PropertyNumberField field="button.gap" label="Text and Image Spacing" value={gap} mixed={gap===null} disabled={disabled} spec={buttonNumbers["button.gap"]} presentation={designPixels}
            origin={fields["button.gap"]===undefined?"Inherited":"Shared Design"} partial={drafts["button.gap"]} remember={value=>remember("button.gap",value)}
            validate={value=>captionMetricError("button.gap",value)} preview={value=>preview("button.gap",value??undefined)}
            commit={value=>void edit({command:"shared-set",design,field:"button.gap",value})} resetControl={reset("button.gap","Text and Image Spacing")}/>}
      </>}
      {appearanceMeasures(
        number("surface.opacity",label("Opacity"),opacity,percentPresentation,1,normal?"surface.opacity":stateField(sample,"surface.opacity")),
        normal && surface && fields["surface.corner"]===1 && number("surface.radius","Corner Radius",fields["surface.radius"]??0,designPixels,0.25),query,
        normal && surface && fields[surfaceCorner]===1 && (field=>number(field,sharedImageProperties[field],
          effectiveCorner(fields[field],fields[surfaceRadius]??0),designPixels,0.25)),[key=>fields[key]])}
      {matches("Appearance",...blendLabels) && <SourceBlend/>}
      {surface && <>
        {choose(normal?"surface.fill":stateField(sample,"surface.fill"),label("Fill Style"),fill,[
          {value:0,label:"Transparent"},{value:1,label:"Solid"},
          {value:2,label:"Image",disabled:!background,reason:!background?"Assign a Background Image first.":undefined}])}
        {resource(normal?frameTexture:stateField(sample,frameTexture),label("Background Image"),background)}
        {normal && <>
          {choose("surface.corner","Corner Shape",fields["surface.corner"]??0,[{value:0,label:"Square"},{value:1,label:"Rounded"}])}

        </>}
      </>}
      {normal && <>
        {choose("state.transition","Transition",transition,buttonOptions("state.transition"))}
        {(duration || easing) && <div className="property-grid">{duration}{easing}</div>}
        {transition===ButtonTransition.Scale && matches("Pressed Scale","state.pressScale") && <dl className="property-row" data-property-id="state.pressScale">
          <dt>Pressed Scale</dt><dd>{formatStudioNumber(buttonAppearance.pressedScale*100)}%</dd>
        </dl>}
      </>}
    </>
  }
  function sharedButtonStroke(field:StrokeField,force=false){
    if(definition.kind!=="button-caption")return null
    const fields=definition.fields,treatment=fields["button.treatment"]??ButtonTreatment.Transparent
    if(treatment===ButtonTreatment.Transparent)return null
    const label=sharedImageProperties[field],enabled=(fields["surface.border"]??Number(treatment===ButtonTreatment.Flat))===1
    const name=sample==="normal"?label:sampleLabel+" "+label
    if(!force && !matches("Stroke",field,label,name,...(field==="surface.borderStyle"?surfaceChoices[field]:[])))return null
    if(field==="surface.borderColor" && enabled){
      const key=sample==="normal"?field:stateField(sample,field)
      return <PropertyColour field={key} label={name} value={resolveSampleField(buttonAppearance.colours[field] as unknown as Rgba8,field,fields as AppearanceValues,sample)}
        disabled={disabled} origin={Object.hasOwn(fields,key)?"Shared Design":"Inherited"} drafts={drafts} setDraft={remember}
        preview={value=>preview(key,value??undefined)} commit={value=>edit({command:"shared-set",design,field:key,value})} reset={reset(key,name)}/>
    }
    if(sample!=="normal")return null
    const commit=(value:number)=>void edit({command:"shared-set",design,field,value})
    if(field==="surface.border")return <NumericSwitch field={field} label={label} value={enabled} disabled={disabled}
      commit={commit} reset={reset(field,label)}/>
    if(!enabled)return null
    if(field==="surface.borderWidth")return <PropertyNumberField field={field} label={label} value={fields[field]??1} spec={buttonNumbers[field]}
      disabled={disabled} presentation={designPixels} step={0.25} partial={drafts[field]} remember={value=>remember(field,value)}
      preview={value=>preview(field,value??undefined)} commit={commit} resetControl={reset(field,label)}/>
    if(field==="surface.strokePosition" || field==="surface.borderStyle")return <PropertyChoice field={field} label={label} value={fields[field]??0} disabled={disabled}
      options={surfaceChoices[field].map((label,value)=>({label,value}))} commit={commit} reset={reset(field,label)}/>
    return null
  }
  function sharedConstraints(){
    const fields=definition.kind==="image" || definition.kind==="container"?definition.fields:captionDefinition?.fields
    if(!fields)return null
    if(constraintUsers.length && constraintUsers.every(user=>user.inFlow))return null
    const axes=visibleConstraints(matches,()=>true)
    if(!axes.length)return null
    const value=(field:ConstraintField)=>fields[field]??LayoutConstraint.Start
    const resetAction=<PropertyReset label="Reset constraints" disabled={disabled || constraintAxes.every(({field})=>value(field)===LayoutConstraint.Start)}
      reset={()=>void edit({command:"reset-constraints",design})}/>
    return <InspectorSection label="Constraints" search={search} action={resetAction}>
      <ConstraintControls axes={axes} value={value} origin={field=>fields[field]===undefined?undefined:"Shared Design"}
        disabled={disabled} commit={(field,value)=>void edit({command:"shared-set",design,field,value})}/>
    </InspectorSection>
  }
  function definitionUv(field:SharedUvField){
    if(definition.kind!=="image" && definition.kind!=="button-caption")return null
    const corner=frameCorners.find(corner=>field==="uv."+corner.id+"U")
    if(!corner || !matches("Texture Mapping",corner.label,...frameUvAxes.flatMap(axis=>{
      const key=`uv.${corner.id}${axis}` as SharedUvField
      return [key,sharedImageProperties[key]]
    })))return null
    const reading=(key:SharedUvField)=>definition.kind==="button-caption"?definitionMetric({field:key}):definition.fields[key]??imageReading(key)
    return <TextureCoordinatePair key={field} corner={corner} search={search} summary={key=>{
      const value=numericPreview?.field===key?numericPreview.value:reading(key)
      return typeof value==="number"?formatStudioNumber(value):value
    }}
      render={(key,axis)=>{
        const value=reading(key)
        return <PropertyNumberField key={key} field={key} label={sharedImageProperties[key]} rowLabel={axis} origin={definition.fields[key]===undefined?"Instance Value":"Shared Design"}
        value={typeof value==="number"?value:null} mixed={value==="Mixed"} commitUnchanged={definition.fields[key]===undefined} placeholder="Instance Value" disabled={disabled}
        spec={uvWrap(key)?spriteUvNumbers[key]:{min:0,max:1}} step={0.01} presentation={uvPresentation}
        partial={drafts[key]} remember={value=>remember(key,value)} preview={value=>preview(key,value??undefined)}
        commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,sharedImageProperties[key])}/>
      }}/>
  }
  function definitionImageLayout(field:SharedImageField){
    if(definition.kind!=="button-caption" && definition.kind!=="image" && definition.kind!=="container")return null
    const fields=definition.fields as FrameNumbers
    const label=sharedImageProperties[field]
    if(field===imageFit || field===textureAddress){
      if(!matches(field,label,sharedImageSection(field),...(field===imageFit?repeatableImageFitOptions:repeatableAddressOptions).map(option=>option.label)))return null
      const value=definition.kind==="button-caption"?definitionMetric({field}):fields[field]??imageReading(field)
      const options=field===imageFit?repeatableImageFitOptions:repeatableAddressOptions.filter(option=>option.value!==TextureAddress.SourceBorder || value===TextureAddress.SourceBorder)
      return <PropertyChoice key={field} field={field} label={label} value={typeof value==="number"?value:null} mixed={value==="Mixed"} placeholder="Instance Value"
        disabled={disabled} options={options.map(option=>{
          const reason=field===textureAddress?samplingError(option.value===TextureAddress.Wrap?"wrapError":"clampError"):
            option.value===ImageFit.Tile?samplingError("tileError"):null
          return reason?{...option,disabled:true,reason}:option
        })} commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,label)}/>
    }
    if(field===imageAlignY)return null
    if(field===imageAlignX){
      const fit=fields[imageFit]
      const applicable=fit===undefined?alignmentUses.some(use=>use[imageFit]!==ImageFit.Stretch):fit!==ImageFit.Stretch
      if(!applicable || !alignmentMatches(matches))return null
      return <ImageAlignmentPair key={field} disabled={disabled} value={axis=>{
        const stored=fields[axis]
        if(stored!==undefined)return stored
        const values=alignmentUses.map(use=>use[axis])
        return values.every(value=>value===values[0])?values[0]:"mixed"
      }} origin={axis=>Object.hasOwn(fields,axis)?"Shared Design":"Instance Value"}
        commit={(axis,value)=>void edit({command:"shared-set",design,field:axis,value})} reset={reset}/>
    }
    if(field.startsWith("image.crop")){
      const group=imageCropGroups.find(group=>imageCropFields[group.axes[0]]===field)
      if(!group || !matches(group.label,...group.axes.flatMap(axis=>[imageCropFields[axis],cropFieldLabels[axis]])))return null
      return <CropPair key={field} group={group} render={axis=>{
        const key=imageCropFields[axis],label=cropFieldLabels[axis],value=fields[key]??cropReading(axis)
        return <PropertyNumberField key={key} field={key} label={label} caption={label} origin={fields[key]===undefined?"Instance Value":"Shared Design"}
          value={typeof value==="number"?value:null} mixed={value==="Mixed"} commitUnchanged={fields[key]===undefined} placeholder="Instance Value" disabled={disabled}
          spec={{...elementNumbers(mainLogo)[key],max:cropLimit(axis)}} presentation={cropPresentation}
          partial={drafts[key]} remember={value=>remember(key,value)} preview={value=>preview(key,value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,label)}/>
      }}/>
    }
    return null
  }
  function sharedSizeControl(field:"layout.sizing"|"layout.width"){
    if(definition.kind!=="image" && definition.kind!=="caption" && definition.kind!=="button-caption")return null
    const modes=[...new Set(sizeUsers.map(size=>size.sizing))]
    const mode=definition.fields["layout.sizing"]??(modes.length===1?modes[0]:null)
    const invalidFixed=sizeUsers.some(size=>size.inheritsSizing && size.sizing!==SizingMode.Fixed &&
      (size.fixedWidth<Math.max(size.minimum,size.limits.min.width) || size.fixedWidth>size.limits.max.width ||
       size.fixedHeight<Math.max(size.minimum,size.limits.min.height) || size.fixedHeight>size.limits.max.height))
    const contentError=captionDefinition?captionMetricError("layout.sizing",SizingMode.Content):null
    const fixedError=invalidFixed?"The linked element’s Fixed dimensions must fit its size limits and corner radius.":
      captionDefinition?captionMetricError("layout.sizing",SizingMode.Fixed):null
    if(field==="layout.sizing")return matches("Layout","Sizing","Fixed","Content",field)?<PropertyChoice key={field}
      field={field} label="Sizing" value={mode} mixed={mode===null && modes.length>1} placeholder="Instance Value"
      options={[{label:"Content",value:SizingMode.Content,disabled:!!contentError,reason:contentError??undefined},
        {label:"Fixed",value:SizingMode.Fixed,disabled:!!fixedError,reason:fixedError??undefined}]}
      disabled={disabled} commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,"Sizing")} origin={definition.fields[field]===undefined?"Instance Value":"Shared Design"}/>:null
    if(!matches("Layout","Size","Width","Height","layout.width","layout.height"))return null
    return <FieldSet key={field} className="min-w-0 gap-0"><FieldLegend variant="label">Size</FieldLegend><div className="property-axes">
      {(["width","height"] as const).map(axis=>{
        const key=`layout.${axis}` as const,label=sharedImageProperties[key]
        const readings=[...new Set(sizeUsers.map(size=>size[axis]))]
        const written=mode===SizingMode.Fixed?definition.fields[key]:undefined
        const number=written??(readings.length===1?readings[0]:null)
        if(captionDefinition && mode!==SizingMode.Fixed)return <Field key={key} data-property-id={key} className="min-w-0">
          <CalculatedNumber label={label} marker={axis==="width"?"W":"H"} value={number}
            missing={readings.length?"Mixed":"Instance Value"} reset={reset(key,label)}/></Field>
        return <PropertyNumberField key={key} field={key} label={label} marker={axis==="width"?"W":"H"} value={number}
          spec={elementNumbers(mainLogo)[key]} presentation={designPixels} mixed={written===undefined && readings.length>1}
          origin={mode===SizingMode.Content?"Derived":written===undefined?"Instance Value":"Shared Design"}
          placeholder="Instance Value" disabled={disabled || mode!==SizingMode.Fixed} partial={drafts[key]}
          validate={value=>sizeUsers.some(size=>size.sizing===SizingMode.Fixed && (axis==="width"?size.inheritsWidth:size.inheritsHeight)
            && (value<Math.max(size.minimum,size.limits.min[axis]) || value>size.limits.max[axis]))?label+" must fit within the linked size limits.":captionDefinition?captionMetricError(key,value):null}
          remember={text=>remember(key,text)} preview={value=>preview(key,value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,label)}/>
      })}
    </div></FieldSet>
  }
  function imageControl(field:SharedImageField,force=false){
    if(definition.kind!=="image" && definition.kind!=="container")return null
    if(definition.kind==="container" && !isSharedContainerSurfaceField(field))return null
    if(definition.kind==="container" && field===imageFit && definition.fields["surface.fill"]!==2)return null
    const label=sharedImageProperties[field], resetControl=reset(field,label)
    const commit=(value:number|Rgba8)=>{void edit({command:"shared-set",design,field,value})}
    const previewValue=(value:number|Rgba8|null)=>preview(field,value??undefined)
    if(isButtonImageLayoutField(field) || field===textureAddress)return definitionImageLayout(field)
    if(field==="layout.sizing" || field==="layout.width" || field==="layout.height")
      return definition.kind==="image" && positionSources && field!=="layout.height"?sharedSizeControl(field):null
    if(field==="layout.y")return null
    if(field==="layout.x"){
      if(!positionSources || !matches("Position","Placement","Explicit","Location","X","Y","layout.x","layout.y"))return null
      return <FieldGroup key={field} className="gap-2">
        <PropertyChoice field="layout.placement" label="Placement" value={PlacementMode.Explicit}
          options={[{value:PlacementMode.Explicit,label:"Explicit"}]} disabled commit={()=>{}} reset={null}/>
        <FieldSet className="min-w-0 gap-0"><FieldLegend variant="label">Location</FieldLegend><div className="property-axes">
          {(["layout.x","layout.y"] as const).map(key=>{
            const label=sharedImageProperties[key],defined=definition.fields[key]
            const bases=[...new Set(positionSources.map(source=>source[key]))]
            const mixed=defined===undefined && bases.length>1
            return <PropertyNumberField key={key} field={key} label={label} marker={label} spec={elementNumbers(mainLogo)[key]}
              value={defined??(bases.length===1?bases[0]:null)} mixed={mixed} placeholder="Instance Value" presentation={designPixels}
              origin={defined===undefined?"Instance Value":"Shared Design"} disabled={disabled} partial={drafts[key]}
              remember={value=>remember(key,value)} preview={value=>preview(key,value??undefined)}
              commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,label)}/>
          })}
        </div></FieldSet>
      </FieldGroup>
    }
    if(field===cursorShadowY)return null
    if(field===cursorShadowX){
      const group=cursorGeometryPresentation.shadowOffset
      const axes=cursorAxes(group.fields)
      if(definition.kind!=="image" || !matches(group.label,group.section,...axes.flatMap(axis=>[axis.field,axis.label])) ||
          !shadowValues && !axes.some(({field})=>Object.hasOwn(definition.baseline,field) || Object.hasOwn(definition.fields,field)))return null
      return <div key={field} className="property-axes">{axes.map(({field:key,label})=><PropertyNumberField key={key} field={key}
          label={label} spec={cursorShadowNumbers[key]} origin={definition.fields[key]===undefined?"Instance Value":"Shared Design"}
          value={definition.fields[key]??shadowValues?.[key]??null} commitUnchanged={definition.fields[key]===undefined}
          placeholder="Instance Value" presentation={designPixels} disabled={disabled}
          partial={layoutDrafts[key]} remember={value=>rememberLayout(key,value)} preview={value=>preview(key,value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:key,value})} resetControl={reset(key,sharedImageProperties[key])}/>)}</div>
    }
    if(isLayoutConstraint(field))return null
    if(isImageSizeLimit(field)){
      const group=sizeLimitGroups.find(item=>item.fields[0].field===field)
      return group?sharedSizeLimits(group):null
    }
    if(!force && !field.startsWith("image.crop") && !field.startsWith("uv.") && !matches(field,label,sharedImageSection(field),...(field==="surface.borderStyle"?surfaceChoices[field]:[])))return null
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
        :buttonMaskOptions()
      const inherited=field==="image.source"?!definition.fields[field]:definition.fields[field]===undefined
      const readings=inherited?[...new Set(inheritedResources(field))]:[]
      const inheritedLabel=readings.length>1?"Mixed":items.find(item=>item.value===readings[0])?.label
      return <ImageResourcePicker inheritedLabel={inheritedLabel} key={field} identity={installation} field={field} label={label} items={items.map(item=>({...item,error:resourceError(field,item.value)}))}
        value={field==="image.mask"?definition.fields[field]:definition.fields[field]??null} disabled={disabled} preview={value=>preview(field,value)}
        commit={value=>void edit({command:"shared-set",design,field,value})} reset={resetControl}/>
    }
    if(field===imageTint)return <PropertyColour key={field} field={field} label={label}
      value={definition.fields[field]??[255,255,255,255]} origin="Shared Design" disabled={disabled}
      drafts={drafts} setDraft={remember} reset={resetControl} commit={commit} preview={previewValue}/>
    if(field.startsWith("uv."))return definitionUv(field as SharedUvField)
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
  }
  const imageSections=new Map<string,ReactNode[]>()
  if(definition.kind==="image" || definition.kind==="container"){
    for(const field of Object.keys(sharedImageProperties) as SharedImageField[]){
      if(sharedImageSection(field)==="Stroke")continue
      if(field===surfaceRadius || isCornerRadius(field))continue
      const control=field===surfaceOpacity?appearanceMeasures(imageControl(field),
        definition.fields[surfaceCorner]===1 && imageControl(surfaceRadius),query,
        definition.fields[surfaceCorner]===1 && (key=>imageControl(key,true)),[key=>definition.fields[key]]):imageControl(field)
      const blend=field===surfaceOpacity && matches("Appearance",...blendLabels) &&
        (definition.kind==="image" || !!definition.fields["surface.fill"] || !!definition.fields["surface.border"])
      if(!control && !blend)continue
      const section=sharedImageSection(field)
      if(!imageSections.has(section))imageSections.set(section,[])
      if(control)imageSections.get(section)!.push(control)
      if(blend)imageSections.get(section)!.push(<SourceBlend key="surface.blend"/>)
    }
  }
  const modifiedFields=new Set(Object.keys({...definition.baseline,...definition.fields}).filter(field=>
    JSON.stringify((definition.fields as SharedValues)[field as keyof SharedValues])!==JSON.stringify((definition.baseline as SharedValues)[field as keyof SharedValues])))
  return <ModifiedProperties.Provider value={modifiedFields}><section className="properties-panel" aria-label="Shared Design Properties">
    <div className="property-header">
      <InputGroup><InputGroupInput aria-label="Search Properties" placeholder="Search Properties" value={query}
        onChange={event=>setQuery(event.target.value)}/><InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon></InputGroup>
      <PropertyOwner name={definition.name} descriptor="Shared Design"/>
    </div>
    <ScrollArea className="min-h-0 flex-1">
    <div className="property-fields">
      <FieldGroup className="gap-2">
        {matches("Name") && <Field className="property-row" data-invalid={invalidName}>
          <FieldLabel htmlFor={nameId}>Name</FieldLabel>
          <Input id={nameId} value={name??definition.name} disabled={disabled} aria-invalid={invalidName}
            aria-describedby={invalidName?nameId+"-error":undefined}
            onCompositionStart={nameComposition.onCompositionStart} onCompositionEnd={nameComposition.onCompositionEnd}
            onChange={event=>setName(event.target.value)} onKeyDown={event=>{
              if(event.nativeEvent.isComposing || nameComposition.active.current===event.currentTarget)return
              if(event.key==="Enter"){event.preventDefault();if(!invalidName)event.currentTarget.blur()}
              if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setName(undefined)}
            }}
            onBlur={event=>nameComposition.blur(event,async text=>{
              if(name===undefined)return
              if(text===definition.name || validInstanceName(text) && await edit({command:"shared-rename",design,value:text}))
                setName(undefined)
            })}/>
          {invalidName && <FieldError className="sr-only" id={nameId+"-error"}>{nameValidationMessage}</FieldError>}
        </Field>}
        {captionDefinition && <InspectorSection label="Position" search={search}>{captionPositionControls()}
          {([imageRotation,imageFlipX,imageFlipY] as const).map(field=>{
            const label=sharedImageProperties[field]
            if(!matches("Position","Transform",label,field))return null
            const reading=definitionMetric({field}),value=typeof reading==="number"?reading:null
            const origin=Object.hasOwn(captionDefinition.fields,field)?"Shared Design":"Inherited"
            const commit=(value:number)=>void edit({command:"shared-set",design,field,value})
            if(field===imageRotation)return <PropertyNumberField key={field} field={field} label={label} value={value} mixed={reading==="Mixed"}
              spec={elementNumbers(mainHeading)[field]} presentation={degrees} origin={origin} disabled={disabled} partial={drafts[field]}
              remember={value=>remember(field,value)} preview={value=>preview(field,value??undefined)} commit={commit} resetControl={reset(field,label)}/>
            return <NumericSwitch key={field} field={field} label={label} value={value===null?null:!!value} disabled={disabled} origin={origin} commit={commit} reset={reset(field,label)}/>
          })}</InspectorSection>}
        {sharedConstraints()}
        <InspectorSection label="Layout" search={search}>
        {definitionLayout && <ContainerProperties definition owners={(containerUsers.length?containerUsers:[{
          canFill:{width:true,height:true},hasFillChild:{width:false,height:false}}]).map(owner=>({
          ...owner,child:false,inFlow:false,specs:definitionLayout,values:{...Object.fromEntries(Object.entries(definitionLayout).map(([id,spec])=>[id,spec.original??0])),
            ...Object.fromEntries(Object.entries(definition.fields).filter((entry):entry is [string,number]=>typeof entry[1]==="number"))},
          preview:numericPreview?{[numericPreview.field]:numericPreview.value}:undefined}))} disabled={disabled} search={search} drafts={layoutDrafts}
          remember={rememberLayout} preview={(field,value)=>preview(field,value??undefined)}
          origin={()=>"Shared Design"} commit={(field,value)=>{if(isSharedContainerField(field))void edit({command:"shared-set",design,field,value})}}
          pair={fields=>void edit({command:"shared-set-fields",design,fields})} reset={(field,label)=>isSharedContainerField(field)?reset(field,label):null}/>}
        </InspectorSection>
        {definition.kind==="button-caption" && <PropertyChoice field="inspection.sharedAppearanceState"
          label="State" value={sample} options={appearanceSamples.map(state=>({value:state.id,label:state.label}))}
          disabled={disabled} commit={setSample} reset={null}/>}
        {keyboardCells && captionDefinition && <InspectorSection label="Appearance States" search={search}>
          {keyboardCellStates.map(({field,label})=>matches("Appearance States",label,field) && <PropertyColour key={field} field={field}
            label={label} value={captionDefinition.fields[field]??captionDefinition.fields[textColour]??
              (field==="state.selected.text.color"?[255,255,255,255]:[0,0,0,255])}
            disabled={disabled} drafts={drafts} setDraft={remember} preview={value=>preview(field,value??undefined)}
            origin={Object.hasOwn(captionDefinition.fields,field)?"Shared Design":"Original"}
            commit={value=>edit({command:"shared-set",design,field,value})} reset={reset(field,label)}/>)}
        </InspectorSection>}
        {!keyboardCells && visualSources.length>0 && <InspectorSection label="Appearance States" search={search}>
          <VisualStateRows sources={visualSources} search={search} disabled={disabled} drafts={drafts} remember={remember}
            origin={field=>Object.hasOwn(definition.fields,field)?"Shared Design":undefined} reset={reset}
            previewColour={(field,value)=>preview(field,value??undefined)} previewNumber={(field,value)=>preview(field,value??undefined)}
            commitColour={(field,value)=>void edit({command:"shared-set",design,field,value})}
            commitNumber={(field,value)=>void edit({command:"shared-set",design,field,value})}/>
        </InspectorSection>}
        {definition.kind==="button-caption" && <StrokeSection search={search} control={sharedButtonStroke} style={definition.fields["surface.borderStyle"]??0}/>}
        {(definition.kind==="image" || definition.kind==="container") && <StrokeSection search={search}
          control={(field,force)=>field==="surface.border" || definition.fields["surface.border"]===1?imageControl(field,force):null}
          style={definition.fields["surface.borderStyle"]??0}/>}
        {isSourceStyleDefinition(definition)?sourceProperties(definition):definition.kind==="polygon"?<SharedPolygonProperties definition={definition} users={polygonUses} tint={frameTint} search={search}
          installation={installation} disabled={disabled} drafts={layoutDrafts} remember={rememberLayout} preview={preview}
          numericPreview={numericPreview} commit={async(field,value)=>edit({command:"shared-set",design,field,value})}
          reset={reset}/>:definition.kind==="image" || definition.kind==="container"?Array.from(imageSections,([label,fields])=>
          <InspectorSection key={label} label={label} search={search}>{fields}</InspectorSection>):<>
        {sharedContent()}
        {mapHeadingFields.length>0 && captionDefinition?.kind==="caption" && (captionSources.some(values=>Object.hasOwn(values,"sp.legend.headingX")) ||
          [captionDefinition.fields,captionDefinition.baseline].some(values=>Object.keys(values).some(isMapHeadingField))) &&
          <InspectorSection label="Heading Position" search={search}><div className="property-axes">{mapHeadingFields.map(({field,spec})=>
            <PropertyNumberField key={field} field={field} label={spec.label}
              {...metricDisplay(field)} spec={spec} presentation={designPixels} step={spec.step} disabled={disabled}
              remember={text=>remember(field,text)} partial={drafts[field]} preview={value=>preview(field,value??undefined)}
              commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,spec.label)}/>)}</div></InspectorSection>}
        {captionDefinition?.kind==="caption" && (captionSources.some(source=>Object.hasOwn(source,"sp.radio.size")) ||
          [captionDefinition.fields,captionDefinition.baseline].some(values=>Object.keys(values).some(isRadioRootField))) && <>
          <InspectorSection label="Carousel Layout" search={search}>{(Object.keys(radioLayout.fields) as RadioField[]).map(field=>{
            const spec=radioLayout.fields[field]
            return matches("Carousel Layout",field,spec.label) && <PropertyNumberField key={field} label={spec.label} field={field}
              {...metricDisplay(field)} spec={spec} presentation={designPixels} step={0.1} disabled={disabled}
              remember={text=>remember(field,text)} partial={drafts[field]} preview={value=>preview(field,value??undefined)}
              commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,spec.label)}/>
          })}</InspectorSection>
          <InspectorSection label="Station Appearance" search={search}>{(Object.keys(radioLayout.colours) as RadioColour[]).map(field=>{
            const spec=radioLayout.colours[field]
            return matches("Station Appearance",field,spec.label) && <PropertyColour key={field} label={spec.label} field={field}
              value={captionDefinition.fields[field]??spec.original as unknown as Rgba8} origin={captionDefinition.fields[field]?"Shared Design":"Original"}
              disabled={disabled} drafts={drafts} setDraft={remember} preview={value=>preview(field,value??undefined)}
              commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,spec.label)}/>
          })}</InspectorSection></>}
        <InspectorSection label="Layout" search={search}>
        {captionDefinition?.kind==="caption" && (Object.keys(valueLayoutFields) as ValueLayoutField[]).map(field=>{
          const spec=valueLayoutFields[field],label=spec.label
          if(!(Object.hasOwn(captionDefinition.fields,field) || Object.hasOwn(captionDefinition.baseline,field) ||
            captionSources.some(source=>Object.hasOwn(source,field))) || !matches("Layout",field,label))return null
          if(field==="value.align")return <PropertyChoice key={field} field={field} label={label}
            value={captionDefinition.fields[field]??valueLayoutFields[field].original} disabled={disabled} options={textAlignOptions}
            commit={value=>void edit({command:"shared-set",design,field,value})} reset={reset(field,label)}/>
          return <PropertyNumberField key={field} field={field} label={label} value={captionDefinition.fields[field]??null} spec={spec}
            disabled={disabled} placeholder="Instance Value" presentation={designPixels} partial={layoutDrafts[field]}
            preview={value=>preview(field,value??undefined)} remember={text=>remember(field,text)}
            commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,label)}/>
        })}
        {captionDefinition?.kind==="caption" && (Object.hasOwn(captionDefinition.fields,togglePresentation) ||
          Object.hasOwn(captionDefinition.baseline,togglePresentation) || captionSources.some(source=>Object.hasOwn(source,togglePresentation))) &&
          <TogglePresentationFields identity={installation} mode={captionDefinition.fields[togglePresentation]??0} images={captionDefinition.fields}
            staged={layoutDrafts[togglePresentation]==="3"} remember={next=>remember(togglePresentation,next?"3":undefined)} disabled={disabled}
            visible={(field,label)=>matches("Layout",field,label,...(field===togglePresentation?toggleSpec.labels:[]))}
            origin={field=>Object.hasOwn(captionDefinition.fields,field)?"Shared Design":undefined}
            preview={(field,value)=>preview(field,value)} change={(field,value)=>edit({command:"shared-set",design,field,value})}
            reset={(field,label)=>!(isToggleImage(field) && captionDefinition.fields[togglePresentation]===3 && !captionDefinition.baseline[field]) && reset(field,label)}/>}
        {captionDefinition?.kind==="caption" && Object.entries(helperFields).map(([field,spec])=>{
          if(!isHelperInset(field) || !(Object.hasOwn(captionDefinition.fields,field) || Object.hasOwn(captionDefinition.baseline,field) ||
            captionSources.some(source=>Object.hasOwn(source,field))) || !matches("Layout",field,spec.label))return null
          return <PropertyNumberField key={field} field={field} label={spec.label} {...metricDisplay(field)} placeholder="Instance Value"
            spec={spec} presentation={designPixels} step={0.1} disabled={disabled} partial={layoutDrafts[field]}
            remember={value=>rememberLayout(field,value)} preview={value=>preview(field,value??undefined)}
            commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,spec.label)}/>
        })}
        {sizeLimitGroups.map(sharedSizeLimits)}
        {sharedPadding()}
        {captionDefinition && captionPositions && <>{sharedSizeControl("layout.sizing")}{sharedSizeControl("layout.width")}</>}
        {captionDefinition && matches("Layout","Overflow","Visible","Clip") &&
          <PropertyChoice field={imageOverflow} label="Overflow" value={typeof captionOverflow==="number"?captionOverflow:null}
            mixed={captionOverflow==="Mixed"} placeholder="Instance Value" options={overflowChoices}
            origin={Object.hasOwn(captionDefinition.fields,imageOverflow)?"Shared Design":"Instance Value"} disabled={disabled}
            commit={value=>void edit({command:"shared-set",design,field:imageOverflow,value})} reset={reset(imageOverflow,"Overflow")}/>}
        </InspectorSection>

        <InspectorSection label="Typography" search={search}>
        {matches("Font","Edit Font","Typography",faceLabel,sizeLabel,faceField,sizeField,...fontAxes.flatMap(axis=>[axis.field,axis.label,sampleLabel+" "+axis.label])) &&
        <FontProperty name={sample==="normal"?"Font":sampleLabel+" Font"} open={fontOpen} setOpen={setFontOpen}
          faceField={faceField} sizeField={sizeField} search={search} faceSummary={fontSummary(selectedFace,effectiveFace?"Unavailable font":"Instance Value")}
          sizeSummary={effectiveSizes.length>1?"Mixed sizes":sharedSize===undefined?undefined:formatStudioNumber(sharedSize)+" px"}>
        <FontFamilyPicker key={faceField} identity={installation} field={faceField} fieldLabel={faceLabel} caption="Family"
          defaultFace={defaults.length===1?defaults[0]:undefined} mixed={mixedFaces}
          origin={!Object.hasOwn(definition.fields,faceField) && selectedFace?(sample==="normal"?"Instance Value":"Inherited"):undefined}
          label="Creation Default" faces={fonts??[]} value={resolveSampleField<FontFaceId|undefined>(undefined,textFace,definition.fields as Record<string,FontFaceId>,sample)} disabled={disabled||!fonts}
          commit={value=>value?edit({command:"shared-set",design,field:faceField,value}):edit({command:"shared-reset",design,field:faceField})}
          reset={reset(faceField,faceLabel)}/>
        <FontVariants faces={fonts??[]} selected={selectedFace}
          original={defaults.length===1?defaults[0]:undefined} sample={sample} disabled={disabled}
          commit={value=>void edit({command:"shared-set",design,field:faceField,value})}
          reset={(label,target,kind)=>{
            if(!selectedFace)return null
            const other=kind==="weight"?"slope":"weight"
            if(defaults.length===resetFaces.length && defaults.some(face=>face[kind]!==selectedFace[kind]) &&
              defaults.every(face=>face.family===selectedFace.family && face.widthClass===selectedFace.widthClass && face[other]===selectedFace[other]))
              return reset(faceField,label)
            return target && <PropertyReset label={`Reset ${label} to Creation Defaults`} disabled={disabled}
              reset={()=>void edit({command:"shared-set",design,field:faceField,value:target.id})}/>
          }}/>
        <PropertyNumberField key={sizeField} label={sizeLabel} rowLabel="Size" value={sharedSize??null} mixed={effectiveSizes.length>1} placeholder="Instance Value" field={sizeField}
          spec={elementNumbers("MENUPAGE_START_MENU/entry/0")[textSize]} presentation={designPixels} step={0.25}
          validate={value=>captionMetricError(sizeField,value)} partial={layoutDrafts[sizeField]} remember={value=>rememberLayout(sizeField,value)}
          disabled={disabled} preview={value=>preview(sizeField,value??undefined)}
          commit={value=>{void edit({command:"shared-set",design,field:sizeField,value})}}
          resetControl={reset(sizeField,sizeLabel)}/>
        </FontProperty>}
        {sample==="normal" && captionLayoutChoices.filter(item=>matches("Typography",item.label,item.field)).map(item=>
          <CaptionLayoutChoice key={item.field} item={item} {...metricDisplay(item.field)} disabled={disabled} boundDraft={boundDraft}
            validate={value=>captionMetricError(item.field,value)}
            commit={value=>void edit({command:"shared-set",design,field:item.field,value})} reset={reset(item.field,item.label)}/>)}
        {sample==="normal" && captionMetricRows(sharedCaptionLayoutMetrics.filter(({field,label})=>matches("Typography",label,field) &&
          (!slantReferences.some(ref=>ref.field===field) || enabledMetric(slant)) &&
          (!wrapBounds.some(bound=>bound.field===field) || field===definitionBound?.field)),({field,label,step},caption)=>{
          const presentation=field==="text.scaleX" || field==="text.scaleY"?{scale:1,description:"Font scale"}:
            field===slant?{scale:1,description:"Slant"}:field===lineHeight?
              {...designPixels,description:"Use zero to follow the default line height."}:designPixels
          return <PropertyNumberField key={field} field={field} label={label} caption={caption} {...metricDisplay(field)}
            placeholder="Instance Value" spec={elementNumbers(mainHeading)[field]} step={step}
            presentation={presentation} disabled={disabled} validate={value=>{
              if(field===slant && value===0 && slantReferences.some(ref=>layoutDrafts[ref.field]!==undefined))
                return "Save or discard the slant reference draft first."
              return captionMetricError(field,value)
            }}
            partial={layoutDrafts[field]} remember={value=>rememberLayout(field,value)} preview={value=>preview(field,value??undefined)}
            commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,label)}/>
        })}
        </InspectorSection>
        <InspectorSection label="Effects" search={search}>
        {sample==="normal" && captionEffectSwitches.map(item=>{
          if(!matches("Effects",item.label,item.field))return null
          if("requires" in item && !enabledMetric(item.requires))return null
          const reading=definitionMetric(item)
          return <NumericSwitch key={item.field} field={item.field} label={item.label}
            value={typeof reading==="number"?reading===1:null} emptyLabel={reading==="Mixed"?"Mixed":"Instance Value"} disabled={disabled}
            origin={Object.hasOwn(definition.fields,item.field)?"Shared Design":"Instance Value"}
            commit={value=>void edit({command:"shared-set",design,field:item.field,value})} reset={reset(item.field,item.label)}/>
        })}
        {sample==="normal" && headingPass && captionMetricRows(headingPassOffsets.filter(item=>matches("Effects",item.label,item.field)),({field,label,step},caption)=>
          <PropertyNumberField key={field} field={field} label={label} caption={caption} {...metricDisplay(field)} placeholder="Instance Value"
            step={step} spec={elementNumbers(mainHeading)[field]} presentation={designPixels} disabled={disabled}
            partial={layoutDrafts[field]} remember={value=>rememberLayout(field,value)} preview={value=>preview(field,value??undefined)}
            commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,label)}/>)}
        {paintRows([...(sample==="normal"?effectNumbers.filter(item=>matches("Effects",item.label,item.field)).map(({field,label,step})=>{
          const resolved=definitionMetric({field})
          return {field,value:resolved,control:<PropertyNumberField key={field} field={field} label={label}
            value={typeof resolved==="number"?resolved:null} mixed={resolved==="Mixed"} placeholder="Instance Value"
            origin={Object.hasOwn(definition.fields,field)?"Shared Design":"Instance Value"}
            step={step} spec={elementNumbers(mainHeading)[field]} presentation={fontUnits} disabled={disabled}
            partial={layoutDrafts[field]} remember={value=>rememberLayout(field,value)} preview={value=>preview(field,value??undefined)}
            commit={value=>void edit({command:"shared-set",design,field,value})} resetControl={reset(field,label)}/>}
        }):[]),...effectColours.flatMap(({field:base,label,requires})=>{
          if(!enabledMetric(requires,requires===textShadowOffset?2:elementNumbers(mainHeading)[requires].original))return []
          const field=sample==="normal"?base:stateField(sample,base)
          const name=sample==="normal"?label:sampleLabel+" "+label
          const fallback=headingCaptionColours[base] as unknown as Rgba8
          if(!matches("Effects",label,name,field))return []
          const value=resolveSampleField(fallback,base,definition.fields as AppearanceValues,sample)
          return [{field,value,control:<PropertyColour key={field} field={field} label={name} value={value}
            disabled={disabled} origin={Object.hasOwn(definition.fields,field)?"Shared Design":"Inherited"}
            drafts={layoutDrafts} setDraft={rememberLayout} reset={reset(field,name)} preview={value=>preview(field,value??undefined)}
            commit={value=>edit({command:"shared-set",design,field,value})}/>}]
        })])}
        {headingPass && matches("Effects","Heading Shadow Colour",headingShadowColour) && <PropertyColour field={headingShadowColour} label="Heading Shadow Colour"
          value={definition.fields[headingShadowColour]??sourceHeadingShadowColour} origin={Object.hasOwn(definition.fields,headingShadowColour)?"Shared Design":"Inherited"}
          disabled={disabled} drafts={layoutDrafts} setDraft={rememberLayout} reset={reset(headingShadowColour,"Heading Shadow Colour")}
          preview={value=>preview(headingShadowColour,value??undefined)} commit={value=>edit({command:"shared-set",design,field:headingShadowColour,value})}/>}
        </InspectorSection>
        {definition.kind==="button-caption" && sample==="normal" && (linkedButtonArtwork || appearanceSamples.some(({id})=>resolveSampleField(null,"button.art",definition.fields as Record<string,ImageId|null>,id))) &&
          <>
          <InspectorSection label="Image Layout" search={search}>{([imageFit,imageAlignX,imageCropFields.x,imageCropFields.width] as const).map(key=>definitionImageLayout(key))}</InspectorSection>
          <InspectorSection label="Texture Mapping" search={search}>{frameCorners.map(corner=>definitionUv(`uv.${corner.id}U` as SharedUvField))}</InspectorSection></>}
        <InspectorSection label="Appearance" search={search}>
        {definition.kind==="caption" && matches("Appearance","Opacity",surfaceOpacity) && <PropertyNumberField field={surfaceOpacity} label="Opacity"
          {...metricDisplay(surfaceOpacity)} placeholder="Instance Value" spec={buttonNumbers[surfaceOpacity]}
          presentation={percentPresentation} disabled={disabled} partial={drafts[surfaceOpacity]}
          remember={value=>remember(surfaceOpacity,value)} preview={value=>preview(surfaceOpacity,value??undefined)}
          commit={value=>void edit({command:"shared-set",design,field:surfaceOpacity,value})} resetControl={reset(surfaceOpacity,"Opacity")}/>}
        {definition.kind==="button-caption" && sharedButtonStyle(definition.fields)}
        {([
          [textColour,"Text Colour",[255,150,225,255]],
          ["surface.color","Background Colour",buttonAppearance.colours["surface.color"]],
          [imageTint,"Image Tint",buttonAppearance.colours[imageTint]],
        ] as const).map(([base,label,fallback])=>{
          if(definition.kind==="caption" && base!==textColour)return null
          if(base==="surface.color" && (!definition.fields["button.treatment"] || !sharedButtonFill(definition.fields)))return null
          if(base===imageTint && !linkedTints.length && !resolveSampleField<ImageId|null>(null,"button.art",definition.fields as Record<string,ImageId|null>,sample))
            return null
          const field=sample==="normal"?base:stateField(sample,base)
          const name=sample==="normal"?label:sampleLabel+" "+label
          if(!matches("Appearance",name,label,field))return null
          return <PropertyColour key={field} field={field} label={name}
            value={resolveSampleField(base===imageTint && linkedTints.length?linkedTints[0]:fallback as Rgba8,base,definition.fields as AppearanceValues,sample)}
            mixed={base===imageTint && !Object.hasOwn(definition.fields,field) && linkedTints.some(value=>colourHex(value)!==colourHex(linkedTints[0]))} disabled={disabled}
            origin={Object.hasOwn(definition.fields,field)?"Shared Design":"Inherited"}
            drafts={drafts} setDraft={remember} reset={reset(field,name)} preview={value=>preview(field,value??undefined)}
            commit={value=>edit({command:"shared-set",design,field,value})}/>
        })}
        </InspectorSection>
        </>}
        {paint && groups.length>0 && <InspectorSection label="Selection Colours" search={search}>
          <SelectionColourRows groups={groups} paint={paint} sample={paintSample} disabled={disabled}/>
        </InspectorSection>}
        {matches("Find Uses") && <Button variant="outline" size="sm" onClick={()=>setShowUses(value=>!value)} aria-expanded={showUses}>Find Uses</Button>}
        {matches("Find Uses") && showUses && uses}
        {leave && <Button size="sm" variant="ghost" onClick={leave}>This Screen</Button>}
      </FieldGroup>
    </div>
  </ScrollArea></section></ModifiedProperties.Provider>
}

function useSourceSize(identity:string,...images:(ImageId|null|undefined)[]) {
  // Include each raster revision so replacing an imported image refreshes its measurement.
  const signature=JSON.stringify([...new Set(images.map(image=>image??null))].sort().map(image=>[image,image && frontendImages[image]?.raster,image && frontendImages[image]?.issue]))
  const [sample,setSample]=useState<{identity:string;signature:string;value:string}>()
  useEffect(()=>{
    const sources=JSON.parse(signature) as [ImageId|null,string|null,string|null][]
    if(!sources.some(([image])=>image))return
    let active=true
    Promise.all(sources.map(async([image,,issue])=>{
      if(!image)return "Unassigned"
      if(issue)return "Unavailable"
      try{
        const raster=await designImageRaster(identity,{image,mask:null})
        return formatStudioNumber(raster.width)+" × "+formatStudioNumber(raster.height)
      }catch{return "Unavailable"}
    })).then(sizes=>{
      if(active)setSample({identity,signature,value:sizes.every(size=>size===sizes[0])?sizes[0]:"Mixed"})
    })
    return ()=>{active=false}
  },[identity,signature])
  if(!images.some(Boolean))return "Unassigned"
  return sample?.identity===identity && sample.signature===signature?sample.value:"Reading source size…"
}

function ArtworkSourceSize({installation,images,sample}:{installation:string;images:(ImageId|null)[];sample:AppearanceSample}){
  const size=useSourceSize(installation,...images)
  const prefix=sample==="normal"?"":appearanceSamples.find(state=>state.id===sample)!.label+" "
  return <dl className="property-row" data-property-id={sample==="normal"?"source.rasterSize":stateField(sample,"source.rasterSize")}>
    <dt>{prefix}Source Size</dt><dd role="status">{size}</dd>
  </dl>
}

function PropertyNumberField({label,rowLabel=label,marker,caption,value,spec,step=1,commit,partial,remember,preview,disabled,field,resetControl,validate,presentation,origin,help,mixed,commitUnchanged=false,placeholder="Unset"}:{label:string;rowLabel?:string;marker?:string;caption?:string;value:number|null;origin?:string;help?:string;mixed?:boolean;commitUnchanged?:boolean;placeholder?:string;
  field?:string;resetControl?:ReactNode;
  validate?:(value:number)=>string|null;
  presentation?:{scale:number;suffix?:string;description:string};
  spec:NumberSpec;step?:number;commit:(value:number)=>void;partial?:string;remember:(text:string|undefined)=>void;
  preview:(next:number|null)=>void;disabled:boolean}) {
  const id=useId()
  const edited=useRef(false)
  const composition=useCompositionBlur()
  const [text,setText]=useState<string|null>(null)
  const [attempted,setAttempted]=useState(false)
  const [lengthError,setLengthError]=useState("")
  const unitScale=presentation?.scale??1
  const unit=presentation?presentation.suffix:marker||caption?"px":null
  const displayed=value===null?null:value*unitScale
  const min=spec.min*unitScale,max=spec.max*unitScale
  const canonical=(next:number)=>normalizeAuthoredNumber(next/unitScale)
  const expressions=supportsLayoutExpression(field)
  const draftLimit=expressions?geometryDraftLimit:128
  const [draft,setDraft]=useState<number|null>(displayed)
  useEffect(()=>setDraft(displayed),[displayed])
  const inRange=(next:number|null):next is number=>next!==null && Number.isFinite(next) && next>=min && next<=max
  function candidateError(next:number|null){
    if(!inRange(next) || canonical(next)<spec.min || canonical(next)>spec.max)
      return `Enter a number from ${formatStudioNumber(min)} to ${formatStudioNumber(max)}.`
    if(spec.integer && !Number.isInteger(next/unitScale))return "Enter a whole number."
    return validate?.(canonical(next))??null
  }
  function read(raw:string){
    const parsed=parsePropertyNumberDraft(raw,field)
    return {value:parsed.value,error:parsed.error??candidateError(parsed.value)}
  }
  function update(raw:string){
    if(raw.length>draftLimit){
      setLengthError(`Enter up to ${draftLimit} characters. Your previous entry is still here.`)
      preview(null)
      return
    }
    setLengthError("")
    edited.current=true
    setAttempted(false)
    if(composition.active.current){setText(raw);remember(raw);return}
    const {value:next,error}=read(raw)
    setText(error?null:raw)
    remember(error?raw:undefined)
    if(next!==null && !error)setDraft(next)
    preview(next===null || error?null:canonical(next))
  }
  function accept(next:number){
    edited.current=false
    remember(undefined)
    preview(null)
    setText(null)
    setAttempted(false)
    const authored=canonical(next)
    setDraft(mixed?null:authored*unitScale)
    if(authored!==value || commitUnchanged)commit(authored)
  }
  function finish(raw:string){
    if(disabled || lengthError || raw.length>draftLimit || partial===undefined && !edited.current)return
    const {value:next,error}=read(raw)
    if(next===null || error){setText(null);remember(raw);preview(null);setAttempted(true);return}
    accept(next)
  }
  const expressionHelp=expressions?"Calculate a value with =, for example =(80 + 20) / 2.":undefined
  const raw=text??partial
  const error=lengthError || (partial===undefined || composition.active.current?null:read(partial).error)
  const incomplete=raw!==undefined && (/^[+-]?(?:\d*\.)?$/.test(raw.trim()) ||
    expressions && raw.trimStart().startsWith("=") && /[=+*/(-]\s*$/.test(raw))
  const showError=error && (!!lengthError || attempted || !edited.current || !incomplete)
  const control=<NumberField id={id} value={draft} format={inputNumberFormat} locale="en-US"
    disabled={disabled} allowOutOfRange onValueChange={(next,details)=>{
    if(details.reason.startsWith("input-"))return
    if(next===null || candidateError(next)){details.cancel();return}
    setDraft(next)
    preview(canonical(next))
  }} min={min} max={max}
    step={step} smallStep={!spec.integer && (marker||caption||unit==="px")?0.1:undefined} size="sm" onValueCommitted={(next,details)=>{
      if(!details.reason.startsWith("input-") && next!==null && !candidateError(next))accept(next)
    }}>
    <NumberFieldGroup className="flex items-center" aria-invalid={!!error}>
      <NumberFieldInput id={id} aria-label={label}
        aria-labelledby={marker||caption?undefined:propertyLabelIds(id,label,shortPropertyLabel(rowLabel))}
        placeholder={mixed?"Mixed":value===null?placeholder:undefined}
        aria-description={[presentation?.description??(marker||caption?"Design pixels":undefined),origin,help,expressionHelp].filter(Boolean).join(" · ") || undefined}
        title={expressionHelp} aria-describedby={showError?id+"-error":undefined}
        aria-invalid={!!error} value={raw??(draft===null?"":formatStudioNumber(draft))}
        onCompositionStart={event=>{composition.onCompositionStart(event);preview(null)}}
        onCompositionEnd={event=>{
          if(!composition.onCompositionEnd(event))update(event.currentTarget.value)
        }}
        onBlur={event=>composition.blur(event,finish)}
        onPaste={event=>{
          // Paste into the actually displayed text at the native caret. Base
          // UI's default splice works against its internal, unrounded string.
          event.preventBaseUIHandler()
        }}
        onKeyDown={event=>{
          if(composition.active.current || event.nativeEvent.isComposing){event.preventBaseUIHandler();return}
          if(event.key==="Escape"){
            if(!edited.current && !lengthError && partial===undefined && event.currentTarget.closest(".property-compound-body"))return
            event.preventDefault();event.stopPropagation()
            edited.current=false;setLengthError("")
            remember(undefined);preview(null);setDraft(displayed);setText(null);setAttempted(false)
          }else if(event.key==="Enter"){
            event.preventDefault();finish(event.currentTarget.value)
          }else if(event.key.length===1)event.preventBaseUIHandler()
          else if(error && (event.key==="ArrowUp" || event.key==="ArrowDown"))event.preventDefault()
        }}
        onChange={event=>{
          event.preventBaseUIHandler()
          update(event.currentTarget.value)
        }}/>
      {unit && <span className="property-unit" aria-hidden="true">{unit}</span>}
    </NumberFieldGroup>
  </NumberField>
  const feedback=showError && <FieldError className="sr-only" id={id+"-error"}>{error}</FieldError>
  return <Field className="property-row" data-property-id={field} data-invalid={!!error} {...propertyPresentation(resetControl,origin)}>
    {marker || caption?<FieldLabel htmlFor={id} title={label}>{caption??marker}</FieldLabel>:
      <PropertyLabel id={id} term={label} display={shortPropertyLabel(rowLabel)}/>}
    <div className="property-value-action">{control}{resetControl}</div>{feedback}
    {help && <FieldDescription>{help}</FieldDescription>}
  </Field>
}

type Choice<T> = {value:T;label:string;disabled?:boolean;reason?:string;filename?:string;help?:string}

function SettingSampleNumber({id,label,value,min,max,integer,step,commit,disabled=false}:SettingNumberProps){
  const [partial,remember]=useState<string>()
  return <PropertyNumberField field={id} label={label+" Sample Value"} rowLabel="Sample Value" value={value}
    spec={{min,max,integer}} step={step} commit={commit} disabled={disabled} partial={partial} remember={remember} preview={()=>{}}/>
}

function CaptionLayoutChoice({item,value,disabled,boundDraft,validate,commit,reset,origin,mixed=value===null}:{
  item:typeof captionLayoutChoices[number];value:number|null;disabled:boolean;boundDraft:boolean;mixed?:boolean;
  validate:(value:number)=>string|null;commit:(value:number)=>void;reset:ReactNode;origin?:string
}){
  const {field,label}=item
  if(field===proportionalSpacing){
    const checked=value===null?null:value===1
    return <NumericSwitch field={field} label={label} value={checked} emptyLabel={mixed?"Mixed":"Instance Value"} disabled={disabled}
      problem={validate(checked===true?0:1)} commit={commit} reset={reset}
      origin={origin}/>
  }
  const options=item.options.map(option=>{
    const reason=option.value===value?null:boundDraft?"Save or discard the wrap edge draft before changing this option.":validate(option.value)
    return {...option,disabled:!!reason,reason:reason??undefined}
  })
  return <PropertyChoice field={field} label={label} value={value} options={options}
    mixed={mixed} placeholder="Instance Value" disabled={disabled}
    commit={commit} reset={reset} origin={origin}/>
}

const overflowChoices=[{value:ImageOverflow.Visible,label:"Visible"},{value:ImageOverflow.Clip,label:"Clip"}]

function PropertyChoice<T extends number|string>({field,label,rowLabel=label,value,options,disabled,commit,reset,origin,help,mixed,placeholder="Unavailable",triggerRef}:{field:string;label:string;rowLabel?:string;value:T|null;origin?:string;help?:string;mixed?:boolean;commitUnchanged?:boolean;placeholder?:string;triggerRef?:React.Ref<HTMLButtonElement>;
  options:Choice<T>[];disabled:boolean;commit:(value:T)=>void;reset:ReactNode}) {
  const id=useId()
  const blocked=[...new Set(options.filter(option=>option.disabled && option.reason).map(option=>option.reason))]
  const base=field.replace(/^state\.(selected|hovered|focused|pressed|disabled)\./,"")
  const treatments=inspectorPresentation.pickerPreviews
  const visual=(["stroke","stroke-position","fill","corner"] as const).find(kind=>treatments[kind].includes(base))
  const selected=options.find(option=>option.value===value)
  const optionLabel=(option:Choice<T>)=>visual?<span className="property-choice-option">
    <span aria-hidden="true" className="property-choice-sample" data-sample={visual} data-value={option.value}/>
    <span>{option.label}</span></span>:option.label
  return <Field className="property-row" data-property-id={field} {...propertyPresentation(reset,origin)}>
    <PropertyLabel id={id} term={label} display={shortPropertyLabel(rowLabel)}/>
    <div className="property-value-action">
      <Select<T> value={value} items={options} disabled={disabled||options.length===0||options.length===1 && value!==null}
        onValueChange={next=>{if(next!==null && next!==value)commit(next)}}>
        <SelectTrigger ref={triggerRef} id={id} aria-label={label} aria-labelledby={propertyLabelIds(id,label,shortPropertyLabel(rowLabel))} aria-description={[origin,...blocked].filter(Boolean).join(" · ") || undefined} aria-describedby={help?id+"-help":undefined}
          title={[selected?.label??(mixed?"Mixed":placeholder),selected?.help,origin].filter(Boolean).join(" · ")}
          size="sm" className="min-w-0 flex-1"><SelectValue placeholder={mixed?"Mixed":placeholder}>
            {selected?optionLabel(selected):undefined}</SelectValue></SelectTrigger>
        <SelectContent data-property-options="" className="property-choice-list"><SelectGroup>{options.map(option=>
          <SelectItem key={option.value} value={option.value} disabled={option.disabled}
            aria-label={option.label} title={option.reason??option.filename??option.help} aria-description={option.reason??option.filename??option.help}>
            <span className="min-w-0">{optionLabel(option)}
              {option.disabled && option.reason && <small className="block whitespace-normal">{option.reason}</small>}</span>
          </SelectItem>)}</SelectGroup></SelectContent>
      </Select>
      {reset}
    </div>
    {help && <FieldDescription id={id+"-help"}>{help}</FieldDescription>}
  </Field>
}

type ActionOwner={owner:BrowserRow;binding?:NavigationBinding;originalBinding?:NavigationBinding;previewRestriction?:string;settingOverride?:string}

function BindingPicker({field,label,value,options,mixed,disabled,commit,reset,triggerRef}:{
  field:"behavior.action"|"behavior.target"|"behavior.setting";label:string;value:string|null;options:Choice<string>[];mixed:boolean;
  disabled:boolean;commit:(value:string)=>void;reset?:ReactNode;triggerRef?:React.Ref<HTMLButtonElement>
}){
  const id=useId()
  const selected=options.find(item=>item.value===value)??null
  return <Field className="property-row" data-property-id={field}
    data-action-id={field==="behavior.action" && !mixed?value:undefined} {...propertyPresentation(reset)}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="property-value-action">
      <Combobox items={options} value={selected} disabled={disabled}
        isItemEqualToValue={(item,current)=>item.value===current.value}
        itemToStringLabel={item=>item.label} itemToStringValue={item=>item.value}
        filter={(item,query)=>(item.label+" "+item.value).toLowerCase().includes(query.trim().toLowerCase())}
        onValueChange={(item,details)=>{
          if(details.reason!=="item-press"){details.cancel();return}
          if(item && !item.disabled && item.value!==value)commit(item.value)
        }}>
        <ComboboxTrigger id={id} ref={triggerRef} aria-label={label} disabled={disabled}
          render={<Button type="button" size="sm" variant="outline" className="min-w-0 flex-1 justify-between"/>}>
          <span className="min-w-0 truncate">{selected?.label??(mixed?"Mixed":value?"Unavailable":"Choose a screen")}</span>
        </ComboboxTrigger>
        <ComboboxContent data-property-options="" aria-label={label}>
          <ComboboxInput aria-label={"Search "+label} placeholder={"Search "+label} showTrigger={false}/>
          <ComboboxEmpty>No matches</ComboboxEmpty>
          <ComboboxList>{item=><ComboboxItem key={item.value} value={item} disabled={item.disabled}
            aria-label={item.label} aria-description={item.reason} title={item.value}>{item.label}</ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {reset}
    </div>
  </Field>
}

type HierarchyInspector={hierarchy:MenuHierarchy;ids:string[];owners:ReadonlyMap<string,BrowserRow>;editor?:HierarchyEditor;
  revision:number;edit:(command:EditCommand)=>Promise<boolean>}

function placementBaseline(ids:string[],owners:ReadonlyMap<string,BrowserRow>){
  const created=ids.filter(id=>owners.get(id)?.instance).length
  if(!created)return "Original"
  return created===ids.length?"Creation Defaults":"Each Baseline"
}

function HierarchyParentProperty({hierarchy,ids,owners,editor,revision,edit,disabled}:HierarchyInspector & {disabled:boolean}){
  const paths=useMemo(()=>hierarchyParentPaths(hierarchy,owners),[hierarchy,owners])
  const roots=hierarchyMoveRoots(hierarchy,ids)
  const current=hierarchy.parents[ids[0]]
  const mixed=ids.some(id=>hierarchy.parents[id]!==current)
  const options=Array.from(paths).filter(([target])=>(!mixed && target===current) || eligibleHierarchyParent(hierarchy,ids,target,editor))
    .map(([value,label])=>({value,label,filename:value}))
  const baseline=placementBaseline(ids,owners)
  const restore=()=>edit(ids.length===1?{command:"reset",element:ids[0],field:"core.parent"}:
    {command:"reset",elements:ids,field:"core.parent",expectedRevision:revision})
  return <PropertyChoice field="core.parent" label="Parent" value={mixed?null:current} mixed={mixed} options={options}
    origin={mixed?undefined:current} disabled={disabled || ids.some(id=>!hierarchy.available.includes(id))}
    help={roots.length<ids.length?"Selected descendants move with their parent. Reset restores each selected Parent.":undefined}
    reset={canResetHierarchyParents(hierarchy,ids,editor) && <PropertyReset label={`Reset Parent to ${baseline}`} disabled={disabled} reset={()=>void restore()}/>}
    commit={parent=>{
      const moving=roots.filter(id=>hierarchy.parents[id]!==parent)
      if(moving.length)void edit({command:"hierarchy",elements:moving,parent,index:hierarchy.children[parent].length,expectedRevision:revision})
    }}/>
}

function SelectionVisualOrder({hierarchy,ids,owners,revision,edit,disabled,partial,remember,preview}:HierarchyInspector & {
  disabled:boolean;partial?:string;remember:(value?:string)=>void;preview:(index:number|null)=>void
}){
  const ranks=ids.map(id=>hierarchy.children[hierarchy.parents[id]].indexOf(id))
  const mixed=ranks.some(rank=>rank!==ranks[0])
  const groups=hierarchyOrderGroups(hierarchy,ids)
  const max=Math.min(...Array.from(groups,([parent,group])=>hierarchy.children[parent].length-group.length))
  const restore=()=>{remember(undefined);preview(null);void edit({command:"reset",field:"core.order",elements:ids,expectedRevision:revision})}
  const baseline=placementBaseline(ids,owners)
  return <PropertyNumberField field="core.order" label="Visual Order" value={mixed?null:ranks[0]} mixed={mixed}
    spec={{min:0,max,integer:true}} disabled={disabled} partial={partial} remember={remember} preview={preview}
    help="Selected siblings move together, starting at this position in each parent."
    commit={index=>void edit({command:"order-selection",elements:ids,index,expectedRevision:revision})}
    resetControl={canResetHierarchyOrder(hierarchy,ids) && <PropertyReset label={`Reset Visual Order to ${baseline}`}
      disabled={disabled} reset={restore}/>}/>
}

export function ElementActions({selection,revision,screens,editor,disabled,edit,navigate}:{
  selection:ActionOwner[];revision:number;screens:MenuDocument[];editor?:Record<string,{"core.name"?:string}>;
  disabled:boolean;edit:(command:EditCommand)=>Promise<boolean>;navigate?:()=>void;
}) {
  const [assignmentRevision,setAssignmentRevision]=useState<number|null>(null)
  const actionTrigger=useRef<HTMLButtonElement>(null)
  const [saving,setSaving]=useState(false)
  const editable=selection.every(({owner})=>canAssignMenuNavigation(owner.id,owner.instance))
  const actions=selection.map(({owner,binding})=>effectiveMenuAction(owner,binding))
  const action=actions[0],mixedAction=actions.some(value=>value!==action)
  const kinds=actions.map((value,index)=>value===changeMenuAction?"Navigation":selection[index].binding && isVisualCommand(value)?"Command":value?"Source Action":"Unassigned")
  const canCommand=selection.every(({owner})=>canAssignMenuNavigation(owner.id,owner.instance,"registered-command"))
  const resolutions=selection.map(({owner,binding})=>resolveDesignNavigationTarget(screens,owner,binding))
  const targets=resolutions.map(result=>result.status==="ready"?result.screen:undefined)
  const targetIds=targets.map((screen,index)=>screen?.id??selection[index].binding?.["behavior.target"])
  const mixedTarget=targetIds.some(id=>id!==targetIds[0])
  const target=mixedTarget?undefined:targets[0]
  const screenName=(screen:MenuDocument)=>editor?.[screen.id]?.["core.name"]??screen.name
  const {owner}=selection[0]
  const options=editable && owner.screen && selection.every(item=>item.owner.screen?.id===owner.screen?.id)?supportedMenuTargets(screens,owner.screen):[]
  const pending=assignmentRevision===revision && (mixedAction || action!==changeMenuAction)
  const locked=disabled||saving
  const origins=selection.map(({owner,binding,originalBinding})=>{
    if(owner.entry)return binding?"Local override":"Source"
    if(binding?.["behavior.action"]!==originalBinding?.["behavior.action"] ||
        binding?.["behavior.target"]!==originalBinding?.["behavior.target"])return "Local override"
    return owner.instance?"Creation Defaults":"Original"
  })
  const modified=origins.includes("Local override")
  const contexts=selection.map(({owner,previewRestriction},index)=>{
    const resolved=resolutions[index]
    return [owner.screen && screenName(owner.screen),previewRestriction,
      resolved.status==="unavailable" && resolved.reason].filter(Boolean).join(" · ")
  })
  const resetScope=selection.every(({owner})=>owner.instance)?"Creation Defaults":
    selection.every(({owner})=>!owner.instance)?"Original":"Each Baseline"
  const address=selection.length===1?{element:owner.id,expectedRevision:revision}:{elements:selection.map(({owner})=>owner.id),expectedRevision:revision}

  async function save(request:EditCommand) {
    setSaving(true)
    try {if(await edit(request))setAssignmentRevision(null)}
    finally {setSaving(false)}
  }
  function assign(target:string|null) {
    if(target===null && !actions.some(Boolean)){setAssignmentRevision(null);return}
    void save({command:"behavior",...address,target})
  }

  const sourceSettings=selection.map(({owner})=>owner.id===owner.entry?.id?sourceSetting(owner.entry):undefined)
  if(sourceSettings.every(Boolean)){
    const values=selection.map((item,index)=>item.settingOverride??sourceSettings[index]!.id)
    const mixed=values.some(value=>value!==values[0])
    const options=Array.from(settingRegistry(screens)).flatMap(([value,entry])=>
      sourceSettings.every(source=>source!.type===sourceSetting(entry)?.type)?[{value,label:entry.caption??value}]:[])
    const changed=selection.some(item=>item.settingOverride!==undefined)
    return <section className="property-fields" aria-label="Selected actions"><FieldSet className="min-w-0 gap-2">
      <FieldLegend variant="label">Binding</FieldLegend>
      <dl className="property-row" data-property-id="behavior.kind"><dt>Binding Kind</dt><dd>Setting</dd></dl>
      <BindingPicker field="behavior.setting" label="Setting" value={mixed?null:values[0]} mixed={mixed}
        options={options} disabled={locked || !options.length} commit={value=>void save({command:"set",...address,field:"behavior.setting",value})}
        reset={changed && <PropertyReset label="Reset Setting to Original" disabled={locked} reset={()=>void save({command:"reset",...address,field:"behavior.setting"})}/>}/>
      {!options.length && <FieldDescription>These controls require different setting types.</FieldDescription>}
      <dl className="property-row"><dt>Binding Source</dt><dd>{changed?selection.every(item=>item.settingOverride)?"Local override":"Mixed":"Source"}</dd></dl>
    </FieldSet></section>
  }
  if(!editable && !actions.some(Boolean)){
    const sourceLabels=selection.every(({owner})=>owner.entry?.action==="MENUACTION_LABEL" || standardMenuTextRole(owner.id)==="heading")
    return <section className="property-fields" aria-label="Selected actions"><FieldDescription>
      {sourceLabels?"This source label has no activation binding.":selection.length===1?"This item has no activation binding.":"These items have no activation binding."}
    </FieldDescription></section>
  }
  return <section className="property-fields" aria-label="Selected actions" onKeyDown={event=>{
    if(event.key!=="Escape" || !pending || event.defaultPrevented || !event.currentTarget.contains(event.target as Node))return
    event.preventDefault();event.stopPropagation()
    setAssignmentRevision(null);actionTrigger.current?.focus()
  }}>
    <FieldSet className="min-w-0 gap-2"><FieldLegend variant="label">Binding</FieldLegend>
      <dl className="property-row" data-property-id="behavior.kind"><dt>Binding Kind</dt>
        <dd>{pending?"Navigation":kinds.every(kind=>kind===kinds[0])?kinds[0]:"Mixed"}</dd></dl>
      {editable?<BindingPicker field="behavior.action" label="Action" triggerRef={actionTrigger}
        value={pending?changeMenuAction:mixedAction?null:action??"unassigned"} mixed={mixedAction && !pending} disabled={locked}
        options={[{value:"unassigned",label:"Unassigned"},
          {value:changeMenuAction,label:"Change Menu",disabled:!options.length,reason:options.length?undefined:"No compatible target screen."},
          ...(canCommand?Object.entries(registeredVisualCommands).map(([value,command])=>({value,label:command.label})):[])]}
        commit={value=>{
          if(value===changeMenuAction)setAssignmentRevision(revision)
          else if(pending && !mixedAction && value===action)setAssignmentRevision(null)
          else if(isVisualCommand(value))void save({command:"behavior",...address,action:value})
          else assign(null)
        }}
        reset={modified?<PropertyReset label={"Reset Action to "+resetScope} disabled={locked}
          reset={()=>void save({command:"reset",...address,field:"behavior.action"})}/>:null}/>:
        <dl className="property-row" data-property-id="behavior.action" data-action-id={mixedAction?undefined:action}>
          <dt>Action</dt><dd>{mixedAction?"Mixed":action===changeMenuAction?"Change Menu":action??"Unassigned"}</dd>
        </dl>}
      {!pending && !mixedAction && editable && isVisualCommand(action) &&
        <dl className="property-row" data-property-id="behavior.trigger"><dt>Trigger</dt><dd>Activate</dd></dl>}
      {(pending || !mixedAction && (action===changeMenuAction || !!target && !mixedTarget)) && <>
        <dl className="property-row" data-property-id="behavior.trigger"><dt>Trigger</dt><dd>Activate</dd></dl>
        {editable?<BindingPicker field="behavior.target" label="Target Screen"
          value={mixedTarget?null:targetIds[0]??null} mixed={mixedTarget} disabled={locked||!options.length}
          options={options.map(screen=>({value:screen.id,label:screenName(screen)}))}
          commit={assign}/>:
          <dl className="property-row" data-property-id="behavior.target"><dt>Target Screen</dt><dd>{mixedTarget?"Mixed":target?screenName(target):"Unavailable"}</dd></dl>}
        {pending && <FieldDescription>Choose a target to assign this Action.</FieldDescription>}
        {!pending && <Button size="sm" variant="outline" disabled={!target||!navigate||saving}
          onClick={navigate}><AppWindow data-icon="inline-start"/>Open Assigned Screen</Button>}
      </>}
      {(pending || modified || actions.some(Boolean)) && <>
        <dl className="property-row"><dt>Context</dt><dd>{contexts.every(context=>context===contexts[0])?contexts[0]:"Mixed"}</dd></dl>
        <dl className="property-row"><dt>Binding Source</dt><dd>{origins.every(origin=>origin===origins[0])?origins[0]:"Mixed"}</dd></dl>
      </>}
    </FieldSet>
  </section>
}

export type GameLanguageInspector = {inventory:GameTextInventory;saved:string;savedId:string}
export function GameLanguageProperty({game,readOnly,edit}:{game:GameLanguageInspector;readOnly:boolean;edit:(command:EditCommand)=>void}) {
  const {selected,effective}=gameLanguage(game.inventory,game.savedId)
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
  ownerModified:boolean
  shared:boolean
  original:CaptionValues
  values:CaptionValues
  modeBaseline?:CaptionMode
  resolved:ReturnType<typeof resolveCaption> & {translationFallback?:"english"|"original"}
  generatedKey?:string
  availableLanguage:boolean
  resources:Readonly<Record<string,string>>
  validate:(field:CaptionField,value:string)=>string|null
}
type SettingCaptionEditor={
  owner:string;label:string;field:string;values:CaptionValues;stored:CaptionValues;resolved:CaptionInspector["resolved"]
  resources:CaptionInspector["resources"];available:boolean;modified:boolean;linked:boolean;locked:boolean;local:readonly string[];inherited:SharedValues
  partial:(field:CaptionContentField)=>string|undefined
  remember:(field:CaptionContentField,value:string|undefined)=>void
  preview:(field:CaptionContentField,value:string|null)=>void
  validate:CaptionInspector["validate"]
}
type SettingValueLayoutEditor={
  owner:string;gap:boolean;enhanced:boolean;align:number;spacing?:number;locked:boolean;linked:boolean;
  local:readonly string[];inherited:SharedValues;partial?:string;remember:(value:string|undefined)=>void;preview:(value:number|null)=>void
}
type SelectionCaptionEditing={
  language:string;available:boolean;resources:CaptionInspector["resources"]
  validate:CaptionInspector["validate"]
  preview:(field:CaptionContentField,value:string|null)=>void
  change:(field:CaptionField,value?:string,target?:FontResetTarget)=>Promise<boolean>
}
const contentFields = {
  literal:{field:"text.literal",label:"Text"},
  gxt:{field:"text.key",label:"Game Text Resource"},
  formatted:{field:"text.formatted",label:"Formatted Text"},
} as const
const fallbackLabel = "Fallback Text"

function CaptionResource({value,resources,unavailable,disabled,commit,reset,mixed,origin,validate,label="Game Text Resource",property="text.key"}:{
  mixed?:boolean;origin?:string;validate?:(value:string)=>string|null;label?:string;property?:string
  value:string;resources:CaptionInspector["resources"];unavailable:boolean;disabled:boolean;commit:(value:string)=>void;reset:ReactNode
}) {
  const id=useId()
  const items=useMemo(()=>Object.entries(resources).filter(([key])=>
    /^[A-Za-z0-9_]{1,7}$/.test(key)).map(([key,caption])=>({key,caption})),[resources])
  const selected=items.find(item=>item.key===value)??(value?{key:value,caption:""}:null)
  const [rejected,setRejected]=useState<string|null>(null)
  useEffect(()=>setRejected(null),[value,resources])
  const issue=rejected??(unavailable?"The game text resource is unavailable for this caption.":null)
  const errorId=issue?id+"-error":undefined
  return <Field className="property-row" data-property-id={property} data-invalid={!!issue} {...propertyPresentation(reset,origin)}>
    <PropertyLabel id={id} term={label}/>
    <div className="property-value-action">
      <Combobox items={items} value={selected} disabled={disabled} limit={80}
        itemToStringLabel={item=>item.key} itemToStringValue={item=>item.key}
        filter={(item,search)=>item.key.toLowerCase().includes(search.toLowerCase()) ||
          item.caption.toLowerCase().includes(search.toLowerCase())}
        onValueChange={item=>{
          if(!item)return
          const reason=validate?.(item.key)??null
          setRejected(reason)
          if(!reason && item.key!==value)commit(item.key)
        }}>
        <ComboboxInput id={id} aria-label={label} aria-labelledby={propertyLabelIds(id,label)} placeholder={mixed?"Mixed":"Search game text"} className="min-w-0 flex-1" disabled={disabled}
          aria-invalid={!!issue} aria-describedby={errorId}/>
        <ComboboxContent data-property-options=""><ComboboxEmpty>No matching game text</ComboboxEmpty>
          <ComboboxList>{item=><ComboboxItem key={item.key} value={item}>
            <span className="shrink-0">{item.key}</span><span className="truncate">{item.caption}</span>
          </ComboboxItem>}</ComboboxList>
        </ComboboxContent>
      </Combobox>
      {reset}
    </div>
    {issue && <FieldError className="sr-only" id={errorId}>{issue}</FieldError>}
  </Field>
}

function CaptionText({field,label,value,stored,partial,disabled,validate,preview,remember,commit,reset,mixed,origin,property}:{
  mixed?:boolean;origin?:string;property?:string
  field:CaptionContentField;label:string;value:string;stored:boolean;partial?:string;disabled:boolean
  validate:(value:string)=>string|null;preview:(value:string|null)=>void
  remember:(value:string|undefined)=>void;commit:(value:string)=>Promise<boolean>;reset:ReactNode
}) {
  const id=useId()
  const [draft,setDraft]=useState<string|null>(null)
  const [saving,setSaving]=useState(false)
  const inFlight=useRef(false)
  const composition=useCompositionBlur<HTMLTextAreaElement>()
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
  async function finish(next:string,explicit=false) {
    if(disabled || inFlight.current || composition.active.current ||
      draft===null && partial===undefined && next===value && (!explicit || stored))return
    const problem=validate(next)
    if(problem){setDraft(next);remember(next);preview(null);return}
    if(stored && value===next){cancel();return}
    inFlight.current=true
    setSaving(true)
    preview(null)
    if(await commit(next)) cancel()
    else remember(next)
    inFlight.current=false
    setSaving(false)
  }
  return <Field className="property-row" data-property-id={property??field} data-invalid={!!error} {...propertyPresentation(reset,origin)}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="property-value-action">
      <Textarea id={id} className="min-h-8 w-full min-w-0 flex-1 resize-y text-sm" rows={formatted?3:1}
        placeholder={mixed?"Mixed":field==="text.fallback"?"Optional":undefined} disabled={disabled} readOnly={saving} value={text} maxLength={8192}
        aria-invalid={!!error} aria-describedby={[error && id+"-error",canRetry && id+"-retry",formatted && id+"-help"].filter(Boolean).join(" ")||undefined}
        onChange={event=>{const next=event.currentTarget.value;setDraft(next);if(composition.active.current)remember(next);else update(next)}}
        onCompositionStart={composition.onCompositionStart}
        onCompositionEnd={event=>{
          if(!composition.onCompositionEnd(event))update(event.currentTarget.value)
        }}
        onBlur={event=>{if(composition.active.current || !canRetry)composition.blur(event,next=>void finish(next))}}
        onKeyDown={event=>{
          if(event.nativeEvent.isComposing || composition.active.current || inFlight.current)return
          if(event.key==="Escape"){event.preventDefault();event.stopPropagation();cancel()}
          if(event.key==="Enter" && (event.ctrlKey||event.metaKey)){event.preventDefault();void finish(event.currentTarget.value,true)}
        }}/>
      {reset}
    </div>
    {canRetry && <span className="sr-only" role="status" id={id+"-retry"}>Couldn’t save this caption. Press Ctrl+Enter to retry or Esc to discard.</span>}
    {error && <FieldError className="sr-only" id={id+"-error"}>{error}</FieldError>}
    {formatted && <FieldDescription id={id+"-help"}>{formattedCaptionHelp}</FieldDescription>}
  </Field>
}

function TogglePresentationFields({identity,mode,images,staged,remember,disabled,change,preview,reset,origin,visible}:{
  identity:string;mode:number;images:ImageResourceValues;staged:boolean;remember:(value:boolean)=>void;disabled:boolean;
  change:(field:ToggleImage|typeof togglePresentation,value:ImageId|number|null)=>Promise<boolean>
  preview:(field:ToggleImage,value?:ImageId|null)=>void;reset:(field:ToggleImage|typeof togglePresentation,label:string)=>ReactNode
  origin:(field:string)=>string|undefined;visible:(field:string,label:string)=>boolean}){
  const complete=toggleImageFields.every(field=>!!images[field] && !frontendImages[images[field] as ImageId]?.issue)
  const value=staged?3:mode
  async function choose(next:number){
    if(next===3 && !complete){remember(true);return}
    if(await change(togglePresentation,next))remember(false)
  }
  return <>
    {visible(togglePresentation,toggleSpec.label) && <PropertyChoice field={togglePresentation} label={toggleSpec.label}
      options={toggleSpec.labels.map((label,value)=>({label,value}))} value={value} disabled={disabled} origin={origin(togglePresentation)}
      commit={next=>void choose(next)} reset={staged?<PropertyReset label="Discard State Images draft" disabled={disabled} reset={()=>remember(false)}/>:reset(togglePresentation,toggleSpec.label)}
      help={staged && !complete?incompleteToggleImages:undefined}/>}
    {value===3 && toggleImageFields.filter(field=>visible(field,toggleImages[field])).map(field=><ImageResourcePicker key={field} field={field}
      identity={identity} label={toggleImages[field]} value={images[field]??null} disabled={disabled}
      items={buttonImageOptions().map(item=>({...item,error:item.value?frontendImages[item.value as ImageId]?.issue:
        mode===3?"Choose another presentation before clearing required state artwork.":undefined}))}
      preview={next=>preview(field,next as ImageId|null|undefined)} commit={next=>void change(field,next as ImageId|null)} reset={reset(field,toggleImages[field])}/>)}
    {staged && <Button variant="outline" size="sm" disabled={disabled || !complete} onClick={()=>void choose(3)}>Apply State Images</Button>}
  </>
}

function SettingLabelProperty({item,disabled,edit,open}:{item:SettingCaptionEditor;disabled:boolean;
  edit:(command:EditCommand)=>Promise<boolean>;open:(owner:string)=>void}){
  const mode=item.values["text.mode"]??"gxt",field=contentFields[mode].field
  const value=item.values[field]??"",property=item.field==="text.key"?field:item.field
  const local=item.local.includes(field),inherited=Object.hasOwn(item.inherited,field)
  const origin=local?"Instance Override":inherited?"Shared Design":undefined
  const inactive=disabled || field!=="text.key" && !item.available
  function restore(target:FontResetTarget){
    if(field!=="text.key"){item.remember(field,undefined);item.preview(field,null)}
    void edit({command:"reset",element:item.owner,field,resetTarget:target})
  }
  const reset=item.linked && (local || inherited)?<PropertyRestoreMenu modified={local}>
    <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Reset ${item.label}`} disabled={inactive}/>}>
      <RotateCcw/></DropdownMenuTrigger>
    <DropdownMenuContent data-property-options=""><DropdownMenuGroup>
      <DropdownMenuItem onClick={()=>restore("baseline")}><RotateCcw aria-hidden="true"/>Reset to Original</DropdownMenuItem>
      <DropdownMenuItem disabled={!local} onClick={()=>restore("shared")}><Link2 aria-hidden="true"/>Reset to Shared</DropdownMenuItem>
    </DropdownMenuGroup></DropdownMenuContent>
  </PropertyRestoreMenu>:Object.hasOwn(item.stored,field)?<PropertyReset label={`Reset ${item.label} to Original`} disabled={inactive} reset={()=>restore("baseline")}/>:null
  const commit=(next:string)=>edit({command:"set",element:item.owner,field,value:next})
  return <div className="grid gap-1">
    {field==="text.key"?<CaptionResource label={item.label} property={property} value={value} resources={item.resources} unavailable={item.resolved.unavailable}
      disabled={inactive} validate={next=>item.validate(field,next)} commit={commit} reset={reset} origin={origin}/>:
      <CaptionText field={field} property={property} label={item.label} value={value} stored={Object.hasOwn(item.stored,field)} partial={item.partial(field)}
        disabled={inactive} validate={next=>item.validate(field,next)} preview={next=>item.preview(field,next)}
        remember={next=>item.remember(field,next)} commit={commit} reset={reset} origin={origin}/>}
    <Button type="button" size="xs" variant="ghost" className="justify-self-end" onClick={()=>open(item.owner)}>Edit {item.label} Details</Button>
  </div>
}

export interface SelectedLayout {
  id:string
  station?:{normal:ImageSelection;art?:ImageId|null;tints:AppearanceValues}
  visualState?:VisualStateSource
  caption?:{values:CaptionValues;stored:CaptionValues;resolved:CaptionInspector["resolved"];key?:string}
  geometry?:MenuGeometry
  specs:Record<string,NumberSpec>
  localFields:readonly string[]
  overrides:Record<string,number>
  original:Record<string,number>
  effective:Record<string,number>
  arrangement?:LayoutInspectorOwner
  previewValues:Record<string,number>
  previewSize?:LayoutSize
  artworkAt?:(sample:AppearanceSample)=>ImageId|null
  artworkResources?:{values:ImageResourceValues;original?:ImageResourceValues;shared?:ImageResourceValues}
  sharedKind?:SharedDesign["kind"]
  container:boolean
  captionColours?:{original:AppearanceValues;values:AppearanceValues}
  captionLayout:boolean
  font?:(sample:AppearanceSample,target?:"baseline"|"shared")=>FontFaceId
  heading:boolean
  inherited:SharedValues
  framePaint?:{fill:Rgba8;values:AppearanceValues}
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
  crop?:{source:LayoutSize;values:ImageCrop;limits?:ImageCrop}
  interaction?:{bound:boolean;enabled:boolean;focusable:boolean}
  condition?:ConditionInspector
  minimumSize:number
}

function dimensionError(id:string,previous:Record<string,number>,specs:Record<string,NumberSpec>,
                        minimumSize:number,field:string,value:number,hit?:RowHitSettings){
  const axes=sizeAxes(id)
  const effective={...previous,[field]:value}
  const peer=lockedDimensionEdit(id,field,value,previous)
  if(peer){
    if(normalizeAuthoredNumber(peer.value)<=0)return "Locked proportions require positive dimensions."
    if(peer.value<specs[peer.field].min || peer.value>specs[peer.field].max)
      return "The proportional dimension must stay within its allowed range."
    effective[peer.field]=normalizeAuthoredNumber(peer.value)
  }
  if(minimumSize>0 && axes.some(axis=>effective[axis]<minimumSize))return "Corner Radius must fit within half the shorter side."
  const limits=imageSizeBounds(effective)
  for(const [index,{axis,label}] of imageLimitFields.entries()){
    const key=axes[index]
    if(effective[key]!==previous[key] && (effective[key]<limits.min[axis] || effective[key]>limits.max[axis]))
      return `${label} must fit within its size limits.`
  }
  if(hit)return hitAreaError(hit.mode,{width:effective["layout.width"],height:effective["layout.height"]},hit.insets)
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

export function SelectionProperties({hierarchyInspector,previewOrder,navigation,previewFocus,paint,count,layouts,installation,fonts,assignFaces,pair,previewSurface,editorFlags,changeLock,locked,readOnly,drafts,remember,preview,validate,change,changeCondition,captionEditing}:{
  captionEditing:SelectionCaptionEditing
  hierarchyInspector:HierarchyInspector;previewOrder:(index:number|null)=>void;navigation?:SelectionNavigation;previewFocus:(index:number|null)=>void
  fonts?:readonly StudioFontFace[];assignFaces:SelectionFaceEdit
  installation:string;previewSurface:(field:ImageSurfaceField|AppearanceField|ButtonResourceField|typeof selectedStationArt|"image.source",value?:SurfaceValue)=>void;
  paint:SelectionPaint;pair:(fields:Record<string,number>)=>Promise<boolean>;count:number;layouts:SelectedLayout[];locked:boolean;readOnly:boolean;drafts:Record<string,string>;
  editorFlags:{visible:boolean;locked:boolean;inherited:boolean;externalLock:boolean}[];changeLock:(value:boolean)=>void;
  remember:(field:string,text?:string)=>void;preview:(field:string,value:number|null)=>void;
  validate:(field:string,value:number)=>string|null;change:(field:string,value?:SurfaceValue,target?:"baseline"|"shared")=>Promise<boolean>
  changeCondition:(value:ConditionValue|undefined)=>Promise<boolean>
}){
  const [query,setQuery]=useState("")
  const [appearanceState,setAppearanceState]=useState<AppearanceSample>("normal")
  const [paddingOpen,setPaddingOpen]=useState(false)
  const [insetsOpen,setInsetsOpen]=useState(false)
  const [openVertices,setOpenVertices]=useState<string[]>([])
  const [focusedEdge,setFocusedEdge]=useState<string|null>(null)
  const [fontOpen,setFontOpen]=useState(false)
  const disabled=locked||readOnly
  const common=layouts.length===count && layouts.length>0
  const arrangements=layouts.flatMap(item=>item.arrangement?[item.arrangement]:[])
  const allArranged=common && arrangements.length===layouts.length
  const allContainers=allArranged && arrangements.every(item=>item.specs["layout.flow"])
  const baseline=placementBaseline(hierarchyInspector.ids,hierarchyInspector.owners)
  const matches=(...labels:string[])=>matchesPropertySearch(query,...labels)
  const hasHierarchy=hierarchyInspector.ids.every(id=>hierarchyInspector.hierarchy.movable.includes(id))
  const showParent=hasHierarchy && matches("Identity","Parent","core.parent")
  const showOrder=hasHierarchy && matches("Identity","Visual Order","core.order")
  const showFocusRank=!!navigation && matches("Navigation","Focus Order",focusOrder)
  const directions=navigation?Object.values(focusDirections).filter(field=>matches("Navigation",focusDirectionLabel,focusLabels[field],field)):[]
  const navigationBlocked=navigation?.members.some(member=>!navigation.order.includes(member.id))
  const focusHelp=navigationBlocked?"Make all selected elements visible, enabled and focusable to configure navigation.":undefined
  const focusBaseline=placementBaseline(hierarchyInspector.ids,hierarchyInspector.owners)
  function resetNavigation(field:FocusNeighbor|typeof focusOrder,label:string,changed:boolean){
    return changed && <PropertyReset label={`Reset ${label} to ${focusBaseline}`} disabled={disabled} reset={()=>{
      remember(field,undefined)
      if(field===focusOrder)previewFocus(null)
      void hierarchyInspector.edit({command:"reset",elements:hierarchyInspector.ids,expectedRevision:hierarchyInspector.revision,field})
    }}/>
  }
  function directionField(field:FocusNeighbor){
    if(!navigation)return null
    const {ids,revision,edit}=hierarchyInspector
    const values=navigation.members.map(member=>member.values[field]??"automatic")
    const mixed=values.some(value=>value!==values[0])
    const current=mixed?undefined:values[0]
    return <PropertyChoice key={field} field={field} label={focusLabels[field]} value={current??null} mixed={mixed}
      options={focusTargetOptions(navigation.choices,ids,field,current)} disabled={disabled||!!navigationBlocked} help={focusHelp}
      commit={value=>void edit({command:"set",elements:ids,expectedRevision:revision,field,value:value==="automatic"?null:value})}
      reset={resetNavigation(field,focusLabels[field],navigation.members.some(member=>Object.hasOwn(member.local??{},field)))}/>
  }
  const paintRows=useCaptionPaintRows(query)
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
  const position=common && layouts.every(item=>item.geometry) && matches("Position","Placement","Location","X","Y","layout.placement","layout.x","layout.y")
  const stationSelection=common && layouts.every(item=>radioStations.has(item.id))
  const sizing=common && !stationSelection && layouts.every(item=>!!item.specs["layout.width"] && !!item.specs["layout.height"]) &&
    matches("Layout","Sizing","Size","Width","Height","Content","Fixed","layout.sizing","layout.width","layout.height")
  function sizingProblem(mode:SizingMode){
    for(const item of layouts){
      if(item.container && mode===SizingMode.Content)return "Choose Fixed sizing for a container surface with a rounded radius."
      if(item.effective["layout.sizing"]===mode)continue
      const capture=!item.created && (item.heading || !!item.hit) && !Object.hasOwn(item.overrides,"layout.width") && !Object.hasOwn(item.overrides,"layout.height")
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
    return mode===SizingMode.Content?validate("layout.sizing",mode):null
  }
  const transforms=([
    [imageRotation,"Rotation"],[imageFlipX,"Flip Horizontally"],[imageFlipY,"Flip Vertically"],
  ] as const).filter(([field,label])=>common && matches("Position",label) && layouts.every(item=>!!item.specs[field]))
  function reset(field:string,label:string,eligible=true,restoreAxis?:(target:FontResetTarget)=>Promise<boolean>,available=(_target:FontResetTarget)=>true){
    const local=layouts.some(item=>item.localFields.includes(stationProperty(item.id,field)) || item.pinned.includes(stationProperty(item.id,field)))
    const inherited=layouts.some(item=>Object.hasOwn(item.inherited,stationProperty(item.id,field)))
    const changed=local || inherited || field==="layout.placement" && layouts.some(item=>item.geometry?.placement!==item.original[field])
    async function restore(target:"baseline"|"shared"){
      if(await (restoreAxis?restoreAxis(target):change(field,undefined,target))){
        remember(field)
        if(isAppearanceField(field))for(const channel of colourChannels)remember(field+".draft."+channel)
        preview(field,null)
      }
    }
    if(!changed)return null
    if(layouts.every(({sharedKind:kind})=>
      kind==="polygon" && isSharedPolygonField(field) ||
      isSourceStyleField(kind??"",field) || isVisualStateField(kind??"",field) || kind==="image" && isSharedImageField(field) || kind==="container" && (isSharedContainerSurfaceField(field) || isSharedContainerField(field)) ||
      (kind==="caption" || kind==="button-caption") &&
      (isCaptionWordingField(field) || ["layout.placement","layout.x","layout.y","layout.sizing","layout.width","layout.height"].includes(field) || isTransformField(field) || isLayoutConstraint(field) || isPaddingField(field) || field===imageOverflow || isImageSizeLimit(field) || field===surfaceOpacity || kind==="button-caption" && isSharedButtonField(field) || field===textSize || field===textFace || fieldState(field,textFace) || fieldState(field,textSize) || isSharedCaptionLayoutField(field) || isCaptionEffect(field) || field===textColour || fieldState(field,textColour) || fieldState(field,surfaceOpacity))))return <PropertyRestoreMenu modified={!!local}>
      <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Reset ${label}`}
        disabled={disabled||!eligible} onMouseDown={event=>event.preventDefault()}/>}><RotateCcw/></DropdownMenuTrigger>
      <DropdownMenuContent data-property-options="" align="end"><DropdownMenuGroup>
        <DropdownMenuItem disabled={!available("baseline")} onClick={()=>void restore("baseline")}><RotateCcw aria-hidden="true"/>Reset to {baseline}</DropdownMenuItem>
        <DropdownMenuItem disabled={!local || !available("shared")} onClick={()=>void restore("shared")}><Link2 aria-hidden="true"/>Reset to Shared</DropdownMenuItem>
      </DropdownMenuGroup></DropdownMenuContent></PropertyRestoreMenu>
    return <PropertyReset label={`Reset ${label} to ${baseline}`} disabled={disabled||!eligible||!available("baseline")} reset={()=>void restore("baseline")}/>
  }
  function axis(name:"x"|"y"|"width"|"height"){
    const field="layout."+name,label=name[0].toUpperCase()+name.slice(1)
    const dimension=name==="width" || name==="height"
    const values=layouts.map(item=>dimension?item.size?.[name]:item.geometry?.[name])
    const first=values[0],mixed=values.some(value=>value!==first)
    const writable=layouts.every(item=>dimension?item.effective["layout.sizing"]===SizingMode.Fixed:item.geometry?.placement===PlacementMode.Explicit)
    const problem=dimension?"Choose Fixed sizing to edit this dimension.":"Calculated for part of the selection. Change Placement to edit."
    return <PropertyNumberField field={field} label={label} marker={label[0]} mixed={mixed} value={mixed?null:first??null}
      disabled={disabled||!writable} partial={drafts[field]} remember={text=>remember(field,text)}
      presentation={{...designPixels,description:writable?"Design pixels":problem}}
      spec={{...layouts[0].specs[field],min:Math.max(...layouts.map(item=>item.specs[field].min)),max:Math.min(...layouts.map(item=>item.specs[field].max))}}
      validate={value=>{
        if(dimension)for(const item of layouts){
          const error=dimensionError(item.id,item.effective,item.specs,item.minimumSize,field,value,item.hit)
          if(error)return error
        }
        return validate(field,value)
      }} preview={value=>preview(field,value)}
      commit={async value=>{if(!await change(field,value))remember(field,String(value))}}
      resetControl={reset(field,(dimension?"Size ":"Location ")+label,writable)}/>
  }
  const mode=layouts[0]?.geometry?.placement??null
  const mixedMode=layouts.some(item=>item.geometry?.placement!==mode)
  const choices=layouts[0]?.geometry?.choices.filter(choice=>layouts.every(item=>item.geometry?.choices.includes(choice)))??[]
  const constraints=visibleConstraints(matches,field=>common && layouts.every(item=>item.specs[field] && !item.arrangement?.inFlow))
  const overflow=common && layouts.every(item=>item.specs[imageOverflow] && (!item.font || item.effective["layout.sizing"]===SizingMode.Fixed)) && matches("Layout","Overflow","Clip","Visible")
  const permissions=([
    [runtimeVisibility,"Runtime Visible","Visibility"],[runtimeEnabled,"Runtime Enabled","Visibility"],[focusable,"Focusable","Navigation"],
  ] as const).filter(([field,label,group])=>common && matches(group,label,field) &&
    layouts.every(item=>item.specs[field] && (field===runtimeVisibility || !!item.interaction)))
  function permissionToggle([field,label]:typeof permissions[number]){
    const unbound=field!==runtimeVisibility && layouts.some(item=>!item.interaction?.bound)
    const enabled=layouts.map(item=>field===runtimeVisibility?item.effective[field]!==0:
      !!item.interaction?.bound && (field===focusable?item.interaction.focusable:item.interaction.enabled))
    const mixed=enabled.some(value=>value!==enabled[0])
    return <NumericSwitch key={field} label={label} field={field} value={mixed?null:enabled[0]} disabled={disabled}
      problem={unbound?"Assign an Action to each selected element before editing interaction.":undefined}
      commit={value=>void change(field,value)} reset={reset(field,label,!unbound)}/>
  }
  const showCondition=common && layouts.every(item=>item.condition) && matches("Visibility","Condition","Source","Menu Settled")
  const conditions=layouts.map(item=>item.condition?.value??"source")
  const mixedCondition=conditions.some(value=>value!==conditions[0])
  const conditionBlocked=layouts.some(item=>item.hit && item.interaction && !item.interaction.bound)
  const fixedSizeControls=common && layouts.every(item=>item.id===mainCursor || item.effective["layout.sizing"]===SizingMode.Fixed)
  const lockAspect=fixedSizeControls && layouts.every(item=>item.specs[aspectLock]) && matches("Layout","Lock Aspect Ratio")
  function commonValue(field:string,source:"effective"|"previewValues"="effective"){
    const first=layouts[0][source][field]
    return layouts.every(item=>item[source][field]===first)?first:null
  }
  function selectionOrigin(field:string){
    return [...new Set(layouts.map(item=>item.localFields.includes(field) || item.pinned.includes(field)?"Instance Override":
      Object.hasOwn(item.inherited,field)?"Shared Design":item.created?"Creation":"Original"))].join(" · ")
  }
  function captionContentControls(){
    const captions=layouts.flatMap(item=>item.caption?[item.caption]:[])
    if(!common || captions.length!==count)return null
    const modes=captions.map(item=>item.values["text.mode"]??"gxt")
    const mode=modes.every(value=>value===modes[0])?modes[0]:null
    const active=mode?contentFields[mode]:null
    const resetCaption=(field:CaptionField,label:string)=>reset(field,label,captionEditing.available,target=>captionEditing.change(field,undefined,target))
    const includesMode=matches("Content","Text Mode","text.mode",...Object.values(captionLabels))
    const includesWording=active && matches("Content",active.field,active.label)
    const includesFallback=mode==="gxt" && matches("Content","text.fallback",fallbackLabel)
    const includesResolved=matches("Content","Resolved Caption","source.resolvedCaption")
    const includesKey=captions.some(item=>item.key) && matches("Content","Caption Key","source.authoredCaptionKey")
    if(!includesMode && !includesWording && !includesFallback && !includesResolved && !includesKey)return null
    const commonReading=(values:string[])=>values.every(value=>value===values[0])?values[0]:null
    const reading=(field:CaptionField)=>commonReading(captions.map(item=>item.values[field]??""))
    const text=(field:CaptionContentField,label:string)=>{
      const value=reading(field)
      return <CaptionText key={field+"@"+captionEditing.language} field={field} label={label} value={value??""} mixed={value===null}
        stored={value!==null && (!isTranslationField(field) || captions.every(item=>Object.hasOwn(item.stored,field)))}
        disabled={disabled || !captionEditing.available} partial={drafts[field]} remember={value=>remember(field,value)}
        validate={value=>captionEditing.validate(field,value)} preview={value=>captionEditing.preview(field,value)}
        commit={value=>captionEditing.change(field,value)} origin={selectionOrigin(field)} reset={resetCaption(field,label)}/>
    }
    const pending=Object.values(contentFields).some(({field})=>drafts[field]!==undefined) || drafts["text.fallback"]!==undefined
    return <InspectorSection label="Content" search={query.trim()}>
      {includesMode && <PropertyChoice field="text.mode" label="Text Mode" value={mode} mixed={mode===null} origin={selectionOrigin("text.mode")}
        disabled={disabled || !captionEditing.available} help={captionEditing.available?undefined:"Choose an available Language in Game properties to edit this caption."}
        options={captionModes.map(option=>{
          const reason=option.value===mode?undefined:pending?"Save or discard the text draft before switching Text Mode.":captionEditing.validate("text.mode",option.value)??undefined
          return {...option,disabled:!!reason,reason}
        })} commit={value=>void captionEditing.change("text.mode",value)} reset={resetCaption("text.mode","Text Mode")}/>}
      {includesWording && (active.field==="text.key"?<CaptionResource value={reading("text.key")??""} mixed={reading("text.key")===null}
        unavailable={captions.some(item=>item.resolved.unavailable)} resources={captionEditing.resources} disabled={disabled || !captionEditing.available}
        origin={selectionOrigin("text.key")} validate={value=>captionEditing.validate("text.key",value)} commit={value=>void captionEditing.change("text.key",value)}
        reset={resetCaption("text.key",active.label)}/>:text(active.field,active.label))}
      {includesFallback && text("text.fallback",fallbackLabel)}
      {includesResolved && <dl className="property-row" data-property-id="source.resolvedCaption"><dt>Resolved Caption</dt>
        <dd className="whitespace-pre-wrap">{commonReading(captions.map(item=>item.resolved.text || (item.resolved.unavailable?"Unavailable":"Empty")))??"Mixed"}</dd></dl>}
      {includesKey && <dl className="property-row" data-property-id="source.authoredCaptionKey"><dt>Caption Key</dt>
        <dd>{commonReading(captions.map(item=>item.key??""))??"Mixed"}</dd></dl>}
    </InspectorSection>
  }
  const content=captionContentControls()
  const colourOwners=layouts.flatMap(item=>item.captionColours?[item.captionColours]:[])
  const buttonStates=common && layouts.every(item=>item.hit)
  const sample=buttonStates?appearanceState:"normal"
  const artwork=common && layouts.every(item=>item.artworkAt)?layouts.map(item=>item.artworkAt!(sample)):[]
  const selectionResources=common?layouts.flatMap(item=>item.artworkResources?[item.artworkResources]:[]):[]
  const selectionArt=selectionResources.length===count && count>0
  const statePrefix=sample==="normal"?"":appearanceSamples.find(state=>state.id===sample)!.label+" "
  function artworkControl(base:"button.art"|"image.mask",name:string){
    const field=sample==="normal"?base:stateField(sample,base)
    const refs=selectionResources.map(({values,original})=>buttonArtworkReference(values,sampleLayers(sample),original))
    if(!selectionArt || base===maskField && refs.some(ref=>!ref.image) || !matches("Appearance",name,statePrefix+name,field))return null
    const values=refs.map(ref=>base===maskField?ref.mask:ref.image)
    const items=(base===maskField?buttonMaskOptions():buttonImageOptions()).map(item=>({...item,error:selectionResources.map((owner,i)=>
      buttonLayoutError(layouts[i].effective,buttonReferences({...owner.values,[field]:item.value},owner.original))).find(Boolean)}))
    return <ImageResourcePicker identity={installation} field={field} label={statePrefix+name} value={values[0]} mixed={values.some(value=>value!==values[0])}
      items={items} disabled={disabled} preview={value=>previewSurface(field,value)} commit={value=>void change(field,value)} reset={reset(field,statePrefix+name)}/>
  }
  const selectionButtons=common && layouts.every(item=>!!item.specs["button.treatment"])
  const showTreatment=selectionButtons && matches("Appearance","Button Style","button.treatment",...buttonAppearance.options["button.treatment"])
  const showTransition=selectionButtons && matches("Appearance States","Transition","state.transition",...buttonAppearance.options["state.transition"])
  const animated=selectionButtons && layouts.every(item=>item.effective["state.transition"]!==ButtonTransition.Immediate)
  const showDuration=animated && matches("Appearance States","Duration","state.time")
  const showEasing=animated && matches("Appearance States","Easing","state.easing",...buttonAppearance.options["state.easing"])
  const showPressScale=animated && layouts.every(item=>item.effective["state.transition"]===ButtonTransition.Scale) &&
    matches("Appearance States","Pressed Scale","state.pressScale")
  function buttonChoice(field:"button.treatment"|"state.transition"|"state.easing",label:string){
    const value=commonValue(field)
    return <PropertyChoice field={field} label={label} value={value} mixed={value===null} options={buttonOptions(field)}
      disabled={disabled} origin={selectionOrigin(field)} commit={next=>void change(field,next)} reset={reset(field,label)}/>
  }
  const buttonSurfaces=selectionButtons && layouts.every(item=>item.effective["button.treatment"]!==ButtonTreatment.Transparent)
  const fillField=sample==="normal"?"surface.fill":stateField(sample,"surface.fill")
  const backgroundField=sample==="normal"?frameTexture:stateField(sample,frameTexture)
  const backgroundColourField=sample==="normal"?"surface.color":stateField(sample,"surface.color")
  const fillName=statePrefix+"Fill Style",backgroundName=statePrefix+"Background Image",backgroundColourName=statePrefix+"Background Colour"
  function fillAt(item:SelectedLayout,sample:AppearanceSample){
    return resolveSampleField<number>(Number(item.effective["button.treatment"]===ButtonTreatment.Filled),"surface.fill",item.effective,sample,item.original)
  }
  const fills=buttonSurfaces?layouts.map(item=>fillAt(item,sample)):[]
  const backgrounds=buttonSurfaces?selectionResources.map(owner=>resolveSampleField<ResourceValue>(null,frameTexture,owner.values,sample,owner.original)):[]
  const showFill=buttonSurfaces && matches("Appearance","Fill Style",fillName,fillField,"Transparent","Solid","Image")
  const showBackground=buttonSurfaces && selectionArt && matches("Appearance","Background Image",backgroundName,backgroundField)
  const showBackgroundColour=buttonSurfaces && fills.every(Boolean) && colourOwners.length===count && colourOwners.every(owner=>!!owner.original["surface.color"]) &&
    matches("Appearance","Background Colour",backgroundColourName,backgroundColourField)
  function canReplaceButtonBackground(item:SelectedLayout,field:typeof backgroundField,target:"remove"|"baseline"|"shared"){
    const owner=item.artworkResources
    if(!owner)return true
    const fields={...owner.values}
    const replacement=target==="remove"?null:target==="shared"?owner.shared?.[field]:owner.original?.[field]
    if(replacement===undefined)delete fields[field]
    else fields[field]=replacement
    return appearanceSamples.every(({id})=>fillAt(item,id)!==2 ||
      !!resolveSampleField<ResourceValue>(null,frameTexture,fields,id,owner.original))
  }
  function backgroundPicker(){
    const canReplace=(target:"remove"|"baseline"|"shared")=>layouts.every(item=>canReplaceButtonBackground(item,backgroundField,target))
    const removalBlocked=!canReplace("remove")
    return <ImageResourcePicker identity={installation} field={backgroundField} label={backgroundName} value={backgrounds[0]}
      mixed={backgrounds.some(value=>value!==backgrounds[0])} disabled={disabled}
      items={buttonImageOptions().map(item=>removalBlocked && item.value===null?{...item,error:"Choose another Fill Style before removing this Background Image."}:item)}
      preview={value=>previewSurface(backgroundField,value)} commit={value=>void change(backgroundField,value)}
      reset={reset(backgroundField,backgroundName,true,undefined,canReplace)}/>
  }
  function backgroundColour(){
    const values=colourOwners.map(owner=>resolveSampleField<Rgba8>(owner.original["surface.color"]!,"surface.color",owner.values,sample,owner.original))
    return <PropertyColour field={backgroundColourField} label={backgroundColourName} value={values[0]}
      mixed={values.some(value=>colourHex(value)!==colourHex(values[0]))} disabled={disabled} drafts={drafts} setDraft={remember}
      origin={selectionOrigin(backgroundColourField)} reset={reset(backgroundColourField,backgroundColourName)}
      preview={value=>previewSurface(backgroundColourField,value??undefined)} commit={value=>void change(backgroundColourField,value)}/>
  }
  const artControl=artworkControl("button.art","Button Image"),maskControl=artworkControl(maskField,"Mask")
  const paired=selectionArt && selectionResources.every(item=>buttonReferences(item.values,item.original).some(ref=>ref.image))
  const showArrangement=sample==="normal" && paired && matches("Appearance","Text and Image Layout","button.arrange",...buttonAppearance.options["button.arrange"])
  const showGap=sample==="normal" && paired && layouts.every(item=>item.effective["button.arrange"]!==ButtonArrangement.Overlay) && matches("Appearance","Text and Image Spacing","button.gap")
  const tintField=sample==="normal"?imageTint:stateField(sample,imageTint)
  const tintName=statePrefix+"Image Tint"
  const tints=selectionArt && artwork.every(Boolean) && colourOwners.length===count && matches("Appearance","Image Tint",tintName,tintField)?
    colourOwners.map(owner=>resolveSampleField<Rgba8>(owner.original[imageTint]??[255,255,255,255],imageTint,owner.values,sample,owner.original)):[]
  const showArtworkSize=artwork.length>0 && artwork.every(Boolean) && matches("Appearance","Button Image","Source Size","source.rasterSize")
  const artworkStates=buttonStates && layouts.every(item=>item.artworkAt) && matches("Source Size","Button Image","Mask","image.mask","source.rasterSize") &&
    appearanceSamples.some(state=>layouts.some(item=>item.artworkAt?.(state.id)))
  const grouped=paint.groups(sample,query)
  const stateName=sample==="normal"?"":appearanceSamples.find(item=>item.id===sample)!.label+" "
  const fontField=sample==="normal"?textFace:stateField(sample,textFace)
  const sizeField=sample==="normal"?textSize:stateField(sample,textSize)
  const showFont=common && layouts.every(item=>item.font && item.specs[textSize]) &&
    matches("Typography","Font","Family","Size","Weight","Style",stateName+"Font",fontField,sizeField,
      ...[textFace,textSize,...fontAxes.map(axis=>axis.field)].map(field=>sample==="normal"?field:stateField(sample,field)),
      ...["Family","Size","Weight","Style"].map(child=>stateName+"Font "+child))
  const colourField=sample==="normal"?textColour:stateTextColour(sample)
  const colourLabel=sample==="normal"?"Text Colour":appearanceSamples.find(item=>item.id===sample)!.label+" Text Colour"
  const colours=common && colourOwners.length===count && matches("Appearance","State","Text Colour",colourLabel)?
    colourOwners.map(item=>resolveSampleField(item.original[textColour]!,textColour,item.values,sample,item.original)):[]
  const opacityField=sample==="normal"?surfaceOpacity:stateField(sample,surfaceOpacity)
  const opacityLabel=sample==="normal"?"Opacity":appearanceSamples.find(item=>item.id===sample)!.label+" Opacity"
  const opacities=common && layouts.every(item=>!!item.specs[surfaceOpacity]) && matches("Appearance","Opacity",opacityLabel)?
    layouts.map(item=>resolveSampleField(item.original[surfaceOpacity],surfaceOpacity,item.effective,sample,item.original)):[]
  const authoredCaptions=common && layouts.every(item=>item.captionLayout)
  const commonHeading=common && layouts.every(item=>item.heading)
  const switches=authoredCaptions && sample==="normal"?captionEffectSwitches.filter(item=>matches("Effects",item.label) &&
    (!("requires" in item) || layouts.every(owner=>owner.effective[item.requires]>0))):[]
  const effectDimensions=sample==="normal"?[...(authoredCaptions?effectNumbers:[]),...(commonHeading?headingPassOffsets:[])]
    .filter(({label})=>matches("Effects",label)):[]
  const selectionColours=[...(authoredCaptions?effectColours:[]),...(commonHeading?[{field:headingShadowColour,label:"Heading Shadow Colour"} as const]:[])]
    .flatMap(item=>{
      if(!matches("Effects","State",item.label) || colourOwners.length!==count ||
        "requires" in item && layouts.some(owner=>!(owner.effective[item.requires]>0)))return []
      const base=item.field
      const field=sample==="normal" || base===headingShadowColour?base:stateField(sample,base)
      const label=sample==="normal"?item.label:appearanceSamples.find(state=>state.id===sample)!.label+" "+item.label
      const values=colourOwners.map(owner=>resolveSampleField(owner.original[base],base,owner.values,sample,owner.original))
      return values.every((value):value is Rgba8=>!!value)?[{field,label,values}]:[]
    })
  const layoutChoices=authoredCaptions?captionLayoutChoices.filter(item=>matches("Typography",item.label,...("options" in item?item.options.map(option=>option.label):[]))):[]
  const selectionBounds=layouts.map(item=>activeWrapBound(item.effective[textAlign],item.effective[wrapRule])?.field)
  const selectionBound=selectionBounds.every(field=>field===selectionBounds[0])?selectionBounds[0]:undefined
  const boundDraft=!!selectionBound && drafts[selectionBound]!==undefined
  const metrics=common?selectionCaptionMetrics.filter(({field,label})=>field!==textSize && matches("Typography",label) && layouts.every(item=>
    !!item.geometry && !!item.specs[field] && (!wrapBounds.some(bound=>bound.field===field) || field===selectionBound) &&
    (!slantReferences.some(ref=>ref.field===field) || !!item.effective[slant]) && (field==="text.scaleX" ||
      field==="text.scaleY" || item.captionLayout))):[]
  function metric({field,label,step}:(typeof selectionCaptionMetrics|typeof effectNumbers|typeof headingPassOffsets)[number],caption?:string){
    const value=commonValue(field)
    const presentation=field===textShadowOffset || field===textOutlineWidth?fontUnits:field==="text.scaleX" || field==="text.scaleY"?{scale:1,description:"Font scale"}:
      field===slant?{scale:1,description:"Slant"}:field===lineHeight?{...designPixels,description:"Use zero to follow the default line height."}:designPixels
    return <PropertyNumberField key={field} field={field} label={label} caption={caption} value={value} mixed={value===null} disabled={disabled}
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
  const showBlend=common && matches("Appearance",...blendLabels) && layouts.every(item=>
    item.container?!!item.effective["surface.fill"] || !!item.effective["surface.border"]:
    !!item.specs["button.treatment"] || !!imageOwner(item.id) || frameOwners.includes(item.id) || item.created && !!item.specs[imageFit])
  const surfaces=layouts.flatMap(item=>item.surface?[item.surface.button?
    {...item.surface,requiresBackground:!canReplaceButtonBackground(item,frameTexture,"remove")}:item.surface]:[])
  const eligibleSurfaceFields=common && surfaces.length===count?Object.keys(sharedImageProperties).filter(isImageSurfaceField)
    .filter(field=>surfaces.every(item=>{
      if(item.button && (!Object.hasOwn(item.fields,field) || sharedImageSection(field)!=="Stroke" &&
          field!==surfaceCorner && field!==surfaceRadius && !isCornerRadius(field) &&
          (selectionButtons || sharedImageSection(field)!=="Fill")))return false
      if(item.polygon && !Object.hasOwn(item.fields,field))return false
      if(field==="surface.color")return !!item.fields["surface.fill"]
      if(field===surfaceRadius || isCornerRadius(field))return !!item.fields[surfaceCorner]
      return sharedImageSection(field)!=="Stroke" || field==="surface.border" || !!item.fields["surface.border"]
    })):[]
  const surfaceFields=eligibleSurfaceFields.filter(field=>matches(sharedImageProperties[field],field,sharedImageSection(field),
    stateName+sharedImageProperties[field],...(field==="surface.borderStyle"?surfaceChoices[field]:[])))
  const surfaceControl=(field:ImageSurfaceField,force=false)=>{
    if(!(force?eligibleSurfaceFields:surfaceFields).includes(field))return null
    if(sample!=="normal" && sharedImageSection(field)==="Stroke"){
      if(field!=="surface.borderColor" || !buttonStates || colourOwners.length!==count)return null
      const key=stateField(sample,field),label=stateName+"Border Colour"
      const readings=colourOwners.map(owner=>resolveSampleField(owner.original[field]!,field,owner.values,sample,owner.original))
      return <PropertyColour field={key} label={label} value={readings[0]} mixed={readings.some(value=>colourHex(value)!==colourHex(readings[0]))}
        origin={selectionOrigin(key)} disabled={disabled} drafts={drafts} setDraft={remember} reset={reset(key,label)}
        preview={value=>previewSurface(key,value??undefined)} commit={value=>void change(key,value)}/>
    }
    const resettable=field!==frameTexture || surfaces.every(({polygon,fields})=>
      !polygon || fields["surface.fill"]!==2 && fields[textureAddress]!==TextureAddress.Wrap)
    return <SurfaceProperty key={field} field={field} items={surfaces} installation={installation}
      origin={selectionOrigin(field)} disabled={disabled} reset={reset(field,sharedImageProperties[field],resettable,undefined,
        target=>field!==frameTexture || layouts.every(item=>canReplaceButtonBackground(item,frameTexture,target)))}
      drafts={drafts} remember={remember} preview={value=>previewSurface(field,value)}
      commit={value=>void change(field,value)}/>
  }
  const surfaceRows=(section:string)=>surfaceFields.filter(field=>sharedImageSection(field)===section).map(field=>surfaceControl(field))
  const sampled=common && layouts.every(item=>item.sampling)
  const vertexCorners=common?frameCorners.filter(corner=>frameAxes.every(axis=>
    layouts.every(owner=>Object.hasOwn(owner.specs,"polygon."+corner.id+axis))) &&
    matches("Geometry",corner.label,...frameAxes.flatMap(axis=>[corner.label+" "+axis,"polygon."+corner.id+axis]))):[]
  const cornerPaint=layouts.flatMap(owner=>owner.framePaint?[owner.framePaint]:[])
  const colourCorners=common && cornerPaint.length===count?frameCorners.filter(corner=>
    matches("Corner Colours",corner.label+" Colour",frameCornerColour(corner))):[]
  const uvCorners=sampled && layouts.every(item=>item.uvs)?frameCorners.filter(({id,label})=>matches("Texture Mapping",label,label+" U",label+" V","uv."+id+"U","uv."+id+"V")):[]
  const cropGroups=common && layouts.every(item=>item.crop)?imageCropGroups.filter(({label,axes})=>
    matches("Image Layout",label,...axes.map(axis=>cropFieldLabels[axis]))):[]
  function selectedCrop(axis:keyof ImageCrop){
    const values=layouts.map(item=>item.crop!.values[axis])
    return values.every(value=>value===values[0])?values[0]:null
  }
  function selectedUv(field:string,preview=false){
    const values=layouts.map(item=>(preview?item.previewUvs:item.uvs)?.[field])
    return values.every(value=>value===values[0])?values[0]??null:null
  }
  const tileError=layouts.find(item=>item.sampling?.tileError)?.sampling?.tileError
  const commonAlignment=sampled && layouts.every(item=>item.specs[imageAlignX] && item.specs[imageAlignY] && item.effective[imageFit]!==ImageFit.Stretch) && alignmentMatches(matches)
  const sampleChoices=sampled?[
    {field:imageFit,label:"Image Fit",category:"Image Layout",options:repeatableImageFitOptions.map(option=>
      option.value===ImageFit.Tile && tileError?{...option,disabled:true,reason:tileError}:option),disabled:false},
    {field:textureFilter,label:"Texture Filter",category:"Texture Mapping",options:[
      {value:TextureFilter.Nearest,label:"Nearest"},{value:TextureFilter.Linear,label:"Linear"}],disabled:false},
    {field:textureAddress,label:"Texture Addressing",category:"Texture Mapping",disabled:false,
      options:repeatableAddressOptions.filter(option=>option.value!==TextureAddress.SourceBorder || layouts.some(item=>item.effective[textureAddress]===TextureAddress.SourceBorder))
        .map(option=>{
          const key=option.value===TextureAddress.Wrap?"wrapError":"clampError"
          const reason=layouts.find(item=>item.sampling?.[key])?.sampling?.[key]
          return reason && option.value!==TextureAddress.SourceBorder?{...option,disabled:true,reason}:option
        })},
  ].filter(item=>layouts.every(owner=>owner.specs[item.field]) && matches(item.category,item.category==="Texture Mapping"?"Appearance":item.category,item.label,...item.options.map(option=>option.label))):[]
  const samplingRows=(section:string)=>sampleChoices.filter(item=>item.category===section).map(item=><PropertyChoice key={item.field} field={item.field} label={item.label}
          value={commonValue(item.field)} mixed={commonValue(item.field)===null} options={item.options} origin={selectionOrigin(item.field)}
          disabled={disabled||item.disabled} commit={value=>void change(item.field,value)} reset={reset(item.field,item.label,item.field!==textureAddress ||
            layouts.every(owner=>!owner.surface?.polygon || !owner.sampling?.clampError))}/>)
  const padding=common && layouts.every(item=>Object.hasOwn(item.original,paddingFields.left)) &&
    matches("Layout","Padding",...insetOrder.map(edge=>"Padding "+insetNames[edge]))
  const hit=common && layouts.every(item=>item.hit) && matches("Layout","Hit Area","Source","Element Bounds","Insets",
    ...insetOrder.map(edge=>"Hit Inset "+insetNames[edge]))
  const hitMode=common?layouts[0].hit?.mode:undefined
  const mixedHit=layouts.some(item=>item.hit?.mode!==hitMode)
  const limits=fixedSizeControls && layouts.every(item=>item.specs["layout.minWidth"])
    ?sizeLimitGroups.filter(group=>matches("Layout","Size Limits",group.label,...group.fields.map(item=>item.label))):[]
  function limitGroup({kind,fields}:typeof sizeLimitGroups[number]){
    const cells=fields.map(item=>{
      const values=layouts.map(owner=>owner.inherited[item.field]??sizeLimitValue(item.field,owner.overrides,owner.original,owner.explicitSizeLimits))
      return {...item,value:values[0],mixed:values.some(value=>value!==values[0])}
    })
    return <div key={kind} className="property-axes">{cells.map(({field,label,value,mixed})=><PropertyNumberField key={field} field={field}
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
      mixedEdges.length || mixedBox?<MixedEdgePreview kind={label==="Padding"?"padding":"hit"} focused={focused}
        edges={Object.fromEntries(insetOrder.filter(edge=>!mixedEdges.includes(edge)).map(edge=>[edge,edges[edge]]))}/>:
      label==="Padding"?<PaddingPreview size={size} edges={edges} focused={focused}/>:
      <HitRegionPreview size={size} settings={{mode:HitArea.Insets,insets:edges}} focused={focused}/>
    const controls=cells.map(({edge,field,name,first,mixed})=><div key={field} className="min-w-0" onFocus={()=>setFocusedEdge(field)} onBlur={()=>setFocusedEdge(null)}>
        <PropertyNumberField field={field} label={name} caption={insetNames[edge]} value={mixed?null:first}
        mixed={mixed} disabled={disabled} spec={layouts[0].specs[field]} presentation={designPixels} partial={drafts[field]}
        remember={text=>remember(field,text)} validate={value=>validate(field,value)} preview={value=>preview(field,value)}
        commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,name)}/></div>)
    const search=matches(label,...names)?query.trim():""
    return <EdgeProperty label={label} summary={summary} search={search} open={open} setOpen={setOpen}
      preview={diagram} disabled={disabled}>{controls}</EdgeProperty>
  }
  const modifiedFields=new Set(layouts.flatMap(item=>[...item.localFields,...item.pinned]))
  return <ModifiedProperties.Provider value={modifiedFields}><section className="properties-panel" aria-label="Selected properties">
    <div className="property-header"><InputGroup><InputGroupInput aria-label="Search Properties" placeholder="Search Properties"
      value={query} onChange={event=>setQuery(event.target.value)}/><InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon></InputGroup>
      <PropertyOwner name={`${count} Elements Selected`}/></div>
    <ScrollArea className="min-h-0 flex-1"><div className="property-fields">
      {common && layouts.every(item=>item.visualState) && <InspectorSection label="Appearance States" search={query.trim()}>
        <VisualStateRows sources={layouts.map(item=>item.visualState!)} search={query.trim()} disabled={disabled}
          drafts={drafts} remember={remember} origin={selectionOrigin} reset={reset}
          previewColour={(field,value)=>previewSurface(field,value??undefined)} previewNumber={preview}
          commitColour={(field,value)=>void change(field,value)} commitNumber={(field,value)=>void change(field,value)}/>
      </InspectorSection>}
      {locked && common && position && <p role="status">Unlock the selected elements and their protected hierarchy to edit position.</p>}
      {content || showTreatment || showTransition || showDuration || showEasing || showPressScale || showFill || showBackground || showBackgroundColour || showFocusRank || directions.length>0 || showParent || showOrder || showArrangement || showGap || tints.length>0 || artControl || maskControl || showArtworkSize || artworkStates || grouped.length>0 || commonAlignment || showFont || allArranged && matchesContainerLayout(query) || stationSelection || position || sizing || padding || hit || overflow || lockAspect || permissions.length>0 || showCondition || showBlend || constraints.length>0 || limits.length>0 || transforms.length>0 || sampleChoices.length>0 || surfaceFields.length>0 || metrics.length>0 || layoutChoices.length>0 || switches.length>0 || effectDimensions.length>0 || selectionColours.length>0 || colours.length>0 || opacities.length>0 || vertexCorners.length>0 || colourCorners.length>0 || uvCorners.length>0 || cropGroups.length>0 || showEye || showLock?<FieldGroup>
        {content}
        <InspectorSection label="Position" search={query.trim()}>
        {position && <><PropertyChoice field="layout.placement" label="Placement" mixed={mixedMode}
        value={mixedMode?null:mode} disabled={disabled} commit={value=>void change("layout.placement",value)}
        options={choices.map(value=>{const reason=validate("layout.placement",value)??undefined
          return {value,label:placementLabels[value],disabled:!!reason,reason}})} reset={reset("layout.placement","Placement")}/>
        <FieldSet><FieldLegend variant="label">Location</FieldLegend><div className="property-axes">{axis("x")}{axis("y")}</div></FieldSet></>}
        </InspectorSection>
        {constraints.length>0 && <InspectorSection label="Constraints" search={query.trim()} action={<PropertyReset label="Reset constraints"
          disabled={disabled || layouts.every(item=>constraintAxes.every(({field})=>(item.effective[field]??LayoutConstraint.Start)===LayoutConstraint.Start))}
          reset={()=>{const {ids,revision,edit}=hierarchyInspector;void edit({command:"reset-constraints",elements:ids,expectedRevision:revision})}}/>}>
          <ConstraintControls axes={constraints} value={field=>commonConstraint(layouts.map(item=>item.effective[field]))}
            disabled={disabled} origin={selectionOrigin} commit={(field,value)=>void change(field,value)}/>
        </InspectorSection>}
        <InspectorSection label="Layout" search={query.trim()}>
        {allArranged && <ContainerProperties owners={arrangements} disabled={disabled} search={query} drafts={drafts} remember={remember} preview={preview}
          reset={reset} origin={selectionOrigin} commit={(field,value)=>void change(field,value)} pair={fields=>void pair(fields)}
          validate={(field,value)=>{
            if(field==="layout.width" || field==="layout.height")for(const item of layouts){
              const error=dimensionError(item.id,item.effective,item.specs,item.minimumSize,field,value,item.hit)
              if(error)return error
            }
            return validate(field,value)
          }}/>}
        {sizing && !allContainers && <>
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
          problem={commonValue(aspectLock)!==1 && layouts.some(item=>sizeAxes(item.id).some(axis=>item.effective[axis]<=0))
            ?"Locked proportions require positive dimensions.":undefined}
          commit={value=>void change(aspectLock,value)} reset={layouts.some(item=>item.effective[aspectLock]===1) &&
            <PropertyReset label={`Reset Lock Aspect Ratio to ${baseline}`} disabled={disabled} reset={()=>void change(aspectLock)}/>}/>}
        {hit && <PropertyChoice field="input.hitBounds" label="Hit Area" mixed={mixedHit} value={mixedHit?null:hitMode??null}
          disabled={disabled} options={[{value:HitArea.Source,label:"Source"},{value:HitArea.ElementBounds,label:"Element Bounds"},
            {value:HitArea.Insets,label:"Insets"}].filter(option=>option.value!==HitArea.Source || layouts.every(item=>item.sourceHit))
            .map(option=>{const reason=validate("input.hitBounds",option.value)??undefined;return {...option,disabled:!!reason,reason}})}
          commit={value=>void change("input.hitBounds",value)} reset={reset("input.hitBounds","Hit Area")}/>}
        {hit && !mixedHit && hitMode===HitArea.Insets && edges("Hit Insets",hitInsetFields,insetsOpen,setInsetsOpen)}
        {padding && !allContainers && edges("Padding",paddingFields,paddingOpen,setPaddingOpen)}
        {overflow && !allContainers && <PropertyChoice field={imageOverflow} label="Overflow" value={commonValue(imageOverflow)} mixed={commonValue(imageOverflow)===null}
          options={overflowChoices}
          disabled={disabled} commit={value=>void change(imageOverflow,value)} reset={reset(imageOverflow,"Overflow")}/>}
        </InspectorSection>
        {buttonStates && (showFill || showBackground || showBackgroundColour || artControl || tints.length>0 || artworkStates || showFont || colours.length>0 || opacities.length>0 || selectionColours.length>0 || grouped.length>0 || surfaceFields.includes("surface.borderColor")) && <PropertyChoice field="inspection.selectionAppearanceState" label="State" value={appearanceState}
          options={appearanceSamples.map(({id,label})=>({value:id,label}))} commit={setAppearanceState} disabled={disabled} reset={null}/>}
        <InspectorSection label="Typography" search={query.trim()}>
        {showFont && <SelectionFontProperty layouts={layouts} faces={fonts} installation={installation} sample={sample}
          search={query.trim()} open={fontOpen} setOpen={setFontOpen} disabled={disabled} assign={assignFaces}
          origin={selectionOrigin} reset={reset} change={change} draft={drafts[sizeField]} remember={value=>remember(sizeField,value)}
          preview={value=>preview(sizeField,value)} validate={value=>validate(sizeField,value)}/>}
        {layoutChoices.map(item=><CaptionLayoutChoice key={item.field} item={item} value={commonValue(item.field)}
          origin={selectionOrigin(item.field)} disabled={disabled} boundDraft={boundDraft} validate={value=>validate(item.field,value)}
          commit={value=>void change(item.field,value)} reset={reset(item.field,item.label,!boundDraft || item.field===proportionalSpacing)}/>)}
        {captionMetricRows(metrics,metric)}
        </InspectorSection>
        <InspectorSection label="Effects" search={query.trim()}>
        {switches.map(({field,label})=><NumericSwitch key={field} field={field} label={label} value={commonValue(field)===null?null:commonValue(field)===1}
          disabled={disabled} origin={selectionOrigin(field)} commit={value=>void change(field,value)} reset={reset(field,label)}/>)}
        {captionMetricRows(effectDimensions.filter(({field})=>field===headingShadowX || field===headingShadowY),metric)}
        {paintRows([...effectDimensions.filter(({field})=>field===textShadowOffset || field===textOutlineWidth).map(item=>
          ({field:item.field,value:commonValue(item.field)??"Mixed",control:metric(item)})),...selectionColours.map(({field,label,values})=>{
          const mixed=values.some(value=>colourHex(value)!==colourHex(values[0]))
          return {field,value:mixed?"Mixed":values[0],control:<PropertyColour key={field} field={field} label={label} value={values[0]}
            mixed={mixed} origin={selectionOrigin(field)} disabled={disabled}
            drafts={drafts} setDraft={remember} reset={reset(field,label)} preview={value=>previewSurface(field,value??undefined)}
            commit={value=>void change(field,value)}/>}
        })])}
        </InspectorSection>
        <InspectorSection label="Appearance" search={query.trim()}>
        {showTreatment && buttonChoice("button.treatment","Button Style")}
        {artControl}{maskControl}
        {showFill && <PropertyChoice field={fillField} label={fillName} value={fills.every(value=>value===fills[0])?fills[0]:null}
          mixed={fills.some(value=>value!==fills[0])} disabled={disabled} origin={selectionOrigin(fillField)}
          options={[{value:0,label:"Transparent"},{value:1,label:"Solid"},{value:2,label:"Image",disabled:backgrounds.some(value=>!value),
            reason:backgrounds.some(value=>!value)?"Assign a Background Image to every selected Button first.":undefined}]}
          commit={value=>void change(fillField,value)} reset={reset(fillField,fillName)}/>}
        {showBackgroundColour && backgroundColour()}
        {showBackground && backgroundPicker()}
        {showArrangement && <PropertyChoice field="button.arrange" label="Text and Image Layout" value={commonValue("button.arrange")} mixed={commonValue("button.arrange")===null}
          options={buttonOptions("button.arrange")} disabled={disabled} origin={selectionOrigin("button.arrange")}
          commit={value=>void change("button.arrange",value)} reset={reset("button.arrange","Text and Image Layout")}/>}
        {showGap && <PropertyNumberField field="button.gap" label="Text and Image Spacing" value={commonValue("button.gap")} mixed={commonValue("button.gap")===null}
          spec={buttonNumbers["button.gap"]} presentation={designPixels} origin={selectionOrigin("button.gap")} disabled={disabled}
          partial={drafts["button.gap"]} remember={value=>remember("button.gap",value)} preview={value=>preview("button.gap",value)}
          validate={value=>validate("button.gap",value)} commit={value=>void change("button.gap",value)} resetControl={reset("button.gap","Text and Image Spacing")}/>}
        {tints.length>0 && <PropertyColour field={tintField} label={tintName} value={tints[0]} mixed={tints.some(value=>colourHex(value)!==colourHex(tints[0]))}
          disabled={disabled} origin={selectionOrigin(tintField)} drafts={drafts} setDraft={remember} reset={reset(tintField,tintName)}
          preview={value=>previewSurface(tintField,value??undefined)} commit={value=>void change(tintField,value)}/>}
        {showArtworkSize && <ArtworkSourceSize installation={installation} images={artwork} sample={sample}/>}
        {appearanceMeasures(opacities.length>0 && <PropertyNumberField field={opacityField} label={opacityLabel}
          value={opacities.every(value=>value===opacities[0])?opacities[0]:null} mixed={opacities.some(value=>value!==opacities[0])}
          origin={selectionOrigin(opacityField)} spec={buttonNumbers[surfaceOpacity]} presentation={percentPresentation}
          disabled={disabled} partial={drafts[opacityField]} remember={value=>remember(opacityField,value)}
          preview={value=>preview(opacityField,value)} commit={value=>void change(opacityField,value)} resetControl={reset(opacityField,opacityLabel)}/>,
          sample==="normal" && surfaceControl(surfaceRadius),query,
          sample==="normal" && eligibleSurfaceFields.includes(surfaceRadius) && (field=>surfaceControl(field,true)),surfaces.map(item=>key=>item.fields[key]))}
        {showBlend && <SourceBlend/>}
        {sample==="normal" && surfaceControl(surfaceCorner)}
        {colours.length>0 && <PropertyColour key={colourField} field={colourField} label={colourLabel} value={colours[0]}
            mixed={colours.some(value=>colourHex(value)!==colourHex(colours[0]))} origin={selectionOrigin(colourField)}
            disabled={disabled} drafts={drafts} setDraft={remember} reset={reset(colourField,colourLabel)}
            preview={value=>previewSurface(colourField,value??undefined)} commit={value=>void change(colourField,value)}/>}

        </InspectorSection>
        {(showTransition || showDuration || showEasing || showPressScale) && <InspectorSection label="Appearance States" search={query.trim()}>
          {showTransition && buttonChoice("state.transition","Transition")}
          {(showDuration || showEasing) && <div className="property-grid">
            {showDuration && <PropertyNumberField field="state.time" label="Duration" value={commonValue("state.time")} mixed={commonValue("state.time")===null}
              spec={buttonNumbers["state.time"]} presentation={{scale:1,suffix:"ms",description:"Milliseconds"}} step={1} disabled={disabled}
              origin={selectionOrigin("state.time")} partial={drafts["state.time"]} remember={text=>remember("state.time",text)}
              preview={value=>preview("state.time",value)} commit={value=>void change("state.time",value)} resetControl={reset("state.time","Duration")}/>}
            {showEasing && buttonChoice("state.easing","Easing")}
          </div>}
          {showPressScale && <dl className="property-row" data-property-id="state.pressScale"><dt>Pressed Scale</dt><dd>{formatStudioNumber(buttonAppearance.pressedScale*100)}%</dd></dl>}
        </InspectorSection>}
        {grouped.length>0 && <InspectorSection label="Selection Colours" search={query.trim()}>
          <SelectionColourRows groups={grouped} paint={paint} sample={sample} disabled={disabled}/>
        </InspectorSection>}
        <InspectorSection label="Fill" search={query.trim()}>{surfaceRows("Fill")}</InspectorSection>
        {common && <StrokeSection search={query} control={surfaceControl} style={commonValue("surface.borderStyle")}/>}
        <InspectorSection label="Corner Colours" search={query.trim()}>
        {colourCorners.map(corner=>{
          const field=frameCornerColour(corner),label=corner.label+" Colour"
          const values=cornerPaint.map(owner=>owner.values[field]??owner.fill)
          const origin=[...new Set(layouts.map(owner=>Object.hasOwn(owner.inherited,field)?"Shared Design":owner.localFields.includes(field)?"Instance Override":"Fill Colour"))].join(" · ")
          return <PropertyColour key={field} field={field} label={label} value={values[0]}
            mixed={values.some(value=>colourHex(value)!==colourHex(values[0]))} origin={origin} disabled={disabled}
            drafts={drafts} setDraft={remember} reset={reset(field,label)}
            preview={value=>previewSurface(field,value??undefined)} commit={value=>void change(field,value)}/>
        })}
        </InspectorSection>
        <InspectorSection label="Geometry" search={query.trim()}>
        {surfaceRows("Geometry")}
        {vertexCorners.map(corner=><FrameVertexPair key={corner.id} corner={corner} search={query.trim()}
          open={openVertices.includes(corner.id)} expand={open=>setOpenVertices(previous=>open?[...previous,corner.id]:previous.filter(id=>id!==corner.id))}
          summary={field=>commonValue(field,"previewValues")} render={(field,axis,label)=>{
            const value=commonValue(field)
            return <PropertyNumberField key={field} field={field} label={label} rowLabel={axis} value={value} mixed={value===null}
              presentation={designPixels} spec={layouts[0].specs[field]} step={0.01} origin={selectionOrigin(field)}
              disabled={disabled} partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
              validate={value=>validate(field,value)} commit={async value=>{if(!await change(field,value))remember(field,String(value))}}
              resetControl={reset(field,label)}/>
          }}/>)}
        </InspectorSection>
        <InspectorSection label="Image Layout" search={query.trim()}>
        {limits.map(limitGroup)}
        {cropGroups.map(group=><CropPair key={group.label} group={group}
          render={axis=>{
            const field=imageCropFields[axis],label=cropFieldLabels[axis],value=selectedCrop(axis)
            const max=Math.min(...layouts.map(item=>item.crop!.limits?.[axis]??imageCropLimit(axis,item.crop!.values,item.crop!.source)))
            return <PropertyNumberField key={field} field={field} label={label} caption={label}
              value={value} mixed={value===null} disabled={disabled} spec={{...layouts[0].specs[field],max}} presentation={cropPresentation}
              origin={selectionOrigin(field)} partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
              commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,label)}/>
          }}/>)}
        {commonAlignment && <ImageAlignmentPair disabled={disabled} value={field=>commonValue(field)??"mixed"} origin={selectionOrigin}
          commit={(field,value)=>void change(field,value)} reset={reset}/>}
        {samplingRows("Image Layout")}
        </InspectorSection>
        <InspectorSection label="Texture Mapping" search={query.trim()}>
        {samplingRows("Texture Mapping")}
        {uvCorners.map(corner=><TextureCoordinatePair key={corner.id} corner={corner} search={query.trim()}
          summary={field=>{const value=selectedUv(field,true);return value===null?"Mixed":formatStudioNumber(value)}}
          render={(field,axis)=><PropertyNumberField key={field} field={field} label={sharedImageProperties[field]} rowLabel={axis}
            value={selectedUv(field)} mixed={selectedUv(field)===null} disabled={disabled} presentation={uvPresentation} step={0.01}
            spec={layouts.every(item=>item.effective[textureAddress]===TextureAddress.Wrap)?spriteUvNumbers[field]:{min:0,max:1}}
            origin={selectionOrigin(field)} partial={drafts[field]} remember={text=>remember(field,text)} preview={value=>preview(field,value)}
            commit={async value=>{if(!await change(field,value))remember(field,String(value))}} resetControl={reset(field,sharedImageProperties[field])}/>}/>)}
        </InspectorSection>
        <InspectorSection label="Transform" search={query.trim()}>
        {stationSelection && <StationGeometry search={query} render={field=>{
          const spec=radioLayout.stationLayout[field],value=commonValue(field)
          return <PropertyNumberField key={field} field={field} label={spec.label} value={value} mixed={value===null} spec={spec}
            presentation={designPixels} origin={selectionOrigin(field)} disabled={disabled} partial={drafts[field]}
            remember={text=>remember(field,text)} preview={next=>preview(field,next)}
            commit={async next=>{if(!await change(field,next))remember(field,String(next))}} resetControl={reset(field,spec.label)}/>
        }}/>}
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
        </InspectorSection>
        {stationSelection && <InspectorSection label="Station Artwork" search={query.trim()}>
          {(["image.source","image.mask"] as const).map(field=>{
            const normal=field==="image.source",label=normal?"Station Image":"Mask"
            if(!matches("Station Artwork",field,label))return null
            const parts=layouts.map(item=>item.station!.normal)
            const values=parts.map(part=>normal?part.image:part.mask)
            const items=normal?buttonImageOptions().slice(1):buttonMaskOptions()
            return <ImageResourcePicker key={field} field={field} label={label} identity={installation} disabled={disabled}
              value={values[0]} mixed={values.some(value=>value!==values[0])} items={items.map(item=>({...item,
                error:parts.map(part=>imageMaskError(normal?item.value as ImageId:part.image,normal?part.mask:item.value as MaskId|null)).find(Boolean)}))}
              preview={value=>previewSurface(field,value)} commit={value=>change(field,value)} reset={reset(field,label)}/>
          })}
          {matches("Station Artwork","Selected Image",selectedStationArt) && <ImageResourcePicker field={selectedStationArt} label="Selected Image"
            identity={installation} value={layouts[0].station?.art??null} mixed={layouts.some(item=>item.station?.art!==layouts[0].station?.art)}
            items={selectedStationOptions()} disabled={disabled} preview={value=>previewSurface(selectedStationArt,value)}
            commit={value=>change(selectedStationArt,value)} reset={reset(selectedStationArt,"Selected Image")}/>}
          {stationTints.map((field,i)=>{
            const label=i?"Selected Image Tint":"Image Tint",values=layouts.map(item=>item.station?.tints[field]??[255,255,255,255] as Rgba8)
            return matches("Station Artwork","Appearance",field,label) && <PropertyColour key={field} field={field} label={label}
              value={values[0]} mixed={values.some(value=>colourHex(value)!==colourHex(values[0]))} disabled={disabled}
              origin={selectionOrigin(field)} drafts={drafts} setDraft={remember} preview={value=>previewSurface(field,value??undefined)}
              commit={value=>void change(field,value)} reset={reset(field,label)}/>
          })}
        </InspectorSection>}
        <InspectorSection label="Visibility" search={query.trim()}>
        {showCondition && <PropertyChoice field={runtimeCondition} label="Condition" options={conditionOptions}
          value={mixedCondition?null:conditions[0]} mixed={mixedCondition} disabled={disabled||conditionBlocked}
          help={conditionBlocked?"Assign an Action to each selected Button to configure interaction.":undefined}
          commit={value=>void changeCondition(value==="source"?null:value)}
          reset={layouts.some(item=>item.condition?.local) && <PropertyReset label={`Reset Condition to ${baseline}`}
            disabled={disabled} reset={()=>void changeCondition(undefined)}/>}/>}
        {showEye && flag(editorVisibility)}
        {permissions.filter(([field])=>field!==focusable).map(permissionToggle)}
        {showLock && flag("editor.lock")}
        </InspectorSection>
        <InspectorSection label="Navigation" search={query.trim()}>
        {permissions.filter(([field])=>field===focusable).map(permissionToggle)}
        {showFocusRank && navigation && <PropertyNumberField field={focusOrder} label="Focus Order" value={null}
          mixed={navigation.members.some(member=>navigation.order.includes(member.id))} disabled={disabled||!!navigationBlocked}
          spec={{min:0,max:Math.max(0,navigation.order.length-count),integer:true}}
          help={focusHelp??"Selected elements move together, starting at this position in the focus order."}
          partial={drafts[focusOrder]} remember={text=>remember(focusOrder,text)} preview={previewFocus}
          commit={value=>void hierarchyInspector.edit({command:"set",field:focusOrder,value,elements:hierarchyInspector.ids,expectedRevision:hierarchyInspector.revision})}
          resetControl={resetNavigation(focusOrder,"Focus Order",navigation.members.some(member=>member.ordered))}/>}
        {navigation && directions.length>0 && <FocusDirectionProperty fields={directions}
          values={navigation.members.map(member=>member.values)} search={query.trim()} render={directionField}/>}
        </InspectorSection>
        {(showParent || showOrder) && <InspectorSection label="Identity" search={query.trim()}>
          {showParent && <HierarchyParentProperty {...hierarchyInspector} disabled={disabled}/>}
          {showOrder && <SelectionVisualOrder {...hierarchyInspector} disabled={disabled} partial={drafts["core.order"]}
            remember={text=>remember("core.order",text)} preview={previewOrder}/>}
        </InspectorSection>}
        </FieldGroup>:<p role="status">No matching properties</p>}
    </div></ScrollArea>
  </section></ModifiedProperties.Provider>
}

interface PairChild {
  field:string
  label:string
  marker:string
  value:number|null
  editable:boolean
}

function CalculatedNumber({label,marker,value,missing="Unavailable",reset}:{label:string;marker:string;value:number|null;missing?:string;reset?:ReactNode}){
  return <div className="property-row">
    <span className="property-strip-label" title={label}>{marker}</span>
    <div className="property-value-action"><InputGroup className="property-calculated" title="Calculated in design pixels">
      <output aria-label={label} aria-description="Calculated in design pixels">{value===null?missing:formatStudioNumber(value)}</output>
      {value!==null && <span aria-hidden="true" className="property-unit">px</span>}
    </InputGroup>{reset}</div>
  </div>
}

function selectedStationOptions(){
  return buttonImageOptions().map(option=>option.value===null?{...option,label:"Use Station Image"}:option)
}
function StationGeometry({search,render}:{search:string;render:(field:StationField)=>ReactNode}){
  return <>{([["Slot Offset","layout.x","layout.y"],["Station Size","layout.width","layout.height"]] as const).map(([label,a,b])=>
    matchesPropertySearch(search,label,"Station Artwork",a,b,radioLayout.stationLayout[a].label,radioLayout.stationLayout[b].label) &&
    <FieldSet key={label}><FieldLegend variant="label">{label}</FieldLegend><div className="property-axes">{render(a)}{render(b)}</div></FieldSet>)}</>
}
function PropertyPair({label,cells,missing,renderInput}:{label:string;cells:PairChild[];missing?:string;
  renderInput:(cell:PairChild & {value:number})=>ReactNode}) {
  return <FieldSet className="min-w-0 gap-0">
    <FieldLegend variant="label">{label}</FieldLegend>
    <div className="property-axes">
      {cells.map(cell=>cell.editable && cell.value!==null?renderInput({...cell,value:cell.value}):
        <Field key={cell.field} data-property-id={cell.field} className="min-w-0">
          <CalculatedNumber label={cell.label} marker={cell.marker} value={cell.value} missing={missing}/>
        </Field>)}
    </div>
  </FieldSet>
}

type SharedUvField=Extract<SharedImageField,`uv.${string}`>
function SectionHeading({label,action}:{label:string;action?:ReactNode}){
  return <><AccordionTrigger className="property-section-heading">{label}</AccordionTrigger>
    {action && <div className="property-section-action">{action}</div>}</>
}

type StrokeField="surface.border"|"surface.borderColor"|"surface.strokePosition"|"surface.borderWidth"|"surface.borderStyle"
type StrokeRows={search:string;control:(field:StrokeField,force?:boolean)=>ReactNode;style:number|null}
function matchingCorners(query:string){
  return cornerRadiusFields.filter(field=>matchesPropertySearch(query,field,sharedImageProperties[field],"Individual Corners"))
}
type ReadRadius=(field:CornerRadiusField|"surface.radius")=>number|undefined
function cornerSummary(owners:readonly ReadRadius[]){
  if(!owners.length)return "Unavailable"
  const pixels=(values:number[])=>values.every(value=>value===values[0])?formatStudioNumber(values[0])+" px":"Mixed"
  const uniform=pixels(owners.map(read=>read(surfaceRadius)??0))
  const details:string[]=[]
  for(const field of cornerRadiusFields){
    const pinned=owners.map(read=>(read(field)??-1)!==-1)
    if(!pinned.some(Boolean))continue
    const value=pixels(owners.map(read=>effectiveCorner(read(field),read(surfaceRadius)??0)))
    const origin=value!=="Mixed" && pinned.some(pin=>!pin)?" (mixed origin)":""
    details.push(shortPropertyLabel(sharedImageProperties[field])+" "+value+origin)
  }
  if(!details.length)return "Uniform · "+uniform
  if(details.length<cornerRadiusFields.length)details.push("Other corners "+uniform)
  return details.join(" · ")
}
const cornerGridOrder:readonly CornerRadiusField[]=[
  "surface.radiusTopLeft","surface.radiusTopRight","surface.radiusBottomLeft","surface.radiusBottomRight",
]
function RadiusDetails({query,fields,control,owners}:{query:string;fields:readonly CornerRadiusField[];control:(field:CornerRadiusField)=>ReactNode;owners:readonly ReadRadius[]}){
  const [open,setOpen]=useState(false)
  return <CompoundProperty label="Individual Corners" valueFields={[surfaceRadius,...cornerRadiusFields]} summary={cornerSummary(owners)} search={query} open={open} setOpen={setOpen}>
    <div className="property-grid property-grid-edges">
      {cornerGridOrder.filter(field=>fields.includes(field)).map(field=><Fragment key={field}>{control(field)}</Fragment>)}
    </div>
  </CompoundProperty>
}
function SourceBlend(){
  return <dl className="property-row" data-property-id="surface.blend"><dt>Blend</dt><dd>Normal</dd></dl>
}
const blendLabels=["Blend","Blend Mode","Normal","surface.blend"] as const

function appearanceMeasures(opacity:ReactNode,radius:ReactNode,query:string,control:false|((field:CornerRadiusField)=>ReactNode),owners:readonly ReadRadius[]) {
  const matches=query.trim()?matchingCorners(query):[]
  const values=opacity && radius?<div role="group" aria-label="Opacity and Corner Radius" className="property-appearance-measures">
    {opacity}{radius}
  </div>:opacity || radius || null
  if(!control || !radius && !matches.length)return values
  return <Fragment key="appearance-measures">{values}<RadiusDetails query={matches.length?query:""}
    fields={matches.length?matches:cornerRadiusFields} control={control} owners={owners}/></Fragment>
}
function StrokeContents({search,control,style}:StrokeRows){
  const [details,setDetails]=useState(false)
  const colour=control("surface.borderColor"),position=control("surface.strokePosition")
  const width=control("surface.borderWidth"),lineStyle=control("surface.borderStyle")
  if(!colour && !position && !width && !lineStyle)return null
  const query=search.trim()
  const reveal=query && matchesPropertySearch(query,"Border Style","surface.borderStyle","Stroke Details","Solid","Dashed","Dotted") &&
    query.toLowerCase()!=="stroke" && query.toLowerCase()!=="border"?query:""
  return <FieldGroup className="property-stroke-fields">
    {colour}
    {(position || width) && <div className="property-stroke-measures">{position}{width}</div>}
    {lineStyle && <CompoundProperty label="Stroke Details" valueFields={["surface.borderStyle"]} summary={style===null?"Mixed":surfaceChoices["surface.borderStyle"][style]}
      search={reveal} open={details} setOpen={setDetails}>{lineStyle}</CompoundProperty>}
  </FieldGroup>
}
function StrokeSection({search,control,style}:StrokeRows){
  const action=control("surface.border")
  if(!action && !control("surface.borderColor") && !control("surface.strokePosition") &&
      !control("surface.borderWidth") && !control("surface.borderStyle"))return null
  return <InspectorSection label="Stroke" search={search} action={action || control("surface.border",true)}>
    <StrokeContents search={search} control={control} style={style}/>
  </InspectorSection>
}

function InspectorSection({label,search,children,action}:{label:string;search:string;children:ReactNode;action?:ReactNode}){
  const [open,setOpen]=useState(true)
  const [hiddenMatch,setHiddenMatch]=useState("")
  useEffect(()=>setHiddenMatch(""),[search])
  if(!action && !Children.toArray(children).length)return null
  const expanded=search?hiddenMatch!==search:open
  return <Accordion value={expanded?[label]:[]} onValueChange={next=>{
    if(search)setHiddenMatch(next.length?"":search)
    else setOpen(!!next.length)
  }}><AccordionItem value={label}>
    <SectionHeading label={label} action={action}/>
    <AccordionContent className="property-section-fields"><FieldGroup className="gap-2">{children}</FieldGroup></AccordionContent>
  </AccordionItem></Accordion>
}

function sharedImageSection(field:SharedImageField){
  if(field==="layout.x" || field==="layout.y")return "Position"
  if(field in imageSizeLimits || field===imageOverflow || field==="layout.sizing" || field==="layout.width" || field==="layout.height")return "Layout"
  if(field===imageRotation || field===imageFlipX || field===imageFlipY)return "Position"
  if(field===cursorShadowX || field===cursorShadowY)return cursorGeometryPresentation.shadowOffset.section
  if(field===surfaceCorner || field===surfaceRadius)return "Appearance"
  if(field===frameTexture || field==="surface.fill" || field==="surface.color")return "Fill"
  if(field.startsWith("surface.border") || field==="surface.strokePosition")return "Stroke"
  if(field.startsWith("uv.") || field===textureAddress || field===textureFilter)return "Texture Mapping"
  if(field.startsWith("image.") && field!==imageTint)return "Image Layout"
  return "Appearance"
}
function CropPair({group,render}:{group:typeof imageCropGroups[number];render:(axis:keyof ImageCrop)=>ReactNode}){
  return <div className="property-axes">{group.axes.map(render)}</div>
}
type PolygonContext={numbers:Record<string,number>;paint:AppearanceValues;image:ImageId|null}
function SharedPolygonProperties({definition,users,tint,search,installation,disabled,drafts,remember,preview,numericPreview,commit,reset}:{
  definition:SharedPolygonDesign|Extract<SourceStyleDesign,{kind:"highlight"}>;users:(field:PolygonField)=>PolygonContext[];tint:Rgba8;search:string;installation:string;disabled:boolean;
  drafts:Record<string,string>;remember:(field:string,value?:string)=>void;preview:(field:string,value?:SurfaceValue)=>void;
  numericPreview?:{field:string;value:number};commit:(field:PolygonField,value:SurfaceValue)=>Promise<boolean>;
  reset:(field:PolygonField,label:string)=>ReactNode
}){
  const frame=definition.kind==="polygon"
  const specs=elementNumbers(frame?definition.source:mainHighlight)!
  const fields:SharedPolygonDesign["fields"]=definition.fields
  const base={numbers:Object.fromEntries(Object.entries(specs).map(([key,spec])=>[key,spec.original??0])),
    paint:{} as AppearanceValues,image:fields[frameTexture]??null}
  base.numbers["surface.borderWidth"]=1
  for(const [key,value] of Object.entries(fields)){
    if(typeof value==="number")base.numbers[key]=value
    else if(isAppearanceField(key) && Array.isArray(value))base.paint[key]=value as unknown as Rgba8
  }
  const [open,setOpen]=useState<string[]>([])
  const matches=(...values:string[])=>matchesPropertySearch(search,...values)
  const origin=(field:PolygonField)=>Object.hasOwn(fields,field)?"Shared Design":frame?"Instance Value":"Original"
  const affected=(field:PolygonField)=>[base,...users(field)]
  function valuesFor(field:PolygonField){
    const uses=users(field)
    return uses.length?uses:[base]
  }
  function number(field:PolygonField){
    const explicit=fields[field]
    if(typeof explicit==="number")return explicit
    const values=valuesFor(field).map(use=>use.numbers[field])
    return values.every(value=>value===values[0])?values[0]:null
  }
  function renderNumber(field:PolygonField,label:string,rowLabel:string,presentation:typeof designPixels|typeof uvPresentation,
                        range=specs[field],validate?:(value:number)=>string|null){
    const value=number(field)
    return <PropertyNumberField key={field} field={field} label={label} rowLabel={rowLabel} value={value} mixed={value===null}
      presentation={presentation} origin={origin(field)} spec={range} step={0.01} disabled={disabled}
      partial={drafts[field]} remember={text=>remember(field,text)} validate={validate} preview={value=>preview(field,value??undefined)}
      commit={async value=>{if(!await commit(field,value))remember(field,String(value))}} resetControl={reset(field,label)}/>
  }
  function surface(use:PolygonContext):SurfaceItem{
    const fill=use.paint["surface.color"]??(use.numbers["surface.fill"]===2?[255,255,255,255] as const:tint)
    return {polygon:true,radiusLimit:0,fields:{...use.numbers,"surface.color":fill,"surface.backImage":use.image,
      "surface.borderColor":use.paint["surface.borderColor"]??[0,0,0,255]}}
  }
  function surfaceControl(field:SharedImageField,force=false){
      const section=sharedImageSection(field)
      if(!isImageSurfaceField(field) || !isSharedPolygonField(field) ||
          !force && !matches(section,field,sharedImageProperties[field],...(field==="surface.borderStyle"?surfaceChoices[field]:[])))return null
      const uses=affected(field),label=sharedImageProperties[field]
      if(section==="Stroke" && field!=="surface.border" && uses.some(item=>!item.numbers["surface.border"]) ||
          field==="surface.color" && uses.some(item=>!item.numbers["surface.fill"]))return null
      return <SurfaceProperty key={field} field={field} items={valuesFor(field).map(surface)} dependencies={uses.map(surface)}
        origin={origin(field)} disabled={disabled} reset={reset(field,label)} installation={installation}
        drafts={drafts} remember={remember} preview={value=>preview(field,value)} commit={value=>void commit(field,value)}/>
  }
  const uvActive=(field:PolygonField)=>affected(field).every(use=>use.numbers["surface.fill"]===2)
  return <>
    {frame && <InspectorSection label="Geometry" search={search}>
      {frameCorners.filter(corner=>matches("Geometry",corner.label,...frameAxes.flatMap(axis=>[corner.label+" "+axis,"polygon."+corner.id+axis])))
        .map(corner=><FrameVertexPair key={corner.id} corner={corner} search={search} open={open.includes(corner.id)}
          expand={expand=>setOpen(previous=>expand?[...previous,corner.id]:previous.filter(id=>id!==corner.id))}
          summary={field=>numericPreview?.field===field?numericPreview.value:number(field as FrameVertexField)}
          render={(field,axis,label)=>renderNumber(field as FrameVertexField,label,axis,designPixels,specs[field],value=>{
            for(const use of affected(field as FrameVertexField)){
              const error=frameGeometryError(framePoints({...use.numbers,[field]:normalizeAuthoredNumber(value)}))
              if(error)return error
            }
            return null
          })}/>)}
    </InspectorSection>}
    <InspectorSection label="Fill" search={search}>
      {(["surface.fill","surface.color",frameTexture] as const).map(field=>field==="surface.color" && !frame?null:surfaceControl(field))}
    </InspectorSection>
    <StrokeSection search={search} control={surfaceControl} style={number("surface.borderStyle")}/>
    {frame && <InspectorSection label="Corner Colours" search={search}>
      {frameCorners.flatMap(corner=>{
        const field=frameCornerColour(corner),label=corner.label+" Colour"
        if(!matches("Corner Colours",label,field) || affected(field).some(use=>!use.numbers["surface.fill"]))return []
        const values=valuesFor(field).map(use=>use.paint[field]??surface(use).fields["surface.color"]!)
        return [<PropertyColour key={field} field={field} label={label} value={values[0]} mixed={values.some(value=>colourHex(value)!==colourHex(values[0]))}
          origin={origin(field)} disabled={disabled} drafts={drafts} setDraft={remember} reset={reset(field,label)}
          preview={value=>preview(field,value??undefined)} commit={value=>void commit(field,value)}/>]
      })}
    </InspectorSection>}
    <InspectorSection label="Texture Mapping" search={search}>
      {([textureAddress,textureFilter] as const).map(field=>{
        const label=sharedImageProperties[field]
        if(!uvActive(field) || !matches("Texture Mapping",field,label))return null
        const applies=affected(field)
        const options=field===textureFilter?[{value:0,label:"Nearest"},{value:1,label:"Linear"}]:[
          {value:TextureAddress.Clamp,label:"Clamp",disabled:applies.some(use=>frameUvFields.some(key=>use.numbers[key]<0 || use.numbers[key]>1)),reason:clampUvError},
          {value:TextureAddress.Wrap,label:"Wrap",disabled:applies.some(use=>!use.image || !frontendImages[use.image].repeatable),reason:imageWrapError}]
        return <PropertyChoice key={field} field={field} label={label} value={number(field)} mixed={number(field)===null} origin={origin(field)}
          options={options} disabled={disabled} commit={value=>void commit(field,value)} reset={reset(field,label)}/>
      })}
      {frameCorners.filter(corner=>frameUvAxes.every(axis=>uvActive(`uv.${corner.id}${axis}` as SharedUvField)) &&
        matches("Texture Mapping",corner.label,...frameUvAxes.flatMap(axis=>[corner.label+" "+axis,`uv.${corner.id}${axis}`])))
        .map(corner=><TextureCoordinatePair key={corner.id} corner={corner} search={search} summary={field=>{
          const reading=numericPreview?.field===field?numericPreview.value:number(field)
          return reading===null?"Mixed":formatStudioNumber(reading)
        }} render={(field,axis)=>renderNumber(field,sharedImageProperties[field],axis,uvPresentation,
          affected(field).every(use=>use.numbers[textureAddress]===TextureAddress.Wrap)?specs[field]:{min:0,max:1})}/>)}
    </InspectorSection>
    {frame && <><InspectorSection label="Transform" search={search}>
      {matches("Transform","Rotation",imageRotation) && renderNumber(imageRotation,"Rotation","Rotation",degrees)}
      {([imageFlipX,imageFlipY] as const).map(field=>{
        const label=sharedImageProperties[field],value=number(field)
        return matches("Transform",label,field) && <NumericSwitch key={field} field={field} label={label} value={value===null?null:!!value}
          origin={origin(field)} disabled={disabled} commit={next=>void commit(field,next)} reset={reset(field,label)}/>
      })}
    </InspectorSection>
    <InspectorSection label="Appearance" search={search}>
      {matches("Appearance","Opacity",surfaceOpacity) && renderNumber(surfaceOpacity,"Opacity","Opacity",percentPresentation)}
      {matches("Appearance",...blendLabels) && <SourceBlend/>}
    </InspectorSection></>}
  </>
}
function FrameVertexPair({corner,summary,render,search,open,expand}:{corner:typeof frameCorners[number];search:string;
  open:boolean;expand:(open:boolean)=>void;summary:(field:string)=>number|null;render:(field:string,axis:string,label:string)=>ReactNode}){
  const axes=frameAxes.map(axis=>({axis,field:"polygon."+corner.id+axis}))
  const value=axes.map(({axis,field})=>{
    const reading=summary(field)
    return axis+" "+(reading===null?"Mixed":formatStudioNumber(reading)+" px")
  }).join(" · ")
  return <CompoundProperty label={corner.label} valueFields={axes.map(axis=>axis.field)} segments={value.split(" · ")} summary={value} search={search} open={open} setOpen={expand}>
    <div className="property-axes">{axes.map(({axis,field})=>render(field,axis,corner.label+" "+axis))}</div>
  </CompoundProperty>
}
function TextureCoordinatePair({corner,summary,render,search=""}:{corner:typeof frameCorners[number];search?:string;
  summary:(field:SharedUvField)=>string;render:(field:SharedUvField,axis:"U"|"V")=>ReactNode}){
  const [open,setOpen]=useState(false)
  const cells=frameUvAxes.map(axis=>({axis,field:`uv.${corner.id}${axis}` as SharedUvField}))
  return <CompoundProperty label={corner.label} valueFields={cells.map(cell=>cell.field)} summary={axisSummary(cells.map(({axis,field})=>({label:axis,value:summary(field)})))}
    search={search} open={open} setOpen={setOpen}>
    <div className="property-axes">{cells.map(({axis,field})=>render(field,axis))}</div></CompoundProperty>
}

function CompoundProperty({label,summary,search,open,setOpen,preview,swatch,valueFields,segments,children}:{
  label:string;summary?:string;search:string;open:boolean;setOpen:(value:boolean)=>void;
  preview?:ReactNode;swatch?:Rgba8;valueFields:readonly string[];segments?:readonly string[];children:ReactNode}) {
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const [collapsedSearch,setCollapsedSearch]=useState("")
  useEffect(()=>setCollapsedSearch(""),[search])
  const expanded=search?search!==collapsedSearch:open
  function expand(next:boolean){
    if(search)setCollapsedSearch(next?"":search)
    else setOpen(next)
  }
  const changed=useContext(ModifiedProperties)
  const individual=segments?.length===valueFields.length?segments:undefined
  return <Accordion value={expanded?[id]:[]} onValueChange={next=>expand(!!next.length)}>
    <AccordionItem value={id}>
      <AccordionTrigger ref={trigger} className="property-compound-trigger" aria-label={label} aria-describedby={summary===undefined?undefined:id+"-summary"}>
        <span>{label}</span>{summary!==undefined && <span id={id+"-summary"} className="property-summary" title={summary} data-modified={!individual && valueFields.some(field=>changed.has(field))}>{swatch &&
          <span className="property-summary-swatch" aria-hidden="true" style={{backgroundColor:colourHex(swatch)}}/>}{individual?individual.map((part,index)=><Fragment key={valueFields[index]}>
            {index>0 && " · "}<span data-summary-value="" data-modified={changed.has(valueFields[index])}>{part}</span>
          </Fragment>):summary}</span>}
      </AccordionTrigger>
      <AccordionContent className="property-compound-body" onKeyDown={event=>{
        if(event.key==="Escape" && !event.defaultPrevented && !event.nativeEvent.isComposing){
          event.preventDefault()
          event.stopPropagation()
          expand(false)
          trigger.current?.focus()
        }
      }}>
        {preview}<div className="property-compound-fields">{children}</div>
      </AccordionContent>
    </AccordionItem>
  </Accordion>
}

function FocusDirectionProperty({fields,values,search,render}:{fields:readonly FocusNeighbor[];
  values:readonly InteractionReferences[];search:string;render:(field:FocusNeighbor)=>ReactNode}){
  const [open,setOpen]=useState(false)
  const allDirections=Object.values(focusDirections)
  const assigned=allDirections.flatMap(field=>{
    const targets=new Set(values.map(value=>value[field]??null))
    const direction=focusLabels[field].slice("Focus ".length)
    if(targets.size>1)return [direction+" Mixed"]
    return targets.has(null)?[]:[direction]
  })
  return <CompoundProperty label={focusDirectionLabel} valueFields={allDirections} summary={assigned.join(" · ")||"Automatic"}
    search={search} open={open} setOpen={setOpen}>
    <div className="property-grid property-focus-directions">{fields.map(render)}</div>
  </CompoundProperty>
}

function FontProperty({name="Font",faceField=textFace,sizeField=textSize,faceSummary,sizeSummary,search,open,setOpen,children}:{
  name?:string;faceField?:string;sizeField?:string;faceSummary:string;sizeSummary?:string;search:string;open:boolean;setOpen:(open:boolean)=>void;children:ReactNode
}){
  const segments=sizeSummary?[faceSummary,sizeSummary]:[faceSummary]
  return <CompoundProperty label={name} valueFields={sizeSummary?[faceField,sizeField]:[faceField]}
    segments={segments} summary={segments.join(" · ")} search={search} open={open} setOpen={setOpen}>
    {children}
  </CompoundProperty>
}

function fontSummary(face:StudioFontFace|undefined,missing:string){
  const parts=face?[face.family,formatStudioNumber(face.weight),...(face.slope==="Normal"?[]:[face.slope])]:[missing]
  return parts.join(" · ")
}

function captionMetricRows<T extends {field:string;label:string}>(items:readonly T[],render:(item:T,caption?:string)=>ReactNode){
  return items.map(item=>{
    const pair=inspectorPresentation.captionPairs.find(pair=>pair.fields.includes(item.field))
    if(!pair)return render(item)
    const axes=pair.fields.map(field=>items.find(item=>item.field===field)).filter((axis):axis is T=>axis!==undefined)
    if(axes.length===1)return render(item,shortPropertyLabel(item.label))
    if(item!==axes[0])return null
    return <div key={pair.label} className="property-axes">{axes.map(axis=>render(axis,shortPropertyLabel(axis.label)))}</div>
  })
}

type CaptionPaintControl={field:string;value:number|string|Rgba8;control:ReactNode}

function useCaptionPaintRows(search:string){
  const [open,setOpen]=useState<string[]>([])
  return (controls:CaptionPaintControl[])=>controls.map(item=>{
    const effect=inspectorPresentation.captionPaint.find(group=>group.fields.includes(item.field))
    if(!effect)return item.control
    const number=controls.find(item=>item.field===effect.fields[0]),colour=controls.find(item=>item.field===effect.fields[1])
    if(!number || !colour)return item.control
    if(item!==number)return null
    const amount=typeof number.value==="number"?formatStudioNumber(number.value)+(number.value===1?" unit":" units"):number.value
    const rgba=Array.isArray(colour.value)?colour.value as Rgba8:undefined
    const summary=amount+" · "+(rgba?colourHex(rgba).toUpperCase():colour.value)
    return <CompoundProperty key={effect.label} label={effect.label} valueFields={effect.fields} segments={[String(amount),rgba?colourHex(rgba).toUpperCase():String(colour.value)]} summary={summary} swatch={rgba} search={search.trim()}
      open={open.includes(effect.label)} setOpen={expanded=>setOpen(previous=>expanded?[...previous,effect.label]:previous.filter(label=>label!==effect.label))}>
      {number.control}{colour.control}
    </CompoundProperty>
  })
}

type FontResetTarget="baseline"|"shared"
type SelectionFaceEdit=(field:typeof textFace|import("../../core/menu-appearance").StateField<typeof textFace>,
  values:Record<string,FontFaceId|null>,resetTarget?:FontResetTarget)=>Promise<boolean>

function SelectionFontProperty({layouts,faces,installation,sample,search,open,setOpen,disabled,assign,origin,reset,change,draft,remember,preview,validate}:{
  layouts:SelectedLayout[];faces?:readonly StudioFontFace[];installation:string;sample:AppearanceSample;search:string;open:boolean
  setOpen:(open:boolean)=>void;disabled:boolean;assign:SelectionFaceEdit;origin:(field:string)=>string
  reset:(field:string,label:string,eligible?:boolean,restore?:(target:FontResetTarget)=>Promise<boolean>,available?:(target:FontResetTarget)=>boolean)=>ReactNode
  change:(field:string,value?:number,target?:FontResetTarget)=>Promise<boolean>;draft?:string
  remember:(value?:string)=>void;preview:(value:number|null)=>void;validate:(value:number)=>string|null
}){
  const prefix=sample==="normal"?"":appearanceSamples.find(item=>item.id===sample)!.label+" "
  const faceField=sample==="normal"?textFace:stateField(sample,textFace)
  const sizeField=sample==="normal"?textSize:stateField(sample,textSize)
  const ids=layouts.map(item=>item.font!(sample))
  const baselines=[...new Set(layouts.map(item=>item.font!(sample,"baseline")))]
  const registered=new Map(faces?.map(face=>[face.id,face]))
  const selected=ids.map(id=>registered.get(id))
  const sameFace=ids.every(id=>id===ids[0])
  const sizes=layouts.map(item=>resolveSampleField(item.original[textSize],textSize,item.effective,sample,item.original))
  const sameSize=sizes.every(size=>size===sizes[0])
  const faceSummary=sameFace?fontSummary(selected[0],"Unavailable font"):
    selected[0] && selected.every(face=>face?.family===selected[0]!.family)?selected[0].family+" · Mixed":"Mixed fonts"
  const sizeSummary=sameSize?formatStudioNumber(sizes[0])+" px":"Mixed sizes"
  function variants(axis:typeof fontAxes[number]){
    const label=prefix+axis.label
    const choices=selected.map(face=>face?exactFontVariants(faces!,face,axis.kind):[])
    const options=choices[0].map(face=>face[axis.kind]).filter(value=>choices.every(peers=>peers.some(face=>face[axis.kind]===value)))
    const first=selected[0]?.[axis.kind]
    const mixed=selected.some(face=>face?.[axis.kind]!==first)
    function resetValues(target:FontResetTarget){
      const values:Record<string,FontFaceId|null>={}
      for(const [index,item] of layouts.entries()){
        const baseline=registered.get(item.font!(sample,target))
        if(!baseline || baseline.family!==selected[index]?.family || baseline.widthClass!==selected[index]?.widthClass)return
        const match=choices[index].find(face=>face[axis.kind]===baseline[axis.kind])
        if(!match)return
        values[item.id]=match.id===baseline.id?null:match.id
      }
      return values
    }
    const canRestore=(target:FontResetTarget)=>!!resetValues(target)
    const restore=async(target:FontResetTarget)=>{
      const values=resetValues(target)
      return values?assign(faceField,values,target):false
    }
    return <PropertyChoice key={axis.field} field={sample==="normal"?axis.field:stateField(sample,axis.field)}
      rowLabel={axis.kind==="weight"?"Weight":"Style"} label={label} value={mixed?null:first??null} mixed={mixed}
      options={options.map(value=>({value,label:String(value)}))} origin={origin(faceField)} disabled={disabled}
      commit={value=>void assign(faceField,Object.fromEntries(layouts.map((item,i)=>[item.id,choices[i].find(face=>face[axis.kind]===value)!.id])))}
      reset={reset(faceField,label,true,restore,canRestore)}/>
  }
  function validateSize(value:number){
    for(const item of layouts){
      const next={...item.effective,[sizeField]:value}
      const min=item.hit?Math.min(...appearanceSamples.map(({id})=>resolveSampleField(next[textSize],textSize,next,id,item.original))):value
      const error=lineSpacingError(min,next["text.scaleY"],next[lineSpace],next[lineHeight])
      if(error)return error
    }
    return validate(value)
  }
  return <FontProperty name={prefix+"Font"} faceField={faceField} sizeField={sizeField} search={search} faceSummary={faceSummary} sizeSummary={sizeSummary} open={open} setOpen={setOpen}>
    <FontFamilyPicker identity={installation} field={faceField} fieldLabel={prefix+"Font Family"} caption="Family"
      faces={faces??[]} value={sameFace?ids[0]:undefined} mixed={!sameFace} origin={origin(faceField)} label="Each Baseline"
      defaultFace={baselines.length===1?registered.get(baselines[0]):undefined} disabled={disabled||!faces}
      commit={face=>face?assign(faceField,Object.fromEntries(layouts.map(item=>[item.id,face]))):change(faceField,undefined,"baseline")}
      reset={reset(faceField,prefix+"Font Family")}/>
    {fontAxes.map(variants)}
    <PropertyNumberField field={sizeField} label={prefix+"Font Size"} rowLabel="Size" value={sameSize?sizes[0]:null} mixed={!sameSize}
      origin={origin(sizeField)} spec={layouts[0].specs[textSize]} presentation={designPixels} disabled={disabled}
      partial={draft} remember={remember} preview={preview} validate={validateSize} step={0.25}
      commit={async value=>{if(!await change(sizeField,value))remember(String(value))}} resetControl={reset(sizeField,prefix+"Font Size")}/>
  </FontProperty>
}

const insetNames={left:"Left",top:"Top",right:"Right",bottom:"Bottom"} as const
type InsetEdge=keyof typeof insetNames
const insetOrder:readonly InsetEdge[]=["left","top","right","bottom"]

function insetSummary({left,top,right,bottom}:BoxEdges){
  if(left===right && top===bottom)return left===top?`All ${formatStudioNumber(left)} px`:`H ${formatStudioNumber(left)} · V ${formatStudioNumber(top)} px`
  return `L ${formatStudioNumber(left)} · T ${formatStudioNumber(top)} · R ${formatStudioNumber(right)} · B ${formatStudioNumber(bottom)} px`
}

type EdgeKind="hit"|"padding"|"margin"
const edgeKindNames={hit:"Hit area",padding:"Content",margin:"Margin box"} as const
const marginFields={left:"layout.marginLeft",top:"layout.marginTop",right:"layout.marginRight",bottom:"layout.marginBottom"} as const

// Give every distinct boundary enough space to read while preserving its ordering.
function schematicAxis(size:number,start:number,end:number){
  // Reconstructing an endpoint from a fractional offset and extent can leave
  // a rounding residue. Coincident edges must share a schematic coordinate.
  const tolerance=Number.EPSILON*4*Math.max(1,size,Math.abs(start),Math.abs(end))
  const aligned=(value:number)=>Math.abs(value)<=tolerance?0:Math.abs(value-size)<=tolerance?size:value
  start=aligned(start)
  end=aligned(end)
  const positions=[...new Set([0,size,start,end])].sort((a,b)=>a-b)
  const first=positions[0],extent=positions.at(-1)!-first
  const minGap=22
  const coordinate=(value:number)=>extent>0?
    5+positions.indexOf(value)*minGap+(value-first)/extent*(90-(positions.length-1)*minGap):50
  return {elementStart:coordinate(0),elementEnd:coordinate(size),areaStart:coordinate(start),areaEnd:coordinate(end)}
}

function edgeReading(kind:EdgeKind,edges:BoxEdges,focused:InsetEdge|null){
  const name=edgeKindNames[kind]
  if(focused){
    const value=edges[focused],side=insetNames[focused]
    if(value===0)return `${side} edges align.`
    const distance=formatStudioNumber(Math.abs(value))+" px"
    const outside=kind==="margin"?value>0:value<0
    return `${side} edge sits ${distance} ${outside?"outside":"inside"} the visible element.`
  }
  const values=Object.values(edges)
  if(values.every(value=>value===0))return `${name} matches the visible element.`
  if(values.some(value=>value<0) && values.some(value=>value>0))return `${name} extends outside some edges and inside others.`
  const outside=values.some(value=>kind==="margin"?value>0:value<0)
  return outside?`${name} extends beyond the visible element.`:`${name} sits inside the visible element.`
}

function EdgeLegend({kind}:{kind:EdgeKind}){
  return <div className="edge-legend"><span><i className="edge-element-key" aria-hidden="true"/>Visible element</span>
    <span><i className="edge-area-key" aria-hidden="true"/>{edgeKindNames[kind]}</span><small>Schematic</small></div>
}

function MixedEdgePreview({kind,edges={},focused=null}:{kind:EdgeKind;edges?:Partial<BoxEdges>;focused?:InsetEdge|null}){
  const label=kind==="hit"?"Hit Insets preview":kind==="padding"?"Padding preview":"Margin preview"
  const mixed=insetOrder.filter(edge=>edges[edge]===undefined)
  const sharedZero=!mixed.length && Object.values(edges).every(value=>value===0)
  if(sharedZero)return <EdgeSchematic kind={kind} size={{width:1,height:1}} inner={{left:0,top:0,width:1,height:1}}
    edges={{left:0,top:0,right:0,bottom:0}} focused={focused}
    varyingSize/>
  const note=mixed.length===1?`${insetNames[mixed[0]]} ${kind==="hit"?"inset":kind} varies across the selection.`:mixed.length?
    `${mixed.map(edge=>insetNames[edge]).join(", ")} values vary across the selection.`:"Element sizes vary across the selection."
  return <><EdgeLegend kind={kind}/><div className="edge-schematic edge-schematic-mixed" role="status" aria-label={label}>
    <div className="edge-mixed-reference" aria-hidden="true">{mixed.map(edge=><i key={edge} data-edge={edge} data-focused={focused===edge}/>)}</div>
    <span className="edge-mixed-label">Mixed bounds</span></div>
    <p className="edge-caption edge-reading">{note}</p></>
}

function EdgeSchematic({size,inner,kind,edges,focused,varyingSize=false}:{size:LayoutSize;inner:{left:number;top:number;width:number;height:number};
  kind:EdgeKind;edges:BoxEdges;focused:InsetEdge|null;varyingSize?:boolean}){
  const x=schematicAxis(size.width,inner.left,inner.left+inner.width)
  const y=schematicAxis(size.height,inner.top,inner.top+inner.height)
  const bounds=(left:number,top:number,right:number,bottom:number)=>({
    left:left+"%",top:top+"%",width:(right-left)+"%",height:(bottom-top)+"%",
  })
  const label=kind==="hit"?"Hit region compared to visual bounds":kind==="padding"?"Padding between outer bounds and content box":"Margin box compared to visual bounds"
  const collapsed=inner.width===0 && inner.height===0?"horizontal or vertical":inner.width===0?"horizontal":inner.height===0?"vertical":null
  const name=edgeKindNames[kind]
  const detail=varyingSize?`Element sizes vary. ${name} matches each element.`:collapsed?`${name} has no ${collapsed} extent.`:edgeReading(kind,edges,focused)
  const dimensions=varyingSize?undefined:`${name} ${formatStudioNumber(inner.width)} × ${formatStudioNumber(inner.height)} px`
  const elementSize=varyingSize?"":`Visible element ${formatStudioNumber(size.width)} × ${formatStudioNumber(size.height)} px. `
  // Mark the distance from the source edge to its actual inset or outset.
  const horizontal=focused==="left" || focused==="right"
  const axis=horizontal?x:y
  const atStart=focused==="left" || focused==="top"
  const from=atStart?axis.elementStart:axis.elementEnd,to=atStart?axis.areaStart:axis.areaEnd
  const band=focused && from!==to && (horizontal?
    bounds(Math.min(from,to),y.elementStart,Math.max(from,to),y.elementEnd):
    bounds(x.elementStart,Math.min(from,to),x.elementEnd,Math.max(from,to)))
  return <>
    <EdgeLegend kind={kind}/>
    <div className="edge-schematic" role="img" aria-label={`${label}. Schematic. ${elementSize}${dimensions?dimensions+". ":""}${detail} ${insetSummary(edges)}.`}>
      {band && <span className="edge-band" data-edge={focused} style={band}/>}
      <span className="edge-area" data-focus-edge={focused??undefined} style={bounds(x.areaStart,y.areaStart,x.areaEnd,y.areaEnd)}/>
      <span className="edge-element" style={bounds(x.elementStart,y.elementStart,x.elementEnd,y.elementEnd)}/>
    </div>
    <div className="edge-caption">{dimensions && <span className="edge-dimensions">{dimensions}</span>}
      <p className="edge-reading" data-optional={kind==="padding" && !focused && !collapsed && !varyingSize && Object.values(edges).some(value=>value>0)}>{detail}</p></div>
  </>
}

function HitRegionPreview({size,settings,focused}:{size?:LayoutSize;settings:RowHitSettings;focused:InsetEdge|null}) {
  if(!size)return <span role="status">Size unavailable</span>
  const region=mainMenuHitRegion({x:size.width/2,y:0},size,settings,0)
  if(!region || region.mode!==HitArea.Insets)return <span role="status">Hit region unavailable</span>
  return <EdgeSchematic kind="hit" size={size} edges={settings.insets} focused={focused}
    inner={{left:region.left,top:region.top,width:region.right-region.left,height:region.bottom-region.top}}/>
}

function EdgeProperty({label,summary,search,open,setOpen,preview,disabled,children,showSides=true}:{
  label:"Padding"|"Margin"|"Hit Insets";summary:string;search:string;open:boolean;setOpen:(open:boolean)=>void;
  preview:ReactNode;disabled:boolean;children:ReactNode;showSides?:boolean
}){
  const panel=useRef<HTMLDivElement>(null)
  const kind=label==="Padding"?"padding":label==="Margin"?"margin":"hit"
  const fields=kind==="padding"?paddingFields:kind==="margin"?marginFields:hitInsetFields
  function focusSide(edge:InsetEdge){
    const input=panel.current?.querySelector<HTMLInputElement>(`[data-property-id="${fields[edge]}"] input`)
    input?.focus()
    input?.select()
  }
  return <CompoundProperty label={label} valueFields={Object.values(fields)} summary={summary}
    search={search} open={open} setOpen={setOpen}
    preview={<div className="edge-inline-diagram">{preview}</div>}>
    <div ref={panel} className="property-edge-panel">
      {showSides && <div role="group" aria-label={`Choose a ${kind} edge`} className="property-edge-shortcuts">
        {insetOrder.map(edge=><Button key={edge} type="button" variant="outline" size="xs" disabled={disabled}
          aria-label={`Edit ${insetNames[edge]} Edge`} onClick={()=>focusSide(edge)}>{insetNames[edge]}</Button>)}
      </div>}
      <div className="property-grid property-grid-edges">{children}</div>
    </div>
  </CompoundProperty>
}

function PaddingPreview({size,edges,focused}:{size?:LayoutSize;edges:BoxEdges;focused:InsetEdge|null}) {
  if(!size)return <span role="status">Size unavailable</span>
  const inner=rowContentBox({x:size.width/2,y:0},size,edges)
  return <EdgeSchematic kind="padding" size={size} inner={inner} edges={edges} focused={focused}/>
}

function MarginPreview({size,edges,focused}:{size?:LayoutSize;edges:BoxEdges;focused:InsetEdge|null}){
  if(!size)return <span role="status">Size unavailable</span>
  const inner={left:-edges.left,top:-edges.top,width:Math.max(0,size.width+edges.left+edges.right),
    height:Math.max(0,size.height+edges.top+edges.bottom)}
  return <EdgeSchematic kind="margin" size={size} edges={edges} focused={focused} inner={inner}/>
}

export type LayoutInspectorOwner={
  specs:Record<string,NumberSpec>;values:Record<string,number>;preview?:Record<string,number>;size?:LayoutSize;position?:{x:number;y:number}
  child:boolean;inFlow:boolean;canFill:{width:boolean;height:boolean};hasFillChild:{width:boolean;height:boolean}
}
const flowLabels=["Free","Column","Row","Grid"]
function matchesContainerLayout(query:string){
  return ["Layout","Auto Layout","Flow","Free","Column","Row","Grid","Resizing","Width","Height","Width Policy","Height Policy","Fixed","Hug Contents","Fill Container",
    "Child Alignment","Spacing","Between","Around","Evenly","Gap","layout.gap","Wrap","layout.wrap","Wrap Gap","layout.wrapGap",
    "Columns","Grid Tracks","Content","Equal","Row Gap","Column Gap","Padding","Clip content","Overflow","Ignore Auto Layout","layout.absolute",
    "Padding Horizontal","Padding Vertical",...alignLabels,...insetOrder.flatMap(edge=>["Padding "+insetNames[edge],"Margin "+insetNames[edge]])]
    .some(label=>label.toLowerCase().includes(query.trim().toLowerCase()))
}
const alignLabels=["Top Left","Top Center","Top Right","Middle Left","Center","Middle Right","Bottom Left","Bottom Center","Bottom Right"]
type SpacingOwner=Pick<LayoutInspectorOwner,"values"|"specs"|"preview"|"size">

function SpacingEdges({label,owners,search,drafts,disabled,remember,preview,pair,number,validate}:{
  label:"Padding"|"Margin";owners:SpacingOwner[];search:string;drafts:Record<string,string>;disabled:boolean
  remember:(field:string,text?:string)=>void;preview:(field:string,value:number|null)=>void
  pair:(fields:Record<string,number>)=>void;number:(field:string,label:string,caption:string)=>ReactNode
  validate?:(field:string,value:number)=>string|null
}){
  const [open,setOpen]=useState(false),[axes,setAxes]=useState(false),[focused,setFocused]=useState<InsetEdge|null>(null)
  const match=(...labels:string[])=>matchesPropertySearch(search,...labels)
  const common=(read:(owner:SpacingOwner)=>number|undefined)=>{
    const first=read(owners[0])
    return first!==undefined && owners.every(owner=>read(owner)===first)?first:null
  }
  const shown=(field:string)=>common(owner=>owner.preview?.[field]??owner.values[field])
  const prefix="layout."+label.toLowerCase()
  const edgeField=(edge:InsetEdge)=>prefix+insetNames[edge]
  const names=[label,...insetOrder.map(e=>label+" "+insetNames[e]),...(label==="Padding"?["Padding Horizontal","Padding Vertical"]:[])]
  if(!match("Layout",...names,...insetOrder.map(edgeField)))return null
  const lengths=insetOrder.map(edge=>shown(edgeField(edge)))
  const mixed=lengths.some(length=>length===null)
  const saved=Object.fromEntries(insetOrder.map((edge,index)=>[edge,lengths[index]??0])) as BoxEdges
  const summary=mixed?axisSummary(insetOrder.map((edge,index)=>({label:insetNames[edge][0],
    value:lengths[index]===null?(owners.every(owner=>owner.values[edgeField(edge)]===undefined)?"Instance Value":"Mixed"):formatStudioNumber(lengths[index]!)})),"px"):insetSummary(saved)
  const width=common(item=>item.size?.width),height=common(item=>item.size?.height)
  const pairControl=(name:"Horizontal"|"Vertical",ends:readonly InsetEdge[])=>{
    const keys=ends.map(edgeField),current=common(item=>item.values[keys[0]]===item.values[keys[1]]?item.values[keys[0]]:undefined)
    const field=prefix+name
    return <PropertyNumberField label={label+" "+name} caption={name[0]} field={field} value={current} mixed={current===null}
      spec={owners[0].specs[keys[0]]} disabled={disabled} partial={drafts[field]} presentation={designPixels}
      remember={text=>remember(field,text)} preview={next=>preview(field,next)}
      validate={next=>validate?.(field,next)??null} commit={next=>pair(Object.fromEntries(keys.map(key=>[key,next])))}/>
  }
  const sides=insetOrder.map(edge=><div key={edge} className="min-w-0" onFocus={()=>setFocused(edge)} onBlur={()=>setFocused(null)}>
    {number(edgeField(edge),label+" "+insetNames[edge],insetNames[edge])}</div>)
  const matchedSearch=search.trim() && match(...names,...insetOrder.map(edgeField))?search:""
  const diagram=owners.some(owner=>!owner.size)?<span role="status">Size unavailable</span>:
    mixed || width===null || height===null?<MixedEdgePreview kind={label==="Margin"?"margin":"padding"} focused={focused}
      edges={Object.fromEntries(insetOrder.flatMap((edge,i)=>lengths[i]===null?[]:[[edge,lengths[i]]]))}/>:
    label==="Margin"?<MarginPreview size={{width,height}} edges={saved} focused={focused}/>:
    <PaddingPreview size={{width,height}} edges={saved} focused={focused}/>
  return <EdgeProperty label={label} summary={summary} search={matchedSearch} open={open} setOpen={setOpen}
    disabled={disabled} preview={diagram} showSides={label==="Margin" || !axes}>
    {label==="Padding" && <div className="container-padding-view">
      <div role="group" aria-label="Padding view">
        {["Sides","Axes"].map((mode,index)=><Button key={mode} type="button" size="xs" variant={axes===(index===1)?"default":"ghost"}
          aria-pressed={axes===(index===1)} onClick={()=>setAxes(index===1)}>{mode}</Button>)}
      </div>
    </div>}
    {label==="Padding" && axes && <div className="container-padding-view property-axes">
      {pairControl("Horizontal",["left","right"])}{pairControl("Vertical",["top","bottom"])}
    </div>}
    {(label==="Margin" || !axes) && sides}
  </EdgeProperty>
}

function ContainerProperties({owners,definition=false,disabled,search,drafts,remember,preview,commit,pair,reset,origin,validate}:{
  owners:LayoutInspectorOwner[];definition?:boolean;disabled:boolean;search:string;drafts:Record<string,string>
  remember:(field:string,value?:string)=>void;preview:(field:string,value:number|null)=>void
  commit:(field:string,value:number)=>void;pair:(fields:Record<string,number>)=>void
  reset:(field:string,label:string)=>ReactNode;origin?:(field:string)=>string|undefined
  validate?:(field:string,value:number)=>string|null
}){
  const clipId=useId()
  if(!owners.length)return null
  const match=(...labels:string[])=>matchesPropertySearch(search,...labels)
  const container=owners.every(item=>item.specs["layout.flow"]),child=owners.every(item=>item.child)
  const common=(get:(owner:LayoutInspectorOwner)=>number|undefined)=>{
    const first=get(owners[0]);return first!==undefined && owners.every(item=>get(item)===first)?first:null
  }
  const value=(field:string)=>common(item=>item.values[field])
  const grid=value("layout.flow")===3
  const stack=owners.every(item=>item.values["layout.flow"]===1 || item.values["layout.flow"]===2)
  const spacing=value("layout.spacing"),wrap=value("layout.wrap")
  function strip(field:string,label:string,choices:string[],dots=false){
    const current=value(field),restore=reset(field,label)
    return <Field className="property-strip min-w-0" data-property-id={field} {...propertyPresentation(restore,origin?.(field))}>
      <div className="flex items-center gap-1"><span className="property-strip-label">{label}</span>{restore}</div>
      <ToggleGroup aria-label={label} value={current===null?[]:[String(current)]} disabled={disabled}
        className={dots?"container-alignment":"flex flex-wrap gap-0.5"} onValueChange={next=>{if(next.length)commit(field,Number(next[0]))}}>
        {choices.map((text,index)=><Toggle key={text} value={String(index)} aria-label={text} title={text}
          render={<Button type="button" size={dots?"icon-xs":"xs"} variant="outline"/>}>{dots?"•":text}</Toggle>)}
      </ToggleGroup>{current===null && <span className="text-xs">Mixed</span>}
    </Field>
  }
  function number(field:string,label:string,caption?:string){
    const current=value(field)
    return <PropertyNumberField key={field} field={field} label={label} caption={caption} value={current} mixed={current===null}
      spec={owners[0].specs[field]} presentation={field==="layout.gridColumns"?{scale:1,description:"Columns"}:designPixels}
      origin={origin?.(field)} disabled={disabled} partial={drafts[field]} remember={text=>remember(field,text)}
      validate={next=>validate?.(field,next)??null} preview={next=>preview(field,next)} commit={next=>commit(field,next)}
      resetControl={reset(field,field==="layout.width"||field==="layout.height"?"Size "+label:label)}/>
  }
  function choose(field:string,label:string,labels:string[],reason?:(value:number)=>string|undefined){
    return <PropertyChoice field={field} label={label} value={value(field)} mixed={value(field)===null}
      options={labels.map((label,value)=>{const problem=reason?.(value);return {value,label,disabled:!!problem,reason:problem}})}
      disabled={disabled} commit={next=>commit(field,next)} reset={reset(field,label)} origin={origin?.(field)}/>
  }
  function policy(axis:"width"|"height"){
    const field="layout."+axis+"Policy",label=axis==="width"?"Width":"Height"
    const dimension=common(item=>item.size?.[axis])
    const check=(mode:number)=>mode===2 && owners.some(item=>!item.canFill[axis])?"Fill Container needs a definite size on this axis.":
      mode===0 && owners.some(item=>item.hasFillChild[axis])?"A participating child fills this axis. Choose a definite parent size.":undefined
    return <div key={axis} className="container-field-stack">
      {!definition && (value(field)===1?number("layout."+axis,label,label[0]):<CalculatedNumber label={label} marker={label[0]} value={dimension} missing={owners.length>1?"Mixed":"Unavailable"}/>)}
      {choose(field,label+" Policy",["Hug Contents","Fixed","Fill Container"],check)}
    </div>
  }
  function edges(label:"Padding"|"Margin"){
    return <SpacingEdges label={label} owners={owners} search={search} drafts={drafts} disabled={disabled}
      remember={remember} preview={preview} pair={pair} number={number}/>
  }
  const clipField="layout.overflow", clipLabel="Clip content"
  const showClip=container && match("Layout",clipLabel,"Overflow")
  const clipReset=showClip && reset(clipField,clipLabel)
  return <>
    {container && <>
      {match("Layout","Auto layout","Flow",...flowLabels) && strip("layout.flow","Flow",flowLabels)}
      {match("Layout","Resizing","Width","Height","Width Policy","Height Policy","Hug Contents","Fixed","Fill Container") &&
        <div className="property-axes container-axis-fields">{policy("width")}{policy("height")}</div>}
      {(stack||grid) && <div className="container-alignment-gap">
        {match("Layout","Child Alignment",...alignLabels) && strip("layout.childAlignment","Child Alignment",alignLabels,true)}
        {stack && match("Layout","Gap","layout.gap","Spacing","Fixed","Between","Around","Evenly") && <div className="container-field-stack">
          {spacing===0 && number("layout.gap","Gap","Gap")}{choose("layout.spacing","Spacing",["Fixed","Between","Around","Evenly"])}</div>}
      </div>}
      {stack && match("Layout","Wrap","layout.wrap") && <NumericSwitch field="layout.wrap" label="Wrap"
        value={wrap===null?null:wrap===1} disabled={disabled} origin={origin?.("layout.wrap")}
        commit={next=>commit("layout.wrap",next)} reset={reset("layout.wrap","Wrap")}/>}
      {stack && wrap===1 && match("Layout","Wrap Gap","layout.wrapGap") && number("layout.wrapGap","Wrap Gap","Wrap Gap")}
      {grid && <>{match("Layout","Columns") && number("layout.gridColumns","Columns")}
        {match("Layout","Grid Tracks","Content","Equal") && choose("layout.gridTracks","Grid Tracks",["Content","Equal"])}
        <div className="property-axes container-axis-fields">{match("Layout","Row Gap") && number("layout.rowGap","Row Gap","Row Gap")}
          {match("Layout","Column Gap") && number("layout.columnGap","Column Gap","Column Gap")}</div></>}
      {edges("Padding")}
    </>}
    {child && match("Layout","Ignore Auto Layout","layout.absolute") && <NumericSwitch field="layout.absolute" label="Ignore Auto Layout"
      value={value("layout.absolute")===null?null:value("layout.absolute")===1} disabled={disabled}
      commit={next=>commit("layout.absolute",next)} reset={reset("layout.absolute","Ignore Auto Layout")}/>}
    {child && value("layout.absolute")===0 && edges("Margin")}
    {showClip && <Field className="property-row property-boolean" data-property-id={clipField} {...propertyPresentation(clipReset,origin?.(clipField))}>
      <PropertyLabel id={clipId} term={clipLabel}/>
      <div className="property-value-action">
        {clipReset}
        <Checkbox id={clipId} aria-label={clipLabel} disabled={disabled}
          checked={value(clipField)===1} indeterminate={value(clipField)===null}
          onCheckedChange={checked=>commit(clipField,checked?1:0)}/>
      </div>
    </Field>}
  </>
}

function nameLabel(owner:BrowserRow) {
  return owner.kind==="screen"?"Document Name":"Instance Name"
}
function InstanceName({owner,alias,disabled,edit,draft,remember}:{owner:BrowserRow;alias?:string;disabled:boolean;
  edit:(command:EditCommand)=>Promise<boolean>;draft?:string;remember:(text?:string)=>void}){
  const id=useId()
  const value=draft??owner.label
  const nameComposition=useCompositionBlur()
  const invalid=!validInstanceName(value)
  function commit(text:string){
    if(disabled || draft===undefined || !validInstanceName(text))return
    remember(undefined)
    if(text!==owner.label)void edit({command:"rename",element:owner.id,value:text}).then(saved=>{if(!saved)remember(text)})
  }
  return <Field className="property-row" data-invalid={invalid} data-property-id="core.name" data-modified={alias!==undefined}>
    <FieldLabel htmlFor={id}>{nameLabel(owner)}</FieldLabel>
    <div className="flex items-center gap-1">
      <Input id={id} disabled={disabled} value={value} aria-invalid={invalid}
        aria-describedby={invalid?id+"-error":undefined} onChange={e=>remember(e.target.value)}
        onCompositionStart={nameComposition.onCompositionStart} onCompositionEnd={nameComposition.onCompositionEnd}
        onBlur={event=>nameComposition.blur(event,commit)}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing || nameComposition.active.current===e.currentTarget)return
          if(e.key==="Escape"){e.preventDefault();e.stopPropagation();remember(undefined)}
          if(e.key==="Enter"){e.preventDefault();commit(e.currentTarget.value)}
        }}/>
      {alias!==undefined && <Button size="icon-xs" variant="ghost"
        aria-label={owner.instance?"Reset Name to Creation Defaults":"Restore Original Name"} disabled={disabled}
        onMouseDown={e=>e.preventDefault()} onClick={()=>{remember(undefined);edit({command:"rename",element:owner.id,value:null})}}><RotateCcw/></Button>}
    </div>{invalid && <FieldError className="sr-only" id={id+"-error"}>{nameValidationMessage}</FieldError>}
  </Field>
}

function SkinResourcePicker({identity,field,value,disabled,preview,commit,reset}:{identity:string;field:SkinResource;value:string;disabled:boolean;
  preview:(value?:string)=>void;commit:(value:string)=>void;reset:ReactNode}){
  const [models,setModels]=useState<SkinModelOption[]>([])
  const [issue,setIssue]=useState("")
  useEffect(()=>{
    let active=true
    if(field!=="sp.skin.model")return
    setModels([]);setIssue("")
    void window.studio.skinModels(identity).then(items=>{if(active)setModels(items)}).catch(error=>{if(active)setIssue(String(error))})
    return ()=>{active=false}
  },[identity,field])
  const label=skinLayout.resources[field].label
  if(field==="sp.skin.model")return <PropertyChoice field={field} label={label} value={value}
    options={models.map(item=>({value:item.id,label:item.name,disabled:!!item.error,reason:item.error}))}
    help={issue||undefined} disabled={disabled} commit={commit} reset={reset}/>
  const sprites=Object.values(skinLayout.resources).filter(option=>option.original.startsWith("FRONTEN2/"))
  return <ImageResourcePicker<string> identity={identity} field={field} label={label} value={value} disabled={disabled}
    items={[...sprites.map(spec=>({value:spec.original,label:spec.original})),...Object.entries(frontendImages).map(([id,image])=>({
      value:id,label:image.label,raster:id as ImageId,error:image.issue}))]} preview={preview} commit={commit} reset={reset}/>
}
function SkinAngle({source}:{source:SkinPreview["angle"]}){
  const ref=useRef<HTMLSpanElement>(null)
  useEffect(()=>{
    const refresh=()=>{if(ref.current)ref.current.textContent=formatStudioNumber(source.current)+"°"}
    refresh()
    const timer=window.setInterval(refresh,100)
    return ()=>window.clearInterval(timer)
  },[source])
  return <dd><span ref={ref}/></dd>
}

export function ElementProperties({gameMap,keyboard,skin,previewSkinResource,localFields,paint,arrangement,installation,owner,openChild,focusAfterOpen,hierarchy,hierarchyRows,hierarchyEditor,revision,previewOrder,values,geometry,originalGeometry,sizing,minimumSize,hit,hitPreview,hitSize,validateHitBounds,captionFields,game,hudSample,fileSlot,sourcePrompt,outroAlpha,stageImage,shared,interaction,condition,validateRowLayout,
  assignedSetting,mouseSample,displayEditor,audioEditor,valueLayoutEditor,settingLabelEditors,effectiveHelperCaption,effectiveHelperKey,padding,paddingPreview,paddingSize,contentSize,contentAtFontSize,contentAtFields,validateButtonContent,imageUvPreview,originalFields,appearance,edit,readOnly:modeReadOnly,drafts,setDraft,previewField,
  imageValues,imageOriginals,imagePreview,artworkAt,previewImage,alias,locked,inheritedLock,fonts,fontFace,originalFace,resetFaceFor,fontAvailability,stateFaces,stateFaceOriginals,previewState,glyphCoverage,frame,backdropAlpha,headingExtent,highlightReadout,cursorReadout,cursorConditionValue}: {localFields:readonly string[];paint?:SelectionPaint;openChild:(id:string)=>void;focusAfterOpen:{current:string|null};arrangement?:LayoutInspectorOwner;hierarchyRows:Map<string,BrowserRow>;hierarchyEditor?:HierarchyEditor;hierarchy?:import("../../core/menu-document").MenuHierarchy;revision:number;previewOrder:(index:number|null)=>void;installation:string;owner:BrowserRow;alias?:string;
  locked:boolean;inheritedLock:boolean;
  shared?:{controls:ReactNode;linked:boolean;inherited:SharedValues;local:string[];kind:SharedDesign["kind"]};
  interaction?:InteractionInspector;
  gameMap?:GameMapPreview;
  skin?:SkinPreview;
  keyboard?:{mode:ControlLayout;sample:KeyboardSample;wording:(key:string)=>string};
  previewSkinResource:(field:SkinResource,value?:string)=>void;
  condition?:ConditionInspector;
  validateRowLayout?:(field:string,value:number)=>string|null;
  geometry?:MenuGeometry;originalGeometry?:MenuGeometry;sizing?:InspectorSizing;originalFields?:Record<string,number>;
  minimumSize:number;
  hit?:RowHitSettings;hitPreview?:RowHitSettings;hitSize?:LayoutSize;validateHitBounds?:(hit:RowHitSettings)=>string|null;
  padding?:BoxEdges;paddingPreview?:BoxEdges;paddingSize?:LayoutSize;contentSize?:LayoutSize;
  contentAtFontSize?:(size:number,sample:AppearanceSample)=>LayoutSize|undefined;
  contentAtFields?:(fields:Record<string,number>)=>LayoutSize|undefined;
  validateButtonContent?:(fields:Record<string,number>)=>string|null;
  imageUvPreview?:FrameNumbers;
  imageValues?:ImageResourceValues;imageOriginals?:ImageResourceValues;imagePreview?:ImageSelection;
  artworkAt?:(sample:AppearanceSample)=>ImageId|null;
  previewImage:(field:ImageResourceField,value?:ResourceValue)=>void;
  captionFields?:CaptionInspector;
  settingLabelEditors?:SettingCaptionEditor[];
  valueLayoutEditor?:SettingValueLayoutEditor;
  outroAlpha?:number;stageImage?:{value:StageImageRef;preview:(value?:StageImageRef)=>void};hudSample?:HudCaptionSample;sourcePrompt?:{key:string;text:string;table?:string;usedEnglishFallback?:boolean};
  assignedSetting?:{id:string;type:string;entry:import("../../core/menu-document").MenuEntry;sample:import("../../core/setting-assignments").SettingSample;
    text?:string;optionText?:(value:string)=>string;reassigned:boolean;adjust:(input:"select"|1|-1)=>void};
  fileSlot?:ReturnType<typeof slotSample> & {index:number};mouseSample?:MouseSample;displayEditor?:DisplaySampleEditor;audioEditor?:AudioSampleEditor;effectiveHelperKey?:string;effectiveHelperCaption?:string;
  fonts?:{faces:StudioFontFace[];error?:string};fontFace?:FontFaceId;originalFace?:FontFaceId;
  resetFaceFor:(sample:AppearanceSample,target:FontResetTarget)=>FontFaceId; fontAvailability:(face?:FontFaceId)=>string|undefined;stateFaces?:Record<string,FontFaceId>;stateFaceOriginals?:Record<string,FontFaceId>;
  previewState:AppearanceSample;glyphCoverage?:readonly string[];
  game:GameLanguageInspector;
  appearance?:{originals:AppearanceValues;values:AppearanceValues;hasStates:boolean;visualState?:VisualStateSource};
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
  const lockedBackdropPart=id===mainBackdrop && !locked && !!hierarchy && !hierarchy.available.includes(id)
  const protectedBackdropReset=lockedBackdropPart && [imageOverflow,...Object.values(paddingFields),"layout.x","layout.y","layout.sizing","layout.width","layout.height",...Object.keys(imageSizeLimits),layoutConstraintX,layoutConstraintY,imageRotation,imageFlipX,imageFlipY].some(field=>Object.hasOwn(values,field))
  const baseline=owner.instance?"Creation Defaults":"Original"
  const identity=sourceProperties(owner,hierarchyEditor)
  const captionKey=sourcePrompt?.key??owner.hudCaption?.key??(id===mainHeading || standardMenuTextRole(id)==="heading"?owner.screen?.titleKey:owner.entry?.captionKey)
  const caption=sourcePrompt?.text??hudSample?.text??(id===mainHeading || standardMenuTextRole(id)==="heading"?owner.screen?.titleCaption:owner.entry?.caption)
  const authoredImage=owner.instance?.preset==="image"
  const containerElement=isContainerPreset(owner.instance?.preset)
  const container=!!arrangement?.specs["layout.flow"]
  const resourceOwner=imageOwner(id,imageOriginals)
  const selectedImage=resolveImage(id===mainCursorShadow?mainCursorSprite:id,imageValues,imageOriginals)
  const sourceSize=useSourceSize(installation,imagePreview?.image??selectedImage?.image)
  const descriptor=identity.find(field=>field.id==="core.descriptor")?.value
  const [query,setQuery]=useState("")
  const [expanded,setExpanded]=useState<Category[]>(["Carousel Layout","Station Appearance","Station Provider","Position","Constraints","Layout","Typography","Appearance","Animation","Effects","Pointer","Sprite","Source"])
  const [appearanceState,setAppearanceState]=useState<AppearanceSample>("normal")
  const [collapsedMatches,setCollapsedMatches]=useState<Category[]>([])
  const [focusedInset,setFocusedInset]=useState<InsetEdge|null>(null)
  const [hitInsetsOpen,setHitInsetsOpen]=useState(false)
  const [focusedPadding,setFocusedPadding]=useState<InsetEdge|null>(null)
  const [paddingOpen,setPaddingOpen]=useState(false)
  const [openCorners,setOpenCorners]=useState<string[]>([])
  const [fontOpen,setFontOpen]=useState(false)
  const [stateFontOpen,setStateFontOpen]=useState(false)
  const search=useRef<HTMLInputElement>(null)
  useLayoutEffect(()=>{
    if(focusAfterOpen.current===id){
      focusAfterOpen.current=null
      search.current?.focus()
    }
  },[id,focusAfterOpen])
  const normalized=query.trim().toLowerCase()
  const paintRows=useCaptionPaintRows(normalized)
  const headingInstance=owner.instance?.source===mainHeading
  const headingOwner=id===mainHeading || headingInstance
  const original=headingInstance?elementNumbers(mainHeading):elementNumbers(id,owner.instance?.preset)
  const button=!!appearance?.hasStates
  const artworkEligible=button
  const buttonNumber=(field:ButtonNumberField,sample:AppearanceSample="normal",fallback=buttonNumbers[field].original)=>
    resolveSampleField(fallback,field,values,sample,originalFields)
  const treatment=buttonNumber("button.treatment")
  const buttonTransition=buttonNumber("state.transition")
  const buttonSurface=button && treatment!==ButtonTreatment.Transparent
  const buttonFill=(sample:AppearanceSample)=>buttonNumber("surface.fill",sample,treatment===ButtonTreatment.Filled?1:0)
  const buttonBorder=buttonNumber("surface.border","normal",treatment===ButtonTreatment.Flat?1:0)===1
  const buttonResource=(field:"button.art"|"surface.backImage",sample:AppearanceSample)=>
    resolveSampleField<ResourceValue>(null,field,imageValues,sample,imageOriginals)
  const showArtworkSize=(state:AppearanceSample)=>!!artworkAt?.(state) && matches(state==="normal"?"Appearance":"Appearance States","Button Image","Source Size","source.rasterSize",state+" Source Size")
  const hasButtonImage=appearanceSamples.some(({id})=>!!buttonResource("button.art",id))
  const scale=original?.["text.scaleX"]
  const scaleValue=values["text.scaleX"]??originalFields?.["text.scaleX"]??scale?.original
  const verticalScale=original?.["text.scaleY"]
  const matches=(...labels:string[])=>matchesPropertySearch(normalized,...labels)
  const highlight=highlightOwners.has(id)
  const highlightShadow=highlightShadows.has(id)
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
  const savedCornerLimit=requiredRadius(true,radius,frameValues??{})
  const rounded=frameValues?.[surfaceCorner]===1
  const shortSide=id===mainBackground?Math.min(sizing?.width??640,sizing?.height??448):cursorSprite?Math.min(cursorReadout?.size.width??0,cursorReadout?.size.height??0):
    Math.min(sizing?.width??0,sizing?.height??0)
  const radiusError="Corner Radius must fit within half the shorter side."
  const visibleCorners=frame?frameCorners.filter(({id,label})=>matches("Geometry",label,`${label} X`,`${label} Y`,"polygon."+id+"X","polygon."+id+"Y")):[]
  const visibleUvCorners=rectangleSurface && selectedImage || polygon && frameFill===2 || artworkEligible && hasButtonImage?
    frameCorners.filter(({id,label})=>matches("Texture Mapping",label,`${label} U`,`${label} V`,"uv."+id+"U","uv."+id+"V")):[]
  const visibleCornerColours=frame && frameFill!==0?
    frameCorners.filter(corner=>matches("Corner Colours",corner.label+" Colour",frameCornerColour(corner))):[]
  const frameSource=frame?[
    {field:"core.parent",label:"Owner",value:owner.parent!},
    {field:"polygon.order",label:"Corner Order",value:framePerimeter.map(index=>frameCorners[index].label).join(" → ")},
    {field:"source.framePhase",label:"Phase",value:backdropPhaseLabel(backdropAlpha)},
    {field:"source.bounds",label:"Evaluated Bounds",value:
      `W ${formatStudioNumber(frameBounds![0])} · H ${formatStudioNumber(frameBounds![1])} px`},
  ].filter(({label,value})=>matches("Source",label,value)):[]
  const sourceBounds=highlightReadout?.bounds
  const highlightSource=highlight?[
    {field:"sp.highlight.binding",label:"Focused Entry",value:highlightReadout?.label??"Unavailable"},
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
    .filter(([field,spec])=>matches("Animation",field,spec.label,highlightJitterGroup.fields.includes(field)?highlightJitterGroup.label:""))
  const showBackdropPhase=id===mainBackdrop && matches("Animation","Transition Phase","Evaluated Phase")
  const showHighlightPhase=highlight && matches("Animation","Evaluated Phase")
  const fontSizeSpec=original?.[textSize]
  const fontSize=values[textSize]??originalFields?.[textSize]??fontSizeSpec?.original
  const fontMatch=matches("Typography","Font","Edit Font","Font Family","Font Weight","Font Style","Font Size",
    textFace,"text.weight","text.style",textSize)
  const showFontSize=fontSizeSpec && fontSize!==undefined && fontMatch
  const roleLabel=owner.hudCaption?"Source Font Role":"Vice City Style Preset"
  const showFontFamily=fontSizeSpec && fontMatch
  const showFontRole=fontSizeSpec && matches("Typography",roleLabel)
  const fontRole=sourceFontRole(owner)
  const defaultRole=fontRole??"Heading"
  const roleFace=fonts?.faces.find(face=>originalFace?face.id===originalFace:matchesRoleFace(defaultRole,face))
  const defaultFace=roleFace?`${roleFace.family} ${roleFace.style}`:originalFace?"Unavailable font":
    `${defaultFontLabels[defaultRole]} unavailable`
  const showFontScale=scale && scaleValue!==undefined && matches("Typography","Horizontal Font Scale")
  const visibleHeadingOffsets=headingOwner?headingPassOffsets.filter(({label})=>matches("Effects",label)):[]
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
  const stationSelectedTint=radioStations.has(id) && matches("Appearance","Selected Image Tint",stationTints[1])
  const stationSelectedImage=radioStations.has(id) && matches("Image Resource","Selected Image",selectedStationArt)
  const visibleBackdropColours=backdropColourFields.filter(field=>
    appearance?.originals[field] && matches("Appearance",backdropColours[field].label))
  const opacity=original?.[surfaceOpacity]
  const opacityValue=values[surfaceOpacity]??originalFields?.[surfaceOpacity]??opacity?.original
  const showOpacity=!button && opacityValue!==undefined && matches(paintCategory,"Opacity")
  const fitValue=original?.[imageFit] && (values[imageFit]??originalFields?.[imageFit])
  const repeatable=containerElement?!!frameImage && frontendImages[frameImage].repeatable:selectedImage && imageRepeatable(selectedImage)
  const backingRestricted=rectangleSurface && frameFill===2 && frameImage && !frontendImages[frameImage].repeatable
  const artImages=artworkEligible?buttonStateImages(imageValues??{},imageOriginals):[]
  const artImage=(buttonResource("button.art",appearanceState) as ImageId|null)??artImages[0]
  const artRefs=artworkEligible?buttonReferences(imageValues??{},imageOriginals):[]
  const artworkSampling=buttonSampler(artRefs)
  const tileProblem=artworkSampling?.tileError??(backingRestricted?"Tile requires a repeatable Background Image.":null)
  const fittingOptions=artworkSampling || repeatable || containerElement?repeatableImageFitOptions.map(option=>option.value===ImageFit.Tile && tileProblem?
    {...option,disabled:true,reason:tileProblem}:option):imageFitOptions
  const sourcePaint=!!selectedImage || frameFill===2
  const sampledPaint=artworkEligible?!!artworkSampling:sourcePaint
  const showImageFit=sampledPaint && fitValue!==undefined && matches("Image Layout","Image Fit",...fittingOptions.map(option=>option.label))
  const showImageAlignment=sampledPaint && fitValue!==undefined && fitValue!==ImageFit.Stretch &&
    imageAlignmentFields.every(({field})=>original?.[field]) && alignmentMatches(matches)
  const artworkFields={...originalFields,...values}
  const crop=artImage?buttonCrop(artImage,artworkFields):imageCrop(id,selectedImage?.image,values,originalFields,imageOriginals)
  const cropGroups=crop?imageCropGroups.filter(({label,axes})=>matches("Image Layout",label,...axes.map(axis=>cropFieldLabels[axis]))):[]
  const filterValue=original?.[textureFilter] && (values[textureFilter]??originalFields?.[textureFilter])
  const showTextureFilter=sampledPaint && !polygon && filterValue!==undefined && matches(paintCategory,"Texture Filter","Nearest","Linear")
  const address=originalFields?.[textureAddress]
  const addressValue=address===undefined?undefined:values[textureAddress]??address
  const spriteOutOfClamp=artworkEligible?buttonCoordinatesOutsideClamp(originalFields??{},values):rectangleSurface && editedOutsideClamp(values,originalFields??{})
  const addressingOptions=(repeatable || artworkSampling?repeatableAddressOptions:addressOptions).filter(option=>
    !authoredImage && !artworkEligible || option.value!==TextureAddress.SourceBorder).map(option=>{
    if(option.value===TextureAddress.Wrap && artworkSampling?.wrapError)return {...option,disabled:true,reason:artworkSampling.wrapError}
    if(option.value===TextureAddress.Wrap && backingRestricted)
      return {...option,disabled:true,reason:"Wrap requires a repeatable Background Image."}
    if(option.value===TextureAddress.Clamp && spriteOutOfClamp)
      return {...option,disabled:true,reason:clampUvError}
    return option
  })
  const tileBias=fitValue===ImageFit.Tile && !authoredImage && !artworkEligible?spriteUvBias:0
  const spriteUvs=rectangleSurface || artworkSampling?spriteUvValues(originalFields??{},values,tileBias):undefined
  const previewSpriteUvs=imageUvPreview && spriteUvs?
    spriteUvValues(originalFields??{},imageUvPreview,tileBias):spriteUvs
  const showAddress=sampledPaint && !polygon && addressValue!==undefined && matches(paintCategory,"Texture Addressing",...addressingOptions.map(option=>option.label))
  const showRotation=!!original?.[imageRotation] && matches("Position","Rotation",imageRotation)
  const constraints=visibleConstraints(matches,field=>!!original?.[field] && !arrangement?.inFlow)
  const showFlipX=!!original?.[imageFlipX] && matches("Position","Flip Horizontally","Flip X",imageFlipX)
  const showFlipY=!!original?.[imageFlipY] && matches("Position","Flip Vertically","Flip Y",imageFlipY)
  const captionOwner=supportsCaptionTypography(id,owner.instance?.preset)
  const showOverflow=!!original?.[imageOverflow] && (!captionOwner && !settingSliders.has(id) || sizing?.mode===SizingMode.Fixed) && matches("Layout","Overflow","Clip Content","Visible")
  const sizeLimits=(cursorOwner || sizing?.mode===SizingMode.Fixed) && original?.["layout.minWidth"]
    ?sizeLimitGroups.filter(group=>matches("Layout","Size Limits",group.label,...group.fields.map(item=>item.label))):[]
  const ownedSize=cursorSprite || cursorShadow?cursorReadout?.size:undefined
  const showOwnedSize=ownedSize && matches("Layout","Size","Width","Height","layout.width","layout.height")
  const showAspectLock=!!original?.[aspectLock] && matches(cursorOwner?"Sprite":"Layout","Lock Aspect Ratio")
  const showBlend=(!!resourceOwner || !!frame || button || containerElement && (!!frameFill || !!frameValues?.["surface.border"])) && matches(paintCategory,...blendLabels)
  const showCorner=rectangleSurface && matches(paintCategory,"Corner Shape","Square","Rounded")
  const showRadius=rectangleSurface && rounded && (matches(paintCategory,"Corner Radius") || !!matchingCorners(normalized).length)
  const captionValues=captionFields && {...captionFields.original,...captionFields.values}
  const captionMode=captionValues?.["text.mode"]??"gxt"
  const authoredText=captionOwner && !!captionFields
  const showVerticalScale=verticalScale && matches("Typography","Vertical Font Scale")
  const visibleScales=captionScaleFields.filter(({field})=>field==="text.scaleX"?showFontScale:showVerticalScale)
  const getTypography=(field:TypographyField)=>typographyValue(field,values,originalFields)
  const exactCaptionFace=fontFace?fonts?.faces.find(face=>face.id===fontFace):roleFace
  const captionBackgroundEnabled=authoredText && getTypography(textBackground)===1
  const captionBackground=authoredText && matches("Effects","Text Background")
  const captionBackgroundOnly=captionBackgroundEnabled && matches("Effects","Background Behind Text Only")
  const captionEffectNumbers=authoredText?effectNumbers.filter(({label})=>matches("Effects",label)):[]
  const captionEffectColours=authoredText?effectColours.filter(({requires,label})=>getTypography(requires)>0 && matches("Effects",label)):[]
  const alignment=getTypography(textAlign)
  const wrapping=getTypography(wrapRule)
  const wrapBound=wrapBounds[alignment]
  const boundsDraft=wrapping!==TextWrap.NoWrap && drafts[wrapBound.field]!==undefined
  const layoutChoices=authoredText?captionLayoutChoices.filter(item=>matches("Typography",item.label,...("options" in item?item.options.map(option=>option.label):[]))):[]
  const showWrapBound=authoredText && wrapping!==TextWrap.NoWrap && matches("Typography",wrapBound.label)
  const slantReferenceDraft=slantReferences.some(item=>drafts[item.field]!==undefined)
  const typographyNumbers=authoredText?[
    ...spacingFields,...(getTypography(slant)!==0?slantReferences:[]),
  ].filter(({label})=>matches("Typography",label)):[]
  const scaleY=values["text.scaleY"]??originalFields?.["text.scaleY"]??verticalScale?.original??1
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
  const childSection=containerElement?"Children":owner.part || id===outroScreen?"Parts":null
  const children=childSection?owner.children.flatMap(child=>{
    const row=hierarchyRows.get(child)
    if(!row || row.parent!==id || !containerElement && id!==outroScreen && !row.part?.parent)return []
    return matches(childSection,row.label,row.part?.name??row.label,rowDescriptor(row),row.id)?[row]:[]
  }):[]
  const showStageImage=stageImage && id===outroArt && matches("Image Resource","Outro Image",outroImageField)
  const barOwner=barLayout.owners.includes(id)
  const mapControlsForOwner=mapControls(id,matches)
  const mapSource=gameMap?mapReadings(id,gameMap).filter(([field,label])=>matches("Source",label,field)):[]
  const centreReadings=mapSource.filter(([field])=>field==="sp.map.centerX" || field==="sp.map.centerY")
  const keyFields=id===keyboardTable?(Object.keys(keyboardLayout.fields) as KeyboardField[]).filter(key=>
    matches("Layout",key,keyboardLayout.fields[key].label,sourceGeometryGroup(keyboardGeometryGroups,key)?.label??"")):[]
  const keyColours=id===keyboardTable?(Object.keys(keyboardLayout.colours) as KeyboardColour[]).filter(key=>matches("Appearance",key,keyboardLayout.colours[key].label)):[]
  const cell=keyboard && keyboardCell(id,keyboard.mode)
  const keyReads=cell && keyboard?[
    ["setting.keyBinding","Controller Action",cell.action==="unused"?"Unused (−1)":cell.action==="combo"?"Look Left + Right (−2)":cell.action],
    ["sp.bindings.cellDevice","Binding Input",keyboardDeviceValues(cell.action,keyboard.sample).map(item=>item.slot+" · "+bindingText(item,keyboard.wording)).join(", ") ||
      keyboard.wording(cell.action==="combo"?"FEC_CMP":cell.action==="unused"?"FEC_NUS":"FEC_UNB")],
    ["sp.bindings.capture","Capture Sample",["combo","unused"].includes(cell.action)?"Unavailable":captureSamples[keyboard.sample.capture]],
  ].filter(([key,label])=>matches("Source",label,key)):[]
  const skinFields=id===skinLayout.list?skinLayout.fields:id===skinLayout.preview?skinLayout.camera:undefined
  const skinSection=id===skinLayout.preview?"Preview":"Layout"
  const skinNumbers=Object.entries(skinFields??{}).filter(([key,spec])=>
    matches(skinSection,spec.label,key,sourceGeometryGroup(skinGeometryGroups,key)?.label??""))
  const skinColours=(Object.keys(skinLayout.colours) as SkinColour[]).filter(key=>{
    const spec=skinLayout.colours[key]
    return id===skinScreen+"/"+spec.owner && matches("Appearance",spec.label,key)
  })
  const skinReads=skin?(id===skinLayout.list?[
    ["sp.skin.listData","Available Skins",skin.assets.map(item=>item.id).join(", ")||"Unavailable"],
    ["sp.skin.previewId","Preview Skin",skin.focus],["sp.skin.appliedId","Applied Skin",skin.applied],
  ]:id===skinLayout.preview?[["sp.skin.preview.angle","Evaluated Rotation",""]]:[]).filter(([key,label])=>matches("Source",key,label)):[]
  const skinResources=(Object.keys(skinLayout.resources) as SkinResource[]).filter(key=>{
    const spec=skinLayout.resources[key]
    return id===skinScreen+"/"+spec.owner && matches("Resources",spec.label,key)
  })
  const mouseEntry=mouseSample && (owner.entry??hierarchyRows.get(owner.parent??"")?.entry)
  const setting=mouseSetting(mouseEntry)
  const displayEntry=displayEditor && (owner.entry??hierarchyRows.get(owner.parent??"")?.entry)
  const displayBinding=displaySetting(displayEntry)
  const audioEntry=audioEditor && (owner.entry??hierarchyRows.get(owner.parent??"")?.entry)
  const audioBinding=audioSetting(audioEntry)
  const showAudioSample=!assignedSetting?.reassigned && audioBinding && (audioBinding.id || audioBinding.key==="FET_DEF") &&
    (audioBinding.id!=="setting.radioStation" || id===radioOwner) &&
    matches(id===radioOwner?"Station Provider":"Source",id===radioOwner?"Preview Station":"Sample Value","Normalized Value","sp.bars.progress",audioBinding.id??"Restore Audio Sample")
  const radioNumbers=id===radioOwner?(Object.keys(radioLayout.fields) as RadioField[]).filter(field=>matches("Carousel Layout",field,radioLayout.fields[field].label)):[]
  const radioColours=id===radioOwner?(Object.keys(radioLayout.colours) as RadioColour[]).filter(field=>matches("Station Appearance",field,radioLayout.colours[field].label)):[]
  const stationIndex=id===radioOwner && audioEditor?audioEditor.sample.values["setting.radioStation"]:undefined
  const stationLabel=stationIndex===undefined?undefined:settingCaptionLabels(radioOwner)[stationIndex]
  const stationLinks=stationIndex!==undefined && stationLabel && audioEditor && audioEntry?[
    {label:"Station Artwork",owner:radioOwner+"/"+radioLayout.textures[stationIndex]},
    {label:"Station Label",owner:stationLabel.owner},
  ].filter(link=>hierarchyRows.has(link.owner) && matches("Station Appearance",link.label,audioEditor.text(stationLabel.key,audioEntry))):[]
  const radioReads=id===radioOwner && audioEditor?[["sp.radio.audio","Audible Station","No playback in Design"],
    ["sp.radio.motion","Carousel Offset",formatStudioNumber(audioEditor.offset)+" px"],
    ["source.stationRange","Station Range",audioEditor.sample.mp3?"0–9":"0–8"]].filter(item=>matches("Station Provider",...item)):[]
  const radioVertices=Object.entries(radioPolygons[id]??{}).filter(([key,spec])=>matches("Geometry",key,spec.label))
  const showAssigned=assignedSetting && matches("Source","Bound Setting",assignedSetting.id,"behavior.setting")
  const graphicsRead=assignedSetting?.sample.graphics
  const optionText=(value:string)=>assignedSetting?.optionText?.(value)??value
  const showAssignedSample=assignedSetting && (assignedSetting.reassigned || !!graphicsRead || assignedSetting.id==="setting.controlMethod") &&
    matches("Source","Sample Value","Normalized Value","sp.bars.progress","Registered Choices","Applied Value","Active Frame Sync",assignedSetting.id)
  const showDisplaySample=!assignedSetting?.reassigned && displayBinding && (displayBinding.id || displayBinding.key==="FET_DEF") &&
    matches("Source","Sample Value","Normalized Value","sp.bars.progress",displayBinding.id??"Restore Display Sample")
  const sampledProgress=displayEntry && displayEditor && displayProgress(displayEntry,displayEditor.sample)
  const boundMouseValue=mouseEntry && mouseSample?mouseValue(mouseEntry,mouseSample):undefined
  const toggle=toggleRow(id)===id
  const toggleMode=values[togglePresentation]??originalFields?.[togglePresentation]??0
  const toggleVisible=(field:string,label:string)=>matches("Layout",field,label,...(field===togglePresentation?toggleSpec.labels:[]))
  const showToggle=toggle && (toggleVisible(togglePresentation,toggleSpec.label) ||
    (toggleMode===3 || drafts[togglePresentation]==="3") && toggleImageFields.some(field=>toggleVisible(field,toggleImages[field])))
  const showSampleValue=!assignedSetting?.reassigned && mouseSample && setting?.id && matches("Source","Sample Value",setting.id,"sp.bars.progress")
  const segments=barField(values,"meter.presentation")===0
  const segmentFields=barOwner?(Object.keys(barLayout.fields) as MeterField[]).filter(key=>{
    const spec=barLayout.fields[key]
    return key!==meterShadowOffset && (segments || !segmentOnly(key)) && matches("Geometry",key,spec.label,
      ...("labels" in spec?spec.labels:[]),...(segments && isMeterHeight(key)?[meterHeightLabel]:[]))
  }):[]
  const segmentColours=barOwner?(Object.keys(barLayout.colours) as BarColour[]).filter(key=>key!==meterShadowColour &&
    matches("Appearance",key,barLayout.colours[key].label)):[]
  const showMeterShadowOffset=barOwner && matches("Appearance",meterShadowLabel,meterShadowOffset,barLayout.fields[meterShadowOffset].label)
  const showMeterShadowColour=barOwner && matches("Appearance",meterShadowLabel,meterShadowColour,barLayout.colours[meterShadowColour].label)
  const segmentImages=barOwner?(Object.keys(barLayout.images) as MeterImage[]).filter(key=>matches("Image Resource",key,barLayout.images[key])):[]
  const filePanel=id.endsWith("/slot-panel") && slotLayout.screens.includes(owner.screen?.id??"")
  const statusFill=(owner.part?.source==="CMenuManager::SmallMessageScreen" || id===statisticsLayout.owner+"/background" || filePanel) && appearance?.originals["surface.color"]
  const showStatusFill=statusFill && matches("Fill","Fill Colour","surface.color")
  const stagePaint=outroPaintProperty(id)
  const showStagePaint=stagePaint && matches("Appearance",stagePaint.label,stagePaint.field)
  const stageFields=outroAlpha===undefined?[]:outroProperties(id,outroAlpha).filter(field=>matches("Lifecycle",field.label,field.value))
  const groups:Category[]=[]
  if(mapControlsForOwner.numbers.length)groups.push("Layout")
  if(mapControlsForOwner.colours.length)groups.push("Appearance")
  if(mapSource.length)groups.push("Source")
  if(keyFields.length)groups.push("Layout")
  if(keyColours.length)groups.push("Appearance")
  const bindingStates=cell?keyboardCellStates.filter(({field,label})=>matches("Appearance States",label,field)):[]
  if(bindingStates.length)groups.push("Appearance States")
  if(keyReads.length)groups.push("Source")
  if(skinResources.length)groups.push("Resources")
  if(skinNumbers.length)groups.push(skinSection)
  if(skinColours.length)groups.push("Appearance")
  if(skinReads.length)groups.push("Source")
  const helpOwner=!!helperSourceKey(id)
  const helperInsets=helpOwner?Object.entries(helperFields).filter(([field,spec])=>matches("Layout",field,spec.label)):[]
  const showEffectiveHelp=(helpOwner || helperMessageParents.has(id)) && matches("Source","Effective Prompt","sp.helper.key",effectiveHelperKey??"No prompt")
  if(segmentFields.length)groups.push("Geometry")
  const stationGeometry=radioStations.has(id) && matches("Geometry","Station Artwork","Slot Offset","Station Size",...Object.values(radioLayout.stationLayout).map(spec=>spec.label))
  if(radioVertices.length || stationGeometry)groups.push("Geometry")
  if(radioNumbers.length)groups.push("Carousel Layout")
  if(radioColours.length || stationLinks.length)groups.push("Station Appearance")
  if(stationSelectedTint && !showTint)groups.push("Appearance")
  if(stationSelectedImage)groups.push("Image Resource")
  if(radioReads.length || id===radioOwner && showAudioSample)groups.push("Station Provider")
  if(id!==radioOwner && showAudioSample)groups.push("Source")
  if(segmentColours.length || showMeterShadowOffset || showMeterShadowColour)groups.push("Appearance")
  if(segmentImages.length)groups.push("Image Resource")
  if(showAssigned || showAssignedSample || showSampleValue || showDisplaySample)groups.push("Source")
  const briefFields=id===briefsLayout.owner?Object.entries(briefsLayout.fields).filter(([field,spec])=>
    matches("Layout",field,spec.label)):[]
  const showBriefProvider=id===briefsLayout.owner && matches("Source","Previous Messages","sp.briefs.entries")
  const statsFields=id===statisticsLayout.owner?Object.entries(statisticsLayout.fields).filter(([field,spec])=>
    matches("Layout",field,spec.label,...(isFadeBound(field)?[fadeBoundsLabel]:[]))):[]
  const showStatsProvider=id===statisticsLayout.owner && matches("Source","Stat Rows","Criminal Rating","sp.stats.content","sp.stats.rating")
  const slotCorners=filePanel?([1,2,3,4] as const).filter(index=>matches("Geometry","Corner "+index,`sp.slot.panel.p${index}.x`,`sp.slot.panel.p${index}.y`)):[]
  if(slotCorners.length)groups.push("Geometry")
  const slotReadouts=fileSlot?[
    ["sp.slot.dataIndex","Resolved Slot",`${fileSlot.index} · Slot ${fileSlot.index+1}`],
    ["sp.slot.status","Slot Status",fileSlot.status],["sp.slot.name","Slot Name",fileSlot.name||"Empty"],
    ["sp.slot.date","Date and Time",fileSlot.date||"Unavailable"],["sp.slot.style","Row Artwork State",fileSlot.status],
  ].filter(([key,label])=>matches("Source",key,label)):[]
  const visibleValueFields=(Object.keys(valueLayoutFields) as ValueLayoutField[]).filter(field=>valueLayoutEditor && (field==="value.align" || valueLayoutEditor.gap) && matches("Layout",field,valueLayoutFields[field].label))
  if(briefFields.length || statsFields.length || helperInsets.length || showToggle || visibleValueFields.length)groups.push("Layout")
  if(showBriefProvider || showStatsProvider || slotReadouts.length || showEffectiveHelp)groups.push("Source")
  if(stageFields.length)groups.push("Lifecycle")
  if(showStatusFill)groups.push("Fill")
  if(showStagePaint)groups.push("Appearance")
  if(showStageImage)groups.push("Image Resource")
  if(highlightSource.length) groups.push("Source")
  const cursorPointer=cursorOwner && matches("Pointer","Input Owner","Pointer Shown","Runtime Visible","Visibility Condition")
  const cursorGroupMatches=(group:typeof cursorGeometryPresentation[keyof typeof cursorGeometryPresentation])=>
    matches(group.section,group.label,...Object.entries(group.fields).flatMap(([id,axis])=>[id,axis.label]))
  const cursorSize=cursorOwner && cursorGroupMatches(cursorGeometryPresentation.size)
  const cursorHotspot=cursorOwner && cursorGroupMatches(cursorGeometryPresentation.hotspot)
  const imageCategory=cursorSprite?"Sprite":"Image Resource"
  const imageLabel=cursorSprite?"Cursor Image":"Image"
  const showCursorTint=(cursorSprite || cursorShadow) && matches(paintCategory,cursorSprite?"Cursor Tint":"Shadow Tint")
  const cursorPaintField=cursorSprite?cursorTint:cursorShadowTint
  const cursorPaint=showCursorTint && appearance?.originals[cursorPaintField]
  const showCursorOffset=cursorShadow && cursorGroupMatches(cursorGeometryPresentation.shadowOffset)
  const cursorSource=cursorOwner && matches("Source","Pointer Position")
  if(cursorPointer) groups.push("Pointer")
  const showLocation=geometry && matches("Position","Placement","Location","X","Y","layout.placement","layout.x","layout.y",
    ...geometry.choices.map(mode=>placementLabels[mode]))
  if(showLocation || showRotation || showFlipX || showFlipY) groups.push("Position")
  if(constraints.length) groups.push("Constraints")
  const insetSearch=!!normalized && matches("Hit Insets",...insetOrder.map(edge=>"Hit Inset "+insetNames[edge]))
  const paddingSearch=!!normalized && matches("Padding",...insetOrder.map(edge=>"Padding "+insetNames[edge]))
  const matchHit=hit && (matches("Layout","Hit Area","Source","Element Bounds","Insets") || hit.mode===HitArea.Insets && insetSearch)
  if(arrangement && matchesContainerLayout(query) || showOverflow || sizeLimits.length || showOwnedSize || !cursorOwner && showAspectLock || original && sizing &&
    (matches("Layout","Sizing","Size","Dimensions","W","H","Width","Height","Content","Fixed","layout.sizing","layout.width","layout.height") ||
      matchHit || padding && paddingSearch)) groups.push("Layout")
  const showPromptKey=sourcePrompt && matches("Content","Game Text Key",sourcePrompt.key,sourcePrompt.table??"")
  const showHudKey=owner.hudCaption && matches("Content","Design Sample Key",captionKey??"")
  const visibleSettingLabels=toggle && drafts[togglePresentation]==="3"?[]:
    settingLabelEditors?.filter(item=>matches("Content",item.label,item.field,item.resolved.text))??[]
  if(visibleSettingLabels.length || (captionFields ? showMode||showContent||showFallback||showCaption : captionKey && (showCaption||showHudKey||showPromptKey))) groups.push("Content")
  if(showFontFamily || showFontSize || showFontScale || showVerticalScale || showHudScale
    || layoutChoices.length || showWrapBound || typographyNumbers.length || showFontRole) groups.push("Typography")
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
  if(paintCategory==="Appearance" && (button && (showArtworkSize("normal") || artworkEligible && artworkAt?.("normal") && matches("Mask",maskField) || buttonSurface && !!matchingCorners(normalized).length || matches("Appearance","Button Style","Button Image","Text and Image Layout",
    "Text and Image Spacing","Image Tint","Fill Style","Background Image","Background Colour","Border Visible","Border Width",
    "Border Style","Border Colour","Corner Shape","Corner Radius","Opacity",...buttonAppearance.options["button.treatment"])) ||
    showOpacity || showTextureFilter || showAddress || showTextColour || showTint || showBlend || showCorner || showRadius ||
    visibleBackdropColours.length || showHighlightFade || showShadow))
    groups.push("Appearance")
  if(originalTextColour && appearance?.hasStates && (appearanceSamples.some(state=>state.id!=="normal" && showArtworkSize(state.id)) || matches("Appearance States","State","Text Colour","Font Family","Font Size",
    "Transition","Duration","Easing","Pressed Scale","Button Image","Image Tint","Opacity","Fill Style","Background Colour","Border Colour",
    ...buttonAppearance.options["state.transition"],
    ...appearanceSamples.flatMap(sample=>[sample.label,`${sample.label} Font Family`,`${sample.label} Font Size`,...(artworkEligible && sample.id!=="normal"?[sample.label+" Button Image",stateField(sample.id,"button.art"),...(artworkAt?.(sample.id)?["Mask",sample.label+" Mask",stateField(sample.id,maskField)]:[])]:[]),
      ...fontAxes.map(axis=>sample.label+" "+axis.label),sample.label+" Border Colour",sample.id==="normal"?"surface.borderColor":stateField(sample.id,"surface.borderColor")])))) groups.push("Appearance States")
  if(appearance?.visualState && matches("Appearance States","State","Opacity",...appearanceSamples.map(item=>item.label),
    ...visualStateColours(appearance.visualState.kind).flatMap(base=>[base,visualPaintLabels[base]])))groups.push("Appearance States")
  if(styledSurface && matches("Fill","Fill Style","Fill Colour","Selection Fill","Transparent","Solid","Image","Background Image"))groups.push("Fill")
  if((styledSurface || buttonSurface) && matches("Stroke","Border Visible","Border Style","Stroke Position","Border Width","Border Colour",
    "surface.border","surface.borderColor","surface.borderStyle","surface.borderWidth","surface.strokePosition","Stroke Details","Dashed","Dotted"))groups.push("Stroke")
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
  const showParent=editableOrder && matches("Identity","Parent","core.parent",owner.screen?.name??"")
  const visibleIdentity=identity.filter(field=>(!frame && !editableOrder || field.id!=="core.parent") &&
    matches("Identity",field.label,field.value,field.displayName??""))
  const showEditorLock=(hasMenuEditorFlags(id) || owner.screen?.id===skinScreen || owner.screen?.id===keyboardScreen || settingCaptionParents.has(id) || helperMessageParents.has(id) || helperMessages(id).length>0) && owner.kind!=="screen" && matches("Visibility","Editor Locked","Editor Locking")
  const showEditorVisibility=hasMenuEditorFlags(id) && matches("Visibility","Editor Visibility")
  const showRuntimeVisibility=!cursorOwner && !!original?.[runtimeVisibility] && matches("Visibility","Runtime Visible")
  const showRuntimeEnabled=!!interaction?.row && matches("Visibility","Runtime Enabled")
  const showCondition=!cursorOwner && !!condition && matches("Visibility","Condition","Source","Menu Settled")
  if(childSection && children.length)groups.push(childSection)
  const colourSample=button?appearanceState:"normal"
  const grouped=paint?.groups(colourSample,query)??[]
  if(grouped.length)groups.push("Selection Colours")
  if(showEditorLock || showEditorVisibility || showRuntimeVisibility || showRuntimeEnabled || showCondition)groups.push("Visibility")
  const showFocus=!!interaction?.row && matches("Navigation","Focusable",focusable)
  const showFocusOrder=!!interaction?.row && matches("Navigation","Focus Order",focusOrder)
  const focusSearchTerms=interaction?.choices.map(choice=>choice.label)??[]
  const focusFields=interaction?.row?Object.values(focusDirections).filter(field=>
    matches("Navigation",focusDirectionLabel,focusLabels[field],field,...focusSearchTerms)):[]
  const showDefaultFocus=!!interaction && !interaction.row && matches("Navigation",focusLabels[focusInitial],focusInitial,...focusSearchTerms)
  if(showFocus || showFocusOrder || focusFields.length || showDefaultFocus)groups.push("Navigation")
  const showName=!!owner.screen && matches("Identity","Name","core.name",nameLabel(owner),title)
  if(visibleIdentity.length || showName || showOrder || showParent) groups.push("Identity")
  if(visibleRecords.length && !owner.instance) groups.push("Original Settings")
  if(matches("Game","Language",...game.inventory.languages.map(language=>language.name))) groups.push("Game")
  const sections=[...new Set(id===radioOwner && groups.includes("Selection Colours")?["Selection Colours" as const,...groups]:groups)]
    .filter(category=>owner.kind!=="screen" || category!=="Layout")
  function filter(value:string){setQuery(value);setCollapsedMatches([])}
  const set=(field:string)=>(value:number)=>{if(!readOnly)edit({command:"set",element:id,field,value})}
  const draftProps=(field:string)=>({partial:readOnly?undefined:drafts[field],remember:(text:string|undefined)=>setDraft(field,text),
    preview:(next:number|null)=>previewField(field,next),disabled:readOnly})
  function resetField(field:string,label:string,available=Object.hasOwn(values,field),clearDraft?:()=>void,restore?:(target:FontResetTarget)=>EditCommand|undefined){
    const resetDisabled=readOnly || (field===textAlign || field===wrapRule) && boundsDraft ||
      polygon && (field===frameTexture && (frameFill===2 || frameWrap) || field===textureAddress && frameOutOfClamp)
    const hasSharedScope=shared?.linked && (!isCaptionWordingField(field) || !!captionFields?.shared) && (isVisualStateField(shared.kind,field) || (isSourceStyleKind(shared.kind)?isSourceStyleField(shared.kind,field) || shared.kind==="radio-station" && field===resourceOwner?.field:shared.kind==="polygon"?isSharedPolygonField(field):shared.kind==="image"?(isSharedImageField(field) || field===resourceOwner?.field ||
      field===cursorTint && cursorSprite || field===cursorShadowTint && cursorShadow):
      shared.kind==="container"?isSharedContainerSurfaceField(field)||isSharedContainerField(field):
      isCaptionWordingField(field) || id===mapLegendHeading && isMapHeadingField(field) || id===radioOwner && isRadioRootField(field) || toggle && (field===togglePresentation || isToggleImage(field)) || helpOwner && isHelperInset(field) || ["layout.placement","layout.x","layout.y","layout.sizing","layout.width","layout.height"].includes(field) || isTransformField(field) || isLayoutConstraint(field) || isPaddingField(field) || field===imageOverflow || isImageSizeLimit(field) || field===textSize || isSharedCaptionLayoutField(field) || isCaptionEffect(field) || field===textFace || field===textColour || field===surfaceOpacity || fieldState(field,textSize) || fieldState(field,textFace) ||
      shared.kind==="button-caption" && isSharedButtonField(field) && (!isButtonArtworkField(field) || artworkEligible)))
    const local=hasSharedScope && shared.local.includes(field)
    const inherited=hasSharedScope && Object.hasOwn(shared.inherited,field)
    const possible=(target:FontResetTarget)=>!restore || !!restore(target)
    function reset(resetTarget:"baseline"|"shared"){
      clearDraft?.()
      setDraft(field,undefined)
      previewField(field,null)
      const command=restore?restore(resetTarget):{command:"reset" as const,element:id,field,resetTarget}
      if(command)void edit(command)
    }
    if(hasSharedScope && (local || inherited)){
      return <PropertyRestoreMenu modified={!!local}>
        <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label={`Reset ${label}`}
          disabled={resetDisabled || (!possible("baseline") && (!local || !possible("shared")))} onMouseDown={event=>event.preventDefault()}/>}><RotateCcw/></DropdownMenuTrigger>
        <DropdownMenuContent data-property-options="" align="end"><DropdownMenuGroup>
          <DropdownMenuItem disabled={!possible("baseline")} onClick={()=>reset("baseline")}><RotateCcw aria-hidden="true"/>Reset to {baseline}</DropdownMenuItem>
          <DropdownMenuItem disabled={!local || !possible("shared")} onClick={()=>reset("shared")}><Link2 aria-hidden="true"/>Reset to Shared</DropdownMenuItem>
        </DropdownMenuGroup></DropdownMenuContent>
      </PropertyRestoreMenu>
    }
    return !hasSharedScope && available && possible("baseline")?<PropertyReset label={`Reset ${label} to ${baseline}`}
      disabled={resetDisabled} reset={()=>reset("baseline")}/>:null
  }
  function sharedOrigin(field:string){
    if(shared?.local.includes(field))return "Instance Override"
    if(shared && Object.hasOwn(shared.inherited,field))return "Shared Design"
  }
  const imageValueOrigin=(field:string)=>shared?.linked && (isSourceStyleField(shared.kind,field) || shared.kind==="polygon" && isSharedPolygonField(field) || shared.kind==="image" && isSharedImageField(field) || shared.kind==="container" && (isSharedContainerSurfaceField(field) || isSharedContainerField(field)) || isImageSizeLimit(field) || isLayoutConstraint(field) || captionOwner && (["layout.placement","layout.x","layout.y","layout.sizing","layout.width","layout.height"].includes(field) || field===imageOverflow || isTransformField(field)) || artworkEligible && (field===textureFilter || field===textureAddress || frameUvFields.includes(field) || isButtonImageLayoutField(field)))?sharedOrigin(field):undefined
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
    if(!captionFields || isLocalizedCaptionField(field) && !captionFields.availableLanguage)return undefined
    if(field==="text.mode")return resetField(field,label,captionFields.modeBaseline!==undefined)
    return resetField(field,label,Object.hasOwn(captionFields.values,field))
  }
  function captionText(field:CaptionContentField,label:string){
    const translated=isTranslationField(field)
    return <CaptionText key={translated?field+"@"+game.saved:field} field={field} label={label} value={captionValues?.[field]??""}
      stored={!translated || Object.hasOwn(captionFields!.values,field)}
      partial={drafts[field]} disabled={readOnly || translated && !captionFields!.availableLanguage}
      validate={value=>captionFields!.validate(field,value)}
      remember={text=>setDraft(field,text)} preview={value=>previewField(field,value)} commit={setCaption(field)}
      origin={sharedOrigin(field)} reset={captionReset(field,label)}/>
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
  function meterFieldControl(field:MeterField){
    const spec=barLayout.fields[field],value=barField(values,field)
    const reset=resetField(field,spec.label,Object.hasOwn(values,field) || field==="sp.bars.width" && Object.hasOwn(values,"meter.gap"))
    if("labels" in spec)return <PropertyChoice key={field} field={field} label={spec.label} value={value}
      options={spec.labels.map((label,i)=>{
        const issue=barError(barChange(values,field,i))
        return {value:i,label,disabled:!!issue,reason:issue??undefined}
      })} disabled={readOnly} commit={set(field)} reset={reset}/>
    return <PropertyNumberField key={field} field={field} label={spec.label} value={value} spec={spec}
      step={field==="sp.bars.count"?1:0.1} presentation={field==="sp.bars.count"?undefined:designPixels}
      validate={next=>barError(barChange(values,field,next))} commit={set(field)}
      resetControl={reset} {...draftProps(field)}/>
  }
  function buttonStyleRows(sample:AppearanceSample) {
    const normal=sample==="normal"
    const category=normal?"Appearance":"Appearance States"
    const prefix=normal?"":appearanceSamples.find(state=>state.id===sample)!.label+" "
    const numberRow=(field:ButtonNumberField,label:string,value:number,presentation=designPixels,step?:number,
                     validate?:(value:number)=>string|null)=>{
      const key=normal?field:stateField(sample,field)
      return (isCornerRadius(field) || matches(category,label,field)) && <PropertyNumberField field={key} label={prefix+label} value={value}
        commitUnchanged={isCornerRadius(field) && buttonNumber(field)===-1} spec={buttonNumbers[field]} presentation={presentation} step={step} validate={validate}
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
      return effective && matches(category,label,prefix+label,key) && appearanceColour(key,prefix+label,effective,normal?baseline:"Inherited")
    }
    const artwork=buttonResource("button.art",sample)
    const background=buttonResource("surface.backImage",sample)
    const artField=normal?"button.art":stateField(sample,"button.art")
    const scopedMask=normal?maskField:stateField(sample,maskField)
    const maskOptions=artwork?buttonMaskOptions().map(item=>({...item,error:buttonLayoutError(artworkFields,
      buttonReferences({...imageValues,[scopedMask]:item.value},imageOriginals))})):[]
    const artOptions=buttonImageOptions().map(item=>({...item,error:buttonLayoutError(artworkFields,
      buttonReferences({...imageValues,[artField]:item.value},imageOriginals))}))
    const arrangement=buttonNumber("button.arrange")
    const fill=buttonFill(sample)
    const radiusLimit=Math.min(sizing?.width??0,sizing?.height??0)/2
    return <>
      {normal && choice("button.treatment","Button Style",treatment,buttonOptions("button.treatment"))}
      {(artworkEligible || normal) && matches(category,"Button Image",prefix+"Button Image",artField) &&
        imagePicker(artField,prefix+"Button Image",artwork,artOptions,!artworkEligible)}
      {artworkEligible && artwork && matches(category,"Mask",prefix+"Mask",scopedMask) &&
        imagePicker(scopedMask,prefix+"Mask",buttonArtworkReference(imageValues??{},sampleLayers(sample),imageOriginals).mask,maskOptions)}
      {showArtworkSize(sample) && <ArtworkSourceSize installation={installation} images={[artworkAt!(sample)]} sample={sample}/>}
      {normal && hasButtonImage && <>
        {choice("button.arrange","Text and Image Layout",arrangement,buttonOptions("button.arrange"))}
        {arrangement!==ButtonArrangement.Overlay && numberRow("button.gap","Text and Image Spacing",buttonNumber("button.gap"))}
      </>}
      {!!artwork && colour(imageTint,"Image Tint")}
      {appearanceMeasures(
        numberRow("surface.opacity","Opacity",buttonNumber("surface.opacity",sample),percentPresentation),
        normal && buttonSurface && buttonNumber("surface.corner")===1 && numberRow("surface.radius","Corner Radius",buttonNumber("surface.radius"),
          designPixels,0.25,value=>value>radiusLimit?radiusError:null),normalized,
        normal && buttonSurface && buttonNumber(surfaceCorner)===1 && (field=>numberRow(field,sharedImageProperties[field],
          effectiveCorner(buttonNumber(field),buttonNumber(surfaceRadius)),designPixels,0.25,value=>value>radiusLimit?radiusError:null)),[key=>buttonNumber(key)])}
      {normal && showBlend && <SourceBlend/>}
      {buttonSurface && <>
        {choice("surface.fill","Fill Style",fill,[{value:0,label:"Transparent"},{value:1,label:"Solid"},
          {value:2,label:"Image",disabled:!background,reason:!background?"Assign a Background Image first.":undefined}])}
        {fill!==0 && colour("surface.color","Background Colour")}
        {matches(category,"Background Image") && imagePicker(normal?frameTexture:stateField(sample,frameTexture),prefix+"Background Image",background,buttonImageOptions())}
        {!normal && buttonBorder && colour("surface.borderColor","Border Colour")}
        {normal && choice("surface.corner","Corner Shape",buttonNumber("surface.corner"),[{value:0,label:"Square"},{value:1,label:"Rounded"}])}

      </>}
      {!normal && authoredText && getTypography(textBackground)===1 && colour(textBackgroundColour,"Text Background Colour")}
      {!normal && authoredText && getTypography(textShadowOffset)>0 && colour(textShadowColour,"Text Shadow Colour")}
      {!normal && authoredText && getTypography(textOutlineWidth)>0 && colour(textOutlineColour,"Text Outline Colour")}
    </>
  }
  function buttonTransitionRows() {
    const timed=buttonTransition!==ButtonTransition.Immediate
    const showDuration=timed && matches("Appearance States","Duration","state.time")
    const showEasing=timed && matches("Appearance States","Easing","state.easing",...buttonAppearance.options["state.easing"])
    return <>
      {matches("Appearance States","Transition",...buttonAppearance.options["state.transition"]) &&
        <PropertyChoice field="state.transition" label="Transition" value={buttonTransition} options={buttonOptions("state.transition")}
          disabled={readOnly} origin={sharedOrigin("state.transition")} commit={set("state.transition")} reset={resetField("state.transition","Transition")}/>}
      {(showDuration || showEasing) && <div className="property-grid">
        {showDuration && <PropertyNumberField field="state.time" label="Duration"
          value={buttonNumber("state.time")} spec={buttonNumbers["state.time"]} presentation={{scale:1,suffix:"ms",description:"Milliseconds"}}
          step={1} commit={set("state.time")} resetControl={resetField("state.time","Duration")}
          origin={sharedOrigin("state.time")} {...draftProps("state.time")}/>}
        {showEasing &&
          <PropertyChoice field="state.easing" label="Easing" value={buttonNumber("state.easing")} options={buttonOptions("state.easing")}
            disabled={readOnly} origin={sharedOrigin("state.easing")} commit={set("state.easing")} reset={resetField("state.easing","Easing")}/>}
      </div>}
      {buttonTransition===ButtonTransition.Scale && matches("Appearance States","Pressed Scale") &&
        <dl className="property-row" data-property-id="state.pressScale">
          <dt>Pressed Scale</dt><dd>{formatStudioNumber(buttonAppearance.pressedScale*100)}%</dd>
        </dl>}
    </>
  }
  function setExactCaptionFace(value:FontFaceId){
    return value===roleFace?.id ? edit({command:"reset",element:id,field:textFace}) :
      edit({command:"set",element:id,field:textFace,value})
  }
  function textureCorner(corner:(typeof frameCorners)[number]){
    const evaluated=previewSpriteUvs??{...frameValues,...frame?.preview}
    return <TextureCoordinatePair key={corner.id} corner={corner} search={normalized}
      summary={field=>formatStudioNumber(evaluated[field]!)} render={(field,axis)=>{
        const label=sharedImageProperties[field]
        return <PropertyNumberField key={field} field={field} label={label} rowLabel={axis}
          value={(spriteUvs??frameValues)![field]!} step={0.01} presentation={uvPresentation}
          spec={(artworkEligible?addressValue===TextureAddress.Wrap:frameWrap)?original![field]:{min:0,max:1}} origin={imageValueOrigin(field)??(Object.hasOwn(values,field)?"Instance Override":baseline)}
          commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>
      }}/>
  }
  function highlightCorner(corner:(typeof frameCorners)[number]){
    const axes=frameAxes
    const fields=axes.map(axis=>highlightCornerField(corner.id,axis))
    const summary=axes.map((axis,index)=>`${axis} ${formatStudioNumber(frameValues![fields[index]]!)}`).join(" · ")+" px"
    const key=fields[0]
    return <CompoundProperty key={key} label={corner.label} valueFields={fields} segments={summary.split(" · ")} summary={summary} search={normalized}
      open={openCorners.includes(key)}
      setOpen={open=>setOpenCorners(previous=>open?[...previous,key]:previous.filter(id=>id!==key))}>
      <div className="property-axes">
        {fields.map((field,index)=>{
          const axis=axes[index], label=`${corner.label} ${axis} Offset`
          const spec=original![field]
          return <PropertyNumberField key={field} field={field} label={label} marker={axis}
            value={frameValues![field]!} spec={spec} step={0.01}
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
      value={cell.value} spec={original![cell.field]} origin={imageValueOrigin(cell.field)} resetControl={resetField(cell.field,group?group+" "+cell.label:cell.label)}
      validate={validate?value=>validate(cell.field,value):group==="Size" && hit?value=>validateSize(cell.field,value):undefined}
      commit={set(cell.field)} {...draftProps(cell.field)}/>
  function cursorPair(group:typeof cursorGeometryPresentation[keyof typeof cursorGeometryPresentation]){
    const cells=Object.entries(group.fields).map(([field,axis])=>({field,...axis,
      value:values[field]??originalFields?.[field]??original![field].original!}))
    return <div className="property-axes">{cells.map(({field,label,value})=><PropertyNumberField key={field} field={field}
        label={label} value={value} spec={original![field]}
        origin={sharedOrigin(field)??(Object.hasOwn(values,field)?"Instance Override":baseline)}
        presentation={{...designPixels,description:group.space}} resetControl={resetField(field,label)}
        validate={cursorOwner?next=>validateDimension(field,next):undefined} commit={set(field)} {...draftProps(field)}/>)}</div>
  }
  function validateDimension(field:string,value:number){
    return dimensionError(id,{...originalFields,...values},original!,minimumSize,field,value,hit)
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
    const error=!enabled && sizeAxes(id).some(field=>dimensions[field]<=0)
      ?"Locked proportions require positive dimensions.":null
    return visibilityToggle(aspectLock,"Lock Aspect Ratio",enabled,error)
  }
  function strokeControl(field:StrokeField){
    if(!styledSurface && !buttonSurface)return null
    const label=sharedImageProperties[field]
    if(field==="surface.border")return visibilityToggle(field,label,button?buttonBorder:borderVisible)
    if(!(button?buttonBorder:borderVisible) || !matches("Stroke",field,label,...(field==="surface.borderStyle"?surfaceChoices[field]:[])))return null
    if(field==="surface.borderColor")return appearanceColour(field,label,appearance!.originals[field]!,baseline)
    if(field==="surface.borderWidth")return <PropertyNumberField field={field} label={label}
      value={button?buttonNumber(field):values[field]??(authoredImage || containerElement?originalFields?.[field]??1:1)}
      spec={original![field]} step={0.25} presentation={designPixels} commit={set(field)}
      resetControl={resetField(field,label)} {...draftProps(field)}/>
    if(!original?.[field])return null
    return <PropertyChoice field={field} label={label} value={button?buttonNumber(field as ButtonNumberField):frameValues![field]}
      options={surfaceChoices[field].map((label,value)=>({label,value}))}
      disabled={readOnly} commit={set(field)} reset={resetField(field,label)}/>
  }
  function visibilityToggle(field:string,label:string,value:boolean,problem?:string|null){
    return <NumericSwitch field={field} label={label} value={value} disabled={readOnly}
      problem={problem} commit={set(field)} reset={resetField(field,label)} origin={sharedOrigin(field)}/>
  }
  const bindingProblem=interaction?.row && !interaction.row.bound?"Assign an Action to configure interaction.":undefined
  const focusIndex=interaction?.order.indexOf(id)??-1
  const focusProblem=bindingProblem??(focusIndex<0?"Make this element visible, enabled and focusable to configure navigation.":undefined)
  function focusTarget(field:FocusReference){
    if(!interaction)return null
    const current=interaction.values[field]??"automatic"
    const label=focusLabels[field]
    const options=focusTargetOptions(interaction.choices,[id],field,current)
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
          spec={original![field]} origin={sharedOrigin(field)} commit={set(field)} resetControl={resetField(field,name)}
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
    const wrapError=geometry && isCaptionWrapField(field) && captionWrapError(
      {...originalFields,...values,[field]:value},sourceLayoutPoint(id,geometry,hierarchy).x)
    return layoutError || wrapError || (sizing?.mode===SizingMode.Content && hit && contentAtFields?validateContent(contentAtFields({[field]:value})):null)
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
  function validateFontSize(size:number,sample:AppearanceSample="normal"){
    const intrinsic=contentAtFontSize?.(size,sample)
    return validateContent(intrinsic && padding?paddedSize(intrinsic,padding):intrinsic)
  }
  function variantReset(sample:AppearanceSample,label:string,kind:"weight"|"slope",selected?:StudioFontFace){
    const field=sample==="normal"?textFace:stateField(sample,textFace)
    const local=sample==="normal"?!!fontFace:!!stateFaces?.[field]
    return resetField(field,label,local,undefined,target=>{
      if(!selected || !fonts)return
      const goal=fonts.faces.find(face=>face.id===resetFaceFor(sample,target))
      if(goal?.family!==selected.family || goal.widthClass!==selected.widthClass)return
      const exact=exactFontVariants(fonts.faces,selected,kind).find(face=>face[kind]===goal[kind])
      if(!exact)return
      return exact.id===goal.id?{command:"reset",element:id,field,resetTarget:target}:
        exact.id!==selected.id?{command:"set",element:id,field,value:exact.id}:undefined
    })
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
    const fallbackFace=inherited?inheritedFace:roleFace
    const inheritedLabel=inheritedFace?`${inheritedFace.family} ${inheritedFace.style}`:inherited?"Unavailable font":defaultFace
    const shownFace=face?fonts?.faces.find(item=>item.id===face):fallbackFace
    return <FontProperty key={sample} name={label+" Font"} search={fontMatch || matches(faceLabel,sizeLabel,label+" Font Weight",label+" Font Style")?normalized:""}
      open={stateFontOpen} setOpen={setStateFontOpen}
      faceField={faceField} sizeField={sizeField} faceSummary={fontSummary(shownFace,"Unavailable font")}
      sizeSummary={formatStudioNumber(resolveSampleField<number>(fontSize!,textSize,values,sample,originalFields))+" px"}>
      <FontFamilyPicker identity={installation} field={faceField} fieldLabel={faceLabel} caption="Family" faces={fonts?.faces??[]}
        label={`${stateFaceOriginals?.[faceField]?"Creation Default":"Inherited"} · ${inheritedLabel}`}
        defaultFace={inherited?inheritedFace:roleFace} value={face} origin={sharedOrigin(faceField)} availability={fontAvailability(face??inherited)??fonts?.error}
        glyphCoverage={previewState===sample?glyphCoverage:undefined} disabled={readOnly||!fonts}
        reset={resetField(faceField,faceLabel,!!face)}
        commit={value=>value?edit({command:"set",element:id,field:faceField,value}):edit({command:"reset",element:id,field:faceField})}/>
      <FontVariants faces={fonts?.faces??[]} selected={face?fonts?.faces.find(item=>item.id===face):fallbackFace}
        original={fallbackFace} sample={sample} disabled={readOnly} origin={sharedOrigin(faceField)}
        commit={value=>void edit({command:"set",element:id,field:faceField,value})}
        reset={(label,_target,kind)=>variantReset(sample,label,kind,shownFace)}/>
      <PropertyNumberField field={sizeField} label={sizeLabel} rowLabel="Size" spec={fontSizeSpec} presentation={designPixels} step={0.25}
        value={resolveSampleField<number>(fontSize,textSize,values,sample,originalFields)} commit={set(sizeField)} {...draftProps(sizeField)}
        validate={size=>captionSpacingError({[sizeField]:size})??
          (hit && sizing?.mode===SizingMode.Content?validateFontSize(size,sample):null)}
        resetControl={resetField(sizeField,sizeLabel)} origin={sharedOrigin(sizeField)??(Object.hasOwn(values,sizeField)?"Instance Override":
          originalFields?.[sizeField]!==undefined?"Creation Default":"Inherited")}/>
    </FontProperty>
  }
  function validatePadding(next:BoxEdges){
    if(sizing?.mode!==SizingMode.Content)return null
    const changes=Object.fromEntries(insetOrder.map(edge=>[paddingFields[edge],next[edge]]))
    if(validateButtonContent)return validateButtonContent(changes)
    const candidate=contentAtFields?.(changes)
    return validateContent(contentAtFields?candidate:contentExtent(next))
  }
  function sizingOptions():Choice<SizingMode>[]{
    if(owner.instance?.preset==="container" && values["surface.corner"]===1 && values["surface.radius"]>0)return [{value:SizingMode.Fixed,label:"Fixed"}]
    let contentError=hit && sizing?.mode===SizingMode.Fixed?
      (validateButtonContent?validateButtonContent({"layout.sizing":SizingMode.Content}):
        validateContent(contentAtFields?contentAtFields({"layout.sizing":SizingMode.Content}):contentExtent())):null
    if(rectangleSurface && selectedImage && minimumSize>0){
      const {width,height}=id===mainBackground?{width:640,height:448}:frontendImages[selectedImage.image]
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
          if(id===mainBackground || id===mainLogo || authoredImage){
            const limits=imageSizeBounds({...originalFields,...values})
            if(fixed.width<limits.min.width || fixed.width>limits.max.width || fixed.height<limits.min.height || fixed.height>limits.max.height)
              fixedError="The Fixed dimensions must fit within the image’s size limits."
          }
          if(rectangleSurface && Math.min(fixed.width,fixed.height)<minimumSize) fixedError=radiusError
        }
      }
    }
    return [
      {value:SizingMode.Content,label:"Content",disabled:!!contentError,reason:contentError??undefined},
      {value:SizingMode.Fixed,label:"Fixed",disabled:!!fixedError,reason:fixedError??undefined},
    ]
  }
  const modifiedFields=new Set(localFields)
  return <ModifiedProperties.Provider value={modifiedFields}><section className="properties-panel" aria-label="Selected properties">
    <div className="property-header">
      <InputGroup><InputGroupInput ref={search} aria-label="Search Properties" placeholder="Search Properties"
        value={query} onChange={e=>filter(e.target.value)}/>
        <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon>
        {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" aria-label="Clear property search"
          onClick={()=>{filter("");search.current?.focus()}}><X/></InputGroupButton></InputGroupAddon>}</InputGroup>
      <PropertyOwner name={title} descriptor={descriptor}/>
    </div>
    <ScrollArea className="min-h-0 flex-1">
      <div className="property-fields">{matches("Shared Design") && shared?.controls}
        {sections.length===0 && !(matches("Shared Design") && shared?.controls) && <p role="status">No matching properties</p>}
        <Accordion multiple value={normalized?sections.filter(c=>!collapsedMatches.includes(c)):expanded}
          onValueChange={next=>{const open=next as Category[]
            if(normalized)setCollapsedMatches(sections.filter(c=>!open.includes(c)))
            else setExpanded(open)
          }}>
          {sections.map(category=><AccordionItem key={category} value={category}>
            <SectionHeading label={category} action={category==="Stroke"?strokeControl("surface.border"):category==="Constraints"?
              <PropertyReset label="Reset constraints" disabled={readOnly || lockedBackdropPart ||
                constraintAxes.every(({field})=>(values[field]??originalFields?.[field]??LayoutConstraint.Start)===LayoutConstraint.Start)}
                reset={()=>void edit({command:"reset-constraints",element:id})}/>:undefined}/>
            <AccordionContent className="property-section-fields">{category==="Position" && original && <fieldset disabled={lockedBackdropPart} className="min-w-0"><FieldGroup className="gap-2">
              {lockedBackdropPart && <FieldDescription>Unlock the backdrop parts to edit Position.</FieldDescription>}
              {showLocation && geometry && <>
              <PropertyChoice field="layout.placement" label="Placement" value={geometry.placement} origin={imageValueOrigin("layout.placement")}
                options={geometry.choices.map(value=>{
                  const reason=value!==geometry.placement?validateRowLayout?.("layout.placement",value)??undefined:undefined
                  return {value,label:placementLabels[value],disabled:!!reason,reason}
                })}
                disabled={readOnly} commit={set("layout.placement")}
                reset={resetField("layout.placement","Placement",!!originalGeometry && originalGeometry.placement!==geometry.placement)}/>
              <PropertyPair label="Location" renderInput={pairInput("Location",validateCaptionLayout)} cells={[
                {field:"layout.x",label:"X",marker:"X",value:arrangement?.position?.x??geometry.x,editable:!arrangement?.position && geometry.placement===PlacementMode.Explicit},
                {field:"layout.y",label:"Y",marker:"Y",value:arrangement?.position?.y??geometry.y,editable:!arrangement?.position && geometry.placement===PlacementMode.Explicit},
              ]}/>
              </>}
              {showRotation && <PropertyNumberField field={imageRotation} label="Rotation"
                value={values[imageRotation]??originalFields?.[imageRotation]??0} spec={original[imageRotation]}
                step={1} presentation={degrees} commit={set(imageRotation)} resetControl={resetField(imageRotation,"Rotation")}
                origin={imageValueOrigin(imageRotation)}
                {...draftProps(imageRotation)}/>}
              {showFlipX && visibilityToggle(imageFlipX,"Flip Horizontally",(values[imageFlipX]??originalFields?.[imageFlipX])===1)}
              {showFlipY && visibilityToggle(imageFlipY,"Flip Vertically",(values[imageFlipY]??originalFields?.[imageFlipY])===1)}
            </FieldGroup></fieldset>}{category==="Constraints" && <fieldset disabled={lockedBackdropPart} className="min-w-0">
              {lockedBackdropPart && <FieldDescription>Unlock the backdrop parts to edit Constraints.</FieldDescription>}
              <ConstraintControls axes={constraints} value={field=>values[field]??originalFields?.[field]??LayoutConstraint.Start}
                origin={field=>imageValueOrigin(field)??(Object.hasOwn(values,field)?"Instance Override":undefined)}
                disabled={readOnly || lockedBackdropPart} commit={(field,value)=>set(field)(value)}/>
            </fieldset>}{category==="Layout" && original && <fieldset disabled={lockedBackdropPart} className="min-w-0"><FieldGroup className="gap-2">
              {lockedBackdropPart && <FieldDescription>Unlock the backdrop parts to edit Layout.</FieldDescription>}
              {arrangement && <ContainerProperties owners={[arrangement]} disabled={readOnly} search={query} drafts={drafts}
                remember={setDraft} preview={previewField} origin={field=>sharedOrigin(field)??baseline} reset={resetField}
                commit={(field,value)=>void edit({command:"set",element:id,field,value})}
                pair={fields=>void edit({command:"set-fields",element:id,fields})}
                validate={(field,value)=>field==="layout.width"||field==="layout.height"?validateDimension(field,value):null}/>}
              {sizing && <>
              {!container && <><PropertyChoice field="layout.sizing" label="Sizing" value={sizing.mode} commit={set("layout.sizing")} disabled={readOnly} origin={imageValueOrigin("layout.sizing")}
                options={sizingOptions()}
                reset={resetField("layout.sizing","Sizing",sizing.mode!==sizing.originalMode)}/>
              <PropertyPair label="Size" renderInput={pairInput("Size",original[aspectLock]?validateDimension:undefined)} missing={sizing.measurement==="pending"?"Measuring…":"Unavailable"} cells={[
                {field:"layout.width",label:"Width",marker:"W",value:sizing.width,editable:sizing.mode===SizingMode.Fixed},
                {field:"layout.height",label:"Height",marker:"H",value:sizing.height,editable:sizing.mode===SizingMode.Fixed},
              ]}/>
              </>}{showAspectLock && (container?arrangement?.values["layout.widthPolicy"]===1 && arrangement?.values["layout.heightPolicy"]===1:sizing.mode===SizingMode.Fixed) && aspectControl()}
              {hit && <PropertyChoice field="input.hitBounds" label="Hit Area" value={hit.mode} commit={set("input.hitBounds")}
                disabled={readOnly} reset={resetField("input.hitBounds","Hit Area",
                  originalFields?.["input.hitBounds"]!==undefined && originalFields["input.hitBounds"]!==hit.mode)}
                options={[{value:HitArea.Source,label:"Source"},{value:HitArea.ElementBounds,label:"Element Bounds"},{value:HitArea.Insets,label:"Insets"}]
                  .filter(option=>option.value!==HitArea.Source || !!owner.entry || (!!owner.instance?.source && mainMenuInteractionOwner(owner.instance.source)))
                  .map(option=>{
                    const reason=validateHitBounds?.({...hit,mode:option.value})??undefined
                    return {...option,disabled:!!reason,reason}
                  })}/>}
              {hit?.mode===HitArea.Insets && <EdgeProperty label="Hit Insets" search={insetSearch?normalized:""} disabled={readOnly || lockedBackdropPart}
                open={hitInsetsOpen} setOpen={setHitInsetsOpen}
                summary={insetSummary((hitPreview??hit).insets)}
                preview={<HitRegionPreview size={hitSize} settings={hitPreview??hit} focused={focusedInset}/>}>
                {edgeInputs("Hit Inset",hitInsetFields,hit.insets,setFocusedInset,next=>validateHitBounds?.({...hit,insets:next})??null)}
              </EdgeProperty>}
              {padding && <EdgeProperty label="Padding" search={paddingSearch?normalized:""} open={paddingOpen} setOpen={setPaddingOpen}
                disabled={readOnly || lockedBackdropPart}
                summary={insetSummary(paddingPreview??padding)} preview={<PaddingPreview size={paddingSize}
                  edges={paddingPreview??padding} focused={focusedPadding}/>}>
                {edgeInputs("Padding",paddingFields,padding,setFocusedPadding,validatePadding)}
              </EdgeProperty>}
              </>}
              {showOverflow && !container && <PropertyChoice field={imageOverflow} label="Overflow"
                value={values[imageOverflow]??originalFields?.[imageOverflow]??ImageOverflow.Clip}
                options={overflowChoices}
                disabled={readOnly} commit={set(imageOverflow)} reset={resetField(imageOverflow,"Overflow")}
                origin={imageValueOrigin(imageOverflow)}/>}
              {showOwnedSize && <PropertyPair label="Size" renderInput={pairInput("Size")} cells={[
                {field:"layout.width",label:"Width",marker:"W",value:ownedSize.width,editable:false},
                {field:"layout.height",label:"Height",marker:"H",value:ownedSize.height,editable:false},
              ]}/>}
              {sizeLimits.map(({kind,fields})=><div key={kind} className="property-axes">
                {fields.map(({field,label})=><PropertyNumberField key={field} field={field}
                  label={label} caption={label} value={authoredSizeLimit(field)} spec={imageSizeLimits[field]} presentation={designPixels}
                  origin={imageValueOrigin(field)} validate={value=>validateSizeLimit(field,value)} commit={set(field)} resetControl={resetField(field,label)}
                  {...draftProps(field)}/>)}</div>)}
            </FieldGroup></fieldset>}{category==="Content" && <FieldGroup className="gap-2">
              {visibleSettingLabels.map(item=><SettingLabelProperty key={item.owner+"@"+game.saved} item={item} disabled={readOnly || item.locked} edit={edit} open={openChild}/>)}
              {captionFields && <>
                {showMode && <PropertyChoice field="text.mode" label="Text Mode" value={captionMode} disabled={readOnly || !captionFields.availableLanguage}
                  help={captionFields.availableLanguage?undefined:"Choose an available Language in Game properties to edit this caption."}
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
                    unavailable={captionFields.resolved.unavailable} origin={sharedOrigin("text.key")} disabled={readOnly}
                    validate={value=>captionFields.validate("text.key",value)} commit={setCaption("text.key")} reset={captionReset("text.key",activeContent.label)}/> :
                  captionText(activeContent.field,activeContent.label))}
                {showFallback && captionText("text.fallback",fallbackLabel)}
              </>}
              {showCaption && <dl className="property-row" data-property-id="source.resolvedCaption">
                <dt>Resolved Caption</dt>
                <dd className="whitespace-pre-wrap">{captionFields?
                  captionFields.resolved.text || (captionFields.resolved.unavailable?"Unavailable":"Empty"):
                  caption??"Unavailable"}</dd>
              </dl>}
              {showPromptKey && <dl className="property-row" data-property-id="source.promptKey">
                <dt>Game Text Key</dt><dd>{sourcePrompt.table?`${sourcePrompt.table} / ${sourcePrompt.key}`:sourcePrompt.key}</dd>
              </dl>}
              {showHudKey && <dl className="property-row" data-property-id="source.sampleKey">
                <dt>Design Sample Key</dt><dd>{captionKey}</dd>
              </dl>}
              {showCaption && (captionFields?.resolved.usedEnglishFallback || sourcePrompt?.usedEnglishFallback) && <FieldDescription>Showing English text.</FieldDescription>}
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
              {(showFontFamily || showFontSize) && <FontProperty open={fontOpen} setOpen={setFontOpen} search={normalized}
                faceSummary={fontSummary(exactCaptionFace,"Unavailable font")} sizeSummary={fontSize===undefined?undefined:formatStudioNumber(fontSize)+" px"}>
              {showFontFamily && <FontFamilyPicker identity={installation} caption="Family" label={`${defaultFace} (Default)`}
                faces={fonts?.faces??[]} defaultFace={roleFace} value={fontFace} origin={sharedOrigin(textFace)}
                availability={fontAvailability(fontFace??originalFace)??fonts?.error} glyphCoverage={previewState==="normal"?glyphCoverage:undefined}
                disabled={readOnly||!fonts} reset={resetField(textFace,"Font Family",!!fontFace)}
                commit={face=>face?edit({command:"set",element:id,field:textFace,value:face}):
                  edit({command:"reset",element:id,field:textFace})}/>}
              {showFontFamily && <FontVariants faces={fonts?.faces??[]} selected={exactCaptionFace} original={roleFace}
                disabled={readOnly} commit={setExactCaptionFace} origin={sharedOrigin(textFace)}
                reset={(label,_target,kind)=>variantReset("normal",label,kind,exactCaptionFace)}/>}
              {showFontSize && <PropertyNumberField field={textSize} label="Font Size" rowLabel="Size" value={fontSize} step={0.25}
                spec={fontSizeSpec} presentation={designPixels} commit={set(textSize)} {...draftProps(textSize)}
                validate={size=>captionSpacingError({[textSize]:size})??
                  (hit && sizing?.mode===SizingMode.Content?validateFontSize(size):null)}
                resetControl={resetField(textSize,"Font Size")} origin={sharedOrigin(textSize)}/>}
              </FontProperty>}
              {showFontRole && fontRole && <Field className="property-row" data-property-id="text.font">
                <FieldLabel title={roleLabel}>{shortPropertyLabel(roleLabel)}</FieldLabel>
                <span data-property-readout="" aria-label={roleLabel} className="text-muted-foreground">{fontRole}</span>
              </Field>}
              {showHudScale && <dl className="property-row" data-property-id="source.fontScale">
                <dt title="Source Font Scale">{shortPropertyLabel("Source Font Scale")}</dt>
                <dd>X {formatStudioNumber(hudSample.scale.x)} · Y {formatStudioNumber(hudSample.scale.y)}</dd>
              </dl>}
              {captionMetricRows(visibleScales,({field,label,step},caption)=>
                <PropertyNumberField key={field} field={field} label={label} step={step} caption={caption}
                  value={field==="text.scaleX"?scaleValue!:scaleY} origin={sharedOrigin(field)}
                  spec={original![field]} commit={set(field)} {...draftProps(field)} presentation={{scale:1,description:"Font scale"}}
                  validate={field==="text.scaleY"?value=>captionSpacingError({[field]:value})??validateCaptionLayout(field,value):
                    hit && sizing?.mode===SizingMode.Content?value=>contentAtFields?
                      validateCaptionLayout(field,value):validateContent(contentExtent(padding,value)):undefined}
                  resetControl={resetField(field,label)}/>)}
              {layoutChoices.map(item=><CaptionLayoutChoice key={item.field} item={item} value={getTypography(item.field)}
                origin={sharedOrigin(item.field)} disabled={readOnly} boundDraft={boundsDraft}
                validate={value=>validateCaptionLayout(item.field,value)} commit={set(item.field)} reset={resetField(item.field,item.label)}/>)}
              {showWrapBound && <PropertyNumberField key={wrapBound.field} field={wrapBound.field} label={wrapBound.label}
                value={getTypography(wrapBound.field)} origin={sharedOrigin(wrapBound.field)} spec={original![wrapBound.field]} step={wrapBound.step}
                presentation={designPixels} commit={set(wrapBound.field)}
                validate={value=>validateCaptionLayout(wrapBound.field,value)}
                resetControl={resetField(wrapBound.field,wrapBound.label)} {...draftProps(wrapBound.field)}/>}
              {captionMetricRows(typographyNumbers,({field,label,step},caption)=><PropertyNumberField key={field} field={field} label={label} caption={caption}
                value={getTypography(field)} origin={sharedOrigin(field)} spec={original![field]} step={step}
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
              {captionMetricRows(visibleHeadingOffsets,({field,label},caption)=><PropertyNumberField key={field} field={field} label={label} caption={caption}
                value={values[field]??originalFields?.[field]??original![field].original!} spec={original![field]} origin={sharedOrigin(field)}
                step={0.01} presentation={designPixels} commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>)}
              {showHeadingShadow && appearanceColour(headingShadowColour,"Heading Shadow Colour",originalHeadingShadow,baseline)}
              {captionBackground && visibilityToggle(textBackground,"Text Background",captionBackgroundEnabled)}
              {captionBackgroundOnly && visibilityToggle(textBackgroundOnly,"Background Behind Text Only",getTypography(textBackgroundOnly)===1)}
              {paintRows([...captionEffectNumbers.map(({field,label,step})=>{
                const value=getTypography(field)
                return {field,value,control:<PropertyNumberField key={field} field={field} label={label}
                  value={value} spec={original![field]} origin={sharedOrigin(field)} step={step} presentation={fontUnits}
                  commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>}
              }),...captionEffectColours.flatMap(({field,label})=>{
                const original=appearance?.originals[field]
                return original?[{field,value:appearance?.values[field]??original,control:appearanceColour(field,label,original,baseline)}]:[]
              })])}
            </FieldGroup>}
            {category==="Image Layout" && <FieldGroup className="gap-2">
              {showImageFit && <PropertyChoice field={imageFit} label="Image Fit" value={fitValue} disabled={readOnly}
                options={fittingOptions} origin={imageValueOrigin(imageFit)} commit={set(imageFit)} reset={resetField(imageFit,"Image Fit")}/>}
              {showImageAlignment && <ImageAlignmentPair disabled={readOnly} value={field=>values[field]??originalFields?.[field]??ImageAlignment.Center}
                origin={field=>imageValueOrigin(field)??(Object.hasOwn(values,field)?"Instance Override":baseline)}
                commit={(field,value)=>set(field)(value)} reset={resetField}/>}
              {crop && original && cropGroups.map(group=>{
                const source=frontendImages[artImage??selectedImage!.image]
                return <CropPair key={group.label} group={group} render={axis=>{
                    const field=imageCropFields[axis],name=cropFieldLabels[axis]
                    return <PropertyNumberField key={field} field={field} label={name} caption={name}
                      spec={{...original[field],max:axis==="x"?source.width-1:axis==="y"?source.height-1:source[axis]}}
                      value={crop[axis]} presentation={cropPresentation}
                      origin={imageValueOrigin(field)}
                      validate={next=>artImage?buttonLayoutError({...artworkFields,[field]:next},artRefs):imageCropError({...crop,[axis]:next},source)}
                      commit={set(field)} resetControl={resetField(field,name)} {...draftProps(field)}/>
                }}/>
              })}
            </FieldGroup>}
            {category==="Appearance" && button && buttonStyleRows("normal")}
            {category==="Appearance" && showTextColour && appearanceColour(textColour,"Text Colour",originalTextColour,baseline)}
            {category===paintCategory && appearanceMeasures(
              showOpacity && opacity && <PropertyNumberField field={surfaceOpacity}
              label="Opacity" value={opacityValue} spec={opacity} presentation={percentPresentation}
              commit={set(surfaceOpacity)} resetControl={resetField(surfaceOpacity,"Opacity")}
              origin={sharedOrigin(surfaceOpacity)} {...draftProps(surfaceOpacity)}/>,
              showRadius && <PropertyNumberField field={surfaceRadius}
              label="Corner Radius" value={radius} spec={original![surfaceRadius]} presentation={designPixels} step={0.25}
              validate={value=>value>shortSide/2?radiusError:null}
              commit={set(surfaceRadius)} resetControl={resetField(surfaceRadius,"Corner Radius")} {...draftProps(surfaceRadius)}/>,normalized,
              rectangleSurface && rounded && (field=><PropertyNumberField field={field} label={sharedImageProperties[field]}
                value={effectiveCorner(frameValues?.[field],radius)} commitUnchanged={(frameValues?.[field]??-1)===-1} spec={original![field]} presentation={designPixels} step={0.25}
                validate={value=>value>shortSide/2?radiusError:null} origin={sharedOrigin(field)} commit={set(field)}
                resetControl={resetField(field,sharedImageProperties[field])} {...draftProps(field)}/>),[key=>key===surfaceRadius?radius:frameValues?.[key]])}
            {category===paintCategory && !button && showBlend && <SourceBlend/>}
            {category===paintCategory && showCorner && <PropertyChoice field={surfaceCorner} label="Corner Shape"
              value={rounded?1:0} options={[{value:0,label:"Square"},{value:1,label:"Rounded",
                disabled:savedCornerLimit>shortSide/2,reason:savedCornerLimit>shortSide/2?radiusError:undefined}]}
              disabled={readOnly} commit={set(surfaceCorner)} reset={resetField(surfaceCorner,"Corner Shape")}/>}
            {category==="Appearance" && showTint && appearanceColour(imageTint,"Image Tint",originalTint,baseline)}
            {category==="Appearance" && stationSelectedTint && appearanceColour(stationTints[1],"Selected Image Tint",[255,255,255,255],baseline)}
            {category==="Image Resource" && stationSelectedImage && imagePicker(selectedStationArt,"Selected Image",imageValues?.[selectedStationArt]??null,selectedStationOptions())}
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
              origin={sharedOrigin(highlightFade)} reset={resetField(highlightFade,"Highlight Fade")}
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
            {category==="Appearance States" && appearance?.visualState && <VisualStateRows sources={[appearance.visualState]}
              search={normalized} disabled={readOnly} drafts={drafts} remember={setDraft} previewColour={previewField} previewNumber={previewField}
              origin={field=>sharedOrigin(field)??(localFields.includes(field)?"Instance Override":Object.hasOwn(appearance.visualState!.fields,field)?baseline:undefined)}
              reset={(field,label)=>resetField(field,label,localFields.includes(field),()=>{
                for(const channel of colourChannels)setDraft(field+".draft."+channel,undefined)
              })} commitNumber={(field,value)=>set(field)(value)} commitColour={(field,value)=>void edit({command:"set",element:id,field,value})}/>}
            {category==="Appearance States" && appearance?.hasStates && originalTextColour && <FieldGroup className="gap-2">
              <PropertyChoice field="inspection.appearanceState" label="State" value={appearanceState} disabled={false}
                commit={setAppearanceState} options={appearanceSamples.map(sample=>({value:sample.id,label:sample.label}))} reset={null}/>
              {appearanceState==="normal" ? <FieldDescription>Edit Normal styling in Appearance and Typography.</FieldDescription> : <>
                {appearanceColour(stateTextColour(appearanceState),
                  `${appearanceSamples.find(sample=>sample.id===appearanceState)!.label} Text Colour`,
                  resolveSampleField(originalTextColour,textColour,appearance.values,appearanceState,appearance.originals),
                  Object.hasOwn(appearance.originals,stateTextColour(appearanceState))?baseline:"Inherited")}
                {stateTypography(appearanceState,appearanceSamples.find(sample=>sample.id===appearanceState)!.label)}
                {buttonStyleRows(appearanceState)}
              </>}
              {buttonTransitionRows()}
            </FieldGroup>}
            {category==="Animation" && <FieldGroup className="gap-2">
              {showBackdropStyle && <PropertyChoice field={motionStyle} label="Animation Style" value={backdropStyle}
                options={backdropStyleOptions} origin={sharedOrigin(motionStyle)} disabled={readOnly} commit={set(motionStyle)}
                reset={resetField(motionStyle,"Animation Style")}/>}
              <SourceGeometryFields items={backdropNumbers} groups={[highlightJitterGroup]}
                render={(field,spec)=><PropertyNumberField key={field} field={field} label={spec.label}
                value={values[field]??originalFields?.[field]??spec.original} spec={spec}
                presentation={{scale:1,suffix:spec.unit==="ms"?"ms":undefined,description:spec.unit}}
                origin={sharedOrigin(field)} commit={set(field)} resetControl={resetField(field,spec.label)} {...draftProps(field)}/>}/>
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
                appearanceColour("surface.color","Fill Colour",frameFillColour,rectangleSurface || frameFill===2?baseline:"Frame Tint")}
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
            {category==="Stroke" && <StrokeContents search={query} control={strokeControl} style={frameValues?.["surface.borderStyle"]??buttonNumber("surface.borderStyle")}/>}
            {category==="Geometry" && highlight && <FieldGroup className="gap-2">
              {matches("Geometry","Geometry Basis","Authored Offsets","Source") && <PropertyChoice field={highlightGeometry}
                label="Geometry Basis" value={geometryBasis} options={highlightGeometryOptions} disabled={readOnly}
                commit={set(highlightGeometry)} reset={resetField(highlightGeometry,"Geometry Basis")}/>}
              {highlightCorners.map(highlightCorner)}
              {matches("Geometry","Highlight Insets",...highlightInsets.map(field=>field.replace("sp.highlight.inset","Highlight Inset "))) &&
                <CompoundProperty label="Highlight Insets" valueFields={highlightInsets} search={normalized} open={hitInsetsOpen} setOpen={setHitInsetsOpen}
                  {...pixelAxesSummary(highlightInsetAxes,field=>values[field]??0)}>
                  <div className="property-axes">
                    {highlightInsets.map(field=>{
                      const edge=field.replace("sp.highlight.inset",""),label=`Highlight Inset ${edge}`
                      return <PropertyNumberField key={field} field={field} label={label} caption={edge}
                        value={values[field]??0} spec={original![field]} commit={set(field)}
                        resetControl={resetField(field,label)} {...draftProps(field)}/>
                    })}
                  </div>
                </CompoundProperty>}
            </FieldGroup>}
            {category==="Geometry" && visibleCorners.map(corner=><FrameVertexPair key={corner.id} corner={corner} search={normalized}
              open={openCorners.includes(corner.id)} expand={open=>setOpenCorners(previous=>open?[...previous,corner.id]:previous.filter(id=>id!==corner.id))}
              summary={field=>evaluatedFrame[field]??null} render={(field,axis,label)=>
                <PropertyNumberField key={field} field={field} label={label} rowLabel={axis} value={frameValues![field]!}
                  spec={original![field]} step={0.01} presentation={designPixels} origin={sharedOrigin(field)??(Object.hasOwn(values,field)?"Instance Override":baseline)}
                  validate={value=>frameGeometryError(framePoints({...frameValues,[field]:value}))}
                  commit={set(field)} resetControl={resetField(field,label)} {...draftProps(field)}/>}/>)}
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
              {visibleUvCorners.map(textureCorner)}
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
              cursorPair(cursorGeometryPresentation.size)}
            {category==="Sprite" && cursorHotspot && cursorPair(cursorGeometryPresentation.hotspot)}
            {category==="Sprite" && cursorOwner && showAspectLock && aspectControl()}
            {category==="Effects" && showCursorOffset &&
              cursorPair(cursorGeometryPresentation.shadowOffset)}
            {category===paintCategory && cursorPaint && appearanceColour(cursorPaintField,cursorSprite?"Cursor Tint":"Shadow Tint",cursorPaint,baseline)}
            {category==="Source" && cursorSource && <dl className="property-row" data-property-id="source.pointerPosition">
              <dt>Pointer Position</dt><dd><output aria-label="Pointer Position">{cursorReadout?.pointer?
                `X ${formatStudioNumber(cursorReadout.pointer.x)} · Y ${formatStudioNumber(cursorReadout.pointer.y)} px`:"Unavailable"}</output></dd>
            </dl>}
            {category==="Source" && [...frameSource,...highlightSource,...headingSource].map(({field,label,value})=><dl key={field} className="property-row" data-property-id={field}>
              <dt>{label}</dt><dd><output aria-label={label}>{value}</output></dd>
            </dl>)}
            {category===childSection && <ul aria-label={childSection} className="grid gap-1">
              {children.map(child=><li key={child.id}><Button variant="ghost" size="sm" className="w-full justify-between gap-2"
                aria-label={child.label} aria-description={rowDescriptor(child)} onClick={()=>openChild(child.id)}>
                <span className="truncate">{child.label}</span><span className="shrink-0 text-xs text-muted-foreground">{rowDescriptor(child)}</span>
              </Button></li>)}
            </ul>}
            {category==="Selection Colours" && paint && <SelectionColourRows groups={grouped} paint={paint}
              sample={colourSample} disabled={readOnly}/>}
            {category==="Visibility" && showCondition && condition && <PropertyChoice field={runtimeCondition}
              label="Condition" value={condition.value??"source"} disabled={readOnly||!!button && !!bindingProblem} help={button?bindingProblem:undefined}
              options={conditionOptions}
              commit={value=>void edit({command:"set",element:id,field:runtimeCondition,value:value==="source"?null:value})}
              reset={resetField(runtimeCondition,"Condition",condition.local)}/>}
            {category==="Visibility" && showEditorVisibility && <NumericSwitch field={editorVisibility} label="Editor Visibility"
              value={values[editorVisibility]!==0} disabled={modeReadOnly}
              commit={value=>void edit({command:"set",element:id,field:editorVisibility,value})}
              reset={values[editorVisibility]===0 && <PropertyReset label={`Reset Editor Visibility to ${baseline}`} disabled={modeReadOnly}
                reset={()=>void edit({command:"reset",element:id,field:editorVisibility})}/>}/>}
            {category==="Visibility" && showRuntimeVisibility &&
              visibilityToggle(runtimeVisibility,"Runtime Visible",(values[runtimeVisibility]??originalFields?.[runtimeVisibility]??1)===1)}
            {category==="Visibility" && showRuntimeEnabled &&
              visibilityToggle(runtimeEnabled,"Runtime Enabled",interaction!.row!.bound && interaction!.row!.enabled,bindingProblem)}
            {category==="Visibility" && showEditorLock && <NumericSwitch field="editor.lock" label="Editor Locked"
              value={locked} disabled={modeReadOnly} problem={inheritedLock?"Locked by owner":undefined} reset={null}
              commit={value=>void edit({command:"lock",element:id,value:value===1})}/>}
            {category==="Navigation" && <>
              {showFocus && visibilityToggle(focusable,"Focusable",interaction!.row!.bound && interaction!.row!.focusable,bindingProblem)}
              {showFocusOrder && <PropertyNumberField field={focusOrder} label="Focus Order" value={focusIndex<0?null:focusIndex}
                spec={{min:0,max:Math.max(0,interaction!.order.length-1),integer:true}}
                commit={set(focusOrder)} resetControl={resetField(focusOrder,"Focus Order",interaction!.ordered)}
                help={focusProblem} {...draftProps(focusOrder)}
                validate={focusIndex<0?()=>focusProblem??null:undefined}
                disabled={readOnly || focusIndex<0 && drafts[focusOrder]===undefined}/>}
              {interaction && focusFields.length>0 && <FocusDirectionProperty fields={focusFields} values={[interaction.values]}
                search={normalized} render={focusTarget}/>}
              {showDefaultFocus && focusTarget(focusInitial)}
            </>}
            {category==="Identity" && showName && <InstanceName owner={owner} alias={alias} disabled={readOnly} edit={edit}
              draft={drafts["core.name"]} remember={text=>setDraft("core.name",text)}/>}
            {category==="Identity" && showParent && hierarchy && <HierarchyParentProperty hierarchy={hierarchy}
              ids={[id]} owners={hierarchyRows} editor={hierarchyEditor} revision={revision} edit={edit} disabled={readOnly}/>}
            {category==="Identity" && showOrder && (editableOrder && hierarchy && parent && siblings?
              <PropertyNumberField field="core.order" label="Visual Order" value={order}
                spec={{min:0,max:siblings.length-1,integer:true}} disabled={readOnly || !hierarchy.available.includes(id)}
                help={!readOnly && !hierarchy.available.includes(id)?"Unlock the owned parts to change Visual Order.":undefined}
                partial={drafts["core.order"]} remember={text=>setDraft("core.order",text)} preview={previewOrder}
                commit={index=>void edit({command:"hierarchy",parent,elements:[id],index,expectedRevision:revision})}
                resetControl={resetField("core.order","Visual Order",hierarchy.available.includes(id) && order!==Math.min(hierarchy.baseline[id],siblings.length-1))}/>:
              <dl className="property-row" data-property-id="core.order"><dt>Visual Order</dt><dd>{siblingOrder}</dd></dl>)}
            {category==="Fill" && showStatusFill && appearanceColour("surface.color","Fill Colour",statusFill,baseline)}
            {category==="Layout" && (id===mapLegendHeading && mapControlsForOwner.numbers.length>0?
              <div className="property-axes">
                {mapControlsForOwner.numbers.map(([field,spec])=><MapNumber key={field} field={field} owner={id} values={values}
                  spec={spec} commit={set(field)} reset={resetField(field,spec.label)} {...draftProps(field)}/>)}
              </div>:mapControlsForOwner.numbers.map(([field,spec])=><MapNumber key={field} field={field} owner={id}
                values={values} spec={spec} commit={set(field)} reset={resetField(field,spec.label)} {...draftProps(field)}/>))}
            {category==="Appearance" && mapControlsForOwner.colours.map(field=>appearanceColour(field,mapLayout.colours[field].label,
              mapLayout.colours[field].original as unknown as Rgba8,baseline))}
            {category==="Source" && centreReadings.length>0 && <div className="property-axes">
              {centreReadings.map(([key,label,value])=><dl key={key} className="property-row" data-property-id={key}><dt>{label}</dt><dd>{value}</dd></dl>)}
            </div>}
            {category==="Source" && mapSource.filter(reading=>!centreReadings.includes(reading)).map(([key,label,value])=>
              <dl key={key} className="property-row" data-property-id={key}><dt>{label}</dt><dd>{value}</dd></dl>)}
            {category==="Layout" && keyFields.length>0 && <KeyboardGeometryFields fields={keyFields} render={field=>{
              const spec=keyboardLayout.fields[field]
              return <PropertyNumberField key={field} field={field} label={spec.label} value={values[field]??spec.original} spec={spec} step={spec.step}
                presentation={field==="sp.bindings.flash"?{scale:1,suffix:"ms",description:"milliseconds"}:designPixels}
                validate={next=>keyboardLayoutError({...values,[field]:next})??null} commit={set(field)} resetControl={resetField(field,spec.label)} {...draftProps(field)}/>
            }}/>}
            {category==="Appearance" && keyColours.map(field=>appearanceColour(field,keyboardLayout.colours[field].label,
              keyboardLayout.colours[field].original as unknown as Rgba8,baseline))}
            {category==="Appearance States" && bindingStates.map(({field,label})=>appearanceColour(field,label,
              appearance?.values[textColour]??(field==="state.selected.text.color"?[255,255,255,255]:[0,0,0,255]),baseline))}
            {category==="Source" && keyReads.map(([key,label,value])=><dl key={key} className="property-row" data-property-id={key}><dt>{label}</dt><dd>{value}</dd></dl>)}
            {category===skinSection && <SourceGeometryFields items={skinNumbers} groups={skinGeometryGroups} render={(key,spec)=>{
              const value=values[key]??spec.original,reset=resetField(key,spec.label)
              if(key==="sp.skin.preview.clip")return <NumericSwitch key={key} field={key} label={spec.label}
                value={value===1} disabled={readOnly} commit={set(key)} reset={reset}/>
              return <PropertyNumberField key={key} field={key} label={spec.label} value={value} spec={spec}
                presentation={skinPresentation(key)} step={spec.step} validate={id===skinLayout.list?next=>skinLayoutError({...values,[key]:next})??null:undefined}
                commit={set(key)} resetControl={reset} {...draftProps(key)}/>
            }}/>}
            {category==="Appearance" && skinColours.map(field=>appearanceColour(field,skinLayout.colours[field].label,
              skinLayout.colours[field].original as unknown as Rgba8,baseline))}
            {category==="Resources" && skinResources.map(field=><SkinResourcePicker key={field} identity={installation} field={field}
              value={skin?.references[id]?.[field]??skinLayout.resources[field].original} disabled={readOnly}
              preview={next=>previewSkinResource(field,next)} commit={value=>void edit({command:"set",element:id,field,value})}
              reset={resetField(field,skinLayout.resources[field].label,localFields.includes(field))}/>)}
            {category==="Source" && skin && skinReads.map(([key,label,value])=><dl key={key} className="property-row" data-property-id={key}>
              <dt>{label}</dt>{key==="sp.skin.preview.angle"?<SkinAngle source={skin.angle}/>:<dd>{value}</dd>}</dl>)}
            {category==="Geometry" && segmentFields.length>0 && <MeterGeometryFields fields={segmentFields}
              segments={segments} render={meterFieldControl}/>}
            {category==="Appearance" && segmentColours.map(field=>appearanceColour(field,barLayout.colours[field].label,
              barLayout.colours[field].original as unknown as Rgba8,baseline))}
            {category==="Appearance" && (showMeterShadowOffset || showMeterShadowColour) && <MeterShadow search={normalized}
              offset={barField(values,meterShadowOffset)} colour={appearance?.values[meterShadowColour]??barLayout.colours[meterShadowColour].original as unknown as Rgba8}>
              {showMeterShadowOffset && meterFieldControl(meterShadowOffset)}
              {showMeterShadowColour && appearanceColour(meterShadowColour,barLayout.colours[meterShadowColour].label,
                barLayout.colours[meterShadowColour].original as unknown as Rgba8,baseline)}
            </MeterShadow>}
            {category==="Image Resource" && segmentImages.map(field=><div key={field}>
              {imagePicker(field,barLayout.images[field],imageValues?.[field]??null,buttonImageOptions())}</div>)}
            {category==="Source" && showAssigned && <dl className="property-row" data-property-id="behavior.setting">
              <dt>Bound Setting</dt><dd>{assignedSetting.id}</dd></dl>}
            {category==="Source" && showAssignedSample && <div className="grid gap-2">
              <dl className="property-row" data-property-id={assignedSetting.sample.progress===undefined?"value.current":"sp.bars.progress"}>
                <dt>{assignedSetting.sample.progress===undefined?"Sample Value":"Normalized Value"}</dt>
                <dd>{assignedSetting.sample.progress===undefined?assignedSetting.text:formatStudioNumber(assignedSetting.sample.progress*100)+"%"}</dd></dl>
              {graphicsRead && assignedSetting.type==="Choice Selector" && <dl className="property-row" data-property-id="choice.options">
                <dt>Registered Choices</dt><dd>{graphicsRead.options.map(optionText).join(" · ")}</dd></dl>}
              {graphicsRead?.deferred && <dl className="property-row" data-property-id="value.applied">
                <dt>Applied Value</dt><dd>{optionText(graphicsRead.options[graphicsRead.applied])}</dd></dl>}
              {graphicsRead?.active!==undefined && <dl className="property-row" data-property-id="setting.frameSync.active">
                <dt>Active Frame Sync</dt><dd>{optionText(graphicsRead.options[graphicsRead.active])}</dd></dl>}
              <div className="flex flex-wrap gap-1">
                {assignedSetting.type==="Toggle"?
                  <Button variant="outline" size="sm" disabled={!assignedSetting.sample.adjustable} onClick={()=>assignedSetting.adjust("select")}>Toggle Sample</Button>:
                  <>{([-1,1] as const).map(direction=><Button key={direction} variant="outline" size="sm"
                    disabled={!assignedSetting.sample.adjustable}
                    onClick={()=>assignedSetting.adjust(direction)}>{direction===1?"Next Sample Value":"Previous Sample Value"}</Button>)}
                    {(assignedSetting.id==="setting.audioProvider" || graphicsRead?.deferred) && <Button variant="outline" size="sm"
                      disabled={!assignedSetting.sample.adjustable || !!graphicsRead && graphicsRead.current===graphicsRead.applied}
                      onClick={()=>assignedSetting.adjust("select")}>Apply Sample</Button>}</>}
              </div></div>}
            {category==="Source" && displayEditor && displayEntry && showDisplaySample && <>
              <DisplaySampleControl key={displayEntry.id} entry={displayEntry} NumberControl={SettingSampleNumber} {...displayEditor}/>
              {sampledProgress!==undefined && <dl className="property-row" data-property-id="sp.bars.progress">
                <dt>Normalized Value</dt><dd>{formatStudioNumber(sampledProgress*100)}%</dd></dl>}
            </>}
            {category===(id===radioOwner?"Station Provider":"Source") && audioEditor && audioEntry && showAudioSample && <>
              <AudioSampleControl key={audioEntry.id} entry={audioEntry} NumberControl={SettingSampleNumber} {...audioEditor}/>
              {audioProgress(audioEntry,audioEditor.sample)!==undefined && <dl className="property-row" data-property-id="sp.bars.progress">
                <dt>Normalized Value</dt><dd>{formatStudioNumber(audioProgress(audioEntry,audioEditor.sample)!*100)}%</dd></dl>}
            </>}
            {category==="Geometry" && stationGeometry && <StationGeometry search={normalized} render={field=>{
              const spec=radioLayout.stationLayout[field]
              return <PropertyNumberField key={field} field={field} label={spec.label} value={values[field]??spec.original}
                spec={spec} presentation={designPixels} origin={imageValueOrigin(field)} {...draftProps(field)}
                commit={set(field)} resetControl={resetField(field,spec.label)}/>
            }}/>}
            {category==="Carousel Layout" && radioNumbers.map(field=>{
              const spec=radioLayout.fields[field]
              return <PropertyNumberField key={field} field={field} label={spec.label} value={radioField(values,field)} spec={spec} origin={sharedOrigin(field)}
                step={0.1} presentation={designPixels} commit={set(field)} resetControl={resetField(field,spec.label,Object.hasOwn(values,field))} {...draftProps(field)}/>
            })}
            {category==="Geometry" && radioVertices.map(([field,spec])=><PropertyNumberField key={field} field={field} label={spec.label}
              value={values[field]??spec.original} spec={spec} step={0.1} presentation={designPixels}
              validate={value=>radioPolygonError(id.split("/").at(-1) as RadioPolygon,{...values,[field]:value})}
              commit={set(field)} resetControl={resetField(field,spec.label,Object.hasOwn(values,field))} {...draftProps(field)}/>)}
            {category==="Station Appearance" && radioColours.map(field=>appearanceColour(field,radioLayout.colours[field].label,
              radioLayout.colours[field].original as unknown as Rgba8,baseline))}
            {category==="Station Appearance" && stationLinks.map(link=><Button key={link.owner} variant="ghost" size="sm"
              className="w-full justify-between gap-2" aria-label={link.label} onClick={()=>openChild(link.owner)}>
              {link.label}<span className="truncate text-muted-foreground">{audioEditor!.text(stationLabel!.key,audioEntry!)}</span>
            </Button>)}
            {category==="Station Provider" && radioReads.map(([key,label,value])=><dl key={key} className="property-row" data-property-id={key}><dt>{label}</dt><dd>{value}</dd></dl>)}
            {category==="Source" && showSampleValue && <dl className="property-row" data-property-id={setting.type==="Slider"?"sp.bars.progress":"value.current"}>
              <dt>{setting.type==="Slider"?"Normalized Value":"Sample Value"}</dt>
              <dd>{setting.type==="Slider"?formatStudioNumber(mouseSample.horizontal*20000)+"%":assignedSetting?.text??(boundMouseValue?"On":"Off")}</dd></dl>}
            {category==="Appearance" && showStagePaint && appearanceColour(stagePaint.field,stagePaint.label,stagePaint.original,baseline)}
            {category==="Image Resource" && showStageImage && <OutroImagePicker identity={installation}
              value={stageImage.value} disabled={readOnly} preview={stageImage.preview}
              commit={value=>void edit({command:"set",element:id,field:outroImageField,value})}
              reset={resetField(outroImageField,"Outro Image",stageImage.value!==stockOutroImage)}/>}
            {category==="Source" && showBriefProvider && <dl className="property-row" data-property-id="sp.briefs.entries">
              <dt>Previous Messages</dt><dd>CMessages::PreviousBriefs · five slots, newest first in storage</dd>
            </dl>}
            {category==="Source" && showEffectiveHelp && <dl className="property-row" data-property-id="sp.helper.key">
              <dt>Effective Prompt</dt><dd>{effectiveHelperKey??"No prompt"}{effectiveHelperCaption && <span className="block whitespace-pre-wrap">{effectiveHelperCaption}</span>}</dd>
            </dl>}
            {category==="Layout" && valueLayoutEditor && visibleValueFields.map(field=>{
              const source=valueLayoutEditor,spec=valueLayoutFields[field],label=spec.label,disabled=readOnly || source.locked
              const local=source.local.includes(field),inherited=Object.hasOwn(source.inherited,field)
              const origin=source.linked && local?"Instance Override":inherited?"Shared Design":undefined
              const commit=(value:number)=>edit({command:"set",element:source.owner,field,value})
              const restore=(resetTarget:"baseline"|"shared")=>{
                if(field==="value.gap"){source.remember(undefined);source.preview(null)}
                void edit({command:"reset",element:source.owner,field,resetTarget})
              }
              const reset=source.linked && (local || inherited)?<PropertyRestoreMenu modified={local}>
                <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" disabled={disabled} aria-label={`Reset ${label}`}/>}><RotateCcw/></DropdownMenuTrigger>
                <DropdownMenuContent data-property-options=""><DropdownMenuGroup>
                  <DropdownMenuItem onClick={()=>restore("baseline")}><RotateCcw aria-hidden="true"/>Reset to Original</DropdownMenuItem>
                  <DropdownMenuItem disabled={!local} onClick={()=>restore("shared")}><Link2 aria-hidden="true"/>Reset to Shared</DropdownMenuItem>
                </DropdownMenuGroup></DropdownMenuContent></PropertyRestoreMenu>:
                local?<PropertyReset disabled={disabled} label={`Reset ${label} to Original`} reset={()=>restore("baseline")}/>:null
              return field==="value.align"?<PropertyChoice key={field} field={field} label={label} value={source.align} options={textAlignOptions}
                disabled={disabled} origin={origin} commit={commit} reset={reset}/>:
                <PropertyNumberField key={field} field={field} label={label} value={source.spacing??(source.enhanced?spec.original:null)}
                  placeholder="Source margin" spec={spec} disabled={disabled} partial={source.partial} remember={source.remember}
                  preview={source.preview} commit={commit} commitUnchanged={source.spacing===undefined} presentation={designPixels} origin={origin}
                  resetControl={reset} help={source.spacing===undefined && !source.enhanced?"The source value uses the page’s right margin.":undefined}/>
            })}
            {category==="Layout" && showToggle && <TogglePresentationFields identity={installation} mode={toggleMode} images={imageValues??{}}
              staged={drafts[togglePresentation]==="3"} remember={next=>setDraft(togglePresentation,next?"3":undefined)} disabled={readOnly}
              visible={toggleVisible} origin={sharedOrigin} preview={previewImage} change={(field,value)=>edit({command:"set",element:id,field,value})}
              reset={(field,label)=>resetField(field,label,field===togglePresentation?Object.hasOwn(values,field):Object.hasOwn(imageValues??{},field),
                undefined,target=>isToggleImage(field) && toggleMode===3 && !(target==="shared"?shared?.inherited[field]:imageOriginals?.[field])?
                  undefined:{command:"reset",element:id,field,resetTarget:target})}/>}
            {category==="Layout" && helperInsets.map(([field,spec])=><PropertyNumberField key={field} field={field} label={spec.label}
              value={values[field]??spec.original} spec={spec} origin={sharedOrigin(field)} presentation={designPixels} step={0.1}
              commit={set(field)} resetControl={resetField(field,spec.label)} {...draftProps(field)}/>)}
            {category==="Source" && showStatsProvider && <dl className="property-row">
              <dt data-property-id="sp.stats.content">Stat Rows</dt><dd>CStats::ConstructStatLine</dd>
              <dt data-property-id="sp.stats.rating">Criminal Rating</dt><dd>CStats::FindCriminalRatingString and FindCriminalRatingNumber</dd>
            </dl>}
            {category==="Source" && slotReadouts.map(([field,label,value])=><dl key={field} className="property-row" data-property-id={field}>
              <dt>{label}</dt><dd>{value}</dd>
            </dl>)}
            {category==="Geometry" && slotCorners.map(index=>{
              const key=`sp.slot.panel.p${index}`
              const fields=(["x","y"] as const).map(axis=>`sp.slot.panel.p${index}.${axis}` as const)
              const summary=axisSummary(fields.map((field,i)=>({label:i?"Y":"X",value:formatStudioNumber(values[field]??slotLayout.fields[field].original)})),"px")
              return <CompoundProperty key={key} label={`Corner ${index}`} valueFields={fields} search={normalized} summary={summary}
                open={openCorners.includes(key)} setOpen={open=>setOpenCorners(previous=>open?[...previous,key]:previous.filter(id=>id!==key))}>
                <div className="property-axes">{fields.map((field,i)=>{
                  const spec=slotLayout.fields[field]
                  return <PropertyNumberField key={field} field={field} label={spec.label} marker={i?"Y":"X"} value={values[field]??spec.original}
                    spec={spec} presentation={designPixels} validate={next=>validSlotPanel({...values,[field]:next})?null:"Keep the panel corners in source order around a convex area."}
                    commit={set(field)} resetControl={resetField(field,spec.label)} {...draftProps(field)}/>
                })}</div></CompoundProperty>
            })}
            {category==="Layout" && statsFields.length>0 && (() => {
              const number=([field,spec]:(typeof statsFields)[number])=><PropertyNumberField key={field} field={field}
                label={spec.label} value={values[field]??spec.original} spec={spec}
                presentation={field==="sp.stats.elapsed"?{scale:1,suffix:"ms",description:"milliseconds"}:designPixels}
                validate={next=>{
                  const value=(key:keyof typeof statisticsLayout.fields)=>field===key?next:values[key]??statisticsLayout.fields[key].original
                  if(value("sp.stats.left")+value("sp.stats.right")>=640)return "Keep the statistic label left of its value."
                  const span=value("sp.stats.fadeBottom")-value("sp.stats.fadeTop")
                  if(span<=0 || 2*value("sp.stats.fadeLength")>span)return "Keep the fade bounds ordered and their fading regions separate."
                  return null
                }} commit={set(field)} resetControl={resetField(field,spec.label)} {...draftProps(field)}/>
              const bounds=statsFields.filter(([field])=>isFadeBound(field))
              return <FieldGroup>{statsFields.map(item=>{
                if(!bounds.includes(item))return number(item)
                if(item!==bounds[0])return null
                return <div key={fadeBoundsLabel} className="property-axes">{bounds.map(number)}</div>
              })}</FieldGroup>
            })()}
            {category==="Layout" && briefFields.map(([field,spec])=><PropertyNumberField key={field} field={field} label={spec.label}
              value={values[field]??spec.original} spec={spec} presentation={designPixels} commit={set(field)}
              validate={next=>{
                const value=(key:keyof typeof briefsLayout.fields)=>field===key?next:values[key]??briefsLayout.fields[key].original
                if(value("sp.briefs.top")>=value("sp.briefs.bottom"))return "Top Cutoff must be above Starting Y."
                if(value("sp.briefs.x")>=640-value("sp.briefs.wrapRight"))return "Text X must be left of the right wrap edge."
                return null
              }}
              resetControl={resetField(field,spec.label)} {...draftProps(field)}/>)}
            {category==="Lifecycle" && <dl className="property-readouts">{stageFields.map(field=>
              <div className="property-row" key={field.id} data-property-id={field.id}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>}
            {category==="Identity" && <dl className="property-readouts">
              {visibleIdentity.map(field=><div className="property-row" key={field.id} data-property-id={field.id}>
                <dt>{field.label}</dt><dd>{field.displayName && <span className="block">{field.displayName}</span>}
                  <span className={field.displayName?"block break-all text-xs text-muted-foreground":undefined}>{field.value}</span></dd>
              </div>)}</dl>}
            {category==="Game" && <GameLanguageProperty game={game} readOnly={modeReadOnly} edit={edit}/>}
            {category==="Original Settings" && <dl className="property-readouts">
              {visibleRecords.map(record=><div className="property-row" key={record.id} data-property-id={record.id}>
                <dt>{record.label}</dt><dd>{record.value}</dd>
              </div>)}
            </dl>}</AccordionContent>
          </AccordionItem>)}
        </Accordion>
        {(original || captionFields || interaction) && !normalized && <Button variant="outline" size="sm"
          disabled={readOnly || protectedBackdropReset || !(Object.keys(values).length || settingLabelEditors?.some(item=>item.modified) || captionFields?.ownerModified || Object.keys(captionFields?.values??{}).length ||
            Object.keys(appearance?.values??{}).length || (resourceOwner?.field && Object.keys(imageValues??{}).length) ||
            condition?.local || interaction?.ordered || Object.keys(interaction?.local??{}).length)}
          onClick={()=>edit({command:"reset",element:id})}><RotateCcw/>Reset to {baseline}</Button>}
      </div>
    </ScrollArea>
  </section></ModifiedProperties.Provider>
}
