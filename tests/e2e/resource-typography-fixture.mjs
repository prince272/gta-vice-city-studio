import assert from "node:assert/strict"
import {until} from "./stopped-editor.mjs"

export async function selectCaptionDictionary(page) {
  const panel=page.getByRole("region",{name:"Selected properties"})
  await panel.getByLabel("Search Properties").fill("Language")
  const language=panel.getByRole("combobox",{name:"Language",exact:true})
  await language.press("Enter")
  await page.getByRole("option",{name:"StudioCaptions",exact:true}).press("Enter")
  await until(async()=>await language.innerText()==="StudioCaptions","synthetic caption dictionary selected")
}

export async function assignResourceCaption(page, key, {keyboard=true}={}) {
  const panel=page.getByRole("region",{name:"Selected properties"})
  await panel.getByLabel("Search Properties").fill("Game Text Resource")
  const resource=panel.getByRole("combobox",{name:"Text key Game Text Resource",exact:true})
  await resource.fill(key)
  const option=page.getByRole("option",{name:new RegExp("^"+key+" ")})
  if(keyboard){
    const optionId=await option.getAttribute("id")
    assert.ok(optionId)
    if(await resource.getAttribute("aria-activedescendant")!==optionId)await resource.press("ArrowDown")
    await until(async()=>await resource.getAttribute("aria-activedescendant")===optionId,
      "the resource input highlights "+key)
    await resource.press("Enter")
  }else await option.click()
  await until(async()=>await resource.inputValue()===key,"selected caption resource "+key)
}

export async function resolvedResourceCaption(page, text) {
  const panel=page.getByRole("region",{name:"Selected properties"})
  await panel.getByLabel("Search Properties").fill("Resolved Caption")
  const readout=panel.locator('[data-property-id="source.resolvedCaption"] dd')
  await until(async()=>await readout.innerText()===text,"resolved original caption "+text)
  assert.equal(await readout.count(),1)
}
