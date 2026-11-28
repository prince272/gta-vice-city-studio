import assert from "node:assert/strict"
import {until} from "./stopped-editor.mjs"

const canvas = page => page.locator("canvas.design-surface:visible")
const viewport = page => page.locator(".viewport").filter({has:canvas(page)})

export async function rotationGeometry(page, distance=12){
  const outline=page.locator(".design-selection:visible")
  await outline.waitFor()
  return outline.evaluate((node,distance)=>{
    const view=node.closest(".viewport"),polygon=node.querySelector("svg.design-oriented-selection polygon")
    const toScreen=polygon?.getScreenCTM()
    function rectangleCorners(){
      const style=getComputedStyle(node)
      const width=parseFloat(style.width),height=parseFloat(style.height)
      const matrix=new DOMMatrixReadOnly(style.transform==="none"?undefined:style.transform)
      const bounds=node.getBoundingClientRect()
      const projected=[[0,0],[width,0],[width,height],[0,height]].map(([x,y])=>matrix.transformPoint({x,y}))
      const left=bounds.left-Math.min(...projected.map(point=>point.x))
      const top=bounds.top-Math.min(...projected.map(point=>point.y))
      return projected.map(point=>({x:point.x+left,y:point.y+top}))
    }
    const corners=toScreen && polygon.points.numberOfItems===4?Array.from({length:4},(_,index)=>{
      const point=polygon.points.getItem(index).matrixTransform(toScreen)
      return {x:point.x,y:point.y}
    }):rectangleCorners()
    const pivot={x:corners.reduce((sum,corner)=>sum+corner.x,0)/4,y:corners.reduce((sum,corner)=>sum+corner.y,0)/4}
    return {pivot,points:corners.map(corner=>{
      const dx=corner.x-pivot.x,dy=corner.y-pivot.y,length=Math.hypot(dx,dy)
      const x=corner.x+dx/length*distance,y=corner.y+dy/length*distance
      const target=document.elementFromPoint(x,y)
      return {x,y,corner,available:!!target && !!view?.contains(target)}
    })}
  },distance)
}

export const canvasInteraction = page => viewport(page).getAttribute("data-canvas-interaction")

export async function expectRotationHover(page,point,expected=true){
  await page.mouse.move(point.x,point.y)
  return until(async()=>((await canvasInteraction(page))==="rotate")===expected,
    `${expected?"Show":"Clear"} rotation cursor at ${point.x}, ${point.y}`)
}

export async function rotationCorner(page,index){
  const {points}=await rotationGeometry(page)
  const selected=index===undefined?points.find(point=>point.available):points[index]
  assert.ok(selected?.available,"Rotation corner is on the visible Design surface: "+JSON.stringify(points))
  await expectRotationHover(page,selected)
  return selected
}

export async function dragRotation(page,dx,dy,index){
  const {x,y}=await rotationCorner(page,index)
  const endX=x+dx,endY=y+dy
  await page.mouse.down()
  await page.mouse.move(endX,endY,{steps:5})
  return {x,y,endX,endY}
}

export function rotationEndpoint(pivot,start,degrees,scale={x:1,y:1}){
  const radians=degrees*Math.PI/180
  const x=(start.x-pivot.x)/scale.x,y=(start.y-pivot.y)/scale.y
  return {x:pivot.x+(x*Math.cos(radians)-y*Math.sin(radians))*scale.x,
    y:pivot.y+(x*Math.sin(radians)+y*Math.cos(radians))*scale.y}
}

export async function rotationSample(page){
  return canvas(page).evaluate(node=>{
    const {rotationMode,rotationRaw,rotationDisplayed}=node.dataset
    return rotationRaw===undefined?null:{mode:rotationMode,raw:Number(rotationRaw),displayed:Number(rotationDisplayed)}
  })
}
