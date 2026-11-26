import {useState} from "react"
import {Accordion,AccordionContent,AccordionItem,AccordionTrigger} from "@/components/ui/accordion"
import {Button} from "@/components/ui/button"
import {DropdownMenuContent,DropdownMenuGroup,DropdownMenuItem,DropdownMenuTrigger} from "@/components/ui/dropdown-menu"
import {PropertyRestoreMenu} from "./property-label"
import {RotateCcw} from "lucide-react"
import {PropertyColour} from "./property-colour"
import {colourHex,type AppearanceField,type AppearanceSample,type Rgba8} from "../../core/menu-appearance"
import {formatStudioNumber} from "../../core/number-format"
import type {AuthoredRevision,ColourMembers} from "../../core/menu-document"
import appearance from "../../../resources/catalogue/main-menu-appearance.json"

export type ColourGroup={value:Rgba8;members:ColourMembers;labels:string[];count:number;canReset:boolean;canResetShared:boolean;created:number;local:boolean}
export type SelectionPaint={
  groups:(sample:AppearanceSample,query:string)=>ColourGroup[]
  preview:(members:ColourMembers,value:Rgba8|null)=>void
  apply:(sample:AppearanceSample,group:ColourGroup,change:{value:Rgba8}|{resetTarget:"baseline"|"shared"})=>void
  drafts:Record<string,string>;remember:(field:string,text?:string)=>void
}
const names:Record<string,string>={
  ...appearance.imageGeometry.sharedFields,
  "text.color":"Text Colour","text.backgroundColor":"Text Background Colour","text.shadowColor":"Shadow Colour",
  "text.outlineColor":"Outline Colour","header.passColor":"Shadow Pass Colour",
  ...Object.fromEntries(Object.entries(appearance.backdrop.colours).map(([field,info])=>[field,info.label])),
  "sp.highlight.fill":"Selection Fill",
  "surface.shadowColor":"Shadow Colour","sp.cursor.tint":"Cursor Tint","sp.cursor.shadow":"Shadow Tint",
  ...Object.fromEntries(appearance.frames.corners.map(corner=>["color."+corner.id,corner.label+" Colour"])),
}
export function groupedColours(authored:AuthoredRevision,owners:string[],ownerName:(id:string)=>string,
                                sample:AppearanceSample,query:string,definitionScope=false){
  const groups=new Map<string,ColourGroup>()
  for(const owner of owners){
    const local=authored.appearanceOverrides[owner]??{},pinned=authored.sharedBaseline[owner]??[]
    const definition=definitionScope?authored.sharedDesigns[owner]:undefined
    const samples=definition?authored.sharedPaints[owner]:authored.selectionPaints[owner]
    for(const [id,value] of Object.entries(samples?.[sample]??{})){
      const field=id as AppearanceField,hex=colourHex(value)
      const group=groups.get(hex)??{value,members:{},labels:[],count:0,canReset:false,canResetShared:true,created:0,local:false} as ColourGroup
      const base=id.replace(/^state\.[^.]+\./,"")
      const state=sample==="normal"?"":(appearance.states.find(item=>item.id===sample)?.label??sample)+" "
      group.labels.push(ownerName(owner)+" · "+state+(names[base]??base))
      const fields=group.members[owner]??=[]
      fields.push(field)
      group.count++
      if(definition){
        group.created++
        group.canResetShared=false
        const current=definition.fields as Record<string,unknown>,baseline=definition.baseline as Record<string,unknown>
        group.local ||= JSON.stringify(current[field])!==JSON.stringify(baseline[field])
        group.canReset=group.local
        groups.set(hex,group)
        continue
      }
      if(authored.instances[owner])group.created++
      const overridden=Object.hasOwn(local,field) || pinned.includes(field)
      group.local ||= overridden
      group.canReset ||= overridden || Object.hasOwn(authored.sharedInherited[owner]??{},field)
      group.canResetShared &&= !!authored.sharedLinks[owner]
      groups.set(hex,group)
    }
  }
  const needle=query.trim().toLowerCase()
  return [...groups.values()].filter(group=>["Selection Colours",colourHex(group.value),...group.labels,
    ...Object.values(group.members).flat()].some(name=>name.toLowerCase().includes(needle)))
}
export function SelectionColourRows({groups,paint,sample,disabled}:{groups:ColourGroup[];paint:SelectionPaint;sample:AppearanceSample;disabled:boolean}){
  const [expanded,setExpanded]=useState<string[]>([])
  return <Accordion multiple value={expanded} onValueChange={setExpanded}>{groups.map(group=>{
    const hex=colourHex(group.value),display=hex.slice(0,7).toUpperCase(),alpha=formatStudioNumber(group.value[3]*100/255)+"%"
    const name=display+" at "+alpha,field="selectionColour."+sample+"."+hex.slice(1)
    const replace=(value:Rgba8)=>paint.apply(sample,group,{value})
    const reset=group.canReset && <PropertyRestoreMenu modified={group.local}>
      <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" disabled={disabled} aria-label={"Reset "+name}/>}>
        <RotateCcw/></DropdownMenuTrigger>
      <DropdownMenuContent data-property-options=""><DropdownMenuGroup>
        <DropdownMenuItem onClick={()=>paint.apply(sample,group,{resetTarget:"baseline"})}>Reset to {group.created===0?"Original":group.created===group.count?"Creation Defaults":"Each Baseline"}</DropdownMenuItem>
        {group.canResetShared && <DropdownMenuItem disabled={!group.local} onClick={()=>paint.apply(sample,group,{resetTarget:"shared"})}>Reset to Shared</DropdownMenuItem>}
      </DropdownMenuGroup></DropdownMenuContent>
    </PropertyRestoreMenu>
    return <AccordionItem key={hex} value={hex}>
      <AccordionTrigger className="selection-colour-summary" data-modified={group.local} aria-description={group.local?"Modified":undefined} aria-label={name+", "+group.count+(group.count===1?" field":" fields")}>
        <span aria-hidden="true" className="property-summary-swatch" style={{backgroundColor:hex}}/>
        <span data-colour-value>{display}</span><span data-colour-value>{alpha}</span><span>{group.count}</span>
      </AccordionTrigger>
      <AccordionContent>
        <ul aria-label={"Fields using "+name} className="text-xs">{group.labels.map((label,index)=><li key={index}>{label}</li>)}</ul>
        <PropertyColour field={field} label="Replace Colour" value={group.value} origin={group.count+(group.count===1?" field":" fields")}
          disabled={disabled} reset={reset} drafts={paint.drafts} setDraft={paint.remember} commit={replace}
          preview={value=>paint.preview(group.members,value)}/>
      </AccordionContent>
    </AccordionItem>
  })}</Accordion>
}
