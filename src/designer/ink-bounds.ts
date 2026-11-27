export type InkBounds={left:number;top:number;right:number;bottom:number}

export function drawInCaptionBox(targets:CanvasRenderingContext2D[],box:InkBounds|undefined,draw:()=>void) {
  if(!box){draw();return}
  for(const target of targets){
    target.save()
    target.beginPath()
    target.rect(box.left,box.top,Math.max(0,box.right-box.left),Math.max(0,box.bottom-box.top))
    target.clip()
  }
  try{draw()}finally{for(const target of targets)target.restore()}
}

// Right and bottom are the exclusive edges of the occupied pixels.
export function alphaBounds({data,width,height}:ImageData):InkBounds|undefined {
  let left=width,top=height,right=0,bottom=0
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(data[(y*width+x)*4+3]===0)continue
    left=Math.min(left,x);right=Math.max(right,x+1)
    top=Math.min(top,y);bottom=y+1
  }
  if(right>left)return {left,top,right,bottom}
}

// The detail canvas covers only the visible part of a zoomed document. Retain
// the logical raster's offscreen edges when refining the visible selection.
export function detailInkBounds(context:CanvasRenderingContext2D, region:InkBounds, logical?:InkBounds):InkBounds|undefined {
  const {a:scaleX,d:scaleY,e:x,f:y}=context.getTransform()
  const {width,height}=context.canvas
  const left=Math.max(0,Math.floor(region.left*scaleX+x))
  const top=Math.max(0,Math.floor(region.top*scaleY+y))
  const right=Math.min(width,Math.ceil(region.right*scaleX+x))
  const bottom=Math.min(height,Math.ceil(region.bottom*scaleY+y))
  if(right<=left || bottom<=top)return logical
  const pixels=alphaBounds(context.getImageData(left,top,right-left,bottom-top))
  const visible={left:-x/scaleX,top:-y/scaleY,right:(width-x)/scaleX,bottom:(height-y)/scaleY}
  if(!pixels){
    if(logical && (logical.left<visible.left || logical.top<visible.top ||
        logical.right>visible.right || logical.bottom>visible.bottom))return logical
    return undefined
  }
  return {
    left:logical && logical.left<visible.left?logical.left:(left+pixels.left-x)/scaleX,
    top:logical && logical.top<visible.top?logical.top:(top+pixels.top-y)/scaleY,
    right:logical && logical.right>visible.right?logical.right:(left+pixels.right-x)/scaleX,
    bottom:logical && logical.bottom>visible.bottom?logical.bottom:(top+pixels.bottom-y)/scaleY,
  }
}
