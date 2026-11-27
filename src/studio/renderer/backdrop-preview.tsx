import {Layers,Pause,Play,Timer,History,Shuffle,AppWindow} from "lucide-react"
import {useState} from "react"
import {
  DropdownMenuItem,DropdownMenuRadioGroup,DropdownMenuRadioItem,DropdownMenuSub,
  DropdownMenuSubContent,DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import {backdropPhases,backdropPreviousScreens} from "../../core/menu-backdrop"
import {useMenuPreviewClock} from "./menu-preview-clock"

const initialPreview={alpha:255,previous:0,seed:0,playing:false,tickAt:null as number|null}
type Preview=typeof initialPreview

export function useBackdropPreview(identity:string,active:boolean,increment:number,threshold:number) {
  const [owned,setOwned]=useState<{identity:string;value:Preview}>()
  const preview=owned?.identity===identity?owned.value:initialPreview
  useMenuPreviewClock(identity,active,preview.playing,increment,threshold,30,(alpha,tickAt)=>{
    setOwned(current=>current?.identity===identity && current.value.playing?
      {identity,value:{...current.value,alpha,tickAt,playing:alpha<255}}:current)
  })
  function update(changes:Partial<Preview>){
    setOwned(current=>({identity,value:{...(current?.identity===identity?current.value:initialPreview),...changes}}))
  }
  return {
    preview,
    inspect:(alpha:number)=>update({alpha,playing:false,tickAt:null}),
    previous:(previous:number)=>update({previous,playing:false,tickAt:null}),
    play:()=>update({alpha:0,playing:true,tickAt:performance.now()}),
    pause:()=>update({playing:false}),
    resample:()=>update({seed:(preview.seed+1)>>>0,playing:false}),
  }
}

export function BackdropPreviewMenu({preview,inspect,previous,play,pause,resample}:ReturnType<typeof useBackdropPreview>) {
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger><Layers aria-hidden/>Backdrop Transition</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      {preview.playing?
        <DropdownMenuItem onClick={pause}><Pause aria-hidden/>Pause Transition</DropdownMenuItem>:
        <DropdownMenuItem onClick={play}><Play aria-hidden/>Play Transition</DropdownMenuItem>}
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><Timer aria-hidden/>Fixed Phase</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={preview.playing?"":String(preview.alpha)} onValueChange={value=>inspect(Number(value))}>
            {backdropPhases.map(({alpha,label})=><DropdownMenuRadioItem key={alpha} value={String(alpha)} closeOnClick>
              <Timer aria-hidden/>{label}
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger><History aria-hidden/>Previous Screen</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={String(preview.previous)} onValueChange={value=>previous(Number(value))}>
            {backdropPreviousScreens.map(({value,label})=><DropdownMenuRadioItem key={value} value={String(value)} closeOnClick>
              <AppWindow aria-hidden/>{label}
            </DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuItem onClick={resample}><Shuffle aria-hidden/>New Random Sample</DropdownMenuItem>
    </DropdownMenuSubContent>
  </DropdownMenuSub>
}
