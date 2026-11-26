import assert from "node:assert/strict"

// Capture only what the selected owner actually presents in the stock state.
// Opening a disclosure or switching inspector tabs must not author a revision.
function readControls(panel) {
  const controls = "button, input:not([type=hidden]), textarea, select, [role=switch], [role=slider], [role=combobox], [role=radio]"
  return panel.evaluateAll((roots, selector) => {
    if (roots.length !== 1) throw Error("Expected one inspector panel")
    const [root] = roots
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
    const byField = new Map()
    for (const control of controls) {
      const field = control.closest("[data-property-id]")
      if (!byField.has(field)) byField.set(field, [])
      byField.get(field).push(control)
    }
    const fields = Array.from(root.querySelectorAll("[data-property-id]")).filter(node =>
      active(node) || Array.from(node.children).some(active))
    return {
      fields: fields.map(field => ({
        id: field.dataset.propertyId,
        label: field.querySelector("label, dt")?.textContent?.trim(),
        readout: field.querySelector("dd, output")?.textContent?.trim(),
        controls: (byField.get(field) ?? []).map(describe),
      })),
      otherControls: (byField.get(null) ?? []).map(describe),
    }
  }, controls)
}

async function readPickerToggles(panel) {
  const pickers = panel.locator('[data-slot="input-group"]:has(input[role="combobox"]):visible')
  const labels = await pickers.evaluateAll(groups => groups.map(group => {
    const inputs = group.querySelectorAll('input[role="combobox"]')
    if (inputs.length !== 1) throw Error("Expected one combobox in each searchable picker")
    const [input] = inputs
    return input.getAttribute("aria-label") || Array.from(input.labels, label => label.textContent.trim()).join(" ")
  }))
  return Promise.all(labels.map(async (label, index) => {
    assert.ok(label, "Searchable picker has a field label")
    const name = `Toggle ${label} options`
    const button = pickers.nth(index).getByRole("button", {name, exact: true})
    assert.equal(await button.count(), 1, name)
    const [visible, enabled] = await Promise.all([button.isVisible(), button.isEnabled()])
    assert.ok(visible, name)
    return {name, enabled}
  }))
}

async function fieldsInPanel(panel) {
  // Complete all three independent reads before the next user interaction.
  const [controls, ariaSnapshot, searchablePickerToggles] = await Promise.all([
    readControls(panel), panel.ariaSnapshot(), readPickerToggles(panel),
  ])
  return {...controls, ariaSnapshot, searchablePickerToggles}
}

async function readProperties(page, owner) {
  const properties = page.getByRole("region", {name:"Selected properties"})
  const selector = 'button:is(.property-section-heading,.property-compound-trigger)[aria-expanded="false"]:enabled'
  let lastOpened
  while (true) {
    // Read the previous result and next target together. Expanding a section can mount more controls.
    const state = await properties.evaluateAll((regions, {selector, lastOpened}) => {
      if (regions.length !== 1) throw Error("Expected one Properties region")
      const [region] = regions
      const trigger = region.querySelector(selector)
      const previous = lastOpened && region.querySelector("#" + CSS.escape(lastOpened))
      return {next: trigger?.id, expanded: previous?.getAttribute("aria-expanded")}
    }, {selector, lastOpened})
    if (lastOpened) assert.equal(state.expanded, "true", "Open the inspector disclosure on " + owner)
    if (state.next === undefined) break
    assert.ok(state.next, "Inspector disclosure has a stable id")
    await properties.locator('[id="' + state.next + '"]').press("Enter")
    lastOpened = state.next
  }
  const identity = properties.locator('[data-property-id="core.id"] dd')
  assert.equal((await identity.innerText()).trim(), owner)
  return fieldsInPanel(properties)
}

export async function inspectStockControls(page, owner) {
  const actions = page.getByRole("tab", {name:"Actions", exact:true})
  const pane = page.getByRole("tabpanel", {name:"Actions", exact:true})
  const [selectedTab, enabled] = await Promise.all([actions.getAttribute("aria-selected"), actions.isEnabled()])
  const actionsFirst = selectedTab === "true"
  let observedActions

  // Carry the visible tab into the next owner. Each panel is observed while visible.
  if (actionsFirst) {
    if (enabled) {
      await pane.waitFor()
      observedActions = await fieldsInPanel(pane)
    }
    await page.getByRole("tab", {name:"Properties", exact:true}).press("Enter")
    await page.getByRole("region", {name:"Selected properties"}).waitFor()
  }
  const properties = await readProperties(page, owner)
  if (!actionsFirst && enabled) {
    await actions.press("Enter")
    await pane.waitFor()
    observedActions = await fieldsInPanel(pane)
  }
  return observedActions ? {properties, actions:observedActions} : {properties}
}
