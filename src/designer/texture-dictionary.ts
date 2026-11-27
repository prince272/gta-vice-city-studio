// Decode the registered PC D3D8 native DXT rasters in the connected dictionary.
// ImageData is an editor surface upload. The connected TXD stays read-only.
type NativeRaster={entry:string;width:number;height:number;compression:number;embeddedMask:string|null}
export function frontendTextures<Id extends string>(bytes: Uint8Array<ArrayBuffer>, images:Record<Id,NativeRaster>, masks:Readonly<Record<string,{entry:string}>>) {
  const registeredImages = new Map((Object.keys(images) as Id[]).map(id=>[images[id].entry.toLowerCase(),id]))
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u32 = (at: number) => view.getUint32(at,true)
  function* chunks(start:number, end:number) {
    while (start < end) {
      if (start+12 > end) throw Error("Incomplete texture dictionary header")
      const kind = u32(start), first = start+12, limit = first+u32(start+4)
      if (limit > end) throw Error("Incomplete texture dictionary data")
      yield {kind,first,limit}
      start = limit
    }
  }
  const dictionary = chunks(0,bytes.byteLength).next().value
  if (!dictionary || dictionary.kind!==22) throw Error("Invalid frontend texture dictionary")
  const result = new Map<Id,ImageData>()
  const decoder = new TextDecoder("ascii")
  const readName = (start:number) => decoder.decode(bytes.subarray(start,start+32)).split("\0")[0].toLowerCase()
  for (const entry of chunks(dictionary.first,dictionary.limit)) {
    if (entry.kind!==21) continue
    const native = chunks(entry.first,entry.limit).next().value
    if (!native || native.kind!==1 || native.first+92>native.limit) throw Error("Incomplete native texture")
    const start = native.first
    const name = readName(start+8), id = registeredImages.get(name)
    if (!id) continue
    const registered = images[id]
    const embeddedMask = registered.embeddedMask
    const w=view.getUint16(start+80,true), h=view.getUint16(start+82,true)
    const compression=bytes[start+87], blockSize=compression===1 ? 8 : 16
    const size=u32(start+88)
    if (u32(start)!==8 || compression!==registered.compression || w!==registered.width || h!==registered.height ||
        readName(start+40)!==(embeddedMask?masks[embeddedMask].entry.toLowerCase():"") ||
        (embeddedMask && !u32(start+76)) || result.has(id) ||
        size!==Math.ceil(w/4)*Math.ceil(h/4)*blockSize || start+92+size>native.limit)
      throw Error("Unsupported frontend texture: " + name)
    const pixels=new ImageData(w,h)
    let offset=start+92
    for (let y=0;y<h;y+=4) for (let x=0;x<w;x+=4,offset+=blockSize) {
      const colorOffset = offset+blockSize-8
      const c0=view.getUint16(colorOffset,true), c1=view.getUint16(colorOffset+2,true)
      const rgb=(c:number) => {
        const r=(c>>11)&31, g=(c>>5)&63, b=c&31
        return [(r<<3)|(r>>2),(g<<2)|(g>>4),(b<<3)|(b>>2)]
      }
      const a=rgb(c0), b=rgb(c1), four=c0>c1 || compression!==1
      const palette=[a,b,a.map((v,i)=>Math.floor(four?(2*v+b[i])/3:(v+b[i])/2)),
        a.map((v,i)=>four?Math.floor((v+2*b[i])/3):0)]
      const indices=u32(colorOffset+4)
      for (let i=0;i<16;i++) {
        const px=x+i%4, py=y+Math.floor(i/4)
        if (px>=w || py>=h) continue
        const code=(indices>>>(2*i))&3
        const alpha=compression===3 ? ((bytes[offset+(i>>1)]>>((i%2)*4))&15)*17 :
          !four&&code===3 ? 0 : 255
        const dest=(py*w+px)*4
        pixels.data.set(palette[code],dest)
        pixels.data[dest+3]=alpha
      }
    }
    result.set(id,pixels)
  }
  if (result.size!==registeredImages.size) throw Error("A registered frontend image is missing")
  return result
}
