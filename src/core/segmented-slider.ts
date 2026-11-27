import layout from "../../resources/catalogue/setting-bars.json" with {type:"json"}

export const barLayout=layout
export type BarColour=keyof typeof layout.colours
export type MeterImage=keyof typeof layout.images
export function isMeterImage(field:string):field is MeterImage{return Object.hasOwn(layout.images,field)}
type Field=keyof typeof layout.fields
export type BarValues=Readonly<Record<string,number|undefined>>
const fields=layout.fields
export function barField(values:BarValues|undefined,field:Field):number{
  if(field==="sp.bars.width" && values?.["meter.gap"]!==undefined){
    return (barField(values,"sp.bars.barWidth")+values["meter.gap"])*barField(values,"sp.bars.count")
  }
  if(field==="meter.gap" && values?.["meter.gap"]===undefined){
    return barField(values,"sp.bars.width")/barField(values,"sp.bars.count")-barField(values,"sp.bars.barWidth")
  }
  return values?.[field]??fields[field].original
}
export function barChange(values:Readonly<Record<string,number>>|undefined,field:string,next:number){
  const result={...values,[field]:next}
  if(field==="sp.bars.width")delete result["meter.gap"]
  if(field==="meter.gap")delete result["sp.bars.width"]
  return result
}
export function segmentOnly(field:string){
  return ["sp.bars.count","sp.bars.barWidth","sp.bars.smallHeight","meter.gap"].includes(field)
}
export function barError(values:BarValues){
  for(const key of ["sp.bars.width","sp.bars.smallHeight","sp.bars.bigHeight","sp.bars.barWidth"] as const){
    if(barField(values,key)<=0)return fields[key].label+" must be greater than zero."
  }
  if(barField(values,"sp.bars.width")>fields["sp.bars.width"].max)return "The derived Nominal Run exceeds the layout range."
  if(barField(values,"meter.presentation")===1)return null
  return barField(values,"sp.bars.barWidth")*barField(values,"sp.bars.count")>barField(values,"sp.bars.width")
    ?"Individual Width must fit within each segment of the Nominal Run.":null
}

export function settingBarRects(width:number,height:number,rowY:number,progress:number,values?:BarValues){
  const xScale=height/480,yScale=height/448
  const value=(key:Field)=>barField(values,key)
  const x=width/2+(value("sp.bars.startX")-320)*xScale
  const y=(rowY-5)*yScale,run=value("sp.bars.width"),count=value("sp.bars.count")
  const first=value("sp.bars.smallHeight"),last=value("sp.bars.bigHeight")
  const vertical=value("meter.orientation")===1,reverse=value("meter.direction")===1
  const offset=value("sp.bars.shadowOffset")*xScale
  function rect(along:number,cross:number,size:number,thickness:number,active:boolean,shadow=true){
    const start=reverse?run-along-size:along
    return vertical?{x:x+cross*xScale,y:y+(run-start-size)*yScale,width:thickness*xScale,height:size*yScale,offset,active,shadow}:
      {x:x+start*xScale,y:y+cross*yScale,width:size*xScale,height:thickness*yScale,offset,active,shadow}
  }
  if(value("meter.presentation")===1){
    const track=rect(0,0,run,last,false)
    const fraction=Math.min(1,Math.max(0,progress))
    return fraction?[track,rect(0,0,run*fraction,last,true,false)]:[track]
  }
  return Array.from({length:count},(_,i)=>{
    const barHeight=first+(last-first)*i/count
    return rect(i*run/count,Math.max(first,last)-barHeight,value("sp.bars.barWidth"),barHeight,(i+0.5)/count<progress)
  })
}

export function meterArtworkFrame(width:number,height:number,rowY:number,progress:number,values?:BarValues){
  const value=(key:Field)=>barField(values,key),vertical=value("meter.orientation")===1,reverse=value("meter.direction")===1
  const run=value("sp.bars.width"),heightParam=value("meter.presentation")===1?value("sp.bars.bigHeight"):
    Math.max(value("sp.bars.smallHeight"),value("sp.bars.bigHeight"))
  const x=width/2+(value("sp.bars.startX")-320)*height/480,y=(rowY-5)*height/448
  const w=(vertical?heightParam:run)*height/480,h=(vertical?run:heightParam)*height/448
  const fraction=Math.max(0,Math.min(1,progress))
  const at=vertical?(reverse?fraction:1-fraction):(reverse?1-fraction:fraction)
  return {x,y,w,h,vertical,thumbX:x+w*(vertical?0.5:at),thumbY:y+h*(vertical?at:0.5),
    fill:{x:x+(!vertical && reverse?w*(1-fraction):0),y:y+(vertical && !reverse?h*(1-fraction):0),
      width:vertical?w:w*fraction,height:vertical?h*fraction:h}}
}

export function barDirection(width:number,height:number,rowY:number,x:number,y:number,progress:number,values?:BarValues,
                             rects=settingBarRects(width,height,rowY,progress,values)){
  const value=(field:Field)=>barField(values,field)
  const vertical=value("meter.orientation")===1,reverse=value("meter.direction")===1
  const continuous=value("meter.presentation")===1
  const pointerX=Math.trunc(x),pointerY=Math.trunc(y)
  const lastActive=rects.filter(bar=>bar.active).at(-1)
  const menuX=height/480,menuY=height/448
  if(!vertical && !reverse && !continuous){
    const top=Math.trunc((rowY-5)*menuY),bottom=Math.trunc((rowY-5+value("sp.bars.bigHeight"))*menuY)
    if(pointerY<=top || pointerY>=bottom || pointerX<=0 || pointerX>=width)return
    const boundary=Math.trunc(lastActive?.x??0),margin=3*menuX
    if(pointerX<Math.trunc(boundary-margin))return -1
    if(pointerX>Math.trunc(boundary+margin) && pointerX>=rects[0].x)return 1
    return
  }
  const localX=(x-width/2)/menuX+320-value("sp.bars.startX"),localY=y/menuY-rowY+5
  const run=value("sp.bars.width"),thickness=continuous?value("sp.bars.bigHeight"):Math.max(value("sp.bars.smallHeight"),value("sp.bars.bigHeight"))
  const travel=vertical?run-localY:localX,cross=vertical?localX:localY
  if(travel<0 || travel>run || cross<0 || cross>thickness)return
  const position=reverse?run-travel:travel
  const activeCount=rects.filter(bar=>bar.active).length
  const boundary=continuous?Math.min(1,Math.max(0,progress))*run:Math.max(0,activeCount-1)*run/value("sp.bars.count")
  return position>boundary+3?1:position<boundary-3?-1:undefined
}

