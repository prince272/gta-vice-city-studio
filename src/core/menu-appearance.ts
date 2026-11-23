import appearance from "../../resources/catalogue/main-menu-appearance.json"

export const textColour = appearance.baseField as "text.color"
export const imageTint = appearance.imageTint.field as "image.tint"
export type AppearanceState = "selected" | "hovered" | "focused" | "pressed" | "disabled"
export type AppearanceSample = "normal" | AppearanceState
type StateTextColour = `state.${AppearanceState}.${typeof textColour}`
export type AppearanceField = typeof textColour | typeof imageTint | StateTextColour
export type Rgba8 = readonly [number, number, number, number]
export type AppearanceValues = Partial<Record<AppearanceField, Rgba8>>
export const appearanceStates = appearance.states as readonly {id: AppearanceState; label: string}[]
export const appearanceSamples = [{id: "normal" as const, label: "Normal"}, ...appearanceStates]
export const colourChannels = ["hex", "red", "green", "blue", "alpha"] as const

export function stateTextColour(state: AppearanceState): StateTextColour {
  return `state.${state}.${textColour}`
}

export function isAppearanceField(field: string | undefined): field is AppearanceField {
  return field === textColour || field === imageTint || appearanceStates.some(state => stateTextColour(state.id) === field)
}

const sampleStates: Record<AppearanceSample, readonly AppearanceState[]> = {
  normal: [],
  selected: ["selected"],
  hovered: ["selected", "hovered"],
  focused: ["selected", "focused"],
  pressed: ["selected", "hovered", "focused", "pressed"],
  disabled: ["selected", "disabled"],
}

export function resolveTextColour(base: Rgba8, overrides?: AppearanceValues, active: readonly AppearanceState[] = []) {
  let colour = overrides?.[textColour] ?? base
  for (const {id} of appearanceStates) {
    if (active.includes(id)) colour = overrides?.[stateTextColour(id)] ?? colour
  }
  return colour
}

export function sampleTextColour(base: Rgba8, overrides: AppearanceValues | undefined, sample: AppearanceSample) {
  return resolveTextColour(base, overrides, sampleStates[sample])
}

export function parsePickerColour(value: string | null): Rgba8 | null {
  if (!value || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value)) return null
  const byte = (index: number) => Number.parseInt(value.slice(index, index + 2), 16)
  return [byte(1), byte(3), byte(5), value.length === 9 ? byte(7) : 255]
}

export const colourHex = (colour: Rgba8) => "#" + colour.map(byte => byte.toString(16).padStart(2, "0")).join("")
