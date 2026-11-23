import { useEffect, useRef, useState } from "react"
import { frontendTextures } from "../../designer/texture-dictionary"
import {measureMenuText,textSurface,type TextPresenter} from "../../designer/menu-text"
import {rowContentBox,type BoxEdges} from "../../core/menu-document"
import {normalizeAuthoredNumber} from "../../core/number-format"
import type { CaptionLines } from "../../core/menu-caption"
import {mainLogo,mainOptions,movable,offsetPosition,containsRowPoint,mainMenuHitRegion,HitArea,type mainMenuHitSettings,type CanvasView,type MenuDocument,type MenuTextRow,type MovableElement,type Point} from "../../core/menu-document"

interface FramePresenter extends TextPresenter {
  _studioFrame(width:number,height:number):number
  _studioLogo(width:number,height:number,x:number,y:number):number
  _studioLogoSubmissions():number
}

let resourceGeneration=0
async function loadDesign(){
  const generation=++resourceGeneration
  const resources=await window.studio.design()
  const url=new URL("presentation/studio-design.mjs",document.baseURI).href
  const {default:createPresenter}=await import(/* @vite-ignore */ url)
  const presenter:FramePresenter=await createPresenter({wasmBinary:resources.module})
  const textures=frontendTextures(resources.dictionary)
  const [background,logo]=await Promise.all(["background","vc_logo"].map(key=>createImageBitmap(textures.get(key)!)))
  const sizes=new Map(Array.from(textures,([name,{width,height}])=>[name,{width,height}] as const))
  return {presenter,background,logo,sizes,drawText:textSurface(presenter),generation}
}
let cached:{identity:string;resources:ReturnType<typeof loadDesign>}|undefined
export function releaseDesignResources(){
  const previous=cached
  cached=undefined
  previous?.resources.then(({background,logo})=>{background.close();logo.close()},()=>{})
}
function designResources(identity:string){
  if (cached?.identity===identity) return cached.resources
  releaseDesignResources()
  const resources=loadDesign()
  cached={identity,resources}
  resources.catch(()=>{if(cached?.resources===resources) cached=undefined})
  return resources
}

export async function designTextureSize(identity:string, name:string) {
  return (await designResources(identity)).sizes.get(name)
}

type Extent={width:number;height:number}
export function useDesignContent(identity:string,screen:MenuDocument|undefined,raster:Extent){
  type Sample={identity:string;screen:MenuDocument;raster:Extent;logo?:Extent;measure?:(caption:CaptionLines)=>Extent}
  const [sample,setSample]=useState<Sample>()
  useEffect(()=>{
    if(!identity || screen?.id!=="MENUPAGE_START_MENU")return
    let active=true
    designResources(identity).then(({presenter,logo})=>{
      if(!active)return
      const cache=new Map<string,Extent>()
      function measure(caption:CaptionLines) {
        const key=JSON.stringify(caption.map(line=>line.map(run=>run.text).join("")))
        const known=cache.get(key)
        if (known) return known
        const extent=measureMenuText(presenter,raster,caption,1)
        if(cache.size>=64) cache.clear()
        cache.set(key,extent)
        return extent
      }
      setSample({identity,screen,raster,logo:{width:logo.width,height:logo.height},measure})
    }).catch(()=>{if(active)setSample({identity,screen,raster})})
    return ()=>{active=false}
  },[identity,screen,raster])
  return sample?.identity===identity && sample.screen===screen && sample.raster===raster?sample:undefined
}

type Gesture={kind:"pan"|MovableElement;startX:number;startY:number;dx:number;dy:number}
const directions:Record<string,Point>={ArrowLeft:{x:-1,y:0},ArrowRight:{x:1,y:0},ArrowUp:{x:0,y:-1},ArrowDown:{x:0,y:1}}
type KeyGesture={element:MovableElement;delta:Point;keys:Set<string>}
export function DesignCanvas({identity,x:sourceX,y:sourceY,heading,headingColour,resolveRows,extent,paddingFor,hitSettings,lineHeight,select,navigate,view,zoom,preview,selected,nudge,changeView,move,locked}:{identity:string;x:number;y:number;
  heading:CaptionLines;
  headingColour?:string;
  resolveRows:(positions?:ReadonlyMap<MovableElement,Point>)=>MenuTextRow[];
  extent:(element:MovableElement)=>Extent|undefined;
  paddingFor:(element:MenuTextRow["id"])=>BoxEdges;
  hitSettings:(element:MenuTextRow["id"])=>ReturnType<typeof mainMenuHitSettings>;
  lineHeight:number;
  locked:(id:string)=>boolean;
  preview:{width:number;height:number};
  selected:string;nudge:(element:MovableElement,delta:Point)=>Promise<void>;
  navigate:(id:MovableElement)=>void;
  select:(id:string)=>void;view:CanvasView;zoom:number;changeView:(view:CanvasView)=>void;
  move:(element:MovableElement,position:Point)=>Promise<void>}) {
  const surface = useRef<HTMLCanvasElement>(null)
  const logoRect = useRef<number[]>([])
  const [error,setError] = useState("")
  const [drag,setDrag]=useState<Gesture|null>(null)
  const held=useRef<KeyGesture|null>(null)
  const [keyPreview,setKeyPreview]=useState<KeyGesture|null>(null)
  const [pendingKeys,setPendingKeys]=useState<KeyGesture[]>([])
  function clearKeys(){held.current=null;setKeyPreview(null)}
  const committing=useRef(false)
  const rows=resolveRows()
  const position=(id:MovableElement,gesture:Gesture|null)=>{
    const delta=gesture?.kind===id ? gesture : {dx:0,dy:0}
    const changed=Math.max(Math.abs(delta.dx),Math.abs(delta.dy))>=3
    const limit=(n:number)=>normalizeAuthoredNumber(Math.max(-16384,Math.min(16384,n)))
    const logo=id===mainLogo
    const {x,y}=logo?{x:sourceX,y:sourceY}:rows.find(row=>row.id===id)!
    if(keyPreview?.element===id || pendingKeys.some(burst=>burst.element===id)){
      let at={x,y}
      for(const burst of pendingKeys) if(burst.element===id) at=offsetPosition(id,at,burst.delta)
      return keyPreview?.element===id?offsetPosition(id,at,keyPreview.delta):at
    }
    return {x:changed&&delta.dx?limit(x+delta.dx/zoom*640/(logo?preview.width:preview.height*4/3)):x,
      y:changed&&delta.dy?limit(y+delta.dy/zoom*448/preview.height):y}
  }
  const {x,y}=position(mainLogo,drag)
  const gesturePositions=new Map<MovableElement,Point>()
  for(const row of rows){
    const point=position(row.id,drag)
    if(point.x!==row.x || point.y!==row.y) gesturePositions.set(row.id,point)
  }
  const drawnRows=gesturePositions.size?resolveRows(gesturePositions):rows
  const selection=selected===mainLogo?{x,y}:drawnRows.find(row=>row.id===selected)
  const layout=movable(selected)?extent(selected):undefined
  const logoSize=extent(mainLogo)
  const scaleX=preview.height/480,scaleY=preview.height/448
  const panX=view.panX+(drag?.kind==="pan"?drag.dx:0),panY=view.panY+(drag?.kind==="pan"?drag.dy:0)
  const selectionLeft=selection && layout ? (selected===mainLogo?selection.x*preview.width/640:
    preview.width/2+(selection.x-320-layout.width/2)*scaleX):0
  const hitFor=(row:MenuTextRow)=>mainMenuHitRegion(row,extent(row.id),hitSettings(row.id),lineHeight)
  const selectedRow=drawnRows.find(row=>row.id===selected)
  const insetRegion=selectedRow && hitSettings(selectedRow.id).mode===HitArea.Insets?hitFor(selectedRow):null
  const space=useRef(false)
  const clickHit=useRef<MovableElement|null>(null)
  const firstClick=useRef<MovableElement|null>(null)
  function hitTest(clientX:number,clientY:number) {
    const canvas=surface.current
    if(!canvas || canvas.dataset.drawn!=="true") return null
    const bounds=canvas.getBoundingClientRect()
    const px=(clientX-bounds.x)*preview.width/bounds.width
    const py=(clientY-bounds.y)*preview.height/bounds.height
    const [l,t,r,b]=logoRect.current
    if(r>l && b>t && px>=l && px<=r && py>=t && py<=b) return mainLogo
    if(px<0 || px>=preview.width || py<0 || py>=preview.height) return null
    const point={x:320+(px-preview.width/2)/scaleX,y:py/scaleY}
    return drawnRows.find(row=>{
      const region=hitFor(row)
      return region && containsRowPoint(region,point)
    })?.id??null
  }
  useEffect(()=>{
    let active=true
    async function paint() {
      const {presenter,background,logo,drawText,generation}=await designResources(identity)
      if (!active || !surface.current) return
      const canvas=surface.current
      const ctx=canvas.getContext("2d")
      if (!ctx) throw Error("The Design canvas could not initialize")
      const {width,height}=canvas
      ctx.drawImage(background,0,0,width,height)
      const offset=presenter._studioFrame(width,height)/4
      const quads=presenter.HEAPF32.subarray(offset,offset+32)
      ctx.fillStyle="#000"
      for (let i=0;i<32;i+=8) {
        // Same triangle-fan winding as CSprite2d::SetVertices.
        ctx.beginPath()
        ctx.moveTo(quads[i+4],quads[i+5]); ctx.lineTo(quads[i+6],quads[i+7])
        ctx.lineTo(quads[i+2],quads[i+3]); ctx.lineTo(quads[i],quads[i+1])
        ctx.closePath(); ctx.fill()
      }
      if(headingColour) drawText(ctx,heading,width-10*width/640,10*scaleY,1,headingColour,true)
      for(const row of drawnRows){
        const outer=extent(row.id)
        const box=outer && rowContentBox(row,outer,paddingFor(row.id))
        const centre=width/2+((box?.centerX??row.x)-320)*scaleX
        const glyphs=box && (box.width===0 || box.height===0)?0:
          drawText(ctx,row.caption,centre,(box?.top??row.y)*scaleY,row.scale,row.colour)
        if(row.id===mainOptions){
          canvas.dataset.glyphs=String(glyphs)
          canvas.dataset.optionsY=String(row.y)
          canvas.dataset.optionsX=String(row.x)
          canvas.dataset.optionsScale=String(row.scale)
        }
      }
      const start=presenter._studioLogo(width,height,x,y)/4
      const stock=presenter.HEAPF32.subarray(start,start+4)
      const rect=!logoSize || (logoSize.width===130 && logoSize.height===130)?Array.from(stock):
        [width*x/640,y*scaleY,width*x/640+logoSize.width*scaleX,(y+logoSize.height)*scaleY]
      const [left,top,right,bottom]=rect
      logoRect.current=rect
      ctx.drawImage(logo,left,top,right-left,bottom-top)
      canvas.dataset.logoX=String(x)
      canvas.dataset.logoY=String(y)
      canvas.dataset.resourceGeneration=String(generation)
      canvas.dataset.raster=width+"x"+height
      canvas.dataset.logoSubmissions=String(presenter._studioLogoSubmissions())
      canvas.dataset.drawn="true"
    }
    setError("")
    paint().catch(e=>{ if (active) setError(String(e)) })
    return ()=>{ active=false }
  },[identity,x,y,heading,headingColour,rows,drag,keyPreview,pendingKeys,preview,zoom,logoSize?.width,logoSize?.height])
  return error ? <p role="alert">{error}</p> :
    <><canvas ref={surface} width={preview.width} height={preview.height} tabIndex={0} aria-label="Main Menu Design canvas" className="design-surface"
      data-zoom={zoom} data-pan-x={view.panX} data-pan-y={view.panY}
      style={{transform:`translate(-50%, -50%) translate(${panX}px,${panY}px) scale(${zoom})`}}
      onKeyDown={e=>{
        if(e.key==="Escape"){setDrag(null);clearKeys();clickHit.current=null;firstClick.current=null;return}
        if(e.code==="Space"){e.preventDefault();space.current=true;return}
        const dir=directions[e.key]
        if(!dir || e.nativeEvent.isComposing || e.ctrlKey || e.altKey || e.metaKey || drag || committing.current ||
          !movable(selected) || locked(selected)) return
        e.preventDefault()
        if(e.repeat && !held.current) return
        const burst=held.current??{element:selected,keys:new Set<string>(),delta:{x:0,y:0}}
        if(burst.element!==selected) {clearKeys();return}
        burst.keys.add(e.key)
        const step=e.shiftKey?10:1
        held.current={...burst,delta:{x:burst.delta.x+dir.x*step,y:burst.delta.y+dir.y*step}}
        setKeyPreview(held.current)
      }}
      onKeyUp={e=>{
        if(e.code==="Space")space.current=false
        const burst=held.current
        if(!burst?.keys.delete(e.key))return
        e.preventDefault()
        if(burst.keys.size) return
        clearKeys()
        if(burst.element===selected&&(burst.delta.x||burst.delta.y)){
          setPendingKeys(all=>[...all,burst])
          void nudge(burst.element,burst.delta).finally(()=>setPendingKeys(all=>all.filter(item=>item!==burst)))
        }
      }}
      onBlur={()=>{space.current=false;setDrag(null);clearKeys();clickHit.current=null;firstClick.current=null}}
      onPointerCancel={()=>{setDrag(null);clickHit.current=null;firstClick.current=null}}
      onPointerMove={e=>{if(drag && !committing.current){
        const dx=e.clientX-drag.startX,dy=e.clientY-drag.startY
        if(Math.max(Math.abs(dx),Math.abs(dy))>=3) clickHit.current=null
        setDrag({...drag,dx,dy})
      }}}
      onPointerUp={async e=>{if(drag && !committing.current){
        const released={...drag,dx:e.clientX-drag.startX,dy:e.clientY-drag.startY}
        if(drag.kind==="pan"){
          changeView({...view,panX:Math.max(-100000,Math.min(100000,view.panX+released.dx)),
            panY:Math.max(-100000,Math.min(100000,view.panY+released.dy))})
        }else if(Math.max(Math.abs(released.dx),Math.abs(released.dy))>=3){
          clickHit.current=null
          committing.current=true
          try{await move(drag.kind,position(drag.kind,released))}finally{committing.current=false}
        }
        setDrag(null)
      }}}
      onLostPointerCapture={()=>{if(!committing.current)setDrag(null)}}
      onAuxClick={e=>{if(e.button===1)e.preventDefault()}}
      onClick={event=>{
        const hit=clickHit.current
        if(event.detail===1) firstClick.current=hit
        else if(event.detail===2 && hit && firstClick.current===hit && hitTest(event.clientX,event.clientY)===hit){
          firstClick.current=null
          navigate(hit)
        }
      }}
      onPointerDown={event=>{
        clickHit.current=null
        if(committing.current || held.current || pendingKeys.length) return
        event.currentTarget.focus()
        const begin=(kind:Gesture["kind"])=>{
          event.currentTarget.setPointerCapture(event.pointerId)
          setDrag({kind,startX:event.clientX,startY:event.clientY,dx:0,dy:0})
        }
        if(event.button===1 || (event.button===0 && space.current)){
          event.preventDefault()
          begin("pan")
          return
        }
        if(event.button!==0) return
        const id=hitTest(event.clientX,event.clientY)
        clickHit.current=id
        if(id){select(id);if(!locked(id))begin(id)}
      }}/>
      {selection && layout && <div className="design-selection" data-owner={selected} aria-hidden="true" style={{
        left:`calc(50% + ${panX+(selectionLeft-preview.width/2)*zoom}px)`,
        top:`calc(50% + ${panY+(selection.y*scaleY-preview.height/2)*zoom}px)`,
        width:layout.width*scaleX*zoom,height:layout.height*scaleY*zoom,
      }}/>}
      {insetRegion && <div className="design-hit-region" aria-hidden="true" style={{
        left:`calc(50% + ${panX+(insetRegion.left-320)*scaleX*zoom}px)`,
        top:`calc(50% + ${panY+(insetRegion.top*scaleY-preview.height/2)*zoom}px)`,
        width:(insetRegion.right-insetRegion.left)*scaleX*zoom,height:(insetRegion.bottom-insetRegion.top)*scaleY*zoom,
      }}/>}</>
}
