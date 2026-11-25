import {FieldLabel} from "@/components/ui/field"
import {shortPropertyLabel} from "../../core/inspector-presentation"

export function propertyLabelIds(id:string,term:string,display=shortPropertyLabel(term)){
  return term.toLowerCase().includes(display.toLowerCase())?undefined:id+"-short "+id+"-term"
}

export function PropertyLabel({id,term,display=shortPropertyLabel(term)}:{id:string;term:string;display?:string}){
  return <><FieldLabel id={id+"-short"} htmlFor={id} title={term}>{display}</FieldLabel>
    {propertyLabelIds(id,term,display) && <span hidden id={id+"-term"}>{term}</span>}
  </>
}
