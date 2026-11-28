import type {ElementPresetId, Point} from "../../core/menu-document"

export const presetDragFormat = "application/x-vice-city-studio-preset"

export interface PresetSource {
  parent: string
  parentName: string
  preset: ElementPresetId
  sharedDesign?: string
  place: (position: Point) => void
}

export interface PresetGesture extends PresetSource {
  token: string
  context: string
  surface: HTMLCanvasElement
  viewport: string
  constraintX: number
  constraintY: number
  consumed: boolean
}

export interface PresetTransport {
  start: (data: DataTransfer, source: PresetSource) => boolean
  end: () => void
}

export function placementViewport(surface: HTMLCanvasElement) {
  const {left, top, width, height} = surface.getBoundingClientRect()
  return JSON.stringify([left, top, width, height, surface.width, surface.height, window.devicePixelRatio])
}
