import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile,writeFile} from 'node:fs/promises'
import {stripTypeScriptTypes} from 'node:module'
import {chromium} from 'playwright'

const [baseline = 'HEAD', output] = process.argv.slice(2)
const sourcePath = 'src/designer/canvas-selection.ts'
const revision = execFileSync('git',['rev-parse','--verify',`${baseline}^{commit}`],{encoding:'utf8'}).trim()
const before = execFileSync('git',['show',`${revision}:${sourcePath}`],{encoding:'utf8'})
const after = await readFile(sourcePath,'utf8')
const sourceUrl = source => 'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64')
const browser = await chromium.launch({channel:'chrome'})
try {
  const page = await browser.newPage({viewport:{width:1000,height:800},deviceScaleFactor:1})
  const result = await page.evaluate(async ({before,after})=>{
    const baseline = (await import(before)).marqueeOwners
    const candidate = (await import(after)).marqueeOwners
    const viewport={width:800,height:600}
    function rect(x,y,width,height){ return {x,y,width,height} }
    function pathFor({x,y,width,height}){
      const path = new Path2D()
      path.rect(x,y,width,height)
      return path
    }
    function rectangle(owner,bounds,clips=[]){return {owner,bounds,clips,path:pathFor(bounds),rectangular:true}}
    const probeRegions = [
      rectangle('inside',rect(2,1,30,20)),rectangle('on-edge',rect(40,1,1,15)),
      rectangle('away',rect(41,1,1,15)),rectangle('outside-viewport',rect(801,1,1,15)),
      rectangle('fractional',rect(40.9,1,0.2,0.2)),rectangle('zero-width',rect(2,1,0,1)),
      rectangle('clipped-away',rect(2,1,30,20),[pathFor(rect(42,1,30,20))]),
      rectangle('clip-intersections',rect(2,1,30,20),[pathFor(rect(2,1,15,20)),pathFor(rect(31,1,2,20))]),
    ]
    const exactMarquee=rect(0,0,41,40)
    const expected=['inside','on-edge']
    function same(a,b){return a.length===b.length && a.every((id,i)=>id===b[i])}
    const directExpected = candidate(exactMarquee,probeRegions.filter(region=>region.owner!=='fractional'),viewport)
    if(!same(directExpected,expected))throw Error('Known geometry differs: '+directExpected)
    for(let i=0;i<300;i++){
      const box=rect(1+(i*83)%400/10,i%8/10,(i*27)%431/10,(i*19)%320/10)
      if(!same(baseline(box,probeRegions,viewport),candidate(box,probeRegions,viewport)))throw Error('Edge case differs at '+i)
    }
    function fixture(count,mixed){
      return Array.from({length:count},(_,i)=>{
        const bounds=rect((i*53)%700+(i%4)/4,(i*47)%494,50+i%95,30+i%66)
        if(!mixed || i%20<15)return rectangle(i,bounds)
        if(i%20>=18){
          const {x,y,width,height}=bounds
          return rectangle(i,bounds,[pathFor(rect(x+width/3,y+height/3,width/3,height/3))])
        }
        const {x,y,width,height}=bounds
        const path=new Path2D()
        path.moveTo(x+width/2,y)
        path.lineTo(x+width,y+height/2)
        path.lineTo(x+width/2,y+height)
        path.lineTo(x,y+height/2)
        path.closePath()
        return {owner:i,bounds,path,clips:[]}
      })
    }
    const timed=[]
    const sampleBoxes=[rect(0,0,800,600),rect(51,93,525,379),rect(186.71,213.53,407.18,243.47)]
    const stats=values=>{
      const sorted=[...values].sort((a,b)=>a-b)
      return {medianMs:sorted[sorted.length/2],p95Ms:sorted[Math.ceil(sorted.length*.95)-1],maxMs:sorted.at(-1)}
    }
    for(const count of [250,2000])for(const mixed of [false,true]){
      const regions=fixture(count,mixed)
      const selected=sampleBoxes.map(box=>{
        const expected=baseline(box,regions,viewport),actual=candidate(box,regions,viewport)
        if(!same(expected,actual))throw Error(`Selection differs at ${count} elements, mixed=${mixed}`)
        return expected.length
      })
      const samples=[[],[]], methods=[baseline,candidate]
      for(let sample=-6;sample<30;sample++){
        const box=sampleBoxes[(sample+6)%sampleBoxes.length]
        const first=Math.abs(sample%2)
        for(const side of [first,1-first]){
          const start=performance.now()
          const size=methods[side](box,regions,viewport).length
          const elapsed=performance.now()-start
          if(size!==selected[(sample+6)%sampleBoxes.length])throw Error('Selection count changed during timing')
          if(sample>=0)samples[side].push(elapsed)
        }
      }
      const prototype=OffscreenCanvasRenderingContext2D.prototype
      const read=prototype.getImageData
      const reads=methods.map(method=>{
        let count=0
        prototype.getImageData=function(...args){count++;return read.apply(this,args)}
        try{method(sampleBoxes[0],regions,viewport)}finally{prototype.getImageData=read}
        return count
      })
      timed.push({visibleElements:count,gestures:selected.length,selected,pathMix:mixed?'75% rectangles, 15% polygons, 10% clipped rectangles':'100% rectangles',
        before:{...stats(samples[0]),fullMarqueeReadbacks:reads[0]},after:{...stats(samples[1]),fullMarqueeReadbacks:reads[1]}})
    }
    return {viewport,edgeCases:301,samplePairsPerFixture:30,timed}
  },{before:sourceUrl(before),after:sourceUrl(after)})
  const report={baseline:revision,host:process.platform,browser:browser.version(),...result}
  assert.equal(report.timed.length,4)
  const json=JSON.stringify(report,null,2)+'\n'
  if(output)await writeFile(output,json)
  process.stdout.write(json)
} finally {
  await browser.close()
}
