export const textFace = "text.face"
export type FontFaceId = `font:${string}:${number}`
export type FontRole = "Standard" | "Heading" | "Bank"

export const bankFaceId:FontFaceId = "font:6d8d379d9bba98178bee476d68114c8f83812c18005ecccf679e70f60e03d8f6:0"
export const defaultFontLabels = {
  Standard:"Pricedown SemiBold",
  Heading:"Pricedown Black",
  Bank:"Kaushan Script Regular",
} satisfies Record<FontRole,string>

export function matchesRoleFace(role:FontRole,face:StudioFontFace) {
  if (role==="Bank") return face.id===bankFaceId
  return face.family.toLowerCase()==="pricedown" &&
    face.style.replace(/\s+/gu,"").toLowerCase()===(role==="Standard"?"semibold":"black")
}

export interface StudioFontFace {
  id:FontFaceId
  sha256:string
  index:number
  family:string
  style:string
  weight:number
  slope:"Normal"|"Italic"|"Oblique"
  widthClass:number
  embedding:number
  notice:string|null
  licenseUrl:string|null
  targets:{design:true;embedded:"pending";web:"unlicensed"}
}

export function exactFontVariants(faces:readonly StudioFontFace[], selected:StudioFontFace, field:"weight"|"slope") {
  const siblings=new Map<number|string,StudioFontFace>([[selected[field],selected]])
  for(const face of faces){
    if(face.family!==selected.family || face.widthClass!==selected.widthClass ||
      (field==="weight"?face.slope!==selected.slope:face.weight!==selected.weight))continue
    if(!siblings.has(face[field]))siblings.set(face[field],face)
  }
  return [...siblings.values()].sort(field==="weight"?(a,b)=>a.weight-b.weight:
    (a,b)=>Number(b.slope==="Normal")-Number(a.slope==="Normal") || a.slope.localeCompare(b.slope))
}

export type StudioFontData = StudioFontFace & {bytes:Uint8Array<ArrayBuffer>}
