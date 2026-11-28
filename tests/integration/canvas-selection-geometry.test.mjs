import assert from "node:assert/strict"
import test from "node:test"
import {fileURLToPath} from "node:url"
import {runnerImport} from "vite"

const load=async name=>(await runnerImport(fileURLToPath(new URL("../../src/"+name,import.meta.url)),{configFile:false})).module
const {projectSelectionBox,selectionGrip}=await load("designer/canvas-selection.ts")
const {resizeCursor,rotationCursor}=await load("studio/renderer/canvas-cursor.ts")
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

test("resize directions quantize the projected axis and are equal at opposite grips",()=>{
  assert.deepEqual([{x:1,y:0},{x:1,y:1},{x:0,y:1},{x:-1,y:1}].map(resizeCursor),
    ["ew-resize","nwse-resize","ns-resize","nesw-resize"])
  assert.equal(resizeCursor({x:-2,y:-2}),"nwse-resize")
  assert.equal(resizeCursor({x:0.1,y:3}),"ns-resize")
  assert.equal(resizeCursor({x:4,y:-2}),"nesw-resize")
})

test("opposite resize grips agree at each direction boundary",()=>{
  const boundaries=[
    [22.5,"ew-resize","nwse-resize"],
    [67.5,"nwse-resize","ns-resize"],
    [112.5,"ns-resize","nesw-resize"],
    [157.5,"nesw-resize","ew-resize"],
  ]
  function cursorsAt(degrees){
    const radians=degrees*Math.PI/180
    const x=Math.cos(radians),y=Math.sin(radians)
    return [resizeCursor({x,y}),resizeCursor({x:-x,y:-y})]
  }
  for(const [angle,before,after] of boundaries){
    const [first,opposite]=cursorsAt(angle)
    assert.equal(first,opposite,`Opposite grips disagree at ${angle}°`)
    assert.ok([before,after].includes(first))
    assert.deepEqual(cursorsAt(angle-0.0001),[before,before])
    assert.deepEqual(cursorsAt(angle+0.0001),[after,after])
  }
})

test("rotation cursors follow visible corners through turns and reflections",()=>{
  const local=[{x:-200,y:-10},{x:200,y:-10},{x:200,y:10},{x:-200,y:10}]
  function directions(turn,mirror=1){
    const radians=turn*Math.PI/180
    const sin=Math.sin(radians),cos=Math.cos(radians)
    const corners=local.map(({x,y})=>({x:mirror*x*cos-y*sin,y:mirror*x*sin+y*cos}))
    return corners.map((_,index)=>{
      const value=rotationCursor(corners,index)
      assert.match(value,/ 12 12, default$/)
      const svg=decodeURIComponent(value.split('"')[1].slice("data:image/svg+xml,".length))
      assert.match(svg,/width="24" height="24"/)
      return (Number(svg.match(/rotate\((\d+) 12 12\)/)[1])-90+360)%360
    })
  }
  const initial=[225,315,45,135]
  for(const turn of [0,15,30,45,60,90,135,180,225,270,315,359,-45,360,720]){
    const roundedTurn=Math.round(turn/45)*45
    assert.deepEqual(directions(turn),initial.map(angle=>(angle+roundedTurn+360)%360),
      `Each corner follows the nearest 45° direction at ${turn}°`)
  }
  assert.deepEqual(directions(90,-1),[45,315,225,135])
})
