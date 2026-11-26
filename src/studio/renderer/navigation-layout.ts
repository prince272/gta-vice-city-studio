import ELK, {type ElkNode, type ElkExtendedEdge} from "elkjs/lib/elk-api"
import workerUrl from "elkjs/lib/elk-worker.min.js?url"
import type {NavigationGraph} from "../../core/navigation-graph"

const height=44
export async function layoutNavigation(graph:NavigationGraph,signal:AbortSignal){
  const text=document.createElement("canvas").getContext("2d")
  if(!text)throw Error("Screen names could not be measured.")
  text.font="500 13px "+getComputedStyle(document.body).fontFamily
  // Order the layered layout from real game entry points. ELK can route
  // returns around their destinations while keeping the original edge direction.
  const afterReachable=graph.nodes.length
  const ordered=[...graph.nodes].sort((a,b)=>(a.rootDistance??afterReachable)-(b.rootDistance??afterReachable))
  const children=ordered.map(node=>({
    id:node.id,width:Math.min(270,Math.max(144,Math.ceil(text.measureText(node.label).width+52))),height,
    layoutOptions:{"elk.portConstraints":"FIXED_SIDE"},
    ports:[{id:node.id+"/in",width:0,height:0,layoutOptions:{"elk.port.side":"WEST"}},
      {id:node.id+"/out",width:0,height:0,layoutOptions:{"elk.port.side":"EAST"}}],
  }))
  const input:ElkNode={id:"menu-navigation",children,
    layoutOptions:{"elk.algorithm":"layered","elk.direction":"RIGHT","elk.edgeRouting":"ORTHOGONAL",
      "elk.layered.spacing.nodeNodeBetweenLayers":"78","elk.spacing.nodeNode":"30",
      "elk.layered.considerModelOrder.strategy":"NODES_AND_EDGES","elk.layered.cycleBreaking.strategy":"MODEL_ORDER","elk.randomSeed":"1"},
    edges:graph.edges.map(edge=>({id:edge.id,sources:[edge.source+"/out"],targets:[edge.target+"/in"]}))}
  const engine=new ELK({workerFactory:()=>new Worker(workerUrl)})
  const stop=()=>engine.terminateWorker()
  signal.addEventListener("abort",stop,{once:true})
  try{
    const result=await engine.layout(input)
    const boxes=new Map((result.children??[]).map(node=>[node.id,{x:node.x??0,y:node.y??0,width:node.width??144,height}]))
    const paths=new Map<string,string>()
    for(const edge of (result.edges??[]) as ElkExtendedEdge[]){
      const sections=edge.sections??[]
      if(!sections.length)throw Error("Missing connector geometry for "+edge.id)
      paths.set(edge.id,sections.map(section=>[section.startPoint,...(section.bendPoints??[]),section.endPoint]
        .map(({x,y},index)=>(index===0?"M":"L")+x+","+y).join(" ")).join(" "))
    }
    return {boxes,paths}
  }finally{
    signal.removeEventListener("abort",stop)
    if(!signal.aborted)stop()
  }
}

