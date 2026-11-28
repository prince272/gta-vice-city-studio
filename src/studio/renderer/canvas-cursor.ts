import type {Point} from "../../core/menu-document"
import rotationArtwork from "./styles/rotation-cursor.svg?raw"

let activeCursor:{owner:HTMLElement;value:string}|undefined

// Chromium can re-hit-test under a captured pointer when the page layout changes.
// Keep the held gesture's cursor on the physical target anywhere inside Studio.
export function setActiveDesignCursor(owner:HTMLElement,value?:string){
  if(value===undefined && activeCursor?.owner!==owner)return
  if(activeCursor?.owner===owner && activeCursor.value===value)return
  const root=owner.ownerDocument.documentElement
  activeCursor=value===undefined?undefined:{owner,value}
  if(value===undefined)root.style.removeProperty("--active-design-cursor")
  else root.style.setProperty("--active-design-cursor",value)
  root.toggleAttribute("data-active-design-cursor",value!==undefined)
}

function direction({x,y}:Point){
  return (Math.round(Math.atan2(y,x)/(Math.PI/4))+8)%8
}

const resizeCursors=["ew-resize","nwse-resize","ns-resize","nesw-resize"] as const

export function resizeCursor({x,y}:Point){
  // Opposite grips share an axis. Use the same vector at rounding boundaries.
  const axis=x<0 || x===0 && y<0?{x:-x,y:-y}:{x,y}
  return resizeCursors[direction(axis)%resizeCursors.length]
}

const rotationCursors=Array.from({length:8},(_,index)=>{
  const image=rotationArtwork.replace("rotate(0 12 12)",`rotate(${index*45+90} 12 12)`)
  return `url("data:image/svg+xml,${encodeURIComponent(image)}") 12 12, default`
})

export function rotationCursor(corners:readonly Point[],index:number){
  const corner=corners[index]
  const previous=corners[(index+3)%4]
  const next=corners[(index+1)%4]
  const ax=corner.x-previous.x,ay=corner.y-previous.y
  const bx=corner.x-next.x,by=corner.y-next.y
  const a=Math.hypot(ax,ay)||1,b=Math.hypot(bx,by)||1
  // Use the exterior angle bisector so a wide or tall rectangle keeps four
  // distinct directions without changing the rotation hit region.
  return rotationCursors[direction({x:ax/a+bx/b,y:ay/a+by/b})]
}
