import {CanvasLayers,SourceCanvas} from "./canvas-layers"
import {ContextMenuItem} from "@/components/ui/context-menu"
import {AlignStartVertical,AlignCenterVertical,AlignEndVertical,AlignStartHorizontal,AlignCenterHorizontal,AlignEndHorizontal,
  AlignHorizontalSpaceBetween,AlignVerticalSpaceBetween} from "lucide-react"
import {arrangementCommands,arrangementLabels,type Arrangement,type ArrangementControls,type ArrangementRestrictions} from "../../designer/selection-arrangement"
import {Copy,ClipboardPaste,Trash2,BringToFront,SendToBack,RotateCcw,Plus} from "lucide-react"
import {cornerRadiusFields,isCornerRadius,requiredRadius,rectangleRadius,type CornerRadiusField} from "../../core/rectangle-radius"
import {groupedColours,type SelectionPaint} from "./selection-colours"
import type {ColourMembers} from "../../core/menu-document"
import {isVisualCommand,registeredVisualCommands,canResetHierarchyOrder,canResetHierarchyParents,eligiblePresets,hierarchyAncestors,hierarchyOrderGroups,hierarchyPaintOrder,isContainerPreset,resolveDesignNavigationTarget,sourceLayoutPoint} from "../../core/menu-document"
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import {usePanelRef,type Layout,type LayoutChangedMeta} from "react-resizable-panels"
import studioMark from "./brand/studio.svg"
import { AppWindow, AudioLines, ChevronDown,ChevronUp, CircleAlert, CopyPlus, Eye, File, FolderOpen, LayoutPanelLeft,
  Link2, List, ListChecks, Magnet, Map as MapIcon, Monitor,Moon,Palette,Radar,Speaker,Sun,
  Pencil, Play, Plug, Redo2, SlidersHorizontal, Square, Undo2, Unplug, X,Scan,ZoomIn } from "lucide-react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,DropdownMenuRadioGroup,DropdownMenuSeparator,
  DropdownMenuCheckboxItem,DropdownMenuGroup,DropdownMenuRadioItem,DropdownMenuSub,DropdownMenuSubTrigger,DropdownMenuSubContent } from "@/components/ui/dropdown-menu"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ScrollArea, ScrollAreaContent } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ConnectDialog } from "./connect-dialog"
import {DrawingGuideOptions} from "./drawing-guides"
import {MouseSampleMenu} from "./mouse-sample-menu"
import {GraphicsSampleMenu} from "./graphics-sample-menu"
import {legacyFlag,legacyScreens,legacyValueParts} from "../../core/legacy-menu"
import {standardMenuLayout,standardMenuLayoutError} from "../../core/standard-menu-preview"
import {defaultGraphicsSample,graphicsHelperAlpha,graphicsHelperKey,graphicsScreen,graphicsValueOwners,focusGraphicsSample,resetGraphicsSample,type GraphicsSample} from "../../core/graphics-settings"
import {controllerHelperKey,controllerScreen,resetControllerSample} from "../../core/controller-settings"
import {helperFadeAlpha} from "../../core/menu-helper"
import {hasMenuEditorFlags,highlightOwners,ordinaryHighlight} from "../../core/standard-menu-parts"
import {boundSetting,sourceSetting,settingRegistry,settingSample,adjustSetting} from "../../core/setting-assignments"
import {barChange,barLayout} from "../../core/segmented-slider"
import {defaultDisplaySample,displayScreen,stepDisplaySample,settingSliders,displayValueOwners,type DisplaySample} from "../../core/display-settings"
import {audioAvailability,audioHelperAlpha,audioHelperKey,audioScreen,audioValueOwners,defaultAudioSample,radioField,radioLayout,radioMotion,radioOwner,radioSettled,radioStations,selectedStationArt,stationProperty,isRadioRootField,type AudioSample} from "../../core/audio-settings"
import {displaySliderBox} from "../../designer/display-slider"
import {isStandardRow,standardPlacementDraft} from "../../core/standard-menu-preview"
import {helperMessageParents,helperMessages} from "../../core/standard-menu-preview"
import {helperCaption} from "../../designer/standard-menu-text"
import {defaultMouseSample,mouseScreen,mouseValueOwners,type MouseSample} from "../../core/mouse-settings"
import { useDocuments, DocumentsBar, PersistDocumentWorkspace } from "./documents"
import {arrangeHierarchy,axisPolicy,containerEdges} from "../../designer/container-scene"
import {OutroDesignCanvas} from "./outro-stage"
import {outroArt,stockOutroImage,type StageImageRef,outroSamples,outroScreen} from "../../core/outro-stage"
import { DesignCanvas,HudBankDesignCanvas,loadDesignFace,StandardMenuDesignCanvas,setUsedImages,releaseDesignResources,useDesignBackdrop,useDesignContent,useDesignGlyphCoverage,type ConstraintCapture,type DesignImageDraw,type DesignTextRow,type PreparedNudge,type SharedGeometryPreview } from "./design-canvas"
import type {MenuTextPaint,TextLayout} from "../../designer/menu-text"
import {BackdropPreviewMenu,useBackdropPreview} from "./backdrop-preview"
import {HighlightPreviewMenu,useHighlightPreview} from "./highlight-preview"
import {CursorPreviewMenu,type CursorSample} from "./cursor-preview"
import {cursorWidth,cursorHeight,cursorHotspotX,cursorHotspotY,cursorShadowX,cursorShadowY,cursorTint,
  cursorShadowTint,cursorVisible,cursorCondition,mainCursor,mainCursorSprite,mainCursorShadow,
  type CursorAppearance} from "../../core/menu-cursor"
import { ElementActions, ElementProperties, GameLanguageProperty, SelectionProperties, SharedDesignProperties, SharedDesignPicker, SharedDesignUses, type SurfaceItem, type VisualStateSource } from "./element-properties"
import {Workflow,Ellipsis} from "lucide-react"
import {lazy,Suspense} from "react"
import {effectiveMenuAction,navigationGraph,stoppedEntryOnArrival,stoppedMenuDestination} from "../../core/navigation-graph"
import type {GraphView,MapCommands} from "./navigation-map"
import { AssetsBrowser, type AssetSelection } from "./assets-browser"
import {History} from "./history"
import { formatStudioNumber,normalizeAuthoredNumber } from "../../core/number-format"
import { authoredInstance, emptyScreenHierarchy, screenHierarchy, canAssignMenuNavigation, mainMenuInteractionOwner, mainHeading, mainBackdrop, mainBackground, mainFrames, mainMenuPadding,
  containerLayout,HitArea, hitAreaError, hitInsetFields, paddedSize, paddingFields, paddingAxisFields, isPaddingField, type PaddingField, surfaceOpacity, textureAddress, textureFilter, imageFit, imageAlignX, imageAlignY, buttonStateImages,buttonLayoutError,buttonCrop,buttonCropLimits,imageCrop, imageCropError, imageCropLimit, imageCropFields, ImageFit,
  stockImageLayout, supportsCaptionTypography, imageTransformFor, imageOverflow, aspectLock, lockedDimensionEdit, imageSizeBounds, imageSizeLimits, isImageSizeLimit,
  surfaceCorner, surfaceRadius, layoutConstraintX, layoutConstraintY, isLayoutConstraint, editorVisibility, runtimeVisibility, sharedImageOwner, sharedImageTarget, surfaceBackingError, isImageSurfaceField,
  sourceStyleKind,sourceStyleKinds,isSourceStyleDefinition, mainMenu, mainMenuRowPermission, interactionReferences, previewFocusOrder, previewSelectionFocusOrder, focusOrder, focusInitial, runtimeCondition,
  focusDirections, settledMenuCondition, mainMenuLayout, mainMenuLayoutError, defaultMenuTextMargin,
  type CaptionTypographyOwner, type ImageCrop, type ImageLayout, ImageOverflow, type LayoutBox } from "../../core/menu-document"
import { captionContent, captionError, defaultMenuFontSize, headingNumberFields, headingShadowX, headingShadowY,
  type CaptionFallback, captionWordingFields, isCaptionField, isCaptionWordingField, isLocalizedCaptionField, isTranslationField, localizeCaption, projectCaptionTreatment, resolveCaption, studioCaptionResources, textSize, translationFields,
  type CaptionField, type CaptionValues } from "../../core/menu-caption"
import {captionEffectColours,captionEffectNumbers,headingPassOffsets,isCaptionEffect} from "../../core/caption-effects"
import {alignmentFraction,captionTypography,captionTypographyFields,selectionCaptionMetrics,sharedCaptionLayoutFields,isSharedCaptionLayoutField,type SharedCaptionLayoutField,isCaptionWrapField,captionWrapError,usesAuthoredCaptionTypography,textBackground,textBackgroundOnly,textOutlineWidth,textShadowOffset,TextAlign,TextWrap,
  typographyValue,lineSpacingError,type TypographyField} from "../../core/caption-typography"
import { defaultGameLanguage, dictionaryAssets, gameLanguage, type GameTextInventory,type MissionTables } from "../../core/game-text"
import {isToggleImage,isValueLayoutField,settingCaptionLabels,togglePresentation,toggleRow,valueLayoutSpecs} from "../../core/setting-value-captions"
import {defaultFaceIds, menuEntryTextRole, sourceFontRole, unavailableAssignedFace, textFace, type FontFaceId, type StudioFontFace } from "../../core/font-resources"
import {isSkinResource,skinLayout,skinListValue,skinScreen,skinTextOwners,type SkinResource} from "../../core/skin-setup"
import {initialMap,isMapHeadingField,mapLegendHeading,mapLayout,mapOwner,mapScreen,mapTextOwners,mapView,stadiumPoint,tileOwner,type MapSample} from "../../core/game-map"
import {readMapSave,type RadarSnapshot} from "../../core/map-radar"
import type {GameMapPreview} from "../../designer/game-map"
import {defaultKeyboardSample,keyboardCell,keyboardFitSample,keyboardFocus,keyboardFocusOwner,keyboardMissingBinding,keyboardScreen,keyboardTextOwners,type KeyboardSample} from "../../core/keyboard-controls"
import {KeyboardSampleMenu} from "./keyboard-sample-menu"
import {useSkinPreview} from "./skin-preview"
import { briefMessageOwners,briefsScreen,briefText,sampleBriefs,type BriefSample,statisticTextOwners,statsScreen,fileMessageKey,hasStandardMenuPreview,helperOwner,helperSourceKey,isHelperInset, optionsScreen, hasSourcePrompt, promptKey, promptCaptionOwner, promptCaptionContext, promptStates, sampledPromptState, standardMenuTextRole,standardRowGeometry,type PromptSamples } from "../../core/standard-menu-preview"
import { hudBankFontSize, hudBankOwners, hudBankScale, hudScreen } from "../../core/hud-bank-captions"
import { installImageCatalogue, imageMaskError, imageRepeatable, imageTileError, imageWrapError, imageOwner, frontendImages, frontendMasks, isImageResourceField, resolveImage, type ImageId, type MaskId,
  type ImageResourceField, type ImageResourceValues } from "../../core/image-resources"
import { appearanceSamples, appearanceStates, colourChannels, colourHex, fieldState, headingShadowColour, imageTint, isAppearanceField, resolveSampleField,
  resolveStateField,sampleLayers,sampleTextColour,stateField,stateTextColour,textColour,textBackgroundColour,textOutlineColour,textShadowColour,
  type AppearanceField,type AppearanceValues,type AppearanceSample,type AppearanceState,type ButtonColourField,type Rgba8 } from "../../core/menu-appearance"
import {buttonAppearance,buttonReferences,buttonArtworkReference,buttonCoordinatesOutsideClamp,buttonArtworkMapping,buttonArtworkSize,buttonContentEnvelope,buttonImage,buttonSampler,buttonImageWrapError,isButtonArtworkField,isButtonResource,ButtonTreatment,type ButtonArrangement,
  type ButtonEasing,type ButtonTransition,type ButtonResourceField} from "../../core/menu-button"
import { mainLogo,movable,elementNumbers,lockingOwner,fitView,zoomPresets,offsetPosition,clearMainMenuRowFlow,mainMenuGeometry,mainMenuSize,mainMenuHitSettings,selectionLayoutEdit,PlacementMode,SizingMode,TextureAddress,TextureFilter,
  nameValidationMessage,validInstanceName,type SizeMeasurement,type FieldValues,type MenuEntry,type MenuTextRow,type MovableElement,type Point,type CanvasView,type AuthoredRevision,type EditCommand,
  isTransformField,isSourceStyleField,type CanvasGeometryGesture,type TransformCommand,type SharedCaptionField,type SharedCaptionFields } from "../../core/menu-document"
import {commonReading} from "../../core/inspector-presentation"
import {clampUvError,editedOutsideClamp,frameCornerColour,frameCorners,framePoints,frameTexture,frameUvFields,frameUvs,frameVertexFields,spriteUvValues,spriteUvBias,spriteUvNumbers,type FrameNumbers,type FramePoint} from "../../core/menu-frame"
import {backdropMotionNumbers,backdropPreviousScreens,fadeIncrement,fadeThreshold,motionStyle,motionStyles,targetSpan} from "../../core/menu-backdrop"
import {highlightEnabledShadow,highlightFade,highlightFill,highlightMotion,highlightOffsets,highlightShadowColour,
  highlightShadowOffset,mainHighlight,mainHighlightShadow,type HighlightReadout} from "../../core/menu-highlight"
import previewSizes from "../../../resources/catalogue/preview-sizes.json"
import {previewFrame,previewFrameLimits,validPreviewFrame,type PreviewSize} from "../../core/preview-frame"
import {calibrateStockConstraintBox,LayoutConstraint,stockConstraintFrame,stockLogoConstraintUnits} from "../../core/layout-constraints"
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from "@/components/ui/dialog"
import { Elements } from "./features/interface-tool/elements/elements"
import {placementViewport,presetDragFormat,type PresetGesture,type PresetTransport} from "./preset-insertion"
import {PanSurface} from "./pan-surface"
import {physicalSlot,slotPanel,slotSample,slotSamples,slotScreen} from "../../core/file-slots"
import {Hand,MousePointer2} from "lucide-react"
import { Field,FieldError,FieldGroup,FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import "./styles/studio.css"

const emptyGameText:GameTextInventory={languages:[],diagnostics:[]}
const optionsAudioSamples=appearanceSamples.filter(sample=>sample.id==="normal" || sample.id==="disabled")
function sharedStateFaces(fields:SharedCaptionFields={}){
  return Object.fromEntries(Object.entries(fields).filter(
    (entry):entry is [string,FontFaceId]=>typeof entry[1]==="string" && !!fieldState(entry[0],textFace)))
}
function isCaptionSizeField(field:string):field is "text.size"|`state.${AppearanceState}.text.size`{
  return field===textSize || !!fieldState(field,textSize)
}
function isCaptionFaceField(field:string):field is "text.face"|`state.${AppearanceState}.text.face`{
  return field===textFace || !!fieldState(field,textFace)
}
function captionFaces(state:AuthoredRevision,owner:string){
  const shared=state.sharedInherited[owner]
  const base=state.fontOverrides[owner]??shared?.[textFace]??state.fontOriginals[owner]
  const faces={...sharedStateFaces(shared),...state.stateFontOverrides[owner]}
  return (sample:AppearanceSample)=>resolveSampleField(base,textFace,faces,sample,state.stateFontOriginals[owner])
}
function isButtonImage(field:string):field is "button.art"|`state.${AppearanceState}.button.art` {
  return field==="button.art" || !!fieldState(field,"button.art")
}
function changesButtonCorners(field:string):field is "surface.corner"|"surface.radius"|"button.treatment"|CornerRadiusField {
  return field===surfaceCorner || field===surfaceRadius || isCornerRadius(field) || field==="button.treatment"
}
function measuresSharedCaption(field:string):field is "layout.sizing"|"layout.width"|"layout.height"|PaddingField|SharedCaptionLayoutField|"button.arrange"|"button.gap"|"text.size"|`state.${AppearanceState}.text.size`{
  return field==="layout.sizing" || field==="layout.width" || field==="layout.height" || isCaptionSizeField(field) || isSharedCaptionLayoutField(field) || isPaddingField(field) || field==="button.arrange" || field==="button.gap"
}
function changedSizeSamples(before:FieldValues[string]|undefined,after:FieldValues[string]|undefined,source:FieldValues[string]){
  return appearanceSamples.map(sample=>sample.id).filter(sample=>
    resolveSampleField(defaultMenuFontSize,textSize,before,sample,source)!==resolveSampleField(defaultMenuFontSize,textSize,after,sample,source))
}

type MenuOverlay = {acquire:()=>Promise<string|null>; release:(token:string)=>Promise<void>; error:(e:unknown)=>void}
function Menu({ label, children, name, tooltip, overlay, triggerClassName }: {
  label: ReactNode; name?: string; tooltip?:string; children: ReactNode; overlay?:MenuOverlay; triggerClassName?:string
}) {
  const [open,setOpen]=useState(false)
  const wanted=useRef(false)
  const pending=useRef(false)
  const lease=useRef<{token:string;owner:MenuOverlay}|null>(null)
  function release(){
    const active=lease.current
    lease.current=null
    if(active) active.owner.release(active.token).catch(active.owner.error)
  }
  async function change(next:boolean){
    wanted.current=next
    if(!next){setOpen(false);return}
    if(overlay && !lease.current){
      if(pending.current) return
      pending.current=true
      try {
        const token=await overlay.acquire()
        if(token) lease.current={token,owner:overlay}
      }catch(error){overlay.error(error);return}
      finally{pending.current=false}
      if(!wanted.current){release();return}
    }
    setOpen(true)
  }
  useEffect(()=>()=>{wanted.current=false;release()},[])
  const trigger=<DropdownMenuTrigger render={<Button aria-label={name} className={triggerClassName} variant="ghost" size={tooltip?"icon-sm":"sm"}/>}>
    {label}</DropdownMenuTrigger>
  return <DropdownMenu open={open} onOpenChange={change} onOpenChangeComplete={next=>{
    if(!next && !wanted.current) release()
  }}>{tooltip?<Tooltip disabled={open}><TooltipTrigger render={trigger}/>
      <TooltipContent side="bottom" role="tooltip">{tooltip}</TooltipContent></Tooltip>:trigger}
    <DropdownMenuContent finalFocus={overlay?false:undefined} align="start" className="w-max min-w-36">
    {children}</DropdownMenuContent></DropdownMenu>
}
const arrangementIcons={left:AlignStartVertical,center:AlignCenterVertical,right:AlignEndVertical,
  top:AlignStartHorizontal,middle:AlignCenterHorizontal,bottom:AlignEndHorizontal,
  horizontal:AlignHorizontalSpaceBetween,vertical:AlignVerticalSpaceBetween}
function CanvasViewCommands({zoom,changeZoom,fit,previewId,changePreview,canZoom,mapOpen,canOpen,switchMap,trigger,arrange,restrictions}:{
  zoom:number;changeZoom:(value:number)=>void;fit:()=>void;previewId?:PreviewSize
  changePreview:(value:PreviewSize)=>void;canZoom:boolean;mapOpen:boolean;canOpen:boolean
  switchMap:()=>void;trigger:React.RefObject<HTMLButtonElement|null>;arrange?:(command:Arrangement)=>void;restrictions:ArrangementRestrictions
}){
  const host=useRef<HTMLDivElement>(null),widths=useRef(new Map<string,number>())
  const [overflow,setOverflow]=useState<0|1|2>(0)
  const [custom,setCustom]=useState<{width:string;height:string}>()
  const currentFrame=previewId && previewFrame(previewId)
  const customFrame=custom && {width:Number(custom.width),height:Number(custom.height)}
  useLayoutEffect(()=>{
    const group=host.current,bar=group?.parentElement,workspace=bar?.closest<HTMLElement>(".design-workspace")
    if(!group || !bar || !workspace)return
    function measure(){
      if(!group || !bar || !workspace)return
      for(const child of group.querySelectorAll<HTMLElement>(":scope > [data-command]")){
        const w=child.getBoundingClientRect().width
        if(w)widths.current.set(child.dataset.command!,w)
      }
      const style=getComputedStyle(bar),gap=parseFloat(style.columnGap)||0
      const left=[...bar.children].filter(el=>el!==group)
      const available=workspace.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-
        left.reduce((sum,el)=>sum+el.getBoundingClientRect().width+gap,0)
      function width(keys:string[]){
        return keys.reduce((sum,k)=>sum+(widths.current.get(k)??widths.current.get("map")??0),0)+gap*Math.max(0,keys.length-1)
      }
      const levels=canZoom?["zoom","fit"]:[]
      const all=[...(arrange?["align"]:[]),...(previewId?["size"]:[]),...levels,"map"]
      setOverflow(width(all)<=available?0:width([...levels,"more"])<=available?1:2)
    }
    measure()
    const observer=new ResizeObserver(measure)
    observer.observe(workspace);observer.observe(group)
    for(const el of bar.children)if(el!==group)observer.observe(el)
    return ()=>observer.disconnect()
  },[canZoom,previewId,mapOpen,zoom,overflow,!!arrange])
  const unavailable=[...new Set(Object.values(restrictions))]
  const arrangeItems=arrange && <>
    {([["Alignment",arrangementCommands.slice(0,6)],["Distribution",arrangementCommands.slice(6)]] as const).map(([label,commands],index)=>
      <DropdownMenuGroup key={label} aria-label={label}>
        {!!index && <DropdownMenuSeparator/>}
        {commands.map(command=>{
          const Icon=arrangementIcons[command],reason=restrictions[command]
          return <DropdownMenuItem key={command} disabled={!!reason} aria-description={reason} title={reason}
            onClick={()=>arrange(command)}><Icon/>{arrangementLabels[command]}</DropdownMenuItem>
        })}
      </DropdownMenuGroup>)}
    {unavailable.map(reason=><div key={reason} role="status" className="max-w-64 px-2 py-1 text-xs text-muted-foreground">{reason}</div>)}
  </>
  const zoomItems=zoomPresets.filter(level=>!mapOpen||level<=3).map(level=>
    <DropdownMenuItem key={level} onClick={()=>changeZoom(level)}>{formatStudioNumber(level*100)}%</DropdownMenuItem>)
  const sizeItems=currentFrame && <><DropdownMenuRadioGroup value={typeof previewId==="string"?previewId:""} onValueChange={value=>{
    if(Object.hasOwn(previewSizes,value))changePreview(value as keyof typeof previewSizes)
  }}>{Object.entries(previewSizes).map(([id,size])=><DropdownMenuRadioItem key={id} value={id} closeOnClick>
    {formatStudioNumber(size.width)} × {formatStudioNumber(size.height)}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
    <DropdownMenuSeparator/>
    <DropdownMenuItem onClick={()=>setCustom({width:String(currentFrame.width),height:String(currentFrame.height)})}>Custom Size…</DropdownMenuItem></>
  return <div ref={host} className="flex flex-1 items-center justify-end gap-1">
    {!overflow && arrange && <span data-command="align" className="me-auto"><Menu name="Align" label={<><AlignStartVertical/>Align<ChevronDown/></>}>
      {arrangeItems}</Menu></span>}
    {!overflow && currentFrame && <span data-command="size"><Menu name="Preview Size" label={<><Monitor/>
      {formatStudioNumber(currentFrame.width)} × {formatStudioNumber(currentFrame.height)}<ChevronDown/></>}>{sizeItems}</Menu></span>}
    {canZoom && overflow!==2 && <><span data-command="zoom"><Menu name="Zoom" label={<><ZoomIn/>
      {formatStudioNumber(zoom*100)}%<ChevronDown/></>}>{zoomItems}</Menu></span><Button data-command="fit" variant="ghost" size="sm" onClick={fit}><Scan/>Fit</Button></>}
    {!overflow?<Tooltip><TooltipTrigger render={<Button data-command="map" ref={trigger} variant={mapOpen?"default":"ghost"}
      size="icon-sm" aria-label={mapOpen?"Close Navigation Map":"Open Navigation Map"} aria-pressed={mapOpen} disabled={!canOpen} onClick={switchMap}/>}>
      <Workflow/></TooltipTrigger><TooltipContent>Navigation Map</TooltipContent></Tooltip>:
      <DropdownMenu><DropdownMenuTrigger render={<Button data-command="more" ref={trigger} variant="ghost" size="icon-sm" aria-label="More"/>}>
        <Ellipsis/></DropdownMenuTrigger><DropdownMenuContent align="end">
          {arrange && <DropdownMenuSub><DropdownMenuSubTrigger><AlignStartVertical/>Align</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>{arrangeItems}</DropdownMenuSubContent></DropdownMenuSub>}
          {previewId && <DropdownMenuSub><DropdownMenuSubTrigger><Monitor aria-hidden/>Preview Size</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>{sizeItems}</DropdownMenuSubContent></DropdownMenuSub>}
          {canZoom && overflow===2 && <><DropdownMenuSub><DropdownMenuSubTrigger><ZoomIn aria-hidden/>Zoom</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>{zoomItems}</DropdownMenuSubContent></DropdownMenuSub>
            <DropdownMenuItem onClick={fit}><Scan aria-hidden/>Fit</DropdownMenuItem></>}
          <DropdownMenuCheckboxItem checked={mapOpen} disabled={!canOpen} closeOnClick onCheckedChange={switchMap}>
            <Workflow/>Navigation Map</DropdownMenuCheckboxItem>
        </DropdownMenuContent></DropdownMenu>}
    <Dialog open={!!custom} onOpenChange={open=>{if(!open)setCustom(undefined)}}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Custom Preview Size</DialogTitle>
          <DialogDescription>Enter the design frame width and height in pixels.</DialogDescription>
        </DialogHeader>
        {custom && <form onSubmit={event=>{
          event.preventDefault()
          if(validPreviewFrame(customFrame)){changePreview(customFrame);setCustom(undefined)}
        }}>
          <FieldGroup>
            <Field><FieldLabel htmlFor="preview-frame-width">Width</FieldLabel>
              <Input id="preview-frame-width" type="number" min={previewFrameLimits.minWidth} max={previewFrameLimits.maxSide} value={custom.width}
                onChange={event=>setCustom({...custom,width:event.currentTarget.value})}/></Field>
            <Field><FieldLabel htmlFor="preview-frame-height">Height</FieldLabel>
              <Input id="preview-frame-height" type="number" min={previewFrameLimits.minHeight} max={previewFrameLimits.maxSide} value={custom.height}
                onChange={event=>setCustom({...custom,height:event.currentTarget.value})}/></Field>
            {!validPreviewFrame(customFrame) && <FieldError>Use whole pixels and a frame no larger than 4,096 × 2,160 pixels in total area.</FieldError>}
          </FieldGroup>
          <DialogFooter className="mt-4"><Button type="button" variant="outline" onClick={()=>setCustom(undefined)}>Cancel</Button>
            <Button type="submit" disabled={!validPreviewFrame(customFrame)}>Apply</Button></DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  </div>
}


const NavigationMap=lazy(()=>import("./navigation-map").then(module=>({default:module.NavigationMap})))

function Pane({ label, names, content, selection, headerAction }: {
  label:string; names:string[]; content?:Record<string,ReactNode>
  headerAction?:{tab:string;mount:(node:HTMLDivElement|null)=>void}
  selection?:{value:string;change:(value:string)=>void;disabled?:string}
}) {
  const [tab,setTab]=useState(names[0])
  const active=selection?.value??tab
  const tabList=<TabsList aria-label={label} className="studio-tab-strip studio-tab-list pane-tab-strip">
      {names.map(s => <span key={s} className="studio-tab pane-tab" data-active={active===s}>
        <TabsTrigger value={s} title={s} disabled={selection?.disabled===s}>
          <span className="truncate">{s}</span>
        </TabsTrigger>
      </span>)}
    </TabsList>
  return <Tabs value={active} onValueChange={value=>{
    if(typeof value==="string")(selection?.change??setTab)(value)
  }} className="h-full min-w-0 gap-0">
    {headerAction?<div className="browser-pane-header flex shrink-0 items-center gap-1 bg-muted pe-2">
      {tabList}{active===headerAction.tab && <div className="flex shrink-0 items-center" ref={headerAction.mount}/>}
    </div>:tabList}
    {names.map(s => <TabsContent value={s} keepMounted={s==="Elements" || s==="Assets"}
      className={s==="Properties" || s==="Elements" || s==="Assets"?"min-h-0 overflow-hidden":"studio-native-scroll overflow-auto"} key={s}>{content?.[s]}</TabsContent>)}
  </Tabs>
}
function Studio({preferences}:{preferences:Awaited<ReturnType<Window["studio"]["preferences"]>>}) {
  const [elementHeader,setElementHeader]=useState<HTMLDivElement|null>(null)
  const layouts=useRef(preferences.layouts)
  const dock=usePanelRef()
  const [dockClosed,setDockClosed]=useState(true)
  function toggleDock(){
    const panel=dock.current
    if(!panel)return
    if(panel.isCollapsed()) panel.resize(layouts.current.down?.dock && layouts.current.down.dock>9 ? layouts.current.down.dock+"%" : "22%")
    else panel.collapse()
  }
  const saveLayout=(group:"across"|"down")=>(layout:Layout,meta:LayoutChangedMeta)=>{
    if (meta.isUserInteraction) {
      layouts.current[group]=layout
      window.studio.layout(group,layout).catch(err=>setMessage(String(err)))
    }
  }
  const [open, setOpen] = useState(true)
  const [folder, setFolder] = useState(preferences.recent)
  const activeFolder=useRef("")
  const dialogLease=useRef<string|null>(null)
  const [name, setName] = useState("")
  const [inventoryHash,setInventoryHash]=useState("")
  const [identity,setIdentity] = useState("")
  const [imageResizeDraft,setImageResizeDraft]=useState<{identity:string;revision:number;element:MovableElement;box:LayoutBox;shared?:SharedGeometryPreview}>()
  const previewImageResize=useCallback((revision:number,element?:MovableElement,box?:LayoutBox,shared?:SharedGeometryPreview)=>{
    setImageResizeDraft(previous=>element && box?{identity,revision,element,box,shared}:
      previous?.identity===identity && (revision<0 || previous.revision===revision)?undefined:previous)
  },[identity])
  const [motionDraft,setMotionDraft]=useState<{identity:string;revision:number;positions:Record<string,Point>;shared?:SharedGeometryPreview}>()
  const previewMotion=useCallback((revision:number,positions?:Record<string,Point>,shared?:SharedGeometryPreview)=>{
    setMotionDraft(previous=>positions?{identity,revision,positions,shared}:
      previous?.identity===identity && (revision<0 || previous.revision===revision)?undefined:previous)
  },[identity])
  const [transformDraft,setTransformDraft]=useState<{identity:string;revision:number;fields:FieldValues;shared?:SharedGeometryPreview}>()
  const previewTransform=useCallback((revision:number,fields?:FieldValues,shared?:SharedGeometryPreview)=>{
    setTransformDraft(previous=>fields?{identity,revision,fields,shared}:
      previous?.identity===identity && (revision<0 || previous.revision===revision)?undefined:previous)
  },[identity])
  const [authored,setAuthored] = useState<AuthoredRevision|null>(null)
  const [playing, setPlaying] = useState(false)
  const [fontCatalogue,setFontCatalogue]=useState<{session:string;faces:StudioFontFace[];error?:string}>()
  const [loadedFonts,setLoadedFonts]=useState<{session:string;faces:Map<FontFaceId,number|string>}>()
  const inherited=authored?.sharedInherited
  const designFaceOverrides=useMemo(()=>{
    const faces={...authored?.fontOverrides}
    for(const [element,fields] of Object.entries(inherited??{})){
      const face=fields[textFace]
      if(face) faces[element]=face
    }
    return faces
  },[authored,inherited])
  const fontOverrides=useMemo(()=>authored?{...authored.fontOriginals,...designFaceOverrides}:undefined,[authored,designFaceOverrides])
  const stateFonts=useMemo(()=>{
    const faces={...authored?.stateFontOverrides}
    for(const [element,fields] of Object.entries(inherited??{})){
      faces[element]={...faces[element],...sharedStateFaces(fields)}
    }
    return faces
  },[authored,inherited])
  const originalStateFonts=authored?.stateFontOriginals
  const originalFonts=authored?.fontOriginals
  const rememberDesignFace=useCallback((session:string,id:FontFaceId,result:number|string)=>{
    setLoadedFonts(previous=>{
      const current=previous?.session===session?previous.faces:undefined
      if(current?.get(id)===result)return previous
      const faces=new Map(current)
      faces.set(id,result)
      return {session,faces}
    })
  },[])
  useEffect(()=>{
    if (!identity) return
    let current=true
    window.studio.fontFaces(identity).then(faces=>{
      if(current)setFontCatalogue({session:identity,faces})
    },error=>{
      if(current)setFontCatalogue({session:identity,faces:[],error:String(error)})
    })
    return ()=>{current=false}
  },[identity])
  useEffect(()=>{
    if (!identity || !fontOverrides || playing) return
    let current=true
    for (const id of new Set([...Object.values(fontOverrides),...Object.values(originalFonts??{}),
      ...Object.values(stateFonts??{}).flatMap(faces=>Object.values(faces)),
      ...Object.values(originalStateFonts??{}).flatMap(faces=>Object.values(faces))])) {
      loadDesignFace(identity,id).then(
        face=>{if(current)rememberDesignFace(identity,id,face)},
        error=>{if(current)rememberDesignFace(identity,id,String(error))},
      )
    }
    return ()=>{current=false}
  },[identity,fontOverrides,originalFonts,stateFonts,originalStateFonts,playing,rememberDesignFace])
  const englishSourceDigest=useRef("")
  const [english,setEnglish] = useState<Readonly<Record<string,string>>>({})
  const [englishMissions,setEnglishMissions]=useState<MissionTables>()
  const [inventory,setInventory] = useState<GameTextInventory>(emptyGameText)
  const pendingGameText=useRef<{identity:string;gameText:GameTextInventory}|null>(null)
  const owner=useRef<{identity:string;state:AuthoredRevision}|null>(null)
  const edits=useRef(Promise.resolve())
  const pendingEdit=useRef<Promise<boolean>|null>(null)
  const [persistence,setPersistence]=useState<StudioPersistence>()
  const writeNotice=useRef<StudioPersistence|undefined>(undefined)
  type SubmittedWrite={identity:string;revision:number;submit:(retryToken?:string)=>Promise<boolean>}
  const submittedWrite=useRef<SubmittedWrite|undefined>(undefined)
  const failedWrite=useRef<SubmittedWrite|undefined>(undefined)
  const [message, setMessage] = useState("")
  const [elementClipboard,setElementClipboard]=useState<{identity:string;token:string}>()
  const pendingCopy=useRef<{identity:string;ready:Promise<string|undefined>}|undefined>(undefined)
  const game={inventory,saved:authored?.language??defaultGameLanguage,savedId:authored?.languageId??defaultGameLanguage}
  const {selected:availableLanguage,effective}=gameLanguage(inventory,game.savedId)
  const captionLanguage=effective?.normalizedId??defaultGameLanguage
  const dictionary=effective?.strings??english
  const localized=effective?.normalizedId!==defaultGameLanguage?effective?.strings:undefined
  const studioResources=useMemo(()=>studioCaptionResources(authored?.localizedCaptions??{},captionLanguage),
    [authored?.localizedCaptions,captionLanguage])
  const resources=useMemo(()=>{
    const choices=Object.fromEntries(Object.entries(english).filter(([,value])=>!captionError(value,true)))
    for(const [key,value] of Object.entries(localized??{})){
      if(!captionError(value,true))choices[key]=value
    }
    for(const [key,wording] of studioResources)choices[key]=wording.value
    return choices
  },[english,localized,studioResources])
  const [sharedEditing,setSharedEditing]=useState<{identity:string;design:string;screen:string;element:string;view:CanvasView}>()
  const activeShared=sharedEditing?.identity===identity?sharedEditing.design:undefined
  const docs = useDocuments(identity,setMessage,()=>pendingEdit.current,authored?.editor,localized,authored?.instances,authored?.bindings,authored?.hierarchy,activeShared)
  const focusAfterPartOpen=useRef<string|null>(null)
  const {selectionBatch,setSelectionBatch}=docs
  const activeHierarchy=screenHierarchy(authored?.hierarchy,docs.active)
  const canvasHierarchy=useMemo(()=>activeHierarchy??emptyScreenHierarchy(docs.active),[activeHierarchy,docs.active])
  const locked=(element:string)=>!!lockingOwner(element,authored?.editor,authored?.hierarchy)
  const preview=previewFrame(docs.previewSize)
  const [busy, setBusy] = useState(false)
  const [map, setMap] = useState(false)
  const [info, setInfo] = useState("")
  const [appearance,setAppearance]=useState<StudioAppearance>(preferences)
  const viewport = useRef<HTMLDivElement>(null)
  const [views,setViews]=useState<Record<string,CanvasView>>({})
  const [sharedManager,setSharedManager]=useState<string>()
  const [inspector,setInspector]=useState("Properties")
  const [navigationSession,setNavigationSession]=useState("")
  const navigationOpen=!!identity && navigationSession===identity
  const navigationViews=useRef(new Map<string,GraphView>())
  const mapCommands=useRef<MapCommands|null>(null),mapTrigger=useRef<HTMLButtonElement>(null)
  const arrangementControls=useRef<ArrangementControls|null>(null)
  const constraintCapture=useRef<ConstraintCapture|null>(null)
  const [arrangementRestrictions,setArrangementRestrictions]=useState<ArrangementRestrictions>({})
  const [mapZoom,setMapZoom]=useState(1)
  const graph=useMemo(()=>{
    if(!navigationOpen)return
    const wording=captionsFor(authored)
    return navigationGraph(docs.screens,docs.owners,authored?.editor,authored?.bindings,authored??undefined,
      id=>authored?.captionOriginals[id]?caption(id,wording[id]).text:undefined)
  },[navigationOpen,docs.screens,docs.owners,authored,captionLanguage,dictionary,english,studioResources])
  function closeNavigation(){
    setNavigationSession("")
    requestAnimationFrame(()=>mapTrigger.current?.focus({preventScroll:true}))
  }
  function switchNavigation(){
    if(navigationOpen){closeNavigation();return}
    const key=activeFolder.current
    if(!navigationViews.current.has(key))navigationViews.current.set(key,{})
    setNavigationSession(identity)
  }
  async function openMappedScreen(id:string){
    if(await docs.open(id,id))closeNavigation()
  }
  const [browserTab,setBrowserTab]=useState("Elements")
  const [pickerParent,setPickerParent]=useState<string>()
  useEffect(()=>setPickerParent(undefined),[identity,docs.active,map,playing,busy])
  const [assetTarget,setAssetTarget]=useState<HTMLDivElement|null>(null)
  const [assetContext,setAssetContext]=useState<{asset:AssetSelection;session:string;navigation:number}>()
  const asset=assetContext?.session===identity && assetContext.navigation===docs.navigation.current && browserTab==="Assets"?
    assetContext.asset:undefined
  const inspectingAsset=asset && (asset.kind==="font"?fontCatalogue?.session===identity && (fontCatalogue.faces?.some(face=>face.id===asset.id) || !!authored?.fontUses[asset.id]?.length):
    asset.kind==="splash"?true:asset.kind==="dictionary"?dictionaryAssets(inventory).some(item=>item.path===asset.id):
    Object.hasOwn(asset.kind==="mask"?frontendMasks:frontendImages,asset.id))
  async function inspectAsset(resource:AssetSelection){
    const request=++docs.navigation.current
    if(!(await docs.finishInspection("asset properties")) || request!==docs.navigation.current)return
    setAssetContext({asset:resource,session:identity,navigation:request})
    setInspector("Properties")
  }
  function changeBrowserTab(tab:string){
    if(tab==="Elements"){docs.navigation.current++;setAssetContext(undefined)}
    else setPickerParent(undefined)
    setBrowserTab(tab)
  }
  const [sharedChoice,setSharedChoice]=useState<{owner:string;design:string}>()
  const [newSharedName,setNewSharedName]=useState("")
  const composingNewName=useRef<HTMLInputElement|null>(null)
  const [sharedDraft,setSharedDraft]=useState<{design:string;field:string;value:number|string|Rgba8|null;language?:string}>()
  const [fitZoom,setFitZoom]=useState(0.5)
  const insertionSurface=useRef<HTMLCanvasElement>(null)
  const [presetGesture,setPresetGesture]=useState<PresetGesture>()
  const [appearanceSample,setAppearanceSample]=useState<{identity:string;selection:string;sample:AppearanceSample}|null>(null)
  const [interactionPreviewFor,setInteractionPreviewFor]=useState("")
  const [mapSample,setMapSample]=useState<{identity:string;value:MapSample}>()
  const [mapSave,setMapSave]=useState<{identity:string;value:RadarSnapshot}>()
  const mapLoadRequest=useRef(0)
  useEffect(()=>{mapLoadRequest.current++},[identity])
  function chooseMapSave(){
    const entry=document.createElement("input")
    entry.type="file";entry.accept=".b,.sav"
    const ticket=++mapLoadRequest.current
    entry.onchange=async()=>{
      const file=entry.files?.[0]
      if(!file)return
      try{
        if(file.size>4*1024*1024)throw Error("Choose a Vice City PC save of at most 4 MiB.")
        const value=readMapSave(new Uint8Array(await file.arrayBuffer()),file.name)
        if(ticket===mapLoadRequest.current){setMapSave({identity,value});setMapSample({identity,value:initialMap})}
      }catch(error){if(ticket===mapLoadRequest.current)setMessage(String(error))}
    }
    entry.click()
  }
  const ordinaryFocusOwner=ordinaryHighlight(docs.active)
  const ordinaryInteraction=!!ordinaryFocusOwner && interactionPreviewFor===identity+docs.active
  const sampledGraph=useMemo(()=>interactionPreviewFor===identity+docs.active || docs.active===mainMenu && interactionPreviewFor===identity?
    navigationGraph(docs.screens,docs.owners,authored?.editor,authored?.bindings,authored??undefined):undefined,
    [identity,interactionPreviewFor,docs.active,docs.screens,docs.owners,authored])
  const [sampledArrival,setSampledArrival]=useState<{session:string;screen:string;state:"loaded"|"unloaded";entry?:string}>()
  const [keyboardPreview,setKeyboardPreview]=useState<{session:string;sample:KeyboardSample}>()
  const [outroImageDraft,setOutroImageDraft]=useState<{identity:string;revision:number;value:StageImageRef}>()
  const [skinResourceDraft,setSkinResourceDraft]=useState<{identity:string;revision:number;owner:string;field:SkinResource;value:string}>()
  useEffect(()=>setSkinResourceDraft(undefined),[identity,docs.selected,docs.active,activeShared,map,playing])
  useEffect(()=>setOutroImageDraft(undefined),[identity,docs.selected,docs.active,map,playing])
  const [outroPreview,setOutroPreview]=useState<{session:string;id:string}>()
  const [messagePreview,setMessagePreview]=useState<{session:string;states:PromptSamples}>()
  const [mousePreview,setMousePreview]=useState<{session:string;sample:MouseSample}>()
  const mouseSample=mousePreview?.session===identity?mousePreview.sample:defaultMouseSample
  const [controllerNotice,setControllerNotice]=useState<{session:string;started:number;alpha:number}>()
  const controllerStarted=controllerNotice?.session===identity?controllerNotice.started:undefined
  useEffect(()=>{
    if(controllerStarted===undefined)return
    if(docs.active!==controllerScreen){setControllerNotice(undefined);return}
    const timer=window.setInterval(()=>{
      const alpha=helperFadeAlpha(controllerStarted,performance.now())
      setControllerNotice(current=>current?.started===controllerStarted?
        (alpha===0?undefined:current.alpha===alpha?current:{...current,alpha}):current)
    },11)
    return ()=>window.clearInterval(timer)
  },[identity,docs.active,controllerStarted])
  function restoreControllerDefaults(){
    setMousePreview({session:identity,sample:resetControllerSample(mouseSample)})
    setKeyboardPreview(undefined)
    if(docs.active===controllerScreen)setControllerNotice({session:identity,started:performance.now(),alpha:255})
  }
  const [displayPreview,setDisplayPreview]=useState<{session:string;sample:DisplaySample}>()
  const displaySample=displayPreview?.session===identity?displayPreview.sample:defaultDisplaySample
  const changeDisplaySample=(sample:DisplaySample)=>setDisplayPreview({session:identity,sample})
  const [graphicsPreview,setGraphicsPreview]=useState<{session:string;sample:GraphicsSample}>()
  const graphicsSample=graphicsPreview?.session===identity?graphicsPreview.sample:defaultGraphicsSample
  const changeGraphicsSample=(sample:GraphicsSample)=>setGraphicsPreview({session:identity,sample})
  const [graphicsNow,setGraphicsNow]=useState(0)
  useEffect(()=>{
    if(graphicsSample.restoredAt===undefined)return
    const timer=window.setInterval(()=>{
      const now=performance.now()
      setGraphicsNow(now)
      if(!graphicsHelperAlpha(graphicsSample,now))changeGraphicsSample({...graphicsSample,restoredAt:undefined})
    },11)
    return ()=>window.clearInterval(timer)
  },[identity,graphicsSample])
  const [audioPreview,setAudioPreview]=useState<{session:string;sample:AudioSample}>()
  const audioSample=audioPreview?.session===identity?audioPreview.sample:defaultAudioSample
  const providers=useMemo(()=>settingRegistry(docs.screens),[docs.screens])
  const samples={mouse:mouseSample,display:displaySample,audio:audioSample,graphics:graphicsSample}
  const [legacyPreview,setLegacyPreview]=useState<{session:string;values:Record<string,boolean>}>()
  const legacyValues=legacyPreview?.session===identity?legacyPreview.values:{}
  function providerFor(entry:MenuEntry){
    return boundSetting(entry,authored?.settingBindings??{},providers)
  }
  const inspectedEntry=docs.screen?.entries.find(entry=>entry.id===docs.selected || docs.selected.startsWith(entry.id+"/"))
  const inspectedProvider=inspectedEntry && providerFor(inspectedEntry)
  const inspectedBinding=sourceSetting(inspectedProvider)
  function selectedSettingSample(entry:MenuEntry){
    const provider=providerFor(entry)
    return provider && settingSample(provider,samples)
  }
  function adjustBoundSetting(entry:MenuEntry,input:"select"|1|-1){
    const provider=providerFor(entry)
    if(!provider)return
    adjustSetting(provider,input,samples,{mouse:sample=>setMousePreview({session:identity,sample}),
      display:changeDisplaySample,audio:changeAudioSample,graphics:sample=>{
        if(ordinaryInteraction && docs.active===graphicsScreen && input==="select" && sample.applied["setting.resolution"]!==graphicsSample.applied["setting.resolution"]){
          const next=docs.screen?.entries.find(candidate=>candidate.slot===5)
          if(next)highlightPreview.select(next.id)
        }
        changeGraphicsSample(sample)
      }})
  }
  const changeAudioSample=(sample:AudioSample)=>setAudioPreview({session:identity,sample})
  const [radioNow,setRadioNow]=useState(0)
  const radioValues={...authored?.sharedInherited[radioOwner],...authored?.overrides[radioOwner]} as Record<string,number>
  const radioPitch=radioField(radioValues,"sp.radio.size")+radioField(radioValues,"sp.radio.gap")
  useEffect(()=>{
    const moving=audioSample.radioStarted!==undefined
    const fading=audioSample.helperStarted!==undefined && !!audioSample.helper && audioSample.helper!=="apply"
    if(!moving && !fading)return
    if(docs.active!==audioScreen && docs.active!==displayScreen){changeAudioSample({...audioSample,
      radioStarted:undefined,direction:undefined,helper:undefined,helperStarted:undefined});return}
    const timer=window.setInterval(()=>{
      const now=performance.now()
      setRadioNow(now)
      const settled=moving && radioSettled(audioSample,now,radioPitch),expired=fading && !audioHelperAlpha(audioSample,now)
      if(settled || expired)changeAudioSample({...audioSample,...(settled && {radioStarted:undefined,direction:undefined}),
        ...(expired && {helper:undefined,helperStarted:undefined})})
    },fading?11:18)
    return ()=>window.clearInterval(timer)
  },[identity,docs.active,audioSample,radioPitch])
  const [optionsAudioUnavailableFor,setOptionsAudioUnavailableFor]=useState<string|null>(null)
  const camera=views[docs.active]??fitView
  const [panPreview,setPanPreview]=useState<{view:CanvasView;position:Point}>()
  const paintedCamera=panPreview?.view===camera?{...camera,panX:panPreview.position.x,panY:panPreview.position.y}:camera
  const [sharedSample,setSharedSample]=useState<AppearanceSample>("normal")
  const sharedDefinition=activeShared?authored?.sharedDesigns[activeShared]:undefined
  const selectedShared=authored?.sharedLinks[docs.selected]
  useEffect(()=>{
    setSharedEditing(undefined)
    setSharedManager(undefined)
    setSharedChoice(undefined)
    setNewSharedName("")
    setSharedDraft(undefined)
  },[identity])
  function openShared(design:string){
    setSharedSample("normal")
    setInspector("Properties")
    setSharedDraft(undefined)
    setSharedEditing(previous=>previous?.identity===identity?
      {...previous,design}:{identity,design,screen:docs.active,element:docs.selected,view:camera})
  }
  async function leaveShared(){
    if(sharedEditing && sharedEditing.identity===identity){
      const {screen,element,view}=sharedEditing
      if((screen!==docs.active || element!==docs.selected) && !(await docs.open(screen,element)))return
      const restored={...(views[screen]??view),zoom:view.zoom,panX:view.panX,panY:view.panY}
      setViews(previous=>({...previous,[screen]:restored}))
      void window.studio.camera(identity,screen,restored).catch(error=>setMessage(String(error)))
    }
    setSharedEditing(undefined)
    setSharedDraft(undefined)
  }
  const zoom=camera.zoom??fitZoom
  const slotEntry=slotScreen(docs.active)?docs.screen?.entries.find(entry=>entry.id===docs.selected || entry.id+"/date"===docs.selected):undefined
  const slotIndex=physicalSlot(slotEntry)
  const sourcePromptStates=slotIndex!==undefined?slotSamples:promptStates(docs.active)
  const promptSamples=messagePreview?.session===identity?messagePreview.states:undefined
  const methodState=mouseSample.classic?"classicControls":"standardControls"
  const sourcePromptState=docs.active===keyboardScreen || docs.active===controllerScreen?methodState:
    slotIndex!==undefined && slotEntry?promptSamples?.[slotEntry.id]??"empty":sampledPromptState(docs.active,promptSamples)
  const keyboardMode=sourcePromptState==="classicControls"?"classicControls":"standardControls"
  const keyCell=keyboardCell(docs.selected,keyboardMode)
  const keyState=keyboardFitSample(keyboardPreview?.session===identity?keyboardPreview.sample:defaultKeyboardSample,keyboardMode)
  const keyboardSample=keyboardFocus(keyState,keyCell?.row??keyState.row,keyCell?.column??keyState.column,docs.selected===keyboardScreen+"/back")
  const changeKeySample=(sample:KeyboardSample)=>setKeyboardPreview({session:identity,sample})
  const keyboardInteraction=docs.active===keyboardScreen && interactionPreviewFor===identity+keyboardScreen
  async function interactWithMenu(owner:string){
    if(!sampledGraph || owner.split("/")[0]!==docs.active)return
    const action=authored?.bindings[owner]?.["behavior.action"]
    if(action && isVisualCommand(action)){
      const source=docs.owners.get(registeredVisualCommands[action].sourceOwners[0])?.entry
      if(source)changeDisplaySample(stepDisplaySample(source,displaySample,1))
      return
    }
    const retained=sampledArrival
    const inherited=retained?.session===identity && retained.screen===docs.active?retained.state:undefined
    const root=docs.active==="MENUPAGE_PAUSE_MENU"?"loaded":docs.active==="MENUPAGE_START_MENU"?"unloaded":undefined
    const roots=sampledGraph.nodes.find(node=>node.id===docs.active)?.roots
    const gameState=sourcePromptState==="loaded" || sourcePromptState==="unloaded"?sourcePromptState:
      root??inherited??(roots?.includes("MENUPAGE_PAUSE_MENU") && !roots.includes(mainMenu)?"loaded":"unloaded")
    const state=promptSamples?.[owner]??"empty"
    const slot=state==="occupied" || state==="corrupt"?state:"empty"
    const target=stoppedMenuDestination(sampledGraph,owner,{gameState,slot,audioAvailable:!optionsAudioUnavailable,
      bindingsComplete:!keyboardMissingBinding(keyboardSample,keyboardMode)})
    const destination=docs.screens.find(screen=>screen.id===target)
    if(!destination || !target || !(await docs.open(target)))return
    const back=sampledGraph.edges.some(edge=>edge.owner===owner && edge.target===target && edge.kind==="back")
    setSampledArrival({session:identity,screen:target,state:gameState,entry:stoppedEntryOnArrival(destination,docs.active,back,authored?.bindings)})
    setInteractionPreviewFor(target===mainMenu?identity:identity+target)
    const choices=promptStates(target)
    const sample=choices?.find(item=>item.id===(target==="MENUPAGE_SAVE_OVERWRITE_CONFIRM"?slot:gameState))
    if(sample)setMessagePreview(previous=>({session:identity,states:{...(previous?.session===identity?previous.states:{}),[target]:sample.id}}))
  }
  const briefSamples=useMemo(()=>{
    const samples=new Map<string,BriefSample>()
    if(docs.active===briefsScreen && sourcePromptState==="sampleBriefs"){
      for(const [slot,entry] of sampleBriefs.entries()){
        const sample=briefText(entry,dictionary,english,action=>action==="PED_ANSWER_PHONE"?dictionary.FEC_TAB??english.FEC_TAB:undefined,
          effective?.missionTables,englishMissions)
        if(sample)samples.set(briefMessageOwners[slot],sample)
      }
    }
    return samples
  },[docs.active,sourcePromptState,dictionary,english,effective?.missionTables,englishMissions])
  const selectedBrief=briefSamples.get(docs.selected)
  const selectedSlot=slotIndex!==undefined?{index:slotIndex,...slotSample(sourcePromptState,slotIndex,dictionary,english)}:undefined
  const selectedCaptionOwner=promptCaptionOwner(docs.selected,sourcePromptState)??docs.selected
  const settingLabels=[...settingCaptionLabels(docs.selected),...helperMessages(docs.selected)]
  const helpSelection=helperMessageParents.get(docs.selected)??(helperSourceKey(docs.selected)?docs.selected:undefined)
  const selectedHelperSlot=docs.active===audioScreen || docs.active===controllerScreen?inspectedEntry?.slot:undefined
  const lastHelperSlot=useRef<{identity:string;screen:string;slot:number}|null>(null)
  useEffect(()=>{if(selectedHelperSlot!==undefined)lastHelperSlot.current={identity,screen:docs.active,slot:selectedHelperSlot}},[identity,docs.active,selectedHelperSlot])
  const inspectedHelperSlot=selectedHelperSlot??(lastHelperSlot.current?.identity===identity && lastHelperSlot.current.screen===docs.active?lastHelperSlot.current.slot:0)
  const valueLayoutOwner=[docs.selected,docs.selected+"/value",docs.selected+"/date"].find(id=>Object.hasOwn(valueLayoutSpecs(id),"value.align"))
  const fieldOwner=(field:string|undefined)=>isCaptionField(field)?selectedCaptionOwner:docs.selected
  const selectedStatusKey=docs.selected===docs.active+"/small-message/text"?fileMessageKey(docs.active):undefined
  const selectedPromptKey=selectedStatusKey??promptCaptionContext(selectedCaptionOwner)?.key??(docs.screen && docs.selectedOwner?.entry?.action==="MENUACTION_LABEL" && hasSourcePrompt(docs.screen)?
    promptKey(docs.screen,sourcePromptState):undefined)
  const selectedPrompt=selectedPromptKey?resolveCaption({"text.key":selectedPromptKey},dictionary,english):undefined
  const optionsActive=docs.active===optionsScreen
  const optionsAudioSelected=optionsActive && (docs.selectedOwner?.entry?.action==="MENUACTION_LOADRADIO" || docs.selected===helperOwner(docs.active))
  const optionsAudioUnavailable=optionsAudioUnavailableFor===identity
  const outroActive=docs.active===outroScreen
  const outroSample=outroSamples.find(sample=>outroPreview?.session===identity && sample.id===outroPreview.id)??outroSamples[2]
  const standardMenuActive=hasStandardMenuPreview(docs.screen)
  const hudActive=docs.active===hudScreen
  const hasCanvas=!!name && !navigationOpen && !map && !playing && !busy && !!docs.screen
  function changeView(view:CanvasView){
    if(!hasCanvas) return
    setViews(all=>({...all,[docs.active]:view}))
    window.studio.camera(identity,docs.active,view).catch(e=>setMessage(String(e)))
  }
  const [typed,setTyped]=useState<{identity:string;element:string;field:string;value:number|string|Rgba8;language?:string}|null>(null)
  const selectionIds=selectionBatch?.primary===docs.selected?selectionBatch.ids:[docs.selected]
  const multiple=selectionIds.length>1
  const sortedSelection=[...selectionIds].sort()
  const selectionKey=JSON.stringify(sortedSelection)
  const [colourPreview,setColourPreview]=useState<{identity:string;selection:string;revision:number;design?:string;members:ColourMembers;value:Rgba8}|null>(null)
  const [selectionPreview,setSelectionPreview]=useState<{identity:string;selection:string;field:string;value:number|string|Rgba8|null;revision:number;language?:string}|null>(null)
  useEffect(()=>setSelectionPreview(null),[identity,selectionKey,playing,authored?.revision,captionLanguage])
  const [savingFields,setSavingFields]=useState<(Omit<NonNullable<typeof typed>,"value"> & {value:number|string|Rgba8|null})[]>([])
  const [imageDraft,setImageDraft]=useState<{identity:string;element:string;field:ImageResourceField;value:ImageId|MaskId|null}>()
  useEffect(()=>setTyped(null),[identity,docs.selected,selectedCaptionOwner,map,playing,captionLanguage])
  useEffect(()=>setImageDraft(undefined),[identity,docs.selected,map,playing])
  const draftKey=(field:string)=>{
    const localized=isTranslationField(field)?`${field}@${captionLanguage}`:field
    return isCaptionField(field) && selectedCaptionOwner!==docs.selected?`${selectedCaptionOwner}/${localized}`:localized
  }
  const fieldDrafts={...docs.fieldDrafts}
  for(const field of [...translationFields,"text.key","text.fallback"]){
    fieldDrafts[field]=docs.fieldDrafts[draftKey(field)]??(selectedCaptionOwner===docs.selected &&
      (!isTranslationField(field) || captionLanguage===defaultGameLanguage)?fieldDrafts[field]:undefined)
  }
  function setFieldDraft(field:string,text:string|undefined){
    if(selectedCaptionOwner===docs.selected && isTranslationField(field) && captionLanguage===defaultGameLanguage && docs.fieldDrafts[field]!==undefined)
      docs.setFieldDraft(field,undefined)
    docs.setFieldDraft(draftKey(field),text)
  }
  function captionsFor(state:AuthoredRevision|null){
    const result:Record<string,CaptionValues>={}
    for(const element of Object.keys(state?.captionOriginals??{})){
      result[element]=localizeCaption(state?.captionOverrides[element]??{},state?.localizedCaptions[element],captionLanguage).local
    }
    return result
  }
  // Keep accepted blur edits visible while their journal transactions are in flight.
  function designNumbers(saved:AuthoredRevision|null){
    const numbers={...saved?.overrides}
    for(const [element,fields] of Object.entries(saved?.editor??{})){
      if(fields[aspectLock]===1) numbers[element]={...numbers[element],[aspectLock]:1}
      if(fields[editorVisibility]===0) numbers[element]={...numbers[element],[editorVisibility]:0}
    }
    for(const [element,fields] of Object.entries(saved?.sharedInherited??{})){
      const entries=Object.entries(fields).filter((entry):entry is [string,number]=>typeof entry[1]==="number")
      numbers[element]={...numbers[element],...Object.fromEntries(entries)}
    }
    return numbers
  }
  const committed=designNumbers(authored)
  const originals=authored?.originals
  const imageOriginals=authored?.imageOriginals
  const isHeading=(id:string)=>id===mainHeading || authored?.instances[id]?.source===mainHeading
  const isAuthoredImage=(element:string)=>authored?.instances[element]?.preset==="image"
  const isContainer=(element:string)=>isContainerPreset(authored?.instances[element]?.preset)
  const committedCaptions=captionsFor(authored)
  const committedAppearance={...authored?.appearanceOverrides}
  for(const [element,fields] of Object.entries(inherited??{})){
    const colours=Object.fromEntries(Object.entries(fields).filter(([field,value])=>isAppearanceField(field) && Array.isArray(value)))
    if(Object.keys(colours).length)committedAppearance[element]={...committedAppearance[element],...colours}
  }
  function imagesFor(saved?:AuthoredRevision|null) {
    const images={...saved?.imageOverrides}
    for(const [element,fields] of Object.entries(saved?.sharedInherited??{})){
      const resources=Object.fromEntries(Object.entries(fields).filter(([field])=>isImageResourceField(field)))
      if(Object.keys(resources).length)images[element]={...images[element],...resources}
    }
    return images
  }
  const committedImages=imagesFor(authored)
  function applyNumber(fields:FieldValues,element:string,field:string,value:number,localPlacement=true){
    if(barLayout.owners.includes(element) && Object.hasOwn(barLayout.fields,field)){
      fields[element]=barChange(fields[element],field,value)
      return
    }
    if(localPlacement && field==="layout.placement" && isStandardRow(element)){
      const at=standardRowGeometry(docs.owners.get(element)?.screen,element,fields)
      const limit=elementNumbers(element)
      if(at && limit){
        const {captured,error}=standardPlacementDraft(at,fields[element],value,limit)
        if(!error)fields[element]={...fields[element],...captured,[field]:value}
        return
      }
    }
    const edges=paddingAxisFields(field)
    if(edges.length){
      fields[element]={...fields[element],...Object.fromEntries(edges.map(edge=>[edge,value]))}
      return
    }
    const values=fields[element]
    const peer=lockedDimensionEdit(element,field,value,{...originals?.[element],...values})
    const next={...values,[field]:value,...(peer && {[peer.field]:normalizeAuthoredNumber(peer.value)})}
    if(localPlacement && (values?.[field]??originals?.[element]?.[field])!==value)clearMainMenuRowFlow(next,field)
    fields[element]=next
  }
  for(const pending of savingFields){
    if(pending.identity!==identity || pending.language && pending.language!==captionLanguage) continue
    if(isImageResourceField(pending.field))
      committedImages[pending.element]={...committedImages[pending.element],
        [pending.field]:pending.value as ImageId|MaskId|null}
    else if(typeof pending.value==="number")
      applyNumber(committed,pending.element,pending.field,pending.value)
    else if(typeof pending.value==="string")
      committedCaptions[pending.element]={...committedCaptions[pending.element],[pending.field]:pending.value}
    else if(isAppearanceField(pending.field))
      committedAppearance[pending.element]={...committedAppearance[pending.element],[pending.field]:pending.value}
  }
  const design={...committed}
  const transformPreview=transformDraft?.identity===identity && transformDraft.revision===authored?.revision?transformDraft:undefined
  const motionPreview=motionDraft?.identity===identity && motionDraft.revision===authored?.revision?motionDraft:undefined
  const resizePreview=imageResizeDraft?.identity===identity && imageResizeDraft.revision===authored?.revision?imageResizeDraft:undefined
  const gestureFields=transformPreview?.fields
  const motionPositions=motionPreview?.positions
  const resizeDraft=resizePreview?.element===docs.selected?resizePreview.box:undefined
  function geometryFields(owner:string,proposed:Record<string,number>,saved:AuthoredRevision){
    const numbers=saved===authored?committed:designNumbers(saved)
    const before={...saved.originals[owner],...numbers[owner]}
    const result:Record<string,number>={}
    const at=movable(owner)?mainMenuGeometry(owner,numbers,saved.originals,saved.hierarchy):
      standardRowGeometry(docs.owners.get(owner)?.screen,owner,numbers)
    for(const [field,value] of Object.entries(proposed)){
      const original=field==="layout.x" && at?at.x:field==="layout.y" && at?at.y:before[field]
      if(value!==original && Object.hasOwn(before,field))result[field]=value
    }
    if(at?.placement===PlacementMode.Automatic && ("layout.x" in result || "layout.y" in result)){
      result["layout.placement"]=PlacementMode.Explicit
      result["layout.x"]??=at.x
      result["layout.y"]??=at.y
    }
    return result
  }
  function canvasBoxFields(box:LayoutBox){
    return {"layout.x":box.x,"layout.y":box.y,"layout.width":box.width,"layout.height":box.height}
  }
  // A released gesture keeps the definition and owner it had before the scope changed.
  const pendingShared=transformPreview?transformPreview.shared:resizePreview?resizePreview.shared:motionPreview?.shared
  const pendingDefinition=pendingShared && authored?.sharedDesigns[pendingShared.design]
  const pendingPosition=pendingShared && motionPositions?.[pendingShared.owner]
  const proposedShared=pendingShared && (transformPreview?transformPreview.fields[pendingShared.owner]:
    resizePreview?canvasBoxFields(resizePreview.box):pendingPosition?{"layout.x":pendingPosition.x,"layout.y":pendingPosition.y}:undefined)
  const sharedGeometry=pendingShared && pendingDefinition && proposedShared && authored?.sharedLinks[pendingShared.owner]===pendingShared.design?
    geometryFields(pendingShared.owner,proposedShared,authored):undefined
  if(pendingShared && pendingDefinition && sharedGeometry && authored){
    for(const [owner,designId] of Object.entries(authored.sharedLinks)){
      if(designId!==pendingShared.design || owner===pendingShared.owner && !gestureFields)continue
      const inheritedFields=Object.fromEntries(Object.entries(sharedGeometry).filter(([field])=>
        Object.hasOwn(originals?.[owner]??{},field) && inherits(owner,field,pendingDefinition.kind)))
      design[owner]={...design[owner],...inheritedFields}
    }
  }else if(transformPreview && !transformPreview.shared){
    for(const [element,fields] of Object.entries(transformPreview.fields))design[element]={...design[element],...fields}
  }
  const designAppearance={...committedAppearance}
  const designImages={...committedImages}
  if(colourPreview && colourPreview.identity===identity && colourPreview.design===(activeShared||undefined) && colourPreview.selection===selectionKey &&
      colourPreview.revision===authored?.revision && !playing){
    for(const [id,fields] of Object.entries(colourPreview.members)){
      const colours={...designAppearance[id]}
      for(const field of fields)colours[field]=colourPreview.value
      designAppearance[id]=colours
    }
  }
  const selectionDraft=selectionPreview && selectionPreview.identity===identity && selectionPreview.selection===selectionKey &&
    selectionPreview.revision===authored?.revision && !playing?selectionPreview:null
  if(selectionDraft){
    const {field,value}=selectionDraft
    for(const element of selectionIds){
      if(typeof value==="number")applyNumber(design,element,field,value)
      else if(isImageResourceField(field))designImages[element]={...designImages[element],[stationProperty(element,field)]:value as ImageId|MaskId|null}
      else if(isAppearanceField(field) && Array.isArray(value))designAppearance[element]={...designAppearance[element],[field]:value}
    }
  }
  if(sharedDraft && sharedDraft.design===activeShared && authored){
    const {field,value}=sharedDraft
    for(const [element,designId] of Object.entries(authored.sharedLinks)){
      const edges=paddingAxisFields(field)
      if(edges.length && typeof value==="number"){
        if(designId===activeShared)for(const edge of edges){
          if(Object.hasOwn(originals?.[element]??{},edge) && inherits(element,edge))applyNumber(design,element,edge,value)
        }
        continue
      }
      const target=sharedDefinition?.kind==="image"?sharedImageTarget(element,field):stationProperty(element,field)
      if((target===togglePresentation || isToggleImage(target)) && toggleRow(element)!==element)continue
      if(isValueLayoutField(target) && !Object.hasOwn(originals?.[element]??{},target))continue
      if(!target || (isPaddingField(target) || isHelperInset(target)) && !Object.hasOwn(originals?.[element]??{},target))continue
      if(isMapHeadingField(target) && element!==mapLegendHeading)continue
      if(isRadioRootField(target) && element!==radioOwner)continue
      const resource=isImageResourceField(target)
      const local=resource?authored.imageOverrides[element]:typeof value==="number"?authored.overrides[element]:authored.appearanceOverrides[element]
      if(field===textColour && !authored.appearanceOriginals[element]?.[textColour] ||
          (field===surfaceOpacity || isSharedCaptionLayoutField(field)) && !Object.hasOwn(originals?.[element]??{},field))continue
      if(isCaptionEffect(field) && !(isAppearanceField(field)?authored.appearanceOriginals[element]?.[field] ||
          captionEffectColours.some(item=>fieldState(field,item.field) && authored.appearanceOriginals[element]?.[item.field] &&
            (mainMenuInteractionOwner(element,authored.instances[element]?.preset) || element===mainHeading || authored.instances[element]?.preset==="text")):
          Object.hasOwn(originals?.[element]??{},field)))continue
      if((field==="layout.width" || field==="layout.height" || field==="layout.sizing") && originals?.[element]?.["layout.sizing"]===undefined)continue
      if((field==="layout.x" || field==="layout.y" || field==="layout.placement" || isTransformField(field) || isImageSizeLimit(field)) && !Object.hasOwn(originals?.[element]??{},field))continue
      if(isLayoutConstraint(field) && !elementNumbers(element,authored?.instances[element]?.preset)?.[field])continue
      if(designId===activeShared && !Object.hasOwn(local??{},target) && !authored.sharedBaseline[element]?.includes(target) &&
          (sharedDefinition?.kind!=="button-caption" || !isButtonArtworkField(field) || mainMenuInteractionOwner(element,authored.instances[element]?.preset))){
        if(resource){
          const draft:ImageResourceValues={...designImages[element],[target]:value as ImageId|MaskId|null}
          if(field==="image.source" && value===null)delete draft[target as ImageResourceField]
          designImages[element]=draft
        }
        else if(typeof value==="number")applyNumber(design,element,target,value,false)
        else if(isAppearanceField(target) && Array.isArray(value))
          designAppearance[element]={...designAppearance[element],[target]:value}
      }
    }
  }
  const designCaptions={...committedCaptions}
  if(selectionDraft?.language===captionLanguage && isCaptionWordingField(selectionDraft.field) && typeof selectionDraft.value==="string"){
    for(const element of selectionIds)designCaptions[element]={...designCaptions[element],[selectionDraft.field]:selectionDraft.value}
  }
  if(sharedDraft && sharedDraft.design===activeShared && sharedDraft.language===captionLanguage &&
      isCaptionWordingField(sharedDraft.field) && typeof sharedDraft.value==="string"){
    for(const [element,design] of Object.entries(authored?.sharedLinks??{})){
      if(design===activeShared && authored?.captionOriginals[element] && inherits(element,sharedDraft.field))
        designCaptions[element]={...designCaptions[element],[sharedDraft.field]:sharedDraft.value}
    }
  }
  if(imageDraft?.identity===identity && imageDraft.element===docs.selected)
    designImages[imageDraft.element]={...designImages[imageDraft.element],[imageDraft.field]:imageDraft.value}
  if(!multiple && typed?.identity===identity && (typed.element===fieldOwner(typed.field) || settingLabels.some(label=>label.owner===typed.element) ||
    isValueLayoutField(typed.field) && typed.element===valueLayoutOwner) && (!typed.language || typed.language===captionLanguage)){
    if(typeof typed.value==="number")
      applyNumber(design,typed.element,typed.field,typed.value)
    else if(typeof typed.value==="string")
      designCaptions[typed.element]={...designCaptions[typed.element],[typed.field]:typed.value}
    else if(isAppearanceField(typed.field))
      designAppearance[typed.element]={...designAppearance[typed.element],[typed.field]:typed.value}
  }
  const selectedGeometry=originals && movable(docs.selected)?{
    ...mainMenuGeometry(docs.selected,gestureFields || sharedGeometry?design:committed,originals,authored?.hierarchy),...motionPositions?.[docs.selected],...(resizeDraft && {x:resizeDraft.x,y:resizeDraft.y}),
  }:standardRowGeometry(docs.screen,docs.selected,design)
  const originalGeometry=originals && movable(docs.selected)?mainMenuGeometry(docs.selected,{},originals):standardRowGeometry(docs.screen,docs.selected)
  const logo=originals && mainMenuGeometry(mainLogo,design,originals,authored?.hierarchy)
  const paintValue=(id:string,field:string)=>design[id]?.[field]??originals?.[id]?.[field]
  const mainMenuDesign=hasCanvas && docs.active==="MENUPAGE_START_MENU"
  const screenLayout=originals && mainMenuLayout(design,originals)
  const validateRowLayout=originals && docs.selectedOwner?.entry && mainMenuDesign?
    (field:string,value:number)=>{
      const proposed={...committed}
      applyNumber(proposed,docs.selected,field,value)
      return mainMenuLayoutError(proposed,originals,authored?.hierarchy)
    }:
    isStandardRow(docs.selected)?(field:string,value:number)=>{
      const at=standardRowGeometry(docs.screen,docs.selected,committed),limits=elementNumbers(docs.selected)
      const capture=at && limits && field==="layout.placement"?standardPlacementDraft(at,committed[docs.selected],value,limits):undefined
      return capture?.error??standardMenuLayoutError(docs.screen,{...committed,
        [docs.selected]:{...committed[docs.selected],...capture?.captured,[field]:value}})
    }:undefined
  const interactionPreview=mainMenuDesign && interactionPreviewFor===identity
  const placementContext=JSON.stringify([identity,docs.active,docs.selected,docs.navigation.current,authored?.revision,
    docs.previewSize,zoom,camera.panX,camera.panY,game.saved,browserTab,navigationOpen,activeShared,interactionPreview,map,playing,busy])
  const placementEnabled=hasCanvas && camera.tool!=="pan" && !navigationOpen && !activeShared && !interactionPreview && !map && !playing && !busy && !!availableLanguage
  useEffect(()=>{
    if(!presetGesture)return
    const cancel=()=>setPresetGesture(undefined)
    if(!placementEnabled || presetGesture.context!==placementContext){cancel();return}
    window.addEventListener("blur",cancel)
    window.addEventListener("dragend",cancel)
    return ()=>{window.removeEventListener("blur",cancel);window.removeEventListener("dragend",cancel)}
  },[presetGesture,placementContext,placementEnabled])
  const presetTransport:PresetTransport|undefined=placementEnabled?{
    start(data,source){
      const surface=insertionSurface.current
      if(!surface || !authored)return false
      const definition=source.sharedDesign?authored.sharedDesigns[source.sharedDesign]:undefined
      const fields=definition?.kind==="caption" || definition?.kind==="button-caption" || definition?.kind==="image"?definition.fields:undefined
      const token=crypto.randomUUID()
      data.setData(presetDragFormat,token)
      data.effectAllowed="copy"
      setPresetGesture({...source,context:placementContext,token,surface,viewport:placementViewport(surface),
        constraintX:typeof fields?.[layoutConstraintX]==="number"?fields[layoutConstraintX]:0,
        constraintY:typeof fields?.[layoutConstraintY]==="number"?fields[layoutConstraintY]:0,consumed:false})
      return true
    },
    end:()=>setPresetGesture(undefined),
  }:undefined
  const backdropPreview=useBackdropPreview(identity,mainMenuDesign,
    paintValue(mainBackdrop,fadeIncrement)??backdropMotionNumbers[fadeIncrement].original,
    paintValue(mainBackdrop,fadeThreshold)??backdropMotionNumbers[fadeThreshold].original)
  const {alpha:backdropAlpha,previous:previousScreen,seed:backdropSeed,tickAt:backdropTick}=backdropPreview.preview
  const menuSettled=backdropAlpha===255
  const interactionFor=(element:string)=>interactionReferences(
    authored?.interactionOriginals[element],authored?.interactionOverrides[element])
  const conditionFor=(id:string)=>id===mainCursor?authored?.cursorCondition:interactionFor(id)[runtimeCondition]
  function conditionInspector(id:string){
    const owner=docs.owners.get(id)
    if(owner?.screen?.id!==mainMenu || owner.kind==="screen")return
    return {value:conditionFor(id)??null,local:id===mainCursor?!!authored?.cursorCondition:
      Object.hasOwn(authored?.interactionOverrides[id]??{},runtimeCondition)}
  }
  function hiddenInDesign(id:string){
    if(authored?.hierarchy.removed?.includes(id))return true
    let owner:string|undefined=id
    while(owner){
      if(paintValue(owner,editorVisibility)===0 || paintValue(owner,runtimeVisibility)===0)return true
      // The Button predicate guards its Action and selects its disabled appearance.
      // A visual owner's predicate restricts its own draw and every descendant.
      if(!menuSettled && !mainMenuInteractionOwner(owner,authored?.instances[owner]?.preset) &&
          conditionFor(owner)===settledMenuCondition)return true
      owner=docs.owners.get(owner)?.parent
    }
    return false
  }
  const interactionOwners=new Set(authored?.focusOrder)
  for(const owner of docs.owners.values()){
    if(owner.screen?.id===mainMenu && canAssignMenuNavigation(owner.id,owner.instance))interactionOwners.add(owner.id)
  }
  const rowInteraction=new Map([...interactionOwners].map(id=>{
    const permission=mainMenuRowPermission(id,design,originals??{})
    const owner=docs.owners.get(id)
    const bound=!!owner && !!effectiveMenuAction(owner,authored?.bindings[id])
    const guard=interactionFor(id)[runtimeCondition]===settledMenuCondition && !menuSettled
    const shown=permission.visible && !hiddenInDesign(id)
    const hiddenByParent=authored && hierarchyAncestors(id,screenHierarchy(authored.hierarchy,id.split("/",1)[0])?.parents??{}).some(parent=>paintValue(parent,runtimeVisibility)===0)
    const usable=permission.visible && !hiddenByParent && permission.enabled && bound
    return [id,{...permission,bound,shown,usable,guard}] as const
  }))
  const eligible=new Set([...rowInteraction].filter(([,row])=>row.usable && row.focusable).map(([id])=>id))
  const order=authored?.focusOrder??[]
  const [orderDraft,setOrderDraft]=useState<{field:typeof focusOrder|"core.order";ids:string[];selection:string;index:number;revision:number;identity:string}>()
  const previewRank=(field:typeof focusOrder|"core.order",index:number|null)=>setOrderDraft(index===null || !authored?undefined:
    {field,ids:selectionIds,selection:selectionKey,index,identity,revision:authored.revision})
  const activeRank=orderDraft?.identity===identity && orderDraft.selection===selectionKey && orderDraft.revision===authored?.revision?orderDraft:undefined
  const focusDraft=typed?.identity===identity && typed.field===focusOrder?
    typed:savingFields.filter(edit=>edit.identity===identity && edit.field===focusOrder).at(-1)
  const previewOrder=activeRank?.field===focusOrder?previewSelectionFocusOrder(order,activeRank.ids,activeRank.index,eligible):
    previewFocusOrder(order,focusDraft?.element??"",
    typeof focusDraft?.value==="number"?focusDraft.value:undefined,eligible)
  const preferredFocus=interactionFor(mainMenu)[focusInitial]
  const selectedInteraction=rowInteraction.get(docs.selected)
  const focusOwners=[...docs.owners.values()].filter(owner=>rowInteraction.has(owner.id))
  const focusNameCounts=new Map<string,number>()
  const focusNameIndices=new Map<string,number>()
  for(const owner of focusOwners)focusNameCounts.set(owner.label,(focusNameCounts.get(owner.label)??0)+1)
  const focusChoices=focusOwners.map(({id,label})=>{
    const index=(focusNameIndices.get(label)??0)+1
    focusNameIndices.set(label,index)
    return {id,label:focusNameCounts.get(label)===1?label:`${label} (${formatStudioNumber(index)})`,eligible:eligible.has(id)}
  })
  const interactionInspector=(docs.selected===mainMenu || selectedInteraction)?{
    row:selectedInteraction, choices:focusChoices, order:order.filter(id=>eligible.has(id)),
    local:authored?.interactionOverrides[docs.selected], values:interactionFor(docs.selected),
    ordered:authored?.focusOrderOverrides.includes(docs.selected)??false,
  }:undefined
  const authoredBackdropStyle=paintValue(mainBackdrop,motionStyle)
  const backdropSample=useDesignBackdrop(identity,mainMenuDesign,previousScreen,backdropSeed,
    paintValue(mainBackdrop,targetSpan)??backdropMotionNumbers[targetSpan].original,
    motionStyles.find(option=>option.value===authoredBackdropStyle)?.value??0,backdropAlpha,backdropTick,screenLayout?.clearBorders)
  const previousCaptionScreen=backdropPreviousScreens.find(option=>option.value===backdropSample?.previous)?.screen
  const opacity=(id:string)=>paintValue(id,surfaceOpacity)??1
  const imageVisible=(id:string)=>!hiddenInDesign(id) && paintValue(id,runtimeVisibility)!==0
  const colourValue=(id:string,field:AppearanceField)=>
    designAppearance[id]?.[field]??authored?.appearanceOriginals[id]?.[field]
  const surfaceStroke=(id:string)=>{
    const width=design[id]?.["surface.borderWidth"]??(authoredInstance(id)?originals?.[id]?.["surface.borderWidth"]??1:1)
    if(paintValue(id,"surface.border")!==1 || width===0) return undefined
    return {width,style:paintValue(id,"surface.borderStyle")??0,position:paintValue(id,"surface.strokePosition")??0,
      colour:colourValue(id,"surface.borderColor")!}
  }
  const cornerRadius=(id:string)=>rectangleRadius(paintValue(id,surfaceCorner)===1,paintValue(id,surfaceRadius)??0,{...originals?.[id],...design[id]})
  const minimumRadius=(id:string)=>requiredRadius(paintValue(id,surfaceCorner)===1,paintValue(id,surfaceRadius)??0,{...originals?.[id],...design[id]})
  const selectedImage=(id:string,images:Record<string,ImageResourceValues>)=>resolveImage(id,images[id],imageOriginals?.[id])
  const cropFor=(id:string,fields:FieldValues,images:Record<string,ImageResourceValues>)=>
    imageCrop(id,selectedImage(id,images)?.image,fields[id],originals?.[id],imageOriginals?.[id])
  const imageTransform=(id:string)=>imageTransformFor({...originals?.[id],...design[id]})
  const imageLayout=(id:string):ImageLayout=>{
    const mode=paintValue(id,"surface.fill")
    const fill=mode?colourValue(id,"surface.color"):undefined
    const texture=mode===2?({...imageOriginals?.[id],...designImages[id]})[frameTexture] as ImageId|null:undefined
    const radius=cornerRadius(id), stroke=surfaceStroke(id)
    const fit=paintValue(id,imageFit)??stockImageLayout.fit
    const uvBias=authoredInstance(id)?0:spriteUvBias
    const uvs=frameUvFields.some(field=>Object.hasOwn(design[id]??{},field))
      ?frameUvs(spriteUvValues(originals?.[id]??{},design[id],fit===ImageFit.Tile?uvBias:0)):undefined
    const mapped=uvs??(isAuthoredImage(id) && frameUvFields.some(field=>originals?.[id]?.[field]!==spriteUvNumbers[field].original-spriteUvBias)
      ?frameUvs(spriteUvValues(originals?.[id]??{},design[id]??{},0)):undefined)
    return {
      fit,uvs:mapped,uvBias,visible:imageVisible(id),
      alignX:paintValue(id,imageAlignX)??stockImageLayout.alignX,
      alignY:paintValue(id,imageAlignY)??stockImageLayout.alignY,
      address:paintValue(id,textureAddress)??stockImageLayout.address,
      filter:paintValue(id,textureFilter)??stockImageLayout.filter,
      crop:cropFor(id,design,designImages),
      tint:colourValue(id,imageTint),
      transform:imageTransform(id),overflow:paintValue(id,imageOverflow) as ImageOverflow|undefined,
      surface:fill || radius || stroke?{fill,radius,stroke,background:texture?{image:texture,mask:null}:undefined}:undefined,
    }
  }
  const [cursorPreview,setCursorPreview]=useState<{identity:string;sample:CursorSample;pointer:Point|null}>()
  const cursorSample=cursorPreview?.identity===identity?cursorPreview.sample:"off"
  const samplePointer=cursorSample==="pointer"?cursorPreview?.pointer??null:cursorSample==="off"?null:
    {x:Math.floor(preview.width/2),y:Math.floor(preview.height/3)}
  function selectCursorSample(sample:CursorSample) {
    setCursorPreview({identity,sample,pointer:null})
  }
  function sampleCanvasPointer(pointer:Point|null) {
    setCursorPreview(current=>{
      if(current?.identity!==identity || current.sample!=="pointer")return current
      if(current.pointer?.x===pointer?.x && current.pointer?.y===pointer?.y)return current
      return {...current,pointer}
    })
  }
  const spriteTint=colourValue(mainCursorSprite,cursorTint), cursorShade=colourValue(mainCursorShadow,cursorShadowTint)
  const spriteLayout=imageLayout(mainCursorSprite)
  const cursor:CursorAppearance|undefined=originals?.[mainCursor] && spriteTint && cursorShade?{
    pointer:mainMenuDesign?samplePointer:null,
    shown:mainMenuDesign && !hiddenInDesign(mainCursor) && !!samplePointer && cursorSample!=="keyboard" && paintValue(mainCursor,cursorVisible)===1,
    size:{width:paintValue(mainCursor,cursorWidth)!,height:paintValue(mainCursor,cursorHeight)!},
    hotspot:{x:paintValue(mainCursor,cursorHotspotX)!,y:paintValue(mainCursor,cursorHotspotY)!},
    offset:{x:paintValue(mainCursorShadow,cursorShadowX)!,y:paintValue(mainCursorShadow,cursorShadowY)!},
    resource:resolveImage(mainCursorSprite,designImages[mainCursorSprite])!,
    sprite:{tint:spriteTint,opacity:opacity(mainCursorSprite),layout:spriteLayout},
    shadow:{tint:cursorShade,opacity:opacity(mainCursorShadow),layout:{...spriteLayout,surface:undefined,
      visible:imageVisible(mainCursorShadow),transform:imageTransform(mainCursorShadow)}},
  }:undefined
  const frameTint=colourValue(mainBackdrop,"sp.backdrop.frameTint")
  const moveIncrement="sp.highlight.step",moveThreshold="sp.highlight.interval"
  const [highlightReadout,setHighlightReadout]=useState<{identity:string;value:HighlightReadout}>()
  const [focusClips,setFocusClips]=useState<{identity:string;ids:readonly string[]}>()
  const clippedFocus=focusClips?.identity===identity?focusClips.ids:[]
  const inspectFocusClips=useCallback((ids:readonly string[])=>{
    setFocusClips(previous=>previous?.identity===identity && previous.ids.length===ids.length &&
      ids.every((id,i)=>id===previous.ids[i])?previous:{identity,ids})
  },[identity])
  const inspectHighlight=useCallback((value:HighlightReadout|undefined)=>{
    setHighlightReadout(previous=>{
      if(!value) return previous?.identity===identity?undefined:previous
      if(previous?.identity===identity && value.entry===previous.value.entry && value.label===previous.value.label && value.phase===previous.value.phase &&
        value.bounds.every((coordinate,index)=>coordinate===previous.value.bounds[index])) return previous
      return {identity,value}
    })
  },[identity])
  const polygonTexture=(id:string)=>{
    const image=designImages[id]?.[frameTexture] as ImageId|null|undefined
    if(paintValue(id,"surface.fill")!==2 || !image) return undefined
    return {selection:{image,mask:null},uvs:frameUvs({...originals?.[id],...design[id]}),
      linear:paintValue(id,textureFilter)===TextureFilter.Linear,wrap:paintValue(id,textureAddress)===TextureAddress.Wrap}
  }
  const focusOwner=ordinaryFocusOwner??mainHighlight,shadowOwner=focusOwner+"/shadow"
  const shadowColour=colourValue(shadowOwner,highlightShadowColour)
  const shadow=!hiddenInDesign(shadowOwner) && paintValue(shadowOwner,highlightEnabledShadow)===1 && shadowColour?{
    x:paintValue(shadowOwner,highlightShadowOffset[0])!,
    y:paintValue(shadowOwner,highlightShadowOffset[1])!,colour:shadowColour,
  }:undefined
  const selectionFill=colourValue(focusOwner,highlightFill)
  function frameFill(mode:number|undefined,appearance:AppearanceValues|undefined,tint:Rgba8){
    return mode===0?null:appearance?.["surface.color"]??(mode===2?[255,255,255,255] as const:tint)
  }
  const frames=originals && mainFrames.map(id=>{
    const origin=framePoints(originals[id])
    const offsets=framePoints({...originals[id],...design[id]}).map(([x,y],index):FramePoint=>
      [x-origin[index][0],y-origin[index][1]])
    const mode=paintValue(id,"surface.fill")
    const fill=frameFill(mode,designAppearance[id],frameTint!)
    const corners=frameCorners.map(corner=>designAppearance[id]?.[frameCornerColour(corner)])
    const colours=fill && corners.some(Boolean)?corners.map(colour=>colour??fill):undefined
    return {offsets,fill,colours,stroke:surfaceStroke(id),texture:polygonTexture(id),transform:imageTransform(id)}
  })
  const content=useDesignContent(identity,docs.screen,preview)
  const fontStatus=(id?:FontFaceId)=>id && loadedFonts?.session===identity?loadedFonts.faces.get(id):undefined
  function fontHandle(id?:FontFaceId) {
    const face=fontStatus(id)
    return typeof face==="number"?face:id?null:undefined
  }
  const previousDocument=mainMenuDesign?docs.screens.find(screen=>screen.id===previousCaptionScreen):undefined
  const skinResources={...authored?.skinResources}
  if(skinResourceDraft?.identity===identity && skinResourceDraft.revision===authored?.revision && skinResourceDraft.owner===docs.selected){
    skinResources[docs.selected]={...skinResources[docs.selected],[skinResourceDraft.field]:skinResourceDraft.value}
  }
  if(sharedDraft && activeShared===sharedDraft.design && isSkinResource(sharedDraft.field) && typeof sharedDraft.value==="string"){
    for(const [owner,design] of Object.entries(authored?.sharedLinks??{})){
      if(design===activeShared && inherits(owner,sharedDraft.field))skinResources[owner]={...skinResources[owner],[sharedDraft.field]:sharedDraft.value}
    }
  }
  const skins=useSkinPreview(identity,hasCanvas && docs.active===skinScreen,skinListValue(design[skinLayout.list],"sp.skin.rows"),skinResources)
  const sessionMap=mapSample?.identity===identity?mapSample.value:initialMap
  const gameMap:GameMapPreview|undefined=docs.active===mapScreen?{
    sample:sessionMap,view:mapView(preview.width,preview.height,design[mapOwner],sessionMap),
    snapshot:mapSave?.identity===identity?mapSave.value:{name:"Stadium",player:{...stadiumPoint,z:0},traces:[]},
    tiles:mapLayout.tiles.map(id=>{
      const owner=tileOwner(id)
      return {id,image:selectedImage(owner,designImages)!,layout:imageLayout(owner),
        opacity:paintValue(owner,surfaceOpacity)??1,filter:design[owner]?.["image.filter"]}
    }),legend:!!displaySample["setting.mapLegend"],interact:interactionPreviewFor===identity+mapScreen,
    change:value=>setMapSample({identity,value}),toggleLegend:()=>changeDisplaySample({...displaySample,"setting.mapLegend":displaySample["setting.mapLegend"]?0:1}),
    back:()=>void interactWithMenu(mapScreen+"/entry/0")
  }:undefined
  const previousPromptState=previousDocument && (previousDocument.id===controllerScreen || previousDocument.id===keyboardScreen?
    methodState:sampledPromptState(previousDocument.id,promptSamples))
  const standardDocument=standardMenuActive?docs.screen:previousDocument
  const documentHelper=standardDocument && helperOwner(standardDocument.id)
  const standardType=Object.fromEntries((standardDocument?
    [standardDocument.id+"/heading",...standardDocument.entries.map(row=>row.id),...(documentHelper?[documentHelper]:[]),...(legacyScreens.has(standardDocument.id)?legacyValueParts(standardDocument.id).map(part=>standardDocument.id+"/"+part.path):standardDocument.id===mapScreen?mapTextOwners:standardDocument.id===keyboardScreen?keyboardTextOwners:standardDocument.id===skinScreen?skinTextOwners:standardDocument.id===displayScreen?displayValueOwners:standardDocument.id===graphicsScreen?graphicsValueOwners:standardDocument.id===audioScreen?audioValueOwners:standardDocument.id===mouseScreen?mouseValueOwners:
      standardDocument.id===briefsScreen?briefMessageOwners:standardDocument.id===statsScreen?statisticTextOwners:slotScreen(standardDocument.id)?standardDocument.entries.filter(row=>physicalSlot(row)!==undefined).map(row=>row.id+"/date"):[]),...(fileMessageKey(standardDocument.id)?[standardDocument.id+"/small-message/text"]:[])]:[]).map(id=>{
    const resource=promptCaptionOwner(id,standardMenuActive?sourcePromptState:previousPromptState)??id
    const settingEntry=standardDocument?.entries.find(entry=>entry.id===id)
    const reference=fontOverrides?.[id],status=fontStatus(reference)
    const measured=settingSliders.has(id) && design[id]?.["layout.sizing"]===SizingMode.Fixed?measureSettingSlider(id,design,designCaptions):undefined
    const fixed=measured && {x:measured.x,y:measured.y,width:design[id]?.["layout.width"]??originals?.[id]["layout.width"]??measured.width,
      height:design[id]?.["layout.height"]??originals?.[id]["layout.height"]??measured.height,clip:(design[id]?.[imageOverflow]??originals?.[id][imageOverflow])===ImageOverflow.Clip}
    const colour=designAppearance[id]?.[textColour]??authored?.appearanceOriginals[id]?.[textColour]
    const localColour=designAppearance[id]?.[textColour]
    return [id,{colour:colour && colourHex(colour),localColour:localColour && colourHex(localColour),size:design[id]?.[textSize]??originals?.[id]?.[textSize]??defaultMenuFontSize,
      rightInset:design[id]?.["sp.helper.right"],bottomInset:design[id]?.["sp.helper.bottom"],fixed,
      setting:settingEntry && (legacyFlag(settingEntry)?{
        key:legacyValues[settingEntry.id]?"FEM_ON":"FEM_OFF",text:undefined,progress:undefined,graphics:undefined,
        disabled:false,adjustable:false,repeatArrow:false,
      }:selectedSettingSample(settingEntry)),
      brief:briefSamples.get(id),
      valueAlign:design[id]?.["value.align"],valueGap:design[id]?.["value.gap"],
      toggle:toggleRow(id)===id?{mode:design[id]?.[togglePresentation]??0,
        checkedImage:designImages[id]?.["toggle.checkedImage"] as ImageId|null|undefined,
        uncheckedImage:designImages[id]?.["toggle.uncheckedImage"] as ImageId|null|undefined}:undefined,
      optionCaptions:id.endsWith("/value") || id===documentHelper?Object.fromEntries(
        (id===documentHelper?helperMessages(id):settingCaptionLabels(id)).map(part=>[part.key,caption(part.owner,designCaptions[part.owner])])):undefined,
      face:fontHandle(reference),pending:!!reference && status===undefined,
      caption:authored?.captionOriginals[resource]?caption(resource,designCaptions[resource]):undefined}]
  }))
  const rowSelection=movable(docs.selected) && docs.selected!==mainLogo && docs.selected!==mainBackdrop && docs.selected!==mainBackground && !isHeading(docs.selected) && !isContainer(docs.selected) && !isAuthoredImage(docs.selected)
    ?docs.selected:undefined
  const buttonSelection=rowSelection && mainMenuInteractionOwner(rowSelection,authored?.instances[rowSelection]?.preset)?rowSelection:undefined
  const boundVisual=(id:string)=>!!rowInteraction.get(id)?.bound && (id===mainLogo || id===mainHeading ||
    authored?.instances[id]?.preset==="image" || authored?.instances[id]?.preset==="text")
  const stateOwner=(id:string)=>mainMenuInteractionOwner(id,authored?.instances[id]?.preset) || boundVisual(id)
  const sampleSelection=selectionIds.every(stateOwner)?selectionIds:stateOwner(docs.selected)?[docs.selected]:[]
  const activeSample=appearanceSample?.identity===identity && appearanceSample.selection===selectionKey?appearanceSample.sample:"normal"
  const sampleFor=(element:string)=>sampleSelection.includes(element)?activeSample:"normal"
  function visualStates(id:string,focused?:string,hovered?:string,pressed?:string):readonly AppearanceState[]{
    if(!stateOwner(id))return []
    const row=rowInteraction.get(id)
    const disabled=!!row && (!row.enabled || row.bound && row.guard)
    if(!interactionPreview)return sampleLayers(disabled?"disabled":sampleFor(id))
    return [...(focused===id?["selected","focused"] as const:[]),...(hovered===id?["hovered"] as const:[]),
      ...(pressed===id?["pressed"] as const:[]),...(disabled?["disabled"] as const:[])]
  }
  const resolvedFace=(element:string,sample=sampleFor(element))=>
    resolveSampleField(fontOverrides?.[element],textFace,stateFonts?.[element],sample,originalStateFonts?.[element])
  const resolvedSize=(element:string,fields:FieldValues,sample=sampleFor(element))=>
    resolveSampleField(defaultMenuFontSize,textSize,fields[element],sample,originals?.[element])
  const exactFont=(element:string)=>fontHandle(resolvedFace(element))
  function caption(element:string,values?:CaptionValues & {fallbackWording?:CaptionFallback}) {
    const effectiveValues={...authored?.captionOriginals[element],...values}
    const field=captionContent(effectiveValues["text.mode"])
    const translation=values && field && !Object.hasOwn(values,field)
      ? values.fallbackWording??localizeCaption(authored?.captionOverrides[element]??{},authored?.localizedCaptions[element],captionLanguage).fallback()
      : undefined
    return resolveCaption(effectiveValues,dictionary,english,translation,studioResources)
  }
  function measureSettingSlider(id:string,fields:FieldValues,captions:Record<string,CaptionValues>,face=fontOverrides?.[id],images=designImages){
    const screen=docs.owners.get(id)?.screen
    const position=standardRowGeometry(screen,id,fields),stock=standardRowGeometry(screen,id)
    const source=originals?.[id]
    const activeFace=fontHandle(face),originalFace=fontHandle(originalFonts?.[id])
    if(!settingSliders.has(id) || !position || !stock || !source || !content?.measure || !content.meter ||
        face && activeFace==null || originalFonts?.[id] && originalFace==null)return
    const activeText=caption(id,captions[id]),stockText=caption(id)
    if(activeText.unavailable || stockText.unavailable)return
    const measure=content.measure
    const label=measure(activeText.lines,"row",fields[id]?.[textSize]??source[textSize],activeFace,0.6)
    const originalLabel=measure(stockText.lines,"row",source[textSize],originalFace,0.6)
    const box=displaySliderBox(content.meter,position,label,fields[id+"/bars"],images[id+"/bars"])
    const original=displaySliderBox(content.meter,stock,originalLabel)
    return {...box,originalWidth:original.width,originalHeight:original.height}
  }
  function displayExtent(id:string,fields:FieldValues,captions:Record<string,CaptionValues>){
    const source=originals?.[id]
    if(!source || !settingSliders.has(id))return
    const sizing:SizingMode=fields[id]?.["layout.sizing"]??source["layout.sizing"]
    if(sizing===SizingMode.Fixed)return {sizing,width:fields[id]?.["layout.width"]??source["layout.width"],
      height:fields[id]?.["layout.height"]??source["layout.height"]}
    const box=measureSettingSlider(id,fields,captions)
    if(box)return {sizing,width:box.width,height:box.height}
  }
  function currentScreenDictionaries(){
    const languages=new Set<string>()
    if(!docs.screen || !authored)return languages
    function include(resolved:ReturnType<typeof resolveCaption>){
      if(resolved.mode!=="gxt" || resolved.unavailable || studioResources.has(resolved.key))return
      const language=resolved.usedEnglishFallback?defaultGameLanguage:captionLanguage
      const installed=inventory.languages.find(item=>item.normalizedId===language)
      if(installed && Object.hasOwn(installed.strings,resolved.key))languages.add(language)
    }
    const registered=new Set<string>()
    for(const id of Object.keys(authored.captionOriginals)){
      const root=id.split("/caption/")[0]
      if(docs.owners.get(root)?.screen?.id!==docs.active)continue
      include(caption(id,committedCaptions[id]))
      registered.add(root)
    }
    const source=(owner:string,key:string)=>{
      if(key && !registered.has(owner))include(resolveCaption({"text.key":key},dictionary,english))
    }
    source(docs.active+"/heading",docs.screen.titleKey)
    for(const row of docs.screen.entries){
      source(row.id,row.captionKey)
      const settingKey=selectedSettingSample(row)?.key
      if(settingKey && !Object.hasOwn(authored.captionOriginals,row.id+"/value/caption/"+settingKey))
        include(resolveCaption({"text.key":settingKey},dictionary,english))
    }
    for(const sample of briefSamples.values())languages.add(sample.usedEnglishFallback?defaultGameLanguage:captionLanguage)
    if(hudActive)for(const [id,sample] of hudBankOwners)source(id,sample.key)
    return languages
  }
  const inspectedSample=inspectedProvider && settingSample(inspectedProvider,samples)
  const assignedSetting=inspectedEntry && inspectedProvider && inspectedBinding && inspectedSample?{
    ...inspectedBinding,entry:inspectedProvider,sample:inspectedSample,reassigned:inspectedProvider.id!==inspectedEntry.id,
    optionText:(value:string)=>value.startsWith("FE")?standardType[inspectedEntry.id+"/value"]?.optionCaptions?.[value]?.text??
      resolveCaption({"text.key":value},dictionary,english).text:value,
    text:inspectedEntry.action==="MENUACTION_CTRLMETHOD" && inspectedBinding.id==="setting.controlMethod"?
      standardType[inspectedEntry.id]?.caption?.text:inspectedSample.key?standardType[inspectedEntry.id+"/value"]?.optionCaptions?.[inspectedSample.key]?.text??
      resolveCaption({"text.key":inspectedSample.key},dictionary,english).text:inspectedSample.text,
    adjust:(input:"select"|1|-1)=>adjustBoundSetting(inspectedEntry,input)
  }:undefined
  const settingRow=docs.screen?.entries.find(entry=>docs.selected===entry.id+"/value" || docs.selected.startsWith(entry.id+"/value/caption/"))
  const audioLabel=settingRow && selectedSettingSample(settingRow)
  const activeOptionKey=settingRow && legacyFlag(settingRow)?(legacyValues[settingRow.id]?"FEM_ON":"FEM_OFF"):audioLabel?.key
  const valueOwner=settingRow?.id && settingRow.id+"/value"
  const activeOption=valueOwner && activeOptionKey?standardType[valueOwner]?.optionCaptions?.[activeOptionKey]??
    resolveCaption({"text.key":activeOptionKey},dictionary,english):undefined
  const selectedFaceId=resolvedFace(helpSelection??valueOwner??docs.selected)
  const selectedFontStatus=fontStatus(selectedFaceId)
  const hudCaptions=hudActive?hudBankOwners.map(([id,sample])=>({
    id,...sample,...resolveCaption({"text.key":sample.key},dictionary,english),
    scale:hudBankScale(sample,captionLanguage),
    size:paintValue(id,textSize)??hudBankFontSize.original,face:exactFont(id),
  })):[]
  const hudSelection=hudCaptions.find(sample=>sample.id===docs.selected)
  const selectedCaption=hudSelection??(authored?.captionOriginals[selectedCaptionOwner] && caption(selectedCaptionOwner,designCaptions[selectedCaptionOwner]))
  const standardEntry=standardMenuActive && docs.screen?.entries.find(entry=>entry.id===docs.selected)
  const standardHeading=standardMenuActive && (docs.screen?.id===docs.selected || docs.screen?.id+"/heading"===docs.selected)
  const standardKey=selectedStatusKey??(standardEntry?standardEntry.captionKey:standardHeading?docs.screen?.titleKey:undefined)
  const faceRecovery=typeof selectedFontStatus==="string"?unavailableAssignedFace:undefined
  function hasCaptionLayout(element:string):element is CaptionTypographyOwner {
    return supportsCaptionTypography(element,authored?.instances[element]?.preset) && !!authored?.captionOriginals[element]
  }
  function textLayout(element:MovableElement,fields:FieldValues,
                      captions:Record<string,CaptionValues>,anchorX:number,frame=preview):TextLayout|undefined {
    if(!hasCaptionLayout(element) || !originals?.[element] || !authored)return
    const values=fields[element], source=originals[element]
    const authoredWording=usesAuthoredCaptionTypography(authored.captionOriginals[element],captions[element],
      authoredInstance(element),isHeading(element)?docs.screen?.titleKey:undefined)
    const changedLayout=sharedCaptionLayoutFields.some(field=>field!=="text.scaleX" && field!=="text.scaleY" &&
      values?.[field]!==undefined && values[field]!==source[field])
    if(!authoredWording && !changedLayout)return
    const {left,right}=mainMenuPadding(element,fields,originals)
    const fixed=(values?.["layout.sizing"]??source["layout.sizing"])===SizingMode.Fixed
    const menuCoordinates=!isHeading(element)
    const typography=captionTypography(values,source)
    // Centered source captions and the source heading use their own width
    // rules. Authored wrapping text can inherit the screen's edge constraint.
    const margin=menuCoordinates && typography.wrapping!==TextWrap.NoWrap?mainMenuLayout(fields,originals).margin:defaultMenuTextMargin
    if(margin!==defaultMenuTextMargin){
      const half=frame.width/(2*(frame.height/480))
      const leftEdge=320-half+margin, rightEdge=320+half-margin
      typography.bound=typography.align===TextAlign.Left?Math.min(typography.bound,rightEdge):
        typography.align===TextAlign.Right?Math.max(typography.bound,leftEdge):
        Math.min(typography.bound,Math.max(0,2*Math.min(anchorX-leftEdge,rightEdge-anchorX)))
    }
    const sourceCentered=menuCoordinates && !authoredWording && typography.align===TextAlign.Center &&
      typography.proportional && typography.characterSpacing===0 && source["text.align"]===TextAlign.Center
    return {...typography,sourceCentered,anchorX,paddingX:left+right,menuCoordinates,
      boxWidth:fixed && menuCoordinates?values?.["layout.width"]??source["layout.width"]:undefined}
  }
  function buttonColour(element:string,field:ButtonColourField,active:readonly AppearanceState[]) {
    return resolveStateField(undefined as Rgba8|undefined,field,designAppearance[element],active,authored?.appearanceOriginals[element])
  }
  function buttonResource(element:string,field:"button.art"|"surface.backImage",active:readonly AppearanceState[],images=designImages) {
    if(field==="button.art"){
      const {image,mask}=buttonArtworkReference(images[element]??{},active,imageOriginals?.[element])
      return image?{image,mask}:undefined
    }
    return buttonImage(resolveStateField<ImageId|MaskId|null>(null,field,images[element],active,imageOriginals?.[element]) as ImageId|null)
  }
  function captionEffects(element:MovableElement,active:readonly AppearanceState[]=[]):Pick<MenuTextPaint,"glyphShadow"|"outline"|"background"> {
    const effectValue=(field:TypographyField)=>typographyValue(field,design[element],originals?.[element])
    const shadowOffset=effectValue(textShadowOffset), outlineWidth=effectValue(textOutlineWidth)
    const glyphShadowColour=buttonColour(element,textShadowColour,active)
    const outlineColour=buttonColour(element,textOutlineColour,active)
    const backgroundColour=buttonColour(element,textBackgroundColour,active)
    return {
      glyphShadow:shadowOffset>0 && glyphShadowColour?{x:shadowOffset,y:shadowOffset,colour:colourHex(glyphShadowColour)}:undefined,
      outline:outlineWidth>0 && outlineColour?{width:outlineWidth,colour:colourHex(outlineColour)}:undefined,
      background:effectValue(textBackground)===1 && backgroundColour?
        {colour:colourHex(backgroundColour),tight:effectValue(textBackgroundOnly)===1}:undefined,
    }
  }
  function resolveVisualStyle(id:MovableElement,focused?:string,hovered?:string,pressed?:string){
    if(!boundVisual(id))return
    const active=visualStates(id,focused,hovered,pressed)
    const opacity=resolveStateField(1,surfaceOpacity,design[id],active,originals?.[id])
    const colour=buttonColour(id,textColour,active)
    return {opacity,colour:colour && colourHex(colour),effects:colour?captionEffects(id,active):undefined,
      tint:buttonColour(id,imageTint,active),fill:buttonColour(id,"surface.color",active),stroke:buttonColour(id,"surface.borderColor",active)}
  }
  function measure(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>,sample:AppearanceSample="normal",
                   size=resolvedSize(element,fields,sample),font?:{id?:FontFaceId;handle:number|null|undefined},anchorX?:number,reference?:{width:number;height:number}) {
    const source=originals?.[element]
    if(!source)return
    if(element===mainBackdrop || element===mainBackground)return {width:source["layout.width"],height:source["layout.height"],
      originalWidth:source["layout.width"],originalHeight:source["layout.height"]}
    if(isContainer(element))return {width:fields[element]?.["layout.width"]??source["layout.width"],
      height:fields[element]?.["layout.height"]??source["layout.height"],originalWidth:source["layout.width"],originalHeight:source["layout.height"]}
    if(element===mainLogo || isAuthoredImage(element)){
      const selection=selectedImage(element,fields===design?designImages:committedImages)
      const raster=selection && frontendImages[selection.image]
      return {width:raster?.width??0,height:raster?.height??0,originalWidth:source["layout.width"],originalHeight:source["layout.height"]}
    }
    if(!content?.measure)return
    const heading=isHeading(element)
    const role=heading?"heading":"row"
    const originalSize=source[textSize]??defaultMenuFontSize
    const face=font?font.id:resolvedFace(element,sample)
    const originalScale=source["text.scaleX"]
    const scale=fields[element]?.["text.scaleX"]??originalScale
    const verticalScale=fields[element]?.["text.scaleY"]??source["text.scaleY"]
    const typography=originals?textLayout(element,fields,captions,anchorX??
      sourceLayoutPoint(element,mainMenuGeometry(element,fields,originals,authored?.hierarchy),authored?.hierarchy).x,reference):undefined
    const exactScale=heading || !!typography
    const intrinsic=content.measure(caption(element,captions[element]).lines,role,size,font?font.handle:fontHandle(face),
      exactScale?scale:undefined,verticalScale,typography,reference)
    const stock=content.measure(caption(element).lines,role,originalSize,fontHandle(originalFonts?.[element]),
      heading?originalScale:undefined,source["text.scaleY"])
    // The presenter scales submitted glyph X about the row's centre. Height
    // is independent of horizontal font scale and of the layout rectangle.
    return {width:intrinsic.width*(exactScale?1:scale),height:intrinsic.height,top:intrinsic.top,scale,verticalScale,size,face,
      originalWidth:stock.width*(heading?1:originalScale),originalHeight:stock.height}
  }
  function layoutArtwork(element:string,images:Record<string,ImageResourceValues>) {
    return buttonStateImages(images[element]??{},imageOriginals?.[element])
  }
  function rowSize(element:MovableElement,fields:FieldValues,measurement:{width:number;height:number},images=designImages) {
    const arrangement=(fields[element]?.["button.arrange"]??originals?.[element]?.["button.arrange"]??0) as ButtonArrangement
    return buttonContentEnvelope(measurement,layoutArtwork(element,images),arrangement,fields[element]?.["button.gap"]??originals?.[element]?.["button.gap"]??0)
  }
  function extent(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>,sample:AppearanceSample="normal"){
    const measured=measure(element,fields,captions,sample)
    return originals && mainMenuSize(element,fields,originals,measured && rowSize(element,fields,measured,
      fields===design?designImages:committedImages))
  }
  function buttonMinimumSide(values:Record<string,number>) {
    return values["button.treatment"]?2*requiredRadius(values[surfaceCorner]===1,values[surfaceRadius]??0,values):0
  }
  function validateButtonBounds(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>,
                                {mode,insets}:ReturnType<typeof mainMenuHitSettings>,minimum=0) {
    if(mode===HitArea.Source && !minimum)return null
    const fixed=(fields[element]?.["layout.sizing"]??originals?.[element]?.["layout.sizing"])===SizingMode.Fixed
    const checked=new Set<string>()
    for(const {id:state} of appearanceSamples){
      const face=resolvedFace(element,state)
      const key=fixed?"fixed":`${face??""}/${resolvedSize(element,fields,state)}`
      if(checked.has(key))continue
      checked.add(key)
      const bounds=!fixed && face && fontStatus(face)===undefined?undefined:extent(element,fields,captions,state)
      if(!bounds)return "Wait for Design to measure the row."
      if(Math.min(bounds.width,bounds.height)<minimum)return "Corner Radius must fit within half the shorter side."
      const error=hitAreaError(mode,bounds,insets)
      if(error)return error
    }
    return null
  }
  function buttonContentError(id:MovableElement,fields:FieldValues) {
    if(!originals)return null
    return validateButtonBounds(id,fields,committedCaptions,mainMenuHitSettings(id,fields,originals),
      buttonMinimumSide({...originals[id],...fields[id]}))
  }
  const paintOrder=useMemo(()=>{
    if(!authored)return []
    const preview=activeRank?.field==="core.order"?activeRank:undefined
    return hierarchyPaintOrder(canvasHierarchy,preview?.ids,preview?.index)
  },[authored,activeRank,canvasHierarchy])
  const arranging=hasCanvas && authored && originals && content?.arrange?
    arrangeHierarchy(canvasHierarchy,design,originals,id=>{
      if(!movable(id) || !originals[id])return
      const source=originals[id],fields=design[id]??{}
      const point=mainMenuGeometry(id,design,originals,authored.hierarchy)
      if(canvasHierarchy.children[id])return {...point,width:0,height:0}
      const baselineRaster=authored.instances[id]?previewSizes.reference:stockConstraintFrame
      const natural=measure(id,design,designCaptions,sampleFor(id),undefined,undefined,undefined,baselineRaster)
      if(!natural)return
      const contentSize=rowSize(id,design,natural)
      const isImage=id===mainLogo || isAuthoredImage(id)
      const padded=isImage?contentSize:paddedSize(contentSize,containerEdges({...source,...fields},"padding"))
      const used=(axis:"width"|"height")=>axisPolicy(fields,source,axis)===1?
        fields["layout."+axis]??source["layout."+axis]:padded[axis]
      const width=used("width"),height=used("height")
      const typography=isImage?undefined:textLayout(id,design,designCaptions,point.x)
      const anchor=isImage?0:typography?alignmentFraction(typography.align):isHeading(id)?1:0.5
      const top=isHeading(id) || typography?natural.top??0:0
      const origin=isImage?point:{x:point.x-width*anchor,y:point.y+top}
      return {...origin,width,height}
    },content.arrange,paintOrder,{root:{reference:previewSizes.reference,current:preview},
      stockBasis:(id,reference)=>!authored.instances[id]?{
        box:calibrateStockConstraintBox(reference,reference,stockLogoConstraintUnits),units:stockLogoConstraintUnits,
      }:undefined,
      limits:id=>imageSizeBounds({...originals[id],...design[id]})}):undefined
  function layoutSize<T extends {width:number;height:number}>(id:string,measured:T|undefined){
    const size=arranging?.sizes.get(id)
    return measured && size?{...measured,...size}:measured
  }
  function arrangementOwner(id:string){
    if(!originals || !authored || !movable(id))return
    const specs=elementNumbers(id,authored.instances[id]?.preset)
    const hierarchy=screenHierarchy(authored.hierarchy,id.split("/",1)[0])
    if(!hierarchy)return
    const parent=hierarchy.parents[id],parentValues=committed[parent]??{},parentDefaults=originals[parent]??{}
    const parentContainer=Object.hasOwn(parentDefaults,"layout.flow")
    const parentArranges=(parentValues["layout.flow"]??parentDefaults["layout.flow"]??0)>0
    const container=!!specs["layout.flow"],child=parentArranges && !!specs["layout.absolute"]
    if(!container && !child)return
    const local=committed[id]??{},baseline=originals[id]??{},values={...baseline,...local}
    const children=hierarchy.children[id]??[]
    function canFill(axis:"width"|"height"){
      return parentContainer && (!parentArranges || values["layout.absolute"]!==1) && axisPolicy(parentValues,parentDefaults,axis)!==0
    }
    function hasFillChild(axis:"width"|"height"){
      return children.some(key=>{
        const active=committed[key]??{},original=originals![key]??{}
        return (!values["layout.flow"] || (active["layout.absolute"]??original["layout.absolute"])!==1) && axisPolicy(active,original,axis)===2
      })
    }
    if(container){
      values["layout.widthPolicy"]=axisPolicy(local,baseline,"width")
      values["layout.heightPolicy"]=axisPolicy(local,baseline,"height")
    }
    return {specs,values,preview:{...values,...design[id]},size:arranging?.sizes.get(id),position:arranging?.origins.get(id),child,
      inFlow:child && values["layout.absolute"]!==1,
      canFill:{width:canFill("width"),height:canFill("height")},hasFillChild:{width:hasFillChild("width"),height:hasFillChild("height")}}
  }
  const authoredImages:DesignImageDraw[]=originals && hasCanvas?Object.entries(authored?.instances??{}).flatMap(([id,item])=>{
    if(!(item.preset==="image" || isContainerPreset(item.preset)) || !authoredInstance(id) || (item.screen??item.parent)!==docs.active)return []
    const size=layoutSize(id,extent(id,design,designCaptions))
    if(!size)return []
    return [{id,size,position:mainMenuGeometry(id,design,originals,authored?.hierarchy),opacity:opacity(id),layout:imageLayout(id),
      selection:item.preset==="image"?selectedImage(id,designImages):undefined,aspectLocked:paintValue(id,aspectLock)===1,minimumSize:minimumRadius(id)*2,
      bounds:imageSizeBounds({...originals[id],...design[id]})}]
  }):[]
  function hasPreviewVisual(id:string){
    if(!isAuthoredImage(id))return true
    const image=authoredImages.find(draw=>draw.id===id)
    const surface=image?.layout.surface
    return !!image && image.opacity>0 && image.size.width>0 && image.size.height>0 &&
      !!(image.selection || surface?.fill?.[3] || surface?.background || surface?.stroke?.colour[3] && surface.stroke.width>0)
  }
  const previewEligible=previewOrder.filter(id=>eligible.has(id) && hasPreviewVisual(id) && rowInteraction.get(id)!.shown && !rowInteraction.get(id)!.guard)
  const highlightStep=paintValue(focusOwner,moveIncrement)??highlightMotion[moveIncrement].original
  const highlightInterval=paintValue(focusOwner,moveThreshold)??highlightMotion[moveThreshold].original
  const highlightChoices=ordinaryFocusOwner && docs.screen?docs.screen.entries.filter(row=>row.action!=="MENUACTION_LABEL" && row.action!=="MENUACTION_NOTHING" && !!row.captionKey)
    .map(row=>({id:row.id,label:docs.owners.get(row.id)?.label??row.captionKey})):
    previewEligible.filter(id=>!clippedFocus.includes(id)).map(id=>({id,label:focusChoices.find(choice=>choice.id===id)?.label??id}))
  const arrivalFocus=sampledArrival?.session===identity && sampledArrival.screen===docs.active?sampledArrival.entry:undefined
  const ordinaryDefault=docs.active==="MENUPAGE_CHOOSE_SAVE_SLOT"?docs.screen?.entries.find(row=>row.slot===8)?.id:undefined
  const highlightPreview=useHighlightPreview(identity+"/"+focusOwner,hasCanvas && (mainMenuDesign || !!ordinaryFocusOwner),
    highlightStep,highlightInterval,highlightChoices,mainMenuDesign?preferredFocus:arrivalFocus??ordinaryDefault)
  const focusedEntry=ordinaryInteraction?docs.screen?.entries.find(row=>row.id===highlightPreview.preview.row):inspectedEntry
  const focusedProviderId=focusedEntry && sourceSetting(providerFor(focusedEntry))?.id
  useEffect(()=>{
    const next=focusGraphicsSample(graphicsSample,focusedProviderId)
    if(next!==graphicsSample)changeGraphicsSample(next)
  },[identity,focusedProviderId,graphicsSample])
  useEffect(()=>{
    if(audioSample.helper==="apply" && focusedProviderId!=="setting.audioProvider")
      changeAudioSample({...audioSample,pending:audioSample.provider,helper:"reverted",helperStarted:performance.now()})
  },[identity,focusedProviderId,audioSample])
  const helperSlot=ordinaryInteraction?focusedEntry?.slot??0:inspectedHelperSlot
  const sampledHelpKey=docs.active===controllerScreen && helpSelection?controllerHelperKey(docs.screen?.entries[helperSlot]?.action,controllerStarted!==undefined):
    docs.active===graphicsScreen && helpSelection?graphicsHelperKey(graphicsSample):
    docs.active===audioScreen && helpSelection?audioHelperKey(helperSlot,audioSample):!optionsActive || optionsAudioUnavailable?helperSourceKey(docs.selected):undefined
  const activeHelpKey=sampledHelpKey==="FET_MIG" && !standardMenuLayout(docs.active,design).helper?undefined:sampledHelpKey
  const activeHelp=helpSelection && activeHelpKey?helperCaption(standardType[helpSelection],helpSelection,activeHelpKey):undefined
  const coverageText=!playing && (!selectedFaceId || typeof selectedFontStatus==="number")
    ?selectedBrief?.text??(docs.selected===helpSelection?activeHelp?.text:undefined)??(docs.selected===valueOwner?audioLabel?.text:undefined)??(standardType[docs.selected]?.caption?.lines??(docs.selected===valueOwner?activeOption?.lines:undefined)??(standardKey?resolveCaption({"text.key":standardKey},dictionary,english):selectedCaption)?.lines)?.flat().map(run=>run.text).join(""):undefined
  const glyphCoverage=useDesignGlyphCoverage(identity,coverageText,
    hudSelection?"bank":selectedBrief?"sample":standardHeading || isHeading(docs.selected)?"heading":standardEntry?menuEntryTextRole(standardEntry):helpSelection?"helper":selectedStatusKey?"status":"row",exactFont(helpSelection??valueOwner??docs.selected))
  const highlight=originals && selectionFill && !hiddenInDesign(focusOwner)?{
    ...highlightPreview.preview,step:highlightStep,interval:highlightInterval,
    offsets:highlightOffsets({...originals[focusOwner],...design[focusOwner]}),
    fill:paintValue(focusOwner,"surface.fill")===0?null:selectionFill,opacity:opacity(focusOwner),
    followFade:paintValue(focusOwner,highlightFade)===1,shadow,
    jitterX:paintValue(focusOwner,"sp.highlight.jitterX")!,jitterY:paintValue(focusOwner,"sp.highlight.jitterY")!,
    style:motionStyles.find(option=>option.value===paintValue(focusOwner,motionStyle))?.value??0,
    texture:polygonTexture(focusOwner),stroke:surfaceStroke(focusOwner),
  }:undefined
  const canPreviewActivate=(id:string)=>{
    const row=rowInteraction.get(id)
    if(hiddenInDesign(id) || interactionPreview && (!menuSettled || !hasPreviewVisual(id)))return false
    return row?row.shown && row.usable && !row.guard:!!authored?.bindings[id]?.["behavior.action"]
  }
  function assignedScreenCommand(target:string){
    const owner=docs.owners.get(target)
    if(!owner || owner.screen?.id!==docs.active)return
    const destination=resolveDesignNavigationTarget(docs.screens,owner,authored?.bindings[target])
    if(destination.status==="none")return
    return <ContextMenuItem onClick={()=>void docs.navigate(docs.active,target)}>
      <AppWindow/>Open Assigned Screen
    </ContextMenuItem>
  }
  const selectedSize=movable(docs.selected)?extent(docs.selected,gestureFields?design:committed,committedCaptions,activeSample):
    displayExtent(docs.selected,design,designCaptions)
  const selectedAppearance=authored?.appearanceOriginals[docs.selected]
  function paintColour(element:string, sample:AppearanceSample="normal"){
    const source=authored?.appearanceOriginals[element]?.[textColour]
    return source && colourHex(sampleTextColour(source,designAppearance[element],sample))
  }
  function headingDraw(element:MovableElement){
    const headingColour=paintColour(element)
    const headingShadow=colourValue(element,headingShadowColour)
    if(element===mainLogo || !hasCanvas || hiddenInDesign(element) || !headingColour || !headingShadow || !originals)return
    const value=(field:typeof textSize|typeof headingShadowX|typeof headingShadowY|"text.scaleX"|"text.scaleY")=>
      paintValue(element,field)??headingNumberFields[field].original
    const lines=caption(element,designCaptions[element]).lines
    const size=value(textSize),scale=value("text.scaleX"),verticalScale=value("text.scaleY"),face=exactFont(element)
    const position=mainMenuGeometry(element,design,originals,authored?.hierarchy)
    const typography=textLayout(element,design,designCaptions,sourceLayoutPoint(element,position,authored?.hierarchy).x)
    const effects=captionEffects(element)
    function measureAt(anchorX:number) {
      const options=typography && {...typography,anchorX}
      const measured=content?.measure?.(lines,"heading",size,face,scale,verticalScale,options)
      const box=measured && originals?mainMenuSize(element,design,originals,measured):undefined
      return {extent:measured,box:layoutSize(element,box)}
    }
    return {caption:lines,colour:headingColour,opacity:opacity(element),size,scale,face,
      paint:{verticalScale,typography,...effects,shadow:{x:value(headingShadowX),y:value(headingShadowY),colour:colourHex(headingShadow)}},
      measureAt,position,
      padding:mainMenuPadding(element,design,originals)}
  }
  const headings=new Map([...(mainMenuDesign?[mainHeading]:[]),...Object.keys(authored?.instances??{}).filter(id=>isHeading(id) && authored?.instances[id]?.screen===docs.active)].filter(movable).flatMap(id=>{
    const draw=headingDraw(id)
    return draw?[[id,draw] as const]:[]
  }))
  const paddedSelection=movable(docs.selected) && docs.selected!==mainLogo && (docs.selected===mainBackdrop || isHeading(docs.selected))?docs.selected:rowSelection
  const hitOwner=movable(docs.selected) && stateOwner(docs.selected)?docs.selected:undefined
  const hit=hitOwner && originals?mainMenuHitSettings(hitOwner,committed,originals):undefined
  const hitPreview=hitOwner && originals?mainMenuHitSettings(hitOwner,design,originals):undefined
  const sourceFields=originals?.[docs.selected]
  const inspectedHeading=movable(docs.selected)?headings.get(docs.selected):undefined
  const headingPreviewSize=inspectedHeading?.measureAt(inspectedHeading.position.x)
  const rowPreviewSize=rowSelection && hasCaptionLayout(rowSelection)?
    extent(rowSelection,design,designCaptions,activeSample):undefined
  const imagePreviewSize=selectedSize?.sizing===SizingMode.Content && movable(docs.selected) &&
    (docs.selected===mainLogo || isAuthoredImage(docs.selected))?extent(docs.selected,design,designCaptions):undefined
  const inspectorSize=resizeDraft??(selectedSize?.sizing===SizingMode.Content?
    headingPreviewSize?.box??rowPreviewSize??imagePreviewSize??selectedSize:selectedSize)
  const sizing=sourceFields?.["layout.sizing"]!==undefined && (movable(docs.selected) || settingSliders.has(docs.selected))?{
    mode:committed[docs.selected]?.["layout.sizing"]??sourceFields["layout.sizing"],originalMode:sourceFields["layout.sizing"],
    width:arranging?.sizes.get(docs.selected)?.width??inspectorSize?.width??null,
    height:arranging?.sizes.get(docs.selected)?.height??inspectorSize?.height??null,
    measurement:content?"unavailable" as const:"pending" as const,
  }:undefined
  function validateCaptionFor(element:string|undefined,field:CaptionField,value:string){
    if(field==="text.literal" || field==="text.formatted" || field==="text.fallback"){
      const error=captionError(value,field==="text.formatted")
      if(error)return error
    }
    if(!element || !originals || !movable(element) || !stateOwner(element))return null
    const candidate={...committedCaptions,[element]:{...committedCaptions[element],[field]:value}}
    // An authored button can enter resource mode before its first key is assigned.
    const next={...authored?.captionOriginals[element],...candidate[element]}
    if(authoredInstance(element) && next["text.mode"]==="gxt" && !next["text.key"] && !next["text.fallback"])
      return null
    return validateButtonBounds(element,committed,candidate,mainMenuHitSettings(element,committed,originals),
      buttonMinimumSide({...originals[element],...committed[element]}))
  }
  function resolveRows(positions?:ReadonlyMap<MovableElement,Point>,focused?:string,hovered?:string,pressed?:string):DesignTextRow[]{
    if(!originals) return []
    const fields={...design}
    const sharedMotion=motionPreview?motionPreview.shared:activeShared
    for(const [id,point] of sharedMotion?positions??[]:[]){
      fields[id]={...fields[id],"layout.placement":PlacementMode.Explicit,"layout.x":point.x,"layout.y":point.y}
    }
    const rows:DesignTextRow[]=[]
    const ids=[...(mainMenuDesign?docs.screen?.entries.map(entry=>entry.id)??[]:[]),
      ...Object.entries(authored?.instances??{}).filter(([,item])=>(item.screen??item.parent)===docs.active && item.preset!=="container").map(([id])=>id)]
    for(const id of ids){
      if(!movable(id) || id===mainLogo || id===mainHeading || isHeading(id) || isAuthoredImage(id) || isContainer(id)) continue
      const interaction=rowInteraction.get(id)
      if(hiddenInDesign(id) || interaction && !interaction.shown)continue
      const {x,y}=(!sharedMotion?positions?.get(id):undefined)??mainMenuGeometry(id,fields,originals,authored?.hierarchy)
      const isButton=mainMenuInteractionOwner(id,authored?.instances[id]?.preset)
      const disabled=!!interaction && (isButton || interaction.bound) && (!interaction.enabled || interaction.guard)
      const sample=disabled?"disabled":pressed===id?"pressed":focused===id?"focused":hovered===id?"hovered":sampleFor(id)
      const active=visualStates(id,focused,hovered,pressed)
      const rgba=buttonColour(id,textColour,active)
      if(!rgba)continue
      const number=(field:string,fallback:number)=>resolveStateField(fallback,field,fields[id],active,originals[id])
      const treatment=number("button.treatment",ButtonTreatment.Transparent)
      const fill=number("surface.fill",treatment===ButtonTreatment.Filled?1:0)
      const border=number("surface.border",treatment===ButtonTreatment.Flat?1:0)
      const background=fill===2?buttonResource(id,"surface.backImage",active):undefined
      const artwork=buttonResource(id,"button.art",active)
      const arrangement=number("button.arrange",0) as ButtonArrangement
      const gap=number("button.gap",0)
      const disabledColour=stateTextColour("disabled")
      const baseOpacity=disabled && !(designAppearance[id]?.[disabledColour]??authored?.appearanceOriginals[id]?.[disabledColour])?0.55:1
      const opacity=baseOpacity*number("surface.opacity",1)
      const anchorX=sourceLayoutPoint(id,{x,y},authored?.hierarchy).x
      const typography=textLayout(id,fields,designCaptions,anchorX)
      const face=resolveStateField(fontOverrides?.[id],textFace,stateFonts?.[id],active,originalStateFonts?.[id])
      const size=number(textSize,defaultMenuFontSize)
      const measured=typography || isButton?measure(id,fields,designCaptions,sample,size,{id:face,handle:fontHandle(face)},anchorX):undefined
      const stable=interactionPreview && isButton?measure(id,fields,designCaptions,"normal"):measured
      const layout=layoutSize(id,stable?mainMenuSize(id,fields,originals,rowSize(id,fields,stable)):undefined)
      const presentation=typography && measured && layout?{
        box:layout,top:measured.top??0,
        paint:{typography},
      }:undefined
      const button=isButton && layout?{
        layout,top:typography && stable?stable.top??0:0,focusWidth:stable?.width??layout.width,active:sample,
        transition:number("state.transition",0) as ButtonTransition,duration:number("state.time",120),
        easing:number("state.easing",1) as ButtonEasing,pressed:active.includes("pressed"),disabled,
        artwork,artSize:buttonArtworkSize(artwork,stable||layout),arrangement,gap,
        artworkMapping:artwork?{...buttonArtworkMapping(originals[id],fields[id]??{}),
          crop:buttonCrop(artwork.image,{...originals[id],...fields[id]}),fit:number(imageFit,ImageFit.Stretch),
          alignX:number(imageAlignX,1),alignY:number(imageAlignY,1)}:undefined,
        artworkFilter:number(textureFilter,TextureFilter.Linear),artworkAddress:number(textureAddress,TextureAddress.Clamp),
        tint:buttonColour(id,imageTint,active),minimumSize:treatment===ButtonTreatment.Transparent?0:minimumRadius(id)*2,
        surface:treatment===ButtonTreatment.Transparent?undefined:{
          fill:fill===1 || background?buttonColour(id,"surface.color",active):undefined,background,
          radius:rectangleRadius(number("surface.corner",0)===1,number("surface.radius",0),{...originals[id],...fields[id]}),
          stroke:border===1 && number("surface.borderWidth",1)>0?{
            colour:buttonColour(id,"surface.borderColor",active)??buttonAppearance.colours["surface.borderColor"] as unknown as Rgba8,
            width:number("surface.borderWidth",1),style:number("surface.borderStyle",0),position:number("surface.strokePosition",0),
          }:undefined,
        },
      }:undefined
      rows.push({id,sourceSlot:docs.screen?.entries.find(entry=>entry.id===id)?.slot,caption:caption(id,designCaptions[id]).lines,x,y,colour:colourHex(rgba),presentation,opacity,button,
        effects:captionEffects(id,active),
        scale:fields[id]?.["text.scaleX"]??originals[id]["text.scaleX"],
        verticalScale:fields[id]?.["text.scaleY"]??originals[id]["text.scaleY"],
        size,face:fontHandle(face)})
    }
    return rows
  }
  function edit(request:EditCommand|((saved:AuthoredRevision)=>EditCommand)) {
    const current=owner.current
    if(!current || current.identity!==identity || playing || busy) return Promise.resolve(false)
    if(writeNotice.current?.state==="save-failed" || writeNotice.current?.state==="recovery-required")return Promise.resolve(false)
    if(typeof request!=="function" && (request.command==="set" || request.command==="reset") &&
      "element" in request && request.element===docs.selected && isCaptionField(request.field) && selectedCaptionOwner!==docs.selected)
      request={...request,element:selectedCaptionOwner}
    const capture=constraintCapture.current
    if(typeof request!=="function" && request.command==="set" && isLayoutConstraint(request.field??"") &&
      capture?.revision===current.state.revision){
      const field=request.field!
      const ids="elements" in request && request.elements?request.elements:
        "element" in request && request.element?[request.element]:[]
      const basis=ids.flatMap(id=>{
        const value=capture.basis(id,field)
        return value?[[id,value] as const]:[]
      })
      if(ids.length && basis.length===ids.length)request={...request,constraintBasis:Object.fromEntries(basis)} as EditCommand
    }
    if(typeof request!=="function" && request.command==="reset-constraints" && !("design" in request) &&
      capture?.revision===current.state.revision){
      const ids="elements" in request?request.elements:[request.element]
      const bases=ids.flatMap(id=>{
        const horizontal=capture.basis(id,layoutConstraintX),vertical=capture.basis(id,layoutConstraintY)
        return horizontal && vertical?[[id,{[layoutConstraintX]:horizontal,[layoutConstraintY]:vertical}] as const]:[]
      })
      if(ids.length && bases.length===ids.length)request={...request,constraintBases:Object.fromEntries(bases)}
    }
    const sharedRequest=typeof request!=="function" &&
      (request.command==="shared-set" || request.command==="reset-constraints" && "design" in request)?request:undefined
    if(sharedRequest){
      const definition=current.state.sharedDesigns[sharedRequest.design]
      const fields=definition?.fields as Readonly<Record<string,unknown>>|undefined
      const axes=fields && (sharedRequest.command==="reset-constraints"?
        [layoutConstraintX,layoutConstraintY].filter(field=>(fields[field]??LayoutConstraint.Start)!==LayoutConstraint.Start):
        isLayoutConstraint(sharedRequest.field) && (fields[sharedRequest.field]??LayoutConstraint.Start)!==sharedRequest.value?[sharedRequest.field]:[])
      if(hasCanvas && definition && axes?.length){
        const canvasParts=new Set(Object.values(canvasHierarchy.parts).flat())
        const uses=Object.entries(current.state.sharedLinks).flatMap(([id,design])=>{
          const onCanvas=Object.hasOwn(canvasHierarchy.parents,id) || canvasParts.has(id)
          if(design!==sharedRequest.design || !onCanvas || locked(id) || hiddenInDesign(id) || arrangementOwner(id)?.inFlow)return []
          const supported=elementNumbers(id,current.state.instances[id]?.preset)
          const affected=axes.filter(field=>supported?.[field] && inherits(id,field,definition.kind))
          return affected.length?[[id,affected] as const]:[]
        })
        if(uses.length && capture?.revision!==current.state.revision){
          setMessage("The canvas is updating. Try changing the constraints again.")
          return Promise.resolve(false)
        }
        if(capture && uses.length){
          const bases=uses.flatMap(([id,affected])=>{
            const entries=affected.flatMap(field=>{
              const basis=capture.basis(id,field)
              return basis?[[field,basis] as const]:[]
            })
            return entries.length===affected.length?[[id,Object.fromEntries(entries)] as const]:[]
          })
          if(bases.length)request={...sharedRequest,constraintBases:Object.fromEntries(bases),expectedRevision:capture.revision}
        }
      }
    }
    const requestedNavigation=docs.navigation.current
    const capturedLanguage=typeof request!=="function" && (request.command==="set" || request.command==="reset") &&
      isLocalizedCaptionField(request.field)?game.saved:undefined
    const saving=typeof request!=="function" && request.command==="set" && "element" in request && request.element && request.field &&
      request.field!=="layout.placement" && request.field!=="layout.sizing" && request.field!=="input.hitBounds" &&
      !isLayoutConstraint(request.field) &&
      request.field!==textFace && request.field!==cursorCondition && !Object.values(focusDirections).some(field=>field===request.field) &&
      request.field!==focusInitial && !fieldState(request.field,textFace) && request.value!==undefined
      ? {identity,element:request.element,field:request.field,value:request.value,language:capturedLanguage!==undefined?captionLanguage:undefined} : null
    if(saving) setSavingFields(fields=>[...fields,saving])
    const result=edits.current.then(async()=>{
      if(owner.current!==current) return false
      if(writeNotice.current?.state==="save-failed" || writeNotice.current?.state==="recovery-required")return false
      let command=typeof request==="function"?request(current.state):request
      if(capturedLanguage!==undefined) command={...command,language:capturedLanguage} as EditCommand
      const scopeField="field" in command?command.field:undefined
      const faceState=fieldState(scopeField,textFace)
      const sizeState=fieldState(scopeField,textSize)
      const selectedFont=(command.command==="set" || command.command==="shared-set") &&
        (command.field===textFace || faceState) && typeof command.value==="string"
        ?command.value as FontFaceId:undefined
      const selectedHandle=selectedFont?await loadDesignFace(identity,selectedFont):undefined
      if(owner.current!==current) return false
      const localSamples:Record<string,Partial<Record<AppearanceSample,SizeMeasurement>>>={}
      const measuredCommand=async(command:EditCommand,selectionFields?:FieldValues,memberFace=selectedFont):Promise<EditCommand>=>{
        if(command.command==="set" && "element" in command && command.element && settingSliders.has(command.element) && command.field==="layout.sizing" && command.value===SizingMode.Fixed){
          const measurement=measureSettingSlider(command.element,selectionFields??designNumbers(current.state),captionsFor(current.state))
          return {...command,measurement}
        }
        if("element" in command && command.element && movable(command.element) &&
          (command.command==="set" || command.command==="reset" || command.command==="move" && hasCaptionLayout(command.element))){
          const element=command.element
          const fields=selectionFields?{...selectionFields}:designNumbers(current.state)
          const captions=captionsFor(current.state)
          const field=command.field
          const rowLayout=!isHeading(element) && hasCaptionLayout(element)
          const layoutField=field && hasCaptionLayout(element) && (field==="layout.placement" || field==="layout.x" || field==="layout.sizing" ||
            field==="layout.width" || field.startsWith("layout.padding") || captionTypographyFields.some(key=>key===field))
          const contentLayout=field==="layout.sizing" || !!field && isPaddingField(field)
          if(field && (contentLayout || field==="input.hitBounds" || field==="text.scaleX" || field==="text.scaleY" || field===textSize || sizeState || layoutField ||
              field==="button.arrange" || field==="button.gap")){
            fields[element]={...fields[element]}
            if(command.command==="reset"){
              delete fields[element][field]
              const link=current.state.sharedLinks[element]
              if(command.resetTarget==="shared" && link){
                const value=(current.state.sharedDesigns[link].fields as SharedCaptionFields)[field as SharedCaptionField]
                if(typeof value==="number")fields[element][field]=value
              }
            }
            else if(typeof command.value==="number")fields[element][field]=command.value
          }
          if(rowLayout && field==="layout.placement" && command.command==="set" && originals && typeof command.value==="number"){
            const position=mainMenuGeometry(element,current.state.overrides,originals,authored?.hierarchy)
            const next=fields[element]
            // Match the journal's capture of calculated axes as they become writable.
            if(position.placement===PlacementMode.Automatic && command.value===PlacementMode.Explicit){
              next["layout.x"]??=normalizeAuthoredNumber(position.x)
              next["layout.y"]??=normalizeAuthoredNumber(position.y)
            }
          }
          if(command.command==="move" && hasCaptionLayout(element) && command.position){
            fields[element]={...fields[element],"layout.placement":PlacementMode.Explicit,
              "layout.x":command.position.x,"layout.y":command.position.y}
          }
          const link=current.state.sharedLinks[element]
          const linkedDesign=link?current.state.sharedDesigns[link]:undefined
          const sharedFields=linkedDesign?.kind==="caption" || linkedDesign?.kind==="button-caption"?linkedDesign.fields:undefined
          if(isCaptionField(command.field)){
            const values:CaptionValues & {fallbackWording?:CaptionFallback}={...captions[command.element]}
            if(command.command==="reset"){
              const target=command.resetTarget??"baseline"
              if(command.field==="text.mode"){
                const restored=current.state.captionModeBaselines[element]
                if(restored!==undefined)values["text.mode"]=restored
              }else if(isTranslationField(command.field)){
                delete values[command.field]
                const restored=current.state.captionWordingResets[element]?.[target]
                if(restored && "source" in restored)values.fallbackWording=restored
                else if(restored)values[command.field]=restored.value
              }else{
                const restored=target==="shared"?sharedFields?.[command.field]:undefined
                if(restored!==undefined)values[command.field]=restored
                else delete values[command.field]
              }
            }
            else if(typeof command.value==="string")Object.assign(values,{[command.field]:command.value})
            captions[command.element]=values
          }
          const faces={...current.state.stateFontOverrides[element],...sharedStateFaces(current.state.sharedInherited[element])}
          if(faceState && field){
            if(memberFace)faces[field]=memberFace
            else {
              const inheritedFace=command.command==="reset" && command.resetTarget==="shared" &&
                sharedFields?.[`state.${faceState}.text.face`]
              if(typeof inheritedFace==="string")faces[field]=inheritedFace
              else delete faces[field]
            }
          }
          const sample=faceState??sizeState??"normal"
          const resetFace=command.command==="reset" && command.resetTarget==="shared"?sharedFields?.[textFace]:undefined
          const baseFace=(field===textFace?memberFace??resetFace:
            current.state.fontOverrides[element]??current.state.sharedInherited[element]?.[textFace])??current.state.fontOriginals[element]
          const id=resolveSampleField(baseFace,textFace,faces,sample,current.state.stateFontOriginals[element])
          const handle=id===selectedFont?selectedHandle:id?await loadDesignFace(identity,id).catch(()=>undefined):undefined
          if(owner.current!==current) throw Error("The connected installation changed.")
          // Source captions capture their current content extent when entering Fixed.
          const captureContent=field==="layout.sizing" && (fields[element]?.[field]??originals?.[element]?.[field])===SizingMode.Fixed
          const measuredFields=captureContent?{...fields,[element]:{...fields[element],"layout.sizing":SizingMode.Content}}:fields
          const measured=id && handle===undefined?undefined:measure(element,measuredFields,captions,sample,undefined,{id,handle})
          const images=imagesFor(current.state)
          if(field==="button.art" || field && fieldState(field,"button.art")){
            const resourceField=field as ImageResourceField
            images[element]={...images[element]}
            if(command.command==="reset"){
              const inherited=command.resetTarget==="shared"?sharedFields?.[field as SharedCaptionField]:undefined
              if(typeof inherited==="string" || inherited===null)images[element][resourceField]=inherited as ImageId|null
              else delete images[element][resourceField]
            }else if(command.command==="set")images[element][resourceField]=command.value as ImageId|null
          }
          command={...command,measurement:measured && {...measured,...rowSize(element,fields,measured,images)}}
          const source=current.state.originals[element]
          const projected={...source,...fields[element]}
          if(field && (contentLayout || field==="input.hitBounds" || Object.values(hitInsetFields).some(edge=>edge===field) ||
              field==="text.scaleX" || field==="text.scaleY" || isButtonImage(field) || field==="button.arrange" || field==="button.gap" || isCaptionField(field)) &&
              mainMenuInteractionOwner(element,current.state.instances[element]?.preset) &&
              projected["layout.sizing"]!==SizingMode.Fixed &&
              (projected["input.hitBounds"]!==HitArea.Source || buttonMinimumSide(projected)>0)){
            const faceFor=captionFaces(current.state,element)
            const normalSize=resolvedSize(element,fields,"normal")
            for(const {id:state} of appearanceStates){
              const face=faceFor(state),size=resolvedSize(element,fields,state)
              if(face===faceFor("normal") && size===normalSize)continue
              const handle=face?await loadDesignFace(identity,face):undefined
              const extent=measure(element,fields,captions,state,size,{id:face,handle})
              if(extent)(localSamples[element]??={})[state]={...extent,...rowSize(element,fields,extent,images)}
            }
          }
        }
        return command
      }
      if(command.command==="shared-apply" || command.command==="shared-set-fields" || (command.command==="shared-set" || command.command==="shared-reset") &&
          (isButtonImage(command.field) || measuresSharedCaption(command.field) || changesButtonCorners(command.field) || isCaptionWordingField(command.field) || isCaptionFaceField(command.field))){
        const definition=current.state.sharedDesigns[command.design]
        if(definition?.kind==="button-caption" || definition?.kind==="caption"){
          const snapshot=current.state
          const designId=command.design
          const users=command.command==="shared-apply"?[command.element]:Object.keys(snapshot.sharedLinks).filter(id=>snapshot.sharedLinks[id]===designId)
          const treatment={...definition.fields}
          if(command.command==="shared-set-fields")Object.assign(treatment,command.fields)
          if(command.command==="shared-set" && (measuresSharedCaption(command.field) || changesButtonCorners(command.field)) && typeof command.value==="number")
            treatment[command.field]=command.value
          if(command.command==="shared-reset" && (measuresSharedCaption(command.field) || changesButtonCorners(command.field)))
            treatment[command.field]=definition.baseline[command.field]
          if(command.command==="shared-set" && isButtonImage(command.field))
            treatment[command.field]=command.value as ImageId|null
          if(command.command==="shared-reset" && isButtonImage(command.field))
            treatment[command.field]=definition.baseline[command.field]
          if(command.command==="shared-set" && isCaptionFaceField(command.field) && selectedFont)
            treatment[command.field]=selectedFont
          if(command.command==="shared-reset" && isCaptionFaceField(command.field))
            treatment[command.field]=definition.baseline[command.field]
          const prospective={...snapshot,sharedInherited:{...snapshot.sharedInherited}}
          for(const id of users){
            const excluded=new Set([...Object.keys(snapshot.overrides[id]??{}),...Object.keys(snapshot.imageOverrides[id]??{}),
              ...Object.keys(snapshot.appearanceOverrides[id]??{}),...Object.keys(snapshot.stateFontOverrides[id]??{}),
              ...(snapshot.fontOverrides[id]?[textFace]:[]),...snapshot.sharedBaseline[id]??[]])
            prospective.sharedInherited[id]=Object.fromEntries(Object.entries(treatment).filter(([key,value])=>
              value!==undefined && !excluded.has(key) && (!isButtonArtworkField(key) || mainMenuInteractionOwner(id,snapshot.instances[id]?.preset))))
          }
          const previousFields=designNumbers(snapshot),previousImages=imagesFor(snapshot)
          const fields=designNumbers(prospective),images=imagesFor(prospective),captions=captionsFor(prospective)
          const contentEdit=(command.command==="shared-set" || command.command==="shared-reset") && isCaptionWordingField(command.field)
          const linkingContent=command.command==="shared-apply"
          const changedCaptionUsers=new Set<string>()
          if(contentEdit || linkingContent){
            const change=(command.command==="shared-set" || command.command==="shared-reset") && isCaptionWordingField(command.field)?
              {field:command.field,value:command.command==="shared-set"?String(command.value):undefined}:undefined
            const {layer,resources}=projectCaptionTreatment(definition,captionLanguage,change)
            for(const id of users){
              if(!snapshot.captionOriginals[id])continue
              const own=snapshot.captionIndependent?.[id]
              const perUse=localizeCaption(own?.values??{},own?.caption,captionLanguage)
              const inherited=localizeCaption(own?.values??{},layer["text.caption"],captionLanguage)
              const next:CaptionValues & {fallbackWording?:CaptionFallback}={...perUse.local}
              const explicit=snapshot.captionLocalFields?.[id]??[]
              for(const field of captionWordingFields){
                if(explicit.includes(field) || snapshot.sharedBaseline[id]?.includes(field))continue
                const value=field==="text.key" || field==="text.fallback"?resources[field]:layer["text.caption"]?.translations[captionLanguage]?.values[field]
                if(value!==undefined)Object.assign(next,{[field]:value})
              }
              const active=captionContent(next["text.mode"]??snapshot.captionOriginals[id]["text.mode"])
              if(active && next[active]===undefined){
                const fallback=perUse.fallback()??inherited.fallback()
                if(fallback)next.fallbackWording=fallback
                else next[active]=snapshot.captionOriginals[id][active]??""
              }
              if(JSON.stringify(caption(id,next).lines)!==JSON.stringify(caption(id,captions[id]).lines) ||
                 next["text.mode"]!==captions[id]?.["text.mode"] || next["text.key"]!==captions[id]?.["text.key"])
                changedCaptionUsers.add(id)
              // A fallback-only change can keep the current pixels while still changing the resource contract.
              if(change && !explicit.includes(change.field))changedCaptionUsers.add(id)
              captions[id]=next
            }
          }
          const measurements:Record<string,SizeMeasurement>={}
          const sampleMeasurements:Record<string,Partial<Record<AppearanceSample,SizeMeasurement>>>={}
          for(const id of users){
            if(settingSliders.has(id)){
              const measurement=measureSettingSlider(id,fields,captions,prospective.fontOverrides[id]??prospective.sharedInherited[id]?.[textFace],images)
              if(measurement)measurements[id]=measurement
              continue
            }
            if(!movable(id))continue
            const source=snapshot.originals[id]
            if((fields[id]?.["layout.sizing"]??source["layout.sizing"])===SizingMode.Fixed){
              if(command.command==="shared-apply" || "field" in command && command.field==="layout.sizing"){
                const contentFields={...fields,[id]:{...fields[id],"layout.sizing":SizingMode.Content}}
                const face=captionFaces(prospective,id)("normal")
                const handle=face?await loadDesignFace(identity,face):undefined
                const measured=measure(id,contentFields,captions,"normal",undefined,{id:face,handle})
                if(measured)measurements[id]={...measured,...rowSize(id,contentFields,measured,images)}
              }
              continue
            }
            if(boundVisual(id)){
              const face=captionFaces(prospective,id)("normal")
              const handle=face?await loadDesignFace(identity,face):undefined
              const measurement=measure(id,fields,captions,"normal",undefined,{id:face,handle})
              if(measurement)measurements[id]=measurement
              continue
            }
            if(definition.kind!=="button-caption")continue
            const rounded=!!(fields[id]?.[surfaceCorner]??source[surfaceCorner]) &&
              !!requiredRadius(true,fields[id]?.[surfaceRadius]??source[surfaceRadius],{...source,...fields[id]}) && !!(fields[id]?.["button.treatment"]??source["button.treatment"])
            const changedNumber=(key:string)=>(previousFields[id]?.[key]??source[key])!==(fields[id]?.[key]??source[key])
            const paddingChanged=Object.values(paddingFields).some(changedNumber)
            const priorArtwork=layoutArtwork(id,previousImages),nextArtwork=layoutArtwork(id,images)
            const artworkLayoutChanged=["button.arrange","button.gap"].some(changedNumber) ||
              priorArtwork.length!==nextArtwork.length || priorArtwork.some(image=>!nextArtwork.includes(image))
            const sizingChanged=changedNumber("layout.sizing")
            const scaleChanged=changedNumber("text.scaleX") || changedNumber("text.scaleY")
            const wrappedMove=command.command==="shared-set-fields" && !!command.gesture &&
              (fields[id]?.["text.wrapRule"]??source["text.wrapRule"])!==TextWrap.NoWrap && hasCaptionLayout(id) &&
              mainMenuGeometry(id,previousFields,snapshot.originals,snapshot.hierarchy).x!==mainMenuGeometry(id,fields,snapshot.originals,snapshot.hierarchy).x
            const cornersChanged=rounded && (wrappedMove || scaleChanged || changedCaptionUsers.has(id) || sizingChanged || paddingChanged || artworkLayoutChanged || [surfaceRadius,...cornerRadiusFields,surfaceCorner,"button.treatment"].some(changedNumber))
            if(!cornersChanged && mainMenuHitSettings(id,fields,snapshot.originals).mode===HitArea.Source)continue
            const layoutChanged=sharedCaptionLayoutFields.some(field=>{
              const previous=previousFields[id]?.[field]??source[field]
              return previous!==(fields[id]?.[field]??source[field]) && (field==="text.scaleX" || field==="text.scaleY" || hasCaptionLayout(id))
            })
            const previousFace=captionFaces(snapshot,id),nextFace=captionFaces(prospective,id)
            const affected=new Set(changedSizeSamples(previousFields[id],fields[id],source))
            for(const {id:sample} of appearanceSamples)if(wrappedMove || scaleChanged || changedCaptionUsers.has(id) || sizingChanged || paddingChanged || artworkLayoutChanged || previousFace(sample)!==nextFace(sample))affected.add(sample)
            const samples=new Set(affected)
            if(layoutChanged || cornersChanged)samples.add("normal")
            const byFaceAndSize=new Map<string,SizeMeasurement>()
            for(const sample of samples){
              const face=nextFace(sample)
              const size=resolveSampleField(defaultMenuFontSize,textSize,fields[id],sample,source)
              const key=`${face??""}/${size}`
              let box=byFaceAndSize.get(key)
              if(!box){
                const handle=face?await loadDesignFace(identity,face):undefined
                const measured=measure(id,fields,captions,sample,size,{id:face,handle})
                if(!measured)continue
                box={...measured,...rowSize(id,fields,measured,images)}
                byFaceAndSize.set(key,box)
              }
              if(sample==="normal" && (layoutChanged || cornersChanged || wrappedMove))measurements[id]=box
              if(affected.has(sample))(sampleMeasurements[id]??={})[sample]=box
            }
          }
          command={...command,measurements,sampleMeasurements}
        }
      }else if(command.command==="behavior" || command.command==="reset" && command.field==="behavior.action"){
        const ids="elements" in command && command.elements?command.elements:"element" in command && command.element?[command.element]:[]
        const measurements:Record<string,SizeMeasurement>={}
        for(const id of ids){
          if(!movable(id) || mainMenuInteractionOwner(id,current.state.instances[id]?.preset))continue
          const face=captionFaces(current.state,id)("normal")
          const handle=face?await loadDesignFace(identity,face):undefined
          const size=measure(id,designNumbers(current.state),captionsFor(current.state),"normal",undefined,{id:face,handle})
          if(size)measurements[id]=size
        }
        command={...command,measurements}
      }else if(command.command==="move" && command.moves){
        const moves={...command.moves}
        for(const [element,{position}] of Object.entries(moves)){
          const measured=await measuredCommand({command:"move",element,position})
          if("measurement" in measured && measured.measurement)moves[element]={position,measurement:measured.measurement}
        }
        command={...command,moves}
      }else if((command.command==="set" || command.command==="reset") && "elements" in command && command.elements &&
          (changesButtonCorners(command.field??"") || isCaptionField(command.field))){
        const measurements:Record<string,SizeMeasurement>={}
        for(const element of command.elements){
          if(!isCaptionField(command.field) && !mainMenuInteractionOwner(element,current.state.instances[element]?.preset))continue
          const member=await measuredCommand({...command,element})
          if("measurement" in member && member.measurement)measurements[element]=member.measurement
        }
        command={...command,measurements}
      }else if((command.command==="set" || command.command==="reset") && command.field!=="core.parent" && command.field!=="core.order" && command.field!==focusOrder && !Object.values(focusDirections).some(field=>field===scopeField) && command.field!==runtimeCondition && command.field!==editorVisibility && command.field!==aspectLock && !(isImageResourceField(command.field) && "elements" in command && command.elements?.every(id=>radioStations.has(id))) && command.field!=="behavior.action" && !isImageSurfaceField(command.field??"") && !isAppearanceField(command.field??"") && command.field!==surfaceOpacity && !fieldState(command.field,surfaceOpacity) && "elements" in command && command.elements){
        const measurements:Record<string,SizeMeasurement>={}
        const proposal=selectionLayoutEdit(command.elements,command.field!,command.command==="set" && typeof command.value==="number"?command.value:undefined,
          designNumbers(current.state),current.state.originals,current.state.hierarchy)
        if(proposal.error)throw Error(proposal.error)
        for(const element of command.elements){
          const face="faceValues" in command?command.faceValues[element]:undefined
          const member=face===null && "faceValues" in command?{command:"reset" as const,element,field:command.field,resetTarget:command.resetTarget}:{...command,element}
          const measured=await measuredCommand(member,proposal.fields,face??selectedFont)
          if("measurement" in measured && measured.measurement)measurements[element]=measured.measurement
        }
        command={...command,measurements}
      }else command=await measuredCommand(command)
      if(owner.current!==current)return false
      const revision=current.state.revision
      const input={...command,...(Object.keys(localSamples).length?{sampleMeasurements:localSamples}:{}),identity,revision}
      const submit=async(retryToken?:string)=>{
        if(owner.current!==current || current.state.revision!==revision)return false
        const next=await window.studio.edit(input,retryToken)
        if(owner.current===current){
          // Publish the native handle with the saved reference so the first frame can use the exact face.
          if(selectedFont && selectedHandle!==undefined)rememberDesignFace(identity,selectedFont,selectedHandle)
          installImageCatalogue(next.imageAssets,next.imageIssues)
          setUsedImages(next.imageAssets,next.imageUses,next.imageIssues)
          const priorHierarchy=screenHierarchy(current.state.hierarchy,docs.active)
          const nextHierarchy=screenHierarchy(next.hierarchy,docs.active)
          current.state=next;setAuthored(next);setMessage("")
          // A completed write may select its result only while the initiating inspection is still current.
          const sameInspection=docs.navigation.current===requestedNavigation
          if(sameInspection && priorHierarchy?.parents[docs.selected] && !nextHierarchy?.parents[docs.selected]){
            const parent=hierarchyAncestors(docs.selected,priorHierarchy.parents)
              .find(key=>key===docs.active || nextHierarchy?.parents[key])??docs.active
            setSelectionBatch(undefined)
            docs.revealInstance(parent,docs.active,hierarchyAncestors(parent,nextHierarchy?.parents??{}))
            requestAnimationFrame(()=>{
              if(document.activeElement===document.body)
                document.querySelector<HTMLElement>('[data-instance-id="'+CSS.escape(parent)+'"]')?.focus()
            })
          }
          if(sameInspection && (command.command==="insert" || command.command==="duplicate" || command.command==="paste")){
            const last=next.history.at(-1),id=last?.element
            if(id && Object.hasOwn(next.instances,id)){
              const screen=next.instances[id].screen??id.split("/",1)[0]
              docs.revealInstance(id,screen,hierarchyAncestors(id,screenHierarchy(next.hierarchy,screen)?.parents??{}))
              setSelectionBatch(last.roots && last.roots.length>1?{primary:id,ids:last.roots}:undefined)
            }
          }
          if(sameInspection && (command.command==="hierarchy" && command.elements.includes(docs.selected) ||
            command.command==="reset" && command.field==="core.parent" && (command.element===docs.selected || command.elements?.includes(docs.selected)))){
            docs.revealInstance(docs.selected,docs.active,hierarchyAncestors(docs.selected,nextHierarchy?.parents??{}))
          }
          if(command.command==="shared-create" || command.command==="shared-duplicate"){
            const design=next.history.at(-1)?.element
            if(design && next.sharedDesigns[design]){
              setNewSharedName("")
              setSharedChoice({owner:command.command==="shared-create"?command.element:docs.selected,design})
            }
          }
          if(command.command==="shared-set" || command.command==="shared-reset")setSharedDraft(undefined)
        }
        return owner.current===current
      }
      submittedWrite.current={identity,revision,submit}
      return submit()
    }).catch(error=>{
      if(owner.current===current){
        if(typeof request!=="function" && request.command==="shared-set")setSharedDraft(undefined)
        if(writeNotice.current?.state!=="save-failed" && writeNotice.current?.state!=="recovery-required")setMessage(String(error))
      }
      return false
    })
    pendingEdit.current=result
    edits.current=result.then(()=>{
      if(saving) setSavingFields(fields=>fields.filter(field=>field!==saving))
      if(pendingEdit.current===result) pendingEdit.current=null
    })
    return result
  }
  function retryWrite(){
    const failed=failedWrite.current
    const current=owner.current
    if(!current || !persistence?.token || persistence.state!=="save-failed" || busy || playing || pendingEdit.current)return
    if(current.identity!==persistence.identity || current.state.revision!==persistence.revision)return
    const token=persistence.token
    const result=edits.current.then(async()=>{
      if(failed){
        submittedWrite.current=failed
        return failed.submit(token)
      }
      const next=await window.studio.edit({identity:current.identity,revision:persistence.revision},token)
      if(owner.current!==current)return false
      installImageCatalogue(next.imageAssets,next.imageIssues)
      setUsedImages(next.imageAssets,next.imageUses,next.imageIssues)
      current.state=next;setAuthored(next);setMessage("")
      return true
    }).catch(error=>{
      if(owner.current===current)setMessage(String(error))
      return false
    })
    pendingEdit.current=result
    edits.current=result.then(()=>{if(pendingEdit.current===result)pendingEdit.current=null})
  }
  async function discardWrite(){
    if(!persistence || busy || playing || pendingEdit.current)return
    const repair=persistence.archive?{archive:persistence.archive}:persistence.token?{discard:persistence.token}:undefined
    if(!repair)return
    try{
      await window.studio.edit({identity,revision:persistence.revision},repair)
      setMessage("")
    }catch(error){setMessage(String(error))}
  }
  function canCopyElements(ids:string[]){
    return !playing && !busy && !!authored && ids.length>0 && ids.every(id=>activeHierarchy?.duplicable.includes(id))
  }
  function copyElements(ids:string[]){
    if(!identity || !authored || !canCopyElements(ids))return
    const revision=authored.revision
    const before=pendingCopy.current?.ready??Promise.resolve()
    const ready=before.then(()=>window.studio.copyElements(identity,revision,ids)).catch(error=>{
      if(owner.current?.identity===identity)setMessage(String(error))
      return undefined
    })
    const requested={identity,ready}
    pendingCopy.current=requested
    setElementClipboard(undefined)
    void ready.then(token=>{
      if(pendingCopy.current!==requested)return
      pendingCopy.current=undefined
      if(owner.current?.identity===identity && token)setElementClipboard({identity,token})
    })
  }
  function insertionParent(id:string){
    const owner=docs.owners.get(id)
    if(owner?.instance?.preset==="container")return id
    return owner?.parent && authored?.instances[owner.parent]?.preset==="container"?owner.parent:docs.active
  }
  function canOpenElementPicker(parent:string){
    return !!authored && !!availableLanguage && !playing && !busy && !locked(parent) &&
      eligiblePresets(parent,authored.instances).length>0
  }
  function openElementPicker(parent:string){
    if(!canOpenElementPicker(parent))return
    if(browserTab!=="Elements")changeBrowserTab("Elements")
    setPickerParent(parent)
  }
  function pasteDestination(id:string){
    if(!authored || !identity || playing || busy)return
    if(docs.owners.get(id)?.kind==="screen")return !locked(id)?id:undefined
    const h=screenHierarchy(authored.hierarchy,id.split("/",1)[0])
    if(!h)return
    const dest=id===h.parent || Object.hasOwn(h.children,id)?id:h.duplicable.includes(id)?h.parents[id]:undefined
    return dest && !locked(dest)?dest:undefined
  }
  function canOfferPaste(id:string){
    return !!identity && elementClipboard?.identity===identity && !!pasteDestination(id)
  }
  async function pasteElements(id:string){
    const parent=pasteDestination(id)
    if(!parent)return
    const token=pendingCopy.current?.identity===identity?await pendingCopy.current.ready:elementClipboard?.token
    if(!token || owner.current?.identity!==identity){
      setMessage("Copy an eligible element in this installation before pasting.")
      return
    }
    await edit({command:"paste",parent,token})
  }
  function orderingItems(ids:string[],target:string){
    if(!authored || !activeHierarchy || playing || busy || !ids.length || ids.some(id=>!activeHierarchy.available.includes(id)))return null
    const h=activeHierarchy
    const groups=hierarchyOrderGroups(h,ids)
    function canMove(edge:"front"|"back"){
      for(const [parent,group] of groups){
        const order=h.children[parent]
        const range=edge==="front"?order.slice(-group.length):order.slice(0,group.length)
        if(range.some((key,index)=>group[index]!==key))return true
      }
      return false
    }
    const send=(edge:"front"|"back")=>void edit({command:"order-selection",elements:ids,edge,expectedRevision:authored.revision})
    const resetParent=canResetHierarchyParents(h,ids,authored.editor)
    const resetRank=canResetHierarchyOrder(h,ids)
    return <>
      <ContextMenuItem disabled={!canMove("front")} onClick={()=>send("front")}><BringToFront/>Bring to Front</ContextMenuItem>
      <ContextMenuItem disabled={!canMove("back")} onClick={()=>send("back")}><SendToBack/>Send to Back</ContextMenuItem>
      {resetRank && <ContextMenuItem onClick={()=>void edit(ids.length===1?{command:"reset",element:target,field:"core.order"}:
        {command:"reset",elements:ids,field:"core.order",expectedRevision:authored.revision})}><RotateCcw/>Reset Visual Order</ContextMenuItem>}
      {resetParent && <ContextMenuItem onClick={()=>void edit(ids.length===1?{command:"reset",element:target,field:"core.parent"}:
        {command:"reset",elements:ids,field:"core.parent",expectedRevision:authored.revision})}><RotateCcw/>Reset Parent</ContextMenuItem>}
    </>
  }
  function canDeleteElements(ids:string[]){
    return !playing && !busy && !!authored && ids.length>0 && ids.every(id=>activeHierarchy?.deletable?.includes(id))
  }
  function deleteElements(ids:string[]){
    if(authored && canDeleteElements(ids))void edit({command:"delete",elements:ids,expectedRevision:authored.revision})
  }
  function duplicate(ids:string[]){
    if(canCopyElements(ids))void edit(saved=>({command:"duplicate",elements:ids,expectedRevision:saved.revision}))
  }
  function sharedGestureEligible(element:string,gesture:CanvasGeometryGesture){
    if(!activeShared || !sharedDefinition || authored?.sharedLinks[element]!==activeShared || locked(element))return false
    const fields=gesture==="move"?["layout.x","layout.y"]:gesture==="resize"?
      ["layout.x","layout.y","layout.width","layout.height"]:["transform.rotation"]
    if(gesture!=="rotate" && Object.hasOwn(originals?.[element]??{},"layout.placement")){
      const placement=movable(element)?mainMenuGeometry(element,committed,originals!,authored.hierarchy).placement:
        standardRowGeometry(docs.owners.get(element)?.screen,element,committed)?.placement
      if(placement!==undefined && placement!==PlacementMode.Explicit)fields.push("layout.placement")
    }
    return fields.every(field=>{
      if(!Object.hasOwn(originals?.[element]??{},field) || !inherits(element,field))return false
      if(isSourceStyleDefinition(sharedDefinition))return isSourceStyleField(sharedDefinition.kind,field)
      if(sharedDefinition.kind==="container")return false
      return sharedDefinition.kind!=="polygon" || field==="transform.rotation"
    })
  }
  function sharedGesture(design:string,element:string,gesture:CanvasGeometryGesture,fields:Record<string,number>,
                         saved:AuthoredRevision,expectedRevision:number):EditCommand{
    return {command:"shared-set-fields",design,element,gesture,fields:geometryFields(element,fields,saved),expectedRevision}
  }
  async function moveCanvas(element:string,position:Point,expectedRevision:number){
    if(activeShared && authored)await edit(sharedGesture(activeShared,element,"move",
      {"layout.x":position.x,"layout.y":position.y},authored,expectedRevision))
    else await edit({command:"move",element,position,expectedRevision,preserveRowFlow:true})
  }
  async function resizeCanvas(element:MovableElement,box:LayoutBox,expectedRevision:number){
    if(activeShared && authored)await edit(sharedGesture(activeShared,element,"resize",canvasBoxFields(box),authored,expectedRevision))
    else await edit({command:"resize",element,box,expectedRevision})
  }
  async function transformCanvas(command:TransformCommand){
    if(!activeShared){await edit(command);return}
    if(!authored || command.elements.length!==1)return
    const [element]=command.elements,transform=command.transforms[element]
    if(!transform || Object.keys(command.transforms).length!==1)return
    const fields:Record<string,number>={}
    if("x" in transform)Object.assign(fields,{"layout.x":transform.x,"layout.y":transform.y})
    if("width" in transform)Object.assign(fields,{"layout.width":transform.width,"layout.height":transform.height})
    if("rotation" in transform)fields["transform.rotation"]=transform.rotation
    await edit(sharedGesture(activeShared,element,command.command==="resize-selection"?"resize":"rotate",fields,authored,command.expectedRevision))
  }
  async function nudge(element:MovableElement,delta:Point,shared:SharedGeometryPreview|undefined,
                       onPrepared:(target:PreparedNudge)=>void) {
    await edit(saved=>{
      const start=mainMenuGeometry(element,designNumbers(saved),saved.originals,saved.hierarchy)
      const position=offsetPosition(element,start,delta)
      onPrepared({revision:saved.revision,position})
      if(shared)return sharedGesture(shared.design,element,"move",{"layout.x":position.x,"layout.y":position.y},saved,saved.revision)
      return {command:"move",element,position,preserveRowFlow:true}
    })
  }
  const rect = () => {
    const {x,y,width,height} = viewport.current!.getBoundingClientRect()
    return {x,y,width,height}
  }
  useEffect(() => {
    const synchronize = (value:StudioAppearance) => {
      document.documentElement.classList.toggle("dark",value.dark)
      setAppearance(value)
    }
    const off = window.studio.appearance(synchronize)
    window.studio.preferences().then(synchronize)
    const failed = window.studio.gameFailure(reason => { setPlaying(false); setMessage("Game closed. " + reason) })
    const stopGameText=window.studio.gameText(update=>{
      if(owner.current?.identity===update.identity) setInventory(update.gameText)
      else pendingGameText.current=update
    })
    const stopIssues=window.studio.imageIssues(({identity,revision,issues})=>{
      const current=owner.current
      if(current?.identity!==identity || current.state.revision!==revision)return
      current.state={...current.state,imageIssues:issues}
      installImageCatalogue(current.state.imageAssets,issues)
      setUsedImages(current.state.imageAssets,current.state.imageUses,issues)
      setAuthored(current.state)
    })
    const stopPersistence=window.studio.persistence(update=>{
      if(owner.current?.identity!==update.identity)return
      writeNotice.current=update
      if(update.state==="save-failed" && submittedWrite.current?.revision===update.revision)
        failedWrite.current=submittedWrite.current
      if(update.state==="saved" || update.state==="recovery-required")failedWrite.current=undefined
      setPersistence(update)
    })
    return () => { off(); failed(); stopGameText(); stopIssues(); stopPersistence() }
  }, [])
  useEffect(() => {
    if (!playing || !viewport.current) return
    const observer = new ResizeObserver(() => { window.studio.bounds(rect()) })
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [playing])
  useEffect(()=>{
    const area=viewport.current
    if(!area) return
    const update=()=>{
      if(area.clientWidth>0 && area.clientHeight>0)setFitZoom(Math.min(area.clientWidth/preview.width,area.clientHeight/preview.height))
    }
    update()
    const resize=new ResizeObserver(update);resize.observe(area)
    return ()=>resize.disconnect()
  },[hasCanvas,map,preview])
  const currentWheelView=useEffectEvent(()=>({...camera,zoom}))
  const commitWheelView=useEffectEvent(changeView)
  useLayoutEffect(()=>{
    const area=viewport.current
    if(!area || !hasCanvas || open)return

    let pending: (CanvasView & {zoom:number}) | undefined
    let frame: number | undefined
    const wheel=(event:WheelEvent)=>{
      if(!event.ctrlKey || event.altKey || event.metaKey || event.buttons || event.defaultPrevented)return
      const mode=event.deltaMode
      if(!event.deltaY)return
      event.preventDefault()
      const bounds=area.getBoundingClientRect()
      const deltaPixels=event.deltaY*(mode===WheelEvent.DOM_DELTA_LINE?16:mode===WheelEvent.DOM_DELTA_PAGE?bounds.height:1)
      const previous=pending??currentWheelView()
      const next=Math.max(zoomPresets[0],Math.min(zoomPresets.at(-1)!,previous.zoom*2**(-deltaPixels/300)))
      if(deltaPixels<0?next<=previous.zoom:next>=previous.zoom)return
      const x=event.clientX-bounds.left-bounds.width/2
      const y=event.clientY-bounds.top-bounds.height/2
      // Keep the same document point under the pointer as the scale changes.
      const ratio=next/previous.zoom
      const limitPan=(value:number)=>Math.max(-100000,Math.min(100000,value))
      pending={...previous,zoom:next,panX:limitPan(x-(x-previous.panX)*ratio),panY:limitPan(y-(y-previous.panY)*ratio)}
      frame??=requestAnimationFrame(()=>{
        frame=undefined
        const view=pending
        pending=undefined
        if(view)commitWheelView(view)
      })
    }
    area.addEventListener("wheel",wheel,{passive:false})
    return ()=>{
      area.removeEventListener("wheel",wheel)
      if(frame!==undefined)cancelAnimationFrame(frame)
    }
  },[hasCanvas,open,identity,docs.active])
  useEffect(()=>{
    function keys(e:KeyboardEvent){
      if(e.defaultPrevented || e.isComposing || open || playing || busy || map || !name || e.metaKey || e.altKey) return
      const target=e.target instanceof HTMLElement?e.target:null
      if(!target || target.closest('input,textarea,select,[contenteditable=true],[role=menu],[role=dialog],[role=combobox]')) return
      const key=e.key.toLowerCase()
      if(navigationOpen && target.closest(".navigation-map,.design-toolbar")){
        if(e.ctrlKey && ["z","y","c","v","d","w","tab"].includes(key))e.preventDefault()
        return
      }
      if(!e.ctrlKey){
        if(key==="delete" && !e.shiftKey && (target.matches("canvas.design-surface") || target.closest('[role="tree"]')) && canDeleteElements(selectionIds)){
          e.preventDefault()
          if(!e.repeat)deleteElements(selectionIds)
        }
        return
      }
      if(!e.shiftKey && (key==="z"||key==="y")){
        if(key==="z"?authored?.canUndo:authored?.canRedo){
          e.preventDefault();if(!e.repeat)edit({command:key==="z"?"undo":"redo"})
        }
        return
      }
      const canvas=target.matches("canvas.design-surface")
      const canvasView=canvas || target.classList.contains("design-pan-surface")
      if(!e.shiftKey && (canvas || target.closest('[role="tree"]'))){
        if(key==="c" && canCopyElements(selectionIds)){e.preventDefault();if(!e.repeat)void copyElements(selectionIds);return}
        if(key==="v" && pasteDestination(docs.selected)){e.preventDefault();if(!e.repeat)pasteElements(docs.selected);return}
      }
      if(key==="d" && !e.shiftKey && (canvas || target.closest('[role="tree"]')) && canCopyElements(selectionIds)){
        e.preventDefault();if(!e.repeat)duplicate(selectionIds)
        return
      }
      if(canvasView && (key==="+" || key==="=" || key==="-")){
        e.preventDefault()
        const next=key==="-"?[...zoomPresets].reverse().find(n=>n<zoom-0.001):zoomPresets.find(n=>n>zoom+0.001)
        if(next) changeView({...camera,zoom:next})
        return
      }
      if(!canvasView && !target.closest(".documents")) return
      if(key==="tab" && docs.tabs.length>1){
        e.preventDefault()
        if(!e.repeat){
          const at=docs.tabs.indexOf(docs.active)
          void docs.open(docs.tabs[(at+(e.shiftKey?-1:1)+docs.tabs.length)%docs.tabs.length]).then(opened=>{
            if(opened)requestAnimationFrame(()=>document.querySelector<HTMLElement>('.document-tab[data-active=true] [role=tab]')?.focus())
          })
        }
      }else if(key==="w" && !e.shiftKey && docs.active){e.preventDefault();if(!e.repeat)docs.close(docs.active)}
    }
    window.addEventListener("keydown",keys)
    return ()=>window.removeEventListener("keydown",keys)
  })
  async function play() {
    if (!name || busy) return
    if (playing) { await window.studio.hide(); setPlaying(false); return }
    setBusy(true); setMessage("")
    try { await edits.current;setNavigationSession("");await window.studio.play(rect()); setPlaying(true) }
    catch (e) { setMessage(String(e)) }
    finally { setBusy(false) }
  }
  async function connectDialog() {
    if(open || busy) return
    try {
      if(name){
        await edits.current
        dialogLease.current=await window.studio.beginGameDialog(identity)
        setFolder(activeFolder.current)
      }
      setOpen(true)
    }catch(e){setMessage(String(e))}
  }
  async function dialogClosed(){
    const lease=dialogLease.current
    dialogLease.current=null
    if(lease){
      try{await window.studio.endGameDialog(lease,rect())}
      catch(e){setMessage(String(e));setPlaying(false)}
    }
  }
  const sharedScopeDisabled=playing||busy
  const sharedOwner=docs.selectedOwner
  function artworkSampling(element:string){
    const sampling=buttonSampler(buttonReferences(committedImages[element]??{},imageOriginals?.[element]))
    return sampling && {...sampling,clampError:buttonCoordinatesOutsideClamp(originals?.[element]??{},committed[element]??{})?clampUvError:null}
  }
  function imageSampling(element:string) {
    const selection=selectedImage(element,committedImages)
    const fill=committed[element]?.["surface.fill"]??originals?.[element]?.["surface.fill"]
    if(!selection && fill!==2)return undefined
    const backing=({...imageOriginals?.[element],...committedImages[element]})[frameTexture] as ImageId|null|undefined
    const repeatable=isContainer(element) || mainFrames.includes(element) || highlightOwners.has(element)?!!backing && frontendImages[backing].repeatable:selection && imageRepeatable(selection)
    const restricted=fill===2 && backing && !frontendImages[backing].repeatable
    return {tileError:!repeatable?imageTileError:restricted?"Tile requires a repeatable Background Image.":null,
      wrapError:!repeatable?imageWrapError:restricted?"Wrap requires a repeatable Background Image.":null,
      clampError:editedOutsideClamp(committed[element]??{},originals?.[element]??{})?clampUvError:null}
  }
  function imageSurface(element:string):SurfaceItem {
    const fields:SurfaceItem["fields"]={...originals?.[element],...committed[element],...authored?.appearanceOriginals[element],
      ...committedAppearance[element],
      [frameTexture]:({...imageOriginals?.[element],...committedImages[element]})[frameTexture] as ImageId|null|undefined,
      "surface.borderWidth":committed[element]?.["surface.borderWidth"]??(authoredInstance(element)?originals?.[element]?.["surface.borderWidth"]??1:1)}
    const size=element===mainCursorSprite?cursor?.size:
      movable(element)?extent(element,committed,committedCaptions):undefined
    const polygon=mainFrames.includes(element) || highlightOwners.has(element)
    if(mainFrames.includes(element)){
      const tint=frameFill(fields["surface.fill"],committedAppearance[element],frameTint!)
      if(tint)fields["surface.color"]=tint
    }
    const button=mainMenuInteractionOwner(element,authored?.instances[element]?.preset)
    if(button){
      const treatment=committed[element]?.["button.treatment"]??originals?.[element]?.["button.treatment"]??ButtonTreatment.Transparent
      fields["surface.fill"]??=Number(treatment===ButtonTreatment.Filled)
      fields["surface.border"]??=Number(treatment===ButtonTreatment.Flat)
    }
    return {fields,polygon,button,radiusLimit:size?Math.min(size.width,size.height)/2:0}
  }
  function inspectorFace(id:string,sample:AppearanceSample,target?:"baseline"|"shared"){
    const role=sourceFontRole(docs.owners.get(id))??"Heading"
    const source=authored?.fontOriginals[id]??defaultFaceIds[role]
    if(!authored)return source
    const fields:Record<string,FontFaceId|undefined>={...sharedStateFaces(authored.sharedInherited[id]),...authored.stateFontOverrides[id],
      [textFace]:authored.fontOverrides[id]??authored.sharedInherited[id]?.[textFace]}
    if(target){
      const key=sample==="normal"?textFace:stateField(sample,textFace)
      const definition=authored.sharedDesigns[authored.sharedLinks[id]]
      const shared=definition?.kind==="caption" || definition?.kind==="button-caption"?definition.fields[key]:undefined
      if(target==="shared" && shared)fields[key]=shared
      else delete fields[key]
    }
    return resolveSampleField(source,textFace,fields,sample,authored.stateFontOriginals[id])??source
  }
  function visualStateSource(id:string):VisualStateSource|undefined{
    if(!boundVisual(id))return
    return {kind:id===mainLogo || isAuthoredImage(id)?"image":"caption",fields:{
      ...originals?.[id],...committed[id],...authored?.appearanceOriginals[id],...committedAppearance[id],
    }}
  }
  const selectedLayouts=selectionIds.flatMap(id=>{
    if(!multiple || !authored || !originals?.[id])return []
    const specs=isHeading(id)?elementNumbers(mainHeading):elementNumbers(id,authored.instances[id]?.preset)
    if(!specs)return []
    const inspected=gestureFields?design:committed
    const size=movable(id) && specs["layout.width"]?extent(id,inspected,committedCaptions,sampleFor(id)):undefined
    const previewSize=movable(id) && specs["layout.width"] && inspected[id]!==design[id]?
      extent(id,design,committedCaptions,sampleFor(id)):size
    const geometry=movable(id) && specs["layout.x"] && specs["layout.y"]?
      {...mainMenuGeometry(id,inspected,originals,authored.hierarchy),...motionPositions?.[id]}:undefined
    const linkedDesign=authored.sharedDesigns[authored.sharedLinks[id]]
    const button=Object.hasOwn(specs,"button.treatment")
    const resolvedUvs=(fields:FieldValues)=>specs[frameUvFields[0]]?spriteUvValues(originals[id],fields[id]??{},
      (fields[id]?.[imageFit]??originals[id][imageFit])===ImageFit.Tile && !button && !isAuthoredImage(id)?spriteUvBias:0):undefined
    const framing=mainFrames.includes(id)
    const fill=framing && frameFill(inspected[id]?.["surface.fill"]??originals[id]["surface.fill"],committedAppearance[id],frameTint!)
    const surfaceActive=!button || (inspected[id]?.["button.treatment"]??originals[id]["button.treatment"])!==ButtonTreatment.Transparent
    const selected=specs[imageFit]?selectedImage(id,committedImages):undefined
    const artImages=mainMenuInteractionOwner(id,authored.instances[id]?.preset)?buttonStateImages(committedImages[id]??{},imageOriginals?.[id]):[]
    const art=buttonResource(id,"button.art",sampleLayers(sampleFor(id)),committedImages)?.image??artImages[0]
    const artValues={...originals[id],...inspected[id]}
    const crop=art?buttonCrop(art,artValues):selected?cropFor(id,inspected,committedImages):undefined
    return [{station:radioStations.has(id)?{normal:selectedImage(id,committedImages)!,art:committedImages[id]?.[selectedStationArt] as ImageId|null|undefined,tints:committedAppearance[id]??{}}:undefined,visualState:visualStateSource(id),arrangement:arrangementOwner(id),geometry,surface:surfaceActive && (specs[imageFit] || specs["surface.fill"])?imageSurface(id):undefined,
      framePaint:fill?{fill,values:committedAppearance[id]??{}}:undefined,
      font:specs[textSize]?(sample:AppearanceSample,target?:"baseline"|"shared")=>inspectorFace(id,sample,target):undefined,
      localFields:[...Object.keys(authored.overrides[id]??{}),...Object.keys(authored.imageOverrides[id]??{}),...Object.keys(authored.appearanceOverrides[id]??{}),
        ...Object.keys(authored.stateFontOverrides[id]??{}),...(authored.fontOverrides[id]?[textFace]:[]),...authored.captionLocalFields?.[id]??[],
        ...(authored.captionModeBaselines[id]!==undefined?["text.mode"]:[])],
      caption:authored.captionOriginals[id]?{values:{...authored.captionOriginals[id],...committedCaptions[id]},stored:committedCaptions[id]??{},
        resolved:caption(id,designCaptions[id]),key:authored.localizedCaptions[id]?.key}:undefined,
      id,specs,original:originals[id],overrides:authored.overrides[id]??{},effective:{...originals[id],...inspected[id]},
      previewValues:{...originals[id],...design[id]},previewSize,
      uvs:resolvedUvs(inspected),previewUvs:resolvedUvs(design),
      crop:crop && art?{source:frontendImages[art],values:crop,limits:buttonCropLimits(artImages,artValues)}:
        crop && selected?{source:frontendImages[selected.image],values:crop}:undefined,
      size,contentSize:movable(id) && size?.sizing===SizingMode.Fixed?extent(id,{...inspected,[id]:{...inspected[id],"layout.sizing":SizingMode.Content}},
        committedCaptions,sampleFor(id)):size,
      minimumSize:minimumRadius(id)*2,
      sourceHit:mainMenuInteractionOwner(authored.instances[id]?.source??id),
      sampling:mainMenuInteractionOwner(id,authored.instances[id]?.preset)?artworkSampling(id):specs[imageFit] || framing || highlightOwners.has(id)?imageSampling(id):undefined,
      explicitSizeLimits:authored.instances[id]?.explicitSizeLimits,
      interaction:rowInteraction.get(id),condition:conditionInspector(id),
      hit:movable(id) && stateOwner(id)?mainMenuHitSettings(id,inspected,originals):undefined,
      captionColours:authored.appearanceOriginals[id]?.[textColour]?
        {original:authored.appearanceOriginals[id],values:committedAppearance[id]??{}}:undefined,
      artworkResources:mainMenuInteractionOwner(id,authored.instances[id]?.preset)?{values:committedImages[id]??{},original:imageOriginals?.[id],
        shared:linkedDesign?.kind==="button-caption"?linkedDesign.fields:undefined}:undefined,
      artworkAt:mainMenuInteractionOwner(id,authored.instances[id]?.preset)?(sample:AppearanceSample)=>buttonResource(id,"button.art",sampleLayers(sample))?.image??null:undefined,
      sharedKind:linkedDesign?.kind,container:isContainer(id),
      captionLayout:hasCaptionLayout(id),heading:isHeading(id),
      inherited:authored.sharedInherited[id]??{},
      pinned:authored.sharedBaseline[id]??[],created:!!authored.instances[id]}]
  })
  const selectionDraftKey=(field:string)=>`${isLocalizedCaptionField(field)?field+"@"+captionLanguage:field}@${selectionKey}`
  const editorFlags=multiple?selectionIds.flatMap(id=>{
    const row=docs.owners.get(id)
    if(!row || !hasMenuEditorFlags(id) || row.kind==="screen")return []
    let inherited=false,externalLock=false
    for(let parent=row.parent;parent;parent=docs.owners.get(parent)?.parent){
      if(authored?.editor[parent]?.["editor.lock"]){
        inherited=true
        if(!selectionIds.includes(parent))externalLock=true
      }
    }
    return [{visible:authored?.editor[id]?.[editorVisibility]!==0,locked:locked(id),inherited,externalLock}]
  }):[]
  const paint:SelectionPaint|undefined=authored?{
    groups:(sample,query)=>groupedColours(authored,selectionIds,id=>docs.owners.get(id)?.label??id,sample,query),
    preview:(members,value)=>setColourPreview(value?{identity,selection:selectionKey,revision:authored.revision,members,value}:null),
    apply:(sample,group,change)=>void edit({command:"replace-colour",elements:selectionIds,expectedRevision:authored.revision,
      sample,source:group.value,members:group.members,...change}),
    drafts:Object.fromEntries(Object.entries(docs.numericDrafts[sortedSelection[0]]??{}).filter(([key])=>
      key.startsWith("selectionColour.") && key.endsWith("@"+selectionKey)).map(([key,text])=>[key.split("@")[0],text])),
    remember:(field,text)=>docs.setFieldDraft(selectionDraftKey(field),text,sortedSelection[0]),
  }:undefined
  const sharedKind=sourceStyleKind(docs.selected)??(mainFrames.includes(docs.selected)?"polygon":isContainer(docs.selected)?"container":sharedImageOwner(docs.selected,sharedOwner?.instance?.preset)?"image":buttonSelection?"button-caption":
    supportsCaptionTypography(docs.selected,sharedOwner?.instance?.preset) || hudSelection || standardMenuTextRole(docs.selected) || authored?.captionOriginals[docs.selected]?"caption":undefined)
  const sharedOptions=Object.entries(authored?.sharedDesigns??{}).map(([id,definition])=>({id,name:definition.name,kind:definition.kind,fields:definition.fields,
    insertionPreset:definition.kind==="button-caption"?definition.insertionPreset:undefined,
    placement:definition.kind==="caption" || definition.kind==="button-caption"?definition.fields["layout.placement"]:undefined}))
  const choice=sharedChoice?.owner===docs.selected?sharedChoice.design:selectedShared??""
  const chosenDefinition=choice?authored?.sharedDesigns[choice]:undefined
  const isManaging=sharedManager===docs.selected
  const sharedUses=activeShared?Object.entries(authored?.sharedLinks??{}).filter(([element,id])=>id===activeShared && !promptCaptionContext(element)).map(([element])=>element):[]
  function sharedVisualSources():VisualStateSource[]{
    if(!sharedDefinition || !authored || sharedDefinition.kind!=="image" && sharedDefinition.kind!=="caption")return []
    const kind=sharedDefinition.kind
    const active=sharedUses.filter(boundVisual)
    const ids=active.length?active:[kind==="image"?mainLogo:mainHeading]
    return ids.map(id=>({kind,fields:{...authored.originals[id],...authored.appearanceOriginals[id],...sharedDefinition.fields}}))
  }
  const captionPositionUsers=sharedUses.flatMap(id=>{
    const geometry=movable(id) && originals?.[id]?.["layout.x"]!==undefined?
      mainMenuGeometry(id,committed,originals,authored?.hierarchy):standardRowGeometry(docs.owners.get(id)?.screen,id,committed)
    return geometry?[geometry]:[]
  })
  function sharedFaceIds(fields:SharedCaptionFields){
    const faces=fields as Record<string,FontFaceId>
    if(!sharedUses.length){
      const exact=resolveSampleField<FontFaceId|undefined>(undefined,textFace,faces,sharedSample)
      return exact?[exact]:[]
    }
    const references=sharedUses.map(id=>{
      const role=sourceFontRole(docs.owners.get(id))??"Heading"
      const base=authored?.fontOriginals[id]??defaultFaceIds[role]
      return resolveSampleField(base,textFace,faces,sharedSample,authored?.stateFontOriginals[id])
    })
    return [...new Set(references)]
  }
  const captionDefinition=sharedDefinition?.kind==="caption" || sharedDefinition?.kind==="button-caption"?sharedDefinition:undefined
  const sampledField=sharedSample==="normal"?textFace:stateField(sharedSample,textFace)
  const definitionFaces=captionDefinition?sharedFaceIds(captionDefinition.fields):[]
  const definitionSizes=captionDefinition?[...new Set(sharedUses.length?sharedUses.map(id=>
    resolveSampleField(defaultMenuFontSize,textSize,captionDefinition.fields as Record<string,number>,sharedSample,authored?.originals[id])):
    [resolveSampleField<number|undefined>(undefined,textSize,captionDefinition.fields as Record<string,number>,sharedSample)])]
    .filter((value):value is number=>value!==undefined):[]
  const resetFaces=captionDefinition?sharedFaceIds({...captionDefinition.fields,[sampledField]:captionDefinition.baseline[sampledField]}):[]
  function inherits(element:string,field:string,kind=sharedDefinition?.kind) {
    const target=kind==="image"?sharedImageTarget(element,field):stationProperty(element,field)
    if(!target)return false
    if(isCaptionWordingField(target))return !!authored?.captionOriginals[element] && !authored.captionLocalFields?.[element]?.includes(target)
      && !authored.sharedBaseline[element]?.includes(target)
    const local=isImageResourceField(target)?authored?.imageOverrides[element]:isAppearanceField(target)?
      authored?.appearanceOverrides[element]:authored?.overrides[element]
    return !Object.hasOwn(local??{},target) && !authored?.sharedBaseline[element]?.includes(target)
  }
  const definitionPaint:SelectionPaint|undefined=authored && activeShared && sharedDefinition?{
    groups:(sample,query)=>groupedColours(authored,[activeShared],()=>sharedDefinition.name,sample,query,true),
    apply:(sample,group,change)=>{
      if("resetTarget" in change && change.resetTarget!=="baseline")return
      void edit({command:"shared-replace-colour",design:activeShared,sample,source:group.value,fields:group.members[activeShared],
        ...("value" in change?{value:change.value}:{resetTarget:"baseline"})})
    },
    preview:(members,value)=>{
      const linked:ColourMembers={}
      for(const id of sharedUses){
        const fields=members[activeShared].filter(field=>inherits(id,field)).map(field=>
          sharedDefinition.kind==="image"?sharedImageTarget(id,field):field).filter(isAppearanceField)
          .filter(field=>Object.hasOwn(authored.selectionPaints[id]?.[sharedDefinition.kind==="button-caption"?sharedSample:"normal"]??{},field))
        if(fields.length)linked[id]=fields
      }
      setColourPreview(value?{identity,selection:selectionKey,revision:authored.revision,design:activeShared,members:linked,value}:null)
    },
    drafts:docs.numericDrafts[activeShared]??{},
    remember:(field,text)=>docs.setFieldDraft(field,text,activeShared),
  }:undefined
  function sharedCaptionMetricError(field:string,value:number|undefined) {
    if(sharedDefinition?.kind!=="button-caption" && sharedDefinition?.kind!=="caption")return null
    if(field==="layout.sizing" || field==="layout.width" || field==="layout.height"){
      if(!originals)return null
      for(const id of sharedUses){
        const source=originals[id]
        if(!movable(id) || source?.["layout.sizing"]===undefined || !inherits(id,field))continue
        const fields={...committed,[id]:{...committed[id]}}
        const next=fields[id]
        if(value===undefined)delete next[field]
        else next[field]=normalizeAuthoredNumber(value)
        const mode=next["layout.sizing"]??source["layout.sizing"]
        if(mode===SizingMode.Fixed){
          const currentBox=extent(id,committed,committedCaptions)
          for(const axis of ["width","height"] as const){
            const key=`layout.${axis}` as const
            if(next[key]===undefined)next[key]=authored?.sharedFixedSizes?.[id]?.[key]??currentBox?.[axis]??source[key]
          }
        }
        if(stateOwner(id) && Object.hasOwn(source,"input.hitBounds")){
          const error=buttonContentError(id,fields)
          if(error)return error
        }else if(!extent(id,fields,committedCaptions))return "Wait for Design to measure the linked caption."
      }
      return null
    }
    if(field==="layout.placement" || field==="layout.x" || field==="layout.y"){
      if(!originals)return null
      const next={...committed}
      for(const owner of sharedUses){
        if(!Object.hasOwn(originals[owner]??{},field) || !inherits(owner,field))continue
        next[owner]={...next[owner]}
        if(value===undefined)delete next[owner][field]
        else next[owner][field]=normalizeAuthoredNumber(value)
      }
      return mainMenuLayoutError(next,originals,authored?.hierarchy)
    }
    const edges=isPaddingField(field)?[field]:paddingAxisFields(field)
    if(edges.length){
      for(const id of sharedUses){
        const source=originals?.[id]
        const affected=edges.filter(edge=>Object.hasOwn(source??{},edge) && inherits(id,edge))
        if(!source || !affected.length || !movable(id) || !stateOwner(id) || !Object.hasOwn(source,"input.hitBounds"))continue
        const next={...committed[id]}
        for(const edge of affected){
          if(value===undefined)delete next[edge]
          else next[edge]=normalizeAuthoredNumber(value)
        }
        const problem=buttonContentError(id,{...committed,[id]:next})
        if(problem)return problem
      }
      return null
    }
    function spacing(values:Record<string,number>){
      const size=values[textSize]??defaultMenuFontSize
      const smallest=sharedDefinition?.kind==="button-caption"?Math.min(size,...appearanceSamples.map(({id})=>
        resolveSampleField(size,textSize,values,id))):size
      return lineSpacingError(smallest,values["text.scaleY"]??1,values["text.lineSpace"]??0,values["text.lineHeight"]??0)
    }
    const numbers=Object.fromEntries(Object.entries(sharedDefinition.fields).filter((entry):entry is [string,number]=>typeof entry[1]==="number"))
    if(value===undefined)delete numbers[field]
    else numbers[field]=value
    const definitionError=spacing(numbers)
    if(definitionError)return definitionError
    for(const id of sharedUses){
      const source=originals?.[id]
      if(!source || !inherits(id,field) || !Object.hasOwn(source,"text.scaleY"))continue
      const next={...committed[id]}
      if(value===undefined)delete next[field]
      else next[field]=value
      const problem=spacing({...source,...next})
      if(problem)return problem
      const sizeField=isCaptionSizeField(field)
      if(!movable(id) || !measuresSharedCaption(field) ||
          !sizeField && field!=="text.scaleX" && field!=="text.scaleY" && field!=="button.arrange" && field!=="button.gap" && !hasCaptionLayout(id))continue
      const prospective={...committed,[id]:next}
      if(isCaptionWrapField(field)){
        const point=mainMenuGeometry(id,prospective,originals!,authored?.hierarchy)
        const wrapError=captionWrapError({...source,...next},sourceLayoutPoint(id,point,authored?.hierarchy).x)
        if(wrapError)return wrapError
      }
      if(!stateOwner(id) || !Object.hasOwn(source,"input.hitBounds"))continue
      const hit=mainMenuHitSettings(id,prospective,originals!)
      if(hit.mode===HitArea.Source || (next["layout.sizing"]??source["layout.sizing"])===SizingMode.Fixed)continue
      const samples:AppearanceSample[]=sizeField?changedSizeSamples(committed[id],next,source):["normal"]
      for(const sample of samples){
        const boundsError=hitAreaError(hit.mode,extent(id,prospective,committedCaptions,sample),hit.insets)
        if(boundsError)return boundsError
      }
    }
    return null
  }
  function definitionCrop(fields:{"image.source"?:ImageId|null} & Partial<Record<(typeof imageCropFields)[keyof ImageCrop],number>>){
    if(!fields["image.source"])return
    const source=frontendImages[fields["image.source"]]
    return {source,values:{x:fields["image.cropX"]??0,y:fields["image.cropY"]??0,
      width:fields["image.cropWidth"]??source.width,height:fields["image.cropHeight"]??source.height}}
  }
  function sharedButtonCropSources(field:string){
    if(sharedDefinition?.kind!=="button-caption")return []
    const sources=buttonStateImages(sharedDefinition.fields).map(image=>({image,fields:sharedDefinition.fields as FrameNumbers}))
    for(const id of sharedUses){
      if(!mainMenuInteractionOwner(id,authored?.instances[id]?.preset) || !inherits(id,field))continue
      const fields={...originals?.[id],...committed[id]}
      for(const image of buttonStateImages(committedImages[id]??{},imageOriginals?.[id]))sources.push({image,fields})
    }
    return sources
  }
  function sharedCropReading(axis:keyof ImageCrop){
    if(sharedDefinition?.kind==="button-caption"){
      const crops=sharedButtonCropSources(imageCropFields[axis]).map(item=>buttonCrop(item.image,item.fields))
      return commonReading(crops.map(crop=>crop[axis]))
    }
    const fields=sharedDefinition?.fields
    const own=fields && "image.source" in fields ? definitionCrop(fields) : undefined
    const values=own?[own.values[axis]]:[]
    for(const id of sharedUses){
      if(!inherits(id,imageCropFields[axis]))continue
      const crop=cropFor(id,committed,committedImages)
      if(crop)values.push(crop[axis])
    }
    return commonReading(values)
  }
  function inheritedResources(field:"image.source"|"image.mask"){
    return sharedUses.flatMap(id=>{
      if(!inherits(id,field))return []
      const resolved=selectedImage(id,committedImages)
      if(!resolved)return []
      return [field==="image.source"?resolved.image:resolved.mask]
    })
  }
  function sharedImageReading(field:string){
    const values:number[]=[]
    for(const id of sharedUses){
      const target=sharedImageTarget(id,field),source=originals?.[id]
      if(!target || !source || !Object.hasOwn(source,target))continue
      const local=committed[id]??{}
      const tiled=(local[imageFit]??source[imageFit])===ImageFit.Tile
      const value=frameUvFields.includes(target)?spriteUvValues(source,local,tiled && !isAuthoredImage(id)?spriteUvBias:0)[target]:
        local[target]??source[target]
      if(value!==undefined)values.push(value)
    }
    return commonReading(values)
  }
  function sharedCropLimit(axis:keyof ImageCrop) {
    const field=imageCropFields[axis]
    let limit=elementNumbers(mainLogo)[field].max
    if(sharedDefinition?.kind==="button-caption"){
      return Math.min(limit,...sharedButtonCropSources(field).map(({fields,image})=>imageCropLimit(axis,buttonCrop(image,fields),frontendImages[image])))
    }
    if(sharedDefinition?.kind!=="image")return limit
    const own=definitionCrop(sharedDefinition.fields)
    if(own)limit=Math.min(limit,imageCropLimit(axis,own.values,own.source))
    for(const element of sharedUses){
      if(!inherits(element,field))continue
      const source=selectedImage(element,committedImages)
      const crop=cropFor(element,committed,committedImages)
      if(source && crop)limit=Math.min(limit,imageCropLimit(axis,crop,frontendImages[source.image]))
    }
    return limit
  }
  function sharedUvWrap(field:string) {
    return (sharedDefinition?.kind==="image" || sharedDefinition?.kind==="button-caption") && sharedDefinition.fields[textureAddress]===TextureAddress.Wrap &&
      sharedUses.every(element=>sharedDefinition.kind==="button-caption" && !mainMenuInteractionOwner(element,authored?.instances[element]?.preset) || !inherits(element,field) ||
        (committed[element]?.[textureAddress]??originals?.[element]?.[textureAddress])===TextureAddress.Wrap)
  }
  function sharedSamplingError(mode:"tileError"|"wrapError"|"clampError") {
    if(mode==="clampError" && sharedDefinition?.kind==="button-caption"){
      if(buttonCoordinatesOutsideClamp({},sharedDefinition.fields as FrameNumbers))return clampUvError
      return sharedUses.filter(id=>mainMenuInteractionOwner(id,authored?.instances[id]?.preset) && inherits(id,textureAddress))
        .map(id=>artworkSampling(id)?.clampError).find(Boolean)??null
    }
    if(mode==="tileError" && sharedDefinition?.kind==="button-caption"){
      const own=buttonSampler(buttonReferences(sharedDefinition.fields))
      if(own?.tileError)return own.tileError
      for(const id of sharedUses.filter(id=>mainMenuInteractionOwner(id,authored?.instances[id]?.preset) && inherits(id,imageFit))){
        const sampler=artworkSampling(id)
        if(!sampler)return "Assign a Button Image before choosing Tile."
        if(sampler.tileError)return sampler.tileError
      }
      return null
    }
    if(mode==="wrapError" && sharedDefinition?.kind==="button-caption"){
      return sharedUses.filter(id=>mainMenuInteractionOwner(id,authored?.instances[id]?.preset) && inherits(id,textureAddress))
        .map(id=>buttonImageWrapError(committedImages[id]??{},imageOriginals?.[id])).find(Boolean)??null
    }
    if(!authored || !sharedDefinition || (sharedDefinition.kind!=="image" && sharedDefinition.kind!=="container"))return null
    const fields=sharedDefinition.fields
    const field=mode==="tileError"?imageFit:textureAddress
    if(mode==="clampError"){
      if(frameUvFields.some(key=>{const uv=fields[key as keyof typeof fields];return typeof uv==="number" && (uv<0 || uv>1)}))return clampUvError
    }else if(fields["image.mask"] || fields["image.source"] && !frontendImages[fields["image.source"]].repeatable){
      return mode==="tileError"?imageTileError:imageWrapError
    }
    if(mode!=="clampError" && fields["surface.fill"]===2 && fields[frameTexture] && !frontendImages[fields[frameTexture]].repeatable)
      return mode==="tileError"?"Tile requires a repeatable Background Image.":"Wrap requires a repeatable Background Image."
    for(const element of sharedUses){
      if(!inherits(element,field) || isContainer(element) && (committed[element]?.["surface.fill"]??originals?.[element]?.["surface.fill"])!==2)continue
      const sampling=imageSampling(element)
      const issue=sampling?sampling[mode]:mode==="clampError"?null:mode==="tileError"?imageTileError:imageWrapError
      if(issue)return element+" · "+issue
    }
    return null
  }
  function resourceError(element:string,field:ImageResourceField,value:ImageId|MaskId|null,revealSource=false) {
    const baseline=imageOriginals?.[element]
    const values:ImageResourceValues={...committedImages[element],[field]:value}
    if(revealSource)delete values[field]
    const selection=resolveImage(element,values,baseline)
    if(!selection && (values["image.mask"]??(Object.hasOwn(values,"image.mask")?null:baseline?.["image.mask"])))return "Assign a source image before choosing a mask."
    const effective={...originals?.[element],...committed[element]}
    if(!selection || !imageRepeatable(selection)){
      if(effective[imageFit]===ImageFit.Tile)return imageTileError
      if(effective[textureAddress]===TextureAddress.Wrap)return imageWrapError
    }
    if(!selection)return null
    const source=frontendImages[selection.image]
    const crop=imageCrop(element,selection.image,committed[element],originals?.[element],baseline)
    return imageMaskError(selection.image,selection.mask) || (crop && imageCropError(crop,source)) ||
      (effective["layout.sizing"]===SizingMode.Content && effective[surfaceCorner]===1 &&
        requiredRadius(true,effective[surfaceRadius],effective)>Math.min(source.width,source.height)/2?"Corner Radius must fit within half the shorter side.":null)
  }
  const linkedArtwork=sharedDefinition?.kind==="button-caption"?sharedUses.filter(id=>mainMenuInteractionOwner(id,authored?.instances[id]?.preset) && artworkSampling(id)):[]
  const linkedStateArtwork=linkedArtwork.filter(id=>buttonResource(id,"button.art",sampleLayers(sharedSample),committedImages))
  const linkedArtworkLayout=linkedArtwork.map(id=>committed[id]?.["button.arrange"]??originals?.[id]?.["button.arrange"]??0)
  const linkedArtworkGaps=linkedArtwork.map(id=>committed[id]?.["button.gap"]??originals?.[id]?.["button.gap"]??0)
  const linkedTints=linkedStateArtwork.map(id=>resolveSampleField<Rgba8>([255,255,255,255],imageTint,committedAppearance[id],sharedSample,authored?.appearanceOriginals[id]))
  function sharedButtonImageError(field:ButtonResourceField,image:ImageId|MaskId|null) {
    if(sharedDefinition?.kind!=="button-caption")return null
    const fields=sharedDefinition.fields
    const ownError=buttonLayoutError(fields as FrameNumbers,buttonReferences({...fields,[field]:image}),true)
    if(ownError)return ownError
    for(const owner of sharedUses){
      if(!mainMenuInteractionOwner(owner,authored?.instances[owner]?.preset) || !inherits(owner,field))continue
      const error=buttonLayoutError({...originals?.[owner],...committed[owner]},
        buttonReferences({...committedImages[owner],[field]:image},imageOriginals?.[owner]))
      if(error)return error
    }
    return null
  }
  function sharedResourceError(field:"image.source"|"image.mask",value:ImageId|MaskId|null) {
    if(sharedDefinition?.kind==="radio-station"){
      const image=field==="image.source"?value as ImageId|null:sharedDefinition.fields["image.source"]
      const mask=field==="image.mask"?value as MaskId|null:sharedDefinition.fields["image.mask"]
      if(image && mask && imageMaskError(image,mask))return imageMaskError(image,mask)
      for(const station of sharedUses){
        if(!inherits(station,field))continue
        const error=resourceError(station,stationProperty(station,field),value,field==="image.source" && value===null)
        if(error)return error
      }
      return null
    }
    if(!authored || sharedDefinition?.kind!=="image")return null
    const definition={...sharedDefinition.fields,[field]:value}
    const crop=definitionCrop(definition)
    if(crop){
      const error=imageCropError(crop.values,crop.source)
      if(error)return error
    }
    if(definition["image.mask"] || definition["image.source"] && !frontendImages[definition["image.source"]].repeatable){
      if(definition[imageFit]===ImageFit.Tile)return imageTileError
      if(definition[textureAddress]===TextureAddress.Wrap)return imageWrapError
    }
    if(definition["image.source"] && definition["image.mask"]){
      const error=imageMaskError(definition["image.source"],definition["image.mask"])
      if(error)return error
    }
    for(const element of sharedUses){
      const target=field==="image.source"?imageOwner(element,imageOriginals?.[element])?.field:field
      if(!target || !inherits(element,field))continue
      const error=resourceError(element,target,value,field==="image.source" && value===null)
      if(error)return element+" · "+target+" · "+error
    }
    return null
  }
  const localFieldIds=Object.keys(authored?.overrides[docs.selected]??{}).concat(
    Object.keys(authored?.skinResourceOverrides?.[docs.selected]??{}),
    authored?.fontOverrides[docs.selected]?[textFace]:[], Object.keys(authored?.stateFontOverrides[docs.selected]??{}),
    authored?.sharedBaseline[docs.selected]??[],Object.keys(authored?.appearanceOverrides[docs.selected]??{}),
    Object.keys(authored?.imageOverrides[docs.selected]??{}),authored?.captionLocalFields?.[selectedCaptionOwner]??[],authored?.sharedBaseline[selectedCaptionOwner]??[])
  function chooseShared(value:string){
    setSharedChoice({owner:docs.selected,design:value})
  }
  const sharedPlacement=chosenDefinition?.kind==="caption" || chosenDefinition?.kind==="button-caption"?
    chosenDefinition.fields["layout.placement"]:undefined
  const sharedPlacementConflict=sharedPlacement!==undefined && selectedGeometry && !selectedGeometry.choices.some(mode=>mode===sharedPlacement)
  const sharedAssociation=sharedKind && <FieldGroup className="gap-2">
    <SharedDesignPicker items={sharedOptions.filter(option=>option.kind===sharedKind)} value={choice}
      select={chooseShared} disabled={sharedScopeDisabled||locked(docs.selected)}/>
    {(choice!==selectedShared || selectedCaptionOwner!==docs.selected && authored?.sharedLinks[selectedCaptionOwner]!==choice) && chosenDefinition?.kind===sharedKind &&
      <Button size="sm" variant="outline" disabled={sharedScopeDisabled||locked(docs.selected)||!!sharedPlacementConflict}
        title={sharedPlacementConflict?"The design uses a Placement unavailable on this caption.":undefined}
        onClick={()=>void edit({command:"shared-apply",element:docs.selected,design:choice})}>Apply Shared Design</Button>}
    {selectedShared && <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="outline" disabled={sharedScopeDisabled} onClick={()=>openShared(selectedShared)}>Edit Shared</Button>
      <Button size="sm" variant="ghost" disabled={sharedScopeDisabled||locked(docs.selected)}
        onClick={async()=>{if(await edit({command:"shared-detach",element:docs.selected}))setSharedChoice(undefined)}}>Detach Shared Design</Button>
    </div>}
  </FieldGroup>
  const invalidNewSharedName=newSharedName!=="" && !validInstanceName(newSharedName)
  const sharedManagement=isManaging && <ScrollArea className="h-full">
    <div className="property-fields"><FieldGroup className="gap-2">
      <SharedDesignPicker items={sharedOptions} value={choice} select={chooseShared}
        label="Manage Shared Designs" disabled={sharedScopeDisabled}/>
      {chosenDefinition && <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="outline" disabled={sharedScopeDisabled} onClick={()=>openShared(choice)}>Edit Shared</Button>
        <Button size="sm" variant="ghost" disabled={sharedScopeDisabled || Object.values(authored?.sharedLinks??{}).includes(choice)}
          onClick={async()=>{if(await edit({command:"shared-delete",design:choice}))setSharedChoice(undefined)}}>Delete Shared Design</Button>
      </div>}
      {(sharedKind || chosenDefinition) && <form className="flex flex-col gap-2" onSubmit={event=>{
        event.preventDefault()
        if(sharedKind && !sharedScopeDisabled && !locked(docs.selected) && !composingNewName.current?.isConnected && validInstanceName(newSharedName))
          void edit({command:"shared-create",element:docs.selected,value:newSharedName,...(selectedCaptionOwner!==docs.selected && {captionOwner:selectedCaptionOwner})})
      }}>
        <Field className="property-row" data-invalid={invalidNewSharedName}>
          <FieldLabel htmlFor="new-shared-design">New Design Name</FieldLabel>
          <Input id="new-shared-design" value={newSharedName} disabled={sharedScopeDisabled} aria-invalid={invalidNewSharedName}
            aria-describedby={invalidNewSharedName?"new-shared-name-error":undefined}
            onCompositionStart={event=>{composingNewName.current=event.currentTarget}} onCompositionEnd={()=>{composingNewName.current=null}}
            onChange={event=>setNewSharedName(event.target.value)}
            onKeyDown={event=>{if(event.key==="Escape" && !event.nativeEvent.isComposing){
              event.preventDefault();event.stopPropagation();setNewSharedName("")
            }}}/>
          {invalidNewSharedName && <FieldError className="sr-only" id="new-shared-name-error">{nameValidationMessage}</FieldError>}
        </Field>
        <div className="flex flex-wrap gap-1">
          {sharedKind && <Button size="sm" variant="outline" type="submit"
            disabled={sharedScopeDisabled||locked(docs.selected)||!validInstanceName(newSharedName)}>Create Shared Design</Button>}
          {chosenDefinition && <Button size="sm" variant="outline" type="button"
            disabled={sharedScopeDisabled||!validInstanceName(newSharedName)}
            onClick={()=>{if(!composingNewName.current?.isConnected)void edit({command:"shared-duplicate",design:choice,value:newSharedName})}}>Duplicate Shared Design</Button>}
        </div>
      </form>}
      <Button size="sm" variant="ghost" onClick={()=>{
        setSharedManager(undefined)
        setSharedChoice(undefined)
      }}>Return to Properties</Button>
    </FieldGroup></div>
  </ScrollArea>
  async function disconnect(){
    if(!name||open||busy) return
    try {
      await edits.current
      await window.studio.disconnect(identity)
      owner.current=null
      submittedWrite.current=undefined;failedWrite.current=undefined;writeNotice.current=undefined;setPersistence(undefined)
      releaseDesignResources()
      docs.disconnect()
      pendingGameText.current=null
      setIdentity("");setName("");setAuthored(null);setEnglish({});setEnglishMissions(undefined);setInventory(emptyGameText);setViews({});setPlaying(false);setMap(false);setMessage("")
      requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".global-toolbar button")?.focus())
    }catch(e){setMessage(String(e))}
  }
  const connectionItems=<>
    <DropdownMenuItem onClick={connectDialog} disabled={busy}>
      <FolderOpen aria-hidden="true"/>{name ? "Change Game" : "Connect Game"}
    </DropdownMenuItem>
    {name && <DropdownMenuItem onClick={disconnect} disabled={busy}><Unplug/>Disconnect Game</DropdownMenuItem>}
  </>
  const writeState=persistence?.identity===identity?persistence:undefined
  const writeProblem=writeState?.state==="save-failed" || writeState?.state==="recovery-required"?writeState:undefined
  const writeLabel={saving:"Saving…",saved:"All Changes Saved","save-failed":"Save Failed","recovery-required":"Recovery Required"}[writeState?.state??"saved"]
  const repair=writeProblem?.state==="save-failed"?<>
    <Button variant="outline" size="xs" disabled={playing||busy} onClick={retryWrite}>Retry</Button>
    <Button variant="ghost" size="xs" disabled={playing||busy} onClick={()=>void discardWrite()}>Discard failed edit</Button></>:
    writeProblem?.archive?<Button variant="outline" size="xs" disabled={playing||busy} onClick={()=>void discardWrite()}>Keep saved revision and archive edit</Button>:
    writeProblem?<Button variant="outline" size="xs" disabled={busy} onClick={()=>void connectDialog()}>Reconnect</Button>:undefined
  const themes={light:{label:"Light",Icon:Sun},dark:{label:"Dark",Icon:Moon},system:{label:"System",Icon:Monitor}}
  const ThemeIcon=themes[appearance.theme].Icon
  const themeOverlay:MenuOverlay|undefined=playing?{
    acquire:()=>window.studio.beginGameDialog(identity),
    release:async token=>{await window.studio.endGameDialog(token,rect())},
    error:e=>setMessage(String(e))
  }:undefined
  const themeItems=<DropdownMenuRadioGroup value={appearance.theme} onValueChange={v=>{
    if(v==="light"||v==="dark"||v==="system") window.studio.theme(v).catch(e=>setMessage(String(e)))
  }}>{Object.entries(themes).map(([value,{Icon,label}])=><DropdownMenuRadioItem key={value} value={value} closeOnClick>
    <Icon/>{label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
  const authoredCanvas=hasCanvas && logo && originals && authored && (mainMenuDesign || canvasHierarchy.order.length>0 || pickerParent!==undefined || presetGesture) ? <DesignCanvas hierarchy={canvasHierarchy} containerFields={design} containerOriginals={originals!} visualOrder={paintOrder} identity={identity} revision={authored?.revision??0} x={logo.x} y={logo.y}
                insertionSurface={insertionSurface} presetGesture={placementEnabled && presetGesture?.context===placementContext?presetGesture:undefined}
                arrangementControls={arrangementControls} constraintCapture={constraintCapture} onArrangementRestrictions={setArrangementRestrictions}
                logoOpacity={opacity(mainLogo)}
                images={{logo:selectedImage(mainLogo,designImages)!,background:selectedImage(mainBackground,designImages)!}}
                imageLayouts={{logo:imageLayout(mainLogo),background:imageLayout(mainBackground)}}
                authoredImages={authoredImages}
                backdrop={{groupOpacity:hiddenInDesign(mainBackdrop)?0:opacity(mainBackdrop),imageOpacity:opacity(mainBackground),
                  frameOpacities:mainFrames.map(id=>imageVisible(id)?opacity(id):0),
                  frameTint,frames,backgroundTint:colourValue(mainBackdrop,"sp.backdrop.textureTint"),sample:mainMenuDesign?backdropSample:undefined}}
                highlight={highlight}
                cursor={cursor}
                samplePointer={mainMenuDesign && cursorSample==="pointer"?sampleCanvasPointer:undefined}
                measureHighlight={row=>{
                  const width=content?.measure?.(row.caption,"row",row.size,row.face).width
                  return width===undefined?undefined:width*row.scale
                }}
                inspectHighlight={inspectHighlight}
                resolveVisualStyle={resolveVisualStyle}
                headings={headings} dictionary={dictionary} english={english}
                previousScreen={mainMenuDesign?previousDocument:undefined} previousTypography={standardType} previousPromptState={previousPromptState}
                previousAudioUnavailable={previousDocument?.id===optionsScreen && optionsAudioUnavailable} sourceFocusRow={highlightPreview.preview.row}
                arranging={arranging} hidden={hiddenInDesign} resolveRows={resolveRows} extent={element=>layoutSize(element,extent(element,design,designCaptions,sampleFor(element)))} locked={id=>locked(id) || (id===mainBackdrop || !!canvasHierarchy.children[id]) && !canvasHierarchy.available.includes(id)}
                paddingFor={element=>mainMenuPadding(element,design,originals!)}
                hitSettings={element=>mainMenuHitSettings(element,design,originals!)} hasHitArea={stateOwner}
                lineHeight={screenLayout!.spacing}
                view={paintedCamera} zoom={zoom} preview={preview} changeView={changeView} selected={docs.selected} nudge={nudge}
                contextCommands={(ids,target)=><>
                  {ids.length===1 && assignedScreenCommand(target)}
                  <ContextMenuItem disabled={!canOpenElementPicker(insertionParent(target))}
                    onClick={()=>openElementPicker(insertionParent(target))}><Plus/>Add Element</ContextMenuItem>
                  <ContextMenuItem disabled={!canCopyElements(ids)} onClick={()=>copyElements(ids)}><Copy/>Copy</ContextMenuItem>
                  <ContextMenuItem disabled={!canOfferPaste(target)} onClick={()=>pasteElements(target)}><ClipboardPaste/>Paste</ContextMenuItem>
                  {orderingItems(ids,target)}
                  <ContextMenuItem disabled={!canDeleteElements(ids)} onClick={()=>deleteElements(ids)}><Trash2/>Delete</ContextMenuItem>
                  <ContextMenuItem disabled={!canCopyElements(ids)} onClick={()=>duplicate(ids)}><CopyPlus/>Duplicate</ContextMenuItem>
                </>} selectionIds={selectionIds}
                geometryScope={activeShared?{design:activeShared,eligible:sharedGestureEligible}:undefined}
                move={moveCanvas}
                moveSelection={async(elements,moves,expectedRevision,preserveRowFlow)=>{await edit({command:"move",elements,moves,expectedRevision,preserveRowFlow})}}
                resizeImage={resizeCanvas}
                previewImageResize={previewImageResize} previewTransform={previewTransform} previewMotion={previewMotion}
                commitTransform={transformCanvas}
                logoAspectLocked={paintValue(mainLogo,aspectLock)===1}
                logoMinimumSize={minimumRadius(mainLogo)*2}
                logoSizeBounds={imageSizeBounds({...originals?.[mainLogo],...design[mainLogo]})}
                interactionPreview={interactionPreview} eligibleFocus={previewEligible} preferredFocus={arrivalFocus??preferredFocus}
                clippedFocus={clippedFocus} inspectFocusClips={inspectFocusClips}
                neighbors={interactionFor} canActivate={canPreviewActivate} focusLabel={id=>focusChoices.find(choice=>choice.id===id)?.label}
                navigate={id=>interactionPreview?void interactWithMenu(id):void docs.navigate(docs.active,id)}
                selectMany={ids=>{
                  const primary=ids.includes(docs.selected)?docs.selected:ids.at(-1)??docs.active
                  docs.selectBatch(ids.length>1?{primary,ids}:undefined)
                  docs.revealInstance(primary,docs.active,hierarchyAncestors(primary,canvasHierarchy.parents))
                }} select={id=>{setSelectionBatch(undefined);docs.selectInstance(id)}}/> : null
  return <>
    <PersistDocumentWorkspace docs={docs}/>
    <header className="caption"><strong><img src={studioMark} width="24" height="24" alt="" />Vice City Studio</strong>
      <Menu label="File">{connectionItems}
        <DropdownMenuItem onClick={() => window.studio.exit()}><X/>Exit</DropdownMenuItem></Menu>
      <Menu label="Edit"><DropdownMenuItem disabled={!authored?.canUndo||playing} onClick={()=>edit({command:"undo"})}><Undo2/>Undo</DropdownMenuItem>
        <DropdownMenuItem disabled={!authored?.canRedo||playing} onClick={()=>edit({command:"redo"})}><Redo2/>Redo</DropdownMenuItem>
        <DropdownMenuItem disabled={!canCopyElements(selectionIds)} onClick={()=>void copyElements(selectionIds)}><Copy/>Copy</DropdownMenuItem>
        <DropdownMenuItem disabled={!canDeleteElements(selectionIds)} onClick={()=>deleteElements(selectionIds)}><Trash2/>Delete</DropdownMenuItem>
        <DropdownMenuItem disabled={!canOfferPaste(docs.selected)} onClick={()=>pasteElements(docs.selected)}><ClipboardPaste/>Paste</DropdownMenuItem>
        <DropdownMenuItem disabled={!canCopyElements(selectionIds)} onClick={()=>duplicate(selectionIds)}><CopyPlus/>Duplicate</DropdownMenuItem></Menu>
      <Menu label="View" overlay={themeOverlay}><DropdownMenuSub><DropdownMenuSubTrigger><Monitor/>Theme</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>{themeItems}</DropdownMenuSubContent></DropdownMenuSub>
        <DropdownMenuItem disabled={!hasCanvas} onClick={()=>changeView({...camera,...fitView})}><Scan/>Fit</DropdownMenuItem></Menu>
      <Menu label="Help"><DropdownMenuItem onClick={() => setInfo("Vice City Studio 0.1.0")}><AppWindow/>About</DropdownMenuItem></Menu>
      <div className="grow"/><Menu name="Theme" tooltip="Theme" overlay={themeOverlay} label={<ThemeIcon/>}>{themeItems}</Menu>
    </header>
    <div className="global-toolbar"><Menu triggerClassName="min-w-0 shrink" label={<><Plug/>
      <span className="truncate" title={name || undefined}>{name || "Not Connected"}</span><ChevronDown/></>}>
      {connectionItems}</Menu>
      {!playing && <><Button variant="ghost" size="icon-sm" disabled={!authored?.canUndo} aria-label="Undo" onClick={()=>edit({command:"undo"})}><Undo2/></Button>
        <Button variant="ghost" size="icon-sm" disabled={!authored?.canRedo} aria-label="Redo" onClick={()=>edit({command:"redo"})}><Redo2/></Button></>}
      {identity && (!playing || writeState && writeState.state!=="saved") && <span role="status" aria-live="polite" title={writeLabel}
        className="min-w-0 truncate border-l pl-2 text-xs text-muted-foreground">{writeLabel}</span>}
      <div className="grow"/>
      <Button size="sm" onClick={play} disabled={!name || busy || map}>{busy ? <Spinner/> : playing ? <Pencil/> : <Play/>}
        {playing ? "Return to Design" : "Play Game"}</Button>
    </div>
    <main><nav aria-label="Tools">
      <Tooltip><TooltipTrigger render={<Button size="icon" variant={map ? "ghost" : "default"}
        aria-label="Interface Tool" aria-current={!map ? "page" : undefined} onClick={() => setMap(false)}/>}>
        <LayoutPanelLeft/></TooltipTrigger><TooltipContent side="right" role="tooltip">Interface Tool</TooltipContent></Tooltip>
      <Tooltip><TooltipTrigger render={<Button size="icon" variant={map ? "default" : "ghost"}
        aria-label="Map Tool" aria-current={map ? "page" : undefined} disabled={playing} onClick={() => setMap(true)}/>}>
        <MapIcon/></TooltipTrigger><TooltipContent side="right" role="tooltip">Map Tool</TooltipContent></Tooltip>
    </nav>
    {map ? <h1 className="p-4">Map Tool</h1> : <ResizablePanelGroup id="interface-dock" orientation="vertical"
      defaultLayout={layouts.current.down} onLayoutChanged={saveLayout("down")}>
      <ResizablePanel id="work" defaultSize="78%" minSize="45%"><ResizablePanelGroup id="interface-columns" orientation="horizontal"
        defaultLayout={layouts.current.across} onLayoutChanged={saveLayout("across")}>
        <ResizablePanel id="browser" defaultSize="21%" minSize="12rem"><Pane label="Interface Browser" names={["Elements","Assets"]} selection={{value:browserTab,change:changeBrowserTab}} headerAction={{tab:"Elements",mount:setElementHeader}} content={{
          Elements: name && <Elements header={elementHeader} batch={selectionBatch} setBatch={docs.selectBatch} hierarchy={authored?.hierarchy} revision={authored?.revision} moveHierarchy={playing||busy?undefined:edit} key={identity} screens={docs.screens} editor={authored?.editor} instances={authored?.instances}
            bindings={authored?.bindings}
            destination={pickerParent??insertionParent(docs.selected)} pickerOpen={pickerParent!==undefined}
            setPickerOpen={open=>open?openElementPicker(insertionParent(docs.selected)):setPickerParent(undefined)}
            selected={docs.selected} select={docs.select}
            transport={presetTransport}
            insert={playing||busy||!availableLanguage?undefined:(preset,sharedDesign,parent,sharedInsertion,position)=>edit(
              {command:"insert",parent:parent??docs.active,preset,language:game.saved,sharedDesign,...(sharedInsertion && {sharedInsertion}),
                ...(position && {position,expectedRevision:authored?.revision})})}
            reusable={sharedOptions} imageIssues={authored?.imageIssues}
            commands={{ordering:orderingItems,remove:deleteElements,canDelete:canDeleteElements,copy:copyElements,canCopy:canCopyElements,paste:pasteElements,canPaste:canOfferPaste}}
            duplicate={playing||busy?undefined:duplicate}
            manageShared={sharedScopeDisabled?undefined:row=>{
              docs.select(row)
              setInspector("Properties")
              setSharedManager(row.id)
              setSharedChoice(undefined)
              setNewSharedName("")
            }}
            rename={playing||busy?undefined:{
              draft:id=>docs.numericDrafts[id]?.["core.name"],remember:(id,value)=>docs.setFieldDraft("core.name",value,id),
              commit:(element,value)=>edit({command:"rename",element,value}),
            }}
            setLock={playing||busy?undefined:(element,value)=>void edit({command:"lock",element,value})}
            setVisible={playing||busy?undefined:(element,value)=>void edit({command:"set",element,field:editorVisibility,value:Number(value)})}
            navigate={playing||busy?undefined:item=>{if(item.screen) void docs.navigate(item.screen.id,item.id)}}
            expansion={docs.elementsExpansion}/>,
          Assets: name && authored && <AssetsBrowser key={identity} stageTarget={!activeShared && docs.selected===outroArt && !locked(outroArt)} identity={identity} inventory={inventory} englishDigest={englishSourceDigest.current} ownerName={id=>docs.owners.get(id)?.label} inspect={inspectAsset} selection={inspectingAsset?asset:undefined} properties={assetTarget} saved={authored}
            screen={docs.active} screenLanguages={currentScreenDictionaries}
            screenImages={new Set(standardMenuActive || outroActive?["FRONTEN1/background","FRONTEN1/vc_logo","FRONTEN1/vc_logom",
              ...(docs.active===audioScreen?radioLayout.textures.filter(name=>name!=="mp3" || audioSample.mp3).flatMap(name=>["FRONTEN2/"+name,"FRONTEN2/"+name+"a"]):[])]:[])}
            ownerInfo={id=>{
              const row=docs.owners.get(id)
              return {label:row?.label??authored.sharedDesigns[id]?.name,screen:row?.screen?.id,
                screenName:row?.screen && (authored.editor[row.screen.id]?.["core.name"]??row.screen.name)}
            }}
            edit={edit} disabled={playing||busy} assignment={(id,mask)=>{
              if(activeShared && (sharedDefinition?.kind==="container" || sharedDefinition?.kind==="polygon" || sharedDefinition?.kind==="highlight")){
                if(mask)return
                const affected=[sharedDefinition.fields,...sharedUses.filter(owner=>inherits(owner,frameTexture)).map(owner=>imageSurface(owner).fields)]
                if(affected.some(fields=>(fields["surface.fill"]===2 || (sharedDefinition.kind==="polygon" || sharedDefinition.kind==="highlight") && fields[textureAddress]===TextureAddress.Wrap) && surfaceBackingError(id as ImageId,fields)))return
                return {command:"shared-set",design:activeShared,field:frameTexture,value:id}
              }
              if(activeShared && sharedDefinition?.kind==="button-caption")return mask?undefined:{command:"shared-set",design:activeShared,
                field:sharedSample==="normal"?"button.art":`state.${sharedSample}.button.art`,value:id}
              if(activeShared && sharedDefinition?.kind!=="image")return
              if(!activeShared && locked(docs.selected))return
              if(!activeShared && docs.selected===outroArt){
                if(mask || !Object.hasOwn(frontendImages,id) || authored.imageIssues?.[id] || id===authored.outroImage)return
                return {command:"set",element:outroArt,field:"sp.loading.outroImage",value:id as ImageId}
              }
              if(activeShared && authored.sharedDesigns[activeShared]?.kind==="image" && sharedResourceError(mask?"image.mask":"image.source",id))return
              if(activeShared && authored.sharedDesigns[activeShared]?.kind==="image")
                return {command:"shared-set",design:activeShared,field:mask?"image.mask":"image.source",value:id}
              const element=docs.selected
              if(isContainer(element)){
                const fields=imageSurface(element).fields
                if(mask || fields["surface.fill"]===2 && surfaceBackingError(id as ImageId,fields))return
                return {command:"set",element,field:frameTexture,value:id}
              }
              const source=imageOwner(element,authored.imageOriginals[element])?.field
              const art=mainMenuInteractionOwner(element,authored.instances[element]?.preset)
              const polygon=mainFrames.some(frame=>frame===element) || highlightOwners.has(element)
              const field=source?(mask?"image.mask":source):mask?undefined:art?
                (activeSample==="normal"?"button.art":`state.${activeSample}.button.art` as const):polygon?frameTexture:undefined
              if(source && field && resourceError(element,field,id))return
              return field?{command:"set",element,field,value:id}:undefined
            }}
            faces={fontCatalogue?.session===identity?fontCatalogue.faces:undefined}
            error={fontCatalogue?.session===identity?fontCatalogue.error:undefined}/>
        }}/></ResizablePanel>
        <ResizableHandle aria-label="Resize Elements pane"/><ResizablePanel id="documents" minSize="30%" style={{overflow:"clip"}}>
          <ScrollArea className="design-workspace size-full" scrollbarOrientation="horizontal">
            <Tabs value={docs.active} onValueChange={value=>{if(typeof value==="string") docs.open(value)}} className="work-area gap-0">
              {!playing && (name ? <DocumentsBar docs={docs}/> : <div className="studio-tab-strip" aria-hidden="true"/>)}
              <ScrollAreaContent className="design-toolbar-content" style={{minWidth:"100%"}}>
                {!playing && !busy && <div className="pane-tabs design-toolbar">
                  {hasCanvas && <>
                  <div role="group" aria-label="Canvas tool" className="flex shrink-0 items-center">
                    {([["selection","Selection",MousePointer2],["pan","Pan",Hand]] as const).map(([tool,label,Icon])=>{
                      const active=(camera.tool??"selection")===tool
                      return <Tooltip key={tool}><TooltipTrigger render={<Button variant={active?"secondary":"ghost"} size="icon-sm"
                        aria-label={label} aria-pressed={active} onClick={()=>{if(!active)changeView({...camera,tool})}}/>}>
                        <Icon/></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>
                    })}
                  </div>
                  {(activeShared || selectedShared) && <Menu name="Editing Scope" label={<>
                    {activeShared?<Link2 data-icon="inline-start" aria-hidden/>:<AppWindow data-icon="inline-start" aria-hidden/>}
                    {activeShared?"Shared Design":"This Screen"}<ChevronDown data-icon="inline-end" aria-hidden/></>}>
                    <DropdownMenuRadioGroup value={activeShared?"shared":"screen"} onValueChange={value=>{
                      if(value==="screen")leaveShared()
                      else if(selectedShared)openShared(selectedShared)
                    }}>
                      <DropdownMenuRadioItem value="screen" closeOnClick><AppWindow aria-hidden/>This Screen</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="shared" disabled={!activeShared&&!selectedShared} closeOnClick><Link2 aria-hidden/>Shared Design</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </Menu>}
                  <Menu name="View Options" label={<><SlidersHorizontal/>View Options<ChevronDown/></>}>
                  {gameMap && <>
                    <DropdownMenuSub><DropdownMenuSubTrigger><Radar aria-hidden/>Radar Sample</DropdownMenuSubTrigger><DropdownMenuSubContent>
                      <DropdownMenuCheckboxItem checked={mapSave?.identity!==identity} onCheckedChange={()=>{mapLoadRequest.current++;setMapSave(undefined);setMapSample({identity,value:initialMap})}}>Stadium</DropdownMenuCheckboxItem>
                      <DropdownMenuItem onClick={chooseMapSave}><FolderOpen aria-hidden/>Open Save Snapshot…</DropdownMenuItem>
                    </DropdownMenuSubContent></DropdownMenuSub>
                    <DropdownMenuCheckboxItem checked={gameMap.legend} onCheckedChange={gameMap.toggleLegend}><List aria-hidden/>Show Map Legend</DropdownMenuCheckboxItem>
                    {!ordinaryFocusOwner && <DropdownMenuCheckboxItem checked={gameMap.interact} closeOnClick
                      onCheckedChange={value=>setInteractionPreviewFor(value?identity+mapScreen:"")}><MousePointer2 aria-hidden/>Interaction Preview</DropdownMenuCheckboxItem>}
                  </>}
                  {docs.active===keyboardScreen && <KeyboardSampleMenu sample={keyboardSample} mode={keyboardMode} change={changeKeySample}
                    interacting={keyboardInteraction} interact={value=>setInteractionPreviewFor(value?identity+keyboardScreen:"")}/>}
                  {docs.screen?.id===skinScreen && <>
                    <DropdownMenuSub><DropdownMenuSubTrigger><Palette aria-hidden/>Preview Skin</DropdownMenuSubTrigger><DropdownMenuSubContent>
                      <DropdownMenuRadioGroup value={skins.focus} onValueChange={id=>skins.select(skins.assets.findIndex(item=>item.id===id))}>
                        {skins.assets.map(item=><DropdownMenuRadioItem key={item.id} value={item.id} closeOnClick>
                          {item.key?resolveCaption({"text.key":item.key},dictionary,english).text.replace(/\.bmp$/i,""):item.name}
                        </DropdownMenuRadioItem>)}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuSubContent></DropdownMenuSub>
                    <DropdownMenuCheckboxItem checked={interactionPreviewFor===identity+skinScreen} closeOnClick
                      onCheckedChange={value=>setInteractionPreviewFor(value?identity+skinScreen:"")}><MousePointer2 aria-hidden/>Interaction Preview</DropdownMenuCheckboxItem></>}
                  {ordinaryFocusOwner && <DropdownMenuCheckboxItem checked={ordinaryInteraction} closeOnClick
                    onCheckedChange={value=>{
                      if(value && inspectedEntry && highlightChoices.some(item=>item.id===inspectedEntry.id))highlightPreview.select(inspectedEntry.id)
                      setInteractionPreviewFor(value?identity+docs.active:"")
                    }}><MousePointer2 aria-hidden/>Interaction Preview</DropdownMenuCheckboxItem>}
                  {docs.screen?.id===audioScreen && <>
                    <DropdownMenuCheckboxItem checked={audioSample.hardware} onCheckedChange={hardware=>changeAudioSample(audioAvailability(audioSample,hardware,audioSample.mp3))}><Speaker aria-hidden/>Audio Hardware Available</DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={audioSample.mp3} onCheckedChange={mp3=>changeAudioSample(audioAvailability(audioSample,audioSample.hardware,mp3))}><AudioLines aria-hidden/>MP3 Channel Available</DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem checked={audioSample.failedApply} onCheckedChange={failedApply=>changeAudioSample({...audioSample,failedApply})}><CircleAlert aria-hidden/>Device Apply Failure</DropdownMenuCheckboxItem>
                  </>}
                  {docs.screen?.id===mouseScreen && <MouseSampleMenu entries={docs.screen.entries} sample={mouseSample}
                    change={sample=>setMousePreview({session:identity,sample})} restore={restoreControllerDefaults}/>}
                  {docs.active===graphicsScreen && <GraphicsSampleMenu sample={graphicsSample} change={changeGraphicsSample}/>}
                  {legacyScreens.has(docs.active) && docs.screen?.entries.some(entry=>legacyFlag(entry)) && <DropdownMenuSub>
                    <DropdownMenuSubTrigger><ListChecks aria-hidden/>Source Value Samples</DropdownMenuSubTrigger><DropdownMenuSubContent>
                      {docs.screen.entries.filter(entry=>legacyFlag(entry)).map(entry=><DropdownMenuCheckboxItem key={entry.id}
                        checked={!!legacyValues[entry.id]} onCheckedChange={value=>setLegacyPreview({session:identity,values:{...legacyValues,[entry.id]:value}})}>
                        {docs.owners.get(entry.id)?.label}
                      </DropdownMenuCheckboxItem>)}
                    </DropdownMenuSubContent></DropdownMenuSub>}
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger disabled={!sampleSelection.length && !optionsAudioSelected && !sourcePromptStates && !outroActive}><Eye aria-hidden/>Preview State</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent><DropdownMenuRadioGroup
                      value={outroActive?outroSample.id:sourcePromptState??(optionsActive?(optionsAudioUnavailable?"disabled":"normal"):activeSample)} onValueChange={value=>{
                        if(outroActive){setOutroPreview({session:identity,id:value});return}
                        const prompt=sourcePromptStates?.find(state=>state.id===value)
                        if(prompt){
                          if(docs.active===keyboardScreen || docs.active===controllerScreen){
                            setMousePreview({session:identity,sample:{...mouseSample,classic:prompt.id==="classicControls"}})
                            return
                          }
                          setMessagePreview(previous=>({session:identity,states:{
                            ...(previous?.session===identity?previous.states:{}),[slotIndex!==undefined && slotEntry?slotEntry.id:docs.active]:prompt.id,
                          }}))
                          return
                        }
                        if(optionsAudioSelected){setOptionsAudioUnavailableFor(value==="disabled"?identity:null);return}
                        const sample=appearanceSamples.find(sample=>sample.id===value)
                        if(sampleSelection.length && sample)setAppearanceSample({identity,selection:selectionKey,sample:sample.id})
                      }}>{(outroActive?outroSamples:sourcePromptStates??(optionsActive?optionsAudioSamples:appearanceSamples)).map(sample=><DropdownMenuRadioItem key={sample.id} value={sample.id} closeOnClick>
                      {sample.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></DropdownMenuSubContent>
                  </DropdownMenuSub>
                  {mainMenuDesign && <DropdownMenuGroup><DropdownMenuCheckboxItem checked={camera.smartGuides!==false} closeOnClick
                    onCheckedChange={value=>changeView({...camera,smartGuides:value})}><Magnet aria-hidden/>Smart Guides</DropdownMenuCheckboxItem>
                    <DrawingGuideOptions view={camera} changeView={changeView} preview={preview} zoom={zoom} editing={!interactionPreview}/>
                    <DropdownMenuCheckboxItem checked={interactionPreview} closeOnClick
                    onCheckedChange={value=>setInteractionPreviewFor(value?identity:"")}><MousePointer2 aria-hidden/>Interaction Preview</DropdownMenuCheckboxItem></DropdownMenuGroup>}
                  {mainMenuDesign && <BackdropPreviewMenu {...backdropPreview}/>}
                  {(mainMenuDesign || ordinaryFocusOwner) && <HighlightPreviewMenu {...highlightPreview}/>}
                  {mainMenuDesign && <CursorPreviewMenu sample={cursorSample} select={selectCursorSample}/>}
                </Menu></>}
                  <CanvasViewCommands canZoom={hasCanvas||navigationOpen} zoom={navigationOpen?mapZoom:zoom}
                    arrange={hasCanvas && !activeShared && logo && (mainMenuDesign || canvasHierarchy.order.length)?command=>arrangementControls.current?.run(command):undefined}
                    restrictions={arrangementRestrictions}
                    changeZoom={value=>navigationOpen?mapCommands.current?.zoomTo(value):changeView({...camera,zoom:value})}
                    fit={()=>navigationOpen?mapCommands.current?.fit():changeView({...camera,...fitView})}
                    previewId={hasCanvas?docs.previewSize:undefined} changePreview={docs.setPreviewSize}
                    mapOpen={navigationOpen} canOpen={!!name&&!!docs.screen} switchMap={switchNavigation} trigger={mapTrigger}/>
                </div>}
              </ScrollAreaContent>
              {playing && <div className="pane-tabs">
              <Button size="icon-sm" variant="ghost" aria-label="Stop" onClick={async () => {
                await window.studio.stop(); setPlaying(false)
              }}><Square/></Button></div>}
              <div className="viewport" ref={viewport}>{!name && <Empty><EmptyHeader>
                <EmptyMedia variant="icon"><FolderOpen aria-hidden="true"/></EmptyMedia>
                <EmptyTitle role="heading" aria-level={1}>No Game Connected</EmptyTitle>
                <EmptyDescription>Choose Connect Game from the Not Connected menu to select your Vice City folder.</EmptyDescription>
              </EmptyHeader></Empty>}{busy && <p role="status"><Spinner/>Starting game…</p>}
              {!playing && !busy && docs.screen && <TabsContent value={docs.active} inert={hasCanvas && camera.tool==="pan"} className={graph?"absolute inset-0 min-h-0":"flex-none"}>
                {graph?<Suspense fallback={<p role="status">Opening Navigation Map…</p>}><NavigationMap graph={graph}
                  view={navigationViews.current.get(activeFolder.current)!} commands={mapCommands} onZoom={setMapZoom}
                  close={closeNavigation} open={id=>void openMappedScreen(id)}/></Suspense>:mainMenuDesign ? authoredCanvas : <CanvasLayers key={docs.active}>{hudActive ?
                <HudBankDesignCanvas identity={identity} captions={hudCaptions} selected={docs.selected}
                  preview={preview} view={paintedCamera} zoom={zoom} select={docs.selectInstance} changeView={changeView}/> : outroActive ?
                <OutroDesignCanvas identity={identity} preview={preview} view={paintedCamera} zoom={zoom} selected={docs.selected}
                  image={docs.selected===outroArt && outroImageDraft?.identity===identity && outroImageDraft.revision===authored?.revision?outroImageDraft.value:authored?.outroImage??stockOutroImage}
                  alpha={outroSample.alpha} colours={designAppearance} select={docs.selectInstance} changeView={changeView}/> : standardMenuActive ?
                <StandardMenuDesignCanvas key={docs.screen.id} identity={identity} screen={docs.screen} dictionary={dictionary} english={english}
                  focus={ordinaryFocusOwner?{owner:ordinaryFocusOwner,style:highlight,row:highlightPreview.preview.row,interact:ordinaryInteraction,
                    label:highlightChoices.find(item=>item.id===highlightPreview.preview.row)?.label??"",choose:highlightPreview.select,inspect:inspectHighlight}:undefined}
                  gameMap={gameMap} interact={id=>void interactWithMenu(id)}
                  graphics={graphicsSample} graphicsAlpha={graphicsHelperAlpha(graphicsSample,graphicsNow)}
                  restoreGraphics={docs.active===graphicsScreen?()=>changeGraphicsSample(resetGraphicsSample(graphicsSample)):undefined}
                  keyboard={docs.active===keyboardScreen?keyboardSample:undefined}
                  keyboardInteraction={keyboardInteraction?{change:sample=>{
                    changeKeySample(sample)
                    const owner=keyboardFocusOwner(sample)
                    if(owner!==docs.selected)docs.selectInstance(owner)
                  },back:()=>void interactWithMenu(keyboardScreen+"/back")}:undefined}
                  skin={docs.active===skinScreen?skins:undefined} skinLanguage={captionLanguage} interactSkin={interactionPreviewFor===identity+skinScreen}
                  mouse={mouseSample} display={displaySample} barImages={designImages} barColours={designAppearance} barProgress={
                    Object.fromEntries(docs.screen.entries.flatMap(entry=>{
                      const progress=selectedSettingSample(entry)?.progress
                      return progress===undefined?[]:[[entry.id+"/bars",progress]]
                    }))} adjustSetting={adjustBoundSetting}
                  controller={docs.active===controllerScreen?{
                    restore:restoreControllerDefaults,
                    slot:helperSlot,noticeAlpha:controllerStarted!==undefined?controllerNotice?.alpha:undefined,
                  }:undefined}
                  changeDisplay={docs.screen.id===displayScreen && interactionPreviewFor===identity+displayScreen?changeDisplaySample:undefined}
                  audio={audioSample} audioHelperSlot={helpSelection && docs.active===audioScreen?helperSlot:undefined} radioNow={radioNow} changeAudio={docs.screen.id===audioScreen && interactionPreviewFor===identity+audioScreen?changeAudioSample:undefined}
                  rowFields={design} rowPlacement={{revision:authored?.revision??-1,scope:activeShared||undefined,
                    eligible:id=>!!authored && !playing && !busy && camera.tool!=="pan" && !locked(id) &&
                      isStandardRow(id) && (!activeShared || sharedGestureEligible(id,"move")),
                    preview:(id,point)=>{
                      if(authored)previewTransform(authored.revision,id && point?
                        {[id]:geometryFields(id,{"layout.x":point.x,"layout.y":point.y},authored)}:undefined,
                        activeShared && id?{design:activeShared,owner:id}:undefined)
                    },
                    commit:moveCanvas}}
                  preview={preview} view={paintedCamera} zoom={zoom} selected={docs.selected} measure={content?.measure}
                  changeView={changeView}
                  typography={standardType} slotStates={promptSamples} slotValues={design[slotPanel(docs.screen.id)]} slotFill={designAppearance[slotPanel(docs.screen.id)]?.["surface.color"]} statsValues={design[docs.screen.id+"/statistics"]} statsFill={designAppearance[docs.screen.id+"/statistics/background"]?.["surface.color"]} englishLayout={captionLanguage===defaultGameLanguage} briefValues={design[docs.screen.id+"/previous-messages"]} statusFill={designAppearance[docs.screen.id+"/small-message"]?.["surface.color"]} promptState={sourcePromptState} audioUnavailable={optionsActive && optionsAudioUnavailable} select={docs.selectInstance}
                  navigate={id=>void docs.navigate(docs.active,id)}/> :
                <SourceCanvas aria-label={docs.screen.name+" Design canvas"} tabIndex={0} className="design-surface" width={preview.width} height={preview.height}
                  style={{transform:`translate(-50%, -50%) translate(${paintedCamera.panX}px,${paintedCamera.panY}px) scale(${zoom})`}}/>}{authoredCanvas}</CanvasLayers>}
              </TabsContent>}
              {hasCanvas && camera.tool==="pan" && <PanSurface key={identity+"/"+docs.active+"/"+preview.width+"/"+preview.height} view={camera}
                preview={position=>setPanPreview(position?{view:camera,position}:undefined)} commit={changeView}/>}
              {(docs.blocked||message) && !writeProblem && <Alert variant="destructive" className="absolute inset-x-0 top-0 z-10 wrap-anywhere">
                <CircleAlert aria-hidden="true" />
                <AlertDescription className="text-xs">{docs.blocked||message}</AlertDescription>
              </Alert>}</div>
            </Tabs>
          </ScrollArea>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize Properties pane"/><ResizablePanel id="inspector" defaultSize="24%" minSize="14rem"><Pane label="Inspector" names={["Properties","Actions"]}
          selection={{value:inspector,change:setInspector,disabled:activeShared||inspectingAsset?"Actions":undefined}} content={{
          Properties: <><div className="h-full min-h-0" hidden={!!inspectingAsset}>{activeShared && sharedDefinition?<SharedDesignProperties sourceStyles={isSourceStyleDefinition(sharedDefinition) && authored?{
              geometryLocked:field=>sharedDefinition.kind==="backdrop" && sharedUses.includes(mainBackdrop)
                && !authored.hierarchy.available.includes(mainBackdrop) && inherits(mainBackdrop,field),
              measureBackdrop:values=>originals?mainMenuSize(mainBackdrop,{[mainBackdrop]:values},originals,{
                width:originals[mainBackdrop]["layout.width"],height:originals[mainBackdrop]["layout.height"]}):undefined,
              numeric:authored.originals[sourceStyleKinds[sharedDefinition.kind].owner],
              colour:authored.appearanceOriginals[sourceStyleKinds[sharedDefinition.kind].owner]??{},
              local:sharedUses.includes(sourceStyleKinds[sharedDefinition.kind].owner)?{
                ...Object.fromEntries((authored.sharedBaseline[sourceStyleKinds[sharedDefinition.kind].owner]??[]).map(field=>
                  [field,authored.originals[sourceStyleKinds[sharedDefinition.kind].owner][field]])),
                ...authored.overrides[sourceStyleKinds[sharedDefinition.kind].owner],
              }:{},
            }:undefined} keyboardCells={!!sharedUses.length && sharedUses.every(id=>standardMenuTextRole(id)==="binding-cell")}
            visualSources={sharedVisualSources()} captionContent={{language:captionLanguage,ready:!!availableLanguage,
              resources,uses:sharedUses.filter(id=>authored?.captionOriginals[id]).map(id=>({...authored?.captionOriginals[id],...committedCaptions[id]})),
              validate:(field,value)=>{
                if(field==="text.literal" || field==="text.formatted" || field==="text.fallback"){
                  const issue=captionError(value,field==="text.formatted")
                  if(issue)return issue
                }
                for(const id of sharedUses){
                  if(!movable(id) || !inherits(id,field) || !mainMenuInteractionOwner(id,authored?.instances[id]?.preset) || !originals)continue
                  const projected={...committedCaptions,[id]:{...committedCaptions[id],[field]:value}}
                  const hit=mainMenuHitSettings(id,committed,originals)
                  const radius=(committed[id]?.["button.treatment"]??originals[id]?.["button.treatment"])?minimumRadius(id):0
                  if(hit.mode===HitArea.Source && !radius)continue
                  for(const sample of appearanceSamples){
                    const box=extent(id,committed,projected,sample.id)
                    const issue=hitAreaError(hit.mode,box,hit.insets)
                    if(issue)return issue
                    if(radius && box && Math.min(box.height,box.width)<2*radius)return "Corner Radius must fit within half the shorter side."
                  }
                }
                return null
              }}} paint={definitionPaint} sample={sharedSample} setSample={setSharedSample} resourceError={sharedResourceError} buttonImageError={sharedButtonImageError} cropReading={sharedCropReading} imageReading={sharedImageReading} inheritedResources={inheritedResources} linkedArtworkLayout={linkedArtworkLayout} linkedArtworkGaps={linkedArtworkGaps} linkedTints={linkedTints} samplingError={sharedSamplingError} uvWrap={sharedUvWrap} key={identity+"/"+activeShared}
            frameTint={frameTint!} polygonUses={field=>sharedUses.filter(id=>inherits(id,field)).map(id=>({
              numbers:{...originals![id],...committed[id],"surface.borderWidth":committed[id]?.["surface.borderWidth"]??1},paint:committedAppearance[id]??{},
              image:(({...imageOriginals?.[id],...committedImages[id]})[frameTexture] as ImageId|null|undefined)??null
            }))} design={activeShared} definition={sharedGeometry?
              Object.assign({},sharedDefinition,{fields:{...sharedDefinition.fields,...sharedGeometry}}):sharedDefinition} headingUse={sharedUses.some(isHeading)}
            sizeUsers={sharedUses.flatMap(id=>{
              if(!originals?.[id] || !(captionDefinition?originals[id]["layout.sizing"]!==undefined:sharedImageTarget(id,"layout.sizing")))return []
              const measured=movable(id)?extent(id,committed,committedCaptions):displayExtent(id,committed,committedCaptions)
              const effective={...originals[id],...committed[id]}
              const fixed=(axis:"width"|"height")=>{
                const field=`layout.${axis}` as const
                if(!captionDefinition)return effective[field]
                return authored?.overrides[id]?.[field]??captionDefinition.fields[field]??authored?.sharedFixedSizes?.[id]?.[field]??measured?.[axis]??0
              }
              return measured?[{...measured,limits:imageSizeBounds(effective),minimum:minimumRadius(id)*2,
                fixedWidth:fixed("width"),fixedHeight:fixed("height"),inheritsSizing:inherits(id,"layout.sizing"),
                inheritsWidth:inherits(id,"layout.width"),inheritsHeight:inherits(id,"layout.height")}]:[]
            })}
            captionPositions={sharedUses.length>0 && !captionPositionUsers.length?undefined:captionPositionUsers}
            positionSources={sharedUses.length && !sharedUses.some(id=>originals?.[id]?.["layout.x"]!==undefined)?undefined:
              sharedUses.flatMap(id=>originals?.[id]?.["layout.x"]!==undefined?[originals[id]]:[])}
            alignmentUses={sharedUses.filter(id=>originals?.[id]?.[imageAlignX]!==undefined).map(id=>({...originals![id],...committed[id]}))}
            captionSources={captionDefinition?sharedUses.filter(id=>!docs.owners.get(id)?.hudCaption).flatMap(id=>
              originals?.[id]?[{...originals[id],...committed[id]}]:[]):[]}
            captionPaddingSizes={captionDefinition?sharedUses.filter(id=>!docs.owners.get(id)?.hudCaption && originals?.[id])
              .map(id=>movable(id)?extent(id,design,designCaptions,sampleFor(id)):undefined):[]}
            shadowValues={sharedUses.includes(mainCursorShadow)?{...originals?.[mainCursorShadow],...committed[mainCursorShadow]}:undefined}
            layoutDrafts={docs.numericDrafts[activeShared]??{}}
            effectiveFace={definitionFaces.length===1?definitionFaces[0]:undefined} resetFaces={resetFaces} effectiveSizes={definitionSizes} mixedFaces={definitionFaces.length>1}
            rememberLayout={(field,text)=>docs.setFieldDraft(field,text,activeShared)} containerUsers={sharedUses.flatMap(id=>{const owner=arrangementOwner(id);return owner?[owner]:[]})}
            constraintUsers={sharedUses.map(id=>({
              inFlow:!!arrangementOwner(id)?.inFlow || !elementNumbers(id,authored?.instances[id]?.preset)?.[layoutConstraintX],
            }))} installation={identity} cropLimit={sharedCropLimit}
            captionMetricError={sharedCaptionMetricError} limitUsers={field=>sharedUses.filter(id=>Object.hasOwn(originals?.[id]??{},field) && inherits(id,field))
              .map(id=>({...originals?.[id],...committed[id]}))}
            surfaceUses={field=>sharedUses.filter(id=>inherits(id,field)).map(imageSurface)}
            artworkPreview={sharedDraft?.design===activeShared && sharedDraft && (sharedDraft.field==="button.art" || fieldState(sharedDraft.field,"button.art"))
              && (sharedDraft.value===null || typeof sharedDraft.value==="string")?{field:sharedDraft.field,image:sharedDraft.value as ImageId|null}:undefined}
            numericPreview={sharedDraft?.design===activeShared && typeof sharedDraft.value==="number"?{field:sharedDraft.field,value:sharedDraft.value}:undefined}
            fonts={fontCatalogue?.session===identity?fontCatalogue.faces:undefined} disabled={sharedScopeDisabled} edit={edit}
            leave={hasCanvas?undefined:leaveShared}
            preview={(field,value)=>setSharedDraft(value===undefined?undefined:{design:activeShared,field,value,language:isCaptionWordingField(field)?captionLanguage:undefined})}
            uses={sharedUses.length?<SharedDesignUses uses={sharedUses} owners={docs.owners} select={docs.selectInstance}/>:
              <p className="text-xs text-muted-foreground">{isSourceStyleDefinition(sharedDefinition)?"No elements use this design.":sharedDefinition.kind==="polygon"?"No framing polygons use this design.":sharedDefinition.kind==="image"?"No images use this design.":sharedDefinition.kind==="container"?"No containers use this design.":"No captions use this design."}</p>}/> :
            activeShared?<div className="property-fields">
              <p>The Shared Design is unavailable in this revision.</p><Button size="sm" onClick={leaveShared}>This Screen</Button>
            </div> : sharedManagement || (multiple && authored && paint && <SelectionProperties paint={paint} key={identity+selectionKey} count={selectionIds.length}
              previewOrder={index=>previewRank("core.order",index)} previewFocus={index=>previewRank(focusOrder,index)}
              navigation={selectionIds.every(id=>rowInteraction.has(id))?{order:order.filter(id=>eligible.has(id)),choices:focusChoices,
                members:selectionIds.map(id=>({id,values:interactionFor(id),local:authored.interactionOverrides[id],ordered:authored.focusOrderOverrides.includes(id)}))}:undefined}
              hierarchyInspector={{hierarchy:activeHierarchy??authored.hierarchy,ids:selectionIds,owners:docs.owners,editor:authored.editor,revision:authored.revision,edit}}
              fonts={fontCatalogue?.session===identity?fontCatalogue.faces:undefined}
              assignFaces={(field,faceValues,resetTarget)=>edit({command:"set",elements:selectionIds,expectedRevision:authored.revision,field,faceValues,resetTarget})}
              installation={identity} previewSurface={(field,value)=>setSelectionPreview(value===undefined?null:
                {identity,selection:selectionKey,field,value,revision:authored.revision})}
              layouts={selectedLayouts} editorFlags={editorFlags} changeLock={value=>void edit({command:"lock",elements:selectionIds,value,expectedRevision:authored.revision})}
              locked={selectionIds.some(id=>locked(id) || !!activeHierarchy?.movable.includes(id) && !activeHierarchy.available.includes(id))} readOnly={playing||busy}
              captionEditing={{language:captionLanguage,available:!!availableLanguage,resources,
                validate:(field,value)=>selectionIds.map(id=>validateCaptionFor(id,field,value)).find(Boolean)??null,
                preview:(field,value)=>setSelectionPreview(value===null?null:{identity,selection:selectionKey,revision:authored.revision,language:captionLanguage,field,value}),
                change:(field,value,target)=>value===undefined?edit({command:"reset",elements:selectionIds,expectedRevision:authored.revision,field,resetTarget:target}):
                  edit({command:"set",elements:selectionIds,expectedRevision:authored.revision,field,value})}}
              drafts={Object.fromEntries([...captionWordingFields,"state.time",focusOrder,"core.order","layout.x","layout.y","layout.width","layout.height","transform.rotation",...Object.values(paddingFields),
                ...Object.keys(containerLayout.container),...Object.keys(containerLayout.child),"layout.paddingHorizontal","layout.paddingVertical",
                 "button.gap",...Object.values(hitInsetFields),...Object.keys(imageSizeLimits),...[...selectionCaptionMetrics,...captionEffectNumbers,...headingPassOffsets].map(item=>item.field),...frameVertexFields,...frameUvFields,...Object.values(imageCropFields),
                surfaceRadius,...cornerRadiusFields,"surface.borderWidth",...appearanceSamples.flatMap(({id})=>id==="normal"?[surfaceOpacity]:[stateField(id,surfaceOpacity),stateField(id,textSize)]),
                ...[...frameCorners.map(frameCornerColour),headingShadowColour,...captionEffectColours.flatMap(({field})=>appearanceSamples.map(({id})=>id==="normal"?field:stateField(id,field))),
                  "surface.color","surface.borderColor",...appearanceSamples.filter(({id})=>id!=="normal").map(({id})=>`state.${id}.surface.color`),...appearanceSamples.map(({id})=>id==="normal"?imageTint:stateField(id,imageTint)),...appearanceSamples.filter(({id})=>id!=="normal").map(({id})=>`state.${id}.surface.borderColor`),...appearanceSamples.map(({id})=>
                  id==="normal"?textColour:stateTextColour(id))].flatMap(field=>
                  colourChannels.map(channel=>field+".draft."+channel))].map(field=>[field,docs.numericDrafts[sortedSelection[0]]?.[selectionDraftKey(field)]]))}
              remember={(field,text)=>docs.setFieldDraft(selectionDraftKey(field),text,sortedSelection[0])}
              preview={(field,value)=>setSelectionPreview(value===null?null:{identity,selection:selectionKey,field,value,revision:authored.revision})}
              validate={(field,value)=>{
                const proposed=selectionLayoutEdit(selectionIds,field,value,committed,authored.originals,authored.hierarchy)
                const contentLayout=field==="layout.sizing" || isPaddingField(field)
                if(proposed.error || !(contentLayout || field.startsWith("layout.padding") || field.startsWith("input.") || field===textSize || isSharedCaptionLayoutField(field)))return proposed.error
                for(const item of selectedLayouts){
                  if(item.geometry && isCaptionWrapField(field)){
                    const wrapError=captionWrapError({...item.original,...proposed.fields[item.id]},sourceLayoutPoint(item.id,item.geometry,authored.hierarchy).x)
                    if(wrapError)return wrapError
                  }
                  if(!item.hit || !movable(item.id))continue
                  const hit=mainMenuHitSettings(item.id,proposed.fields,authored.originals)
                  const error=contentLayout?buttonContentError(item.id,proposed.fields):
                    field.startsWith("input.")?validateButtonBounds(item.id,proposed.fields,committedCaptions,hit):
                    hitAreaError(hit.mode,extent(item.id,proposed.fields,committedCaptions),hit.insets)
                  if(error)return error
                }
                return null
              }}
              pair={fields=>edit({command:"set-fields",elements:selectionIds,expectedRevision:authored.revision,fields})}
              changeCondition={value=>value===undefined?edit({command:"reset",elements:selectionIds,expectedRevision:authored.revision,field:runtimeCondition}):
                edit({command:"set",elements:selectionIds,expectedRevision:authored.revision,field:runtimeCondition,value})}
              change={(field,value,resetTarget)=>edit({command:value===undefined?"reset":"set",elements:selectionIds,expectedRevision:authored.revision,field,value,resetTarget})}/>) || sharedOwner && <ElementProperties gameMap={gameMap} localFields={localFieldIds} paint={paint} key={identity+"/"+selectedCaptionOwner} installation={identity} owner={sharedOwner} hierarchy={activeHierarchy} hierarchyRows={docs.owners} hierarchyEditor={authored?.editor} revision={authored?.revision??0} previewOrder={index=>previewRank("core.order",index)}
            focusAfterOpen={focusAfterPartOpen} openChild={id=>{
              const child=docs.owners.get(id)
              if(!child?.screen || child.parent!==docs.selected && !settingLabels.some(part=>part.owner===id))return
              focusAfterPartOpen.current=id
              docs.selectBatch(undefined)
              docs.revealInstance(id,child.screen.id,[...(child.parent?[child.parent]:[]),docs.selected,...hierarchyAncestors(docs.selected,activeHierarchy?.parents??{})])
            }}
            game={game} condition={conditionInspector(docs.selected)}
            stageImage={docs.selected===outroArt && authored?{value:authored.outroImage,preview:value=>setOutroImageDraft(value?{value,identity,revision:authored.revision}:undefined)}:undefined}
            effectiveHelperKey={activeHelpKey} effectiveHelperCaption={activeHelpKey!==helperSourceKey(helpSelection??"")?activeHelp?.text:undefined}
            valueLayoutEditor={valueLayoutOwner && authored?{owner:valueLayoutOwner,gap:Object.hasOwn(valueLayoutSpecs(valueLayoutOwner),"value.gap"),
              align:committed[valueLayoutOwner]?.["value.align"]??2,spacing:committed[valueLayoutOwner]?.["value.gap"],
              enhanced:!!committed[toggleRow(valueLayoutOwner)??""]?.[togglePresentation] || (committed[valueLayoutOwner]?.["value.align"]??2)!==2,
              locked:locked(valueLayoutOwner),linked:!!authored.sharedLinks[valueLayoutOwner],inherited:inherited?.[valueLayoutOwner]??{},
              local:[...Object.keys(authored.overrides[valueLayoutOwner]??{}),...authored.sharedBaseline[valueLayoutOwner]??[]],
              partial:docs.numericDrafts[valueLayoutOwner]?.["value.gap"],remember:text=>docs.setFieldDraft("value.gap",text,valueLayoutOwner),
              preview:value=>setTyped(previous=>value===null?previous?.element===valueLayoutOwner && previous.field==="value.gap"?null:previous:
                {identity,element:valueLayoutOwner,field:"value.gap",value})}:undefined}
            settingLabelEditors={authored && !(design[toggleRow(docs.selected)??""]?.[togglePresentation]) && settingLabels.map(part=>{
              const id=part.owner,stored=committedCaptions[id]??{}
              const key=(field:string)=>isTranslationField(field)?field+"@"+captionLanguage:field
              return {...part,stored,values:{...authored.captionOriginals[id],...stored},resolved:caption(id,designCaptions[id]),
                resources,available:!!availableLanguage,linked:!!authored.sharedLinks[id],locked:locked(id),
                modified:!!authored.captionOverrides[id] || !!authored.localizedCaptions[id] || !!authored.sharedLinks[id],
                local:[...authored.captionLocalFields?.[id]??[],...authored.sharedBaseline[id]??[]],inherited:inherited?.[id]??{},
                validate:(field,value)=>validateCaptionFor(id,field,value),
                partial:field=>docs.numericDrafts[id]?.[key(field)],remember:(field,value)=>docs.setFieldDraft(key(field),value,id),
                preview:(field,value)=>setTyped(previous=>value===null?previous?.element===id && previous.field===field?null:previous:
                  {identity,element:id,field,value,language:captionLanguage})}
            }) || undefined}
            assignedSetting={assignedSetting}
            audioEditor={docs.active===audioScreen?{sample:audioSample,change:changeAudioSample,offset:radioMotion(audioSample,radioNow,radioPitch),
              text:(key,entry)=>entry?standardType[entry.id+"/value"]?.optionCaptions?.[key]?.text??resolveCaption({"text.key":key},dictionary,english).text:
                resolveCaption({"text.key":key},dictionary,english).text}:undefined}
            displayEditor={docs.active===displayScreen?{sample:displaySample,change:changeDisplaySample,
              text:(key,entry)=>entry?standardType[entry.id+"/value"]?.optionCaptions?.[key]?.text??resolveCaption({"text.key":key},dictionary,english).text:
                resolveCaption({"text.key":key},dictionary,english).text}:undefined}
            keyboard={docs.active===keyboardScreen?{sample:keyboardSample,mode:keyboardMode,wording:key=>dictionary[key]??english[key]??key}:undefined}
            skin={docs.active===skinScreen?skins:undefined} previewSkinResource={(field,value)=>setSkinResourceDraft(value && authored?
              {identity,revision:authored.revision,owner:docs.selected,field,value}:undefined)}
            mouseSample={docs.active===mouseScreen?mouseSample:undefined} fileSlot={selectedSlot} hudSample={hudSelection} outroAlpha={outroActive?outroSample.alpha:undefined}
            sourcePrompt={selectedBrief??(docs.selected===valueOwner && audioLabel?.text?{key:"Audio provider",text:audioLabel.text}:docs.selected===valueOwner && activeOptionKey && activeOption?{key:activeOption.mode==="gxt"?activeOption.key:activeOptionKey,
              text:activeOption.unavailable?"Unavailable":activeOption.text}:selectedPromptKey && selectedPrompt?{key:selectedPromptKey,text:selectedPrompt.unavailable?"Unavailable":selectedPrompt.text}:undefined)}
            fonts={fontCatalogue?.session===identity?fontCatalogue:undefined}
            fontFace={designFaceOverrides[docs.selected]}
            originalFace={authored?.fontOriginals[docs.selected]} resetFaceFor={(sample,target)=>inspectorFace(docs.selected,sample,target)}
            fontAvailability={id=>typeof fontStatus(id)==="string"?unavailableAssignedFace:undefined}
            stateFaces={stateFonts?.[docs.selected]} stateFaceOriginals={originalStateFonts?.[docs.selected]}
            shared={sharedKind?{controls:sharedAssociation,linked:!!selectedShared,kind:sharedKind,
              inherited:{...inherited?.[docs.selected],...inherited?.[selectedCaptionOwner]},local:localFieldIds}:undefined}
            previewState={activeSample} glyphCoverage={glyphCoverage}
            values={gestureFields?.[docs.selected]?design[docs.selected]:committed[docs.selected]??{}} geometry={selectedGeometry} originalGeometry={originalGeometry}
            arrangement={arrangementOwner(docs.selected)} sizing={sizing} originalFields={sourceFields} hit={hit} hitPreview={hitPreview} interaction={interactionInspector}
            validateRowLayout={validateRowLayout}
            minimumSize={docs.selected===mainCursor?minimumRadius(mainCursorSprite)*2:minimumRadius(docs.selected)*2}
            imageUvPreview={typed?.identity===identity && typed.element===docs.selected && frameUvFields.includes(typed.field)
              ?design[docs.selected]:undefined}
            artworkAt={mainMenuInteractionOwner(docs.selected,authored?.instances[docs.selected]?.preset)?sample=>buttonResource(docs.selected,"button.art",sampleLayers(sample))?.image??null:undefined}
            imageValues={committedImages[docs.selected===mainCursorShadow?mainCursorSprite:docs.selected]}
            imageOriginals={imageOriginals?.[docs.selected]}
            imagePreview={selectedImage(docs.selected===mainCursorShadow?mainCursorSprite:docs.selected,designImages)}
            previewImage={(field,value)=>setImageDraft(previous=>value===undefined?
              previous?.field===field && previous.element===docs.selected && previous.identity===identity?undefined:previous:
              {identity,element:docs.selected,field,value})}
            padding={paddedSelection && originals?mainMenuPadding(paddedSelection,committed,originals):undefined}
            paddingPreview={paddedSelection && originals?mainMenuPadding(paddedSelection,design,originals):undefined}
            paddingSize={paddedSelection?extent(paddedSelection,design,designCaptions,activeSample):undefined}
            contentSize={rowSelection?measure(rowSelection,committed,committedCaptions):undefined}
            contentAtFontSize={rowSelection?(size,sample)=>measure(rowSelection,committed,committedCaptions,sample,size):undefined}
            validateButtonContent={buttonSelection?changes=>
              buttonContentError(buttonSelection,{...committed,[buttonSelection]:{...committed[buttonSelection],...changes}}):undefined}
            contentAtFields={paddedSelection?changes=>
              extent(paddedSelection,{...committed,[paddedSelection]:{...committed[paddedSelection],...changes}},committedCaptions,activeSample):undefined}
            validateHitBounds={hitOwner?hit=>validateButtonBounds(hitOwner,committed,committedCaptions,hit):undefined}
            hitSize={hitOwner?extent(hitOwner,design,designCaptions,activeSample):undefined}
            captionFields={authored?.captionOriginals[selectedCaptionOwner] && {
              ownerModified:selectedCaptionOwner!==docs.selected && Object.keys(authored.captionOriginals).some(resource=>
                promptCaptionContext(resource)?.owner===docs.selected && (!!authored.captionOverrides[resource] || !!authored.sharedLinks[resource])),
              shared:!!authored.sharedLinks[selectedCaptionOwner],original:authored.captionOriginals[selectedCaptionOwner],values:committedCaptions[selectedCaptionOwner]??{},
              modeBaseline:authored.captionModeBaselines[selectedCaptionOwner],
              resolved:caption(selectedCaptionOwner,designCaptions[selectedCaptionOwner]),resources,validate:(field,value)=>validateCaptionFor(rowSelection,field,value),
              generatedKey:authored.localizedCaptions[selectedCaptionOwner]?.key, availableLanguage:!!availableLanguage,
            }}
            appearance={selectedAppearance && {originals:selectedAppearance,values:committedAppearance[docs.selected]??{},hasStates:!!buttonSelection,visualState:visualStateSource(docs.selected)}}
            backdropAlpha={backdropSample?.alpha??255}
            headingExtent={headingPreviewSize?.extent}
            highlightReadout={highlightReadout?.identity===identity && highlightReadout.value.entry.startsWith(docs.active+"/")?highlightReadout.value:undefined}
            cursorReadout={cursor}
            cursorConditionValue={authored?.cursorCondition}
            frame={mainFrames.includes(docs.selected)?{preview:design[docs.selected],tint:frameTint!,
              geometry:backdropSample?.quads.subarray(mainFrames.indexOf(docs.selected)*8,(mainFrames.indexOf(docs.selected)+1)*8)}:undefined}
            edit={edit} readOnly={playing||busy} alias={authored?.editor[docs.selected]?.["core.name"]}
            locked={locked(docs.selected)} inheritedLock={!!sharedOwner.parent && locked(sharedOwner.parent)}
            drafts={fieldDrafts} setDraft={setFieldDraft}
            previewField={(field,next)=>setTyped(previous=>next===null?
              previous?.field===field && previous.element===fieldOwner(field) && previous.identity===identity?null:previous:
              {identity,element:fieldOwner(field),field,value:next,language:isLocalizedCaptionField(field)?captionLanguage:undefined})}/> || (name && <div className="property-fields">
                <GameLanguageProperty game={game} readOnly={playing||busy} edit={edit}/></div>)}</div>
            {inspectingAsset && <ScrollArea className="h-full"><div className="asset-properties p-2" ref={setAssetTarget}/></ScrollArea>}</>,
          Actions: !activeShared && sharedOwner && authored && selectionIds.every(id=>docs.owners.has(id)) &&
            <ElementActions key={identity+"/"+selectionKey} revision={authored.revision} screens={docs.screens} editor={authored.editor}
            selection={selectionIds.map(id=>{
              const interaction=mainMenuDesign?rowInteraction.get(id):undefined
              const restrictions=interaction && [
                !interaction.shown && "Hidden in Design",
                !interaction.enabled && "Runtime disabled",
                conditionFor(id)===settledMenuCondition && "Requires a settled menu",
                !hasPreviewVisual(id) && "No visible artwork",
              ].filter(Boolean).join(" · ")
              return {owner:docs.owners.get(id)!,binding:authored.bindings[id],originalBinding:authored.bindingOriginals[id],settingOverride:authored.settingBindings?.[id],
                previewRestriction:restrictions}
            })}
            disabled={playing||busy||selectionIds.some(locked)}
            edit={edit} navigate={playing||busy?undefined:()=>void docs.navigate(docs.active,docs.selected)}/>,
        }}/></ResizablePanel>
      </ResizablePanelGroup></ResizablePanel><ResizableHandle aria-label="Resize bottom dock"/>
      <ResizablePanel id="dock" panelRef={dock} defaultSize="40px" minSize="90px" collapsible collapsedSize="40px"
        onResize={size=>setDockClosed(size.inPixels<=41)}>
        <Tabs defaultValue="History" className="h-full min-h-0 gap-0">
          <div className="studio-tab-strip pane-tab-strip dock-tab-strip"><TabsList aria-label="Output Dock" className="studio-tab-list">
            {["History","Build Output","Diagnostics"].map(s=><TabsTrigger key={s} value={s} className="studio-tab" onClick={()=>{if(dockClosed)toggleDock()}}>{s}</TabsTrigger>)}
          </TabsList><Button size="icon-xs" variant="ghost" onClick={toggleDock}
            aria-label={dockClosed?"Expand output dock":"Collapse output dock"} aria-expanded={!dockClosed}>
            {dockClosed?<ChevronUp/>:<ChevronDown/>}</Button></div>
          {!dockClosed && <><TabsContent value="History" className="min-h-0 overflow-hidden"><History key={identity} authored={authored} owners={docs.owners} edit={edit} disabled={playing||busy} inventoryHash={inventoryHash}/></TabsContent>
            <TabsContent value="Build Output" className="studio-native-scroll min-h-0 overflow-auto"/>
            <TabsContent value="Diagnostics" className="studio-native-scroll min-h-0 overflow-auto p-3">
              {authored && <p>Persisted authoring revision {authored.revision}</p>}
              {writeProblem?<p>{writeProblem.detail}</p>:message||info}
              {[...(faceRecovery?[faceRecovery]:[]),...glyphCoverage??[]].map(diagnostic=><p key={diagnostic}>{diagnostic}</p>)}
            </TabsContent></>}
        </Tabs>
      </ResizablePanel>
    </ResizablePanelGroup>}</main>
    {writeProblem && <Alert variant="destructive" className="about max-w-full">
      <CircleAlert aria-hidden="true"/>
      <AlertDescription className="min-w-0 wrap-anywhere text-xs">{writeProblem.detail}</AlertDescription>
      <AlertAction className="flex gap-1">{repair}</AlertAction>
    </Alert>}
    {info && <Alert role="status" className="about">
      <AlertDescription className="flex items-center gap-2 text-xs"><img src={studioMark} width="40" height="40" alt="" />{info}</AlertDescription>
      <AlertAction><Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={() => setInfo("")}><X/></Button></AlertAction>
    </Alert>}
    <ConnectDialog open={open} setOpen={setOpen} folder={folder} setFolder={setFolder} closed={dialogClosed}
      finalFocus={()=>{
        const active=document.activeElement
        if(dialogLease.current || active instanceof HTMLElement && active!==document.body &&
          active!==document.documentElement && !active.closest('[data-slot="dialog-content"]'))return false
        return document.querySelector<HTMLButtonElement>(".global-toolbar button")
      }}
      connected={value => {
        dialogLease.current=null
        owner.current={identity:value.identity,state:value.authored}
        submittedWrite.current=undefined;failedWrite.current=undefined
        writeNotice.current=value.pendingWrite;setPersistence(value.pendingWrite)
        activeFolder.current=folder
        releaseDesignResources()
        docs.connect(value.screens,value.documents)
        setInventory(pendingGameText.current?.identity===value.identity?pendingGameText.current.gameText:value.gameText)
        pendingGameText.current=null
        installImageCatalogue(value.authored.imageAssets,value.authored.imageIssues)
        setUsedImages(value.authored.imageAssets,value.authored.imageUses,value.authored.imageIssues)
        const sourceEnglish=value.gameText.languages.find(language=>language.normalizedId===defaultGameLanguage)
        englishSourceDigest.current=sourceEnglish?.sha256??""
        setEnglishMissions(sourceEnglish?.missionTables)
        setIdentity(value.identity);setViews(value.views);setAuthored(value.authored);setEnglish(value.englishText)
        setName(value.name);setInventoryHash(value.inventoryHash);setPlaying(false);setMap(false);setMessage("")
      }}/>
  </>
}
function updateStudioWindowFocus() {
  document.documentElement.toggleAttribute("data-studio-unfocused", !document.hasFocus())
}
function updateNativeScrollActivity(event: Event) {
  const region = event.target
  if (region instanceof HTMLElement && region.classList.contains("studio-native-scroll")) {
    region.toggleAttribute("data-native-scrolling", event.type === "scroll")
  }
}
window.addEventListener("focus", updateStudioWindowFocus)
window.addEventListener("blur", updateStudioWindowFocus)
updateStudioWindowFocus()
document.addEventListener("scroll", updateNativeScrollActivity, { capture:true, passive:true })
document.addEventListener("scrollend", updateNativeScrollActivity, { capture:true, passive:true })
document.documentElement.classList.toggle("dark",matchMedia("(prefers-color-scheme: dark)").matches)
window.studio.preferences().then(preferences=>{
  document.documentElement.classList.toggle("dark",preferences.dark)
  createRoot(document.getElementById("root")!).render(<TooltipProvider><Studio preferences={preferences}/></TooltipProvider>)
})
