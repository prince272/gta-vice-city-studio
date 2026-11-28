const { test } = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs/promises")
const path = require("node:path")
const { openHost } = require("../../src/studio/runtime-host/server.cjs")
const {gameRevision,gameRevisionMetrics,runtimeEntries} = require("../../src/studio/runtime-host/guest/wire.ts")

test("runtime adapters accept only typed menu revisions and approved preview dimensions", () => {
  const row={x:-16384,y:16384,scale:.01}
  const revision={revision:0,logoX:-16384,logoY:16384,mainRows:[row,row,{...row,scale:16}],
    preview:{width:1280,height:720}}
  assert.deepEqual(gameRevision(revision),revision)
  for(const [width,height] of [[320,240],[640,448],[1024,768],[3440,1440],[3840,2160],[4096,2160]]){
    const preview={width,height}
    assert.deepEqual(gameRevision({...revision,preview}).preview,preview)
  }
  assert.deepEqual([...gameRevisionMetrics(revision).slice(9)],[0,0,0,0,0])
  for(const invalid of [{revision:-1},{revision:2**31},{revision:1.5},{logoX:null},
      {mainRows:[row]},{mainRows:[row,row,{...row,x:"0"}]},{mainRows:[row,row,{...row,scale:.009}]},
      {preview:{width:0,height:720}},{preview:{width:320,height:239}},{preview:{width:1024.5,height:768}},
      {preview:{width:4097,height:240}},{preview:{width:4096,height:2161}},
      {logoLayout:null},{logoLayout:{horizontal:{start:0,extent:-1}}},
      {logoLayout:{vertical:{start:Infinity,extent:12}}}]){
    assert.throws(()=>gameRevision({...revision,...invalid}))
  }
  assert.throws(()=>runtimeEntries([{path:"config.ini",size:5}]),/manifest/)
  assert.deepEqual(runtimeEntries([{path:"TEXT/american.gxt",size:0}]),[{path:"TEXT/american.gxt",size:0}])
})

test("loopback revisions resolve the root logo with the same constraints as Design", async t => {
  const workspace=path.resolve(__dirname,"../..")
  const main="MENUPAGE_START_MENU",logo=main+"/image/vc_logo"
  const authored={revision:1,runtimeRevision:1,overrides:{},hierarchy:{parents:{[logo]:main}}}
  const manifest={entries:[],authored,preview:{width:1280,height:720}}
  const host=await openHost({workspace,base:workspace,manifest})
  t.after(()=>host.close())
  const load=async()=>{
    const response=await fetch(new URL("revision",host.url))
    assert.equal(response.status,200)
    return gameRevision(await response.json())
  }
  const stock=await load()
  assert.equal(stock.logoX,27)
  assert.equal(stock.logoY,8)
  assert.deepEqual(stock.logoLayout,{horizontal:{start:34,extent:162},vertical:{start:11,extent:174}})

  authored.runtimeRevision++
  authored.overrides[logo]={"layout.constraintX":2}
  const right=await load()
  assert.equal(right.revision,2)
  assert.deepEqual(right.logoLayout,{horizontal:{start:514,extent:162},vertical:{start:11,extent:174}})
  assert.deepEqual([...gameRevisionMetrics(right).slice(9)],[3,514,162,11,174])

  authored.runtimeRevision++
  manifest.preview={width:1920,height:1080}
  authored.sharedInherited={[logo]:{"layout.constraintY":4,"layout.constraintReferenceHeight":600,
    "layout.constraintOffsetY":4,"layout.constraintSizeOffsetY":20}}
  authored.overrides[logo]={"layout.constraintX":3,"layout.maxWidth":400}
  const both=await load()
  assert.deepEqual(both.logoLayout.horizontal,{start:34,extent:400})
  assert.ok(Math.abs(both.logoLayout.vertical.start-21.6)<1e-9)
  assert.equal(both.logoLayout.vertical.extent,270)
  assert.equal(gameRevisionMetrics(both)[9],3)

  authored.hierarchy.parents[logo]=main+"/instance/frame"
  const nested=await load()
  assert.equal(Object.hasOwn(nested,"logoLayout"),false)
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
