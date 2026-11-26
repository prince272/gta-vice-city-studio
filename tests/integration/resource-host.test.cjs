const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const path = require("node:path")
const { openHost } = require("../../src/studio/runtime-host/server.cjs")
const {gameRevision,runtimeEntries} = require("../../src/studio/runtime-host/guest/wire.ts")

test("runtime adapters accept only typed menu revisions and approved preview dimensions", () => {
  const row={x:-16384,y:16384,scale:.01}
  const revision={revision:0,logoX:-16384,logoY:16384,mainRows:[row,row,{...row,scale:16}],
    preview:{width:1280,height:720}}
  assert.deepEqual(gameRevision(revision),revision)
  for(const invalid of [{revision:-1},{revision:2**31},{revision:1.5},{logoX:null},
      {mainRows:[row]},{mainRows:[row,row,{...row,x:"0"}]},{mainRows:[row,row,{...row,scale:.009}]},
      {preview:{width:800,height:720}}]){
    assert.throws(()=>gameRevision({...revision,...invalid}))
  }
  assert.throws(()=>runtimeEntries([{path:"config.ini",size:5}]),/manifest/)
  assert.deepEqual(runtimeEntries([{path:"TEXT/american.gxt",size:0}]),[{path:"TEXT/american.gxt",size:0}])
})

test("session resource metadata rejects ambiguous entries and changed file lengths", async t => {
  const workspace=path.resolve(__dirname,"../..")
  const base=await fs.realpath(await fs.mkdtemp(path.join(require("node:os").tmpdir(),"studio-resource-")))
  const file=path.join(base,"text","sample.gxt")
  await fs.mkdir(path.dirname(file))
  await fs.writeFile(file,"fixture")
  t.after(async()=>{
    await fs.unlink(file)
    await fs.rmdir(path.dirname(file))
    await fs.rmdir(base)
  })
  const entry={path:"text/sample.gxt",size:7}
  for(const entries of [[{...entry,size:-1}],[entry,entry],[{...entry,path:"text//sample.gxt"}]]){
    await assert.rejects(async()=>{
      const unexpected=await openHost({workspace,base,manifest:{entries}})
      unexpected.close()
    },/manifest/i)
  }
  const host=await openHost({workspace,base,manifest:{entries:[entry]}})
  t.after(()=>host.close())
  const url=new URL("game/"+entry.path,host.url)
  assert.equal(await (await fetch(url)).text(),"fixture")
  await fs.appendFile(file," appended")
  assert.equal((await fetch(url)).status,409)
  assert.equal((await fetch(new URL("game/%",host.url))).status,400)
})

test("session-scoped loopback host serves only manifest files with correct isolation and byte ranges", async t => {
  const workspace = path.resolve(__dirname, "../..")
  const base = path.join(workspace, "game-data")
  const manifest = JSON.parse(await fs.readFile(path.join(workspace,"docs/local-state/installation.json")))
  const host = await openHost({workspace, base, manifest})
  t.after(() => host.close())
  const endpoint = file => new URL(file, host.url)
  const assets = await fetch(endpoint("ViceAssets"))
  assert.equal(assets.headers.get("cross-origin-opener-policy"), "same-origin")
  assert.equal(assets.headers.get("cross-origin-embedder-policy"), "require-corp")
  const {entries} = await assets.json()
  assert.ok(entries.length > 0)
  assert.ok(entries.every(e => !e.path.toLowerCase().endsWith(".exe")))
  const file = manifest.entries.find(e => e.path.toLowerCase() === "text/american.gxt")
  const url = endpoint("game/" + file.path)
  const part = await fetch(url, {headers:{range:"bytes=0-3"}})
  assert.equal(part.status,206)
  assert.equal(part.headers.get("content-range"),"bytes 0-3/" + file.size)
  assert.equal(await part.text(),"TABL")
  const head = await fetch(url,{method:"HEAD"})
  assert.equal(head.status,200)
  assert.equal(Number(head.headers.get("content-length")),file.size)
  for (const range of ["bytes=-0","bytes=8-7","bytes=0-4,7-8","bytes="+file.size+"-"]) {
    assert.equal((await fetch(url,{headers:{range}})).status,416)
  }
  assert.equal((await fetch(endpoint("game/..%2fPrompt.md"))).status,404)
  assert.equal((await fetch(endpoint("game/gta-vc.exe"))).status,404)
  assert.equal((await fetch(new URL("/ViceAssets",host.url))).status,403)
  assert.equal((await fetch(url,{headers:{origin:"https://example.invalid"}})).status,403)
})
