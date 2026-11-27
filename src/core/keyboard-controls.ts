import layout from "../../resources/catalogue/keyboard-controls.json" with {type:"json"}
import type {MenuDocument} from "./menu-document"

export const keyboardLayout=layout, keyboardScreen=layout.screen, keyboardTable=layout.owner
export type KeyboardField=keyof typeof layout.fields
export type KeyboardColour=keyof typeof layout.colours
export const keyboardStyle={"key-binding-table":{owner:keyboardTable,fields:[...Object.keys(layout.fields),...Object.keys(layout.colours)]}}
export const keyboardLayouts=[{id:"standardControls",label:"Standard"},{id:"classicControls",label:"Classic"}] as const
export type ControlLayout=(typeof keyboardLayouts)[number]["id"]
export type BindingColumn="foot"|"vehicle"
export type CaptureSample="selected"|"waiting"|"waitingOff"|"waiting151"|"valid"|"cancelled"|"conflict"|"unbound"
export const captureSamples:Record<CaptureSample,string>={selected:"Selected",waiting:"Waiting (Visible)",waitingOff:"Waiting (Hidden)",
  waiting151:"Waiting at 151 ms",valid:"Valid Input",cancelled:"Cancelled",conflict:"Conflict",unbound:"Unbound"}
export type DeviceValue={slot:string;key?:string;literal?:string;number?:number}
const profiles:Readonly<Record<string,readonly DeviceValue[]>>=layout.defaults
export type KeyboardSample={
  row:string;column:BindingColumn;capture:CaptureSample;joystick:boolean;back:boolean
  bindings:Readonly<Record<string,readonly DeviceValue[]>>
}
export const defaultKeyboardSample:KeyboardSample={row:layout.rows[0].key,column:"foot",capture:"selected",joystick:false,back:false,bindings:{}}
export const keyboardParts=layout.parts
export const keyboardCellStates=[
  {field:"state.selected.text.color",label:"Selected Text Colour"},
  {field:"state.disabled.text.color",label:"Unavailable Text Colour"}
] as const
export const keyboardTextRoles:Readonly<Record<string,string>>=Object.fromEntries([
  [keyboardScreen+"/heading","heading"],...layout.parts.filter(part=>part.face).map(part=>[keyboardScreen+"/"+part.path,part.face!])])
export const keyboardTextOwners=Object.keys(keyboardTextRoles)
export const isKeyboardMenu=(page:MenuDocument)=>page.id===keyboardScreen && page.titleKey==="FET_STI" && page.entries.length===0
export const keyboardRows=(mode:ControlLayout)=>layout.rows.slice(0,mode==="classicControls"?32:27)
export const keyboardRowOwner=(key:string)=>keyboardTable+"/"+key
export function keyboardAction(key:string,column:BindingColumn,mode:ControlLayout){
  const row=keyboardRows(mode).find(row=>row.key===key)
  return row && (column==="foot" && mode==="standardControls" && row.standardFoot?row.standardFoot:row[column])
}
export function keyboardCell(owner:string,mode:ControlLayout){
  const [root,table,row,column]=owner.split("/")
  if(root===keyboardScreen && table==="bindings" && (column==="foot" || column==="vehicle")){
    const action=keyboardAction(row,column,mode)
    if(action)return {row,column:column as BindingColumn,action}
  }
}
export const keyboardWritable=(action:string|undefined)=>!!action && action!=="unused" && action!=="combo"
export const keyboardWaiting=(sample:KeyboardSample)=>["waiting","waitingOff","waiting151","conflict"].includes(sample.capture)
export const keyboardFocusOwner=(sample:KeyboardSample)=>sample.back?keyboardScreen+"/back":keyboardRowOwner(sample.row)+"/"+sample.column
export function keyboardFocus(sample:KeyboardSample,row:string,column:BindingColumn,back=false):KeyboardSample{
  if(row===sample.row && column===sample.column && back===sample.back)return sample
  return {...sample,row,column,back,capture:"selected"}
}
export function keyboardFitSample(sample:KeyboardSample,mode:ControlLayout):KeyboardSample{
  const rows=keyboardRows(mode)
  const row=rows.find(row=>row.key===sample.row)??rows[rows.length-1]
  const focus=keyboardFocus(sample,row.key,sample.column,sample.back)
  return !keyboardWritable(keyboardAction(row.key,focus.column,mode)) && focus.capture!=="selected"?{...focus,capture:"selected"}:focus
}
export function stepKeyboardFocus(sample:KeyboardSample,mode:ControlLayout,key:string){
  if(key==="Tab")return keyboardFocus(sample,sample.row,sample.column,!sample.back)
  const rows=keyboardRows(mode),index=rows.findIndex(row=>row.key===sample.row)
  const delta=key==="ArrowUp"?-1:key==="ArrowDown"?1:0
  const row=rows[Math.max(0,Math.min(rows.length-1,index+delta))]
  const column=key==="ArrowLeft"?"foot":key==="ArrowRight"?"vehicle":sample.column
  return keyboardFocus(sample,row.key,column)
}
export function keyboardDeviceValues(action:string,sample:KeyboardSample){
  if(!keyboardWritable(action))return []
  return (sample.bindings[action]??profiles[action]??[]).filter(value=>sample.joystick || value.slot!=="JOYSTICK")
}
export function bindingText(token:DeviceValue,resolve:(key:string)=>string){
  if(!token.key)return token.literal??""
  const label=resolve(token.key)
  return token.number===undefined?label:label.replace("~1~",String(token.number))
}
export function keyboardMissingBinding(sample:KeyboardSample,mode:ControlLayout){
  for(const row of keyboardRows(mode)){
    for(const column of ["foot","vehicle"] as const){
      const action=keyboardAction(row.key,column,mode)!
      if(keyboardWritable(action) && !keyboardDeviceValues(action,sample).length)return {row:row.key,column}
    }
  }
}

// Sample commands use source device labels. Only the registered game owner listens to device capture events.
export const keyboardInputSamples=[
  {id:"key-q",label:"Q",slot:"KEYBOARD",literal:"Q"},
  {id:"key-space",label:"Space",slot:"KEYBOARD",key:"FEC_SPC"},
  {id:"key-reserved",label:"F1 (Reserved)",slot:"KEYBOARD",reserved:true},
  {id:"mouse-left",label:"Left Mouse Button",slot:"MOUSE",key:"FEC_MSL"},
  {id:"mouse-wheel",label:"Mouse Wheel Up",slot:"MOUSE",key:"FEC_MWF"},
  {id:"joy-1",label:"Joystick Button 1",slot:"JOYSTICK",key:"FEC_JBO",number:1}
] as const
type InputSample=(typeof keyboardInputSamples)[number]
const commonActions=new Set(["GO_LEFT","GO_RIGHT","CAMERA_CHANGE_VIEW_ALL_SITUATIONS"])
const firstThirdActions=new Set(["GO_FORWARD","GO_BACK","PED_FIREWEAPON","PED_LOCK_TARGET"])
// Contexts follow GetActionType / DeleteMatchingActionInitiators with BIND_VEHICLE_FIREWEAPON.
function actionContext(action:string){
  if(commonActions.has(action))return "common"
  if(action==="VEHICLE_ENTER_EXIT")return "vehicleThird"
  if(action.startsWith("VEHICLE_") || action==="TOGGLE_SUBMISSIONS")return "vehicle"
  if(firstThirdActions.has(action) || action.startsWith("PED_1RST_PERSON_"))return "firstThird"
  if(action.startsWith("PED_SNIPER_"))return "first"
  return "third"
}
const conflictsByContext={
  common:["common","first","firstThird","third","vehicle","vehicleThird"],
  first:["common","first","firstThird"],third:["common","firstThird","third","vehicleThird"],
  vehicle:["common","vehicle","vehicleThird"],vehicleThird:["common","firstThird","third","vehicle"],
  firstThird:["common","first","firstThird","third","vehicleThird"]
} as const satisfies Record<string,readonly string[]>
export function applyKeyboardInput(sample:KeyboardSample,mode:ControlLayout,input:InputSample):KeyboardSample{
  const action=keyboardAction(sample.row,sample.column,mode)
  if(!action || !keyboardWritable(action) || sample.back || !keyboardWaiting(sample) || input.slot==="JOYSTICK" && !sample.joystick)return sample
  if("reserved" in input || input.slot==="JOYSTICK" && ["PED_CYCLE_TARGET_LEFT","PED_CYCLE_TARGET_RIGHT","VEHICLE_LOOKBEHIND"].includes(action))
    return {...sample,capture:"conflict"}
  const value:DeviceValue={slot:input.slot,...("literal" in input?{literal:input.literal}:{key:input.key}),...("number" in input?{number:input.number}:{})}
  const same=(item:DeviceValue)=>value.key===item.key && value.literal===item.literal && value.number===item.number
  const existing=(id:string)=>sample.bindings[id]??profiles[id]??[]
  const primary=existing(action).find(value=>value.slot==="KEYBOARD")
  if(input.slot==="KEYBOARD" && primary && !same(primary))value.slot="OPTIONAL_EXTRA"
  const bindings={...sample.bindings}
  const contexts:readonly string[]=conflictsByContext[actionContext(action)]
  // An action can occur in both columns and both layouts. Apply an edit once to the shared action.
  const actions=new Set(keyboardRows(mode).flatMap(row=>[keyboardAction(row.key,"foot",mode)!,row.vehicle]))
  for(const id of actions){
    if(!keyboardWritable(id) || id!==action && !contexts.includes(actionContext(id)))continue
    const prior=existing(id)
    const remaining=prior.filter(item=>{
      if(id===action && item.slot===value.slot)return false
      const sameDevice=item.slot===input.slot || input.slot==="KEYBOARD" && item.slot==="OPTIONAL_EXTRA"
      return !sameDevice || !same(item)
    })
    if(remaining.length!==prior.length)bindings[id]=remaining
  }
  bindings[action]=[...(bindings[action]??existing(action)),value]
  return {...sample,bindings,capture:"valid"}
}
export function showKeyboardCapture(sample:KeyboardSample,mode:ControlLayout,capture:CaptureSample):KeyboardSample{
  const action=keyboardAction(sample.row,sample.column,mode)
  if(!action || !keyboardWritable(action) || sample.back)return sample
  if(capture==="unbound")return {...sample,capture,bindings:{...sample.bindings,[action]:[]}}
  return {...sample,capture}
}
export const keyboardValue=(values:Record<string,number>|undefined,field:KeyboardField)=>values?.[field]??layout.fields[field].original
export function keyboardLayoutError(values:Record<string,number>|undefined){
  const v=(key:KeyboardField)=>keyboardValue(values,key)
  const left=v("sp.bindings.panel.left"),right=640-v("sp.bindings.panel.right"),top=v("sp.bindings.panel.top"),bottom=448-v("sp.bindings.panel.bottom")
  const actions=v("sp.bindings.column.actions"),foot=v("sp.bindings.column.foot"),vehicle=v("sp.bindings.column.vehicle"),width=v("sp.bindings.columnWidth")
  if(width<=0 || !(left<=actions && actions<foot && foot+width<=vehicle && vehicle+width<=right))
    return "Keep the action and binding columns in order inside the panel."
  if(v("sp.bindings.standardHeight")<=0 || v("sp.bindings.classicHeight")<=0 || v("sp.bindings.selectedHeight")<=0 ||
    top+21+Math.max(v("sp.bindings.standardHeight"),v("sp.bindings.selectedHeight")+1)>bottom ||
    top+18+Math.max(v("sp.bindings.classicHeight"),v("sp.bindings.selectedHeight")+1)>bottom)
    return "Keep a full selectable row inside the panel for each layout."
  if(v("sp.bindings.backHeight")<=0 || v("sp.bindings.backRight")>=640 || v("sp.bindings.backBottom")>448 || v("sp.bindings.backBottom")<v("sp.bindings.backHeight"))
    return "Keep the Back hit area inside the scene."
}
