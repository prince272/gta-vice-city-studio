import assert from "node:assert/strict"
import {readFile} from "node:fs/promises"
import {test} from "node:test"
import {LayoutConstraint, constraintOffsetX, constraintReferenceWidth, constraintSizeOffsetX,
  layoutConstraintX, layoutConstraintY, readConstraintBox, readConstraintReference, readLayoutConstraints,
  readStockConstraintBasis, resolveConstraintAxis, resolveConstraintBox, stockConstraintFrame, stockLogoConstraintBox,
  unresolveConstraintBox} from "../../src/core/layout-constraints.ts"
import {arrangeContainer} from "../../src/designer/container-layout.ts"
import {arrangeHierarchy} from "../../src/designer/container-scene.ts"

const {Start, Center, End, Opposite, Scale} = LayoutConstraint
const basis = {width: 640, height: 448}
const rectangle = {x: 80, y: 56, width: 160, height: 112}
const size = (width, height) => ({width, height})
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)

const enlarged = {
  frame: size(800, 600),
  horizontal: [[80, 160], [160, 160], [240, 160], [80, 320], [100, 200]],
  vertical: [[56, 112], [132, 112], [208, 112], [56, 264], [75, 150]],
}
const shrunk = {
  frame: size(544, 392),
  horizontal: [[80, 160], [32, 160], [-16, 160], [80, 64], [68, 136]],
  vertical: [[56, 112], [28, 112], [0, 112], [56, 56], [49, 98]],
}

for (const [horizontalName, horizontal] of Object.entries(LayoutConstraint)) {
  for (const [verticalName, vertical] of Object.entries(LayoutConstraint)) {
    test(`${horizontalName} × ${verticalName} preserves both independent constraint rules`, () => {
      const modes = {horizontal, vertical}
      assert.deepEqual(resolveConstraintBox(rectangle, basis, basis, modes), rectangle)
      for (const {frame, horizontal: xs, vertical: ys} of [enlarged, shrunk]) {
        const [x, width] = xs[horizontal], [y, height] = ys[vertical]
        const actual = resolveConstraintBox(rectangle, basis, frame, modes)
        for (const [key, expected] of Object.entries({x, y, width, height})) near(actual[key], expected)
        const restored = unresolveConstraintBox(actual, basis, frame, modes)
        for (const [key, expected] of Object.entries(rectangle)) near(restored[key], expected)
      }
      assert.deepEqual(resolveConstraintBox(rectangle, basis, basis, modes), rectangle)
    })
  }
}

test("reference, standard, ultrawide, UHD and custom viewports use design dimensions without drift", () => {
  const frames = [basis, size(800, 600), size(1280, 720), size(1920, 1080), size(2560, 1440),
    size(3440, 1440), size(3840, 2160), size(913, 637)]
  for (const frame of frames) {
    const box = resolveConstraintBox(rectangle, basis, frame, {horizontal: Scale, vertical: End})
    near(box.x / frame.width, 1 / 8)
    near(box.width / frame.width, 1 / 4)
    near(frame.height - box.y - box.height, 280)
    assert.equal(box.height, 112)
  }
  for (const frame of frames.reverse()) {
    const box = resolveConstraintBox(rectangle, basis, frame, {horizontal: Center, vertical: Opposite})
    near(box.x + box.width / 2 - frame.width / 2, -160)
    near(frame.height - box.y - box.height, 280)
  }
  assert.deepEqual(rectangle, {x: 80, y: 56, width: 160, height: 112})
})

test("dimension limits and collapsed axes retain the applicable edge or center", () => {
  const original = {start: 15, extent: 40}
  assert.deepEqual(resolveConstraintAxis(original, 100, 4, Opposite, {min: 12}), {start: 15, extent: 12})
  assert.deepEqual(resolveConstraintAxis(original, 100, 400, Opposite, {max: 160}), {start: 15, extent: 160})
  assert.deepEqual(resolveConstraintAxis(original, 100, 200, End, {max: 20}), {start: 135, extent: 20})
  assert.deepEqual(resolveConstraintAxis(original, 100, 200, Center, {max: 20}), {start: 75, extent: 20})
  assert.deepEqual(resolveConstraintAxis(original, 100, 250, Scale, {max: 60}), {start: 37.5, extent: 60})
  assert.deepEqual(resolveConstraintAxis(original, 100, 0, Scale), {start: 0, extent: 0})
  assert.deepEqual(resolveConstraintAxis(original, 0, 200, Scale), original)
  assert.deepEqual(resolveConstraintAxis({start: Infinity, extent: -8}, NaN, -20, Scale), {start: 0, extent: 0})
  assert.deepEqual(resolveConstraintAxis(original, 100, 200, undefined, {min: 80}), original)
})

test("changing modes can capture the current frame without altering authored position or size inputs", () => {
  const current = size(1132, 702)
  const shown = resolveConstraintBox(rectangle, basis, current, {horizontal: Center, vertical: Start})
  const fields = {[layoutConstraintX]: Opposite, [constraintReferenceWidth]: current.width,
    [constraintOffsetX]: shown.x - rectangle.x, [constraintSizeOffsetX]: shown.width - rectangle.width}
  const modes = readLayoutConstraints(fields), reference = readConstraintReference(fields, basis)
  const captured = readConstraintBox(fields, rectangle, modes)
  assert.deepEqual(resolveConstraintBox(captured, reference, current, modes), shown)
  assert.deepEqual(resolveConstraintBox(captured, reference, size(1152, 702), modes), {...shown, width: shown.width + 20})
  const untouched = readLayoutConstraints({[layoutConstraintX]: 99, [layoutConstraintY]: NaN})
  assert.deepEqual(untouched, {horizontal: undefined, vertical: undefined})
})

const presenter = (async () => {
  const directory = new URL("../../out/game-builds/wasm-release/src/", import.meta.url)
  const {default: createPresenter} = await import(new URL("studio-design.mjs", directory).href)
  return createPresenter({wasmBinary: await readFile(new URL("studio-design.wasm", directory))})
})

test("the standard native logo rectangle calibrates ordinary Left and Top constraints", async () => {
  const engine=await presenter()
  const original={x:27,y:8,width:130,height:130}
  const at=engine._studioLogo(stockConstraintFrame.width,stockConstraintFrame.height,original.x,original.y)/4
  const [left,top,right,bottom]=engine.HEAPF32.subarray(at,at+4)
  const stock=stockLogoConstraintBox(original,original)
  assert.deepEqual(stock,{x:left,y:top,width:right-left,height:bottom-top})
  assert.deepEqual(stock,{x:34,y:11,width:162,height:174})
  const defaults=readStockConstraintBasis({},original,stock)
  assert.deepEqual(defaults.modes,{horizontal:Start,vertical:Start})
  assert.deepEqual(defaults.calibrated,{horizontal:true,vertical:true})
  assert.deepEqual(resolveConstraintBox(defaults.authored,defaults.referenceParent,size(1280,720),defaults.modes),stock)

  const edited=stockLogoConstraintBox({...original,x:27.4,width:146},original)
  near(edited.x,34.5)
  near(edited.width,182)
  const captured=readStockConstraintBasis({[layoutConstraintX]:End,[constraintReferenceWidth]:640,
    [constraintOffsetX]:10,[constraintSizeOffsetX]:21,[layoutConstraintY]:Scale},original,stock)
  assert.deepEqual(captured.referenceParent,{width:640,height:600})
  assert.deepEqual(captured.calibrated,{horizontal:false,vertical:true})
  assert.deepEqual(resolveConstraintBox(captured.authored,captured.referenceParent,stockConstraintFrame,captured.modes),
    {x:197,y:11,width:151,height:174})
})

function container(flow, width, height, fields = {}) {
  return {"layout.flow": flow, "layout.widthPolicy": 1, "layout.heightPolicy": 1, "layout.width": width,
    "layout.height": height, "layout.childAlignment": 0, "layout.spacing": 0, "layout.gap": 0,
    "layout.gridColumns": 2, "layout.gridTracks": 0, "layout.rowGap": 0, "layout.columnGap": 0, ...fields}
}

async function scene(parents, defaults, measures, fields = {}, responsive = {}) {
  const engine = await presenter()
  return arrangeHierarchy({parent: "screen", parents}, fields, defaults, id => measures[id],
    (settings, children) => arrangeContainer(engine, settings, children), Object.keys(parents),
    {root: {reference: basis, current: enlarged.frame}, ...responsive})
}

test("nested descendants follow the immediate parent's resolved dimensions", async () => {
  const result = await scene({outer: "screen", inner: "outer", badge: "inner", artwork: "outer"}, {
    outer: container(0, 200, 120, {[layoutConstraintX]: Opposite, [layoutConstraintY]: Opposite}),
    inner: container(0, 100, 80, {[layoutConstraintX]: End, [layoutConstraintY]: Center}),
    badge: {[layoutConstraintX]: End, [layoutConstraintY]: End},
    artwork: {[layoutConstraintX]: Scale, [layoutConstraintY]: End},
  }, {
    outer: {x: 10, y: 20, width: 0, height: 0}, inner: {x: 25, y: 10, width: 0, height: 0},
    badge: {x: 65, y: 45, width: 25, height: 25}, artwork: {x: 20, y: 40, width: 40, height: 32},
  })
  assert.deepEqual(result.sizes.get("outer"), {width: 360, height: 272})
  assert.deepEqual(result.constrained.get("inner").box, {x: 185, y: 86, width: 100, height: 80})
  assert.deepEqual(result.constrained.get("badge").box, {x: 65, y: 45, width: 25, height: 25})
  assert.deepEqual(result.constrained.get("artwork").box, {x: 36, y: 192, width: 72, height: 32})
  assert.deepEqual([...result.origins], [])
})

for (const [flow, axis, flowWidth, flowHeight] of [[2, "width", 360, 120], [1, "height", 200, 272]]) {
  test(`Ignore Auto Layout enables constraints without contributing to ${axis} flow allocation`, async () => {
    const parentMode = axis === "width" ? {[layoutConstraintX]: Opposite} : {[layoutConstraintY]: Opposite}
    const result = await scene({parent: "screen", fixed: "parent", fill: "parent", decoration: "parent"}, {
      parent: container(flow, 200, 120, {"layout.paddingLeft": 10, "layout.paddingTop": 10,
        "layout.paddingRight": 10, "layout.paddingBottom": 10, "layout.gap": 5, ...parentMode}),
      fixed: {[layoutConstraintX]: End, [layoutConstraintY]: End},
      fill: {[layoutConstraintX]: Scale, [layoutConstraintY]: Scale, [`layout.${axis}Policy`]: 2},
      decoration: {"layout.absolute": 1, [layoutConstraintX]: End, [layoutConstraintY]: End},
    }, {
      parent: {x: 0, y: 0, width: 0, height: 0}, fixed: {x: 80, y: 60, width: 60, height: 40},
      fill: {x: 40, y: 20, width: 32, height: 16}, decoration: {x: 170, y: 100, width: 20, height: 12},
    })
    assert.deepEqual(result.sizes.get("parent"), {width: flowWidth, height: flowHeight})
    assert.deepEqual(result.origins.get("fixed"), {x: 10, y: 10})
    assert.equal(result.sizes.get("fill")[axis], axis === "width" ? 275 : 207)
    assert.equal(result.constrained.has("fixed"), false)
    assert.equal(result.constrained.has("fill"), false)
    assert.equal(result.origins.has("decoration"), false)
    assert.deepEqual(result.constrained.get("decoration").box,
      {x: flowWidth - 30, y: flowHeight - 20, width: 20, height: 12})
  })
}

test("an independently constrained frame measures a nested Fill and Hug wrap at the current width", async () => {
  const parents = {parent: "screen", wrap: "parent", a: "wrap", b: "wrap", c: "wrap"}
  const result = await scene(parents, {
    parent: container(2, 200, 0, {"layout.heightPolicy": 0, [layoutConstraintX]: Opposite}),
    wrap: container(2, 0, 0, {"layout.widthPolicy": 2, "layout.heightPolicy": 0, "layout.wrap": 1}),
  }, {
    parent: {x: 0, y: 0, width: 0, height: 0}, wrap: {x: 0, y: 0, width: 0, height: 0},
    a: {x: 0, y: 0, width: 100, height: 10}, b: {x: 0, y: 0, width: 100, height: 20},
    c: {x: 0, y: 0, width: 100, height: 30},
  })
  assert.deepEqual(result.sizes.get("wrap"), {width: 360, height: 30})
  assert.deepEqual(result.sizes.get("parent"), {width: 360, height: 30})
  assert.deepEqual(result.origins.get("c"), {x: 200, y: 0})
})
