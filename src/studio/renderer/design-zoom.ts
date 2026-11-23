import type {PaintContext} from "../../designer/menu-image"
import type {TextDetail} from "../../designer/menu-text"

export function prepareDesignDetail(source:HTMLCanvasElement, detail:HTMLCanvasElement, zoom:number):TextDetail|undefined {
  const parent=source.offsetParent
  const deviceDensity=window.devicePixelRatio
  if(!parent || zoom*deviceDensity<=1){
    detail.hidden=true
    delete source.dataset.detail
    return
  }
  const scene=source.getBoundingClientRect(), viewport=parent.getBoundingClientRect()
  const left=Math.max(scene.left,viewport.left), top=Math.max(scene.top,viewport.top)
  const right=Math.min(scene.right,viewport.right), bottom=Math.min(scene.bottom,viewport.bottom)
  if(left>=right || top>=bottom){
    detail.hidden=true
    delete source.dataset.detail
    return
  }
  // Allocate for the visible viewport, including on large high-DPI displays.
  const density=Math.min(deviceDensity,Math.sqrt(8_000_000/((right-left)*(bottom-top))))
  const x=Math.floor((left-viewport.left)*density), y=Math.floor((top-viewport.top)*density)
  const width=Math.ceil((right-viewport.left)*density)-x, height=Math.ceil((bottom-viewport.top)*density)-y
  if(detail.width!==width) detail.width=width
  if(detail.height!==height) detail.height=height
  detail.style.left=`${x/density}px`
  detail.style.top=`${y/density}px`
  detail.style.width=`${width/density}px`
  detail.style.height=`${height/density}px`
  const context=detail.getContext("2d")!
  context.resetTransform()
  context.clearRect(0,0,width,height)
  context.setTransform(zoom*density,0,0,zoom*density,(scene.left-viewport.left)*density-x,(scene.top-viewport.top)*density-y)
  detail.dataset.density=String(zoom*density)
  detail.hidden=false
  source.dataset.detail="true"
  return {context,density:zoom*density}
}

const assetLayers=new WeakMap<HTMLCanvasElement,OffscreenCanvas>()
export function paintDesignForeground(base:CanvasRenderingContext2D, detail:TextDetail|undefined, paint:(ctx:PaintContext)=>void) {
  paint(base)
  if(!detail)return
  const {width,height}=base.canvas
  const target=detail.context.canvas
  let layer=assetLayers.get(target)
  if(!layer || layer.width!==width || layer.height!==height){
    layer=new OffscreenCanvas(width,height)
    assetLayers.set(target,layer)
  }
  const ctx=layer.getContext("2d")!
  ctx.clearRect(0,0,width,height)
  paint(ctx)
  detail.context.drawImage(layer,0,0)
}

export function observeDesignViewport(source:HTMLCanvasElement, paint:()=>void) {
  const viewport=source.offsetParent
  if(!viewport)return
  const observer=new ResizeObserver(paint)
  observer.observe(viewport)
  window.addEventListener("resize",paint)
  return ()=>{
    observer.disconnect()
    window.removeEventListener("resize",paint)
  }
}
