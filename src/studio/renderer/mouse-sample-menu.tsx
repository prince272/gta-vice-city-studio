import {Mouse,Plus,Minus,RotateCcw,Gamepad2} from "lucide-react"
import names from "../../../resources/catalogue/menu-entry-names.json"
import {DropdownMenuCheckboxItem,DropdownMenuGroup,DropdownMenuItem,DropdownMenuLabel,DropdownMenuSeparator,
  DropdownMenuSub,DropdownMenuSubContent,DropdownMenuSubTrigger} from "@/components/ui/dropdown-menu"
import {mouseSetting,mouseValue,sensitivityRange,stepMouseSample,toggleMouseSample,type MouseSample} from "../../core/mouse-settings"
import {formatStudioNumber} from "../../core/number-format"
import type {MenuEntry} from "../../core/menu-document"

export function MouseSampleMenu({entries,sample,change,restore}:{entries:readonly MenuEntry[];sample:MouseSample;change:(value:MouseSample)=>void;restore:()=>void}){
  return <DropdownMenuSub><DropdownMenuSubTrigger><Mouse aria-hidden/>Mouse Settings Sample</DropdownMenuSubTrigger><DropdownMenuSubContent>
    <DropdownMenuGroup><DropdownMenuLabel>Mouse Sensitivity · {formatStudioNumber(sample.horizontal*20000)}%</DropdownMenuLabel>
      <DropdownMenuItem closeOnClick={false} disabled={sample.horizontal<=sensitivityRange.min}
        onClick={()=>change(stepMouseSample(sample,-1))}><Minus aria-hidden/>Decrease Sensitivity</DropdownMenuItem>
      <DropdownMenuItem closeOnClick={false} disabled={sample.horizontal>=sensitivityRange.max}
        onClick={()=>change(stepMouseSample(sample,1))}><Plus aria-hidden/>Increase Sensitivity</DropdownMenuItem>
    </DropdownMenuGroup>
    <DropdownMenuSeparator/>
    {entries.map(entry=>{
      const value=mouseValue(entry,sample)
      if(value===undefined)return null
      return <DropdownMenuCheckboxItem key={entry.id} checked={value} closeOnClick={false}
        disabled={sample.classic && mouseSetting(entry)?.id==="setting.mouseSteering"}
        onCheckedChange={()=>change(toggleMouseSample(entry,sample))}><Mouse aria-hidden/>{names[entry.captionKey as keyof typeof names]}</DropdownMenuCheckboxItem>
    })}
    <DropdownMenuSeparator/>
    <DropdownMenuCheckboxItem checked={sample.classic} closeOnClick={false}
      onCheckedChange={classic=>change({...sample,classic})}><Gamepad2 aria-hidden/>Classic Controls</DropdownMenuCheckboxItem>
    <DropdownMenuItem onClick={restore}>
      <RotateCcw aria-hidden/>Sample Controller Defaults</DropdownMenuItem>
  </DropdownMenuSubContent></DropdownMenuSub>
}
