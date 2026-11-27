import catalogue from "../../resources/catalogue/wasm-menus.json" with {type:"json"}
import policy from "../../resources/catalogue/standard-screen-layouts.json" with {type:"json"}
import fields from "../../resources/catalogue/main-menu-fields.json" with {type:"json"}
import type {FieldValues,NumberSpec} from "./menu-document"

const sourceSpecs=fields.MENUPAGE_START_MENU
const custom:Readonly<Record<string,typeof policy.default>>=policy.custom
const ordinary=new Set(catalogue.screens.filter(page=>!policy.dedicatedScreens.includes(page.id) &&
  page.entries.some(entry=>entry.action!=="MENUACTION_LABEL" && entry.action!=="MENUACTION_NOTHING")).map(page=>page.id))
const help=new Set(policy.leftRightHelperScreens)
const fixed=new Set(policy.fixedBorderScreens)
const clear=new Set(policy.clearBorderScreens)
export const menuLeftRightHelp="menu.leftRightHelp"
export const standardMenuLineHeight=policy.default.spacing
export function ordinaryScreenSpecs(screen:string):Record<string,NumberSpec>|undefined{
  if(!ordinary.has(screen))return
  const source=custom[screen]??policy.default
  const specs:Record<string,NumberSpec>={
    "menu.startX":{...sourceSpecs["menu.startX"],original:source.x},"menu.startY":{...sourceSpecs["menu.startY"],original:source.y},
    "menu.lineHeight":{...sourceSpecs["menu.lineHeight"],original:source.spacing},"menu.xMargin":{...sourceSpecs["menu.xMargin"],original:source.margin},
  }
  if(!fixed.has(screen))specs["menu.borderPolicy"]={...sourceSpecs["menu.borderPolicy"],original:Number(clear.has(screen))}
  if(help.has(screen))specs[menuLeftRightHelp]={...sourceSpecs["menu.borderPolicy"],original:1}
  return specs
}
export function standardMenuLayout(screen="",overrides?:FieldValues){
  const source=custom[screen]??policy.default
  const values=overrides?.[screen]
  return {x:values?.["menu.startX"]??source.x,y:values?.["menu.startY"]??source.y,
    spacing:values?.["menu.lineHeight"]??source.spacing,margin:(values?.["menu.xMargin"]??source.margin)||policy.default.margin,
    clearBorders:fixed.has(screen) || (values?.["menu.borderPolicy"]??Number(clear.has(screen)))===1,
    helper:!help.has(screen) || (values?.[menuLeftRightHelp]??1)===1}
}
