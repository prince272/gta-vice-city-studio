import type {meterArtworkFrame,settingBarRects,MeterImage} from "../core/segmented-slider"

export function paintedMeter(width:number,height:number,frame:ReturnType<typeof meterArtworkFrame>,
                             bars:ReturnType<typeof settingBarRects>,art:Partial<Record<MeterImage,ImageBitmap>>,
                             active:string,inactive:string,shadow:string,continuous:boolean){
  const left=Math.max(0,Math.floor(Math.min(frame.x,...bars.map(bar=>bar.x+Math.min(0,bar.offset)))))
  const top=Math.max(0,Math.floor(Math.min(frame.y,...bars.map(bar=>bar.y+Math.min(0,bar.offset)))))
  const right=Math.min(width,Math.ceil(Math.max(frame.x+frame.w,...bars.map(bar=>bar.x+bar.width+Math.max(0,bar.offset)))))
  const bottom=Math.min(height,Math.ceil(Math.max(frame.y+frame.h,...bars.map(bar=>bar.y+bar.height+Math.max(0,bar.offset)))))
  if(right<=left || bottom<=top)return
  const surface=new OffscreenCanvas(right-left,bottom-top),ctx=surface.getContext("2d")!
  const track=art["meter.trackImage"],fill=art["meter.fillImage"],thumb=art["meter.thumbImage"]
  ctx.translate(-left,-top)
  if(track && !continuous)ctx.drawImage(track,frame.x,frame.y,frame.w,frame.h)
  for(const bar of bars){
    if(bar.shadow){
      ctx.fillStyle=shadow
      ctx.fillRect(bar.x+bar.offset,bar.y+bar.offset,bar.width,bar.height)
    }
    if(continuous && !bar.active && track)ctx.drawImage(track,bar.x,bar.y,bar.width,bar.height)
    else{
      ctx.fillStyle=bar.active?active:inactive
      ctx.fillRect(bar.x,bar.y,bar.width,bar.height)
    }
  }
  if(fill && frame.fill.width>0 && frame.fill.height>0){
    ctx.save()
    if(!continuous){
      ctx.beginPath()
      for(const bar of bars)if(bar.active)ctx.rect(bar.x,bar.y,bar.width,bar.height)
      ctx.clip()
    }
    ctx.beginPath()
    ctx.rect(frame.fill.x,frame.fill.y,frame.fill.width,frame.fill.height)
    ctx.clip()
    ctx.drawImage(fill,frame.x,frame.y,frame.w,frame.h)
    ctx.restore()
  }
  if(thumb){
    const scale=Math.min(frame.w/thumb.width,frame.h/thumb.height)
    const w=thumb.width*scale,h=thumb.height*scale
    const x=Math.max(frame.x,Math.min(frame.x+frame.w-w,frame.thumbX-w/2))
    const y=Math.max(frame.y,Math.min(frame.y+frame.h-h,frame.thumbY-h/2))
    ctx.drawImage(thumb,x,y,w,h)
  }
  const bytes=ctx.getImageData(0,0,surface.width,surface.height).data
  const hit=new Path2D(),bounds={left:right,top:bottom,right:left,bottom:top}
  for(let y=0;y<surface.height;y++){
    let x=0
    while(x<surface.width){
      while(x<surface.width && bytes[(y*surface.width+x)*4+3]===0)x++
      const start=x
      while(x<surface.width && bytes[(y*surface.width+x)*4+3]!==0)x++
      if(x===start)continue
      hit.rect(left+start,top+y,x-start,1)
      bounds.left=Math.min(bounds.left,left+start)
      bounds.right=Math.max(bounds.right,left+x)
      bounds.top=Math.min(bounds.top,top+y)
      bounds.bottom=top+y+1
    }
  }
  return bounds.right>bounds.left?{surface,left,top,bounds,hit}:undefined
}
