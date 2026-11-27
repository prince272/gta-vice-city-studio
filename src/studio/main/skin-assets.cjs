const fs=require("node:fs/promises")
const path=require("node:path")
const {createHash}=require("node:crypto")

const defaultTexture="models/generic/player.bmp"
const alternate=/^skins\/([^/]+)\.bmp$/i
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")
const changed=()=>Error("The connected skin resource changed. Reconnect to refresh it.")

async function openEntry(root,entry){
  if(!entry)throw Error("The installation is missing a player preview resource.")
  const filename=path.resolve(root,entry.path)
  if(await fs.realpath(filename)!==filename)throw changed()
  const file=await fs.open(filename,"r")
  try{
    const info=await file.stat()
    if(!info.isFile() || info.size!==entry.size)throw changed()
    return {file,info}
  }catch(error){await file.close();throw error}
}

async function entryBytes(root,entry,limit){
  const {file,info}=await openEntry(root,entry)
  try{
    if(info.size>limit)throw Error("The skin resource exceeds the preview size limit.")
    const bytes=await file.readFile()
    if(digest(bytes)!==entry.sha256)throw changed()
    return bytes
  }finally{await file.close()}
}

function displayName(stem){
  return stem.slice(0,39).toLowerCase().replace(/[_@]/g," ").replace(/{/g,"(").replace(/}/g,")")
    .replace(/£/g,"$").replace(/(^| )([^ ])/g,(_,space,first)=>space+first.toUpperCase())
}

async function listSkins(root,entries){
  const stock=entries.find(item=>item.path.toLowerCase()===defaultTexture)
  const result=[{id:defaultTexture,name:"",key:"FET_DSN",sha256:stock?.sha256}]
  for(const entry of entries){
    const match=alternate.exec(entry.path)
    if(!match || match[1]==='$$""')continue
    const item={id:entry.path,name:displayName(match[1]),sha256:entry.sha256}
    try{
      const {file,info}=await openEntry(root,entry)
      try{
        result.push({...item,date:new Intl.DateTimeFormat(undefined,{dateStyle:"short",timeZone:"UTC"}).format(info.mtime)})
      }finally{await file.close()}
    }catch(error){result.push({...item,error:error.message})}
  }
  return result
}

async function readSkinTexture(root,entries,id){
  const entry=entries.find(item=>item.path.toLowerCase()===id.toLowerCase())
  if(!entry || entry.path.toLowerCase()!==defaultTexture && !alternate.test(entry.path))
    throw Error("This skin bitmap is unavailable in the connected installation.")
  const bytes=await entryBytes(root,entry,32*1024*1024)
  if(bytes.length<54 || bytes.toString("ascii",0,2)!=="BM")throw Error("The selected skin is not a Windows bitmap.")
  const width=bytes.readInt32LE(18),height=Math.abs(bytes.readInt32LE(22))
  if(width<1 || height<1 || width>4096 || height>4096)throw Error("Unsupported skin bitmap dimensions.")
  return bytes
}

const skinButtons=(root,entries)=>entryBytes(root,entries.find(entry=>entry.path.toLowerCase()==="models/fronten2.txd"),16*1024*1024)
module.exports={listSkins,readSkinTexture,skinButtons}
