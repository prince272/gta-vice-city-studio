const textures=new WeakMap<ImageBitmap|OffscreenCanvas,ImageData>()
const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value))

export function texturePixels(image:ImageBitmap|OffscreenCanvas){
  const cached=textures.get(image)
  if(cached)return cached
  const context=new OffscreenCanvas(image.width,image.height).getContext("2d",{willReadFrequently:true})!
  context.drawImage(image,0,0)
  const pixels=context.getImageData(0,0,image.width,image.height)
  textures.set(image,pixels)
  return pixels
}

export function sampleTexture(source:ImageData,wrap:boolean,linear:boolean,u:number,v:number,out:Float64Array){
  const {data,width,height}=source
  const address=(value:number,size:number)=>wrap?((value%size)+size)%size:clamp(value,0,size-1)
  const x=u*width, y=v*height
  if(!linear){
    const i=4*(address(Math.floor(y),height)*width+address(Math.floor(x),width))
    for(let channel=0;channel<4;channel++)out[channel]=data[i+channel]/255
    return
  }
  const startX=Math.floor(x-0.5), startY=Math.floor(y-0.5)
  const left=address(startX,width), right=address(startX+1,width)
  const top=address(startY,height)*width, bottom=address(startY+1,height)*width
  const dx=x-0.5-startX, dy=y-0.5-startY
  const a=4*(top+left), b=4*(top+right), c=4*(bottom+left), d=4*(bottom+right)
  for(let channel=0;channel<4;channel++){
    const upper=data[a+channel]*(1-dx)+data[b+channel]*dx
    const lower=data[c+channel]*(1-dx)+data[d+channel]*dx
    out[channel]=(upper*(1-dy)+lower*dy)/255
  }
}

