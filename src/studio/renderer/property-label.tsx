import {FieldLabel} from "@/components/ui/field"
import {isValidElement,type ReactNode} from "react"
import {DropdownMenu} from "@/components/ui/dropdown-menu"
import {shortPropertyLabel} from "../../core/inspector-presentation"

// A linked field can offer Reset to Original while its current value still
// comes entirely from its shared definition.
export function PropertyRestoreMenu({children}:{children:ReactNode;modified:boolean}){
  return <DropdownMenu>{children}</DropdownMenu>
}

export function propertyPresentation(restore:ReactNode,origin?:string){
  const modified=isValidElement<{modified:boolean}>(restore) && restore.type===PropertyRestoreMenu?restore.props.modified:!!restore
  const description=[origin,modified && "Modified"].filter(Boolean).join(" · ") || undefined
  return {"data-modified":modified,"data-origin":origin,"aria-description":description,title:description}
}

export function propertyLabelIds(id:string,term:string,display=shortPropertyLabel(term)){
  return term.toLowerCase().includes(display.toLowerCase())?undefined:id+"-short "+id+"-term"
}

export function PropertyLabel({id,term,display=shortPropertyLabel(term)}:{id:string;term:string;display?:string}){
  return <><FieldLabel id={id+"-short"} htmlFor={id} title={term}>{display}</FieldLabel>
    {propertyLabelIds(id,term,display) && <span hidden id={id+"-term"}>{term}</span>}
  </>
}
