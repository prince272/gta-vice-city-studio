import {keyboardRows,keyboardValue,type ControlLayout,type KeyboardField} from "../core/keyboard-controls"
import type {InkBounds} from "./ink-bounds"

export interface KeyboardPresenter{
  HEAPF32:Float32Array
  _studioKeyboardGeometry:(classic:number,backWidth:number,standardHeight:number,classicHeight:number,columnWidth:number,
    selectedHeight:number,gap:number,backRight:number,backBottom:number,backHeight:number,left:number,top:number,
    right:number,bottom:number,actions:number,foot:number,vehicle:number)=>number
}
export function presentKeyboard(presenter:KeyboardPresenter,mode:ControlLayout,backWidth:number,values?:Record<string,number>){
  const v=(field:KeyboardField)=>keyboardValue(values,field)
  const address=presenter._studioKeyboardGeometry(Number(mode==="classicControls"),backWidth,v("sp.bindings.standardHeight"),
    v("sp.bindings.classicHeight"),v("sp.bindings.columnWidth"),v("sp.bindings.selectedHeight"),v("sp.bindings.cellGap"),
    v("sp.bindings.backRight"),v("sp.bindings.backBottom"),v("sp.bindings.backHeight"),v("sp.bindings.panel.left"),
    v("sp.bindings.panel.top"),v("sp.bindings.panel.right"),v("sp.bindings.panel.bottom"),v("sp.bindings.column.actions"),
    v("sp.bindings.column.foot"),v("sp.bindings.column.vehicle"))/4
  const floats=presenter.HEAPF32.subarray(address,address+10+32*16)
  function box(i:number):InkBounds{return {left:floats[i],top:floats[i+1],right:floats[i+2],bottom:floats[i+3]}}
  return {panel:box(0),back:box(4),actions:floats[8],rows:Array.from({length:floats[9]},(_,i)=>{
    const start=10+i*16
    return {foot:box(start),vehicle:box(start+4),footSelection:box(start+8),vehicleSelection:box(start+12)}
  })}
}

export function keyboardHit(geometry:ReturnType<typeof presentKeyboard>,mode:ControlLayout,x:number,y:number){
  const inside=(box:InkBounds)=>x>box.left && x<box.right && y>=box.top && y<box.bottom
  if(inside(geometry.back))return {back:true} as const
  if(!inside(geometry.panel))return
  const index=geometry.rows.findIndex(row=>y>=row.foot.top && y<row.foot.bottom && x<row.vehicle.right)
  if(index<0)return
  const row=geometry.rows[index]
  return {row:keyboardRows(mode)[index].key,column:x<row.foot.right?"foot":"vehicle",back:false} as const
}
