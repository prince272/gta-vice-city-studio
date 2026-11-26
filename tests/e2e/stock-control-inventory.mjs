import assert from "node:assert/strict"

// Capture only what the selected owner actually presents in the stock state.
// Opening a disclosure or switching inspector tabs must not author a revision.
async function fieldsInPanel(panel) {
  const controls = "button, input:not([type=hidden]), textarea, select, [role=switch], [role=slider], [role=combobox], [role=radio]"
  const result = await panel.evaluate((root, selector) => {
    function describe(node) {
      const labelled = node.getAttribute("aria-labelledby")?.split(/\s+/).map(id => document.getElementById(id)?.textContent).filter(Boolean).join(" ")
      const labels = Array.from(node.labels ?? [], label => label.textContent).join(" ")
      const input = node instanceof HTMLInputElement
      const ariaHidden = !!node.closest('[aria-hidden="true"]')
      const style = getComputedStyle(node)
      const box = node.getBoundingClientRect()
      const nativeFormProxy = input && ariaHidden && node.tabIndex === -1 && style.clipPath === "inset(50%)" && box.width <= 1 && box.height <= 1
      return {
        role: node.getAttribute("role") || node.localName,
        name: (labelled || node.getAttribute("aria-label") || labels || node.title || node.textContent || "").trim(),
        tag: node.localName,
        type: input || node instanceof HTMLButtonElement ? node.type : undefined,
        tabIndex: node.tabIndex,
        focused: node === document.activeElement,
        ariaHidden,
        nativeFormProxy: nativeFormProxy || undefined,
        proxyStyle: nativeFormProxy ? {clipPath: style.clipPath, width: box.width, height: box.height} : undefined,
        disabled: node.matches(":disabled,[aria-disabled=true]"),
        readOnly: node.readOnly || node.getAttribute("aria-readonly") === "true" || undefined,
        value: node.value ?? node.getAttribute("aria-checked") ?? undefined,
        min: node.getAttribute("aria-valuemin") ?? node.getAttribute("min") ?? undefined,
        max: node.getAttribute("aria-valuemax") ?? node.getAttribute("max") ?? undefined,
      }
    }
    const active = node => node.getClientRects().length > 0 && !node.closest("[hidden],[inert]")
    const controls = Array.from(root.querySelectorAll(selector)).filter(active)
    const fields = Array.from(root.querySelectorAll("[data-property-id]")).filter(node =>
      active(node) || Array.from(node.children).some(active))
    return {
      fields: fields.map(field => ({
        id: field.dataset.propertyId,
        label: field.querySelector("label, dt")?.textContent?.trim(),
        readout: field.querySelector("dd, output")?.textContent?.trim(),
        controls: controls.filter(node => node.closest("[data-property-id]") === field).map(describe),
      })),
      otherControls: controls.filter(node => !node.closest("[data-property-id]")).map(describe),
    }
  }, controls)
  result.ariaSnapshot = await panel.ariaSnapshot()
  result.searchablePickerToggles = []
  const pickers = panel.locator('[data-slot="input-group"]:has(input[role="combobox"]):visible')
  for (const picker of await pickers.all()) {
    const label = await picker.locator('input[role="combobox"]').evaluate(node =>
      node.getAttribute("aria-label") || Array.from(node.labels, label => label.textContent.trim()).join(" "))
    assert.ok(label, "Searchable picker has a field label")
    const name = `Toggle ${label} options`
    const button = picker.getByRole("button", {name, exact: true})
    assert.equal(await button.count(), 1, name)
    assert.ok(await button.isVisible(), name)
    result.searchablePickerToggles.push({name, enabled: await button.isEnabled()})
  }
  return result
}

export async function inspectStockControls(page, owner) {
  const properties = page.getByRole("region", {name:"Selected properties"})
  const collapsed = properties.locator('button:is(.property-section-heading,.property-compound-trigger)[aria-expanded="false"]:enabled')
  // A compound may mount underneath a section opened in the previous iteration.
  while (await collapsed.count()) {
    const trigger = collapsed.first()
    const id = await trigger.getAttribute("id")
    await trigger.press("Enter")
    assert.equal(await properties.locator('[id="' + id + '"]').getAttribute("aria-expanded"), "true",
      "Open the inspector disclosure on " + owner)
  }
  const identity = properties.locator('[data-property-id="core.id"] dd')
  assert.equal((await identity.innerText()).trim(), owner)
  const result = {properties: await fieldsInPanel(properties)}
  const actions = page.getByRole("tab", {name:"Actions", exact:true})
  if (await actions.isEnabled()) {
    await actions.press("Enter")
    const pane = page.getByRole("tabpanel", {name:"Actions", exact:true})
    await pane.waitFor()
    result.actions = await fieldsInPanel(pane)
    await page.getByRole("tab", {name:"Properties", exact:true}).press("Enter")
    await properties.waitFor()
  }
  return result
}
