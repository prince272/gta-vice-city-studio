import {useCallback,useLayoutEffect,useRef,useState} from "react"
import {Crosshair,Eye,Grid2X2,LockKeyhole,LockKeyholeOpen,Magnet,Ruler as RulerIcon,SeparatorHorizontal,SeparatorVertical,Trash2} from "lucide-react"
import {ContextMenu,ContextMenuContent,ContextMenuGroup,ContextMenuItem,ContextMenuTrigger} from "@/components/ui/context-menu"
import {DropdownMenuCheckboxItem,DropdownMenuGroup,DropdownMenuItem,DropdownMenuSeparator,
  DropdownMenuSub,DropdownMenuSubContent,DropdownMenuSubTrigger} from "@/components/ui/dropdown-menu"
import {gridSpacing,maxDrawingGuides,type DrawingGuide} from "../../core/drawing-guides"
import type {CanvasView} from "../../core/menu-document"
import {formatStudioNumber,normalizeAuthoredNumber} from "../../core/number-format"

type Extent={width:number;height:number}
type GuideView={view:CanvasView;changeView:(view:CanvasView)=>void;preview:Extent;zoom:number}
const guideOptions=[
  ["rulers","Rulers",RulerIcon],["gridlines","Gridlines",Grid2X2],["guidesVisible","Show Drawing Guides",Eye],
  ["snapGrid","Snap to Grid",Magnet],["snapObjects","Snap to Objects",Magnet],["snapGuides","Snap to Guides",Magnet],
] as const

function GuideLockLabel({locked}:{locked:boolean}){
  return locked?<><LockKeyholeOpen aria-hidden/>Unlock Guide</>:<><LockKeyhole aria-hidden/>Lock Guide</>
}

function range(axis:DrawingGuide["axis"],{width,height}:Extent){
  const half=width*240/height
  return axis==="x"?{min:320-half,max:320+half}:{min:0,max:448}
}

function guidePosition(value:number,bounds:{min:number;max:number}){
  return Math.max(Math.ceil(bounds.min*100)/100,Math.min(Math.floor(bounds.max*100)/100,normalizeAuthoredNumber(value)))
}

export function DrawingGuideOptions({view,changeView,preview,zoom,editing}:GuideView & {editing:boolean}){
  const guides=view.drawingGuides??[]
  function centerOfView(axis:DrawingGuide["axis"]){
    const bounds=range(axis,preview)
    const center=axis==="x"?320-view.panX/(zoom*preview.height/480):224-view.panY/(zoom*preview.height/448)
    return guidePosition(center,bounds)
  }
  function add(axis:DrawingGuide["axis"]){
    if(!editing || guides.length>=maxDrawingGuides)return
    const bounds=range(axis,preview),visibleCenter=centerOfView(axis)
    const occupied=new Set(guides.filter(g=>g.axis===axis).map(g=>g.position))
    let position=visibleCenter
    for(let offset=1;occupied.has(position) && offset<=guides.length+1;offset++){
      const after=guidePosition(visibleCenter+offset*gridSpacing,bounds),before=guidePosition(visibleCenter-offset*gridSpacing,bounds)
      position=occupied.has(after)?before:after
    }
    const guide:DrawingGuide={id:crypto.randomUUID(),axis,position,locked:false}
    changeView({...view,guidesVisible:true,drawingGuides:[...guides,guide]})
    requestAnimationFrame(()=>document.getElementById("drawing-guide-"+guide.id)?.focus({preventScroll:true}))
  }
  return <DropdownMenuSub><DropdownMenuSubTrigger><Grid2X2 aria-hidden/>Grid and Guides</DropdownMenuSubTrigger>
    <DropdownMenuSubContent><DropdownMenuGroup>
      {guideOptions.map(([key,label,Icon])=><DropdownMenuCheckboxItem key={key} closeOnClick
        checked={key==="guidesVisible"?view[key]!==false:!!view[key]}
        onCheckedChange={checked=>changeView({...view,[key]:checked})}><Icon aria-hidden/>{label}</DropdownMenuCheckboxItem>)}
    </DropdownMenuGroup><DropdownMenuSeparator/><DropdownMenuGroup>
      <DropdownMenuItem disabled={!editing || guides.length>=maxDrawingGuides} onClick={()=>add("y")}><SeparatorHorizontal aria-hidden/>Add Horizontal Guide</DropdownMenuItem>
      <DropdownMenuItem disabled={!editing || guides.length>=maxDrawingGuides} onClick={()=>add("x")}><SeparatorVertical aria-hidden/>Add Vertical Guide</DropdownMenuItem>
      {!!guides.length && <DropdownMenuSub><DropdownMenuSubTrigger disabled={!editing}><RulerIcon aria-hidden/>Drawing Guides</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>{guides.map((guide,index)=>{
          const label=(guide.axis==="x"?"Vertical":"Horizontal")+" · "+formatStudioNumber(guide.position)+" px"
          function update(edit:Partial<Pick<DrawingGuide,"position"|"locked">>){
            changeView({...view,drawingGuides:guides.map(g=>g.id===guide.id?{...g,...edit}:g)})
          }
          return <DropdownMenuSub key={guide.id}><DropdownMenuSubTrigger aria-label={label+", guide "+(index+1)}>{label}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent><DropdownMenuGroup>
              <DropdownMenuItem disabled={guide.locked} onClick={()=>update({position:centerOfView(guide.axis)})}><Crosshair aria-hidden/>Move to View Center</DropdownMenuItem>
              <DropdownMenuItem onClick={()=>update({locked:!guide.locked})}><GuideLockLabel locked={guide.locked}/></DropdownMenuItem>
              <DropdownMenuItem disabled={guide.locked} onClick={()=>changeView({...view,drawingGuides:guides.filter(g=>g.id!==guide.id)})}><Trash2 aria-hidden/>Delete Guide</DropdownMenuItem>
            </DropdownMenuGroup></DropdownMenuSubContent></DropdownMenuSub>
        })}</DropdownMenuSubContent></DropdownMenuSub>}
    </DropdownMenuGroup></DropdownMenuSubContent></DropdownMenuSub>
}

type Projection={origin:number;unit:number;length:number}
function Ruler({axis,projection,preview}:{axis:DrawingGuide["axis"];projection:Projection;preview:Extent}){
  const {origin,unit,length}=projection,{min,max}=range(axis,preview)
  let step=gridSpacing
  while(step*unit<54)step*=2
  const first=Math.ceil(Math.max(min,-origin/unit)/step)*step
  const end=Math.min(max,(length-origin)/unit)
  const marks=[]
  for(let value=first;value<=end;value+=step)marks.push(<span key={value}
    style={axis==="x"?{left:origin+value*unit}:{top:origin+value*unit}}>{formatStudioNumber(value)}</span>)
  return <div aria-hidden="true" className={"design-ruler ruler-"+axis}>{marks}</div>
}

interface DragGuide {pointer:number;target:HTMLDivElement;start:number;initial:number;unit:number;origin:number}
function GuideLine({guide,projection,preview,update,remove}:{guide:DrawingGuide;projection:Projection;preview:Extent
  update:(edit:Partial<Pick<DrawingGuide,"position"|"locked">>)=>void;remove:()=>void}){
  const {axis,locked}=guide,horizontal=axis==="y",bounds=range(axis,preview)
  const [draft,setDraft]=useState<number>()
  const drag=useRef<DragGuide|null>(null),keyDraft=useRef<number|undefined>(undefined)
  const position=draft??guide.position
  const cancel=useCallback(()=>{
    const active=drag.current
    drag.current=null
    if(active){
      window.removeEventListener("blur",cancel)
      if(active.target.hasPointerCapture(active.pointer))active.target.releasePointerCapture(active.pointer)
    }
    keyDraft.current=undefined
    setDraft(undefined)
  },[])
  function pointerPosition(gesture:DragGuide,event:React.PointerEvent){
    return guidePosition(gesture.initial+((horizontal?event.clientY:event.clientX)-gesture.start)/gesture.unit,bounds)
  }
  useLayoutEffect(()=>{cancel();return cancel},[cancel,guide.position,locked,projection.origin,projection.unit,preview.width,preview.height])
  const name=horizontal?"Horizontal guide":"Vertical guide"
  return <ContextMenu><ContextMenuTrigger render={<div role="slider" tabIndex={0} id={"drawing-guide-"+guide.id}
    className={"design-drawing-guide guide-"+axis} data-locked={locked || undefined} aria-label={name}
    aria-orientation={horizontal?"vertical":"horizontal"} aria-valuenow={position} aria-readonly={locked}
    aria-valuemin={Math.min(bounds.min,position)} aria-valuemax={Math.max(bounds.max,position)}
    aria-valuetext={formatStudioNumber(position)+" px"+(locked?", locked":"")}
    aria-description="Use the arrow keys to move. Hold Shift for ten pixels. Enter locks or unlocks. Delete removes an unlocked guide."
    title={name+" · "+formatStudioNumber(position)+" px"+(locked?" · Locked":"")}
    style={horizontal?{top:position*projection.unit}:{left:(position-bounds.min)*projection.unit}}
    onPointerDown={event=>{
      if(event.button!==0 || !event.isPrimary || drag.current)return
      event.currentTarget.focus()
      if(locked)return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current={pointer:event.pointerId,target:event.currentTarget,start:horizontal?event.clientY:event.clientX,initial:guide.position,
        unit:projection.unit,origin:projection.origin}
      window.addEventListener("blur",cancel)
    }}
    onPointerMove={event=>{
      const active=drag.current
      if(!active || active.pointer!==event.pointerId)return
      setDraft(pointerPosition(active,event))
    }}
    onPointerUp={event=>{
      const active=drag.current
      if(!active || active.pointer!==event.pointerId)return
      const next=pointerPosition(active,event)
      cancel()
      if(!locked && projection.origin===active.origin && projection.unit===active.unit && next!==guide.position)update({position:next})
    }}
    onPointerCancel={event=>{if(drag.current?.pointer===event.pointerId)cancel()}}
    onLostPointerCapture={event=>{if(drag.current?.pointer===event.pointerId)cancel()}}
    onBlur={cancel}
    onKeyDown={event=>{
      if(event.key==="Escape"){event.preventDefault();cancel();return}
      if(event.shiftKey && event.key==="F10" || event.ctrlKey || event.altKey || event.metaKey)return
      if(event.key==="Enter"){event.preventDefault();if(!event.repeat){cancel();update({locked:!locked})}return}
      if(locked || drag.current)return
      if(event.key==="Delete"){event.preventDefault();if(!event.repeat)remove();return}
      const direction=event.key===(horizontal?"ArrowUp":"ArrowLeft")?-1:event.key===(horizontal?"ArrowDown":"ArrowRight")?1:0
      const edge=event.key==="Home"?bounds.min:event.key==="End"?bounds.max:undefined
      if(!direction && edge===undefined)return
      event.preventDefault()
      keyDraft.current=guidePosition(edge??((keyDraft.current??guide.position)+direction*(event.shiftKey?10:1)),bounds)
      setDraft(keyDraft.current)
    }}
    onKeyUp={event=>{
      if(keyDraft.current===undefined || !event.key.startsWith("Arrow") && event.key!=="Home" && event.key!=="End")return
      event.preventDefault()
      const next=keyDraft.current;cancel()
      if(!locked && next!==guide.position)update({position:next})
    }}/>} />
    <ContextMenuContent aria-label={name+" commands"}><ContextMenuGroup>
      <ContextMenuItem onClick={()=>update({locked:!locked})}><GuideLockLabel locked={locked}/></ContextMenuItem>
      <ContextMenuItem disabled={locked} onClick={remove}><Trash2 aria-hidden/>Delete Guide</ContextMenuItem>
    </ContextMenuGroup></ContextMenuContent></ContextMenu>
}

export function DrawingGuideOverlay({view,changeView,preview,zoom,panX,panY}:GuideView & {panX:number;panY:number}){
  const root=useRef<HTMLDivElement>(null)
  const [viewport,setViewport]=useState<Extent>({width:0,height:0})
  useLayoutEffect(()=>{
    const el=root.current
    if(!el)return
    const resize=()=>setViewport({width:el.clientWidth,height:el.clientHeight})
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  const sx=zoom*preview.height/480,sy=zoom*preview.height/448
  const width=preview.width*zoom,height=preview.height*zoom
  const left=(viewport.width-width)/2+panX,top=(viewport.height-height)/2+panY
  const x={origin:viewport.width/2+panX-320*sx,unit:sx,length:viewport.width},y={origin:top,unit:sy,length:viewport.height}
  const guides=view.drawingGuides??[]
  return <div ref={root} className="design-guide-overlay">
    <div className="design-guide-sheet" data-grid={view.gridlines || undefined} style={{left,top,width,height,
      backgroundSize:gridSpacing*sx+"px "+gridSpacing*sy+"px",backgroundPositionX:x.origin-left}}>
      {view.guidesVisible!==false && guides.map(guide=><GuideLine key={guide.id} guide={guide} preview={preview} projection={guide.axis==="x"?x:y}
        update={edit=>changeView({...view,drawingGuides:guides.map(g=>g.id===guide.id?{...g,...edit}:g)})}
        remove={()=>{if(!guide.locked)changeView({...view,drawingGuides:guides.filter(g=>g.id!==guide.id)})}}/>)}
    </div>
    {view.rulers && <><Ruler axis="x" projection={x} preview={preview}/><Ruler axis="y" projection={y} preview={preview}/></>}
  </div>
}
