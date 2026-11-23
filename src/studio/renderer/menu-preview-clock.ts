import {useEffect,useEffectEvent} from "react"

// Each preview owner supplies its own tick settings and keeps its own phase.
export function useMenuPreviewClock(identity:string,active:boolean,run:object|boolean|null,
                                    increment:number,threshold:number,fallback:number,
                                    advance:(phase:number,at:number)=>void) {
  const settings=useEffectEvent(()=>({increment,threshold}))
  const publish=useEffectEvent(advance)
  useEffect(()=>{
    if(!active || !run) return
    let frame:number
    let last:number|undefined
    let start:number|undefined
    let previousFrame=0
    let logicalFrames=0
    let phase=0
    function tick(now:number){
      start??=now
      last??=now
      const {increment,threshold}=settings()
      if(Math.floor(now-last)>threshold || logicalFrames>fallback){
        phase=Math.min(phase+increment,255)
        publish(phase,now)
        last=now
        logicalFrames=0
      }
      const currentFrame=Math.floor((now-start)*30/1000)
      logicalFrames+=currentFrame-previousFrame
      previousFrame=currentFrame
      if(phase<255) frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(frame)
  },[identity,active,run,fallback])
}
