import {useState} from "react"
import {Input} from "@/components/ui/input"
import {ScrollArea} from "@/components/ui/scroll-area"
import {mainLogo,mainOptions,type AuthoredRevision} from "../../core/menu-document"
import {formatStudioNumber} from "../../core/number-format"

const names:Record<string,string>={[mainLogo]:"Vice City Logo",[mainOptions]:"Options"}
const fields:Record<string,string>={"layout.x":"X","layout.y":"Y","text.scaleX":"Horizontal Font Scale","core.name":"Rename","editor.lock":"Editor Locking"}
export function History({authored}:{authored:AuthoredRevision|null}){
  const [query,setQuery]=useState("")
  if(!authored) return null
  const entries=authored.history.map((entry,index)=>{
    const change=entry.command==="reset"?"Reset to Original":entry.command==="move"?"Move":entry.fields.map(f=>fields[f]??f).join(", ")
    return {...entry,index,label:`${names[entry.element]??entry.element} · ${change}`}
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
