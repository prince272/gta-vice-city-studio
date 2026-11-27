import layout from "../../resources/catalogue/file-slot-layout.json" with {type:"json"}
import type {MenuEntry} from "./menu-document"

export const slotLayout=layout
export const slotScreen=(screen:string)=>layout.screens.includes(screen)
export const slotPanel=(screen:string)=>screen+"/slot-panel"
export function physicalSlot(entry:MenuEntry|undefined){
  const value=entry?.saveSlotValue
  return value!==undefined && value>=2 && value<=9?value-2:undefined
}
export const slotSamples=[{id:"empty",label:"Empty Slot"},{id:"occupied",label:"Occupied Slot"},{id:"corrupt",label:"Corrupt Slot"}] as const
export function slotSample(state:string|undefined,index:number,dictionary:Readonly<Record<string,string>>,english:Readonly<Record<string,string>>){
  const text=(key:string)=>dictionary[key]??english[key]??""
  const fallback=text("FEM_SL"+(index+1))
  if(state==="occupied")return {status:"Occupied",name:text("JOB_5"),date:`05 ${text("JAN")} 2003 14:07:09`,fallback}
  return {status:state==="corrupt"?"Corrupt":"Empty",name:state==="corrupt"?text("FEC_SLC").replace(/~1~/g,String(index+1)):"",date:"",fallback}
}
export function slotPanelPoints(values:Record<string,number>|undefined){
  const value=(key:keyof typeof layout.fields)=>values?.[key]??layout.fields[key].original
  return ([1,2,4,3] as const).map(n=>({x:value(`sp.slot.panel.p${n}.x`),y:value(`sp.slot.panel.p${n}.y`)}))
}
export function validSlotPanel(values:Record<string,number>){
  const points=slotPanelPoints(values)
  return points.every((a,i)=>{
    const b=points[(i+1)%4],c=points[(i+2)%4]
    return (b.x-a.x)*(c.y-b.y)>(b.y-a.y)*(c.x-b.x)
  })
}
