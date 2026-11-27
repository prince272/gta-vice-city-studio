import menus from "../../resources/catalogue/wasm-menus.json" with {type:"json"}
import hud from "../../resources/catalogue/hud-bank-captions.json" with {type:"json"}

export const documentScreens=new Set([...menus.screens.map(screen=>screen.id),hud.screen.id])
export type InstanceId=`${string}/instance/${string}`
export function authoredInstance(id:string):id is InstanceId {
  const match=/^([^/]+)\/instance\/[a-f0-9]{32}$/u.exec(id)
  return !!match && documentScreens.has(match[1])
}
