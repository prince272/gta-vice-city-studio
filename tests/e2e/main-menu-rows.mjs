import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {PNG} from "playwright-core/lib/utilsBundle"

// The caller provides the real QA journal, attached Electron guest and its
// source-level diagnostics. All editing and game input go through the window.
export async function exerciseMainRows({page,store,until,state,play,point,send,ready,frame,run}) {
  const button=name=>page.getByRole("button",{name,exact:true})
  const target=slot=>page.locator('[data-instance-id="MENUPAGE_START_MENU/entry/'+slot+'"]')
  const before=await store(),checks=[]
  const waitRevision=rev=>until(async()=>{
    const actual=await store()
    assert.ok(actual.revision<=rev)
    return actual.revision===rev && actual
  },6000,"Main Menu row revision "+rev)
  for(const [slot,destination,y] of [[0,1,295],[2,28,350]]){
    const id="MENUPAGE_START_MENU/entry/"+slot,oldY=slot===0?170:228
    assert.equal(before.overrides[id],undefined)
    await target(slot).click()
    const initial=await store()
    let revision=initial.revision
    for(const [label,value] of [["X",367],["Y",y],["Horizontal Font Scale",0.82]]){
      const field=page.getByLabel(label,{exact:true})
      await field.fill(String(value))
      await field.press("Tab")
      await waitRevision(++revision)
    }
    const saved=await store()
    assert.deepEqual(saved.overrides,{...before.overrides,[id]:{"layout.x":367,"layout.y":y,"text.scaleX":0.82}})
    const canvas=page.locator("canvas.design-surface")
    const box=await canvas.boundingBox()
    await page.mouse.click(box.x+box.width*.6,box.y+box.height*(y+10)/448)
    assert.equal(await target(slot).getAttribute("aria-selected"),"true")
    const designInk=await canvas.evaluate((c,y)=>{
      const top=Math.floor(c.height*y/448), height=Math.ceil(c.height*28/448)
      const pixels=c.getContext("2d").getImageData(0,top,c.width,height).data
      let left=c.width,right=-1,count=0
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i]>195 && pixels[i+2]>155 && pixels[i]-pixels[i+1]>45 && pixels[i+2]-pixels[i+1]>28){
          const x=(i/4)%c.width;left=Math.min(left,x);right=Math.max(right,x);count++
        }
      }
      return {left,right,count,width:c.width,height:c.height}
    },y)
    assert.ok(designInk.count>10 && designInk.right>designInk.left)
    await play()
    const displayed=await until(async()=>{const s=await ready(29)();return s?.revision===revision && s},180000,"Main Menu with saved row metrics")
    assert.equal(displayed.firstMainRevision,revision)
    await point(210,displayed.height)
    await until(async()=>(await state()).focused===1,6000,"unmodified Options focus")
    const capture=await frame("play-main-row-"+slot)
    const bitmap=PNG.sync.read(await fs.readFile(path.join(run,"play-main-row-"+slot+".png")))
    const ratio=Math.min(bitmap.width/displayed.width,bitmap.height/displayed.height)
    const x0=(bitmap.width-ratio*displayed.width)/2,y0=(bitmap.height-ratio*displayed.height)/2
    let left=bitmap.width,right=-1
    for(let py=Math.ceil(y0+(y-1)*ratio*displayed.height/448);py<y0+(y+28)*ratio*displayed.height/448;py++){
      for(let px=Math.ceil(x0);px<x0+displayed.width*ratio;px++){
        const i=4*(py*bitmap.width+px),[r,g,b]=bitmap.data.subarray(i,i+3)
        if(r>195 && b>155 && r-g>45 && b-g>28){left=Math.min(left,px);right=Math.max(right,px)}
      }
    }
    const playInk={left:(left-x0)/ratio,right:(right-x0)/ratio}
    assert.ok(right>left && Math.abs(playInk.left-designInk.left)<5 && Math.abs(playInk.right-designInk.right)<5,
      JSON.stringify({id,playInk,designInk}))
    const press=async pos=>{
      await send("mouseDown",pos,"left")
      await new Promise(resolve=>setTimeout(resolve,85))
      await send("mouseUp",pos,"left")
    }
    await press(await point(oldY+12,displayed.height))
    const clicked=await state()
    await until(async()=>(await state()).render>clicked.render+3,5000,"former row click processed")
    assert.equal((await state()).screen,29)
    const position=await point(y+12,displayed.height)
    await until(async()=>(await state()).focused===slot,6000,"moved source row focus")
    await press(position)
    const arrived=await until(ready(destination),20000,"source row destination "+destination)
    assert.deepEqual(await store(),saved)
    await button("Stop").click()
    await target(slot).click()
    await button("Reset to Original").click()
    const reset=await waitRevision(++revision)
    assert.deepEqual(reset.overrides,before.overrides)
    await button("Undo").click()
    assert.deepEqual((await waitRevision(++revision)).overrides,saved.overrides)
    await button("Redo").click()
    assert.deepEqual((await waitRevision(++revision)).overrides,before.overrides)
    checks.push({id,revision:saved.revision,designInk,playInk,capture,first:displayed.firstMainRevision,destination:arrived.screen,restored:revision})
  }
  return checks
}
