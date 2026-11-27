import type {ComponentType} from "react"
import {Slider} from "@base-ui/react/slider"
import {Switch} from "@/components/ui/switch"
import {Button} from "@/components/ui/button"
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from "@/components/ui/select"
import type {MenuEntry} from "../../core/menu-document"
import {defaultDisplaySample,displaySetting,stepDisplaySample,type DisplaySample} from "../../core/display-settings"
import {audioProgress,audioSetting,audioValue,excludedProvider,stepAudioSample,type AudioSample} from "../../core/audio-settings"
import {formatStudioNumber} from "../../core/number-format"

export type SettingNumberProps={id:string;label:string;value:number;min:number;max:number;integer:boolean;step:number;commit:(value:number)=>void;disabled?:boolean}
type SampleEditor<Sample>={sample:Sample;change:(sample:Sample)=>void;text:(key:string,entry?:MenuEntry)=>string}
export type DisplaySampleEditor=SampleEditor<DisplaySample>
export type AudioSampleEditor=SampleEditor<AudioSample> & {offset:number}
type SampleControl={entry:MenuEntry;NumberControl:ComponentType<SettingNumberProps>}

function SettingSlider({NumberControl,adjust,...props}:SettingNumberProps & Pick<SampleControl,"NumberControl"> & {adjust:(direction:1|-1)=>void}){
  const {id,label,value,min,max,integer,commit,disabled}=props
  return <div data-property-id={id} className="property-row">
    <NumberControl {...props}/>
    <Slider.Root value={value} min={min} max={max} step={integer?1:0.0001} disabled={disabled} onValueChange={commit}>
      <Slider.Control className="flex h-5 w-full touch-none items-center">
        <Slider.Track className="relative h-1 w-full rounded-full bg-muted"><Slider.Indicator className="absolute h-full rounded-full bg-primary"/>
          <Slider.Thumb aria-label={label+" Sample Slider"} getAriaValueText={()=>formatStudioNumber(value)}
            className="size-3 rounded-full border border-primary bg-background focus-visible:outline"
            onKeyDown={event=>{
              if(!["ArrowLeft","ArrowRight","ArrowDown","ArrowUp"].includes(event.key))return
              event.preventDefault();event.stopPropagation()
              adjust(event.key==="ArrowLeft" || event.key==="ArrowDown"?-1:1)
            }}/>
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  </div>
}
function SettingSwitch({id,label,status,value,change}:{id:string;label:string;status:string;value:boolean;change:(checked:boolean)=>void}){
  return <label className="property-row property-boolean" data-property-id={id}>
    <span className="property-boolean-label"><span>Sample Value</span><span className="property-boolean-status">{status}</span></span>
    <span className="property-value-action"><Switch checked={value} aria-label={label+" Sample Value"} onCheckedChange={change}/></span>
  </label>
}
function SettingChoice({id,value,items,label,change,disabled,caption="Sample Value"}:{id:string;value:number;items:{value:number;label:string}[];label:string;change:(next:number)=>void;disabled?:boolean;caption?:string}){
  return <div className="property-row" data-property-id={id}><span>{caption}</span>
    <Select items={items} value={value} disabled={disabled} onValueChange={next=>{if(next!==null)change(next)}}>
      <SelectTrigger aria-label={caption==="Sample Value"?label+" Sample Value":caption}><SelectValue/></SelectTrigger><SelectContent>
        {items.map(item=><SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
      </SelectContent></Select></div>
}
export function DisplaySampleControl({entry,sample,change,text,NumberControl}:SampleControl & DisplaySampleEditor){
  const row=displaySetting(entry)
  if(row?.key==="FET_DEF")return <Button variant="outline" size="sm" onClick={()=>change(defaultDisplaySample)}>Restore Display Sample</Button>
  if(!row?.id)return null
  const {id,choices,min,max}=row,value=sample[id],label=text(entry.captionKey)
  const setValue=(value:number)=>change({...sample,[id]:value})
  if(row.type==="Toggle" && choices)return <SettingSwitch id={id} label={label} status={text(choices[value],entry)} value={!!value} change={next=>setValue(Number(next))}/>
  if(choices)return <SettingChoice id={id} label={label} value={value} items={choices.map((key,i)=>({value:i,label:text(key,entry)}))} change={setValue}/>
  if(min===undefined || max===undefined)return null
  return <SettingSlider NumberControl={NumberControl} id={id} label={label} value={value} min={min} max={max} integer={id==="setting.brightness"}
    step={(max-min)/16} commit={setValue} adjust={direction=>change(stepDisplaySample(entry,sample,direction))}/>
}

export function AudioSampleControl({entry,sample,change,text,NumberControl}:SampleControl & AudioSampleEditor){
  const row=audioSetting(entry)
  const adjust=(input:"select"|1|-1)=>change(stepAudioSample(entry,sample,input,performance.now()))
  if(row?.key==="FET_DEF")return <Button variant="outline" size="sm" onClick={()=>adjust("select")}>Restore Audio Sample</Button>
  if(!row?.id)return null
  const id=row.id,value=sample.values[id],label=text(entry.captionKey),source=audioValue(entry,sample)
  const setValue=(next:number)=>change({...sample,values:{...sample.values,[id]:next}})
  if(row.type==="Slider"){
    if(audioProgress(entry,sample)===undefined)return <dl className="property-row" data-property-id={id}><dt>Sample Value</dt><dd>{text(source?.key??"FEA_NAH",entry)}</dd></dl>
    return <SettingSlider NumberControl={NumberControl} id={id} label={label} value={value} min={0} max={65} step={4} integer commit={setValue} adjust={adjust}/>
  }
  if(row.type==="Toggle" && row.choices)return <SettingSwitch id={id} label={label} status={text(row.choices[value],entry)} value={!!value} change={next=>setValue(Number(next))}/>
  if(!sample.hardware && (entry.slot===3 || entry.slot===4))return <dl className="property-row" data-property-id={id}><dt>Sample Value</dt><dd>{text("FEA_NAH",entry)}</dd></dl>
  if(entry.slot===3){
    const items=[{value:-1,label:text("FEA_ADP",entry)},...sample.providers.map((name,i)=>({value:i,label:name})).filter(({label})=>!excludedProvider(label))]
    return <><SettingChoice id={id} label={label} value={sample.pending} items={items}
      change={pending=>change({...sample,pending,helper:pending===sample.provider?undefined:"apply"})}/>
      <Button size="sm" variant="outline" disabled={sample.pending===sample.provider} onClick={()=>adjust("select")}>Apply Device Sample</Button></>
  }
  const choices=row.choices
  if(!choices)return null
  const isRadio=id==="setting.radioStation"
  const items=choices.slice(0,isRadio && !sample.mp3?9:choices.length).map((key,i)=>({value:i,label:text(key,entry)}))
  return <SettingChoice id={id} label={label} caption={isRadio?"Preview Station":undefined} value={value} items={items} disabled={isRadio && sample.radioStarted!==undefined}
    change={next=>{if(isRadio && next!==value)change({...sample,values:{...sample.values,[id]:next},radioStarted:performance.now(),
      direction:(next-value+items.length)%items.length<=(value-next+items.length)%items.length?1:-1});else setValue(next)}}/>
}
