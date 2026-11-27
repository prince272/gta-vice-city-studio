import type {ElementsExpansion} from "../../../documents"
import type {PresetTransport} from "../../../preset-insertion"
import {isImageResourceField} from "../../../../../core/image-resources"
import {hasMenuEditorFlags} from "../../../../../core/standard-menu-parts"
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react"
import { dragAndDropFeature, keyboardDragAndDropFeature, isOrderedDragTarget, type DragTarget, type ItemInstance, hotkeysCoreFeature, renamingFeature, selectionFeature, searchFeature, syncDataLoaderFeature } from "@headless-tree/core"
import { useVirtualRows } from "@/lib/virtual-rows"
import {useCompositionBlur} from "@/lib/composition-blur"
import { AssistiveTreeDescription, useTree } from "@headless-tree/react"
import { AppWindow, ChevronDown, ChevronRight, Copy, Trash2, ClipboardPaste, CopyPlus, Eye, EyeOff, Folder, Image, Pencil, Plus, Search, Type, X, LocateFixed, MousePointer2, Layers, Pentagon, Focus, MousePointerClick, LockKeyhole, LockKeyholeOpen, Link2, List, Square } from "lucide-react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Tree, TreeItem, TreeDragLine } from "@/components/ui/tree"
import { ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { createPortal } from "react-dom"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { FieldError } from "@/components/ui/field"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { screenHierarchy,eligibleHierarchyParent,hierarchyMoveRoots,authoredInstance, resolveDesignNavigationTarget, documentRows, editorVisibility, elementPresets, eligiblePresets, lockingOwner, rowDescriptor, validInstanceName, nameValidationMessage,
  PlacementMode,type EditCommand,type ButtonPresetId,type SharedDesign,type MenuHierarchy,type AuthoredInstances, type BrowserRow, type ElementPresetId, type MenuDocument, type EditorProperties, type NavigationBindings } from "../../../../../core/menu-document"

type RevealRow=(id:string,focus:boolean)=>void
// Workflow disclosures organize browsing. Document ownership and hierarchy commands
// use the canonical screen roots from documentRows.
function withWorkflowHeadings(owners:Map<string,BrowserRow>) {
  const rows=new Map(owners)
  const root=owners.get("root")!
  const children:string[]=[]
  for(const id of root.children){
    const workflow=owners.get(id)?.workflow
    if(!workflow){children.push(id);continue}
    const key="workflow/"+workflow
    let heading=rows.get(key)
    if(!heading){
      heading={id:key,label:workflow,kind:"workflow",children:[]}
      rows.set(key,heading)
      children.push(key)
    }
    heading.children.push(id)
  }
  rows.set(root.id,{...root,children})
  return rows
}
type Expansion = {expanded:string[];setExpanded:Dispatch<SetStateAction<string[]>>}
const rowIcons:Record<string,typeof Type>={
  Screen:AppWindow, Container:Folder, Backdrop:Layers, Image, Polygon:Pentagon, Text:Type,
  "Menu Text":Type, Button:MousePointerClick, Highlight:Focus, Shadow:Layers, Cursor:MousePointer2,
  Panel:Square, "Menu Entry":List,
}
type Rename={
  draft:(owner:string)=>string|undefined
  remember:(owner:string,value?:string)=>void
  commit:(owner:string,value:string)=>Promise<boolean>
}
type SelectionBatch={primary:string;ids:string[]}
type EditorAccess={batch:SelectionBatch|undefined;setBatch:(batch?:SelectionBatch)=>void;editor?:EditorProperties;hierarchy?:MenuHierarchy;revision?:number;
  moveHierarchy?:(command:Extract<EditCommand,{command:"hierarchy"}>)=>Promise<boolean>;setLock?:(element:string,value:boolean)=>void;
  setVisible?:(element:string,value:boolean)=>void}
type Duplicate=(ids:string[])=>void
type ElementCommands={
  ordering:(ids:string[],target:string)=>React.ReactNode
  remove:(ids:string[])=>void;canDelete:(ids:string[])=>boolean
  copy:(ids:string[])=>void;canCopy:(ids:string[])=>boolean
  paste:(id:string)=>void;canPaste:(id:string)=>boolean
}
type ReusableDesign={id:string;name:string;kind:SharedDesign["kind"];insertionPreset?:ButtonPresetId;placement?:number;fields:SharedDesign["fields"]}
type Insert=(preset:ElementPresetId,sharedDesign?:string,parent?:string,mode?:"linked"|"copy",position?:{x:number;y:number})=>Promise<boolean>
function Rows({ screens,batch,setBatch,rows,owners,hierarchy,revision,moveHierarchy, selected, select, navigate, rename, editor,setLock,setVisible,duplicate,commands,bindings,manageShared,searching, expanded,setExpanded,onReady,viewport,revealRow }: Expansion & EditorAccess & {
  rename?:Rename
  commands?:ElementCommands
  duplicate?:Duplicate
  bindings?:NavigationBindings
  manageShared?:(row:BrowserRow)=>void
  screens:MenuDocument[]; rows: Map<string, BrowserRow>; owners: Map<string, BrowserRow>; selected: string
  select: (row: BrowserRow) => void; navigate?: (row: BrowserRow) => void; searching: boolean; onReady:()=>void; viewport:HTMLDivElement|null; revealRow:{current:RevealRow|null}
}) {
  const [searchDisclosures,setSearchDisclosures]=useState<Map<string,boolean>>(()=>new Map())
  const matchingBranches=useMemo(()=>searching?[...rows.values()].filter(row=>row.children.length).map(row=>row.id):[],
    [rows,searching])
  const projectedExpansion=useCallback((disclosures:Map<string,boolean>)=>{
    const visible=new Set(matchingBranches)
    for(const [id,open] of disclosures){
      if(open && rows.has(id))visible.add(id)
      else visible.delete(id)
    }
    return [...visible]
  },[matchingBranches,rows])
  const searchExpanded=useMemo(()=>projectedExpansion(searchDisclosures),[projectedExpansion,searchDisclosures])
  const [feedback,setFeedback]=useState("")
  const renameComposition=useCompositionBlur()
  const picked=batch?.primary===selected?batch.ids:[selected]
  const selectable=(id:string)=>{
    const row=owners.get(id)
    return !!row && hasMenuEditorFlags(id) && row.kind!=="screen"
  }
  function applySelection(ids:string[]) {
    if (!ids.every(id=>selectable(id) && owners.get(id)?.screen?.id===owners.get(selected)?.screen?.id)) {
      setFeedback("Choose elements on the same screen.")
      return
    }
    const primary=ids.includes(selected)?selected:ids[0]??selected
    setFeedback("")
    setBatch(ids.length>1?{primary,ids}:undefined)
    if(primary!==selected)select(owners.get(primary)!)
  }
  const dragRevision=useRef<number|undefined>(undefined)
  const hierarchyFor=(id:string)=>screenHierarchy(hierarchy,id.split("/",1)[0])
  const canMove=(id:string)=>!!hierarchyFor(id)?.available.includes(id)
  function destination(items:ItemInstance<BrowserRow>[],target:DragTarget<BrowserRow>){
    const parent=target.item.getId(),ids=items.map(item=>item.getId())
    const hierarchy=hierarchyFor(parent)
    if(!hierarchy || !moveHierarchy || revision===undefined || revision!==dragRevision.current)return
    if(!eligibleHierarchyParent(hierarchy,ids,parent,editor))return
    const canonical=hierarchy.children[parent], children=target.item.getItemData().children
    const position=isOrderedDragTarget(target)?target.childIndex:children.length
    const before=children[position-1],after=children[position]
    const index=after?canonical.indexOf(after):canonical.length
    if(index<0)return
    if(searching && isOrderedDragTarget(target) && (before?canonical.indexOf(before)+1:0)!==index)return
    const roots=hierarchyMoveRoots(hierarchy,ids)
    return {command:"hierarchy" as const,parent,elements:ids,
      index:canonical.slice(0,index).filter(id=>!roots.includes(id)).length,expectedRevision:revision}
  }
  const typeaheadTimer=useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(()=>()=>clearTimeout(typeaheadTimer.current),[])
  async function commitName(item:ItemInstance<BrowserRow>,value:string) {
    if(!rename || !validInstanceName(value))return
    const id=item.getId()
    rename.remember(id)
    if(value!==item.getItemName() && !await rename.commit(id,value))rename.remember(id,value)
  }
  const scrollItem=useRef<(item:ItemInstance<BrowserRow>)=>void>(()=>{})
  const treeIndent=18
  const tree = useTree<BrowserRow>({
    indent:treeIndent,
    scrollToItem:item=>scrollItem.current(item),
    rootItemId: "root",
    state: { selectedItems: picked,expandedItems:searching?searchExpanded:expanded },
    setSelectedItems:update=>{
      const ids=typeof update==="function"?update(picked):update
      applySelection(ids)
    },
    setExpandedItems:searching?update=>setSearchDisclosures(current=>{
      const previous=projectedExpansion(current)
      const next=new Set(typeof update==="function"?update(previous):update)
      const overrides=new Map(current)
      for(const id of previous){
        if(!next.delete(id))overrides.set(id,false)
      }
      for(const id of next)overrides.set(id,true)
      return overrides
    }):setExpanded,
    getItemName: item => item.getItemData().label,
    isItemFolder: item => item.getItemData().instance?.preset==="container" || item.getItemData().children.length > 0,
    dataLoader: {getItem: id => rows.get(id)!, getChildren: id => rows.get(id)?.children || []},
    onPrimaryAction: item => select(item.getItemData()),
    canRename:item=>!!rename && !!item.getItemData().screen && !lockingOwner(item.getId(),editor,hierarchy),
    onRename:(item,value)=>void commitName(item,value),
    isSearchMatchingItem:(prefix,item)=>Boolean(prefix) && item.getItemName().toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase()),
    hotkeys:{
      // Inline typeahead keeps focus in the row and uses the typed key from the active keyboard layout.
      openSearch:{hotkey:"LetterOrNumber",isEnabled:()=>false},
      selectAll:{hotkey:"Control+KeyA",isEnabled:()=>false},
      renameItem:{hotkey:"F2",isEnabled:()=>false},
      completeRenaming:{hotkey:"Enter",isEnabled:()=>false},
      abortRenaming:{hotkey:"Escape",isEnabled:()=>false},
    },
    canReorder:true,
    canDrag:items=>{
      dragRevision.current=revision
      return !!moveHierarchy && items.length>0 && items.every(item=>canMove(item.getId()))
    },
    canDrop:(items,target)=>!!destination(items,target),
    onDrop:async(items,target)=>{
      const command=destination(items,target)
      const hierarchy=command && hierarchyFor(command.parent)
      if(!command || !hierarchy)return
      const canonical=hierarchy.children[command.parent]
      const roots=hierarchyMoveRoots(hierarchy,command.elements)
      const order=canonical.filter(id=>!roots.includes(id))
      order.splice(command.index,0,...roots)
      if(order.length===canonical.length && order.every((id,i)=>id===canonical[i])){setFeedback("Elements are already in that position.");return}
      if(await moveHierarchy?.(command))setFeedback("Visual order updated.")
    },
    features: [dragAndDropFeature,keyboardDragAndDropFeature,syncDataLoaderFeature, selectionFeature, hotkeysCoreFeature, renamingFeature, searchFeature],
  })
  useLayoutEffect(() => { tree.rebuildTree() }, [rows, tree])
  // The tree cache is rebuilt in the layout effect. Undo can remove an
  // instance from the data loader before that effect runs.
  const visibleItems=tree.getItems()
  const items=useMemo(()=>visibleItems.filter(item=>rows.has(item.getId())),[visibleItems,rows])
  const rowKeys=useMemo(()=>items.map(item=>item.getId()),[items])
  const positions=useMemo(()=>new Map(rowKeys.map((id,index)=>[id,index])),[rowKeys])
  const state=tree.getState(),dnd=state.dnd,dragTarget=dnd?.dragTarget
  useLayoutEffect(()=>{
    // A delayed Headless Tree dragleave can recreate an empty drag after dragend.
    if(dnd && !dnd.draggedItems && !dnd.draggingOverItem && !dragTarget)tree.applySubStateUpdate("dnd",null)
  },[tree,dnd,dragTarget])
  const lineIndex=dragTarget && isOrderedDragTarget(dragTarget)?Math.min(dragTarget.dragLineIndex,items.length-1):undefined
  const retained=[positions.get(state.focusedItem??rowKeys[0]),positions.get(state.renamingItem??""),lineIndex,
    dragTarget?positions.get(dragTarget.item.getId()):undefined]
  const virtual=useVirtualRows(rowKeys,viewport,30,retained)
  useLayoutEffect(()=>{
    scrollItem.current=item=>{
      const index=positions.get(item.getId())
      if(index!==undefined && virtual.enabled)virtual.list.scrollToIndex(index,{align:"auto"})
    }
    revealRow.current=(id,focus)=>{
      const index=positions.get(id)
      if(index===undefined)return
      const item=items[index]
      if(focus){item.setFocused();tree.updateDomFocus()}
      else if(virtual.enabled)virtual.list.scrollToIndex(index,{align:"auto"})
      else item.getElement()?.scrollIntoView({block:"nearest",inline:"nearest"})
    }
    return ()=>{revealRow.current=null}
  },[items,positions,virtual.enabled,virtual.list,tree,revealRow])
  const paths=new Map<string,string>()
  for(const item of items){
    const row=item.getItemData()
    const parentItem=item.getParent()
    const parent=parentItem && paths.get(parentItem.getId())
    paths.set(row.id,parent?parent+" / "+row.label:row.label)
  }
  const initialized=useRef(false)
  useLayoutEffect(()=>{
    if(viewport && items.length && !initialized.current){ initialized.current=true;onReady() }
  },[viewport,items.length,onReady])
  function clearTypeahead(){
    clearTimeout(typeaheadTimer.current)
    if(tree.isSearchOpen())tree.setSearch(null)
  }
  function handleTypeahead(event:React.KeyboardEvent<HTMLDivElement>){
    const target=event.target
    if(!(target instanceof HTMLElement) || !target.matches('[role="treeitem"]') || tree.getState().dnd ||
        event.nativeEvent.isComposing || event.defaultPrevented)return
    const key=event.key
    if(event.ctrlKey || event.altKey || event.metaKey || !/^[\p{L}\p{N}]$/u.test(key)){
      clearTypeahead()
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const previous=tree.getSearchValue()
    const cycle=previous.length===1 && previous.toLocaleLowerCase()===key.toLocaleLowerCase()
    tree.setSearch(cycle?key:previous+key)
    const matches=tree.getSearchMatchingItems()
    const current=matches.findIndex(match=>match.getId()===target.dataset.instanceId)
    const match=cycle?matches[(current+1)%matches.length]:matches[0]
    if(match){
      match.setFocused()
      tree.updateDomFocus()
    }
    clearTimeout(typeaheadTimer.current)
    typeaheadTimer.current=setTimeout(clearTypeahead,750)
  }
  function renderRow(item:ItemInstance<BrowserRow>){
      const row = item.getItemData()
      const descriptor=rowDescriptor(row)
      const Icon = row.kind==="workflow" ? Folder : rowIcons[descriptor]??List
      const toggle = () => item.isExpanded() ? item.collapse() : item.expand()
      const activate = () => {
        if(row.kind==="workflow"){toggle();return}
        setFeedback("")
        setBatch(undefined)
        select(row)
      }
      const assigned=navigate && resolveDesignNavigationTarget(screens,row,bindings?.[row.id]).status==="ready"
      const canManage=manageShared && row.screen
      const selectedRoots=picked.includes(row.id)?picked:[row.id]
      const canDuplicate=!!duplicate && selectedRoots.every(id=>hierarchyFor(id)?.duplicable.includes(id))
      const canCopy=commands?.canCopy(selectedRoots),canPaste=commands?.canPaste(row.id)
      const canDelete=commands?.canDelete(selectedRoots)
      const hasMenu=canDelete || assigned || item.canRename() || canDuplicate || canManage || canCopy || canPaste
      const visible=editor?.[row.id]?.[editorVisibility]!==0
      const invalidRename=item.isRenaming() && !validInstanceName(tree.getRenamingValue())
      const treeRow=<TreeItem key={item.getId()} item={item} render={hasMenu?<ContextMenuTrigger render={<div/>}/>:<div/>}
        draggable={!!moveHierarchy && canMove(row.id)} data-instance-id={row.id} data-owner-screen={row.screen?.id}
        onFocus={event=>{
          if(event.target===event.currentTarget && !item.isFocused())item.setFocused()
        }}
        aria-label={row.label} title={paths.get(row.id)} aria-description={[descriptor||"Workflow",paths.get(row.id)!==row.label && paths.get(row.id),!visible && "Hidden in Design"].filter(Boolean).join(" · ")} aria-selected={picked.includes(row.id)} onClick={event => {
          if(event.ctrlKey || event.metaKey || event.shiftKey){
            if(!selectable(selected) || !selectable(row.id)){
              setFeedback("Choose elements on the same screen.");return
            }
            const visibleRows=items.map(item=>item.getId())
            const start=visibleRows.indexOf(selected),end=visibleRows.indexOf(row.id)
            if(event.shiftKey && start<0){setBatch(undefined);select(row);item.setFocused();return}
            const ids=event.shiftKey?visibleRows.slice(Math.min(start,end),Math.max(start,end)+1):
              picked.includes(row.id)?picked.filter(id=>id!==row.id):[...picked,row.id]
            item.setFocused()
            applySelection(ids);return
          }
          item.setFocused()
          activate()
        }} onDoubleClick={() => navigate?.(row)} onKeyDown={e => {
          const plainSpace=e.key===" " && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey
          if ((e.key==="Enter" || plainSpace) && !tree.getState().dnd && e.target===e.currentTarget) {
            e.preventDefault();e.stopPropagation()
            if(plainSpace && (!row.screen || row.kind==="screen" || row.screen.id!==owners.get(selected)?.screen?.id)){
              setFeedback("Choose elements on the same screen.")
              return
            }
            activate()
          }
        }}>
        <span className="element-row">
          {item.isFolder() ? <button type="button" aria-label={(item.isExpanded()?"Collapse ":"Expand ")+row.label} aria-expanded={item.isExpanded()}
            className="disclosure rounded-sm focus-visible:outline-1 focus-visible:outline-ring" onKeyDownCapture={e=>e.stopPropagation()} onClick={e=>{ e.stopPropagation(); toggle() }} onDoubleClick={e=>e.stopPropagation()}>
            {item.isExpanded() ? <ChevronDown/> : <ChevronRight/>}
          </button> : <span className="disclosure"/>}
          <span className="element-glyph" aria-hidden="true"><Icon/></span>{item.isRenaming()?<Input {...item.getRenameInputProps()} aria-label={"Rename "+row.label}
            aria-invalid={invalidRename} aria-description={invalidRename?nameValidationMessage:undefined} className="h-6 min-w-0"
            onCompositionStart={renameComposition.onCompositionStart} onCompositionEnd={renameComposition.onCompositionEnd}
            onChange={e=>{
              tree.applySubStateUpdate("renamingValue",e.target.value)
              rename?.remember(row.id,e.target.value)
            }} onBlur={event=>renameComposition.blur(event,value=>{
              if(tree.getRenamingItem()?.getId()!==row.id)return
              tree.applySubStateUpdate("renamingItem",null)
              if(validInstanceName(value))void commitName(item,value)
            })} onClick={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onKeyDown={e=>{
              e.stopPropagation()
              if(e.nativeEvent.isComposing || renameComposition.active.current===e.currentTarget)return
              if(e.key==="Escape"){e.preventDefault();rename?.remember(row.id);tree.abortRenaming()}
              if(e.key==="Enter"){e.preventDefault();if(validInstanceName(tree.getRenamingValue()))tree.completeRenaming()}
            }}/>:<span className="element-name truncate">{row.label}</span>}
        </span>
      </TreeItem>
      const action=hasMenu?<ContextMenu key={row.id}>{treeRow}
        <ContextMenuContent aria-label={row.label}><ContextMenuGroup>
          {assigned && <ContextMenuItem onClick={()=>navigate(row)}><AppWindow/>Open Assigned Screen</ContextMenuItem>}
          {canCopy && <ContextMenuItem onClick={()=>commands?.copy(selectedRoots)}><Copy/>Copy</ContextMenuItem>}
          {canPaste && <ContextMenuItem onClick={()=>commands?.paste(row.id)}><ClipboardPaste/>Paste</ContextMenuItem>}
          {canDuplicate && <ContextMenuItem onClick={()=>duplicate(selectedRoots)}><CopyPlus/>Duplicate</ContextMenuItem>}
          {commands?.ordering(selectedRoots,row.id)}
          {canDelete && <ContextMenuItem onClick={()=>commands?.remove(selectedRoots)}><Trash2/>Delete</ContextMenuItem>}
          {canManage && <ContextMenuItem onClick={()=>manageShared(row)}><Link2/>Manage Shared Designs</ContextMenuItem>}
          {item.canRename() && <ContextMenuItem onClick={()=>requestAnimationFrame(()=>{
            item.startRenaming()
            const draft=rename?.draft(row.id)
            if(draft!==undefined)tree.applySubStateUpdate("renamingValue",draft)
          })}><Pencil aria-hidden/>Rename</ContextMenuItem>}
        </ContextMenuGroup></ContextMenuContent>
      </ContextMenu>:treeRow
      if(!hasMenuEditorFlags(row.id) || row.kind==="screen")return action
      const inherited=row.parent?lockingOwner(row.parent,editor,hierarchy):undefined
      const visibilityAction=visible?"Hide in Designer":"Show in Designer"
      const locked=!!lockingOwner(row.id,editor,hierarchy)
      return <div key={row.id} role="none" className="flex items-center [&_[data-slot=tree-item]]:min-w-0 [&_[data-slot=tree-item]]:flex-1">
        {action}
        <Tooltip disableHoverablePopup>
          <TooltipTrigger render={<Button variant="ghost" size="icon-xs" disabled={!setVisible}
            aria-pressed={visible} aria-label={visibilityAction+" · "+row.label}
            onKeyDown={event=>event.stopPropagation()} onClick={event=>{event.stopPropagation();setVisible?.(row.id,!visible)}}/>}>
            {visible?<Eye/>:<EyeOff/>}
          </TooltipTrigger>
          <TooltipContent>{visibilityAction}</TooltipContent>
        </Tooltip>
        <Button variant="ghost" size="icon-xs" disabled={!setLock || !!inherited} aria-pressed={locked}
          aria-label={(locked?"Unlock Element":"Lock Element")+" · "+row.label}
          title={inherited?"Locked by "+(rows.get(inherited)?.label??inherited):locked?"Unlock Element":"Lock Element"}
          onKeyDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();setLock?.(row.id,!locked)}}>
          {locked?<LockKeyhole/>:<LockKeyholeOpen/>}
        </Button>
      </div>
  }
  return <Tree onKeyDownCapture={handleTypeahead} onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))clearTypeahead()
  }} tree={tree} indent={treeIndent} aria-label="Elements" className="relative px-1"
    data-logical-count={items.length} style={virtual.enabled?{height:virtual.list.getTotalSize()}:undefined}>
    <AssistiveTreeDescription tree={tree} className="sr-only"/>
    <span className="sr-only" role="status">{feedback}</span>
    {virtual.enabled?virtual.list.getVirtualItems().map(entry=>
      <div role="none" key={entry.key} ref={virtual.list.measureElement} data-index={entry.index}
        style={{position:"absolute",insetInline:"calc(var(--spacing) * 1)",top:entry.start}}>
        {renderRow(items[entry.index])}
      </div>):items.map(renderRow)}
    {tree.getState().dnd?.dragTarget && <TreeDragLine/>}
  </Tree>
}
function ElementPicker({parent,parentName,instances,insert,reusable,imageIssues,transport,open,setOpen}:{parent:string;parentName:string;instances?:AuthoredInstances;insert?:Insert;reusable:ReusableDesign[];imageIssues?:Record<string,string>;transport?:PresetTransport;open:boolean;setOpen:(open:boolean)=>void}) {
  const [saving,setSaving]=useState(false)
  const [failed,setFailed]=useState(false)
  const search=useRef<HTMLInputElement>(null)
  const dragged=useRef(false)
  const savingRef=useRef(false)
  useEffect(()=>{
    if(open){dragged.current=false;setFailed(false)}
  },[open])
  const eligible=eligiblePresets(parent,instances)
  const groups=[...new Set(eligible.map(id=>elementPresets[id].group))]
  const linked=reusable.flatMap(definition=>{
    if(definition.kind!=="button-caption" && definition.kind!=="caption" && definition.kind!=="image" && definition.kind!=="container")return []
    const preset:ElementPresetId=definition.kind==="button-caption"?definition.insertionPreset??"menu-text-button":definition.kind==="caption"?"text":definition.kind
    return eligible.includes(preset)?[{...definition,preset}]:[]
  })
  function resourceIssue(fields:object){
    for(const [field,value] of Object.entries(fields)){
      if(isImageResourceField(field) && typeof value==="string" && imageIssues?.[value])
        return value+" · "+imageIssues[value]
    }
  }
  async function add(preset:ElementPresetId,design?:string,mode?:"linked"|"copy",position?:{x:number;y:number}){
    if(!insert || savingRef.current || (!position && dragged.current))return
    savingRef.current=true
    setSaving(true);setFailed(false)
    try { if(await insert(preset,design,parent,mode,position))setOpen(false);else setFailed(true) }
    finally { savingRef.current=false;setSaving(false) }
  }
  function dragSource(preset:ElementPresetId,sharedDesign?:string,mode?:"linked"|"copy",disabled=false){
    return {
      draggable:!!insert && !!transport && !saving && !disabled,
      onPointerDown:()=>{dragged.current=false},
      onKeyDown:()=>{dragged.current=false},
      onDragStart:(event:React.DragEvent)=>{
        dragged.current=true
        if(!insert || savingRef.current || disabled || !transport?.start(event.dataTransfer,{
          parent,parentName,preset,sharedDesign,place:point=>void add(preset,sharedDesign,mode,point),
        }))event.preventDefault()
      },
      onDragEnd:()=>transport?.end(),
    }
  }
  return <Popover open={open} onOpenChange={next=>{
    if(saving)return
    if(!next)transport?.end()
    setOpen(next)
  }}>
    <Tooltip disableHoverablePopup>
      <TooltipTrigger render={<PopoverTrigger render={<Button variant="ghost" size="icon-sm"
        aria-label="Add Element" disabled={!insert || !eligible.length}/>}/>}>
        <Plus/>
      </TooltipTrigger>
      <TooltipContent>Add Element</TooltipContent>
    </Tooltip>
    <PopoverContent align="end" initialFocus={search} className="max-h-(--available-height) max-w-(--available-width) overflow-auto">
      <PopoverTitle>Add Element</PopoverTitle>
      <Command label="Search Element Types" loop onKeyDownCapture={event=>{
        if(event.key==="Enter" && !event.nativeEvent.isComposing)dragged.current=false
      }}>
        <CommandInput ref={search} placeholder="Search Element Types" disabled={saving}/>
        <CommandList label="Element types">
          <CommandEmpty><span role="status">No matching element types.</span></CommandEmpty>
          {groups.map(group=><CommandGroup key={group} heading={group}>
            {eligible.filter(id=>elementPresets[id].group===group).map(id=>{
              const preset=elementPresets[id]
              const Icon=rowIcons["visualDescriptor" in preset?preset.visualDescriptor:preset.label]
              const reason=resourceIssue(preset.defaults)
              return <CommandItem key={id} value={id} keywords={[preset.label,preset.type,group]}
                aria-label={preset.label} aria-description={reason} title={reason}
                {...dragSource(id,undefined,undefined,!!reason)} disabled={!insert || saving || !!reason} onSelect={()=>void add(id)}>
                <Icon aria-hidden="true"/><span>{preset.label}</span>{reason && <small>{reason}</small>}
              </CommandItem>
            })}
          </CommandGroup>)}
          {!!linked.length && <CommandGroup heading="Reusable">
            {linked.flatMap(({id,name,preset,placement,fields})=>{
              const incompatible=placement!==undefined && placement!==PlacementMode.Explicit
              return (["linked","copy"] as const).map(mode=>{
                const label=mode==="linked"?"Add linked "+name:"Add independent copy of "+name
                const defaults=elementPresets[preset].defaults
                const reason=incompatible?"Placed captions require Explicit placement.":
                  (mode==="linked"?resourceIssue(defaults):undefined)??resourceIssue({...defaults,...fields})
                const disabled=!insert || saving || !!reason
                return <CommandItem key={id+"/"+mode} value={id+"/"+mode} keywords={[label,elementPresets[preset].label,"Reusable"]}
                  aria-label={label} title={reason??label} aria-description={reason}
                  {...dragSource(preset,id,mode,disabled)} disabled={disabled} onSelect={()=>void add(preset,id,mode)}>
                  {mode==="linked"?<Link2 aria-hidden="true"/>:<Copy aria-hidden="true"/>}
                  <span className="truncate">{name}</span><span>{mode==="linked"?"Link":"Copy"}</span>{reason && <small>{reason}</small>}
                </CommandItem>
              })
            })}
          </CommandGroup>}
        </CommandList>
      </Command>
      {failed && <FieldError>Studio couldn’t add the element. Check Diagnostics and try again.</FieldError>}
    </PopoverContent>
  </Popover>
}

export function Elements({header,batch,setBatch,screens,hierarchy,revision,moveHierarchy,editor,instances,bindings,destination,pickerOpen,setPickerOpen,selected,select,navigate,rename,setLock,setVisible,insert,transport,duplicate,commands,manageShared,reusable,imageIssues,expansion}: EditorAccess & {
  expansion:ElementsExpansion
  rename?:Rename
  insert?:Insert
  transport?:PresetTransport
  reusable:ReusableDesign[]
  imageIssues?:Record<string,string>
  commands?:ElementCommands
  duplicate?:Duplicate
  instances?:AuthoredInstances
  bindings?:NavigationBindings
  manageShared?:(row:BrowserRow)=>void
  header:HTMLElement|null
  destination:string;pickerOpen:boolean;setPickerOpen:(open:boolean)=>void
  editor?:EditorProperties
  screens:MenuDocument[]; selected:string; select:(row:BrowserRow)=>void; navigate?:(row:BrowserRow)=>void
}) {
  const expanded=useSyncExternalStore(expansion.subscribe,expansion.getSnapshot)
  const [query,setQuery] = useState("")
  const region=useRef<HTMLDivElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const [viewport,setViewport]=useState<HTMLDivElement|null>(null)
  const revealRow=useRef<RevealRow|null>(null)
  const previousScroll=useRef(0)
  const revealOnReady=useRef(false)
  const owners=useMemo(()=>documentRows(screens,"",editor,instances,hierarchy),[screens,editor,instances,hierarchy])
  const full=useMemo(()=>withWorkflowHeadings(owners),[owners])
  const rows=useMemo(()=>query?withWorkflowHeadings(documentRows(screens,query,editor,instances,hierarchy)):full,[screens,query,editor,instances,hierarchy,full])
  useLayoutEffect(()=>{
    if(!authoredInstance(selected))return
    const reveal=requestAnimationFrame(()=>revealRow.current?.(selected,false))
    return ()=>cancelAnimationFrame(reveal)
  },[selected])
  function search(value:string){
    if(!query && value) previousScroll.current=viewport?.scrollTop??0
    setQuery(value)
  }
  function restoreViewport(){
    if(viewport) viewport.scrollTop=query?0:previousScroll.current
    if(revealOnReady.current){
      revealOnReady.current=false
      revealRow.current?.(selected,true)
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
    expansion.set(current=>[...new Set([...current,...ancestors])])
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
    </InputGroup></div>
    {header && createPortal(<ElementPicker parent={destination} parentName={full.get(destination)?.label??destination} open={pickerOpen} setOpen={setPickerOpen} transport={transport} instances={instances} reusable={reusable} imageIssues={imageIssues} insert={insert && !lockingOwner(destination,editor,hierarchy) ? (async (preset,design,parent,mode,position)=>{
      const added=await insert(preset,design,parent,mode,position)
      if(added)setQuery("")
      return added
    }):undefined}/>,header)}
    <ScrollArea viewportRef={setViewport} className="min-h-0 flex-1"><Rows viewport={viewport} revealRow={revealRow} screens={screens} batch={batch} setBatch={setBatch} key={query} hierarchy={hierarchy} revision={revision} moveHierarchy={moveHierarchy} rows={rows} owners={owners} selected={selected} select={select} bindings={bindings}
      expanded={expanded} setExpanded={expansion.set} navigate={navigate} rename={rename} editor={editor} setLock={setLock} setVisible={setVisible}
      duplicate={duplicate} commands={commands} manageShared={manageShared} searching={!!query} onReady={restoreViewport}/></ScrollArea>
  </div>
}
