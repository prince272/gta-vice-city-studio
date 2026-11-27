import type {TextDetail} from "./menu-text"

export type ContainerBuffer={base:HTMLCanvasElement;detail?:HTMLCanvasElement}
type DrawOwner=(id:string,base:CanvasRenderingContext2D,detail?:TextDetail)=>void

export function beginOpacityLayer(buffer:HTMLCanvasElement,destination:CanvasRenderingContext2D){
  const {width,height}=destination.canvas
  if(buffer.width!==width)buffer.width=width
  if(buffer.height!==height)buffer.height=height
  const context=buffer.getContext("2d")!
  context.resetTransform()
  context.clearRect(0,0,width,height)
  context.setTransform(destination.getTransform())
  return context
}

export function compositeOpacityLayer(destination:CanvasRenderingContext2D,buffer:HTMLCanvasElement,opacity:number){
  destination.save()
  destination.resetTransform()
  destination.globalAlpha=opacity
  destination.drawImage(buffer,0,0)
  destination.restore()
}

// Preorder keeps each Container's surface and descendants together, including
// temporarily reordered siblings. A buffer pair serves one active nesting depth.
export function paintContainerLayers(order:readonly string[],parents:Record<string,string>,opacities:Map<string,number>,
  buffers:ContainerBuffer[],base:CanvasRenderingContext2D,detail:TextDetail|undefined,drawOwner:DrawOwner){
  if(!opacities.size){
    buffers.length=0
    for(const id of order)drawOwner(id,base,detail)
    return
  }
  const subtreeEnd=new Map<string,number>()
  for(let i=order.length-1;i>=0;i--){
    const id=order[i],parent=parents[id]
    if(!subtreeEnd.has(parent))subtreeEnd.set(parent,subtreeEnd.get(id)??i)
  }
  const groups:{base:CanvasRenderingContext2D;detail?:TextDetail;end:number;opacity:number}[]=[]
  let usedBuffers=0
  for(const [index,id] of order.entries()){
    const opacity=opacities.get(id)
    if(opacity!==undefined){
      const buffer=buffers[groups.length]??={base:document.createElement("canvas")}
      groups.push({base,detail,end:subtreeEnd.get(id)??index,opacity})
      usedBuffers=Math.max(usedBuffers,groups.length)
      base=beginOpacityLayer(buffer.base,base)
      if(detail){
        buffer.detail??=document.createElement("canvas")
        detail={context:beginOpacityLayer(buffer.detail,detail.context),density:detail.density}
      }else{delete buffer.detail}
    }
    drawOwner(id,base,detail)
    while(groups.length && groups[groups.length-1].end===index){
      const parent=groups.pop()!
      compositeOpacityLayer(parent.base,base.canvas,parent.opacity)
      if(parent.detail && detail)compositeOpacityLayer(parent.detail.context,detail.context.canvas,parent.opacity)
      base=parent.base
      detail=parent.detail
    }
  }
  buffers.length=usedBuffers
}
