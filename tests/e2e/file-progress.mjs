import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import {promisify} from "node:util"
import {button,designRaster,editorFailure,privateAuthoringLease,stoppedEditor,until} from "./stopped-editor.mjs"
const output=process.argv[2],dir=path.dirname(output)
const evidence={outcome:"Failed",checks:[],gameplaySessionsStarted:null},editor=stoppedEditor(evidence)
const lease=privateAuthoringLease(output,"main-menu-placement")
let page
try{
  page=await editor.launch(path.join(dir,"file-message-profile"));await lease.connect(page)
  const tree=id=>page.locator('[data-instance-id="'+id+'"]')
  const journal=await lease.journal()
  const source=JSON.parse((await promisify(execFile)("python",["-c",
    'import json,sys;from pathlib import Path;sys.path.insert(0,"tools");from gxt import main_strings;_,s=main_strings(Path(sys.argv[1]).read_bytes());print(json.dumps({k:s[k] for k in ["FELD_WR","FEDL_WR","FESZ_WR"]}))',
    path.join(lease.folder(),"TEXT","american.gxt")],{windowsHide:true})).stdout)
  for(const [prefix,group,key] of [["SAVING","Save Game","FESZ_WR"],["DELETING","Delete Game","FEDL_WR"],["LOADING","Load Game","FELD_WR"]]){
    const id="MENUPAGE_"+prefix+"_IN_PROGRESS",panel=id+"/small-message",label=panel+"/text"
    evidence.step="Inspect "+id+" from the Elements tree"
    if(await tree("workflow/"+group).getAttribute("aria-expanded")==="false")await tree("workflow/"+group).locator(".disclosure").click()
    await tree(id).press("Enter")
    const canvas=page.locator('canvas[data-standard-screen="'+id+'"][data-drawn=true]')
    await canvas.waitFor({timeout:7000})
    const standard=await designRaster(page)
    if(prefix==="LOADING"){
      assert.equal(await canvas.getAttribute("data-message-key"),null)
      await button(page,"View Options").press("Enter")
      await page.getByRole("menuitem",{name:"Preview State",exact:true}).press("ArrowRight")
      await page.getByRole("menuitemradio",{name:"Game Loaded",exact:true}).press("Enter")
    }
    await until(async()=>await canvas.getAttribute("data-message-key")===key,"Real source message branch")
    if(await tree(id).getAttribute("aria-expanded")==="false")await tree(id).locator(".disclosure").click()
    await tree(panel).press("Enter")
    if(await tree(panel).getAttribute("aria-expanded")==="false")await tree(panel).locator(".disclosure").click()
    await tree(label).press("Enter")
    const props=page.getByRole("region",{name:"Selected properties"})
    await props.getByLabel("Search Properties").fill("Game Text Key")
    await props.getByText(key,{exact:true}).waitFor()
    await props.getByLabel("Search Properties").fill("Resolved Caption")
    await props.getByText(source[key],{exact:true}).waitFor()
    const snapshot=await canvas.evaluate(c=>{
      const ctx=c.getContext("2d"),sx=c.width/640,sy=c.height/448
      const left=Math.round(95*sx),right=c.width-left,top=Math.round(115*sy),bottom=Math.round(c.height-165*sy)
      const bytes=ctx.getImageData(left,top,right-left,bottom-top).data
      let pink=0;for(let i=0;i<bytes.length;i+=4)if(bytes[i]===255 && bytes[i+1]===150 && bytes[i+2]===225)pink++
      const pixel=(x,y)=>[...ctx.getImageData(x,y,1,1).data]
      return {pink,base:pixel(0,0),inside:pixel(left+2,top+2),outside:pixel(left-2,top+2)}
    })
    assert.ok(snapshot.pink>4,"The real message has painted glyphs")
    assert.notDeepEqual(snapshot.inside,snapshot.outside)
    if(prefix==="LOADING"){
      assert.deepEqual(snapshot.base,[0,0,0,255])
      assert.deepEqual(snapshot.outside,[0,0,0,255])
      assert.notEqual(await designRaster(page),standard)
    }
    assert.deepEqual(await lease.journal(),journal)
    evidence.checks.push({id,key,text:source[key],snapshot,frame:await designRaster(page)})
  }
  const save="MENUPAGE_SAVING_IN_PROGRESS",label=save+"/small-message/text"
  await tree(save).press("Enter");await tree(label).press("Enter")
  const props=page.getByRole("region",{name:"Selected properties"}),query=props.getByLabel("Search Properties")
  const stock=evidence.checks.find(item=>item.id===save).frame
  await until(async()=>await designRaster(page)===stock,"Return to original saving frame")
  await query.fill("Font Size")
  const size=props.getByLabel("Font Size",{exact:true})
  const before=await lease.store();await size.fill("33.5");await size.press("Enter")
  await until(async()=>{const s=await lease.store();return s.revision===before.revision+1 && s.overrides[label]["text.size"]===33.5},"Commit the status text size")
  const resized=await until(async()=>{const hash=await designRaster(page);return hash!==stock && hash},"Status text repaints at its own size")
  await button(props,"Reset Font Size to Original").click();await until(async()=>await designRaster(page)===stock,"Restore original message size")
  await query.fill("Language");await props.getByRole("combobox",{name:"Language",exact:true}).click()
  await page.getByRole("option",{name:"French",exact:true}).click()
  const french=JSON.parse((await promisify(execFile)("python",["-c",
    'import json,sys;from pathlib import Path;sys.path.insert(0,"tools");from gxt import main_strings;print(json.dumps(main_strings(Path(sys.argv[1]).read_bytes())[1]["FESZ_WR"]))',
    path.join(lease.folder(),"TEXT","french.gxt")],{windowsHide:true})).stdout)
  await query.fill("Resolved Caption");await props.getByText(french,{exact:true}).waitFor()
  const translated=await until(async()=>{const hash=await designRaster(page);return hash!==stock && hash},"Saving status uses connected French text")
  await query.fill("Language");await props.getByRole("combobox",{name:"Language",exact:true}).click()
  await page.getByRole("option",{name:"English",exact:true}).click()
  await until(async()=>await designRaster(page)===stock,"Restore original English frame")
  await query.fill("Content")
  const mode=props.locator('[data-property-id="text.mode"]').getByRole("combobox")
  await mode.click()
  await page.getByRole("option",{name:"Formatted Text",exact:true}).click()
  const input=props.locator('[data-property-id="text.formatted"] textarea')
  await input.fill("~x~Saving~s~~n~File in progress")
  await input.press("Control+Enter")
  const authored=await until(async()=>{
    const state=await lease.store(),record=state.overrides[label]?.["text.caption"]
    return record?.translations.american.values["text.formatted"]==="~x~Saving~s~~n~File in progress" && record
  },"publish the status text under its own key")
  const canvas=page.locator('canvas[data-standard-screen="'+save+'"]')
  await until(()=>canvas.evaluate(c=>{
    const ink=c.getContext("2d").getImageData(Math.floor(c.width*.2),Math.floor(c.height*.27),
      Math.floor(c.width*.6),Math.floor(c.height*.32)).data
    return ink.some((red,i)=>i%4===0 && red===0 && ink[i+1]===255 && ink[i+2]===255)
  }),"paint the formatted cyan status glyphs")
  const changed=await designRaster(page)
  assert.notEqual(changed,stock)
  await props.locator('[data-property-id="source.resolvedCaption"] dd').getByText("Saving File in progress",{exact:true}).waitFor()
  await button(props,"Reset Formatted Text to Original").click()
  await button(props,"Reset Text Mode to Original").click()
  await until(async()=>await designRaster(page)===stock,"restore source status message and measured placement")
  evidence.checks.push({owner:label,resized,translated,french,stock,changed,publicationKey:authored.key,requirements:["GXT-02","GXT-03","MENU-08"]})
  evidence.outcome="Passed";delete evidence.step
}catch(error){
  evidence.failure=String(error.stack??error);process.exitCode=1
  if(page && !page.isClosed()){evidence.editor=await editorFailure(page);await page.screenshot({path:path.join(dir,"file-message-failure.png")})}
}finally{
  try{await editor.close();await lease.close()}catch(error){evidence.cleanupError=String(error);evidence.outcome="Failed";process.exitCode=1}
  await fs.writeFile(output,JSON.stringify(evidence,null,2)+"\n")
}
