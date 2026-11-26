// Read only the independently fingerprinted PC loading cover. Output is metadata.
const assert = require("node:assert/strict")
const {createHash} = require("node:crypto")
const fs = require("node:fs/promises")
const path = require("node:path")
const {readSplashPixels} = require("../src/studio/main/splash-assets.cjs")

async function main() {
  const root = await fs.realpath(process.argv[2] || "game-data")
  const file = "txd/LOADSC0.TXD"
  const bytes = await fs.readFile(path.join(root, file))
  const sha256 = createHash("sha256").update(bytes).digest("hex")
  assert.equal(sha256, "39cc0161d24f5c026b6af771df976bc285bdd3c4f078bd5f2075601843ec311d",
    "The selected file differs from the reviewed loading cover")
  const {rgba, width, height} = await readSplashPixels(root, {
    path: file, texture: "loadsc0", sha256, size: bytes.length,
  })
  // Half-open boxes in the 512px image. The narrow diagonal samples the pink
  // stroke along the underline. The upper box covers the stacked lettering.
  const regions = [
    {role: "script underline", hex: "e27cb7", box: [235, 219, 279, 240], expected: 94},
    {role: "script underline shaded edge", hex: "a86f8d", box: [235, 219, 279, 240], expected: 18},
    {role: "letter face", hex: "ffffff", box: [206, 59, 306, 181], expected: 5426},
    {role: "letter outline", hex: "000000", box: [206, 59, 306, 181], expected: 2557},
  ]
  for (const region of regions) {
    const [left, top, right, bottom] = region.box
    const colour = Buffer.from(region.hex + "ff", "hex")
    let count = 0
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const offset = (y * width + x) * 4
        if (colour.every((value, channel) => rgba[offset + channel] === value)) count++
      }
    }
    assert.equal(count, region.expected)
    region.count = count
  }
  const panelFile = "txd/LOADSC10.TXD"
  const panelBytes = await fs.readFile(path.join(root,panelFile))
  const panelHash = createHash("sha256").update(panelBytes).digest("hex")
  assert.equal(panelHash,"5c60109f740f83efb280d47aa08a2887fc85f747ac73ea3813e5511a2f476755")
  const panel = await readSplashPixels(root,{path:panelFile, texture:"loadsc10", sha256:panelHash, size:panelBytes.length})
  const master = await fs.readFile(path.join(__dirname,"../src/studio/renderer/brand/studio.svg"),"utf8")
  const gradients = {}
  // Logo research uses the left lit panel. Equal rows across independent
  // columns separate its vertical ramp from linework and quantized edges.
  for (const [id, rows] of Object.entries({rose:[128,127,126,125,124], reverse:[130,129,128]})) {
    const stops = [...master.match(new RegExp('<linearGradient id="'+id+'"[^>]*>([\\s\\S]*?)</linearGradient>'))[1]
      .matchAll(/<stop(?: offset="([^"]+)")? stop-color="(#[A-F0-9]+)"/g)]
    assert.equal(stops.length,rows.length)
    gradients[id] = rows.map((y,index)=>{
      const rgb = x=>Buffer.from(panel.rgba.subarray((y*panel.width+x)*4,(y*panel.width+x)*4+3)).toString("hex")
      const hex = "#"+rgb(30).toUpperCase()
      for (const x of [14,50,58]) assert.equal(rgb(x),rgb(30))
      const offset = (rows[0]-y)/(rows[0]-rows.at(-1))
      assert.equal(stops[index][2], hex)
      assert.ok(Math.abs(Number(stops[index][1] || 0)-offset)<0.000001)
      return {y, hex, rgb:Array.from(Buffer.from(hex.slice(1),"hex")), offset}
    })
  }
  const depthOffset = (30 * panel.width + 30) * 4
  const depth = "#" + Buffer.from(panel.rgba.subarray(depthOffset, depthOffset + 3)).toString("hex").toUpperCase()
  assert.equal(depth, "#6E2232")
  assert.ok(master.includes('transform="translate(0 2)" fill="'+depth+'"'))
  assert.ok(master.includes('rx="27" fill="#000000"'))
  console.log(JSON.stringify({file, sha256, width, height, regions,
    gradientSource:{file:panelFile,sha256:panelHash,columns:[14,30,50,58],depth:{x:30,y:30,hex:depth},gradients}}, null, 2))
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
