import {useEffect,useEffectEvent} from "react"

export function startMenuClock(now:number){
  return {start:now,last:now,previousFrame:0,logicalFrames:0,phase:0}
}

export function advanceMenuClock(clock:ReturnType<typeof startMenuClock>,now:number,increment:number,threshold:number,fallback:number){
  const tick=Math.floor(now-clock.last)>threshold || clock.logicalFrames>fallback
  if(tick){
    clock.phase=Math.min(clock.phase+increment,255)
    clock.last=now
    clock.logicalFrames=0
  }
  const currentFrame=Math.floor((now-clock.start)*30/1000)
  clock.logicalFrames+=currentFrame-clock.previousFrame
  clock.previousFrame=currentFrame
  return tick
}

// Each preview owner supplies its own tick settings and keeps its own phase.
export function useMenuPreviewClock(identity:string,active:boolean,run:object|boolean|null,
                                    increment:number,threshold:number,fallback:number,
                                    advance:(phase:number,at:number)=>void) {
  const settings=useEffectEvent(()=>({increment,threshold}))
  const publish=useEffectEvent(advance)
  useEffect(()=>{
    if(!active || !run) return
    let frame:number
    let clock:ReturnType<typeof startMenuClock>|undefined
    function tick(now:number){
      clock??=startMenuClock(now)
      const {increment,threshold}=settings()
      if(advanceMenuClock(clock,now,increment,threshold,fallback))publish(clock.phase,now)
      if(clock.phase<255) frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(frame)
  },[identity,active,run,fallback])
}
