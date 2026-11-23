import {
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"

const samples = [
  {id: "off", label: "Off"},
  {id: "pointer", label: "Follow Pointer"},
  {id: "fixed", label: "Fixed Pointer"},
  {id: "keyboard", label: "Keyboard or Controller"},
] as const

export type CursorSample = (typeof samples)[number]["id"]

export function CursorPreviewMenu({sample, select}: {sample: CursorSample; select: (sample: CursorSample) => void}) {
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger>Game Cursor</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      <DropdownMenuRadioGroup value={sample} onValueChange={id=>{
        const option = samples.find(sample=>sample.id===id)
        if(option) select(option.id)
      }}>
        {samples.map(({id,label})=><DropdownMenuRadioItem key={id} value={id} closeOnClick>{label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuSubContent>
  </DropdownMenuSub>
}
