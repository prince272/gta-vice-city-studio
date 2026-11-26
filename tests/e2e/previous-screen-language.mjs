import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"
import {button,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"

const output=process.argv[2],directory=path.dirname(output),profile=path.join(directory,"language-profile")
const evidence={outcome:"Failed",gameplaySessionsStarted:null,checks:[]}
const editor=stoppedEditor(evidence),lease=privateAuthoringLease(output,"previous-screen-language")
const sha=data=>createHash("sha256").update(data).digest("hex")
const contexts=[["Before a Game","FEQ_SRW"],["Game Loaded","FEQ_SRE"]]
let page
const row=id=>page.locator('[data-instance-id="'+id+'"]')
const canvas=label=>page.locator('canvas[aria-label="'+label+' Design canvas"][data-drawn=true]')
const panel=()=>page.getByRole("region",{name:"Selected properties"})

async function chooseView(menu,choice,backdrop=false){
  await button(page,"View Options").click()
  if(backdrop)await page.getByRole("menuitem",{name:"Backdrop Transition",exact:true}).press("ArrowRight")
  await page.getByRole("menuitem",{name:menu,exact:true}).press("ArrowRight")
  await page.getByRole("menu",{name:menu,exact:true}).getByRole("menuitemradio",{name:choice,exact:true}).click()
}

async function promptInk(surface){
  return surface.evaluate(async canvas=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    const {width,height}=canvas,snapshot=new OffscreenCanvas(width,height)
    const ctx=snapshot.getContext("2d",{willReadFrequently:true})
    ctx.drawImage(canvas,0,0)
    // The source prompt starts at y=97 and the first choice at y=200 in the 448-unit menu.
    const top=Math.floor(height*90/448),end=Math.ceil(height*185/448)
    const pixels=ctx.getImageData(0,top,width,end-top).data,mask=new Uint8Array(pixels.length/4)
    let count=0,left=width,right=0,first=end,last=0
    for(let i=0;i<mask.length;i++){
      if(pixels[4*i]===255 && pixels[4*i+1]===150 && pixels[4*i+2]===225){
        mask[i]=1
        count++
        const x=i%width,y=top+Math.floor(i/width)
        left=Math.min(x,left);right=Math.max(x,right);first=Math.min(y,first);last=Math.max(y,last)
      }
    }
    const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",mask))
    return {mask:Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join(""),count,left,right,first,last,width,height}
  })
}

async function samples(expected){
  const checks={}
  for(const [state,key] of contexts){
    await row("MENUPAGE_EXIT").press("Enter")
    const quit=canvas("Quit Game")
    await quit.waitFor()
    await chooseView("Preview State",state)
    await until(async()=>sha(await quit.getAttribute("aria-description")??"")===expected[key],"Installed prompt "+key)
    const ordinary=await promptInk(quit)
    assert.ok(ordinary.count>0 && ordinary.right>ordinary.left && ordinary.last>ordinary.first)
    await row("MENUPAGE_START_MENU").press("Enter")
    const main=canvas("Main Menu")
    await main.waitFor()
    await chooseView("Previous Screen","Quit Game",true)
    await chooseView("Fixed Phase","Previous (0%)",true)
    await until(async()=>await main.getAttribute("data-backdrop-alpha")==="0","Previous-screen phase")
    const previous=await promptInk(main)
    assert.deepEqual(previous,ordinary,"The same localized glyphs appear at the same positions in both passes")
    checks[key]={caption:expected[key],ordinary,previous}
  }
  assert.notEqual(checks.FEQ_SRW.ordinary.mask,checks.FEQ_SRE.ordinary.mask)
  return checks
}

async function open(){
  page=await editor.launch(profile)
  await lease.connect(page)
}
async function change(perform){
  const before=await lease.store()
  await perform()
  return until(async()=>{const record=await lease.store();return record.revision===before.revision+1 && record},"One language transaction")
}
async function run(){
  await open()
  const stock=JSON.parse(await fs.readFile(path.join(directory,"expected-prompts.json")))
  const baseline=await lease.store(),english=await samples(stock.american)
  await panel().getByLabel("Search Properties").fill("Language")
  const select=panel().getByRole("combobox",{name:"Language",exact:true})
  await select.click()
  const saved=await change(()=>page.getByRole("option",{name:"French",exact:true}).click())
  assert.equal(saved.project.game["game.language"],"french")
  assert.deepEqual(saved.overrides,baseline.overrides)
  const live=await until(async()=>{
    const ink=await promptInk(canvas("Main Menu"))
    return ink.mask!==english.FEQ_SRE.previous.mask && ink
  },"Refresh the open outgoing French prompt")
  const french=await samples(stock.french)
  assert.deepEqual(live,french.FEQ_SRE.previous)
  for(const [,key] of contexts)assert.notEqual(french[key].ordinary.mask,english[key].ordinary.mask)
  const bytes=await lease.journal()
  await editor.close()
  await open()
  assert.deepEqual(await samples(stock.french),french)
  assert.deepEqual(await lease.journal(),bytes)
  await panel().getByLabel("Search Properties").fill("Language")
  const reset=await change(()=>button(panel(),"Reset Language to English").click())
  assert.deepEqual(await samples(stock.american),english)
  await change(()=>button(page,"Undo").click())
  assert.deepEqual(await samples(stock.french),french)
  await change(()=>button(page,"Redo").click())
  assert.deepEqual(await samples(stock.american),english)
  evidence.checks.push({action:"Refresh and recover both Quit Game prompt providers in the outgoing Main Menu pass",english,french,live,
    languageRevision:saved.revision,resetRevision:reset.revision})
}
try{
  await run()
  evidence.outcome="Passed"
}catch(error){
  evidence.failure=String(error.stack??error)
  if(page && !page.isClosed())evidence.diagnostic=await editorFailure(page).catch(String)
  process.exitCode=1
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
