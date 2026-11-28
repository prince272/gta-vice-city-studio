import fs from "node:fs"
import {createHash} from "node:crypto"
import test from "node:test"
import assert from "node:assert/strict"
import {navigationGraph,resolveDesignNavigationTarget,stoppedEntryOnArrival} from "../../src/core/navigation-graph.ts"
import {menuSourceOwners} from "../e2e/menu-source-owners.mjs"
import {hasStandardMenuPreview,isStandardRow,standardMenuRows,standardMenuTextRole} from "../../src/core/standard-menu-preview.ts"
import {PlacementMode} from "../../src/core/menu-placement.ts"
import {menuEntryTextRole,sourceFontRole} from "../../src/core/font-resources.ts"
const catalogue=new URL("../../resources/catalogue/",import.meta.url)
const menu=JSON.parse(fs.readFileSync(new URL("wasm-menus.json",catalogue)))
const digest=bytes=>createHash("sha256").update(bytes).digest("hex")
const {screens}=menu
test("Menu font provenance follows the compiled entry and the CFont source role",()=>{
  const entries=id=>screens.find(screen=>screen.id===id).entries
  const options=entries("MENUPAGE_START_MENU")
  assert.equal(options.length,3)
  const cases=[
    ...options.map(entry=>[entry,"row","Heading"]),
    [entries("MENUPAGE_EXIT")[0],"prompt","Standard"],
    ...entries("MENUPAGE_CHOOSE_LOAD_SLOT").filter(entry=>/^SAVESLOT_[1-8]$/.test(entry.saveSlot))
      .map(entry=>[entry,"saveRow","Standard"]),
  ]
  assert.equal(cases.length,12)
  for(const [entry,style,role] of cases){
    assert.equal(menuEntryTextRole(entry),style)
    assert.equal(sourceFontRole({id:entry.id,entry}),role)
  }
  assert.equal(sourceFontRole({id:"MENUPAGE_START_MENU/heading"}),"Heading")
  assert.equal(sourceFontRole({id:"HUD/zone",hudCaption:{}}),"Bank")
  assert.equal(sourceFontRole({id:"created",instance:{preset:"text"}}),undefined)
})
test("Every standard menu text owner has the role used by the stopped renderer",()=>{
  const expected={},dedicatedText={}
  for(const screen of screens){
    const {roles,partRoles}=menuSourceOwners(screen)
    assert.equal(hasStandardMenuPreview(screen),Object.keys(roles).length>0,screen.id)
    Object.assign(expected,roles)
    Object.assign(dedicatedText,partRoles)
  }
  const projection=JSON.parse(fs.readFileSync(new URL("standard-menu-text.json",catalogue)))
  assert.deepEqual(projection.owners,expected)
  assert.deepEqual(projection.conditionalCaptionKeys,{
    "MENUPAGE_CONTROLLER_PC/entry/0":{standardControls:"FET_STI",classicControls:"FET_CTI"},
    "MENUPAGE_KEYBOARD_CONTROLS/heading":{standardControls:"FET_STI",classicControls:"FET_CTI"},
    "MENUPAGE_EXIT/entry/0":{unloaded:"FEQ_SRW",loaded:"FEQ_SRE"},
    "MENUPAGE_LOAD_SLOT_CONFIRM/entry/0":{unloaded:"FES_LCG",loaded:"FESZ_QL"},
    "MENUPAGE_SAVE_OVERWRITE_CONFIRM/entry/0":{empty:"FESZ_QZ",occupied:"FESZ_QO",corrupt:"FESZ_QZ"},
    "MENUPAGE_SAVE_CUSTOM_WARNING/heading":{deleteFailed:"FES_DEL",saveFailed:"FET_SG"},
    "MENUPAGE_SAVE_CUSTOM_WARNING/entry/0":{deleteFailed:"FES_DEE",saveFailed:"FES_CMP"},
  })
  assert.deepEqual(projection.fileMessages,{MENUPAGE_LOADING_IN_PROGRESS:"FELD_WR",MENUPAGE_DELETING_IN_PROGRESS:"FEDL_WR",MENUPAGE_SAVING_IN_PROGRESS:"FESZ_WR"})
  assert.deepEqual(projection.normalColour,[255,150,225,255])
  assert.deepEqual(projection.statusPanelColour,[50,50,50,210])
  for(const [id,role] of Object.entries({...expected,...dedicatedText}))assert.equal(standardMenuTextRole(id),role)
  assert.equal(standardMenuTextRole("MENUPAGE_DISABLED/heading"),undefined)
})

test("Compiled rows with a nonzero X and omitted Y keep their original explicit pose",()=>{
  const poses={}
  for(const screen of screens){
    const rows=standardMenuRows(screen.entries)
    for(const [index,source] of screen.entries.entries()){
      if(!source.x || source.y!==0 || !isStandardRow(source.id))continue
      const row=rows[index]
      assert.equal(row.placement,PlacementMode.Explicit)
      assert.deepEqual(row.choices,[PlacementMode.Automatic,PlacementMode.Explicit])
      poses[row.id]=[row.x,row.y]
    }
  }
  assert.deepEqual(poses,{
    "MENUPAGE_DISPLAY_SETTINGS/entry/10":[320,328],
    "MENUPAGE_DISPLAY_SETTINGS/entry/11":[320,353],
    "MENUPAGE_CONTROLLER_PC/entry/3":[320,237],
    "MENUPAGE_CONTROLLER_PC/entry/4":[320,266],
    "MENUPAGE_MOUSE_CONTROLS/entry/4":[320,286],
    "MENUPAGE_GRAPHICS_SETTINGS/entry/10":[320,328],
    "MENUPAGE_GRAPHICS_SETTINGS/entry/11":[320,353],
  })
})

test("Explicit stock rows keep both coordinates until the user chooses Automatic",()=>{
  const {entries}=screens.find(screen=>screen.id==="MENUPAGE_MOUSE_CONTROLS")
  const predecessor=entries[3].id, adjusted=entries[4].id
  const fields={[predecessor]:{"layout.placement":PlacementMode.Explicit,"layout.x":150,"layout.y":130}}
  const pose=overrides=>{const {x,y}=standardMenuRows(entries,overrides)[4];return [x,y]}
  assert.deepEqual(pose(fields),[320,286])
  assert.deepEqual(pose({...fields,[adjusted]:{"layout.placement":PlacementMode.Automatic}}),[150,159])
  assert.throws(()=>pose({...fields,[adjusted]:{"layout.placement":2}}),/Choose Automatic or Explicit/)
})

const main="MENUPAGE_START_MENU",options="MENUPAGE_OPTIONS",pause="MENUPAGE_PAUSE_MENU",image=main+"/image/vc_logo"
const rows=new Map([[image,{screen:screens.find(s=>s.id===main),label:"Vice City Logo"}]])
test("Options reassigns compiled navigation rows without losing specialized Audio dispatch",()=>{
  const screen=screens.find(page=>page.id===options),entry=screen.entries[0]
  const row={id:entry.id,label:"Controls",screen,entry}
  const binding={"behavior.action":"MENUACTION_CHANGEMENU","behavior.trigger":"activate","behavior.target":"MENUPAGE_GRAPHICS_SETTINGS"}
  const graph=navigationGraph(screens,new Map([[entry.id,row]]),{}, {[entry.id]:binding})
  assert.deepEqual(graph.edges.filter(edge=>edge.owner===entry.id).map(edge=>edge.target),[binding["behavior.target"]])
  assert.equal(resolveDesignNavigationTarget(screens,row,binding).screen.id,binding["behavior.target"])
  assert.equal(stoppedEntryOnArrival(screen,binding["behavior.target"],true,{[entry.id]:binding}),entry.id)
  assert.ok(graph.edges.some(edge=>edge.owner===screen.entries[1].id && edge.condition==="Audio provider available"))
  const cleared=navigationGraph(screens,new Map([[entry.id,row]]),{}, {[entry.id]:{"behavior.action":null}})
  assert.ok(!cleared.edges.some(edge=>edge.owner===entry.id))
})
test("Compiled menu routes, conditional Back, and authored target identity",()=>{
  const graph=navigationGraph(screens,rows)
  assert.equal(graph.nodes.length,41);assert.equal(graph.edges.length,129)
  assert.equal(new Set(graph.edges.map(e=>e.id)).size,graph.edges.length)
  for(const s of screens)for(const row of s.entries){
   const edges=graph.edges.filter(e=>e.owner===row.id)
   if(["MENUACTION_CHANGEMENU","MENUACTION_YES","MENUACTION_NO"].includes(row.action))assert.deepEqual(edges.map(e=>e.target),[row.target])
   else if(["MENUACTION_LABEL","MENUACTION_RADARMODE","MENUACTION_GETKEY","MENUACTION_BRIGHTNESS"].includes(row.action))assert.deepEqual(edges,[])
   if(row.action==="MENUACTION_CHECKSAVE")assert.equal(edges.length,1)
  }
  assert.deepEqual(graph.edges.filter(e=>e.owner===options+"/back").map(e=>[e.target,e.gameState]),[[main,"unloaded"],[pause,"loaded"]])
  assert.ok(!graph.nodes.find(s=>s.id===pause).roots.includes(main))
  assert.ok(!graph.nodes.find(s=>s.id===main).roots.includes(pause))
  for(const id of [main,pause,"MENUPAGE_CHOOSE_SAVE_SLOT","MENUPAGE_SAVE_CHEAT_WARNING"]){
    assert.equal(graph.nodes.find(screen=>screen.id===id).rootDistance,0)
  }
  for(const id of [options,"MENUPAGE_MAP","MENUPAGE_NEW_GAME","MENUPAGE_EXIT"]){
    assert.equal(graph.nodes.find(screen=>screen.id===id).rootDistance,1)
  }
  const cpp=fs.readFileSync("engine/revc/src/core/Frontend.cpp")
  const provenance=JSON.parse(fs.readFileSync("docs/local-state/catalogue-build.json"))
  assert.equal(digest(cpp),provenance.dispatcher)
  assert.equal(digest(fs.readFileSync("engine/revc/src/core/MenuScreensCustom.cpp")),provenance.table)
  assert.equal(digest(fs.readFileSync("out/game-builds/wasm-release/compile_commands.json")),provenance.flags)
  for(const [key,file] of Object.entries({output:"wasm-menus.json",navigationProfile:"menu-navigation-profile.json",
    menuCommands:"menu-commands.json",standardMenuText:"standard-menu-text.json"})){
    assert.equal(digest(fs.readFileSync(new URL(file,catalogue))),provenance[key],file)
  }
  const source=cpp.toString("utf8").split(/\r?\n/)
  for(const e of graph.edges){
   const line=source[e.dispatchLine-1]
   assert.ok(e.kind==="back"?line.includes("m_PreviousPage"):line.includes("SwitchToNewScreen"),e.id+" "+e.dispatchLine+" "+line)
  }
  const linked=navigationGraph(screens,rows,{[options]:{"core.name":"Preferences"}},{[image]:{"behavior.action":"MENUACTION_CHANGEMENU","behavior.trigger":"activate","behavior.target":options}})
  assert.equal(linked.nodes.find(n=>n.id===options).label,"Preferences")
  assert.equal(linked.edges.find(e=>e.owner===image).target,options)
  const missing=navigationGraph(screens.filter(s=>s.id!==options),rows)
  assert.ok(missing.notices.some(n=>n.owner===main+"/entry/1" && n.sourceLine===673))
  assert.ok(!missing.edges.some(e=>e.target===options))
})

test("Effective runtime permissions, parent conditions and incompatible saved targets",()=>{
  const id=main+"/entry/1",parent=main+"/group",screen=screens.find(s=>s.id===main)
  const owners=new Map([...rows,[id,{id,label:"Options",parent,screen}],[parent,{id:parent,label:"Group",screen}]])
  const state={originals:{},overrides:{},interactionOriginals:{[parent]:{"runtime.condition":"menu.settled"}},interactionOverrides:{}}
  const edge=()=>navigationGraph(screens,owners,{},undefined,state).edges.find(edge=>edge.owner===id)
  assert.equal(edge().condition,"Menu settled")
  state.overrides[id]={"editor.visible":0,"focus.eligible":0}
  assert.equal(edge().unavailable,undefined)
  state.overrides[parent]={"runtime.visible":0}
  assert.equal(edge().unavailable,"Group is hidden in the game")
  state.overrides[parent]={}
  state.overrides[id]["runtime.enabled"]=0
  assert.equal(edge().unavailable,"Options is disabled")
  state.overrides[id]["runtime.enabled"]=1
  state.interactionOverrides[parent]={"runtime.condition":null}
  assert.equal(edge().unavailable,undefined)
  assert.equal(edge().condition,undefined)
  const bad=navigationGraph(screens,owners,{},{
    [image]:{"behavior.action":"MENUACTION_CHANGEMENU","behavior.trigger":"activate","behavior.target":pause}
  })
  assert.ok(bad.notices.find(n=>n.owner===image))
  assert.ok(!bad.edges.some(e=>e.owner===image))
})

test("A stock Button has one effective route across target, command, clear and Reset",()=>{
  const screen=screens.find(item=>item.id===main)
  const entry=screen.entries.find(item=>item.target===options)
  const row={id:entry.id,entry,screen,label:"Options"}
  const owners=new Map([[row.id,row]])
  const edited={"behavior.action":"MENUACTION_CHANGEMENU","behavior.trigger":"activate","behavior.target":"MENUPAGE_EXIT"}
  for(const [binding,target] of [[edited,"MENUPAGE_EXIT"],[{"behavior.action":null},undefined],
    [{"behavior.action":"MENUACTION_LEGENDS","behavior.trigger":"activate"},undefined],[undefined,options]]){
    const bindings=binding?{[row.id]:binding}:{}
    const graph=navigationGraph(screens,owners,{},bindings,undefined,()=>"Wording")
    const routes=graph.edges.filter(edge=>edge.owner===row.id)
    assert.deepEqual(routes.map(edge=>edge.target),target?[target]:[])
    assert.equal(resolveDesignNavigationTarget(screens,row,binding).screen?.id,target)
    if(target)assert.equal(routes[0].caption,"Wording")
  }
})

test("Design opens only an unambiguous registered source or authored destination",()=>{
  function row(id,slot){
    const screen=screens.find(s=>s.id===id),entry=screen.entries.find(e=>e.slot===slot)
    return {id:entry.id,screen,entry}
  }
  const resolve=(id,slot)=>resolveDesignNavigationTarget(screens,row(id,slot))
  for(const [screen,slot,target] of [[main,0,"MENUPAGE_NEW_GAME"],[options,4,"MENUPAGE_SKIN_SELECT"],[main,1,options]]){
    const result=resolve(screen,slot)
    assert.equal(result.status,"ready");assert.equal(result.screen.id,target);assert.ok(result.sourceLine && result.dispatchLine)
  }
  assert.match(resolve(options,5).reason,/Back depends/)
  assert.match(resolve(options,1).reason,/Audio provider available/)
  assert.match(resolve("MENUPAGE_NEW_GAME",0).reason,/game is loaded/)
  const action=id=>screens.flatMap(screen=>screen.entries.filter(entry=>entry.action===id).map(entry=>({screen,entry,id:entry.id})))[0]
  assert.equal(resolveDesignNavigationTarget(screens,action("MENUACTION_BRIGHTNESS")).status,"none")
  assert.equal(resolveDesignNavigationTarget(screens,action("MENUACTION_CANCELGAME")).status,"unavailable")
  const stale=row(main,1)
  assert.equal(resolveDesignNavigationTarget(screens,{...stale,entry:{...stale.entry,target:pause}}).status,"unavailable")
  assert.equal(resolveDesignNavigationTarget(screens.filter(s=>s.id!==options),stale).status,"unavailable")
  const visual={id:image,screen:screens.find(s=>s.id===main)}
  const binding={"behavior.action":"MENUACTION_CHANGEMENU","behavior.trigger":"activate","behavior.target":options}
  assert.equal(resolveDesignNavigationTarget(screens,visual,binding).screen.id,options)
  assert.equal(resolveDesignNavigationTarget(screens,visual,{...binding,"behavior.target":pause}).status,"unavailable")
})

test("Visual commands come from compiled Select handlers and create no navigation edge",()=>{
  const commands=JSON.parse(fs.readFileSync(new URL("menu-commands.json",catalogue)))
  assert.equal(Object.keys(commands).length,2)
  const cpp=fs.readFileSync("engine/revc/src/core/Frontend.cpp","utf8").split(/\r?\n/)
  const visual={id:image,label:"Vice City Logo",screen:screens.find(screen=>screen.id===main)}
  for(const [id,command] of Object.entries(commands)){
    assert.match(cpp[command.dispatchLine-1],new RegExp("case "+id+":"))
    assert.ok(cpp[command.dispatchLine].includes(command.preference+" = !"+command.preference))
    assert.equal(command.savesSettings,cpp[command.dispatchLine+1].includes("SaveSettings()"))
    for(const owner of command.sourceOwners){
      const row=screens.flatMap(screen=>screen.entries).find(entry=>entry.id===owner)
      assert.equal(row.action,id);assert.equal(row.actionValue,command.actionValue)
    }
    const binding={"behavior.action":id,"behavior.trigger":command.trigger}
    assert.equal(resolveDesignNavigationTarget(screens,visual,binding).status,"none")
    const graph=navigationGraph(screens,new Map([[image,visual]]),{},{[image]:binding})
    assert.ok(!graph.edges.some(edge=>edge.owner===image))
    assert.ok(!graph.notices.some(notice=>notice.owner===image))
  }
})

test("Control bindings guard Back and loading reports its compiled game handoffs",()=>{
  const graph=navigationGraph(screens,new Map())
  const keyboard="MENUPAGE_KEYBOARD_CONTROLS",loading="MENUPAGE_LOADING_IN_PROGRESS"
  const back=graph.edges.find(edge=>edge.owner===keyboard+"/back")
  assert.equal(back.target,"MENUPAGE_CONTROLLER_PC")
  assert.equal(back.condition,"All required controls have a key binding")
  assert.equal(back.unavailable,undefined,"The stopped graph cannot know the runtime key bindings")
  assert.ok(!graph.edges.some(edge=>edge.source!==keyboard && edge.condition===back.condition))
  const exits=graph.notices.filter(notice=>notice.screen===loading && notice.action==="ProcessFileActions")
  const profile=JSON.parse(fs.readFileSync(new URL("menu-navigation-profile.json",catalogue)))
  assert.equal(exits.length,profile.features.MISSION_REPLAY?3:1)
  const valid=exits.find(notice=>notice.message==="Valid save data requests loading the selected game.")
  assert.ok(valid,"Valid data hands control to the game instead of opening a screen")
  const invalid=graph.edges.filter(edge=>edge.owner===loading+"/process-file-actions")
  assert.deepEqual(invalid.map(edge=>[edge.target,edge.condition]),[["MENUPAGE_NEW_GAME","Invalid save data"]])
  const source=fs.readFileSync("engine/revc/src/core/Frontend.cpp","utf8").split(/\r?\n/)
  assert.match(source[back.conditionLine-1],/if \(m_NoEmptyBinding\)/)
  assert.match(source[valid.dispatchLine-1],/m_bWantToLoad = true/)
  if(profile.features.MISSION_REPLAY){
    assert.match(source[exits.find(n=>n.message.startsWith("Skipping a mission")).dispatchLine-1],/RequestFrontEndShutDown/)
    assert.match(source[exits.find(n=>n.message.startsWith("A pending mission retry")).dispatchLine-1],/RetryMission/)
  }
})
