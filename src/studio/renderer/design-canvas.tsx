import {AuthoredCanvas,SourceCanvas} from "./canvas-layers"
import {resizeCursor,rotationCursor,setActiveDesignCursor} from "./canvas-cursor"
import {ContextMenu,ContextMenuContent,ContextMenuGroup,ContextMenuTrigger} from "@/components/ui/context-menu"
import {placementViewport,presetDragFormat,type PresetGesture} from "./preset-insertion"
import {elementPresets,presetNumbers} from "../../core/menu-document"
import {neighboringGaps,snapPointer,type SnapScene} from "../../designer/canvas-snapping"
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react"
import {arrangeSelection,arrangementCommands,type Arrangement,type ArrangementControls,type ArrangementMember,type ArrangementPlan,type ArrangementRestrictions} from "../../designer/selection-arrangement"
import {elementNumbers,mainMenuGeometry,mainMenuInteractionOwner,type CanvasGeometryGesture} from "../../core/menu-document"
import { frontendTextures } from "../../designer/texture-dictionary"
import { stockImages, frontendImages, frontendMasks, imageMaskError, resolveImage, type ImageId, type ImageSelection } from "../../core/image-resources"
import {helperCaption,paintStandardMenuText,sourcePromptLayout,standardFocusTarget,type StandardTypography} from "../../designer/standard-menu-text"
import {paintStatistics} from "../../designer/statistics"
import {paintSkinMenu} from "../../designer/skin-menu"
import {MapTilePicking,paintGameMap,type GameMapPreview} from "../../designer/game-map"
import {acceptsMapPoint,moveMap,toggleWaypoint,zoomMap} from "../../core/game-map"
import {paintKeyboardMenu} from "../../designer/keyboard-menu"
import {keyboardFocus,keyboardMissingBinding,keyboardScreen,keyboardTable,keyboardWaiting,
  showKeyboardCapture,stepKeyboardFocus,type KeyboardSample} from "../../core/keyboard-controls"
import type {SkinPosePresenter} from "../../designer/player-preview"
import {audioFrame,skinFrame} from "../../core/menu-frame"
import {skinCameraValue,skinLayout,skinListValue,skinScreen} from "../../core/skin-setup"
import type {SkinPreview} from "./skin-preview"
import {slotLayout,slotPanel,slotPanelPoints,slotSample,slotScreen} from "../../core/file-slots"
import {defaultRole,headingPosition,inspectMenuGlyphs,measureMenuText,registerDesignFace,textSurface,type DesignFace,type MenuTextPaint,type MenuTextRole,type TextDetail,type TextLayout,type TextPresenter} from "../../designer/menu-text"
import {alphaBounds,detailInkBounds,drawInCaptionBox,type InkBounds} from "../../designer/ink-bounds"
import {displaySliderPixels} from "../../designer/display-slider"
import {DrawingGuideOverlay} from "./drawing-guides"
import {useSourcePanCursor} from "./pan-surface"
import {useStandardRowGesture,type RowPlacement} from "./standard-row-gesture"
import {type MouseSample} from "../../core/mouse-settings"
import {barDirection,barField,barLayout,isMeterImage,meterArtworkFrame,settingBarRects,type BarColour,type MeterImage} from "../../core/segmented-slider"
import {paintedMeter} from "../../designer/meter-artwork"
import {presentMeter,type MeterPresenter} from "../../designer/meter-presentation"
import {keyboardHit,type KeyboardPresenter} from "../../designer/keyboard-geometry"
import {stepDisplaySample,type DisplaySample} from "../../core/display-settings"
import {graphicsScreen,type GraphicsSample} from "../../core/graphics-settings"
import {audioHelperAlpha,audioScreen,defaultAudioSample,radioOwner,stepAudioSample,type AudioSample} from "../../core/audio-settings"
import {paintRadioSelector,radioArrowAt,type RadioArrows,type RadioPresenter} from "../../designer/radio-selector"
import type {AppearanceValues} from "../../core/menu-appearance"
import {TextAlign,TextWrap,alignmentFraction} from "../../core/caption-typography"
import {defaultFontLabels,matchesRoleFace,type FontFaceId,type FontRole} from "../../core/font-resources"
import {hudBankFit,hudBankSlant} from "../../core/hud-bank-captions"
import {rectangleOutline,drawMenuImage,imageRectMatrix,imageTransformMatrix,resizeImageBox,transformImageQuad,type PaintContext,type ResizeAxis} from "../../designer/menu-image"
import {fittedRadius,largestRadius} from "../../core/rectangle-radius"
import {aspectLock,imageSizeBounds,imageTransformFor,PlacementMode,rowContentBox,stockImageLayout,imageOverflow,ImageOverflow,type ImageSurface,type FieldValues,type TransformCommand,type SelectionTransform,type ImageLayout,type ImageTransform,type LayoutBox,type BoxEdges,type ImageSizeBounds} from "../../core/menu-document"
import {LayoutConstraint,calibrateStockConstraintBox,readConstraintBox,readConstraintReference,readLayoutConstraints,readStockConstraintBasis,
  resolveConstraintBox,stockConstraintFrame,stockLogoConstraintBox,stockLogoConstraintUnits,unresolveConstraintAxis,layoutConstraintX,layoutConstraintY,
  type ConstraintBasis,type StockConstraintUnits} from "../../core/layout-constraints"
import {arrangeButtonContent,buttonAppearance,buttonTransitionPhase,ButtonTransition,type ButtonArrangement,type ButtonEasing} from "../../core/menu-button"
import {briefMessageOwners,statisticsLayout,statsScreen,briefsLayout,briefsScreen,statusPanelColour,fileMessageKey,loadProgress,hasSourcePrompt,promptKey,standardHelperKey,helperOwner,standardMenuLayout,standardMenuRows,type PromptState} from "../../core/standard-menu-preview"
import {formatStudioNumber,normalizeAuthoredNumber} from "../../core/number-format"
import {observeDesignViewport,paintDesignForeground,prepareDesignDetail} from "./design-zoom"
import { defaultMenuFontSize, resolveCaption, type CaptionLines } from "../../core/menu-caption"
import { colourHex, type Rgba8 } from "../../core/menu-appearance"
import { statisticsFrame,briefsFrame, clearBorderFrame, frameCorners, frameOwners, framePerimeter, type FramePoint } from "../../core/menu-frame"
import {dragRectangle,marqueeOwners,projectSelectionBox,selectionGrip,type SelectionRegion} from "../../designer/canvas-selection"
import {beginRotation,moveRotation,rotationAngleForStorage,rotationCornerAt,setRotationModifiers,type RotationSession} from "../../designer/canvas-rotation"
import {mainHighlight,mainHighlightShadow,type HighlightReadout} from "../../core/menu-highlight"
import {startMenuClock,advanceMenuClock} from "./menu-preview-clock"
import {mainCursor,mainCursorShadow,mainCursorSprite,cursorRectangles,type CursorAppearance} from "../../core/menu-cursor"
import { paintFrameFill, type FrameTexture } from "../../designer/frame-fill"
import {hierarchyAncestors,hierarchyMoveRoots,authoredInstance,mainMenu,mainBackdrop,mainBackground,mainHeading,mainLogo,mainOptions,movable,offsetPosition,containsRowPoint,mainMenuHitRegion,HitArea,SizingMode,
  focusDirections,initialMenuFocus,nextMenuFocus,type FocusKey,type InteractionReferences,type mainMenuHitSettings,type CanvasView,type MenuDocument,type MenuTextRow,type MovableElement,type Point} from "../../core/menu-document"

import {arrangeContainer,type ContainerPresenter} from "../../designer/container-layout"
import {beginOpacityLayer,compositeOpacityLayer,paintContainerLayers,type ContainerBuffer} from "../../designer/container-composition"
import {axisPolicy,type ArrangeChildren,type ArrangedScene,type ConstrainedLayer} from "../../designer/container-scene"

interface FramePresenter extends TextPresenter,ContainerPresenter,SkinPosePresenter,MeterPresenter,RadioPresenter,KeyboardPresenter {
  _studioFrame(width:number,height:number):number
  _studioBackdrop(previous:number,seed:number,span:number,style:number,alpha:number):number
  _studioHighlight(x:number,y:number,width:number,oldX:number,oldY:number,oldWidth:number,
                   seed:number,horizontal:number,vertical:number,style:number,blend:number,height:number,from:number):number
  _studioLogo(width:number,height:number,x:number,y:number):number
  _studioLogoSubmissions():number
}

let resourceGeneration=0
let imageIssues:Record<string,string>={}
async function loadDesign(identity:string){
  const generation=++resourceGeneration
  const resources=await window.studio.design(identity)
  const url=new URL("presentation/studio-design.mjs",document.baseURI).href
  const {default:createPresenter}=await import(/* @vite-ignore */ url)
  const stock=Object.entries(stockImages)
  const textures=[...frontendTextures(resources.dictionary,Object.fromEntries(stock.filter(([id])=>id.startsWith("FRONTEN1/"))),frontendMasks),
    ...frontendTextures(resources.radioTextures,Object.fromEntries(stock.filter(([id])=>id.startsWith("FRONTEN2/"))),frontendMasks),
    ...frontendTextures(resources.hudTextures,Object.fromEntries(stock.filter(([id])=>id.startsWith("HUD/"))),frontendMasks)]
  const images=new Map<ImageId,ImageBitmap>()
  let presenter:FramePresenter
  try {
    presenter=await createPresenter({wasmBinary:resources.module})
    for (const [id,pixels] of textures) images.set(id as ImageId,await createImageBitmap(pixels))
  } catch(error) {
    for(const bitmap of images.values()) bitmap.close()
    throw error
  }
  const converted=new Map<ImageId,ImageBitmap>()
  const imported=new Map<ImageId,{hash:string;issue?:string;ready:Promise<void>}>()
  let closed=false
  async function prepare(image:ImageId) {
    const hash=frontendImages[image]?.raster
    if(!hash)return
    const previous=imported.get(image)
    if(previous?.hash===hash && previous.issue===imageIssues[image])return previous.ready
    const ready=(async()=>{
      const data=await window.studio.imagePixels(identity,image,hash)
      if(!data.bytes && converted.has(image))return
      const pixels=data.bytes?new ImageData(new Uint8ClampedArray(data.bytes),data.width,data.height):
        new ImageData(data.width,data.height)
      const bitmap=await createImageBitmap(pixels)
      if(closed || imported.get(image)?.hash!==hash){bitmap.close();return}
      converted.get(image)?.close()
      converted.set(image,bitmap)
      for(const [key,value] of composites)if(JSON.parse(key)[0]===image){value.close();composites.delete(key)}
    })()
    imported.set(image,{hash,ready,issue:imageIssues[image]})
    try {await ready} catch(error){if(imported.get(image)?.ready===ready)imported.delete(image);throw error}
  }
  const composites=new Map<string,ImageBitmap>()
  function raster({image,mask}:ImageSelection) {
    const bitmap=(frontendImages[image].raster?converted.get(image):images.get(image))!
    if (!mask || frontendImages[image].embeddedMask===mask) return bitmap
    const error=imageMaskError(image,mask)
    if(error) throw Error(error)
    const key=JSON.stringify([image,mask,frontendImages[image].raster])
    const cached=composites.get(key)
    if(cached) return cached
    const surface=new OffscreenCanvas(bitmap.width,bitmap.height)
    const context=surface.getContext("2d")!
    context.drawImage(bitmap,0,0)
    context.globalCompositeOperation="destination-in"
    context.drawImage(images.get(frontendMasks[mask].carrier as ImageId)!,0,0)
    const combined=surface.transferToImageBitmap()
    composites.set(key,combined)
    return combined
  }
  function close(){
    for(const bitmap of images.values()) bitmap.close()
    for(const bitmap of converted.values())bitmap.close()
    closed=true
    for(const bitmap of composites.values()) bitmap.close()
  }
  const handles=new Map<FontFaceId,number>()
  const defaults=new Map<FontRole,number>()
  for (const face of resources.fonts) {
    try {
      const handle=registerDesignFace(presenter,face.bytes,face.index)
      handles.set(face.id,handle)
      for(const role of Object.keys(defaultFontLabels) as FontRole[]){
        if(matchesRoleFace(role,face)) defaults.set(role,handle)
      }
    } catch {
      // An unreadable face leaves only that exact role or choice unavailable.
    }
  }
  const roleFace=(role:MenuTextRole)=>defaults.get(defaultRole(role))??null
  function loadFace(id:FontFaceId) {
    const handle=handles.get(id)
    if (handle===undefined) throw new Error("This font face is unavailable. Choose a Studio font.")
    return handle
  }
  function prune(){
    for(const [id,bitmap] of converted)if(!frontendImages[id]?.raster){
      bitmap.close()
      converted.delete(id)
      imported.delete(id)
      for(const [key,value] of composites)if(JSON.parse(key)[0]===id){value.close();composites.delete(key)}
    }
  }
  return {presenter,raster,prepare,prune,stock:(id:ImageId)=>images.get(id)!,close,roleFace,drawText:textSurface(presenter,roleFace),generation,loadFace}
}
let cached:{identity:string;resources:ReturnType<typeof loadDesign>}|undefined
export function releaseDesignResources(){
  const previous=cached
  cached=undefined
  previous?.resources.then(({close})=>close(),()=>{})
}
function baseResources(identity:string){
  if (cached?.identity===identity) return cached.resources
  releaseDesignResources()
  const resources=loadDesign(identity)
  cached={identity,resources}
  resources.catch(()=>{if(cached?.resources===resources) cached=undefined})
  return resources
}

let usedImages:ImageId[]=[]
export function setUsedImages(assets:Record<string,unknown>,uses:Record<string,unknown>,issues:Record<string,string>={}) {
  imageIssues=issues
  usedImages=Object.keys(assets).filter(id=>Object.hasOwn(uses,id) || Object.hasOwn(stockImages,id)) as ImageId[]
}
async function designResources(identity:string){
  const resources=await baseResources(identity)
  resources.prune()
  await Promise.all(usedImages.map(id=>resources.prepare(id)))
  return resources
}
export type BackdropSample={quads:Float32Array;alpha:number;previous:number;startup:boolean;tickAt:number|null}
export function useDesignBackdrop(identity:string,active:boolean,previous:number,seed:number,span:number,style:number,alpha:number,tickAt:number|null,clearBorders=false){
  const [sample,setSample]=useState<{identity:string;value:BackdropSample;clear:BackdropSample}>()
  useEffect(()=>{
    if(!active || !identity) return
    let current=true
    designResources(identity).then(({presenter})=>{
      if(!current) return
      const start=presenter._studioBackdrop(previous,seed,span,style,alpha)/4
      const value={quads:presenter.HEAPF32.slice(start,start+32),alpha,previous,tickAt,startup:previous===3 && alpha<255}
      const t=alpha/255
      const phase=style===1?t*t*(3-2*t):style===2 && alpha>0?1:t
      const from=phase===1?start:presenter._studioBackdrop(previous,seed,span,style,0)/4
      const clear={...value,quads:clearBorderFrame(presenter.HEAPF32.subarray(from,from+32),phase)}
      setSample({identity,value,clear})
    },()=>{})
    return ()=>{current=false}
  },[identity,active,previous,seed,span,style,alpha,tickAt])
  // Hold the last painted phase until the next isolated pose is available.
  return active && sample?.identity===identity?(clearBorders?sample.clear:sample.value):undefined
}

export async function designImageRaster(identity:string, selection:ImageSelection,stock=false) {
  const resources=await baseResources(identity)
  if(stock)return resources.stock(selection.image)
  await resources.prepare(selection.image)
  return resources.raster(selection)
}
export async function loadDesignFace(identity:string,id:FontFaceId) {
  return (await baseResources(identity)).loadFace(id)
}

export function useDesignGlyphCoverage(identity:string,text:string|undefined,role:MenuTextRole,face:DesignFace|undefined) {
  const [sample,setSample]=useState<{key:string;messages:string[]}>()
  const key=identity && text!==undefined ? JSON.stringify([identity,text,role,face]) : undefined
  useEffect(()=>{
    if (!key || text===undefined) return
    let active=true
    baseResources(identity).then(({presenter,roleFace})=>{
      if (!active) return
      const exact=face===undefined?roleFace(role):face
      if (exact===null) {
        const sourceRole=defaultRole(role)
        setSample({key,messages:[`${defaultFontLabels[sourceRole]} is unavailable. Restore the Studio font file and reconnect, or choose another face.`]})
        return
      }
      const missing=inspectMenuGlyphs(presenter,text,exact)
      const names=(characters:string[])=>characters.map(character=>
        `${character} (U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4,"0")})`).join(", ")
      const messages=missing.length?[`The selected face has no glyphs for ${names(missing)}.`]:[]
      setSample({key,messages})
    }).catch(()=>{if (active)setSample({key,messages:["Design couldn’t check glyph coverage."]})})
    return ()=>{active=false}
  },[key,identity,text,role,face])
  return sample?.key===key?sample?.messages:undefined
}

export async function paintFontSample(identity:string,id:FontFaceId,canvas:HTMLCanvasElement,colour:string,signal:AbortSignal) {
  const {loadFace,drawText}=await baseResources(identity)
  const face=loadFace(id)
  if(signal.aborted) return
  const ctx=canvas.getContext("2d")!
  ctx.clearRect(0,0,canvas.width,canvas.height)
  drawText(ctx,[[{text:"Options Aa 123"}]],canvas.width/2,4,0.8,colour,"sample",67,undefined,face)
}

export async function paintFontChoice(identity:string,id:FontFaceId,canvas:HTMLCanvasElement,name:string,compactSample:boolean,signal:AbortSignal){
  const {presenter,loadFace,drawText}=await baseResources(identity)
  if(signal.aborted)return
  const face=loadFace(id)
  const showName=!compactSample && !inspectMenuGlyphs(presenter,name,face).length
  const text=showName?name:Array.from("Aa123").filter(character=>!inspectMenuGlyphs(presenter,character,face).length).join("")
  if(!text)return
  const lines=[[{text}]]
  const surface=document.createElement("canvas")
  surface.width=640
  surface.height=480
  const size=32
  const ink=measureMenuText(presenter,surface,lines,1,"sample",size,face)
  if(!ink.width || !ink.height)return
  const width=Math.ceil(ink.width)+4,height=Math.ceil(ink.height*480/448)+4
  // Keep the presenter's layout viewport stable, then copy the ink at its measured aspect ratio.
  drawText(surface.getContext("2d")!,lines,320,2-ink.top*480/448,1,"#fff","sample",size,undefined,face)
  const scale=Math.min(1,28/height)
  canvas.width=Math.ceil(width*scale)
  canvas.height=Math.ceil(height*scale)
  canvas.getContext("2d")!.drawImage(surface,320-width/2,0,width,height,0,0,canvas.width,canvas.height)
  return showName?"name":"specimen"
}

type Extent={width:number;height:number}
export type HudCaptionSample={
  id:string;right:number;bottom:number;scale:Point;colour:string
  text:string;lines:CaptionLines;size:number;face?:DesignFace
}
type HudBounds={id:string;left:number;top:number;right:number;bottom:number}

export function HudBankDesignCanvas({identity,captions,preview,view,zoom,selected,select,changeView}:{
  identity:string;captions:readonly HudCaptionSample[];preview:Extent;view:CanvasView;zoom:number;selected:string
  select:(id:string)=>void;changeView:(view:CanvasView)=>void
}) {
  const surface=useRef<HTMLCanvasElement>(null)
  const detailSurface=useRef<HTMLCanvasElement>(null)
  const [bounds,setBounds]=useState<HudBounds[]>([])
  const [error,setError]=useState("")
  const [pan,setPan]=useState<{pointer:number;start:Point;delta:Point}|null>(null)
  function cancelPan(){
    const canvas=surface.current
    if(pan && canvas?.hasPointerCapture(pan.pointer))canvas.releasePointerCapture(pan.pointer)
    setPan(null)
  }
  useSourcePanCursor(surface,pan?.pointer,cancelPan)
  const panX=view.panX+(pan?.delta.x??0), panY=view.panY+(pan?.delta.y??0)

  useEffect(()=>{
    let active=true
    async function paint(){
      const {drawText,roleFace}=await designResources(identity)
      const canvas=surface.current
      if(!active || !canvas || !detailSurface.current) return
      const ctx=canvas.getContext("2d")
      if(!ctx) throw Error("The Design canvas could not initialize")
      ctx.clearRect(0,0,canvas.width,canvas.height)
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      const scale=canvas.height/480
      const nextBounds:HudBounds[]=[]
      const bank=roleFace("bank")
      for(const sample of captions){
        const face=sample.face===undefined?bank:sample.face
        const fit=face===bank?hudBankFit:{width:1,height:1}
        drawText(ctx,sample.lines,canvas.width-sample.right*scale,canvas.height-sample.bottom*scale,
          sample.scale.x*fit.width,sample.colour,"bank",sample.size,detail,face,{
            heightScale:sample.scale.y/1.8*fit.height,slant:hudBankSlant,
          },{observe:ink=>{const box=viewportInk(ink,canvas);if(box)nextBounds.push({id:sample.id,...box})}})
      }
      canvas.dataset.drawn="true"
      setBounds(nextBounds)
    }
    const repaint=()=>void paint().catch(reason=>{if(active)setError(String(reason))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    return ()=>{active=false;stop?.()}
  },[identity,captions,preview,zoom,panX,panY])
  const selection=bounds.find(item=>item.id===selected)

  return <>
    {error && <p role="alert">{error}</p>}
    <SourceCanvas ref={surface} width={preview.width} height={preview.height} tabIndex={0}
      aria-label="HUD Design canvas" aria-description={captions.map(sample=>sample.text).join(" · ")}
      className="design-surface" data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      data-source-cursor={pan?"grabbing":undefined}
      data-source-gesture={pan?"":undefined}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onPointerDown={event=>{
        if(!event.isPrimary || event.button!==1 || pan)return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        setPan({pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},delta:{x:0,y:0}})
      }}
      onPointerMove={event=>{if(pan?.pointer===event.pointerId)setPan({...pan,delta:{x:event.clientX-pan.start.x,y:event.clientY-pan.start.y}})}}
      onPointerUp={event=>{
        if(pan?.pointer!==event.pointerId || event.button!==1)return
        const clamp=(n:number)=>Math.max(-100000,Math.min(100000,n))
        changeView({...view,panX:clamp(view.panX+event.clientX-pan.start.x),panY:clamp(view.panY+event.clientY-pan.start.y)})
        cancelPan()
      }}
      onLostPointerCapture={event=>{if(pan?.pointer===event.pointerId)cancelPan()}}
      onPointerCancel={event=>{if(pan?.pointer===event.pointerId)cancelPan()}} onBlur={cancelPan}
      onAuxClick={event=>{if(event.button===1)event.preventDefault()}}
      onClick={event=>{
        const rect=event.currentTarget.getBoundingClientRect()
        const x=(event.clientX-rect.left)*preview.width/rect.width
        const y=(event.clientY-rect.top)*preview.height/rect.height
        // Inspect the frontmost painted caption first when slanted bounds overlap.
        const sample=[...bounds].reverse().find(item=>containsInk(item,x,y))
        if(sample)select(sample.id)
      }}/>
    <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
    {selection && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
      left:`calc(50% + ${panX+(selection.left-preview.width/2)*zoom}px)`,
      top:`calc(50% + ${panY+(selection.top-preview.height/2)*zoom}px)`,
      width:(selection.right-selection.left)*zoom,height:(selection.bottom-selection.top)*zoom,
    }}/>}
  </>
}
const stockBackground=resolveImage(mainBackground)!
const stockLogo=resolveImage(mainLogo)!
export type CaptionExtent=Extent & {top:number;lines?:number}
type MeasureCaption=(caption:CaptionLines,role?:MenuTextRole,size?:number,face?:DesignFace,scale?:number,verticalScale?:number,
  typography?:TextLayout,referenceRaster?:Extent)=>CaptionExtent
export function useDesignContent(identity:string,screen:MenuDocument|undefined,raster:Extent){
  const screenId=screen?.id
  type Sample={identity:string;screenId:string;raster:Extent;measure?:MeasureCaption;meter?:typeof settingBarRects;arrange?:ArrangeChildren}
  const [sample,setSample]=useState<Sample>()
  useEffect(()=>{
    if(!identity || !screenId)return
    let active=true
    baseResources(identity).then(({presenter,roleFace})=>{
      if(!active)return
      const cache=new Map<string,CaptionExtent>()
      function measure(caption:CaptionLines,role:MenuTextRole="row",size=defaultMenuFontSize,face=roleFace(role),scale=1,
                       verticalScale?:number,typography?:TextLayout,referenceRaster=raster) {
        const key=JSON.stringify([referenceRaster,role,size,face,scale,verticalScale,typography,...caption.map(line=>line.map(run=>run.text).join(""))])
        const known=cache.get(key)
        if (known) return known
        const extent=measureMenuText(presenter,referenceRaster,caption,scale,role,size,face,verticalScale,typography)
        if(cache.size>=64) cache.clear()
        cache.set(key,extent)
        return extent
      }
      setSample({identity,screenId,raster,measure,
        meter:(width,height,y,progress,fields)=>presentMeter(presenter,width,height,y,progress,fields),
        arrange:(settings,children)=>arrangeContainer(presenter,settings,children)})
    }).catch(()=>{if(active)setSample({identity,screenId,raster})})
    return ()=>{active=false}
  },[identity,screenId,raster])
  return sample?.identity===identity && sample.screenId===screenId && sample.raster===raster?sample:undefined
}

interface FrameAppearance {
  offsets:FramePoint[]
  fill:Rgba8|null
  colours?:Rgba8[]
  texture?:Omit<FrameTexture,"image"> & {selection:ImageSelection}
  stroke?:{colour:Rgba8;width:number;style:number;position:number}
  transform?:ImageTransform
}

type HighlightAppearance=FrameAppearance & {
  row:string;previous:string;phase:number;seed:number;jitterX:number;jitterY:number;style:number;
  step:number;interval:number;
  opacity:number;followFade:boolean;tickAt:number|null;
  shadow?:{x:number;y:number;colour:Rgba8};
}

type FocusTarget={id:string;x:number;y:number;width:number;height?:number;frame?:DOMMatrix}
type FocusMovement={
  viewport:string;entry:string;sample:number;points:FramePoint[];from?:FramePoint[];clock?:ReturnType<typeof startMenuClock>
}

function highlightPose(presenter:FramePresenter,target:FocusTarget,appearance:HighlightAppearance,phase:number,from?:FramePoint[],seed=appearance.seed){
  const address=from?presenter._malloc(8*Float32Array.BYTES_PER_ELEMENT):0
  if(from && !address)throw new Error("Design couldn't allocate the previous highlight pose.")
  try{
    if(from)presenter.HEAPF32.set(from.flat(),address/4)
    const {x,y,width}=target
    const start=presenter._studioHighlight(x,y,width,x,y,width,seed,appearance.jitterX,appearance.jitterY,
      appearance.style,phase,target.height??-1,address)/4
    const bounds=Array.from(presenter.HEAPF32.subarray(start,start+4))
    const points=frameCorners.map((_,i):FramePoint=>[presenter.HEAPF32[start+4+i*2],presenter.HEAPF32[start+5+i*2]])
    return {bounds,points}
  }finally{if(address)presenter._free(address)}
}

function projectCorners(corners:FramePoint[],matrix?:DOMMatrix){
  if(!matrix || matrix.isIdentity)return corners
  return corners.map(([x,y]):FramePoint=>{
    const position=matrix.transformPoint({x,y})
    return [position.x,position.y]
  })
}

function offsetCorners(corners:FramePoint[],offsets:FramePoint[],direction:number){
  return corners.map(([x,y],i):FramePoint=>[x+direction*offsets[i][0],y+direction*offsets[i][1]])
}

type BackdropAppearance={
  groupOpacity:number
  imageOpacity:number
  frameOpacities:readonly number[]
  frameTint?:Rgba8
  backgroundTint?:Rgba8
  frames?:FrameAppearance[]
  sample?:BackdropSample
}
const stockBackdrop:BackdropAppearance={groupOpacity:1,imageOpacity:1,frameOpacities:[1,1,1,1]}
const briefsBackdrop:BackdropAppearance={...stockBackdrop,sample:{quads:briefsFrame,alpha:255,previous:0,startup:false,tickAt:null}}
const statisticsBackdrop:BackdropAppearance={...stockBackdrop,sample:{quads:statisticsFrame,alpha:255,previous:0,startup:false,tickAt:null}}
const skinBackdrop:BackdropAppearance={...stockBackdrop,sample:{quads:skinFrame,alpha:255,previous:0,startup:false,tickAt:null}}
const audioBackdrop:BackdropAppearance={...stockBackdrop,sample:{quads:audioFrame,alpha:255,previous:0,startup:false,tickAt:null}}
type SourceOutline={box:LayoutBox;points:FramePoint[];corners:Point[];pivot:Point;unit:Point;angle?:number}
type ObserveShape=(owner:string,perimeter:FramePoint[],unit:Point,angle?:number)=>void

function clipPerimeter(points:FramePoint[],width:number,height:number){
  for(const [axis,edge,direction] of [[0,0,1],[1,0,1],[0,width,-1],[1,height,-1]] as const){
    const clipped:FramePoint[]=[]
    let a=points[points.length-1]
    for(const b of points){
      const inside=(b[axis]-edge)*direction>=0
      if(((a[axis]-edge)*direction>=0)!==inside){
        const t=(edge-a[axis])/(b[axis]-a[axis])
        clipped.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])])
      }
      if(inside)clipped.push(b)
      a=b
    }
    points=clipped
    if(!points.length)break
  }
  return points
}

// Clip in the source surface before composing the backdrop, then clip at the viewport.
// The rotation gesture keeps the unclipped source pivot through both operations.
function sourceOutline(points:FramePoint[],width:number,height:number,unit:Point,angle?:number,frame?:DOMMatrix,clipSource=true):SourceOutline|undefined {
  const center=points.reduce((p,[x,y])=>({x:p.x+x/points.length,y:p.y+y/points.length}),{x:0,y:0})
  const pivot=frame?.transformPoint(center)??center
  const corners=points.map(([x,y])=>frame?.transformPoint({x,y})??{x,y})
  if(frame)points=(clipSource?clipPerimeter(points,width,height):points).map(([x,y]):FramePoint=>{
    const point=frame.transformPoint({x,y});return [point.x,point.y]
  })
  points=clipPerimeter(points,width,height)
  if(!points.length)return
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys)
  const box={x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y}
  if(box.width>0 && box.height>0)return {box,points,corners,pivot,unit,angle}
}

function observeImage(observe:ObserveShape|undefined,id:string,origin:Point,size:Extent,logical:Extent,layout:ImageLayout){
  if(!observe || layout.visible===false || !size.width || !size.height)return
  const matrix=imageRectMatrix(origin,size,logical,layout.transform)
  const perimeter=([[0,0],[1,0],[1,1],[0,1]] as const).map(([u,v]):FramePoint=>{
    const at={x:origin.x+u*size.width,y:origin.y+v*size.height}
    const point=matrix?.transformPoint(at)??at
    return [point.x,point.y]
  })
  observe(id,perimeter,{x:size.width/logical.width,y:size.height/logical.height},layout.transform?.rotation??0)
}

const frameLayers=new WeakMap<PaintContext,OffscreenCanvasRenderingContext2D>()

function paintFrame(ctx:PaintContext,quad:Float32Array,opacity:number,tint:Rgba8|undefined,style?:FrameAppearance,
                    raster?:(selection:ImageSelection)=>ImageBitmap,projection?:DOMMatrix){
  if(opacity===0)return
  const {width,height}=ctx.canvas
  const sx=width/640, sy=height/448
  const points=frameCorners.map(({slot},index):FramePoint=>{
    const [dx,dy]=style?.offsets[index]??[0,0]
    return [quad[slot*2]+dx*sx,quad[slot*2+1]+dy*sy]
  })
  const painted=transformImageQuad(points,{width:sx,height:sy},style?.transform)
  const projected=projection?painted.map(([x,y]):FramePoint=>{
    const point=projection.transformPoint({x,y})
    return [point.x,point.y]
  }):painted
  paintMenuPolygon(ctx,projected,opacity,style?style.fill:tint??[0,0,0,255],sx,sy,style,raster,projection)
  return painted
}

function paintMenuPolygon(ctx:PaintContext,points:FramePoint[],opacity:number,fill:Rgba8|null,
                          sx:number,sy:number,style?:FrameAppearance,raster?:(selection:ImageSelection)=>ImageBitmap,projection?:DOMMatrix){
  const {width,height}=ctx.canvas
  const path=new Path2D()
  framePerimeter.forEach((index,i)=>{
    const [x,y]=points[index]
    if(i===0)path.moveTo(x,y)
    else path.lineTo(x,y)
  })
  path.closePath()

  const stroke=style?.stroke
  const composite=!!fill && !!stroke && opacity<1
  let target=ctx
  if(composite){
    let layer=frameLayers.get(ctx)
    if(!layer || layer.canvas.width!==width || layer.canvas.height!==height){
      layer=new OffscreenCanvas(width,height).getContext("2d")!
      frameLayers.set(ctx,layer)
    }
    layer.clearRect(0,0,width,height)
    target=layer
  }
  target.save()
  target.globalAlpha=composite?1:opacity
  if(fill){
    const texture=style?.texture
    if(style?.colours || (texture && raster)){
      paintFrameFill(target,path,points,style?.colours??points.map(()=>fill),
        texture && raster && {...texture,image:raster(texture.selection)})
    }else{
      target.fillStyle=colourHex(fill)
      target.fill(path)
    }
  }
  if(stroke){
    if(stroke.position===0)target.clip(path)
    else if(stroke.position===2){
      const exterior=new Path2D()
      exterior.rect(0,0,width,height)
      exterior.addPath(path)
      target.clip(exterior,"evenodd")
    }
    const local=new Path2D()
    const pen=projection?new DOMMatrix([projection.a*sx,projection.b*sx,projection.c*sy,projection.d*sy,0,0]):
      new DOMMatrix().scale(sx,sy)
    local.addPath(path,pen.inverse())
    target.transform(pen.a,pen.b,pen.c,pen.d,0,0)
    target.strokeStyle=colourHex(stroke.colour)
    target.lineWidth=stroke.width*(stroke.position===1?1:2)
    const {width:w}=stroke
    target.setLineDash(stroke.style===1?[3*w,2*w]:stroke.style===2?[w,w]:[])
    target.stroke(local)
  }
  target.restore()
  if(composite){
    ctx.save()
    ctx.globalAlpha=opacity
    ctx.drawImage(target.canvas,0,0)
    ctx.restore()
  }
}

const highlightLayers=new WeakMap<PaintContext,OffscreenCanvasRenderingContext2D>()

function paintHighlight(ctx:PaintContext,points:FramePoint[],appearance:HighlightAppearance,
                        fade:number,raster:(selection:ImageSelection)=>ImageBitmap,observe?:ObserveShape,owner=mainHighlight){
  const opacity=appearance.opacity*fade
  if(opacity===0) return
  const {width,height}=ctx.canvas
  const sx=height/480,sy=height/448
  const corners=points.map(([x,y],index):FramePoint=>[
    width/2+(x+appearance.offsets[index][0]-320)*sx,(y+appearance.offsets[index][1])*sy,
  ])
  const unit={x:sx,y:sy}
  function report(owner:string,points:FramePoint[]){
    if(!observe)return
    const matrix=ctx.getTransform()
    observe(owner,framePerimeter.map(i=>{
      const {x,y}=matrix.transformPoint({x:points[i][0],y:points[i][1]})
      return [x,y]
    }),unit)
  }
  const shadow=appearance.shadow
  if(!shadow){
    if(appearance.fill || appearance.stroke)report(owner,corners)
    paintMenuPolygon(ctx,corners,opacity,appearance.fill,sx,sy,appearance,raster)
    return
  }
  let layer=highlightLayers.get(ctx)
  if(!layer || layer.canvas.width!==width || layer.canvas.height!==height){
    layer=new OffscreenCanvas(width,height).getContext("2d")!
    highlightLayers.set(ctx,layer)
  }
  layer.clearRect(0,0,width,height)
  const shifted=corners.map(([x,y]):FramePoint=>[x+shadow.x*sx,y+shadow.y*sy])
  if(shadow.colour[3])report(owner+"/shadow",shifted)
  if(appearance.fill || appearance.stroke)report(owner,corners)
  paintMenuPolygon(layer,shifted,1,shadow.colour,sx,sy)
  paintMenuPolygon(layer,corners,1,appearance.fill,sx,sy,appearance,raster)
  ctx.save()
  ctx.globalAlpha=opacity
  ctx.drawImage(layer.canvas,0,0)
  ctx.restore()
}

function paintMenuBackdrop(ctx:PaintContext,presenter:FramePresenter,background:ImageBitmap,
                           appearance=stockBackdrop,imageLayout=stockImageLayout,raster?:(selection:ImageSelection)=>ImageBitmap,observe?:ObserveShape,backgroundBox?:LayoutBox,projection?:DOMMatrix,imageExtent:Extent={width:640,height:448}){
  const {width,height}=ctx.canvas
  ctx.clearRect(0,0,width,height)
  ctx.save()
  const sample=appearance.sample
  ctx.save()
  if(projection)ctx.transform(projection.a,projection.b,projection.c,projection.d,projection.e,projection.f)
  if(sample?.startup){
    ctx.fillStyle="black"
    ctx.fillRect(0,0,width,height)
  }
  if(!sample?.startup || sample.alpha>0){
    const fade=sample?.alpha || 255 // Phase zero inspects the previous settled screen.
    ctx.globalAlpha=appearance.imageOpacity*fade/255
    const box=backgroundBox??{x:0,y:0,width,height}
    if(box.width>0 && box.height>0){
      drawMenuImage(ctx,background,box,box,imageExtent,imageLayout,appearance.backgroundTint,raster)
      if(ctx.globalAlpha>0)observeImage(observe,mainBackground,box,box,imageExtent,imageLayout)
    }
  }
  ctx.restore()
  if(!sample?.startup || sample.alpha>0){
    const offset=sample?0:presenter._studioFrame(width,height)/4
    const quads=sample?sample.quads.map((point,index)=>index%2===0?point*width/640:point*height/448):
      presenter.HEAPF32.subarray(offset,offset+32)
    for (let i=0;i<32;i+=8) {
      const style=appearance.frames?.[i/8]
      const painted=paintFrame(ctx,quads.subarray(i,i+8),appearance.frameOpacities[i/8],appearance.frameTint,style,raster,projection)
      if(observe && painted)observe(frameOwners[i/8],framePerimeter.map(slot=>painted[slot]),
        {x:width/640,y:height/448},style?.transform?.rotation??0)
    }
  }
  ctx.restore()
}

const fileMessageLayout:TextLayout={...sourcePromptLayout,align:TextAlign.Center,bound:430,anchorX:320}
function statusPanelBox({width,height}:Extent){
  const x=width*95/640,y=height*115/448
  return {x,y,width:width-2*x,height:height-height*165/448-y}
}

export async function paintOutroUnderlay(ctx:CanvasRenderingContext2D,identity:string,logoBox:LayoutBox,logoAlpha:number){
  const {presenter,raster}=await designResources(identity)
  paintMenuBackdrop(ctx,presenter,raster(stockBackground))
  ctx.save()
  ctx.globalAlpha=logoAlpha/255
  ctx.drawImage(raster(stockLogo),logoBox.x,logoBox.y,logoBox.width,logoBox.height)
  ctx.restore()
}

function viewportInk(ink:InkBounds,{width,height}:Extent):InkBounds|undefined {
  const left=Math.max(0,ink.left),right=Math.min(width,ink.right)
  const top=Math.max(0,ink.top),bottom=Math.min(height,ink.bottom)
  if(right>left && bottom>top)return {left,top,right,bottom}
}
function containsInk(box:InkBounds|undefined,x:number,y:number){
  return !!box && x>=box.left && x<box.right && y>=box.top && y<box.bottom
}

type MenuHitRegion={owner:string;box:InkBounds;polygon?:Path2D;contains?:(x:number,y:number)=>boolean}

type StandardFocus={
  owner:string;style?:HighlightAppearance;row:string;label:string;interact:boolean
  choose:(id:string)=>void;inspect:(readout:HighlightReadout|undefined)=>void
}

export function StandardMenuDesignCanvas({identity,screen,dictionary,english,preview,view,zoom,selected,measure,audioUnavailable,promptState,briefValues,statsValues,statsFill,slotValues,slotFill,slotStates,englishLayout,typography,rowFields,rowPlacement,mouse,controller,focus,gameMap,interact,display,changeDisplay,graphics,graphicsAlpha,restoreGraphics,audio=defaultAudioSample,audioHelperSlot,changeAudio,radioNow,keyboard,keyboardInteraction,skin,skinLanguage,interactSkin,barImages,barColours,barProgress,adjustSetting,statusFill=statusPanelColour,select,navigate,changeView}:{
  identity:string;screen:MenuDocument;dictionary:Readonly<Record<string,string>>;english:Readonly<Record<string,string>>;
  preview:Extent;view:CanvasView;zoom:number;selected:string;audioUnavailable:boolean;promptState?:PromptState;
  typography:StandardTypography;rowFields:FieldValues;rowPlacement:RowPlacement;statusFill?:Rgba8;briefValues?:Record<string,number>;
  statsValues?:Record<string,number>;statsFill?:Rgba8;englishLayout:boolean;
  mouse:MouseSample;display?:DisplaySample;changeDisplay?:(sample:DisplaySample)=>void;
  audio?:AudioSample;audioHelperSlot?:number;changeAudio?:(sample:AudioSample)=>void;radioNow:number;
  controller?:{slot:number;noticeAlpha?:number;restore:()=>void};
  interact:(owner:string)=>void;
  focus?:StandardFocus;
  gameMap?:GameMapPreview;
  graphics:GraphicsSample;graphicsAlpha:number;restoreGraphics?:()=>void;
  skin?:SkinPreview;skinLanguage:string;interactSkin:boolean;
  keyboard?:KeyboardSample;
  keyboardInteraction?:{change:(sample:KeyboardSample)=>void;back:()=>void};
  barColours:Readonly<Record<string,AppearanceValues>>;barProgress:Readonly<Record<string,number>>;
  adjustSetting:(entry:MenuDocument["entries"][number],input:"select"|1|-1)=>void;
  barImages:Readonly<Record<string,import("../../core/image-resources").ImageResourceValues>>;
  slotValues?:Record<string,number>;slotFill?:Rgba8;slotStates?:Readonly<Partial<Record<string,string>>>;
  measure?:MeasureCaption;select:(id:string)=>void;navigate:(id:string)=>void;changeView:(view:CanvasView)=>void;
}) {
  const surface=useRef<HTMLCanvasElement>(null)
  const detailSurface=useRef<HTMLCanvasElement>(null)
  const [error,setError]=useState("")
  const [pan,setPan]=useState<{pointer:number;start:Point;delta:Point}|null>(null)
  const mapDrag=useRef<{id:number;point:Point}|null>(null)
  function cancelPan(){
    const canvas=surface.current
    if(pan && canvas?.hasPointerCapture(pan.pointer))canvas.releasePointerCapture(pan.pointer)
    setPan(null)
  }
  useSourcePanCursor(surface,error?undefined:pan?.pointer,cancelPan)
  const activeMap=useRef(gameMap)
  activeMap.current=gameMap
  useEffect(()=>{
    if(!gameMap?.interact)return
    let frame=0,previous:readonly boolean[]|undefined,lastPoll=0,padIndex=-1
    const poll=(now:number)=>{
      frame=requestAnimationFrame(poll)
      const map=activeMap.current
      if(!map || !document.hasFocus() || document.activeElement!==surface.current){previous=undefined;return}
      const pad=navigator.getGamepads()[0]
      if(!pad || pad.mapping!=="standard"){previous=undefined;return}
      const held=pad.buttons.map(button=>button.pressed)
      if(!previous || pad.index!==padIndex){previous=held;padIndex=pad.index;lastPoll=now;return}
      const back=held[3] && !previous[3],mark=held[0] && !previous[0]
      previous=held
      if(back){map.back();return}
      const v=map.view,centre={x:v.x+v.width/2,y:v.y+v.height/2}
      let next=map.sample
      if(mark)next=toggleWaypoint(next,v,centre)
      if(now-lastPoll>10){
        lastPoll=now
        if(held[7] || held[5])next=zoomMap(next,v,!held[7])
        else{
          const horizontal=Number(held[14] || pad.axes[0]<-0.2)-Number(held[15] || pad.axes[0]>0.2)
          const vertical=Number(held[12] || pad.axes[1]<-0.2)-Number(held[13] || pad.axes[1]>0.2)
          if(horizontal || vertical)next=moveMap(next,v,v.radius>297*v.sx?15*v.sx*horizontal:0,15*v.sy*vertical)
        }
      }
      if(next!==map.sample)map.change({...next,pointer:undefined})
    }
    frame=requestAnimationFrame(poll)
    return ()=>cancelAnimationFrame(frame)
  },[gameMap?.interact,identity])
  const mapPicking=useMemo(()=>new MapTilePicking(),[identity,screen.id])
  const mapClock=useRef(performance.now())
  const mapPoint=(canvas:HTMLCanvasElement,clientX:number,clientY:number)=>{
    const box=canvas.getBoundingClientRect()
    return {x:(clientX-box.left)*preview.width/box.width,y:(clientY-box.top)*preview.height/box.height}
  }
  const panX=view.panX+(pan?.delta.x??0), panY=view.panY+(pan?.delta.y??0)
  const rows=useMemo(()=>standardMenuRows(screen.entries,rowFields),[screen.entries,rowFields])
  const messageOwner=screen.id+"/small-message"
  const messageTextOwner=messageOwner+"/text"
  const blackMessage=screen.id===loadProgress && promptState==="loaded"
  const keyboardMode=promptState==="classicControls"?"classicControls":"standardControls"
  const [bindingWarning,setBindingWarning]=useState(false)
  const emptyBinding=keyboard && keyboardMissingBinding(keyboard,keyboardMode)
  const messageKey=keyboardInteraction && bindingWarning && emptyBinding?"FEC_ERI":
    screen.id===loadProgress && !blackMessage?undefined:fileMessageKey(screen.id)
  function keyboardBack(){
    if(!keyboardInteraction)return
    if(emptyBinding)setBindingWarning(true)
    else keyboardInteraction.back()
  }
  const messageStyle=typography[messageTextOwner]
  const messageText=messageKey?messageStyle?.caption??resolveCaption({"text.key":messageKey},dictionary,english):undefined
  const messageBounds=messageText && measure?.(messageText.lines,"status",messageStyle?.size,messageStyle?.face,0.42,0.9,fileMessageLayout)
  const lines=messageBounds?.lines??1
  const messageY=(lines>1?192-8*lines:182)*preview.height/448
  const headingId=screen.id+"/heading",promptStyle=typography[rows[0]?.id]
  const [painted,setPainted]=useState<Record<string,InkBounds>>({})
  const hitRegions=useRef<MenuHitRegion[]>([])
  const bindingTable=useRef<ReturnType<typeof paintKeyboardMenu>|undefined>(undefined)
  function bindingHitAt(canvas:HTMLCanvasElement,clientX:number,clientY:number){
    if(!bindingTable.current)return
    const rect=canvas.getBoundingClientRect()
    const x=((clientX-rect.left)*preview.width/rect.width-preview.width/2)*480/preview.height+320
    return keyboardHit(bindingTable.current,keyboardMode,x,(clientY-rect.top)*448/rect.height)
  }
  const sampledBars=useRef<Record<string,ReturnType<typeof settingBarRects>>>({})
  const sampledRadio=useRef<RadioArrows|undefined>(undefined)
  const statsStep=useRef(0)
  const focusPose=useRef<{entry:string;phase:number;seed:number;points:FramePoint[];from?:FramePoint[]}|undefined>(undefined)
  const focusSignature=JSON.stringify([focus?.row,focus?.style,focus?.label])
  const [pressedSkin,setPressedSkin]=useState<string>()
  const [skinLayer,setSkinLayer]=useState<"list"|"use"|"back">("list")
  const firstClick=useRef<string|undefined>(undefined)
  const rowGesture=useStandardRowGesture(rowPlacement,selected,
    JSON.stringify([identity,screen.id,rowPlacement.scope,view.tool,zoom,view.panX,view.panY,preview.width,preview.height,promptState,!!focus?.interact]))
  function hitAt(canvas:HTMLCanvasElement,clientX:number,clientY:number){
    const bounds=canvas.getBoundingClientRect()
    const x=(clientX-bounds.left)*preview.width/bounds.width,y=(clientY-bounds.top)*preview.height/bounds.height
    const context=canvas.getContext("2d")
    return hitRegions.current.find(region=>containsInk(region.box,x,y) &&
      (!region.polygon || context?.isPointInPath(region.polygon,x,y)) && (!region.contains || region.contains(x,y)))?.owner
  }
  const labelKey=hasSourcePrompt(screen)?promptKey(screen,promptState):undefined
  const label=labelKey ? promptStyle?.caption ?? resolveCaption({"text.key":labelKey},dictionary,english) : undefined
  const helper=helperOwner(screen.id)
  const selection=rows.find(row=>row.id===selected || selected.startsWith(row.id+"/") || selected===helper && row.action==="MENUACTION_LOADRADIO")
  const focusedRow=rows.find(row=>row.id===focus?.row)
  const helperSlot=focus?.interact?focusedRow?.slot:controller?.slot??audioHelperSlot??selection?.slot
  const noticeAlpha=controller?.noticeAlpha
  const helperKey=standardHelperKey(screen,helperSlot,audioUnavailable,255,audio,noticeAlpha!==undefined,graphics,rowFields)
  const selectableRows=rows.filter(row=>row.action!=="MENUACTION_LABEL" && row.action!=="MENUACTION_NOTHING" && !!row.captionKey)
  function rowAt(logicalY:number){
    const spacing=standardMenuLayout(screen.id,rowFields).spacing
    return selectableRows.find(row=>logicalY>row.y && logicalY<row.y+spacing)
  }
  function activateRow(row:(typeof rows)[number],input:"select"|1|-1,repeat=false){
    const sample=typography[row.id]?.setting
    if(sample){
      if(sample.adjustable && (!repeat || input!=="select" && sample.repeatArrow))adjustSetting(row,input)
    }else if(input==="select" && !repeat){
      if(controller && row.action==="MENUACTION_RESTOREDEF")controller.restore()
      else if(restoreGraphics && row.captionKey==="FET_DEF")restoreGraphics()
      else if(display && changeDisplay && row.captionKey==="FET_DEF")changeDisplay(stepDisplaySample(row,display,1))
      else if(changeAudio && row.action==="MENUACTION_RESTOREDEF")changeAudio(stepAudioSample(row,audio,"select",performance.now()))
      else interact(row.id)
    }
  }
  const helpText=helper && helperKey?(helperCaption(typography[helper],helper,helperKey)??resolveCaption({"text.key":helperKey},dictionary,english)).text:undefined
  const outline=painted[selected]
  const typeSignature=JSON.stringify(typography)
  const latestType=useRef(typography);latestType.current=typography

  useEffect(()=>{
    let active=true
    async function paint(){
      const type=latestType.current
      if(Object.values(type).some(owner=>owner.pending))return
      const {presenter,raster,drawText,prepare}=await designResources(identity)
      const references=[
        ...(gameMap?.tiles.flatMap(tile=>[tile.image.image,tile.layout.surface?.background?.image])??[]),
        focus?.style?.texture?.selection.image,
        ...Object.values(skin?.references??{}).flatMap(values=>Object.values(values)),
        ...Object.entries(barImages).filter(([owner])=>owner.startsWith(screen.id+"/")).flatMap(([,values])=>
          Object.entries(values).filter(([field])=>isMeterImage(field) || field.startsWith("sp.radio.") || field==="state.selected.image.source").map(([,image])=>image)),
        ...Object.values(type).flatMap(owner=>[owner.toggle?.checkedImage,owner.toggle?.uncheckedImage])
      ].filter((id):id is ImageId=>typeof id==="string" && Object.hasOwn(frontendImages,id))
      await Promise.all([...new Set(references)].map(prepare))
      if(!active || !surface.current || !detailSurface.current) return
      const background=raster(stockBackground), logo=raster(stockLogo)
      const canvas=surface.current
      const ctx=canvas.getContext("2d")
      if(!ctx) throw Error("The Design canvas could not initialize")
      const caption=(key:string)=>resolveCaption({"text.key":key},dictionary,english).lines
      const {width,height}=canvas
      if(gameMap){ctx.clearRect(0,0,width,height);ctx.drawImage(background,0,0,width,height)}
      else if(blackMessage){
        ctx.fillStyle="#000";ctx.fillRect(0,0,width,height)
      }else paintMenuBackdrop(ctx,presenter,background,screen.id===skinScreen || screen.id===keyboardScreen?skinBackdrop:screen.id===audioScreen?audioBackdrop:screen.id===statsScreen?statisticsBackdrop:standardMenuLayout(screen.id,rowFields).clearBorders?briefsBackdrop:stockBackdrop)
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      detail?.context.drawImage(canvas,0,0)
      const owners:Record<string,InkBounds>={}
      const hits:MenuHitRegion[]=[]
      const observe=(owner:string,ink:InkBounds,polygon?:Path2D,contains?:(x:number,y:number)=>boolean)=>{
        const fixed=type[owner.endsWith("/bars")?owner.slice(0,-5):owner]?.fixed
        if(fixed?.clip){
          const box=displaySliderPixels(fixed,width,height)
          ink={left:Math.max(ink.left,box.left),top:Math.max(ink.top,box.top),right:Math.min(ink.right,box.right),bottom:Math.min(ink.bottom,box.bottom)}
        }
        const clipped=viewportInk(ink,canvas)
        if(!clipped)return
        hits.push({owner,box:clipped,polygon,contains})
        const previous=owners[owner]
        owners[owner]=previous?{left:Math.min(previous.left,clipped.left),top:Math.min(previous.top,clipped.top),
          right:Math.max(previous.right,clipped.right),bottom:Math.max(previous.bottom,clipped.bottom)}:clipped
      }
      const panel=(owner:string,points:{x:number;y:number}[],fill:Rgba8)=>{
        const path=new Path2D()
        points.forEach(({x,y},i)=>i?path.lineTo(x,y):path.moveTo(x,y))
        path.closePath()
        paintDesignForeground(ctx,detail,target=>{
          target.fillStyle=colourHex(fill)
          target.fill(path)
        })
        observe(owner,{left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),
          top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))},path)
      }
      if(gameMap){
        paintGameMap(ctx,detail,drawText,gameMap,rowFields,barColours,type,caption,englishLayout,raster,performance.now()-mapClock.current,observe,mapPicking)
        // PrintMap precedes the four frame polygons in DrawBackground.
        const frame=briefsFrame.map((point,i)=>i%2?point*height/448:point*width/640)
        for(let i=0;i<32;i+=8)paintDesignForeground(ctx,detail,target=>paintFrame(target,frame.subarray(i,i+8),1,undefined))
      }
      if(screen.id===statsScreen){
        const points=[[90,142],[543,142],[531,299],[107,316]].map(([x,y])=>({x:width/2+(x-320)*height/480,y:y*height/448}))
        panel(statisticsLayout.owner+"/background",points,statsFill??[49,101,148,130])
        paintStatistics(ctx,detail,drawText,caption,type,statsValues,englishLayout,statsStep.current,observe)
      }
      if(slotScreen(screen.id)){
        const points=slotPanelPoints(slotValues).map(({x,y})=>({x:width/2+(x-320)*height/480,y:y*height/448}))
        panel(slotPanel(screen.id),points,slotFill??slotLayout.fill as unknown as Rgba8)
      }
      if(screen.id===audioScreen)sampledRadio.current=paintRadioSelector(presenter,canvas,audio,radioNow,rowFields,barColours,barImages,raster,panel,(source,box,alpha,matrix)=>{
        paintDesignForeground(ctx,detail,target=>{
          target.save();target.globalAlpha*=alpha
          if(matrix)target.transform(matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f)
          target.drawImage(source,box.left,box.top,box.right-box.left,box.bottom-box.top)
          target.restore()
        })
      },observe)
      if(focus?.style && focusedRow && !blackMessage){
        const style=focus.style
        const targetFor=(row:(typeof rows)[number])=>standardFocusTarget(row,type[row.id],caption,
          lines=>drawText.width(canvas,lines,0.6,"row",type[row.id]?.size,type[row.id]?.face)*480/height)
        const target=targetFor(focusedRow)
        const last=focusPose.current
        let from:FramePoint[]|undefined
        if(style.phase<255){
          if(last?.seed===style.seed){
            if(last.entry===target.id)from=last.from
            else if(last.entry===style.previous && last.phase<255)from=last.points
          }
          const prior=rows.find(row=>row.id===style.previous)
          from??=highlightPose(presenter,prior?targetFor(prior):target,style,255).points
        }
        const pose=highlightPose(presenter,target,style,style.phase,from)
        focusPose.current={entry:target.id,seed:style.seed,phase:style.phase,points:pose.points,from}
        const shape:ObserveShape=(owner,points)=>{
          const path=new Path2D()
          points.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y))
          path.closePath()
          observe(owner,{left:Math.min(...points.map(p=>p[0])),right:Math.max(...points.map(p=>p[0])),
            top:Math.min(...points.map(p=>p[1])),bottom:Math.max(...points.map(p=>p[1]))},path)
        }
        paintDesignForeground(ctx,detail,layer=>paintHighlight(layer,pose.points,style,1,raster,layer===ctx?shape:undefined,focus.owner))
        focus.inspect({entry:target.id,label:focus.label,phase:style.phase,bounds:pose.bounds})
      }else{
        focusPose.current=undefined
        focus?.inspect(undefined)
      }
      if(keyboard)bindingTable.current=paintKeyboardMenu(ctx,detail,drawText,type,(key,value)=>value===undefined?caption(key):
        resolveCaption({"text.mode":"literal","text.literal":(dictionary[key]??english[key]??"").replace("~1~",String(value))},dictionary,english).lines,
        keyboardMode,keyboard,rowFields[keyboardTable],barColours,skinLanguage,presenter,observe)
      else if(skin)paintSkinMenu(ctx,detail,drawText,type,caption,skinLanguage,skin,rowFields,barColours,presenter,pressedSkin,
        id=>Object.hasOwn(frontendImages,id)?raster({image:id as ImageId,mask:null}):undefined,observe)
      else if(!blackMessage)paintStandardMenuText(ctx,detail,drawText,canvas,screen,rows,type,caption,{
        screenFields:rowFields,promptState,audioUnavailable,mouse,display,audio,graphics,raster,slot:helperSlot,controllerRestored:noticeAlpha!==undefined,
        helperAlpha:screen.id===audioScreen?audioHelperAlpha(audio,radioNow):screen.id===graphicsScreen?graphicsAlpha:noticeAlpha??255,observe,fileSlot:slotScreen(screen.id)?
          (owner,index)=>slotSample(slotStates?.[owner],index,dictionary,english):undefined})
      for(const row of rows){
        const owner=row.id+"/bars",progress=barProgress[owner]
        if(progress===undefined || !barLayout.owners.includes(owner))continue
        const rects=presentMeter(presenter,width,height,row.y,progress,rowFields[owner])
        sampledBars.current[owner]=rects
        const paint=(field:BarColour)=>colourHex(barColours[owner]?.[field]??barLayout.colours[field].original as unknown as Rgba8)
        const active=paint("sp.bars.fill"),inactive=paint("sp.bars.empty"),shadow=paint("sp.bars.shadow")
        const fixed=type[row.id]?.fixed,clip=fixed?.clip?displaySliderPixels(fixed,width,height):undefined
        const art:Partial<Record<MeterImage,ImageBitmap>>={}
        for(const field of Object.keys(barLayout.images) as MeterImage[]){
          const image=barImages[owner]?.[field] as ImageId|undefined
          if(image && frontendImages[image] && !frontendImages[image].issue)art[field]=raster({image,mask:null})
        }
        if(Object.keys(art).length){
          const frame=meterArtworkFrame(width,height,row.y,progress,rowFields[owner])
          const layer=paintedMeter(width,height,frame,rects,art,active,inactive,shadow,barField(rowFields[owner],"meter.presentation")===1)
          if(layer){
            drawInCaptionBox(detail?[ctx,detail.context]:[ctx],clip,()=>paintDesignForeground(ctx,detail,target=>target.drawImage(layer.surface,layer.left,layer.top)))
            observe(owner,layer.bounds,layer.hit)
          }
          continue
        }
        drawInCaptionBox(detail?[ctx,detail.context]:[ctx],clip,()=>paintDesignForeground(ctx,detail,target=>{
          for(const bar of rects){
            if(bar.shadow){
              target.fillStyle=shadow
              target.fillRect(bar.x+bar.offset,bar.y+bar.offset,bar.width,bar.height)
            }
            target.fillStyle=bar.active?active:inactive
            target.fillRect(bar.x,bar.y,bar.width,bar.height)
          }
        }))
        for(const bar of rects){
          for(const [off,colour] of [[0,bar.active?active:inactive],[bar.offset,shadow]] as const){
            if(colour.endsWith("00") || !bar.shadow && off!==0)continue
            observe(owner,{left:bar.x+off,top:bar.y+off,right:bar.x+bar.width+off,bottom:bar.y+bar.height+off})
          }
        }
      }
      if(screen.id===briefsScreen && promptState==="sampleBriefs" && measure){
        const value=(key:keyof typeof briefsLayout.fields)=>briefValues?.[key]??briefsLayout.fields[key].original
        const x=value("sp.briefs.x"), layout={...sourcePromptLayout,anchorX:x,bound:640-value("sp.briefs.wrapRight")}
        let y=value("sp.briefs.bottom")
        for(let slot=briefMessageOwners.length-1;slot>=0;slot--){
          if(y<value("sp.briefs.top"))break
          const owner=briefMessageOwners[slot],style=type[owner]
          const message=style?.brief?.text
          if(!message)continue
          const lines=message.split("\n").map(text=>[{text}])
          const measured=measure(lines,"sample",style?.size,style?.face,0.48,1,layout)
          y-=(measured.lines??1)*value("sp.briefs.lineHeight")+value("sp.briefs.gap")
          drawText(ctx,lines,width/2+(x-320)*height/480,y*height/448,0.48,style?.colour??"#000000","sample",style?.size,detail,style?.face,undefined,
            {typography:layout,observe:ink=>{
              observe(briefsLayout.owner,ink)
              observe(owner,ink)
            }})
        }
      }
      if(messageKey){
        const box=statusPanelBox(canvas),style=type[messageTextOwner]
        paintDesignForeground(ctx,detail,target=>{
          target.fillStyle=colourHex(statusFill)
          target.fillRect(box.x,box.y,box.width,box.height)
        })
        observe(messageOwner,{left:box.x,top:box.y,right:box.x+box.width,bottom:box.y+box.height})
        drawText(ctx,messageText!.lines,width/2,messageY,0.42,style?.colour??"#ff96e1","status",style?.size,detail,style?.face,undefined,{typography:fileMessageLayout,observe:ink=>observe(messageTextOwner,ink)})
        canvas.dataset.messageKey=messageKey
      }else delete canvas.dataset.messageKey
      const at=presenter._studioLogo(width,height,27,8)/4
      const [left,top,edge,bottom]=presenter.HEAPF32.subarray(at,at+4)
      if(!blackMessage)paintDesignForeground(ctx,detail,target=>target.drawImage(logo,left,top,edge-left,bottom-top))
      for(const row of rows){
        const fixed=type[row.id]?.fixed
        if(!fixed)continue
        const box=viewportInk(displaySliderPixels(fixed,width,height),canvas)
        if(box){owners[row.id]=box;hits.unshift({owner:row.id,box})}
        else delete owners[row.id]
      }
      setPainted(previous=>JSON.stringify(previous)===JSON.stringify(owners)?previous:owners)
      hitRegions.current=hits.reverse()
      canvas.dataset.standardScreen=screen.id
      canvas.dataset.focusedRow=focus?.row??""
      if(focus?.style)canvas.dataset.highlightPhase=String(focus.style.phase)
      else delete canvas.dataset.highlightPhase
      if(labelKey){canvas.dataset.confirmationScreen=screen.id;canvas.dataset.confirmationKey=labelKey}
      else{delete canvas.dataset.confirmationScreen;delete canvas.dataset.confirmationKey}
      canvas.dataset.drawn="true"
    }
    setError("")
    const repaint=()=>void paint().catch(reason=>{if(active)setError(String(reason))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    let mapTimer:number|undefined
    if(gameMap){
      const visible=(rowFields["MENUPAGE_MAP/map/here"]?.["sp.here.visibleMs"]??500)+1
      const hidden=(rowFields["MENUPAGE_MAP/map/here"]?.["sp.here.hiddenMs"]??200)+1
      const shape=(rowFields["MENUPAGE_MAP/map/legend"]?.["sp.legend.shapeMs"]??600)+1
      const shapes=gameMap.legend && gameMap.snapshot.traces.some(trace=>trace.sprite<0)
      const schedule=()=>{
        const elapsed=performance.now()-mapClock.current,phase=elapsed%(visible+hidden)
        const blink=gameMap.snapshot.player?(phase<visible?visible-phase:visible+hidden-phase):Infinity
        const delay=Math.min(blink,shapes?shape-elapsed%shape:Infinity)
        if(Number.isFinite(delay))mapTimer=window.setTimeout(()=>{repaint();schedule()},Math.max(1,Math.ceil(delay)))
      }
      schedule()
    }
    const timer=screen.id===statsScreen && promptState==="statsScrolling"?window.setInterval(()=>{
      statsStep.current++;repaint()
    },(statsValues?.["sp.stats.elapsed"]??statisticsLayout.fields["sp.stats.elapsed"].original)+1):undefined
    let frame=0
    if(skin?.player && skinCameraValue(rowFields[skinLayout.preview],"sp.skin.preview.turn")!==0){
      const tick=()=>{repaint();frame=requestAnimationFrame(tick)}
      frame=requestAnimationFrame(tick)
    }
    return ()=>{active=false;stop?.();window.clearInterval(timer);window.clearTimeout(mapTimer);cancelAnimationFrame(frame)}
  },[identity,rows,rowFields,barImages,barColours,barProgress,mouse,display,graphics,graphicsAlpha,audio,radioNow,keyboard,skin,gameMap,skinLanguage,pressedSkin,screen.id,screen.titleKey,headingId,typeSignature,promptState,briefValues,statsValues,statsFill,slotValues,slotFill,slotStates,englishLayout,measure,labelKey,messageKey,messageTextOwner,messageY,blackMessage,statusFill,audioUnavailable,helperSlot,noticeAlpha,focusSignature,dictionary,english,preview,zoom,panX,panY])

  const sourcePointer=useRef<Point>(undefined)
  function sourceRowAt(canvas:HTMLCanvasElement,x:number,y:number){
    const hit=hitAt(canvas,x,y)
    return rows.find(row=>row.id===hit)
  }
  function mapBackAt({x,y}:Point){
    const logicalX=320+(x-preview.width/2)/(preview.height/480),logicalY=y*448/preview.height
    return logicalX>60 && logicalX<140 && logicalY>375 && logicalY<400
  }
  function skinActionAt(canvas:HTMLCanvasElement,clientX:number,clientY:number,hit=hitAt(canvas,clientX,clientY)){
    if(!skin)return
    const bounds=canvas.getBoundingClientRect()
    const px=(clientX-bounds.left)*preview.width/bounds.width
    const x=(px-preview.width/2)*480/preview.height+320,y=(clientY-bounds.top)*448/bounds.height
    const value=(key:Parameters<typeof skinListValue>[1])=>skinListValue(rowFields[skinLayout.list],key)
    if(x>value("sp.skin.panel.left") && x<640-value("sp.skin.panel.right") && y>=value("sp.skin.bodyTop") && y<448-value("sp.skin.panel.bottom")){
      const row=Math.floor((y-value("sp.skin.bodyTop"))/value("sp.skin.rowHeight")),index=skin.first+row
      return row<skin.visible && skin.assets[index]?{action:"list" as const,index}:undefined
    }
    if(hit?.endsWith("/use-skin"))return {action:"use" as const}
    if(hit && hit===rows[0]?.id)return {action:"back" as const,id:hit}
    if(hit?.endsWith("/scrollbar/up") || hit?.endsWith("/scrollbar/down"))
      return {action:"step" as const,direction:hit.endsWith("/up")?-1:1}
    const thumb=hit===skinLayout.list+"/scrollbar"?painted[hit+"/thumb"]:undefined
    if(thumb)return {action:"page" as const,direction:y*preview.height/448<thumb.top?-1:1}
  }
  function previewActionAt(canvas:HTMLCanvasElement,clientX:number,clientY:number):{row:(typeof rows)[number];input:"select"|1|-1}|undefined{
    const {x,y}=mapPoint(canvas,clientX,clientY)
    if(screen.id===audioScreen){
      const station=radioArrowAt(sampledRadio.current,x,y),radio=rows.find(row=>row.id===radioOwner)
      if(radio && station)return {row:radio,input:station}
    }
    for(const row of selectableRows){
      const bar=row.id+"/bars",progress=barProgress[bar],fixed=typography[row.id]?.fixed
      if(progress===undefined || fixed?.clip && !containsInk(displaySliderPixels(fixed,preview.width,preview.height),x,y))continue
      const direction=barDirection(preview.width,preview.height,row.y,x,y,progress,rowFields[bar],sampledBars.current[bar])
      if(direction)return {row,input:direction}
    }
    const row=rowAt(y*448/preview.height)
    if(row)return {row,input:"select" as const}
  }
  function updateSourceCursor(){
    const canvas=surface.current,point=sourcePointer.current
    if(!canvas)return
    let value="default"
    const navigating=!!(pan || mapDrag.current),moving=rowGesture.hasActivePointer()
    canvas.toggleAttribute("data-source-gesture",navigating || moving)
    if(navigating)value="grabbing"
    else if(moving)value="move"
    else if(point){
      const {x,y}=point
      if(gameMap?.interact){
        const position=mapPoint(canvas,x,y)
        if(mapBackAt(position))value="pointer"
        else if(acceptsMapPoint(gameMap.view,position))value="grab"
      }else if(keyboard && keyboardInteraction){
        if(!bindingWarning && !keyboardWaiting(keyboard) && bindingHitAt(canvas,x,y))value="pointer"
      }else if(skin && interactSkin){
        if(skinActionAt(canvas,x,y))value="pointer"
      }else if(focus?.interact){
        const target=previewActionAt(canvas,x,y)
        if(target){
          const setting=typography[target.row.id]?.setting
          value=setting?(setting.adjustable?"pointer":"not-allowed"):target.input==="select"?"pointer":"default"
        }
      }else{
        const row=sourceRowAt(canvas,x,y)
        if(row && rowGesture.canBegin(row.id))value="move"
      }
    }
    if(canvas.dataset.sourceCursor!==value)canvas.dataset.sourceCursor=value
  }
  function sourcePointerEvent(event:React.PointerEvent<HTMLCanvasElement>,run:()=>void){
    if(event.isPrimary && event.pointerType!=="touch")sourcePointer.current={x:event.clientX,y:event.clientY}
    try{run()}finally{updateSourceCursor()}
  }
  useLayoutEffect(updateSourceCursor)
  return error?<p role="alert">{error}</p>:<>
    {skin?.errors.length? <p role="status" className="absolute top-2 left-2 z-10 rounded bg-popover px-2 py-1 text-xs">{skin.errors.join(" ")}</p>:null}
    {label?.unavailable && <p role="status" className="absolute top-2 left-2 z-10 rounded bg-popover px-2 py-1 text-xs text-popover-foreground">
      Game text {labelKey} is unavailable.
    </p>}
    <SourceCanvas ref={surface} width={preview.width} height={preview.height} tabIndex={0}
      aria-label={`${screen.name} Design canvas`} aria-description={label?.text??helpText} className="design-surface" data-zoom={zoom}
      data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onPointerEnter={event=>sourcePointerEvent(event,()=>{})}
      onPointerLeave={()=>{sourcePointer.current=undefined;updateSourceCursor()}}
      onPointerDown={event=>sourcePointerEvent(event,()=>{
        if(!event.isPrimary || pan)return
        rowGesture.resetClick()
        if(gameMap?.interact && event.button!==1){
          const p=mapPoint(event.currentTarget,event.clientX,event.clientY),v=gameMap.view
          if(!acceptsMapPoint(v,p))return
          if(event.button===2)gameMap.change(toggleWaypoint(gameMap.sample,v,p))
          if(event.button===0){mapDrag.current={id:event.pointerId,point:p};event.currentTarget.setPointerCapture(event.pointerId)}
          return
        }
        if(event.button===0 && skin && interactSkin){
          setPressedSkin(hitAt(event.currentTarget,event.clientX,event.clientY))
          event.currentTarget.setPointerCapture(event.pointerId)
          return
        }
        if(event.button===0 && focus?.interact)return
        if(event.button===0){
          const row=sourceRowAt(event.currentTarget,event.clientX,event.clientY)
          if(row && rowPlacement.eligible(row.id)){
            if(row.id!==selected)select(row.id)
            rowGesture.begin(event,row.id,{x:row.x,y:row.y})
          }
          return
        }
        if(event.button!==1)return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        setPan({pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},delta:{x:0,y:0}})
      })}
      onPointerMove={event=>sourcePointerEvent(event,()=>{
        if(gameMap?.interact && event.isPrimary && !pan){
          const p=mapPoint(event.currentTarget,event.clientX,event.clientY),v=gameMap.view
          const drag=mapDrag.current
          if(!drag && !acceptsMapPoint(v,p))return
          const next=drag?moveMap(gameMap.sample,v,p.x-drag.point.x,p.y-drag.point.y):gameMap.sample
          if(drag)drag.point=p
          gameMap.change({...next,pointer:{x:(p.x-v.x)/v.width,y:(p.y-v.y)/v.height}});return
        }
        if(focus?.interact && event.isPrimary && !pan){
          const rect=event.currentTarget.getBoundingClientRect()
          const row=rowAt((event.clientY-rect.top)*448/rect.height)
          if(row && row.id!==focus.row)focus.choose(row.id)
          return
        }
        if(keyboard && keyboardInteraction && event.isPrimary && !pan && !bindingWarning && !keyboardWaiting(keyboard)){
          const hit=bindingHitAt(event.currentTarget,event.clientX,event.clientY)
          if(hit){
            const focus=hit.back?keyboardFocus(keyboard,keyboard.row,keyboard.column,true):keyboardFocus(keyboard,hit.row,hit.column)
            if(focus!==keyboard)keyboardInteraction.change(focus)
          }
          return
        }
        if(!rowGesture.pointer(event) && pan?.pointer===event.pointerId)setPan({...pan,delta:{x:event.clientX-pan.start.x,y:event.clientY-pan.start.y}})
      })}
      onPointerUp={event=>sourcePointerEvent(event,()=>{
        if(gameMap?.interact && event.button===0){
          mapDrag.current=null
          if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId)
          if(mapBackAt(mapPoint(event.currentTarget,event.clientX,event.clientY)))gameMap.back()
          return
        }
        if(interactSkin)setPressedSkin(undefined)
        if(rowGesture.pointer(event,true) || pan?.pointer!==event.pointerId || event.button!==1)return
        const clamp=(n:number)=>Math.max(-100000,Math.min(100000,n))
        changeView({...view,panX:clamp(view.panX+event.clientX-pan.start.x),panY:clamp(view.panY+event.clientY-pan.start.y)})
        cancelPan()
      })}
      onLostPointerCapture={event=>sourcePointerEvent(event,()=>{mapDrag.current=null;setPressedSkin(undefined);rowGesture.cancel(event.pointerId);if(pan?.pointer===event.pointerId)cancelPan()})}
      onPointerCancel={event=>sourcePointerEvent(event,()=>{mapDrag.current=null;setPressedSkin(undefined);rowGesture.cancel(event.pointerId);if(pan?.pointer===event.pointerId)cancelPan()})}
      onBlur={()=>{sourcePointer.current=undefined;mapDrag.current=null;rowGesture.cancel();cancelPan();updateSourceCursor()}}
      onKeyDown={event=>{
        if(gameMap?.interact && !event.ctrlKey && !event.metaKey && !event.altKey){
          const {view:v,sample}=gameMap
          if(event.key==="Escape" || event.key==="Backspace"){if(!event.repeat)gameMap.back()}
          else if(event.key.toLowerCase()==="l"){if(!event.repeat)gameMap.toggleLegend()}
          else if(event.key==="PageUp" || event.key==="PageDown")gameMap.change(zoomMap(sample,v,event.key==="PageUp"))
          else if(event.key==="ArrowUp" || event.key==="ArrowDown")gameMap.change({...moveMap(sample,v,0,(event.key==="ArrowUp"?15:-15)*v.sy),pointer:undefined})
          else if(event.key==="ArrowLeft" || event.key==="ArrowRight"){
            if(v.radius>297*v.sx)gameMap.change({...moveMap(sample,v,(event.key==="ArrowLeft"?15:-15)*v.sx,0),pointer:undefined})
          }else return
          event.preventDefault();event.stopPropagation();return
        }
        if(keyboard && keyboardInteraction && !event.ctrlKey && !event.metaKey && !event.altKey){
          if(!["Tab","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Enter","Escape","Backspace"].includes(event.key))return
          // Shift+Tab lets keyboard-only users leave the interaction surface.
          if(event.key==="Tab" && event.shiftKey)return
          event.preventDefault();event.stopPropagation()
          if(event.repeat && !event.key.startsWith("Arrow"))return
          if(bindingWarning){setBindingWarning(false);return}
          if(keyboardWaiting(keyboard)){
            if(event.key==="Escape")keyboardInteraction.change(showKeyboardCapture(keyboard,keyboardMode,"cancelled"))
          }else if(event.key==="Escape" || event.key==="Enter" && keyboard.back)keyboardBack()
          else if(event.key==="Enter" || event.key==="Backspace")
            keyboardInteraction.change(showKeyboardCapture(keyboard,keyboardMode,event.key==="Enter"?"waiting":"unbound"))
          else keyboardInteraction.change(stepKeyboardFocus(keyboard,keyboardMode,event.key))
          return
        }
        if(skin && interactSkin && !event.altKey && !event.ctrlKey && !event.metaKey){
          const layers=(skin.focus===skin.applied?["list","back"]:["list","use","back"]) as ("list"|"use"|"back")[]
          if(event.key==="Tab"){
            const next=layers[(layers.indexOf(skinLayer)+(event.shiftKey?-1:1)+layers.length)%layers.length]
            setSkinLayer(next);select(next==="list"?skinLayout.list:skinScreen+"/"+(next==="use"?"use-skin":"entry/0"))
          }else if(event.key==="Escape"){skin.restore();interact(screen.id+"/back")}
          else if(event.key==="ArrowDown" || event.key==="ArrowUp"){setSkinLayer("list");skin.step(event.key==="ArrowDown"?1:-1)}
          else if(event.key==="PageDown" || event.key==="PageUp")skin.page(event.key==="PageDown"?1:-1)
          else if(event.key==="Home" || event.key==="End")skin.select(event.key==="Home"?0:skin.assets.length-1)
          else if(event.key==="Enter" || event.key===" "){
            if(!event.repeat){if(skinLayer==="back"){skin.restore();interact(rows[0].id)}else skin.apply()}
          }else return
          event.preventDefault();event.stopPropagation();return
        }
        if(!focus?.interact){rowGesture.keyDown(event,selection);return}
        if(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)return
        if(event.key==="Escape"){if(!event.repeat)interact(screen.id+"/back")}
        else if(event.key==="ArrowUp" || event.key==="ArrowDown"){
          const index=selectableRows.findIndex(row=>row.id===focus.row)
          const next=selectableRows[(index+(event.key==="ArrowUp"?-1:1)+selectableRows.length)%selectableRows.length]
          if(next)focus.choose(next.id)
        }else if(focusedRow && ["Enter"," ","ArrowLeft","ArrowRight"].includes(event.key)){
          activateRow(focusedRow,event.key==="ArrowLeft"?-1:event.key==="ArrowRight"?1:"select",event.repeat)
        }else return
        event.preventDefault()
        event.stopPropagation()
      }} onKeyUp={rowGesture.keyUp}
      onWheel={event=>{
        if(gameMap?.interact && !event.ctrlKey && !event.metaKey && event.deltaY){
          const p=mapPoint(event.currentTarget,event.clientX,event.clientY)
          if(acceptsMapPoint(gameMap.view,p))gameMap.change(zoomMap(gameMap.sample,gameMap.view,event.deltaY<0,p))
          event.stopPropagation();return
        }
        if(keyboard && keyboardInteraction && !event.ctrlKey && !event.metaKey && event.deltaY &&
            !keyboardWaiting(keyboard) && hitAt(event.currentTarget,event.clientX,event.clientY)?.startsWith(keyboardTable)){
          event.stopPropagation()
          setBindingWarning(false)
          keyboardInteraction.change(stepKeyboardFocus(keyboard,keyboardMode,event.deltaY>0?"ArrowDown":"ArrowUp"))
          return
        }
        if(!skin || !interactSkin || event.ctrlKey || event.metaKey || !event.deltaY)return
        const hit=hitAt(event.currentTarget,event.clientX,event.clientY)
        if(hit===skinLayout.list || hit?.startsWith(skinLayout.list+"/")){
          event.stopPropagation();skin.step(event.deltaY>0?1:-1);setSkinLayer("list")
        }
      }}
      onContextMenu={event=>{if(gameMap?.interact){event.preventDefault();event.stopPropagation()}}}
      onAuxClick={event=>{if(event.button===1)event.preventDefault()}}
      onClick={event=>{
        if(gameMap?.interact)return
        if(rowGesture.suppressClick()){firstClick.current=undefined;return}
        const hit=hitAt(event.currentTarget,event.clientX,event.clientY)
        if(keyboard && keyboardInteraction){
          if(bindingWarning){setBindingWarning(false);return}
          if(keyboardWaiting(keyboard))return
          const target=bindingHitAt(event.currentTarget,event.clientX,event.clientY)
          if(target?.back)keyboardBack()
          else if(target)keyboardInteraction.change(showKeyboardCapture(keyboardFocus(keyboard,target.row,target.column),keyboardMode,"waiting"))
          return
        }
        if(skin && interactSkin){
          const target=skinActionAt(event.currentTarget,event.clientX,event.clientY,hit)
          if(target?.action==="list"){
            setSkinLayer("list");select(skinLayout.list)
            if(skin.assets[target.index].id===skin.focus)skin.apply()
            else skin.select(target.index)
          }else if(target?.action==="use"){setSkinLayer("use");skin.apply()}
          else if(target?.action==="back"){setSkinLayer("back");skin.restore();interact(target.id)}
          else if(target?.action==="step")skin.step(target.direction)
          else if(target?.action==="page")skin.page(target.direction)
          return
        }
        if(focus?.interact){
          const target=previewActionAt(event.currentTarget,event.clientX,event.clientY)
          if(target){focus.choose(target.row.id);activateRow(target.row,target.input)}
          return
        }
        if(hit)select(hit)
        if(event.detail===2 && hit && hit===firstClick.current && rows.some(row=>row.id===hit))navigate(hit)
        firstClick.current=event.detail===1?hit:undefined
      }}/>
    <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
    {outline && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
      left:`calc(50% + ${panX+(outline.left-preview.width/2)*zoom}px)`,
      top:`calc(50% + ${panY+(outline.top-preview.height/2)*zoom}px)`,
      width:(outline.right-outline.left)*zoom,height:(outline.bottom-outline.top)*zoom,
    }}/>}
  </>
}

export type SharedGeometryPreview={design:string;owner:string}

type PointerDelta={
  pointer:number;button:number;startX:number;startY:number;dx:number;dy:number;snap?:SnapScene;pastThreshold?:boolean
  revision:number;viewport:string;clientRect:DOMRect;displayScale:number
  cornerAxes?:SnapScene["resizeAxes"];proportional?:boolean;shared?:SharedGeometryPreview
}
type ResizeGesture=PointerDelta & {kind:"image-resize";element:MovableElement;handle:readonly [ResizeAxis,ResizeAxis];
  box:LayoutBox;releasedBox?:LayoutBox;scaleX:number;scaleY:number;anchorScale:Point;
  transform?:ImageTransform;aspectLocked:boolean;minimumSize:number;limits:ImageSizeBounds}
type MoveSelection={ids:string[];roots:MovableElement[];revision:number}
type TransformTarget={
  id:MovableElement;position:Point;placement:number;center:Point;rotationCenter:Point;angle:number
  toPosition:DOMMatrix;sizeOffset:DOMMatrix;rotationSpace:DOMMatrix
  size?:Extent;limits?:ImageSizeBounds;minimum:number;uniform:boolean;managed:boolean
}
type ResizeHandle=readonly [ResizeAxis,ResizeAxis]
type RotationPlan={space:DOMMatrix;pivot:Point;initial:number;source?:string;targets:TransformTarget[]}
type RotationDraft={handle:"rotate";plan:RotationPlan;clientToLocal:DOMMatrix;rotation:RotationSession}
type HandleGesture=PointerDelta & {kind:"selection-transform";ids:string[];targets:TransformTarget[]} &
  (RotationDraft | {handle:ResizeHandle;box:LayoutBox;pointerToLocal:DOMMatrix;pixelScale:Point})
type ActiveRotation=HandleGesture & RotationDraft
function linear(matrix:DOMMatrix){
  return new DOMMatrix([matrix.a,matrix.b,matrix.c,matrix.d,0,0])
}
const preserveGeometry=(value:number,original:number)=>Math.abs(original-value)<1e-8?original:normalizeAuthoredNumber(value)
const committedAngle=(angle:number,turn:number)=>rotationAngleForStorage(
  preserveGeometry(rotationAngleForStorage(angle+turn,angle),angle),angle)
const determinant=(m:DOMMatrix)=>m.a*m.d-m.b*m.c
function similarity(m:DOMMatrix){
  const x=m.a*m.a+m.b*m.b,y=m.c*m.c+m.d*m.d
  const size=Math.max(x,y)
  return Number.isFinite(size) && size>0 && Math.abs(x-y)<=size*1e-6 && Math.abs(m.a*m.c+m.b*m.d)<=size*1e-6
}
function transformAt(gesture:HandleGesture):TransformCommand{
  const transforms:Record<string,SelectionTransform>={}
  if(gesture.handle==="rotate"){
    const {plan,rotation}=gesture
    const turn=rotation.displayedRotation-rotation.initialRotation
    if(plan.source)transforms[plan.source]={rotation:committedAngle(plan.initial,turn)}
    else{
      const {x,y}=plan.pivot
      const localToCanvas=plan.space.inverse()
      const around=localToCanvas.translate(x,y).rotate(turn%360).translate(-x,-y).multiply(plan.space)
      for(const target of gesture.targets){
        const at=target.rotationCenter,to=around.transformPoint(at)
        const shift=target.toPosition.transformPoint({x:to.x-at.x,y:to.y-at.y})
        const reflected=determinant(target.rotationSpace.multiply(localToCanvas))<0
        const fixed=target.managed || gesture.targets.length===1
        transforms[target.id]={x:fixed?target.position.x:preserveGeometry(target.position.x+shift.x,target.position.x),
          y:fixed?target.position.y:preserveGeometry(target.position.y+shift.y,target.position.y),
          rotation:committedAngle(target.angle,reflected?-turn:turn)}
      }
    }
    return {command:"rotate-selection",elements:gesture.ids,expectedRevision:gesture.revision,transforms}
  }
  const {box,targets,handle}=gesture
  const delta=gesture.pointerToLocal.transformPoint({x:gesture.dx,y:gesture.dy})
  const min={width:0.01,height:0.01},max={width:Infinity,height:Infinity}
  for(const target of targets){
    for(const axis of ["width","height"] as const){
      const ratio=box[axis]/target.size![axis]
      min[axis]=Math.max(min[axis],ratio*Math.max(0.01,target.minimum,target.limits!.min[axis]))
      max[axis]=Math.min(max[axis],ratio*target.limits!.max[axis])
    }
  }
  const resized=resizeImageBox(box,delta,handle,undefined,!!gesture.proportional || targets.some(t=>t.uniform),{x:1,y:1},0,{min,max})
  const scale={x:resized.width/box.width,y:resized.height/box.height}
  for(const target of targets){
    const {center:at,size}=target
    const to={x:resized.x+(at.x-box.x)*scale.x,y:resized.y+(at.y-box.y)*scale.y}
    const shift=target.toPosition.transformPoint({x:(to.x-at.x)*gesture.pixelScale.x,y:(to.y-at.y)*gesture.pixelScale.y})
    const width=preserveGeometry(size!.width*scale.x,size!.width),height=preserveGeometry(size!.height*scale.y,size!.height)
    const offset=target.sizeOffset.transformPoint({x:(width-size!.width)/2,y:(height-size!.height)/2})
    transforms[target.id]={x:target.managed?target.position.x:preserveGeometry(target.position.x+shift.x-offset.x,target.position.x),
      y:target.managed?target.position.y:preserveGeometry(target.position.y+shift.y-offset.y,target.position.y),width,height}
  }
  return {command:"resize-selection",elements:gesture.ids,expectedRevision:gesture.revision,transforms}
}
type MoveMember={id:MovableElement;start:Point;toLocal:DOMMatrix}
type Gesture=(PointerDelta & {kind:"pan"|MovableElement;selection?:MoveSelection;members:MoveMember[];positions?:Map<MovableElement,Point>}) | ResizeGesture | HandleGesture
type CanvasPointer=Pick<PointerEvent,"clientX"|"clientY"|"isPrimary"|"button"|"pointerType"|"altKey"|"ctrlKey"|"metaKey"|"shiftKey">
type CanvasPress=
  {mode:"move";id:MovableElement;hit:string|null;selection?:MoveSelection;members:MoveMember[]}
  | {mode:"select"|"preview";hit:string|null}
  | {mode:"add";hit:string}
  | {mode:"marquee";add:boolean}
  | {mode:"cycle"}
type CanvasCursor={mode:string;value:string}

// Every movement root travels the same fraction of the requested displacement
// when a local limit would be exceeded, including under different parent poses.
function movePositions(members:MoveMember[],motion:Point){
  const shifts=members.map(member=>{
    const {x,y}=member.toLocal.transformPoint(motion)
    return {x:Math.abs(x)<1e-9?0:x,y:Math.abs(y)<1e-9?0:y}
  })
  let fraction=1
  for(const [index,member] of members.entries()){
    const fields=elementNumbers(member.id)
    for(const axis of ["x","y"] as const){
      const shift=shifts[index][axis]
      if(!shift)continue
      const {min,max}=fields["layout."+axis]
      fraction=Math.min(fraction,Math.max(0,((shift>0?max:min)-member.start[axis])/shift))
    }
  }
  return new Map(members.map((member,index)=>[member.id,offsetPosition(member.id,member.start,{
    x:shifts[index].x*fraction,y:shifts[index].y*fraction,
  })]))
}
const resizeHandles=[
  [-1,-1], [0,-1], [1,-1], [1,0], [1,1], [0,1], [-1,1], [-1,0],
] as const
const directions:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}}
type KeyGesture={element:MovableElement;start:Point;delta:Point;keys:Set<string>;viewport:string;selection?:MoveSelection;
  members?:MoveMember[];positions:Map<MovableElement,Point>;shared?:SharedGeometryPreview}
export type PreparedNudge={revision:number;position:Point}
type PendingKeyGesture={gesture:KeyGesture;prepared?:PreparedNudge}
type HeadingDraw={
  caption:CaptionLines;colour:string;opacity:number;size:number;scale:number;face?:DesignFace;paint:MenuTextPaint;
  position:Point;padding:BoxEdges;
  measureAt:(anchorX:number)=>{extent?:CaptionExtent;box?:Extent & {sizing:SizingMode}};
}
type BoundVisualStyle={
  opacity:number;colour?:string;effects?:Pick<MenuTextPaint,"glyphShadow"|"outline"|"background">;tint?:Rgba8;fill?:Rgba8;stroke?:Rgba8
}
function stateImageLayout(layout:ImageLayout,style?:BoundVisualStyle):ImageLayout{
  if(!style)return layout
  const surface=layout.surface
  return {...layout,tint:style.tint??layout.tint,surface:surface && {...surface,fill:surface.fill && (style.fill??surface.fill),
    stroke:surface.stroke && {...surface.stroke,colour:style.stroke??surface.stroke.colour}}}
}
export type DesignTextRow=MenuTextRow & {
  verticalScale:number
  sourceSlot?:number
  opacity:number
  effects?:Pick<MenuTextPaint,"glyphShadow"|"outline"|"background">
  presentation?:{box:Extent & {sizing:SizingMode};top:number;paint:MenuTextPaint & {typography:TextLayout}}
  button?:{
    layout:Extent & {sizing:SizingMode};top:number;focusWidth:number;active:string;pressed:boolean;disabled:boolean;
    transition:ButtonTransition;duration:number;easing:ButtonEasing;
    artwork?:ImageSelection;artSize:Extent;arrangement:ButtonArrangement;gap:number;
    artworkMapping?:Pick<ImageLayout,"uvs"|"uvBias"|"fit"|"crop"|"alignX"|"alignY">;artworkFilter:ImageLayout["filter"];artworkAddress:ImageLayout["address"];
    tint?:Rgba8;surface?:ImageSurface;minimumSize:number;
  }
}

type ButtonFrame={scale:number;colours:(string|undefined)[]}
type ButtonMotion={started:number;previous:ButtonFrame;target:ButtonFrame;transition:ButtonTransition;duration:number;easing:ButtonEasing}
const hexadecimal=(rgba:Rgba8|undefined)=>rgba && colourHex(rgba)

function interpolateColour(from:string|undefined,to:string|undefined,t:number) {
  if(from===to || t>=1)return to
  if(t<=0 && from)return from
  // A transparent state carries no fill channel. Fade the other state's
  // colour through zero alpha without introducing a black edge.
  const start=from??to!.slice(0,7)+"00"
  const end=to??from!.slice(0,7)+"00"
  const rgba=(hex:string)=>[1,3,5,7].map(offset=>parseInt(hex.slice(offset,offset+2),16))
  const initial=rgba(start)
  return "#"+rgba(end).map((value,index)=>Math.round(initial[index]+(value-initial[index])*t).toString(16).padStart(2,"0")).join("")
}

function evaluateButton(motion:ButtonMotion,now:number) {
  const t=buttonTransitionPhase(motion.started,now,motion.duration,motion.easing)
  const {previous,target}=motion
  const frame:ButtonFrame={
    scale:previous.scale+(target.scale-previous.scale)*t,
    colours:target.colours.map((to,index)=>motion.transition===ButtonTransition.Fade
      ?interpolateColour(previous.colours[index],to,t):to),
  }
  return {frame,animating:t<1}
}
export type DesignImageDraw={id:MovableElement;position:Point;size:Extent & {sizing:SizingMode};
  opacity:number;layout:ImageLayout;selection?:ImageSelection;aspectLocked:boolean;minimumSize:number;
  bounds:ImageSizeBounds}

function textAlignment(row?:DesignTextRow) {
  return row?.presentation?alignmentFraction(row.presentation.paint.typography.align):0.5
}

export type ConstraintCapture={revision:number;basis:(id:string,field:string)=>ConstraintBasis|undefined}

export function DesignCanvas({insertionSurface:surface,presetGesture,contextCommands,geometryScope,arranging,hidden,selectionIds,selectMany,moveSelection,identity,revision,hierarchy,containerFields,containerOriginals,visualOrder,x:sourceX,y:sourceY,logoOpacity,images,imageLayouts,backdrop,highlight,measureHighlight,inspectHighlight,
  authoredImages,cursor,samplePointer,headings,previousScreen,previousTypography,previousPromptState,previousAudioUnavailable,sourceFocusRow,dictionary,english,resolveRows,resolveVisualStyle,extent,paddingFor,hitSettings,lineHeight,select,navigate,view,zoom,preview,selected,nudge,changeView,move,resizeImage,previewImageResize,previewTransform,previewMotion,commitTransform,logoAspectLocked,logoMinimumSize,logoSizeBounds,locked,
  arrangementControls,constraintCapture,onArrangementRestrictions,interactionPreview,eligibleFocus:declaredFocus,clippedFocus,inspectFocusClips,preferredFocus,neighbors,canActivate,focusLabel,hasHitArea}:{arranging?:ArrangedScene;identity:string;revision:number;hierarchy:import("../../core/menu-document").MenuHierarchy;containerFields:import("../../core/menu-document").FieldValues;containerOriginals:import("../../core/menu-document").FieldValues;visualOrder:readonly string[];x:number;y:number;logoOpacity:number;
  backdrop:BackdropAppearance;
  insertionSurface:React.RefObject<HTMLCanvasElement|null>;
  presetGesture?:PresetGesture;
  highlight?:HighlightAppearance;
  measureHighlight:(row:MenuTextRow)=>number|undefined;
  inspectHighlight:(readout:HighlightReadout|undefined)=>void;
  cursor?:CursorAppearance;
  samplePointer?:(point:Point|null)=>void;
  images:{logo:ImageSelection;background:ImageSelection};
  imageLayouts:{logo:ImageLayout;background:ImageLayout};
  authoredImages:DesignImageDraw[];
  headings:ReadonlyMap<MovableElement,HeadingDraw>;
  previousScreen?:MenuDocument;previousTypography:StandardTypography;previousPromptState?:PromptState;previousAudioUnavailable:boolean;sourceFocusRow:string;
  dictionary:Readonly<Record<string,string>>;
  english:Readonly<Record<string,string>>;
  resolveRows:(positions?:ReadonlyMap<MovableElement,Point>,focused?:string,hovered?:string,pressed?:string)=>DesignTextRow[];
  resolveVisualStyle:(owner:MovableElement,focused?:string,hovered?:string,pressed?:string)=>BoundVisualStyle|undefined;
  extent:(element:MovableElement)=>(Extent & {sizing:SizingMode})|undefined;
  paddingFor:(element:MenuTextRow["id"])=>BoxEdges;
  hitSettings:(element:MovableElement)=>ReturnType<typeof mainMenuHitSettings>;
  hasHitArea:(id:string)=>boolean;
  lineHeight:number;
  locked:(id:string)=>boolean;
  hidden:(id:string)=>boolean;
  preview:{width:number;height:number};
  selected:string;nudge:(element:MovableElement,delta:Point,shared:SharedGeometryPreview|undefined,
    onPrepared:(target:PreparedNudge)=>void)=>Promise<void>;
  navigate:(id:MovableElement)=>void;
  interactionPreview:boolean;
  eligibleFocus:readonly string[];
  clippedFocus:readonly string[];
  inspectFocusClips:(ids:readonly string[])=>void;
  preferredFocus?:string|null;
  neighbors:(id:string)=>InteractionReferences;
  canActivate:(id:string)=>boolean;
  focusLabel:(id:string)=>string|undefined;
  select:(id:string)=>void;view:CanvasView;zoom:number;changeView:(view:CanvasView)=>void;
  previewMotion:(revision:number,positions?:Record<string,Point>,shared?:SharedGeometryPreview)=>void;
  previewTransform:(revision:number,fields?:FieldValues,shared?:SharedGeometryPreview)=>void;commitTransform:(command:TransformCommand)=>Promise<void>;
  resizeImage:(element:MovableElement,box:LayoutBox,expectedRevision:number)=>Promise<void>;
  previewImageResize:(revision:number,element?:MovableElement,box?:LayoutBox,shared?:SharedGeometryPreview)=>void;
  logoAspectLocked:boolean;
  logoMinimumSize:number;
  logoSizeBounds:ImageSizeBounds;
  contextCommands:(ids:string[],target:string)=>React.ReactNode;
  geometryScope?:{design:string;eligible:(id:string,gesture:CanvasGeometryGesture)=>boolean};
  arrangementControls:React.Ref<ArrangementControls>;onArrangementRestrictions:(value:ArrangementRestrictions)=>void;
  constraintCapture:React.Ref<ConstraintCapture>;
  selectionIds:string[];selectMany:(ids:string[])=>void;
  moveSelection:(elements:string[],moves:Record<string,{position:Point}>,expectedRevision:number,preserveRowFlow?:true)=>Promise<void>;
  move:(element:MovableElement,position:Point,expectedRevision:number)=>Promise<void>}) {
  const placementMarker=useRef<HTMLSpanElement>(null)
  const detailSurface = useRef<HTMLCanvasElement>(null)
  const [contextTarget,setContextTarget]=useState<string>()
  const keyboardContext=useRef(false)
  const logoRect = useRef<number[]>([])
  const logoInverse = useRef<DOMMatrix|undefined>(undefined)
  const [error,setError] = useState("")
  const [pointerDraft,setDrag]=useState<Gesture|null>(null)
  const rotationDraft=useRef<ActiveRotation|null>(null)
  const drag=pointerDraft?.revision===revision?pointerDraft:null
  const [marquee,setMarquee]=useState<{start:Point;end:Point;pointer:number;revision:number;viewport:string;add:boolean}|null>(null)
  const paintedParts=useRef<Record<string,SourceOutline>>({})
  const [captionInk,setCaptionInk]=useState<Record<string,InkBounds>>({})
  const inkSurface=useRef<HTMLCanvasElement|null>(null)
  const inkDetail=useRef<HTMLCanvasElement|null>(null)
  const [sourceGeometry,setSourceGeometry]=useState<{key:string;shapes:Record<string,SourceOutline>}>()
  const sourceKey=JSON.stringify([identity,revision,preview.width,preview.height])
  const inspectSource=!interactionPreview && selectionIds.some(id=>
    Object.hasOwn(hierarchy.parts,id) || Object.values(hierarchy.parts).some(children=>children.includes(id)))
  const sourceShapes=inspectSource && sourceGeometry?.key===sourceKey?sourceGeometry.shapes:{}

  function clearDrag(gesture=rotationDraft.current??pointerDraft){
    rotationDraft.current=null
    cursorOwner.current=undefined
    setMarquee(null)
    if(gesture?.kind==="selection-transform")previewTransform(gesture.revision)
    else if(gesture?.kind==="image-resize")previewImageResize(gesture.revision)
    else if(gesture && gesture.kind!=="pan")previewMotion(gesture.revision)
    setDrag(null)
  }
  const mounted=useRef(false)
  useLayoutEffect(()=>{
    mounted.current=true
    return ()=>{mounted.current=false;previewImageResize(-1);previewTransform(-1);previewMotion(-1)}
  },[previewImageResize,previewTransform,previewMotion])
  const held=useRef<KeyGesture|null>(null)
  const [keyPreview,setKeyPreview]=useState<KeyGesture|null>(null)
  const [pendingKeys,setPendingKeys]=useState<PendingKeyGesture[]>([])
  const {keyPositions,keyScope}=useMemo(()=>{
    const keyPositions=new Map<MovableElement,Point>()
    const preparedBases=new Map<MovableElement,{position:Point;shared?:SharedGeometryPreview}>()
    let keyScope:SharedGeometryPreview|undefined
    const bursts=keyPreview?[...pendingKeys,{gesture:keyPreview}]:pendingKeys
    for(const {gesture,prepared} of bursts){
      const {element,selection,positions,shared}=gesture
      if(selection && selection.revision!==revision || prepared && prepared.revision<revision)continue
      if(selection){
        for(const [owner,position] of positions){
          keyPositions.set(owner,position)
          preparedBases.delete(owner)
        }
      }else{
        const preceding=preparedBases.get(element)
        const sameScope=preceding && preceding.shared?.design===shared?.design && preceding.shared?.owner===shared?.owner
        const rebased=prepared?.revision===revision?prepared.position:
          sameScope?offsetPosition(element,preceding.position,gesture.delta):undefined
        const position=rebased??positions.get(element)
        if(!position)continue
        keyPositions.set(element,position)
        if(rebased)preparedBases.set(element,{position,shared})
        else preparedBases.delete(element)
      }
      keyScope=shared
    }
    return {keyPositions,keyScope}
  },[pendingKeys,keyPreview,revision])
  const publishedKeyPreview=useRef(false)
  useLayoutEffect(()=>{
    if(keyPositions.size){
      publishedKeyPreview.current=true
      previewMotion(revision,Object.fromEntries(keyPositions),keyScope)
    }else if(publishedKeyPreview.current){
      publishedKeyPreview.current=false
      previewMotion(-1)
    }
  },[keyPositions,keyScope,revision,previewMotion])
  function clearKeys(){held.current=null;setKeyPreview(null)}
  const committing=useRef(false)
  const [previewFocus,setPreviewFocus]=useState<{id:string;preferred?:string|null}>()
  const [hovered,setHovered]=useState<string>()
  const [pressed,setPressed]=useState<string>()
  const press=useRef<{row:MovableElement;pointer:number}|{row:MovableElement;key:string}|null>(null)
  const buttonMotion=useRef(new Map<string,ButtonMotion>())
  const focusMovement=useRef<FocusMovement|undefined>(undefined)
  const sampledFocus=useRef<{viewport:string;entry:string;seed:number;phase:number;points:FramePoint[];from?:FramePoint[]} | undefined>(undefined)
  const captionLayer=useRef<ContainerBuffer|undefined>(undefined)
  const containerBuffers=useRef<ContainerBuffer[]>([])
  function clearPress(){
    press.current=null
    setPressed(undefined)
  }
  const eligibleFocus=useMemo(()=>declaredFocus.filter(id=>!clippedFocus.includes(id)),[declaredFocus,clippedFocus])
  const initialFocus=initialMenuFocus(eligibleFocus,preferredFocus)
  const focusOutdated=!!previewFocus && previewFocus.preferred!==preferredFocus
  const current=focusOutdated?undefined:previewFocus?.id
  const focused=interactionPreview?(current && eligibleFocus.includes(current)?current:initialFocus):undefined
  const focusUnavailable=!!current && !eligibleFocus.includes(current)
  useEffect(()=>{
    if(!interactionPreview || focusUnavailable || focusOutdated)setPreviewFocus(undefined)
  },[interactionPreview,focusUnavailable,focusOutdated])
  const invalidPress=!!press.current && (!interactionPreview || !canActivate(press.current.row))
  const invalidHover=!!hovered && (!interactionPreview || !canActivate(hovered))
  useEffect(()=>{
    if(invalidPress){clearPress();clickHit.current=null;firstClick.current=null}
    if(invalidHover)setHovered(undefined)
  },[invalidPress,invalidHover])
  function focusRow(id:string){
    setPreviewFocus({id,preferred:preferredFocus})
  }
  const rows=resolveRows(undefined,focused,invalidHover?undefined:hovered,invalidPress?undefined:pressed)
  const visualOwners:MovableElement[]=[...headings.keys(),mainLogo,...authoredImages.map(image=>image.id)]
  const visualStyles=new Map(visualOwners.map(id=>
    [id,resolveVisualStyle(id,focused,invalidHover?undefined:hovered,invalidPress?undefined:pressed)] as const))
  const authoredById=new Map<string,DesignImageDraw>(authoredImages.map(image=>[image.id,image]))
  const isContainer=(id:string)=>authoredInstance(id) && Object.hasOwn(hierarchy.children,id)
  const structuralContainer=(id:string)=>isContainer(id) && !authoredById.get(id)?.layout.surface
  const scaleX=preview.height/480,scaleY=preview.height/448
  const logicalProjection={x:{scale:scaleX,offset:preview.width/2-320*scaleX},y:{scale:scaleY,offset:0}}
  const referenceFrame={width:640,height:448}
  const atScreen=(id:string)=>hierarchy.parents[id]===hierarchy.parent
  function fixedSourceBox(id:string,reference:LayoutBox,previous:Extent,parent:Extent,
                          stock?:{box:LayoutBox;units:StockConstraintUnits}):ConstrainedLayer|undefined{
    const fields={...containerOriginals[id],...containerFields[id]}
    const basis=stock && readStockConstraintBasis(fields,reference,stock.box)
    const modes=basis?.modes??readLayoutConstraints(fields)
    if(modes.horizontal===undefined && modes.vertical===undefined)return
    const referenceParent=basis?.referenceParent??readConstraintReference(fields,previous)
    const authored=basis?.authored??readConstraintBox(fields,reference,modes)
    const limits=imageSizeBounds(fields)
    const units=stock && basis && {x:basis.calibrated.horizontal?stock.units.x:1,width:basis.calibrated.horizontal?stock.units.width:1,
      y:basis.calibrated.vertical?stock.units.y:1,height:basis.calibrated.vertical?stock.units.height:1}
    return {box:resolveConstraintBox(authored,referenceParent,parent,modes,limits),reference,authored,referenceParent,parent,modes,limits,units}
  }
  function projectionFor(id:string,source=logicalProjection,response=arranging?.constrained.get(id)){
    function axis(position:"x"|"y",size:"width"|"height",mode:"horizontal"|"vertical",natural:number){
      const initial=source[position]
      const constraint=response?.modes[mode]
      if(!response || constraint===undefined)return {...initial,sizeScale:natural,sizeOffset:0}
      const original=response.referenceParent[size]
      const ratio=constraint===LayoutConstraint.Scale && original>0?response.parent[size]/original:1
      const unit=atScreen(id)?1:logicalProjection[position].scale
      const frameOrigin=atScreen(id)?0:logicalProjection[position].offset
      const scale=unit*(ratio || 1)*(response.units?.[position]??1)
      const sizeScale=unit*ratio*(response.units?.[size]??1)
      const offset=frameOrigin+unit*response.box[position]-response.reference[position]*scale
      return {scale,offset,sizeScale,sizeOffset:unit*response.box[size]-response.reference[size]*sizeScale}
    }
    return {x:axis("x","width","horizontal",scaleX),y:axis("y","height","vertical",scaleY)}
  }
  const savedLogoSize=extent(mainLogo)
  const originFor=(id:string)=>({x:containerOriginals[id]["layout.x"],y:containerOriginals[id]["layout.y"],
    width:containerOriginals[id]["layout.width"],height:containerOriginals[id]["layout.height"]})
  const logoReference=savedLogoSize && {x:sourceX,y:sourceY,...savedLogoSize}
  const logoResponse=logoReference && atScreen(mainLogo)?fixedSourceBox(mainLogo,logoReference,referenceFrame,preview,
    {box:stockLogoConstraintBox(logoReference,originFor(mainLogo)),units:stockLogoConstraintUnits}):
    arranging?.constrained.get(mainLogo)
  const logoProjection=projectionFor(mainLogo,logicalProjection,logoResponse)
  const projectSize=(size:Extent,projection:ReturnType<typeof projectionFor>)=>({
    width:Math.max(0,size.width*projection.x.sizeScale+projection.x.sizeOffset),
    height:Math.max(0,size.height*projection.y.sizeScale+projection.y.sizeOffset),
  })
  function rectangularProjection(parent:Extent,reference:Extent){
    return {x:{scale:parent.width/reference.width,offset:0},y:{scale:parent.height/reference.height,offset:0}}
  }
  const backdropExtent=extent(mainBackdrop)!
  function storedOrigin(id:string){
    return {x:containerFields[id]?.["layout.x"]??containerOriginals[id]["layout.x"],
      y:containerFields[id]?.["layout.y"]??containerOriginals[id]["layout.y"]}
  }
  const backdropReference={...storedOrigin(mainBackdrop),...backdropExtent}
  const backdropUnits={...stockLogoConstraintUnits,width:stockConstraintFrame.width/referenceFrame.width}
  const stockBackdrop={box:calibrateStockConstraintBox(backdropReference,originFor(mainBackdrop),backdropUnits),units:backdropUnits}
  const backdropResponse=fixedSourceBox(mainBackdrop,backdropReference,referenceFrame,preview,stockBackdrop)
  const backdropProjection=projectionFor(mainBackdrop,rectangularProjection(preview,referenceFrame),backdropResponse)
  const backdropSize=backdropResponse?projectSize(backdropExtent,{
    x:backdropResponse.modes.horizontal===undefined?{...backdropProjection.x,sizeScale:backdropProjection.x.scale}:backdropProjection.x,
    y:backdropResponse.modes.vertical===undefined?{...backdropProjection.y,sizeScale:backdropProjection.y.scale}:backdropProjection.y,
  }):{width:backdropExtent.width*backdropProjection.x.scale,height:backdropExtent.height*backdropProjection.y.scale}
  const drawableBackdrop=backdropSize.width>0 && backdropSize.height>0
  const backdropScale={x:backdropSize.width/preview.width,y:backdropSize.height/preview.height}
  const padding=paddingFor(mainBackdrop)
  const contentWidth=Math.max(0,backdropExtent.width-padding.left-padding.right)
  const contentHeight=Math.max(0,backdropExtent.height-padding.top-padding.bottom)
  const contentSize={width:backdropExtent.width>0?contentWidth*backdropSize.width/backdropExtent.width:0,
    height:backdropExtent.height>0?contentHeight*backdropSize.height/backdropExtent.height:0}
  const paintsBackdrop=contentSize.width>0 && contentSize.height>0
  const contentScale={x:contentSize.width/preview.width,y:contentSize.height/preview.height}
  const imageExtent=extent(mainBackground)!
  const backgroundReference={...storedOrigin(mainBackground),...imageExtent}
  const stockBackground={box:calibrateStockConstraintBox(backgroundReference,originFor(mainBackground),backdropUnits),units:backdropUnits}
  const backgroundResponse=fixedSourceBox(mainBackground,backgroundReference,referenceFrame,contentSize,stockBackground)
  const backgroundProjection=rectangularProjection(contentSize,referenceFrame)
  function backgroundUnit(axis:"x"|"y",size:"width"|"height",direction:"horizontal"|"vertical"){
    const mode=backgroundResponse?.modes[direction],reference=backgroundResponse?.referenceParent[size]??0
    const factor=mode===LayoutConstraint.Scale && reference>0?contentSize[size]/reference:1
    const unit=mode===undefined?backgroundProjection[axis].scale:factor*(backgroundResponse?.units?.[axis]??1)
    return paintsBackdrop?unit/contentScale[axis]:0
  }
  const childUnit={x:backgroundUnit("x","width","horizontal"),y:backgroundUnit("y","height","vertical")}
  function captionProjection(id:MovableElement){
    const source=headings.has(id)?{x:{scale:preview.width/640,offset:0},y:logicalProjection.y}:logicalProjection
    return projectionFor(id,source)
  }
  const spaceToPixels=new DOMMatrix([scaleX,0,0,scaleY,logicalProjection.x.offset,0])
  const pixelsToSpace=spaceToPixels.inverse()
  const containerPositions=new Map<string,Point>()
  const layerFrames=new Map<string,DOMMatrix>()
  const containerWorld=new Map<string,DOMMatrix>([[hierarchy.parent,new DOMMatrix()]])
  const descendantClips=new Map<string,Path2D[]>()
  const ownerClips=new Map<string,Path2D[]>()
  const clipShapes=new WeakMap<Path2D,string>()
  function movementSelection(kind:MovableElement):MoveSelection|undefined|null{
    if(geometryScope && (!geometryScope.eligible(kind,"move") || selectionIds.includes(kind) && selectionIds.length>1))return null
    if(kind===mainBackdrop && !hierarchy.available.includes(kind))return null
    if(arranging?.origins.has(kind) || selectionIds.includes(kind) && hierarchyMoveRoots(hierarchy,selectionIds).some(id=>arranging?.origins.has(id)))return null
    if(selectionIds.length<2 || !selectionIds.includes(kind))return undefined
    if(!selectionIds.every(id=>movable(id) && !locked(id) && (id===mainBackground || hierarchy.available.includes(id))))return null
    const roots=hierarchyMoveRoots(hierarchy,selectionIds).filter(movable)
    if(selectionIds.includes(mainBackground) && !roots.includes(mainBackdrop))roots.push(mainBackground)
    if(roots.some(id=>id!==mainBackdrop && id!==mainBackground && !containerPositions.has(id) && !authoredById.has(id) && id!==mainLogo &&
      !headings.has(id) && !rows.some(row=>row.id===id)))return null
    return {ids:selectionIds,roots,revision}
  }
  function localDelta(id:string,dx:number,dy:number){
    const matrix=layerFrames.get(id)?.inverse()
    return matrix?{x:matrix.a*dx+matrix.c*dy,y:matrix.b*dx+matrix.d*dy}:{x:dx,y:dy}
  }
  function nativePoint(id:string,point:Point):Point{
    const frame=hierarchy.frames[id]
    return frame?new DOMMatrix([...frame]).inverse().transformPoint(point):point
  }
  function basePosition(id:MovableElement):Point{
    if(id===mainBackdrop || id===mainBackground)return {
      x:containerFields[id]?.["layout.x"]??containerOriginals[id]["layout.x"],
      y:containerFields[id]?.["layout.y"]??containerOriginals[id]["layout.y"],
    }
    return containerPositions.get(id)??authoredById.get(id)?.position??(id===mainLogo?{x:sourceX,y:sourceY}:
      headings.get(id)?.position??rows.find(row=>row.id===id)!)
  }
  const position=(id:MovableElement,gesture:Gesture|null):Point=>{
    return keyPositions.get(id)??
      (gesture && "members" in gesture?gesture.positions?.get(id):undefined)??basePosition(id)
  }
  function containerLeading(id:MovableElement,bounds:LayoutBox|undefined):Point{
    const response=arranging?.constrained.get(id)
    if(!response)return {x:bounds?.x??0,y:bounds?.y??0}
    const base=nativePoint(id,basePosition(id))
    return {x:response.modes.horizontal===undefined?bounds?.x??0:response.reference.x-base.x,
      y:response.modes.vertical===undefined?bounds?.y??0:response.reference.y-base.y}
  }
  function projectHierarchy(nativeBoxes?:Map<string,LayoutBox>){
    layerFrames.clear()
    descendantClips.clear()
    ownerClips.clear()
    for(const id of visualOrder){
      const parent=hierarchy.parents[id]
      const clips=descendantClips.get(parent)
      if(clips){
        ownerClips.set(id,clips)
        descendantClips.set(id,clips)
      }
      const outer=containerWorld.get(parent)
      if(!outer)continue
      const frame=hierarchy.frames[id]
      const saved=frame?new DOMMatrix([...frame]):new DOMMatrix()
      const target=arranging?.origins.get(id),box=nativeBoxes?.get(id)
      // A reparent can retain a rotated basis. Place its local top-left in the
      // new layout without applying the old parent-space translation twice.
      const native=target && box?pixelsToSpace.transformPoint({x:box.x,y:box.y}):undefined
      const projected=native && saved.transformPoint(native)
      const inherited=target && projected?outer.multiply(new DOMMatrix([1,0,0,1,target.x-projected.x,target.y-projected.y])).multiply(saved):
        frame?outer.multiply(saved):outer
      // The saved inverse and its parent can cancel up to double-precision
      // roundoff. Paint that composition in the original sampling frame.
      if(Math.max(Math.abs(inherited.a-1),Math.abs(inherited.b),Math.abs(inherited.c),
        Math.abs(inherited.d-1),Math.abs(inherited.e),Math.abs(inherited.f))>1e-12)
        layerFrames.set(id,spaceToPixels.multiply(inherited).multiply(pixelsToSpace))
      if(!Object.hasOwn(hierarchy.children,id) || !authoredInstance(id))continue
      const values={...containerOriginals[id],...containerFields[id]}
      containerPositions.set(id,{x:values["layout.x"],y:values["layout.y"]})
      const at=nativePoint(id,position(id,drag))
      const container=authoredById.get(id)
      const bounds=arranging?.bounds.get(id)
      const projection=projectionFor(id)
      const responsive=arranging?.constrained.get(id)
      const unitX=atScreen(id) && responsive?.modes.horizontal!==undefined?1/scaleX:1
      const unitY=atScreen(id) && responsive?.modes.vertical!==undefined?1/scaleY:1
      const projectedOrigin=pixelsToSpace.transformPoint({x:at.x*projection.x.scale+projection.x.offset,
        y:at.y*projection.y.scale+projection.y.offset})
      const width=bounds?.width??values["layout.width"]??0,height=bounds?.height??values["layout.height"]??0
      const leading=containerLeading(id,bounds)
      const localLeft=leading.x*projection.x.scale/(unitX*scaleX)
      const localTop=leading.y*projection.y.scale/(unitY*scaleY)
      const fixedX=axisPolicy(containerFields[id]??{},containerOriginals[id]??{},"width")===1
      const fixedY=axisPolicy(containerFields[id]??{},containerOriginals[id]??{},"height")===1
      // A content-derived outline can change when a child is resized or
      // reparented. Keep the frame's stored pivot stable along those axes.
      const cx=fixedX?width/2+localLeft:(values["layout.width"]??0)/2
      const cy=fixedY?height/2+localTop:(values["layout.height"]??0)/2
      // Construct the affine coefficients directly. Chromium's translate()
      // rounds fractional offsets and can undo a source-preserving reparent
      // by a fraction of a texel after its inverse is composed.
      const {a,b,c,d}=new DOMMatrix().rotate(values["transform.rotation"]??0)
        .scale(values["transform.flipX"]?-1:1,values["transform.flipY"]?-1:1)
      const world=inherited.multiply(new DOMMatrix([a*unitX,b*unitY,c*unitX,d*unitY,
        projectedOrigin.x+(cx-a*cx-c*cy)*unitX,projectedOrigin.y+(cy-b*cx-d*cy)*unitY]))
      containerWorld.set(id,world)
      if((container?.layout.overflow??values["layout.overflow"])===ImageOverflow.Clip && (bounds || container)){
        const width=bounds?.width??container!.size.width,height=bounds?.height??container!.size.height
        const radius=fittedRadius(container?.layout.surface?.radius??0,width,height)
        const transform=spaceToPixels.multiply(world).translate(localLeft,localTop)
        const clip=new Path2D()
        clip.addPath(rectangleOutline(width,height,radius),transform)
        clipShapes.set(clip,JSON.stringify([transform.toString(),width,height,radius]))
        descendantClips.set(id,[...clips??[],clip])
      }
    }
  }
  projectHierarchy()
  const backdropOrigin=position(mainBackdrop,drag)
  const backdropPose=imageTransformFor({...containerOriginals[mainBackdrop],...containerFields[mainBackdrop]})
  const backdropAxes=imageRectMatrix({x:0,y:0},preview,backdropExtent,backdropPose)
  const backdropX=backdropProjection.x.offset+backdropOrigin.x*backdropProjection.x.scale
  const backdropY=backdropProjection.y.offset+backdropOrigin.y*backdropProjection.y.scale
  const backdropFrame=backdropX || backdropY || backdropScale.x!==1 || backdropScale.y!==1?
    new DOMMatrix([backdropScale.x,0,0,backdropScale.y,backdropX,backdropY]).multiply(backdropAxes??new DOMMatrix()):backdropAxes
  // The source surface holds all five owned draws. Inset it inside the outer
  // box before applying the group pose, whose pivot stays on the outer box.
  const padded=padding.left || padding.top || padding.right || padding.bottom
  const contentFrame=padded && paintsBackdrop?(backdropFrame??new DOMMatrix())
    .translate(padding.left*preview.width/backdropExtent.width,padding.top*preview.height/backdropExtent.height)
    .scale(contentWidth/backdropExtent.width,contentHeight/backdropExtent.height):backdropFrame
  const imagePosition=position(mainBackground,drag)
  const constrainedBackgroundX=backgroundResponse?.modes.horizontal!==undefined
  const constrainedBackgroundY=backgroundResponse?.modes.vertical!==undefined
  const backgroundBox=paintsBackdrop?{
    x:constrainedBackgroundX?backgroundResponse!.box.x/contentScale.x+(imagePosition.x-backgroundResponse!.reference.x)*childUnit.x:
      imagePosition.x*childUnit.x,
    y:constrainedBackgroundY?backgroundResponse!.box.y/contentScale.y+(imagePosition.y-backgroundResponse!.reference.y)*childUnit.y:
      imagePosition.y*childUnit.y,
    width:constrainedBackgroundX?backgroundResponse!.box.width/contentScale.x:imageExtent.width*childUnit.x,
    height:constrainedBackgroundY?backgroundResponse!.box.height/contentScale.y:imageExtent.height*childUnit.y,
  }:undefined
  const isolateBackdrop=!!contentFrame || backdrop.groupOpacity!==1 || visualOrder[0]!==mainBackdrop
  const backdropGroup=useMemo(()=>isolateBackdrop?new OffscreenCanvas(preview.width,preview.height):null,
    [isolateBackdrop,preview.width,preview.height])
  const visibleOverflow=(containerFields[mainBackdrop]?.[imageOverflow]??containerOriginals[mainBackdrop][imageOverflow])===ImageOverflow.Visible
  const spillSurface=useMemo(()=>visibleOverflow && contentFrame?new OffscreenCanvas(preview.width,preview.height):null,
    [visibleOverflow,!!contentFrame,preview.width,preview.height])
  const viewportKey=JSON.stringify([identity,geometryScope?.design,preview.width,preview.height,zoom,view.panX,view.panY,view.tool,interactionPreview])
  useEffect(()=>{setMarquee(null)},[identity,revision,viewportKey,interactionPreview])
  const marqueeBox=marquee && dragRectangle(marquee.start,marquee.end)
  function resizeBox(gesture:ResizeGesture){
    if(gesture.releasedBox)return gesture.releasedBox
    if(gesture.viewport!==viewportKey || !gesture.pastThreshold) return gesture.box
    const delta=localDelta(gesture.element,gesture.dx,gesture.dy)
    const origin=nativePoint(gesture.element,gesture.box)
    const box=resizeImageBox({...gesture.box,x:origin.x,y:origin.y},{x:delta.x/gesture.scaleX,y:delta.y/gesture.scaleY},
      gesture.handle,gesture.transform,gesture.aspectLocked || !!gesture.proportional,gesture.anchorScale,gesture.minimumSize,gesture.limits)
    if(arranging?.origins.has(gesture.element))return {...box,x:gesture.box.x,y:gesture.box.y}
    const frame=hierarchy.frames[gesture.element]
    if(!frame)return box
    const local=new DOMMatrix([...frame]).transformPoint(box)
    return {...box,x:Math.abs(local.x-gesture.box.x)<1e-8?gesture.box.x:normalizeAuthoredNumber(local.x),
      y:Math.abs(local.y-gesture.box.y)<1e-8?gesture.box.y:normalizeAuthoredNumber(local.y)}
  }
  const resizeOwner=drag?.kind==="image-resize"?drag.element:undefined
  const resized=drag?.kind==="image-resize"?resizeBox(drag):undefined
  const logoResize=resizeOwner===mainLogo?resized:undefined
  const {x,y}=nativePoint(mainLogo,logoResize??position(mainLogo,drag))
  const logoOrigin={x:x*logoProjection.x.scale+logoProjection.x.offset,y:y*logoProjection.y.scale+logoProjection.y.offset}
  const logoSize=logoResize??savedLogoSize
  const logoDestination=logoSize && projectSize(logoSize,logoProjection)
  const projectedImages=authoredImages.map(image=>{
    const adjusted=resizeOwner===image.id?resized:undefined
    const local=nativePoint(image.id,adjusted??position(image.id,drag))
    const response=arranging?.constrained.get(image.id)
    const size=adjusted?{...image.size,...adjusted}:
      isContainer(image.id) && response?{...image.size,width:response.reference.width,height:response.reference.height}:image.size
    const projection=projectionFor(image.id,logicalProjection,response)
    const bounds=arranging?.bounds.get(image.id)
    const leading=isContainer(image.id)?containerLeading(image.id,bounds):{x:0,y:0}
    const origin={x:(local.x+leading.x)*projection.x.scale+projection.x.offset,y:(local.y+leading.y)*projection.y.scale+projection.y.offset}
    return {image,local,size,projection,origin,destination:projectSize(size,projection)}
  })
  const gesturePositions=new Map<MovableElement,Point>()
  for(const row of rows){
    const point=position(row.id,drag)
    if(point.x!==row.x || point.y!==row.y) gesturePositions.set(row.id,point)
  }
  const editedRows=gesturePositions.size?resolveRows(gesturePositions,focused,hovered,pressed):rows
  function projectCaption(id:MovableElement,point:Point,size:Extent|undefined,top:number,alignment:number){
    const projection=captionProjection(id),response=arranging?.constrained.get(id)
    const base=response && nativePoint(id,basePosition(id))
    const horizontal=response?.modes.horizontal!==undefined,vertical=response?.modes.vertical!==undefined
    const destination=size && projectSize({width:horizontal?response!.reference.width:size.width,
      height:vertical?response!.reference.height:size.height},projection)
    const x=horizontal && base && destination?response!.reference.x+point.x-base.x:point.x
    const y=vertical && base?response!.reference.y+point.y-base.y:point.y
    return {origin:{x:x*projection.x.scale+projection.x.offset+(horizontal && destination?destination.width*alignment:0),
      y:y*projection.y.scale+projection.y.offset-(vertical?top*scaleY:0)},destination}
  }
  const drawnRows=editedRows.map(row=>{
    const point=nativePoint(row.id,row),response=arranging?.constrained.get(row.id)
    if(!response)return point.x===row.x && point.y===row.y?row:{...row,x:point.x,y:point.y}
    const layout=row.button?.layout??row.presentation?.box??extent(row.id)
    const {origin,destination:size}=projectCaption(row.id,point,layout,row.button?.top??row.presentation?.top??0,textAlignment(row))
    const x=(origin.x-logicalProjection.x.offset)/scaleX,y=origin.y/scaleY
    const dimensions=layout && size && {...layout,width:size.width/scaleX,height:size.height/scaleY}
    const presentation=row.presentation
    const typography=presentation?.paint.typography
    const paint=presentation?.paint
    const wrap=typography && typography.boxWidth!==undefined && response.modes.horizontal!==undefined && dimensions
    const resizedPaint=wrap && paint?{...paint,typography:{...typography,boxWidth:dimensions.width}}:paint
    return {...row,x,y,button:row.button && {...row.button,layout:dimensions??row.button.layout},
      presentation:presentation && {...presentation,box:dimensions??presentation.box,paint:resizedPaint??presentation.paint}}
  })
  const imagesByOwner=new Map<string,typeof projectedImages[number]>(projectedImages.map(layer=>[layer.image.id,layer]))
  const rowsByOwner=new Map<string,DesignTextRow>(drawnRows.map(row=>[row.id,row]))
  const selectedRow=rowsByOwner.get(selected)
  const selectedImage=imagesByOwner.get(selected)
  const logoVisible=imageLayouts.logo.visible!==false
  const selectionTransform=selected===mainLogo?imageLayouts.logo.transform:selectedImage?.image.layout.transform
  const resizeSize=selected===mainLogo?savedLogoSize:selectedImage?.size
  const resizeProjection=selectedImage?.projection??logoProjection
  const bothAxes=(id:string,policy:number)=>(["width","height"] as const).every(axis=>
    axisPolicy(containerFields[id]??{},containerOriginals[id]??{},axis)===policy)
  const fixedContainer=(id:string)=>bothAxes(id,1)
  const showResize=(!geometryScope || geometryScope.eligible(selected,"resize")) && movable(selected) && resizeSize?.sizing===SizingMode.Fixed && (!isContainer(selected) || fixedContainer(selected)) &&
    resizeSize.width>0 && resizeSize.height>0 && !locked(selected)
  const panX=view.panX+(drag?.kind==="pan"?drag.dx:0),panY=view.panY+(drag?.kind==="pan"?drag.dy:0)
  const previousTypeSignature=JSON.stringify(previousTypography)
  const anchor=headingPosition(preview)
  const headingLayers=new Map([...headings].map(([id,heading])=>{
    const point=nativePoint(id,position(id,drag))
    const typography=heading.paint.typography
    const headingAlignment=typography?alignmentFraction(typography.align):1
    const wrapAnchor=typography && typography.wrapping!==TextWrap.NoWrap?point.x:heading.position.x
    const size=heading.measureAt(wrapAnchor),headingBox=size.box
    const {origin:headingOrigin,destination}=projectCaption(id,point,headingBox,size.extent?.top??0,headingAlignment)
    const headingBounds=size.extent && headingBox && headingBox.width>0 && headingBox.height>0?{
      left:headingOrigin.x-destination!.width*headingAlignment,top:headingOrigin.y+size.extent.top*scaleY,
      ...destination!,
    }:undefined
    return [id,{heading,headingOrigin,typography,headingAlignment,wrapAnchor,headingBox,headingBounds}] as const
  }))
  const captionMatrices=new Map<string,DOMMatrix>()
  function captionFrame(id:string){
    const parent=layerFrames.get(id),caption=captionMatrices.get(id)
    return parent && caption?parent.multiply(caption):caption??parent
  }
  const overlay=(id:string,left:number,top:number,width:number,height:number,own?:DOMMatrix,captionFrameForHit=false)=>{
    const frame=captionFrameForHit?captionFrame(id):layerFrames.get(id)
    const center={x:left+width/2,y:top+height/2}
    const placed=frame?.transformPoint(center)??center
    const linear=frame?new DOMMatrix([frame.a,frame.b,frame.c,frame.d,0,0]):undefined
    const combined=linear && own?linear.multiply(own):linear??own
    return {left:`calc(50% + ${panX+(placed.x-width/2-preview.width/2)*zoom}px)`,
      top:`calc(50% + ${panY+(placed.y-height/2-preview.height/2)*zoom}px)`,width:width*zoom,height:height*zoom,
      transform:combined?.toString()}
  }
  type VisualBox=LayoutBox & {matrix?:DOMMatrix}
  const visualBoxes=new Map<string,VisualBox>()
  function imageBox(id:string,origin:Point,size:Extent,destination:Extent,layout:ImageLayout){
    if(layout.visible===false)return
    visualBoxes.set(id,{...origin,...destination,matrix:imageRectMatrix(origin,destination,size,layout.transform)})
  }
  if(logoSize && logoDestination)imageBox(mainLogo,logoOrigin,logoSize,logoDestination,imageLayouts.logo)
  for(const {image,origin,size,destination} of projectedImages)imageBox(image.id,origin,size,destination,image.layout)
  function captionBox(id:string,box:LayoutBox){
    const transform=imageTransformFor({...containerOriginals[id],...containerFields[id]})
    const matrix=imageTransformMatrix({x:box.x+box.width/2,y:box.y+box.height/2},{width:scaleX,height:scaleY},transform)
    if(matrix)captionMatrices.set(id,matrix)
    visualBoxes.set(id,{...box,matrix})
  }
  for(const [id,{headingBounds}] of headingLayers)if(headingBounds)captionBox(id,{x:headingBounds.left,y:headingBounds.top,width:headingBounds.width,height:headingBounds.height})
  for(const row of drawnRows){
    const size=row.button?.layout??row.presentation?.box??extent(row.id)
    if(size)captionBox(row.id,{x:preview.width/2+(row.x-320-size.width*textAlignment(row))*scaleX,
      y:(row.y+(row.button?.top??row.presentation?.top??0))*scaleY,width:size.width*scaleX,height:size.height*scaleY})
  }
  if(arranging){
    for(const [id,box] of arranging.bounds){
      if(!structuralContainer(id) || !movable(id) || hidden(id))continue
      const at=nativePoint(id,position(id,drag)),fields={...containerOriginals[id],...containerFields[id]}
      const projection=projectionFor(id),responsive=arranging.constrained.get(id)
      const leading=containerLeading(id,box)
      const origin={x:(at.x+leading.x)*projection.x.scale+projection.x.offset,y:(at.y+leading.y)*projection.y.scale+projection.y.offset}
      const unitX=atScreen(id) && responsive?.modes.horizontal!==undefined?1:scaleX
      const unitY=atScreen(id) && responsive?.modes.vertical!==undefined?1:scaleY
      const pivot={x:origin.x+box.width*unitX/2,y:origin.y+box.height*unitY/2}
      const matrix=imageTransformMatrix(pivot,{width:unitX,height:unitY},
        {rotation:fields["transform.rotation"]??0,flipX:!!fields["transform.flipX"],flipY:!!fields["transform.flipY"]})
      visualBoxes.set(id,{x:origin.x,y:origin.y,width:box.width*unitX,height:box.height*unitY,matrix})
    }
    projectHierarchy(visualBoxes)
  }
  const selectedBox=interactionPreview?undefined:visualBoxes.get(selected)
  const selectionMatrix=selectedBox?.matrix && linear(selectedBox.matrix)
  const selectionAxes=linear(layerFrames.get(selected)??new DOMMatrix()).multiply(selectionMatrix??new DOMMatrix())
  const backgroundFrame=backgroundBox && imageLayouts.background.visible!==false?{
    ...backgroundBox,matrix:(contentFrame??new DOMMatrix()).multiply(
      imageRectMatrix(backgroundBox,backgroundBox,imageExtent,imageLayouts.background.transform)??new DOMMatrix()),
  }:undefined
  useImperativeHandle(constraintCapture,()=>({revision,basis(id,field){
    const horizontal=field===layoutConstraintX
    const axis=horizontal?"x":"y",length=horizontal?"width":"height"
    const layer=arranging?.constrained.get(id)
    let reference=layer?.reference??arranging?.references.get(id)
    let actual=layer?.modes[horizontal?"horizontal":"vertical"]!==undefined?layer?.box:undefined
    const parentId=hierarchy.parents[id]
    let parent=atScreen(id)?preview:arranging?.sizes.get(parentId)
    if(id===mainLogo && savedLogoSize && atScreen(id)){
      reference={x:sourceX,y:sourceY,...savedLogoSize}
      const [left,top,right,bottom]=logoRect.current
      actual=Number.isFinite(left) && Number.isFinite(bottom)?{x:left,y:top,width:right-left,height:bottom-top}:visualBoxes.get(id)
      parent=preview
    }else if(id===mainBackdrop){
      reference={...storedOrigin(id),...backdropExtent}
      actual={x:backdropX,y:backdropY,...backdropSize}
      parent=preview
    }else if(id===mainBackground){
      reference={...storedOrigin(id),...imageExtent}
      actual=backgroundBox && {x:backgroundBox.x*contentScale.x,y:backgroundBox.y*contentScale.y,
        width:backgroundBox.width*contentScale.x,height:backgroundBox.height*contentScale.y}
      parent=contentSize
    }else if(!actual && reference){
      actual=atScreen(id)?visualBoxes.get(id):reference
    }
    if(!parent || !reference || !actual)return
    return {parent:parent[length],offset:actual[axis]-reference[axis],sizeOffset:actual[length]-reference[length]}
  }}))
  const projectedOuterBoxes=new Map<string,LayoutBox>()
  function outerBounds(owner:string){
    if(projectedOuterBoxes.has(owner))return projectedOuterBoxes.get(owner)
    const box=visualBoxes.get(owner)
    const parent=layerFrames.get(owner)
    const result=owner===mainBackdrop?(drawableBackdrop?projectSelectionBox({x:0,y:0,...preview},backdropFrame):undefined):
      owner===mainBackground?(backgroundFrame && projectSelectionBox(backgroundFrame,backgroundFrame.matrix)):
      box?projectSelectionBox(box,parent && box.matrix?parent.multiply(box.matrix):box.matrix??parent):
      sourceShapes[owner]?.box
    if(result && result.width>0 && result.height>0){
      projectedOuterBoxes.set(owner,result)
      return result
    }
  }
  // A Free/Hug structural group resizes its descendants as a unit. A
  // fixed or flowed Container uses its resolved outer layout rectangle.
  function boundsForSelection(ids:readonly string[]){
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    const owners=[...ids]
    const seen=new Set<string>()
    while(owners.length){
      const owner=owners.pop()!
      if(seen.has(owner) || hidden(owner))continue
      seen.add(owner)
      if(structuralContainer(owner) && !fixedContainer(owner) &&
          (containerFields[owner]?.["layout.flow"]??containerOriginals[owner]?.["layout.flow"]??0)===0){
        owners.push(...hierarchy.children[owner])
        continue
      }
      const box=outerBounds(owner)
      if(!box){
        // Source composites such as the Game Cursor have geometry on their parts.
        if(owner!==mainBackdrop)owners.push(...hierarchy.parts[owner]??[])
        continue
      }
      left=Math.min(left,box.x);top=Math.min(top,box.y)
      right=Math.max(right,box.x+box.width);bottom=Math.max(bottom,box.y+box.height)
    }
    if(left<right && top<bottom)return {x:left,y:top,width:right-left,height:bottom-top}
    if(ids.length!==1 || hidden(ids[0]) || !containerWorld.has(ids[0]) || hierarchy.children[ids[0]]?.length)return
    // Empty structural groups expose an editor origin grip.
    const origin=spaceToPixels.multiply(containerWorld.get(ids[0])!).transformPoint({x:0,y:0})
    const edge=12/zoom
    return {x:origin.x-edge/2,y:origin.y-edge/2,width:edge,height:edge}
  }
  const aggregate=selectionIds.length>1 || structuralContainer(selected) || inspectSource || !!selectedRow || movable(selected) && headingLayers.has(selected)
  const handleBounds=interactionPreview?undefined:boundsForSelection(selectionIds)
  const groupBounds=aggregate?handleBounds:undefined
  const singleFrame=selectedBox && (layerFrames.get(selected)??new DOMMatrix()).multiply(selectedBox.matrix??new DOMMatrix())
  const transformRoots=handleBounds && selectionIds.every(id=>movable(id) && !locked(id) && hierarchy.available.includes(id))?
    hierarchyMoveRoots(hierarchy,selectionIds).filter(movable):[]
  const backdropGrip=selectionIds.length===1 && selected===mainBackdrop
  const gripUnits=backdropGrip?{x:backdropProjection.x.scale,y:backdropProjection.y.scale}:{x:scaleX,y:scaleY}
  const gripSpace=backdropGrip?new DOMMatrix().scale(1/gripUnits.x,1/gripUnits.y):pixelsToSpace
  function hitSizeBounds(id:MovableElement,bounds:ImageSizeBounds):ImageSizeBounds{
    if(!hasHitArea(id))return bounds
    const {mode,insets}=hitSettings(id)
    if(mode===HitArea.Source)return bounds
    const minSide=(a:number,b:number)=>Math.max(0.01,normalizeAuthoredNumber(a+b+0.01))
    return {...bounds,min:{
      width:Math.max(bounds.min.width,mode===HitArea.Insets?minSide(insets.left,insets.right):0.01),
      height:Math.max(bounds.min.height,mode===HitArea.Insets?minSide(insets.top,insets.bottom):0.01),
    }}
  }
  function targetsFor(resizing:boolean){
    const targets:TransformTarget[]=[]
    if(geometryScope && (selectionIds.length!==1 || !geometryScope.eligible(selected,resizing?"resize":"rotate")))return targets
    const sizingChild=resizing && handleBounds && selectionIds.includes(mainBackground) &&
      selectionIds.every(id=>movable(id) && !locked(id) && (id===mainBackground || hierarchy.available.includes(id)))
    const pending=sizingChild?hierarchyMoveRoots(hierarchy,selectionIds).filter(movable):[...transformRoots]
    if(sizingChild && !pending.includes(mainBackdrop) && !pending.includes(mainBackground))pending.push(mainBackground)
    while(pending.length){
      const id=pending.pop()!
      if(resizing && id===mainBackground){
        if(!backgroundFrame || !backgroundBox || imageExtent.sizing!==SizingMode.Fixed || !imageExtent.width || !imageExtent.height)return []
        const fields={...containerOriginals[id],...containerFields[id]}
        const parent=contentFrame??new DOMMatrix()
        const childFrame=parent.scale(childUnit.x,childUnit.y)
        const origin={x:backgroundBox.x+backgroundBox.width/2,y:backgroundBox.y+backgroundBox.height/2}
        const angle=fields["transform.rotation"]??0
        const rotationCenter=parent.transformPoint(origin)
        targets.push({id,managed:false,position:basePosition(id),placement:PlacementMode.Explicit,
          center:gripSpace.transformPoint(rotationCenter),rotationCenter,angle,rotationSpace:childFrame.inverse(),
          size:imageExtent,toPosition:linear(childFrame.inverse()),sizeOffset:new DOMMatrix(),
          uniform:!!(angle%180 || Math.abs(parent.b)>1e-9 || Math.abs(parent.c)>1e-9 || fields[aspectLock]===1),
          limits:imageSizeBounds(fields),minimum:2*largestRadius(imageLayouts.background.surface?.radius??0)})
        continue
      }
      const container=structuralContainer(id)
      const measuredContainer=container && !!arranging?.bounds.has(id) && fixedContainer(id)
      if(resizing && isContainer(id) && !fixedContainer(id)){
        const flow=containerFields[id]?.["layout.flow"]??containerOriginals[id]["layout.flow"]
        if(!container || flow!==0 || !bothAxes(id,0))return []
        for(const child of hierarchy.children[id]){if(!movable(child))return [];pending.push(child)}
        continue
      }
      if(resizing && container && !measuredContainer)return []
      const image=imagesByOwner.get(id)
      const isImage=id===mainLogo || !!image
      const row=rowsByOwner.get(id)
      const heading=headingLayers.get(id)
      const caption=heading?.headingBounds??row
      const backdropRoot=id===mainBackdrop
      if(!container && !isImage && !caption && !backdropRoot)return []
      const dimensions=measuredContainer?{...arranging!.constrained.get(id)?.reference??arranging!.sizes.get(id)!,sizing:SizingMode.Fixed}:
        backdropRoot?backdropExtent:id===mainLogo?savedLogoSize:image?.size??(caption?extent(id):undefined)
      if(!container && (image?.image.layout.visible===false || id===mainLogo && !logoVisible || !dimensions?.width || !dimensions.height))return []
      if(resizing && dimensions?.sizing!==SizingMode.Fixed)return []
      const projection=image?.projection??(id===mainLogo?logoProjection:backdropRoot?backdropProjection:captionProjection(id))
      const basis=layerFrames.get(id)??new DOMMatrix()
      const frame=linear(new DOMMatrix(hierarchy.frames[id]?[...hierarchy.frames[id]]:undefined))
      const nativeScale={x:projection.x.scale,y:projection.y.scale}
      const local=frame.scale(1/nativeScale.x,1/nativeScale.y)
      const visual=container && !measuredContainer?undefined:outerBounds(id)
      if(!container && !visual)return []
      const fields={...containerOriginals[id],...containerFields[id]}
      const rotationCenter=container && (!resizing || !measuredContainer)?spaceToPixels.multiply(containerWorld.get(id)!).transformPoint({
        x:fields["layout.width"]>0?fields["layout.width"]/2:0,y:fields["layout.height"]>0?fields["layout.height"]/2:0}):
        {x:visual!.x+visual!.width/2,y:visual!.y+visual!.height/2}
      const center=gripSpace.transformPoint(rotationCenter)
      const transform=caption || backdropRoot?imageTransformFor(fields):id===mainLogo?imageLayouts.logo.transform:image?.image.layout.transform
      const angle=container?(containerFields[id]?.["transform.rotation"]??containerOriginals[id]["transform.rotation"]):transform?.rotation??0
      const alignment=isImage || container || backdropRoot?0:heading?.headingAlignment??textAlignment(row)
      const sizeBounds=isImage?image?.image.bounds??logoSizeBounds:imageSizeBounds(fields)
      const limits=hitSizeBounds(id,sizeBounds)
      const proportional=isImage?(image?.image.aspectLocked??logoAspectLocked):fields[aspectLock]===1
      const minimum=isImage?(image?.image.minimumSize??logoMinimumSize):row?.button?.minimumSize??0
      const destination=backdropRoot?backdropSize:id===mainLogo?logoDestination:image?.destination
      const paintScaleX=destination && dimensions?.width?destination.width/dimensions.width:scaleX
      const paintScaleY=destination && dimensions?.height?destination.height/dimensions.height:scaleY
      if(!paintScaleX || !paintScaleY)return []
      const rotationSpace=new DOMMatrix().scale(1/paintScaleX,1/paintScaleY).multiply(basis.inverse())
      const sizeUnits={x:projection.x.sizeScale,y:projection.y.sizeScale}
      targets.push({id,managed:arranging?.origins.has(id)??false,position:basePosition(id),placement:containerFields[id]?.["layout.placement"]??containerOriginals[id]["layout.placement"],center,rotationCenter,angle,rotationSpace,size:dimensions,
        toPosition:local.multiply(linear(basis.inverse())),sizeOffset:backdropRoot?frame:local.scale(sizeUnits.x*(1-2*alignment),sizeUnits.y),
        uniform:!!(angle%180 || Math.abs(basis.b)>1e-9 || Math.abs(basis.c)>1e-9 || proportional),
        limits,minimum})
    }
    return targets
  }
  const sourceRotation=selectionIds.length===1 && !locked(selected) && (!geometryScope || geometryScope.eligible(selected,"rotate"))?sourceShapes[selected]:undefined
  const rotationTargets=targetsFor(false)
  const resizeTargets=groupBounds?targetsFor(true):[]
  function planRotation():RotationPlan|undefined{
    if(!handleBounds)return
    if(sourceRotation?.angle!==undefined){
      const {unit,angle,pivot}=sourceRotation
      const parent=hierarchy.parts[mainBackdrop]?.includes(selected)?contentFrame:undefined
      const space=new DOMMatrix().scale(1/unit.x,1/unit.y).multiply(parent?.inverse()??new DOMMatrix())
      if(!Number.isFinite(determinant(space)) || determinant(space)===0)return
      return {space,pivot:space.transformPoint(pivot),initial:angle,source:selected,targets:[]}
    }
    const [first]=rotationTargets
    if(!first)return
    if(rotationTargets.length===1){
      const {rotationSpace:space,rotationCenter,angle}=first
      if(!Number.isFinite(determinant(space)) || determinant(space)===0)return
      return {space,pivot:space.transformPoint(rotationCenter),initial:angle,targets:rotationTargets}
    }
    // A rigid turn is expressible with angle and position when the members'
    // rotation spaces differ only by similarity transforms, including mirrors.
    const commonParent=hierarchy.parents[first.id]
    const parent=rotationTargets.every(target=>hierarchy.parents[target.id]===commonParent)?containerWorld.get(commonParent):undefined
    const parentSpace=(parent?.inverse()??new DOMMatrix()).multiply(pixelsToSpace)
    const space=[parentSpace,first.rotationSpace].find(candidate=>{
      const toCanvas=candidate.inverse()
      return rotationTargets.every(target=>similarity(target.rotationSpace.multiply(toCanvas)))
    })
    if(!space)return
    const {x,y,width,height}=handleBounds
    return {space,pivot:space.transformPoint({x:x+width/2,y:y+height/2}),initial:0,targets:rotationTargets}
  }
  const rotationPlan=planRotation()
  const cornerGrips=[[-1,-1],[1,-1],[1,1],[-1,1]] as const
  const sourceCorners=sourceRotation?.angle!==undefined && sourceRotation.corners.length===4?sourceRotation.corners:undefined
  const orientedCorners=selectionIds.length===1 && (!aggregate || !resizeTargets.length)?sourceCorners??(
    selectedBox && singleFrame?cornerGrips.map(handle=>selectionGrip(selectedBox,handle,singleFrame)):
    backdropGrip && backdropFrame?cornerGrips.map(handle=>selectionGrip({x:0,y:0,...preview},handle,backdropFrame)):undefined):undefined
  const rotationCorners=orientedCorners??(handleBounds && cornerGrips.map(handle=>selectionGrip(handleBounds,handle)))
  function captureSnap(ids:readonly string[],handle?:Point,resizeAxes?:SnapScene["resizeAxes"]):SnapScene|undefined{
    if(!view.snapObjects && !view.snapGuides && !view.snapGrid && view.smartGuides===false)return
    const box=boundsForSelection(ids)
    if(!box)return
    const excluded=new Set(ids)
    for(const id of visualOrder)if(excluded.has(hierarchy.parents[id]))excluded.add(id)
    for(const id of ids)for(const parent of hierarchyAncestors(id,hierarchy.parents))excluded.add(parent)
    const objects:LayoutBox[]=[]
    for(const id of visualOrder){
      if(excluded.has(id) || hidden(id) || structuralContainer(id))continue
      const other=boundsForSelection([id])
      if(other)objects.push(other)
    }
    const direction=resizeAxes && {x:resizeAxes.handle.x*resizeAxes.x.x+resizeAxes.handle.y*resizeAxes.y.x,
      y:resizeAxes.handle.x*resizeAxes.x.y+resizeAxes.handle.y*resizeAxes.y.y}
    return {box,objects,handle,direction,resizeAxes,viewport:{x:0,y:0,...preview},
      origin:{x:logicalProjection.x.offset,y:0},units:{x:scaleX,y:scaleY},zoom}
  }
  function beginPointer(canvas:HTMLCanvasElement,event:Pick<PointerEvent,"pointerId"|"button"|"clientX"|"clientY">,owner?:string):PointerDelta{
    releasedPointer.current=undefined
    return {pointer:event.pointerId,button:event.button,startX:event.clientX,startY:event.clientY,dx:0,dy:0,
      viewport:viewportKey,revision,clientRect:canvas.getBoundingClientRect(),displayScale:window.devicePixelRatio,
      shared:geometryScope && owner?{design:geometryScope.design,owner}:undefined}
  }
  function captureMove(id:MovableElement):MoveMember{
    const image=authoredById.get(id)
    const projection=image?projectionFor(id):
      id===mainLogo?logoProjection:id===mainBackdrop?backdropProjection:captionProjection(id)
    const retained=linear(new DOMMatrix(hierarchy.frames[id]?[...hierarchy.frames[id]]:undefined))
    const toLocal=id===mainBackground?
      new DOMMatrix().scale(1/childUnit.x,1/childUnit.y).multiply(linear(contentFrame?.inverse()??new DOMMatrix())):
      retained.scale(1/projection.x.scale,1/projection.y.scale).multiply(linear(layerFrames.get(id)?.inverse()??new DOMMatrix()))
    return {id,start:basePosition(id),toLocal}
  }
  function currentPointer(gesture:Gesture){
    if(gesture.revision!==revision || gesture.viewport!==viewportKey || gesture.displayScale!==window.devicePixelRatio)return false
    const rect=surface.current?.getBoundingClientRect(),start=gesture.clientRect
    if(!rect)return false
    // Chromium can round the transformed rectangle differently as a pan translates it.
    if(gesture.kind==="pan")return Math.abs(rect.width-start.width)<0.01 && Math.abs(rect.height-start.height)<0.01
    if(rect.width!==start.width || rect.height!==start.height)return false
    if(rect.left!==start.left || rect.top!==start.top)return false
    const ids=gesture.kind==="selection-transform"?gesture.ids:gesture.kind==="image-resize"?[gesture.element]:gesture.selection?.ids??[gesture.kind]
    return ids.length===selectionIds.length && ids.every(id=>selectionIds.includes(id) && !locked(id))
  }
  function pointerGesture(gesture:Gesture,event:React.PointerEvent):Gesture{
    if(gesture.kind==="selection-transform" && gesture.handle==="rotate"){
      const events=event.nativeEvent.getCoalescedEvents?.()??[]
      const samples=[...events,event.nativeEvent].map(({clientX:x,clientY:y})=>{
        const screen={x,y}
        return {screen,local:gesture.clientToLocal.transformPoint(screen)}
      })
      const rotation=moveRotation(gesture.rotation,samples,event)
      return {...gesture,rotation,pastThreshold:rotation.phase==="rotating"}
    }
    const motion={x:event.clientX-gesture.startX,y:event.clientY-gesture.startY}
    const pastThreshold=gesture.pastThreshold || Math.max(Math.abs(motion.x),Math.abs(motion.y))>=3
    if("members" in gesture && gesture.kind!=="pan" && event.shiftKey)
      motion[Math.abs(motion.x)>=Math.abs(motion.y)?"y":"x"]=0
    const corner=event.shiftKey?gesture.cornerAxes:undefined
    let snap=gesture.snap
    if(snap && !snap.direction && corner){
      const {handle,x,y}=corner
      snap={...snap,resizeAxes:corner,direction:{x:x.x*handle.x+y.x*handle.y,y:x.y*handle.x+y.y*handle.y}}
    }
    const delta=snap && !event.altKey && pastThreshold?snapPointer(snap,motion,view):motion
    if("members" in gesture && gesture.kind!=="pan" && pastThreshold){
      const positions=movePositions(gesture.members,{
        x:delta.x*preview.width/gesture.clientRect.width,y:delta.y*preview.height/gesture.clientRect.height,
      })
      return {...gesture,dx:delta.x,dy:delta.y,pastThreshold,positions}
    }
    return {...gesture,dx:delta.x,dy:delta.y,pastThreshold,proportional:!!corner}
  }
  function publishPointer(gesture:Gesture,released=false){
    if(gesture.kind==="image-resize"){
      const box=resizeBox(gesture)
      previewImageResize(gesture.revision,gesture.element,box,gesture.shared)
      setDrag(released?{...gesture,releasedBox:box}:gesture)
      return
    }
    if(gesture.kind==="selection-transform" && gesture.handle==="rotate")rotationDraft.current=gesture
    setDrag(gesture)
    if(gesture.kind==="pan")return
    if(gesture.kind!=="selection-transform"){
      const roots=gesture.selection?.roots??[gesture.kind]
      previewMotion(gesture.revision,Object.fromEntries(roots.map(id=>[id,position(id,gesture)])),gesture.shared)
      return
    }
    if(!gesture.pastThreshold){previewTransform(gesture.revision);return}
    const command=transformAt(gesture),fields:FieldValues={}
    if(released && gesture.handle==="rotate"){
      const source=gesture.plan.source
      const changed=source?"rotation" in command.transforms[source] && command.transforms[source].rotation!==gesture.plan.initial:
        gesture.targets.some(target=>{
          const value=command.transforms[target.id]
          return "x" in value && (value.x!==target.position.x || value.y!==target.position.y || "rotation" in value && value.rotation!==target.angle)
        })
      if(!changed)return
    }
    for(const [id,edit] of Object.entries(command.transforms)){
      if(!("x" in edit)){
        fields[id]={"transform.rotation":edit.rotation}
        continue
      }
      const {position:origin,placement}=gesture.targets.find(target=>target.id===id)!
      const explicit=placement===PlacementMode.Automatic && (origin.x!==edit.x || origin.y!==edit.y)
      fields[id]={...(explicit && {"layout.placement":PlacementMode.Explicit}),"layout.x":edit.x,"layout.y":edit.y,...("rotation" in edit?
        {"transform.rotation":edit.rotation}:{"layout.width":edit.width,"layout.height":edit.height})}
    }
    previewTransform(gesture.revision,fields,gesture.shared)
    return command
  }
  function beginTransform(event:React.PointerEvent,handle:ResizeHandle,targets:TransformTarget[]){
    const canvas=surface.current
    const box=groupBounds
    if(!canvas || !box || !targets.length || !canBeginPointer(event) || event.button!==0)return
    event.preventDefault()
    canvas.focus()
    canvas.setPointerCapture(event.pointerId)
    holdCursor(event,"resize",resizeCursorFor(handle,true))
    clickHit.current=null;firstClick.current=null
    const rect=canvas.getBoundingClientRect()
    const pointerToLocal=linear(gripSpace).scale(preview.width/rect.width,preview.height/rect.height)
    const corner=gripSpace.transformPoint(box)
    const [hx,hy]=handle
    const axes={x:{x:box.width,y:0},y:{x:0,y:box.height},handle:{x:hx,y:hy}}
    const constrained=!hx || !hy || targets.some(t=>t.uniform)
    const snap=captureSnap(selectionIds,selectionGrip(box,handle),constrained?axes:undefined)
    setDrag({...beginPointer(canvas,event,selected),kind:"selection-transform",handle,targets,snap,cornerAxes:hx && hy?axes:undefined,ids:[...selectionIds],
      box:{x:corner.x,y:corner.y,width:box.width/gripUnits.x,height:box.height/gripUnits.y},pointerToLocal,pixelScale:gripUnits})
  }
  function arrangementMembers():ArrangementMember[]|string{
    if(interactionPreview)return "Turn off Interaction Preview to arrange elements."
    if(drag || marquee || held.current || pendingKeys.length)return "Finish the active gesture first."
    if(selectionIds.length<2)return "Select at least two movable elements."
    const members:ArrangementMember[]=[]
    for(const id of selectionIds){
      if(!movable(id))return "Select elements with editable positions."
      if(locked(id))return "Unlock the selected elements and their parents."
      if(!hierarchy.available.includes(id) && id!==mainBackground)return "Select elements with editable positions."
      if(hidden(id))return "Show the selected elements in Design."
      if(arranging?.origins.has(id))return "Choose freely positioned elements outside an automatic stack."
      const parents=id===mainBackground?[mainBackdrop,...hierarchyAncestors(mainBackdrop,hierarchy.parents)]:hierarchyAncestors(id,hierarchy.parents)
      if(parents.some(parent=>selectionIds.includes(parent)))return "Select either a parent or its descendants."
      if(members.length && (hierarchy.parents[id]??mainBackdrop)!==(hierarchy.parents[members[0].id]??mainBackdrop))
        return "Select elements in the same visual parent."
      // An empty structural group's screen-sized picking handle is editor chrome.
      if(structuralContainer(id) && !hierarchy.children[id]?.length && !fixedContainer(id))
        return "Give the empty group a fixed layout size before arranging it."
      const box=boundsForSelection([id])
      if(!box || box.width<=0 || box.height<=0)return "Each selected element needs measured layout bounds."
      const toLocal=captureMove(id).toLocal.scale(scaleX,scaleY)
      const fields=elementNumbers(id)
      const typography=rowsByOwner.get(id)?.presentation?.paint.typography??headingLayers.get(id)?.typography
      members.push({id,order:hierarchy.preorder.indexOf(id),position:basePosition(id),toLocal,
        bounds:{x:(box.x-logicalProjection.x.offset)/scaleX,y:box.y/scaleY,width:box.width/scaleX,height:box.height/scaleY},
        limits:{x:fields["layout.x"],y:fields["layout.y"]},positionDependentWrap:!!typography && typography.wrapping!==TextWrap.NoWrap &&
          typography.align!==TextAlign.Center && extent(id)?.sizing===SizingMode.Content})
    }
    return members
  }
  const members=arrangementMembers()
  function arrangementPlan(command:Arrangement):ArrangementPlan{
    if(typeof members==="string")return {reason:members}
    const plan=arrangeSelection(command,members)
    if(!plan.changed || !plan.moves)return plan
    // A stock automatic successor can follow a changed predecessor even when
    // the requested move leaves the successor at its old point.
    const proposed={...containerFields}
    for(const member of members){
      const target=plan.moves[member.id].position,was=member.position
      if(!mainMenuInteractionOwner(member.id) || target.x===was.x && target.y===was.y)continue
      proposed[member.id]={...containerFields[member.id],"layout.x":target.x,"layout.y":target.y,"layout.placement":PlacementMode.Explicit}
    }
    for(const id of hierarchy.movable){
      if(!movable(id) || !mainMenuInteractionOwner(id))continue
      const wanted=plan.moves[id]?.position??mainMenuGeometry(id,containerFields,containerOriginals,hierarchy)
      const actual=mainMenuGeometry(id,proposed,containerOriginals,hierarchy)
      if(Math.abs(actual.x-wanted.x)>1e-7 || Math.abs(actual.y-wanted.y)>1e-7)
        return {reason:"Set the dependent menu row to Explicit placement before arranging these elements."}
    }
    return plan
  }
  const restrictions:ArrangementRestrictions={}
  for(const command of arrangementCommands){
    const reason=arrangementPlan(command).reason
    if(reason)restrictions[command]=reason
  }
  const restrictionKey=JSON.stringify(restrictions)
  useLayoutEffect(()=>onArrangementRestrictions(restrictions),[restrictionKey,onArrangementRestrictions])
  useImperativeHandle(arrangementControls,()=>({run(command){
    if(committing.current || held.current)return
    const plan=arrangementPlan(command)
    if(!plan.moves || !plan.changed)return
    committing.current=true
    void moveSelection(selectionIds,plan.moves,revision).finally(()=>{committing.current=false})
  }}))
  function alignmentGuides(){
    if(interactionPreview || view.smartGuides===false || !drag?.pastThreshold || drag.kind==="pan")return []
    const moving=groupBounds??boundsForSelection(selectionIds)
    if(!moving)return []
    const selectedOwners=new Set(selectionIds)
    for(const id of visualOrder)if(selectedOwners.has(hierarchy.parents[id]))selectedOwners.add(id)
    const references=[{x:0,y:0,width:preview.width,height:preview.height}]
    for(const owner of visualOrder){
      if(selectedOwners.has(owner) || structuralContainer(owner))continue
      const box=boundsForSelection([owner])
      if(box)references.push(box)
    }
    const guides:{axis:"x"|"y";box:LayoutBox}[]=[]
    const line=1/zoom
    for(const axis of ["x","y"] as const){
      const extent=axis==="x"?"width":"height"
      const cross=axis==="x"?"y":"x",span=axis==="x"?"height":"width"
      let nearest=0.51/zoom
      let guide:LayoutBox|undefined
      for(const reference of references){
        for(const factor of [0,0.5,1])for(const other of [0,0.5,1]){
          const coordinate=moving[axis]+moving[extent]*factor
          const gap=Math.abs(coordinate-reference[axis]-reference[extent]*other)
          if(gap>=nearest)continue
          nearest=gap
          const start=Math.min(reference[cross],moving[cross])
          const length=Math.max(reference[cross]+reference[span],moving[cross]+moving[span])-start
          guide=axis==="x"?{x:coordinate-line/2,y:start,width:line,height:length}:
            {x:start,y:coordinate-line/2,width:length,height:line}
        }
      }
      if(guide)guides.push({axis,box:guide})
    }
    return guides
  }
  function spacingFeedback(){
    if(!drag?.snap || view.smartGuides===false || interactionPreview ||
        !drag.pastThreshold)return
    const moving=boundsForSelection(selectionIds)
    if(!moving)return
    return (["x","y"] as const).flatMap(axis=>{
      const gaps=neighboringGaps(moving,drag.snap!.objects,axis)
      if(!gaps)return []
      const horizontal=axis==="x",extent=horizontal?moving.width:moving.height
      const cross=horizontal?moving.y+moving.height/2:moving.x+moving.width/2
      const equal=Math.abs(gaps.leading-gaps.trailing)*zoom<=1
      return (["leading","trailing"] as const).map(side=>{
        const length=gaps[side],start=side==="leading"?gaps.before:moving[axis]+extent
        if(length*zoom<8)return null
        const style=horizontal?overlay("",start,cross,length,0):overlay("",cross,start,0,length)
        return <span key={axis+side} aria-hidden="true" data-spacing={equal?"equal":"distance"}
          className={`absolute pointer-events-none flex items-center justify-center ${horizontal?"border-t":"border-l"} ${equal?"border-primary":"border-ring border-dashed"}`}
          style={style}><span className="whitespace-nowrap bg-background px-1 text-xs text-foreground">
            {formatStudioNumber(length/drag.snap!.units[axis])} px
          </span></span>
      })
    })
  }
  const resizingOwner=drag?.kind==="selection-transform" && drag.handle!=="rotate" && drag.ids.length===1 &&
    drag.ids[0]===drag.targets[0]?.id?drag.targets[0].id:undefined
  const displayedSize=drag?.kind==="selection-transform" && drag.handle!=="rotate" && groupBounds?
    resizingOwner?(arranging?.sizes.get(resizingOwner)??extent(resizingOwner)):
      {width:groupBounds.width/gripUnits.x,height:groupBounds.height/gripUnits.y}:resized
  const hitFor=(row:DesignTextRow)=>{
    const settings=hitSettings(row.id)
    const top=settings.mode===HitArea.Source?0:row.button?.top??row.presentation?.top??0
    return mainMenuHitRegion({x:row.x,y:row.y+top},row.button?.layout??row.presentation?.box??extent(row.id),settings,lineHeight,textAlignment(row))
  }
  // Pixel-space boxes already include the viewport projection. Insets follow the
  // owner's local axes before its matrix and enclosing Container transforms.
  function visualHit(id:MovableElement){
    const box=visualBoxes.get(id)
    if(!box)return null
    const settings=hitSettings(id)
    const region=mainMenuHitRegion({x:box.x/scaleX,y:box.y/scaleY},
      {width:box.width/scaleX,height:box.height/scaleY},settings,lineHeight,0)
    if(!region)return null
    const frame=(layerFrames.get(id)??new DOMMatrix()).multiply(box.matrix??new DOMMatrix())
    return {region,frame}
  }
  const selectedInsets=hasHitArea(selected) && movable(selected) && hitSettings(selected).mode===HitArea.Insets
  const insetRegion=selectedInsets && selectedRow?.button?hitFor(selectedRow):null
  const visualInset=selectedInsets && !selectedRow?.button?visualHit(selected):null
  const visualInsetStyle=visualInset && (()=>{
    const {frame,region}=visualInset
    const width=(region.right-region.left)*scaleX,height=(region.bottom-region.top)*scaleY
    const center=frame.transformPoint({x:region.left*scaleX+width/2,y:region.top*scaleY+height/2})
    return overlay("",center.x-width/2,center.y-height/2,width,height,linear(frame))
  })()
  const space=useRef(false)
  const clickHit=useRef<MovableElement|null>(null)
  const firstClick=useRef<MovableElement|null>(null)
  const releasedPointer=useRef<number|undefined>(undefined)
  const cursorOwner=useRef<{pointer:number;cursor:CanvasCursor}>(undefined)
  const cursorPointer=useRef<CanvasPointer>(undefined)
  const cursorRefresh=useRef<()=>void>(undefined)
  const canvasInteraction=useRef<{
    resolve:(event:CanvasPointer,target:Element|null)=>CanvasCursor|undefined
    start:(event:PointerEvent,cursor:CanvasCursor)=>void
  }>(undefined)
  function canBeginPointer(event:Pick<CanvasPointer,"isPrimary">){
    return event.isPrimary && !drag && !rotationDraft.current && !marquee &&
      !committing.current && !held.current && !pendingKeys.length
  }
  function holdCursor({pointerId,pointerType}:Pick<PointerEvent,"pointerId"|"pointerType">,mode:string,value:string){
    if(pointerType==="touch")return
    cursorOwner.current={pointer:pointerId,cursor:{mode,value}}
    cursorRefresh.current?.()
  }
  function resizeCursorFor(handle:ResizeHandle,group:boolean){
    const [x,y]=handle
    const vector=group?{x,y}:selectionAxes.transformPoint({x,y})
    const rect=surface.current?.getBoundingClientRect()
    return resizeCursor(rect?{x:vector.x*rect.width/preview.width,y:vector.y*rect.height/preview.height}:vector)
  }
  function resolveCanvasPress(event:CanvasPointer,hit=hitTest(event.clientX,event.clientY)):CanvasPress{
    if(interactionPreview)return {mode:"preview",hit}
    const point=canvasPoint(event.clientX,event.clientY)
    if(event.altKey)return {mode:"cycle"}
    if(event.ctrlKey && hit)return {mode:"add",hit}
    if(event.shiftKey || event.ctrlKey)return {mode:"marquee",add:true}
    const group=groupBounds && !inspectSource && (selectionIds.length>1 || structuralContainer(selected)) && movable(selected) &&
      point.x>=groupBounds.x && point.x<=groupBounds.x+groupBounds.width &&
      point.y>=groupBounds.y && point.y<=groupBounds.y+groupBounds.height
    const id=group?selected:hit
    if(id && movable(id) && !locked(id)){
      const selection=movementSelection(id)
      if(selection!==null){
        const members=(selection?.roots??[id]).map(captureMove)
        if(members.every(({toLocal})=>[toLocal.a,toLocal.b,toLocal.c,toLocal.d].every(Number.isFinite)))
          return {mode:"move",id,hit:group?null:hit,selection,members}
      }
    }
    if(group || hit)return {mode:"select",hit:group?null:hit}
    return {mode:"marquee",add:false}
  }
  function startPan(canvas:HTMLCanvasElement,event:Pick<PointerEvent,"pointerId"|"pointerType"|"button"|"clientX"|"clientY">){
    canvas.focus()
    canvas.setPointerCapture(event.pointerId)
    holdCursor(event,"pan","grabbing")
    clickHit.current=null;firstClick.current=null
    setDrag({...beginPointer(canvas,event),kind:"pan",members:[]})
  }
  useLayoutEffect(()=>{
    canvasInteraction.current={
      resolve(event,target){
        if(!canBeginPointer(event) || view.tool==="pan" || contextTarget || presetGesture)return
        const grip=target?.closest<HTMLElement>("[data-resize-handle]")
        const onSurface=target?.matches("canvas.design-surface, .viewport")
        if(!grip && !onSurface)return
        if(event.button===1 || space.current)return {mode:"pan",value:"grab"}
        if(grip){
          const handle=resizeHandles.find(handle=>handle.join(",")===grip.dataset.resizeHandle)
          if(handle)return {mode:"resize",value:resizeCursorFor(handle,!!groupBounds)}
        }
        if(rotationPlan && rotationCorners && !interactionPreview && !event.ctrlKey && !event.metaKey && event.pointerType!=="touch"){
          const rect=surface.current?.getBoundingClientRect()
          if(rect?.width && rect.height){
            const corners=rotationCorners.map(({x,y})=>({x:rect.left+x*rect.width/preview.width,y:rect.top+y*rect.height/preview.height}))
            const index=rotationCornerAt({x:event.clientX,y:event.clientY},corners)
            if(index!==null)return {mode:"rotate",value:rotationCursor(corners,index)}
          }
        }
        const direct=target===surface.current
        if(!direct && !target?.hasAttribute("data-authored-pointer-delegate"))return
        const hit=hitTest(event.clientX,event.clientY)
        if(!direct && !hit)return
        const press=resolveCanvasPress(event,hit)
        if(press.mode==="move")return {mode:"move",value:"move"}
        if(press.mode==="preview" && press.hit && canActivate(press.hit))return {mode:"preview",value:"pointer"}
        if(press.mode==="marquee" && press.add)return {mode:"marquee",value:"crosshair"}
        return {mode:"select",value:"default"}
      },
      start(event,cursor){
        const canvas=surface.current
        if(!canvas || !canBeginPointer(event))return
        if(cursor.mode==="pan"){
          startPan(canvas,event)
        }else if(rotationPlan){
          canvas.focus()
          const base=beginPointer(canvas,event,selected)
          const rect=base.clientRect,sx=preview.width/rect.width,sy=preview.height/rect.height
          const clientToCanvas=new DOMMatrix([sx,0,0,sy,-rect.left*sx,-rect.top*sy])
          const clientToLocal=rotationPlan.space.multiply(clientToCanvas)
          const screen={x:event.clientX,y:event.clientY}
          const pivotScreen=clientToLocal.inverse().transformPoint(rotationPlan.pivot)
          const rotation=beginRotation({pivotLocal:rotationPlan.pivot,pivotScreen,initialRotation:rotationPlan.initial},
            {screen,local:clientToLocal.transformPoint(screen)})
          const draft:ActiveRotation={...base,kind:"selection-transform",ids:[...selectionIds],targets:rotationPlan.targets,
            handle:"rotate",plan:rotationPlan,clientToLocal,rotation}
          canvas.setPointerCapture(event.pointerId)
          holdCursor(event,cursor.mode,cursor.value)
          clickHit.current=null;firstClick.current=null
          rotationDraft.current=draft
          setDrag(draft)
        }else return
        event.preventDefault()
        event.stopPropagation()
      },
    }
    cursorRefresh.current?.()
  })
  useLayoutEffect(()=>{
    const host=surface.current?.closest<HTMLElement>(".viewport")
    if(!host)return
    let previous:CanvasCursor|undefined
    function apply(cursor:CanvasCursor|undefined){
      if(previous?.mode===cursor?.mode && previous?.value===cursor?.value)return
      previous=cursor
      if(cursor){
        host!.dataset.canvasInteraction=cursor.mode
        host!.style.setProperty("--design-cursor",cursor.value)
      }else{
        delete host!.dataset.canvasInteraction
        host!.style.removeProperty("--design-cursor")
      }
    }
    function refresh(){
      const held=cursorOwner.current?.cursor
      setActiveDesignCursor(host!,held?.value)
      if(held){apply(held);return}
      const point=cursorPointer.current
      const target=point && document.elementFromPoint(point.clientX,point.clientY)
      apply(point && target && host!.contains(target)?canvasInteraction.current?.resolve(point,target):undefined)
    }
    function remember(event:PointerEvent,button=event.button){
      if(!event.isPrimary || event.pointerType==="touch")return
      const {clientX,clientY,isPrimary,pointerType,altKey,ctrlKey,metaKey,shiftKey}=event
      cursorPointer.current={clientX,clientY,isPrimary,button,pointerType,altKey,ctrlKey,metaKey,shiftKey}
      refresh()
    }
    function move(event:PointerEvent){remember(event,-1)}
    function leave(){
      if(!cursorOwner.current)cursorPointer.current=undefined
      refresh()
    }
    function down(event:PointerEvent){
      const target=event.target instanceof Element?event.target:null
      const cursor=canvasInteraction.current?.resolve(event,target)
      if((cursor?.mode==="rotate" && event.button===0 || cursor?.mode==="pan" && (event.button===0 || event.button===1)))
        canvasInteraction.current?.start(event,cursor)
      remember(event,-1)
    }
    function up(event:PointerEvent){
      remember(event,-1)
    }
    function modifiers(event:KeyboardEvent){
      if(!cursorPointer.current)return
      const {altKey,ctrlKey,metaKey,shiftKey}=event
      Object.assign(cursorPointer.current,{altKey,ctrlKey,metaKey,shiftKey})
      refresh()
    }
    cursorRefresh.current=refresh
    host.addEventListener("pointerover",move,true)
    host.addEventListener("pointermove",move,true)
    host.addEventListener("pointerdown",down,true)
    host.addEventListener("pointerup",up,true)
    host.addEventListener("pointerleave",leave)
    window.addEventListener("keydown",modifiers)
    window.addEventListener("keyup",modifiers)
    return ()=>{
      cursorRefresh.current=undefined
      cursorPointer.current=undefined
      host.removeEventListener("pointerover",move,true)
      host.removeEventListener("pointermove",move,true)
      host.removeEventListener("pointerdown",down,true)
      host.removeEventListener("pointerup",up,true)
      host.removeEventListener("pointerleave",leave)
      window.removeEventListener("keydown",modifiers)
      window.removeEventListener("keyup",modifiers)
      setActiveDesignCursor(host)
      apply(undefined)
    }
  },[surface,!!error])
  function updateRotationModifiers(event:React.KeyboardEvent){
    const draft=rotationDraft.current
    if(!draft || event.key!=="Alt" && event.key!=="Shift")return false
    event.preventDefault()
    if(!committing.current && currentPointer(draft))publishPointer({...draft,rotation:setRotationModifiers(draft.rotation,event)})
    return true
  }
  function cancelInput(){
    const pending=press.current
    const pointer=rotationDraft.current?.pointer??pointerDraft?.pointer??marquee?.pointer??(pending && "pointer" in pending?pending.pointer:undefined)
    const canvas=surface.current
    if(pointer!==undefined && canvas?.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)
    space.current=false
    clickHit.current=null
    firstClick.current=null
    // Once released, the final draft belongs to the pending transaction.
    if(!committing.current)clearDrag()
    clearKeys()
    clearPress()
    setHovered(undefined)
    cursorOwner.current=undefined
    cursorRefresh.current?.()
  }
  const cancelOnBlur=useRef(cancelInput)
  useLayoutEffect(()=>{cancelOnBlur.current=cancelInput})
  useEffect(()=>{
    const blur=()=>{
      cursorPointer.current=undefined
      cancelOnBlur.current()
    }
    window.addEventListener("blur",blur)
    return ()=>window.removeEventListener("blur",blur)
  },[])
  useLayoutEffect(()=>{
    if(pointerDraft && !committing.current && (error || !currentPointer(pointerDraft)))cancelInput()
    if(marquee && (error || interactionPreview || revision!==marquee.revision || viewportKey!==marquee.viewport))cancelInput()
    const burst=held.current
    if(burst && (burst.viewport!==viewportKey || selected!==burst.element || locked(selected) ||
        burst.selection && (burst.selection.revision!==revision || burst.selection.ids.length!==selectionIds.length ||
          !burst.selection.ids.every(id=>selectionIds.includes(id)))))cancelInput()
  },[pointerDraft,marquee,interactionPreview,revision,viewportKey,selectionIds,error])
  function canvasPoint(clientX:number,clientY:number){
    const bounds=surface.current!.getBoundingClientRect()
    return {x:(clientX-bounds.left)*preview.width/bounds.width,y:(clientY-bounds.top)*preview.height/bounds.height}
  }
  function presetPosition(event:React.DragEvent,gesture:PresetGesture){
    const canvas=surface.current
    if(gesture.consumed || !canvas || canvas!==gesture.surface || placementViewport(canvas)!==gesture.viewport ||
        !event.dataTransfer.types.includes(presetDragFormat))return
    const pixels=canvasPoint(event.clientX,event.clientY)
    if(pixels.x<0 || pixels.x>=preview.width || pixels.y<0 || pixels.y>=preview.height)return
    const {parent,preset}=gesture
    const container=parent!==hierarchy.parent
    const world=containerWorld.get(parent)
    if(!world || container && hidden(parent))return
    const local=world.inverse().transformPoint(pixelsToSpace.transformPoint(pixels))
    if(container){
      const ctx=canvas.getContext("2d")
      if(descendantClips.get(parent)?.some(clip=>!ctx?.isPointInPath(clip,pixels.x,pixels.y)))return
      const bounds=arranging?.bounds.get(parent)??{x:0,y:0,...authoredById.get(parent)?.size}
      if(bounds.width && (local.x<bounds.x || local.x>=bounds.x+bounds.width) ||
          bounds.height && (local.y<bounds.y || local.y>=bounds.y+bounds.height))return
    }
    const modes=readLayoutConstraints({[layoutConstraintX]:gesture.constraintX,[layoutConstraintY]:gesture.constraintY})
    const parentExtent=container?arranging?.sizes.get(parent)??authoredById.get(parent)?.size:preview
    const original=container?containerOriginals[parent]:undefined
    if(!parentExtent)return
    const reference=original?{width:original["layout.width"],height:original["layout.height"]}:referenceFrame
    const point=container?local:pixels
    const position={x:unresolveConstraintAxis({start:point.x,extent:0},reference.width,parentExtent.width,modes.horizontal).start,
      y:unresolveConstraintAxis({start:point.y,extent:0},reference.height,parentExtent.height,modes.vertical).start}
    for(const axis of ["x","y"] as const){
      const domain=presetNumbers[preset]["layout."+axis]
      if(!Number.isFinite(position[axis]) || position[axis]<domain.min || position[axis]>domain.max)return
    }
    return {position,pixels}
  }
  function selectionRegion(owner:string,parts:Record<string,SourceOutline>,includeBackdrop=false,paintedCaption=true):SelectionRegion|undefined{
    if(hidden(owner))return
    const outline=parts[owner],box=visualBoxes.get(owner)
    if(structuralContainer(owner) && !fixedContainer(owner))return
    const path=new Path2D(),clips=ownerClips.get(owner)??[]
    if(owner===mainBackdrop && includeBackdrop && drawableBackdrop && backdrop.groupOpacity>0){
      const area=new Path2D()
      area.rect(0,0,preview.width,preview.height)
      path.addPath(area,backdropFrame??new DOMMatrix())
      const bounds=outerBounds(owner)
      if(bounds)return {owner,path,clips,bounds}
    }
    if(outline){
      const [first,...rest]=outline.points
      path.moveTo(...first)
      for(const point of rest)path.lineTo(...point)
      path.closePath()
      return {owner,path,clips,bounds:outline.box}
    }
    if(paintedCaption && (rowsByOwner.has(owner) || movable(owner) && headingLayers.has(owner))){
      const ink=captionInk[owner]
      if(!ink)return
      const bounds={x:ink.left,y:ink.top,width:ink.right-ink.left,height:ink.bottom-ink.top}
      path.rect(bounds.x,bounds.y,bounds.width,bounds.height)
      return {owner,path,bounds,clips,rectangular:true}
    }
    if(!box || box.width<=0 || box.height<=0)return
    const shape=new Path2D()
    shape.rect(box.x,box.y,box.width,box.height)
    const frame=layerFrames.get(owner)??new DOMMatrix()
    const matrix=box.matrix?frame.multiply(box.matrix):frame
    path.addPath(shape,matrix)
    const rectangular=matrix.is2D && matrix.b===0 && matrix.c===0
    return {owner,path,clips,bounds:projectSelectionBox(box,matrix),rectangular}
  }
  const clipCandidates=declaredFocus.filter(id=>ownerClips.has(id))
  // A hover or inspector redraw can reuse the mask result until a shape, clip or viewport changes.
  const clipKey=JSON.stringify(clipCandidates.map(id=>{
    const b=visualBoxes.get(id)
    return [id,b && [b.x,b.y,b.width,b.height,b.matrix?.toString()],layerFrames.get(id)?.toString(),
      ownerClips.get(id)!.map(path=>clipShapes.get(path))]
  }))
  useLayoutEffect(()=>{
    const regions=clipCandidates.flatMap(id=>{
      const region=selectionRegion(id,{},false,false)
      return region?[region]:[]
    })
    const visible=new Set(marqueeOwners({x:0,y:0,...preview},regions,preview))
    const excluded=clipCandidates.filter(id=>!visible.has(id))
    inspectFocusClips(excluded)
  },[identity,clipKey,preview.width,preview.height,inspectFocusClips])
  function* selectionRegions(cycle=false){
    const painted=paintedParts.current
    for(const owner of visualOrder){
      const region=selectionRegion(owner,painted,cycle)
      if(region)yield region
      // A full-screen background is available from Elements and overlap cycling.
      // Its visible owned parts participate when inspecting the source group.
      const parts=hierarchy.parts[owner]??[]
      if(cycle || inspectSource && selectionIds.some(id=>id===owner || parts.includes(id))){
        for(const part of parts){
          const region=selectionRegion(part,painted)
          if(region && (cycle || part!==mainBackground))yield region
        }
      }
    }
  }
  function cycleAt(point:Point){
    const ctx=surface.current?.getContext("2d")
    if(!ctx)return
    const hits=[...selectionRegions(true)].reverse().filter(({path,clips})=>ctx.isPointInPath(path,point.x,point.y) &&
      clips.every(clip=>ctx.isPointInPath(clip,point.x,point.y))).map(region=>region.owner)
    if(hits.length)selectMany([hits[(hits.indexOf(selected)+1)%hits.length]])
  }
  function hitTest(clientX:number,clientY:number) {
    const canvas=surface.current
    if(!canvas || canvas.dataset.drawn!=="true") return null
    const bounds=canvas.getBoundingClientRect()
    const px=(clientX-bounds.x)*preview.width/bounds.width
    const py=(clientY-bounds.y)*preview.height/bounds.height
    if(px<0 || px>=preview.width || py<0 || py>=preview.height)return null
    const viewportPoint={x:px,y:py}
    const context=canvas.getContext("2d")
    for(const id of [...visualOrder].reverse()){
      if(hidden(id))continue
      if(ownerClips.get(id)?.some(clip=>!context?.isPointInPath(clip,px,py)))continue
      const parts=hierarchy.parts[id]
      if(!interactionPreview && inspectSource && context && parts && selectionIds.some(owner=>owner===id || parts.includes(owner))){
        for(const part of [...parts].reverse()){
          if(part===mainBackground && !selectionIds.includes(part))continue
          const region=selectionRegion(part,paintedParts.current)
          if(region && context.isPointInPath(region.path,px,py))return part
        }
      }
      const row=rowsByOwner.get(id)
      if(interactionPreview && !row?.button){
        if(!movable(id) || !canActivate(id))continue
        const hit=visualHit(id)
        if(hit){
          const local=hit.frame.inverse().transformPoint(viewportPoint)
          if(containsRowPoint(hit.region,{x:local.x/scaleX,y:local.y/scaleY}))return id
        }
        continue
      }
      const frame=row && hitSettings(row.id).mode===HitArea.Source?layerFrames.get(id):captionFrame(id)
      const localPoint=frame?.inverse().transformPoint(viewportPoint)??viewportPoint
      const point={x:320+(localPoint.x-preview.width/2)/scaleX,y:localPoint.y/scaleY}
      if(!interactionPreview && (row || movable(id) && headingLayers.has(id))){
        if(movable(id) && containsInk(captionInk[id],px,py))return id
        continue
      }
      if(row){
        const region=hitFor(row)
        if((!interactionPreview || canActivate(row.id)) && region && containsRowPoint(region,point))return row.id
      }
      if(interactionPreview && !canActivate(id))continue
      if(id===mainBackdrop && selectionIds.includes(mainBackground) && backgroundBox && backdrop.groupOpacity>0 &&
        backdrop.imageOpacity>0 && imageLayouts.background.visible!==false && (!backdrop.sample?.startup || backdrop.sample.alpha>0)){
        const local=contentFrame?.inverse().transformPoint(viewportPoint)??viewportPoint
        if(visibleOverflow || local.x>=0 && local.y>=0 && local.x<preview.width && local.y<preview.height){
          const pose=imageRectMatrix(backgroundBox,backgroundBox,imageExtent,imageLayouts.background.transform)
          const point=pose?.inverse().transformPoint(local)??local
          if(point.x>=backgroundBox.x && point.y>=backgroundBox.y && point.x<backgroundBox.x+backgroundBox.width &&
            point.y<backgroundBox.y+backgroundBox.height)return mainBackground
        }
      }
      if(id===mainBackdrop && drawableBackdrop && selectionIds.includes(id) && backdrop.groupOpacity>0){
        const point=backdropFrame?.inverse().transformPoint(viewportPoint)??viewportPoint
        if(point.x>=0 && point.y>=0 && point.x<preview.width && point.y<preview.height)return mainBackdrop
      }
      if(id===mainLogo && logoVisible){
        const [l,t,r,b]=logoRect.current
        const local=logoInverse.current?.transformPoint(localPoint)??localPoint
        if(local.x>=l && local.x<=r && local.y>=t && local.y<=b && r>l && b>t)return mainLogo
      }
      const headingBounds=movable(id)?headingLayers.get(id)?.headingBounds:undefined
      if(movable(id) && (backdrop.sample?.alpha??255)>0 && headingBounds && localPoint.x>=headingBounds.left &&
        localPoint.y>=headingBounds.top && localPoint.x<headingBounds.left+headingBounds.width && localPoint.y<headingBounds.top+headingBounds.height)return id
      const layer=projectedImages.find(layer=>layer.image.id===id)
      if(layer && layer.image.layout.visible!==false){
        const {image,origin,destination,size}=layer
        const local=imageRectMatrix(origin,destination,size,image.layout.transform)?.inverse().transformPoint(localPoint)??localPoint
        if(destination.width>0 && destination.height>0 && local.x>=origin.x && local.y>=origin.y &&
          local.x<=origin.x+destination.width && local.y<=origin.y+destination.height)return image.id
      }
    }
    return null
  }
  useEffect(()=>{
    let active=true
    let animationFrame=0
    async function paint() {
      if(previousScreen && (backdrop.sample?.alpha??255)<255 && Object.values(previousTypography).some(style=>style.pending))return
      const {presenter,raster,drawText,generation}=await designResources(identity)
      if (!active || !surface.current || !detailSurface.current) return
      const background=raster(images.background), logo=raster(images.logo)
      const canvas=surface.current
      // The detail canvas samples this surface on each paint. Preserve its rendering path across reads.
      const ctx=canvas.getContext("2d",{willReadFrequently:false})
      if (!ctx) throw Error("The Design canvas could not initialize")
      const {width,height}=canvas
      const shapes:Record<string,SourceOutline>={}
      const inks:Record<string,InkBounds>={}
      const observeInk=(owner:string)=>(ink:InkBounds)=>{inks[owner]=ink}
      const observe:ObserveShape=(owner,points,unit,angle)=>{
        const ownerFrame=hierarchy.parts[mainBackdrop]?.includes(owner)?contentFrame:undefined
        const shape=sourceOutline(points,width,height,unit,angle,ownerFrame,!visibleOverflow)
        if(shape)shapes[owner]=shape
      }
      const layers=new Map<string,(ctx:CanvasRenderingContext2D,detail?:TextDetail)=>void>()
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      ctx.clearRect(0,0,width,height)
      layers.set(mainBackdrop,(ctx,detail)=>{
        if(!paintsBackdrop)return
        if(backdropGroup){
          const groupContext=backdropGroup.getContext("2d")
          if(!groupContext)throw Error("The Design backdrop could not initialize")
          paintMenuBackdrop(groupContext,presenter,background,backdrop,imageLayouts.background,raster,backdrop.groupOpacity>0?observe:undefined,backgroundBox,undefined,imageExtent)
          // Preserve the source pixels inside the transformed content rectangle.
          // Draw outside it in viewport space so even large authored offsets
          // require only one viewport-sized surface.
          const spill=spillSurface?.getContext("2d")
          if(spill && contentFrame){
            spill.clearRect(0,0,width,height)
            const outer=new Path2D(),inner=new Path2D()
            outer.rect(0,0,width,height);inner.rect(0,0,width,height)
            outer.addPath(inner,contentFrame)
            spill.save()
            spill.clip(outer,"evenodd")
            paintMenuBackdrop(spill,presenter,background,backdrop,imageLayouts.background,raster,undefined,backgroundBox,contentFrame,imageExtent)
            spill.restore()
            spill.save()
            if(backdrop.groupOpacity!==1){
              // Fade the composited exterior draws together. Apply the same
              // opacity while sampling the canonical interior as in Clip mode.
              spill.globalAlpha=backdrop.groupOpacity
              spill.globalCompositeOperation="destination-in"
              spill.fillStyle="#fff"
              spill.fillRect(0,0,width,height)
              spill.globalCompositeOperation="source-over"
            }
            spill.setTransform(contentFrame)
            spill.drawImage(backdropGroup,0,0)
            spill.restore()
          }
          for(const target of detail?[ctx,detail.context]:[ctx]){
            target.save()
            target.globalAlpha=spill?1:backdrop.groupOpacity
            if(!spill && contentFrame)target.transform(contentFrame.a,contentFrame.b,contentFrame.c,contentFrame.d,contentFrame.e,contentFrame.f)
            target.drawImage(spill?.canvas??backdropGroup,0,0)
            target.restore()
          }
        }else{
          paintMenuBackdrop(ctx,presenter,background,backdrop,imageLayouts.background,raster,backdrop.groupOpacity>0?observe:undefined,backgroundBox,undefined,imageExtent)
          detail?.context.drawImage(canvas,0,0)
        }
      })
      function focusGeometry(id:string|undefined):FocusTarget|undefined{
        if(!id)return
        const row=drawnRows.find(row=>row.id===id)
        if(!row || !row.button && visualBoxes.has(id)){
          const visual=visualBoxes.get(id)
          if(!visual || !visual.width || !visual.height)return
          const parent=layerFrames.get(id),shape=visual.matrix
          return {id,x:320+(visual.x+visual.width/2-preview.width/2)/scaleX,y:visual.y/scaleY,
            width:visual.width/scaleX,height:visual.height/scaleY,frame:parent && shape?parent.multiply(shape):shape??parent}
        }
        const box=row.presentation
        const width=box?(row.button?.layout.width??box.box.width):
          (interactionPreview?row.button?.focusWidth:undefined)??measureHighlight(row)
        if(width===undefined)return
        const height=row.button && (row.button.layout.sizing===SizingMode.Fixed || authoredInstance(row.id))?row.button.layout.height:undefined
        return {id:row.id,x:row.x+(box?width*(0.5-textAlignment(row)):0),y:row.y+(row.button?.top??box?.top??0),width,height,frame:captionFrame(row.id)}
      }
      const focus=highlight && focusGeometry(interactionPreview?focused:highlight.row)
      const fade=backdrop.sample?.alpha??255
      const now=performance.now()
      let animating=false
      if(!interactionPreview || !focus)focusMovement.current=undefined
      if(interactionPreview || !focus)sampledFocus.current=undefined
      layers.set(mainHighlight,(ctx,detail)=>{
        if(highlight && focus){
          const logicalFrame=(target:FocusTarget)=>target.frame && pixelsToSpace.multiply(target.frame).multiply(spaceToPixels)
          const destination=logicalFrame(focus)
          const viewport=identity+"/"+width+"x"+height
          let from:FramePoint[]|undefined,phase=highlight.phase,tickAt=highlight.tickAt,seed=highlight.seed
          let interruptedSample:FramePoint[]|undefined
          if(interactionPreview){
            // The last painted corners are in document space, including any
            // parent transform. An interrupted movement starts at that pose.
            let movement=focusMovement.current
            if(!movement || movement.viewport!==viewport){
              movement={viewport,entry:focus.id,sample:0,points:[]}
            }else if(movement.entry!==focus.id){
              movement={viewport,entry:focus.id,sample:movement.sample+1,points:movement.points,from:movement.points,clock:startMenuClock(now)}
            }
            seed=(seed+movement.sample)>>>0
            if(movement.clock){
              advanceMenuClock(movement.clock,now,highlight.step,highlight.interval,20)
              phase=movement.clock.phase
              tickAt=movement.clock.last
              if(phase<255){
                from=movement.from
                animating=true
              }else{
                movement.clock=undefined
                movement.from=undefined
              }
            }else{phase=255;tickAt=null}
            focusMovement.current=movement
          }else{
            const sampled=sampledFocus.current
            if(sampled?.viewport===viewport && sampled.seed===seed){
              if(sampled.entry===focus.id)interruptedSample=sampled.from
              else if(sampled.entry===highlight.previous && sampled.phase<255)interruptedSample=sampled.points
            }
            if(phase<255){
              from=interruptedSample
              if(!from){
                const prior=focusGeometry(highlight.previous)??focus
                const priorPoints=highlightPose(presenter,prior,highlight,255).points
                from=projectCorners(offsetCorners(priorPoints,highlight.offsets,1),logicalFrame(prior))
              }
            }
          }
          const localFrom=from && offsetCorners(projectCorners(from,destination?.inverse()),highlight.offsets,-1)
          const {bounds,points}=highlightPose(presenter,focus,highlight,phase,localFrom,seed)
          const paintedCorners=offsetCorners(points,highlight.offsets,1)
          const documentCorners=projectCorners(paintedCorners,destination)
          if(interactionPreview && focusMovement.current)focusMovement.current.points=documentCorners
          else sampledFocus.current={viewport,entry:focus.id,seed,phase,points:documentCorners,from:interruptedSample}
          const menuFade=backdrop.sample?.alpha??255
          const fade=highlight.followFade?menuFade/255:Number(menuFade===255)
          const frame=focus.frame
          paintDesignForeground(ctx,detail,target=>{
            target.save()
            for(const clip of ownerClips.get(focus.id)??[])target.clip(clip)
            if(frame)target.transform(frame.a,frame.b,frame.c,frame.d,frame.e,frame.f)
            paintHighlight(target,points,highlight,fade,raster,target===ctx?observe:undefined)
            target.restore()
          })
          inspectHighlight({entry:focus.id,label:focusLabel(focus.id)??focus.id,phase,bounds})
          canvas.dataset.highlightPhase=String(phase)
          if(tickAt===null) delete canvas.dataset.highlightTickMs
          else canvas.dataset.highlightTickMs=String(tickAt)
          canvas.dataset.highlightCorners=JSON.stringify(paintedCorners)
        }else{
          inspectHighlight(undefined)
          delete canvas.dataset.highlightPhase
          delete canvas.dataset.highlightTickMs
          delete canvas.dataset.highlightCorners
        }

        if(previousScreen && fade<255){
          const caption=(key:string)=>resolveCaption({"text.key":key},dictionary,english).lines
          const slot=drawnRows.find(row=>row.id===(interactionPreview?focused:sourceFocusRow))?.sourceSlot
          paintStandardMenuText(ctx,detail,drawText,canvas,previousScreen,standardMenuRows(previousScreen.entries,containerFields),
            previousTypography,caption,{screenFields:containerFields,promptState:previousPromptState,audioUnavailable:previousAudioUnavailable,slot,fade:255-fade,raster})
        }
      })
      for(const key of ["glyphs","optionsY","optionsX","optionsScale"] as const)delete canvas.dataset[key]
      const clipFixedCaption=(id:string,sizing:SizingMode|undefined)=>sizing===SizingMode.Fixed &&
        (containerFields[id]?.[imageOverflow]??containerOriginals[id]?.[imageOverflow]??ImageOverflow.Clip)===ImageOverflow.Clip
      for(const [id,{heading,headingBox,headingBounds,headingAlignment,headingOrigin,typography,wrapAnchor}] of headingLayers){
        const clip=clipFixedCaption(id,headingBox?.sizing)
        if(clip && !headingBounds)continue
        layers.set(id,(ctx,detail)=>{
          const {left,top,right,bottom}=heading.padding
          const backgroundBox=headingBounds && {
            left:headingBounds.left+left*scaleX,top:headingBounds.top+top*scaleY,
            right:headingBounds.left+headingBounds.width-right*scaleX,
            bottom:headingBounds.top+headingBounds.height-bottom*scaleY,
          }
          drawInCaptionBox(detail?[ctx,detail.context]:[ctx],clip?backgroundBox:undefined,()=>{
            const insetX=(1-headingAlignment)*left-headingAlignment*right
            const style=visualStyles.get(id)
            const paint={...heading.paint,...style?.effects},background=paint.background
            drawText(ctx,heading.caption,headingOrigin.x+insetX*scaleX,headingOrigin.y+top*scaleY,heading.scale,
              style?.colour??heading.colour,"heading",heading.size,detail,heading.face,undefined,
              {...paint,observe:observeInk(id),typography:typography && {...typography,anchorX:wrapAnchor},fade,
                background:background && {...background,box:backgroundBox}})
          })
        })
      }
      const buttonFrames:Record<string,{state:string;scale:number;colour:string;hit:unknown;bounds:unknown}>={}
      for(const row of drawnRows)layers.set(row.id,(ctx,detail)=>{
        const presentation=row.presentation
        const button=row.button
        const outer=button?.layout??presentation?.box??extent(row.id)
        const align=textAlignment(row)
        const content=outer && rowContentBox(row,outer,paddingFor(row.id),align)
        const arranged=button?.artwork && content && arrangeButtonContent(content,button.artSize,button.arrangement,button.gap,align)
        const box=arranged?arranged.text:content
        const clip=clipFixedCaption(row.id,outer?.sizing)
        const visibleOverflow=outer?.sizing===SizingMode.Fixed && !clip
        const bounds=button && {
          x:width/2+(row.x-button.layout.width*align-320)*scaleX,
          y:(row.y+button.top)*scaleY,
          width:button.layout.width*scaleX,height:button.layout.height*scaleY,
        }
        const target:ButtonFrame={scale:button?.transition===ButtonTransition.Scale && button.pressed?
          buttonAppearance.pressedScale:1,colours:[row.colour,hexadecimal(button?.surface?.fill),hexadecimal(button?.surface?.stroke?.colour),
          hexadecimal(button?.tint),row.effects?.background?.colour,row.effects?.glyphShadow?.colour,row.effects?.outline?.colour]}
        let evaluated=target
        if(button){
          const prior=buttonMotion.current.get(row.id)
          const duration=button.disabled || button.transition===ButtonTransition.Immediate?0:button.duration
          const previous=prior?evaluateButton(prior,now).frame:target
          const changed=!prior || prior.target.scale!==target.scale || target.colours.some((value,index)=>value!==prior.target.colours[index]) ||
            prior.transition!==button.transition || prior.duration!==duration || prior.easing!==button.easing
          const motion=changed?{started:now,previous,target,duration,transition:button.transition,easing:button.easing}:prior
          buttonMotion.current.set(row.id,motion)
          const result=evaluateButton(motion,now)
          evaluated=result.frame
          animating ||= result.animating && (motion.previous.scale!==target.scale || button.transition===ButtonTransition.Fade &&
            target.colours.some((colour,index)=>colour!==motion.previous.colours[index]))
          buttonFrames[row.id]={state:button.active,scale:evaluated.scale,colour:evaluated.colours[0]!,hit:hitFor(row),bounds}
        }
        const anchorX=width/2+((box?.anchorX??row.x)-320)*scaleX
        const inkTop=((box?.top??row.y)+(presentation?.top??0))*scaleY
        const backgroundBox=box && {
          left:width/2+(box.left-320)*scaleX,top:inkTop,
          right:width/2+(box.left+box.width-320)*scaleX,bottom:inkTop+box.height*scaleY,
        }
        let glyphs=0
        const [foreground,fill,stroke,tint,backgroundColour,shadowColour,outlineColour]=evaluated.colours
        const rgba=(colour:string|undefined):Rgba8|undefined=>colour?
          [1,3,5,7].map(offset=>parseInt(colour.slice(offset,offset+2),16)) as unknown as Rgba8:undefined
        const targets=detail?[ctx,detail.context]:[ctx]
        for(const context of targets){
          context.save()
          if(bounds && evaluated.scale!==1){
            const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2
            context.translate(x,y)
            context.scale(evaluated.scale,evaluated.scale)
            context.translate(-x,-y)
          }
          if(bounds && button?.surface && bounds.width>0 && bounds.height>0){
            const {x,y,width,height}=bounds
            const surface={...button.surface,fill:rgba(fill),stroke:button.surface.stroke && {...button.surface.stroke,colour:rgba(stroke)!}}
            context.save()
            drawMenuImage(context,undefined,{x,y},{width,height},button.layout,
              {...stockImageLayout,surface},undefined,raster)
            context.restore()
          }
          if(arranged && button?.artwork && content){
            const {image}=arranged
            context.save()
            if(!visibleOverflow){
              context.beginPath()
              context.rect(width/2+(content.left-320)*scaleX,(content.top+(presentation?.top??0))*scaleY,
                content.width*scaleX,content.height*scaleY)
              context.clip()
            }
            drawMenuImage(context,raster(button.artwork),
              {x:width/2+(image.left-320)*scaleX,y:(image.top+(presentation?.top??0))*scaleY},
              {width:image.width*scaleX,height:image.height*scaleY},image,
              {...stockImageLayout,...button.artworkMapping,filter:button.artworkFilter,address:button.artworkAddress,tint:rgba(tint),overflow:ImageOverflow.Clip},undefined,raster)
            context.restore()
          }
        }
        if(!box || box.width>0 && box.height>0 || visibleOverflow && (presentation || authoredInstance(row.id))){
          const {background,glyphShadow,outline}=row.effects??{}
          drawInCaptionBox(targets,clip?backgroundBox:undefined,()=>{
            glyphs=drawText(ctx,row.caption,anchorX,(box?.top??row.y)*scaleY,row.scale,foreground!,
              "row",row.size,detail,row.face,undefined,
              {...presentation?.paint,shadow:row.effects?null:undefined,observe:observeInk(row.id),verticalScale:row.verticalScale,fade:button?.artwork || button?.surface?255:fade,
                background:background && {...background,colour:backgroundColour!,box:backgroundBox},
                glyphShadow:glyphShadow && {...glyphShadow,colour:shadowColour!},
                outline:outline && {...outline,colour:outlineColour!}})
          })
        }
        for(const context of targets)context.restore()
        if(row.id===mainOptions){
          canvas.dataset.glyphs=String(glyphs)
          canvas.dataset.optionsY=String(row.y)
          canvas.dataset.optionsX=String(row.x)
          canvas.dataset.optionsScale=String(row.scale)
        }
      })
      const rect=[logoOrigin.x,logoOrigin.y,logoOrigin.x+(logoDestination?.width??0),logoOrigin.y+(logoDestination?.height??0)]
      const [left,top,right,bottom]=rect
      logoRect.current=rect
      const origin={x:left,y:top}
      const destination={width:right-left,height:bottom-top}
      const logical=logoSize??{width:130,height:130}
      const matrix=imageRectMatrix(origin,destination,logical,imageLayouts.logo.transform)
      logoInverse.current=matrix?.inverse()
      layers.set(mainLogo,(ctx,detail)=>paintDesignForeground(ctx,detail,target=>{
        target.save()
        const style=visualStyles.get(mainLogo)
        target.globalAlpha=(style?.opacity??logoOpacity)*(backdrop.sample?.startup?backdrop.sample.alpha/255:1)
        drawMenuImage(target,logo,origin,destination,logical,stateImageLayout(imageLayouts.logo,style),undefined,raster)
        target.restore()
      }))
      const groupOpacity=new Map<string,number>()
      for(const {image,origin,destination,size} of projectedImages){
        const group=isContainer(image.id) && image.opacity<1
        if(group)groupOpacity.set(image.id,image.opacity)
        layers.set(image.id,(ctx,detail)=>paintDesignForeground(ctx,detail,target=>{
          target.save()
          const style=visualStyles.get(image.id)
          target.globalAlpha=group?1:style?.opacity??image.opacity
          drawMenuImage(target,image.selection?raster(image.selection):undefined,origin,destination,size,stateImageLayout(image.layout,style),undefined,raster)
          target.restore()
        }))
      }
      canvas.dataset.pointerShown=String(cursor?.shown??false)
      if(cursor?.pointer) canvas.dataset.pointerPosition=JSON.stringify(cursor.pointer)
      else delete canvas.dataset.pointerPosition
      if(cursor?.shown && cursor.pointer){
        const rects=cursorRectangles(cursor.pointer,cursor,scaleX,scaleY)
        const bitmap=raster(cursor.resource)
        layers.set(mainCursor,(ctx,detail)=>paintDesignForeground(ctx,detail,target=>{
          for(const part of ["shadow","sprite"] as const){
            const {opacity,tint,layout}=cursor[part]
            target.save()
            target.globalAlpha=opacity
            if(target===ctx && opacity>0)observeImage(observe,part==="shadow"?mainCursorShadow:mainCursorSprite,
              rects[part],rects.size,cursor.size,layout)
            drawMenuImage(target,bitmap,rects[part],rects.size,cursor.size,layout,tint,raster)
            target.restore()
          }
        }))
        canvas.dataset.cursorRectangles=JSON.stringify(rects)
      } else delete canvas.dataset.cursorRectangles
      function drawOwner(id:string,base:CanvasRenderingContext2D,detail?:TextDetail){
        const draw=layers.get(id)
        if(!draw)return
        const frame=captionFrame(id)
        const clips=ownerClips.get(id)
        const row=rowsByOwner.get(id)
        const opacity=row?row.opacity*(row.button?.artwork || row.button?.surface?fade/255:1):
          (movable(id) && headingLayers.has(id)?visualStyles.get(id)?.opacity??headingLayers.get(id)?.heading.opacity:undefined)??1
        if(!frame && !clips && opacity===1){draw(base,detail);return}
        const targets=detail?[base,detail.context]:[base]
        for(const context of targets){
          context.save()
          if(clips)for(const clip of clips)context.clip(clip)
          if(frame)context.transform(frame.a,frame.b,frame.c,frame.d,frame.e,frame.f)
        }
        try{
          if(opacity===1){draw(base,detail);return}
          // Apply the owner's opacity once, after its shadows, glyphs, fill and art.
          // Each buffer follows the destination transform, including viewport crop and DPI.
          const layer=captionLayer.current??={base:document.createElement("canvas")}
          const logical=beginOpacityLayer(layer.base,base)
          let sharp:TextDetail|undefined
          if(detail){
            layer.detail??=document.createElement("canvas")
            sharp={context:beginOpacityLayer(layer.detail,detail.context),density:detail.density}
          }
          draw(logical,sharp)
          compositeOpacityLayer(base,logical.canvas,opacity)
          if(detail && sharp)compositeOpacityLayer(detail.context,sharp.context.canvas,opacity)
        }finally{for(const context of targets)context.restore()}
      }
      paintContainerLayers(visualOrder,hierarchy.parents,groupOpacity,containerBuffers.current,ctx,detail,drawOwner)
      // Glyph submissions suffice for ordinary rows. Where composition can cut
      // through a glyph, or artwork contributes alpha, sample the same owner on
      // a transparent surface with its actual clips, paints and transform.
      for(const id of visualOrder){
        const row=rowsByOwner.get(id),heading=movable(id)?headingLayers.get(id):undefined
        if(!row && !heading)continue
        if(hidden(id) || (row?.opacity??heading?.heading.opacity)===0 || hierarchyAncestors(id,hierarchy.parents).some(parent=>groupOpacity.get(parent)===0)){
          delete inks[id];continue
        }
        const fixed=row?.button?.layout.sizing??row?.presentation?.box?.sizing??heading?.headingBox?.sizing
        const complex=(row?.opacity??heading?.heading.opacity??1)<1 || !!captionFrame(id) || ownerClips.has(id) || clipFixedCaption(id,fixed) ||
          row?.button?.surface || row?.button?.artwork || (buttonFrames[id]?.scale??1)!==1
        if(complex && !interactionPreview){
          const layer=inkSurface.current??=document.createElement("canvas")
          if(layer.width!==width)layer.width=width
          if(layer.height!==height)layer.height=height
          const target=layer.getContext("2d",{willReadFrequently:true})!
          target.clearRect(0,0,width,height)
          let sharp:TextDetail|undefined
          if(detail){
            const buffer=inkDetail.current??=document.createElement("canvas")
            buffer.getContext("2d",{willReadFrequently:true})
            sharp={context:beginOpacityLayer(buffer,detail.context),density:detail.density}
          }
          drawOwner(id,target,sharp)
          // The glyph observer reports local coordinates. Limit readback to the
          // projected paint area, including a texel of resampling at the edges.
          let x=0,y=0,right=width,bottom=height
          const local=inks[id]
          if(local && !row?.button?.artwork && !row?.button?.surface && (buttonFrames[id]?.scale??1)===1){
            const frame=captionFrame(id)
            const corners=[local.left,local.right].flatMap(x=>[local.top,local.bottom].map(y=>frame?.transformPoint({x,y})??{x,y}))
            x=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.x)))-1)
            y=Math.max(0,Math.floor(Math.min(...corners.map(p=>p.y)))-1)
            right=Math.min(width,Math.ceil(Math.max(...corners.map(p=>p.x)))+1)
            bottom=Math.min(height,Math.ceil(Math.max(...corners.map(p=>p.y)))+1)
          }
          const ink=right>x && bottom>y?alphaBounds(target.getImageData(x,y,right-x,bottom-y)):undefined
          const logical=ink && {left:ink.left+x,right:ink.right+x,top:ink.top+y,bottom:ink.bottom+y}
          const measured=sharp?detailInkBounds(sharp.context,{left:x,top:y,right,bottom},logical):logical
          const clipped=measured && viewportInk(measured,canvas)
          if(clipped)inks[id]=clipped
          else delete inks[id]
        }else if(inks[id]){
          const ink=viewportInk(inks[id],canvas)
          if(ink)inks[id]=ink
          else delete inks[id]
        }
      }
      setCaptionInk(previous=>JSON.stringify(previous)===JSON.stringify(inks)?previous:inks)
      paintedParts.current=shapes
      if(inspectSource)setSourceGeometry(previous=>previous?.key===sourceKey && JSON.stringify(previous.shapes)===JSON.stringify(shapes)?
        previous:{key:sourceKey,shapes})
      canvas.dataset.visualOrder=JSON.stringify(visualOrder)
      canvas.dataset.buttonFrames=JSON.stringify(buttonFrames)
      for(const id of buttonMotion.current.keys())if(!Object.hasOwn(buttonFrames,id))buttonMotion.current.delete(id)
      canvas.dataset.visibleRows=JSON.stringify(drawnRows.map(row=>row.id))
      canvas.dataset.focusOrder=JSON.stringify(eligibleFocus)
      canvas.dataset.focusedRow=focused??""
      canvas.dataset.logoX=String(x)
      canvas.dataset.logoY=String(y)
      canvas.dataset.logoBounds=JSON.stringify({x,y,width:logical.width,height:logical.height})
      canvas.dataset.logoOrigin=JSON.stringify(origin)
      canvas.dataset.resourceGeneration=String(generation)
      canvas.dataset.raster=width+"x"+height
      canvas.dataset.logoSubmissions=String(presenter._studioLogoSubmissions())
      canvas.dataset.backdropAlpha=String(backdrop.sample?.alpha??255)
      const backdropTick=backdrop.sample?.tickAt
      if(backdropTick==null) delete canvas.dataset.backdropTickMs
      else canvas.dataset.backdropTickMs=String(backdropTick)
      canvas.dataset.designRevision=String(revision)
      canvas.dataset.drawn="true"
      if(animating && !animationFrame)animationFrame=requestAnimationFrame(()=>{animationFrame=0;repaint()})
    }
    setError("")
    const repaint=()=>void paint().catch(e=>{if(active)setError(String(e))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    return ()=>{active=false;cancelAnimationFrame(animationFrame);stop?.()}
  },[identity,revision,inspectSource,sourceKey,arranging,visualOrder,hierarchy,containerFields,containerOriginals,x,y,logoOrigin.x,logoOrigin.y,logoOpacity,images,imageLayouts,authoredImages,backdrop,backdropGroup,spillSurface,highlight,measureHighlight,inspectHighlight,cursor,headings,previousScreen,previousPromptState,previousAudioUnavailable,sourceFocusRow,previousTypeSignature,dictionary,english,rows,drag,keyPreview,pendingKeys,preview,zoom,panX,panY,logoSize?.width,logoSize?.height,interactionPreview,focused,eligibleFocus])
  return error ? <p role="alert">{error}</p> :
    <><ContextMenu disabled={interactionPreview || !!drag || !!marquee} onOpenChange={open=>{if(!open)setContextTarget(undefined)}}>
      <ContextMenuTrigger render={<AuthoredCanvas hit={(x,y)=>!!hitTest(x,y)} selected={authoredInstance(selected)} ref={surface} data-authored-screen={hierarchy.parent} width={preview.width} height={preview.height} tabIndex={0} aria-label={hierarchy.parent===mainMenu?"Main Menu Design canvas":"Authored elements"}
      onContextMenu={event=>{
        if(interactionPreview || drag || marquee)return
        const target=keyboardContext.current?selected:hitTest(event.clientX,event.clientY)??hierarchy.parent
        keyboardContext.current=false
        setContextTarget(target)
        if(!selectionIds.includes(target))select(target)
      }} className="design-surface"
      aria-description={interactionPreview?`${focused?focusLabel(focused)??"Menu selection":"No selection"}. Use the arrow keys to move focus and Enter to open the assigned Design screen.`:
        "Drag just outside a selection corner to rotate. Hold Shift for 15-degree steps or Alt for free rotation. Drag empty space to select elements. Use the Elements tree for keyboard selection and Rotation in Properties for precise angles."}
      data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      data-rotation-eligible={!!rotationPlan}
      data-rotation-mode={drag?.kind==="selection-transform" && drag.handle==="rotate"?drag.rotation.mode:undefined}
      data-rotation-raw={drag?.kind==="selection-transform" && drag.handle==="rotate"?drag.rotation.rawRotation:undefined}
      data-rotation-displayed={drag?.kind==="selection-transform" && drag.handle==="rotate"?drag.rotation.displayedRotation:undefined}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onKeyDown={e=>{
        if(e.key==="ContextMenu" || e.shiftKey && e.key==="F10"){keyboardContext.current=true;return}
        if(e.key==="Escape"){cancelInput();return}
        if(updateRotationModifiers(e))return
        if(rotationDraft.current){if(e.code==="Space")e.preventDefault();return}
        if(marquee){e.preventDefault();return}
        if(interactionPreview && !e.ctrlKey && !e.altKey && !e.metaKey && !e.nativeEvent.isComposing){
          if(Object.hasOwn(focusDirections,e.key)){
            e.preventDefault()
            samplePointer?.(null)
            clearPress()
            setHovered(undefined)
            const key=e.key as FocusKey
            const next=nextMenuFocus(eligibleFocus,focused,key,focused?neighbors(focused)[focusDirections[key]]:undefined)
            if(next && next!==focused)focusRow(next)
            return
          }
          if(e.key==="Enter" || e.code==="Space"){
            e.preventDefault()
            if(!e.repeat && !press.current && focused && movable(focused) && canActivate(focused)){
              press.current={row:focused,key:e.code}
              setHovered(undefined)
              setPressed(focused)
            }
            return
          }
        }
        if(e.code==="Space"){e.preventDefault();space.current=true;cursorRefresh.current?.();return}
        const dir=directions[e.key]
        if(dir || e.key==="Tab" || e.key==="Enter") samplePointer?.(null)
        if(interactionPreview || !dir || e.nativeEvent.isComposing || e.ctrlKey || e.altKey || e.metaKey || drag || committing.current ||
          !movable(selected) || locked(selected) || selected===mainLogo && !logoVisible ||
          selectedImage?.image.layout.visible===false || !selectedBox && !groupBounds) return
        e.preventDefault()
        if(e.repeat && !held.current) return
        const batch=movementSelection(selected)
        if(batch===null || batch && pendingKeys.length)return
        const burst:KeyGesture=held.current??{element:selected,start:position(selected,null),keys:new Set<string>(),delta:{x:0,y:0},
          viewport:viewportKey,selection:batch,members:batch?.roots.map(captureMove),positions:new Map(),
          shared:geometryScope?{design:geometryScope.design,owner:selected}:undefined}
        if(burst.element!==selected) {clearKeys();return}
        burst.keys.add(e.key)
        const step=e.shiftKey?10:1
        const delta={x:burst.delta.x+dir.x*step,y:burst.delta.y+dir.y*step}
        const positions=burst.members?movePositions(burst.members,{x:delta.x*scaleX,y:delta.y*scaleY}):
          new Map([[selected,offsetPosition(selected,burst.start,delta)]])
        held.current={...burst,delta,positions}
        setKeyPreview(held.current)
      }}
      onKeyUp={e=>{
        if(updateRotationModifiers(e))return
        const pending=press.current
        if(pending && "key" in pending && pending.key===e.code){
          e.preventDefault()
          clearPress()
          if(interactionPreview && pending.row===focused && canActivate(pending.row))navigate(pending.row)
          return
        }
        if(e.code==="Space"){space.current=false;cursorRefresh.current?.()}
        const burst=held.current
        if(!burst?.keys.delete(e.key))return
        e.preventDefault()
        if(burst.keys.size) return
        clearKeys()
        if(burst.element===selected&&(burst.delta.x||burst.delta.y)){
          setPendingKeys(all=>[...all,{gesture:burst}])
          const batch=burst.selection
          const result=batch?moveSelection(batch.ids,Object.fromEntries([...burst.positions].map(([id,position])=>[id,{position}])),batch.revision,true):
            nudge(burst.element,burst.delta,burst.shared,prepared=>{
              setPendingKeys(all=>all.map(item=>item.gesture===burst?{gesture:burst,prepared}:item))
            })
          void result.finally(()=>setPendingKeys(all=>all.filter(item=>item.gesture!==burst)))
        }
      }}
      onBlur={cancelInput}
      onPointerCancel={event=>{
        const drag=rotationDraft.current??pointerDraft
        if(drag && event.pointerId!==drag.pointer || marquee && event.pointerId!==marquee.pointer)return
        if(press.current && "pointer" in press.current && event.pointerId!==press.current.pointer)return
        samplePointer?.(null);cancelInput()
      }}
      onPointerLeave={()=>{samplePointer?.(null);setHovered(undefined);if(press.current && "pointer" in press.current)setPressed(undefined)}}
      onPointerMove={e=>{
        if(committing.current)return
        const drag=rotationDraft.current??pointerDraft
        if(marquee){
          if(e.pointerId===marquee.pointer)setMarquee({...marquee,end:canvasPoint(e.clientX,e.clientY)})
          return
        }
        if(drag && e.pointerId!==drag.pointer) return
        if(drag && (!(e.buttons & (drag.button===1?4:1)) || !currentPointer(drag))){cancelInput();return}
        if(samplePointer && e.pointerType==="mouse"){
          const rect=e.currentTarget.getBoundingClientRect()
          const x=(e.clientX-rect.left)*preview.width/rect.width
          const y=(e.clientY-rect.top)*preview.height/rect.height
          samplePointer(x>=0 && x<preview.width && y>=0 && y<preview.height?{x:Math.floor(x),y:Math.floor(y)}:null)
        }
        if(interactionPreview && !drag){
          const hit=hitTest(e.clientX,e.clientY)??undefined
          setHovered(hit)
          const pending=press.current
          if(pending && "pointer" in pending && e.pointerId===pending.pointer)
            setPressed(hit===pending.row?hit:undefined)
        }
        if(drag){
          const next=pointerGesture(drag,e)
          if(next.pastThreshold)clickHit.current=null
          publishPointer(next)
        }
      }}
      onPointerUp={async e=>{
        const drag=rotationDraft.current??pointerDraft
        if(marquee){
          if(e.pointerId!==marquee.pointer)return
          cursorOwner.current=undefined
          releasedPointer.current=e.pointerId
          setMarquee(null)
          if(interactionPreview || revision!==marquee.revision || viewportKey!==marquee.viewport)return
          const end=canvasPoint(e.clientX,e.clientY),rect=dragRectangle(marquee.start,end)
          if(Math.max(rect.width,rect.height)*zoom<3){
            if(marquee.add){
              const hit=hitTest(e.clientX,e.clientY)
              if(hit)selectMany([...new Set([...selectionIds.filter(id=>id!==hierarchy.parent),hit])])
            }
            return
          }
          const found=marqueeOwners(rect,selectionRegions(),preview)
          selectMany(marquee.add?[...new Set([...selectionIds.filter(id=>id!==hierarchy.parent),...found])]:found)
          return
        }
        const pending=press.current
        if(pending && "pointer" in pending && pending.pointer!==e.pointerId)return
        if(interactionPreview && e.button===0){
          const inside=hitTest(e.clientX,e.clientY)
          clickHit.current=pending && "pointer" in pending && pending.pointer===e.pointerId &&
            pending.row===inside && canActivate(inside)?pending.row:null
          if(!clickHit.current)firstClick.current=null
          clearPress()
          setHovered(inside??undefined)
          if(cursorOwner.current?.pointer===e.pointerId){
            cursorOwner.current=undefined
            cursorRefresh.current?.()
          }
        }
        if(!drag || committing.current || e.pointerId!==drag.pointer)return
        if(e.button!==drag.button || !currentPointer(drag)){cancelInput();return}
        releasedPointer.current=e.pointerId
        const released=pointerGesture(drag,e)
        if(released.kind==="pan"){
          changeView({...view,panX:Math.max(-100000,Math.min(100000,view.panX+released.dx)),
            panY:Math.max(-100000,Math.min(100000,view.panY+released.dy))})
        }else if(released.pastThreshold && (released.kind==="selection-transform" && released.handle==="rotate" || released.dx!==0 || released.dy!==0)){
          clickHit.current=null
          committing.current=true
          cursorOwner.current=undefined
          cursorRefresh.current?.()
          try{
            const transform=publishPointer(released,true)
            if(released.kind==="selection-transform"){
              if(transform)await commitTransform(transform)
            }else if(released.kind==="image-resize"){
              await resizeImage(released.element,resizeBox(released),released.revision)
            }else{
              const selection=released.selection
              if(selection){
                const moves=Object.fromEntries(selection.roots.map(id=>[id,{position:position(id,released)}]))
                await moveSelection(selection.ids,moves,selection.revision,true)
              }else await move(released.kind,position(released.kind,released),released.revision)
            }
          }finally{
            committing.current=false
            if(mounted.current)clearDrag(released)
          }
          return
        }
        clearDrag(released)
      }}
      onLostPointerCapture={e=>{
        if(releasedPointer.current===e.pointerId){releasedPointer.current=undefined;return}
        const drag=rotationDraft.current??pointerDraft
        if(!committing.current && (drag?.pointer===e.pointerId || marquee?.pointer===e.pointerId))cancelInput()
        if(press.current && "pointer" in press.current && press.current.pointer===e.pointerId){
          cursorOwner.current=undefined
          clearPress();clickHit.current=null;firstClick.current=null;cursorRefresh.current?.()
        }
      }}
      onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
      onClick={event=>{
        const hit=clickHit.current
        if(event.detail===1) firstClick.current=hit
        else if(event.detail===2 && hit && firstClick.current===hit && hitTest(event.clientX,event.clientY)===hit){
          firstClick.current=null
          if(!interactionPreview || canActivate(hit))navigate(hit)
        }
      }}
      onPointerDown={event=>{
        keyboardContext.current=false
        if(!canBeginPointer(event))return
        releasedPointer.current=undefined
        clickHit.current=null
        event.currentTarget.focus()
        if(event.button===1 || (event.button===0 && space.current)){
          event.preventDefault()
          startPan(event.currentTarget,event)
          return
        }
        if(event.button!==0) return
        const action=resolveCanvasPress(event)
        if(action.mode==="cycle"){
          cycleAt(canvasPoint(event.clientX,event.clientY))
        }else if(action.mode==="add"){
          const ids=selectionIds.filter(id=>id!==hierarchy.parent)
          selectMany(ids.includes(action.hit)?ids.filter(id=>id!==action.hit):[...ids,action.hit])
        }else if(action.mode==="marquee"){
          const point=canvasPoint(event.clientX,event.clientY)
          event.currentTarget.setPointerCapture(event.pointerId)
          holdCursor(event,"marquee","crosshair")
          setMarquee({start:point,end:point,pointer:event.pointerId,revision,viewport:viewportKey,add:action.add})
        }else if(action.mode==="preview"){
          const id=action.hit
          if(id && movable(id) && !press.current){
            event.currentTarget.setPointerCapture(event.pointerId)
            if(canActivate(id))holdCursor(event,"preview","pointer")
            press.current={row:id,pointer:event.pointerId}
            setHovered(id)
            setPressed(id)
          }
          if(id && eligibleFocus.includes(id))focusRow(id)
        }else{
          const hit=action.hit
          if(hit){
            clickHit.current=movable(hit)?hit:null
            if(!selectionIds.includes(hit) || selectionIds.length===1)select(hit)
          }
          if(action.mode==="move"){
            const {id,selection,members}=action
            event.currentTarget.setPointerCapture(event.pointerId)
            holdCursor(event,"move","move")
            const snap=captureSnap(selection?.ids??[id])
            setDrag({...beginPointer(event.currentTarget,event,id),kind:id,selection,members,snap})
          }
        }
      }}/>} />
      <ContextMenuContent aria-label="Element commands"><ContextMenuGroup>
        {contextCommands(contextTarget && !selectionIds.includes(contextTarget)?[contextTarget]:selectionIds,contextTarget??selected)}
      </ContextMenuGroup></ContextMenuContent>
      </ContextMenu>
      <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
      {!interactionPreview && (view.rulers || view.gridlines || view.guidesVisible!==false && !!view.drawingGuides?.length) &&
        <DrawingGuideOverlay view={view} changeView={changeView} preview={preview} zoom={zoom} panX={panX} panY={panY}/>}
      {presetGesture && !drag && !marquee && !interactionPreview && <div aria-hidden="true" className="absolute z-20 overflow-hidden"
        style={overlay("",0,0,preview.width,preview.height)}
        onDragOver={event=>{
          const target=presetPosition(event,presetGesture),marker=placementMarker.current
          if(marker){
            marker.hidden=!target
            if(target){
              marker.style.left=target.pixels.x*zoom+"px"
              marker.style.top=target.pixels.y*zoom+"px"
            }
          }
          if(target){event.preventDefault();event.dataTransfer.dropEffect="copy"}
        }}
        onDragLeave={()=>{if(placementMarker.current)placementMarker.current.hidden=true}}
        onDrop={event=>{
          event.preventDefault()
          const target=presetPosition(event,presetGesture)
          if(!target || event.dataTransfer.getData(presetDragFormat)!==presetGesture.token)return
          presetGesture.consumed=true
          if(placementMarker.current)placementMarker.current.hidden=true
          presetGesture.place(target.position)
        }}>
        <span ref={placementMarker} hidden className="pointer-events-none absolute rounded bg-popover px-2 py-1 text-xs text-popover-foreground shadow">
          {elementPresets[presetGesture.preset].label} · {presetGesture.parentName}
        </span>
      </div>}
      {marqueeBox && <div aria-hidden="true" className="design-marquee"
        style={overlay("",marqueeBox.x,marqueeBox.y,marqueeBox.width,marqueeBox.height)}/>}
      {alignmentGuides().map(({axis,box})=><span key={axis} aria-hidden="true" className="design-alignment-guide"
        data-axis={axis} style={overlay("",box.x,box.y,box.width,box.height)}/>)}
      {spacingFeedback()}
      {groupBounds && <div className="design-selection" data-owner={selected} data-oriented={orientedCorners?true:undefined} aria-hidden="true"
        style={overlay("",groupBounds.x,groupBounds.y,groupBounds.width,groupBounds.height)}>
        {orientedCorners && <svg className="design-oriented-selection" viewBox={`${groupBounds.x} ${groupBounds.y} ${groupBounds.width} ${groupBounds.height}`}>
          <polygon points={orientedCorners.map(({x,y})=>`${x},${y}`).join(" ")} vectorEffect="non-scaling-stroke"/>
        </svg>}
        {!!resizeTargets.length && resizeHandles.map(([hx,hy])=><span key={hx+","+hy} className="design-resize-handle" data-resize-handle={hx+","+hy}
          style={{left:`${50*(hx+1)}%`,top:`${50*(hy+1)}%`}}
          onPointerDown={event=>beginTransform(event,[hx,hy],resizeTargets)}/>)}
      </div>}
      {!aggregate && selectedBox && handleBounds && <div className="design-selection" data-owner={selected} aria-hidden="true"
        style={overlay(selected,selectedBox.x,selectedBox.y,selectedBox.width,selectedBox.height,selectionMatrix)}>{showResize && resizeHandles.map(handle=>{
        const [hx,hy]=handle
        const placement={left:`${50*(hx+1)}%`,top:`${50*(hy+1)}%`,transform:`translate(-50%,-50%) ${selectionAxes.inverse()}`}
        return <span className="design-resize-handle" key={handle.join(",")} data-resize-handle={handle.join(",")}
          style={placement}
          onPointerDown={event=>{
            const canvas=surface.current
            if(!canBeginPointer(event) || event.button!==0 || !canvas || !movable(selected))return
            event.preventDefault()
            canvas.focus()
            canvas.setPointerCapture(event.pointerId)
            holdCursor(event,"resize",resizeCursorFor(handle,false))
            clickHit.current=null
            firstClick.current=null
            const bounds=canvas.getBoundingClientRect()
            const saved=basePosition(selected)
            const grip=selectionGrip(selectedBox,handle,singleFrame)
            const constrained=!hx || !hy || (selectedImage?.image.aspectLocked??logoAspectLocked)
            const resizeAxes={x:selectionAxes.transformPoint({x:selectedBox.width,y:0}),
              y:selectionAxes.transformPoint({x:0,y:selectedBox.height}),handle:{x:hx,y:hy}}
            setDrag({...beginPointer(canvas,event,selected),kind:"image-resize",element:selected,handle,cornerAxes:hx && hy?resizeAxes:undefined,snap:captureSnap([selected],grip,constrained?resizeAxes:undefined),
              box:{x:saved.x,y:saved.y,width:resizeSize.width,height:resizeSize.height},
              scaleX:(resizeProjection.x.sizeScale || scaleX)*bounds.width/preview.width,
              scaleY:(resizeProjection.y.sizeScale || scaleY)*bounds.height/preview.height,
              anchorScale:{x:resizeProjection.x.sizeScale/resizeProjection.x.scale,y:resizeProjection.y.sizeScale/resizeProjection.y.scale},
              transform:selectionTransform,aspectLocked:selectedImage?.image.aspectLocked??logoAspectLocked,
              minimumSize:selectedImage?.image.minimumSize??logoMinimumSize,limits:hitSizeBounds(selected,selectedImage?.image.bounds??logoSizeBounds)})
          }}/>
      })}</div>}
      {displayedSize && <output className="design-resize-size" aria-label="Selection size">
        {formatStudioNumber(displayedSize.width)} × {formatStudioNumber(displayedSize.height)} px
      </output>}
      {!interactionPreview && visualInsetStyle && <div className="design-hit-region" aria-hidden="true" style={visualInsetStyle}/>}
      {!interactionPreview && insetRegion && <div className="design-hit-region" aria-hidden="true" style={overlay(selected,
        preview.width/2+(insetRegion.left-320)*scaleX,insetRegion.top*scaleY,
        (insetRegion.right-insetRegion.left)*scaleX,(insetRegion.bottom-insetRegion.top)*scaleY,undefined,true)}/>}</>
}
