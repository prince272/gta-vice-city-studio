import { useEffect, useRef, useState, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import {usePanelRef,type Layout,type LayoutChangedMeta} from "react-resizable-panels"
import { AppWindow, ChevronDown,ChevronUp, CircleAlert, File, FolderOpen, Info, LayoutPanelLeft, Map, Monitor,Moon,Sun,
  Pencil, Play, Plug, Redo2, SlidersHorizontal, Square, Undo2, Unplug, X,Scan,ZoomIn } from "lucide-react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,DropdownMenuRadioGroup,
  DropdownMenuRadioItem,DropdownMenuSub,DropdownMenuSubTrigger,DropdownMenuSubContent } from "@/components/ui/dropdown-menu"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ScrollArea, ScrollAreaContent } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Spinner } from "@/components/ui/spinner"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { ConnectDialog } from "./connect-dialog"
import { useDocuments, DocumentsBar } from "./documents"
import { DesignCanvas,releaseDesignResources,useDesignContent } from "./design-canvas"
import { ElementProperties } from "./element-properties"
import {History} from "./history"
import { formatStudioNumber } from "../../core/number-format"
import { mainHeading, mainMenuPadding, hitAreaError } from "../../core/menu-document"
import { captionError, isCaptionField, resolveCaption, type CaptionField, type CaptionValues } from "../../core/menu-caption"
import { appearanceSamples, colourHex, isAppearanceField, sampleTextColour, textColour,
  type AppearanceSample, type Rgba8 } from "../../core/menu-appearance"
import { mainLogo,movable,lockingOwner,fitView,zoomPresets,offsetPosition,mainMenuGeometry,mainMenuSize,mainMenuHitSettings,PlacementMode,type FieldValues,type MenuTextRow,type MovableElement,type Point,type CanvasView,type AuthoredRevision,type EditCommand } from "../../core/menu-document"
import previewSizes from "../../../resources/catalogue/preview-sizes.json"
import { Elements } from "./features/interface-tool/elements/elements"
import "./styles/studio.css"

type MenuOverlay = {acquire:()=>Promise<string|null>; release:(token:string)=>Promise<void>; error:(e:unknown)=>void}
function Menu({ label, children, name, tooltip, overlay }: {
  label: ReactNode; name?: string; tooltip?:string; children: ReactNode; overlay?:MenuOverlay
}) {
  const [open,setOpen]=useState(false)
  const wanted=useRef(false)
  const pending=useRef(false)
  const lease=useRef<{token:string;owner:MenuOverlay}|null>(null)
  function release(){
    const active=lease.current
    lease.current=null
    if(active) active.owner.release(active.token).catch(active.owner.error)
  }
  async function change(next:boolean){
    wanted.current=next
    if(!next){setOpen(false);return}
    if(overlay && !lease.current){
      if(pending.current) return
      pending.current=true
      try {
        const token=await overlay.acquire()
        if(token) lease.current={token,owner:overlay}
      }catch(error){overlay.error(error);return}
      finally{pending.current=false}
      if(!wanted.current){release();return}
    }
    setOpen(true)
  }
  useEffect(()=>()=>{wanted.current=false;release()},[])
  const trigger=<DropdownMenuTrigger render={<Button aria-label={name} variant="ghost" size={tooltip?"icon-sm":"sm"}/>}>
    {label}</DropdownMenuTrigger>
  return <DropdownMenu open={open} onOpenChange={change} onOpenChangeComplete={next=>{
    if(!next && !wanted.current) release()
  }}>{tooltip?<Tooltip disabled={open}><TooltipTrigger render={trigger}/>
      <TooltipContent side="bottom" role="tooltip">{tooltip}</TooltipContent></Tooltip>:trigger}
    <DropdownMenuContent finalFocus={overlay?false:undefined} align="start" className="w-max min-w-36">
    {children}</DropdownMenuContent></DropdownMenu>
}
function Pane({ label, names, content }: { label: string; names: string[]; content?: Record<string, ReactNode> }) {
  return <Tabs defaultValue={names[0]} className="h-full min-w-0 gap-0">
    <TabsList aria-label={label} variant="line" className="studio-tab-strip studio-tab-list pane-tab-strip">
      {names.map(s => <TabsTrigger key={s} value={s} className="studio-tab" title={s}><span className="truncate">{s}</span></TabsTrigger>)}
    </TabsList>
    {names.map(s => <TabsContent value={s} keepMounted={s==="Elements" || s==="Assets"}
      className={s==="Properties" || s==="Elements"?"min-h-0 overflow-hidden":"studio-native-scroll overflow-auto"} key={s}>{content?.[s]}</TabsContent>)}
  </Tabs>
}
function Studio({preferences}:{preferences:Awaited<ReturnType<Window["studio"]["preferences"]>>}) {
  const layouts=useRef(preferences.layouts)
  const dock=usePanelRef()
  const [dockClosed,setDockClosed]=useState(true)
  function toggleDock(){
    const panel=dock.current
    if(!panel)return
    if(panel.isCollapsed()) panel.resize(layouts.current.down?.dock && layouts.current.down.dock>9 ? layouts.current.down.dock+"%" : "22%")
    else panel.collapse()
  }
  const saveLayout=(group:"across"|"down")=>(layout:Layout,meta:LayoutChangedMeta)=>{
    if (meta.isUserInteraction) {
      layouts.current[group]=layout
      window.studio.layout(group,layout).catch(err=>setMessage(String(err)))
    }
  }
  const [open, setOpen] = useState(true)
  const [folder, setFolder] = useState(preferences.recent)
  const activeFolder=useRef("")
  const dialogLease=useRef<string|null>(null)
  const [name, setName] = useState("")
  const [identity,setIdentity] = useState("")
  const [authored,setAuthored] = useState<AuthoredRevision|null>(null)
  const [english,setEnglish] = useState<Readonly<Record<string,string>>>({})
  const owner=useRef<{identity:string;state:AuthoredRevision}|null>(null)
  const edits=useRef(Promise.resolve())
  const pendingEdit=useRef<Promise<boolean>|null>(null)
  const [message, setMessage] = useState("")
  const docs = useDocuments(identity,setMessage,()=>pendingEdit.current,authored?.editor)
  const locked=(element:string)=>!!lockingOwner(element,authored?.editor)
  const preview=previewSizes[docs.previewSize]
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [map, setMap] = useState(false)
  const [info, setInfo] = useState("")
  const [appearance,setAppearance]=useState<StudioAppearance>(preferences)
  const viewport = useRef<HTMLDivElement>(null)
  const [views,setViews]=useState<Record<string,CanvasView>>({})
  const [fitZoom,setFitZoom]=useState(0.5)
  const [appearanceSample,setAppearanceSample]=useState<{identity:string;element:string;sample:AppearanceSample}|null>(null)
  const camera=views[docs.active]??fitView
  const zoom=camera.zoom??fitZoom
  const hasCanvas=!!name && !map && !playing && !busy && docs.active==="MENUPAGE_START_MENU"
  function changeView(view:CanvasView){
    if(!hasCanvas) return
    setViews(all=>({...all,[docs.active]:view}))
    window.studio.camera(identity,docs.active,view).catch(e=>setMessage(String(e)))
  }
  const [typed,setTyped]=useState<{identity:string;element:string;field:string;value:number|string|Rgba8}|null>(null)
  const [savingFields,setSavingFields]=useState<NonNullable<typeof typed>[]>([])
  useEffect(()=>setTyped(null),[identity,docs.selected,map,playing])
  // Keep accepted blur edits visible while their journal transactions are in flight.
  const committed={...authored?.overrides}
  const committedCaptions={...authored?.captionOverrides}
  const committedAppearance={...authored?.appearanceOverrides}
  for(const pending of savingFields){
    if(pending.identity!==identity) continue
    if(typeof pending.value==="number")
      committed[pending.element]={...committed[pending.element],[pending.field]:pending.value}
    else if(typeof pending.value==="string")
      committedCaptions[pending.element]={...committedCaptions[pending.element],[pending.field]:pending.value}
    else if(isAppearanceField(pending.field))
      committedAppearance[pending.element]={...committedAppearance[pending.element],[pending.field]:pending.value}
  }
  const design={...committed}
  const designCaptions={...committedCaptions}
  const designAppearance={...committedAppearance}
  if(typed?.identity===identity && typed.element===docs.selected){
    if(typeof typed.value==="number")
      design[typed.element]={...design[typed.element],[typed.field]:typed.value}
    else if(typeof typed.value==="string")
      designCaptions[typed.element]={...designCaptions[typed.element],[typed.field]:typed.value}
    else if(isAppearanceField(typed.field))
      designAppearance[typed.element]={...designAppearance[typed.element],[typed.field]:typed.value}
  }
  const originals=authored?.originals
  const selectedGeometry=originals && movable(docs.selected)?mainMenuGeometry(docs.selected,committed,originals):undefined
  const originalGeometry=originals && movable(docs.selected)?mainMenuGeometry(docs.selected,{},originals):undefined
  const logo=originals && mainMenuGeometry(mainLogo,design,originals)
  const content=useDesignContent(identity,docs.screen,preview)
  function caption(element:string,values?:CaptionValues) {
    return resolveCaption({...authored?.captionOriginals[element],...values},english)
  }
  function measure(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>) {
    const source=originals?.[element]
    if(!source)return
    if(element===mainLogo)return content?.logo && {...content.logo,
      originalWidth:source["layout.width"],originalHeight:source["layout.height"]}
    if(!content?.measure)return
    const intrinsic=content.measure(caption(element,captions[element]).lines)
    const stock=content.measure(caption(element).lines)
    // The presenter scales submitted glyph X about the row's centre. Height
    // is independent of horizontal font scale and of the layout rectangle.
    const originalScale=source["text.scaleX"]
    const scale=fields[element]?.["text.scaleX"]??originalScale
    return {width:intrinsic.width*scale,height:intrinsic.height,scale,
      originalWidth:stock.width*originalScale,originalHeight:stock.height}
  }
  function extent(element:MovableElement,fields:FieldValues,captions:Record<string,CaptionValues>){
    const measured=measure(element,fields,captions)
    return originals && measured?mainMenuSize(element,fields,originals,measured):undefined
  }
  const selectedSize=movable(docs.selected)?extent(docs.selected,committed,committedCaptions):undefined
  const rowSelection=movable(docs.selected) && docs.selected!==mainLogo ? docs.selected : undefined
  const activeSample=appearanceSample?.identity===identity && appearanceSample.element===rowSelection?appearanceSample.sample:"normal"
  const selectedColour=authored?.appearanceOriginals[docs.selected]?.[textColour]
  function paintColour(element:string, sample:AppearanceSample="normal"){
    const source=authored?.appearanceOriginals[element]?.[textColour]
    return source && colourHex(sampleTextColour(source,designAppearance[element],sample))
  }
  const hit=rowSelection && originals?mainMenuHitSettings(rowSelection,committed,originals):undefined
  const hitPreview=rowSelection && originals?mainMenuHitSettings(rowSelection,design,originals):undefined
  const sourceFields=originals?.[docs.selected]
  const sizing=sourceFields && movable(docs.selected)?{
    mode:committed[docs.selected]?.["layout.sizing"]??sourceFields["layout.sizing"],originalMode:sourceFields["layout.sizing"],
    width:selectedSize?.width??null,height:selectedSize?.height??null,
    measurement:content?"unavailable" as const:"pending" as const,
  }:undefined
  function validateCaption(field:CaptionField,value:string){
    if(field==="text.literal" || field==="text.formatted" || field==="text.fallback"){
      const error=captionError(value,field==="text.formatted")
      if(error)return error
    }
    if(!rowSelection || !hit)return null
    const candidate={...committedCaptions,[rowSelection]:{...committedCaptions[rowSelection],[field]:value}}
    return hitAreaError(hit.mode,extent(rowSelection,committed,candidate),hit.insets)
  }
  function resolveRows(positions?:ReadonlyMap<MovableElement,Point>):MenuTextRow[]{
    if(!originals) return []
    const fields={...design}
    for(const [id,point] of positions??[]){
      fields[id]={...fields[id],"layout.placement":PlacementMode.Explicit,"layout.x":point.x,"layout.y":point.y}
    }
    const rows:MenuTextRow[]=[]
    for(const entry of docs.screen?.entries??[]){
      const id=entry.id
      if(!movable(id) || id===mainLogo) continue
      const {x,y}=mainMenuGeometry(id,fields,originals)
      const colour=paintColour(id,id===rowSelection?activeSample:"normal")
      if(colour) rows.push({id,caption:caption(id,designCaptions[id]).lines,x,y,colour,
        scale:fields[id]?.["text.scaleX"]??originals[id]["text.scaleX"]})
    }
    return rows
  }
  function edit(request:EditCommand|((saved:AuthoredRevision)=>EditCommand)) {
    const current=owner.current
    if(!current || current.identity!==identity || playing || busy) return Promise.resolve()
    const saving=typeof request!=="function" && request.command==="set" && request.element && request.field &&
      request.field!=="layout.placement" && request.field!=="layout.sizing" && request.field!=="input.hitBounds" && request.value!==undefined
      ? {identity,element:request.element,field:request.field,value:request.value} : null
    if(saving) setSavingFields(fields=>[...fields,saving])
    const result=edits.current.then(async()=>{
      if(owner.current!==current) return false
      let command=typeof request==="function"?request(current.state):request
      if((command.command==="set" || command.command==="reset") && command.element && movable(command.element)){
        const fields={...current.state.overrides}
        const captions={...current.state.captionOverrides}
        if(command.field==="text.scaleX"){
          fields[command.element]={...fields[command.element]}
          if(command.command==="reset")delete fields[command.element]["text.scaleX"]
          else if(typeof command.value==="number")fields[command.element]["text.scaleX"]=command.value
        }
        if(isCaptionField(command.field)){
          const values={...captions[command.element]}
          if(command.command==="reset")delete values[command.field]
          else if(typeof command.value==="string")Object.assign(values,{[command.field]:command.value})
          captions[command.element]=values
        }
        command={...command,measurement:measure(command.element,fields,captions)}
      }
      const next=await window.studio.edit({...command,identity,revision:current.state.revision})
      if(owner.current===current){current.state=next;setAuthored(next);setMessage("")}
      return owner.current===current
    }).catch(error=>{if(owner.current===current)setMessage(String(error));return false})
    pendingEdit.current=result
    edits.current=result.then(()=>{
      if(saving) setSavingFields(fields=>fields.filter(field=>field!==saving))
      if(pendingEdit.current===result) pendingEdit.current=null
    })
    return edits.current
  }
  function nudge(element:MovableElement,delta:Point) {
    return edit(saved=>{
      const start=mainMenuGeometry(element,saved.overrides,saved.originals)
      return {command:"move",element,position:offsetPosition(element,start,delta)}
    })
  }
  const rect = () => {
    const {x,y,width,height} = viewport.current!.getBoundingClientRect()
    return {x,y,width,height}
  }
  useEffect(() => {
    const synchronize = (value:StudioAppearance) => {
      document.documentElement.classList.toggle("dark",value.dark)
      setAppearance(value)
    }
    const off = window.studio.appearance(synchronize)
    window.studio.preferences().then(synchronize)
    const failed = window.studio.gameFailure(reason => { setPlaying(false); setMessage("Game closed. " + reason) })
    return () => { off(); failed() }
  }, [])
  useEffect(() => {
    if (!playing || !viewport.current) return
    const observer = new ResizeObserver(() => { window.studio.bounds(rect()) })
    observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [playing])
  useEffect(()=>{
    const area=viewport.current
    if(!area) return
    const update=()=>setFitZoom(Math.min(area.clientWidth/preview.width,area.clientHeight/preview.height))
    update()
    const resize=new ResizeObserver(update);resize.observe(area)
    return ()=>resize.disconnect()
  },[hasCanvas,map,preview])
  useEffect(()=>{
    function keys(e:KeyboardEvent){
      if(e.defaultPrevented || e.isComposing || open || playing || busy || map || !name || !e.ctrlKey || e.metaKey || e.altKey) return
      const target=e.target instanceof HTMLElement?e.target:null
      if(!target || target.closest('input,textarea,select,[contenteditable=true],[role=menu],[role=dialog],[role=combobox]')) return
      const key=e.key.toLowerCase()
      if(!e.shiftKey && (key==="z"||key==="y")){
        if(key==="z"?authored?.canUndo:authored?.canRedo){
          e.preventDefault();if(!e.repeat)edit({command:key==="z"?"undo":"redo"})
        }
        return
      }
      const canvas=target.matches("canvas.design-surface")
      if(canvas && (key==="+" || key==="=" || key==="-")){
        e.preventDefault()
        const next=key==="-"?[...zoomPresets].reverse().find(n=>n<zoom-0.001):zoomPresets.find(n=>n>zoom+0.001)
        if(next) changeView({...camera,zoom:next})
        return
      }
      if(!canvas && !target.closest(".documents")) return
      if(key==="tab" && docs.tabs.length>1){
        e.preventDefault()
        if(!e.repeat){
          const at=docs.tabs.indexOf(docs.active)
          docs.open(docs.tabs[(at+(e.shiftKey?-1:1)+docs.tabs.length)%docs.tabs.length])
          requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.document-tab[data-active=true] button')?.focus())
        }
      }else if(key==="w" && !e.shiftKey && docs.active){e.preventDefault();if(!e.repeat)docs.close(docs.active)}
    }
    window.addEventListener("keydown",keys)
    return ()=>window.removeEventListener("keydown",keys)
  })
  async function play() {
    if (!name || busy) return
    if (playing) { await window.studio.hide(); setPlaying(false); return }
    setBusy(true); setMessage("")
    try { await edits.current; await window.studio.play(rect()); setPlaying(true) }
    catch (e) { setMessage(String(e)) }
    finally { setBusy(false) }
  }
  async function connectDialog() {
    if(open || busy) return
    try {
      if(name){
        await edits.current
        dialogLease.current=await window.studio.beginGameDialog(identity)
        setFolder(activeFolder.current)
      }
      setOpen(true)
    }catch(e){setMessage(String(e))}
  }
  async function dialogClosed(){
    const lease=dialogLease.current
    dialogLease.current=null
    if(lease){
      try{await window.studio.endGameDialog(lease,rect())}
      catch(e){setMessage(String(e));setPlaying(false)}
    }
  }
  const connectionLabel = name ? "Change Game" : "Connect Game"
  async function disconnect(){
    if(!name||open||busy) return
    try {
      await edits.current
      await window.studio.disconnect(identity)
      owner.current=null
      releaseDesignResources()
      docs.disconnect()
      setIdentity("");setName("");setAuthored(null);setEnglish({});setViews({});setPlaying(false);setMap(false);setMessage("")
      requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".global-toolbar button")?.focus())
    }catch(e){setMessage(String(e))}
  }
  const disconnectItem=name && <DropdownMenuItem onClick={disconnect} disabled={busy}><Unplug/>Disconnect Game</DropdownMenuItem>
  const themes={light:{label:"Light",Icon:Sun},dark:{label:"Dark",Icon:Moon},system:{label:"System",Icon:Monitor}}
  const ThemeIcon=themes[appearance.theme].Icon
  const themeOverlay:MenuOverlay|undefined=playing?{
    acquire:()=>window.studio.beginGameDialog(identity),
    release:async token=>{await window.studio.endGameDialog(token,rect())},
    error:e=>setMessage(String(e))
  }:undefined
  const themeItems=<DropdownMenuRadioGroup value={appearance.theme} onValueChange={v=>{
    if(v==="light"||v==="dark"||v==="system") window.studio.theme(v).catch(e=>setMessage(String(e)))
  }}>{Object.entries(themes).map(([value,{Icon,label}])=><DropdownMenuRadioItem key={value} value={value} closeOnClick>
    <Icon/>{label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
  return <>
    <header className="caption"><strong>Vice City Studio</strong>
      <Menu label="File"><DropdownMenuItem onClick={connectDialog}><FolderOpen/>{connectionLabel}</DropdownMenuItem>
        {disconnectItem}
        <DropdownMenuItem onClick={() => window.studio.exit()}><X/>Exit</DropdownMenuItem></Menu>
      <Menu label="Edit"><DropdownMenuItem disabled={!authored?.canUndo||playing} onClick={()=>edit({command:"undo"})}><Undo2/>Undo</DropdownMenuItem>
        <DropdownMenuItem disabled={!authored?.canRedo||playing} onClick={()=>edit({command:"redo"})}><Redo2/>Redo</DropdownMenuItem></Menu>
      <Menu label="View" overlay={themeOverlay}><DropdownMenuSub><DropdownMenuSubTrigger><Monitor/>Theme</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>{themeItems}</DropdownMenuSubContent></DropdownMenuSub>
        <DropdownMenuItem disabled={!hasCanvas} onClick={()=>changeView(fitView)}><Scan/>Fit</DropdownMenuItem></Menu>
      <Menu label="Help"><DropdownMenuItem onClick={() => setInfo("Vice City Studio 0.1.0")}><AppWindow/>About</DropdownMenuItem></Menu>
      <div className="grow"/><Menu name="Theme" tooltip="Theme" overlay={themeOverlay} label={<ThemeIcon/>}>{themeItems}</Menu>
    </header>
    <div className="global-toolbar"><Menu label={<><Plug/>{name || "Not Connected"}<ChevronDown/></>}>
      <DropdownMenuItem onClick={connectDialog}><FolderOpen/>{connectionLabel}</DropdownMenuItem>{disconnectItem}</Menu>
      <div className="grow"/>
      {!playing && <><Button variant="ghost" size="icon-sm" disabled={!authored?.canUndo} aria-label="Undo" onClick={()=>edit({command:"undo"})}><Undo2/></Button>
        <Button variant="ghost" size="icon-sm" disabled={!authored?.canRedo} aria-label="Redo" onClick={()=>edit({command:"redo"})}><Redo2/></Button></>}
      <Button size="sm" onClick={play} disabled={!name || busy || map}>{busy ? <Spinner/> : playing ? <Pencil/> : <Play/>}
        {playing ? "Return to Design" : "Play Game"}</Button>
    </div>
    <main><nav aria-label="Tools"><Button size="icon" variant={map ? "ghost" : "secondary"} aria-label="Interface Tool"
      onClick={() => setMap(false)}><LayoutPanelLeft/></Button><Button size="icon" variant={map ? "secondary" : "ghost"}
        aria-label="Map Tool" disabled={playing} onClick={() => setMap(true)}><Map/></Button></nav>
    {map ? <h1 className="p-4">Map Tool</h1> : <ResizablePanelGroup id="interface-dock" orientation="vertical"
      defaultLayout={layouts.current.down} onLayoutChanged={saveLayout("down")}>
      <ResizablePanel id="work" defaultSize="78%" minSize="45%"><ResizablePanelGroup id="interface-columns" orientation="horizontal"
        defaultLayout={layouts.current.across} onLayoutChanged={saveLayout("across")}>
        <ResizablePanel id="browser" defaultSize="21%" minSize="13%"><Pane label="Interface Browser" names={["Elements","Assets"]} content={{
          Elements: name && <Elements key={identity} screens={docs.screens} editor={authored?.editor} selected={docs.selected} select={docs.select}
            rename={playing||busy?undefined:(element,value)=>void edit({command:"rename",element,value})}
            setLock={playing||busy?undefined:(element,value)=>void edit({command:"lock",element,value})}
            navigate={playing||busy?undefined:item=>{if(item.screen) void docs.navigate(item.screen.id,item.id)}}
            expanded={docs.elementsExpanded} setExpanded={docs.setElementsExpanded}/>
        }}/></ResizablePanel>
        <ResizableHandle aria-label="Resize Elements pane"/><ResizablePanel id="documents" minSize="30%" style={{overflow:"clip"}}>
          <ScrollArea className="design-workspace size-full" scrollbarOrientation="horizontal">
            <Tabs value={docs.active} onValueChange={value=>{if(typeof value==="string") docs.open(value)}} className="work-area gap-0">
              {!playing && (name ? <DocumentsBar docs={docs}/> : <div className="studio-tab-strip" aria-hidden="true"/>)}
              <ScrollAreaContent className="design-toolbar-content" style={{minWidth:"max-content"}}>
                {hasCanvas && <div className="pane-tabs design-toolbar"><Menu name="View Options" label={<><SlidersHorizontal/>View Options<ChevronDown/></>}>
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger disabled={!rowSelection}>Preview State</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent><DropdownMenuRadioGroup value={activeSample} onValueChange={value=>{
                      const sample=appearanceSamples.find(sample=>sample.id===value)
                      if(rowSelection && sample) setAppearanceSample({identity,element:rowSelection,sample:sample.id})
                    }}>{appearanceSamples.map(sample=><DropdownMenuRadioItem key={sample.id} value={sample.id} closeOnClick>
                      {sample.label}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup></DropdownMenuSubContent>
                  </DropdownMenuSub>
                </Menu><Menu name="Zoom" label={<><ZoomIn/>{formatStudioNumber(zoom*100)}%<ChevronDown/></>}>
                  {zoomPresets.map(value=><DropdownMenuItem key={value} onClick={()=>changeView({...camera,zoom:value})}>
                    {formatStudioNumber(value*100)}%</DropdownMenuItem>)}</Menu>
                  <Button variant="ghost" size="sm" onClick={()=>changeView(fitView)}><Scan/>Fit</Button>
                  <Menu name="Preview Size" label={<><Monitor/>{formatStudioNumber(preview.width)} × {formatStudioNumber(preview.height)}<ChevronDown/></>}>
                    <DropdownMenuRadioGroup value={docs.previewSize} onValueChange={value=>{
                      if(value==="standard"||value==="wide") docs.setPreviewSize(value)
                    }}>{Object.entries(previewSizes).map(([id,size])=><DropdownMenuRadioItem key={id} value={id} closeOnClick>
                      {formatStudioNumber(size.width)} × {formatStudioNumber(size.height)}</DropdownMenuRadioItem>)}</DropdownMenuRadioGroup>
                  </Menu></div>}
              </ScrollAreaContent>
              {playing && <div className="pane-tabs">
              <Button size="icon-sm" variant="ghost" aria-label="Stop" onClick={async () => {
                await window.studio.stop(); setPlaying(false)
              }}><Square/></Button></div>}
              <div className="viewport" ref={viewport}>{!name && <Empty><EmptyHeader>
                <EmptyMedia variant="icon"><FolderOpen/></EmptyMedia><EmptyTitle>No Game Connected</EmptyTitle>
                <EmptyDescription>Connect an existing GTA Vice City installation to begin editing.</EmptyDescription>
              </EmptyHeader></Empty>}{busy && <p role="status"><Spinner/>Starting game…</p>}
              {!playing && !busy && docs.screen && <TabsContent value={docs.active} className="flex-none">
                {docs.active === "MENUPAGE_START_MENU" && logo ? <DesignCanvas identity={identity} x={logo.x} y={logo.y}
                heading={caption(mainHeading,designCaptions[mainHeading]).lines}
                headingColour={paintColour(mainHeading)}
                resolveRows={resolveRows} extent={element=>extent(element,design,designCaptions)} locked={locked}
                paddingFor={element=>mainMenuPadding(element,design,originals!)}
                hitSettings={element=>mainMenuHitSettings(element,design,originals!)}
                lineHeight={originals!.MENUPAGE_START_MENU["menu.lineHeight"]}
                view={camera} zoom={zoom} preview={preview} changeView={changeView} selected={docs.selected} nudge={nudge}
                move={(element,position)=>edit({command:"move",element,position})}
                navigate={id=>void docs.navigate(docs.active,id)}
                select={docs.selectInstance}/> :
                <p className="p-4 text-muted-foreground">Design preview is unavailable for {docs.screen.name}. Select an entry in Elements to inspect its source properties.</p>}
              </TabsContent>}
              {(docs.blocked||message) && <Alert variant="destructive" className="absolute inset-x-0 top-0 z-10 wrap-anywhere">
                <CircleAlert aria-hidden="true" />
                <AlertDescription className="text-xs">{docs.blocked||message}</AlertDescription>
              </Alert>}</div>
            </Tabs>
          </ScrollArea>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize Properties pane"/><ResizablePanel id="inspector" defaultSize="24%" minSize="16%"><Pane label="Inspector" names={["Properties","Actions"]} content={{
          Properties: docs.selectedOwner && <ElementProperties key={identity+"/"+docs.selected} installation={identity} owner={docs.selectedOwner}
            values={committed[docs.selected]??{}} geometry={selectedGeometry} originalGeometry={originalGeometry}
            sizing={sizing} originalFields={sourceFields} hit={hit} hitPreview={hitPreview}
            padding={rowSelection && originals?mainMenuPadding(rowSelection,committed,originals):undefined}
            paddingPreview={rowSelection && originals?mainMenuPadding(rowSelection,design,originals):undefined}
            paddingSize={rowSelection?extent(rowSelection,design,designCaptions):undefined}
            contentSize={rowSelection?measure(rowSelection,committed,committedCaptions):undefined}
            hitSize={rowSelection?extent(rowSelection,design,designCaptions):undefined}
            captionFields={authored?.captionOriginals[docs.selected] && {
              original:authored.captionOriginals[docs.selected],values:committedCaptions[docs.selected]??{},
              resolved:caption(docs.selected,designCaptions[docs.selected]),english,validate:validateCaption,
            }}
            appearance={selectedColour && {original:selectedColour,values:committedAppearance[docs.selected]??{},hasStates:!!rowSelection}}
            edit={edit} readOnly={playing||busy} alias={authored?.editor[docs.selected]?.["core.name"]}
            locked={locked(docs.selected)} inheritedLock={!!docs.selectedOwner.parent && locked(docs.selectedOwner.parent)}
            drafts={docs.fieldDrafts} setDraft={docs.setFieldDraft}
            previewField={(field,next)=>setTyped(previous=>next===null?
              previous?.field===field && previous.element===docs.selected && previous.identity===identity?null:previous:
              {identity,element:docs.selected,field,value:next})}/>,
          Actions: docs.row && <div className="p-3">{docs.row.action}</div>,
        }}/></ResizablePanel>
      </ResizablePanelGroup></ResizablePanel><ResizableHandle aria-label="Resize bottom dock"/>
      <ResizablePanel id="dock" panelRef={dock} defaultSize="40px" minSize="90px" collapsible collapsedSize="40px"
        onResize={size=>setDockClosed(size.inPixels<=41)}>
        <Tabs defaultValue="History" className="h-full min-h-0 gap-0">
          <div className="studio-tab-strip pane-tab-strip dock-tab-strip"><TabsList aria-label="Output Dock" variant="line" className="studio-tab-list">
            {["History","Build Output","Diagnostics"].map(s=><TabsTrigger key={s} value={s} className="studio-tab" onClick={()=>{if(dockClosed)toggleDock()}}>{s}</TabsTrigger>)}
          </TabsList><Button size="icon-xs" variant="ghost" onClick={toggleDock}
            aria-label={dockClosed?"Expand output dock":"Collapse output dock"} aria-expanded={!dockClosed}>
            {dockClosed?<ChevronUp/>:<ChevronDown/>}</Button></div>
          {!dockClosed && <><TabsContent value="History" className="min-h-0 overflow-hidden"><History key={identity} authored={authored}/></TabsContent>
            <TabsContent value="Build Output" className="studio-native-scroll min-h-0 overflow-auto"/>
            <TabsContent value="Diagnostics" className="studio-native-scroll min-h-0 overflow-auto p-3">{message||info}</TabsContent></>}
        </Tabs>
      </ResizablePanel>
    </ResizablePanelGroup>}</main>
    {info && <Alert role="status" className="about"><Info aria-hidden="true" />
      <AlertDescription className="text-xs">{info}</AlertDescription>
      <AlertAction><Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={() => setInfo("")}><X/></Button></AlertAction>
    </Alert>}
    <ConnectDialog open={open} setOpen={setOpen} folder={folder} setFolder={setFolder} closed={dialogClosed}
      finalFocus={()=>dialogLease.current?false:document.querySelector<HTMLButtonElement>(".global-toolbar button")}
      connected={value => { dialogLease.current=null;owner.current={identity:value.identity,state:value.authored};activeFolder.current=folder;releaseDesignResources();docs.connect(value.screens,value.documents); setIdentity(value.identity); setViews(value.views); setAuthored(value.authored); setEnglish(value.englishText); setName(value.name); setPlaying(false); setMap(false); setMessage("") }}/>
  </>
}
function updateStudioWindowFocus() {
  document.documentElement.toggleAttribute("data-studio-unfocused", !document.hasFocus())
}
function updateNativeScrollActivity(event: Event) {
  const region = event.target
  if (region instanceof HTMLElement && region.classList.contains("studio-native-scroll")) {
    region.toggleAttribute("data-native-scrolling", event.type === "scroll")
  }
}
window.addEventListener("focus", updateStudioWindowFocus)
window.addEventListener("blur", updateStudioWindowFocus)
updateStudioWindowFocus()
document.addEventListener("scroll", updateNativeScrollActivity, { capture:true, passive:true })
document.addEventListener("scrollend", updateNativeScrollActivity, { capture:true, passive:true })
document.documentElement.classList.toggle("dark",matchMedia("(prefers-color-scheme: dark)").matches)
window.studio.preferences().then(preferences=>{
  document.documentElement.classList.toggle("dark",preferences.dark)
  createRoot(document.getElementById("root")!).render(<TooltipProvider><Studio preferences={preferences}/></TooltipProvider>)
})
