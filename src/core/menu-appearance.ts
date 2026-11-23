import appearance from "../../resources/catalogue/main-menu-appearance.json"

export const textColour = appearance.baseField as "text.color"
export const imageTint = appearance.imageTint.field as "image.tint"
export type AppearanceState = "selected" | "hovered" | "focused" | "pressed" | "disabled"
export type AppearanceSample = "normal" | AppearanceState
export type StateField<Field extends string> = `state.${AppearanceState}.${Field}`
type StateTextColour = StateField<typeof textColour>
export type AppearanceField = typeof textColour | typeof imageTint | StateTextColour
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
  return field === textColour || field === imageTint || appearanceStates.some(state => stateTextColour(state.id) === field)
}

export function resolveSampleField<Value>(base: Value, field: string, overrides: Record<string, Value | undefined> | undefined,
                                          sample: AppearanceSample, originals?: Record<string, Value | undefined>) {
  const active:readonly string[]=appearance.previewLayers[sample]
  let value = overrides?.[field] ?? originals?.[field] ?? base
  for (const {id} of appearanceStates) {
    if (!active.includes(id)) continue
    const key=stateField(id,field)
    value = overrides?.[key] ?? originals?.[key] ?? value
  }
  return value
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
