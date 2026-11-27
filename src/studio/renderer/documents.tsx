import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from "react"
import { documentRows, resolveDesignNavigationTarget, type AuthoredInstances, type BrowserRow, type DocumentWorkspace, type MenuDocument, type EditorProperties, type NavigationBindings, type MenuHierarchy } from "../../core/menu-document"
import { draftSelection } from "../../core/workspace-drafts"
import {compiledMenuTargets} from "../../core/navigation-graph"
import { AppWindow, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

// The tree and workspace persistence subscribe to disclosure changes independently.
function createElementsExpansion(){
  let expanded:string[]=[]
  const listeners=new Set<()=>void>()
  return {
    getSnapshot:()=>expanded,
    subscribe(listener:()=>void){
      listeners.add(listener)
      return ()=>{listeners.delete(listener)}
    },
    set(update:SetStateAction<string[]>){
      const next=typeof update==="function"?update(expanded):update
      if(next===expanded)return
      expanded=next
      for(const listener of listeners)listener()
    },
  }
}
export type ElementsExpansion=ReturnType<typeof createElementsExpansion>

export function useDocuments(identity:string, report:(message:string)=>void, pendingEdit:()=>Promise<boolean>|null,
                             editor?:EditorProperties, dictionary?:Readonly<Record<string,string>>, instances?:AuthoredInstances,
                             bindings?:NavigationBindings,hierarchy?:MenuHierarchy,sharedScope?:string) {
  const [sourceScreens,setScreens] = useState<MenuDocument[]>([])
  const removed=hierarchy?.removed
  const screens=useMemo(()=>sourceScreens.map(screen=>({
    ...screen,navigationTargets:compiledMenuTargets(screen),titleCaption:dictionary?.[screen.titleKey]??screen.titleCaption,
    entries:screen.entries.filter(entry=>!removed?.includes(entry.id))
      .map(entry=>({...entry,caption:dictionary?.[entry.captionKey]??entry.caption})),
  })),[sourceScreens,dictionary,removed])
  const [{tabs,active},setOpenDocuments] = useState<{tabs:string[];active:string}>({tabs:[],active:""})
  const [tabScrollLeft,setTabScrollLeft]=useState(0)
  const [selection,setSelection] = useState<Record<string,string>>({})
  const [inspectingScreen,setInspectingScreen]=useState(false)
  const [elementsExpansion]=useState(createElementsExpansion)
  const [numericDrafts,setNumericDrafts]=useState<DocumentWorkspace["numericDrafts"]>({})
  const [selectionBatch,setSelectionBatch]=useState<DocumentWorkspace["selectionBatch"]>()
  const [previewSize,setPreviewSize]=useState<DocumentWorkspace["previewSize"]>("standard")
  const persistWorkspace=useCallback((elementsExpanded:string[])=>{
    if(identity) window.studio.documentWorkspace(identity,{tabs,active,tabScrollLeft,selection,inspectingScreen,selectionBatch,
      elementsExpanded,numericDrafts,previewSize}).catch(e=>report(String(e)))
  },[identity,tabs,active,tabScrollLeft,selection,inspectingScreen,selectionBatch,numericDrafts,previewSize,report])
  const screen = screens.find(s=>s.id === active)
  const owners=useMemo(()=>documentRows(screens,"",editor,instances,hierarchy),[screens,editor,instances,hierarchy])
  const selected = !inspectingScreen && owners.has(selection[active]) ? selection[active] : active
  const selectedOwner=owners.get(selected)
  const navigation=useRef(0)
  const [blocked,setBlocked]=useState("")
  function inspect(screen:string,owner:string){
    setInspectingScreen(owner===screen)
    if(owner!==screen)setSelection(previous=>({...previous,[screen]:owner}))
  }
  function showScreen(id:string){
    if (!screens.some(s=>s.id===id)) return false
    setBlocked("")
    setOpenDocuments(current=>current.active===id?current:{tabs:current.tabs.includes(id)?current.tabs:[...current.tabs,id],active:id})
    if(id!==active)setInspectingScreen(false)
    return true
  }
  async function finishInspection(targetName:string){
    const unfinished=[sharedScope,selected,...Object.keys(numericDrafts)].find(owner=>owner && numericDrafts[owner] &&
      (owner===sharedScope || owners.get(owner)?.screen?.id===active))
    if(unfinished){
      if(unfinished!==sharedScope){
        const key=Object.keys(numericDrafts[unfinished])[0]
        const batch=draftSelection(key)
        setSelectionBatch(batch?{primary:unfinished,ids:batch.ids}:undefined)
        inspect(active,unfinished)
      }
      setBlocked("Finish or cancel the invalid property value before opening "+targetName+".")
      requestAnimationFrame(()=>document.querySelector<HTMLElement>('.properties-panel [aria-invalid="true"]:is(input,textarea)')?.focus())
      return false
    }
    const pending=pendingEdit()
    if(pending && !(await pending))return false
    return true
  }
  async function open(id:string,inspection?:string){
    const target=screens.find(screen=>screen.id===id)
    if(!target)return false
    const request=++navigation.current
    if(id!==active && !(await finishInspection(target.name)))return false
    if(navigation.current!==request || !showScreen(id))return false
    if(inspection)inspect(id,inspection)
    return true
  }
  function selectBatch(batch:DocumentWorkspace["selectionBatch"]){
    navigation.current++
    setSelectionBatch(batch)
  }
  function select(item:BrowserRow) {
    if (!item.screen) return
    void open(item.screen.id,item.id)
  }
  function selectInstance(id:string) {
    const item=owners.get(id)
    if(item) select(item)
  }
  function revealInstance(id:string, parent:string,ancestors:string[]=[parent]) {
    if(!showScreen(parent))return
    inspect(parent,id)
    elementsExpansion.set(old=>[...new Set([...old,...ancestors])])
  }
  async function navigate(owner:string, instance:string) {
    const row=owners.get(instance)
    if(!row || row.screen?.id!==owner)return
    const resolved=resolveDesignNavigationTarget(screens,row,bindings?.[instance])
    if(resolved.status==="none")return
    if(resolved.status==="unavailable"){report(resolved.reason);return}
    await open(resolved.screen.id)
  }
  function connect(list:MenuDocument[], workspace:DocumentWorkspace) {
    navigation.current++;setBlocked("")
    const main = list.find(s=>s.id==="MENUPAGE_START_MENU")
    if (!main) throw new Error("The compiled catalogue is missing Main Menu")
    setScreens(list); setOpenDocuments({tabs:workspace.tabs,active:workspace.active}); setSelection(workspace.selection)
    setTabScrollLeft(workspace.tabScrollLeft??0)
    setInspectingScreen(workspace.inspectingScreen===true)
    elementsExpansion.set(workspace.elementsExpanded)
    setNumericDrafts(workspace.numericDrafts)
    setSelectionBatch(workspace.selectionBatch)
    setPreviewSize(workspace.previewSize)
  }
  function disconnect(){
    setSelectionBatch(undefined)
    setInspectingScreen(false)
    navigation.current++;setBlocked("")
    setScreens([]);setOpenDocuments({tabs:[],active:""});setTabScrollLeft(0);setSelection({});elementsExpansion.set([]);setNumericDrafts({});setPreviewSize("standard")
  }
  function setFieldDraft(field:string,text:string|undefined,owner=selected) {
    setBlocked("")
    setNumericDrafts(previous=>{
      if(previous[owner]?.[field]===text) return previous
      const next={...previous}, fields={...next[owner]}
      if(text===undefined) delete fields[field]
      else fields[field]=text
      if(Object.keys(fields).length) next[owner]=fields
      else delete next[owner]
      return next
    })
  }
  async function close(id:string) {
    if(!tabs.includes(id))return
    const request=++navigation.current
    if(id===active){
      // The preceding blur can start a valid edit. Keep its controls mounted
      // until the authoring result is known. Invalid drafts live in the workspace.
      const saving=pendingEdit()
      if((saving && !(await saving)) || navigation.current!==request)return
      setInspectingScreen(false)
    }
    setBlocked("")
    setOpenDocuments(current=>{
      const at=current.tabs.indexOf(id)
      if(at===-1)return current
      const remaining=current.tabs.filter(tab=>tab!==id)
      return {tabs:remaining,active:current.active===id?remaining[Math.min(at,remaining.length-1)]??"":current.active}
    })
    requestAnimationFrame(()=>{
      if(navigation.current!==request)return
      const target=document.querySelector<HTMLElement>('.documents [role="tab"][aria-selected="true"]') ??
        document.querySelector<HTMLElement>('input[aria-label="Search Elements"]')
      target?.focus()
    })
  }
  return {identity,navigation,finishInspection,selectBatch,screens,tabs,screen,active,selected,selectedOwner,owners,editor,open,close,connect,disconnect,select,selectInstance,navigate,blocked,elementsExpansion,persistWorkspace,tabScrollLeft,setTabScrollLeft,
    fieldDrafts:numericDrafts[selected]??{},numericDrafts,setFieldDraft,selectionBatch,setSelectionBatch,revealInstance,previewSize,setPreviewSize}
}
export function PersistDocumentWorkspace({docs}:{docs:ReturnType<typeof useDocuments>}){
  const {elementsExpansion,persistWorkspace}=docs
  const expanded=useSyncExternalStore(elementsExpansion.subscribe,elementsExpansion.getSnapshot)
  useEffect(()=>persistWorkspace(expanded),[expanded,persistWorkspace])
  return null
}

function revealDocumentTab(viewport:HTMLElement, target:Element|null){
  const tab=target?.closest(".document-tab")
  const list=tab?.closest('[role="tablist"]')
  if(!tab || !list)return
  const style=getComputedStyle(list)
  const bounds=viewport.getBoundingClientRect()
  const left=bounds.left+parseFloat(style.paddingLeft),right=bounds.right-parseFloat(style.paddingRight)
  const box=tab.getBoundingClientRect()
  // Include both shoulders and the independent Close button in the exposed span.
  const reveal=box.width>right-left && target?target.getBoundingClientRect():box
  if(reveal.left<left)viewport.scrollLeft+=reveal.left-left
  else if(reveal.right>right)viewport.scrollLeft+=reveal.right-right
}

export function DocumentsBar({docs}:{docs:ReturnType<typeof useDocuments>}) {
  const viewport=useRef<HTMLDivElement>(null)
  const savedScroll=useRef(docs.tabScrollLeft)
  useLayoutEffect(()=>{savedScroll.current=docs.tabScrollLeft},[docs.tabScrollLeft])
  useLayoutEffect(()=>{
    const area=viewport.current
    if(!area)return
    area.scrollLeft=savedScroll.current
    const remember=()=>docs.setTabScrollLeft(area.scrollLeft)
    area.addEventListener("scrollend",remember)
    return ()=>area.removeEventListener("scrollend",remember)
  },[docs.identity,docs.setTabScrollLeft])
  useLayoutEffect(()=>{
    const area=viewport.current
    if(!area)return
    const reveal=()=>revealDocumentTab(area,area.querySelector('.document-tab[data-active="true"]'))
    reveal()
    const resize=new ResizeObserver(()=>{
      const focused=document.activeElement?.closest(".document-tab")
      if(focused && area.contains(focused))revealDocumentTab(area,document.activeElement)
      else reveal()
    })
    resize.observe(area)
    const list=area.querySelector('[role="tablist"]')
    if(list)resize.observe(list)
    return ()=>resize.disconnect()
  },[docs.active,docs.tabs])
  return <ScrollArea viewportRef={viewport} scrollbarOrientation="horizontal" className="documents studio-tab-strip"
    onFocusCapture={event=>{if(viewport.current)revealDocumentTab(viewport.current,event.target)}}>
    <TabsList aria-label="Open documents" className="studio-tab-list">{docs.tabs.map(id=>{
    const name = docs.editor?.[id]?.["core.name"]??docs.screens.find(s=>s.id===id)!.name
    return <ContextMenu key={id}><ContextMenuTrigger render={<div/>} className="document-tab studio-tab" data-active={docs.active===id} role="presentation"
      onMouseDown={event=>{if(event.button===2) event.preventDefault()}}>
      <TabsTrigger value={id} data-screen-id={id} aria-label={name} title={name}><AppWindow aria-hidden="true"/><span className="truncate">{name}</span></TabsTrigger>
      <Tooltip><TooltipTrigger render={<Button size="icon-xs" variant="ghost" aria-label={"Close "+name}
        onClick={()=>docs.close(id)}/>}><X/></TooltipTrigger>
        <TooltipContent role="tooltip">Close {name}</TooltipContent></Tooltip>
    </ContextMenuTrigger>
      <ContextMenuContent aria-label={name}><ContextMenuGroup>
        <ContextMenuItem onClick={()=>docs.close(id)}><X/>Close</ContextMenuItem>
      </ContextMenuGroup></ContextMenuContent>
    </ContextMenu>
  })}</TabsList></ScrollArea>
}
