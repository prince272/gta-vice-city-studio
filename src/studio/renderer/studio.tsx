import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import {usePanelRef,type Layout,type LayoutChangedMeta} from "react-resizable-panels"
import { AppWindow, ChevronDown,ChevronUp, CircleAlert, CopyPlus, File, FolderOpen, Info, LayoutPanelLeft, Map as MapIcon, Monitor,Moon,Sun,
  Pencil, Play, Plug, Redo2, SlidersHorizontal, Square, Undo2, Unplug, X,Scan,ZoomIn } from "lucide-react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,DropdownMenuRadioGroup,
  DropdownMenuRadioItem,DropdownMenuSub,DropdownMenuSubTrigger,DropdownMenuSubContent } from "@/components/ui/dropdown-menu"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ScrollArea, ScrollAreaContent } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ConnectDialog } from "./connect-dialog"
import { useDocuments, DocumentsBar } from "./documents"
import { DesignCanvas,HudBankDesignCanvas,loadDesignFace,StandardMenuDesignCanvas,releaseDesignResources,useDesignBackdrop,useDesignContent,useDesignGlyphCoverage,type DesignTextRow } from "./design-canvas"
import type {MenuTextPaint,TextLayout} from "../../designer/menu-text"
import {BackdropPreviewMenu,useBackdropPreview} from "./backdrop-preview"
import {HighlightPreviewMenu,useHighlightPreview} from "./highlight-preview"
import {CursorPreviewMenu,type CursorSample} from "./cursor-preview"
import {cursorWidth,cursorHeight,cursorHotspotX,cursorHotspotY,cursorShadowX,cursorShadowY,cursorTint,
  cursorShadowTint,cursorVisible,cursorCondition,settledCursorCondition,mainCursor,mainCursorSprite,mainCursorShadow,
  type CursorAppearance} from "../../core/menu-cursor"
import { ElementActions, ElementProperties, GameLanguageProperty } from "./element-properties"
import { FontAssets } from "./font-assets"
import {History} from "./history"
import { formatStudioNumber,normalizeAuthoredNumber } from "../../core/number-format"
import { authoredInstance, isMenuTextButton, mainHeading, mainBackdrop, mainBackground, mainFrames, mainMenuPadding,
  hitAreaError, surfaceOpacity, textureAddress, textureFilter, imageFit, imageAlignX, imageAlignY, imageCrop,
  stockImageLayout, supportsCaptionTypography, type CaptionTypographyOwner, type ImageLayout } from "../../core/menu-document"
import { captionContent, captionError, defaultMenuFontSize, headingNumberFields, headingShadowX, headingShadowY,
  isCaptionField, isTranslationField, localizeCaption, resolveCaption, textSize, translationFields,
  type CaptionField, type CaptionValues } from "../../core/menu-caption"
import {captionTypography,captionTypographyFields,usesAuthoredCaptionTypography,textBackground,textBackgroundOnly,textOutlineWidth,textShadowOffset,
  typographyValue,type TypographyField} from "../../core/caption-typography"
import { defaultGameLanguage, gameLanguage, type GameTextInventory } from "../../core/game-text"
import { textFace, type FontFaceId, type StudioFontFace } from "../../core/font-resources"
import { hasStandardMenuPreview, optionsScreen } from "../../core/standard-menu-preview"
import { hudBankFontSize, hudBankOwners, hudBankScale, hudScreen } from "../../core/hud-bank-captions"
import { frontendImages, isImageResourceField, resolveImage, type ImageId, type MaskId,
  type ImageResourceField, type ImageResourceValues } from "../../core/image-resources"
import { appearanceSamples, colourHex, fieldState, headingShadowColour, imageTint, isAppearanceField, resolveSampleField, sampleTextColour, textColour,
  textBackgroundColour,textOutlineColour,textShadowColour,type AppearanceField, type AppearanceSample, type Rgba8 } from "../../core/menu-appearance"
import { mainLogo,movable,lockingOwner,fitView,zoomPresets,offsetPosition,mainMenuGeometry,mainMenuSize,mainMenuHitSettings,PlacementMode,SizingMode,TextureAddress,TextureFilter,type FieldValues,type MenuTextRow,type MovableElement,type Point,type CanvasView,type AuthoredRevision,type EditCommand } from "../../core/menu-document"
import {frameCorners,framePoints,frameTexture,frameUvs,type FrameColourField,type FramePoint} from "../../core/menu-frame"
import {backdropMotionNumbers,backdropPreviousScreens,fadeIncrement,fadeThreshold,motionStyle,motionStyles,targetSpan} from "../../core/menu-backdrop"
import {highlightEnabledShadow,highlightFade,highlightFill,highlightMotion,highlightOffsets,highlightShadowColour,
  highlightShadowOffset,mainHighlight,mainHighlightShadow,type HighlightReadout} from "../../core/menu-highlight"
import previewSizes from "../../../resources/catalogue/preview-sizes.json"
import { Elements } from "./features/interface-tool/elements/elements"
import "./styles/studio.css"

const emptyGameText:GameTextInventory={languages:[],diagnostics:[]}
const optionsAudioSamples=appearanceSamples.filter(sample=>sample.id==="normal" || sample.id==="disabled")

type MenuOverlay = {acquire:()=>Promise<string|null>; release:(token:string)=>Promise<void>; error:(e:unknown)=>void}
function Menu({ label, children, name, tooltip, overlay }: {
  label: ReactNode; name?: string; tooltip?:string; children: ReactNode; overlay?:MenuOverlay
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
  const trigger=<DropdownMenuTrigger render={<Button aria-label={name} variant="ghost" size={tooltip?"icon-sm":"sm"}/>}>
    {label}</DropdownMenuTrigger>
  return <DropdownMenu open={open} onOpenChange={change} onOpenChangeComplete={next=>{
    if(!next && !wanted.current) release()
  }}>{tooltip?<Tooltip disabled={open}><TooltipTrigger render={trigger}/>
      <TooltipContent side="bottom" role="tooltip">{tooltip}</TooltipContent></Tooltip>:trigger}
    <DropdownMenuContent finalFocus={overlay?false:undefined} align="start" className="w-max min-w-36">
    {children}</DropdownMenuContent></DropdownMenu>
}
function Pane({ label, names, content }: { label: string; names: string[]; content?: Record<string, ReactNode> }) {
  return <Tabs defaultValue={names[0]} className="h-full min-w-0 gap-0">
    <TabsList aria-label={label} variant="line" className="studio-tab-strip studio-tab-list pane-tab-strip">
      {names.map(s => <TabsTrigger key={s} value={s} className="studio-tab" title={s}><span className="truncate">{s}</span></TabsTrigger>)}
    </TabsList>
    {names.map(s => <TabsContent value={s} keepMounted={s==="Elements" || s==="Assets"}
      className={s==="Properties" || s==="Elements"?"min-h-0 overflow-hidden":"studio-native-scroll overflow-auto"} key={s}>{content?.[s]}</TabsContent>)}
  </Tabs>
}
function Studio({preferences}:{preferences:Awaited<ReturnType<Window["studio"]["preferences"]>>}) {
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
  const [identity,setIdentity] = useState("")
  const [authored,setAuthored] = useState<AuthoredRevision|null>(null)
  const [playing, setPlaying] = useState(false)
  const [fontCatalogue,setFontCatalogue]=useState<{session:string;faces:StudioFontFace[];error?:string}>()
  const [loadedFonts,setLoadedFonts]=useState<{session:string;faces:Map<FontFaceId,number|string>}>()
  const fontOverrides=useMemo(()=>authored?{...authored.fontOriginals,...authored.fontOverrides}:undefined,[authored])
  const stateFonts=authored?.stateFontOverrides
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
  const [english,setEnglish] = useState<Readonly<Record<string,string>>>({})
  const [inventory,setInventory] = useState<GameTextInventory>(emptyGameText)
  const pendingGameText=useRef<{identity:string;gameText:GameTextInventory}|null>(null)
  const owner=useRef<{identity:string;state:AuthoredRevision}|null>(null)
  const edits=useRef(Promise.resolve())
  const pendingEdit=useRef<Promise<boolean>|null>(null)
  const [message, setMessage] = useState("")
  const game={inventory,saved:authored?.language??defaultGameLanguage}
  const {selected:availableLanguage,effective}=gameLanguage(inventory,game.saved)
  const captionLanguage=effective?.normalizedId??defaultGameLanguage
  const dictionary=effective?.strings??english
  const localized=effective?.id.toLowerCase()!==defaultGameLanguage?effective?.strings:undefined
  const resources=useMemo(()=>{
    if(!localized)return english
    const choices={...english}
    for(const [key,value] of Object.entries(localized)){
      if(!captionError(value,true))choices[key]=value
    }
    return choices
  },[english,localized])
  const docs = useDocuments(identity,setMessage,()=>pendingEdit.current,authored?.editor,localized,authored?.instances,authored?.bindings)
  const locked=(element:string)=>!!lockingOwner(element,authored?.editor)
  const preview=previewSizes[docs.previewSize]
  const [busy, setBusy] = useState(false)
  const [map, setMap] = useState(false)
  const [info, setInfo] = useState("")
  const [appearance,setAppearance]=useState<StudioAppearance>(preferences)
  const viewport = useRef<HTMLDivElement>(null)
  const [views,setViews]=useState<Record<string,CanvasView>>({})
  const [fitZoom,setFitZoom]=useState(0.5)
  const [appearanceSample,setAppearanceSample]=useState<{identity:string;element:string;sample:AppearanceSample}|null>(null)
  const [optionsAudioUnavailableFor,setOptionsAudioUnavailableFor]=useState<string|null>(null)
  const camera=views[docs.active]??fitView
  const zoom=camera.zoom??fitZoom
  const optionsActive=docs.active===optionsScreen
  const optionsAudioSelected=optionsActive && docs.selectedOwner?.entry?.action==="MENUACTION_LOADRADIO"
  const optionsAudioUnavailable=optionsAudioUnavailableFor===identity
  const standardMenuActive=hasStandardMenuPreview(docs.screen)
  const hudActive=docs.active===hudScreen
  const hasCanvas=!!name && !map && !playing && !busy && (hudActive || standardMenuActive || docs.active==="MENUPAGE_START_MENU")
  function changeView(view:CanvasView){
    if(!hasCanvas) return
    setViews(all=>({...all,[docs.active]:view}))
    window.studio.camera(identity,docs.active,view).catch(e=>setMessage(String(e)))
  }
  const [typed,setTyped]=useState<{identity:string;element:string;field:string;value:number|string|Rgba8;language?:string}|null>(null)
  const [savingFields,setSavingFields]=useState<(Omit<NonNullable<typeof typed>,"value"> & {value:number|string|Rgba8|null})[]>([])
  const [imageDraft,setImageDraft]=useState<{identity:string;element:string;field:ImageResourceField;value:ImageId|MaskId|null}>()
  useEffect(()=>setTyped(null),[identity,docs.selected,map,playing,captionLanguage])
  useEffect(()=>setImageDraft(undefined),[identity,docs.selected,map,playing])
  const draftKey=(field:string)=>isTranslationField(field)?`${field}@${captionLanguage}`:field
  const fieldDrafts={...docs.fieldDrafts}
  for(const field of translationFields){
    fieldDrafts[field]=docs.fieldDrafts[draftKey(field)]??(captionLanguage===defaultGameLanguage?fieldDrafts[field]:undefined)
  }
  function setFieldDraft(field:string,text:string|undefined){
    if(isTranslationField(field) && captionLanguage===defaultGameLanguage && docs.fieldDrafts[field]!==undefined)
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
  const committed={...authored?.overrides}
  const committedCaptions=captionsFor(authored)
  const committedAppearance={...authored?.appearanceOverrides}
  const committedImages={...authored?.imageOverrides}
  for(const pending of savingFields){
    if(pending.identity!==identity || pending.language && pending.language!==captionLanguage) continue
    if(isImageResourceField(pending.field))
      committedImages[pending.element]={...committedImages[pending.element],
        [pending.field]:pending.value as ImageId|MaskId|null}
    else if(typeof pending.value==="number")
      committed[pending.element]={...committed[pending.element],[pending.field]:pending.value}
    else if(typeof pending.value==="string")
      committedCaptions[pending.element]={...committedCaptions[pending.element],[pending.field]:pending.value}
    else if(isAppearanceField(pending.field))
      committedAppearance[pending.element]={...committedAppearance[pending.element],[pending.field]:pending.value}
  }
  const design={...committed}
  const designCaptions={...committedCaptions}
  const designAppearance={...committedAppearance}
  const designImages={...committedImages}
  if(imageDraft?.identity===identity && imageDraft.element===docs.selected)
    designImages[imageDraft.element]={...designImages[imageDraft.element],[imageDraft.field]:imageDraft.value}
  if(typed?.identity===identity && typed.element===docs.selected && (!typed.language || typed.language===captionLanguage)){
    if(typeof typed.value==="number")
      design[typed.element]={...design[typed.element],[typed.field]:typed.value}
    else if(typeof typed.value==="string")
      designCaptions[typed.element]={...designCaptions[typed.element],[typed.field]:typed.value}
    else if(isAppearanceField(typed.field))
      designAppearance[typed.element]={...designAppearance[typed.element],[typed.field]:typed.value}
  }
  const originals=authored?.originals
  const selectedGeometry=originals && movable(docs.selected)?mainMenuGeometry(docs.selected,committed,originals):undefined
  const originalGeometry=originals && movable(docs.selected)?mainMenuGeometry(docs.selected,{},originals):undefined
  const logo=originals && mainMenuGeometry(mainLogo,design,originals)
  const paintValue=(id:string,field:string)=>design[id]?.[field]??originals?.[id]?.[field]
  const mainMenuDesign=hasCanvas && docs.active==="MENUPAGE_START_MENU"
  const backdropPreview=useBackdropPreview(identity,mainMenuDesign,
    paintValue(mainBackdrop,fadeIncrement)??backdropMotionNumbers[fadeIncrement].original,
    paintValue(mainBackdrop,fadeThreshold)??backdropMotionNumbers[fadeThreshold].original)
  const {alpha:backdropAlpha,previous:previousScreen,seed:backdropSeed,tickAt:backdropTick}=backdropPreview.preview
  const authoredBackdropStyle=paintValue(mainBackdrop,motionStyle)
  const backdropSample=useDesignBackdrop(identity,mainMenuDesign,previousScreen,backdropSeed,
    paintValue(mainBackdrop,targetSpan)??backdropMotionNumbers[targetSpan].original,
    motionStyles.find(option=>option.value===authoredBackdropStyle)?.value??0,backdropAlpha,backdropTick)
  const previousCaptionScreen=backdropPreviousScreens.find(option=>option.value===backdropSample?.previous)?.screen
  const opacity=(id:string)=>paintValue(id,surfaceOpacity)??1
  const colourValue=(id:string,field:AppearanceField)=>
    designAppearance[id]?.[field]??authored?.appearanceOriginals[id]?.[field]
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
  const cursor:CursorAppearance|undefined=originals?.[mainCursor] && spriteTint && cursorShade?{
    pointer:mainMenuDesign?samplePointer:null,
    shown:mainMenuDesign && !!samplePointer && cursorSample!=="keyboard" && paintValue(mainCursor,cursorVisible)===1 &&
      (authored?.cursorCondition!==settledCursorCondition || backdropAlpha===255),
    size:{width:paintValue(mainCursor,cursorWidth)!,height:paintValue(mainCursor,cursorHeight)!},
    hotspot:{x:paintValue(mainCursor,cursorHotspotX)!,y:paintValue(mainCursor,cursorHotspotY)!},
    offset:{x:paintValue(mainCursorShadow,cursorShadowX)!,y:paintValue(mainCursorShadow,cursorShadowY)!},
    resource:resolveImage(mainCursorSprite,designImages[mainCursorSprite])!,
    sprite:{tint:spriteTint,opacity:opacity(mainCursorSprite)},
    shadow:{tint:cursorShade,opacity:opacity(mainCursorShadow)},
    filter:paintValue(mainCursorSprite,textureFilter)!,
  }:undefined
  const frameTint=colourValue(mainBackdrop,"sp.backdrop.frameTint")
  const moveIncrement="sp.highlight.step",moveThreshold="sp.highlight.interval"
  const highlightPreview=useHighlightPreview(identity,mainMenuDesign,
    paintValue(mainHighlight,moveIncrement)??highlightMotion[moveIncrement].original,
    paintValue(mainHighlight,moveThreshold)??highlightMotion[moveThreshold].original)
  const [highlightReadout,setHighlightReadout]=useState<{identity:string;value:HighlightReadout}>()
  const inspectHighlight=useCallback((value:HighlightReadout|undefined)=>{
    setHighlightReadout(previous=>{
      if(!value) return previous?.identity===identity?undefined:previous
      if(previous?.identity===identity && value.entry===previous.value.entry && value.phase===previous.value.phase &&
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
  const polygonStroke=(id:string)=>{
    const width=design[id]?.["surface.borderWidth"]??1
    if(paintValue(id,"surface.border")!==1 || width===0) return undefined
    return {width,style:paintValue(id,"surface.borderStyle")??0,position:paintValue(id,"surface.strokePosition")??0,
      colour:colourValue(id,"surface.borderColor")!}
  }
  const shadowColour=colourValue(mainHighlightShadow,highlightShadowColour)
  const shadow=paintValue(mainHighlightShadow,highlightEnabledShadow)===1 && shadowColour?{
    x:paintValue(mainHighlightShadow,highlightShadowOffset[0])!,
    y:paintValue(mainHighlightShadow,highlightShadowOffset[1])!,colour:shadowColour,
  }:undefined
  const selectionFill=colourValue(mainHighlight,highlightFill)
  const highlight=originals && selectionFill && {
    ...highlightPreview.preview,offsets:highlightOffsets({...originals[mainHighlight],...design[mainHighlight]}),
    fill:paintValue(mainHighlight,"surface.fill")===0?null:selectionFill,opacity:opacity(mainHighlight),
    followFade:paintValue(mainHighlight,highlightFade)===1,shadow,
    jitterX:paintValue(mainHighlight,"sp.highlight.jitterX")!,jitterY:paintValue(mainHighlight,"sp.highlight.jitterY")!,
    style:motionStyles.find(option=>option.value===paintValue(mainHighlight,motionStyle))?.value??0,
    texture:polygonTexture(mainHighlight),stroke:polygonStroke(mainHighlight),
  }
  const frames=originals && mainFrames.map(id=>{
    const origin=framePoints(originals[id])
    const offsets=framePoints({...originals[id],...design[id]}).map(([x,y],index):FramePoint=>
      [x-origin[index][0],y-origin[index][1]])
    const mode=paintValue(id,"surface.fill")
    const fill=mode===0?null:designAppearance[id]?.["surface.color"]??(mode===2?[255,255,255,255] as const:frameTint!)
    const corners=frameCorners.map(({id:corner})=>designAppearance[id]?.[`color.${corner}` as FrameColourField])
    const colours=fill && corners.some(Boolean)?corners.map(colour=>colour??fill):undefined
    return {offsets,fill,colours,stroke:polygonStroke(id),texture:polygonTexture(id)}
  })
  const selectedImage=(id:string,images:Record<string,ImageResourceValues>)=>resolveImage(id,images[id])
  const cropFor=(id:string,fields:FieldValues,images:Record<string,ImageResourceValues>)=>
    imageCrop(id,selectedImage(id,images)?.image,fields[id],originals?.[id])
  const imageLayout=(id:string):ImageLayout=>({
    fit:paintValue(id,imageFit)??stockImageLayout.fit,
    alignX:paintValue(id,imageAlignX)??stockImageLayout.alignX,
    alignY:paintValue(id,imageAlignY)??stockImageLayout.alignY,
    address:paintValue(id,textureAddress)??stockImageLayout.address,
    filter:paintValue(id,textureFilter)??stockImageLayout.filter,
    crop:cropFor(id,design,designImages),
    tint:colourValue(id,imageTint),
  })
  const content=useDesignContent(identity,docs.screen,preview)
  const fontStatus=(id?:FontFaceId)=>id && loadedFonts?.session===identity?loadedFonts.faces.get(id):undefined
  function fontHandle(id?:FontFaceId) {
    const face=fontStatus(id)
    return typeof face==="number"?face:id?null:undefined
  }
  const rowSelection=movable(docs.selected) && docs.selected!==mainLogo && docs.selected!==mainHeading ? docs.selected : undefined
  const buttonSelection=rowSelection &&
    (!authoredInstance(rowSelection) || isMenuTextButton(authored?.instances[rowSelection]))?rowSelection:undefined
  const activeSample=appearanceSample?.identity===identity && appearanceSample.element===buttonSelection?appearanceSample.sample:"normal"
  const sampleFor=(element:string)=>element===buttonSelection?activeSample:"normal"
  const resolvedFace=(element:string,sample=sampleFor(element))=>
    resolveSampleField(fontOverrides?.[element],textFace,stateFonts?.[element],sample,originalStateFonts?.[element])
  const resolvedSize=(element:string,fields:FieldValues,sample=sampleFor(element))=>
    resolveSampleField(defaultMenuFontSize,textSize,fields[element],sample,originals?.[element])
  const exactFont=(element:string)=>fontHandle(resolvedFace(element))
  function caption(element:string,values?:CaptionValues) {
    const effectiveValues={...authored?.captionOriginals[element],...values}
    const field=captionContent(effectiveValues["text.mode"])
    const translation=values && field && !Object.hasOwn(values,field)
      ? localizeCaption(authored?.captionOverrides[element]??{},authored?.localizedCaptions[element],captionLanguage).fallback()
      : undefined
    if(translation){
      effectiveValues["text.mode"]=translation.field==="text.literal"?"literal":"formatted"
      effectiveValues[translation.field]=translation.value
    }
    return {...resolveCaption(effectiveValues,dictionary,english),translationFallback:translation?.source}
  }
  const selectedFaceId=resolvedFace(docs.selected)
  const selectedFontStatus=fontStatus(selectedFaceId)
  const hudCaptions=hudActive?hudBankOwners.map(([id,sample])=>({
    id,...sample,...resolveCaption({"text.key":sample.key},dictionary,english),
    scale:hudBankScale(sample,captionLanguage),
    size:paintValue(id,textSize)??hudBankFontSize.original,face:exactFont(id),
  })):[]
  const hudSelection=hudCaptions.find(sample=>sample.id===docs.selected)
  const selectedCaption=hudSelection??(authored?.captionOriginals[docs.selected] && caption(docs.selected,designCaptions[docs.selected]))
  const coverageText=!playing && (!selectedFaceId || typeof selectedFontStatus==="number")
    ?selectedCaption?.lines.flat().map(run=>run.text).join(""):undefined
  const glyphCoverage=useDesignGlyphCoverage(identity,coverageText,
    hudSelection?"bank":docs.selected===mainHeading?"heading":authoredInstance(docs.selected)?"newCaption":"row",exactFont(docs.selected))
  const faceRecoveryMessage="The assigned face is unavailable. Choose a Studio font."
  const faceRecovery=typeof selectedFontStatus==="string"?faceRecoveryMessage:undefined
  function usesAuthoredTypography(element:string,captions:Record<string,CaptionValues>):element is CaptionTypographyOwner {
    const original=authored?.captionOriginals[element]
    return supportsCaptionTypography(element) && !!original &&
      usesAuthoredCaptionTypography(original,captions[element],authoredInstance(element))
  }
  function textLayout(element:MovableElement,fields:FieldValues,
                      captions:Record<string,CaptionValues>,anchorX:number):TextLayout|undefined {
    if(!usesAuthoredTypography(element,captions) || !originals?.[element])return
    const {left,right}=mainMenuPadding(element,fields,originals)
    const values=fields[element], source=originals[element]
    const fixed=(values?.["layout.sizing"]??source["layout.sizing"])===SizingMode.Fixed
    const menuCoordinates=element!==mainHeading
    return {...captionTypography(values,source),anchorX,paddingX:left+right,menuCoordinates,
      boxWidth:fixed && menuCoordinates?values?.["layout.width"]??source["layout.width"]:undefined}
  }
  function captionEffects(element:MovableElement):Pick<MenuTextPaint,"glyphShadow"|"outline"|"background"> {
    const effectValue=(field:TypographyField)=>typographyValue(field,design[element],originals?.[element])
    const shadowOffset=effectValue(textShadowOffset), outlineWidth=effectValue(textOutlineWidth)
    const glyphShadowColour=colourValue(element,textShadowColour)
    const outlineColour=colourValue(element,textOutlineColour)
    const backgroundColour=colourValue(element,textBackgroundColour)
    return {
      glyphShadow:shadowOffset>0 && glyphShadowColour?{x:shadowOffset,y:shadowOffset,colour:colourHex(glyphShadowColour)}:undefined,
      outline:outlineWidth>0 && outlineColour?{width:outlineWidth,colour:colourHex(outlineColour)}:undefined,
      background:effectValue(textBackground)===1 && backgroundColour?
        {colour:colourHex(backgroundColour),tight:effectValue(textBackgroundOnly)===1}:undefined,
    }
  }
  function measure(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>,sample:AppearanceSample="normal",
                   size=resolvedSize(element,fields,sample),font?:{id?:FontFaceId;handle:number|null|undefined}) {
    const source=originals?.[element]
    if(!source)return
    if(element===mainLogo && content?.logo){
      const raster=frontendImages[selectedImage(mainLogo,fields===design?designImages:committedImages)!.image]
      return {width:raster.width,height:raster.height,originalWidth:source["layout.width"],originalHeight:source["layout.height"]}
    }
    if(!content?.measure)return
    const heading=element===mainHeading
    const role=heading?"heading":authoredInstance(element)?"newCaption":"row"
    const originalSize=source[textSize]??defaultMenuFontSize
    const face=font?font.id:resolvedFace(element,sample)
    const originalScale=source["text.scaleX"]
    const scale=fields[element]?.["text.scaleX"]??originalScale
    const verticalScale=fields[element]?.["text.scaleY"]??source["text.scaleY"]
    const typography=originals?textLayout(element,fields,captions,
      mainMenuGeometry(element,fields,originals).x):undefined
    const exactScale=heading || !!typography
    const intrinsic=content.measure(caption(element,captions[element]).lines,role,size,font?font.handle:fontHandle(face),
      exactScale?scale:undefined,typography || heading?verticalScale:undefined,typography)
    const stock=content.measure(caption(element).lines,role,originalSize,fontHandle(originalFonts?.[element]),
      heading?originalScale:undefined,source["text.scaleY"])
    // The presenter scales submitted glyph X about the row's centre. Height
    // is independent of horizontal font scale and of the layout rectangle.
    return {width:intrinsic.width*(exactScale?1:scale),height:intrinsic.height,top:intrinsic.top,scale,size,face,
      originalWidth:stock.width*(heading?1:originalScale),originalHeight:stock.height}
  }
  function extent(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>,sample:AppearanceSample="normal"){
    const measured=measure(element,fields,captions,sample)
    return originals && measured?mainMenuSize(element,fields,originals,measured):undefined
  }
  const selectedSize=movable(docs.selected)?extent(docs.selected,committed,committedCaptions,activeSample):undefined
  const selectedAppearance=authored?.appearanceOriginals[docs.selected]
  function paintColour(element:string, sample:AppearanceSample="normal"){
    const source=authored?.appearanceOriginals[element]?.[textColour]
    return source && colourHex(sampleTextColour(source,designAppearance[element],sample))
  }
  const headingColour=paintColour(mainHeading)
  const headingShadow=colourValue(mainHeading,headingShadowColour)
  const heading=mainMenuDesign && headingColour && headingShadow && originals?(()=>{
    const value=(field:typeof textSize|typeof headingShadowX|typeof headingShadowY|"text.scaleX"|"text.scaleY")=>
      paintValue(mainHeading,field)??headingNumberFields[field].original
    const lines=caption(mainHeading,designCaptions[mainHeading]).lines
    const size=value(textSize),scale=value("text.scaleX"),verticalScale=value("text.scaleY"),face=exactFont(mainHeading)
    const position=mainMenuGeometry(mainHeading,design,originals)
    const typography=textLayout(mainHeading,design,designCaptions,position.x)
    const effects=typography && captionEffects(mainHeading)
    function measureAt(anchorX:number) {
      const options=typography && {...typography,anchorX}
      const measured=content?.measure?.(lines,"heading",size,face,scale,verticalScale,options)
      const box=measured && originals?mainMenuSize(mainHeading,design,originals,measured):undefined
      return {extent:measured,box}
    }
    return {caption:lines,colour:headingColour,size,scale,face,
      paint:{verticalScale,typography,...effects,shadow:{x:value(headingShadowX),y:value(headingShadowY),colour:colourHex(headingShadow)}},
      measureAt,position,
      padding:mainMenuPadding(mainHeading,design,originals)}
  })():undefined
  const paddedSelection=docs.selected===mainHeading?mainHeading:rowSelection
  const hit=buttonSelection && originals?mainMenuHitSettings(buttonSelection,committed,originals):undefined
  const hitPreview=rowSelection && originals?mainMenuHitSettings(rowSelection,design,originals):undefined
  const sourceFields=originals?.[docs.selected]
  const headingPreviewSize=docs.selected===mainHeading?heading?.measureAt(heading.position.x):undefined
  const rowPreviewSize=rowSelection && usesAuthoredTypography(rowSelection,designCaptions)?
    extent(rowSelection,design,designCaptions,activeSample):undefined
  const inspectorSize=selectedSize?.sizing===SizingMode.Content?headingPreviewSize?.box??rowPreviewSize??selectedSize:selectedSize
  const sizing=sourceFields && movable(docs.selected)?{
    mode:committed[docs.selected]?.["layout.sizing"]??sourceFields["layout.sizing"],originalMode:sourceFields["layout.sizing"],
    width:inspectorSize?.width??null,height:inspectorSize?.height??null,
    measurement:content?"unavailable" as const:"pending" as const,
  }:undefined
  function validateCaption(field:CaptionField,value:string){
    if(field==="text.literal" || field==="text.formatted" || field==="text.fallback"){
      const error=captionError(value,field==="text.formatted")
      if(error)return error
    }
    if(!rowSelection || !hit)return null
    const candidate={...committedCaptions,[rowSelection]:{...committedCaptions[rowSelection],[field]:value}}
    // An authored button can enter resource mode before its first key is assigned.
    const next={...authored?.captionOriginals[rowSelection],...candidate[rowSelection]}
    if(authoredInstance(rowSelection) && next["text.mode"]==="gxt" && !next["text.key"] && !next["text.fallback"])
      return null
    return hitAreaError(hit.mode,extent(rowSelection,committed,candidate),hit.insets)
  }
  function resolveRows(positions?:ReadonlyMap<MovableElement,Point>):DesignTextRow[]{
    if(!originals) return []
    const fields={...design}
    for(const [id,point] of positions??[]){
      fields[id]={...fields[id],"layout.placement":PlacementMode.Explicit,"layout.x":point.x,"layout.y":point.y}
    }
    const rows:DesignTextRow[]=[]
    const ids=[...docs.screen?.entries.map(entry=>entry.id)??[],
      ...Object.entries(authored?.instances??{}).filter(([,item])=>item.parent===docs.active).map(([id])=>id)]
    for(const id of ids){
      if(!movable(id) || id===mainLogo || id===mainHeading) continue
      const {x,y}=mainMenuGeometry(id,fields,originals)
      const colour=paintColour(id,sampleFor(id))
      if(!colour)continue
      const typography=textLayout(id,fields,designCaptions,x)
      const measured=typography && measure(id,fields,designCaptions,sampleFor(id))
      const presentation=typography && measured?{
        box:mainMenuSize(id,fields,originals,measured),top:measured.top??0,
        paint:{typography,shadow:null,verticalScale:fields[id]?.["text.scaleY"]??originals[id]["text.scaleY"],
          ...captionEffects(id)},
      }:undefined
      rows.push({id,caption:caption(id,designCaptions[id]).lines,x,y,colour,presentation,
        scale:fields[id]?.["text.scaleX"]??originals[id]["text.scaleX"],
        size:resolvedSize(id,fields),face:exactFont(id)})
    }
    return rows
  }
  function edit(request:EditCommand|((saved:AuthoredRevision)=>EditCommand)) {
    const current=owner.current
    if(!current || current.identity!==identity || playing || busy) return Promise.resolve(false)
    const translation=typeof request!=="function" && (request.command==="set" || request.command==="reset") && isTranslationField(request.field)
    const saving=typeof request!=="function" && request.command==="set" && request.element && request.field &&
      request.field!=="layout.placement" && request.field!=="layout.sizing" && request.field!=="input.hitBounds" &&
      request.field!==textFace && request.field!==cursorCondition && !fieldState(request.field,textFace) && request.value!==undefined
      ? {identity,element:request.element,field:request.field,value:request.value,language:translation?captionLanguage:undefined} : null
    if(saving) setSavingFields(fields=>[...fields,saving])
    const result=edits.current.then(async()=>{
      if(owner.current!==current) return false
      let command=typeof request==="function"?request(current.state):request
      if(translation) command={...command,language:game.saved} as EditCommand
      const scopeField="field" in command?command.field:undefined
      const faceState=fieldState(scopeField,textFace)
      const sizeState=fieldState(scopeField,textSize)
      const selectedFont=command.command==="set" && (command.field===textFace || faceState) && typeof command.value==="string"
        ?command.value as FontFaceId:undefined
      const selectedHandle=selectedFont?await loadDesignFace(identity,selectedFont):undefined
      if(owner.current!==current) return false
      if("element" in command && command.element && movable(command.element) &&
        (command.command==="set" || command.command==="reset" || command.command==="move" && usesAuthoredTypography(command.element,captionsFor(current.state)))){
        const element=command.element
        const fields={...current.state.overrides}
        const captions=captionsFor(current.state)
        const field=command.field
        const rowLayout=element!==mainHeading && usesAuthoredTypography(element,captions)
        const layoutField=field && rowLayout && (field==="layout.placement" || field==="layout.x" || field==="layout.sizing" ||
          field==="layout.width" || field.startsWith("layout.padding") || captionTypographyFields.some(key=>key===field))
        if(field && (field==="text.scaleX" || field==="text.scaleY" || field===textSize || sizeState || layoutField)){
          fields[element]={...fields[element]}
          if(command.command==="reset")delete fields[element][field]
          else if(typeof command.value==="number")fields[element][field]=command.value
        }
        if(rowLayout && field==="layout.placement" && command.command==="set" && originals && typeof command.value==="number"){
          const position=mainMenuGeometry(element,current.state.overrides,originals)
          const next=fields[element]
          // Match the journal's capture of calculated axes as they become writable.
          if(position.placement===PlacementMode.Automatic && command.value!==PlacementMode.Automatic)
            next["layout.x"]??=normalizeAuthoredNumber(position.x)
          if(position.placement!==PlacementMode.Explicit && command.value===PlacementMode.Explicit)
            next["layout.y"]??=normalizeAuthoredNumber(position.y)
        }
        if(command.command==="move" && rowLayout && command.position){
          fields[element]={...fields[element],"layout.placement":PlacementMode.Explicit,
            "layout.x":command.position.x,"layout.y":command.position.y}
        }
        if(isCaptionField(command.field)){
          const values={...captions[command.element]}
          if(command.command==="reset")delete values[command.field]
          else if(typeof command.value==="string")Object.assign(values,{[command.field]:command.value})
          captions[command.element]=values
        }
        const faces={...current.state.stateFontOverrides[element]}
        if(faceState && field){
          if(selectedFont)faces[field]=selectedFont
          else delete faces[field]
        }
        const sample=faceState??sizeState??"normal"
        const baseFace=(field===textFace?selectedFont:current.state.fontOverrides[element])??current.state.fontOriginals[element]
        const id=resolveSampleField(baseFace,textFace,faces,sample,current.state.stateFontOriginals[element])
        const handle=id===selectedFont?selectedHandle:id?await loadDesignFace(identity,id).catch(()=>undefined):undefined
        if(owner.current!==current) return false
        command={...command,measurement:id && handle===undefined?undefined:
          measure(element,fields,captions,sample,undefined,{id,handle})}
      }
      const next=await window.studio.edit({...command,identity,revision:current.state.revision})
      if(owner.current===current){
        // Publish the native handle with the saved reference so the first frame can use the exact face.
        if(selectedFont && selectedHandle!==undefined)rememberDesignFace(identity,selectedFont,selectedHandle)
        current.state=next;setAuthored(next);setMessage("")
        if(command.command==="insert" || command.command==="duplicate"){
          const id=next.history.at(-1)?.element
          if(id && Object.hasOwn(next.instances,id))docs.revealInstance(id,next.instances[id].parent)
        }
      }
      return owner.current===current
    }).catch(error=>{if(owner.current===current)setMessage(String(error));return false})
    pendingEdit.current=result
    edits.current=result.then(()=>{
      if(saving) setSavingFields(fields=>fields.filter(field=>field!==saving))
      if(pendingEdit.current===result) pendingEdit.current=null
    })
    return result
  }
  const canDuplicate=(element:string)=>!playing && !busy && !!authored?.instances[element] && !locked(element)
  function duplicate(element:string){
    if(canDuplicate(element))void edit({command:"duplicate",element})
  }
  async function nudge(element:MovableElement,delta:Point) {
    await edit(saved=>{
      const start=mainMenuGeometry(element,saved.overrides,saved.originals)
      return {command:"move",element,position:offsetPosition(element,start,delta)}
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
    return () => { off(); failed(); stopGameText() }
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
    const update=()=>setFitZoom(Math.min(area.clientWidth/preview.width,area.clientHeight/preview.height))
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
      pending={zoom:next,panX:limitPan(x-(x-previous.panX)*ratio),panY:limitPan(y-(y-previous.panY)*ratio)}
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
      if(e.defaultPrevented || e.isComposing || open || playing || busy || map || !name || !e.ctrlKey || e.metaKey || e.altKey) return
      const target=e.target instanceof HTMLElement?e.target:null
      if(!target || target.closest('input,textarea,select,[contenteditable=true],[role=menu],[role=dialog],[role=combobox]')) return
      const key=e.key.toLowerCase()
      if(!e.shiftKey && (key==="z"||key==="y")){
        if(key==="z"?authored?.canUndo:authored?.canRedo){
          e.preventDefault();if(!e.repeat)edit({command:key==="z"?"undo":"redo"})
        }
        return
      }
      const canvas=target.matches("canvas.design-surface")
      if(key==="d" && !e.shiftKey && (canvas || target.closest('[role="tree"]')) && canDuplicate(docs.selected)){
        e.preventDefault();if(!e.repeat)duplicate(docs.selected)
        return
      }
      if(canvas && (key==="+" || key==="=" || key==="-")){
        e.preventDefault()
        const next=key==="-"?[...zoomPresets].reverse().find(n=>n<zoom-0.001):zoomPresets.find(n=>n>zoom+0.001)
        if(next) changeView({...camera,zoom:next})
        return
      }
      if(!canvas && !target.closest(".documents")) return
      if(key==="tab" && docs.tabs.length>1){
        e.preventDefault()
        if(!e.repeat){
          const at=docs.tabs.indexOf(docs.active)
          docs.open(docs.tabs[(at+(e.shiftKey?-1:1)+docs.tabs.length)%docs.tabs.length])
          requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.document-tab[data-active=true] button')?.focus())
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
    try { await edits.current; await window.studio.play(rect()); setPlaying(true) }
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
  const connectionLabel = name ? "Change Game" : "Connect Game"
  async function disconnect(){
    if(!name||open||busy) return
    try {
      await edits.current
      await window.studio.disconnect(identity)
      owner.current=null
      releaseDesignResources()
      docs.disconnect()
      pendingGameText.current=null
      setIdentity("");setName("");setAuthored(null);setEnglish({});setInventory(emptyGameText);setViews({});setPlaying(false);setMap(false);setMessage("")
      requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".global-toolbar button")?.focus())
    }catch(e){setMessage(String(e))}
  }
  const disconnectItem=name && <DropdownMenuItem onClick={disconnect} disabled={busy}><Unplug/>Disconnect Game</DropdownMenuItem>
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
  return <>
    <header className="caption"><strong>Vice City Studio</strong>
      <Menu label="File"><DropdownMenuItem onClick={connectDialog}><FolderOpen/>{connectionLabel}</DropdownMenuItem>
        {disconnectItem}
        <DropdownMenuItem onClick={() => window.studio.exit()}><X/>Exit</DropdownMenuItem></Menu>
      <Menu label="Edit"><DropdownMenuItem disabled={!authored?.canUndo||playing} onClick={()=>edit({command:"undo"})}><Undo2/>Undo</DropdownMenuItem>
        <DropdownMenuItem disabled={!authored?.canRedo||playing} onClick={()=>edit({command:"redo"})}><Redo2/>Redo</DropdownMenuItem>
        <DropdownMenuItem disabled={!canDuplicate(docs.selected)} onClick={()=>duplicate(docs.selected)}><CopyPlus/>Duplicate</DropdownMenuItem></Menu>
      <Menu label="View" overlay={themeOverlay}><DropdownMenuSub><DropdownMenuSubTrigger><Monitor/>Theme</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>{themeItems}</DropdownMenuSubContent></DropdownMenuSub>
        <DropdownMenuItem disabled={!hasCanvas} onClick={()=>changeView(fitView)}><Scan/>Fit</DropdownMenuItem></Menu>
      <Menu label="Help"><DropdownMenuItem onClick={() => setInfo("Vice City Studio 0.1.0")}><AppWindow/>About</DropdownMenuItem></Menu>
      <div className="grow"/><Menu name="Theme" tooltip="Theme" overlay={themeOverlay} label={<ThemeIcon/>}>{themeItems}</Menu>
    </header>
    <div className="global-toolbar"><Menu label={<><Plug/>{name || "Not Connected"}<ChevronDown/></>}>
      <DropdownMenuItem onClick={connectDialog}><FolderOpen/>{connectionLabel}</DropdownMenuItem>{disconnectItem}</Menu>
      <div className="grow"/>
      {!playing && <><Button variant="ghost" size="icon-sm" disabled={!authored?.canUndo} aria-label="Undo" onClick={()=>edit({command:"undo"})}><Undo2/></Button>
        <Button variant="ghost" size="icon-sm" disabled={!authored?.canRedo} aria-label="Redo" onClick={()=>edit({command:"redo"})}><Redo2/></Button></>}
      <Button size="sm" onClick={play} disabled={!name || busy || map}>{busy ? <Spinner/> : playing ? <Pencil/> : <Play/>}
        {playing ? "Return to Design" : "Play Game"}</Button>
    </div>
    <main><nav aria-label="Tools"><Button size="icon" variant={map ? "ghost" : "secondary"} aria-label="Interface Tool"
      onClick={() => setMap(false)}><LayoutPanelLeft/></Button><Button size="icon" variant={map ? "secondary" : "ghost"}
        aria-label="Map Tool" disabled={playing} onClick={() => setMap(true)}><MapIcon/></Button></nav>
    {map ? <h1 className="p-4">Map Tool</h1> : <ResizablePanelGroup id="interface-dock" orientation="vertical"
      defaultLayout={layouts.current.down} onLayoutChanged={saveLayout("down")}>
      <ResizablePanel id="work" defaultSize="78%" minSize="45%"><ResizablePanelGroup id="interface-columns" orientation="horizontal"
        defaultLayout={layouts.current.across} onLayoutChanged={saveLayout("across")}>
        <ResizablePanel id="browser" defaultSize="21%" minSize="13%"><Pane label="Interface Browser" names={["Elements","Assets"]} content={{
          Elements: name && <Elements key={identity} screens={docs.screens} editor={authored?.editor} instances={authored?.instances}
            bindings={authored?.bindings}
            active={docs.active} selected={docs.selected} select={docs.select}
            insert={playing||busy||!availableLanguage?undefined:preset=>edit({command:"insert",parent:docs.active,preset,language:game.saved})}
            duplicate={playing||busy?undefined:duplicate}
            rename={playing||busy?undefined:(element,value)=>void edit({command:"rename",element,value})}
            setLock={playing||busy?undefined:(element,value)=>void edit({command:"lock",element,value})}
            navigate={playing||busy?undefined:item=>{if(item.screen) void docs.navigate(item.screen.id,item.id)}}
            expanded={docs.elementsExpanded} setExpanded={docs.setElementsExpanded}/>,
          Assets: name && <FontAssets key={identity} identity={identity}
            faces={fontCatalogue?.session===identity?fontCatalogue.faces:undefined}
            error={fontCatalogue?.session===identity?fontCatalogue.error:undefined}/>
        }}/></ResizablePanel>
        <ResizableHandle aria-label="Resize Elements pane"/><ResizablePanel id="documents" minSize="30%" style={{overflow:"clip"}}>
          <ScrollArea className="design-workspace size-full" scrollbarOrientation="horizontal">
            <Tabs value={docs.active} onValueChange={value=>{if(typeof value==="string") docs.open(value)}} className="work-area gap-0">
              {!playing && (name ? <DocumentsBar docs={docs}/> : <div className="studio-tab-strip" aria-hidden="true"/>)}
              <ScrollAreaContent className="design-toolbar-content" style={{minWidth:"max-content"}}>
                {hasCanvas && <div className="pane-tabs design-toolbar"><Menu name="View Options" label={<><SlidersHorizontal/>View Options<ChevronDown/></>}>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger disabled={!buttonSelection && !optionsAudioSelected}>Preview State</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent><DropdownMenuRadioGroup
                      value={optionsActive?(optionsAudioUnavailable?"disabled":"normal"):activeSample} onValueChange={value=>{
                        if(optionsAudioSelected){setOptionsAudioUnavailableFor(value==="disabled"?identity:null);return}
                        const sample=appearanceSamples.find(sample=>sample.id===value)
                        if(rowSelection && sample) setAppearanceSample({identity,element:rowSelection,sample:sample.id})
                      }}>{(optionsActive?optionsAudioSamples:appearanceSamples).map(sample=><DropdownMenuRadioItem key={sample.id} value={sample.id} closeOnClick>
                      {sample.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></DropdownMenuSubContent>
                  </DropdownMenuSub>
                  {mainMenuDesign && <BackdropPreviewMenu {...backdropPreview}/>}
                  {mainMenuDesign && <HighlightPreviewMenu {...highlightPreview}/>}
                  {mainMenuDesign && <CursorPreviewMenu sample={cursorSample} select={selectCursorSample}/>}
                </Menu><Menu name="Zoom" label={<><ZoomIn/>{formatStudioNumber(zoom*100)}%<ChevronDown/></>}>
                  {zoomPresets.map(value=><DropdownMenuItem key={value} onClick={()=>changeView({...camera,zoom:value})}>
                    {formatStudioNumber(value*100)}%</DropdownMenuItem>)}</Menu>
                  <Button variant="ghost" size="sm" onClick={()=>changeView(fitView)}><Scan/>Fit</Button>
                  <Menu name="Preview Size" label={<><Monitor/>{formatStudioNumber(preview.width)} × {formatStudioNumber(preview.height)}<ChevronDown/></>}>
                    <DropdownMenuRadioGroup value={docs.previewSize} onValueChange={value=>{
                      if(value==="standard"||value==="wide") docs.setPreviewSize(value)
                    }}>{Object.entries(previewSizes).map(([id,size])=><DropdownMenuRadioItem key={id} value={id} closeOnClick>
                      {formatStudioNumber(size.width)} × {formatStudioNumber(size.height)}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
                  </Menu></div>}
              </ScrollAreaContent>
              {playing && <div className="pane-tabs">
              <Button size="icon-sm" variant="ghost" aria-label="Stop" onClick={async () => {
                await window.studio.stop(); setPlaying(false)
              }}><Square/></Button></div>}
              <div className="viewport" ref={viewport}>{!name && <Empty><EmptyHeader>
                <EmptyMedia variant="icon"><FolderOpen/></EmptyMedia><EmptyTitle>No Game Connected</EmptyTitle>
                <EmptyDescription>Connect an existing GTA Vice City installation to begin editing.</EmptyDescription>
              </EmptyHeader></Empty>}{busy && <p role="status"><Spinner/>Starting game…</p>}
              {!playing && !busy && docs.screen && <TabsContent value={docs.active} className="flex-none">
                {docs.active === "MENUPAGE_START_MENU" && logo ? <DesignCanvas identity={identity} x={logo.x} y={logo.y}
                logoOpacity={opacity(mainLogo)}
                images={{logo:selectedImage(mainLogo,designImages)!,background:selectedImage(mainBackground,designImages)!}}
                imageLayouts={{logo:imageLayout(mainLogo),background:imageLayout(mainBackground)}}
                backdrop={{groupOpacity:opacity(mainBackdrop),imageOpacity:opacity(mainBackground),frameOpacities:mainFrames.map(opacity),
                  frameTint,frames,backgroundTint:colourValue(mainBackdrop,"sp.backdrop.textureTint"),sample:backdropSample}}
                highlight={highlight}
                cursor={cursor}
                samplePointer={cursorSample==="pointer"?sampleCanvasPointer:undefined}
                measureHighlight={row=>{
                  const width=content?.measure?.(row.caption,"row",row.size,row.face).width
                  return width===undefined?undefined:width*row.scale
                }}
                inspectHighlight={inspectHighlight}
                heading={heading} dictionary={dictionary} english={english}
                previousScreen={docs.screens.find(screen=>screen.id===previousCaptionScreen)}
                resolveRows={resolveRows} extent={element=>extent(element,design,designCaptions,sampleFor(element))} locked={locked}
                paddingFor={element=>mainMenuPadding(element,design,originals!)}
                hitSettings={element=>mainMenuHitSettings(element,design,originals!)}
                lineHeight={originals!.MENUPAGE_START_MENU["menu.lineHeight"]}
                view={camera} zoom={zoom} preview={preview} changeView={changeView} selected={docs.selected} nudge={nudge}
                move={async(element,position)=>{await edit({command:"move",element,position})}}
                navigate={id=>void docs.navigate(docs.active,id)}
                select={docs.selectInstance}/> : hudActive ?
                <HudBankDesignCanvas identity={identity} captions={hudCaptions} selected={docs.selected}
                  preview={preview} view={camera} zoom={zoom} select={docs.selectInstance} changeView={changeView}/> : standardMenuActive ?
                <StandardMenuDesignCanvas key={docs.screen.id} identity={identity} screen={docs.screen} dictionary={dictionary} english={english}
                  preview={preview} view={camera} zoom={zoom} selected={docs.selected} measure={content?.measure}
                  changeView={changeView}
                  audioUnavailable={optionsActive && optionsAudioUnavailable} select={docs.selectInstance}
                  navigate={id=>void docs.navigate(docs.active,id)}/> :
                <p className="p-4 text-muted-foreground">Design preview is unavailable for {docs.screen.name}. Select an entry in Elements to inspect its source properties.</p>}
              </TabsContent>}
              {(docs.blocked||message) && <Alert variant="destructive" className="absolute inset-x-0 top-0 z-10 wrap-anywhere">
                <CircleAlert aria-hidden="true" />
                <AlertDescription className="text-xs">{docs.blocked||message}</AlertDescription>
              </Alert>}</div>
            </Tabs>
          </ScrollArea>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize Properties pane"/><ResizablePanel id="inspector" defaultSize="24%" minSize="16%"><Pane label="Inspector" names={["Properties","Actions"]} content={{
          Properties: docs.selectedOwner && <ElementProperties key={identity+"/"+docs.selected} installation={identity} owner={docs.selectedOwner}
            game={game}
            hudSample={hudSelection}
            fonts={fontCatalogue?.session===identity?fontCatalogue:undefined}
            fontFace={authored?.fontOverrides[docs.selected]}
            originalFace={authored?.fontOriginals[docs.selected]}
            fontAvailability={id=>typeof fontStatus(id)==="string"?faceRecoveryMessage:undefined}
            stateFaces={stateFonts?.[docs.selected]} stateFaceOriginals={originalStateFonts?.[docs.selected]}
            previewState={activeSample} glyphCoverage={glyphCoverage}
            values={committed[docs.selected]??{}} geometry={selectedGeometry} originalGeometry={originalGeometry}
            sizing={sizing} originalFields={sourceFields} hit={hit} hitPreview={hitPreview}
            cropPreview={cropFor(docs.selected,design,designImages)}
            imageValues={committedImages[docs.selected===mainCursorShadow?mainCursorSprite:docs.selected]}
            imagePreview={selectedImage(docs.selected===mainCursorShadow?mainCursorSprite:docs.selected,designImages)}
            previewImage={(field,value)=>setImageDraft(previous=>value===undefined?
              previous?.field===field && previous.element===docs.selected && previous.identity===identity?undefined:previous:
              {identity,element:docs.selected,field,value})}
            padding={paddedSelection && originals?mainMenuPadding(paddedSelection,committed,originals):undefined}
            paddingPreview={paddedSelection && originals?mainMenuPadding(paddedSelection,design,originals):undefined}
            paddingSize={paddedSelection?extent(paddedSelection,design,designCaptions,activeSample):undefined}
            contentSize={rowSelection?measure(rowSelection,committed,committedCaptions):undefined}
            contentAtFontSize={rowSelection?(size,sample)=>measure(rowSelection,committed,committedCaptions,sample,size):undefined}
            contentAtFields={rowSelection && usesAuthoredTypography(rowSelection,committedCaptions)?changes=>
              extent(rowSelection,{...committed,[rowSelection]:{...committed[rowSelection],...changes}},committedCaptions,activeSample):undefined}
            hitSize={rowSelection?extent(rowSelection,design,designCaptions,activeSample):undefined}
            captionFields={authored?.captionOriginals[docs.selected] && {
              original:authored.captionOriginals[docs.selected],values:committedCaptions[docs.selected]??{},
              resolved:caption(docs.selected,designCaptions[docs.selected]),resources,validate:validateCaption,
              generatedKey:authored.localizedCaptions[docs.selected]?.key, availableLanguage:!!availableLanguage,
            }}
            appearance={selectedAppearance && {originals:selectedAppearance,values:committedAppearance[docs.selected]??{},hasStates:!!buttonSelection}}
            backdropAlpha={backdropSample?.alpha??255}
            headingExtent={headingPreviewSize?.extent}
            highlightReadout={highlightReadout?.identity===identity?highlightReadout.value:undefined}
            cursorReadout={cursor}
            cursorConditionValue={authored?.cursorCondition}
            frame={mainFrames.includes(docs.selected)?{preview:design[docs.selected],tint:frameTint!,
              geometry:backdropSample?.quads.subarray(mainFrames.indexOf(docs.selected)*8,(mainFrames.indexOf(docs.selected)+1)*8)}:undefined}
            edit={edit} readOnly={playing||busy} alias={authored?.editor[docs.selected]?.["core.name"]}
            locked={locked(docs.selected)} inheritedLock={!!docs.selectedOwner.parent && locked(docs.selectedOwner.parent)}
            drafts={fieldDrafts} setDraft={setFieldDraft}
            previewField={(field,next)=>setTyped(previous=>next===null?
              previous?.field===field && previous.element===docs.selected && previous.identity===identity?null:previous:
              {identity,element:docs.selected,field,value:next,language:isTranslationField(field)?captionLanguage:undefined})}/> || (name && <div className="property-fields">
                <GameLanguageProperty game={game} readOnly={playing||busy} edit={edit}/></div>),
          Actions: docs.selectedOwner && <ElementActions key={identity+"/"+docs.selected}
            owner={docs.selectedOwner} screens={docs.screens} binding={authored?.bindings[docs.selected]}
            originalBinding={authored?.bindingOriginals[docs.selected]} disabled={playing||busy||locked(docs.selected)}
            edit={edit} navigate={playing||busy?undefined:()=>void docs.navigate(docs.active,docs.selected)}/>,
        }}/></ResizablePanel>
      </ResizablePanelGroup></ResizablePanel><ResizableHandle aria-label="Resize bottom dock"/>
      <ResizablePanel id="dock" panelRef={dock} defaultSize="40px" minSize="90px" collapsible collapsedSize="40px"
        onResize={size=>setDockClosed(size.inPixels<=41)}>
        <Tabs defaultValue="History" className="h-full min-h-0 gap-0">
          <div className="studio-tab-strip pane-tab-strip dock-tab-strip"><TabsList aria-label="Output Dock" variant="line" className="studio-tab-list">
            {["History","Build Output","Diagnostics"].map(s=><TabsTrigger key={s} value={s} className="studio-tab" onClick={()=>{if(dockClosed)toggleDock()}}>{s}</TabsTrigger>)}
          </TabsList><Button size="icon-xs" variant="ghost" onClick={toggleDock}
            aria-label={dockClosed?"Expand output dock":"Collapse output dock"} aria-expanded={!dockClosed}>
            {dockClosed?<ChevronUp/>:<ChevronDown/>}</Button></div>
          {!dockClosed && <><TabsContent value="History" className="min-h-0 overflow-hidden"><History key={identity} authored={authored}/></TabsContent>
            <TabsContent value="Build Output" className="studio-native-scroll min-h-0 overflow-auto"/>
            <TabsContent value="Diagnostics" className="studio-native-scroll min-h-0 overflow-auto p-3">
              {message||info}
              {[...(faceRecovery?[faceRecovery]:[]),...glyphCoverage??[]].map(diagnostic=><p key={diagnostic}>{diagnostic}</p>)}
            </TabsContent></>}
        </Tabs>
      </ResizablePanel>
    </ResizablePanelGroup>}</main>
    {info && <Alert role="status" className="about"><Info aria-hidden="true" />
      <AlertDescription className="text-xs">{info}</AlertDescription>
      <AlertAction><Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={() => setInfo("")}><X/></Button></AlertAction>
    </Alert>}
    <ConnectDialog open={open} setOpen={setOpen} folder={folder} setFolder={setFolder} closed={dialogClosed}
      finalFocus={()=>dialogLease.current?false:document.querySelector<HTMLButtonElement>(".global-toolbar button")}
      connected={value => {
        dialogLease.current=null
        owner.current={identity:value.identity,state:value.authored}
        activeFolder.current=folder
        releaseDesignResources()
        docs.connect(value.screens,value.documents)
        setInventory(pendingGameText.current?.identity===value.identity?pendingGameText.current.gameText:value.gameText)
        pendingGameText.current=null
        setIdentity(value.identity);setViews(value.views);setAuthored(value.authored);setEnglish(value.englishText)
        setName(value.name);setPlaying(false);setMap(false);setMessage("")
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
