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

export function matchesPropertySearch(query:string,...labels:string[]){
  const search=query.trim().toLowerCase()
  return labels.some(label=>(pairTerms.get(label)??[label,...(shortLabels[label]??[])]).some(name=>name.toLowerCase().includes(search)))
}
