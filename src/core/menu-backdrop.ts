import appearance from "../../resources/catalogue/main-menu-appearance.json"
import {formatStudioNumber} from "./number-format"

export const motionStyle="motion.style"
export const transitionPhase="sp.backdrop.phase"
export const {motionStyles,motionNumbers:backdropMotionNumbers}=appearance.backdrop
export const backdropMotionFields=Object.entries(backdropMotionNumbers)
export const fadeIncrement="sp.backdrop.fadeStep"
export const fadeThreshold="sp.backdrop.fadeInterval"
export const targetSpan="sp.backdrop.jitter"

// These identifiers also select the isolated source poses in studio-design.
export const backdropPreviousScreens=[
  {value:0,label:"Options",screen:"MENUPAGE_OPTIONS"},
  {value:1,label:"Start Game",screen:"MENUPAGE_NEW_GAME"},
  {value:2,label:"Quit Game",screen:"MENUPAGE_EXIT"},
  {value:3,label:"Startup",screen:null},
]
export const backdropPhases=[
  {alpha:0,label:"Previous (0%)"},
  {alpha:64,label:"First quarter"},
  {alpha:128,label:"Midpoint"},
  {alpha:191,label:"Third quarter"},
  {alpha:255,label:"Target (100%)"},
]

export function backdropPhaseLabel(alpha:number) {
  if(alpha===0) return backdropPhases[0].label
  if(alpha===255) return backdropPhases[4].label
  return formatStudioNumber(alpha*100/255)+"%"
}
