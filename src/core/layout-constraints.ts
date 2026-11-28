import previewSizes from "../../resources/catalogue/preview-sizes.json" with {type:"json"}

export const layoutConstraintX = "layout.constraintX"
export const layoutConstraintY = "layout.constraintY"
export const constraintReferenceWidth = "layout.constraintReferenceWidth"
export const constraintReferenceHeight = "layout.constraintReferenceHeight"
export const constraintOffsetX = "layout.constraintOffsetX"
export const constraintOffsetY = "layout.constraintOffsetY"
export const constraintSizeOffsetX = "layout.constraintSizeOffsetX"
export const constraintSizeOffsetY = "layout.constraintSizeOffsetY"

export const LayoutConstraint = {Start: 0, Center: 1, End: 2, Opposite: 3, Scale: 4} as const
export type LayoutConstraint = typeof LayoutConstraint[keyof typeof LayoutConstraint]

export type ConstraintModes = {horizontal?: LayoutConstraint; vertical?: LayoutConstraint}
export type ConstraintBasis = {parent:number;offset:number;sizeOffset:number}
type AxisBox = {start: number; extent: number}
type AxisLimits = {min?: number; max?: number}
type Size = {width: number; height: number}
type Box = Size & {x: number; y: number}
export type ConstraintLimits = {min: Size; max: Size}
export type StockConstraintUnits = Box
export const stockConstraintFrame = Object.freeze({...previewSizes.standard})
export const stockLogoConstraintUnits:Readonly<StockConstraintUnits> = Object.freeze({
  x:stockConstraintFrame.width/640, y:stockConstraintFrame.height/448,
  width:stockConstraintFrame.height/480, height:stockConstraintFrame.height/448,
})

/** Calibrate the native baseline once, then keep authored deltas continuous. */
export function calibrateStockConstraintBox(box:Box, original:Box, units:Readonly<StockConstraintUnits>, snapEdges=false):Box {
  if(!snapEdges)return {x:box.x*units.x,y:box.y*units.y,width:box.width*units.width,height:box.height*units.height}
  function axis(start:number,extent:number,base:number,baseExtent:number,startUnit:number,extentUnit:number):AxisBox {
    const rawStart=base*startUnit,rawEnd=rawStart+baseExtent*extentUnit
    const calibratedStart=Math.round(rawStart),calibratedEnd=Math.round(rawEnd)
    return {start:calibratedStart+(start-base)*startUnit,extent:calibratedEnd-calibratedStart+(extent-baseExtent)*extentUnit}
  }
  const x=axis(box.x,box.width,original.x,original.width,units.x,units.width)
  const y=axis(box.y,box.height,original.y,original.height,units.y,units.height)
  return {x:x.start,y:y.start,width:x.extent,height:y.extent}
}

export function stockLogoConstraintBox(box:Box,original:Box):Box {
  return calibrateStockConstraintBox(box,original,stockLogoConstraintUnits,true)
}

export function isLayoutConstraint(field: string): field is typeof layoutConstraintX | typeof layoutConstraintY {
  return field === layoutConstraintX || field === layoutConstraintY
}

function constraintMode(value: number | undefined): LayoutConstraint | undefined {
  return value !== undefined && Number.isInteger(value) && value >= LayoutConstraint.Start && value <= LayoutConstraint.Scale ?
    value as LayoutConstraint : undefined
}

export function readLayoutConstraints(fields: Readonly<Record<string, number>>): ConstraintModes {
  return {horizontal: constraintMode(fields[layoutConstraintX]), vertical: constraintMode(fields[layoutConstraintY])}
}

function validReference(length:number) {
  return Number.isFinite(length) && length>=0
}

export function readConstraintReference(fields: Readonly<Record<string, number>>, fallback: Size): Size {
  function read(field: string, original: number) {
    const length = fields[field]
    return validReference(length) ? length : original
  }
  return {width: read(constraintReferenceWidth, fallback.width), height: read(constraintReferenceHeight, fallback.height)}
}

export function readConstraintBox(fields: Readonly<Record<string, number>>, box: Box, modes = readLayoutConstraints(fields)): Box {
  const horizontal = modes.horizontal !== undefined, vertical = modes.vertical !== undefined
  return {x: box.x + (horizontal ? finite(fields[constraintOffsetX]) : 0),
    y: box.y + (vertical ? finite(fields[constraintOffsetY]) : 0),
    width: box.width + (horizontal ? finite(fields[constraintSizeOffsetX]) : 0),
    height: box.height + (vertical ? finite(fields[constraintSizeOffsetY]) : 0)}
}

export function readStockConstraintBasis(fields:Readonly<Record<string,number>>, raw:Box, stock:Box, stockParent:Size=stockConstraintFrame) {
  const explicit=readLayoutConstraints(fields)
  const modes={horizontal:explicit.horizontal??LayoutConstraint.Start,vertical:explicit.vertical??LayoutConstraint.Start}
  const captured=readConstraintBox(fields,raw,modes),referenceParent=readConstraintReference(fields,stockParent)
  const calibrated={horizontal:!validReference(fields[constraintReferenceWidth]),vertical:!validReference(fields[constraintReferenceHeight])}
  const authored={x:calibrated.horizontal?stock.x:captured.x,y:calibrated.vertical?stock.y:captured.y,
    width:calibrated.horizontal?stock.width:captured.width,height:calibrated.vertical?stock.height:captured.height}
  return {authored,referenceParent,modes,calibrated}
}

function finite(value: number | undefined, fallback = 0): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback
}

function length(value: number | undefined): number {
  return Math.max(0, finite(value))
}

function ratio(referenceParent: number, parent: number): number {
  return referenceParent > 0 ? finite(parent / referenceParent, 1) : 1
}

/** Evaluate one immutable parent-local reference on a proposed frame size. */
export function resolveConstraintAxis(box: AxisBox, referenceParent: number, parent: number,
                                      mode?: LayoutConstraint, limits?: AxisLimits): AxisBox {
  const start = finite(box.start), extent = length(box.extent)
  if (mode === undefined) return {start, extent}

  referenceParent = length(referenceParent)
  parent = length(parent)
  const delta = parent - referenceParent
  const scale = mode === LayoutConstraint.Scale ? ratio(referenceParent, parent) : 1
  const proposed = mode === LayoutConstraint.Opposite ? extent + delta : extent * scale
  const minimum = length(limits?.min), maximum = Math.max(minimum, finite(limits?.max, Infinity))
  const size = Math.min(maximum, Math.max(minimum, finite(proposed, extent)))

  switch (mode) {
    case LayoutConstraint.End: return {start: finite(start + delta + extent - size, start), extent: size}
    case LayoutConstraint.Center: return {start: finite(start + (delta + extent - size) / 2, start), extent: size}
    case LayoutConstraint.Scale: return {start: finite(start * scale, start), extent: size}
    default: return {start, extent: size}
  }
}

/** Invert a resolved edit when the current axis is not limited or collapsed. */
export function unresolveConstraintAxis(box: AxisBox, referenceParent: number, parent: number,
                                        mode?: LayoutConstraint): AxisBox {
  const start = finite(box.start), extent = length(box.extent)
  referenceParent = length(referenceParent)
  parent = length(parent)
  const delta = parent - referenceParent
  switch (mode) {
    case LayoutConstraint.End: return {start: finite(start - delta, start), extent}
    case LayoutConstraint.Center: return {start: finite(start - delta / 2, start), extent}
    case LayoutConstraint.Opposite: return {start, extent: length(extent - delta)}
    case LayoutConstraint.Scale: {
      const scale = ratio(referenceParent, parent)
      return scale > 0 ? {start: finite(start / scale, start), extent: finite(extent / scale, extent)} : {start, extent}
    }
    default: return {start, extent}
  }
}

export function resolveConstraintBox(box: Box, referenceParent: Size, parent: Size, modes: ConstraintModes,
                                     limits?: ConstraintLimits): Box {
  const x = resolveConstraintAxis({start: box.x, extent: box.width}, referenceParent.width, parent.width, modes.horizontal,
    limits && {min: limits.min.width, max: limits.max.width})
  const y = resolveConstraintAxis({start: box.y, extent: box.height}, referenceParent.height, parent.height, modes.vertical,
    limits && {min: limits.min.height, max: limits.max.height})
  return {x: x.start, y: y.start, width: x.extent, height: y.extent}
}

export function unresolveConstraintBox(box: Box, referenceParent: Size, parent: Size, modes: ConstraintModes): Box {
  const x = unresolveConstraintAxis({start: box.x, extent: box.width}, referenceParent.width, parent.width, modes.horizontal)
  const y = unresolveConstraintAxis({start: box.y, extent: box.height}, referenceParent.height, parent.height, modes.vertical)
  return {x: x.start, y: y.start, width: x.extent, height: y.extent}
}
