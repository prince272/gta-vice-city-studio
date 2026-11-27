import {normalizeAuthoredNumber} from "../core/number-format"
import type {LayoutBox,MovableElement,NumberSpec,Point} from "../core/menu-document"

export const arrangementLabels={
  left:"Align Left",center:"Align Center",right:"Align Right",
  top:"Align Top",middle:"Align Middle",bottom:"Align Bottom",
  horizontal:"Distribute Horizontally",vertical:"Distribute Vertically",
} as const
export type Arrangement=keyof typeof arrangementLabels
export const arrangementCommands=Object.keys(arrangementLabels) as Arrangement[]
export type ArrangementRestrictions=Partial<Record<Arrangement,string>>
export type ArrangementControls={run:(command:Arrangement)=>void}
export type ArrangementPlan={reason:string;moves?:never;changed?:never}|{reason?:never;moves:Record<string,{position:Point}>;changed:boolean}
export interface ArrangementMember {
  id:MovableElement
  order:number
  bounds:LayoutBox
  position:Point
  toLocal:{a:number;b:number;c:number;d:number}
  limits:{x:NumberSpec;y:NumberSpec}
  positionDependentWrap:boolean
}

export function arrangeSelection(command:Arrangement,members:ArrangementMember[]):ArrangementPlan{
  const distribute=command==="horizontal" || command==="vertical"
  if(members.length<(distribute?3:2))return {reason:distribute?"Select at least three movable elements.":"Select at least two movable elements."}
  const axis=command==="left" || command==="center" || command==="right" || command==="horizontal"?"x":"y"
  const size=axis==="x"?"width":"height"
  const sorted=[...members].sort((a,b)=>a.bounds[axis]-b.bounds[axis] || a.order-b.order || a.id.localeCompare(b.id,"en"))
  const first=sorted[0].bounds[axis],last=sorted.at(-1)!.bounds[axis]
  const far=Math.max(...sorted.map(member=>member.bounds[axis]+member.bounds[size]))
  const gap=(last-first-sorted.slice(0,-1).reduce((sum,member)=>sum+member.bounds[size],0))/(sorted.length-1)
  const moves:Record<string,{position:Point}>={}
  let next=first,changed=false
  for(const [index,member] of sorted.entries()){
    const extent=member.bounds[size]
    let target=first
    if(distribute)target=index===sorted.length-1?last:next
    else if(command==="center" || command==="middle")target=(first+far-extent)/2
    else if(command==="right" || command==="bottom")target=far-extent
    const delta=target-member.bounds[axis]
    const {a,b,c,d}=member.toLocal
    const dx=(axis==="x"?a:c)*delta,dy=(axis==="x"?b:d)*delta
    const authored=(at:number,shift:number)=>Math.abs(shift)<1e-8?at:normalizeAuthoredNumber(at+shift)
    const position={x:authored(member.position.x,dx),y:authored(member.position.y,dy)}
    for(const coord of ["x","y"] as const){
      const value=position[coord],spec=member.limits[coord]
      if(!Number.isFinite(value) || value<(spec.min??-Infinity) || value>(spec.max??Infinity))
        return {reason:"The arrangement would exceed an element’s position limits."}
    }
    if(member.positionDependentWrap && position.x!==member.position.x)
      return {reason:"Use a fixed text box or remove position-dependent wrapping before moving this caption horizontally."}
    changed ||= position.x!==member.position.x || position.y!==member.position.y
    moves[member.id]={position}
    next=target+extent+gap
  }
  return {moves,changed}
}
