import {MousePointer2,MousePointerClick,LocateFixed,Keyboard,EyeOff} from "lucide-react"
import {
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"

const samples = [
  {id: "off", label: "Off",icon:EyeOff},
  {id: "pointer", label: "Follow Pointer",icon:MousePointerClick},
  {id: "fixed", label: "Fixed Pointer",icon:LocateFixed},
  {id: "keyboard", label: "Keyboard or Controller",icon:Keyboard},
] as const

export type CursorSample = (typeof samples)[number]["id"]

export function CursorPreviewMenu({sample, select}: {sample: CursorSample; select: (sample: CursorSample) => void}) {
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger><MousePointer2 aria-hidden/>Game Cursor</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      <DropdownMenuRadioGroup value={sample} onValueChange={id=>{
        const option = samples.find(sample=>sample.id===id)
        if(option) select(option.id)
      }}>
        {samples.map(({id,label,icon:Icon})=><DropdownMenuRadioItem key={id} value={id} closeOnClick><Icon aria-hidden/>{label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuSubContent>
  </DropdownMenuSub>
}
