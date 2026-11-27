import assert from "node:assert/strict"
import test from "node:test"
import {applyKeyboardInput,defaultKeyboardSample,keyboardAction,keyboardDeviceValues,keyboardFitSample,keyboardFocus,
  keyboardInputSamples,keyboardMissingBinding,keyboardRows,keyboardWritable,showKeyboardCapture,stepKeyboardFocus} from "../../src/core/keyboard-controls.ts"

const standard="standardControls",classic="classicControls"
const input=id=>keyboardInputSamples.find(item=>item.id===id)
function bind(sample,row,column,mode,id){
  return applyKeyboardInput(showKeyboardCapture(keyboardFocus(sample,row,column),mode,"waiting"),mode,input(id))
}
test("Both layouts resolve the compiled actions and both read-only sentinels",()=>{
  for(const [mode,total,writable] of [[standard,27,34],[classic,32,41]]){
    assert.equal(keyboardRows(mode).length,total)
    const actions=keyboardRows(mode).flatMap(row=>["foot","vehicle"].map(col=>keyboardAction(row.key,col,mode)))
    assert.equal(actions.filter(keyboardWritable).length,writable)
    assert.equal(actions.filter(action=>action==="combo").length,1)
    assert.equal(keyboardMissingBinding(defaultKeyboardSample,mode),undefined)
  }
  for(const [row,column] of [["FEC_LBA","vehicle"],["FEC_RAD","foot"]]){
    const sample=keyboardFocus(defaultKeyboardSample,row,column)
    assert.equal(bind(sample,row,column,standard,"key-q"),sample)
    assert.equal(showKeyboardCapture(sample,standard,"unbound"),sample)
  }
})
test("Identity, order and device conflicts follow the action across columns and layouts",()=>{
  const foot=keyboardFocus(defaultKeyboardSample,"FEC_LEF","foot")
  let sample=showKeyboardCapture(foot,standard,"unbound")
  assert.deepEqual(keyboardMissingBinding(sample,standard),{row:"FEC_LEF",column:"foot"})
  for(const [id,column] of [["key-q","vehicle"],["key-space","foot"],["mouse-left","vehicle"]])sample=bind(sample,"FEC_LEF",column,classic,id)
  sample=bind({...sample,joystick:true},"FEC_LEF","vehicle",classic,"joy-1")
  assert.deepEqual(keyboardDeviceValues("GO_LEFT",sample).map(value=>value.slot),["KEYBOARD","OPTIONAL_EXTRA","MOUSE","JOYSTICK"])
  assert.ok(!keyboardDeviceValues("VEHICLE_LOOKLEFT",sample).some(value=>value.literal==="Q"))
  assert.deepEqual(keyboardDeviceValues("GO_LEFT",{...sample,joystick:false}).map(value=>value.slot),["KEYBOARD","OPTIONAL_EXTRA","MOUSE"])
  const conflict=bind(sample,"FEC_NTR","foot",classic,"joy-1")
  assert.equal(conflict.capture,"conflict")
  assert.equal(conflict.bindings,sample.bindings)
  const forbidden=bind(sample,"FEC_LEF","foot",standard,"key-reserved")
  assert.equal(forbidden.capture,"conflict")
  assert.equal(showKeyboardCapture(forbidden,standard,"cancelled").bindings,sample.bindings)
})
test("Navigation clamps at both ends and preserves the cell on Tab and Back",()=>{
  const last=keyboardFocus(defaultKeyboardSample,"FEC_CEN","vehicle")
  assert.equal(stepKeyboardFocus(last,classic,"ArrowDown"),last)
  const clamped=keyboardFitSample(last,standard)
  assert.equal(clamped.row,"FEC_LOR")
  const back=stepKeyboardFocus(clamped,standard,"Tab")
  assert.equal(back.back,true)
  assert.deepEqual(stepKeyboardFocus(back,standard,"Tab"),clamped)
  assert.equal(stepKeyboardFocus(defaultKeyboardSample,standard,"ArrowUp"),defaultKeyboardSample)
})
