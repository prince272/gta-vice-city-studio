import type {LayoutBox,Point} from "../core/menu-document"

export function dragRectangle(start:Point,end:Point):LayoutBox {
  return {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),
    width:Math.abs(end.x-start.x),height:Math.abs(end.y-start.y)}
}

export type SelectionRegion={owner:string;path:Path2D;bounds:LayoutBox;clips:readonly Path2D[]}

// Read the same transformed, clipped region used by the editor only on release.
// Limit each allocation to the intersection with the marquee and viewport.
export function marqueeOwners(rect:LayoutBox,regions:Iterable<SelectionRegion>,viewport:{width:number;height:number}):string[]{
  const owners:string[]=[]
  let surface:OffscreenCanvas|undefined
  for(const {owner,path,bounds,clips} of regions){
    const x=Math.max(0,Math.floor(Math.max(rect.x,bounds.x))),y=Math.max(0,Math.floor(Math.max(rect.y,bounds.y)))
    const right=Math.min(viewport.width,Math.ceil(Math.min(rect.x+rect.width,bounds.x+bounds.width)))
    const bottom=Math.min(viewport.height,Math.ceil(Math.min(rect.y+rect.height,bounds.y+bounds.height)))
    if(right<=x || bottom<=y)continue
    const width=right-x,height=bottom-y
    surface??=new OffscreenCanvas(width,height)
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
    const pixels=ctx.getImageData(0,0,width,height).data
    for(let i=3;i<pixels.length;i+=4){
      if(pixels[i]){owners.push(owner);break}
    }
  }
  return owners
}
