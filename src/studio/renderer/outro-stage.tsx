import {SourceCanvas} from "./canvas-layers"
import {useEffect,useRef,useState} from "react"
import {useSourcePanCursor} from "./pan-surface"
import type {CanvasView} from "../../core/menu-document"
import {tintImage} from "../../designer/menu-image"
import type {AppearanceValues,Rgba8} from "../../core/menu-appearance"
import {outroPaintProperty,outroArt,outroLayout,outroLeft,outroLogo,outroRight,outroScreen} from "../../core/outro-stage"
import {readSplashCanvas} from "./splash-assets"
import {frontendImages,type ImageId} from "../../core/image-resources"
import {splashReference,type StageImageRef} from "../../core/outro-stage"
import {designImageRaster,paintOutroUnderlay} from "./design-canvas"

interface Props {
  identity:string
  preview:{width:number;height:number}
  view:CanvasView
  zoom:number
  alpha:number
  selected:string
  image:StageImageRef
  colours:Record<string,AppearanceValues>
  select:(id:string)=>void
  changeView:(view:CanvasView)=>void
}
export function OutroDesignCanvas({identity,preview,view,zoom,alpha,selected,colours,image,select,changeView}:Props){
  const surface=useRef<HTMLCanvasElement>(null)
  const [art,setArt]=useState<ImageBitmap|OffscreenCanvas>()
  const metadata=frontendImages[image as ImageId]
  const [error,setError]=useState("")
  const [pan,setPan]=useState<{pointer:number;x:number;y:number;dx:number;dy:number}>()
  const pointer=pan?.pointer
  function cancelPan(){
    const canvas=surface.current
    if(pointer!==undefined && canvas?.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)
    setPan(undefined)
  }
  useSourcePanCursor(surface,pointer,cancelPan)
  const panX=view.panX+(pan?.dx??0),panY=view.panY+(pan?.dy??0)
  const paintFor=(owner:string):Rgba8=>{
    const property=outroPaintProperty(owner)!
    return colours[owner]?.[property.field]??property.original
  }
  const artTint=paintFor(outroArt),leftTint=paintFor(outroLeft),rightTint=paintFor(outroRight)
  const {width,height}=preview
  const layout=outroLayout(width,height),selectedBox=layout[selected]
  useEffect(()=>{
    let active=true,request=0
    async function refresh(){
      const current=++request
      setArt(undefined);setError("")
      try{
        let raster:ImageBitmap|OffscreenCanvas
        if(image.startsWith("splash:")){
          const assets=await window.studio.splashAssets(identity)
          const asset=assets.find(asset=>splashReference(asset)===image)
          if(!asset || asset.error)throw Error(asset?.error??"The assigned stage artwork is unavailable.")
          raster=await readSplashCanvas(identity,asset.id)
        }else{
          if(!metadata || metadata.issue)throw Error(metadata?.issue??"The assigned stage artwork is unavailable.")
          raster=await designImageRaster(identity,{image:image as ImageId,mask:null})
        }
        if(active && current===request)setArt(raster)
      }catch(reason){if(active && current===request)setError(String(reason))}
    }
    const stop=window.studio.splashChange(event=>{if(event.identity===identity)void refresh()})
    void refresh()
    return ()=>{active=false;stop()}
  },[identity,image,metadata?.raster,metadata?.issue])
  useEffect(()=>{
    const canvas=surface.current,ctx=canvas?.getContext("2d")
    if(!canvas || !ctx)return
    let active=true
    delete canvas.dataset.drawn
    ctx.clearRect(0,0,width,height)
    if(!art)return
    const boxes=outroLayout(width,height)
    // Compose offscreen so a cancelled asynchronous load cannot alter a newer frame.
    async function paint(){
      const buffer=document.createElement("canvas");buffer.width=width;buffer.height=height
      const frame=buffer.getContext("2d")!
      if(alpha<255 || artTint[3]<255 || leftTint[3]<255 || rightTint[3]<255)await paintOutroUnderlay(frame,identity,boxes[outroLogo],255-alpha)
      if(!active)return
      for(const [side,colour] of [[boxes[outroLeft],leftTint],[boxes[outroRight],rightTint]] as const){
        frame.globalAlpha=alpha*colour[3]/65025
        frame.fillStyle=`rgb(${colour[0]} ${colour[1]} ${colour[2]})`
        frame.fillRect(side.x,side.y,side.width,side.height)
      }
      const image=boxes[outroArt]
      frame.globalAlpha=alpha*artTint[3]/65025
      frame.drawImage(tintImage(art!,artTint),image.x,0,image.width,image.height)
      ctx!.drawImage(buffer,0,0)
      canvas!.dataset.drawn="true"
    }
    void paint().catch(reason=>{if(active)setError(String(reason))})
    return ()=>{active=false}
  },[identity,art,alpha,width,height,artTint,leftTint,rightTint])
  return <>
    {error && <p role="alert" className="absolute top-2 left-2 z-10 rounded bg-popover p-2">{error}</p>}
    <SourceCanvas ref={surface} aria-label="Outro Design canvas" tabIndex={0} width={width} height={height}
      className="design-surface" data-raster={width+"x"+height} data-outro-alpha={alpha} data-zoom={zoom}
      data-source-cursor={pan?"grabbing":undefined}
      data-source-gesture={pan?"":undefined}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onPointerDown={event=>{
        if(event.button!==1 || pan)return
        event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId)
        setPan({pointer:event.pointerId,x:event.clientX,y:event.clientY,dx:0,dy:0})
      }}
      onPointerMove={event=>{if(pan?.pointer===event.pointerId)setPan({...pan,dx:event.clientX-pan.x,dy:event.clientY-pan.y})}}
      onPointerUp={event=>{
        if(pan?.pointer!==event.pointerId || event.button!==1)return
        const clamp=(n:number)=>Math.min(100000,Math.max(-100000,n))
        changeView({...view,panX:clamp(view.panX+event.clientX-pan.x),panY:clamp(view.panY+event.clientY-pan.y)})
        cancelPan()
      }}
      onPointerCancel={event=>{if(pointer===event.pointerId)cancelPan()}}
      onLostPointerCapture={event=>{if(pointer===event.pointerId)cancelPan()}}
      onBlur={cancelPan}
      onAuxClick={event=>{if(event.button===1)event.preventDefault()}}
      onClick={event=>{
        const bounds=event.currentTarget.getBoundingClientRect()
        const x=(event.clientX-bounds.left)*width/bounds.width,y=(event.clientY-bounds.top)*height/bounds.height
        const pick=(alpha>0?[outroArt,outroRight,outroLeft]:[outroLogo]).find(id=>{
          const box=layout[id];return x>=box.x && x<box.x+box.width && y>=box.y && y<box.y+box.height
        })
        select(pick??outroScreen)
      }}/>
    {selectedBox && selectedBox.width>0 && <div className="design-selection" aria-hidden="true" data-owner={selected}
      style={{left:`calc(50% + ${panX+(selectedBox.x-width/2)*zoom}px)`,top:`calc(50% + ${panY+(selectedBox.y-height/2)*zoom}px)`,
        width:selectedBox.width*zoom,height:selectedBox.height*zoom}}/>}
  </>
}
