import {Gamepad2,Keyboard,Mouse,MousePointer2,RotateCcw} from "lucide-react"
import {DropdownMenuCheckboxItem,DropdownMenuItem,DropdownMenuRadioGroup,DropdownMenuRadioItem,
  DropdownMenuSub,DropdownMenuSubContent,DropdownMenuSubTrigger} from "@/components/ui/dropdown-menu"
import {applyKeyboardInput,captureSamples,defaultKeyboardSample,keyboardAction,keyboardInputSamples,keyboardWaiting,
  keyboardWritable,showKeyboardCapture,type CaptureSample,type ControlLayout,type KeyboardSample} from "../../core/keyboard-controls"

export function KeyboardSampleMenu({sample,mode,interacting,interact,change}:{
  sample:KeyboardSample;mode:ControlLayout;interacting:boolean;interact:(value:boolean)=>void;change:(value:KeyboardSample)=>void
}){
  const writable=!sample.back && keyboardWritable(keyboardAction(sample.row,sample.column,mode))
  return <>
    <DropdownMenuSub><DropdownMenuSubTrigger disabled={!writable}><Keyboard aria-hidden/>Capture Sample</DropdownMenuSubTrigger>
      <DropdownMenuSubContent><DropdownMenuRadioGroup value={sample.capture}
        onValueChange={value=>change(showKeyboardCapture(sample,mode,value as CaptureSample))}>
        {Object.entries(captureSamples).map(([id,label])=><DropdownMenuRadioItem key={id} value={id} closeOnClick>{label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup></DropdownMenuSubContent>
    </DropdownMenuSub>
    <DropdownMenuSub><DropdownMenuSubTrigger disabled={!writable || !keyboardWaiting(sample)}><Keyboard aria-hidden/>Sample Input</DropdownMenuSubTrigger>
      <DropdownMenuSubContent>{keyboardInputSamples.map(input=>{
        const Icon=input.slot==="JOYSTICK"?Gamepad2:input.slot==="MOUSE"?Mouse:Keyboard
        return <DropdownMenuItem key={input.id} disabled={input.slot==="JOYSTICK" && !sample.joystick}
          onClick={()=>change(applyKeyboardInput(sample,mode,input))}><Icon aria-hidden/>{input.label}</DropdownMenuItem>
      })}</DropdownMenuSubContent>
    </DropdownMenuSub>
    <DropdownMenuCheckboxItem checked={sample.joystick} closeOnClick onCheckedChange={joystick=>change({...sample,joystick})}>
      <Gamepad2 aria-hidden/>16-Button Joystick Sample</DropdownMenuCheckboxItem>
    <DropdownMenuCheckboxItem checked={interacting} closeOnClick onCheckedChange={interact}>
      <MousePointer2 aria-hidden/>Interaction Preview</DropdownMenuCheckboxItem>
    <DropdownMenuItem disabled={!Object.keys(sample.bindings).length}
      onClick={()=>change({...sample,bindings:defaultKeyboardSample.bindings,capture:"selected"})}><RotateCcw aria-hidden/>Restore Sample Bindings</DropdownMenuItem>
  </>
}
