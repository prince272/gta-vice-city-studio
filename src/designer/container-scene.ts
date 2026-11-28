import type {BoxEdges,FieldValues,LayoutBox,LayoutSize,MenuHierarchy,Point} from "../core/menu-document"
import {readConstraintBox,readConstraintReference,readLayoutConstraints,readStockConstraintBasis,resolveConstraintAxis,resolveConstraintBox,
  type ConstraintLimits,type ConstraintModes,type StockConstraintUnits} from "../core/layout-constraints.ts"
import type {ContainerArrangement,ContainerBoxes,ContainerChild} from "./container-layout"

export type ArrangeChildren=(settings:ContainerArrangement,children:readonly ContainerChild[])=>ContainerBoxes
export type ConstrainedLayer={box:LayoutBox;reference:LayoutBox;authored:LayoutBox;referenceParent:LayoutSize;parent:LayoutSize;
  modes:ConstraintModes;limits?:ConstraintLimits;units?:StockConstraintUnits}
export type ResponsiveScene={root:{reference:LayoutSize;current:LayoutSize};referenceParent?:(parentId:string)=>LayoutSize|undefined;
  stockBasis?:(id:string,reference:LayoutBox)=>{box:LayoutBox;units:StockConstraintUnits}|undefined;
  limits?:(id:string)=>ConstraintLimits|undefined}
export type ArrangedScene={sizes:Map<string,LayoutSize>;origins:Map<string,Point>;bounds:Map<string,LayoutBox>;
  constrained:Map<string,ConstrainedLayer>;references:Map<string,LayoutBox>}
type Axis=keyof LayoutSize
const otherAxis=(axis:Axis):Axis=>axis==="width"?"height":"width"
const mainAxis=(flow:number):Axis|undefined=>flow===2?"width":flow===1?"height":undefined

export function axisPolicy(fields:Record<string,number>,defaults:Record<string,number>,axis:"width"|"height"){
  const field="layout."+axis+"Policy"
  return fields[field]??fields["layout.sizing"]??defaults[field]??defaults["layout.sizing"]??0
}

export function containerEdges(values:Record<string,number>,prefix:"padding"|"margin"):BoxEdges{
  return {left:values["layout."+prefix+"Left"]??0,top:values["layout."+prefix+"Top"]??0,
    right:values["layout."+prefix+"Right"]??0,bottom:values["layout."+prefix+"Bottom"]??0}
}

// Resolve allocations needed for Wrap before gathering descendant sizes.
// Keep evaluated lengths and positions outside the document and its undo history.
export function arrangeHierarchy(hierarchy:MenuHierarchy,values:FieldValues,defaults:FieldValues,
  measure:(id:string)=>LayoutBox|undefined,arrange:ArrangeChildren,order:readonly string[],responsive?:ResponsiveScene):ArrangedScene {
  const sizes=new Map<string,LayoutSize>(),origins=new Map<string,Point>(),bounds=new Map<string,LayoutBox>()
  const constrained=new Map<string,ConstrainedLayer>()
  const references=new Map<string,LayoutBox>()
  const intrinsic=new Map<string,LayoutBox|undefined>()
  const siblings=new Map<string,string[]>()
  for(const id of order){
    const parent=hierarchy.parents[id]
    if(!siblings.has(parent))siblings.set(parent,[])
    siblings.get(parent)!.push(id)
  }
  const fields=(id:string)=>({...defaults[id],...values[id]})
  function childLimits(id:string){
    const limits=responsive?.limits?.(id)
    if(!limits)return {}
    return {minWidth:limits.min.width,minHeight:limits.min.height,
      maxWidth:limits.max.width===16384?undefined:limits.max.width,
      maxHeight:limits.max.height===16384?undefined:limits.max.height}
  }
  const container=(id:string)=>Object.hasOwn(defaults[id]??{},"layout.flow")
  const policy=(id:string,axis:Axis)=>axisPolicy(values[id]??{},defaults[id]??{},axis)
  const inFlow=(id:string)=>{
    const parent=hierarchy.parents[id]
    return container(parent) && fields(parent)["layout.flow"]>0 && fields(id)["layout.absolute"]!==1
  }
  function sourceParentSize(parentId:string,current:LayoutSize,natural?:LayoutSize):LayoutSize{
    if(!responsive)return current
    if(parentId===hierarchy.parent)return responsive.root.reference
    return responsive.referenceParent?.(parentId)??{
      width:defaults[parentId]?.["layout.width"] || natural?.width || current.width,
      height:defaults[parentId]?.["layout.height"] || natural?.height || current.height,
    }
  }
  const measured=new Map<string,LayoutBox|undefined>()
  function sourceBox(id:string){
    if(!measured.has(id))measured.set(id,measure(id))
    return measured.get(id)
  }
  function candidates(id:string){
    const free=fields(id)["layout.flow"]===0
    return (siblings.get(id)??[]).filter(child=>free || fields(child)["layout.absolute"]!==1)
  }
  function solve(f:Record<string,number>,children:readonly ContainerChild[],width:number|null,height:number|null,wrap:boolean){
    return arrange({flow:f["layout.flow"],alignment:f["layout.childAlignment"],spacing:f["layout.spacing"],
      gap:f["layout.gap"],columns:f["layout.gridColumns"],track:f["layout.gridTracks"],
      rowGap:f["layout.rowGap"],columnGap:f["layout.columnGap"],padding:containerEdges(f,"padding"),
      wrap,wrapGap:f["layout.wrapGap"]??0,width,height},children)
  }

  type AxisResult={frame:LayoutBox;children:Map<string,LayoutBox>}
  type AxisNode={id:string;axis:Axis}
  const byAxis:Record<Axis,Map<string,AxisResult|undefined>>={width:new Map(),height:new Map()}
  const fixedByAxis:Record<Axis,Map<string,number>>={width:new Map(),height:new Map()}
  function fixedExtent(id:string,axis:Axis){
    const known=fixedByAxis[axis], cached=known.get(id)
    if(cached!==undefined)return cached
    const f=fields(id), width=f["layout.width"]??0, height=f["layout.height"]??0
    let extent=axis==="width"?width:height
    if(responsive && !inFlow(id)){
      const modes=readLayoutConstraints(f),mode=axis==="width"?modes.horizontal:modes.vertical
      const parentId=hierarchy.parents[id]
      if(mode!==undefined && (parentId===hierarchy.parent || container(parentId) && policy(parentId,axis)===1)){
        const available=parentId===hierarchy.parent?responsive.root.current[axis]:fixedExtent(parentId,axis)
        const reference=readConstraintReference(f,sourceParentSize(parentId,{width:available,height:available}))[axis]
        const authored=readConstraintBox(f,{x:0,y:0,width,height},modes)[axis]
        const limits=responsive.limits?.(id)
        extent=resolveConstraintAxis({start:0,extent:authored},reference,available,mode,limits && {min:limits.min[axis],max:limits.max[axis]}).extent
      }
    }
    known.set(id,extent)
    return extent
  }
  const circular=Symbol("circular layout allocation")
  function allocationParent(id:string){
    const parent=hierarchy.parents[id]
    if(container(parent) && (fields(parent)["layout.flow"]===0 || fields(id)["layout.absolute"]!==1))return parent
  }
  function axisResult(id:string,axis:Axis){
    const result=byAxis[axis].get(id)
    if(!result)throw circular
    return result
  }
  function planAxis({id,axis}:AxisNode){
    const f=fields(id), main=mainAxis(f["layout.flow"])
    const participants=candidates(id).filter(child=>container(child) || sourceBox(child))
    // A stack's main plan ignores cross extents. A wrapped stack's cross
    // allocation needs its main axis only when children could form several lines.
    const wrap=main!==undefined && f["layout.wrap"]===1 && policy(id,main)!==0 && participants.length>1
    const needed=(key:Axis)=>key===axis || wrap && main!==axis
    // A definite Free axis or single-line cross axis gives its Fill children
    // the inner extent independently of the intrinsic sizes of their peers.
    const independentFill=policy(id,axis)!==0 && (f["layout.flow"]===0 || !!main && main!==axis && !wrap)
    const parent=allocationParent(id)
    const dependencies:AxisNode[]=[]
    for(const key of ["width","height"] as const){
      if(!needed(key))continue
      if(parent && policy(id,key)===2)dependencies.push({id:parent,axis:key})
      for(const child of participants){
        if(!independentFill && container(child) && policy(child,key)===0)dependencies.push({id:child,axis:key})
      }
    }
    function evaluate():AxisResult{
      const children=participants.map(child=>{
        const base=sourceBox(child)
        const claim=(key:Axis,position:"x"|"y")=>{
          const start=base?.[position]??0
          if(!needed(key) || independentFill)return {start:0,size:0}
          if(!container(child))return {start,size:base?.[key]??0}
          const mode=policy(child,key)
          if(mode===2)return {start,size:0}
          if(mode===1)return {start,size:fixedExtent(child,key)}
          const frame=axisResult(child,key).frame
          return {start:start+frame[position],size:frame[key]}
        }
        const horizontal=claim("width","x"), vertical=claim("height","y")
        return {x:horizontal.start,y:vertical.start,width:horizontal.size,height:vertical.size,...childLimits(child),
          margin:containerEdges(fields(child),"margin"),
          fillWidth:needed("width") && policy(child,"width")===2,fillHeight:needed("height") && policy(child,"height")===2}
      })
      const dimension=(key:Axis):number|null=>{
        if(!needed(key))return 0
        const mode=policy(id,key)
        if(mode===0)return null
        if(mode===1)return fixedExtent(id,key)
        return parent?axisResult(parent,key).children.get(id)?.[key]??0:0
      }
      const result=solve(f,children,dimension("width"),dimension("height"),wrap)
      return {frame:result,children:new Map(participants.map((child,index)=>[child,result.children[index]]))}
    }
    return {dependencies,evaluate}
  }
  function solveAxis(id:string,axis:Axis){
    const known=byAxis[axis]
    if(known.has(id))return axisResult(id,axis)
    const pending:Array<AxisNode & ReturnType<typeof planAxis> & {next:number}>=[]
    function push(node:AxisNode){
      byAxis[node.axis].set(node.id,undefined)
      pending.push({...node,...planAxis(node),next:0})
    }
    push({id,axis})
    while(pending.length){
      const step=pending[pending.length-1],child=step.dependencies[step.next++]
      if(!child){
        byAxis[step.axis].set(step.id,step.evaluate())
        pending.pop()
      } else if(!byAxis[child.axis].has(child.id)){
        push(child)
      } else axisResult(child.id,child.axis)
    }
    return axisResult(id,axis)
  }
  const wrappedAllocations=new Map<string,Partial<LayoutSize>>()
  for(const id of order){
    if(!container(id))continue
    const f=fields(id), main=mainAxis(f["layout.flow"])
    if(f["layout.wrap"]!==1 || !main || policy(id,main)!==2 || policy(id,otherAxis(main))!==0)continue
    const parent=allocationParent(id)
    if(!parent)continue
    try {
      wrappedAllocations.set(id,{[main]:solveAxis(parent,main).children.get(id)?.[main]??0})
    } catch(error) {
      // Older data can contain opposing wrapped-axis requests. Keep its previous
      // deterministic two-pass presentation when no independent allocation exists.
      if(error!==circular)throw error
    }
  }
  function layout(id:string,allocation?:LayoutSize,constrainedSize?:Partial<LayoutSize>) {
    const f=fields(id)
    const participants=candidates(id).filter(child=>intrinsic.get(child))
    const children=participants.map(child=>{
      const box=intrinsic.get(child)!
      return {...box,...childLimits(child),margin:containerEdges(fields(child),"margin"),fillWidth:policy(child,"width")===2,fillHeight:policy(child,"height")===2}
    })
    const dimension=(axis:Axis)=>{
      if(constrainedSize?.[axis]!==undefined)return constrainedSize[axis]
      const mode=policy(id,axis)
      return mode===0?null:mode===2?(allocation?.[axis]??wrappedAllocations.get(id)?.[axis]??0):f["layout."+axis]??0
    }
    const result=solve(f,children,dimension("width"),dimension("height"),f["layout.wrap"]===1)
    return {result,participants}
  }
  const initial=new Map<string,ReturnType<typeof layout>>()
  for(const id of [...order].reverse()){
    if(!container(id)){
      if(container(hierarchy.parents[id]))intrinsic.set(id,sourceBox(id))
      continue
    }
    const record=layout(id)
    initial.set(id,record)
    const at=sourceBox(id)??{x:0,y:0}
    const box=record.result
    const allocation=wrappedAllocations.get(id)
    // Publish the remeasured Hug axis. The parent still owns the Fill axis and
    // must use its original intrinsic hint for line sizing and Grid tracks.
    intrinsic.set(id,{x:at.x+box.x,y:at.y+box.y,
      width:allocation?.width===undefined?box.width:0,height:allocation?.height===undefined?box.height:0})
  }
  function resolveLayer(id:string,natural?:LayoutBox):ConstrainedLayer|undefined {
    if(!responsive)return
    const parentId=hierarchy.parents[id],atRoot=parentId===hierarchy.parent
    const values=fields(id)
    const parent=atRoot?responsive.root.current:sizes.get(parentId)
    if(!parent || inFlow(id))return
    const source=sourceBox(id)
    if(!natural && !source)return
    const reference={x:(source?.x??0)+(natural?.x??0),y:(source?.y??0)+(natural?.y??0),
      width:natural?.width??source!.width,height:natural?.height??source!.height}
    references.set(id,reference)
    const modes=readLayoutConstraints(values),allocation=sizes.get(id)
    // Existing Free frames can allocate Fill. An allocated axis owns its size.
    if(allocation && policy(id,"width")===2)modes.horizontal=undefined
    if(allocation && policy(id,"height")===2)modes.vertical=undefined
    if(modes.horizontal===undefined && modes.vertical===undefined)return
    const previous=sourceParentSize(parentId,parent,initial.get(parentId)?.result)
    const limits=responsive.limits?.(id)
    const stock=atRoot?responsive.stockBasis?.(id,reference):undefined
    const basis=stock && readStockConstraintBasis(values,reference,stock.box)
    const referenceParent=basis?.referenceParent??readConstraintReference(values,previous)
    const authored=basis?.authored??readConstraintBox(values,reference,modes)
    const units=stock && basis && {x:basis.calibrated.horizontal?stock.units.x:1,width:basis.calibrated.horizontal?stock.units.width:1,
      y:basis.calibrated.vertical?stock.units.y:1,height:basis.calibrated.vertical?stock.units.height:1}
    const box=resolveConstraintBox(authored,referenceParent,parent,modes,limits)
    return {box,reference,authored,referenceParent,parent,modes,limits,units}
  }
  for(const id of order){
    const natural=initial.get(id)
    const response=resolveLayer(id,natural?.result)
    if(response)constrained.set(id,response)
    if(!natural)continue
    const allocated=sizes.get(id)
    const constrainedSize:Partial<LayoutSize>={}
    if(response && response.box.width!==natural.result.width)constrainedSize.width=response.box.width
    if(response && response.box.height!==natural.result.height)constrainedSize.height=response.box.height
    const needsLayout=constrainedSize.width!==undefined || constrainedSize.height!==undefined ||
      allocated && (allocated.width!==natural.result.width || allocated.height!==natural.result.height)
    const {result,participants}=needsLayout?layout(id,allocated,constrainedSize):natural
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
  return {sizes,origins,bounds,constrained,references}
}
