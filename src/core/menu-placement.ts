// Keep explicit (0, 0) distinct from the source's automatic-location sentinel.
export const PlacementMode = {Automatic:0, Explicit:1} as const
export type PlacementMode = typeof PlacementMode[keyof typeof PlacementMode]

export function isPlacementMode(value:number):value is PlacementMode {
  return value===PlacementMode.Automatic || value===PlacementMode.Explicit
}

export function checkedPlacementMode(value:number):PlacementMode {
  if(!isPlacementMode(value))throw new Error("Choose Automatic or Explicit placement.")
  return value
}
