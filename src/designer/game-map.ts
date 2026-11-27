import {TextAlign,TextWrap} from "../core/caption-typography"
import {mapLayout,mapOwner,mapValue,markerPoint,tileOwner,type MapColour,type MapSample,type MapView} from "../core/game-map"
import {radarSprites,radarWording,waypointSprite,type RadarSnapshot,type RadarTrace} from "../core/map-radar"
import {colourHex,type AppearanceValues,type Rgba8} from "../core/menu-appearance"
import type {CaptionLines} from "../core/menu-caption"
import {ImageOverflow,TextureFilter,type FieldValues,type ImageLayout,type Point} from "../core/menu-document"
import type {ImageId,ImageSelection} from "../core/image-resources"
import {drawMenuImage,imageRectMatrix,tintImage,type PaintContext} from "./menu-image"
import {alphaBounds,type InkBounds} from "./ink-bounds"
import type {textSurface,TextDetail} from "./menu-text"
import {sourcePromptLayout,type StandardTypography} from "./standard-menu-text"

export type MapTile={id:string;layout:ImageLayout;image:ImageSelection;opacity:number;filter?:number}
export type GameMapPreview={sample:MapSample;snapshot:RadarSnapshot;view:MapView;tiles:MapTile[];legend:boolean;interact:boolean;
  change:(sample:MapSample)=>void;toggleLegend:()=>void;back:()=>void}

type TileInk={key:string;image:ImageBitmap;background?:ImageBitmap;box?:InkBounds;contains?:(x:number,y:number)=>boolean}
export class MapTilePicking {
  private tiles=new Map<string,TileInk>()
  private surface=new OffscreenCanvas(1,1)
  measure(tile:MapTile,v:MapView,viewport:{width:number;height:number},origin:Point,size:number,tint:Rgba8,
          image:ImageBitmap,background:ImageBitmap|undefined,draw:(ctx:PaintContext)=>void){
    const key=JSON.stringify([viewport.width,viewport.height,v.x,v.y,v.width,v.height,v.clip,origin,size,tint,tile.layout,tile.opacity,tile.filter])
    const cached=this.tiles.get(tile.id)
    if(cached?.key===key && cached.image===image && cached.background===background)return cached
    const result:TileInk={key,image,background}
    this.tiles.set(tile.id,result)
    if(!tile.opacity || tile.layout.visible===false)return result
    // Measure the actual painted tile, including fitting, surface stroke, rotation and transparent texels.
    const logical={width:256,height:256},matrix=imageRectMatrix(origin,{width:size,height:size},logical,tile.layout.transform)
    const stroke=(tile.layout.surface?.stroke?.width??0)*size/256
    const padded=size+2*stroke
    const points=[[0,0],[padded,0],[padded,padded],[0,padded]].map(([dx,dy])=>{
      const p={x:origin.x-stroke+dx,y:origin.y-stroke+dy}
      return matrix?.transformPoint(p)??p
    })
    // Visible overflow can draw beyond the slot when an authored resource is larger than the tile.
    const overflow=tile.layout.overflow===ImageOverflow.Visible
    const left=Math.max(0,Math.floor(Math.max(v.clip?v.x:0,overflow?0:Math.min(...points.map(p=>p.x)))))
    const top=Math.max(0,Math.floor(Math.max(v.clip?v.y:0,overflow?0:Math.min(...points.map(p=>p.y)))))
    const right=Math.min(viewport.width,Math.ceil(Math.min(v.clip?v.x+v.width:viewport.width,overflow?viewport.width:Math.max(...points.map(p=>p.x)))))
    const bottom=Math.min(viewport.height,Math.ceil(Math.min(v.clip?v.y+v.height:viewport.height,overflow?viewport.height:Math.max(...points.map(p=>p.y)))))
    const width=right-left,height=bottom-top
    if(width<=0 || height<=0)return result
    const surface=this.surface
    if(surface.width<width)surface.width=width
    if(surface.height<height)surface.height=height
    const ctx=surface.getContext("2d",{willReadFrequently:true})!
    ctx.clearRect(0,0,width,height)
    ctx.save();ctx.translate(-left,-top)
    if(v.clip){ctx.beginPath();ctx.rect(v.x,v.y,v.width,v.height);ctx.clip()}
    draw(ctx);ctx.restore()
    const pixels=ctx.getImageData(0,0,width,height),ink=alphaBounds(pixels)
    if(!ink)return result
    const w=ink.right-ink.left,h=ink.bottom-ink.top,mask=new Uint8Array(Math.ceil(w*h/8))
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x
      if(pixels.data[4*((y+ink.top)*width+x+ink.left)+3])mask[i>>3]|=1<<(i&7)
    }
    const box={left:left+ink.left,top:top+ink.top,right:left+ink.right,bottom:top+ink.bottom}
    result.box=box
    result.contains=(x,y)=>{
      const px=Math.floor(x)-box.left,py=Math.floor(y)-box.top,i=py*w+px
      return px>=0 && px<w && py>=0 && py<h && !!(mask[i>>3] & (1<<(i&7)))
    }
    return result
  }
}

let cross:OffscreenCanvas|undefined
function waypointImage(){
  if(cross)return cross
  cross=new OffscreenCanvas(16,16)
  const ctx=cross.getContext("2d")!
  for(let i=0;i<16;i++)for(let j=0;j<16;j++){
    const x=Math.min(i,15-i),y=Math.min(j,15-j)
    if((y>=4 && x>=4) || (x<2 && y===0) || (x===0 && y===1))continue
    ctx.fillStyle=(x===2 && y>=2 || y===2 && x>=2)?"#ff484d":"#000"
    ctx.fillRect(i,j,1,1)
  }
  return cross
}
export function mapTraces(map:Pick<GameMapPreview,"snapshot"|"sample">):RadarTrace[]{
  return map.sample.waypoint?[...map.snapshot.traces,{slot:-1,world:map.sample.waypoint,z:0,sprite:waypointSprite,size:5,colour:"#7f7f7f"}]:map.snapshot.traces
}
export function legendEntries(map:Pick<GameMapPreview,"snapshot"|"sample">){
  const entries=new Set(mapTraces(map).map(trace=>trace.sprite))
  if(map.snapshot.player)entries.add(2)
  return [...entries]
}
export function paintGameMap(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,draw:ReturnType<typeof textSurface>,map:GameMapPreview,
  numbers:FieldValues,colours:Readonly<Record<string,AppearanceValues>>,type:StandardTypography,
  caption:(key:string)=>CaptionLines,english:boolean,raster:(ref:ImageSelection)=>ImageBitmap,now:number,
  observe:(owner:string,ink:InkBounds,polygon?:Path2D,contains?:(x:number,y:number)=>boolean)=>void,picking:MapTilePicking){
  const v=map.view,{sx,sy}=v,targets=detail?[ctx,detail.context]:[ctx]
  const x=(value:number)=>v.x+v.width/2+(value-320)*sx,y=(value:number)=>v.y+value*sy
  const field=(owner:string,key:string)=>mapValue(owner,key,numbers[owner])
  const colour=(key:MapColour):Rgba8=>{
    const spec=mapLayout.colours[key]
    return colours[mapLayout.screen+"/"+spec.owner]?.[key]??spec.original as unknown as Rgba8
  }
  const bounds=(owner:string,left:number,top:number,width:number,height:number)=>{
    const box={left,top,right:left+width,bottom:top+height}
    if(v.clip){box.left=Math.max(v.x,box.left);box.top=Math.max(v.y,box.top);box.right=Math.min(v.x+v.width,box.right);box.bottom=Math.min(v.y+v.height,box.bottom)}
    if(box.right>box.left && box.bottom>box.top)observe(owner,box)
  }
  const rect=(owner:string,left:number,top:number,w:number,h:number,fill:string)=>{
    for(const target of targets){target.fillStyle=fill;target.fillRect(left,top,w,h)}
    bounds(owner,left,top,w,h)
  }
  const sprite=(id:number)=>id===waypointSprite?waypointImage():raster({image:("HUD/"+radarSprites[id]) as ImageId,mask:null})
  function words(owner:string,key:string,p:Point,scale:number,vertical:number,standard:boolean,center:boolean,fill:string,wrap=0){
    const style=type[owner],lines=style?.caption?.lines??caption(key)
    draw(ctx,lines,p.x,p.y,scale,style?.localColour??fill,standard?"saveRow":"row",style?.size,detail,style?.face,undefined,{
      verticalScale:vertical,shadow:standard?null:{x:2,y:2,colour:"#000000"},
      typography:{...sourcePromptLayout,align:center?TextAlign.Center:TextAlign.Left,wrapping:wrap?TextWrap.Wrap:TextWrap.NoWrap,bound:wrap,anchorX:0},
      observe:ink=>bounds(owner,ink.left,ink.top,ink.right-ink.left,ink.bottom-ink.top)})
  }
  const legend=mapOwner+"/legend",here=mapOwner+"/here",markers=mapOwner+"/markers",hair=mapOwner+"/crosshair"
  const lv=(key:string)=>field(legend,"sp.legend."+key),hv=(key:string)=>field(here,"sp.here."+key)
  bounds(mapOwner,v.x,v.y,v.width,v.height)
  for(const target of targets){
    target.save()
    if(v.clip){target.beginPath();target.rect(v.x,v.y,v.width,v.height);target.clip()}
  }
  const size=2*v.radius/3,tint=colour("sp.map.tint")
  map.tiles.forEach((tile,i)=>{
    const origin={x:v.cx-v.radius+i%3*size,y:v.cy-v.radius+Math.floor(i/3)*size}
    const style={...tile.layout,filter:tile.filter??(field(mapOwner,"sp.map.filter")?TextureFilter.Nearest:TextureFilter.Linear)}
    const image=raster(tile.image)
    const draw=(target:PaintContext)=>{
      target.save();target.globalAlpha*=tile.opacity
      drawMenuImage(target,image,origin,{width:size,height:size},{width:256,height:256},style,tint,raster)
      target.restore()
    }
    targets.forEach(draw)
    const background=style.surface?.background
    const ink=picking.measure({...tile,layout:style},v,ctx.canvas,origin,size,tint,image,background?raster(background):undefined,draw)
    if(ink.box)observe(tileOwner(tile.id),ink.box,undefined,ink.contains)
  })
  const traces=mapTraces(map),player=map.snapshot.player
  function shape(owner:string,p:Point,mode:number,size:number,colour:string){
    const r=Math.max(1,size)
    if(mode===2){rect(owner,p.x-r*sx,p.y-r*sy,2*r*sx,2*r*sy,"#000");rect(owner,p.x-(r-1)*sx,p.y-(r-1)*sy,2*(r-1)*sx,2*(r-1)*sy,colour);return}
    const sign=mode===0?-1:1
    for(const t of targets)for(const [radius,fill] of [[r,"#000"],[Math.max(0,r-1),colour]] as const){
      t.fillStyle=fill;t.beginPath();t.moveTo(p.x,p.y+sign*radius*sy)
      t.lineTo(p.x+radius*sx,p.y-sign*radius*sy);t.lineTo(p.x-radius*sx,p.y-sign*radius*sy);t.closePath();t.fill()
    }
    bounds(owner,p.x-r*sx,p.y-r*sy,2*r*sx,2*r*sy)
  }
  for(const trace of traces){
    const p=markerPoint(v,trace.world)
    if(trace.sprite>0){
      for(const target of targets)target.drawImage(sprite(trace.sprite),p.x-8*sx,p.y-8*sy,16*sx,16*sy)
      bounds(markers,p.x-8*sx,p.y-8*sy,16*sx,16*sy)
    }else{const dz=trace.z-(player?.z??trace.z);shape(markers,p,dz>2?0:dz< -4?1:2,trace.size,trace.colour)}
  }
  if(player && now%(hv("visibleMs")+hv("hiddenMs")+2)<hv("visibleMs")+1){
    const p=markerPoint(v,player),l=p.x-hv("left")*sx,t=p.y-hv("top")*sy,w=(hv("left")+hv("right"))*sx,h=(hv("top")+hv("bottom"))*sy
    const arrow=raster({image:"HUD/arrow",mask:null})
    for(const target of targets){
      target.drawImage(tintImage(arrow,[0,0,0,255]),l+hv("shadow")*sx,t+hv("shadow")*sy,w,h);target.drawImage(arrow,l,t,w,h)
    }
    bounds(here,l,t,w,h);words(here+"/label","MAP_YAH",{x:l+w,y:t},0.65,0.95,false,false,"#ff96e1",hv("textWrap"))
  }
  if(map.legend){
    const entries=legendEntries(map),split=Math.trunc((entries.length-1)/2),top=y(lv("top"))
    // PrintMap converts the panel bottom to int on each addition.
    const bottom=Math.trunc(top)+(split+3)*Math.trunc(lv("line")*sy)
    rect(legend,x(lv("left")),top,x(lv("right"))-x(lv("left")),bottom-top,colourHex(colour("sp.legend.panel")))
    words(legend+"/heading","FE_MLG",{x:x(field(legend+"/heading","sp.legend.headingX")),y:y(field(legend+"/heading","sp.legend.headingY"))},0.65,0.95,false,true,"#ff96e1")
    for(const [i,id] of entries.entries()){
      const px=Math.trunc(x(lv(i<=split?"first":"second"))),py=Math.trunc(y(lv("rowY")))+(i<=split?i:i-split-1)*Math.trunc(lv("line")*sy)
      if(id<0)shape(legend,{x:px+8*sx,y:py+8*sy},Math.floor(now/(lv("shapeMs")+1))%3,6,[...traces].reverse().find(item=>item.sprite===id)?.colour??"#000")
      else for(const target of targets)target.drawImage(sprite(id),px,py,lv("icon")*sx,lv("icon")*sx)
      const wording=radarWording(id)
      if(wording)words(legend+"/row",wording,{x:px+lv("labelX")*sx,y:py+lv("labelY")*sy},english?0.55:0.45,0.55,true,false,colourHex(colour("sp.legend.text")))
    }
  }
  const pointer=map.sample.pointer,p=pointer?{x:v.x+pointer.x*v.width,y:v.y+pointer.y*v.height}:{x:v.x+v.width/2,y:v.y+v.height/2}
  const thick=field(hair,"sp.map.crosshairHalf")*sx,ink=colourHex(colour("sp.map.crosshair"))
  rect(hair,p.x-thick,v.y,2*thick,v.height,ink);rect(hair,v.x,p.y-thick,v.width,2*thick,ink)
  for(const target of targets)target.restore()
}
