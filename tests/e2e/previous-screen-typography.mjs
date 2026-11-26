import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output),main="MENUPAGE_START_MENU"
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"previous-type-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const canvas=()=>page.locator('canvas[aria-label="Main Menu Design canvas"][data-drawn=true]')
  async function view(entry,name){
    await button(page,"View Options").click()
    for(const submenu of ["Backdrop Transition",entry])await page.getByRole("menuitem",{name:submenu,exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).click()
  }
  async function previous(name){
    await tree(main).press("Enter");await canvas().waitFor()
    await view("Previous Screen",name);await view("Fixed Phase","Previous (0%)")
    await until(async()=>await canvas().getAttribute("data-backdrop-alpha")==="0","Fixed previous phase")
    await canvas().evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    return designRaster(page)
  }
  const base=await lease.store()
  let rev=base.revision
  for(const [name,id] of [["Options","MENUPAGE_OPTIONS/entry/0"],["Quit Game","MENUPAGE_EXIT/entry/0"],["Start Game","MENUPAGE_NEW_GAME/heading"]]){
    evidence.step="Carry "+id+" into the Main Menu previous-screen composition"
    const stock=await previous(name)
    async function target(){
      await view("Fixed Phase","Target (100%)")
      await until(async()=>await canvas().getAttribute("data-backdrop-alpha")==="255","Settled target")
      return designRaster(page)
    }
    const settled=await target()
    async function select(){
      const screen=id.split("/")[0];await tree(screen).press("Enter")
      if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
      await tree(id).press("Enter");await page.getByRole("tab",{name:"Properties",exact:true}).press("Enter")
      await page.getByLabel("Search Properties").fill("Typography")
      await page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]').waitFor()
    }
    await select()
    const panel=()=>page.getByRole("region",{name:"Selected properties"})
    const size=panel().getByLabel("Font Size",{exact:true}),source=await designRaster(page)
    await size.fill("39");await size.press("Enter");rev++
    await until(async()=>(await lease.store()).revision===rev,"One authored size transaction")
    const changed=await until(async()=>{const hash=await designRaster(page);return hash!==source && hash},"Source canvas reflects the edit")
    const before=await lease.journal(),composed=await previous(name)
    assert.notEqual(composed,stock,"Previous-screen text uses the authored source size")
    assert.deepEqual(await lease.journal(),before)
    assert.equal(await target(),settled,"Settled Main Menu is independent of the earlier screen")
    await select()
    const family=panel().getByRole("combobox",{name:"Font Family",exact:true})
    await family.click();await family.fill("Bowlby One")
    await page.getByRole("option",{name:"Bowlby One Regular",exact:true}).click();rev++
    const assigned=await until(async()=>{const state=await lease.store();return state.revision===rev && state.overrides[id]["text.face"]},"Save exact previous source face")
    const styled=await until(async()=>{const hash=await designRaster(page);return hash!==changed && hash},"Source uses assigned bundled face")
    const facePrevious=await previous(name)
    assert.notEqual(facePrevious,composed,"Previous-screen compositor uses the same exact face")
    assert.equal(await target(),settled)
    await select();await button(panel(),"Reset Font Family to Original").click();rev++
    await until(async()=>(await lease.store()).revision===rev,"Restore source face")
    await until(async()=>await designRaster(page)===changed,"Source size retained after face reset")
    assert.equal(await previous(name),composed)
    await select();await button(panel(),"Reset Font Size to Original").click();rev++
    await until(async()=>(await lease.store()).revision===rev,"Restore source typography")
    await until(async()=>await designRaster(page)===source,"Source pixels recovered")
    assert.equal(await previous(name),stock)
    evidence.checks.push({id,source,changed,stock,composed,assigned,styled,facePrevious,settled,revision:rev})
  }
  evidence.step="Carry each Quit Game prompt provider state across the outgoing pass"
  const journal=await lease.journal()
  async function promptFrame(sample,key) {
    const screen="MENUPAGE_EXIT"
    await tree(screen).press("Enter")
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name:sample,exact:true}).click()
    await page.locator(`canvas[data-confirmation-screen="${screen}"][data-confirmation-key="${key}"][data-drawn=true]`).waitFor()
    const result={key,ordinary:await designRaster(page),previous:await previous("Quit Game")}
    for(const [alpha,phase] of [[128,"Midpoint"],[255,"Target (100%)"]]){
      await view("Fixed Phase",phase)
      await until(async()=>Number(await canvas().getAttribute("data-backdrop-alpha"))===alpha,"Painted "+phase)
      await canvas().evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
      result[alpha===128?"midpoint":"target"]=await designRaster(page)
    }
    return result
  }
  const before=await promptFrame("Before a Game","FEQ_SRW")
  const loaded=await promptFrame("Game Loaded","FEQ_SRE")
  for(const phase of ["ordinary","previous","midpoint"])assert.notEqual(before[phase],loaded[phase],phase)
  assert.equal(loaded.target,before.target)
  assert.deepEqual(await promptFrame("Before a Game","FEQ_SRW"),before)
  evidence.checks.push({id:"previous-quit-prompt-provider",before,loaded})

  evidence.step="Carry Options audio availability, source focus and helper fade into Main Menu"
  async function focusSample(name){
    await button(page,"View Options").click()
    for(const submenu of ["Selection Highlight","Focused Entry"])await page.getByRole("menuitem",{name:submenu,exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name,exact:true}).click()
  }
  async function audioFrame(sample,focused){
    const screen="MENUPAGE_OPTIONS",option=screen+"/entry/1"
    await tree(screen).press("Enter")
    if(await tree(screen).getAttribute("aria-expanded")==="false")await tree(screen).locator(".disclosure").click()
    await tree(option).press("Enter")
    await button(page,"View Options").click()
    await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
    await page.getByRole("menuitemradio",{name:sample,exact:true}).click()
    const source=page.locator('canvas[data-standard-screen="'+screen+'"][data-drawn=true]')
    await until(async()=>Boolean(await source.getAttribute("aria-description"))===(sample==="Disabled"),"Ordinary audio helper sample")
    await previous("Options")
    await focusSample(focused)
    const frame=async(alpha,phase)=>{
      await view("Fixed Phase",phase)
      await until(async()=>Number(await canvas().getAttribute("data-backdrop-alpha"))===alpha,"Painted "+phase)
      const region=await canvas().evaluate(async node=>{
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        const image=document.createElement("canvas"),top=Math.floor(node.height*0.89)
        image.width=node.width;image.height=node.height-top
        image.getContext("2d").drawImage(node,0,top,image.width,image.height,0,0,image.width,image.height)
        return image.toDataURL("image/png").split(",")[1]
      })
      return {image:await designRaster(page),helper:createHash("sha256").update(Buffer.from(region,"base64")).digest("hex")}
    }
    return {previous:await frame(0,"Previous (0%)"),midpoint:await frame(128,"Midpoint"),target:await frame(255,"Target (100%)")}
  }
  const available=await audioFrame("Normal","Options"),unavailable=await audioFrame("Disabled","Options")
  const otherSlot=await audioFrame("Disabled","Start Game")
  assert.notEqual(unavailable.previous.helper,available.previous.helper)
  assert.equal(otherSlot.previous.helper,available.previous.helper)
  assert.notEqual(unavailable.midpoint.image,available.midpoint.image)
  assert.equal(unavailable.midpoint.helper,available.midpoint.helper)
  assert.deepEqual(unavailable.target,available.target)
  await audioFrame("Normal","Start Game")
  assert.deepEqual(await lease.journal(),journal)
  evidence.checks.push({id:"previous-options-provider",available,unavailable,otherSlot})
  assert.deepEqual((await lease.store()).overrides,base.overrides)
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"previous-type-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
