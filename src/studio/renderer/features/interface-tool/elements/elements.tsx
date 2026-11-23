import { useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { hotkeysCoreFeature, renamingFeature, selectionFeature, syncDataLoaderFeature } from "@headless-tree/core"
import { useTree } from "@headless-tree/react"
import { AppWindow, ChevronDown, ChevronRight, Folder, Image, Search, Type, X, LocateFixed, MousePointer2, Layers, Pentagon, Focus, MousePointerClick, LockKeyhole, LockKeyholeOpen } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Tree, TreeItem } from "@/components/ui/tree"
import { ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { documentRows, lockingOwner, rowDescriptor, validInstanceName, type BrowserRow, type MenuDocument, type EditorProperties } from "../../../../../core/menu-document"

type Expansion = {expanded:string[];setExpanded:Dispatch<SetStateAction<string[]>>}
const partIcons:Record<string,typeof Type>={Backdrop:Layers,Image,Polygon:Pentagon,Text:Type,Highlight:Focus,Cursor:MousePointer2}
type Rename=(owner:string,value:string)=>void
type LockAccess={editor?:EditorProperties;setLock?:(element:string,value:boolean)=>void}
function Rows({ rows, selected, select, navigate, rename, editor,setLock,searching, expanded,setExpanded,onReady }: Expansion & LockAccess & {
  rename?:Rename
  rows: Map<string, BrowserRow>; selected: string
  select: (row: BrowserRow) => void; navigate?: (row: BrowserRow) => void; searching: boolean; onReady:()=>void
}) {
  const [searchExpanded,setSearchExpanded]=useState(()=>[...rows.values()].filter(row=>row.children.length).map(row=>row.id))
  const tree = useTree<BrowserRow>({
    rootItemId: "root",
    state: { selectedItems: [selected],expandedItems:searching?searchExpanded:expanded },
    setExpandedItems:searching?setSearchExpanded:setExpanded,
    getItemName: item => item.getItemData().label,
    isItemFolder: item => item.getItemData().children.length > 0,
    dataLoader: {getItem: id => rows.get(id)!, getChildren: id => rows.get(id)?.children || []},
    onPrimaryAction: item => select(item.getItemData()),
    canRename:item=>!!rename && item.getItemData().screen?.id==="MENUPAGE_START_MENU" && !lockingOwner(item.getId(),editor),
    onRename:(item,value)=>{if(validInstanceName(value) && value!==item.getItemName())rename?.(item.getId(),value)},
    hotkeys:{renameItem:{isEnabled:()=>false},completeRenaming:{isEnabled:()=>false},abortRenaming:{isEnabled:()=>false}},
    features: [syncDataLoaderFeature, selectionFeature, hotkeysCoreFeature, renamingFeature],
  })
  useLayoutEffect(() => { tree.rebuildTree() }, [rows, tree])
  const items=tree.getItems()
  const initialized=useRef(false)
  useLayoutEffect(()=>{
    if(items.length && !initialized.current){ initialized.current=true;onReady() }
  },[items.length,onReady])
  return <Tree tree={tree} indent={18} aria-label="Elements" className="px-1">
    {items.map(item => {
      const row = item.getItemData()
      const descriptor=rowDescriptor(row)
      const Icon = row.kind === "workflow" ? Folder : row.kind === "screen" ? AppWindow :
        descriptor==="Menu Text Button" ? MousePointerClick : partIcons[descriptor]??Type
      const toggle = () => item.isExpanded() ? item.collapse() : item.expand()
      const assigned=navigate && row.entry?.action==="MENUACTION_CHANGEMENU"
      const hasMenu=assigned || item.canRename()
      const treeRow=<TreeItem key={item.getId()} item={item} render={hasMenu?<ContextMenuTrigger render={<div/>}/>:<div/>}
        data-instance-id={row.id} data-owner-screen={row.screen?.id}
        aria-label={row.label} aria-description={descriptor||"Workflow"} aria-selected={row.id === selected} onClick={() => {
          item.setFocused()
          if (row.kind === "workflow") toggle()
          else select(row)
        }} onDoubleClick={() => navigate?.(row)} onKeyDown={e => {
          if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (row.kind === "workflow") toggle(); else select(row) }
        }}>
        <span className="element-row">
          {item.isFolder() ? <span aria-label={item.isExpanded() ? "Collapse" : "Expand"}
            className="disclosure" onClick={e=>{ e.stopPropagation(); toggle() }} onDoubleClick={e=>e.stopPropagation()}>
            {item.isExpanded() ? <ChevronDown/> : <ChevronRight/>}
          </span> : <span className="disclosure"/>}
          <Icon aria-hidden="true"/>{item.isRenaming()?<Input {...item.getRenameInputProps()} aria-label={"Rename "+row.label}
            aria-invalid={!validInstanceName(tree.getRenamingValue())} className="h-6 min-w-0"
            onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onKeyDown={e=>{
              e.stopPropagation()
              if(e.nativeEvent.isComposing)return
              if(e.key==="Escape"){e.preventDefault();tree.abortRenaming()}
              if(e.key==="Enter"){e.preventDefault();if(validInstanceName(tree.getRenamingValue()))tree.completeRenaming()}
            }}/>:<span className="element-name truncate">{row.label}</span>}
          {descriptor && <span aria-hidden="true" className="element-descriptor">{descriptor}</span>}
        </span>
      </TreeItem>
      const action=hasMenu?<ContextMenu key={row.id}>{treeRow}
        <ContextMenuContent aria-label={row.label}><ContextMenuGroup>
          {assigned && <ContextMenuItem onClick={()=>navigate(row)}><AppWindow/>Open Assigned Screen</ContextMenuItem>}
          {item.canRename() && <ContextMenuItem onClick={()=>requestAnimationFrame(()=>item.startRenaming())}>Rename</ContextMenuItem>}
        </ContextMenuGroup></ContextMenuContent>
      </ContextMenu>:treeRow
      if(row.screen?.id!=="MENUPAGE_START_MENU" || row.kind==="screen")return action
      const inherited=row.parent?lockingOwner(row.parent,editor):undefined
      const locked=!!lockingOwner(row.id,editor)
      return <div key={row.id} role="none" className="flex items-center [&_[data-slot=tree-item]]:min-w-0 [&_[data-slot=tree-item]]:flex-1">
        {action}
        <Button variant="ghost" size="icon-xs" disabled={!setLock || !!inherited} aria-pressed={locked}
          aria-label={(locked?"Unlock Element":"Lock Element")+" · "+row.label}
          title={inherited?"Locked by "+(rows.get(inherited)?.label??inherited):locked?"Unlock Element":"Lock Element"}
          onKeyDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();setLock?.(row.id,!locked)}}>
          {locked?<LockKeyhole/>:<LockKeyholeOpen/>}
        </Button>
      </div>
    })}
  </Tree>
}
export function Elements({screens,editor,selected,select,navigate,rename,setLock,expanded,setExpanded}: Expansion & LockAccess & {
  rename?:Rename
  editor?:EditorProperties
  screens:MenuDocument[]; selected:string; select:(row:BrowserRow)=>void; navigate?:(row:BrowserRow)=>void
}) {
  const [query,setQuery] = useState("")
  const region=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const previousScroll=useRef(0)
  const revealOnReady=useRef(false)
  const full=useMemo(()=>documentRows(screens,"",editor),[screens,editor])
  const rows = useMemo(()=>query?documentRows(screens,query,editor):full,[screens,query,editor,full])
  const viewport=()=>region.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')
  function search(value:string){
    if(!query && value) previousScroll.current=viewport()?.scrollTop??0
    setQuery(value)
  }
  function restoreViewport(){
    const view=viewport()
    if(view) view.scrollTop=query?0:previousScroll.current
    if(revealOnReady.current){
      revealOnReady.current=false
      const row=region.current?.querySelector<HTMLElement>('[data-instance-id="'+CSS.escape(selected)+'"]')
      row?.focus();row?.scrollIntoView({block:"nearest"})
    }
  }
  function reveal(){
    const ancestors:string[]=[]
    let id=selected
    while(id!=="root"){
      const parent=[...full.values()].find(row=>row.children.includes(id))
      if(!parent || parent.id==="root") break
      ancestors.push(parent.id);id=parent.id
    }
    setExpanded(current=>[...new Set([...current,...ancestors])])
    revealOnReady.current=true
    setQuery("")
  }
  return <div ref={region} className="elements-browser flex h-full min-h-0 flex-col">
    <div className="m-2"><InputGroup>
      <InputGroupInput ref={input} aria-label="Search Elements" placeholder="Search Elements" value={query}
        onChange={e=>search(e.target.value)}/>
      <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon>
      {query && <InputGroupAddon align="inline-end">
        {selected && !rows.has(selected) && <InputGroupButton aria-label="Reveal selected element" onClick={reveal}><LocateFixed/></InputGroupButton>}
        <InputGroupButton aria-label="Clear element search" onClick={()=>{search("");input.current?.focus()}}><X/></InputGroupButton>
      </InputGroupAddon>}
    </InputGroup></div>
    <ScrollArea className="min-h-0 flex-1"><Rows key={query} rows={rows} selected={selected} select={select}
      expanded={expanded} setExpanded={setExpanded} navigate={navigate} rename={rename} editor={editor} setLock={setLock} searching={!!query} onReady={restoreViewport}/></ScrollArea>
  </div>
}
