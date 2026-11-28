const http = require("node:http")
const path = require("node:path")
const fs = require("node:fs/promises")
const { randomBytes } = require("node:crypto")
const { pipeline } = require("node:stream/promises")
const fields=require("../../../resources/catalogue/main-menu-fields.json")
const {imageGeometry:{sizeLimits}}=require("../../../resources/catalogue/main-menu-appearance.json")
const {readStockConstraintBasis,resolveConstraintBox,stockLogoConstraintBox}=require("../../core/layout-constraints.ts")
const {runtimeEntries,gameRevision} = require("./guest/wire.ts")

const mainScreen="MENUPAGE_START_MENU",mainLogo=mainScreen+"/image/vc_logo"
const originalLogo=Object.fromEntries(["x","y","width","height"].map(key=>[key,fields[mainLogo]["layout."+key].original]))

const headers = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
}

function extent(value, size) {
  if (!value) return { start: 0, end: size - 1, status: 200 }
  const m = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return null
  return { start, end, status: 206 }
}

function logoRevision(data,preview){
  const values={...data.originals?.[mainLogo],...data.sharedInherited?.[mainLogo],...data.overrides[mainLogo]}
  const number=key=>values[key]??fields[mainLogo][key]?.original??sizeLimits[key]?.original
  const logoX=number("layout.x"),logoY=number("layout.y")
  const source={x:logoX,y:logoY,width:number("layout.width"),height:number("layout.height")}
  const parent=data.hierarchy?.parents?.[mainLogo]??mainScreen
  if(parent!==mainScreen)return {logoX,logoY}
  const limits={min:{width:number("layout.minWidth"),height:number("layout.minHeight")},
    max:{width:number("layout.maxWidth"),height:number("layout.maxHeight")}}
  const {authored,referenceParent,modes}=readStockConstraintBasis(values,source,stockLogoConstraintBox(source,originalLogo))
  const box=resolveConstraintBox(authored,referenceParent,preview,modes,limits)
  const logoLayout={horizontal:{start:box.x,extent:box.width},vertical:{start:box.y,extent:box.height}}
  return {logoX,logoY,logoLayout}
}

async function openHost({ base, manifest, workspace }) {
  const token = randomBytes(32).toString("hex")
  const files = new Map()
  const entries = runtimeEntries(manifest.entries,true)
  for (const entry of entries) files.set("game/" + entry.path, [base, entry.path, "application/octet-stream",entry.size])
  const build = path.join(workspace, "out/game-builds/wasm-release/src")
  for (const [name, type] of [["reVC.js", "text/javascript"], ["reVC.wasm", "application/wasm"]])
    files.set(name, [build, name, type])
  const guest = path.join(workspace, "out/studio-build/guest")
  files.set("index.html", [guest, "index.html", "text/html"])
  for (const name of await fs.readdir(path.join(guest, "assets"))) {
    if (/\.(js|css)$/.test(name)) files.set("assets/" + name, [guest, "assets/" + name,
      name.endsWith(".css") ? "text/css" : "text/javascript"])
  }
  let origin
  const server = http.createServer(async (req, res) => {
    let handle
    try {
      for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
      if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)
          || req.headers["sec-fetch-site"] === "cross-site" || !["GET", "HEAD"].includes(req.method)
          || !req.url.startsWith("/" + token + "/")) {
        res.writeHead(403).end()
        return
      }
      let key
      try {key=decodeURIComponent(req.url.slice(token.length+2))}
      catch {res.writeHead(400).end();return}
      if (key === "revision") {
        const data = manifest.authored
        const effective=(id,key)=>data.overrides[id]?.[key]??fields[id][key].original
        const mainRows=[0,1,2].map(slot=>{
          const id=mainScreen+"/entry/"+slot
          return {x:effective(id,"layout.x"),y:effective(id,"layout.y"),scale:effective(id,"text.scaleX")}
        })
        const revision=gameRevision({
          revision:data.runtimeRevision??data.revision,preview:manifest.preview,...logoRevision(data,manifest.preview),
          mainRows,
        })
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(revision))
        return
      }
      if (key === "ViceAssets") {
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
          entries: entries.map(({ path, size }) => ({ path, size })), streamThreshold: 4 * 1024 * 1024,
        }))
        return
      }
      const entry = files.get(key)
      if (!entry) { res.writeHead(404).end(); return }
      const [root, name, type, expectedSize] = entry
      const file = path.resolve(root, name)
      if (await fs.realpath(file) !== file || !(await fs.lstat(file)).isFile()) {
        res.writeHead(403).end()
        return
      }
      handle = await fs.open(file, "r")
      const { size } = await handle.stat()
      if(expectedSize!==undefined && size!==expectedSize){res.writeHead(409).end();return}
      const range = extent(req.headers.range, size)
      if (!range) { res.writeHead(416, { "Content-Range": "bytes */" + size }).end(); return }
      const { start, end, status } = range
      if (status === 206) res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`)
      res.writeHead(status, { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 })
      if (!size || req.method === "HEAD") res.end()
      else await pipeline(handle.createReadStream({ start, end, autoClose: false }), res)
    } catch {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    } finally { if (handle) await handle.close() }
  })
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve) })
  origin = "http://127.0.0.1:" + server.address().port
  return { url: origin + "/" + token + "/index.html", close() { server.close(); server.closeAllConnections() } }
}
module.exports = { openHost, extent }
