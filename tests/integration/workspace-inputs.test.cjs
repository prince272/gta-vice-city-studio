const {test} = require("node:test")
const assert = require("node:assert/strict")
const {restoreDocuments,restoreCameras} = require("../../src/studio/main/workspace.cjs")
const {serializeServiceInput} = require("../../src/studio/main/service-input.cjs")
const {draftSelection} = require("../../src/core/workspace-drafts.ts")
const {preferencesFile} = require("../../src/studio/main/preferences-file.cjs")
const fs = require("node:fs/promises")
const os = require("node:os")
const path = require("node:path")

const main = "MENUPAGE_START_MENU"
const rows = [main + "/entry/0", main + "/entry/1"]
const screens = [{id:main, name:"Main Menu", entries:rows.map(id=>({id}))}]
const authored = {instances:{},sharedDesigns:{wording:{kind:"button-caption",fields:{},baseline:{}}}}
const batch = JSON.stringify(rows)

test("preview workspaces retain custom frame dimensions and recover unsupported values", () => {
  const restore=previewSize=>restoreDocuments({tabs:[main],active:main,previewSize},screens,authored).previewSize
  assert.equal(restore("ultrawide"),"ultrawide")
  assert.deepEqual(restore({width:913,height:637,extra:true}),{width:913,height:637})
  for(const invalid of [{width:4096,height:4096},{width:913,height:239},{width:913.2,height:637}])
    assert.equal(restore(invalid),"standard")
})

test("navigation can identify the owners of an unfinished localized edit", () => {
  assert.deepEqual(draftSelection("text.literal@custom@locale@"+batch), {
    field:"text.literal@custom@locale",ids:rows,
  })
  assert.equal(draftSelection("text.literal@french"),undefined)
  assert.equal(draftSelection("layout.x@[\"unterminated]"),undefined)
})

test("native edits preserve explicit reset values and reject loss during JSON transport", () => {
  const request={command:"rename",value:null,element:rows[0],expectedRevision:undefined}
  assert.deepEqual(JSON.parse(serializeServiceInput(request)),{command:"rename",value:null,element:rows[0]})
  for (const value of [NaN,Infinity,-Infinity,new Date(0),new Map(),[undefined],[0,Infinity],new Uint8Array(1)]) {
    assert.throws(()=>serializeServiceInput({...request,value}),/valid JSON/i)
  }
})

test("workspace recovery keeps distinct caption drafts in their issuing scopes", () => {
  const key = "text.formatted@custom@language@" + batch
  const draft = "{unfinished " + "a".repeat(180)
  const fallback = "text.fallback@" + batch
  const saved = {numericDrafts:{
    [rows[0]]:{[key]:draft,[fallback]:"", "text.literal@french":"unfinished"},
    wording:{"text.formatted@french":draft,"text.fallback@american":"","core.name":" "},
  }}
  const restored = restoreDocuments(saved,screens,authored)
  assert.deepEqual(restored.numericDrafts,saved.numericDrafts)
  assert.deepEqual(restoreDocuments(restored,screens,authored),restored)
})

test("workspace recovery ignores invalid owner types and stale or mixed caption scope", () => {
  const image = main + "/image/vc_logo"
  const invalidGroup = JSON.stringify([rows[0],image])
  const selection = {[main]:{toString:false}}
  const saved = {tabs:[main,main,"missing"],active:main,selection,previewSize:["wide"],
    numericDrafts:{[rows[0]]:{
      ["text.literal@american@" + invalidGroup]:"unfinished",
      ["text.literal@american@" + JSON.stringify(rows.toReversed())]:"unfinished",
      ["text.formatted@french@" + batch]:"{",
    }}}
  const restored = restoreDocuments(saved,screens,authored)
  assert.deepEqual(restored.tabs,[main])
  assert.deepEqual(restored.selection,{})
  assert.equal(restored.previewSize,"standard")
  assert.deepEqual(restored.numericDrafts,{[rows[0]]:{["text.formatted@french@" + batch]:"{"}})
})

test("long geometry expressions stay editable after reopening each scope", () => {
  const raw="1+".repeat(4096)
  const geometry={...authored,sharedDesigns:{box:{kind:"image",fields:{"layout.x":32},baseline:{"layout.x":0}}}}
  const recovered={[rows[0]]:{"layout.x":raw,["layout.x@"+batch]:raw},box:{"layout.x":raw}}
  const saved={numericDrafts:{...recovered,[rows[0]]:{...recovered[rows[0]],"layout.y":raw+"1"}}}
  assert.deepEqual(restoreDocuments(saved,screens,geometry).numericDrafts,recovered)
})

test("restore accepts HUD and menu cameras from the compiled catalogue and strips unknown fields", () => {
  const camera={zoom:null,panX:-130,panY:12,smartGuides:false}
  const context={HUD:camera,[main]:{...camera,extra:100},MENUPAGE_UNKNOWN:camera,
    MENUPAGE_OPTIONS:{...camera,zoom:"1"}}
  assert.deepEqual(restoreCameras(context),{HUD:camera,[main]:camera})
})

test("choice controls never restore numeric drafts and rejected colour strings remain editable", () => {
  const logo=main+"/image/vc_logo"
  const channel="text.color.draft.hex"
  const raw="#11111111 typo", group=channel+"@"+batch
  const controls={...authored, appearanceOriginals:Object.fromEntries(rows.map(id=>[id,{"text.color":[0,0,0,255]}])),
    originals:{[logo]:{"image.fit":0}},
    sharedDesigns:{wording:{kind:"button-caption",fields:{"text.color":[0,0,0,255],"image.fit":0},baseline:{}}}}
  const saved={numericDrafts:{[rows[0]]:{[group]:raw,[channel]:raw},[logo]:{"image.fit":"3x"},
    [main]:{"menu.borderPolicy":"2"},wording:{[channel]:raw,"image.fit":"3x"}}}
  const drafts=restoreDocuments(saved,screens,controls).numericDrafts
  assert.deepEqual(drafts,{[rows[0]]:{[group]:raw,[channel]:raw},wording:{[channel]:raw}})
})

test("an automatic window save retains unreadable preference bytes before publishing new values",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"studio-prefs-"))
  const filename=path.join(root,"studio-preferences.json"),store=preferencesFile(filename)
  const original=Buffer.concat([Buffer.from('{"recent":"'),Buffer.from([0xff]),Buffer.from('"}')])
  t.after(async()=>{
    for(const name of await fs.readdir(root))await fs.unlink(path.join(root,name))
    await fs.rmdir(root)
  })
  await fs.writeFile(filename,original)
  await assert.rejects(()=>store.read())
  await store.write('{"theme":"dark"}')
  await store.write('{"theme":"system"}')
  const copies=(await fs.readdir(root)).filter(name=>name!==path.basename(filename))
  assert.equal(copies.length,1)
  assert.deepEqual(await fs.readFile(path.join(root,copies[0])),original)
  assert.deepEqual(await store.read(),{theme:"system"})
  // A conflicting pre-existing recovery file is never replaced.
  await fs.writeFile(filename,original)
  const conflict=path.join(root,copies[0])
  await fs.writeFile(conflict,"other data")
  await assert.rejects(()=>store.read())
  await assert.rejects(()=>store.write("{}"))
  assert.deepEqual(await fs.readFile(filename),original)
  assert.equal(await fs.readFile(conflict,"utf8"),"other data")
  await fs.writeFile(filename,'{"tabs":')
  await assert.rejects(()=>store.read())
  await fs.writeFile(filename,'{"theme":"light"}')
  await assert.rejects(()=>store.write("{}"),/changed during recovery/)
  assert.deepEqual(await store.read(),{theme:"light"})
})

test("Outro and file-progress part selections, disclosures and paint drafts survive reopen", () => {
  const progress=Object.keys(require("../../resources/catalogue/standard-menu-text.json").fileMessages)
  const outro="MENUPAGE_OUTRO"
  const documents=[...screens,...[outro,...progress].map(id=>({id,name:id,entries:[]}))]
  for(const [screen,part,field] of [
    ...["image/vc_logo","side-fill/left","side-fill/right","image/outro"].map(part=>[outro,part,
      part.startsWith("side")?"sp.outro.sides":part==="image/outro"?"sp.loading.imageTint":null]),
    ...progress.flatMap(id=>[[id,"small-message","surface.color"],[id,"small-message/text",null]]),
  ]){
    const owner=screen+"/"+part
    const saved={tabs:[screen],active:screen,selection:{[screen]:owner},elementsExpanded:[screen],
      numericDrafts:{[owner]:{"core.name":"",...(field && {[field+".draft.hex"]:"#12"})}}}
    if(progress.includes(screen))saved.elementsExpanded.push(screen+"/small-message")
    const recovered=restoreDocuments(saved,documents,authored)
    assert.deepEqual(recovered.selection,saved.selection,owner)
    assert.deepEqual(recovered.elementsExpanded,saved.elementsExpanded,owner)
    assert.deepEqual(recovered.numericDrafts,saved.numericDrafts,owner)
  }
})
