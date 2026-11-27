const propertyCatalogue = require("../../../resources/catalogue/main-menu-fields.json")
const elementPresets = require("../../../resources/catalogue/element-presets.json")
const mainMenuParts = require("../../../resources/catalogue/main-menu-parts.json")
const hudBank = require("../../../resources/catalogue/hud-bank-captions.json")
const standardText = require("../../../resources/catalogue/standard-menu-text.json")
const briefsLayout = require("../../../resources/catalogue/briefs-layout.json")
const statisticsLayout = require("../../../resources/catalogue/statistics-layout.json")
const slotLayout = require("../../../resources/catalogue/file-slot-layout.json")
const skinLayout = require("../../../resources/catalogue/skin-setup.json")
const mapLayout = require("../../../resources/catalogue/game-map.json")
const keyboardLayout = require("../../../resources/catalogue/keyboard-controls.json")
const audioLayout = require("../../../resources/catalogue/audio-settings.json")
const settingBars = require("../../../resources/catalogue/setting-bars.json")
const { owners: frontendImageOwners } = require("../../../resources/catalogue/frontend-image-resources.json")
const menuAppearance = require("../../../resources/catalogue/main-menu-appearance.json")
const previewSizes = require("../../../resources/catalogue/preview-sizes.json")
const {draftSelection} = require("../../core/workspace-drafts.ts")
const {supportsLayoutExpression,geometryDraftLimit} = require("../../core/number-format.ts")
const {outroScreen,outroParts,outroPaintProperty} = require("../../core/outro-stage.ts")
const {fileProgressParts,ordinaryScreenSpecs,isStandardRow} = require("../../core/standard-menu-preview.ts")
const {ordinaryHighlightParts,highlightParents,radioDrawables} = require("../../core/standard-menu-parts.ts")
const {guideViewOptions,validDrawingGuides}=require("../../core/drawing-guides.ts")

const numberDraftLimit=field=>supportsLayoutExpression(field)?geometryDraftLimit:128
const colourDraftLimit=8192
const cameraScreens=new Set([...require("../../../resources/catalogue/wasm-menus.json").screens,hudBank.screen].map(screen=>screen.id))
const presetPropertyFields=Object.fromEntries(Object.entries(elementPresets).map(([preset,{defaults}])=>[preset,
  Object.keys(propertyCatalogue["MENUPAGE_START_MENU/entry/0"]).filter(field=>Object.hasOwn(defaults,field))]))
const choiceFields=new Set([...Object.keys(menuAppearance.button.options),...Object.keys(menuAppearance.interaction.numbers)])
function indexChoices(table){
  for(const [key,spec] of Object.entries(table)){
    if(!spec || typeof spec!=="object" || Array.isArray(spec))continue
    if(Array.isArray(spec.choices))choiceFields.add(key)
    else indexChoices(spec)
  }
}
indexChoices(propertyCatalogue)
indexChoices(menuAppearance)
indexChoices(settingBars.fields)
function isChoice(field){
  return choiceFields.has(field) || choiceFields.has(field.match(/^state\.[^.]+\.(.+)$/)?.[1])
}

function validCamera(view) {
  return view && guideViewOptions.every(key=>view[key]===undefined || typeof view[key]==="boolean") &&
    (view.tool===undefined || view.tool==="selection" || view.tool==="pan") &&
    (view.drawingGuides===undefined || validDrawingGuides(view.drawingGuides)) &&
    (view.zoom===null || Number.isFinite(view.zoom) && view.zoom>=0.125 && view.zoom<=8) &&
    ["panX","panY"].every(key=>Number.isFinite(view[key]) && Math.abs(view[key])<=100000)
}
function cameraValues(view){
  const result={zoom:view.zoom,panX:view.panX,panY:view.panY}
  if(view.tool!==undefined)result.tool=view.tool
  for(const key of guideViewOptions)if(view[key]!==undefined)result[key]=view[key]
  if(view.drawingGuides)result.drawingGuides=view.drawingGuides.map(({id,axis,position,locked})=>({id,axis,position,locked}))
  return result
}
function restoreCameras(views){
  return Object.fromEntries(Object.entries(views??{}).filter(([id,view])=>cameraScreens.has(id) && validCamera(view))
    .map(([id,view])=>[id,cameraValues(view)]))
}

function captionDraftField(key, shared=false){
  const split=key.indexOf("@")
  if(split===-1)return !shared && ["text.literal","text.formatted","text.fallback","text.key"].includes(key)
  const field=key.slice(0,split),language=key.slice(split+1)
  // Locale IDs come from Windows dictionary stems. Keep an unavailable
  // dictionary's draft so reconnecting the file can recover the text.
  return (field==="text.literal" || field==="text.formatted" || shared && field==="text.fallback") &&
    language.length>0 && language.length<=502 && !/[<>:"/\\|?*\p{Cc}\p{Cs}]/u.test(language)
}

function restoreDocuments(saved, screens, authored) {
  const {instances,sharedDesigns}=authored
  const ids=new Set(screens.map(screen=>screen.id))
  const tabs=Array.isArray(saved?.tabs) ? [...new Set(saved.tabs.filter(id=>ids.has(id)))] : ["MENUPAGE_START_MENU"]
  const active=tabs.includes(saved?.active) ? saved.active : tabs[0] || ""
  const tabScrollLeft=tabs.length && Number.isFinite(saved?.tabScrollLeft) && saved.tabScrollLeft>0 ? saved.tabScrollLeft : 0
  const inspectingScreen=!!active && saved?.inspectingScreen===true
  const selection={}
  const containerOwners=new Set(Object.keys(instances).filter(id=>instances[id].preset==="container"))
  const branches=new Set([...ids,...containerOwners]),partOwners=new Set()
  for(const screen of screens){
    const parts=screen.id==="MENUPAGE_START_MENU"?mainMenuParts:screen.id===outroScreen?outroParts:
      [...fileProgressParts(screen.id),...ordinaryHighlightParts(screen.id)]
    for(const part of parts){
      partOwners.add(screen.id+"/"+part.path)
      if(part.parent)branches.add(screen.id+"/"+part.parent)
    }
    const id=saved?.selection?.[screen.id]
    if(typeof id!=="string" || authored.hierarchy?.removed?.includes(id))continue
    if(id===screen.id || (instances[id]?.screen??instances[id]?.parent)===screen.id || screen.entries.some(entry=>entry.id===id) ||
       (id===screen.id+"/heading" && standardText.owners[id]==="heading") ||
       parts.some(part=>id===screen.id+"/"+part.path) ||
       (screen.id===hudBank.screen.id && Object.hasOwn(hudBank.owners,id))) selection[screen.id]=id
  }
  for(const screen of screens){
    const [group,layout]=screen.name.split(" / ")
    if(layout) branches.add("workflow/"+group)
  }
  const elementsExpanded=Array.isArray(saved?.elementsExpanded) ?
    [...new Set(saved.elementsExpanded.filter(id=>branches.has(id)))] : ["MENUPAGE_START_MENU"]
  const savedDrafts=saved?.numericDrafts??{}
  const numericDrafts={}
  const layoutOwners=new Set([...Object.keys(instances),...Object.keys(propertyCatalogue).filter(id=>
    Object.hasOwn(propertyCatalogue[id],"layout.x"))])
  const containerDraftFields=new Set(["layout.gap","layout.gridColumns","layout.rowGap","layout.columnGap",
    "layout.paddingHorizontal","layout.paddingVertical"])
  const paddingSides=Object.keys(propertyCatalogue["MENUPAGE_START_MENU/entry/0"]).filter(field=>field.startsWith("layout.padding"))
  const marginFields=Object.keys(menuAppearance.containerLayout.child).filter(field=>field.startsWith("layout.margin"))
  const menuOwners=new Set([...layoutOwners,...mainMenuParts.map(part=>"MENUPAGE_START_MENU/"+part.path),
    ...Array.from(partOwners).filter(id=>highlightParents.has(id) || radioDrawables.has(id))])
  const radioOwner=audioLayout.screen+"/entry/6"
  const stations=new Set(audioLayout.radio.textures.map(texture=>radioOwner+"/"+texture).filter(id=>partOwners.has(id)))
  const validOwners=(ids,supported)=>Array.isArray(ids) && ids.length>1 && ids.length<=supported.size &&
    ids.every(id=>supported.has(id)) && new Set(ids).size===ids.length
  const captionMetrics=["text.size","text.scaleX","text.scaleY","text.charSpace","text.lineHeight","text.lineSpace","text.slant","text.slantRefX","text.slantRefY",
    "text.wrapLeftPath","text.wrapCenter","text.wrapRightPath"]
  const captions=screens.find(screen=>screen.id==="MENUPAGE_START_MENU")
  const captionOwners=new Set(captions?[captions.id+"/heading",...captions.entries.map(entry=>entry.id),
    ...Object.keys(instances).filter(id=>["TextElement","ButtonElement"].includes(elementPresets[instances[id].preset].type))]:[])
  const headingOwners=new Set([...captionOwners].filter(id=>id===captions.id+"/heading" || instances[id]?.source===captions.id+"/heading"))
  const buttonOwners=new Set([...captionOwners].filter(id=>!headingOwners.has(id) && (!instances[id] || elementPresets[instances[id].preset].type==="ButtonElement")))
  const effectNumbers=["text.shadowOffset","text.outlineWidth"]
  const passNumbers=["header.passX","header.passY"]
  const effectColours=Object.keys(menuAppearance.heading.captionColours)
  const stateColours=effectColours.flatMap(field=>menuAppearance.states.map(({id})=>`state.${id}.${field}`))
  const visualKind=owner=>owner==="MENUPAGE_START_MENU/image/vc_logo" || instances[owner]?.preset==="image"?"image":
    owner==="MENUPAGE_START_MENU/heading" || instances[owner]?.preset==="text"?"caption":undefined
  function visualField(owner,field){
    const kind=visualKind(owner)
    return kind && menuAppearance.interactiveVisualFields[kind].includes(field)
  }
  function draftColour(field){
    return field.match(/^(.+)\.draft\.(hex|red|green|blue|alpha)$/)?.[1]
  }
  function registeredDraft(owner,key){
    const colour=draftColour(key),field=colour??key
    if(stations.has(owner))return colour?["image.tint","state.selected.image.tint"].includes(field):
      Object.hasOwn(audioLayout.radio.stationLayout,field) || field==="transform.rotation"
    const scoped=field.match(/^state\.([^.]+)\.(.+)$/)
    const base=scoped?scoped[2]:field
    if(scoped && (!menuAppearance.states.some(state=>state.id===scoped[1]) ||
        !(buttonOwners.has(owner) && (menuAppearance.button.stateFields.includes(base) || base==="text.size") || visualField(owner,base))))return false
    const value=(colour?authored.appearanceOriginals:authored.originals)?.[owner]?.[base]
    return colour?Array.isArray(value) && value.length===4:typeof value==="number"
  }
  const sourceTextOwners=Object.keys(standardText.owners).filter(owner=>ids.has(owner.split("/")[0]))
  const nameOwners=new Set([...ids,...screens.flatMap(screen=>screen.entries.map(entry=>entry.id)),...menuOwners,
    ...partOwners,...sourceTextOwners,...Object.keys(hudBank.owners),...Object.keys(sharedDesigns)])
  for(const owner of nameOwners){
    const name=savedDrafts[owner]?.["core.name"]
    if(typeof name==="string")(numericDrafts[owner]??={})["core.name"]=name
  }
  for(const [owner,fields] of Object.entries(savedDrafts)){
    if(stations.has(owner) && fields && typeof fields==="object"){
      for(const [key,text] of Object.entries(fields)){
        const selection=draftSelection(key),field=selection?.field??key
        const palette=field.match(/^selectionColour\.(normal|selected)\.([0-9a-f]{8})\.draft\.(hex|red|green|blue|alpha)$/)
        const colourMatches=palette && (selection?.ids??[owner]).some(id=>
          Object.values(authored.selectionPaints?.[id]?.[palette[1]]??{}).some(value=>
            value.map(channel=>channel.toString(16).padStart(2,"0")).join("")===palette[2]))
        if(typeof text!=="string" || text.length>(draftColour(field)?colourDraftLimit:numberDraftLimit(field)) ||
            !(colourMatches || registeredDraft(owner,field)))continue
        if(!selection || selection.ids[0]===owner && validOwners(selection.ids,stations))
          (numericDrafts[owner]??={})[key]=text
      }
      continue
    }
    if(!menuOwners.has(owner) || !fields || typeof fields!=="object")continue
    for(const [key,text] of Object.entries(fields)){
      const group=draftSelection(key)
      if(typeof text!=="string")continue
      if(group && captionDraftField(group.field)){
        if(text.length<=8192 && group.ids[0]===owner && validOwners(group.ids,captionOwners) &&
            group.ids.every(id=>!authored.hierarchy?.removed?.includes(id)))
          (numericDrafts[owner]??={})[key]=text
        continue
      }
      if(isChoice(group?.field??key) || text.length>(draftColour(group?.field??key)?colourDraftLimit:numberDraftLimit(group?.field??key)))continue
      if(!group){
        if(registeredDraft(owner,key))(numericDrafts[owner]??={})[key]=text
        continue
      }
      const {field,ids}=group
      const colour=draftColour(field)
      const supported=passNumbers.includes(field) || colour==="header.passColor"?headingOwners:
        effectColours.includes(colour) || effectNumbers.includes(field)?captionOwners:
        containerDraftFields.has(field)?containerOwners:marginFields.includes(field)?layoutOwners:captionMetrics.includes(field)?captionOwners:
        /^(?:layout\.(?:x|y|width|height|(?:min|max)(?:Width|Height)|padding(?:Left|Top|Right|Bottom))|input\.inset(?:Left|Top|Right|Bottom)|transform\.rotation)$/.test(field)?menuOwners:null
      const palette=field.match(/^selectionColour\.(normal|selected|hovered|focused|pressed|disabled)\.([0-9a-f]{8})\.draft\.(hex|red|green|blue|alpha)$/)
      if(palette){
        if(ids[0]===owner && ids.every(id=>menuOwners.has(id)) &&
            ids.some(id=>Object.values(authored.selectionPaints?.[id]?.[palette[1]]??{}).some(colour=>
              colour.map(channel=>channel.toString(16).padStart(2,"0")).join("")===palette[2])))
          (numericDrafts[owner]??={})[key]=text
        continue
      }
      if(validOwners(ids,supported??menuOwners) && (supported || ids.every(id=>registeredDraft(id,field))) && ids[0]===owner)
        (numericDrafts[owner]??={})[key]=text
    }
  }
  const batch=saved?.selectionBatch
  const activeMenuOwners=new Set([...menuOwners,...stations].filter(id=>id.startsWith(active+"/") || (instances[id]?.screen??instances[id]?.parent)===active))
  const selectionBatch=!inspectingScreen && validOwners(batch?.ids,activeMenuOwners) && batch.ids.includes(batch.primary) &&
    selection[active]===batch.primary?{primary:batch.primary,ids:batch.ids}:undefined
  function restoreNumberDrafts(element,fields){
    const drafts=savedDrafts[element]
    if(!drafts)return
    for(const field of fields){
      const text=drafts[field]
      if(typeof text==="string" && !isChoice(field) && text.length<=numberDraftLimit(field)) (numericDrafts[element]??={})[field]=text
    }
  }
  // Keep the source, instance and HUD restoration order for draft recovery.
  for(const [element,specs] of Object.entries(propertyCatalogue)){
    if(savedDrafts[element])restoreNumberDrafts(element,Object.keys(specs))
  }
  for(const [element,item] of Object.entries(instances)){
    if(savedDrafts[element])restoreNumberDrafts(element,presetPropertyFields[item.preset])
  }
  for(const element of Object.keys(hudBank.owners))restoreNumberDrafts(element,["text.size"])
  for(const element of layoutOwners)restoreNumberDrafts(element,marginFields)
  if(partOwners.has(radioOwner+"/"+audioLayout.radio.textures[0])){
    restoreNumberDrafts(radioOwner,Object.keys(audioLayout.radio.fields))
    restoreColourDrafts(radioOwner,Object.keys(audioLayout.radio.colours))
  }
  if(partOwners.has(briefsLayout.owner))restoreNumberDrafts(briefsLayout.owner,Object.keys(briefsLayout.fields))
  if(partOwners.has(skinLayout.list)){
    restoreNumberDrafts(skinLayout.list,Object.keys(skinLayout.fields))
    restoreNumberDrafts(skinLayout.preview,Object.keys(skinLayout.camera).filter(key=>key!=="sp.skin.preview.clip"))
    for(const [key,spec] of Object.entries(skinLayout.colours)){
      restoreColourDrafts(skinLayout.screen+"/"+spec.owner,[key])
    }
  }
  if(partOwners.has(statisticsLayout.owner)){
    restoreNumberDrafts(statisticsLayout.owner,Object.keys(statisticsLayout.fields))
    restoreColourDrafts(statisticsLayout.owner+"/background",["surface.color"])
  }
  function restoreMapDrafts(owner,part){
    const specs=mapLayout.fields[part]
    restoreNumberDrafts(owner,Object.keys(specs).filter(key=>!specs[key].choices))
    restoreColourDrafts(owner,Object.keys(mapLayout.colours).filter(key=>mapLayout.colours[key].owner===part))
  }
  for(const part of Object.keys(mapLayout.fields)){
    const owner=mapLayout.screen+"/"+part
    if(partOwners.has(owner))restoreMapDrafts(owner,part)
  }
  if(partOwners.has(keyboardLayout.owner)){
    restoreNumberDrafts(keyboardLayout.owner,Object.keys(keyboardLayout.fields))
    restoreColourDrafts(keyboardLayout.owner,Object.keys(keyboardLayout.colours))
    for(const part of keyboardLayout.parts){
      if(part.face==="binding-cell")restoreColourDrafts(keyboardLayout.screen+"/"+part.path,["state.selected.text.color","state.disabled.text.color"])
    }
  }
  for(const element of containerOwners)restoreNumberDrafts(element,containerDraftFields)
  for(const [design,definition] of Object.entries(sharedDesigns)){
    if(!savedDrafts[design])continue
    if(Object.hasOwn(mapLayout.styles,definition.kind))restoreMapDrafts(design,mapLayout.styles[definition.kind])
    if(definition.kind==="caption" && (authored.sharedLinks?.[mapLayout.screen+"/map/legend/heading"]===design ||
        Object.keys({...definition.baseline,...definition.fields}).some(key=>Object.hasOwn(mapLayout.fields["map/legend/heading"],key))))
      restoreMapDrafts(design,"map/legend/heading")
    if(definition.kind==="radio-station"){
      restoreNumberDrafts(design,[...Object.keys(audioLayout.radio.stationLayout),"transform.rotation"])
      restoreColourDrafts(design,["image.tint","state.selected.image.tint"])
    }
    if(definition.kind==="caption" && (authored.sharedLinks?.[radioOwner]===design ||
       Object.keys({...definition.baseline,...definition.fields}).some(key=>key.startsWith("sp.radio.")))){
      restoreNumberDrafts(design,Object.keys(audioLayout.radio.fields))
      restoreColourDrafts(design,Object.keys(audioLayout.radio.colours))
    }
    if(definition.kind==="key-binding-table"){
      restoreNumberDrafts(design,Object.keys(keyboardLayout.fields))
      restoreColourDrafts(design,Object.keys(keyboardLayout.colours))
    }
    const skinOwner={"skin-list":skinLayout.list,"skin-scrollbar":skinLayout.list+"/scrollbar","player-preview":skinLayout.preview}[definition.kind]
    if(skinOwner){
      const fields=skinOwner===skinLayout.list?skinLayout.fields:skinOwner===skinLayout.preview?skinLayout.camera:{}
      restoreNumberDrafts(design,Object.keys(fields).filter(key=>key!=="sp.skin.preview.clip"))
      restoreColourDrafts(design,Object.keys(skinLayout.colours).filter(key=>skinLayout.screen+"/"+skinLayout.colours[key].owner===skinOwner))
    }
    if(definition.kind==="slider"){
      restoreNumberDrafts(design,Object.keys(settingBars.fields).filter(key=>!settingBars.fields[key].choices))
      restoreColourDrafts(design,Object.keys(settingBars.colours))
    }
    for(const [sample,colours] of Object.entries(authored.sharedPaints?.[design]??{})){
      const fields=Object.values(colours).map(value=>"selectionColour."+sample+"."+value.map(v=>v.toString(16).padStart(2,"0")).join(""))
      restoreColourDrafts(design,fields)
    }
    const examples=Object.keys(authored.sharedLinks??{}).filter(id=>authored.sharedLinks[id]===design)
    if(definition.source)examples.push(definition.source)
    for(const [key,text] of Object.entries(saved?.numericDrafts?.[design]??{})){
      const colour=draftColour(key),field=colour??key
      const value=definition.fields[field]??definition.baseline[field]
      const registered=colour?Array.isArray(value) && value.length===4:typeof value==="number"
      if(!isChoice(field) && typeof text==="string" && text.length<=(colour?colourDraftLimit:numberDraftLimit(field)) && (registered || examples.some(id=>registeredDraft(id,key))))
        (numericDrafts[design]??={})[key]=text
    }
    if(definition.kind==="container")restoreNumberDrafts(design,[...containerDraftFields,...paddingSides])
    if(definition.kind==="image" || definition.kind==="caption"){
      const fields=menuAppearance.interactiveVisualFields[definition.kind]
      for(const state of menuAppearance.states){
        restoreNumberDrafts(design,[`state.${state.id}.surface.opacity`])
        restoreColourDrafts(design,fields.filter(base=>base!=="surface.opacity").map(base=>`state.${state.id}.${base}`))
      }
    }
    if(definition.kind==="caption" || definition.kind==="button-caption"){
      restoreCaptionDrafts(design,"",true)
      if(definition.kind==="caption" && (Object.hasOwn(definition.fields,"value.gap") || Object.hasOwn(definition.baseline,"value.gap") ||
          Object.entries(authored.sharedLinks??{}).some(([owner,link])=>link===design && Object.hasOwn(authored.originals?.[owner]??{},"value.gap"))))
        restoreNumberDrafts(design,["value.gap"])
      if(definition.kind==="caption" && saved?.numericDrafts?.[design]?.["toggle.presentation"]==="3" &&
         (Object.hasOwn(definition.fields,"toggle.presentation") || Object.hasOwn(definition.baseline,"toggle.presentation") ||
          Object.entries(authored.sharedLinks??{}).some(([owner,link])=>link===design && Object.hasOwn(authored.originals?.[owner]??{},"toggle.presentation"))))
        (numericDrafts[design]??={})["toggle.presentation"]="3"
      restoreNumberDrafts(design,[...captionMetrics,...effectNumbers])
      restoreColourDrafts(design,effectColours)
      if(definition.kind==="button-caption")restoreColourDrafts(design,stateColours)
      if(definition.kind==="caption"){
        restoreNumberDrafts(design,passNumbers)
        restoreColourDrafts(design,["header.passColor"])
      }
      if(definition.kind==="button-caption")restoreNumberDrafts(design,menuAppearance.states.map(({id})=>`state.${id}.text.size`))
    }
  }
  function restoreColourDrafts(element,fields){
    const drafts=savedDrafts[element]
    if(!drafts)return
    for(const field of fields){
      for(const channel of ["hex","red","green","blue","alpha"]){
        const key=`${field}.draft.${channel}`
        const text=drafts[key]
        if(typeof text==="string" && text.length<=colourDraftLimit) (numericDrafts[element]??={})[key]=text
      }
    }
  }
  for(const screen of screens){
    const layout=ordinaryScreenSpecs(screen.id)
    if(layout)restoreNumberDrafts(screen.id,Object.keys(layout).filter(key=>!layout[key].choices))
    for(const row of screen.entries)if(isStandardRow(row.id))restoreNumberDrafts(row.id,["layout.x","layout.y"])
  }
  for(const part of partOwners){
    if(settingBars.owners.includes(part)){
      restoreNumberDrafts(part,Object.keys(settingBars.fields).filter(key=>!settingBars.fields[key].choices))
      restoreColourDrafts(part,Object.keys(settingBars.colours))
    }
    if(part.endsWith("/slot-panel") && slotLayout.screens.includes(part.split("/")[0])){
      restoreNumberDrafts(part,Object.keys(slotLayout.fields))
      restoreColourDrafts(part,["surface.color"])
    }
    const stage=outroPaintProperty(part)
    if(stage)restoreColourDrafts(part,[stage.field])
    if(part.endsWith("/small-message"))restoreColourDrafts(part,["surface.color"])
  }
  const transformFields=Object.keys(menuAppearance.imageGeometry.transform)
  const spriteUvFields=menuAppearance.frames.corners.flatMap(({id})=>["U","V"].map(axis=>`uv.${id}${axis}`))
  const rectangleNumbers=[...Object.keys(menuAppearance.imageGeometry.rectangleAppearance),"surface.borderWidth",...spriteUvFields]
  const imageLimits=Object.keys(menuAppearance.imageGeometry.sizeLimits)
  const cursor=menuAppearance.cursor
  for(const [element,resource] of Object.entries(frontendImageOwners)){
    restoreNumberDrafts(element,transformFields)
    if(resource.field){
      restoreNumberDrafts(element,rectangleNumbers)
      restoreColourDrafts(element,[menuAppearance.imageTint.field,"surface.color","surface.borderColor"])
    }
  }
  const logo="MENUPAGE_START_MENU/image/vc_logo"
  restoreNumberDrafts(logo,imageLimits)
  restoreNumberDrafts(cursor.owner,imageLimits)
  for(const [element,item] of Object.entries(instances)){
    if(!savedDrafts[element] || !["image","container"].includes(item.preset))continue
    restoreNumberDrafts(element,[...Object.keys(propertyCatalogue[logo]),...transformFields,...rectangleNumbers,...imageLimits])
    restoreColourDrafts(element,[menuAppearance.imageTint.field,"surface.color","surface.borderColor"])
  }
  restoreNumberDrafts(cursor.owner,Object.keys(cursor.numbers))
  restoreNumberDrafts(cursor.sprite,Object.keys(cursor.spriteNumbers))
  restoreNumberDrafts(cursor.shadow,Object.keys(cursor.shadowNumbers))
  restoreColourDrafts(menuAppearance.backdrop.owner,Object.keys(menuAppearance.backdrop.colours))
  const frameNumericFields=[...transformFields,...Object.keys(menuAppearance.frames.numbers),
    ...menuAppearance.frames.corners.flatMap(({id})=>[
      ...["X","Y"].map(axis=>`polygon.${id}${axis}`),...["U","V"].map(axis=>`uv.${id}${axis}`),
    ])]
  for(const side of Object.keys(menuAppearance.frames.sample)){
    const element=menuAppearance.backdrop.owner+"/frame/"+side
    restoreColourDrafts(element,Object.keys(menuAppearance.frames.colours))
    restoreNumberDrafts(element,frameNumericFields)
  }
  if(captions){
    for(const element of menuOwners){
      if(!savedDrafts[element])continue
      const kind=visualKind(element)
      if(!kind)continue
      const fields=menuAppearance.interactiveVisualFields[kind]
      for(const state of menuAppearance.states){
        restoreNumberDrafts(element,[`state.${state.id}.surface.opacity`])
        restoreColourDrafts(element,fields.filter(base=>base!=="surface.opacity").map(base=>`state.${state.id}.${base}`))
      }
    }
    for(const element of captionOwners){
      if(!savedDrafts[element])continue
      restoreNumberDrafts(element,[...imageLimits,...captionMetrics,...effectNumbers])
      if(headingOwners.has(element))restoreNumberDrafts(element,passNumbers)
      const appearanceFields=[menuAppearance.baseField,...effectColours]
      if(headingOwners.has(element))appearanceFields.push("header.passColor")
      if(buttonOwners.has(element)){
        appearanceFields.push(...stateColours,...menuAppearance.states.map(state=>`state.${state.id}.${menuAppearance.baseField}`))
      }
      restoreColourDrafts(element,appearanceFields)
    }
  }
  // Per-language wording drafts belong to the inspected row. A conditional
  // prompt also qualifies the field with its actual source resource.
  function restoreCaptionDrafts(owner, prefix="", shared=false){
    for(const [key,text] of Object.entries(savedDrafts[owner]??{})){
      if(!key.startsWith(prefix) || typeof text!=="string" || text.length>8192)continue
      const field=key.slice(prefix.length)
      if(captionDraftField(field,shared))
        (numericDrafts[owner]??={})[key]=text
    }
  }
  for(const element of sourceTextOwners){
    if(!savedDrafts[element])continue
    const numbers=Object.entries(authored.originals?.[element]??{}).filter(([,value])=>typeof value==="number")
    restoreNumberDrafts(element,numbers.map(([field])=>field).filter(field=>field!=="toggle.presentation"))
    if(Object.hasOwn(authored.originals?.[element]??{},"toggle.presentation") && saved?.numericDrafts?.[element]?.["toggle.presentation"]==="3")
      (numericDrafts[element]??={})["toggle.presentation"]="3"
  }
  for(const element of new Set([...captionOwners,...sourceTextOwners]))restoreCaptionDrafts(element)
  for(const element of partOwners)if(authored.captionOriginals?.[element])restoreCaptionDrafts(element)
  for(const [owner,states] of Object.entries(standardText.conditionalCaptionKeys)){
    for(const resource of Object.values(states)){
      const id=owner+"/caption/"+resource
      if(authored.captionOriginals?.[id])restoreCaptionDrafts(owner,id+"/")
    }
  }
  const previewSize=typeof saved?.previewSize==="string" && Object.hasOwn(previewSizes,saved.previewSize)?saved.previewSize:"standard"
  return {tabs,active,selection,...(tabScrollLeft && {tabScrollLeft}),...(inspectingScreen && {inspectingScreen:true}),selectionBatch,elementsExpanded,numericDrafts,previewSize}
}
module.exports = {restoreDocuments,validCamera,cameraValues,restoreCameras}
