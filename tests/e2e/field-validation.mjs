import {expect} from "playwright/test"

// A clipped 1px description can pass Playwright's visible check. Inspect the
// linked DOM node and the control's computed accessible text independently.
export async function assertFieldValidation(control, expected, {invalid = true, timeout = 10000} = {}) {
  if (invalid) await expect(control).toHaveAttribute("aria-invalid", "true", {timeout})
  else await expect(control).not.toHaveAttribute("aria-invalid", "true", {timeout})
  const pattern = expected instanceof RegExp ? expected : new RegExp(expected.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"))
  let link
  await expect.poll(async () => {
    link = await control.evaluate((element, regex) => {
      const match = new RegExp(regex.source, regex.flags)
      for (const attribute of ["aria-describedby", "aria-errormessage"]) {
        for (const id of (element.getAttribute(attribute) || "").trim().split(/\s+/)) {
          const message = element.ownerDocument.getElementById(id)
          if (!message || !match.test(message.textContent.trim())) continue
          const style = getComputedStyle(message)
          const box = message.getBoundingClientRect()
          return {
            attribute,
            clipped: style.clipPath === "inset(50%)" || /^rect\(0px,? 0px,? 0px,? 0px\)$/.test(style.clip),
            outsideFlow: ["absolute", "fixed"].includes(style.position),
            rendered: box.width > 0 && box.height > 0,
            announced: !message.closest('[aria-hidden="true"], [inert]') && style.visibility === "visible",
          }
        }
      }
      return null
    }, {source: pattern.source, flags: pattern.flags})
    return link
  }, {timeout, message: "Expected a clipped, non-layout validation description matching " + pattern}).toMatchObject({
    clipped: true, outsideFlow: true, rendered: true, announced: true,
  })
  if (link.attribute === "aria-errormessage") await expect(control).toHaveAccessibleErrorMessage(pattern)
  else await expect(control).toHaveAccessibleDescription(pattern)
}
