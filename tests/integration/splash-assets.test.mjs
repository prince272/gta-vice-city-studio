import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {createHash} from "node:crypto"
import {listSplashAssets,readSplashPixels} from "../../src/studio/main/splash-assets.cjs"

const chunk=(id,data)=>{
  const header=Buffer.alloc(12);header.writeUInt32LE(id);header.writeUInt32LE(data.length,4)
  return Buffer.concat([header,data])
}
test("Index loose UI splash textures and verify the exact native palette, missing member and changed file",async t=>{
  const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"studio-splash-")))
  t.after(async()=>{
    for(const name of ["LOADSC0.TXD","SPLASH3.TXD"])await fs.rm(path.join(root,"txd",name),{force:true})
    await fs.rmdir(path.join(root,"txd"));await fs.rmdir(root)
  })
  await fs.mkdir(path.join(root,"txd"))
  const native=Buffer.alloc(88+1024+4+6)
  native.writeUInt32LE(8);native.write("LoAdSc0",8);native.writeUInt32LE(0x2500,72);native.writeUInt32LE(1,76)
  native.writeUInt16LE(3,80);native.writeUInt16LE(2,82);native[84]=8;native[85]=1
  native.set([11,22,33,255,70,80,90,144],88);native.writeUInt32LE(6,1112);native.set([0,1,0,1,0,1],1116)
  const valid=chunk(22,chunk(21,chunk(1,native))),empty=chunk(22,chunk(1,Buffer.alloc(4)))
  async function write(name,bytes){const file="txd/"+name;await fs.writeFile(path.join(root,file),bytes)
    return {path:file,size:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")}}
  const entries=[await write("LOADSC0.TXD",valid),await write("SPLASH3.TXD",empty),{path:"models/world.txd",size:2,sha256:""}]
  const items=await listSplashAssets(root,entries)
  assert.equal(items.length,2);assert.equal(items[0].texture,"LoAdSc0");assert.equal(items[0].width,3)
  assert.match(items[1].error,/no texture named splash3/i)
  const pixels=await readSplashPixels(root,items[0])
  assert.deepEqual([...pixels.rgba],[11,22,33,255,70,80,90,144,11,22,33,255,70,80,90,144,11,22,33,255,70,80,90,144])
  const altered=Buffer.from(valid);altered[altered.length-1]^=1
  await fs.writeFile(path.join(root,entries[0].path),altered)
  await assert.rejects(()=>readSplashPixels(root,items[0]),/changed/)
  assert.match((await listSplashAssets(root,entries))[0].error,/changed/)
  await fs.writeFile(path.join(root,entries[0].path),valid)
  assert.deepEqual(await readSplashPixels(root,items[0]),pixels)
})
