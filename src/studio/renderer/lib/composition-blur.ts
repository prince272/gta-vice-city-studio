import {useRef, type CompositionEvent, type FocusEvent} from "react"

/** Chromium may deliver blur before the IME finishes replacing its marked text. */
export function useCompositionBlur() {
  const active=useRef<HTMLInputElement|null>(null)
  const deferred=useRef<((text:string)=>void)|null>(null)
  return {
    active,
    onCompositionStart(event:CompositionEvent<HTMLInputElement>){
      active.current=event.currentTarget
      deferred.current=null
    },
    onCompositionEnd(event:CompositionEvent<HTMLInputElement>){
      if(active.current!==event.currentTarget)return
      active.current=null
      const commit=deferred.current
      deferred.current=null
      commit?.(event.currentTarget.value)
    },
    blur(event:FocusEvent<HTMLInputElement>,commit:(text:string)=>void){
      if(active.current===event.currentTarget)deferred.current=commit
      else commit(event.currentTarget.value)
    },
  }
}
