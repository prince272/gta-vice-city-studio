import {useEffect,useLayoutEffect,useRef} from "react"
import type {KeyboardEvent,PointerEvent} from "react"
import {elementNumbers,type Point} from "../../core/menu-document"
import {normalizeAuthoredNumber} from "../../core/number-format"

export interface RowPlacement {
  revision:number
  scope?:string
  eligible:(id:string)=>boolean
  preview:(id?:string,point?:Point)=>void
  commit:(id:string,point:Point,revision:number)=>Promise<void>
}

type Held={
  owner:string;start:Point;revision:number;viewport:string
  input:{kind:"keys";keys:Set<string>;delta:Point}|
    {kind:"pointer";id:number;at:Point;rect:DOMRect;scale:number;canvas:HTMLCanvasElement}
  point?:Point
}
const arrows:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}}

/** One transient placement across the source row, its automatic successors and Properties. */
export function useStandardRowGesture(edit:RowPlacement,selected:string,viewport:string){
  const held=useRef<Held|undefined>(undefined)
  const pending=useRef(false)
  const suppressClick=useRef(false)
  const latest=useRef(edit)
  useLayoutEffect(()=>{latest.current=edit})
  function end(cancel:boolean){
    const drag=held.current
    if(!drag)return
    held.current=undefined
    if(drag.input.kind==="pointer" && drag.input.canvas.hasPointerCapture(drag.input.id))
      drag.input.canvas.releasePointerCapture(drag.input.id)
    if(drag.point){
      suppressClick.current=drag.input.kind==="pointer"
      if(!cancel && (drag.point.x!==drag.start.x || drag.point.y!==drag.start.y)){
        pending.current=true
        void latest.current.commit(drag.owner,drag.point,drag.revision).finally(()=>{
          pending.current=false
          latest.current.preview()
        })
      }else latest.current.preview()
    }
  }
  useEffect(()=>{
    const cancel=()=>end(true)
    window.addEventListener("blur",cancel)
    return ()=>{window.removeEventListener("blur",cancel);cancel()}
  },[])
  useLayoutEffect(()=>{
    const drag=held.current
    if(drag && (drag.owner!==selected || drag.revision!==edit.revision || drag.viewport!==viewport || !edit.eligible(drag.owner)))end(true)
  },[selected,edit,viewport])
  function draft(drag:Held,delta:Point){
    const specs=elementNumbers(drag.owner)!
    const axis=(key:"x"|"y")=>delta[key]===0?drag.start[key]:normalizeAuthoredNumber(
      Math.max(specs["layout."+key].min,Math.min(specs["layout."+key].max,drag.start[key]+delta[key])))
    drag.point={x:axis("x"),y:axis("y")}
    edit.preview(drag.owner,drag.point)
  }
  function pointer(event:PointerEvent<HTMLCanvasElement>,release=false){
    const drag=held.current
    if(!drag || drag.input.kind!=="pointer" || drag.input.id!==event.pointerId)return false
    const {at,rect,canvas,scale}=drag.input,current=canvas.getBoundingClientRect()
    if(viewport!==drag.viewport || !edit.eligible(drag.owner) || edit.revision!==drag.revision ||
        scale!==window.devicePixelRatio || rect.left!==current.left || rect.top!==current.top ||
        rect.width!==current.width || rect.height!==current.height || (release?event.button!==0:!(event.buttons&1))){
      end(true)
      return true
    }
    let dx=event.clientX-at.x,dy=event.clientY-at.y
    if(drag.point || Math.max(Math.abs(dx),Math.abs(dy))>=3){
      if(event.shiftKey){
        if(Math.abs(dx)>=Math.abs(dy))dy=0
        else dx=0
      }
      draft(drag,{x:dx*canvas.width/rect.width/(canvas.height/480),y:dy*448/rect.height})
    }
    if(release)end(false)
    return true
  }
  function canBegin(owner:string){
    return !pending.current && !held.current && edit.eligible(owner)
  }
  return {
    canBegin,
    hasActivePointer:()=>held.current?.input.kind==="pointer",
    begin(event:PointerEvent<HTMLCanvasElement>,owner:string,start:Point){
      if(!event.isPrimary || event.button!==0 || !canBegin(owner))return
      const canvas=event.currentTarget
      canvas.focus()
      canvas.setPointerCapture(event.pointerId)
      held.current={owner,start,revision:edit.revision,viewport,input:{kind:"pointer",id:event.pointerId,
        at:{x:event.clientX,y:event.clientY},rect:canvas.getBoundingClientRect(),scale:window.devicePixelRatio,canvas}}
    },
    pointer,
    cancel(pointer?:number){
      const input=held.current?.input
      if(pointer===undefined || input?.kind==="pointer" && input.id===pointer)end(true)
    },
    resetClick(){suppressClick.current=false},
    suppressClick(){return suppressClick.current},
    keyDown(event:KeyboardEvent<HTMLCanvasElement>,start:Point|undefined){
      if(event.key==="Escape"){end(true);return}
      if(!Object.hasOwn(arrows,event.key) || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing ||
          pending.current || !edit.eligible(selected) || !start || event.repeat && !held.current)return
      const drag=held.current??={owner:selected,start,revision:edit.revision,viewport,input:{kind:"keys",keys:new Set(),delta:{x:0,y:0}}}
      if(drag.input.kind!=="keys")return
      event.preventDefault()
      drag.input.keys.add(event.key)
      const step=event.shiftKey?10:1
      drag.input.delta.x+=arrows[event.key].x*step
      drag.input.delta.y+=arrows[event.key].y*step
      draft(drag,drag.input.delta)
    },
    keyUp(event:KeyboardEvent<HTMLCanvasElement>){
      const input=held.current?.input
      if(input?.kind!=="keys" || !input.keys.delete(event.key))return
      event.preventDefault()
      if(!input.keys.size)end(false)
    },
  }
}
