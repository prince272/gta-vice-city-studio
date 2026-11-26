import {TextAlign,TextWrap,captionTypography} from "../core/caption-typography"
import {menuEntryTextRole} from "../core/font-resources"
import type {CaptionLines,resolveCaption} from "../core/menu-caption"
import type {MenuDocument} from "../core/menu-document"
import {hasSourcePrompt,optionsAudioHelper,promptKey,standardMenuRows,type PromptState} from "../core/standard-menu-preview"
import {headingPosition,type DesignFace,type TextDetail,type TextLayout,type textSurface} from "./menu-text"

// DrawStandardMenus sets the source label at (100,97) and the right wrap edge
// at 640 minus MENULABEL_X_MARGIN. Wrapped lines use the installed Standard face.
export const sourcePromptLayout:TextLayout={...captionTypography(undefined),align:TextAlign.Left,wrapping:TextWrap.Wrap,
  bound:560,anchorX:100,paddingX:0,menuCoordinates:true,characterSpacing:0,proportional:true,
  lineHeight:0,lineSpacing:0,slant:0}

export type StandardTypography=Record<string,{colour?:string;size:number;face?:DesignFace;pending:boolean;caption?:ReturnType<typeof resolveCaption>}>

export function paintStandardMenuText(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,drawText:ReturnType<typeof textSurface>,
  viewport:{width:number;height:number},screen:MenuDocument,rows:ReturnType<typeof standardMenuRows>,typography:StandardTypography,
  caption:(key:string)=>CaptionLines,
  {promptState,audioUnavailable=false,slot,fade}:{promptState?:PromptState;audioUnavailable?:boolean;slot?:number;fade?:number}) {
  const labelKey=hasSourcePrompt(screen)?promptKey(screen,promptState):undefined
  const {width,height}=viewport,heading=headingPosition(viewport),scaleX=height/480,scaleY=height/448
  const title=typography[screen.id+"/heading"]
  drawText(ctx,title?.caption?.lines??caption(screen.titleKey),heading.x,heading.y,1,title?.colour??"#ff96e1","heading",title?.size,detail,title?.face,undefined,{fade})
  for(const row of rows){
    const style=typography[row.id],prompt=row.action==="MENUACTION_LABEL" && !!labelKey
    const colour=audioUnavailable && row.action==="MENUACTION_LOADRADIO"?"#c35aa5":style?.colour??"#ff96e1"
    drawText(ctx,style?.caption?.lines??caption(prompt?labelKey:row.captionKey),width/2+(row.x-320)*scaleX,row.y*scaleY,0.6,colour,
      menuEntryTextRole(row),style?.size,detail,style?.face,undefined,prompt?{fade,typography:sourcePromptLayout}:{fade})
  }
  const helper=optionsAudioHelper(screen,slot,audioUnavailable,fade)
  if(helper)drawText(ctx,caption(helper),heading.x,height-18*scaleY,0.3,"#fff","helper",undefined,detail)
}
