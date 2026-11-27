export interface DrawingGuide {
  id:string
  axis:"x"|"y"
  position:number
  locked:boolean
}

export const gridSpacing=8
export const maxDrawingGuides=256
export const guidePositionLimit=100000
export const guideViewOptions=["smartGuides","gridlines","rulers","snapGrid","snapObjects","snapGuides","guidesVisible"] as const

export function validDrawingGuides(value:unknown):value is DrawingGuide[]{
  if(!Array.isArray(value) || value.length>maxDrawingGuides)return false
  const ids=new Set<string>()
  for(const guide of value){
    if(!guide || typeof guide.id!=="string" || !/^[a-z\d_-]{1,64}$/i.test(guide.id) || ids.has(guide.id) ||
        (guide.axis!=="x" && guide.axis!=="y") || !Number.isFinite(guide.position) ||
        Math.abs(guide.position)>guidePositionLimit || typeof guide.locked!=="boolean")return false
    ids.add(guide.id)
  }
  return true
}
