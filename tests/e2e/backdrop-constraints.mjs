import assert from "node:assert/strict"
import path from "node:path"
import {button,designRaster,until} from "./stopped-editor.mjs"
import {assertBox,constraintJourney,horizontal,label,main,response,vertical} from "./constraint-journey.mjs"

const output=process.argv[2],journey=constraintJourney(output,"backdrop-constraints-profile")
const {evidence,editor,lease,tree,field,search,select,expand,open,size,bounds,controlText,diagram,diagramValue,visual,commit,choose,list,resetAll,observe}=journey
const backdrop=main+"/backdrop",image=backdrop+"/image",logo=main+"/image/vc_logo"
const axes=[horizontal,vertical]
const stockSize=()=>size(800,600)
const raster=()=>designRaster(journey.page)
const facets=["control","effective-value","setter","single-commit","design","sibling-preserved","cancel","scoped-reset","undo-redo","reopen"]

async function inspectOwner(owner,id){
  await stockSize();await select(owner)
  const initial=await lease.store(),base=await bounds(owner),rasterBefore=await raster()
  assert.equal(await controlText(id),id===horizontal?"Left":"Top")
  assert.equal(await diagramValue(id),"0")
  assert.equal(await visual(id,0).getAttribute("aria-pressed"),"true")
  await list(id)
  assert.deepEqual((await lease.store()).overrides,initial.overrides)
  for(const mode of [1,2,3,4]){
    await stockSize()
    const state=await choose(id,mode,"set",mode===1)
    assert.equal(state.overrides[owner][id],mode)
    assert.deepEqual(Object.fromEntries(Object.entries(state.overrides).filter(([key])=>key!==owner)),
      Object.fromEntries(Object.entries(initial.overrides).filter(([key])=>key!==owner)))
    assertBox(await bounds(owner),base,"Changing mode preserves the reference frame")
    if(owner===backdrop){
      await size(1280,720)
      assertBox(await bounds(owner),response(base,id,mode,id===horizontal?800:600,id===horizontal?1280:720),`Backdrop mode ${mode}`)
    }
  }
  await stockSize()
  const saved=await lease.journal()
  await editor.close();await open();await expand(backdrop);await stockSize();await select(owner)
  assert.deepEqual(await lease.journal(),saved)
  assert.equal(await controlText(id),"Scale")
  await resetAll()
  assert.equal(await controlText(id),id===horizontal?"Left":"Top")
  await commit("Undo constraint reset","reset-constraints",()=>button(journey.page,"Undo").click(),-1)
  assert.equal(await controlText(id),"Scale")
  await commit("Redo constraint reset","reset-constraints",()=>button(journey.page,"Redo").click())
  assert.equal(await controlText(id),id===horizontal?"Left":"Top")
  await until(async()=>await raster()===rasterBefore,"Reset preserves the current backdrop paint")
  observe(owner,id,"instance",facets)
}

async function inspectorLayout(){
  const page=journey.page,panel=page.getByRole("region",{name:"Selected properties"})
  await select(backdrop);await choose(horizontal,3);await choose(vertical,3)
  const journal=await lease.journal(),originalWidth=(await panel.boundingBox()).width
  async function widthTo(width){
    const current=(await panel.boundingBox()).width
    if(Math.abs(current-width)<=1)return
    const bar=await page.getByRole("separator",{name:"Resize Properties pane"}).boundingBox()
    const x=bar.x+bar.width/2,y=bar.y+bar.height/2
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+current-width,y,{steps:6});await page.mouse.up()
    await until(async()=>Math.abs((await panel.boundingBox()).width-width)<=1,`Properties width ${width}`)
  }
  for(const theme of ["Light","Dark"]){
    await button(page,"Theme").click()
    await page.getByRole("menuitemradio",{name:theme,exact:true}).click()
    for(const width of [520,224]){
      await widthTo(width)
      const h=await field(horizontal).getByRole("combobox").boundingBox(),v=await field(vertical).getByRole("combobox").boundingBox()
      const pane=await panel.boundingBox(),square=await diagram().boundingBox()
      assert.ok(h && v && square && square.x>=pane.x-1 && v.x+v.width<=pane.x+pane.width+1)
      assert.ok(Math.abs(square.width-square.height)<1 && h.x-square.x-square.width>=7)
      assert.ok(Math.abs(h.x-v.x)<1 && Math.abs(h.width-v.width)<1 && Math.abs(h.height-v.height)<1 && h.y+h.height<=v.y)
      assert.ok(Math.abs((h.y+v.y+v.height)/2-(square.y+square.height/2))<2)
      const targets=await diagram().getByRole("button").evaluateAll(buttons=>buttons.map(node=>{
        const {width,height}=node.getBoundingClientRect();return {width,height}
      }))
      assert.equal(targets.length,6)
      assert.ok(targets.every(target=>target.width>=16 && target.height>=16),JSON.stringify(targets))
      const file=`backdrop-constraints-${theme.toLowerCase()}-${width}.png`
      await panel.screenshot({path:path.join(path.dirname(output),file)})
      evidence.checks.push({id:"backdrop-constraint-diagram",width,theme,file})
    }
  }
  await widthTo(originalWidth)
  assert.deepEqual(await lease.journal(),journal)
  await resetAll()
}

async function diagramInteraction(){
  const page=journey.page
  await select(logo)
  const headerReset=button(page,"Reset constraints")
  assert.ok(await headerReset.isDisabled())
  assert.equal(await diagramValue(horizontal),"0")
  assert.equal(await diagramValue(vertical),"0")
  assert.equal(await visual(horizontal,0).getAttribute("aria-pressed"),"true")
  assert.equal(await visual(vertical,0).getAttribute("aria-pressed"),"true")
  await commit("Add the right edge with Shift","set",()=>visual(horizontal,2).click({modifiers:["Shift"]}))
  assert.equal(await controlText(horizontal),"Left and right")
  assert.equal(await diagramValue(horizontal),"3")
  assert.equal(await visual(horizontal,0).getAttribute("aria-pressed"),"true")
  assert.equal(await visual(horizontal,2).getAttribute("aria-pressed"),"true")
  assert.equal(await controlText(vertical),"Top")
  await commit("Remove the left edge with the keyboard","set",()=>visual(horizontal,0).press("Shift+Space"))
  assert.equal(await controlText(horizontal),"Right")
  await commit("Add the bottom edge with the keyboard","set",()=>visual(vertical,2).press("Shift+Enter"))
  assert.equal(await controlText(vertical),"Top and bottom")
  await commit("Remove the bottom edge with Shift","set",()=>visual(vertical,2).click({modifiers:["Shift"]}))
  assert.equal(await controlText(vertical),"Top")
  await choose(horizontal,1);await choose(vertical,1)
  await choose(horizontal,4)
  assert.equal(await controlText(vertical),"Center")
  assert.equal(await diagramValue(horizontal),"4")
  const dashed=diagram().locator(".constraint-line[data-state=scale]")
  assert.equal(await dashed.count(),2)
  assert.ok(await dashed.first().evaluate(line=>getComputedStyle(line).strokeDasharray!=="none"))
  assert.equal(await diagramValue(vertical),"1")
  await search("")
  const bytes=await lease.journal()
  const disclosure=button(page,"Constraints")
  await disclosure.click()
  await diagram().waitFor({state:"hidden"})
  await disclosure.click()
  assert.equal(await controlText(horizontal),"Scale")
  assert.deepEqual(await lease.journal(),bytes)
  await headerReset.hover()
  await page.locator('[data-slot="tooltip-content"]:visible').filter({hasText:"Reset constraints"}).waitFor()
  await size(1280,720)
  const beforeReset=await bounds(logo)
  const reset=await resetAll()
  assert.equal(reset.overrides[logo]?.[horizontal]??reset.originals[logo][horizontal],0)
  assert.equal(reset.overrides[logo]?.[vertical]??reset.originals[logo][vertical],0)
  assertBox(await bounds(logo),beforeReset,"Reset preserves the resized logo")
  assert.deepEqual(reset.history.at(-1).fields,[horizontal,vertical])
  assert.ok(await headerReset.isDisabled())
  await commit("Undo the two-axis reset","reset-constraints",()=>button(page,"Undo").click(),-1)
  assert.equal(await controlText(horizontal),"Scale")
  assert.equal(await controlText(vertical),"Center")
  await commit("Redo the two-axis reset","reset-constraints",()=>button(page,"Redo").click())
  assert.equal(await diagramValue(horizontal),"0")
  assert.equal(await diagramValue(vertical),"0")
  assertBox(await bounds(logo),beforeReset,"Redo preserves the resized logo")
  await stockSize()
}

async function selectionAndLock(){
  const page=journey.page
  await select(backdrop);await choose(horizontal,2)
  await tree(logo).click({modifiers:["Control"]});await search(label(horizontal))
  assert.equal(await controlText(horizontal),"Mixed")
  assert.equal(await diagramValue(horizontal),"mixed")
  const state=await choose(horizontal,1)
  for(const id of [backdrop,logo])assert.equal(state.overrides[id][horizontal],1)
  const toggle=()=>tree(image).locator("..").getByRole("button",{name:/^(Unl|L)ock Element/})
  await commit("Lock Background Image","lock",()=>toggle().click())
  await select(backdrop);assert.ok(await visual(horizontal,2).isDisabled())
  await commit("Unlock Background Image","lock",()=>toggle().click())
  await select(backdrop);await resetAll();await select(logo);await resetAll()
}

await journey.run(async()=>{
  await expand(backdrop);await stockSize()
  evidence.stockRaster=await raster()
  await inspectorLayout();await diagramInteraction()
  await selectionAndLock()
  for(const owner of [backdrop,image])for(const id of axes)await inspectOwner(owner,id)
})
