import assert from "node:assert/strict"
import path from "node:path"
import test from "node:test"
import {runnerImport} from "vite"

const renderer = path.resolve("src/studio/renderer")
const {module:{readChannelText,formatColor}} = await runnerImport(path.join(renderer,"components/ui/color-picker.tsx"), {
  configFile:false, resolve:{alias:{"@":renderer}},
})
const stock = {space:"rgb", channels:[255,150,225], alpha:1}
const parse = (text,channel) => readChannelText(text, stock, "rgb", channel)

test("typed colour channels check the unrounded input against both boundaries", () => {
  for (const channel of ["red","green","blue","alpha"]) {
    for (const input of ["-0.001", "100.001%", "", "-", "12px", "NaN", "1e2", "1+2"]) {
      assert.equal(parse(input,channel), null, channel + " " + input)
    }
    const limit = channel === "alpha" ? 100 : 255
    assert.equal(parse(String(limit + 0.001),channel), null)
    for (const input of ["0", "-0", "100%", String(limit)]) assert.ok(parse(input,channel))
  }
})

test("hex edits preserve or replace alpha and percentage edits round once to RGBA bytes", () => {
  for (const text of ["#", "abc", "#abcdefgh"]) assert.equal(parse(text,"hex"),null)
  assert.equal(formatColor(readChannelText("#001122",{...stock,alpha:0.5},"rgb","hex"),"hex"),"#00112280")
  assert.equal(formatColor(parse("00112240","hex"),"hex"),"#00112240")
  assert.equal(formatColor(parse("75,3%","alpha"),"hex"),"#ff96e1c0")
  assert.equal(formatColor(parse("50%","red"),"hex").slice(0,3),"#80")
})
