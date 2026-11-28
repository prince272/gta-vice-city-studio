import assert from "node:assert/strict"
import test from "node:test"
import {fileURLToPath} from "node:url"
import {runnerImport} from "vite"

const {module:rotation}=await runnerImport(fileURLToPath(new URL("../../src/designer/canvas-rotation.ts",import.meta.url)),{configFile:false})
const {angularDelta,beginRotation,magneticRotation,moveRotation,rotationAngleForStorage,rotationConfig,
  rotationCornerAt,setRotationModifiers}=rotation
const automatic={shiftKey:false,altKey:false}
const precision={shiftKey:false,altKey:true}
const shift={shiftKey:true,altKey:false}
const both={shiftKey:true,altKey:true}
const pivot={x:0,y:0}
const polar=(degrees,radius)=>({x:radius*Math.cos(degrees*Math.PI/180),y:radius*Math.sin(degrees*Math.PI/180)})
const sample=(degrees,radius=40,localRadius=radius)=>({screen:polar(degrees,radius),local:polar(degrees,localRadius)})
const begin=(initialRotation,angle=0,directionSign=1)=>beginRotation({pivotScreen:pivot,pivotLocal:pivot,initialRotation,directionSign},sample(angle))
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8, `${actual} should be near ${expected}`)
const readMagnet=(value,target=null)=>{
  const reading=magneticRotation(value,target)
  return [reading.displayedRotation,reading.mode,reading.snapCategory]
}

test("magnetic angles repeat in unwrapped space and leave ordinary angles free",()=>{
  assert.deepEqual(readMagnet(358),[360,"magnetic","primary"])
  assert.deepEqual(readMagnet(-44),[-45,"magnetic","secondary"])
  assert.deepEqual(readMagnet(449),[450,"magnetic","primary"])
  assert.deepEqual(readMagnet(-404),[-405,"magnetic","secondary"])
  for(const angle of [22.5,-22.5,37,83,103,517])assert.deepEqual(readMagnet(angle),[angle,"free",null])
  for(const delta of Array.from({length:17},(_,index)=>(index-8)*45)){
    const result=magneticRotation(delta,null)
    assert.equal(result.snapTarget,delta)
    assert.equal(result.snapCategory,delta%90===0?"primary":"secondary")
  }
})

test("primary and secondary detents have independent entry and inclusive release bands",()=>{
  for(const category of ["primary","secondary"])
    assert.ok(rotationConfig[category].release>rotationConfig[category].entry)
  assert.deepEqual(readMagnet(87),[90,"magnetic","primary"])
  assert.deepEqual(readMagnet(86.999),[86.999,"free",null])
  assert.deepEqual(readMagnet(96,90),[90,"magnetic","primary"])
  assert.deepEqual(readMagnet(96.001,90),[96.001,"free",null])
  assert.deepEqual(readMagnet(94,90),[90,"magnetic","primary"])
  assert.deepEqual(readMagnet(94),[94,"free",null])
  assert.deepEqual(readMagnet(-47),[-45,"magnetic","secondary"])
  assert.deepEqual(readMagnet(-47.001),[-47.001,"free",null])
  assert.deepEqual(readMagnet(-49,-45),[-45,"magnetic","secondary"])
  assert.deepEqual(readMagnet(-49.001,-45),[-49.001,"free",null])
  assert.deepEqual(readMagnet(135,90),[135,"magnetic","secondary"])
})

test("pending gestures keep the starting angle until three screen pixels of movement",()=>{
  const start=begin(20,120)
  const pending=moveRotation(start,[sample(123)],automatic)
  assert.equal(pending,start)
  const rotated=moveRotation(pending,[sample(130)],automatic)
  assert.equal(rotated.phase,"rotating")
  near(rotated.rawRotation,30)
  near(rotated.displayedRotation,30)
  const scaledGeometry={pivotScreen:pivot,pivotLocal:pivot,initialRotation:10}
  const scaled=beginRotation(scaledGeometry,{screen:{x:40,y:0},local:{x:400,y:0}})
  assert.equal(moveRotation(scaled,[{screen:{x:42,y:0},local:{x:0,y:500}}],automatic),scaled)
  near(moveRotation(scaled,[{screen:{x:43,y:0},local:{x:0,y:500}}],precision).rawRotation,100)
})

test("coalesced turns unwrap across both seams and immediately reverse direction",()=>{
  const clockwise=Array.from({length:20},(_,index)=>sample(170+(index+1)*36))
  for(const sign of [1,-1]){
    const seeded=begin(-20,170,sign)
    const turned=moveRotation(seeded,clockwise,precision)
    near(turned.rawRotation,-20+sign*720)
    near(turned.displayedRotation,turned.rawRotation)
    const reversed=moveRotation(turned,[sample(170+695),sample(170+650)],precision)
    near(reversed.rawRotation,-20+sign*650)
  }
  assert.equal(angularDelta(-175,170),15)
  assert.equal(angularDelta(170,-175),-15)
  assert.equal(angularDelta(180,0),-180)
  near(moveRotation(begin(13),[sample(210)],precision).rawRotation,-137)
})

test("a nonuniform reflected parent needs the local pivot and local pointer for the angular difference",()=>{
  const pivotLocal={x:30,y:60}
  const project=({x,y})=>({x:120-3*x+2*y,y:40+x+5*y})
  const pivotScreen=project(pivotLocal)
  const parentSample=(angle)=>{
    const offset=polar(angle,20)
    const local={x:pivotLocal.x+offset.x,y:pivotLocal.y+offset.y}
    return {local,screen:project(local)}
  }
  const initial=beginRotation({pivotScreen,pivotLocal,initialRotation:22},parentSample(25))
  const next=moveRotation(initial,[parentSample(50),parentSample(70)],automatic)
  near(next.rawRotation,67)
  near(next.displayedRotation,67)
})

test("a screen-space pivot dead zone preserves the pose and rebases the first valid sample",()=>{
  const turned=moveRotation(begin(10),[sample(80)],automatic)
  assert.equal(turned.displayedRotation,90)
  const nearPivot=moveRotation(turned,[sample(20,5,100)],precision)
  assert.equal(nearPivot.rawRotation,turned.rawRotation)
  assert.equal(nearPivot.displayedRotation,90)
  assert.equal(nearPivot.previousAngle,null)
  assert.equal(setRotationModifiers(nearPivot,precision),nearPivot)
  const rebased=moveRotation(nearPivot,[sample(-145,6,0.1)],automatic)
  assert.equal(rebased.rawRotation,turned.rawRotation)
  assert.equal(rebased.displayedRotation,90)
  const resumed=moveRotation(rebased,[sample(-130)],automatic)
  near(resumed.rawRotation,105)
  near(resumed.displayedRotation,105)
})

test("target locking never overwrites the raw pose and key precedence is immediate",()=>{
  const captured=moveRotation(begin(0),[sample(88)],automatic)
  assert.equal(captured.displayedRotation,90)
  near(captured.rawRotation,88)
  const held=moveRotation(captured,[sample(95)],automatic)
  assert.equal(held.displayedRotation,90)
  near(held.rawRotation,95)
  const released=moveRotation(held,[sample(98)],automatic)
  near(released.displayedRotation,98)
  const constrained=setRotationModifiers(released,shift)
  assert.equal(constrained.mode,"shift")
  assert.equal(constrained.displayedRotation,105)
  const bypassed=setRotationModifiers(constrained,both)
  assert.equal(bypassed.mode,"precision")
  near(bypassed.displayedRotation,98)
  const unsnapped=setRotationModifiers(moveRotation(bypassed,[sample(91)],precision),automatic)
  assert.equal(unsnapped.displayedRotation,90)
  near(unsnapped.rawRotation,91)
  assert.equal(unsnapped.mode,"magnetic")
})

test("canonical storage preserves an equivalent authored pose and folds extra turns only on commit",()=>{
  assert.equal(rotationAngleForStorage(340,-20),-20)
  assert.equal(rotationAngleForStorage(-360,360),360)
  assert.equal(rotationAngleForStorage(809,0),89)
  assert.equal(rotationAngleForStorage(-809,0),-89)
  assert.equal(rotationAngleForStorage(360,45),360)
  assert.equal(rotationAngleForStorage(-36000,45),0)
})

const box=[{x:0,y:0},{x:100,y:0},{x:100,y:80},{x:0,y:80}]

test("rotation regions have an outer radius, an inner gap, and deterministic resize priority",()=>{
  assert.equal(rotationCornerAt({x:0,y:-24},box),0)
  assert.equal(rotationCornerAt({x:0,y:-24.01},box),null)
  assert.equal(rotationCornerAt({x:6,y:-2},box),0)
  assert.equal(rotationCornerAt({x:6,y:-1.99},box),null)
  assert.equal(rotationCornerAt({x:4,y:4},box),null)
  assert.equal(rotationCornerAt({x:50,y:-8},box),null)
  assert.equal(rotationCornerAt({x:108,y:8},box),1)
  assert.equal(rotationCornerAt({x:109,y:89},box),2)
  assert.equal(rotationCornerAt({x:-6,y:88},box),3)
  assert.equal(rotationCornerAt({x:-6,y:88},box,true),null)
  const narrow=box.map(point=>({x:point.x/5,y:point.y}))
  assert.equal(rotationCornerAt({x:10,y:-12},narrow),0)
  assert.equal(rotationCornerAt({x:10,y:-12},narrow,true),null)
  assert.equal(rotationCornerAt({x:0,y:12},box.map(point=>({x:point.x+point.y,y:0}))),null)
})

test("rotation regions follow rotated and reflected screen corners at different zooms",()=>{
  for(const zoom of [0.25,1,6])for(const direction of [-1,1]){
    const angle=Math.PI/3
    const project=({x,y})=>({x:400+direction*zoom*(x*Math.cos(angle)-y*Math.sin(angle)),
      y:300+zoom*(x*Math.sin(angle)+y*Math.cos(angle))})
    const corners=box.map(project)
    const center=project({x:50,y:40})
    for(const [index,corner] of corners.entries()){
      const dx=corner.x-center.x,dy=corner.y-center.y,length=Math.hypot(dx,dy)
      const pointer={x:corner.x+12*dx/length,y:corner.y+12*dy/length}
      assert.equal(rotationCornerAt(pointer,corners),index)
    }
    assert.equal(rotationCornerAt(center,corners),null)
  }
})
