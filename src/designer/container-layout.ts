export interface ContainerPresenter {
  HEAPF32:Float32Array
  _malloc(bytes:number):number
  _free(address:number):void
  _studioArrangeContainer(settings:number,children:number,count:number,boxes:number):number
}

interface Edges {left:number;top:number;right:number;bottom:number}
interface Box {x:number;y:number;width:number;height:number}
export interface ContainerArrangement {
  flow:number
  alignment:number
  spacing:number
  gap:number
  columns:number
  rowGap:number
  columnGap:number
  track?:number
  wrap:boolean
  wrapGap:number
  padding:Edges
  width:number|null
  height:number|null
}
export interface ContainerChild {
  width:number
  height:number
  x?:number
  y?:number
  margin?:Edges
  fillWidth?:boolean
  fillHeight?:boolean
  minWidth?:number
  maxWidth?:number
  minHeight?:number
  maxHeight?:number
}
export interface ContainerBoxes extends Box {children:Box[]}

export function arrangeContainer(presenter:ContainerPresenter,settings:ContainerArrangement,
                                 children:readonly ContainerChild[]):ContainerBoxes {
  const settingsLength = 16, childLength = 14, boxLength = 4
  const outputOffset = settingsLength + children.length * childLength
  const address = presenter._malloc((outputOffset + (children.length + 1) * boxLength) * Float32Array.BYTES_PER_ELEMENT)
  if (!address) throw new Error("Studio could not allocate the container layout.")
  try {
    const start = address / Float32Array.BYTES_PER_ELEMENT
    const {padding} = settings
    presenter.HEAPF32.set([settings.flow,settings.alignment,settings.spacing,settings.gap,settings.columns,
      settings.rowGap,settings.columnGap,padding.left,padding.top,padding.right,padding.bottom,
      settings.width ?? -1,settings.height ?? -1,settings.track ?? 0,Number(settings.wrap),settings.wrapGap], start)
    children.forEach((child,index) => {
      const m = child.margin
      presenter.HEAPF32.set([child.width,child.height,child.x ?? 0,child.y ?? 0,
        m?.left ?? 0,m?.top ?? 0,m?.right ?? 0,m?.bottom ?? 0,Number(!!child.fillWidth),Number(!!child.fillHeight),
        child.minWidth ?? 0,child.maxWidth ?? -1,child.minHeight ?? 0,child.maxHeight ?? -1],
        start + settingsLength + index * childLength)
    })
    if (!presenter._studioArrangeContainer(address,address + settingsLength * 4,children.length,address + outputOffset * 4))
      throw new Error("The container layout has an invalid dimension, conflicting size limits or a Fill Container axis without a definite allocation.")
    // The presenter can grow WASM memory while arranging Grid tracks.
    const values = presenter.HEAPF32
    function box(index:number):Box {
      const ptr = start + outputOffset + index * boxLength
      return {x:values[ptr],y:values[ptr+1],width:values[ptr+2],height:values[ptr+3]}
    }
    return {...box(0),children:children.map((_,index) => box(index + 1))}
  } finally {
    presenter._free(address)
  }
}
