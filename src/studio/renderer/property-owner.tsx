import { Badge } from "@/components/ui/badge"

export function PropertyOwner({name,descriptor}:{name:string;descriptor?:string}) {
  return <div className="property-owner">
    <h2 title={name}>{name}</h2>
    {descriptor && <Badge variant="secondary" title={descriptor}><span className="truncate">{descriptor}</span></Badge>}
  </div>
}
