import assert from "node:assert/strict"
import test from "node:test"
import {fileURLToPath} from "node:url"
import {runnerImport} from "vite"

const source=fileURLToPath(new URL("../../src/designer/canvas-snapping.ts",import.meta.url))
const {module:{snapPointer,neighboringGaps}}=await runnerImport(source,{configFile:false})
const scene={box:{x:11,y:12,width:6,height:4},objects:[],viewport:{x:-1000,y:-1000,width:2000,height:2000},
  origin:{x:4,y:3},units:{x:2,y:1.5},zoom:2}

test("grid moves use logical units, the projected origin and the CSS-pixel capture distance",()=>{
  assert.deepEqual(snapPointer(scene,{x:14,y:0},{snapGrid:true}),{x:18,y:0})
  assert.deepEqual(snapPointer(scene,{x:12,y:0},{snapGrid:true}),{x:12,y:0})
  assert.deepEqual(snapPointer(scene,{x:14,y:0},{gridlines:true}),{x:14,y:0})
})

test("hidden and locked guides can snap independently of editor visibility",()=>{
  const guide={axis:"x",position:8,locked:true,id:"locked-guide"}
  const view={snapGuides:true,guidesVisible:false,drawingGuides:[guide]}
  assert.deepEqual(snapPointer(scene,{x:14,y:0},view),{x:12,y:0})
  assert.deepEqual(snapPointer(scene,{x:14,y:0},{...view,snapGuides:false}),{x:14,y:0})
})

test("equal spacing uses the two facing edges of peers in the same band",()=>{
  const box={x:17,y:12,width:8,height:4}
  const objects=[{x:0,y:12,width:10,height:4},{x:40,y:13,width:5,height:8},{x:70,y:40,width:10,height:4}]
  assert.deepEqual(neighboringGaps(box,objects,"x"),{before:10,after:40,leading:7,trailing:15})
  assert.deepEqual(snapPointer({...scene,box,objects,zoom:1},{x:1,y:0},{snapObjects:true}),{x:4,y:0})
  // An off-band object's edge is still an alignment target when it is closer.
  const competing=[...objects,{x:28,y:40,width:10,height:4}]
  assert.deepEqual(neighboringGaps(box,competing,"x"),neighboringGaps(box,objects,"x"))
  assert.deepEqual(snapPointer({...scene,box,objects:competing,zoom:1},{x:1,y:0},{snapObjects:true}),{x:3,y:0})
})

test("aspect-locked corner snapping starts at the dominant-axis resize result",()=>{
  const grip={x:60,y:40}
  const corner={...scene,zoom:1,handle:grip,direction:{x:100,y:50},
    resizeAxes:{x:{x:100,y:0},y:{x:0,y:50},handle:{x:1,y:1}}}
  // A 20 px horizontal drag grows both dimensions by 20%. The guide is
  // two pixels beyond that grip. Orthogonal projection would miss the guide.
  const guides={snapGuides:true,drawingGuides:[{id:"v",axis:"x",position:39,locked:false}]}
  assert.deepEqual(snapPointer(corner,{x:20,y:0},guides),{x:22,y:11})
  const side={...corner,direction:{x:0,y:50},resizeAxes:{...corner.resizeAxes,handle:{x:0,y:1}}}
  assert.deepEqual(snapPointer(side,{x:20,y:0},guides),{x:20,y:0})
})
