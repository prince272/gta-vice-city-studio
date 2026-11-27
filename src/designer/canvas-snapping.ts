import type {CanvasView, LayoutBox, Point} from "../core/menu-document"
import {gridSpacing} from "../core/drawing-guides"

type Axis = "x" | "y"
const dimension = {x: "width", y: "height"} as const
const axes = ["x", "y"] as const
const toleranceCss = 5

export interface SnapScene {
  box: LayoutBox
  objects: LayoutBox[]
  viewport: LayoutBox
  origin: Point
  units: Point
  zoom: number
  handle?: Point
  direction?: Point
  // Each column is the displayed grip travel for one full width/height of
  // resizing. A proportional corner uses the dominant relative change.
  resizeAxes?: {x:Point;y:Point;handle:Point}
}

function stops(box: LayoutBox, axis: Axis) {
  const size = box[dimension[axis]]
  return [box[axis], box[axis] + size / 2, box[axis] + size]
}

/** Nearest non-overlapping neighbor on each side in the same horizontal or vertical band. */
export function neighboringGaps(box: LayoutBox, objects: readonly LayoutBox[], axis: Axis) {
  const cross = axis === "x" ? "y" : "x"
  const end = box[axis] + box[dimension[axis]]
  let before = -Infinity, after = Infinity
  for (const other of objects) {
    if (other[cross] >= box[cross] + box[dimension[cross]] ||
        other[cross] + other[dimension[cross]] <= box[cross]) continue
    const far = other[axis] + other[dimension[axis]]
    if (far <= box[axis]) before = Math.max(before, far)
    if (other[axis] >= end) after = Math.min(after, other[axis])
  }
  if (Number.isFinite(before) && Number.isFinite(after))
    return {before, after, leading: box[axis] - before, trailing: after - end}
}

/** Input/output deltas are in CSS pixels. Geometry and target comparisons use the Design raster. */
export function snapPointer(scene: SnapScene, motion: Point, view: CanvasView): Point {
  if (!view.snapGrid && !view.snapObjects && !view.snapGuides) return motion
  const {box, zoom, direction, handle} = scene
  let delta = {x: motion.x / zoom, y: motion.y / zoom}
  if (direction) {
    const length = direction.x ** 2 + direction.y ** 2
    if (!length) return motion
    let along = (delta.x * direction.x + delta.y * direction.y) / length
    const basis=scene.resizeAxes
    if(basis){
      const determinant=basis.x.x*basis.y.y-basis.y.x*basis.x.y
      if(!determinant)return motion
      const width=(delta.x*basis.y.y-delta.y*basis.y.x)/determinant*basis.handle.x
      const height=(basis.x.x*delta.y-basis.x.y*delta.x)/determinant*basis.handle.y
      along=Math.abs(width)>=Math.abs(height)?width:height
    }
    delta = {x: along * direction.x, y: along * direction.y}
  }
  const moving = {...box, x: box.x + delta.x, y: box.y + delta.y}
  const corrections: Partial<Record<Axis, number>> = {}
  const threshold = toleranceCss / zoom
  for (const axis of axes) {
    if (Math.abs(delta[axis]) < 1e-9) continue
    const active = handle ? [handle[axis] + delta[axis]] : stops(moving, axis)
    let nearest = threshold
    const offer = (offset: number) => {
      if (Math.abs(offset) <= nearest && (corrections[axis] === undefined || Math.abs(offset) < nearest)) {
        nearest = Math.abs(offset)
        corrections[axis] = offset
      }
    }
    if (view.snapGuides) {
      for (const guide of view.drawingGuides ?? []) {
        if (guide.axis !== axis) continue
        const target = scene.origin[axis] + guide.position * scene.units[axis]
        for (const point of active) offer(target - point)
      }
    }
    if (view.snapObjects) {
      for (const other of [scene.viewport, ...scene.objects]) {
        for (const target of stops(other, axis))
          for (const point of active) offer(target - point)
      }
      const gaps = !handle && neighboringGaps(moving, scene.objects, axis)
      if (gaps) offer((gaps.trailing - gaps.leading) / 2)
    }
    if (view.snapGrid) {
      const step = gridSpacing * scene.units[axis]
      const offset = active[0] - scene.origin[axis]
      offer(Math.round(offset / step) * step - offset)
    }
  }
  if (direction) {
    // A rotated side or proportionally constrained corner can move on just one line.
    // Select the reachable target requiring the least displacement along that line.
    let distance = Infinity
    let scale: number | undefined
    for (const axis of axes) {
      const adjustment = corrections[axis]
      if (adjustment === undefined || Math.abs(direction[axis]) < 1e-9) continue
      const factor = adjustment / direction[axis]
      const travel = Math.abs(factor) * Math.hypot(direction.x, direction.y)
      if (travel <= threshold && travel < distance) { distance = travel; scale = factor }
    }
    if (scale === undefined) return motion
    return {x: (delta.x + direction.x * scale) * zoom, y: (delta.y + direction.y * scale) * zoom}
  }
  return {x: motion.x + (corrections.x ?? 0) * zoom, y: motion.y + (corrections.y ?? 0) * zoom}
}
