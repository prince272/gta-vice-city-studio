import { useEffect, useMemo, useRef, useState } from "react"
import { frontendTextures } from "../../designer/texture-dictionary"
import { frontendImages, frontendMasks, imageMaskError, resolveImage, type ImageId, type ImageSelection } from "../../core/image-resources"
import {defaultRole,headingPosition,inspectMenuGlyphs,measureMenuText,registerDesignFace,textSurface,type DesignFace,type MenuTextPaint,type MenuTextRole,type TextLayout,type TextPresenter} from "../../designer/menu-text"
import {TextWrap,alignmentFraction} from "../../core/caption-typography"
import {defaultFontLabels,matchesRoleFace,type FontFaceId,type FontRole} from "../../core/font-resources"
import {hudBankFit,hudBankSlant} from "../../core/hud-bank-captions"
import {drawMenuImage,type PaintContext} from "../../designer/menu-image"
import {rowContentBox,stockImageLayout,type ImageLayout,type BoxEdges} from "../../core/menu-document"
import {hasStandardMenuPreview,standardMenuLineHeight,standardMenuRows} from "../../core/standard-menu-preview"
import {normalizeAuthoredNumber} from "../../core/number-format"
import {observeDesignViewport,paintDesignForeground,prepareDesignDetail} from "./design-zoom"
import { defaultMenuFontSize, resolveCaption, type CaptionLines } from "../../core/menu-caption"
import { colourHex, type Rgba8 } from "../../core/menu-appearance"
import { frameCorners, framePerimeter, type FramePoint } from "../../core/menu-frame"
import type {HighlightReadout} from "../../core/menu-highlight"
import {cursorRectangles,type CursorAppearance} from "../../core/menu-cursor"
import { paintFrameFill, type FrameTexture } from "../../designer/frame-fill"
import {authoredInstance,mainBackground,mainHeading,mainLogo,mainOptions,movable,offsetPosition,containsRowPoint,mainMenuHitRegion,HitArea,SizingMode,type mainMenuHitSettings,type CanvasView,type MenuDocument,type MenuTextRow,type MovableElement,type Point} from "../../core/menu-document"

interface FramePresenter extends TextPresenter {
  _studioFrame(width:number,height:number):number
  _studioBackdrop(previous:number,seed:number,span:number,style:number,alpha:number):number
  _studioHighlight(x:number,y:number,width:number,oldX:number,oldY:number,oldWidth:number,
                   seed:number,horizontal:number,vertical:number,style:number,blend:number):number
  _studioLogo(width:number,height:number,x:number,y:number):number
  _studioLogoSubmissions():number
}

let resourceGeneration=0
async function loadDesign(){
  const generation=++resourceGeneration
  const resources=await window.studio.design()
  const url=new URL("presentation/studio-design.mjs",document.baseURI).href
  const {default:createPresenter}=await import(/* @vite-ignore */ url)
  const textures=frontendTextures(resources.dictionary,frontendImages,frontendMasks)
  const images=new Map<ImageId,ImageBitmap>()
  let presenter:FramePresenter
  try {
    presenter=await createPresenter({wasmBinary:resources.module})
    for (const [id,pixels] of textures) images.set(id,await createImageBitmap(pixels))
  } catch(error) {
    for(const bitmap of images.values()) bitmap.close()
    throw error
  }
  const composites=new Map<string,ImageBitmap>()
  function raster({image,mask}:ImageSelection) {
    const bitmap=images.get(image)!
    if (!mask || frontendImages[image].embeddedMask===mask) return bitmap
    const error=imageMaskError(image,mask)
    if(error) throw Error(error)
    const key=JSON.stringify([image,mask])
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
  return {presenter,raster,close,roleFace,drawText:textSurface(presenter,roleFace),generation,loadFace}
}
let cached:{identity:string;resources:ReturnType<typeof loadDesign>}|undefined
export function releaseDesignResources(){
  const previous=cached
  cached=undefined
  previous?.resources.then(({close})=>close(),()=>{})
}
function designResources(identity:string){
  if (cached?.identity===identity) return cached.resources
  releaseDesignResources()
  const resources=loadDesign()
  cached={identity,resources}
  resources.catch(()=>{if(cached?.resources===resources) cached=undefined})
  return resources
}

export type BackdropSample={quads:Float32Array;alpha:number;previous:number;startup:boolean;tickAt:number|null}
export function useDesignBackdrop(identity:string,active:boolean,previous:number,seed:number,span:number,style:number,alpha:number,tickAt:number|null){
  const [sample,setSample]=useState<{identity:string;value:BackdropSample}>()
  useEffect(()=>{
    if(!active || !identity) return
    let current=true
    designResources(identity).then(({presenter})=>{
      if(!current) return
      const start=presenter._studioBackdrop(previous,seed,span,style,alpha)/4
      setSample({identity,value:{quads:presenter.HEAPF32.slice(start,start+32),alpha,previous,tickAt,startup:previous===3 && alpha<255}})
    },()=>{})
    return ()=>{current=false}
  },[identity,active,previous,seed,span,style,alpha,tickAt])
  // Hold the last painted phase until the next isolated pose is available.
  return active && sample?.identity===identity?sample.value:undefined
}

export async function designImageRaster(identity:string, selection:ImageSelection) {
  return (await designResources(identity)).raster(selection)
}
export async function loadDesignFace(identity:string,id:FontFaceId) {
  return (await designResources(identity)).loadFace(id)
}

export function useDesignGlyphCoverage(identity:string,text:string|undefined,role:MenuTextRole,face:DesignFace|undefined) {
  const [sample,setSample]=useState<{key:string;messages:string[]}>()
  const key=identity && text ? JSON.stringify([identity,text,role,face]) : undefined
  useEffect(()=>{
    if (!key || !text) return
    let active=true
    designResources(identity).then(({presenter,roleFace})=>{
      if (!active) return
      const exact=face===undefined?roleFace(role):face
      if (exact===null) {
        const sourceRole=defaultRole(role)
        const recovery=sourceRole==="Bank"?"Restore the Studio font file and reconnect":"Check the project font folder"
        setSample({key,messages:[`${defaultFontLabels[sourceRole]} is unavailable. ${recovery}, or choose another face.`]})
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
export type CaptionExtent=Extent & {top:number}
type MeasureCaption=(caption:CaptionLines,role?:MenuTextRole,size?:number,face?:DesignFace,scale?:number,verticalScale?:number,
  typography?:TextLayout)=>CaptionExtent
export function useDesignContent(identity:string,screen:MenuDocument|undefined,raster:Extent){
  type Sample={identity:string;screen:MenuDocument;raster:Extent;logo?:Extent;measure?:MeasureCaption}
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
      setSample({identity,screen,raster,logo:{width:logo.width,height:logo.height},measure})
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
const frameLayers=new WeakMap<PaintContext,OffscreenCanvasRenderingContext2D>()

function paintFrame(ctx:PaintContext,quad:Float32Array,opacity:number,tint:Rgba8|undefined,style?:FrameAppearance,
                    raster?:(selection:ImageSelection)=>ImageBitmap){
  const {width,height}=ctx.canvas
  const sx=width/640, sy=height/448
  const points=frameCorners.map(({slot},index):FramePoint=>{
    const [dx,dy]=style?.offsets[index]??[0,0]
    return [quad[slot*2]+dx*sx,quad[slot*2+1]+dy*sy]
  })
  paintMenuPolygon(ctx,points,opacity,style?style.fill:tint??[0,0,0,255],sx,sy,style,raster)
}

function paintMenuPolygon(ctx:PaintContext,points:FramePoint[],opacity:number,fill:Rgba8|null,
                          sx:number,sy:number,style?:FrameAppearance,raster?:(selection:ImageSelection)=>ImageBitmap){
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
    local.addPath(path,new DOMMatrix().scale(1/sx,1/sy))
    target.scale(sx,sy)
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
                        fade:number,raster:(selection:ImageSelection)=>ImageBitmap){
  const opacity=appearance.opacity*fade
  if(opacity===0) return
  const {width,height}=ctx.canvas
  const sx=height/480,sy=height/448
  const corners=points.map(([x,y],index):FramePoint=>[
    width/2+(x+appearance.offsets[index][0]-320)*sx,(y+appearance.offsets[index][1])*sy,
  ])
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
  paintMenuPolygon(layer,corners.map(([x,y])=>[x+shadow.x*sx,y+shadow.y*sy]),1,shadow.colour,sx,sy)
  paintMenuPolygon(layer,corners,1,appearance.fill,sx,sy,appearance,raster)
  ctx.save()
  ctx.globalAlpha=opacity
  ctx.drawImage(layer.canvas,0,0)
  ctx.restore()
}

function paintMenuBackdrop(ctx:PaintContext,presenter:FramePresenter,background:ImageBitmap,
                           appearance=stockBackdrop,imageLayout=stockImageLayout,raster?:(selection:ImageSelection)=>ImageBitmap){
  const {width,height}=ctx.canvas
  ctx.clearRect(0,0,width,height)
  ctx.save()
  const sample=appearance.sample
  if(sample?.startup){
    ctx.fillStyle="black"
    ctx.fillRect(0,0,width,height)
  }
  if(!sample?.startup || sample.alpha>0){
    const fade=sample?.alpha || 255 // Phase zero inspects the previous settled screen.
    ctx.globalAlpha=appearance.imageOpacity*fade/255
    drawMenuImage(ctx,background,{x:0,y:0},{width,height},{width:640,height:448},imageLayout,appearance.backgroundTint)
    const offset=sample?0:presenter._studioFrame(width,height)/4
    const quads=sample?sample.quads.map((point,index)=>index%2===0?point*width/640:point*height/448):
      presenter.HEAPF32.subarray(offset,offset+32)
    for (let i=0;i<32;i+=8) {
      paintFrame(ctx,quads.subarray(i,i+8),appearance.frameOpacities[i/8],appearance.frameTint,appearance.frames?.[i/8],raster)
    }
  }
  ctx.restore()
}

export function StandardMenuDesignCanvas({identity,screen,dictionary,english,preview,view,zoom,selected,measure,audioUnavailable,select,navigate,changeView}:{
  identity:string;screen:MenuDocument;dictionary:Readonly<Record<string,string>>;english:Readonly<Record<string,string>>;
  preview:Extent;view:CanvasView;zoom:number;selected:string;audioUnavailable:boolean;
  measure?:MeasureCaption;select:(id:string)=>void;navigate:(id:string)=>void;changeView:(view:CanvasView)=>void;
}) {
  const surface=useRef<HTMLCanvasElement>(null)
  const detailSurface=useRef<HTMLCanvasElement>(null)
  const [error,setError]=useState("")
  const [pan,setPan]=useState<{start:Point;delta:Point}|null>(null)
  const panX=view.panX+(pan?.delta.x??0), panY=view.panY+(pan?.delta.y??0)
  const rows=useMemo(()=>standardMenuRows(screen.entries),[screen.entries])
  const selection=rows.find(row=>row.id===selected)
  const showAudioHelper=audioUnavailable && selection?.action==="MENUACTION_LOADRADIO"
  const audioHelper=useMemo(()=>showAudioHelper?resolveCaption({"text.key":"FEA_NAH"},dictionary,english):undefined,
    [showAudioHelper,dictionary,english])
  const scaleX=preview.height/480, scaleY=preview.height/448
  const selectedExtent=selection && measure?.(resolveCaption({"text.key":selection.captionKey},dictionary,english).lines)

  useEffect(()=>{
    let active=true
    async function paint(){
      const {presenter,raster,drawText}=await designResources(identity)
      if(!active || !surface.current || !detailSurface.current) return
      const background=raster(stockBackground), logo=raster(stockLogo)
      const canvas=surface.current
      const ctx=canvas.getContext("2d")
      if(!ctx) throw Error("The Design canvas could not initialize")
      const caption=(key:string)=>resolveCaption({"text.key":key},dictionary,english).lines
      const {width,height}=canvas
      paintMenuBackdrop(ctx,presenter,background)
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      detail?.context.drawImage(canvas,0,0)
      const heading=headingPosition(canvas)
      drawText(ctx,caption(screen.titleKey),heading.x,heading.y,1,"#ff96e1","heading",undefined,detail)
      for(const row of rows){
        const dimmed=audioUnavailable && row.action==="MENUACTION_LOADRADIO"
        drawText(ctx,caption(row.captionKey),width/2+(row.x-320)*scaleX,row.y*scaleY,0.6,dimmed?"#c35aa5":"#ff96e1",undefined,undefined,detail)
      }
      if(audioHelper) drawText(ctx,audioHelper.lines,heading.x,height-18*scaleY,0.3,"#fff","helper",undefined,detail)
      const at=presenter._studioLogo(width,height,27,8)/4
      const [left,top,edge,bottom]=presenter.HEAPF32.subarray(at,at+4)
      paintDesignForeground(ctx,detail,target=>target.drawImage(logo,left,top,edge-left,bottom-top))
      canvas.dataset.drawn="true"
    }
    setError("")
    const repaint=()=>void paint().catch(reason=>{if(active)setError(String(reason))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    return ()=>{active=false;stop?.()}
  },[identity,rows,screen.titleKey,audioUnavailable,audioHelper,dictionary,english,preview,scaleX,scaleY,zoom,panX,panY])

  return error?<p role="alert">{error}</p>:<>
    <canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0}
      aria-label={`${screen.name} Design canvas`} aria-description={audioHelper?.text} className="design-surface" data-zoom={zoom}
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
        const row=rows.find(item=>y>item.y && y<item.y+standardMenuLineHeight)
        if(row){select(row.id);if(event.detail===2)navigate(row.id)}
      }}/>
    <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
    {selection && selectedExtent && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
      left:`calc(50% + ${panX+(selection.x-320-selectedExtent.width*0.3)*scaleX*zoom}px)`,
      top:`calc(50% + ${panY+(selection.y*scaleY-preview.height/2)*zoom}px)`,
      width:selectedExtent.width*0.6*scaleX*zoom,height:selectedExtent.height*scaleY*zoom,
    }}/>}
  </>
}

type Gesture={kind:"pan"|MovableElement;startX:number;startY:number;dx:number;dy:number}
const directions:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}}
type KeyGesture={element:MovableElement;delta:Point;keys:Set<string>}
type HeadingDraw={
  caption:CaptionLines;colour:string;size:number;scale:number;face?:DesignFace;paint:MenuTextPaint;
  position:Point;padding:BoxEdges;
  measureAt:(anchorX:number)=>{extent?:CaptionExtent;box?:Extent & {sizing:SizingMode}};
}
export type DesignTextRow=MenuTextRow & {
  presentation?:{box:Extent & {sizing:SizingMode};top:number;paint:MenuTextPaint & {typography:TextLayout}}
}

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

export function DesignCanvas({identity,x:sourceX,y:sourceY,logoOpacity,images,imageLayouts,backdrop,highlight,measureHighlight,inspectHighlight,
  cursor,samplePointer,heading,previousScreen,dictionary,english,resolveRows,extent,paddingFor,hitSettings,lineHeight,select,navigate,view,zoom,preview,selected,nudge,changeView,move,locked}:{identity:string;x:number;y:number;logoOpacity:number;
  backdrop:BackdropAppearance;
  highlight?:HighlightAppearance;
  measureHighlight:(row:MenuTextRow)=>number|undefined;
  inspectHighlight:(readout:HighlightReadout|undefined)=>void;
  cursor?:CursorAppearance;
  samplePointer?:(point:Point|null)=>void;
  images:{logo:ImageSelection;background:ImageSelection};
  imageLayouts:{logo:ImageLayout;background:ImageLayout};
  heading?:HeadingDraw;
  previousScreen?:MenuDocument;
  dictionary:Readonly<Record<string,string>>;
  english:Readonly<Record<string,string>>;
  resolveRows:(positions?:ReadonlyMap<MovableElement,Point>)=>DesignTextRow[];
  extent:(element:MovableElement)=>Extent|undefined;
  paddingFor:(element:MenuTextRow["id"])=>BoxEdges;
  hitSettings:(element:MenuTextRow["id"])=>ReturnType<typeof mainMenuHitSettings>;
  lineHeight:number;
  locked:(id:string)=>boolean;
  preview:{width:number;height:number};
  selected:string;nudge:(element:MovableElement,delta:Point)=>Promise<void>;
  navigate:(id:MovableElement)=>void;
  select:(id:string)=>void;view:CanvasView;zoom:number;changeView:(view:CanvasView)=>void;
  move:(element:MovableElement,position:Point)=>Promise<void>}) {
  const surface = useRef<HTMLCanvasElement>(null)
  const detailSurface = useRef<HTMLCanvasElement>(null)
  const hasGroupOpacity=backdrop.groupOpacity!==1
  const backdropGroup=useMemo(()=>hasGroupOpacity?new OffscreenCanvas(preview.width,preview.height):null,
    [hasGroupOpacity,preview.width,preview.height])
  const logoRect = useRef<number[]>([])
  const [error,setError] = useState("")
  const [drag,setDrag]=useState<Gesture|null>(null)
  const held=useRef<KeyGesture|null>(null)
  const [keyPreview,setKeyPreview]=useState<KeyGesture|null>(null)
  const [pendingKeys,setPendingKeys]=useState<KeyGesture[]>([])
  function clearKeys(){held.current=null;setKeyPreview(null)}
  const committing=useRef(false)
  const rows=resolveRows()
  const position=(id:MovableElement,gesture:Gesture|null)=>{
    const delta=gesture?.kind===id ? gesture : {dx:0,dy:0}
    const changed=Math.max(Math.abs(delta.dx),Math.abs(delta.dy))>=3
    const limit=(n:number)=>normalizeAuthoredNumber(Math.max(-16384,Math.min(16384,n)))
    const stretched=id===mainLogo || id===mainHeading
    const {x,y}=id===mainLogo?{x:sourceX,y:sourceY}:id===mainHeading?heading!.position:rows.find(row=>row.id===id)!
    if(keyPreview?.element===id || pendingKeys.some(burst=>burst.element===id)){
      let at={x,y}
      for(const burst of pendingKeys) if(burst.element===id) at=offsetPosition(id,at,burst.delta)
      return keyPreview?.element===id?offsetPosition(id,at,keyPreview.delta):at
    }
    return {x:changed&&delta.dx?limit(x+delta.dx/zoom*640/(stretched?preview.width:preview.height*4/3)):x,
      y:changed&&delta.dy?limit(y+delta.dy/zoom*448/preview.height):y}
  }
  const {x,y}=position(mainLogo,drag)
  const gesturePositions=new Map<MovableElement,Point>()
  for(const row of rows){
    const point=position(row.id,drag)
    if(point.x!==row.x || point.y!==row.y) gesturePositions.set(row.id,point)
  }
  const drawnRows=gesturePositions.size?resolveRows(gesturePositions):rows
  const selectedRow=drawnRows.find(row=>row.id===selected)
  const selection=selected===mainLogo?{x,y}:selectedRow
  const layout=selectedRow?.presentation?.box??(movable(selected) && selected!==mainHeading?extent(selected):undefined)
  const logoSize=extent(mainLogo)
  const scaleX=preview.height/480,scaleY=preview.height/448
  const panX=view.panX+(drag?.kind==="pan"?drag.dx:0),panY=view.panY+(drag?.kind==="pan"?drag.dy:0)
  const selectionLeft=selection && layout ? (selected===mainLogo?selection.x*preview.width/640:
    preview.width/2+(selection.x-320-layout.width*textAlignment(selectedRow))*scaleX):0
  const anchor=headingPosition(preview)
  const headingPoint=heading?position(mainHeading,drag):undefined
  const headingOrigin=headingPoint?{x:headingPoint.x*preview.width/640,y:headingPoint.y*scaleY}:anchor
  const typography=heading?.paint.typography
  const headingAlignment=typography?alignmentFraction(typography.align):1
  const wrapAnchor=typography && typography.wrapping!==TextWrap.NoWrap && headingPoint?
    headingPoint.x:heading?.position.x??0
  const headingSize=heading?.measureAt(wrapAnchor)
  const headingBox=headingSize?.box
  const headingBounds=headingSize?.extent && headingBox && headingBox.width>0 && headingBox.height>0?{
    left:headingOrigin.x-headingBox.width*scaleX*headingAlignment,top:headingOrigin.y+headingSize.extent.top*scaleY,
    width:headingBox.width*scaleX,height:headingBox.height*scaleY,
  }:undefined
  const hitFor=(row:DesignTextRow)=>{
    const settings=hitSettings(row.id)
    const top=settings.mode===HitArea.Source?0:row.presentation?.top??0
    return mainMenuHitRegion({x:row.x,y:row.y+top},row.presentation?.box??extent(row.id),settings,lineHeight,textAlignment(row))
  }
  const insetRegion=selectedRow && hitSettings(selectedRow.id).mode===HitArea.Insets?hitFor(selectedRow):null
  const space=useRef(false)
  const clickHit=useRef<MovableElement|null>(null)
  const firstClick=useRef<MovableElement|null>(null)
  function hitTest(clientX:number,clientY:number) {
    const canvas=surface.current
    if(!canvas || canvas.dataset.drawn!=="true") return null
    const bounds=canvas.getBoundingClientRect()
    const px=(clientX-bounds.x)*preview.width/bounds.width
    const py=(clientY-bounds.y)*preview.height/bounds.height
    const [l,t,r,b]=logoRect.current
    if(r>l && b>t && px>=l && px<=r && py>=t && py<=b) return mainLogo
    if(px<0 || px>=preview.width || py<0 || py>=preview.height) return null
    const point={x:320+(px-preview.width/2)/scaleX,y:py/scaleY}
    const authored=drawnRows.filter(row=>authoredInstance(row.id)).reverse()
    const source=drawnRows.filter(row=>!authoredInstance(row.id))
    const rowHit=[...authored,...source].find(row=>{
      const region=hitFor(row)
      return region && containsRowPoint(region,point)
    })
    if(rowHit) return rowHit.id
    if((backdrop.sample?.alpha??255)>0 && headingBounds && px>=headingBounds.left && py>=headingBounds.top &&
      px<headingBounds.left+headingBounds.width && py<headingBounds.top+headingBounds.height) return mainHeading
    return null
  }
  useEffect(()=>{
    let active=true
    async function paint() {
      const {presenter,raster,drawText,generation}=await designResources(identity)
      if (!active || !surface.current || !detailSurface.current) return
      const background=raster(images.background), logo=raster(images.logo)
      const canvas=surface.current
      const ctx=canvas.getContext("2d")
      if (!ctx) throw Error("The Design canvas could not initialize")
      const {width,height}=canvas
      if(backdropGroup){
        const groupContext=backdropGroup.getContext("2d")
        if(!groupContext) throw Error("The Design backdrop could not initialize")
        // Composite the backdrop as one image so overlapping children share one group alpha.
        paintMenuBackdrop(groupContext,presenter,background,backdrop,imageLayouts.background,raster)
        ctx.clearRect(0,0,width,height)
        ctx.save()
        ctx.globalAlpha=backdrop.groupOpacity
        ctx.drawImage(backdropGroup,0,0)
        ctx.restore()
      }else{
        paintMenuBackdrop(ctx,presenter,background,backdrop,imageLayouts.background,raster)
      }
      function focusGeometry(row:DesignTextRow|undefined){
        if(!row)return
        const box=row.presentation
        const width=box?.box.width??measureHighlight(row)
        if(width===undefined)return
        return {id:row.id,x:row.x+(box?width*(0.5-textAlignment(row)):0),y:row.y+(box?.top??0),width}
      }
      const focus=highlight && focusGeometry(drawnRows.find(row=>row.id===highlight.row))
      if(highlight && focus){
        const previous=focusGeometry(drawnRows.find(row=>row.id===highlight.previous))??focus
        const start=presenter._studioHighlight(focus.x,focus.y,focus.width,previous.x,previous.y,previous.width,
          highlight.seed,highlight.jitterX,highlight.jitterY,highlight.style,highlight.phase)/4
        const bounds=Array.from(presenter.HEAPF32.subarray(start,start+4))
        const points=frameCorners.map((_,index):FramePoint=>{
          const i=start+4+index*2
          return [presenter.HEAPF32[i],presenter.HEAPF32[i+1]]
        })
        const menuFade=backdrop.sample?.alpha??255
        const fade=highlight.followFade?menuFade/255:Number(menuFade===255)
        paintHighlight(ctx,points,highlight,fade,raster)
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
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      detail?.context.drawImage(canvas,0,0)
      const fade=backdrop.sample?.alpha??255
      if(previousScreen && fade<255){
        const paint={fade:255-fade}
        const caption=(key:string)=>resolveCaption({"text.key":key},dictionary,english).lines
        drawText(ctx,caption(previousScreen.titleKey),anchor.x,anchor.y,1,"#ff96e1","heading",undefined,detail,undefined,undefined,paint)
        for(const row of standardMenuRows(previousScreen.entries)){
          if(row.action==="MENUACTION_LABEL"){
            drawText(ctx,caption("FEQ_SRW"),width/2+(100-320)*scaleX,97*scaleY,0.6,"#ff96e1","prompt",
              undefined,detail,undefined,undefined,paint)
          }else{
            drawText(ctx,caption(row.captionKey),width/2+(row.x-320)*scaleX,row.y*scaleY,0.6,"#ff96e1","row",
              undefined,detail,undefined,undefined,paint)
          }
        }
      }
      const captionTargets=detail?[ctx,detail.context]:[ctx]
      if(heading && (headingBox?.sizing!==SizingMode.Fixed || headingBounds)){
        const {left,top,right,bottom}=heading.padding
        const backgroundBox=headingBounds && {
          left:headingBounds.left+left*scaleX,top:headingBounds.top+top*scaleY,
          right:headingBounds.left+headingBounds.width-right*scaleX,
          bottom:headingBounds.top+headingBounds.height-bottom*scaleY,
        }
        drawInCaptionBox(captionTargets,headingBox?.sizing===SizingMode.Fixed?backgroundBox:undefined,()=>{
          const insetX=(1-headingAlignment)*left-headingAlignment*right
          const background=heading.paint.background
          drawText(ctx,heading.caption,headingOrigin.x+insetX*scaleX,headingOrigin.y+top*scaleY,heading.scale,
            heading.colour,"heading",heading.size,detail,heading.face,undefined,
            {...heading.paint,typography:typography && {...typography,anchorX:wrapAnchor},fade,
              background:background && {...background,box:backgroundBox}})
        })
      }
      for(const row of drawnRows){
        const presentation=row.presentation
        const outer=presentation?.box??extent(row.id)
        const box=outer && rowContentBox(row,outer,paddingFor(row.id),textAlignment(row))
        const anchorX=width/2+((box?.anchorX??row.x)-320)*scaleX
        const inkTop=((box?.top??row.y)+(presentation?.top??0))*scaleY
        const backgroundBox=box && {
          left:width/2+(box.left-320)*scaleX,top:inkTop,
          right:width/2+(box.left+box.width-320)*scaleX,bottom:inkTop+box.height*scaleY,
        }
        let glyphs=0
        if(!box || box.width>0 && box.height>0){
          const background=presentation?.paint.background
          drawInCaptionBox(captionTargets,presentation?.box.sizing===SizingMode.Fixed?backgroundBox:undefined,()=>{
            glyphs=drawText(ctx,row.caption,anchorX,(box?.top??row.y)*scaleY,row.scale,row.colour,
              authoredInstance(row.id)?"newCaption":"row",row.size,detail,row.face,undefined,
              {...presentation?.paint,fade,background:background && {...background,box:backgroundBox}})
          })
        }
        if(row.id===mainOptions){
          canvas.dataset.glyphs=String(glyphs)
          canvas.dataset.optionsY=String(row.y)
          canvas.dataset.optionsX=String(row.x)
          canvas.dataset.optionsScale=String(row.scale)
        }
      }
      const start=presenter._studioLogo(width,height,x,y)/4
      const stock=presenter.HEAPF32.subarray(start,start+4)
      const rect=!logoSize || (logoSize.width===130 && logoSize.height===130)?Array.from(stock):
        [width*x/640,y*scaleY,width*x/640+logoSize.width*scaleX,(y+logoSize.height)*scaleY]
      const [left,top,right,bottom]=rect
      logoRect.current=rect
      paintDesignForeground(ctx,detail,target=>{
        target.save()
        target.globalAlpha=logoOpacity*(backdrop.sample?.startup?backdrop.sample.alpha/255:1)
        drawMenuImage(target,logo,{x:left,y:top},{width:right-left,height:bottom-top},
          logoSize??{width:130,height:130},imageLayouts.logo)
        target.restore()
      })
      canvas.dataset.pointerShown=String(cursor?.shown??false)
      if(cursor?.pointer) canvas.dataset.pointerPosition=JSON.stringify(cursor.pointer)
      else delete canvas.dataset.pointerPosition
      if(cursor?.shown && cursor.pointer){
        const rects=cursorRectangles(cursor.pointer,cursor,scaleX,scaleY)
        const bitmap=raster(cursor.resource)
        paintDesignForeground(ctx,detail,target=>{
          for(const part of ["shadow","sprite"] as const){
            const {opacity,tint}=cursor[part]
            target.save()
            target.globalAlpha=opacity
            drawMenuImage(target,bitmap,rects[part],rects.size,cursor.size,{...stockImageLayout,filter:cursor.filter,tint})
            target.restore()
          }
        })
        canvas.dataset.cursorRectangles=JSON.stringify(rects)
      } else delete canvas.dataset.cursorRectangles
      canvas.dataset.logoX=String(x)
      canvas.dataset.logoY=String(y)
      canvas.dataset.resourceGeneration=String(generation)
      canvas.dataset.raster=width+"x"+height
      canvas.dataset.logoSubmissions=String(presenter._studioLogoSubmissions())
      canvas.dataset.backdropAlpha=String(backdrop.sample?.alpha??255)
      const backdropTick=backdrop.sample?.tickAt
      if(backdropTick==null) delete canvas.dataset.backdropTickMs
      else canvas.dataset.backdropTickMs=String(backdropTick)
      canvas.dataset.drawn="true"
    }
    setError("")
    const repaint=()=>void paint().catch(e=>{if(active)setError(String(e))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    return ()=>{active=false;stop?.()}
  },[identity,x,y,logoOpacity,images,imageLayouts,backdrop,backdropGroup,highlight,measureHighlight,inspectHighlight,cursor,heading,previousScreen,dictionary,english,rows,drag,keyPreview,pendingKeys,preview,zoom,panX,panY,logoSize?.width,logoSize?.height])
  return error ? <p role="alert">{error}</p> :
    <><canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0} aria-label="Main Menu Design canvas" className="design-surface"
      data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onKeyDown={e=>{
        if(e.key==="Escape"){setDrag(null);clearKeys();clickHit.current=null;firstClick.current=null;return}
        if(e.code==="Space"){e.preventDefault();space.current=true;return}
        const dir=directions[e.key]
        if(dir || e.key==="Tab" || e.key==="Enter") samplePointer?.(null)
        if(!dir || e.nativeEvent.isComposing || e.ctrlKey || e.altKey || e.metaKey || drag || committing.current ||
          !movable(selected) || locked(selected)) return
        e.preventDefault()
        if(e.repeat && !held.current) return
        const burst=held.current??{element:selected,keys:new Set<string>(),delta:{x:0,y:0}}
        if(burst.element!==selected) {clearKeys();return}
        burst.keys.add(e.key)
        const step=e.shiftKey?10:1
        held.current={...burst,delta:{x:burst.delta.x+dir.x*step,y:burst.delta.y+dir.y*step}}
        setKeyPreview(held.current)
      }}
      onKeyUp={e=>{
        if(e.code==="Space")space.current=false
        const burst=held.current
        if(!burst?.keys.delete(e.key))return
        e.preventDefault()
        if(burst.keys.size) return
        clearKeys()
        if(burst.element===selected&&(burst.delta.x||burst.delta.y)){
          setPendingKeys(all=>[...all,burst])
          void nudge(burst.element,burst.delta).finally(()=>setPendingKeys(all=>all.filter(item=>item!==burst)))
        }
      }}
      onBlur={()=>{space.current=false;setDrag(null);clearKeys();clickHit.current=null;firstClick.current=null}}
      onPointerCancel={()=>{samplePointer?.(null);setDrag(null);clickHit.current=null;firstClick.current=null}}
      onPointerLeave={()=>samplePointer?.(null)}
      onPointerMove={e=>{
        if(samplePointer && e.pointerType==="mouse"){
          const rect=e.currentTarget.getBoundingClientRect()
          const x=(e.clientX-rect.left)*preview.width/rect.width
          const y=(e.clientY-rect.top)*preview.height/rect.height
          samplePointer(x>=0 && x<preview.width && y>=0 && y<preview.height?{x:Math.floor(x),y:Math.floor(y)}:null)
        }
        if(drag && !committing.current){
          const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY
          if(Math.max(Math.abs(dx),Math.abs(dy))>=3) clickHit.current=null
          setDrag({...drag,dx,dy})
        }
      }}
      onPointerUp={async e=>{if(drag && !committing.current){
        const released={...drag,dx:e.clientX-drag.startX,dy:e.clientY-drag.startY}
        if(drag.kind==="pan"){
          changeView({...view,panX:Math.max(-100000,Math.min(100000,view.panX+released.dx)),
            panY:Math.max(-100000,Math.min(100000,view.panY+released.dy))})
        }else if(Math.max(Math.abs(released.dx),Math.abs(released.dy))>=3){
          clickHit.current=null
          committing.current=true
          try{await move(drag.kind,position(drag.kind,released))}finally{committing.current=false}
        }
        setDrag(null)
      }}}
      onLostPointerCapture={()=>{if(!committing.current)setDrag(null)}}
      onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
      onClick={event=>{
        const hit=clickHit.current
        if(event.detail===1) firstClick.current=hit
        else if(event.detail===2 && hit && firstClick.current===hit && hitTest(event.clientX,event.clientY)===hit){
          firstClick.current=null
          navigate(hit)
        }
      }}
      onPointerDown={event=>{
        clickHit.current=null
        if(committing.current || held.current || pendingKeys.length) return
        event.currentTarget.focus()
        const begin=(kind:Gesture["kind"])=>{
          event.currentTarget.setPointerCapture(event.pointerId)
          setDrag({kind,startX:event.clientX,startY:event.clientY,dx:0,dy:0})
        }
        if(event.button===1 || (event.button===0 && space.current)){
          event.preventDefault()
          begin("pan")
          return
        }
        if(event.button!==0) return
        const id=hitTest(event.clientX,event.clientY)
        clickHit.current=id
        if(id){select(id);if(!locked(id))begin(id)}
      }}/>
      <canvas ref={detailSurface} className="design-detail" aria-hidden="true" hidden/>
      {selection && layout && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
        left:`calc(50% + ${panX+(selectionLeft-preview.width/2)*zoom}px)`,
        top:`calc(50% + ${panY+((selection.y+(selectedRow?.presentation?.top??0))*scaleY-preview.height/2)*zoom}px)`,
        width:layout.width*scaleX*zoom,height:layout.height*scaleY*zoom,
      }}/>}
      {selected===mainHeading && headingBounds && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
        left:`calc(50% + ${panX+(headingBounds.left-preview.width/2)*zoom}px)`,
        top:`calc(50% + ${panY+(headingBounds.top-preview.height/2)*zoom}px)`,
        width:headingBounds.width*zoom,height:headingBounds.height*zoom,
      }}/>}
      {insetRegion && <div className="design-hit-region" aria-hidden="true" style={{
        left:`calc(50% + ${panX+(insetRegion.left-320)*scaleX*zoom}px)`,
        top:`calc(50% + ${panY+(insetRegion.top*scaleY-preview.height/2)*zoom}px)`,
        width:(insetRegion.right-insetRegion.left)*scaleX*zoom,height:(insetRegion.bottom-insetRegion.top)*scaleY*zoom,
      }}/>}</>
}
