import { useEffect, useMemo, useRef, useState } from "react"
import { frontendTextures } from "../../designer/texture-dictionary"
import { frontendImages, frontendMasks, imageMaskError, resolveImage, type ImageId, type ImageSelection } from "../../core/image-resources"
import {defaultRole,inspectMenuGlyphs,measureMenuText,registerDesignFace,textSurface,type DesignFace,type MenuTextRole,type TextPresenter} from "../../designer/menu-text"
import {defaultFontLabels,matchesRoleFace,type FontFaceId,type FontRole} from "../../core/font-resources"
import {hudBankFit,hudBankSlant} from "../../core/hud-bank-captions"
import {drawMenuImage,type PaintContext} from "../../designer/menu-image"
import {rowContentBox,stockImageLayout,type ImageLayout,type BoxEdges} from "../../core/menu-document"
import {hasStandardMenuPreview,standardMenuLineHeight,standardMenuRows} from "../../core/standard-menu-preview"
import {normalizeAuthoredNumber} from "../../core/number-format"
import {observeDesignViewport,paintDesignForeground,prepareDesignDetail} from "./design-zoom"
import { defaultMenuFontSize, resolveCaption, type CaptionLines } from "../../core/menu-caption"
import {authoredInstance,mainBackground,mainHeading,mainLogo,mainOptions,movable,offsetPosition,containsRowPoint,mainMenuHitRegion,HitArea,type mainMenuHitSettings,type CanvasView,type MenuDocument,type MenuTextRow,type MovableElement,type Point} from "../../core/menu-document"

interface FramePresenter extends TextPresenter {
  _studioFrame(width:number,height:number):number
  _studioLogo(width:number,height:number,x:number,y:number):number
  _studioLogoSubmissions():number
}

let resourceGeneration=0
async function loadDesign(identity:string){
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
  const requests=new Map<string,Promise<number>>()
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
  function registerFace(face:{id:FontFaceId;bytes:Uint8Array;index:number}) {
    const existing=handles.get(face.id)
    if (existing!==undefined) return existing
    const handle=registerDesignFace(presenter,face.bytes,face.index)
    handles.set(face.id,handle)
    return handle
  }
  function loadFace(id:FontFaceId,saved:boolean) {
    const key=JSON.stringify([id,saved])
    const cached=requests.get(key)
    if (cached) return cached
    const projectFace=resources.fonts.find(face=>face.id===id)
    const result=(projectFace?Promise.resolve(projectFace):window.studio.designFace(identity,id,saved))
      .then(registerFace)
    requests.set(key,result)
    result.catch(()=>requests.delete(key))
    return result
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
  const resources=loadDesign(identity)
  cached={identity,resources}
  resources.catch(()=>{if(cached?.resources===resources) cached=undefined})
  return resources
}

export async function designImageRaster(identity:string, selection:ImageSelection) {
  return (await designResources(identity)).raster(selection)
}
export async function loadDesignFace(identity:string,id:FontFaceId,saved:boolean) {
  return (await designResources(identity)).loadFace(id,saved)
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

export async function paintFontSample(identity:string,id:FontFaceId,canvas:HTMLCanvasElement,colour:string,signal:AbortSignal,saved=false) {
  const {loadFace,drawText}=await designResources(identity)
  const face=await loadFace(id,saved)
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
type MeasureCaption=(caption:CaptionLines,role?:MenuTextRole,size?:number,face?:DesignFace)=>Extent
export function useDesignContent(identity:string,screen:MenuDocument|undefined,raster:Extent){
  type Sample={identity:string;screen:MenuDocument;raster:Extent;logo?:Extent;measure?:MeasureCaption}
  const [sample,setSample]=useState<Sample>()
  useEffect(()=>{
    if(!identity || !screen || (screen.id!=="MENUPAGE_START_MENU" && !hasStandardMenuPreview(screen)))return
    let active=true
    designResources(identity).then(({presenter,raster:source,roleFace})=>{
      if(!active)return
      const cache=new Map<string,Extent>()
      function measure(caption:CaptionLines,role:MenuTextRole="row",size=defaultMenuFontSize,face=roleFace(role)) {
        const key=JSON.stringify([role,size,face,...caption.map(line=>line.map(run=>run.text).join(""))])
        const known=cache.get(key)
        if (known) return known
        const extent=measureMenuText(presenter,raster,caption,1,role,size,face)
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

type BackdropOpacity={group:number;image:number;frames:readonly number[]}
const stockBackdropOpacity:BackdropOpacity={group:1,image:1,frames:[1,1,1,1]}

function paintMenuBackdrop(ctx:PaintContext,presenter:FramePresenter,background:ImageBitmap,
                           opacity=stockBackdropOpacity,imageLayout=stockImageLayout){
  const {width,height}=ctx.canvas
  ctx.clearRect(0,0,width,height)
  ctx.save()
  ctx.globalAlpha=opacity.image
  drawMenuImage(ctx,background,{x:0,y:0},{width,height},{width:640,height:448},imageLayout)
  const offset=presenter._studioFrame(width,height)/4
  const quads=presenter.HEAPF32.subarray(offset,offset+32)
  ctx.fillStyle="#000"
  for (let i=0;i<32;i+=8) {
    ctx.globalAlpha=opacity.frames[i/8]
    // Same triangle-fan winding as CSprite2d::SetVertices.
    ctx.beginPath()
    ctx.moveTo(quads[i+4],quads[i+5]); ctx.lineTo(quads[i+6],quads[i+7])
    ctx.lineTo(quads[i+2],quads[i+3]); ctx.lineTo(quads[i],quads[i+1])
    ctx.closePath(); ctx.fill()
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
      const right=width-10*width/640
      drawText(ctx,caption(screen.titleKey),right,10*scaleY,1,"#ff96e1","heading",undefined,detail)
      for(const row of rows){
        const dimmed=audioUnavailable && row.action==="MENUACTION_LOADRADIO"
        drawText(ctx,caption(row.captionKey),width/2+(row.x-320)*scaleX,row.y*scaleY,0.6,dimmed?"#c35aa5":"#ff96e1",undefined,undefined,detail)
      }
      if(audioHelper) drawText(ctx,audioHelper.lines,right,height-18*scaleY,0.3,"#fff","helper",undefined,detail)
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
export function DesignCanvas({identity,x:sourceX,y:sourceY,logoOpacity,images,imageLayouts,backdropOpacity,heading,headingColour,headingSize,headingFace,headingExtent,resolveRows,extent,paddingFor,hitSettings,lineHeight,select,navigate,view,zoom,preview,selected,nudge,changeView,move,locked}:{identity:string;x:number;y:number;logoOpacity:number;
  backdropOpacity:BackdropOpacity;
  images:{logo:ImageSelection;background:ImageSelection};
  imageLayouts:{logo:ImageLayout;background:ImageLayout};
  heading:CaptionLines;
  headingColour?:string;
  headingSize:number;
  headingFace?:DesignFace;
  headingExtent?:Extent;
  resolveRows:(positions?:ReadonlyMap<MovableElement,Point>)=>MenuTextRow[];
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
  const hasGroupOpacity=backdropOpacity.group!==1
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
    const logo=id===mainLogo
    const {x,y}=logo?{x:sourceX,y:sourceY}:rows.find(row=>row.id===id)!
    if(keyPreview?.element===id || pendingKeys.some(burst=>burst.element===id)){
      let at={x,y}
      for(const burst of pendingKeys) if(burst.element===id) at=offsetPosition(id,at,burst.delta)
      return keyPreview?.element===id?offsetPosition(id,at,keyPreview.delta):at
    }
    return {x:changed&&delta.dx?limit(x+delta.dx/zoom*640/(logo?preview.width:preview.height*4/3)):x,
      y:changed&&delta.dy?limit(y+delta.dy/zoom*448/preview.height):y}
  }
  const {x,y}=position(mainLogo,drag)
  const gesturePositions=new Map<MovableElement,Point>()
  for(const row of rows){
    const point=position(row.id,drag)
    if(point.x!==row.x || point.y!==row.y) gesturePositions.set(row.id,point)
  }
  const drawnRows=gesturePositions.size?resolveRows(gesturePositions):rows
  const selection=selected===mainLogo?{x,y}:drawnRows.find(row=>row.id===selected)
  const layout=movable(selected)?extent(selected):undefined
  const logoSize=extent(mainLogo)
  const scaleX=preview.height/480,scaleY=preview.height/448
  const panX=view.panX+(drag?.kind==="pan"?drag.dx:0),panY=view.panY+(drag?.kind==="pan"?drag.dy:0)
  const selectionLeft=selection && layout ? (selected===mainLogo?selection.x*preview.width/640:
    preview.width/2+(selection.x-320-layout.width/2)*scaleX):0
  const headingRight=preview.width-10*preview.width/640
  const hitFor=(row:MenuTextRow)=>mainMenuHitRegion(row,extent(row.id),hitSettings(row.id),lineHeight)
  const selectedRow=drawnRows.find(row=>row.id===selected)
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
    return [...authored,...source].find(row=>{
      const region=hitFor(row)
      return region && containsRowPoint(region,point)
    })?.id??null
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
        paintMenuBackdrop(groupContext,presenter,background,backdropOpacity,imageLayouts.background)
        ctx.clearRect(0,0,width,height)
        ctx.save()
        ctx.globalAlpha=backdropOpacity.group
        ctx.drawImage(backdropGroup,0,0)
        ctx.restore()
      }else{
        paintMenuBackdrop(ctx,presenter,background,backdropOpacity,imageLayouts.background)
      }
      const detail=prepareDesignDetail(canvas,detailSurface.current,zoom)
      detail?.context.drawImage(canvas,0,0)
      if(headingColour) drawText(ctx,heading,headingRight,10*scaleY,1,headingColour,"heading",headingSize,detail,headingFace)
      for(const row of drawnRows){
        const outer=extent(row.id)
        const box=outer && rowContentBox(row,outer,paddingFor(row.id))
        const centre=width/2+((box?.centerX??row.x)-320)*scaleX
        const glyphs=box && (box.width===0 || box.height===0)?0:
          drawText(ctx,row.caption,centre,(box?.top??row.y)*scaleY,row.scale,row.colour,
            authoredInstance(row.id)?"newCaption":"row",row.size,detail,row.face)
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
        target.globalAlpha=logoOpacity
        drawMenuImage(target,logo,{x:left,y:top},{width:right-left,height:bottom-top},
          logoSize??{width:130,height:130},imageLayouts.logo)
        target.restore()
      })
      canvas.dataset.logoX=String(x)
      canvas.dataset.logoY=String(y)
      canvas.dataset.resourceGeneration=String(generation)
      canvas.dataset.raster=width+"x"+height
      canvas.dataset.logoSubmissions=String(presenter._studioLogoSubmissions())
      canvas.dataset.drawn="true"
    }
    setError("")
    const repaint=()=>void paint().catch(e=>{if(active)setError(String(e))})
    repaint()
    const stop=surface.current && observeDesignViewport(surface.current,repaint)
    return ()=>{active=false;stop?.()}
  },[identity,x,y,logoOpacity,images,imageLayouts,backdropOpacity,backdropGroup,heading,headingColour,headingRight,headingSize,headingFace,rows,drag,keyPreview,pendingKeys,preview,zoom,panX,panY,logoSize?.width,logoSize?.height])
  return error ? <p role="alert">{error}</p> :
    <><canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0} aria-label="Main Menu Design canvas" className="design-surface"
      data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onKeyDown={e=>{
        if(e.key==="Escape"){setDrag(null);clearKeys();clickHit.current=null;firstClick.current=null;return}
        if(e.code==="Space"){e.preventDefault();space.current=true;return}
        const dir=directions[e.key]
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
      onPointerCancel={()=>{setDrag(null);clickHit.current=null;firstClick.current=null}}
      onPointerMove={e=>{if(drag && !committing.current){
        const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY
        if(Math.max(Math.abs(dx),Math.abs(dy))>=3) clickHit.current=null
        setDrag({...drag,dx,dy})
      }}}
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
        top:`calc(50% + ${panY+(selection.y*scaleY-preview.height/2)*zoom}px)`,
        width:layout.width*scaleX*zoom,height:layout.height*scaleY*zoom,
      }}/>}
      {selected===mainHeading && headingExtent && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
        left:`calc(50% + ${panX+(headingRight-preview.width/2-headingExtent.width*scaleX)*zoom}px)`,
        top:`calc(50% + ${panY+(10*scaleY-preview.height/2)*zoom}px)`,
        width:headingExtent.width*scaleX*zoom,height:headingExtent.height*scaleY*zoom,
      }}/>}
      {insetRegion && <div className="design-hit-region" aria-hidden="true" style={{
        left:`calc(50% + ${panX+(insetRegion.left-320)*scaleX*zoom}px)`,
        top:`calc(50% + ${panY+(insetRegion.top*scaleY-preview.height/2)*zoom}px)`,
        width:(insetRegion.right-insetRegion.left)*scaleX*zoom,height:(insetRegion.bottom-insetRegion.top)*scaleY*zoom,
      }}/>}</>
}
