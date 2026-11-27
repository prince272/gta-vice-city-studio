import {useRef, type CompositionEvent, type FocusEvent} from "react"

/** Chromium may deliver blur before the IME finishes replacing its marked text. */
export function useCompositionBlur<T extends HTMLInputElement|HTMLTextAreaElement=HTMLInputElement>() {
  const active=useRef<T|null>(null)
  const deferred=useRef<((text:string)=>void)|null>(null)
  return {
    active,
    onCompositionStart(event:CompositionEvent<T>){
      active.current=event.currentTarget
      deferred.current=null
    },
    onCompositionEnd(event:CompositionEvent<T>){
      if(active.current!==event.currentTarget)return false
      active.current=null
      const commit=deferred.current
      deferred.current=null
      commit?.(event.currentTarget.value)
      return commit!==null
    },
    blur(event:FocusEvent<T>,commit:(text:string)=>void){
      if(active.current===event.currentTarget)deferred.current=commit
      else commit(event.currentTarget.value)
    },
  }
}
