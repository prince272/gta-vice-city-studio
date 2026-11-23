import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {createHash} from "node:crypto"
import {fileURLToPath} from "node:url"
import {PNG} from "playwright-core/lib/utilsBundle"

const root=path.resolve(fileURLToPath(new URL("../",import.meta.url)))
const reference=path.join(root,"out/test-runs/source-reference")
const run=path.join(root,"out/test-runs/embedded-engine")
const digest=data=>createHash("sha256").update(data).digest("hex")
await fs.mkdir(reference,{recursive:true})
const profile=path.join(reference,"stock-glyphs.json")
let record
try{record=JSON.parse(await fs.readFile(profile))}catch(e){
  if(e.code!=="ENOENT") throw e
  const previous=JSON.parse(await fs.readFile(path.join(run,"previous-pass/observations.json")))
  const capture=await fs.readFile(path.join(run,"previous-pass/main-menu.png"))
  assert.equal(previous.engine.artifacts["reVC.wasm"],"9187bb5d61c487a4716215257b7484750a0d11e2d4add19d8f0633f75fc1b85f")
  assert.equal(previous.outcome,"Passed")
  const main=previous.checks.find(row=>row.id==="main-menu")
  assert.equal(main.screen,29);assert.equal(main.fade,255);assert.equal(main.revision,0)
  assert.equal(digest(capture),previous.checks.find(row=>row.id==="options").mainCapture)
  record={source:"Embedded reVC diagnostic before glyph adaptation. Original retail capture remains outstanding.",
    engine:previous.engine,state:main,capture:digest(capture)}
  await fs.writeFile(path.join(reference,"main-menu.png"),capture,{flag:"wx"})
  await fs.writeFile(profile,JSON.stringify(record,null,2),{flag:"wx"})
}
function mask(data) {
  const {width,height,data:rgba}=PNG.sync.read(data)
  const scale=Math.min(width/1280,height/720),dx=(width-scale*1280)/2,dy=(height-scale*720)/2
  let l=width,t=height,r=-1,b=-1
  const points=new Set()
  for(let y=Math.round(dy+197/448*720*scale);y<dy+227/448*720*scale;y++)
    for(let x=Math.floor(width*.34);x<width*.66;x++){
      const i=(y*width+x)*4,[red,green,blue]=rgba.subarray(i,i+3)
      if(red>195 && blue>155 && red-green>45 && blue-green>28){
        l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
        points.add(y*width+x)
      }
    }
  assert.ok(points.size>50,"Options caption is absent from the source band")
  return {left:(l-dx)/scale,top:(t-dy)/scale,width:(r-l+1)/scale,height:(b-t+1)/scale,pixels:points.size}
}
const original=await fs.readFile(path.join(reference,"main-menu.png"))
assert.equal(digest(original),record.capture)
const current=await fs.readFile(path.join(run,"main-menu.png"))
const build=JSON.parse(await fs.readFile(path.join(root,"docs/local-state/engine-build.json")))
const comparison={reference:record.capture,sourceProfile:record.engine.artifacts["reVC.wasm"],
  current:digest(current),candidate:build.artifacts["reVC.wasm"],caption:"Options",referenceRaster:[1280,720],
  stock:mask(original),adapted:mask(current),status:"Measurement only. Authenticated retail equivalence remains open."}
await fs.writeFile(path.join(root,"docs/local-state/options-font-comparison.json"),JSON.stringify(comparison,null,2))
console.log(comparison)
