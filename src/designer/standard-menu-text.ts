import {alignmentFraction,TextAlign,TextWrap,captionTypography} from "../core/caption-typography"
import {valueLayoutFields} from "../core/setting-value-captions"
import {menuEntryTextRole} from "../core/font-resources"
import type {CaptionLines,resolveCaption} from "../core/menu-caption"
import type {FieldValues,MenuDocument} from "../core/menu-document"
import {standardMenuLayout} from "../core/standard-screen-layout"
import {conditionalCaptionKey,hasSourcePrompt,helperFields,helperSourceKey,standardHelperKey,promptKey,standardMenuRows,type BriefSample,type PromptState} from "../core/standard-menu-preview"
import {headingPosition,type DesignFace,type TextDetail,type TextLayout,type textSurface} from "./menu-text"
import {drawInCaptionBox,type InkBounds} from "./ink-bounds"
import {displaySliderPixels,type FixedDisplaySlider} from "./display-slider"
import type {slotSample} from "../core/file-slots"
import {defaultMouseSample,type MouseSample} from "../core/mouse-settings"
import {defaultDisplaySample,type DisplaySample} from "../core/display-settings"
import {defaultGraphicsSample,type GraphicsSample} from "../core/graphics-settings"
import {legacyFlag} from "../core/legacy-menu"
import {defaultAudioSample,type AudioSample} from "../core/audio-settings"
import {settingSample,type SettingSample} from "../core/setting-assignments"
import {paintSettingToggle,type TogglePaint,type ToggleRaster} from "./setting-toggle"

// DrawStandardMenus sets the source label at (100,97) and the right wrap edge
// at 640 minus MENULABEL_X_MARGIN. Wrapped lines use the installed Standard face.
export const sourcePromptLayout:TextLayout={...captionTypography(undefined),align:TextAlign.Left,wrapping:TextWrap.Wrap,
  bound:560,anchorX:100,paddingX:0,menuCoordinates:true,characterSpacing:0,proportional:true,
  lineHeight:0,lineSpacing:0,slant:0}

export type StandardTypography=Record<string,{colour?:string;localColour?:string;size:number;face?:DesignFace;pending:boolean;caption?:ReturnType<typeof resolveCaption>;optionCaptions?:Record<string,ReturnType<typeof resolveCaption>>;toggle?:TogglePaint;valueAlign?:TextAlign;valueGap?:number;rightInset?:number;bottomInset?:number;brief?:BriefSample;fixed?:FixedDisplaySlider;setting?:SettingSample}>

export function helperCaption(style:StandardTypography[string]|undefined,owner:string,key:string){
  return style?.optionCaptions?.[key]??(helperSourceKey(owner)===key?style?.caption:undefined)
}

export function standardFocusTarget(row:ReturnType<typeof standardMenuRows>[number],style:StandardTypography[string]|undefined,
  caption:(key:string)=>CaptionLines,measure:(lines:CaptionLines)=>number){
  // DrawStandardMenus widens setting pairs, segmented sliders and file slots to 40..600.
  // CTRLMETHOD only substitutes the left label. Stock focus measures the registered entry key.
  const wide=(row.saveSlotValue!==undefined && row.saveSlotValue>=2 && row.saveSlotValue<=9) ||
    row.action!=="MENUACTION_CTRLMETHOD" && (style?.setting?.key!==undefined || style?.setting?.text!==undefined ||
      style?.setting?.progress!==undefined || ["MENUACTION_BRIGHTNESS","MENUACTION_DRAWDIST","MENUACTION_MOUSESENS",
        "MENUACTION_MUSICVOLUME","MENUACTION_SFXVOLUME","MENUACTION_MP3VOLUMEBOOST","MENUACTION_CFO_SLIDER"].includes(row.action))
  if(wide)return {id:row.id,x:320,y:row.y,width:560}
  const sourceMethod=row.action==="MENUACTION_CTRLMETHOD" && style?.caption?.mode==="gxt" && style.caption.key==="FET_CTI"
  const width=measure(sourceMethod?caption(row.captionKey):style?.caption?.lines??caption(row.captionKey))
  const x=row.x+(row.align==="MENUALIGN_LEFT"?width/2:row.align==="MENUALIGN_RIGHT"?-width/2:0)
  return {id:row.id,x,y:row.y,width}
}

export function paintStandardMenuText(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,drawText:ReturnType<typeof textSurface>,
  viewport:{width:number;height:number},screen:MenuDocument,rows:ReturnType<typeof standardMenuRows>,typography:StandardTypography,
  caption:(key:string)=>CaptionLines,
  {promptState,audioUnavailable=false,slot,fade,observe,fileSlot,mouse=defaultMouseSample,display=defaultDisplaySample,audio=defaultAudioSample,graphics=defaultGraphicsSample,raster,helperAlpha=255,controllerRestored=false,screenFields}:{observe?:(owner:string,ink:InkBounds)=>void;promptState?:PromptState;audioUnavailable?:boolean;slot?:number;fade?:number;mouse?:MouseSample;display?:DisplaySample;audio?:AudioSample;graphics?:GraphicsSample;helperAlpha?:number;controllerRestored?:boolean;raster?:ToggleRaster;screenFields?:FieldValues;
    fileSlot?:(owner:string,index:number)=>ReturnType<typeof slotSample>}) {
  const labelKey=hasSourcePrompt(screen)?promptKey(screen,promptState):undefined
  const {margin}=standardMenuLayout(screen.id,screenFields)
  const {width,height}=viewport,heading=headingPosition(viewport),scaleX=height/480,scaleY=height/448
  const observer=(owner:string)=>observe?(ink:InkBounds)=>observe(owner,ink):undefined
  const headingId=screen.id+"/heading",title=typography[headingId]
  const titleKey=conditionalCaptionKey(headingId,promptState)??screen.titleKey
  drawText(ctx,title?.caption?.lines??caption(titleKey),heading.x,heading.y,1,title?.colour??"#ff96e1","heading",title?.size,detail,title?.face,undefined,{fade,observe:observer(headingId)})
  for(const row of rows){
    const style=typography[row.id],prompt=row.action==="MENUACTION_LABEL" && !!labelKey
    let labelRight=width/2+(row.x-320)*scaleX
    const labelInk=(ink:InkBounds)=>{labelRight=ink.right;observe?.(row.id,ink)}
    const valueType=typography[row.id+"/value"]??typography[row.id+"/date"]
    const observeLabel=style?.toggle?.mode || valueType?.valueGap!==undefined || valueType?.valueAlign!==undefined && valueType.valueAlign!==TextAlign.Right?
      labelInk:observer(row.id)
    function valueAnchor(part:StandardTypography[string]|undefined,measure:()=>number,paired=false){
      const align=part?.valueAlign??TextAlign.Right
      const sourceRight=width/2+(640-(margin+30)-320)*scaleX
      if(!paired && part?.valueGap===undefined && align===TextAlign.Right)return sourceRight
      const seed=valueLayoutFields["value.gap"].original
      const start=labelRight+(part?.valueGap??seed)*scaleX
      const span=Math.max(measure(),sourceRight-labelRight-seed*scaleX)
      return start+span*alignmentFraction(align)
    }
    if(fileSlot && row.saveSlotValue!==undefined && row.saveSlotValue>=2 && row.saveSlotValue<=9){
      const record=fileSlot(row.id,row.saveSlotValue-2)
      const lines=record.status==="Occupied" && record.name?[[{text:record.name}]]:style?.caption?.lines??caption(row.captionKey)
      const layout={...sourcePromptLayout,bound:640-margin,anchorX:row.x}
      drawText(ctx,lines,width/2+(row.x-320)*scaleX,row.y*scaleY,0.48,style?.colour??"#000000",
        "saveRow",style?.size,detail,style?.face,undefined,{fade,typography:layout,verticalScale:1,shadow:null,observe:observeLabel})
      if(record.date){
        const owner=row.id+"/date",date=typography[owner]
        const dateLines=[[{text:record.date}]],x=valueAnchor(date,()=>drawText.width(viewport,dateLines,0.48,"saveRow",date?.size,date?.face))
        drawText(ctx,dateLines,x,row.y*scaleY,0.48,date?.colour??"#000000",
          "saveRow",date?.size,detail,date?.face,undefined,{fade,typography:{...layout,align:date?.valueAlign??TextAlign.Right,bound:margin,anchorX:320+(x-width/2)/scaleX},
            verticalScale:1,shadow:null,observe:observer(owner)})
      }
      continue
    }
    const bound=style?.setting??settingSample(row,{mouse,display,audio,graphics})
    const disabled=audioUnavailable && row.action==="MENUACTION_LOADRADIO" || bound?.disabled
    const colour=disabled?"#c35aa5":style?.colour??"#ff96e1"
    const align=row.align==="MENUALIGN_RIGHT"?TextAlign.Right:row.align==="MENUALIGN_LEFT"?TextAlign.Left:TextAlign.Center
    const boundFor=(alignment:number)=>alignment===TextAlign.Right?margin:alignment===TextAlign.Left?640-margin:640
    const layout=prompt?sourcePromptLayout:{...captionTypography(undefined),align,anchorX:row.x,paddingX:0,menuCoordinates:true,
      wrapping:TextWrap.Wrap,bound:boundFor(align),sourceCentered:align===TextAlign.Center}
    const clip=style?.fixed?.clip?displaySliderPixels(style.fixed,width,height):undefined
    const replacesLabel=row.action==="MENUACTION_CTRLMETHOD"
    const labelLines=replacesLabel && bound?.key && bound.key!==conditionalCaptionKey(row.id,promptState)?caption(bound.key):
      replacesLabel && bound?.text?[[{text:bound.text}]]:style?.caption?.lines??caption(prompt?labelKey:row.captionKey)
    drawInCaptionBox(detail?[ctx,detail.context]:[ctx],clip,()=>drawText(ctx,labelLines,
      width/2+(row.x-320)*scaleX,row.y*scaleY,0.6,colour,
      menuEntryTextRole(row),style?.size,detail,style?.face,undefined,{fade,typography:layout,observe:observeLabel}))
    const valueKey=bound?.key??(legacyFlag(row)?"FEM_OFF":undefined)
    if(!replacesLabel && (valueKey || bound?.text)){
      const owner=row.id+"/value",valueStyle=typography[owner]
      if(style?.toggle?.mode && (valueKey==="FEM_ON" || valueKey==="FEM_OFF")){
        const artWidth=Math.max(1,Math.round(16*scaleY))*(style.toggle.mode===2?2:1)
        const right=valueAnchor(valueStyle,()=>artWidth,true)+artWidth*(1-alignmentFraction(valueStyle?.valueAlign??TextAlign.Right))
        const ink=paintSettingToggle(ctx,detail,style.toggle,valueKey==="FEM_ON",right,(row.y+2)*scaleY,
          16*scaleY,disabled?"#c35aa5":valueStyle?.colour??"#ff96e1",(fade??255)/255,raster)
        if(ink)observe?.(owner,ink)
        continue
      }
      const lines=valueKey?valueStyle?.optionCaptions?.[valueKey]?.lines??caption(valueKey):[[{text:bound!.text!}]]
      const x=valueAnchor(valueStyle,()=>drawText.width(viewport,lines,0.6,"row",valueStyle?.size,valueStyle?.face))
      const valueAlign=valueStyle?.valueAlign??TextAlign.Right
      const valueLayout={...captionTypography(undefined),align:valueAlign,anchorX:320+(x-width/2)/scaleX,paddingX:0,menuCoordinates:true,
        wrapping:TextWrap.Wrap,bound:boundFor(valueAlign)}
      drawInCaptionBox(detail?[ctx,detail.context]:[ctx],clip,()=>drawText(ctx,lines,x,row.y*scaleY,0.6,
        disabled?"#c35aa5":valueStyle?.colour??"#ff96e1","row",valueStyle?.size,detail,valueStyle?.face,undefined,
        {fade,typography:valueLayout,observe:observe?ink=>{if(valueKey)observe(owner+"/caption/"+valueKey,ink);observe(owner,ink)}:undefined}))
    }
  }
  const key=standardHelperKey(screen,slot,audioUnavailable,fade,audio,controllerRestored,graphics,screenFields)
  if(key){
    const owner=screen.id+"/helper",style=typography[owner]
    const right=style?.rightInset??helperFields["sp.helper.right"].original
    const bottom=style?.bottomInset??helperFields["sp.helper.bottom"].original
    drawText(ctx,helperCaption(style,owner,key)?.lines??caption(key),width-right*width/640,height-bottom*scaleY,0.3,
      style?.colour??"#ffffff","helper",style?.size,detail,style?.face,undefined,{fade:helperAlpha,observe:observe?ink=>{
        if(style?.optionCaptions?.[key])observe(owner+"/caption/"+key,ink)
        observe(owner,ink)
      }:undefined})
  }
}
