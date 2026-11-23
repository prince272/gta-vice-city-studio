import appearance from "../../resources/catalogue/main-menu-appearance.json"

const {coordinateLimit,corners,sample,numbers,colours,uvLimit,texture}=appearance.frames
export const frameCorners=corners
export const frameColours=colours
export type FrameColourField=keyof typeof frameColours
const frameSides=Object.keys(sample) as (keyof typeof sample)[]
export const frameOwners=frameSides.map(side=>`${appearance.backdrop.owner}/frame/${side}`)
export const frameAxes=["X","Y"] as const
export const frameUvAxes=["U","V"] as const
export const frameTexture=texture as "surface.backImage"
export const frameUvFields=corners.flatMap(({id})=>frameUvAxes.map(axis=>`uv.${id}${axis}`))

export const frameFields=Object.fromEntries(frameSides.map((side,index)=>[
  frameOwners[index],
  {...numbers,...Object.fromEntries(corners.flatMap(({id},corner)=>[
    ...frameAxes.map((axis,i)=>[`polygon.${id}${axis}`,
      {original:sample[side][corner][i],min:-coordinateLimit,max:coordinateLimit}]),
    ...frameUvAxes.map((axis,i)=>[`uv.${id}${axis}`,
      {original:i===0?corner%2:Math.floor(corner/2),min:-uvLimit,max:uvLimit}]),
  ]))},
]))

export type FrameNumbers=Record<string, number | undefined>
export type FramePoint=[number, number]
export const framePerimeter=[1,0,2,3] // C, D, B, A in the source fan

export function framePoints(values:FrameNumbers):FramePoint[] {
  return corners.map(({id})=>[values[`polygon.${id}X`]!,values[`polygon.${id}Y`]!])
}

export function frameUvs(values:FrameNumbers):FramePoint[] {
  return corners.map(({id})=>[values[`uv.${id}U`]!,values[`uv.${id}V`]!])
}

export function frameGeometryError(points:readonly FramePoint[]) {
  const loop=framePerimeter.map(index=>points[index])
  const valid=loop.every(([x,y],i)=>{
    const [bx,by]=loop[(i+1)%4], [cx,cy]=loop[(i+2)%4]
    return (bx-x)*(cy-by)-(by-y)*(cx-bx)<0
  })
  return valid?null:"Keep the corners in source order and give the frame a positive area."
}
