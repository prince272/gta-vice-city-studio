import type {LayoutBox,Point} from "../core/menu-document"

type AffineFrame=Pick<DOMMatrixReadOnly,"a"|"b"|"c"|"d"|"e"|"f">

export function projectSelectionBox(box:LayoutBox,frame?:AffineFrame):LayoutBox {
  if(!frame)return box
  const {a,b,c,d,e,f}=frame
  const {x,y,width,height}=box
  const acrossX=a*width,acrossY=b*width,downX=c*height,downY=d*height
  return {
    x:a*x+c*y+e+Math.min(0,acrossX)+Math.min(0,downX),
    y:b*x+d*y+f+Math.min(0,acrossY)+Math.min(0,downY),
    width:Math.abs(acrossX)+Math.abs(downX),
    height:Math.abs(acrossY)+Math.abs(downY),
  }
}

export function selectionGrip(box:LayoutBox,[horizontal,vertical]:readonly [-1|0|1,-1|0|1],
                              frame?:Pick<DOMMatrixReadOnly,"transformPoint">):Point {
  const point={x:box.x+(horizontal+1)*box.width/2,y:box.y+(vertical+1)*box.height/2}
  return frame?.transformPoint(point)??point
}

export function dragRectangle(start:Point,end:Point):LayoutBox {
  return {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),
    width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y)}
}

export type SelectionRegion={owner:string;path:Path2D;bounds:LayoutBox;clips:readonly Path2D[];rectangular?:boolean}

function overlapsWholePixel(a:LayoutBox,b:LayoutBox,viewport:{width:number;height:number}){
  const left=Math.ceil(Math.max(0,a.x,b.x)),top=Math.ceil(Math.max(0,a.y,b.y))
  const right=Math.floor(Math.min(viewport.width,a.x+a.width,b.x+b.width))
  const bottom=Math.floor(Math.min(viewport.height,a.y+a.height,b.y+b.height))
  return right>left && bottom>top
}

function regionMask(surface:OffscreenCanvas,rect:LayoutBox,{path,bounds,clips}:Omit<SelectionRegion,"owner">,
                    viewport:{width:number;height:number}){
  const x=Math.max(0,Math.floor(Math.max(rect.x,bounds.x))),y=Math.max(0,Math.floor(Math.max(rect.y,bounds.y)))
  const right=Math.min(viewport.width,Math.ceil(Math.min(rect.x+rect.width,bounds.x+bounds.width)))
  const bottom=Math.min(viewport.height,Math.ceil(Math.min(rect.y+rect.height,bounds.y+bounds.height)))
  if(right<=x || bottom<=y)return
  const width=right-x,height=bottom-y
  if(surface.width<width)surface.width=width
  if(surface.height<height)surface.height=height
  const ctx=surface.getContext("2d",{willReadFrequently:true})
  if(!ctx)throw Error("Design could not measure the selection.")
  ctx.clearRect(0,0,width,height)
  ctx.save()
  ctx.translate(-x,-y)
  ctx.beginPath();ctx.rect(rect.x,rect.y,rect.width,rect.height);ctx.clip()
  for(const clip of clips)ctx.clip(clip)
  ctx.fill(path)
  ctx.restore()
  return ctx.getImageData(0,0,width,height)
}

export function marqueeOwners(rect:LayoutBox,regions:Iterable<SelectionRegion>,viewport:{width:number;height:number}):string[]{
  const owners:string[]=[]
  let surface:OffscreenCanvas|undefined
  for(const region of regions){
    // An unclipped rectangle covering a whole pixel is guaranteed to register in the mask.
    // Keep raster coverage for slivers, transformed shapes and clipped layers.
    if(region.rectangular && !region.clips.length && overlapsWholePixel(rect,region.bounds,viewport)){
      owners.push(region.owner)
      continue
    }
    surface??=new OffscreenCanvas(1,1)
    const pixels=regionMask(surface,rect,region,viewport)?.data
    if(!pixels)continue
    for(let i=3;i<pixels.length;i+=4){
      if(pixels[i]){owners.push(region.owner);break}
    }
  }
  return owners
}
