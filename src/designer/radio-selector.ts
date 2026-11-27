import {radioField,radioLayout,radioMotion,radioOwner,radioPolygonPoints,selectedStationArt,stationTints,type AudioSample,type RadioField,type RadioColour,type RadioPolygon} from "../core/audio-settings"
import {resolveImage,type ImageId,type ImageResourceValues,type ImageSelection} from "../core/image-resources"
import type {AppearanceValues,Rgba8} from "../core/menu-appearance"
import {imageTransformFor,type FieldValues,type Point} from "../core/menu-document"
import type {InkBounds} from "./ink-bounds"
import {imageTransformMatrix,tintImage} from "./menu-image"

export interface RadioPresenter {
  HEAPF32:Float32Array
  _studioRadioGeometry:(width:number,height:number,anchor:number,iconY:number,panelY:number,panelHeight:number,
    extent:number,gap:number,enlarge:number,offset:number,moving:number)=>number
}
export type RadioArrows={previous:InkBounds;next:InkBounds}
export function radioArrowAt(arrows:RadioArrows|undefined,x:number,y:number){
  if(!arrows)return
  for(const [box,direction] of [[arrows.previous,-1],[arrows.next,1]] as const)
    if(x>box.left && x<box.right && y>box.top && y<box.bottom)return direction
}

export function paintRadioSelector(presenter:RadioPresenter,view:{width:number;height:number},sample:AudioSample,now:number,
  fields:FieldValues,colours:Readonly<Record<string,AppearanceValues>>,images:Readonly<Record<string,ImageResourceValues>>,
  raster:(selection:ImageSelection)=>ImageBitmap,panel:(owner:string,points:Point[],colour:Rgba8)=>void,
  sprite:(source:ReturnType<typeof tintImage>,bounds:InkBounds,alpha:number,matrix?:DOMMatrix)=>void,
  observe:(owner:string,box:InkBounds,path?:Path2D)=>void):RadioArrows{
  const field=(key:RadioField)=>radioField(fields[radioOwner],key)
  const size=field("sp.radio.size"),gap=field("sp.radio.gap"),offset=radioMotion(sample,now,size+gap)
  const moving=sample.radioStarted!==undefined
  const address=presenter._studioRadioGeometry(view.width,view.height,field("sp.radio.startX"),field("sp.radio.iconY"),
    field("sp.radio.panelY"),field("sp.radio.height"),size,gap,field("sp.radio.enlarge"),offset,Number(moving))/4
  const frame=presenter.HEAPF32.slice(address,address+34)
  const [anchor,top,panelScaleX,panelScaleY,sx,sy]=frame
  function rect(index:number):InkBounds{
    const [left,top,right,bottom]=frame.subarray(index,index+4)
    return {left,top,right,bottom}
  }
  const colour=(key:RadioColour)=>colours[radioOwner]?.[key]??radioLayout.colours[key].original as unknown as Rgba8
  function polygon(part:RadioPolygon,fill:Rgba8){
    if(fields[radioOwner+"/"+part]?.["editor.visible"]===0)return
    const points=radioPolygonPoints(part,fields[radioOwner+"/"+part])
    const order=points.length===3?[0,1,2]:[0,1,3,2]
    panel(radioOwner+"/"+part,order.map(i=>({x:anchor+(points[i].x-238)*panelScaleX,y:top+(points[i].y-285)*panelScaleY})),fill)
  }
  polygon("icon-panel",colour("sp.radio.centerFill"))
  const slots=[...(sample.direction===1?[0]:[]),1,3,...(sample.direction===-1?[4]:[]),2]
  const count=sample.mp3?10:9
  for(const slot of slots){
    const station=(sample.values["setting.radioStation"]+slot-2+count)%count
    const owner=radioOwner+"/"+radioLayout.textures[station]
    if(fields[owner]?.["editor.visible"]===0)continue
    const selected=slot===2 && !moving
    const replacement=selected?images[owner]?.[selectedStationArt] as ImageId|null|undefined:undefined
    const selection=replacement?{image:replacement,mask:null}:resolveImage(owner,images[owner])
    if(!selection)continue
    const local=fields[owner]??{},slotBox=rect(14+slot*4)
    const center={x:(slotBox.left+slotBox.right)/2+(local["layout.x"]??0)*sx,
      y:(slotBox.top+slotBox.bottom)/2+(local["layout.y"]??0)*sy}
    const halfWidth=(slotBox.right-slotBox.left)*(local["layout.width"]??60)/120
    const halfHeight=(slotBox.bottom-slotBox.top)*(local["layout.height"]??60)/120
    const box={left:center.x-halfWidth,right:center.x+halfWidth,top:center.y-halfHeight,bottom:center.y+halfHeight}
    const matrix=imageTransformMatrix(center,{width:sx,height:sy},imageTransformFor(local))
    const tint=colour(selected?"sp.radio.selected":"sp.radio.inactive")
    const artTint=colours[owner]?.[stationTints[selected?1:0]]??[255,255,255,255] as Rgba8
    sprite(tintImage(raster(selection),tint,artTint),box,tint[3]*artTint[3]/65025,matrix)
    if(matrix){
      const path=new Path2D(),corners=[[box.left,box.top],[box.right,box.top],[box.right,box.bottom],[box.left,box.bottom]]
        .map(([x,y])=>matrix.transformPoint({x,y}))
      corners.forEach(({x,y},i)=>i?path.lineTo(x,y):path.moveTo(x,y))
      path.closePath()
      observe(owner,{left:Math.min(...corners.map(p=>p.x)),right:Math.max(...corners.map(p=>p.x)),
        top:Math.min(...corners.map(p=>p.y)),bottom:Math.max(...corners.map(p=>p.y))},path)
    }else observe(owner,box)
  }
  polygon("previous-panel",colour("sp.radio.sideFill"))
  polygon("next-panel",colour("sp.radio.sideFill"))
  polygon("previous-shadow",[0,0,0,255]);polygon("previous-arrow",colour("sp.radio.arrowFill"))
  polygon("next-shadow",[0,0,0,255]);polygon("next-arrow",colour("sp.radio.arrowFill"))
  return {previous:rect(6),next:rect(10)}
}
