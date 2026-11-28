import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"
import { arrangeContainer } from "../../src/designer/container-layout.ts"
import { arrangeHierarchy } from "../../src/designer/container-scene.ts"

const emitted = path.resolve("out/game-builds/wasm-release/src")
let presenter

before(async () => {
  const { default: createPresenter } = await import(pathToFileURL(path.join(emitted, "studio-design.mjs")).href)
  const wasmBinary = await readFile(path.join(emitted, "studio-design.wasm"))
  presenter = await createPresenter({ wasmBinary })
  assert.equal(typeof presenter._studioArrangeContainer, "function", "build the current studio-design target")
})

const Free = 0, Column = 1, Row = 2, Grid = 3
const Fixed = 0, Between = 1, Around = 2, Evenly = 3
const Hug = -1

function settings({
  flow = Column, alignment = 0, spacing = Fixed, gap = 0, columns = 2,
  rowGap = 0, columnGap = 0, padding = [0, 0, 0, 0], width = Hug, height = Hug,
  tracks = 0, wrap = false, wrapGap = 0
} = {}) {
  return [flow, alignment, spacing, gap, columns, rowGap, columnGap, ...padding, width, height, tracks, Number(wrap), wrapGap]
}

function child(width, height, {
  x = 0, y = 0, margins = [0, 0, 0, 0], fillWidth = false, fillHeight = false,
  minWidth = 0, maxWidth = -1, minHeight = 0, maxHeight = -1
} = {}) {
  return [width, height, x, y, ...margins, Number(fillWidth), Number(fillHeight), minWidth, maxWidth, minHeight, maxHeight]
}

function arrange(settings, children) {
  const bytes = Float32Array.BYTES_PER_ELEMENT
  const childData = children.flat()
  const outputLength = 4 * (1 + children.length)
  const outputOffset = settings.length + childData.length + 1
  const length = outputOffset + outputLength + 1
  const pointer = presenter._malloc(length * bytes)
  assert.ok(pointer, "allocate private solver arguments")
  try {
    const base = pointer / bytes
    const heap = presenter.HEAPF32
    heap.set(settings, base)
    heap.set(childData, base + settings.length)
    heap.fill(NaN, base + outputOffset, base + outputOffset + outputLength)
    heap[base + outputOffset - 1] = 137
    heap[base + outputOffset + outputLength] = 251
    const accepted = presenter._studioArrangeContainer(
      pointer, pointer + bytes * settings.length, children.length, pointer + bytes * outputOffset
    )
    const result = presenter.HEAPF32
    assert.equal(result[base + outputOffset - 1], 137, "output before first box")
    assert.equal(result[base + outputOffset + outputLength], 251, "output after final box")
    assert.deepEqual(Array.from(result.subarray(base, base + settings.length)), settings, "preserve settings")
    assert.deepEqual(Array.from(result.subarray(base + settings.length, base + settings.length + childData.length)), childData, "preserve child inputs")
    return {
      accepted,
      boxes: Array.from({ length: children.length + 1 }, (_, index) => {
        const start = base + outputOffset + 4 * index
        return Array.from(result.subarray(start, start + 4))
      })
    }
  } finally {
    presenter._free(pointer)
  }
}

function resolved(config, children) {
  const result = arrange(settings(config), children)
  assert.equal(result.accepted, 1)
  return result.boxes
}

test("Logo drawing restores the stock clip after a move", () => {
  assert.equal(typeof presenter._studioLogo, "function", "build the current studio-design target")
  const pose = [27, 8]
  const stockClip = [34, 11, 196, 185]
  const draw = ([x, y]) => {
    const start = presenter._studioLogo(800, 600, x, y) / Float32Array.BYTES_PER_ELEMENT
    return Array.from(presenter.HEAPF32.subarray(start, start + 4))
  }
  assert.deepEqual(draw(pose), stockClip, "Initial stock clip")
  const movement = [
    [[35.53, 15.3], [44, 20, 207, 195]],
    [[44.07, 22.6], [55, 30, 218, 204]],
    [[52.6, 29.9], [66, 40, 228, 214]],
    [[61.13, 37.2], [76, 50, 239, 224]],
    [[69.67, 44.5], [87, 60, 250, 234]],
    [[78.2, 51.8], [98, 69, 260, 243]],
  ]
  for (const [point, clip] of movement) assert.deepEqual(draw(point), clip, "Draw the requested move pose " + point)
  assert.deepEqual(draw(pose), stockClip, "Returning to the stock pose restores all clip edges")
})

test("Prompt Column fixture changes only the authored edge and gap", () => {
  const pair = [child(40, 20), child(60, 30)]
  const config = { flow: Column, width: 160, alignment: 2, padding: [8, 5, 12, 9], gap: 6 }
  assert.deepEqual(resolved(config, pair), [[0, 0, 160, 70], [108, 5, 40, 20], [88, 31, 60, 30]])
  const insetRight = { ...config, padding: [8, 5, 16, 9] }
  assert.deepEqual(resolved(insetRight, pair), [[0, 0, 160, 70], [104, 5, 40, 20], [84, 31, 60, 30]])
  assert.deepEqual(resolved({ ...insetRight, gap: 10 }, pair), [[0, 0, 160, 74], [104, 5, 40, 20], [84, 35, 60, 30]])
})

test("Free keeps fractional explicit poses and includes the negative extent in Hug", () => {
  const children = [child(15, 10, { x: -20.25, y: -12.5 }), child(12, 6, { x: 5.75, y: 8.5 })]
  assert.deepEqual(resolved({ flow: Free }, children), [
    [-20.25, -12.5, 38, 27], [-20.25, -12.5, 15, 10], [5.75, 8.5, 12, 6]
  ])
})

test("Column uses signed, owner-local margins and a single inter-child gap", () => {
  const children = [
    child(20, 10, { margins: [-2, 3, 5, -1] }),
    child(20, 10, { margins: [1, -2, 0, 2] })
  ]
  assert.deepEqual(resolved({ flow: Column, width: 100, gap: 4 }, children), [
    [0, 0, 100, 26], [-2, 3, 20, 10], [1, 14, 20, 10]
  ])
})

test("Grid distinguishes content and equal tracks and uses separate row and column gaps", () => {
  const children = [child(20, 10), child(40, 7), child(30, 16)]
  const grid = { flow: Grid, columns: 2, rowGap: 5, columnGap: 10 }
  assert.deepEqual(resolved(grid, children), [[0, 0, 80, 31], [0, 0, 20, 10], [40, 0, 40, 7], [0, 15, 30, 16]])
  assert.deepEqual(resolved({ ...grid, width: 90, tracks: 1 }, children), [
    [0, 0, 90, 31], [0, 0, 20, 10], [50, 0, 40, 7], [0, 15, 30, 16]
  ])
})

test("distributed Row consumes surplus and preserves perpendicular alignment", () => {
  const children = [child(20, 8), child(20, 8), child(20, 8)]
  for (const [spacing, origins] of [[Between, [0, 50, 100]], [Around, [10, 50, 90]], [Evenly, [15, 50, 85]]]) {
    const boxes = resolved({ flow: Row, alignment: 6, spacing, width: 120, height: 20, gap: 7 }, children)
    assert.deepEqual(boxes, [[0, 0, 120, 20], ...origins.map(x => [x, 12, 20, 8])])
    const crowded = resolved({ flow: Row, spacing, width: 55, height: 8, gap: 7 }, children)
    assert.deepEqual(crowded, [[0, 0, 55, 8], [0, 0, 20, 8], [20, 0, 20, 8], [40, 0, 20, 8]])
  }
})

test("Row divides remaining definite space among Fill children after fixed siblings, padding and gaps", () => {
  const children = [child(20, 8), child(5, 7, { fillWidth: true }), child(3, 6, { fillWidth: true })]
  const config = { flow: Row, width: 120, padding: [4, 0, 6, 0], gap: 5 }
  assert.deepEqual(resolved(config, children), [[0, 0, 120, 8], [4, 0, 20, 8], [29, 0, 40, 7], [74, 0, 40, 6]])
})

test("Hug rejects same-axis Fill, while perpendicular definite allocation remains eligible", () => {
  for (const [axis, childPolicy] of [["width", { fillWidth: true }], ["height", { fillHeight: true }]]) {
    const config = { flow: Column, width: 80, height: 30, [axis]: Hug }
    assert.equal(arrange(settings(config), [child(15, 10, childPolicy)]).accepted, 0)
  }
  const config = { flow: Column, height: 30, padding: [2, 3, 4, 5] }
  assert.deepEqual(resolved(config, [child(15, 10, { fillHeight: true })]), [[0, 0, 21, 30], [2, 3, 15, 22]])
})

test("Auto Layout redistributes Fill after applying competing child size limits", () => {
  const allocation=arrange(settings({flow:Row,width:100,height:40,alignment:4}),[
    child(0,10,{fillWidth:true,minWidth:60}),
    child(0,0,{fillWidth:true,maxWidth:45,fillHeight:true,maxHeight:12}),
  ])
  assert.equal(allocation.accepted,1)
  assert.deepEqual(allocation.boxes.map(box=>box.map(value=>Math.round(value*10000)/10000)),
    [[0,0,100,40],[0,15,60,10],[60,14,40,12]])

  const capped=arrange(settings({flow:Row,width:100,height:20,spacing:Between}),[
    child(0,10,{fillWidth:true,maxWidth:20}),child(0,10,{fillWidth:true,maxWidth:20}),
  ])
  assert.deepEqual(capped.boxes,[[0,0,100,20],[0,0,20,10],[80,0,20,10]])

  const wrapped=arrange(settings({flow:Row,width:100,wrap:true,wrapGap:3}),[
    child(60,12),child(0,10,{fillWidth:true,minWidth:60}),
  ])
  assert.deepEqual(wrapped.boxes,[[0,0,100,25],[0,0,60,12],[0,15,100,10]])
  assert.equal(arrange(settings({flow:Row,width:100}),[child(0,10,{minWidth:60,maxWidth:45})]).accepted,0)
})

test("equal tracks preserve the requested column count with a partial first row", () => {
  const boxes = resolved({flow:Grid,width:100,columns:2,columnGap:10,tracks:1}, [child(12,8,{fillWidth:true})])
  assert.deepEqual(boxes, [[0,0,100,8], [0,0,45,8]])
})

test("Row and Column accept signed box gaps, including gaps that reverse the child positions", () => {
  const children = [child(20, 10), child(20, 10), child(20, 10)]
  assert.deepEqual(resolved({flow: Row, gap: -5}, children), [
    [0, 0, 50, 10], [0, 0, 20, 10], [15, 0, 20, 10], [30, 0, 20, 10]
  ])
  assert.deepEqual(resolved({flow: Row, gap: -100, padding: [3, 4, 7, 5]}, children), [
    [0, 0, 190, 19], [163, 4, 20, 10], [83, 4, 20, 10], [3, 4, 20, 10]
  ])
  assert.deepEqual(resolved({flow: Column, gap: -25}, children), [
    [0, 0, 20, 40], [0, 30, 20, 10], [0, 15, 20, 10], [0, 0, 20, 10]
  ])
})

test("horizontal Wrap uses inner width, aligns each row and hugs the wrapped height", () => {
  const children = [child(30, 10), child(40, 20), child(35, 8), child(80, 5)]
  const config = {flow: Row, width: 100, alignment: 4, gap: 5, wrap: true, wrapGap: 7, padding: [10, 3, 10, 4]}
  assert.deepEqual(resolved(config, children), [
    [0, 0, 100, 54], [12.5, 8, 30, 10], [47.5, 3, 40, 20], [32.5, 30, 35, 8], [10, 45, 80, 5]
  ])
  assert.deepEqual(resolved({...config, width: Hug}, children), resolved({...config, width: Hug, wrap: false}, children))
})

test("vertical Wrap uses inner height, aligns columns independently and keeps an oversized child intact", () => {
  const children = [child(10, 20), child(15, 30), child(25, 22), child(8, 70)]
  const config = {flow: Column, height: 70, width: 80, alignment: 8, gap: 5, wrap: true, wrapGap: 3, padding: [5, 4, 5, 6]}
  assert.deepEqual(resolved(config, children), [
    [0, 0, 80, 70], [26, 9, 10, 20], [21, 34, 15, 30], [39, 42, 25, 22], [67, 4, 8, 70]
  ])
})

test("Wrap accounts for overlapping children before breaking a line", () => {
  const children = [child(30, 10), child(30, 10), child(30, 10)]
  assert.deepEqual(resolved({flow: Row, width: 60, gap: -10, wrap: true, wrapGap: 4}, children), [
    [0, 0, 60, 24], [0, 0, 30, 10], [20, 0, 30, 10], [0, 14, 30, 10]
  ])
})

test("Wrap allocates Fill separately on each line using minimum main-axis margin claims", () => {
  const children = [child(50, 15), child(100, 8, {fillWidth: true, margins: [2, 0, 3, 0]}),
    child(35, 12), child(5, 10, {fillWidth: true, fillHeight: true})]
  const config = {flow: Row, width: 90, height: 50, gap: 5, wrap: true, wrapGap: 4, padding: [4, 0, 6, 0]}
  assert.deepEqual(resolved(config, children), [
    [0, 0, 90, 50], [4, 0, 50, 15], [61, 0, 20, 8], [4, 19, 35, 12], [44, 19, 40, 12]
  ])
})

test("Fill counts signed gaps but fits the entire line footprint when origins reverse", () => {
  const fill = child(12, 8, {fillWidth: true})
  assert.deepEqual(resolved({flow: Row, width: 100, gap: -10}, [fill, fill]), [
    [0, 0, 100, 8], [0, 0, 55, 8], [45, 0, 55, 8]
  ])
  assert.deepEqual(resolved({flow: Row, width: 100, gap: -100}, [child(10, 8), fill]), [
    [0, 0, 100, 8], [90, 0, 10, 8], [0, 0, 100, 8]
  ])
})

test("empty and single-child Wrap add no cross gap while bad settings are rejected", () => {
  const config = {flow: Row, wrap: true, wrapGap: 12, gap: -5, padding: [2, 3, 4, 5]}
  assert.deepEqual(resolved(config, []), [[0, 0, 6, 8]])
  assert.deepEqual(resolved({...config, width: 100, height: 40, alignment: 8}, [child(35, 8)]), [
    [0, 0, 100, 40], [61, 27, 35, 8]
  ])
  assert.equal(arrange(settings({...config, wrap: 2}), []).accepted, 0)
  assert.equal(arrange(settings({...config, wrapGap: -1}), []).accepted, 0)
})

const SceneHug = 0, SceneFixed = 1, SceneFill = 2
const sceneSettings = (flow, width, height, {widthPolicy=SceneFixed, heightPolicy=SceneFixed, gap=0, wrap=false, wrapGap=0}={}) => ({
  "layout.flow":flow, "layout.childAlignment":0, "layout.spacing":0, "layout.gap":gap,
  "layout.gridColumns":2, "layout.gridTracks":0, "layout.rowGap":0, "layout.columnGap":0,
  "layout.widthPolicy":widthPolicy, "layout.heightPolicy":heightPolicy, "layout.width":width, "layout.height":height,
  "layout.wrap":Number(wrap), "layout.wrapGap":wrapGap,
})

function solveScene(defaults, measures, hierarchy) {
  let arrangeCalls=0
  const measured=new Set()
  const result=arrangeHierarchy({parents:hierarchy},{},defaults,id=>{
    assert.ok(!measured.has(id),`measured twice: ${id}`)
    measured.add(id)
    const [width,height]=measures[id]??[0,0]
    return {x:0,y:0,width,height}
  }, (...args)=>{arrangeCalls++; return arrangeContainer(presenter,...args)}, Object.keys(hierarchy))
  return {...result,arrangeCalls}
}

const hierarchy = {grand:"screen", parent:"grand", fixed:"parent", wrap:"parent",
  first:"wrap", second:"wrap", third:"wrap", follower:"grand"}

test("a nested Row remeasures Hug height at the allocated width before its ancestors lay out siblings", () => {
  const defaults = {
    grand:sceneSettings(Column,100,0,{heightPolicy:SceneHug,gap:4}),
    parent:sceneSettings(Row,100,0,{heightPolicy:SceneHug,gap:5}),
    wrap:sceneSettings(Row,0,0,{widthPolicy:SceneFill,heightPolicy:SceneHug,gap:4,wrap:true,wrapGap:6}),
  }
  const measures={fixed:[35,5],first:[20,10],second:[20,12],third:[20,15],follower:[10,7]}
  const result=solveScene(defaults,measures,hierarchy)
  assert.deepEqual(result.sizes.get("wrap"),{width:60,height:33})
  assert.deepEqual(result.sizes.get("parent"),{width:100,height:33})
  assert.deepEqual(result.sizes.get("grand"),{width:100,height:44})
  assert.deepEqual(result.origins.get("follower"),{x:0,y:37})
  assert.deepEqual(result.origins.get("third"),{x:0,y:18})
  assert.equal(result.arrangeCalls,4)
})

test("a nested Column remeasures Hug width at the allocated height before its ancestors lay out siblings", () => {
  const defaults = {
    grand:sceneSettings(Row,0,100,{widthPolicy:SceneHug,gap:3}),
    parent:sceneSettings(Column,0,100,{widthPolicy:SceneHug,gap:5}),
    wrap:sceneSettings(Column,0,0,{widthPolicy:SceneHug,heightPolicy:SceneFill,gap:4,wrap:true,wrapGap:6}),
  }
  const measures={fixed:[5,35],first:[10,20],second:[12,20],third:[15,20],follower:[7,10]}
  const result=solveScene(defaults,measures,hierarchy)
  assert.deepEqual(result.sizes.get("wrap"),{width:33,height:60})
  assert.deepEqual(result.sizes.get("parent"),{width:33,height:100})
  assert.deepEqual(result.sizes.get("grand"),{width:43,height:100})
  assert.deepEqual(result.origins.get("follower"),{x:36,y:0})
  assert.deepEqual(result.origins.get("third"),{x:18,y:0})
  assert.equal(result.arrangeCalls,4)
})

test("a mixed wrapped allocation cycle keeps the previous accepted presentation", () => {
  const defaults={
    parent:sceneSettings(Row,100,100,{wrap:true}),
    wrap:sceneSettings(Column,0,0,{widthPolicy:SceneHug,heightPolicy:SceneFill,wrap:true})
  }
  const measures={first:[30,20],second:[30,20],fixed:[50,40]}
  const parents={parent:"screen",wrap:"parent",first:"wrap",second:"wrap",fixed:"parent"}
  const result=solveScene(defaults,measures,parents)
  assert.deepEqual(result.sizes.get("wrap"),{width:60,height:0})
  assert.deepEqual(result.origins.get("fixed"),{x:0,y:0})
  assert.equal(result.arrangeCalls,2)
})

test("an opposing wrapped child fits a definite one-child line before end alignment", () => {
  const defaults={
    parent:{...sceneSettings(Row,100,100,{wrap:true}),"layout.childAlignment":2},
    wrap:sceneSettings(Column,0,0,{widthPolicy:SceneHug,heightPolicy:SceneFill,wrap:true})
  }
  const measures={first:[30,20],second:[30,20]}
  const parents={parent:"screen",wrap:"parent",first:"wrap",second:"wrap"}
  const result=solveScene(defaults,measures,parents)
  assert.deepEqual(result.sizes.get("wrap"),{width:30,height:100})
  assert.deepEqual(result.origins.get("wrap"),{x:70,y:0})
})

test("a definite unwrapped cross axis resolves independently of an opposing Hug sibling", () => {
  const defaults={
    parent:sceneSettings(Row,100,100),
    column:sceneSettings(Column,0,0,{widthPolicy:SceneHug,heightPolicy:SceneFill,wrap:true}),
    row:sceneSettings(Row,0,0,{widthPolicy:SceneFill,heightPolicy:SceneHug,gap:4,wrap:true})
  }
  const measures={a:[30,20],b:[30,20],c:[20,10],d:[20,12],e:[20,15]}
  const parents={parent:"screen",column:"parent",a:"column",b:"column",row:"parent",c:"row",d:"row",e:"row"}
  const result=solveScene(defaults,measures,parents)
  assert.deepEqual(result.sizes.get("column"),{width:30,height:100})
  assert.deepEqual(result.sizes.get("row"),{width:70,height:15})
  assert.deepEqual(result.origins.get("row"),{x:30,y:0})
})

test("a scene without participating Wrap keeps the unchanged solution and call count", () => {
  const defaults={
    grand:sceneSettings(Column,100,0,{heightPolicy:SceneHug,gap:4}),
    parent:sceneSettings(Row,100,0,{heightPolicy:SceneHug,gap:5}),
    wrap:sceneSettings(Row,0,0,{widthPolicy:SceneFill,heightPolicy:SceneHug,gap:4})
  }
  const measures={fixed:[35,5],first:[20,10],second:[20,12],third:[20,15],follower:[10,7]}
  const result=solveScene(defaults,measures,hierarchy)
  assert.deepEqual(result.sizes.get("grand"),{width:100,height:26})
  assert.deepEqual(result.origins.get("follower"),{x:0,y:19})
  assert.equal(result.arrangeCalls,4)
})
