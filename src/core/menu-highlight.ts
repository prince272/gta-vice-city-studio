import appearance from "../../resources/catalogue/main-menu-appearance.json"
import {frameAxes,frameCorners,frameUvAxes,type FramePoint} from "./menu-frame"

const highlight=appearance.highlight
export const mainHighlight=highlight.owner
export const mainHighlightShadow=highlight.shadowOwner
export const highlightGeometry="sp.highlight.geometry"
export const highlightPhase="sp.highlight.phase"
export const highlightFill="sp.highlight.fill"
export const highlightFade="sp.highlight.fade"
export const highlightEnabledShadow="highlight.shadow"
export const highlightShadowColour="surface.shadowColor"
export const highlightShadowOffset=["surface.shadowOffsetX","surface.shadowOffsetY"] as const
export const highlightGeometryOptions=highlight.geometry
export const highlightMotion=highlight.motionNumbers
export const highlightMotionFields=Object.entries(highlightMotion)
export const highlightColours={...highlight.colours,...highlight.shadowColours}
export const highlightInsets=["Left","Top","Right","Bottom"].map(edge=>`sp.highlight.inset${edge}`)
export const highlightCornerField=(corner:string,axis:string)=>`sp.highlight.${corner}.delta${axis}`
const delta={original:0,min:-appearance.frames.coordinateLimit,max:appearance.frames.coordinateLimit}
export const highlightNumbers={
  ...appearance.frames.numbers,
  ...highlight.numbers,
  ...highlightMotion,
  "motion.style":{original:0,min:0,max:2,integer:true},
  [highlightGeometry]:{original:0,min:0,max:1,integer:true},
  ...Object.fromEntries(highlightInsets.map(field=>[field,delta])),
  ...Object.fromEntries(frameCorners.flatMap(({id})=>frameAxes.map(axis=>[highlightCornerField(id,axis),delta]))),
  ...Object.fromEntries(frameCorners.flatMap(({id},corner)=>frameUvAxes.map((axis,index)=>[
    `uv.${id}${axis}`,
    {original:index===0?corner%2:Math.floor(corner/2),min:-appearance.frames.uvLimit,max:appearance.frames.uvLimit},
  ]))),
}
export const highlightShadowNumbers=highlight.shadowNumbers

export const highlightEntries=[
  {id:"MENUPAGE_START_MENU/entry/0",label:"Start Game"},
  {id:"MENUPAGE_START_MENU/entry/1",label:"Options"},
  {id:"MENUPAGE_START_MENU/entry/2",label:"Quit Game"},
]

export type HighlightReadout={entry:string;phase:number;bounds:readonly number[]}

export function highlightOffsets(values:Record<string,number|undefined>):FramePoint[] {
  const [left,top,right,bottom]=highlightInsets.map(field=>values[field]??0)
  const offsets:FramePoint[]=[[left,top],[-right,top],[left,-bottom],[-right,-bottom]]
  if(values[highlightGeometry]!==1) return offsets
  return frameCorners.map(({id},index)=>[
    offsets[index][0]+(values[highlightCornerField(id,"X")]??0),
    offsets[index][1]+(values[highlightCornerField(id,"Y")]??0),
  ])
}
