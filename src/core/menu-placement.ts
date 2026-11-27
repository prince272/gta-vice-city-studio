// Keep explicit (0, 0) distinct from the source's automatic-location sentinel.
export const PlacementMode = {Automatic:0, Explicit:1, AutomaticY:2} as const
export type PlacementMode = typeof PlacementMode[keyof typeof PlacementMode]
