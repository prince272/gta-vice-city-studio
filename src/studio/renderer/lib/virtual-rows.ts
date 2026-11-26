import { useCallback } from "react"
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual"

/** Keep small lists in normal flow and measure large lists in their existing scroll viewport. */
export function useVirtualRows(keys:readonly string[],viewport:HTMLElement|null,estimate:number,retained:readonly (number|undefined)[]){
  const enabled=keys.length>64
  const getItemKey=useCallback((index:number)=>keys[index],[keys])
  const list=useVirtualizer<HTMLElement,HTMLDivElement>({
    enabled,count:keys.length,getScrollElement:()=>viewport,getItemKey,estimateSize:()=>estimate,overscan:4,useFlushSync:false,
    rangeExtractor:(range:Range)=>{
      const indices=new Set(defaultRangeExtractor(range))
      for(const index of retained)if(index!==undefined && index>=0 && index<keys.length)indices.add(index)
      return [...indices].sort((a,b)=>a-b)
    },
  })
  return {enabled,list}
}
