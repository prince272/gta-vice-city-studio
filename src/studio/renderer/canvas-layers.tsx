import {createContext,useContext,useLayoutEffect,useRef,type ComponentPropsWithRef,type ReactNode,type RefObject} from "react"

type CanvasProps=ComponentPropsWithRef<"canvas">
type Foreground={props:CanvasProps;hit:(x:number,y:number)=>boolean;selected:boolean}
const Layers=createContext<RefObject<Foreground|null>|null>(null)

export function CanvasLayers({children}:{children:ReactNode}){
  const foreground=useRef<Foreground|null>(null)
  return <Layers.Provider value={foreground}>{children}</Layers.Provider>
}

// The source surface keeps native focus and pointer capture. A press stays with
// its initial owner even when a drag leaves an element or crosses a sibling.
export function SourceCanvas({sourceInteraction=false,...props}:CanvasProps & {sourceInteraction?:boolean}){
  const layer=useContext(Layers)
  const pointer=useRef<{id:number;foreground:boolean}|undefined>(undefined)
  const lastClick=useRef(false)
  const at=(event:{clientX:number;clientY:number})=>!sourceInteraction && (layer?.current?.hit(event.clientX,event.clientY)??false)
  if(!layer)return <canvas {...props}/>
  return <canvas {...props}
    data-authored-pointer-delegate={sourceInteraction?undefined:""}
    onPointerDown={event=>{
      if(!event.isPrimary)return props.onPointerDown?.(event)
      const foreground=event.button===0 && at(event)
      pointer.current={id:event.pointerId,foreground}
      lastClick.current=foreground
      const target=foreground?layer.current?.props:props
      target?.onPointerDown?.(event)
    }}
    onPointerMove={event=>{
      const foreground=pointer.current?.id===event.pointerId?pointer.current.foreground:at(event)
      const target=foreground?layer.current?.props:props
      target?.onPointerMove?.(event)
    }}
    onPointerUp={event=>{
      const foreground=pointer.current?.id===event.pointerId && pointer.current.foreground
      const target=foreground?layer.current?.props:props
      target?.onPointerUp?.(event)
      if(pointer.current?.id===event.pointerId)pointer.current=undefined
    }}
    onPointerCancel={event=>{
      const foreground=pointer.current?.id===event.pointerId && pointer.current.foreground
      const target=foreground?layer.current?.props:props
      target?.onPointerCancel?.(event)
      if(pointer.current?.id===event.pointerId)pointer.current=undefined
      lastClick.current=false
    }}
    onLostPointerCapture={event=>{
      const foreground=pointer.current?.id===event.pointerId?pointer.current.foreground:lastClick.current
      const target=foreground?layer.current?.props:props
      target?.onLostPointerCapture?.(event)
      if(pointer.current?.id===event.pointerId)pointer.current=undefined
    }}
    onPointerLeave={event=>{layer.current?.props.onPointerLeave?.(event);props.onPointerLeave?.(event)}}
    onClick={event=>(lastClick.current?layer.current?.props:props)?.onClick?.(event)}
    onDoubleClick={event=>{if(!lastClick.current)props.onDoubleClick?.(event)}}
    onKeyDown={event=>(!sourceInteraction && layer.current?.selected?layer.current.props:props).onKeyDown?.(event)}
    onKeyUp={event=>(!sourceInteraction && layer.current?.selected?layer.current.props:props).onKeyUp?.(event)}
    onContextMenu={event=>(sourceInteraction?props:layer.current?.props??props).onContextMenu?.(event)}
    onBlur={event=>{pointer.current=undefined;layer.current?.props.onBlur?.(event);props.onBlur?.(event)}}/>
}

export function AuthoredCanvas({hit,selected,...props}:CanvasProps & {hit:Foreground["hit"];selected:boolean}){
  const layer=useContext(Layers)
  useLayoutEffect(()=>{
    if(!layer)return
    layer.current={props,hit,selected}
    return ()=>{layer.current=null}
  })
  if(!layer)return <canvas {...props}/>
  return <canvas {...props} aria-hidden="true" tabIndex={-1} style={{...props.style,pointerEvents:"none"}}/>
}
