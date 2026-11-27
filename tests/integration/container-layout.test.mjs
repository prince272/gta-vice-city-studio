import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { before, test } from "node:test"
import { pathToFileURL } from "node:url"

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
  rowGap = 0, columnGap = 0, padding = [0, 0, 0, 0], width = Hug, height = Hug, tracks = 0
} = {}) {
  return [flow, alignment, spacing, gap, columns, rowGap, columnGap, ...padding, width, height, tracks]
}

function child(width, height, {
  x = 0, y = 0, margins = [0, 0, 0, 0], fillWidth = false, fillHeight = false
} = {}) {
  return [width, height, x, y, ...margins, Number(fillWidth), Number(fillHeight)]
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

test("equal tracks preserve the requested column count with a partial first row", () => {
  const boxes = resolved({flow:Grid,width:100,columns:2,columnGap:10,tracks:1}, [child(12,8,{fillWidth:true})])
  assert.deepEqual(boxes, [[0,0,100,8], [0,0,45,8]])
})
