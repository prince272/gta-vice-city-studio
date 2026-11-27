import outroPaint from "../../resources/catalogue/outro-paint.json"
import appearance from "../../resources/catalogue/main-menu-appearance.json"
import {frameColours,type FrameColourField} from "./menu-frame"
import {highlightColours} from "./menu-highlight"
import {cursorColours} from "./menu-cursor"
import {barLayout,type BarColour} from "./segmented-slider"
import {radioLayout,type RadioColour} from "./audio-settings"
import {skinLayout,type SkinColour} from "./skin-setup"
import {keyboardLayout,type KeyboardColour} from "./keyboard-controls"
import {mapLayout,type MapColour} from "./game-map"

export const textColour = appearance.baseField as "text.color"
export const imageTint = appearance.imageTint.field as "image.tint"
export const headingShadowColour = "header.passColor"
export const sourceHeadingShadowColour = appearance.heading.shadowColour as unknown as Rgba8
export const headingCaptionColours = appearance.heading.captionColours
export const textBackgroundColour = "text.backgroundColor"
export const textShadowColour = "text.shadowColor"
export const textOutlineColour = "text.outlineColor"
export const backdropColours = appearance.backdrop.colours
export type BackdropColourField = keyof typeof backdropColours
export const backdropColourFields = Object.keys(backdropColours) as BackdropColourField[]
export type AppearanceState = "selected" | "hovered" | "focused" | "pressed" | "disabled"
export type AppearanceSample = "normal" | AppearanceState
export type StateField<Field extends string> = `state.${AppearanceState}.${Field}`
type StateTextColour = StateField<typeof textColour>
export type ButtonColourField = typeof textColour | typeof textBackgroundColour | typeof textShadowColour |
  typeof textOutlineColour | typeof imageTint | "surface.color" | "surface.borderColor"
export const buttonColourFields: readonly ButtonColourField[]=[
  textColour,textBackgroundColour,textShadowColour,textOutlineColour,imageTint,"surface.color","surface.borderColor",
]
export type VisualStateKind=keyof typeof appearance.interactiveVisualFields
export const visualStateColours=(kind:VisualStateKind)=>buttonColourFields.filter(field=>appearance.interactiveVisualFields[kind].includes(field))
export function isVisualStateField(kind:string,field:string){
  return (kind==="image" || kind==="caption") && appearance.interactiveVisualFields[kind].some(base=>!!fieldState(field,base))
}
export type SharedButtonColour = ButtonColourField | StateField<ButtonColourField>
export function isSharedButtonColour(field:string):field is SharedButtonColour {
  return buttonColourFields.some(base=>field===base || fieldState(field,base)!==undefined)
}
export type OutroPaintField = keyof typeof outroPaint.fields
export type AppearanceField = MapColour | KeyboardColour | RadioColour | SkinColour | BarColour | OutroPaintField | typeof textColour | typeof imageTint | typeof headingShadowColour | BackdropColourField | FrameColourField |
  keyof typeof headingCaptionColours | keyof typeof highlightColours | keyof typeof cursorColours | StateField<ButtonColourField>
export type Rgba8 = readonly [number, number, number, number]
export type AppearanceValues = Partial<Record<AppearanceField, Rgba8>>
export const appearanceStates = appearance.states as readonly {id: AppearanceState; label: string}[]
export const appearanceSamples = [{id: "normal" as const, label: "Normal"}, ...appearanceStates]
export const colourChannels = ["hex", "red", "green", "blue", "alpha"] as const

export function stateTextColour(state: AppearanceState): StateTextColour {
  return stateField(state,textColour)
}

export function stateField<Field extends string>(state: AppearanceState, field: Field): StateField<Field> {
  return `state.${state}.${field}`
}

export function fieldState(field: string | undefined, base: string): AppearanceState | undefined {
  return appearanceStates.find(({id})=>field===stateField(id,base))?.id
}

export function isAppearanceField(field: string | undefined): field is AppearanceField {
  if(field && (Object.hasOwn(mapLayout.colours,field) || Object.hasOwn(barLayout.colours,field) || Object.hasOwn(skinLayout.colours,field) || Object.hasOwn(keyboardLayout.colours,field) || Object.hasOwn(radioLayout.colours,field)))return true
  return (field!==undefined && Object.hasOwn(outroPaint.fields,field)) || field === textColour || field === imageTint || field === headingShadowColour ||
    (field !== undefined && Object.hasOwn(backdropColours, field)) ||
    (field !== undefined && (Object.hasOwn(frameColours, field) || Object.hasOwn(highlightColours,field) ||
      Object.hasOwn(cursorColours,field) || Object.hasOwn(headingCaptionColours,field))) ||
    buttonColourFields.some(base=>fieldState(field,base)!==undefined)
}

export function sampleLayers(sample:AppearanceSample):readonly AppearanceState[] {
  return appearance.previewLayers[sample] as AppearanceState[]
}

export function resolveStateField<Value>(base: Value, field: string, overrides: Record<string, Value | undefined> | undefined,
                                         active:readonly AppearanceState[], originals?: Record<string, Value | undefined>) {
  let value=base
  function apply(key:string) {
    const local=overrides?.[key],original=originals?.[key]
    if(local!==undefined)value=local
    else if(original!==undefined)value=original
  }
  apply(field)
  for (const {id} of appearanceStates) {
    if (active.includes(id)) apply(stateField(id,field))
  }
  return value
}

export function resolveSampleField<Value>(base: Value, field: string, overrides: Record<string, Value | undefined> | undefined,
                                          sample: AppearanceSample, originals?: Record<string, Value | undefined>) {
  return resolveStateField(base,field,overrides,sampleLayers(sample),originals)
}

export function sampleTextColour(base: Rgba8, overrides: AppearanceValues | undefined, sample: AppearanceSample) {
  return resolveSampleField(base, textColour, overrides, sample)
}

export function parsePickerColour(value: string | null): Rgba8 | null {
  if (!value || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) return null
  const byte = (index: number) => Number.parseInt(value.slice(index, index + 2), 16)
  return [byte(1), byte(3), byte(5), value.length === 9 ? byte(7) : 255]
}

export const colourHex = (colour: Rgba8) => "#" + colour.map(byte => byte.toString(16).padStart(2, "0")).join("")
