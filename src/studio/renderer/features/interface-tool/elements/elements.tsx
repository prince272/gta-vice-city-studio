import { useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { hotkeysCoreFeature, renamingFeature, selectionFeature, syncDataLoaderFeature } from "@headless-tree/core"
import { useTree } from "@headless-tree/react"
import { AppWindow, ChevronDown, ChevronRight, CopyPlus, Folder, Image, Plus, Search, Type, X, LocateFixed, MousePointer2, Layers, Pentagon, Focus, MousePointerClick, LockKeyhole, LockKeyholeOpen } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Tree, TreeItem } from "@/components/ui/tree"
import { ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { FieldError, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field"
import { authoredInstance, changeMenuAction, documentRows, elementPresets, eligiblePresets, isMenuTextButton, lockingOwner, rowDescriptor, validInstanceName,
  type AuthoredInstances, type BrowserRow, type ElementPresetId, type MenuDocument, type EditorProperties, type NavigationBindings } from "../../../../../core/menu-document"

type Expansion = {expanded:string[];setExpanded:Dispatch<SetStateAction<string[]>>}
const partIcons:Record<string,typeof Type>={Backdrop:Layers,Image,Polygon:Pentagon,Text:Type,Highlight:Focus,Shadow:Layers,Cursor:MousePointer2}
type Rename=(owner:string,value:string)=>void
type LockAccess={editor?:EditorProperties;setLock?:(element:string,value:boolean)=>void}
type Duplicate=(owner:string)=>void
function Rows({ rows, selected, select, navigate, rename, editor,setLock,duplicate,bindings,searching, expanded,setExpanded,onReady }: Expansion & LockAccess & {
  rename?:Rename
  duplicate?:Duplicate
  bindings?:NavigationBindings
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
    hotkeys:{
      renameItem:{hotkey:"F2",isEnabled:()=>false},
      completeRenaming:{hotkey:"Enter",isEnabled:()=>false},
      abortRenaming:{hotkey:"Escape",isEnabled:()=>false},
    },
    features: [syncDataLoaderFeature, selectionFeature, hotkeysCoreFeature, renamingFeature],
  })
  useLayoutEffect(() => { tree.rebuildTree() }, [rows, tree])
  // The tree cache is rebuilt in the layout effect. Undo can remove an
  // instance from the data loader before that effect runs.
  const items=tree.getItems().filter(item=>rows.has(item.getId()))
  const initialized=useRef(false)
  useLayoutEffect(()=>{
    if(items.length && !initialized.current){ initialized.current=true;onReady() }
  },[items.length,onReady])
  return <Tree tree={tree} indent={18} aria-label="Elements" className="px-1">
    {items.map(item => {
      const row = item.getItemData()
      const descriptor=rowDescriptor(row)
      const Icon = row.kind === "workflow" ? Folder : row.kind === "screen" ? AppWindow :
        row.entry?.action===changeMenuAction || isMenuTextButton(row.instance) ? MousePointerClick : partIcons[descriptor]??Type
      const toggle = () => item.isExpanded() ? item.collapse() : item.expand()
      const assigned=navigate && (row.entry?.action===changeMenuAction || bindings?.[row.id]?.["behavior.action"]===changeMenuAction)
      const canDuplicate=!!row.instance && !!duplicate && !lockingOwner(row.id,editor)
      const hasMenu=assigned || item.canRename() || canDuplicate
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
          {canDuplicate && <ContextMenuItem onClick={()=>duplicate(row.id)}><CopyPlus/>Duplicate</ContextMenuItem>}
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
function ElementPicker({parent,insert}:{parent:string;insert?:(preset:ElementPresetId)=>Promise<boolean>}) {
  const [open,setOpen]=useState(false)
  const [query,setQuery]=useState("")
  const [saving,setSaving]=useState(false)
  const [failed,setFailed]=useState(false)
  const search=useRef<HTMLInputElement>(null)
  const eligible=eligiblePresets(parent)
  const filtered=eligible.filter(id=>elementPresets[id].label.toLowerCase().includes(query.trim().toLowerCase()))
  const groups=[...new Set(filtered.map(id=>elementPresets[id].group))]
  return <Dialog open={open} onOpenChange={next=>{
    if(saving)return
    if(next){setQuery("");setFailed(false)}
    setOpen(next)
  }}>
    <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Add Element" title="Add Element"
      disabled={!insert || !eligible.length}/>}><Plus/></DialogTrigger>
    <DialogContent initialFocus={search}>
      <DialogHeader><DialogTitle>Add Element</DialogTitle></DialogHeader>
      <FieldGroup>
        <InputGroup><InputGroupInput ref={search} aria-label="Search Element Types" placeholder="Search Element Types"
          value={query} onChange={event=>setQuery(event.target.value)} disabled={saving}/>
          <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon></InputGroup>
        {groups.map(group=><FieldSet key={group}><FieldLegend>{group}</FieldLegend>
          {filtered.filter(id=>elementPresets[id].group===group).map(id=>{
            const Icon=elementPresets[id].type==="ButtonElement"?MousePointerClick:Type
            return <Button key={id} variant="ghost"
            className="justify-start" disabled={!insert || saving} onClick={async()=>{
              if(!insert)return
              setSaving(true);setFailed(false)
              try { if(await insert(id))setOpen(false);else setFailed(true) }
              finally { setSaving(false) }
            }}><Icon data-icon="inline-start"/>{elementPresets[id].label}</Button>
          })}
        </FieldSet>)}
        {!filtered.length && <p role="status">No matching element types.</p>}
        {failed && <FieldError>Studio couldn’t add the element. Check Diagnostics and try again.</FieldError>}
      </FieldGroup>
    </DialogContent>
  </Dialog>
}

export function Elements({screens,editor,instances,bindings,active,selected,select,navigate,rename,setLock,insert,duplicate,expanded,setExpanded}: Expansion & LockAccess & {
  rename?:Rename
  insert?:(preset:ElementPresetId)=>Promise<boolean>
  duplicate?:Duplicate
  instances?:AuthoredInstances
  bindings?:NavigationBindings
  active:string
  editor?:EditorProperties
  screens:MenuDocument[]; selected:string; select:(row:BrowserRow)=>void; navigate?:(row:BrowserRow)=>void
}) {
  const [query,setQuery] = useState("")
  const region=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const previousScroll=useRef(0)
  const revealOnReady=useRef(false)
  const full=useMemo(()=>documentRows(screens,"",editor,instances),[screens,editor,instances])
  const rows = useMemo(()=>query?documentRows(screens,query,editor,instances):full,[screens,query,editor,instances,full])
  useLayoutEffect(()=>{
    if(!authoredInstance(selected))return
    const reveal=requestAnimationFrame(()=>region.current?.querySelector<HTMLElement>(
      '[data-instance-id="'+CSS.escape(selected)+'"]')?.scrollIntoView({block:"nearest"}))
    return ()=>cancelAnimationFrame(reveal)
  },[selected])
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
    <div className="m-2 flex items-center gap-1"><InputGroup>
      <InputGroupInput ref={input} aria-label="Search Elements" placeholder="Search Elements" value={query}
        onChange={e=>search(e.target.value)}/>
      <InputGroupAddon><Search aria-hidden="true"/></InputGroupAddon>
      {query && <InputGroupAddon align="inline-end">
        {selected && !rows.has(selected) && <InputGroupButton aria-label="Reveal selected element" onClick={reveal}><LocateFixed/></InputGroupButton>}
        <InputGroupButton aria-label="Clear element search" onClick={()=>{search("");input.current?.focus()}}><X/></InputGroupButton>
      </InputGroupAddon>}
    </InputGroup><ElementPicker parent={active} insert={insert && (async preset=>{
      const added=await insert(preset)
      if(added)setQuery("")
      return added
    })}/></div>
    <ScrollArea className="min-h-0 flex-1"><Rows key={query} rows={rows} selected={selected} select={select} bindings={bindings}
      expanded={expanded} setExpanded={setExpanded} navigate={navigate} rename={rename} editor={editor} setLock={setLock}
      duplicate={duplicate} searching={!!query} onReady={restoreViewport}/></ScrollArea>
  </div>
}
