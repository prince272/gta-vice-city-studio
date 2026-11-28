import {useState} from "react"
import {BookmarkPlus,RotateCcw,Trash2} from "lucide-react"
import {Input} from "@/components/ui/input"
import {Button} from "@/components/ui/button"
import {ScrollArea} from "@/components/ui/scroll-area"
import {authoredInstance,type AuthoredRevision,type BrowserRow,type EditCommand} from "../../core/menu-document"
import {promptCaptionContext} from "../../core/standard-menu-preview"
import {formatStudioNumber} from "../../core/number-format"

const fields:Record<string,string>={"layout.x":"X","layout.y":"Y","text.mode":"Text Mode","text.face":"Font Family","text.scaleX":"Horizontal Font Scale","text.size":"Font Size","core.name":"Rename","editor.lock":"Editor Locking","game.language":"Language",
  "layout.placement":"Placement","layout.sizing":"Sizing","layout.width":"Width","layout.height":"Height",
  "layout.gap":"Gap","layout.wrap":"Wrap","layout.wrapGap":"Wrap Gap",
  "layout.constraintX":"Horizontal Constraint","layout.constraintY":"Vertical Constraint",
  "transform.rotation":"Rotation","transform.flipX":"Flip Horizontally","transform.flipY":"Flip Vertically",
  "editor.visible":"Editor Visibility","runtime.visible":"Runtime Visible","runtime.enabled":"Runtime Enabled","runtime.condition":"Condition",
  "focus.eligible":"Focusable","focus.order":"Focus Order","focus.initial":"Default Selection","focus.up":"Focus Up",
  "focus.down":"Focus Down","focus.left":"Focus Left","focus.right":"Focus Right"}
const commands:Record<string,string>={hierarchy:"Change Visual Order","order-selection":"Change Visual Order",move:"Move",resize:"Resize",insert:"Add Element",duplicate:"Duplicate",paste:"Paste",delete:"Delete Elements",behavior:"Change Action",
  "rotate-selection":"Rotate","resize-selection":"Resize","reset-constraints":"Reset Constraints",
  "image-import":"Import Image","image-replace":"Replace Image","image-delete":"Delete Image","image-restore":"Reset Asset to Original",
  "checkpoint":"Saved history checkpoint","shared-create":"Create Shared Design","shared-duplicate":"Duplicate Shared Design","shared-rename":"Rename Shared Design","shared-apply":"Apply Shared Design",
  "shared-detach":"Detach Shared Design","shared-set":"Edit Shared Design","shared-reset":"Reset Shared Design","shared-delete":"Delete Shared Design"}

function comparisonValue(value:unknown):string{
  if(typeof value==="number")return formatStudioNumber(value)
  if(Array.isArray(value))return "["+value.map(comparisonValue).join(", ")+"]"
  if(value!==null && typeof value==="object")return Object.entries(value).map(([key,child])=>key+" = "+comparisonValue(child)).join(", ")
  return JSON.stringify(value)??""
}
export function History({authored,owners,edit,disabled,inventoryHash}:{authored:AuthoredRevision|null;owners:ReadonlyMap<string,BrowserRow>;inventoryHash:string;
  edit:(command:EditCommand)=>Promise<boolean>;disabled:boolean}){
  const [query,setQuery]=useState("")
  const [draft,setDraft]=useState("")
  const [selected,setSelected]=useState("")
  const [working,setWorking]=useState(false)
  if(!authored) return null
  const points=authored.checkpoints??[]
  const point=points.find(item=>item.name===selected)
  const revision=authored.revision
  async function change(command:"checkpoint-create"|"checkpoint-remove"|"checkpoint-rollback"){
    setWorking(true)
    try {
      const name=command==="checkpoint-create"?draft.trim():selected
      if(await edit({command,name,expectedRevision:revision})){
        if(command==="checkpoint-create"){setDraft("");setSelected(name)}
        if(command==="checkpoint-remove")setSelected("")
      }
    } finally {setWorking(false)}
  }
  const entries=authored.history.map((entry,index)=>{
    const count=new Set((entry.owners??[entry.element]).map(id=>promptCaptionContext(id)?.owner??id)).size
    const resource=promptCaptionContext(entry.element)
    const resourceName=resource?`${owners.get(resource.owner)?.label??resource.owner} · ${resource.label}`:undefined
    const selectionName=count>1?`${formatStudioNumber(count)} Elements`:undefined
    const change=entry.command==="reset"?(entry.resetTarget==="shared"?"Reset to Shared":
      count>1?"Reset "+entry.fields.map(field=>fields[field]??field).join(", ")+" to Each Baseline":
      authoredInstance(entry.element)?"Reset to Creation Defaults":"Reset to Original"):
      entry.command==="hierarchy" && entry.fields.includes("core.parent")?"Change Parent":commands[entry.command]??entry.fields.map(f=>fields[f]??f).join(", ")
    const name=selectionName??resourceName??authored.imageAssets[entry.element as keyof typeof authored.imageAssets]?.label??authored.sharedDesigns[entry.element]?.name??
      owners.get(entry.element)?.label??authored.editor?.[entry.element]?.["core.name"]??authored.instances[entry.element]?.name??(entry.element==="game"?"Game":entry.element)
    return {...entry,index,label:entry.command==="checkpoint-rollback"?`Restore checkpoint · ${entry.element}`:`${name} · ${change}`}
  }).reverse().filter(entry=>entry.label.toLowerCase().includes(query.toLowerCase()))
  return <div className="flex h-full min-h-0 flex-col gap-1 px-3 py-1">
    <Input className="h-7 max-w-60 shrink-0" aria-label="Filter History" placeholder="Filter History" value={query} onChange={e=>setQuery(e.target.value)}/>
    <ScrollArea className="min-h-0 flex-1"><details>
      <summary>Revision details</summary>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 py-1">
        <dt>Installation baseline</dt><dd className="break-all">{authored.baselineIdentity}</dd>
        <dt>Resources at connection</dt><dd className="break-all">{inventoryHash}</dd>
        <dt>Persisted design</dt><dd className="break-all">Revision {revision} · {authored.designIdentity}</dd>
        <dt>Game-facing design</dt><dd>Revision {authored.runtimeRevision}</dd>
        <dt>Published game resources</dt><dd>No publication receipt available</dd>
        <dt>Runtime accepted</dt><dd>No acceptance receipt available</dd>
        <dt>Verified through Play Game</dt><dd>No gameplay receipt available</dd>
      </dl>
    </details><details>
      <summary>Named checkpoints</summary>
      <div className="flex flex-wrap items-center gap-2 py-1">
        <Input aria-label="Checkpoint name" className="h-7 max-w-52" placeholder="Checkpoint name" maxLength={128} value={draft}
          onChange={event=>setDraft(event.target.value)}/>
        <Button size="sm" variant="outline" disabled={disabled||working||!draft.trim()} onClick={()=>void change("checkpoint-create")}>
          <BookmarkPlus data-icon="inline-start" aria-hidden/>Create checkpoint
        </Button>
      </div>
      {points.length>0 && <select aria-label="Compare checkpoint" value={point?.name??""} onChange={event=>setSelected(event.target.value)}>
        <option value="">Compare with current design…</option>
        {points.map(item=><option key={item.name} value={item.name}>{item.name} · Revision {item.revision}</option>)}
      </select>}
      {point && <div className="space-y-1 py-1">
        {point.changes.length===0?<p>Matches the current design.</p>:point.changes.map(item=><details key={item.scope+"/"+item.owner}>
          <summary>{owners.get(item.owner)?.label??item.owner} · {item.scope}</summary>
          <ul>{item.fields.map(field=><li key={field.field} className="break-all">{fields[field.field]??field.field} ·{" "}
            {field.hadCheckpoint?comparisonValue(field.checkpoint):"Absent"} → {field.hasCurrent?comparisonValue(field.current):"Absent"}
          </li>)}</ul>
        </details>)}
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" disabled={disabled||working||!point.changes.length} onClick={()=>void change("checkpoint-rollback")}>
            <RotateCcw data-icon="inline-start" aria-hidden/>Restore checkpoint
          </Button>
          <Button size="sm" variant="ghost" disabled={disabled||working} onClick={()=>void change("checkpoint-remove")}>
            <Trash2 data-icon="inline-start" aria-hidden/>Remove checkpoint
          </Button>
        </div>
      </div>}
    </details><ol aria-label="Edit transactions">{entries.map(e=>
      <li key={e.index} data-applied={e.applied} data-revision={e.revision??undefined}
        className="flex flex-wrap items-center gap-x-3 border-b py-1 data-[applied=false]:text-muted-foreground">
        <span>{e.label}</span>{e.revision!=null && <span>Revision {formatStudioNumber(e.revision)}</span>}
        {e.time && <time dateTime={e.time}>{new Date(e.time).toLocaleTimeString()}</time>}
        {!e.applied && <span>Undone</span>}
      </li>)}</ol></ScrollArea>
  </div>
}
