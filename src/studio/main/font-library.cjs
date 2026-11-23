const fs = require("node:fs/promises")
const path = require("node:path")
const { createHash } = require("node:crypto")

const maximumFontBytes = 32 * 1024 * 1024
const faceIdPattern = /^font:([0-9a-f]{64}):(0|[1-9][0-9]{0,2})$/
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
    faces.push({id:`font:${sha256}:${index}`,sha256,index,family,style,weight,
      embedding:metrics.readUInt16BE(8),notice:labels.get(13)??labels.get(0)??null,
      licenseUrl:labels.get(14)??null})
  }
  return faces
}

// The OS/2 embedding flags qualify editable local use. They do not grant
// permission to ship a font with a game.
function permitsEditing(face) {
  return permitsPreview(face) &&
    ((face.embedding&0x000c)===0 || (face.embedding&0x0008)!==0)
}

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
          faces.set(face.id,{...face,source:"project",bytes})
      }
    }
  }
  await collect(projectFontDirectory)
  return [...faces.values()]
}

function publicFace({filename,bytes,...face}) {
  return {...face,targets:{design:true,embedded:"pending",web:"unlicensed"}}
}

async function assetFolder(root) {
  let directory=root
  for (const name of [".vice-city-studio","assets","fonts"]) {
    directory=path.join(directory,name)
    let item
    try { item=await fs.lstat(directory) } catch(error) {
      if (error.code==="ENOENT") return null
      throw error
    }
    if (!item.isDirectory() || item.isSymbolicLink() ||
        (await fs.realpath(directory)).toLowerCase()!==directory.toLowerCase())
      throw new Error("The Studio font library path changed. Reconnect to refresh it.")
  }
  return directory
}

async function managedFaces(folder) {
  if (!folder) return []
  const files=await fs.readdir(folder,{withFileTypes:true})
  const faces=[]
  for (const item of files) {
    if (!item.isFile() || !/^[0-9a-f]{64}\.[0-9]{1,3}\.json$/.test(item.name)) continue
    const metadata=await fs.readFile(path.join(folder,item.name),"utf8")
    let face
    try { face=JSON.parse(metadata) } catch { continue }
    const match=faceIdPattern.exec(face?.id)
    if (match && item.name===`${match[1]}.${match[2]}.json` &&
        typeof face.family==="string" && typeof face.style==="string" && Number.isInteger(face.weight))
      faces.push(face)
  }
  return faces
}

async function listFaces(root) {
  const [project,managed]=await Promise.all([projectFaces(),assetFolder(root).then(managedFaces)])
  const legacy=managed.map(face=>({...face,source:"legacy"}))
  const byId=new Map([...legacy,...project].map(face=>[face.id,face]))
  return [...byId.values()].map(publicFace).sort((a,b)=>a.family.localeCompare(b.family) ||
    a.weight-b.weight || a.style.localeCompare(b.style) || a.id.localeCompare(b.id))
}

async function getFace(root,id,saved=false) {
  const match=faceIdPattern.exec(id)
  if (!match) throw new Error("Choose a registered font face.")
  const project=(await projectFaces()).find(item=>item.id===id)
  if (project) return {...publicFace(project),bytes:project.bytes}
  // Only resolving an existing assignment can read a managed copy.
  const folder=saved ? await assetFolder(root) : null
  if (!(await managedFaces(folder)).some(face=>face.id===id))
    throw new Error("This font face is unavailable. Choose another font.")
  const filename=path.join(folder,`${match[1]}.sfnt`)
  const item=await fs.lstat(filename).catch(()=>null)
  if (!item?.isFile() || item.isSymbolicLink())
    throw new Error("The managed font file is missing. Restore it or choose another font.")
  const bytes=await readFont(filename)
  const verified=inspectFont(bytes).find(item=>item.id===id)
  if (!verified || !permitsEditing(verified))
    throw new Error("The font file changed or its embedding permissions prevent editing.")
  return {...publicFace({...verified,source:"legacy"}),bytes}
}

module.exports={getFace,listFaces,projectFaces}
