import {useEffect,useMemo,useRef,useState,type RefObject} from "react"
import {AppWindow,RotateCw} from "lucide-react"
import {BaseEdge,EdgeLabelRenderer,Handle,MarkerType,Position,ReactFlow,type Edge,type EdgeProps,type Node,type NodeProps,type ReactFlowInstance,type Viewport} from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import {Button} from "@/components/ui/button"
import {ContextMenu,ContextMenuContent,ContextMenuItem,ContextMenuTrigger} from "@/components/ui/context-menu"
import {layoutNavigation} from "./navigation-layout"
import type {NavigationEdge,NavigationGraph,ScreenNode} from "../../core/navigation-graph"

type Screen=Node<{screen:ScreenNode;description:string},"screen">
type Route=Edge<{route:NavigationEdge;path:string;description:string},"route">
type Inspected={kind:"screen"|"route";id:string}
export type GraphView={viewport?:Viewport;selection?:Inspected}
export type MapCommands={fit:()=>void;zoomTo:(level:number)=>void}
type Geometry=Awaited<ReturnType<typeof layoutNavigation>>

function ScreenView({data}:NodeProps<Screen>){
  return <div className="flex h-full items-center gap-2 px-3" title={data.screen.label+" · "+data.description}>
    <Handle type="target" position={Position.Left} id="in" isConnectable={false}/>
    <AppWindow className="size-4 shrink-0" aria-hidden="true"/>
    <span className="truncate">{data.screen.label}</span>
    <Handle type="source" position={Position.Right} id="out" isConnectable={false}/>
  </div>
}
function RouteView({id,data,markerEnd,style,selected,sourceX,sourceY}:EdgeProps<Route>){
  if(!data)return null
  return <><g><title>{data.description}</title><BaseEdge id={id} path={data.path} markerEnd={markerEnd} style={style} interactionWidth={14}/></g>
    {selected && <EdgeLabelRenderer><span aria-hidden="true" className="navigation-edge-label"
      style={{transform:`translate(${sourceX+8}px,${sourceY-22}px)`}}>{data.route.label}</span></EdgeLabelRenderer>}
  </>
}
const nodeTypes={screen:ScreenView},edgeTypes={route:RouteView}

export function NavigationMap({graph,view,commands,onZoom,open,close}:{
  graph:NavigationGraph;view:GraphView;commands:RefObject<MapCommands|null>;onZoom:(zoom:number)=>void
  open:(id:string)=>void;close:()=>void
}){
  const [selection,setSelection]=useState(view.selection)
  const [geometry,setGeometry]=useState<Geometry>()
  const [error,setError]=useState(""),[attempt,retry]=useState(0)
  const [flow,setFlow]=useState<ReactFlowInstance<Screen,Route>>()
  const region=useRef<HTMLDivElement>(null),firstFocus=useRef(true)
  const topology=JSON.stringify([graph.nodes.map(n=>[n.id,n.label,n.rootDistance]),graph.edges.map(e=>[e.id,e.source,e.target])])
  const latest=useRef(graph);latest.current=graph
  useEffect(()=>{
    const controller=new AbortController()
    setGeometry(undefined);setError("")
    if(latest.current.nodes.length)layoutNavigation(latest.current,controller.signal).then(result=>{
      if(!controller.signal.aborted)setGeometry(result)
    }).catch(reason=>{if(!controller.signal.aborted)setError(String(reason))})
    return ()=>controller.abort()
  },[topology,attempt])
  useEffect(()=>{
    if(!flow || !geometry)return
    commands.current={fit:()=>void flow.fitView({padding:.12}),zoomTo:level=>void flow.zoomTo(level)}
    const frame=requestAnimationFrame(()=>{
      if(firstFocus.current){
        firstFocus.current=false
        if(view.viewport)void flow.setViewport(view.viewport);else void flow.fitView({padding:.12})
        region.current?.focus({preventScroll:true})
      }
    })
    return ()=>{cancelAnimationFrame(frame);commands.current=null}
  },[flow,commands,geometry,view])
  const screenNames=useMemo(()=>new Map(graph.nodes.map(screen=>[screen.id,screen.label])),[graph.nodes])
  const descriptions=useMemo(()=>{
    const adjacent=new Map(graph.nodes.map(n=>[n.id,{incoming:new Set<string>(),outgoing:new Set<string>()}]))
    for(const route of graph.edges){
      adjacent.get(route.source)?.outgoing.add(route.target)
      adjacent.get(route.target)?.incoming.add(route.source)
    }
    const names=(ids:Set<string>)=>Array.from(ids,id=>screenNames.get(id)??id).join(", ")
    return new Map(graph.nodes.map(n=>{
      const {incoming:from,outgoing:to}=adjacent.get(n.id)!
      const incoming=names(from),outgoing=names(to)
      return [n.id,[n.id,incoming && "Incoming from "+incoming,outgoing && "Outgoing to "+outgoing].filter(Boolean).join(". ")]
    }))
  },[graph.nodes,graph.edges,screenNames])
  const selectedScreen=selection?.kind==="screen"?graph.nodes.find(n=>n.id===selection.id):undefined
  const selectedRoute=selection?.kind==="route"?graph.edges.find(e=>e.id===selection.id):undefined
  const nodes=useMemo(():Screen[]=>geometry?graph.nodes.flatMap(screen=>{
    const box=geometry.boxes.get(screen.id)
    if(!box)return []
    const selected=selection?.kind==="screen" && selection.id===screen.id
    const description=descriptions.get(screen.id)??screen.id
    return [{id:screen.id,type:"screen",data:{screen,description},position:{x:box.x,y:box.y},width:box.width,height:box.height,
      // The fixed ELK dimensions preserve measured handle bounds when inspection changes.
      measured:{width:box.width,height:box.height},
      className:"navigation-screen",ariaRole:"button",ariaLabel:screen.label,selected,
      domAttributes:{"aria-pressed":selected,"aria-description":description}}]
  }):[],[graph.nodes,geometry,selection,descriptions])
  const edges=useMemo(():Route[]=>geometry?graph.edges.flatMap(route=>{
    const path=geometry.paths.get(route.id)
    if(!path)return []
    const selected=selection?.kind==="route" && selection.id===route.id
    const incident=selection?.kind==="screen" && (route.source===selection.id || route.target===selection.id)
    const emphasis=selected || incident
    const stroke=emphasis?"var(--primary)":"var(--muted-foreground)"
    const description=[route.kind,route.condition,route.unavailable,route.caption!==route.label && route.caption].filter(Boolean).join(" · ")
    const accessibleName=route.label+" · "+route.source+" to "+route.target+" · "+description
    return [{id:route.id,type:"route",source:route.source,target:route.target,sourceHandle:"out",targetHandle:"in",
      data:{route,path,description:accessibleName},ariaRole:"button",domAttributes:{"aria-pressed":selected},ariaLabel:accessibleName,
      markerEnd:{type:MarkerType.ArrowClosed,color:stroke,width:12,height:12},selected,
      style:{stroke,opacity:route.unavailable ? 0.6 : 1,strokeWidth:emphasis?2.4:1.4,strokeDasharray:route.kind==="back"?"6 4":route.kind==="lifecycle"?"7 3 2 3":route.condition?"2 3":undefined}}]
  }):[],[graph.edges,geometry,selection])
  function inspect(next?:Inspected){view.selection=next;setSelection(next)}
  function key(event:React.KeyboardEvent<HTMLDivElement>){
    if(event.defaultPrevented || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey)return
    const target=event.target as HTMLElement
    if(target.closest('[role="menu"],button,input'))return
    const node=target.closest<HTMLElement>(".react-flow__node[data-id]"),edge=target.closest<HTMLElement>(".react-flow__edge[data-id]")
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close();return}
    if(node && event.key==="Enter"){event.preventDefault();event.stopPropagation();open(node.dataset.id!);return}
    if((node || edge) && (event.key===" " || edge && event.key==="Enter")){event.preventDefault();event.stopPropagation()
      inspect({kind:node?"screen":"route",id:(node??edge)!.dataset.id!});return}
    const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
    const direction=directions[event.key]
    if(!direction || !geometry || !flow)return
    event.preventDefault();event.stopPropagation()
    if(!node){const v=flow.getViewport();void flow.setViewport({...v,x:v.x-48*direction[0],y:v.y-48*direction[1]});return}
    const currentId=node.dataset.id!
    const current=geometry.boxes.get(currentId)
    if(!current)return
    const connected=new Set<string>()
    for(const route of graph.edges){
      if(route.source===currentId)connected.add(route.target)
      if(route.target===currentId)connected.add(route.source)
    }
    const neighbors=[...connected].flatMap(id=>{
      const b=geometry.boxes.get(id)
      if(!b)return []
      const x=b.x+b.width/2-current.x-current.width/2,y=b.y+b.height/2-current.y-current.height/2
      const along=x*direction[0]+y*direction[1]
      return along>0?[{id,distance:along+2*Math.abs(x*direction[1]-y*direction[0])}]:[]
    }).sort((a,b)=>a.distance-b.distance)
    if(neighbors.length)region.current?.querySelector<HTMLElement>('.react-flow__node[data-id="'+CSS.escape(neighbors[0].id)+'"]')?.focus()
  }
  return <ContextMenu><ContextMenuTrigger render={<div role="region" aria-label="Navigation Map" tabIndex={-1}
    ref={region} onKeyDownCapture={key} onContextMenuCapture={event=>{
      const node=(event.target as Element).closest<HTMLElement>(".react-flow__node[data-id]")
      if(node)inspect({kind:"screen",id:node.dataset.id!})
      else{event.preventDefault();event.stopPropagation()}
    }} className="navigation-map relative h-full min-h-48 min-w-0 bg-background text-foreground"/>}>
    {error?<div role="alert" className="grid gap-2 p-3">The menu routes could not be laid out. {error}
      <Button size="sm" variant="outline" onClick={()=>retry(n=>n+1)}><RotateCw data-icon="inline-start" aria-hidden/>Retry</Button></div>:
      !graph.nodes.length?<p role="status" className="p-3">No registered menu screens.</p>:
      !geometry?<p role="status" className="p-3">Laying out menu routes…</p>:
      <ReactFlow<Screen,Route> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} onInit={setFlow}
        nodesDraggable={false} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null}
        nodesFocusable edgesFocusable multiSelectionKeyCode={null} selectionKeyCode={null} selectionOnDrag={false}
        panOnDrag={[0,1]} panActivationKeyCode="Space" panOnScroll zoomOnScroll={false} zoomActivationKeyCode="Control"
        zoomOnDoubleClick={false} minZoom={.08} maxZoom={3} defaultViewport={view.viewport}
        onNodeClick={(_,n)=>inspect({kind:"screen",id:n.id})} onNodeDoubleClick={(_,n)=>open(n.id)}
        onNodeContextMenu={(_,n)=>inspect({kind:"screen",id:n.id})}
        onEdgeClick={(_,e)=>inspect({kind:"route",id:e.id})} onPaneClick={()=>inspect()}
        onMoveEnd={(_,v)=>{view.viewport=v;onZoom(v.zoom)}}/>}
    {geometry && <details className="absolute right-3 bottom-3 rounded border bg-popover px-2 py-1 text-xs text-popover-foreground">
      <summary>Legend</summary>
      <ul className="mt-1 space-y-1">{[["Forward",""],["Back","6 4"],["Conditional","2 3"],["Lifecycle","7 3 2 3"]].map(([name,dashes])=>
        <li className="flex items-center gap-2" key={name}><svg aria-hidden="true" width="22" height="8"><path d="M0,4 L21,4" fill="none" stroke="currentColor" strokeDasharray={dashes}/></svg>{name}</li>)}</ul>
    </details>}
    {(selectedScreen || selectedRoute) && <section aria-label="Navigation details" className="absolute bottom-3 left-3 max-w-[80%] rounded border bg-popover p-2 text-xs text-popover-foreground">
      {selectedScreen?<><strong>{selectedScreen.label}</strong>
        {selectedScreen.workflow && <div>{selectedScreen.workflow}</div>}
        <div>{selectedScreen.roots.length?"Routes from "+selectedScreen.roots.map(id=>screenNames.get(id)).join(", "):"No route from the registered menu roots"}</div>
        {selectedScreen.sourceLine && <div>MenuScreensCustom.cpp · line {selectedScreen.sourceLine}</div>}<div>{graph.edges.filter(e=>e.target===selectedScreen.id).length} incoming · {graph.edges.filter(e=>e.source===selectedScreen.id).length} outgoing</div>
        {graph.notices.filter(n=>n.screen===selectedScreen.id).map(n=><div key={[n.owner,n.action,n.dispatchLine].join("|")}>
          <p>{n.message}</p>{n.dispatchLine && <div>Frontend.cpp · line {n.dispatchLine}</div>}</div>)}</>:
        selectedRoute && <><strong>{selectedRoute.label}</strong><div>{screenNames.get(selectedRoute.source)} → {screenNames.get(selectedRoute.target)}</div>
          {selectedRoute.caption!==undefined && selectedRoute.caption!==selectedRoute.label && <div>Caption · {selectedRoute.caption||"Empty"}</div>}
          {selectedRoute.sourceCaption && selectedRoute.sourceCaption!==selectedRoute.caption && <div>Source Caption · {selectedRoute.sourceCaption}</div>}
          <div>{selectedRoute.action}{selectedRoute.condition?" · "+selectedRoute.condition:""}</div>
          {selectedRoute.conditionLine && <div>Condition · Frontend.cpp · line {selectedRoute.conditionLine}</div>}
          {selectedRoute.unavailable && <div>{selectedRoute.unavailable}</div>}
          <div>{selectedRoute.dispatchLine?"Frontend.cpp · line "+selectedRoute.dispatchLine:"Authored binding"}</div></>}
    </section>}
  </ContextMenuTrigger>{selectedScreen && <ContextMenuContent>
    <ContextMenuItem onClick={()=>open(selectedScreen.id)}><AppWindow aria-hidden/>Open Screen</ContextMenuItem>
  </ContextMenuContent>}</ContextMenu>
}

