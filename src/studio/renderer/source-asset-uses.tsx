import {useState} from "react"
import {Search} from "lucide-react"
import {Button} from "@/components/ui/button"

export function SourceAssetUses({uses}:{uses:string[]}){
  const [expanded,setExpanded]=useState(false)
  return <>
    <Button type="button" size="sm" variant="ghost" aria-expanded={expanded}
      onClick={()=>setExpanded(value=>!value)}><Search data-icon="inline-start" aria-hidden/>Find Uses</Button>
    {expanded && (uses.length?<ul aria-label="Source uses" className="grid gap-1">
      {uses.map(use=><li className="break-words" key={use}>{use}</li>)}
    </ul>:<p>No uses</p>)}
  </>
}
