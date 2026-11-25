const {createHash}=require("node:crypto")
const fs=require("node:fs/promises")
const path=require("node:path")

// LoadSplash opens a loose TXD and requests the texture matching its basename.
// Cover the installed loading sequence, island images and the frontend outro.
const splashPath=/^txd\/(loadsc(?:[0-9]|1[0-3])|splash[1-3]|outro)\.txd$/i
const maxBytes=16*1024*1024

function* chunks(bytes,start,end){
  while(start<end){
    if(start+12>end)throw Error("Incomplete RenderWare chunk header.")
    const kind=bytes.readUInt32LE(start),offset=start+12,limit=offset+bytes.readUInt32LE(start+4)
    if(limit>end)throw Error("Incomplete RenderWare chunk.")
    yield {kind,offset,limit}
    start=limit
  }
}

function splashRaster(bytes,name){
  const dictionary=chunks(bytes,0,bytes.length).next().value
  if(dictionary?.kind!==0x16)throw Error("Expected a RenderWare texture dictionary.")
  for(const entry of chunks(bytes,dictionary.offset,dictionary.limit)){
    if(entry.kind!==0x15)continue
    const header=chunks(bytes,entry.offset,entry.limit).next().value
    if(header?.kind!==1 || header.offset+88>header.limit)throw Error("Incomplete native texture header.")
    const at=header.offset,texture=bytes.toString("latin1",at+8,at+40).split("\0")[0]
    if(texture.toLowerCase()!==name.toLowerCase())continue
    const format=bytes.readUInt32LE(at+72),width=bytes.readUInt16LE(at+80),height=bytes.readUInt16LE(at+82)
    if(bytes.readUInt32LE(at)!==8 || ![0x2500,0x2600].includes(format) || bytes[at+84]!==8 ||
      !bytes[at+85] || bytes[at+87]!==0)throw Error("This native splash texture format is unavailable.")
    const palette=at+88,level=palette+256*4,pixels=level+4
    if(!width || !height || width>4096 || height>4096 || pixels>header.limit ||
      bytes.readUInt32LE(level)!==width*height || pixels+width*height>header.limit)throw Error("Incomplete indexed splash raster.")
    return {texture,width,height,palette,pixels,alpha:format===0x2500 && !!bytes.readUInt32LE(at+76)}
  }
  throw Error("The dictionary has no texture named "+name+".")
}

async function verifiedBytes(root,file){
  if(!splashPath.test(file.path) || file.size>maxBytes)throw Error("Unsupported splash dictionary.")
  const source=path.resolve(root,file.path)
  if(await fs.realpath(source)!==source)throw Error("The splash dictionary path changed. Reconnect to refresh it.")
  const handle=await fs.open(source,"r")
  try{
    const info=await handle.stat()
    if(!info.isFile() || info.size!==file.size)throw Error("The splash dictionary changed. Reconnect to refresh it.")
    const bytes=await handle.readFile()
    if(bytes.length!==file.size || createHash("sha256").update(bytes).digest("hex")!==file.sha256)
      throw Error("The splash dictionary changed. Reconnect to refresh it.")
    return bytes
  }finally{await handle.close()}
}

async function listSplashAssets(root,entries){
  const items=[]
  for(const file of entries){
    const match=splashPath.exec(file.path)
    if(!match)continue
    const name=match[1],role=/^splash/i.test(name)?"Island loading":/^outro$/i.test(name)?"Outro":"Loading"
    const metadata={id:file.path+"#"+name.toLowerCase(),path:file.path,sha256:file.sha256,size:file.size,role}
    try{
      const raster=splashRaster(await verifiedBytes(root,file),name)
      items.push({...metadata,texture:raster.texture,width:raster.width,height:raster.height})
    }catch(error){items.push({...metadata,error:error.message})}
  }
  return items
}

async function readSplashPixels(root,asset){
  if(asset.error)throw Error(asset.error)
  const bytes=await verifiedBytes(root,asset)
  const {width,height,pixels,palette,alpha}=splashRaster(bytes,asset.texture)
  const rgba=new Uint8Array(width*height*4)
  for(let i=0;i<width*height;i++){
    const p=palette+4*bytes[pixels+i],next=4*i
    rgba[next]=bytes[p];rgba[next+1]=bytes[p+1];rgba[next+2]=bytes[p+2];rgba[next+3]=alpha?bytes[p+3]:255
  }
  return {width,height,rgba}
}
module.exports={listSplashAssets,readSplashPixels}
