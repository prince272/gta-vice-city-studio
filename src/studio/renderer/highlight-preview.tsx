import {Focus,Pause,Play,Timer,List,Shuffle} from "lucide-react"
import {useState} from "react"
import {
  DropdownMenuItem,DropdownMenuRadioGroup,DropdownMenuRadioItem,DropdownMenuSub,
  DropdownMenuSubContent,DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import {backdropPhases} from "../../core/menu-backdrop"
import {useMenuPreviewClock} from "./menu-preview-clock"

const initial={
  row:"",previous:"",
  phase:255,seed:0,run:null as object|null,tickAt:null as number|null,
}
type Preview=typeof initial

export function useHighlightPreview(identity:string,active:boolean,increment:number,threshold:number,
                                    entries:readonly {id:string;label:string}[],preferred?:string|null) {
  const [owned,setOwned]=useState<{identity:string;value:Preview}>()
  const available=(id:string)=>entries.some(entry=>entry.id===id)
  const fallback=entries.find(entry=>entry.id===preferred)?.id??entries[0]?.id??""
  function resolve(stored:Preview) {
    if(!available(stored.row))return {...initial,seed:stored.seed,row:fallback,previous:fallback}
    return available(stored.previous)?stored:{...stored,previous:stored.row,phase:255,run:null,tickAt:null}
  }
  const preview=resolve(owned?.identity===identity?owned.value:initial)
  function update(updatePreview:(current:Preview)=>Preview) {
    setOwned(current=>({identity,value:updatePreview(resolve(current?.identity===identity?current.value:initial))}))
  }
  useMenuPreviewClock(identity,active,preview.run,increment,threshold,20,(phase,tickAt)=>
    update(current=>current.run?{...current,phase,tickAt,run:phase===255?null:current.run}:current))
  function begin(row?:string){
    const tickAt=performance.now()
    update(current=>row===current.row?current:{
      ...current,row:row??current.row,previous:row?current.row:current.previous,phase:0,run:{},tickAt,
    })
  }
  return {
    preview,entries,
    select:begin,
    inspect:(phase:number)=>update(current=>({...current,phase,run:null,tickAt:null})),
    play:()=>begin(),
    pause:()=>update(current=>({...current,run:null})),
    resample:()=>update(current=>({...current,seed:(current.seed+1)>>>0,run:null,tickAt:null})),
  }
}

export function HighlightPreviewMenu({preview,entries,select,inspect,play,pause,resample}:ReturnType<typeof useHighlightPreview>) {
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger disabled={!entries.length}><Focus aria-hidden/>Selection Highlight</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><List aria-hidden/>Focused Entry</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={preview.row} onValueChange={select}>
            {entries.map(({id,label})=><DropdownMenuRadioItem key={id} value={id} closeOnClick><Focus aria-hidden/>{label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      {preview.run?<DropdownMenuItem onClick={pause}><Pause aria-hidden/>Pause Movement</DropdownMenuItem>:
        <DropdownMenuItem onClick={play}><Play aria-hidden/>Play Movement</DropdownMenuItem>}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><Timer aria-hidden/>Fixed Phase</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={preview.run?"":String(preview.phase)} onValueChange={value=>inspect(Number(value))}>
            {backdropPhases.map(({alpha,label})=><DropdownMenuRadioItem key={alpha} value={String(alpha)} closeOnClick>
              <Timer aria-hidden/>{label}
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onClick={resample}><Shuffle aria-hidden/>New Random Sample</DropdownMenuItem>
    </DropdownMenuSubContent>
  </DropdownMenuSub>
}
