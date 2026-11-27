import assert from "node:assert/strict"
import {button} from "./stopped-editor.mjs"

export async function focusInlineEdge(page,scope,property,side) {
  const trigger=button(scope,property)
  if(await trigger.getAttribute("aria-expanded")==="false")await trigger.press("Enter")
  const item=trigger.locator('xpath=ancestor::*[@data-slot="accordion-item"][1]')
  const panel=item.locator(".property-compound-body")
  const sideMode=panel.getByRole("group",{name:"Padding view"})
  if(await sideMode.count() && await button(sideMode,"Sides").getAttribute("aria-pressed")==="false")
    await button(sideMode,"Sides").press("Space")
  await button(panel,"Edit "+side+" Edge").press("Enter")
  const label=(property==="Hit Insets"?"Hit Inset":property)+" "+side
  const input=panel.getByLabel(label,{exact:true})
  await input.and(page.locator(":focus")).waitFor()
  assert.equal(await scope.getByLabel(label,{exact:true}).count(),1)
  assert.equal(await page.getByRole("dialog",{name:property,exact:true}).count(),0)
  assert.equal(await button(scope,"Edit "+property).count(),0)
  async function close() {
    await input.press("Escape")
    await panel.waitFor({state:"hidden"})
    await trigger.and(page.locator(":focus")).waitFor()
  }
  return {panel,input,close}
}
