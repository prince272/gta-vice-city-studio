import test from "node:test"
import assert from "node:assert/strict"
import profile from "../../resources/catalogue/graphics-settings.json" with {type:"json"}
import {browserResolutionIndex,defaultGraphicsSample,focusGraphicsSample,graphicsHelperKey,graphicsOptions,graphicsSetting,
  graphicsValue,isGraphicsMenu,resetGraphicsSample,setGraphicsCapabilities,stepGraphicsSample} from "../../src/core/graphics-settings.ts"
import catalogue from "../../resources/catalogue/wasm-menus.json" with {type:"json"}

const page=catalogue.screens.find(screen=>screen.id===profile.screen)
const entry=slot=>page.entries[slot]
const step=(sample,slot,input)=>stepGraphicsSample(entry(slot),sample,input)

test("Connected Graphics rows match the compiled table and browser resolution provider",()=>{
  assert.equal(isGraphicsMenu(page),true)
  assert.equal(graphicsSetting({...entry(2),captionKey:"FED_WIS"}),undefined)
  assert.deepEqual(graphicsOptions(entry(0),defaultGraphicsSample),["640 X 480","800 X 600","1024 X 768","1152 X 864",
    "1280 X 960","1600 X 1200","1280 X 720","1366 X 768","1600 X 900","1920 X 1080","2560 X 1440","1280 X 800","1440 X 900","1680 X 1050"])
  for(const [mode,aspect,index] of [[null,null,6],["14","4:3",2],["-1","16:9",6],["0","4:3",0],["13px",null,13],["bad","4:3",2]])
    assert.equal(browserResolutionIndex(mode,aspect),index)
})

test("Only committed changes survive focus loss and loaded-game availability follows the provider",()=>{
  const initial=defaultGraphicsSample
  let sample=step(initial,0,1)
  assert.equal(graphicsValue(entry(0),sample).text,"1366 X 768")
  assert.equal(sample.applied["setting.resolution"],6)
  assert.equal(graphicsHelperKey(sample,30),"FET_APP")
  assert.equal(focusGraphicsSample(sample,"setting.resolution",30),sample)
  sample=focusGraphicsSample(sample,"setting.aspectRatio",30)
  assert.equal(graphicsValue(entry(0),sample).text,"1280 X 720")
  assert.equal(graphicsHelperKey(sample,31),"FET_RSO")
  assert.equal(graphicsHelperKey(sample,2030),"FET_MIG")
  sample=step(step(sample,0,-1),0,"select")
  assert.equal(sample.applied["setting.resolution"],5)
  sample=setGraphicsCapabilities(sample,true,8)
  for(const slot of [2,5]){
    assert.equal(graphicsValue(entry(slot),sample).disabled,true)
    assert.equal(step(sample,slot,1),sample)
  }
  assert.equal(graphicsValue(entry(0),step(sample,0,1)).current,6)
  assert.equal(step(step(sample,6,-1),6,"select").applied["setting.islandMemory"],2)
})

test("Device exponents, select-only application and Graphics Defaults follow the original fields",()=>{
  let sample=defaultGraphicsSample
  assert.deepEqual(graphicsOptions(entry(5),sample),["FEM_OFF"])
  assert.equal(step(sample,5,1).pending,undefined)
  sample=setGraphicsCapabilities(sample,false,7)
  assert.deepEqual(graphicsOptions(entry(5),sample),["FEM_OFF","2X","4X"])
  sample=step(step(sample,5,-1),5,"select")
  sample=step(step(sample,2,1),2,"select")
  sample=step(sample,3,1)
  sample=step(sample,8,1)
  sample=step(sample,9,"select")
  sample=step(sample,0,1)
  assert.equal(graphicsValue(entry(3),sample).active,0)
  assert.equal(step(sample,10,-1),sample)
  sample=resetGraphicsSample(sample)
  assert.equal(sample.pending,undefined)
  assert.equal(sample.activeVsync,1)
  assert.deepEqual(sample.applied,{...defaultGraphicsSample.applied,"setting.screenFormat":0,"setting.colourFilter":3,
    "setting.motionBlur":1,"setting.ps2Alpha":0})
  assert.equal(step(sample,1,"select"),sample)
  assert.equal(step(sample,1,-1).applied["setting.aspectRatio"],5)
})
