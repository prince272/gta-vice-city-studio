import presentation from "../../resources/catalogue/inspector-presentation.json"

const shortLabels:Record<string,string[]>=presentation.shortLabels
const pairTerms=new Map<string,string[]>()
for(const pair of presentation.captionPairs){
  const aliases=Object.entries(shortLabels).filter(([,entry])=>pair.fields.includes(entry[0]))
  const terms=[pair.label,...(pair.aliases??[]),...pair.fields,...aliases.flatMap(([term,[,short]])=>[term,short])]
  for(const term of terms)pairTerms.set(term,terms)
}
for(const effect of presentation.captionPaint){
  const terms=[effect.label,...effect.names,...effect.fields]
  for(const term of terms)pairTerms.set(term,terms)
}

export function shortPropertyLabel(label:string){
  return shortLabels[label]?.[1]??label
}

export function commonReading(values:readonly number[]):number|"Mixed"|"Instance Value" {
  if(!values.length)return "Instance Value"
  return values.every(value=>value===values[0])?values[0]:"Mixed"
}

export function axisSummary(axes:readonly {label:string;value:string}[],unit=""){
  const first=axes[0].value
  if(["Instance Value","Mixed","Unset","Unavailable"].includes(first) && axes.every(axis=>axis.value===first))return first
  return axes.map(({label,value})=>label+" "+value).join(" · ")+(unit?" "+unit:"")
}

export function matchesPropertySearch(query:string,...labels:string[]){
  const search=query.trim().toLowerCase()
  return labels.some(label=>(pairTerms.get(label)??[label,...(shortLabels[label]??[])]).some(name=>name.toLowerCase().includes(search)))
}
