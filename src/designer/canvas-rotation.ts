import type {Point} from "../core/menu-document"

export const rotationConfig = {
  cornerRadius: 24,
  outsideGap: 2,
  activationDistance: 3,
  pivotRadius: 6,
  magneticStep: 45,
  shiftStep: 15,
  primary: {entry: 3, release: 6},
  secondary: {entry: 2, release: 4},
} as const

type RotationCategory = "primary" | "secondary"
type RotationMode = "free" | "magnetic" | "shift" | "precision"
export type RotationModifiers = {shiftKey: boolean; altKey: boolean}
export type RotationSample = {screen: Point; local: Point}

interface RotationGeometry {
  pivotScreen: Point
  pivotLocal: Point
  initialRotation: number
  directionSign?: 1 | -1
}

interface RotationReading {
  displayedRotation: number
  mode: RotationMode
  snapTarget: number | null
  snapCategory: RotationCategory | null
}

export interface RotationSession extends RotationGeometry, RotationReading {
  phase: "pending" | "rotating"
  startScreen: Point
  previousAngle: number | null
  rawRotation: number
}

function positiveModulo(value: number, modulus: number) {
  return ((value % modulus) + modulus) % modulus
}

export function angularDelta(current: number, previous: number) {
  return positiveModulo(current - previous + 180, 360) - 180
}

function rotationCategory(index: number): RotationCategory {
  return positiveModulo(index, 2) === 0 ? "primary" : "secondary"
}

function unconstrained(angle: number, mode: Exclude<RotationMode, "magnetic">): RotationReading {
  return {displayedRotation: angle, mode, snapTarget: null, snapCategory: null}
}

function captured(target: number, category: RotationCategory): RotationReading {
  return {displayedRotation: target, mode: "magnetic", snapTarget: target, snapCategory: category}
}

export function magneticRotation(rawRotation: number, activeTarget: number | null): RotationReading {
  const {magneticStep} = rotationConfig
  if (activeTarget !== null) {
    const category = rotationCategory(activeTarget / magneticStep)
    if (Math.abs(rawRotation - activeTarget) <= rotationConfig[category].release)
      return captured(activeTarget, category)
  }
  const index = Math.floor(rawRotation / magneticStep + 0.5)
  const target = index * magneticStep
  const category = rotationCategory(index)
  return Math.abs(rawRotation - target) <= rotationConfig[category].entry
    ? captured(target, category)
    : unconstrained(rawRotation, "free")
}

function distanceSquared(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2
}

function pointerAngle(geometry: RotationGeometry, sample: RotationSample) {
  if (distanceSquared(sample.screen, geometry.pivotScreen) < rotationConfig.pivotRadius ** 2) return null
  const {pivotLocal} = geometry
  return Math.atan2(sample.local.y - pivotLocal.y, sample.local.x - pivotLocal.x) * 180 / Math.PI
}

export function beginRotation(geometry: RotationGeometry, start: RotationSample): RotationSession {
  return {
    ...geometry,
    ...unconstrained(geometry.initialRotation, "free"),
    phase: "pending",
    startScreen: start.screen,
    previousAngle: pointerAngle(geometry, start),
    rawRotation: geometry.initialRotation,
  }
}

/** Alt grants free precision even when Shift is held. Both modifiers clear magnetic retention. */
export function setRotationModifiers(session: RotationSession, modifiers: RotationModifiers): RotationSession {
  if (session.phase === "pending" || session.previousAngle === null) return session
  const {rawRotation} = session
  const reading = modifiers.altKey ? unconstrained(rawRotation, "precision")
    : modifiers.shiftKey ? unconstrained(Math.round(rawRotation / rotationConfig.shiftStep) * rotationConfig.shiftStep || 0, "shift")
    : magneticRotation(rawRotation, session.snapTarget)
  if (reading.mode === session.mode && reading.displayedRotation === session.displayedRotation) return session
  return {...session, ...reading}
}

/** Consume ordered pointer samples. The magnetic presentation is never an input to angular integration. */
export function moveRotation(session: RotationSession, samples: readonly RotationSample[],
                             modifiers: RotationModifiers): RotationSession {
  let current = session
  for (const sample of samples) {
    const angle = pointerAngle(current, sample)
    const {previousAngle} = current
    const active = current.phase === "rotating" ||
      distanceSquared(sample.screen, current.startScreen) >= rotationConfig.activationDistance ** 2
    if (angle === null) {
      current = {...current, phase: active ? "rotating" : "pending", previousAngle: null}
    } else if (active) {
      const delta = previousAngle === null ? 0 : angularDelta(angle, previousAngle)
      current = setRotationModifiers({
        ...current,
        phase: "rotating",
        previousAngle: angle,
        rawRotation: current.rawRotation + (current.directionSign ?? 1) * delta,
      }, modifiers)
    } else if (previousAngle === null) {
      current = {...current, previousAngle: angle}
    }
  }
  return current
}

/** Preserve the original signed value for an equivalent pose. Fold extra turns at the storage boundary. */
export function rotationAngleForStorage(angle: number, original: number) {
  if (Math.abs(angularDelta(angle, original)) < 1e-8) return original
  return angle > 360 || angle < -360 ? angle % 360 || 0 : angle || 0
}

/**
 * The corners are a convex quadrilateral in cyclic CSS-pixel order.
 * The closed edge distance creates an outer strip around the corner and its adjacent sides.
 */
export function rotationCornerAt(point: Point, corners: readonly Point[], resizeHit = false): number | null {
  if (resizeHit || corners.length !== 4) return null
  let nearestCorner: number | null = null
  let nearestCornerDistance = rotationConfig.cornerRadius ** 2
  let nearestEdgeDistance = Infinity
  let positiveSide = false
  let negativeSide = false
  let polygonArea = 0
  for (const [index, start] of corners.entries()) {
    const end = corners[(index + 1) % corners.length]
    const x = end.x - start.x, y = end.y - start.y
    const edgeLength = x * x + y * y
    if (edgeLength === 0) return null
    const cross = x * (point.y - start.y) - y * (point.x - start.x)
    positiveSide ||= cross > 0
    negativeSide ||= cross < 0
    polygonArea += (start.x - corners[0].x) * (end.y - corners[0].y) -
      (start.y - corners[0].y) * (end.x - corners[0].x)
    const t = Math.min(1, Math.max(0, ((point.x - start.x) * x + (point.y - start.y) * y) / edgeLength))
    nearestEdgeDistance = Math.min(nearestEdgeDistance, distanceSquared(point, {x: start.x + t * x, y: start.y + t * y}))
    const candidateDistance = distanceSquared(point, start)
    if (candidateDistance <= nearestCornerDistance &&
        (nearestCorner === null || candidateDistance < nearestCornerDistance)) {
      nearestCorner = index
      nearestCornerDistance = candidateDistance
    }
  }
  return polygonArea !== 0 && positiveSide && negativeSide && nearestEdgeDistance >= rotationConfig.outsideGap ** 2
    ? nearestCorner
    : null
}
