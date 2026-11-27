import assert from "node:assert/strict"
import test from "node:test"
import {fileURLToPath} from "node:url"
import {runnerImport} from "vite"

const load=async name=>(await runnerImport(fileURLToPath(new URL("../../src/"+name,import.meta.url)),{configFile:false})).module
const {projectSelectionBox,selectionGrip}=await load("designer/canvas-selection.ts")
const {mainMenuSize,rowContentBox,SizingMode}=await load("core/menu-document.ts")
const frame=(a,b,c,d,e,f)=>({a,b,c,d,e,f,transformPoint:({x,y})=>({x:a*x+c*y+e,y:b*x+d*y+f})})

test("asymmetric caption padding contributes to Content outer geometry and its grips",()=>{
  const row="MENUPAGE_START_MENU/entry/1"
  const spacing={"layout.paddingLeft":13,"layout.paddingTop":3,"layout.paddingRight":18,"layout.paddingBottom":9}
  const size=mainMenuSize(row,{},{
    [row]:{"layout.sizing":SizingMode.Content,...spacing},
  },{width:60,height:14})
  assert.deepEqual(size,{sizing:SizingMode.Content,width:91,height:26})
  const content=rowContentBox({x:76.5,y:14},size,{left:13,top:3,right:18,bottom:9})
  assert.deepEqual(content,{left:44,top:17,width:60,height:14,anchorX:74})
  const box={x:31,y:14,width:size.width,height:size.height}
  assert.deepEqual(projectSelectionBox(box),{x:31,y:14,width:91,height:26})
  assert.deepEqual(selectionGrip(box,[-1,-1]),{x:31,y:14})
  assert.deepEqual(selectionGrip(box,[1,1]),{x:122,y:40})
})

test("fixed layout dimensions stay fixed even when caption padding covers the content",()=>{
  const row="MENUPAGE_START_MENU/entry/1"
  const outer=mainMenuSize(row,{},{
    [row]:{"layout.sizing":SizingMode.Fixed,"layout.width":30,"layout.height":12},
  },{width:60,height:14})
  const content=rowContentBox({x:16,y:4},outer,{left:14,right:19,top:8,bottom:8})
  assert.equal(content.width,0)
  assert.equal(content.height,0)
  const box={x:1,y:4,width:outer.width,height:outer.height}
  assert.deepEqual(projectSelectionBox(box),{x:1,y:4,width:30,height:12})
  assert.deepEqual(selectionGrip(box,[0,1]),{x:16,y:16})
})

test("transformed layout envelopes use the same corners as the transformed grips",()=>{
  const box={x:5,y:10,width:20,height:12}
  const transforms=[frame(0,2,-3,0,100,30),frame(-1,.5,.25,2,7,-8)]
  for(const transform of transforms){
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(handle=>selectionGrip(box,handle,transform))
    const x=Math.min(...corners.map(point=>point.x)),y=Math.min(...corners.map(point=>point.y))
    const width=Math.max(...corners.map(point=>point.x))-x,height=Math.max(...corners.map(point=>point.y))-y
    assert.deepEqual(projectSelectionBox(box,transform),{x,y,width,height})
  }
})

test("a partially out-of-viewport frame keeps the complete right edge and grip",()=>{
  const box={x:173,y:9,width:73,height:70}
  const identity=frame(1,0,0,1,0,0)
  // The 200-pixel viewport can clip paint. The editable edge stays at 246.
  assert.deepEqual(projectSelectionBox(box,identity),box)
  assert.deepEqual(selectionGrip(box,[1,0],identity),{x:246,y:44})
})
