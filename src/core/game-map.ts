import layout from "../../resources/catalogue/game-map.json" with {type:"json"}
import type {MenuDocument,Point} from "./menu-document"

export const mapScreen=layout.screen, mapOwner=mapScreen+"/map", mapLayout=layout
type MapPart=keyof typeof layout.fields
export type MapField={ [P in MapPart]:keyof (typeof layout.fields)[P] }[MapPart]
export const mapLegendHeading=mapOwner+"/legend/heading"
export type MapHeadingField=keyof typeof layout.fields["map/legend/heading"]
export const isMapHeadingField=(field:string):field is MapHeadingField=>Object.hasOwn(layout.fields["map/legend/heading"],field)
export type MapColour=keyof typeof layout.colours
export type MapSpec={label:string;original:number;min:number;max:number;step:number;choices?:number[]}
export const mapFields:Readonly<Record<string,Record<string,MapSpec>>>=Object.fromEntries(
  Object.entries(layout.fields).map(([part,specs])=>[mapScreen+"/"+part,specs]))
export const mapPart=(path:string)=>mapScreen+"/"+path
export const tileOwner=(tile:string)=>mapOwner+"/"+tile
export const mapTiles=new Set(layout.tiles.map(tileOwner))
export const mapParts=[...layout.parts,...layout.tiles.map((tile,i)=>({
  path:"map/"+tile,parent:"map",name:["Top","Middle","Bottom"][Math.floor(i/3)]+" Tile "+(i%3+1),
  type:"Image",role:"Map tile",source:"CMenuManager::PrintMap · "+tile}))]
export const mapParents=new Map(mapParts.map(part=>[mapPart(part.path),part.parent?mapPart(part.parent):mapScreen]))
export const mapRoles=Object.fromEntries(Object.entries(layout.roles).map(([part,role])=>[mapPart(part),role]))
export const mapTextOwners=Object.keys(mapRoles).filter(id=>id.startsWith(mapOwner+"/"))
export const mapStyles=Object.fromEntries(Object.entries(layout.styles).map(([kind,part])=>[kind,{
  owner:mapPart(part),fields:[...Object.keys(mapFields[mapPart(part)]),
    ...Object.entries(layout.colours).filter(([,value])=>value.owner===part).map(([key])=>key)]
}])) as Record<keyof typeof layout.styles,{owner:string;fields:string[]}>
export const isMapMenu=(screen:MenuDocument)=>screen.id===mapScreen && screen.titleKey==="FEH_MAP" &&
  screen.entries.length===1 && screen.entries[0].action==="MENUACTION_GOBACK"
export function mapValue(owner:string,key:string,values?:Record<string,number>){return values?.[key]??mapFields[owner][key].original}
export function mapLayoutError(owner:string,values:Record<string,number>){
  const v=(key:string)=>mapValue(owner,key,values)
  if(owner===mapOwner+"/legend"){
    if(!(v("sp.legend.left")<=v("sp.legend.first") && v("sp.legend.first")<v("sp.legend.second") && v("sp.legend.second")<v("sp.legend.right")))
      return "Keep both legend columns inside the panel in reading order."
    if(v("sp.legend.top")>v("sp.legend.rowY"))return "Keep the first legend row at or below the panel top."
  }
  if(owner===mapOwner+"/here" && (v("sp.here.left")+v("sp.here.right")<=0 || v("sp.here.top")+v("sp.here.bottom")<=0))
    return "Keep a positive player marker width and height."
  return null
}

// The menu's Map renderer operates in resolved screen pixels. The sample is
// stored in units of one viewport height so it also projects at another size.
export type MapSample={pan:Point;extent:number;pointer?:Point;waypoint?:Point}
export const initialMap:MapSample={pan:{x:0,y:1},extent:162}
export type MapView={x:number;y:number;width:number;height:number;cx:number;cy:number;radius:number;sx:number;sy:number;clip:boolean}
export function mapView(width:number,height:number,fields:Record<string,number>|undefined,sample:MapSample):MapView{
  const v=(key:string)=>mapValue(mapOwner,key,fields)
  const x=v("layout.x")*width/640,y=v("layout.y")*height/448,w=v("layout.width")*width/640,h=v("layout.height")*height/448
  const sy=h/448,sx=h/480
  return {x,y,width:w,height:h,cx:x+w/2+sample.pan.x*sy,cy:y+h/2+sample.pan.y*sy,radius:sample.extent*sy,sx,sy,clip:!!v("sp.map.viewportClip")}
}
export function worldPoint(v:MapView,p:Point):Point{
  return {x:(p.x-(v.cx-v.radius))/(2*v.radius)*4000/1.112-(2000+0.185*1190),
    y:2000-0.28*1190-(p.y-(v.cy-v.radius))/(2*v.radius)*4000/1.119}
}
export function markerPoint(v:MapView,p:Point):Point{
  return {x:v.cx-v.radius+(2000+0.185*1190+p.x)*2*v.radius*1.112/4000,
    y:v.cy-v.radius+(2000-0.28*1190-p.y)*2*v.radius*1.119/4000}
}
export function acceptsMapPoint(v:MapView,p:Point){
  return !v.clip || p.x>=v.x && p.y>=v.y && p.x<v.x+v.width && p.y<v.y+v.height
}
export function moveMap(s:MapSample,v:MapView,dx:number,dy:number,extent=s.extent):MapSample{
  const dxLimit=Math.max(0,extent-162*v.sx/v.sy),dyLimit=Math.max(0,extent-162)
  return {...s,extent,pan:{x:Math.max(-dxLimit,Math.min(dxLimit,s.pan.x+dx/v.sy)),y:Math.max(-dyLimit,Math.min(dyLimit,s.pan.y+dy/v.sy))}}
}
export function zoomMap(s:MapSample,v:MapView,inward:boolean,p?:Point){
  if(inward && s.extent>=1000)return s
  const factor=inward?1.1:1/1.1
  const anchor=p && (inward || s.extent>297*v.sx/v.sy)?p:{x:v.x+v.width/2,y:v.y+v.height/2}
  const dx=(anchor.x-v.cx)*(1-factor),dy=(anchor.y-v.cy)*(1-factor)
  // The enhancement adjusts the centre before checking the lower guard.
  if(!inward && s.extent<=162)return {...s,pan:{x:s.pan.x+dx/v.sy,y:s.pan.y+dy/v.sy}}
  return moveMap(s,v,dx,dy,s.extent*factor)
}
export function toggleWaypoint(s:MapSample,v:MapView,p:Point){
  if(!acceptsMapPoint(v,p) || Math.abs(p.x-v.cx)>=v.radius || Math.abs(p.y-v.cy)>=v.radius)return s
  return {...s,waypoint:s.waypoint?undefined:worldPoint(v,p)}
}
export const stadiumPoint={x:-1302.5,y:1332.8}
