import {barField,type BarValues,type settingBarRects} from "../core/segmented-slider"

export interface MeterPresenter {
  HEAPF32:Float32Array
  _studioMeterGeometry:(width:number,height:number,rowY:number,progress:number,startX:number,run:number,
    firstHeight:number,lastHeight:number,barWidth:number,shadowOffset:number,count:number,continuous:number,
    vertical:number,reverse:number)=>number
}
export function presentMeter(module:MeterPresenter,width:number,height:number,rowY:number,progress:number,
                             fields?:BarValues):ReturnType<typeof settingBarRects>{
  const value=(field:Parameters<typeof barField>[1])=>barField(fields,field)
  const buffer=module._studioMeterGeometry(width,height,rowY,progress,value("sp.bars.startX"),value("sp.bars.width"),
    value("sp.bars.smallHeight"),value("sp.bars.bigHeight"),value("sp.bars.barWidth"),value("sp.bars.shadowOffset"),
    value("sp.bars.count"),value("meter.presentation"),value("meter.orientation"),value("meter.direction"))/4
  const memory=module.HEAPF32,count=memory[buffer]
  if(!Number.isInteger(count) || count<1 || count>256)throw Error("The Design presenter could not lay out this slider.")
  return Array.from({length:count},(_,i)=>{
    const at=buffer+1+i*7
    return {x:memory[at],y:memory[at+1],width:memory[at+2],height:memory[at+3],offset:memory[at+4],
      active:memory[at+5]!==0,shadow:memory[at+6]!==0}
  })
}
