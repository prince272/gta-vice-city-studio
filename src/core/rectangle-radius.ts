export const cornerRadiusFields=[
  "surface.radiusTopLeft","surface.radiusTopRight","surface.radiusBottomRight","surface.radiusBottomLeft",
] as const

export type CornerRadiusField=typeof cornerRadiusFields[number]
export type RectangleRadius=number|[number,number,number,number]

export function isCornerRadius(field:string|undefined):field is CornerRadiusField {
  return cornerRadiusFields.some(key=>key===field)
}

export function effectiveCorner(value:number|undefined,uniform:number) {
  return value===undefined || value===-1?uniform:value
}

export function rectangleRadius(rounded:boolean,uniform:number,overrides:Partial<Record<CornerRadiusField,number>>):RectangleRadius {
  if(!rounded)return 0
  const [topLeft,topRight,bottomRight,bottomLeft]=cornerRadiusFields.map(field=>effectiveCorner(overrides[field],uniform))
  if(topLeft===topRight && topLeft===bottomRight && topLeft===bottomLeft)return topLeft
  return [topLeft,topRight,bottomRight,bottomLeft]
}

export function largestRadius(radius:RectangleRadius) {
  return typeof radius==="number"?radius:Math.max(...radius)
}

// The uniform value must remain valid when a pinned corner is reset.
export function requiredRadius(rounded:boolean,uniform:number,overrides:Partial<Record<CornerRadiusField,number>>) {
  return rounded?Math.max(uniform,largestRadius(rectangleRadius(true,uniform,overrides))):0
}

export function fittedRadius(radius:RectangleRadius,width:number,height:number):RectangleRadius {
  const limit=Math.max(0,Math.min(width,height)/2)
  if(typeof radius==="number")return Math.min(radius,limit)
  const [topLeft,topRight,bottomRight,bottomLeft]=radius
  return [Math.min(topLeft,limit),Math.min(topRight,limit),Math.min(bottomRight,limit),Math.min(bottomLeft,limit)]
}
