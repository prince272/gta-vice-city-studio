import assert from "node:assert/strict"

// Exercise blur-before-compositionend deterministically. Native IMEs differ in
// their delivery order; the normal input and focus owners receive both events.
export async function composeNameAcrossBlur(input, text, readJournal) {
  const before=await readJournal()
  await input.focus()
  await input.dispatchEvent("compositionstart")
  await input.fill("Pending composition")
  await input.evaluate(node=>node.blur())
  assert.deepEqual(await readJournal(),before)
  await input.evaluate((node,value)=>{
    const setValue=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set
    setValue.call(node,value)
    node.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertCompositionText",data:value}))
    node.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true,data:value}))
  },text)
}
