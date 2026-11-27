import {TextAlign,TextWrap} from "../core/caption-typography"
import {colourHex,type AppearanceValues,type Rgba8} from "../core/menu-appearance"
import type {CaptionLines} from "../core/menu-caption"
import {keyboardAction,keyboardDeviceValues,keyboardLayout,keyboardRowOwner,keyboardRows,keyboardScreen,
  keyboardTable,keyboardValue,keyboardWaiting,type ControlLayout,type KeyboardColour,type KeyboardField,type KeyboardSample} from "../core/keyboard-controls"
import {headingPosition,type TextDetail,type textSurface} from "./menu-text"
import {sourcePromptLayout,type StandardTypography} from "./standard-menu-text"
import type {InkBounds} from "./ink-bounds"
import {presentKeyboard,type KeyboardPresenter} from "./keyboard-geometry"

export function paintKeyboardMenu(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,draw:ReturnType<typeof textSurface>,
  type:StandardTypography,caption:(key:string,value?:number)=>CaptionLines,mode:ControlLayout,sample:KeyboardSample,
  values:Record<string,number>|undefined,paints:Readonly<Record<string,AppearanceValues>>,language:string,presenter:KeyboardPresenter,
  observe:(id:string,box:InkBounds)=>void){
  const canvas=ctx.canvas,{width,height}=canvas,sx=height/480,sy=height/448,x=(u:number)=>width/2+(u-320)*sx,y=(u:number)=>u*sy
  const v=(field:KeyboardField)=>keyboardValue(values,field)
  const tint=(field:KeyboardColour)=>colourHex(paints[keyboardTable]?.[field]??keyboardLayout.colours[field].original as unknown as Rgba8)
  const back=keyboardScreen+"/back",backStyle=type[back],backLines=backStyle?.caption?.lines??caption("FEDS_TB")
  const geometry=presentKeyboard(presenter,mode,draw.width(canvas,backLines,0.6,"row",backStyle?.size,backStyle?.face)/sx,values)
  const pixels=(box:InkBounds)=>({left:x(box.left),top:y(box.top),right:x(box.right),bottom:y(box.bottom)})
  const panel=pixels(geometry.panel)
  const contexts=detail?[ctx,detail.context]:[ctx]
  function fill(box:InkBounds,colour:string){
    for(const c of contexts){c.fillStyle=colour;c.fillRect(box.left,box.top,box.right-box.left,box.bottom-box.top)}
  }
  function observeInPanel(id:string,box:InkBounds){
    const clipped={left:Math.max(panel.left,box.left),top:Math.max(panel.top,box.top),right:Math.min(panel.right,box.right),bottom:Math.min(panel.bottom,box.bottom)}
    if(clipped.left<clipped.right && clipped.top<clipped.bottom)observe(id,clipped)
  }
  const heading=keyboardScreen+"/heading",title=type[heading],anchor=headingPosition(canvas)
  draw(ctx,title?.caption?.lines??caption(mode==="standardControls"?"FET_STI":"FET_CTI"),anchor.x,anchor.y,1,
    title?.colour??"#ff96e1","heading",title?.size,detail,title?.face,undefined,{observe:ink=>observe(heading,ink)})
  fill(panel,"#31659482");observe(keyboardTable,panel)
  for(const c of contexts){c.save();c.beginPath();c.rect(panel.left,panel.top,panel.right-panel.left,panel.bottom-panel.top);c.clip()}
  function words(id:string,lines:CaptionLines,l:number,t:number,scale:number,vert:number,colour:string,header=false){
    const style=type[id]
    draw(ctx,lines,x(l),y(t),scale,colour,header?"row":"saveRow",style?.size,detail,style?.face,undefined,
      {verticalScale:vert,typography:{...sourcePromptLayout,align:TextAlign.Left,anchorX:l,wrapping:TextWrap.NoWrap},
        shadow:header?{colour:"#000000",x:2,y:2}:null,observe:ink=>observeInPanel(id,ink)})
    return draw.width(canvas,lines,scale,header?"row":"saveRow",style?.size,style?.face)/sx
  }
  for(const col of ["foot","vehicle"] as const){
    const owner=keyboardTable+"/"+col+"-heading",style=type[owner]
    words(owner,style?.caption?.lines??caption(col==="foot"?"FET_CFT":"FET_CCR"),geometry.rows[0][col].left,geometry.panel.top,
      0.9,0.9,style?.colour??"#ff96e1",true)
  }
  const rows=keyboardRows(mode),focus=rows.find(row=>row.key===sample.row)??rows[0]
  const waiting=keyboardWaiting(sample)
  const flashVisible=sample.capture!=="waitingOff" && (sample.capture!=="waiting151" || 151>v("sp.bindings.flash"))
  for(const [index,row] of rows.entries()){
    const shape=geometry.rows[index],root=keyboardRowOwner(row.key),owner=root+"/label",t=shape.foot.top,rowTop=y(t)
    if(rowTop>=panel.bottom)break
    observeInPanel(root,{left:panel.left,right:panel.right,top:rowTop,bottom:y(shape.foot.bottom)})
    const style=type[owner]
    words(owner,style?.caption?.lines??caption(row.key),geometry.actions,t,
      language==="german" && index>=20 && index<=23?0.32:0.4,0.6,style?.colour??"#ff96e1")
    for(const col of ["foot","vehicle"] as const){
      const cell=root+"/"+col,id=keyboardAction(row.key,col,mode)!,l=shape[col].left
      const focused=!sample.back && row.key===focus.key && col===sample.column
      const box=pixels(shape[col])
      if(focused)fill(pixels(col==="foot"?shape.footSelection:shape.vehicleSelection),tint("sp.bindings.selectedFill"))
      const tokens=keyboardDeviceValues(id,sample)
      let start=l,count=0
      function append(lines:CaptionLines,colour:string){
        start+=words(cell,lines,start,t,0.25,0.6,colour)+v("sp.bindings.cellGap")
      }
      const colours=paints[cell],selected=colours?.["state.selected.text.color"],disabled=colours?.["state.disabled.text.color"]
      const normal=focused && selected?colourHex(selected):type[cell]?.colour??"#ffffff"
      const muted=disabled?colourHex(disabled):type[cell]?.localColour??"#000000"
      for(const token of tokens){
        if(count++)append(caption("FEC_IBT"),normal)
        append(token.key?caption(token.key,token.number):[[{text:token.literal??""}]],normal)
      }
      if(id==="unused" || id==="combo")append(caption(id==="unused"?"FEC_NUS":"FEC_CMP"),muted)
      else if(focused && waiting){
        if(count)append(caption("FEC_IBT"),normal)
        if(flashVisible)append(caption("FEC_QUE"),tint("sp.bindings.waitTint"))
      }else if(!count)append(caption("FEC_UNB"),focused?normal:muted)
      observeInPanel(cell,box)
    }
  }
  for(const c of contexts)c.restore()
  const r=geometry.back.right,b=geometry.back.top
  draw(ctx,backLines,x(r+2),y(b+4),0.6,backStyle?.colour??"#ff96e1","row",backStyle?.size,detail,backStyle?.face,undefined,
    {verticalScale:1,typography:{...sourcePromptLayout,align:TextAlign.Right,anchorX:r+2,wrapping:TextWrap.NoWrap},
      shadow:{colour:"#000000",x:2,y:2}})
  observe(back,pixels(geometry.back))
  const action=keyboardAction(focus.key,sample.column,mode)
  const help=keyboardScreen+"/helper",key=action==="unused" || action==="combo"?"FET_EIG":waiting && sample.capture!=="conflict"?"FET_RIG":"FET_CIG"
  const instruction=help+"/"+key,text=type[instruction],helper=type[help]
  draw(ctx,text?.caption?.lines??caption(key),width-10*width/640,height-18*sy,0.3,text?.localColour??helper?.colour??"#ffffff","helper",
    text?.size,detail,text?.face,undefined,{observe:ink=>{observe(help,ink);observe(instruction,ink)}})
  return geometry
}
