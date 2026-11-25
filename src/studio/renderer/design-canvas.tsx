import {ContextMenu,ContextMenuContent,ContextMenuGroup,ContextMenuTrigger} from "@/components/ui/context-menu"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { frontendTextures } from "../../designer/texture-dictionary"
import { stockImages, frontendImages, frontendMasks, imageMaskError, resolveImage, type ImageId, type ImageSelection } from "../../core/image-resources"
import {defaultRole,headingPosition,inspectMenuGlyphs,measureMenuText,registerDesignFace,textSurface,type DesignFace,type MenuTextPaint,type MenuTextRole,type TextDetail,type TextLayout,type TextPresenter} from "../../designer/menu-text"
import {TextAlign,TextWrap,alignmentFraction,captionTypography} from "../../core/caption-typography"
import {defaultFontLabels,matchesRoleFace,type FontFaceId,type FontRole} from "../../core/font-resources"
import {hudBankFit,hudBankSlant} from "../../core/hud-bank-captions"
import {rectangleOutline,drawMenuImage,imageRectMatrix,imageTransformMatrix,resizeImageBox,transformImageQuad,type PaintContext,type ResizeAxis} from "../../designer/menu-image"
import {fittedRadius,largestRadius} from "../../core/rectangle-radius"
import {aspectLock,imageSizeBounds,imageTransformFor,PlacementMode,rowContentBox,stockImageLayout,logoViewProjection,LayoutAnchor,layoutAnchorX,layoutAnchorY,imageOverflow,ImageOverflow,type ImageSurface,type FieldValues,type TransformCommand,type SelectionTransform,type ImageLayout,type ImageTransform,type LayoutBox,type BoxEdges,type ImageSizeBounds} from "../../core/menu-document"
import {arrangeButtonContent,buttonAppearance,buttonTransitionPhase,ButtonTransition,type ButtonArrangement,type ButtonEasing} from "../../core/menu-button"
import {statusPanelColour,fileMessageKey,loadProgress,hasStandardMenuPreview,hasSourcePrompt,promptKey,standardMenuLineHeight,standardMenuRows,type PromptState} from "../../core/standard-menu-preview"
import {formatStudioNumber,normalizeAuthoredNumber} from "../../core/number-format"
import {observeDesignViewport,paintDesignForeground,prepareDesignDetail} from "./design-zoom"
import { defaultMenuFontSize, resolveCaption, type CaptionLines } from "../../core/menu-caption"
import { colourHex, type Rgba8 } from "../../core/menu-appearance"
import { clearBorderFrame, frameCorners, frameOwners, framePerimeter, type FramePoint } from "../../core/menu-frame"
import {dragRectangle,marqueeOwners,type SelectionRegion} from "../../designer/canvas-selection"
import {mainHighlight,mainHighlightShadow,type HighlightReadout} from "../../core/menu-highlight"
import {mainCursor,mainCursorShadow,mainCursorSprite,cursorRectangles,type CursorAppearance} from "../../core/menu-cursor"
import { paintFrameFill, type FrameTexture } from "../../designer/frame-fill"
import {hierarchyAncestors,hierarchyMoveRoots,authoredInstance,mainBackdrop,mainBackground,mainHeading,mainLogo,mainOptions,movable,offsetPosition,containsRowPoint,mainMenuHitRegion,HitArea,SizingMode,
  focusDirections,initialMenuFocus,nextMenuFocus,type FocusKey,type InteractionReferences,type mainMenuHitSettings,type CanvasView,type MenuDocument,type MenuTextRow,type MovableElement,type Point} from "../../core/menu-document"

import {arrangeContainer,type ContainerPresenter} from "../../designer/container-layout"
import {paintContainerLayers,type ContainerBuffer} from "../../designer/container-composition"
import {axisPolicy,type ArrangeChildren,type ArrangedScene} from "../../designer/container-scene"

interface FramePresenter extends TextPresenter,ContainerPresenter {
  _studioFrame(width:number,height:number):number
  _studioBackdrop(previous:number,seed:number,span:number,style:number,alpha:number):number
  _studioHighlight(x:number,y:number,width:number,oldX:number,oldY:number,oldWidth:number,
                   seed:number,horizontal:number,vertical:number,style:number,blend:number):number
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
  const textures=frontendTextures(resources.dictionary,stockImages,frontendMasks)
  const images=new Map<ImageId,ImageBitmap>()
  let presenter:FramePresenter
  try {
    presenter=await createPresenter({wasmBinary:resources.module})
    for (const [id,pixels] of textures) images.set(id,await createImageBitmap(pixels))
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
  return (await designResources(identity)).loadFace(id)
}

export function useDesignGlyphCoverage(identity:string,text:string|undefined,role:MenuTextRole,face:DesignFace|undefined) {
  const [sample,setSample]=useState<{key:string;messages:string[]}>()
  const key=identity && text!==undefined ? JSON.stringify([identity,text,role,face]) : undefined
  useEffect(()=>{
    if (!key || text===undefined) return
    let active=true
    designResources(identity).then(({presenter,roleFace})=>{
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
  const {loadFace,drawText}=await designResources(identity)
  const face=loadFace(id)
  if(signal.aborted) return
  const ctx=canvas.getContext("2d")!
  ctx.clearRect(0,0,canvas.width,canvas.height)
  drawText(ctx,[[{text:"Options Aa 123"}]],canvas.width/2,4,0.8,colour,"sample",67,undefined,face)
}

export async function paintFontChoice(identity:string,id:FontFaceId,canvas:HTMLCanvasElement,name:string,compactSample:boolean,signal:AbortSignal){
  const {presenter,loadFace,drawText}=await designResources(identity)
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
  const [pan,setPan]=useState<{start:Point;delta:Point}|null>(null)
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
            measure:ink=>nextBounds.push({id:sample.id,...ink}),
          })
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
    <canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0}
      aria-label="HUD Design canvas" aria-description={captions.map(sample=>sample.text).join(" · ")}
      className="design-surface" data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onPointerDown={event=>{
        if(event.button!==1)return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        setPan({start:{x:event.clientX,y:event.clientY},delta:{x:0,y:0}})
      }}
      onPointerMove={event=>{if(pan)setPan({...pan,delta:{x:event.clientX-pan.start.x,y:event.clientY-pan.start.y}})}}
      onPointerUp={event=>{
        if(!pan || event.button!==1)return
        const clamp=(n:number)=>Math.max(-100000,Math.min(100000,n))
        changeView({...view,panX:clamp(view.panX+event.clientX-pan.start.x),panY:clamp(view.panY+event.clientY-pan.start.y)})
        setPan(null)
      }}
      onLostPointerCapture={()=>setPan(null)}
      onAuxClick={event=>{if(event.button===1)event.preventDefault()}}
      onClick={event=>{
        const rect=event.currentTarget.getBoundingClientRect()
        const x=(event.clientX-rect.left)*preview.width/rect.width
        const y=(event.clientY-rect.top)*preview.height/rect.height
        // Inspect the frontmost painted caption first when slanted bounds overlap.
        const sample=[...bounds].reverse().find(item=>x>=item.left && x<=item.right && y>=item.top && y<=item.bottom)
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
  typography?:TextLayout)=>CaptionExtent
export function useDesignContent(identity:string,screen:MenuDocument|undefined,raster:Extent){
  type Sample={identity:string;screen:MenuDocument;raster:Extent;logo?:Extent;measure?:MeasureCaption;arrange?:ArrangeChildren}
  const [sample,setSample]=useState<Sample>()
  useEffect(()=>{
    if(!identity || !screen || (screen.id!=="MENUPAGE_START_MENU" && !hasStandardMenuPreview(screen)))return
    let active=true
    designResources(identity).then(({presenter,raster:source,roleFace})=>{
      if(!active)return
      const cache=new Map<string,CaptionExtent>()
      function measure(caption:CaptionLines,role:MenuTextRole="row",size=defaultMenuFontSize,face=roleFace(role),scale=1,
                       verticalScale?:number,typography?:TextLayout) {
        const key=JSON.stringify([role,size,face,scale,verticalScale,typography,...caption.map(line=>line.map(run=>run.text).join(""))])
        const known=cache.get(key)
        if (known) return known
        const extent=measureMenuText(presenter,raster,caption,scale,role,size,face,verticalScale,typography)
        if(cache.size>=64) cache.clear()
        cache.set(key,extent)
        return extent
      }
      const logo=source(stockLogo)
      setSample({identity,screen,raster,logo:{width:logo.width,height:logo.height},measure,arrange:(settings,children)=>arrangeContainer(presenter,settings,children)})
    }).catch(()=>{if(active)setSample({identity,screen,raster})})
    return ()=>{active=false}
  },[identity,screen,raster])
  return sample?.identity===identity && sample.screen===screen && sample.raster===raster?sample:undefined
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
  opacity:number;followFade:boolean;tickAt:number|null;
  shadow?:{x:number;y:number;colour:Rgba8};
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
type SourceOutline={box:LayoutBox;points:FramePoint[];pivot:Point;unit:Point;angle?:number}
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
  if(frame)points=(clipSource?clipPerimeter(points,width,height):points).map(([x,y]):FramePoint=>{
    const point=frame.transformPoint({x,y});return [point.x,point.y]
  })
  points=clipPerimeter(points,width,height)
  if(!points.length)return
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys)
  const box={x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y}
  if(box.width>0 && box.height>0)return {box,points,pivot,unit,angle}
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
                        fade:number,raster:(selection:ImageSelection)=>ImageBitmap,observe?:ObserveShape){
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
  report(mainHighlight,corners)
  const shadow=appearance.shadow
  if(!shadow){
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
  report(mainHighlightShadow,shifted)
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

// DrawStandardMenus sets the source label at (100,97) and the right wrap edge
// at 640 minus MENULABEL_X_MARGIN. Wrapped lines use the installed Standard face.
const sourcePromptLayout:TextLayout={...captionTypography(undefined),align:TextAlign.Left,wrapping:TextWrap.Wrap,
  bound:560,anchorX:100,paddingX:0,menuCoordinates:true,characterSpacing:0,proportional:true,
  lineHeight:0,lineSpacing:0,slant:0}

const fileMessageLayout:TextLayout={...sourcePromptLayout,align:TextAlign.Center,bound:430,anchorX:320}
function statusPanelBox({width,height}:Extent){
  const x=width*95/640,y=height*115/448
  return {x,y,width:width-2*x,height:height-height*165/448-y}
}

type StandardTypography=Record<string,{colour?:string;size:number;face?:DesignFace;pending:boolean}>

function paintStandardMenuText(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,drawText:ReturnType<typeof textSurface>,
  viewport:Extent,screen:MenuDocument,rows:ReturnType<typeof standardMenuRows>,typography:StandardTypography,
  caption:(key:string)=>CaptionLines,labelKey?:string,audioUnavailable=false,fade?:number) {
  const {width,height}=viewport,heading=headingPosition(viewport),scaleX=height/480,scaleY=height/448
  const title=typography[screen.id+"/heading"]
  drawText(ctx,caption(screen.titleKey),heading.x,heading.y,1,title?.colour??"#ff96e1","heading",title?.size,detail,title?.face,undefined,{fade})
  for(const row of rows){
    const style=typography[row.id],prompt=row.action==="MENUACTION_LABEL" && !!labelKey
    const colour=audioUnavailable && row.action==="MENUACTION_LOADRADIO"?"#c35aa5":style?.colour??"#ff96e1"
    drawText(ctx,caption(prompt?labelKey:row.captionKey),width/2+(row.x-320)*scaleX,row.y*scaleY,0.6,colour,
      prompt?"prompt":"row",style?.size,detail,style?.face,undefined,prompt?{fade,typography:sourcePromptLayout}:{fade})
  }
}

export async function paintOutroUnderlay(ctx:CanvasRenderingContext2D,identity:string,logoBox:LayoutBox,logoAlpha:number){
  const {presenter,raster}=await designResources(identity)
  paintMenuBackdrop(ctx,presenter,raster(stockBackground))
  ctx.save()
  ctx.globalAlpha=logoAlpha/255
  ctx.drawImage(raster(stockLogo),logoBox.x,logoBox.y,logoBox.width,logoBox.height)
  ctx.restore()
}

export function StandardMenuDesignCanvas({identity,screen,dictionary,english,preview,view,zoom,selected,measure,audioUnavailable,promptState,typography,statusFill=statusPanelColour,select,navigate,changeView}:{
  identity:string;screen:MenuDocument;dictionary:Readonly<Record<string,string>>;english:Readonly<Record<string,string>>;
  preview:Extent;view:CanvasView;zoom:number;selected:string;audioUnavailable:boolean;promptState?:PromptState;
  typography:StandardTypography;statusFill?:Rgba8;
  measure?:MeasureCaption;select:(id:string)=>void;navigate:(id:string)=>void;changeView:(view:CanvasView)=>void;
}) {
  const surface=useRef<HTMLCanvasElement>(null)
  const detailSurface=useRef<HTMLCanvasElement>(null)
  const [error,setError]=useState("")
  const [pan,setPan]=useState<{start:Point;delta:Point}|null>(null)
  const panX=view.panX+(pan?.delta.x??0), panY=view.panY+(pan?.delta.y??0)
  const rows=useMemo(()=>standardMenuRows(screen.entries),[screen.entries])
  const messageOwner=screen.id+"/small-message"
  const messageTextOwner=messageOwner+"/text"
  const blackMessage=screen.id===loadProgress && promptState==="loaded"
  const messageKey=screen.id===loadProgress && !blackMessage?undefined:fileMessageKey(screen.id)
  const messageText=messageKey?resolveCaption({"text.key":messageKey},dictionary,english):undefined
  const messageStyle=typography[messageTextOwner]
  const messageBounds=messageText && measure?.(messageText.lines,"status",messageStyle?.size,messageStyle?.face,0.42,0.9,fileMessageLayout)
  const lines=messageBounds?.lines??1
  const messageY=(lines>1?192-8*lines:182)*preview.height/448
  const panelBox=statusPanelBox(preview)
  const headingId=screen.id+"/heading",headingStyle=typography[headingId],promptStyle=typography[rows[0]?.id]
  const heading=headingPosition(preview)
  const headerText=resolveCaption({"text.key":screen.titleKey},dictionary,english).lines
  const headingBounds=measure?.(headerText,"heading",headingStyle?.size,headingStyle?.face)
  const labelKey=hasSourcePrompt(screen)?promptKey(screen,promptState):undefined
  const label=labelKey?resolveCaption({"text.key":labelKey},dictionary,english):undefined
  const promptBounds=label && measure?.(label.lines,"prompt",promptStyle?.size,promptStyle?.face,0.6,undefined,sourcePromptLayout)
  const selection=rows.find(row=>row.id===selected)
  const isPrompt=selection?.action==="MENUACTION_LABEL"
  const showAudioHelper=audioUnavailable && selection?.action==="MENUACTION_LOADRADIO"
  const audioHelper=useMemo(()=>showAudioHelper?resolveCaption({"text.key":"FEA_NAH"},dictionary,english):undefined,
    [showAudioHelper,dictionary,english])
  const scaleX=preview.height/480, scaleY=preview.height/448
  const selectedExtent=isPrompt?promptBounds:selection && measure?.(
    resolveCaption({"text.key":selection.captionKey},dictionary,english).lines,"row",
    typography[selection.id]?.size,typography[selection.id]?.face,0.6)
  const typeSignature=JSON.stringify(typography)
  const latestType=useRef(typography);latestType.current=typography

  useEffect(()=>{
    let active=true
    async function paint(){
      const type=latestType.current
      if(Object.values(type).some(owner=>owner.pending))return
      const {presenter,raster,drawText}=await designResources(identity)
      if(!active || !surface.current || !detailSurface.current) return
      const background=raster(stockBackground), logo=raster(stockLogo)
      const canvas=surface.current
      const ctx=canvas.getContext("2d")
      if(!ctx) throw Error("The Design canvas could not initialize")
      const caption=(key:string)=>resolveCaption({"text.key":key},dictionary,english).lines
      const {width,height}=canvas
      if(blackMessage){
        ctx.fillStyle="#000";ctx.fillRect(0,0,width,height)
      }else paintMenuBackdrop(ctx,presenter,background)
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      detail?.context.drawImage(canvas,0,0)
      const heading=headingPosition(canvas)
      if(!blackMessage)paintStandardMenuText(ctx,detail,drawText,canvas,screen,rows,type,caption,labelKey,audioUnavailable)
      if(messageKey){
        const box=statusPanelBox(canvas),style=type[messageTextOwner]
        paintDesignForeground(ctx,detail,target=>{
          target.fillStyle=colourHex(statusFill)
          target.fillRect(box.x,box.y,box.width,box.height)
        })
        drawText(ctx,caption(messageKey),width/2,messageY,0.42,style?.colour??"#ff96e1","status",style?.size,detail,style?.face,undefined,{typography:fileMessageLayout})
        canvas.dataset.messageKey=messageKey
      }else delete canvas.dataset.messageKey
      if(audioHelper) drawText(ctx,audioHelper.lines,heading.x,height-18*scaleY,0.3,"#fff","helper",undefined,detail)
      const at=presenter._studioLogo(width,height,27,8)/4
      const [left,top,edge,bottom]=presenter.HEAPF32.subarray(at,at+4)
      if(!blackMessage)paintDesignForeground(ctx,detail,target=>target.drawImage(logo,left,top,edge-left,bottom-top))
      canvas.dataset.standardScreen=screen.id
      if(labelKey){canvas.dataset.confirmationScreen=screen.id;canvas.dataset.confirmationKey=labelKey}
      else{delete canvas.dataset.confirmationScreen;delete canvas.dataset.confirmationKey}
      canvas.dataset.drawn="true"
    }
    setError("")
    const repaint=()=>void paint().catch(reason=>{if(active)setError(String(reason))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    return ()=>{active=false;stop?.()}
  },[identity,rows,screen.id,screen.titleKey,headingId,typeSignature,labelKey,messageKey,messageTextOwner,messageY,blackMessage,statusFill,audioUnavailable,audioHelper,dictionary,english,preview,scaleX,scaleY,zoom,panX,panY])

  return error?<p role="alert">{error}</p>:<>
    {label?.unavailable && <p role="status" className="absolute top-2 left-2 z-10 rounded bg-popover px-2 py-1 text-xs text-popover-foreground">
      Game text {labelKey} is unavailable.
    </p>}
    <canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0}
      aria-label={`${screen.name} Design canvas`} aria-description={label?.text??audioHelper?.text} className="design-surface" data-zoom={zoom}
      data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onPointerDown={event=>{
        if(event.button!==1)return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        setPan({start:{x:event.clientX,y:event.clientY},delta:{x:0,y:0}})
      }}
      onPointerMove={event=>{if(pan)setPan({...pan,delta:{x:event.clientX-pan.start.x,y:event.clientY-pan.start.y}})}}
      onPointerUp={event=>{
        if(!pan || event.button!==1)return
        const clamp=(n:number)=>Math.max(-100000,Math.min(100000,n))
        changeView({...view,panX:clamp(view.panX+event.clientX-pan.start.x),panY:clamp(view.panY+event.clientY-pan.start.y)})
        setPan(null)
      }}
      onLostPointerCapture={()=>setPan(null)}
      onAuxClick={event=>{if(event.button===1)event.preventDefault()}}
      onClick={event=>{
        const bounds=event.currentTarget.getBoundingClientRect()
        const y=(event.clientY-bounds.top)*448/bounds.height
        const px=(event.clientX-bounds.left)*preview.width/bounds.width,py=(event.clientY-bounds.top)*preview.height/bounds.height
        if(messageKey && px>=panelBox.x && px<=panelBox.x+panelBox.width && py>=panelBox.y && py<=panelBox.y+panelBox.height){
          const text=messageBounds && Math.abs(px-preview.width/2)<=messageBounds.width*scaleX/2 &&
            py>=messageY+messageBounds.top*scaleY && py<=messageY+(messageBounds.top+messageBounds.height)*scaleY
          select(text?messageTextOwner:messageOwner);return
        }
        if(!blackMessage && headingBounds && px<=heading.x && px>=heading.x-headingBounds.width*scaleX &&
           py>=heading.y+headingBounds.top*scaleY && py<=heading.y+(headingBounds.top+headingBounds.height)*scaleY){
          select(headingId);return
        }
        const x=320+(event.clientX-bounds.left-bounds.width/2)*480/bounds.height
        const row=rows.find((item,index)=>{
          if(item.action==="MENUACTION_LABEL")return !!promptBounds && x>=item.x && x<=item.x+promptBounds.width &&
            y>=item.y+promptBounds.top && y<=item.y+promptBounds.top+promptBounds.height
          const nextY=rows[index+1]?.y
          return y>item.y && y<Math.min(item.y+standardMenuLineHeight,nextY && nextY>item.y?nextY:Infinity)
        })
        if(row){select(row.id);if(event.detail===2)navigate(row.id)}
      }}/>
    <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
    {messageKey && (selected===messageOwner || selected===messageTextOwner && messageBounds) && (()=>{
      const box=selected===messageOwner?panelBox:{x:(preview.width-messageBounds!.width*scaleX)/2,y:messageY+messageBounds!.top*scaleY,
        width:messageBounds!.width*scaleX,height:messageBounds!.height*scaleY}
      return <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
        left:`calc(50% + ${panX+(box.x-preview.width/2)*zoom}px)`,top:`calc(50% + ${panY+(box.y-preview.height/2)*zoom}px)`,
        width:box.width*zoom,height:box.height*zoom,
      }}/>
    })()}
    {!blackMessage && selected===headingId && headingBounds && <div className="design-selection" data-owner={headingId} aria-hidden="true" style={{
      left:`calc(50% + ${panX+(heading.x-headingBounds.width*scaleX-preview.width/2)*zoom}px)`,
      top:`calc(50% + ${panY+(heading.y+headingBounds.top*scaleY-preview.height/2)*zoom}px)`,
      width:headingBounds.width*scaleX*zoom,height:headingBounds.height*scaleY*zoom,
    }}/>}
    {selection && selectedExtent && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
      left:`calc(50% + ${panX+(selection.x-320-(isPrompt?0:selectedExtent.width/2))*scaleX*zoom}px)`,
      top:`calc(50% + ${panY+((selection.y+(isPrompt?selectedExtent.top:0))*scaleY-preview.height/2)*zoom}px)`,
      width:selectedExtent.width*scaleX*zoom,height:selectedExtent.height*scaleY*zoom,
    }}/>}
  </>
}

type PointerDelta={startX:number;startY:number;dx:number;dy:number}
type ResizeGesture=PointerDelta & {kind:"image-resize";element:MovableElement;pointer:number;handle:readonly [ResizeAxis,ResizeAxis];
  box:LayoutBox;scaleX:number;scaleY:number;anchorScale:Point;viewport:string;
  transform?:ImageTransform;aspectLocked:boolean;minimumSize:number;limits:ImageSizeBounds}
type MoveSelection={ids:string[];roots:MovableElement[];revision:number}
type TransformTarget={
  id:MovableElement;position:Point;placement:number;center:Point;angle:number;reflected:boolean
  toPosition:DOMMatrix;sizeOffset:DOMMatrix
  size?:Extent;limits?:ImageSizeBounds;minimum:number;uniform:boolean;managed:boolean
}
type HandleGesture=PointerDelta & {
  kind:"selection-transform";pointer:number;revision:number;ids:string[];viewport:string
  box:LayoutBox;targets:TransformTarget[];source?:{owner:string;angle:number;pivot:Point};handle:readonly [ResizeAxis,ResizeAxis]|"rotate";start:Point;pointerToLocal:DOMMatrix
}
function linear(matrix:DOMMatrix){
  return new DOMMatrix([matrix.a,matrix.b,matrix.c,matrix.d,0,0])
}
function transformAt(gesture:HandleGesture):TransformCommand{
  const {box,targets,handle}=gesture
  const center=gesture.source?.pivot??{x:box.x+box.width/2,y:box.y+box.height/2}
  const delta=gesture.pointerToLocal.transformPoint({x:gesture.dx,y:gesture.dy})
  const from=gesture.start
  const radians=Math.atan2(from.y+delta.y-center.y,from.x+delta.x-center.x)-Math.atan2(from.y-center.y,from.x-center.x)
  const around=new DOMMatrix().translate(center.x,center.y).rotate(radians*180/Math.PI).translate(-center.x,-center.y)
  const transforms:Record<string,SelectionTransform>={}
  let resized=box
  if(handle!=="rotate"){
    const min={width:0.01,height:0.01},max={width:Infinity,height:Infinity}
    for(const target of targets){
      for(const axis of ["width","height"] as const){
        const ratio=box[axis]/target.size![axis]
        min[axis]=Math.max(min[axis],ratio*Math.max(0.01,target.minimum,target.limits!.min[axis]))
        max[axis]=Math.min(max[axis],ratio*target.limits!.max[axis])
      }
    }
    resized=resizeImageBox(box,delta,handle,undefined,targets.some(t=>t.uniform),{x:1,y:1},0,{min,max})
  }
  const preserve=(value:number,original:number)=>Math.abs(original-value)<1e-8?original:normalizeAuthoredNumber(value)
  function rotated(original:number,reflected=false){
    const deltaAngle=Math.atan2(Math.sin(radians),Math.cos(radians))*180/Math.PI
    let angle=original+(reflected?-deltaAngle:deltaAngle)
    if(angle>360)angle-=360
    if(angle< -360)angle+=360
    return preserve(angle,original)
  }
  if(gesture.source)transforms[gesture.source.owner]={rotation:rotated(gesture.source.angle)}
  for(const target of targets){
    const at=target.center,scale={x:resized.width/box.width,y:resized.height/box.height}
    const to=handle==="rotate"?around.transformPoint(at):{x:resized.x+(at.x-box.x)*scale.x,y:resized.y+(at.y-box.y)*scale.y}
    const shift=target.toPosition.transformPoint({x:to.x-at.x,y:to.y-at.y})
    let x=target.position.x+shift.x,y=target.position.y+shift.y
    if(handle==="rotate"){
      transforms[target.id]={x:target.managed?target.position.x:preserve(x,target.position.x),y:target.managed?target.position.y:preserve(y,target.position.y),rotation:rotated(target.angle,target.reflected)}
    }else{
      const size=target.size!
      const width=preserve(size.width*scale.x,size.width),height=preserve(size.height*scale.y,size.height)
      const offset=target.sizeOffset.transformPoint({x:(width-size.width)/2,y:(height-size.height)/2})
      x-=offset.x;y-=offset.y
      transforms[target.id]={x:target.managed?target.position.x:preserve(x,target.position.x),y:target.managed?target.position.y:preserve(y,target.position.y),width,height}
    }
  }
  return {command:handle==="rotate"?"rotate-selection":"resize-selection",elements:gesture.ids,expectedRevision:gesture.revision,transforms}
}
type Gesture=(PointerDelta & {kind:"pan"|MovableElement;selection?:MoveSelection}) | ResizeGesture | HandleGesture
const resizeHandles=[
  [-1,-1], [0,-1], [1,-1], [1,0], [1,1], [0,1], [-1,1], [-1,0],
] as const
const resizeCursors=["ew-resize","nwse-resize","ns-resize","nesw-resize"]
const directions:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}}
type KeyGesture={element:MovableElement;delta:Point;keys:Set<string>;selection?:MoveSelection}
type HeadingDraw={
  caption:CaptionLines;colour:string;opacity:number;size:number;scale:number;face?:DesignFace;paint:MenuTextPaint;
  position:Point;padding:BoxEdges;
  measureAt:(anchorX:number)=>{extent?:CaptionExtent;box?:Extent & {sizing:SizingMode}};
}
export type DesignTextRow=MenuTextRow & {
  opacity:number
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
  if(!from || !to || from===to || t===1)return to
  const rgba=(hex:string)=>[1,3,5,7].map(offset=>parseInt(hex.slice(offset,offset+2),16))
  const start=rgba(from)
  return "#"+rgba(to).map((value,index)=>Math.round(start[index]+(value-start[index])*t).toString(16).padStart(2,"0")).join("")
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
  bounds:ImageSizeBounds;horizontal:LayoutAnchor;vertical:LayoutAnchor}

function textAlignment(row?:DesignTextRow) {
  return row?.presentation?alignmentFraction(row.presentation.paint.typography.align):0.5
}

function drawInCaptionBox(targets:CanvasRenderingContext2D[],box:{left:number;top:number;right:number;bottom:number}|undefined,draw:()=>void) {
  if(!box){draw();return}
  for(const target of targets){
    target.save()
    target.beginPath()
    target.rect(box.left,box.top,Math.max(0,box.right-box.left),Math.max(0,box.bottom-box.top))
    target.clip()
  }
  try{draw()}finally{for(const target of targets)target.restore()}
}

export function DesignCanvas({contextCommands,arranging,hidden,selectionIds,selectMany,moveSelection,identity,revision,hierarchy,containerFields,containerOriginals,visualOrder,x:sourceX,y:sourceY,logoOpacity,logoAnchorX,logoAnchorY,images,imageLayouts,backdrop,highlight,measureHighlight,inspectHighlight,
  authoredImages,cursor,samplePointer,headings,previousScreen,previousTypography,dictionary,english,resolveRows,extent,paddingFor,hitSettings,lineHeight,select,navigate,view,zoom,preview,selected,nudge,changeView,move,resizeImage,previewImageResize,previewTransform,previewMotion,commitTransform,logoAspectLocked,logoMinimumSize,logoSizeBounds,locked,
  interactionPreview,eligibleFocus:declaredFocus,preferredFocus,neighbors,canActivate,focusLabel}:{arranging?:ArrangedScene;identity:string;revision:number;hierarchy:import("../../core/menu-document").MenuHierarchy;containerFields:import("../../core/menu-document").FieldValues;containerOriginals:import("../../core/menu-document").FieldValues;visualOrder:readonly string[];x:number;y:number;logoOpacity:number;
  backdrop:BackdropAppearance;
  highlight?:HighlightAppearance;
  measureHighlight:(row:MenuTextRow)=>number|undefined;
  inspectHighlight:(readout:HighlightReadout|undefined)=>void;
  cursor?:CursorAppearance;
  samplePointer?:(point:Point|null)=>void;
  images:{logo:ImageSelection;background:ImageSelection};
  imageLayouts:{logo:ImageLayout;background:ImageLayout};
  authoredImages:DesignImageDraw[];
  headings:ReadonlyMap<MovableElement,HeadingDraw>;
  previousScreen?:MenuDocument;previousTypography:StandardTypography;
  dictionary:Readonly<Record<string,string>>;
  english:Readonly<Record<string,string>>;
  resolveRows:(positions?:ReadonlyMap<MovableElement,Point>,focused?:string,hovered?:string,pressed?:string)=>DesignTextRow[];
  extent:(element:MovableElement)=>(Extent & {sizing:SizingMode})|undefined;
  paddingFor:(element:MenuTextRow["id"])=>BoxEdges;
  hitSettings:(element:MenuTextRow["id"])=>ReturnType<typeof mainMenuHitSettings>;
  lineHeight:number;
  locked:(id:string)=>boolean;
  hidden:(id:string)=>boolean;
  preview:{width:number;height:number};
  selected:string;nudge:(element:MovableElement,delta:Point)=>Promise<void>;
  navigate:(id:MovableElement)=>void;
  interactionPreview:boolean;
  eligibleFocus:readonly string[];
  preferredFocus?:string|null;
  neighbors:(id:string)=>InteractionReferences;
  canActivate:(id:string)=>boolean;
  focusLabel:(id:string)=>string|undefined;
  select:(id:string)=>void;view:CanvasView;zoom:number;changeView:(view:CanvasView)=>void;
  previewMotion:(revision:number,positions?:Record<string,Point>)=>void;
  previewTransform:(revision:number,fields?:FieldValues)=>void;commitTransform:(command:TransformCommand)=>Promise<void>;
  resizeImage:(element:MovableElement,box:LayoutBox)=>Promise<void>;
  previewImageResize:(element?:MovableElement,box?:LayoutBox)=>void;
  logoAspectLocked:boolean;
  logoMinimumSize:number;
  logoSizeBounds:ImageSizeBounds;
  logoAnchorX:LayoutAnchor;
  logoAnchorY:LayoutAnchor;
  contextCommands:(ids:string[],target:string)=>React.ReactNode;
  selectionIds:string[];selectMany:(ids:string[])=>void;
  moveSelection:(elements:string[],moves:Record<string,{position:Point}>,expectedRevision:number)=>Promise<void>;
  move:(element:MovableElement,position:Point)=>Promise<void>}) {
  const surface = useRef<HTMLCanvasElement>(null)
  const detailSurface = useRef<HTMLCanvasElement>(null)
  const [contextTarget,setContextTarget]=useState<string>()
  const logoRect = useRef<number[]>([])
  const logoInverse = useRef<DOMMatrix|undefined>(undefined)
  const [error,setError] = useState("")
  const [drag,setDrag]=useState<Gesture|null>(null)
  const [marquee,setMarquee]=useState<{start:Point;end:Point;pointer:number;revision:number;viewport:string;add:boolean}|null>(null)
  const paintedParts=useRef<Record<string,SourceOutline>>({})
  const [sourceGeometry,setSourceGeometry]=useState<{key:string;shapes:Record<string,SourceOutline>}>()
  const sourceKey=JSON.stringify([identity,revision,preview.width,preview.height])
  const inspectSource=!interactionPreview && selectionIds.some(id=>
    Object.hasOwn(hierarchy.parts,id) || Object.values(hierarchy.parts).some(children=>children.includes(id)))
  const sourceShapes=inspectSource && sourceGeometry?.key===sourceKey?sourceGeometry.shapes:{}

  function clearDrag(){
    setMarquee(null)
    if(drag && drag.kind!=="pan")previewMotion(revision)
    if(drag?.kind==="selection-transform")previewTransform(drag.revision)
    if(drag?.kind==="image-resize")previewImageResize()
    setDrag(null)
  }
  useEffect(()=>()=>{previewImageResize();previewTransform(-1);previewMotion(-1)},[previewImageResize,previewTransform,previewMotion])
  const held=useRef<KeyGesture|null>(null)
  const [keyPreview,setKeyPreview]=useState<KeyGesture|null>(null)
  const [pendingKeys,setPendingKeys]=useState<KeyGesture[]>([])
  function clearKeys(){held.current=null;setKeyPreview(null)}
  const committing=useRef(false)
  const [previewFocus,setPreviewFocus]=useState<{id:string;preferred?:string|null}>()
  const [hovered,setHovered]=useState<string>()
  const [pressed,setPressed]=useState<string>()
  const press=useRef<{row:MovableElement;pointer:number}|{row:MovableElement;key:string}|null>(null)
  const buttonMotion=useRef(new Map<string,ButtonMotion>())
  const buttonLayer=useRef<HTMLCanvasElement|undefined>(undefined)
  const containerBuffers=useRef<ContainerBuffer[]>([])
  function clearPress(){
    press.current=null
    setPressed(undefined)
  }
  const [clippedFocus,setClippedFocus]=useState<readonly string[]>([])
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
  const logoProjection=logoViewProjection(preview,logoAnchorX,logoAnchorY)
  const authoredById=new Map<string,DesignImageDraw>(authoredImages.map(image=>[image.id,image]))
  const isContainer=(id:string)=>authoredInstance(id) && Object.hasOwn(hierarchy.children,id)
  const structuralContainer=(id:string)=>isContainer(id) && !authoredById.get(id)?.layout.surface
  const scaleX=preview.height/480,scaleY=preview.height/448
  const logicalProjection={x:{scale:scaleX,offset:preview.width/2-320*scaleX},y:{scale:scaleY,offset:0}}
  function backdropOwnerProjection(id:string,parent:Extent){
    const fields={...containerOriginals[id],...containerFields[id]}
    return logoViewProjection(parent,fields[layoutAnchorX]??LayoutAnchor.Source,fields[layoutAnchorY]??LayoutAnchor.Source)
  }
  const backdropProjection=backdropOwnerProjection(mainBackdrop,preview)
  const backdropExtent=extent(mainBackdrop)!
  const backdropSize={width:backdropExtent.width*backdropProjection.x.scale,height:backdropExtent.height*backdropProjection.y.scale}
  const drawableBackdrop=backdropSize.width>0 && backdropSize.height>0
  const backdropScale={x:backdropSize.width/preview.width,y:backdropSize.height/preview.height}
  const padding=paddingFor(mainBackdrop)
  const contentWidth=Math.max(0,backdropExtent.width-padding.left-padding.right)
  const contentHeight=Math.max(0,backdropExtent.height-padding.top-padding.bottom)
  const contentSize={width:contentWidth*backdropProjection.x.scale,height:contentHeight*backdropProjection.y.scale}
  const paintsBackdrop=contentSize.width>0 && contentSize.height>0
  const contentScale={x:contentSize.width/preview.width,y:contentSize.height/preview.height}
  const backgroundProjection=backdropOwnerProjection(mainBackground,contentSize)
  const childUnit=paintsBackdrop?{x:backgroundProjection.x.scale/contentScale.x,y:backgroundProjection.y.scale/contentScale.y}:{x:0,y:0}
  function placedProjection(id:string,horizontal:LayoutAnchor,vertical:LayoutAnchor,source:typeof logicalProjection,localSource=source){
    // Coordinates keep their creation basis when an element is reparented.
    const owner=hierarchyAncestors(id,hierarchy.creationParents).find(isContainer)
    if(!owner){
      const anchored=logoViewProjection(preview,horizontal,vertical)
      return {x:horizontal===LayoutAnchor.Source?source.x:anchored.x,y:vertical===LayoutAnchor.Source?source.y:anchored.y}
    }
    const parent=authoredById.get(owner)?.size??arranging?.sizes.get(owner)
    const original=containerOriginals[owner]
    const dx=horizontal===LayoutAnchor.Source?0:((parent?.width??original["layout.width"])-original["layout.width"])*horizontal/2
    const dy=vertical===LayoutAnchor.Source?0:((parent?.height??original["layout.height"])-original["layout.height"])*vertical/2
    return {x:horizontal===LayoutAnchor.Source?localSource.x:{scale:scaleX,offset:logicalProjection.x.offset+dx*scaleX},
      y:vertical===LayoutAnchor.Source?localSource.y:{scale:scaleY,offset:dy*scaleY}}
  }
  function projectionFor(image:DesignImageDraw){
    if(isContainer(image.id))return logicalProjection
    return placedProjection(image.id,image.horizontal,image.vertical,logoViewProjection(preview,LayoutAnchor.Source,LayoutAnchor.Source),logicalProjection)
  }
  function captionProjection(id:MovableElement){
    const source=headings.has(id)?{x:{scale:preview.width/640,offset:0},y:logicalProjection.y}:logicalProjection
    const horizontal=containerFields[id]?.[layoutAnchorX]??containerOriginals[id]?.[layoutAnchorX]??LayoutAnchor.Source
    const vertical=containerFields[id]?.[layoutAnchorY]??containerOriginals[id]?.[layoutAnchorY]??LayoutAnchor.Source
    if(horizontal===LayoutAnchor.Source && vertical===LayoutAnchor.Source)return source
    return placedProjection(id,horizontal,vertical,source)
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
  function keyOffset(id:MovableElement,at:Point,burst:KeyGesture){
    if(!burst.selection)return burst.element===id?offsetPosition(id,at,burst.delta):at
    if(!burst.selection.roots.includes(id))return at
    if(id===mainBackground && paintsBackdrop){
      const parent=linear(contentFrame?.inverse()??new DOMMatrix())
      const delta=parent.transformPoint({x:burst.delta.x*scaleX,y:burst.delta.y*scaleY})
      return offsetPosition(id,at,{x:delta.x/childUnit.x,y:delta.y/childUnit.y})
    }
    const parent=new DOMMatrix([...hierarchy.containerWorld[hierarchy.parents[id]]]).inverse()
    const dx=parent.a*burst.delta.x+parent.c*burst.delta.y,dy=parent.b*burst.delta.x+parent.d*burst.delta.y
    return {x:dx?normalizeAuthoredNumber(at.x+dx):at.x,y:dy?normalizeAuthoredNumber(at.y+dy):at.y}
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
    const delta=gesture && gesture.kind!=="image-resize" && gesture.kind!=="selection-transform" && (gesture.selection?gesture.selection.roots.includes(id):gesture.kind===id)?gesture:{dx:0,dy:0}
    const changed=Math.max(Math.abs(delta.dx),Math.abs(delta.dy))>=3
    const limit=(n:number)=>normalizeAuthoredNumber(Math.max(-16384,Math.min(16384,n)))
    const image=authoredById.get(id)
    const {x,y}=basePosition(id)
    if(keyPreview || pendingKeys.length){
      let at={x,y}
      for(const burst of pendingKeys) at=keyOffset(id,at,burst)
      return keyPreview?keyOffset(id,at,keyPreview):at
    }
    if(id===mainBackground){
      if(!changed || !paintsBackdrop)return {x,y}
      const deltaInParent=linear(contentFrame?.inverse()??new DOMMatrix()).transformPoint({x:delta.dx/zoom,y:delta.dy/zoom})
      return {x:limit(x+deltaInParent.x/childUnit.x),y:limit(y+deltaInParent.y/childUnit.y)}
    }
    const projection=image?projectionFor(image):id===mainLogo?logoProjection:id===mainBackdrop?backdropProjection:captionProjection(id)
    const xScale=projection.x.scale,yScale=projection.y.scale
    const shift=localDelta(id,delta.dx/zoom,delta.dy/zoom)
    const frame=hierarchy.frames[id]
    const du=shift.x/xScale,dv=shift.y/yScale
    const dx=frame?frame[0]*du+frame[2]*dv:du,dy=frame?frame[1]*du+frame[3]*dv:dv
    return {x:changed && dx?limit(x+dx):x,y:changed && dy?limit(y+dy):y}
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
      const width=values["layout.width"]??0,height=values["layout.height"]??0
      // Arrangement bounds are canvas pixels; the inherited frame here is in
      // logical design coordinates. A Container's authored extent is the
      // stable local pivot in either space.
      const cx=width>0?width/2:0
      const cy=height>0?height/2:0
      // Construct the affine coefficients directly. Chromium's translate()
      // rounds fractional offsets and can undo a source-preserving reparent
      // by a fraction of a texel after its inverse is composed.
      const {a,b,c,d}=new DOMMatrix().rotate(values["transform.rotation"]??0)
        .scale(values["transform.flipX"]?-1:1,values["transform.flipY"]?-1:1)
      const world=inherited.multiply(new DOMMatrix([a,b,c,d,at.x+cx-a*cx-c*cy,at.y+cy-b*cx-d*cy]))
      containerWorld.set(id,world)
      if((container?.layout.overflow??values["layout.overflow"])===ImageOverflow.Clip && (bounds || container)){
        const width=bounds?.width??container!.size.width,height=bounds?.height??container!.size.height
        const radius=fittedRadius(container?.layout.surface?.radius??0,width,height)
        const transform=spaceToPixels.multiply(world).translate(bounds?.x??0,bounds?.y??0)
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
  const imageExtent=extent(mainBackground)!
  const imagePosition=position(mainBackground,drag)
  const backgroundBox=paintsBackdrop?{
    x:backgroundProjection.x.offset/contentScale.x+imagePosition.x*childUnit.x,
    y:backgroundProjection.y.offset/contentScale.y+imagePosition.y*childUnit.y,
    width:imageExtent.width*childUnit.x,height:imageExtent.height*childUnit.y,
  }:undefined
  const isolateBackdrop=!!contentFrame || backdrop.groupOpacity!==1 || visualOrder[0]!==mainBackdrop
  const backdropGroup=useMemo(()=>isolateBackdrop?new OffscreenCanvas(preview.width,preview.height):null,
    [isolateBackdrop,preview.width,preview.height])
  const visibleOverflow=(containerFields[mainBackdrop]?.[imageOverflow]??containerOriginals[mainBackdrop][imageOverflow])===ImageOverflow.Visible
  const spillSurface=useMemo(()=>visibleOverflow && contentFrame?new OffscreenCanvas(preview.width,preview.height):null,
    [visibleOverflow,!!contentFrame,preview.width,preview.height])
  const viewportKey=`${preview.width}/${preview.height}/${zoom}/${view.panX}/${view.panY}/${logoAnchorX}/${logoAnchorY}`
  useEffect(()=>{setMarquee(null)},[identity,revision,viewportKey,interactionPreview])
  const marqueeBox=marquee && dragRectangle(marquee.start,marquee.end)
  function resizeBox(gesture:ResizeGesture){
    if(gesture.viewport!==viewportKey || Math.max(Math.abs(gesture.dx),Math.abs(gesture.dy))<3) return gesture.box
    const delta=localDelta(gesture.element,gesture.dx,gesture.dy)
    const origin=nativePoint(gesture.element,gesture.box)
    const box=resizeImageBox({...gesture.box,x:origin.x,y:origin.y},{x:delta.x/gesture.scaleX,y:delta.y/gesture.scaleY},
      gesture.handle,gesture.transform,gesture.aspectLocked,gesture.anchorScale,gesture.minimumSize,gesture.limits)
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
  const projectedImages=authoredImages.map(image=>{
    const adjusted=resizeOwner===image.id?resized:undefined
    const local=nativePoint(image.id,adjusted??position(image.id,drag)),size=adjusted??image.size,projection=projectionFor(image)
    const bounds=arranging?.bounds.get(image.id)
    const origin={x:(local.x+(bounds?.x??0))*projection.x.scale+projection.x.offset,y:(local.y+(bounds?.y??0))*projection.y.scale+projection.y.offset}
    return {image,local,size,projection,origin,destination:{width:size.width*scaleX,height:size.height*scaleY}}
  })
  const gesturePositions=new Map<MovableElement,Point>()
  for(const row of rows){
    const point=position(row.id,drag)
    if(point.x!==row.x || point.y!==row.y) gesturePositions.set(row.id,point)
  }
  const editedRows=gesturePositions.size?resolveRows(gesturePositions,focused,hovered,pressed):rows
  const drawnRows=editedRows.map(row=>{
    const point=nativePoint(row.id,row),projection=captionProjection(row.id)
    // Rows share logical coordinates with the original hit bands and highlight.
    const x=projection.x===logicalProjection.x?point.x:(point.x*projection.x.scale+projection.x.offset-logicalProjection.x.offset)/scaleX
    const y=projection.y===logicalProjection.y?point.y:(point.y*projection.y.scale+projection.y.offset)/scaleY
    return x===row.x && y===row.y?row:{...row,x,y}
  })
  const imagesByOwner=new Map<string,typeof projectedImages[number]>(projectedImages.map(layer=>[layer.image.id,layer]))
  const rowsByOwner=new Map<string,DesignTextRow>(drawnRows.map(row=>[row.id,row]))
  const selectedRow=rowsByOwner.get(selected)
  const selectedImage=imagesByOwner.get(selected)
  const logoVisible=imageLayouts.logo.visible!==false
  const savedLogoSize=extent(mainLogo)
  const logoSize=logoResize??savedLogoSize
  const selectionTransform=selected===mainLogo?imageLayouts.logo.transform:selectedImage?.image.layout.transform
  const resizeSize=selected===mainLogo?savedLogoSize:selectedImage?.image.size
  const resizeProjection=selectedImage?.projection??logoProjection
  const bothAxes=(id:string,policy:number)=>(["width","height"] as const).every(axis=>
    axisPolicy(containerFields[id]??{},containerOriginals[id]??{},axis)===policy)
  const fixedContainer=(id:string)=>bothAxes(id,1)
  const showResize=movable(selected) && resizeSize?.sizing===SizingMode.Fixed && (!isContainer(selected) || fixedContainer(selected)) &&
    resizeSize.width>0 && resizeSize.height>0 && !locked(selected)
  const panX=view.panX+(drag?.kind==="pan"?drag.dx:0),panY=view.panY+(drag?.kind==="pan"?drag.dy:0)
  const previousTypeSignature=JSON.stringify(previousTypography)
  const anchor=headingPosition(preview)
  const headingLayers=new Map([...headings].map(([id,heading])=>{
    const point=nativePoint(id,position(id,drag))
    const projection=captionProjection(id)
    const headingOrigin={x:point.x*projection.x.scale+projection.x.offset,y:point.y*projection.y.scale+projection.y.offset}
    const typography=heading.paint.typography
    const headingAlignment=typography?alignmentFraction(typography.align):1
    const wrapAnchor=typography && typography.wrapping!==TextWrap.NoWrap?point.x:heading.position.x
    const size=heading.measureAt(wrapAnchor),headingBox=size.box
    const headingBounds=size.extent && headingBox && headingBox.width>0 && headingBox.height>0?{
      left:headingOrigin.x-headingBox.width*scaleX*headingAlignment,top:headingOrigin.y+size.extent.top*scaleY,
      width:headingBox.width*scaleX,height:headingBox.height*scaleY,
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
  function imageBox(id:string,origin:Point,size:Extent,layout:ImageLayout){
    if(layout.visible===false)return
    const destination={width:size.width*scaleX,height:size.height*scaleY}
    visualBoxes.set(id,{...origin,...destination,matrix:imageRectMatrix(origin,destination,size,layout.transform)})
  }
  if(logoSize)imageBox(mainLogo,logoOrigin,logoSize,imageLayouts.logo)
  for(const {image,origin,size} of projectedImages)imageBox(image.id,origin,size,image.layout)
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
      const origin=spaceToPixels.transformPoint({x:at.x+box.x,y:at.y+box.y})
      // Match the centre used for descendant placement, including drag and key previews.
      const pivot=spaceToPixels.transformPoint({x:at.x+(fields["layout.width"]??0)/2,y:at.y+(fields["layout.height"]??0)/2})
      const matrix=imageTransformMatrix(pivot,{width:scaleX,height:scaleY},
        {rotation:fields["transform.rotation"]??0,flipX:!!fields["transform.flipX"],flipY:!!fields["transform.flipY"]})
      visualBoxes.set(id,{x:origin.x,y:origin.y,width:box.width*scaleX,height:box.height*scaleY,matrix})
    }
    projectHierarchy(visualBoxes)
  }
  const selectedBox=interactionPreview?undefined:visualBoxes.get(selected)
  const selectionMatrix=selectedBox?.matrix && linear(selectedBox.matrix)
  const selectionAxes=linear(layerFrames.get(selected)??new DOMMatrix()).multiply(selectionMatrix??new DOMMatrix())
  // A transparent Container's selection bounds enclose descendant geometry;
  // an empty Container exposes only its editor origin handle.
  function boundsForSelection(ids:readonly string[]){
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    function include(owner:string,origin:Point,size:Extent,shape?:DOMMatrix){
      const frame=layerFrames.get(owner)
      for(const x of [origin.x,origin.x+size.width])for(const y of [origin.y,origin.y+size.height]){
        const local=shape?.transformPoint({x,y})??{x,y}
        const point=frame?.transformPoint(local)??local
        left=Math.min(left,point.x);top=Math.min(top,point.y)
        right=Math.max(right,point.x);bottom=Math.max(bottom,point.y)
      }
    }
    const children=[...ids]
    const seen=new Set<string>()
    while(children.length){
      const child=children.pop()!
      if(seen.has(child) || hidden(child))continue
      seen.add(child)
      if(child===mainBackdrop){
        if(drawableBackdrop)include(child,{x:0,y:0},preview,backdropFrame)
        continue
      }
      if(structuralContainer(child)){
        const box=visualBoxes.get(child)
        if(box && (fixedContainer(child) || (containerFields[child]?.["layout.flow"]??containerOriginals[child]?.["layout.flow"]??0)>0))include(child,box,box,box.matrix)
        else children.push(...hierarchy.children[child])
        continue
      }
      children.push(...hierarchy.parts[child]??[])
      const source=sourceShapes[child]
      if(source)include("",source.box,source.box)
      const box=visualBoxes.get(child)
      if(box)include(child,box,box,box.matrix)
    }
    if(left===Infinity){
      if(ids.length!==1 || hidden(ids[0]) || !containerWorld.has(ids[0]) || hierarchy.children[ids[0]]?.length)return
      const origin=spaceToPixels.multiply(containerWorld.get(ids[0])!).transformPoint({x:0,y:0})
      const edge=12/zoom
      return {x:origin.x-edge/2,y:origin.y-edge/2,width:edge,height:edge}
    }
    return {x:left,y:top,width:right-left,height:bottom-top}
  }
  const fixedCaption=(selectedRow || movable(selected) && headingLayers.get(selected)?.headingBounds) && movable(selected) && extent(selected)?.sizing===SizingMode.Fixed
  const aggregate=selectionIds.length>1 || structuralContainer(selected) || inspectSource || fixedCaption
  const groupBounds=interactionPreview || !aggregate?undefined:boundsForSelection(selectionIds)
  const handleBounds=groupBounds??(!interactionPreview && (selectedImage || selected===mainLogo || selectedRow || movable(selected) && headingLayers.has(selected))?boundsForSelection([selected]):undefined)
  const transformRoots=handleBounds && selectionIds.every(id=>movable(id) && !locked(id) && hierarchy.available.includes(id))?
    hierarchyMoveRoots(hierarchy,selectionIds).filter(movable):[]
  const backdropGrip=selectionIds.length===1 && selected===mainBackdrop
  const gripUnits=backdropGrip?{x:backdropProjection.x.scale,y:backdropProjection.y.scale}:{x:scaleX,y:scaleY}
  const gripSpace=backdropGrip?new DOMMatrix().scale(1/gripUnits.x,1/gripUnits.y):pixelsToSpace
  function targetsFor(resizing:boolean){
    const targets:TransformTarget[]=[]
    const sizingChild=resizing && handleBounds && selectionIds.includes(mainBackground) &&
      selectionIds.every(id=>movable(id) && !locked(id) && (id===mainBackground || hierarchy.available.includes(id)))
    const pending=sizingChild?hierarchyMoveRoots(hierarchy,selectionIds).filter(movable):[...transformRoots]
    if(sizingChild && !pending.includes(mainBackdrop) && !pending.includes(mainBackground))pending.push(mainBackground)
    while(pending.length){
      const id=pending.pop()!
      if(resizing && id===mainBackground){
        const visible=boundsForSelection([id])
        if(!visible || !backgroundBox || imageExtent.sizing!==SizingMode.Fixed || !imageExtent.width || !imageExtent.height)return []
        const fields={...containerOriginals[id],...containerFields[id]}
        const parent=contentFrame??new DOMMatrix()
        const childFrame=parent.scale(childUnit.x,childUnit.y)
        const origin={x:backgroundBox.x+backgroundBox.width/2,y:backgroundBox.y+backgroundBox.height/2}
        const angle=fields["transform.rotation"]??0
        targets.push({id,managed:false,position:basePosition(id),placement:PlacementMode.Explicit,
          center:gripSpace.transformPoint(parent.transformPoint(origin)),angle,reflected:childFrame.a*childFrame.d-childFrame.b*childFrame.c<0,
          size:imageExtent,toPosition:linear(childFrame.inverse()).scale(gripUnits.x,gripUnits.y),sizeOffset:new DOMMatrix(),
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
      const dimensions=measuredContainer?{...arranging!.sizes.get(id)!,sizing:SizingMode.Fixed}:
        backdropRoot?backdropExtent:id===mainLogo?savedLogoSize:image?.image.size??(caption?extent(id):undefined)
      if(!container && (image?.image.layout.visible===false || id===mainLogo && !logoVisible || !dimensions?.width || !dimensions.height))return []
      if(resizing && dimensions?.sizing!==SizingMode.Fixed)return []
      const projection=image?.projection??(id===mainLogo?logoProjection:backdropRoot?backdropProjection:captionProjection(id))
      const basis=layerFrames.get(id)??new DOMMatrix()
      const frame=linear(new DOMMatrix(hierarchy.frames[id]?[...hierarchy.frames[id]]:undefined))
      const nativeScale={x:projection.x.scale,y:projection.y.scale}
      const local=frame.scale(1/nativeScale.x,1/nativeScale.y)
      const visual=container && !measuredContainer?undefined:boundsForSelection([id])
      if(!container && !visual)return []
      const fields={...containerOriginals[id],...containerFields[id]}
      const center=container && (!resizing || !measuredContainer)?containerWorld.get(id)!.transformPoint({
        x:fields["layout.width"]>0?fields["layout.width"]/2:0,y:fields["layout.height"]>0?fields["layout.height"]/2:0}):gripSpace.transformPoint({
        x:visual!.x+visual!.width/2,y:visual!.y+visual!.height/2})
      const transform=caption || backdropRoot?imageTransformFor(fields):id===mainLogo?imageLayouts.logo.transform:image?.image.layout.transform
      const angle=container?(containerFields[id]?.["transform.rotation"]??containerOriginals[id]["transform.rotation"]):transform?.rotation??0
      const alignment=isImage || container || backdropRoot?0:heading?.headingAlignment??textAlignment(row)
      const limits=isImage?image?.image.bounds??logoSizeBounds:imageSizeBounds(fields)
      const proportional=isImage?(image?.image.aspectLocked??logoAspectLocked):fields[aspectLock]===1
      const minimum=isImage?(image?.image.minimumSize??logoMinimumSize):row?.button?.minimumSize??0
      if(row){
        const hit=hitSettings(row.id)
        if(hit.mode===HitArea.Insets){
          // A rounded dimension must leave positive space between both hit insets.
          limits.min.width=Math.max(limits.min.width,normalizeAuthoredNumber(hit.insets.left+hit.insets.right+0.01))
          limits.min.height=Math.max(limits.min.height,normalizeAuthoredNumber(hit.insets.top+hit.insets.bottom+0.01))
        }
      }
      targets.push({id,managed:arranging?.origins.has(id)??false,position:basePosition(id),placement:containerFields[id]?.["layout.placement"]??containerOriginals[id]["layout.placement"],center,angle,reflected:basis.a*basis.d-basis.b*basis.c<0,size:dimensions,
        toPosition:local.multiply(linear(basis.inverse())).scale(gripUnits.x,gripUnits.y),sizeOffset:backdropRoot?frame:local.scale(scaleX*(1-2*alignment),scaleY),
        uniform:!!(angle%180 || Math.abs(basis.b)>1e-9 || Math.abs(basis.c)>1e-9 || proportional),
        limits,minimum})
    }
    return targets
  }
  const sourceRotation=selectionIds.length===1 && !locked(selected)?sourceShapes[selected]:undefined
  const rotationTargets=targetsFor(false)
  const resizeTargets=aggregate?targetsFor(true):[]
  function beginTransform(event:React.PointerEvent,handle:HandleGesture["handle"],targets:TransformTarget[]){
    const canvas=surface.current
    if(!canvas || !handleBounds || (!targets.length && sourceRotation?.angle===undefined) || drag || committing.current || held.current || pendingKeys.length || event.button!==0)return
    event.preventDefault()
    canvas.focus()
    canvas.setPointerCapture(event.pointerId)
    clickHit.current=null;firstClick.current=null
    const rect=canvas.getBoundingClientRect()
    const rotating=handle==="rotate"?sourceRotation:undefined
    const basis=rotating?.unit??gripUnits
    const parent=rotating && hierarchy.parts[mainBackdrop]?.includes(selected)?contentFrame:undefined
    const local=rotating?new DOMMatrix().scale(1/basis.x,1/basis.y).multiply(parent?.inverse()??new DOMMatrix()):gripSpace
    const source=rotating?.angle!==undefined?{owner:selected,angle:rotating.angle,pivot:local.transformPoint(rotating.pivot)}:undefined
    const pointerToLocal=linear(local).scale(preview.width/rect.width,preview.height/rect.height)
    const start=local.transformPoint({x:(event.clientX-rect.left)*preview.width/rect.width,y:(event.clientY-rect.top)*preview.height/rect.height})
    const corner=local.transformPoint(handleBounds)
    setDrag({kind:"selection-transform",handle,targets,source,ids:[...selectionIds],revision,viewport:viewportKey,
      box:{x:corner.x,y:corner.y,width:handleBounds.width/basis.x,height:handleBounds.height/basis.y},
      pointer:event.pointerId,startX:event.clientX,startY:event.clientY,start,pointerToLocal,dx:0,dy:0})
  }
  function alignmentGuides(){
    if(interactionPreview || view.smartGuides===false || !drag || drag.kind==="pan" || Math.max(Math.abs(drag.dx),Math.abs(drag.dy))<3)return []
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
  const displayedSize=drag?.kind==="selection-transform" && drag.handle!=="rotate" && groupBounds?
    {width:groupBounds.width/scaleX,height:groupBounds.height/scaleY}:resized
  const hitFor=(row:DesignTextRow)=>{
    const settings=hitSettings(row.id)
    const top=settings.mode===HitArea.Source?0:row.button?.top??row.presentation?.top??0
    return mainMenuHitRegion({x:row.x,y:row.y+top},row.button?.layout??row.presentation?.box??extent(row.id),settings,lineHeight,textAlignment(row))
  }
  const insetRegion=selectedRow && hitSettings(selectedRow.id).mode===HitArea.Insets?hitFor(selectedRow):null
  const space=useRef(false)
  const clickHit=useRef<MovableElement|null>(null)
  const firstClick=useRef<MovableElement|null>(null)
  function canvasPoint(clientX:number,clientY:number){
    const bounds=surface.current!.getBoundingClientRect()
    return {x:(clientX-bounds.left)*preview.width/bounds.width,y:(clientY-bounds.top)*preview.height/bounds.height}
  }
  function selectionRegion(owner:string,parts:Record<string,SourceOutline>,includeBackdrop=false):SelectionRegion|undefined{
    if(hidden(owner))return
    const outline=parts[owner],box=visualBoxes.get(owner)
    if(structuralContainer(owner) && !fixedContainer(owner))return
    const path=new Path2D(),clips=ownerClips.get(owner)??[]
    if(owner===mainBackdrop && includeBackdrop && drawableBackdrop && backdrop.groupOpacity>0){
      const area=new Path2D()
      area.rect(0,0,preview.width,preview.height)
      path.addPath(area,backdropFrame??new DOMMatrix())
      const bounds=boundsForSelection([owner])
      if(bounds)return {owner,path,clips,bounds}
    }
    if(outline){
      const [first,...rest]=outline.points
      path.moveTo(...first)
      for(const point of rest)path.lineTo(...point)
      path.closePath()
      return {owner,path,clips,bounds:outline.box}
    }
    if(!box || box.width<=0 || box.height<=0)return
    const shape=new Path2D()
    shape.rect(box.x,box.y,box.width,box.height)
    const frame=layerFrames.get(owner)??new DOMMatrix()
    path.addPath(shape,box.matrix?frame.multiply(box.matrix):frame)
    const bounds=boundsForSelection([owner])
    if(bounds)return {owner,path,clips,bounds}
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
      const region=selectionRegion(id,{})
      return region?[region]:[]
    })
    const visible=new Set(marqueeOwners({x:0,y:0,...preview},regions,preview))
    const excluded=clipCandidates.filter(id=>!visible.has(id))
    setClippedFocus(previous=>previous.length===excluded.length && previous.every((id,i)=>id===excluded[i])?previous:excluded)
  },[identity,clipKey,preview.width,preview.height])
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
      const row=rowsByOwner.get(id)
      const visualText=interactionPreview && row && !row.button
      const frame=row && !visualText && hitSettings(row.id).mode===HitArea.Source?layerFrames.get(id):captionFrame(id)
      const localPoint=frame?.inverse().transformPoint(viewportPoint)??viewportPoint
      const point={x:320+(localPoint.x-preview.width/2)/scaleX,y:localPoint.y/scaleY}
      if(visualText){
        const box=visualBoxes.get(id)
        if(box && canActivate(row.id) && localPoint.x>=box.x && localPoint.x<box.x+box.width &&
            localPoint.y>=box.y && localPoint.y<box.y+box.height)return row.id
      }else if(row){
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
      const ctx=canvas.getContext("2d")
      if (!ctx) throw Error("The Design canvas could not initialize")
      const {width,height}=canvas
      const shapes:Record<string,SourceOutline>={}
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
      function focusGeometry(id:string|undefined){
        if(!id)return
        const row=drawnRows.find(row=>row.id===id)
        if(!row || interactionPreview && !row.button){
          const visual=interactionPreview && visualBoxes.get(id)
          if(!visual || !visual.width || !visual.height)return
          const parent=layerFrames.get(id),shape=visual.matrix
          return {id,x:320+(visual.x+visual.width/2-preview.width/2)/scaleX,y:visual.y/scaleY,
            width:visual.width/scaleX,height:visual.height/scaleY,frame:parent && shape?parent.multiply(shape):shape??parent}
        }
        const box=row.presentation
        const width=box?(row.button?.layout.width??box.box.width):
          (interactionPreview?row.button?.focusWidth:undefined)??measureHighlight(row)
        if(width===undefined)return
        return {id:row.id,x:row.x+(box?width*(0.5-textAlignment(row)):0),y:row.y+(row.button?.top??box?.top??0),width,frame:captionFrame(row.id)}
      }
      const focus=highlight && focusGeometry(interactionPreview?focused:highlight.row)
      const fade=backdrop.sample?.alpha??255
      layers.set(mainHighlight,(ctx,detail)=>{
        if(highlight && focus){
          const previous=interactionPreview?focus:focusGeometry(highlight.previous)??focus
          const start=presenter._studioHighlight(focus.x,focus.y,focus.width,previous.x,previous.y,previous.width,
            highlight.seed,highlight.jitterX,highlight.jitterY,highlight.style,highlight.phase)/4
          const bounds=Array.from(presenter.HEAPF32.subarray(start,start+4))
          // Keep the source highlight's edge jitter and adapt its lower edge to the visual owner's height.
          const lowerOffset=focus.height===undefined?0:focus.height-(bounds[3]-bounds[1])
          bounds[3]+=lowerOffset
          const points=frameCorners.map((_,index):FramePoint=>{
            const i=start+4+index*2
            return [presenter.HEAPF32[i],presenter.HEAPF32[i+1]+(index>=2?lowerOffset:0)]
          })
          const menuFade=backdrop.sample?.alpha??255
          const fade=highlight.followFade?menuFade/255:Number(menuFade===255)
          const frame=focus.frame
          paintDesignForeground(ctx,detail,target=>{
            target.save()
            if(interactionPreview)for(const clip of ownerClips.get(focus.id)??[])target.clip(clip)
            if(frame)target.transform(frame.a,frame.b,frame.c,frame.d,frame.e,frame.f)
            paintHighlight(target,points,highlight,fade,raster,target===ctx?observe:undefined)
            target.restore()
          })
          inspectHighlight({entry:focus.id,phase:highlight.phase,bounds})
          canvas.dataset.highlightPhase=String(highlight.phase)
          if(highlight.tickAt===null) delete canvas.dataset.highlightTickMs
          else canvas.dataset.highlightTickMs=String(highlight.tickAt)
          canvas.dataset.highlightCorners=JSON.stringify(points.map(([x,y],i)=>[
            x+highlight.offsets[i][0],y+highlight.offsets[i][1],
          ]))
        }else{
          inspectHighlight(undefined)
          delete canvas.dataset.highlightPhase
          delete canvas.dataset.highlightTickMs
          delete canvas.dataset.highlightCorners
        }

        if(previousScreen && fade<255){
          const caption=(key:string)=>resolveCaption({"text.key":key},dictionary,english).lines
          paintStandardMenuText(ctx,detail,drawText,canvas,previousScreen,standardMenuRows(previousScreen.entries),
            previousTypography,caption,hasSourcePrompt(previousScreen)?promptKey(previousScreen):undefined,false,255-fade)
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
            const background=heading.paint.background
            drawText(ctx,heading.caption,headingOrigin.x+insetX*scaleX,headingOrigin.y+top*scaleY,heading.scale,
              heading.colour,"heading",heading.size,detail,heading.face,undefined,
              {...heading.paint,typography:typography && {...typography,anchorX:wrapAnchor},fade:Math.round(fade*heading.opacity),
                background:background && {...background,box:backgroundBox}})
          })
        })
      }
      const now=performance.now()
      let animating=false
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
          hexadecimal(button?.tint),presentation?.paint.background?.colour,presentation?.paint.glyphShadow?.colour,presentation?.paint.outline?.colour]}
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
        const layered=!!button && (row.opacity<1 || fade<255) && (!!button.surface || !!button.artwork)
        let base=ctx, rowDetail=detail
        if(layered){
          const layer=buttonLayer.current??=document.createElement("canvas")
          if(layer.width!==width || layer.height!==height){layer.width=width;layer.height=height}
          base=layer.getContext("2d")!
          base.clearRect(0,0,width,height)
          rowDetail=undefined
        }
        const targets=rowDetail?[base,rowDetail.context]:[base]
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
            context.globalAlpha=layered?1:fade/255
            drawMenuImage(context,undefined,{x,y},{width,height},button.layout,
              {...stockImageLayout,surface},undefined,raster)
            context.restore()
          }
          if(arranged && button?.artwork && content){
            const {image}=arranged
            context.save()
            context.globalAlpha=layered?1:fade/255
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
          const background=presentation?.paint.background,glyphShadow=presentation?.paint.glyphShadow,outline=presentation?.paint.outline
          drawInCaptionBox(targets,clip?backgroundBox:undefined,()=>{
            glyphs=drawText(base,row.caption,anchorX,(box?.top??row.y)*scaleY,row.scale,foreground!,
              authoredInstance(row.id)?"newCaption":"row",row.size,rowDetail,row.face,undefined,
              {...presentation?.paint,fade:layered?255:Math.round(fade*row.opacity),
                background:background && {...background,colour:backgroundColour!,box:backgroundBox},
                glyphShadow:glyphShadow && {...glyphShadow,colour:shadowColour!},
                outline:outline && {...outline,colour:outlineColour!}})
          })
        }
        for(const context of targets)context.restore()
        if(layered)for(const context of detail?[ctx,detail.context]:[ctx]){
          context.save()
          context.globalAlpha=row.opacity*fade/255
          context.drawImage(base.canvas,0,0)
          context.restore()
        }
        if(row.id===mainOptions){
          canvas.dataset.glyphs=String(glyphs)
          canvas.dataset.optionsY=String(row.y)
          canvas.dataset.optionsX=String(row.x)
          canvas.dataset.optionsScale=String(row.scale)
        }
      })
      const drawX=logoAnchorX===LayoutAnchor.Source?x:logoOrigin.x*640/width
      const drawY=logoAnchorY===LayoutAnchor.Source?y:logoOrigin.y*448/height
      const start=presenter._studioLogo(width,height,drawX,drawY)/4
      const stock=presenter.HEAPF32.subarray(start,start+4)
      // RmlUi snaps its submitted rectangle to pixels. Keep the captured
      // source draw on untouched axes and retain the authored anchor offset.
      const anchorDeltaX=logoAnchorX===LayoutAnchor.Source?0:logoOrigin.x-stock[0]
      const anchorDeltaY=logoAnchorY===LayoutAnchor.Source?0:logoOrigin.y-stock[1]
      const useStockSize=!logoSize || (logoSize.width===130 && logoSize.height===130)
      const rect=useStockSize?Array.from(stock):
        [logoOrigin.x,logoOrigin.y,logoOrigin.x+logoSize.width*scaleX,logoOrigin.y+logoSize.height*scaleY]
      if(useStockSize){
        rect[0]+=anchorDeltaX
        rect[2]+=anchorDeltaX
        rect[1]+=anchorDeltaY
        rect[3]+=anchorDeltaY
      }
      const [left,top,right,bottom]=rect
      logoRect.current=rect
      const origin={x:left,y:top}
      const destination={width:right-left,height:bottom-top}
      const logical=logoSize??{width:130,height:130}
      const matrix=imageRectMatrix(origin,destination,logical,imageLayouts.logo.transform)
      logoInverse.current=matrix?.inverse()
      layers.set(mainLogo,(ctx,detail)=>paintDesignForeground(ctx,detail,target=>{
        target.save()
        target.globalAlpha=logoOpacity*(backdrop.sample?.startup?backdrop.sample.alpha/255:1)
        drawMenuImage(target,logo,origin,destination,logical,imageLayouts.logo,undefined,raster)
        target.restore()
      }))
      const groupOpacity=new Map<string,number>()
      for(const {image,origin,destination,size} of projectedImages){
        const group=isContainer(image.id) && image.opacity<1
        if(group)groupOpacity.set(image.id,image.opacity)
        layers.set(image.id,(ctx,detail)=>paintDesignForeground(ctx,detail,target=>{
          target.save()
          target.globalAlpha=group?1:image.opacity
          drawMenuImage(target,image.selection?raster(image.selection):undefined,origin,destination,size,image.layout,undefined,raster)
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
        if(!frame && !clips){draw(base,detail);return}
        const targets=detail?[base,detail.context]:[base]
        for(const context of targets){
          context.save()
          if(clips)for(const clip of clips)context.clip(clip)
          if(frame)context.transform(frame.a,frame.b,frame.c,frame.d,frame.e,frame.f)
        }
        try{draw(base,detail)}finally{for(const context of targets)context.restore()}
      }
      paintContainerLayers(visualOrder,hierarchy.parents,groupOpacity,containerBuffers.current,ctx,detail,drawOwner)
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
  },[identity,revision,inspectSource,sourceKey,arranging,visualOrder,hierarchy,containerFields,containerOriginals,x,y,logoOrigin.x,logoOrigin.y,logoAnchorX,logoAnchorY,logoOpacity,images,imageLayouts,authoredImages,backdrop,backdropGroup,spillSurface,highlight,measureHighlight,inspectHighlight,cursor,headings,previousScreen,previousTypeSignature,dictionary,english,rows,drag,keyPreview,pendingKeys,preview,zoom,panX,panY,logoSize?.width,logoSize?.height,interactionPreview,focused,eligibleFocus])
  return error ? <p role="alert">{error}</p> :
    <><ContextMenu disabled={interactionPreview || !!drag || !!marquee} onOpenChange={open=>{if(!open)setContextTarget(undefined)}}>
      <ContextMenuTrigger render={<canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0} aria-label="Main Menu Design canvas"
      onContextMenu={event=>{
        if(interactionPreview || drag || marquee)return
        const target=event.clientX || event.clientY?hitTest(event.clientX,event.clientY)??hierarchy.parent:selected
        setContextTarget(target)
        if(!selectionIds.includes(target))select(target)
      }} className="design-surface"
      aria-description={interactionPreview?`${focused?focusLabel(focused)??"Menu selection":"No selection"}. Use the arrow keys to move focus and Enter to open the assigned Design screen.`:
        "Drag empty space to select elements. Shift-drag adds to the selection. Alt-click cycles overlapping elements. Use the Elements tree for keyboard selection."}
      data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onKeyDown={e=>{
        if(e.key==="Escape"){clearDrag();clearKeys();clearPress();clickHit.current=null;firstClick.current=null;return}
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
        if(e.code==="Space"){e.preventDefault();space.current=true;return}
        const dir=directions[e.key]
        if(dir || e.key==="Tab" || e.key==="Enter") samplePointer?.(null)
        if(interactionPreview || !dir || e.nativeEvent.isComposing || e.ctrlKey || e.altKey || e.metaKey || drag || committing.current ||
          !movable(selected) || locked(selected) || selected===mainLogo && !logoVisible ||
          selectedImage?.image.layout.visible===false || !selectedBox && !groupBounds) return
        e.preventDefault()
        if(e.repeat && !held.current) return
        const batch=movementSelection(selected)
        if(batch===null || batch && pendingKeys.length)return
        const burst=held.current??{element:selected,keys:new Set<string>(),delta:{x:0,y:0},selection:batch}
        if(burst.element!==selected) {clearKeys();return}
        burst.keys.add(e.key)
        const step=e.shiftKey?10:1
        held.current={...burst,delta:{x:burst.delta.x+dir.x*step,y:burst.delta.y+dir.y*step}}
        setKeyPreview(held.current)
      }}
      onKeyUp={e=>{
        const pending=press.current
        if(pending && "key" in pending && pending.key===e.code){
          e.preventDefault()
          clearPress()
          if(interactionPreview && pending.row===focused && canActivate(pending.row))navigate(pending.row)
          return
        }
        if(e.code==="Space")space.current=false
        const burst=held.current
        if(!burst?.keys.delete(e.key))return
        e.preventDefault()
        if(burst.keys.size) return
        clearKeys()
        if(burst.element===selected&&(burst.delta.x||burst.delta.y)){
          setPendingKeys(all=>[...all,burst])
          const batch=burst.selection
          const result=batch?moveSelection(batch.ids,Object.fromEntries(batch.roots.map(id=>[id,{position:keyOffset(id,basePosition(id),burst)}])),batch.revision):
            nudge(burst.element,burst.delta)
          void result.finally(()=>setPendingKeys(all=>all.filter(item=>item!==burst)))
        }
      }}
      onBlur={()=>{space.current=false;clearDrag();clearKeys();clearPress();setHovered(undefined);clickHit.current=null;firstClick.current=null}}
      onPointerCancel={()=>{samplePointer?.(null);clearDrag();clearPress();setHovered(undefined);clickHit.current=null;firstClick.current=null}}
      onPointerLeave={()=>{samplePointer?.(null);setHovered(undefined);if(press.current && "pointer" in press.current)setPressed(undefined)}}
      onPointerMove={e=>{
        if(marquee){
          if(e.pointerId===marquee.pointer)setMarquee({...marquee,end:canvasPoint(e.clientX,e.clientY)})
          return
        }
        if(drag && "pointer" in drag && e.pointerId!==drag.pointer) return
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
        if(drag && !committing.current){
          const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY
          if(Math.max(Math.abs(dx),Math.abs(dy))>=3) clickHit.current=null
          const next={...drag,dx,dy}
          if(next.kind==="selection-transform" && next.viewport===viewportKey && next.revision===revision && Math.max(Math.abs(dx),Math.abs(dy))>=3){
            const fields:FieldValues={}
            const {transforms}=transformAt(next)
            for(const [id,edit] of Object.entries(transforms)){
              if(!("x" in edit)){
                fields[id]={"transform.rotation":edit.rotation}
                continue
              }
              const {position:origin,placement}=next.targets.find(target=>target.id===id)!
              const explicit=placement===PlacementMode.Automatic && (origin.x!==edit.x || origin.y!==edit.y) ||
                placement===PlacementMode.AutomaticY && origin.y!==edit.y
              fields[id]={...(explicit && {"layout.placement":PlacementMode.Explicit}),"layout.x":edit.x,"layout.y":edit.y,...("rotation" in edit?
                {"transform.rotation":edit.rotation}:{"layout.width":edit.width,"layout.height":edit.height})}
            }
            previewTransform(revision,fields)
          }
          if(next.kind==="image-resize")previewImageResize(next.element,resizeBox(next))
          else if(next.kind!=="selection-transform" && next.kind!=="pan"){
            const ids=next.selection?.roots??[next.kind]
            previewMotion(revision,Object.fromEntries(ids.map(id=>[id,position(id,next)])))
          }
          setDrag(next)
        }
      }}
      onPointerUp={async e=>{
        if(marquee){
          if(e.pointerId!==marquee.pointer)return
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
        if(interactionPreview && e.button===0){
          const inside=hitTest(e.clientX,e.clientY)
          clickHit.current=pending && "pointer" in pending && pending.pointer===e.pointerId &&
            pending.row===inside && canActivate(inside)?inside:null
          if(!clickHit.current)firstClick.current=null
          clearPress()
          setHovered(inside??undefined)
        }
        if(drag && !committing.current){
        if("pointer" in drag && e.pointerId!==drag.pointer) return
        const released={...drag,dx:e.clientX-drag.startX,dy:e.clientY-drag.startY}
        if(released.kind==="pan"){
          changeView({...view,panX:Math.max(-100000,Math.min(100000,view.panX+released.dx)),
            panY:Math.max(-100000,Math.min(100000,view.panY+released.dy))})
        }else if(Math.max(Math.abs(released.dx),Math.abs(released.dy))>=3){
          clickHit.current=null
          committing.current=true
          try{
            if(released.kind==="selection-transform"){
              if(released.viewport===viewportKey && released.revision===revision)await commitTransform(transformAt(released))
            }else if(released.kind==="image-resize"){
              if(released.viewport===viewportKey) await resizeImage(released.element,resizeBox(released))
            }else{
              const selection=released.selection
              if(selection){
                const moves=Object.fromEntries(selection.roots.map(id=>[id,{position:position(id,released)}]))
                await moveSelection(selection.ids,moves,selection.revision)
              }else await move(released.kind,position(released.kind,released))
            }
          }finally{committing.current=false}
        }
        clearDrag()
      }}}
      onLostPointerCapture={e=>{
        if(!committing.current)clearDrag()
        if(press.current && "pointer" in press.current && press.current.pointer===e.pointerId){
          clearPress();clickHit.current=null;firstClick.current=null
        }
      }}
      onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
      onClick={event=>{
        const hit=clickHit.current
        if(event.detail===1) firstClick.current=hit
        else if(event.detail===2 && hit && firstClick.current===hit && hitTest(event.clientX,event.clientY)===hit){
          firstClick.current=null
          if(canActivate(hit))navigate(hit)
        }
      }}
      onPointerDown={event=>{
        clickHit.current=null
        if(marquee || drag || committing.current || held.current || pendingKeys.length) return
        event.currentTarget.focus()
        const begin=(kind:"pan"|MovableElement)=>{
          const selection=kind==="pan"?undefined:movementSelection(kind)
          if(selection===null)return
          event.currentTarget.setPointerCapture(event.pointerId)
          setDrag({kind,selection,startX:event.clientX,startY:event.clientY,dx:0,dy:0})
        }
        if(event.button===1 || (event.button===0 && space.current)){
          event.preventDefault()
          begin("pan")
          return
        }
        if(event.button!==0 || !event.isPrimary) return
        const hit=hitTest(event.clientX,event.clientY)
        if(!interactionPreview){
          const point=canvasPoint(event.clientX,event.clientY)
          if(event.altKey){cycleAt(point);return}
          if(event.ctrlKey && hit){
            const ids=selectionIds.filter(id=>id!==hierarchy.parent)
            selectMany(ids.includes(hit)?ids.filter(id=>id!==hit):[...ids,hit])
            return
          }
          if(event.shiftKey || event.ctrlKey){
            event.currentTarget.setPointerCapture(event.pointerId)
            setMarquee({start:point,end:point,pointer:event.pointerId,revision,viewport:viewportKey,add:event.shiftKey||event.ctrlKey})
            return
          }
        }
        if(groupBounds && !inspectSource && movable(selected) && !event.altKey){
          const rect=event.currentTarget.getBoundingClientRect()
          const x=(event.clientX-rect.left)*preview.width/rect.width,y=(event.clientY-rect.top)*preview.height/rect.height
          if((!fixedCaption || selectionIds.length>1) && x>=groupBounds.x && x<=groupBounds.x+groupBounds.width && y>=groupBounds.y && y<=groupBounds.y+groupBounds.height){
            if(!locked(selected))begin(selected)
            return
          }
        }
        const id=hit
        if(!interactionPreview && !id){
          const point=canvasPoint(event.clientX,event.clientY)
          event.currentTarget.setPointerCapture(event.pointerId)
          setMarquee({start:point,end:point,pointer:event.pointerId,revision,viewport:viewportKey,add:false})
          return
        }
        if(interactionPreview){
          if(id && !press.current){
            event.currentTarget.setPointerCapture(event.pointerId)
            press.current={row:id,pointer:event.pointerId}
            setHovered(id)
            setPressed(id)
          }
          if(id && eligibleFocus.includes(id))focusRow(id)
        }else if(id){
          clickHit.current=id
          if(!selectionIds.includes(id) || selectionIds.length===1)select(id)
          if(!locked(id))begin(id)
        }
      }}/>} />
      <ContextMenuContent aria-label="Element commands"><ContextMenuGroup>
        {contextCommands(contextTarget && !selectionIds.includes(contextTarget)?[contextTarget]:selectionIds,contextTarget??selected)}
      </ContextMenuGroup></ContextMenuContent>
      </ContextMenu>
      <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
      {marqueeBox && <div aria-hidden="true" className="design-marquee"
        style={overlay("",marqueeBox.x,marqueeBox.y,marqueeBox.width,marqueeBox.height)}/>}
      {alignmentGuides().map(({axis,box})=><span key={axis} aria-hidden="true" className="design-alignment-guide"
        data-axis={axis} style={overlay("",box.x,box.y,box.width,box.height)}/>)}
      {groupBounds && <div className="design-selection" data-owner={selected} aria-hidden="true"
        style={overlay("",groupBounds.x,groupBounds.y,groupBounds.width,groupBounds.height)}>
        {!!resizeTargets.length && resizeHandles.map(([hx,hy])=><span key={hx+","+hy} className="design-resize-handle" data-resize-handle={hx+","+hy}
          style={{left:`${50*(hx+1)}%`,top:`${50*(hy+1)}%`,cursor:resizeCursors[(Math.round(Math.atan2(hy,hx)*4/Math.PI)+8)%4]}}
          onPointerDown={event=>beginTransform(event,[hx,hy],resizeTargets)}/>)}</div>}
      {handleBounds && (rotationTargets.length>0 || sourceRotation?.angle!==undefined) && <button type="button" aria-label="Rotate selection" className="design-rotation-handle"
        style={overlay("",handleBounds.x+handleBounds.width/2-5/zoom,handleBounds.y-22/zoom,10/zoom,10/zoom)}
        onPointerDown={event=>beginTransform(event,"rotate",rotationTargets)}/>}
      {!aggregate && selectedBox && <div className="design-selection" data-owner={selected} aria-hidden="true" style={overlay(selected,
        selectedBox.x,selectedBox.y,selectedBox.width,selectedBox.height,selectionMatrix)}>{showResize && resizeHandles.map(handle=>{
        const [hx,hy]=handle
        const direction=selectionAxes.transformPoint({x:hx,y:hy})
        const cursor=resizeCursors[(Math.round(Math.atan2(direction.y,direction.x)*4/Math.PI)+8)%4]
        return <span className="design-resize-handle" key={handle.join(",")} data-resize-handle={handle.join(",")}
          style={{left:`${50*(hx+1)}%`,top:`${50*(hy+1)}%`,cursor,transform:`translate(-50%,-50%) ${selectionAxes.inverse()}`}}
          onPointerDown={event=>{
            const canvas=surface.current
            if(event.button!==0 || !canvas || !movable(selected) || drag || committing.current || held.current || pendingKeys.length) return
            event.preventDefault()
            canvas.focus()
            canvas.setPointerCapture(event.pointerId)
            clickHit.current=null
            firstClick.current=null
            const bounds=canvas.getBoundingClientRect()
            const saved=basePosition(selected)
            setDrag({kind:"image-resize",element:selected,pointer:event.pointerId,handle,startX:event.clientX,startY:event.clientY,dx:0,dy:0,
              box:{x:saved.x,y:saved.y,width:resizeSize.width,height:resizeSize.height},viewport:viewportKey,
              scaleX:scaleX*bounds.width/preview.width,scaleY:scaleY*bounds.height/preview.height,
              anchorScale:{x:scaleX/resizeProjection.x.scale,y:scaleY/resizeProjection.y.scale},
              transform:selectionTransform,aspectLocked:selectedImage?.image.aspectLocked??logoAspectLocked,
              minimumSize:selectedImage?.image.minimumSize??logoMinimumSize,limits:selectedImage?.image.bounds??logoSizeBounds})
          }}/>
      })}</div>}
      {displayedSize && <output className="design-resize-size" aria-label="Selection size">
        {formatStudioNumber(displayedSize.width)} × {formatStudioNumber(displayedSize.height)} px
      </output>}
      {!interactionPreview && insetRegion && <div className="design-hit-region" aria-hidden="true" style={overlay(selected,
        preview.width/2+(insetRegion.left-320)*scaleX,insetRegion.top*scaleY,
        (insetRegion.right-insetRegion.left)*scaleX,(insetRegion.bottom-insetRegion.top)*scaleY,undefined,true)}/>}</>
}
