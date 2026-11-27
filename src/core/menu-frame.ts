import appearance from "../../resources/catalogue/main-menu-appearance.json"

const {coordinateLimit,corners,sample,numbers,colours,uvLimit,texture}=appearance.frames
export const frameCorners=corners
export const frameColours=colours
export type FrameColourField=keyof typeof frameColours
const frameSides=Object.keys(sample) as (keyof typeof sample)[]
export const frameOwners=frameSides.map(side=>`${appearance.backdrop.owner}/frame/${side}`)
export const frameAxes=["X","Y"] as const
export const frameVertexFields=corners.flatMap(({id})=>frameAxes.map(axis=>"polygon."+id+axis))
export type FrameVertexField=`polygon.${"topLeft"|"topRight"|"bottomLeft"|"bottomRight"}${"X"|"Y"}`
export type PolygonField=FrameVertexField|FrameColourField|keyof typeof numbers|`uv.${"topLeft"|"topRight"|"bottomLeft"|"bottomRight"}${"U"|"V"}`|
  "surface.backImage"|"surface.opacity"|"transform.rotation"|"transform.flipX"|"transform.flipY"
export const frameCornerColour=(corner:typeof frameCorners[number])=>`color.${corner.id}` as FrameColourField
export const frameUvAxes=["U","V"] as const
export const frameTexture=texture as "surface.backImage"
export const frameUvFields=corners.flatMap(({id})=>frameUvAxes.map(axis=>`uv.${id}${axis}`))
const sharedPolygonFields=new Set<string>([...frameVertexFields,...frameUvFields,...Object.keys(numbers),...Object.keys(colours),
  frameTexture,"surface.opacity",...Object.keys(appearance.imageGeometry.transform)])
export function isSharedPolygonField(field:string):field is PolygonField{return sharedPolygonFields.has(field)}
export function editedOutsideClamp(values:FrameNumbers, originals:FrameNumbers) {
  return frameUvFields.some(field=>values[field]!==undefined && values[field]!==originals[field] &&
    (values[field]!<0 || values[field]!>1))
}
export const clampUvError="Set all edited texture coordinates between 0 and 1 before choosing Clamp."
export const spriteUvBias=appearance.imageGeometry.spriteUvBias
export const spriteUvNumbers=Object.fromEntries(corners.flatMap(({id},corner)=>[
  [`uv.${id}U`,{original:corner%2+spriteUvBias,min:-uvLimit,max:uvLimit}],
  [`uv.${id}V`,{original:Math.floor(corner/2)+spriteUvBias,min:-uvLimit,max:uvLimit}],
]))

export function spriteUvValues(originals:FrameNumbers,values:FrameNumbers,bias:number):FrameNumbers {
  return Object.fromEntries(frameUvFields.map(field=>[
    field,values[field]??((originals[field]??spriteUvNumbers[field].original)-bias),
  ]))
}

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

function borderQuads(tl:FramePoint,tr:FramePoint,bl:FramePoint,br:FramePoint){
  const a=[0,0], b=[640,0], c=[0,448], d=[640,448]
  return [bl,c,tl,a,tr,tl,b,a,d,c,br,bl,d,br,b,tr].flat()
}

// CMenuManager fixes the inner corners for Briefs and the file-slot selectors.
export const briefsFrame=Float32Array.from(borderQuads([26,59],[629,29],[15,426],[610,398]))
export const statisticsFrame=Float32Array.from(borderQuads([70,75],[550,16],[74,354],[581,340]))
export const skinFrame=Float32Array.from(borderQuads([14,39],[636,29],[15,426],[630,398]))
export const audioFrame=Float32Array.from(borderQuads([26,59],[629,29],[15,438],[610,410]))

export function clearBorderFrame(previous:Float32Array, phase:number) {
  // A straight, narrow surround preserves the central Design area. Use the
  // same quad topology so each owned frame retains its offsets and material.
  const target=borderQuads([30,36],[610,36],[30,412],[610,412])
  return Float32Array.from(target,(coordinate,index)=>previous[index]+(coordinate-previous[index])*phase)
}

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
