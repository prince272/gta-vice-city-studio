import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import {button,chooseZoom,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
const horizontal="layout.anchorX",vertical="layout.anchorY"
const choices={ [horizontal]:["Left","Center","Right"], [vertical]:["Top","Middle","Bottom"] }
const labels={ [horizontal]:"Horizontal Anchor",[vertical]:"Vertical Anchor" }
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"backdrop-anchors-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  for(const owner of [main,backdrop]){
    if(await tree(owner).getAttribute("aria-expanded")==="false")await tree(owner).locator(".disclosure").click()
  }
}
async function select(id){await tree(id).click();await search("Anchor")}
async function commit(action,command,perform,delta=1){
  evidence.step=action
  const before=await lease.store()
  await perform()
  const after=await until(async()=>{
    const received=await lease.store()
    assert.ok(received.revision<=before.revision+1,action)
    return received.revision===before.revision+1 && received
  },action)
  assert.equal(after.cursor,before.cursor+delta)
  assert.equal(after.history[Math.min(before.cursor,after.cursor)].command,command)
  assert.deepEqual(after.originals,before.originals)
  await until(async()=>await canvas().getAttribute("data-design-revision")===String(after.revision),"Publish "+action)
  evidence.checks.push({action,revision:after.revision,command})
  return after
}
async function size(w,h){
  await button(page,"Preview Size").click()
  await page.getByRole("menuitemradio",{name:w+" × "+h,exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-raster")===w+"x"+h,"Preview "+w+" × "+h)
}
async function selectionBounds(owner){
  return page.locator('.design-selection[data-owner="'+owner+'"]').evaluate(node=>{
    const surface=document.querySelector("canvas.design-surface"),view=surface.getBoundingClientRect(),box=node.getBoundingClientRect()
    return {x:(box.left-view.left)*surface.width/view.width,y:(box.top-view.top)*surface.height/view.height,
      width:box.width*surface.width/view.width,height:box.height*surface.height/view.height}
  })
}
async function setChoice(id,value,command="set"){
  const name=choices[id][value],control=button(field(id),name)
  evidence.step="Find "+labels[id]+" / "+name
  await until(async()=>await control.count()===1,evidence.step)
  await control.focus()
  const state=await commit(labels[id]+" "+name,command,()=>control.press("Space"))
  assert.equal(await control.getAttribute("aria-pressed"),"true")
  return state
}
async function reset(id,scope="Original",command="reset"){
  return commit("Reset "+labels[id]+" to "+scope,command,()=>button(field(id),"Reset "+labels[id]+" to "+scope).click())
}
const axes=[horizontal,vertical]
const watched=[image,...["left","right","top","bottom"].map(side=>backdrop+"/frame/"+side),logo,main+"/heading"]
function near(actual,expected,what){
  assert.ok(Math.abs(actual-expected)<0.15,what+" expected "+expected+" saw "+actual)
}
async function rectangles(owners){
  const measured={}
  for(const owner of owners){
    await select(owner)
    measured[owner]=await selectionBounds(owner)
  }
  return measured
}
function checkBox(actual,expected,name){
  for(const key of ["x","y","width","height"])near(actual[key],expected[key],name+" "+key)
}
// An explicit source-grid rectangle uses the available uniform design scale;
// the chosen edge or midpoint absorbs space left over on just this axis.
function expectedBox(w,h,axis,index){
  const scale=Math.min(w/640,h/448)
  const width=axis===horizontal?640*scale:w,height=axis===vertical?448*scale:h
  return {x:(w-width)*index/2,y:(h-height)*index/2,width,height}
}
async function checkExtent(owner,id){
  const [w,h]=id===horizontal?[1280,720]:[800,600]
  await size(w,h);await chooseZoom(page,50)
  const references=await rectangles(watched)
  await select(owner)
  const before=await designRaster(page),snapshot=await lease.store()
  let painted=before
  for(const [index,name] of choices[id].entries()){
    const state=await setChoice(id,index)
    const expected=expectedBox(w,h,id,index)
    assert.equal(state.overrides[owner][id],index)
    assert.deepEqual(Object.fromEntries(Object.entries(state.overrides).filter(([key])=>key!==owner)),
      Object.fromEntries(Object.entries(snapshot.overrides).filter(([key])=>key!==owner)))
    const next=await until(async()=>{const next=await designRaster(page);return next!==painted && next},"Paint "+owner+" "+name)
    painted=next
    await until(async()=>{const box=await selectionBounds(owner);return Math.abs(box.x-expected.x)<0.15 && Math.abs(box.y-expected.y)<0.15 &&
      Math.abs(box.width-expected.width)<0.15 && Math.abs(box.height-expected.height)<0.15},"Project "+owner+" "+name)
    const parts=await rectangles(watched)
    for(const part of watched){
      const stock=references[part]
      const placed=part===image?expected:owner===backdrop && part.startsWith(backdrop+"/")?
        {x:expected.x+stock.x*expected.width/w,y:expected.y+stock.y*expected.height/h,width:stock.width*expected.width/w,height:stock.height*expected.height/h}:stock
      checkBox(parts[part],placed,part+" "+name)
    }
    await select(owner)
  }
  const journal=await lease.journal()
  await editor.close();await open();await select(owner)
  assert.deepEqual(await lease.journal(),journal)
  assert.equal(await designRaster(page),painted)
  await reset(id);assert.equal(await designRaster(page),before)
  await commit("Undo "+labels[id],"reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),painted)
  await commit("Redo "+labels[id],"reset",()=>button(page,"Redo").click())
  assert.equal(await designRaster(page),before)
  evidence.checks.push({id:"property-observations",owner,field:id,scope:"instance",state:"normal",options:choices[id],listedOptions:choices[id],
    verified:["control","effective-value","setter","design","single-commit","sibling-preserved","scoped-reset","undo-redo","reopen"]})
}
async function checkShared(id){
  const [w,h]=id===horizontal?[1280,720]:[800,600]
  await size(w,h)
  const peerIds=watched.filter(owner=>owner!==image),peers=await rectangles(peerIds)
  await select(image)
  const name="Background "+labels[id]
  await search("");await tree(image).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Create "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  const design=created.history.at(-1).element
  assert.equal(created.sharedDesigns[design].baseline[id],undefined)
  await button(page,"Return to Properties").click();await select(image);await search("")
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link background","shared-apply",()=>button(page,"Apply Shared Design").click())
  await button(page,"Edit Shared").click();await search("Anchor")
  const original=await designRaster(page),linked=await lease.store()
  let painted=original
  for(const [index,name] of choices[id].entries()){
    const updated=await setChoice(id,index,"shared-set")
    assert.equal(updated.sharedDesigns[design].fields[id],index)
    assert.deepEqual(updated.overrides,linked.overrides)
    assert.equal(updated.overrides[image][id],undefined)
    const expected=expectedBox(w,h,id,index)
    checkBox(await selectionBounds(image),expected,"Shared "+name)
    const next=await designRaster(page);assert.notEqual(next,painted);painted=next
  }
  await reset(id,"Creation Defaults","shared-reset");assert.equal(await designRaster(page),original)
  await commit("Undo Shared anchor Reset","shared-reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),painted)
  const journal=await lease.journal()
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
  assert.deepEqual(await lease.journal(),journal)
  evidence.step="Reconnect the linked Background Image with the same pointer sample"
  await editor.close();await open();await fixedPointer();await select(image)
  assert.deepEqual(await lease.journal(),journal);assert.equal(await designRaster(page),painted)
  const projected=await rectangles(peerIds)
  for(const owner of peerIds)checkBox(projected[owner],peers[owner],"Shared image preserves "+owner)
  await select(image);await setChoice(id,0)
  await button(field(id),"Reset "+labels[id]).click()
  await commit("Resume shared anchor","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(await designRaster(page),painted)
  await button(field(id),"Reset "+labels[id]).click()
  await commit("Pin original anchor","reset",()=>page.getByRole("menuitem",{name:"Reset to Original",exact:true}).click())
  assert.equal(await designRaster(page),original)
  evidence.checks.push({id:"property-observations",owner:image,field:id,scope:"shared-definition",state:"normal",options:choices[id],
    listedOptions:choices[id],verified:["control","effective-value","setter","design","single-commit","scoped-reset","undo-redo","reopen","sibling-preserved"]})
}
async function sourceAnchor(id){
  const row=field(id),group=row.getByRole("group",{name:labels[id],exact:true})
  await until(async()=>await group.count()===1 && (await group.getAttribute("aria-description"))?.split(" · ").includes("Source"),labels[id]+" exposes the source anchor")
  assert.equal(await row.getByText("Source",{exact:true}).count(),0)
  assert.equal(await group.getByRole("button",{pressed:true}).count(),0)
}
async function stackedControl(id){
  return field(id).evaluate(row=>{
    const label=row.querySelector('[data-slot="field-label"]').getBoundingClientRect()
    const value=row.querySelector('.property-value-action').getBoundingClientRect()
    return {gap:value.top-label.bottom,start:Math.abs(value.left-label.left),width:value.width,rowWidth:row.getBoundingClientRect().width}
  })
}
async function inspectAnchorStrips(){
  const panel=page.getByRole("region",{name:"Selected properties"})
  const origin=(await panel.boundingBox()).width
  const original=await lease.store()
  for(const owner of [backdrop,image]){
    await select(owner)
    for(const id of axes)await sourceAnchor(id)
    await setChoice(horizontal,0)
  }
  const bytes=await lease.journal()
  await button(page,"Theme").click()
  const originalTheme=await page.getByRole("menuitemradio",{checked:true}).innerText()
  await page.keyboard.press("Escape")
  async function widthTo(width){
    const current=(await panel.boundingBox()).width
    if(Math.abs(current-width)<=1)return
    const bar=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=bar.x+bar.width/2,y=bar.y+bar.height/2
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+current-width,y,{steps:6});await page.mouse.up()
    await until(async()=>Math.abs((await panel.boundingBox()).width-width)<=1,"Resize Properties to "+width)
  }
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click();await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    for(const width of [520,320]){
      await widthTo(width)
      for(const [i,owner] of [backdrop,image].entries()){
        await select(owner)
        const h=await field(horizontal).boundingBox(),v=await field(vertical).boundingBox(),pane=await panel.boundingBox()
        assert.ok(h && v && h.x>=pane.x-1 && Math.abs(h.y-v.y)<1 && h.x+h.width<=v.x+1 && v.x+v.width<=pane.x+pane.width+1)
        const active=field(horizontal).getByRole("button",{pressed:true})
        assert.equal(await active.count(),1)
        const colours=await active.evaluate(el=>{
          const style=getComputedStyle(el)
          const context=document.createElement("canvas").getContext("2d")
          const normalized=value=>{context.fillStyle=value;return context.fillStyle}
          return {surface:normalized(style.backgroundColor),ink:normalized(style.color),
            primary:normalized(style.getPropertyValue("--primary")),onPrimary:normalized(style.getPropertyValue("--primary-foreground"))}
        })
        assert.equal(colours.surface,colours.primary)
        assert.equal(colours.ink,colours.onPrimary)
        assert.notEqual(colours.surface,colours.ink)
        for(const axis of [horizontal,vertical]){
          const targets=await field(axis).getByRole("group").getByRole("button").evaluateAll(buttons=>buttons.map(button=>{
            const {left,right,width,height}=button.getBoundingClientRect()
            return {left,right,width,height}
          }))
          assert.equal(targets.length,3)
          for(const [index,target] of targets.entries()){
            assert.ok(target.width>=27 && target.height>=27)
            assert.ok(Math.abs(target.width-targets[0].width)<=0.5)
            if(index)assert.ok(target.left-targets[index-1].right>=5)
          }
        }
        await button(field(horizontal),"Left").press("ArrowRight")
        assert.ok(await button(field(horizontal),"Center").evaluate(el=>el===document.activeElement && el.matches(":focus-visible")))
        const file="backdrop-"+(i?"image":"root")+"-anchors-"+theme.toLowerCase()+"-"+width+".png"
        await panel.screenshot({path:path.join(directory,file)})
        const identity=await panel.locator(".property-owner").evaluate(node=>{
          const title=node.querySelector("h2"),badge=node.querySelector('[data-slot="badge"]')
          const a=title.getBoundingClientRect(),b=badge.getBoundingClientRect(),row=node.getBoundingClientRect()
          return {name:title.textContent,kind:badge.textContent,leftInset:a.left-row.left,gap:b.top-a.bottom,
            alignment:Math.abs(a.left-b.left),rightInset:row.right-b.right}
        })
        assert.deepEqual([identity.name,identity.kind],i?["Background Image","Image"]:["Menu Backdrop","Backdrop"])
        assert.ok(identity.leftInset>=6 && identity.rightInset>=6 && identity.gap>=4 && identity.gap<=12 && identity.alignment<=1,JSON.stringify(identity))
        evidence.checks.push({id:"backdrop-anchor-strips",owner,width,theme,file,colours,identity})
        if(owner===image){
          await search("Texture")
          const filter=await field("image.filter").boundingBox(),address=await field("image.address").boundingBox()
          const gap=address.y-(filter.y+filter.height)
          assert.ok(gap>=11 && gap<=13,"Spacing between Texture Filter and Texture Addressing: "+gap)
          const filterRow=field("image.filter")
          const labelSize=await filterRow.locator('[data-slot="field-label"]').evaluate(node=>getComputedStyle(node).fontSize)
          const picker=filterRow.getByRole("combobox")
          const valueSize=await picker.locator('[data-slot="select-value"]').evaluate(node=>getComputedStyle(node).fontSize)
          await picker.click()
          const options=page.getByRole("option")
          await options.first().waitFor()
          const optionSizes=await options.evaluateAll(items=>items.map(node=>getComputedStyle(node).fontSize))
          assert.equal(labelSize,valueSize)
          assert.ok(optionSizes.every(size=>size===valueSize),"Every open option matches its property value")
          await page.keyboard.press("Escape")
          evidence.checks.push({id:"property-text-size",theme,width,labelSize,valueSize,optionSizes})
          const textureFile=`backdrop-image-texture-${theme.toLowerCase()}-${width}.png`
          await panel.screenshot({path:path.join(directory,textureFile)})
          evidence.checks.push({id:"adjacent-property-spacing",owner,width,theme,gap,file:textureFile})
        }
      }
    }
  }
  await widthTo(origin)
  await button(page,"Theme").click();await page.getByRole("menuitemradio",{name:originalTheme.trim(),exact:true}).click()
  assert.deepEqual(await lease.journal(),bytes)
  for(const owner of [backdrop,image]){
    await select(owner)
    await reset(horizontal)
    await sourceAnchor(horizontal)
  }
  assert.deepEqual((await lease.store()).overrides,original.overrides)
  await select(logo);await search("Position")
  for(const id of ["layout.placement","transform.rotation"]){
    const geometry=await stackedControl(id)
    assert.ok(geometry.gap>=7 && geometry.gap<=9 && geometry.start<=1 && Math.abs(geometry.width-geometry.rowWidth)<=1,JSON.stringify({id,geometry}))
    evidence.checks.push({id:"above-control-label",owner:logo,field:id,...geometry})
  }
  await panel.screenshot({path:path.join(directory,"logo-position-stacked.png")})
}
async function fixedPointer(){
  await button(page,"View Options").click()
  await page.getByRole("menuitem",{name:"Game Cursor",exact:true}).press("ArrowRight")
  await page.getByRole("menuitemradio",{name:"Fixed Pointer",exact:true}).click()
  await until(async()=>await canvas().getAttribute("data-pointer-shown")==="true","Fixed pointer sample")
}
async function verticalPixels(){
  await size(800,600)
  await fixedPointer()
  await select(backdrop);await setChoice(vertical,0)
  const topHash=await designRaster(page)
  const read=()=>canvas().evaluateHandle(c=>c.getContext("2d").getImageData(0,0,c.width,c.height).data)
  const top=await read(),journal=await lease.journal()
  await search("Opacity")
  const input=field("surface.opacity").getByLabel("Opacity",{exact:true})
  await input.fill("0")
  await until(async()=>await designRaster(page)!==topHash,"Isolate foreground sample")
  const front=await read();await input.press("Escape")
  await until(async()=>await designRaster(page)===topHash,"Restore upper anchor before comparison")
  assert.deepEqual(await lease.journal(),journal)
  await search("Anchor");await setChoice(vertical,2)
  const samples=await canvas().evaluate((c,{top,front})=>{
    const next=c.getContext("2d").getImageData(0,0,c.width,c.height).data
    let shifted=0,stationary=0,maxError=0,foregroundError=0
    for(let y=40;y<600;y+=2)for(let x=0;x<800;x+=2){
      const at=4*(800*y+x),from=at-40*800*4
      if(front[at+3]===255){
        stationary++
        for(let k=0;k<4;k++)foregroundError=Math.max(foregroundError,Math.abs(next[at+k]-top[at+k]))
      }else if(!front[at+3] && !front[from+3] && top[from+3]===255){
        shifted++
        for(let k=0;k<4;k++)maxError=Math.max(maxError,Math.abs(next[at+k]-top[from+k]))
      }
    }
    return {shifted,stationary,maxError,foregroundError}
  },{top,front})
  await top.dispose();await front.dispose()
  assert.ok(samples.shifted>1000 && samples.stationary>100,JSON.stringify(samples))
  assert.ok(samples.maxError<=1,JSON.stringify(samples));assert.equal(samples.foregroundError,0)
  await reset(vertical)
  evidence.checks.push({id:"anchored-backdrop-pixels",dy:40,...samples})
}
async function parentSpace(){
  await size(1280,720);await chooseZoom(page,25);await select(backdrop);await setChoice(horizontal,2)
  const parent=await selectionBounds(backdrop),anchored=await designRaster(page)
  await select(image);await setChoice(horizontal,2)
  checkBox(await selectionBounds(image),parent,"Right anchor follows its anchored parent")
  assert.equal(await designRaster(page),anchored)
  await select(backdrop);await reset(horizontal)
  await search("Rotation")
  const angle=()=>field("transform.rotation").getByLabel("Rotation",{exact:true}).and(page.locator("input"))
  await angle().fill("23")
  await commit("Rotate the background parent","set",()=>angle().press("Enter"))
  await search("Flip Horizontally")
  await commit("Reflect the rotated parent","set",()=>field("transform.flipX").getByRole("switch").press("Space"))
  await select(image);await search("Rotation")
  const viewport=await canvas().boundingBox(),grip=await page.getByRole("button",{name:"Rotate selection"}).boundingBox()
  assert.ok(grip)
  const x=grip.x+grip.width/2,y=grip.y+grip.height/2,dx=22,dy=12
  const radians=23*Math.PI/180,u=Math.min(1280/640,720/448)
  const childPivotX=1280-320*u
  function localAngle(px,py){
    // Undo parent rotation and reflection independently on the source grid,
    // then measure from the real child center in its unrotated local box.
    const gx=((px-viewport.x)/viewport.width-0.5)*640,gy=((py-viewport.y)/viewport.height-0.5)*448
    const nativeX=-(Math.cos(radians)*gx+Math.sin(radians)*gy)*1280/640+640
    const nativeY=(-Math.sin(radians)*gx+Math.cos(radians)*gy)*720/448+360
    return Math.atan2(nativeY-360,nativeX-childPivotX)
  }
  const delta=localAngle(x+dx,y+dy)-localAngle(x,y)
  const expected=Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI
  const bytes=await lease.journal(),base=await designRaster(page)
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:5})
  const paint=await until(async()=>{const next=await designRaster(page);return next!==base && next},"Rotate image in its parent")
  assert.deepEqual(await lease.journal(),bytes)
  const draft=Number(await angle().inputValue())
  assert.ok(Math.abs(draft-expected)<1,JSON.stringify({draft,expected}))
  const result=await commit("Rotate anchored child in reflected parent","rotate-selection",()=>page.mouse.up())
  assert.equal(result.overrides[image]["transform.rotation"],draft)
  assert.equal(await designRaster(page),paint)
  await commit("Undo anchored child rotation","rotate-selection",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),base)
  await select(image);await reset(horizontal);await select(backdrop);await search("")
  await commit("Restore the parent pose","reset",()=>button(page,"Reset to Original").click())
  evidence.checks.push({id:"anchored-child-parent-space",expected,draft})
}
async function groupLock(){
  await select(backdrop);await setChoice(horizontal,2)
  await tree(logo).click({modifiers:["Control"]});await search("Horizontal Anchor")
  assert.ok(await field(horizontal).getByText("Mixed",{exact:true}).isVisible())
  const mixed=field(horizontal).getByRole("group",{name:labels[horizontal],exact:true})
  assert.ok((await mixed.getAttribute("aria-description")).split(" · ").includes("Mixed"))
  assert.equal(await mixed.getByRole("button",{pressed:true}).count(),0)
  const update=await setChoice(horizontal,1)
  for(const owner of [backdrop,logo])assert.equal(update.overrides[owner][horizontal],1)
  const toggle=()=>tree(image).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock Background Image","lock",()=>toggle().click())
  await select(backdrop);assert.ok(await button(field(horizontal),"Right").isDisabled())
  await search("");assert.ok(await button(page,"Reset to Original").isDisabled())
  await commit("Unlock Background Image","lock",()=>toggle().click())
  await select(backdrop);await reset(horizontal);await select(logo);await reset(horizontal)
}
try{
  await open()
  evidence.stockRaster=await designRaster(page)
  for(const owner of [backdrop,image])for(const id of axes)await checkExtent(owner,id)
  await inspectAnchorStrips();await verticalPixels();await parentSpace();await groupLock()
  for(const id of axes)await checkShared(id)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"backdrop-anchors-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
