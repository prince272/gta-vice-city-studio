export const textFace = "text.face"
export type FontFaceId = `font:${string}:${number}`
export type FontRole = "Standard" | "Heading" | "Bank"

export interface StudioFontFace {
  id:FontFaceId
  sha256:string
  index:number
  family:string
  style:string
  weight:number
  source:"project"|"windows"|"import"
  embedding:number
  notice:string|null
  licenseUrl:string|null
  targets:{design:true;embedded:"pending";web:"unlicensed"}
}

export type StudioFontData = StudioFontFace & {bytes:Uint8Array<ArrayBuffer>}
