const fs = require("node:fs/promises")
const path = require("node:path")
const { createHash } = require("node:crypto")

const maximumFontBytes = 32 * 1024 * 1024
const fontExtension = /\.(ttf|otf|ttc|otc)$/i
const ascii = (bytes,offset,length=4) => bytes.toString("ascii",offset,offset+length)
const digest = bytes => createHash("sha256").update(bytes).digest("hex")

function names(table) {
  if (!table || table.length<6) return new Map()
  const count=table.readUInt16BE(2)
  const strings=table.readUInt16BE(4)
  if (6+count*12>strings || strings>table.length) return new Map()
  const best=new Map()
  for (let record=6; record<6+count*12; record+=12) {
    const platform=table.readUInt16BE(record)
    const encoding=table.readUInt16BE(record+2)
    const language=table.readUInt16BE(record+4)
    const id=table.readUInt16BE(record+6)
    const length=table.readUInt16BE(record+8)
    const start=strings+table.readUInt16BE(record+10)
    if (length%2 || length>8192 || start+length>table.length) continue
    if (platform!==0 && (platform!==3 || ![1,10].includes(encoding))) continue
    const rank=platform===3 && language===0x409?3:platform===0?2:1
    if ((best.get(id)?.rank??0)>=rank) continue
    const value=Buffer.from(table.subarray(start,start+length)).swap16().toString("utf16le")
      .replace(/[\u0000-\u001f\u007f]/gu," ").trim()
    if (value) best.set(id,{rank,value})
  }
  return new Map(Array.from(best,([id,entry])=>[id,entry.value]))
}

function inspectFont(bytes) {
  if (bytes.length<12 || bytes.length>maximumFontBytes) return []
  const collection=ascii(bytes,0)==="ttcf"
  const count=collection?bytes.readUInt32BE(8):1
  if (!count || count>256 || (collection && 12+count*4>bytes.length)) return []
  const sha256=digest(bytes)
  const faces=[]
  for (let index=0; index<count; index++) {
    const offset=collection?bytes.readUInt32BE(12+index*4):0
    if (offset+12>bytes.length) continue
    if (bytes.readUInt32BE(offset)!==0x10000 && ascii(bytes,offset)!=="OTTO") continue
    const tables=new Map()
    const end=offset+12+bytes.readUInt16BE(offset+4)*16
    if (end>bytes.length) continue
    for (let record=offset+12;record<end;record+=16) {
      const start=bytes.readUInt32BE(record+8)
      const stop=start+bytes.readUInt32BE(record+12)
      if (stop<=bytes.length) tables.set(ascii(bytes,record),bytes.subarray(start,stop))
    }
    const metrics=tables.get("OS/2")
    if (!metrics || metrics.length<10 || !tables.get("cmap")?.length ||
        !["glyf","CFF ","CFF2"].some(tag=>tables.get(tag)?.length)) continue
    const labels=names(tables.get("name"))
    const family=labels.get(16)??labels.get(1)
    const style=labels.get(17)??labels.get(2)
    const weight=metrics.readUInt16BE(4)
    if (!family || !style || weight<1 || weight>1000) continue
    const selection=metrics.length>=64?metrics.readUInt16BE(62):0
    const oblique=metrics.readUInt16BE(0)>=4 && (selection & 0x0200)!==0
    const slope=oblique?"Oblique":selection & 1?"Italic":"Normal"
    const widthClass=metrics.readUInt16BE(6)
    faces.push({id:`font:${sha256}:${index}`,sha256,index,family,style,weight,slope,widthClass,
      embedding:metrics.readUInt16BE(8),notice:labels.get(13)??labels.get(0)??null,
      licenseUrl:labels.get(14)??null})
  }
  return faces
}

// The OS/2 flags are one requirement for local preview. Distribution also
// requires permission under the face's license.
function permitsPreview(face) {
  return (face.embedding & 0x0202)===0
}

async function readFont(filename) {
  const handle=await fs.open(filename,"r")
  try {
    const file=await handle.stat()
    if (!file.isFile() || file.size>maximumFontBytes) throw new Error("Choose an OpenType font under 32 MB.")
    return await handle.readFile()
  } finally { await handle.close() }
}

const projectFontDirectory=path.join(__dirname,"../../../resources/fonts")
let projectFonts
function projectFaces() {
  if (!projectFonts) projectFonts=discoverProjectFaces().catch(error=>{projectFonts=undefined;throw error})
  return projectFonts
}

async function discoverProjectFaces() {
  const faces=new Map()
  async function collect(directory) {
    const entries=await fs.readdir(directory,{withFileTypes:true}).catch(error=>{
      if (error.code==="ENOENT") return []
      throw error
    })
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue
      const filename=path.join(directory,entry.name)
      if (entry.isDirectory()) {
        await collect(filename)
      } else if (entry.isFile() && fontExtension.test(entry.name)) {
        const bytes=await readFont(filename).catch(()=>null)
        if (!bytes) continue
        for (const face of inspectFont(bytes).filter(permitsPreview))
          faces.set(face.id,{...face,bytes})
      }
    }
  }
  await collect(projectFontDirectory)
  return [...faces.values()]
}

function publicFace({bytes,...face}) {
  return {...face,targets:{design:true,embedded:"pending",web:"unlicensed"}}
}

async function listFaces() {
  return (await projectFaces()).map(publicFace).sort((a,b)=>a.family.localeCompare(b.family) ||
    a.weight-b.weight || a.style.localeCompare(b.style) || a.id.localeCompare(b.id))
}

async function requireStudioFace(id) {
  if (!(await projectFaces()).some(face=>face.id===id))
    throw new Error("This font face is unavailable. Choose a Studio font.")
}

module.exports={listFaces,projectFaces,requireStudioFace}
