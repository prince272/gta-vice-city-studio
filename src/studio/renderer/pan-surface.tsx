import {useLayoutEffect,useRef} from "react"
import type {CanvasView,Point} from "../../core/menu-document"

/** Pan owns the work area, including the space outside the displayed document. */
export function PanSurface({view,preview,commit}:{
  view:CanvasView;preview:(position?:Point)=>void;commit:(value:CanvasView)=>void
}){
  const held=useRef<{pointer:number;start:Point;initial:CanvasView}|undefined>(undefined)
  const previewRef=useRef(preview)
  previewRef.current=preview
  useLayoutEffect(()=>{
    function interrupt(){
      if(!held.current)return
      held.current=undefined
      previewRef.current()
    }
    window.addEventListener("blur",interrupt)
    return ()=>{window.removeEventListener("blur",interrupt);interrupt()}
  },[view])
  function cancel(){
    held.current=undefined
    preview()
  }
  function position(x:number,y:number){
    const drag=held.current
    if(!drag || drag.initial!==view)return
    const clamp=(n:number)=>Math.max(-100000,Math.min(100000,n))
    return {x:clamp(view.panX+x-drag.start.x),y:clamp(view.panY+y-drag.start.y)}
  }
  return <div role="region" aria-label="Pan Design canvas" aria-description="Drag to pan. Press Escape to cancel a drag."
    tabIndex={0} className="design-pan-surface absolute inset-0 z-20 cursor-grab touch-none active:cursor-grabbing"
    onPointerDown={event=>{
      if(!event.isPrimary || held.current || event.button!==0 && event.button!==1)return
      event.preventDefault()
      event.currentTarget.focus()
      event.currentTarget.setPointerCapture(event.pointerId)
      held.current={pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},initial:view}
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
