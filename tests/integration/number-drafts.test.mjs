import assert from "node:assert/strict"
import test from "node:test"
import {parsePropertyNumberDraft} from "../../src/core/number-format.ts"

test("layout calculations evaluate complete absolute values in displayed units", () => {
  for (const field of ["layout.x", "layout.y", "layout.width", "layout.height"]) {
    for (const [draft, expected] of [
      ["=100 + 50", 150], ["=(200 - 80) / 2", 60], ["=2+3*4", 14],
      ["=-.5 * (8 + 2)", -5], ["=8 / 4 / 2", 1], ["=2 * -4", -8],
      ["=1 - 2 - 3", -4], [" = +20 ", 20], ["=0/3", 0],
    ]) assert.equal(parsePropertyNumberDraft(draft, field).value, expected, draft)
  }
})

test("literal controls retain decimal, grouping and international input rules", () => {
  for (const field of ["layout.x", "input.focusOrder", "surface.opacity", undefined]) {
    for (const [draft, expected] of [["  -20 ", -20], ["+20", 20], [".5", .5],
      ["3,000.125", 3000.125], ["－１２．５", -12.5], ["١٢٫٥", 12.5], ["二四", 24]]) {
      assert.equal(parsePropertyNumberDraft(draft, field).value, expected, draft)
    }
    for (const draft of ["", "-", ".", "1.", "1-2", "12px", "1,2", "2e3", "50%", "Infinity", "NaN"]) {
      assert.equal(parsePropertyNumberDraft(draft, field).value, null, draft)
    }
  }
  for (const field of ["core.order", "layout.paddingLeft", "surface.opacity", undefined]) {
    assert.equal(parsePropertyNumberDraft("=20/2", field).value, null, field)
  }
})

test("layout calculations reject invalid tokens, division by zero, overflow and excessive work", () => {
  for (const draft of ["=", "=()", "=1 2", "=1.2.3", "=(2+1", "=1+2)", "=2(3)",
    "=1+", "=2**3", "=2//3", "=7/0", "=1/(3-3)", "=1,000", "=1e3",
    "=Math.sqrt(4)", "=1px", "=globalThis", "=(" + "1+".repeat(1000) + "1)",
    "=" + "2+".repeat(40) + "1", "=" + "9".repeat(309), "9".repeat(309)]) {
    const result = parsePropertyNumberDraft(draft, "layout.width")
    assert.equal(result.value, null, draft)
    assert.ok(result.error, draft)
  }
})
