import {useEffectEvent,useLayoutEffect,useRef,type RefObject} from "react"
import type {CanvasView,Point} from "../../core/menu-document"
import {setActiveDesignCursor} from "./canvas-cursor"

export function useSourcePanCursor(surface:RefObject<HTMLCanvasElement|null>,pointer:number|undefined,cancel:()=>void){
  const cancelPan=useEffectEvent(cancel)
  useLayoutEffect(()=>{
    const canvas=surface.current
    if(!canvas || pointer===undefined)return
    setActiveDesignCursor(canvas,"grabbing")
    const blur=()=>cancelPan()
    const keyDown=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){
        event.preventDefault()
        event.stopPropagation()
        cancelPan()
      }
    }
    window.addEventListener("blur",blur)
    window.addEventListener("keydown",keyDown,true)
    return ()=>{
      setActiveDesignCursor(canvas)
      window.removeEventListener("blur",blur)
      window.removeEventListener("keydown",keyDown,true)
    }
  },[surface,pointer])
}

/** Pan owns the work area, including the space outside the displayed document. */
export function PanSurface({view,preview,commit}:{
  view:CanvasView;preview:(position?:Point)=>void;commit:(value:CanvasView)=>void
}){
  const held=useRef<{pointer:number;surface:HTMLDivElement;start:Point;initial:CanvasView}|undefined>(undefined)
  const previewRef=useRef(preview)
  previewRef.current=preview
  function cancel(){
    const drag=held.current
    if(!drag)return
    held.current=undefined
    delete drag.surface.dataset.panning
    setActiveDesignCursor(drag.surface)
    if(drag.surface.hasPointerCapture(drag.pointer))drag.surface.releasePointerCapture(drag.pointer)
    previewRef.current()
  }
  useLayoutEffect(()=>{
    window.addEventListener("blur",cancel)
    return ()=>{window.removeEventListener("blur",cancel);cancel()}
  },[view])
  function position(x:number,y:number){
    const drag=held.current
    if(!drag || drag.initial!==view)return
    const clamp=(n:number)=>Math.max(-100000,Math.min(100000,n))
    return {x:clamp(view.panX+x-drag.start.x),y:clamp(view.panY+y-drag.start.y)}
  }
  return <div role="region" aria-label="Pan Design canvas" aria-description="Drag to pan. Press Escape to cancel a drag."
    tabIndex={0} className="design-pan-surface absolute inset-0 z-20 cursor-grab touch-none data-[panning]:cursor-grabbing"
    onPointerDown={event=>{
      if(!event.isPrimary || held.current || event.button!==0 && event.button!==1)return
      event.preventDefault()
      event.currentTarget.focus()
      event.currentTarget.setPointerCapture(event.pointerId)
      held.current={pointer:event.pointerId,surface:event.currentTarget,start:{x:event.clientX,y:event.clientY},initial:view}
      event.currentTarget.dataset.panning=""
      if(event.pointerType!=="touch")setActiveDesignCursor(event.currentTarget,"grabbing")
    }}
    onPointerMove={event=>{
      if(held.current?.pointer===event.pointerId)preview(position(event.clientX,event.clientY))
    }}
    onPointerUp={event=>{
      if(held.current?.pointer!==event.pointerId)return
      const at=position(event.clientX,event.clientY)
      cancel()
      if(at && (at.x!==view.panX || at.y!==view.panY))commit({...view,panX:at.x,panY:at.y})
    }}
    onPointerCancel={event=>{if(held.current?.pointer===event.pointerId)cancel()}}
    onLostPointerCapture={event=>{if(held.current?.pointer===event.pointerId)cancel()}} onBlur={cancel}
    onKeyDown={event=>{
      if(event.key==="Escape" && held.current){event.preventDefault();cancel()}
    }}
    onAuxClick={event=>{if(event.button===1)event.preventDefault()}}/>
}
