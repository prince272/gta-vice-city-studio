import {useState} from "react"
import {
  DropdownMenuItem,DropdownMenuRadioGroup,DropdownMenuRadioItem,DropdownMenuSub,
  DropdownMenuSubContent,DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import {backdropPhases} from "../../core/menu-backdrop"
import {highlightEntries} from "../../core/menu-highlight"
import {useMenuPreviewClock} from "./menu-preview-clock"

const initial={
  row:highlightEntries[0].id,previous:highlightEntries[0].id,
  phase:255,seed:0,run:null as object|null,tickAt:null as number|null,
}
type Preview=typeof initial

export function useHighlightPreview(identity:string,active:boolean,increment:number,threshold:number) {
  const [owned,setOwned]=useState<{identity:string;value:Preview}>()
  const preview=owned?.identity===identity?owned.value:initial
  function update(updatePreview:(current:Preview)=>Preview) {
    setOwned(current=>({identity,value:updatePreview(current?.identity===identity?current.value:initial)}))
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
    preview,
    select:begin,
    inspect:(phase:number)=>update(current=>({...current,phase,run:null,tickAt:null})),
    play:()=>begin(),
    pause:()=>update(current=>({...current,run:null})),
    resample:()=>update(current=>({...current,seed:(current.seed+1)>>>0,run:null,tickAt:null})),
  }
}

export function HighlightPreviewMenu({preview,select,inspect,play,pause,resample}:ReturnType<typeof useHighlightPreview>) {
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger>Selection Highlight</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>Focused Entry</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={preview.row} onValueChange={select}>
            {highlightEntries.map(({id,label})=><DropdownMenuRadioItem key={id} value={id} closeOnClick>{label}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      {preview.run?<DropdownMenuItem onClick={pause}>Pause Movement</DropdownMenuItem>:
        <DropdownMenuItem onClick={play}>Play Movement</DropdownMenuItem>}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>Fixed Phase</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={preview.run?"":String(preview.phase)} onValueChange={value=>inspect(Number(value))}>
            {backdropPhases.map(({alpha,label})=><DropdownMenuRadioItem key={alpha} value={String(alpha)} closeOnClick>
              {label}
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onClick={resample}>New Random Sample</DropdownMenuItem>
    </DropdownMenuSubContent>
  </DropdownMenuSub>
}
