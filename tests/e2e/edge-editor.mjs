import {button} from "./stopped-editor.mjs"

export async function openEdgeEditor(page,scope,property,side) {
  const trigger=button(scope,"Edit "+property)
  await trigger.press("Enter")
  const dialog=page.getByRole("dialog",{name:property,exact:true})
  await button(dialog,"Edit "+side+" Edge").press("Enter")
  const input=dialog.getByLabel(property+" "+side,{exact:true})
  await input.and(page.locator(":focus")).waitFor()
  async function close() {
    await input.press("Escape")
    await dialog.waitFor({state:"hidden"})
    await trigger.and(page.locator(":focus")).waitFor()
  }
  return {dialog,input,close}
}
