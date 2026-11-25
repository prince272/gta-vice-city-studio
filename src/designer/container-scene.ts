import type {BoxEdges,FieldValues,LayoutBox,LayoutSize,MenuHierarchy,Point} from "../core/menu-document"
import type {ContainerArrangement,ContainerBoxes,ContainerChild} from "./container-layout"

export type ArrangeChildren=(settings:ContainerArrangement,children:readonly ContainerChild[])=>ContainerBoxes
export type ArrangedScene={sizes:Map<string,LayoutSize>;origins:Map<string,Point>;bounds:Map<string,LayoutBox>}

export function axisPolicy(fields:Record<string,number>,defaults:Record<string,number>,axis:"width"|"height"){
  const field="layout."+axis+"Policy"
  return fields[field]??fields["layout.sizing"]??defaults[field]??defaults["layout.sizing"]??0
}

export function containerEdges(values:Record<string,number>,prefix:"padding"|"margin"):BoxEdges{
  return {left:values["layout."+prefix+"Left"]??0,top:values["layout."+prefix+"Top"]??0,
    right:values["layout."+prefix+"Right"]??0,bottom:values["layout."+prefix+"Bottom"]??0}
}

// Measure descendants first. After an arranged parent allocates a Fill axis,
// place that subtree once more with its definite allocation. Keep all evaluated
// lengths and positions outside the document and its undo history.
export function arrangeHierarchy(hierarchy:MenuHierarchy,values:FieldValues,defaults:FieldValues,
  measure:(id:string)=>LayoutBox|undefined,arrange:ArrangeChildren,order:readonly string[]):ArrangedScene {
  const sizes=new Map<string,LayoutSize>(),origins=new Map<string,Point>(),bounds=new Map<string,LayoutBox>()
  const intrinsic=new Map<string,LayoutBox|undefined>()
  const siblings=new Map<string,string[]>()
  for(const id of order){
    const parent=hierarchy.parents[id]
    if(!siblings.has(parent))siblings.set(parent,[])
    siblings.get(parent)!.push(id)
  }
  const fields=(id:string)=>({...defaults[id],...values[id]})
  const container=(id:string)=>Object.hasOwn(defaults[id]??{},"layout.flow")
  const policy=(id:string,axis:"width"|"height")=>axisPolicy(values[id]??{},defaults[id]??{},axis)
  function layout(id:string,allocation?:LayoutSize) {
    const f=fields(id)
    const free=f["layout.flow"]===0
    const participants=(siblings.get(id)??[]).filter(child=>(free || fields(child)["layout.absolute"]!==1) && intrinsic.get(child))
    const children=participants.map(child=>{
      const box=intrinsic.get(child)!
      return {...box,margin:containerEdges(fields(child),"margin"),fillWidth:policy(child,"width")===2,fillHeight:policy(child,"height")===2}
    })
    const dimension=(axis:"width"|"height")=>{
      const mode=policy(id,axis)
      return mode===0?null:mode===2?(allocation?.[axis]??0):f["layout."+axis]??0
    }
    const result=arrange({flow:f["layout.flow"],alignment:f["layout.childAlignment"],spacing:f["layout.spacing"],
      gap:f["layout.gap"],columns:f["layout.gridColumns"],track:f["layout.gridTracks"],
      rowGap:f["layout.rowGap"],columnGap:f["layout.columnGap"],padding:containerEdges(f,"padding"),
      width:dimension("width"),height:dimension("height")},children)
    return {result,participants}
  }
  const initial=new Map<string,ReturnType<typeof layout>>()
  for(const id of [...order].reverse()){
    if(!container(id)){
      if(container(hierarchy.parents[id]))intrinsic.set(id,measure(id))
      continue
    }
    const record=layout(id)
    initial.set(id,record)
    const at=measure(id)??{x:0,y:0}
    const box=record.result
    intrinsic.set(id,{x:at.x+box.x,y:at.y+box.y,width:box.width,height:box.height})
  }
  for(const id of order){
    const natural=initial.get(id)
    if(!natural)continue
    const allocated=sizes.get(id)
    const {result,participants}=allocated && (allocated.width!==natural.result.width || allocated.height!==natural.result.height)?
      layout(id,allocated):natural
    bounds.set(id,{x:result.x,y:result.y,width:result.width,height:result.height})
    sizes.set(id,{width:result.width,height:result.height})
    const free=fields(id)["layout.flow"]===0
    participants.forEach((child,index)=>{
      const box=result.children[index]
      if(!free)origins.set(child,{x:box.x,y:box.y})
      else if(policy(child,"width")!==2 && policy(child,"height")!==2)return
      sizes.set(child,{width:box.width,height:box.height})
    })
  }
  return {sizes,origins,bounds}
}
