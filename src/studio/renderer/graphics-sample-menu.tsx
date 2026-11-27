import {Gamepad2,Monitor,RotateCcw} from "lucide-react"
import {DropdownMenuCheckboxItem,DropdownMenuItem,DropdownMenuLabel,DropdownMenuRadioGroup,DropdownMenuRadioItem,
  DropdownMenuSeparator,DropdownMenuSub,DropdownMenuSubContent,DropdownMenuSubTrigger} from "@/components/ui/dropdown-menu"
import {resetGraphicsSample,setGraphicsCapabilities,type GraphicsSample} from "../../core/graphics-settings"

export function GraphicsSampleMenu({sample,change}:{sample:GraphicsSample;change:(sample:GraphicsSample)=>void}){
  return <DropdownMenuSub><DropdownMenuSubTrigger><Monitor aria-hidden/>Graphics Setup Sample</DropdownMenuSubTrigger>
    <DropdownMenuSubContent>
      <DropdownMenuCheckboxItem checked={sample.loaded} closeOnClick={false}
        onCheckedChange={loaded=>change(setGraphicsCapabilities(sample,loaded,sample.maxSamples))}><Gamepad2 aria-hidden/>Game Loaded</DropdownMenuCheckboxItem>
      <DropdownMenuSeparator/>
      <DropdownMenuRadioGroup value={String(sample.maxSamples)}
        onValueChange={value=>change(setGraphicsCapabilities(sample,sample.loaded,Number(value)))}>
        <DropdownMenuLabel>Sample Device MSAA Limit</DropdownMenuLabel>
        {[1,2,4,8,16].map(max=><DropdownMenuRadioItem key={max} value={String(max)} closeOnClick={false}>
          {max===1?"1 Sample":max+" Samples"}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator/>
      <DropdownMenuItem onClick={()=>change(resetGraphicsSample(sample))}><RotateCcw aria-hidden/>Sample Graphics Defaults</DropdownMenuItem>
    </DropdownMenuSubContent></DropdownMenuSub>
}
