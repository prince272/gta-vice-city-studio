import {validPreviewFrame} from "../../../core/preview-frame.ts"

type Asset = {path:string;size:number}
type LogoAxis = {start:number;extent:number}
type Revision = {
  revision:number;preview:{width:number;height:number};logoX:number;logoY:number;
  logoLayout?:{horizontal?:LogoAxis;vertical?:LogoAxis};
  mainRows:{x:number;y:number;scale:number}[]
}
function record(value:unknown):value is Record<string,unknown> {
  return value!==null && typeof value==="object" && !Array.isArray(value)
}
function inRange(value:unknown,min:number,max:number):value is number {
  return typeof value==="number" && Number.isFinite(value) && value>=min && value<=max
}
function logoAxis(value:unknown):value is LogoAxis {
  return record(value) && inRange(value.start,-1e9,1e9) && inRange(value.extent,0,16384)
}

export function runtimeEntries(input:unknown,installation=false):Asset[] {
  if(!Array.isArray(input))throw Error("Invalid game resource manifest.")
  const entries:Asset[]=[], seen=new Set<string>()
  for(const entry of input){
    if(!record(entry) || typeof entry.path!=="string" || typeof entry.size!=="number" ||
        !Number.isSafeInteger(entry.size) || entry.size<0)throw Error("Invalid game resource manifest entry.")
    const name=entry.path
    if(!/^(anim|audio|data|models|skins|text|txd)\//i.test(name) || /\.(exe|dll|asi|ini|nfo)$/i.test(name)){
      if(installation)continue
      throw Error("Unexpected game resource in the manifest.")
    }
    const identity=name.toLowerCase()
    if(/[\\:\x00-\x1f]/u.test(name) || name.split("/").some(part=>!part || part==="." || part==="..") ||
        seen.has(identity))throw Error("Invalid or duplicate game resource manifest path.")
    seen.add(identity)
    entries.push({path:name,size:entry.size})
  }
  return entries
}

export function gameRevision(input:unknown):Revision {
  if(!record(input) || !inRange(input.revision,0,0x7fffffff) || !Number.isInteger(input.revision) ||
      !inRange(input.logoX,-16384,16384) || !inRange(input.logoY,-16384,16384))
    throw Error("Invalid saved game revision or logo position.")
  const preview=input.preview,rows=input.mainRows
  if(!validPreviewFrame(preview))
    throw Error("The saved preview size is unavailable.")
  const logo=input.logoLayout
  if(logo!==undefined && (!record(logo) || logo.horizontal!==undefined && !logoAxis(logo.horizontal) ||
      logo.vertical!==undefined && !logoAxis(logo.vertical)))throw Error("The saved logo constraint geometry is invalid.")
  if(!Array.isArray(rows) || rows.length!==3)throw Error("The saved Main Menu needs three rows.")
  for(const row of rows){
    if(!record(row) || !inRange(row.x,-16384,16384) || !inRange(row.y,-16384,16384) || !inRange(row.scale,.01,16))
      throw Error("The saved Main Menu position or font scale is invalid.")
  }
  return input as Revision
}

export function gameRevisionMetrics(revision:Revision):Float32Array {
  const {horizontal,vertical}=revision.logoLayout??{}
  return new Float32Array([...revision.mainRows.flatMap(row=>[row.x,row.y,row.scale]),
    Number(!!horizontal)+2*Number(!!vertical),horizontal?.start??0,horizontal?.extent??0,vertical?.start??0,vertical?.extent??0])
}
