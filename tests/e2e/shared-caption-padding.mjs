import assert from "node:assert/strict"
import {assertFieldValidation} from "./field-validation.mjs"
import fs from "node:fs/promises"
import path from "node:path"
import {button,elementOption,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
import {focusInlineEdge} from "./edge-editor.mjs"

const output=process.argv[2],directory=path.dirname(output)
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"main-menu-placement")
const main="MENUPAGE_START_MENU",heading=main+"/heading",rows=[0,1,2].map(i=>main+"/entry/"+i)
const sides=["Left","Top","Right","Bottom"]
let page
const tree=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=()=>page.locator("canvas.design-surface")
const field=id=>page.locator('[data-property-id="'+id+'"]:visible')
const search=text=>page.getByLabel("Search Properties").fill(text)
async function open(){
  page=await editor.launch(path.join(directory,"caption-padding-profile"))
  await lease.connect(page)
  await page.locator("canvas.design-surface[data-drawn=true]").waitFor()
  if(await tree(main).getAttribute("aria-expanded")==="false")await tree(main).locator(".disclosure").click()
}
async function select(id){await tree(id).click();await search("")}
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
async function instanceScope(){
  await button(page,"Editing Scope").click()
  await page.getByRole("menuitemradio",{name:"This Screen",exact:true}).click()
}
const input=(key,label)=>field(key).getByLabel(label,{exact:true})
const key=side=>"layout.padding"+side
const value=side=>input(key(side),"Padding "+side)
async function add(preset){
  await select(main)
  await button(page,"Add Element").click()
  const added=await commit("Add "+preset,"insert",()=>elementOption(page,preset).click())
  return added.history.at(-1).element
}
async function create(source,name){
  await select(source)
  await tree(source).click({button:"right"})
  await page.getByRole("menuitem",{name:"Manage Shared Designs",exact:true}).click()
  await page.getByLabel("New Design Name").fill(name)
  const created=await commit("Capture "+name,"shared-create",()=>button(page,"Create Shared Design").click())
  await button(page,"Return to Properties").click()
  return created.history.at(-1).element
}
async function link(id,name){
  await select(id)
  await page.getByRole("combobox",{name:"Shared Design",exact:true}).fill(name)
  await page.getByRole("option",{name,exact:true}).click()
  await commit("Link "+id,"shared-apply",()=>button(page,"Apply Shared Design").click())
}
async function definition(id){
  await select(id)
  await button(page,"Edit Shared").click()
  await search("Padding")
  await page.getByRole("region",{name:"Shared Design Properties"}).waitFor()
  assert.equal(await button(page,"Padding").count(),1,"Caption Shared Design has Padding")
}
async function exercise(source,users){
  const name="Padding "+source.split("/").at(-1),design=await create(source,name)
  for(const owner of users)await link(owner,name)
  await definition(users[0])
  const initial=await designRaster(page),saved=await lease.journal()
  for(const side of sides)assert.equal(await value(side).inputValue(),"0")
  await value("Top").fill("11.126")
  const preview=await until(async()=>{const image=await designRaster(page);return image!==initial && image},"Preview linked top padding")
  await value("Top").press("Escape")
  await until(async()=>await designRaster(page)===initial,"Cancel shared padding")
  assert.deepEqual(await lease.journal(),saved)
  const scope=()=>page.getByRole("region",{name:"Shared Design Properties",exact:true})
  const topEditor=await focusInlineEdge(page,scope(),"Padding","Top")
  await topEditor.input.fill("11.126")
  const changed=await commit("Set top padding","shared-set",()=>topEditor.input.press("Enter"))
  assert.equal(changed.sharedDesigns[design].fields[key("Top")],11.13)
  assert.equal(await designRaster(page),preview)
  await topEditor.close()
  await button(scope(),"Padding").press("Enter")
  await button(page,"Axes").click()
  const axis=value("Horizontal")
  await axis.fill("9.876")
  const paired=await commit("Set both horizontal edges","shared-set-fields",()=>axis.press("Enter"))
  for(const side of ["Left","Right"])assert.equal(paired.sharedDesigns[design].fields[key(side)],9.88)
  await button(page,"Sides").click()
  const beforeError=await lease.journal()
  await value("Bottom").fill("-1")
  assert.equal(await value("Bottom").getAttribute("aria-invalid"),"true")
  await editor.close()
  await open()
  await definition(users[0])
  assert.equal(await value("Bottom").inputValue(),"-1")
  assert.deepEqual(await lease.journal(),beforeError)
  await value("Bottom").press("Escape")
  const beforeReset=await designRaster(page)
  const resetEditor=await focusInlineEdge(page,scope(),"Padding","Top")
  await commit("Reset top edge","shared-reset",()=>button(resetEditor.panel,"Reset Padding Top to Creation Defaults").click())
  await resetEditor.close()
  await button(scope(),"Padding").press("Enter")
  assert.notEqual(await designRaster(page),beforeReset)
  await commit("Undo shared Reset","shared-reset",()=>button(page,"Undo").click(),-1)
  assert.equal(await designRaster(page),beforeReset)
  await commit("Redo shared Reset","shared-reset",()=>button(page,"Redo").click())
  await button(page,"Axes").click()
  await value("Vertical").fill("4.375")
  const vertical=await commit("Set both vertical edges","shared-set-fields",()=>value("Vertical").press("Enter"))
  for(const side of ["Top","Bottom"])assert.equal(vertical.sharedDesigns[design].fields[key(side)],4.38)
  await button(page,"Sides").click()
  await value("Bottom").fill("6.254")
  const bottom=await commit("Set bottom padding","shared-set",()=>value("Bottom").press("Enter"))
  assert.equal(bottom.sharedDesigns[design].fields[key("Bottom")],6.25)
  assert.equal(bottom.sharedDesigns[design].fields[key("Top")],4.38)
  const bytes=await lease.journal()
  await editor.close()
  await open()
  await definition(users[0])
  assert.deepEqual(await lease.journal(),bytes)
  assert.deepEqual(await Promise.all(sides.map(side=>value(side).inputValue())),["9.88","4.38","9.88","6.25"])
  await instanceScope()
  for(const owner of users){
    await select(owner)
    await search("Padding")
    if(await button(page,"Padding").getAttribute("aria-expanded")!=="true")await button(page,"Padding").press("Space")
    assert.deepEqual(await Promise.all(sides.map(side=>value(side).inputValue())),["9.88","4.38","9.88","6.25"])
    for(const side of sides)evidence.checks.push({id:"property-observations",owner,field:key(side),
      scope:"shared-definition",state:"normal",verified:side==="Top"?["control","setter","single-commit","effective-value","scoped-reset","undo-redo","cancel","reopen"]:side==="Bottom"?["control","setter","single-commit","effective-value","invalid-recovery","reopen"]:["control","setter","single-commit","effective-value","reopen"]})
  }
  const peer=users.at(-1)
  await value("Left").fill("0")
  const pinned=await commit("Pin left padding on "+peer,"set",()=>value("Left").press("Enter"))
  assert.equal(pinned.overrides[peer][key("Left")],0)
  await button(field(key("Left")),"Reset Padding Left").click()
  await commit("Reset left padding to Shared","reset",()=>page.getByRole("menuitem",{name:"Reset to Shared",exact:true}).click())
  assert.equal(await value("Left").inputValue(),"9.88")
}
async function guardRoundedState(owner){
  const picker=label=>page.getByRole("combobox",{name:label,exact:true})
  async function choose(label,name){
    await picker(label).click()
    await page.getByRole("option",{name,exact:true}).click()
  }
  async function sampleHeight(name){
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).click()
    const frame=await until(async()=>{
      const data=JSON.parse(await canvas().getAttribute("data-button-frames"))[owner]
      return data?.state===name.toLowerCase() && data
    },"Measure "+name+" corner limit")
    return frame.bounds.height*448/Number(await canvas().getAttribute("height"))
  }
  await definition(owner)
  await button(page,"Axes").click()
  await value("Vertical").fill("10")
  await commit("Give every state room for rounded corners","shared-set-fields",()=>value("Vertical").press("Enter"))
  await button(page,"Sides").click()
  await instanceScope()
  await select(owner)
  await search("Appearance States")
  await choose("State","Disabled")
  const font=button(page,"Disabled Font")
  if(await font.getAttribute("aria-expanded")==="false")await font.press("Enter")
  const size=input("state.disabled.text.size","Disabled Font Size")
  await size.fill("8")
  await commit("Set the linked user's Disabled Font Size","set",()=>size.press("Enter"))
  await choose("State","Normal")
  const disabled=await sampleHeight("Disabled")-20,normal=await sampleHeight("Normal")-20
  const radius=Math.round((disabled+normal)*25)/100
  assert.ok(disabled<radius*2 && radius*2<normal && radius>0)
  await search("Button Style")
  await commit("Show the button surface","set",()=>choose("Button Style","Filled"))
  await search("Corner Shape")
  await commit("Round the button surface","set",()=>choose("Corner Shape","Rounded"))
  await search("Corner Radius")
  const amount=input("surface.radius","Corner Radius")
  await amount.fill(String(radius))
  await commit("Use a radius that requires Disabled padding","set",()=>amount.press("Enter"))
  await definition(owner)
  await button(page,"Axes").click()
  const bytes=await lease.journal(),pixels=await designRaster(page)
  await value("Vertical").fill("0")
  assert.equal(await value("Vertical").getAttribute("aria-invalid"),"true")
  await assertFieldValidation(value("Vertical"), "Corner Radius must fit within half the shorter side.")
  await value("Vertical").press("Escape")
  assert.deepEqual(await lease.journal(),bytes)
  assert.equal(await designRaster(page),pixels)
  const needed=Math.ceil(radius)
  await value("Vertical").fill(String(needed))
  await commit("Keep sufficient linked padding","shared-set-fields",()=>value("Vertical").press("Enter"))
  await commit("Undo smaller linked padding","shared-set-fields",()=>button(page,"Undo").click(),-1)
  await commit("Redo smaller linked padding","shared-set-fields",()=>button(page,"Redo").click())
  const stored=await lease.journal()
  await editor.close()
  await open()
  await definition(owner)
  assert.deepEqual(await lease.journal(),stored)
  const axes=button(page,"Axes")
  if(!await value("Vertical").count())await axes.click()
  assert.equal(Number(await value("Vertical").inputValue()),needed)
  evidence.checks.push({id:"caption-state-content-bounds",owner,scope:"shared-definition",normal,disabled,radius,
    fields:["layout.paddingTop","layout.paddingBottom"],verified:["invalid-recovery","cancel","undo-redo","reopen"]})
}
try{
  await open()
  const text=await add("Text"),buttonId=await add("Button"),menuText=await add("Menu Text Button")
  await exercise(heading,[heading,text])
  await exercise(rows[0],[...rows,buttonId,menuText])
  await guardRoundedState(rows[1])
  evidence.outcome="Passed"
  delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed()){
    evidence.editor=await editorFailure(page)
    await page.screenshot({path:path.join(directory,"shared-caption-padding-failure.png")})
  }
  console.error(evidence.step,error)
  process.exitCode=1
}finally{
  try{await editor.close()}catch(error){evidence.closeError=String(error);process.exitCode=1}
  try{await lease.close()}catch(error){evidence.leaseError=String(error);process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
