import type { MenuDocument, MenuEntry, Point } from "./menu-document"

export const optionsScreen="MENUPAGE_OPTIONS"
const centeredScreens=new Set([optionsScreen,"MENUPAGE_NEW_GAME","MENUPAGE_PAUSE_MENU"])
const centeredActions=new Set(["MENUACTION_CHANGEMENU","MENUACTION_GOBACK","MENUACTION_RESUME",
  "MENUACTION_LOADRADIO","MENUACTION_PLAYERSETUP"])

// These screens use DrawStandardMenus with the common backdrop and no custom
// layout. Settings and provider-owned rows need their own presentation data.
export function hasStandardMenuPreview(screen:MenuDocument|undefined) {
  return !!screen && centeredScreens.has(screen.id) && !!screen.titleKey && screen.entries.length>0 &&
    screen.entries.every((entry,slot)=>entry.slot===slot && entry.align==="MENUALIGN_CENTER" &&
      !!entry.captionKey && centeredActions.has(entry.action))
}

export const standardMenuLineHeight=29

export function standardMenuRows(entries:readonly MenuEntry[]) {
  let previous:Point|undefined
  return entries.map(entry=>{
    const automatic=entry.x===0 && entry.y===0
    const x=automatic?previous?.x??320:entry.x
    const y=entry.y===0?(previous?previous.y+standardMenuLineHeight:100):entry.y
    previous={x,y}
    return {...entry,x,y}
  })
}
