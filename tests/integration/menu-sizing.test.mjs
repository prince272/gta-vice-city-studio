import assert from "node:assert/strict"
import test from "node:test"
import {fileURLToPath} from "node:url"
import {runnerImport} from "vite"

test("Fixed dimensions remain available while a caption measurement is pending",async()=>{
  const source=fileURLToPath(new URL("../../src/core/menu-document.ts",import.meta.url))
  const {module:{mainMenuSize,SizingMode}}=await runnerImport(source,{configFile:false})
  const row="MENUPAGE_START_MENU/entry/0"
  const original={[row]:{"layout.sizing":SizingMode.Content,"layout.width":81.875,"layout.height":11.2,
    "layout.paddingLeft":1,"layout.paddingRight":2,"layout.paddingTop":3,"layout.paddingBottom":4}}
  const fixed={"layout.sizing":SizingMode.Fixed,"layout.width":0,"layout.height":42}
  assert.deepEqual(mainMenuSize(row,{[row]:fixed},original),{sizing:SizingMode.Fixed,width:0,height:42})
  assert.deepEqual(mainMenuSize(row,{[row]:{"layout.sizing":SizingMode.Fixed,"layout.height":42}},original),
    {sizing:SizingMode.Fixed,width:81.875,height:42})
  assert.equal(mainMenuSize(row,{},original),undefined)
  assert.deepEqual(mainMenuSize(row,{},original,{width:90,height:11}),{sizing:SizingMode.Content,width:93,height:18})
})
