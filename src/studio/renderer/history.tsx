import {useState} from "react"
import {Input} from "@/components/ui/input"
import {ScrollArea} from "@/components/ui/scroll-area"
import {authoredInstance,mainLogo,mainMenu,mainOptions,type AuthoredRevision} from "../../core/menu-document"
import {gamePromptStates,promptCaptionContext} from "../../core/standard-menu-preview"
import {formatStudioNumber} from "../../core/number-format"

const names:Record<string,string>={[mainLogo]:"Vice City Logo",[mainMenu]:"Main Menu",[mainOptions]:"Options",game:"Game"}
const fields:Record<string,string>={"layout.x":"X","layout.y":"Y","text.mode":"Text Mode","text.face":"Font Family","text.scaleX":"Horizontal Font Scale","text.size":"Font Size","core.name":"Rename","editor.lock":"Editor Locking","game.language":"Language",
  "layout.placement":"Placement","layout.sizing":"Sizing","layout.width":"Width","layout.height":"Height",
  "transform.rotation":"Rotation","transform.flipX":"Flip Horizontally","transform.flipY":"Flip Vertically",
  "editor.visible":"Editor Visibility","runtime.visible":"Runtime Visible","runtime.enabled":"Runtime Enabled","runtime.condition":"Condition",
  "focus.eligible":"Focusable","focus.order":"Focus Order","focus.initial":"Default Selection","focus.up":"Focus Up",
  "focus.down":"Focus Down","focus.left":"Focus Left","focus.right":"Focus Right"}
const commands:Record<string,string>={hierarchy:"Change Visual Order","order-selection":"Change Visual Order",move:"Move",resize:"Resize",insert:"Add Element",duplicate:"Duplicate",paste:"Paste",delete:"Delete Elements",behavior:"Change Action",
  "rotate-selection":"Rotate","resize-selection":"Resize",
  "image-import":"Import Image","image-replace":"Replace Image","image-delete":"Delete Image","image-restore":"Reset Asset to Original",
  "checkpoint":"Saved history checkpoint","shared-create":"Create Shared Design","shared-duplicate":"Duplicate Shared Design","shared-rename":"Rename Shared Design","shared-apply":"Apply Shared Design",
  "shared-detach":"Detach Shared Design","shared-set":"Edit Shared Design","shared-reset":"Reset Shared Design","shared-delete":"Delete Shared Design"}
export function History({authored}:{authored:AuthoredRevision|null}){
  const [query,setQuery]=useState("")
  if(!authored) return null
  const entries=authored.history.map((entry,index)=>{
    const count=new Set((entry.owners??[entry.element]).map(id=>promptCaptionContext(id)?.owner??id)).size
    const resource=promptCaptionContext(entry.element)
    const resourceName=resource?`${authored.editor?.[resource.owner]?.["core.name"]??"Quit Game Prompt"} · ${gamePromptStates.find(sample=>sample.id===resource.state)?.label??resource.key}`:undefined
    const selectionName=count>1?`${formatStudioNumber(count)} Elements`:undefined
    const change=entry.command==="reset"?(entry.resetTarget==="shared"?"Reset to Shared":
      count>1?"Reset "+entry.fields.map(field=>fields[field]??field).join(", ")+" to Each Baseline":
      authoredInstance(entry.element)?"Reset to Creation Defaults":"Reset to Original"):
      entry.command==="hierarchy" && entry.fields.includes("core.parent")?"Change Parent":commands[entry.command]??entry.fields.map(f=>fields[f]??f).join(", ")
    const name=selectionName??resourceName??authored.imageAssets[entry.element as keyof typeof authored.imageAssets]?.label??authored.sharedDesigns[entry.element]?.name??
      authored.editor?.[entry.element]?.["core.name"]??authored.instances[entry.element]?.name??names[entry.element]??entry.element
    return {...entry,index,label:`${name} · ${change}`}
  }).reverse().filter(entry=>entry.label.toLowerCase().includes(query.toLowerCase()))
  return <div className="flex h-full min-h-0 flex-col gap-1 px-3 py-1">
    <Input className="h-7 max-w-60 shrink-0" aria-label="Filter History" placeholder="Filter History" value={query} onChange={e=>setQuery(e.target.value)}/>
    <ScrollArea className="min-h-0 flex-1"><ol aria-label="Edit transactions">{entries.map(e=>
      <li key={e.index} data-applied={e.applied} data-revision={e.revision??undefined}
        className="flex flex-wrap items-center gap-x-3 border-b py-1 data-[applied=false]:text-muted-foreground">
        <span>{e.label}</span>{e.revision!=null && <span>Revision {formatStudioNumber(e.revision)}</span>}
        {e.time && <time dateTime={e.time}>{new Date(e.time).toLocaleTimeString()}</time>}
        {!e.applied && <span>Undone</span>}
      </li>)}</ol></ScrollArea>
  </div>
}
