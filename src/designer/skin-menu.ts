import {TextAlign,TextWrap} from "../core/caption-typography"
import {colourHex,type AppearanceValues,type Rgba8} from "../core/menu-appearance"
import type {CaptionLines} from "../core/menu-caption"
import type {FieldValues} from "../core/menu-document"
import {skinCameraValue,skinLayout,skinListValue,skinScreen,type SkinColour,type SkinListField} from "../core/skin-setup"
import {headingPosition,type TextDetail,type textSurface} from "./menu-text"
import {sourcePromptLayout,type StandardTypography} from "./standard-menu-text"
import type {InkBounds} from "./ink-bounds"
import type {SkinPreview} from "../studio/renderer/skin-preview"
import type {SkinPosePresenter} from "./player-preview"

export function paintSkinMenu(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,drawText:ReturnType<typeof textSurface>,
  type:StandardTypography,caption:(key:string)=>CaptionLines,language:string,skin:SkinPreview,
  numbers:FieldValues,paints:Readonly<Record<string,AppearanceValues>>,presenter:SkinPosePresenter,pressed:string|undefined,resource:(id:string)=>ImageBitmap|undefined,
  observe:(id:string,ink:InkBounds)=>void){
  const {width,height}=ctx.canvas,sx=height/480,sy=height/448
  const x=(unit:number)=>width/2+(unit-320)*sx,y=(unit:number)=>unit*sy
  const id=(part:string)=>skinScreen+"/"+part
  const v=(field:SkinListField)=>skinListValue(numbers[skinLayout.list],field)
  const colour=(field:SkinColour)=>{
    const spec=skinLayout.colours[field]
    return colourHex(paints[id(spec.owner)]?.[field]??spec.original as unknown as Rgba8)
  }
  function foreground(draw:(context:CanvasRenderingContext2D)=>void){
    draw(ctx);if(detail)draw(detail.context)
  }
  function box(part:string,l:number,t:number,r:number,b:number,fill:string){
    if(l>=r || t>=b)return
    const left=x(l),right=x(r),top=y(t),bottom=y(b)
    foreground(target=>{target.fillStyle=fill;target.fillRect(left,top,right-left,bottom-top)})
    observe(id(part),{left,right,top,bottom})
  }
  function words(part:string,lines:CaptionLines,l:number,t:number,scale:number,vertical:number,
                 paint:string,right=false,list=false,shadow=true){
    const owner=id(part),style=type[owner]
    drawText(ctx,lines,x(l),y(t),scale,paint,list?"saveRow":"row",style?.size,detail,style?.face,undefined,{
      verticalScale:vertical,typography:{...sourcePromptLayout,align:right?TextAlign.Right:TextAlign.Left,anchorX:l,
        wrapping:TextWrap.NoWrap},shadow:shadow?{colour:"#000000",x:2,y:2}:null,observe:ink=>observe(owner,ink)})
  }
  const l=v("sp.skin.panel.left"),t=v("sp.skin.panel.top"),r=640-v("sp.skin.panel.right"),b=448-v("sp.skin.panel.bottom")
  const name=v("sp.skin.nameLeft"),date=640-v("sp.skin.dateRight"),firstY=v("sp.skin.bodyTop")
  const rowHeight=v("sp.skin.rowHeight"),barWidth=v("sp.skin.scrollWidth"),buttonHeight=v("sp.skin.buttonHeight")
  const camera=numbers[skinLayout.preview]
  const viewport={x:skinCameraValue(camera,"layout.x")*width/640,y:skinCameraValue(camera,"layout.y")*height/448,
    width:skinCameraValue(camera,"layout.width")*width/640,height:skinCameraValue(camera,"layout.height")*height/448}
  observe(skinLayout.preview,{left:viewport.x,top:viewport.y,right:viewport.x+viewport.width,bottom:viewport.y+viewport.height})
  box("skin-list",l,t,r,b,colour("sp.skin.list"))
  const heading=headingPosition(ctx.canvas),title=type[id("heading")]
  drawText(ctx,title?.caption?.lines??caption("FET_PS"),heading.x,heading.y,1,title?.colour??"#ff96e1","heading",title?.size,
    detail,title?.face,undefined,{observe:ink=>observe(id("heading"),ink)})
  const label=(part:string,key:string)=>type[id(part)]?.caption?.lines??caption(key)
  words("skin-list/name-heading",label("skin-list/name-heading","FES_SKN"),name,t,
    ["french","spanish"].includes(language)?0.6:0.9,0.9,type[id("skin-list/name-heading")]?.colour??"#ff96e1")
  words("skin-list/date-heading",label("skin-list/date-heading","FES_DAT"),date,t,0.9,0.9,type[id("skin-list/date-heading")]?.colour??"#ff96e1",true)
  const visible=skin.assets.slice(skin.first,skin.first+skin.visible)
  for(const target of [ctx,detail?.context])if(target){
    target.save();target.beginPath();target.rect(x(l),y(firstY-1),(r-l)*sx,(b-firstY+1)*sy);target.clip()
  }
  for(const [i,asset] of visible.entries()){
    const top=firstY+i*rowHeight
    if(top>=b)break
    const rowColour=colour(asset.id===skin.focus?"sp.skin.current":asset.id===skin.applied?"sp.skin.applied":"sp.skin.normal")
    const lines=asset.key?caption(asset.key).map(line=>line.map(run=>({...run,text:run.text.replace(/\.bmp$/i,"")}))):[[{text:asset.name}]]
    words("skin-list/name",lines,name,top-1,0.4,0.6,type[id("skin-list/name")]?.localColour??rowColour,false,true,false)
    if(asset.date)words("skin-list/date",[[{text:asset.date}]],date,top-1,0.4,0.6,type[id("skin-list/date")]?.localColour??rowColour,true,true,false)
  }
  for(const target of [ctx,detail?.context])target?.restore()
  if(skin.assets.length){
    box("skin-list/scrollbar",r+2,t,r+2+barWidth,b,colour("sp.skin.track"))
    const large=skin.assets.length>skin.visible,margin=large?263*skin.first/skin.assets.length:0
    const top=firstY+margin,bottom=large?firstY-8+margin+263*skin.visible/skin.assets.length:b-buttonHeight-4
    box("skin-list/scrollbar/thumb",r+4,top,r+1+barWidth,bottom+1,"#323232")
    box("skin-list/scrollbar/thumb",r+4,top,r+barWidth,bottom,"#ff96e1")
    for(const direction of ["up","down"] as const){
      const part="skin-list/scrollbar/"+direction,down=pressed===id(part)
      const state=`${direction}${down?"On":"Off"}` as const,field=`sp.skin.${state}.texture` as const
      const ref=skin.references[id(part)]?.[field]??skinLayout.resources[field].original
      const bitmap=ref.startsWith("FRONTEN2/")?skin.buttons?.get(ref.slice(9) as typeof state):resource(ref)
      const top=direction==="up"?t:b-buttonHeight-1,size=v("sp.skin.buttonTexture")
      if(bitmap)foreground(target=>target.drawImage(bitmap,x(r+(down?2:3)),y(top),size*sx,size*sy))
      observe(id(part),{left:x(r+2),right:x(r+2+barWidth),top:y(top),bottom:y(top+buttonHeight)})
    }
  }
  if(skin.player){
    const now=Math.floor(performance.now())
    const requested=paints[skinLayout.preview]?.["sp.skin.preview.ambient"]
    const original=skinLayout.colours["sp.skin.preview.ambient"].original
    const colour=requested?.some((byte,channel)=>byte!==original[channel])?requested:undefined
    const at=presenter._studioSkinPose(Math.max(1,Math.round(viewport.width)),Math.max(1,Math.round(viewport.height)),skinCameraValue(camera,"sp.skin.preview.fov"),
      skin.angle.current,skinCameraValue(camera,"sp.skin.preview.turn"),now-skin.last.current,
      skinCameraValue(camera,"sp.skin.preview.tick"),colour?1:0,...(colour??[0,0,0,0] as const))/4
    const pose=presenter.HEAPF32.subarray(at,at+10)
    skin.angle.current=pose[0]
    if(pose[9])skin.last.current=now
    const mesh=skin.player.draw(width,height,pose,camera,viewport)
    foreground(target=>target.drawImage(mesh,0,0))
  }
  const pending=skin.focus!==skin.applied
  if(pending){
    const cueScale=language==="french"?1.1:language==="german"?0.85:["italian","spanish"].includes(language)?1.4:1.9
    words("apply-cue",label("apply-cue","FET_APP"),24,220,cueScale,1.9,type[id("apply-cue")]?.localColour??"#ff96e178",false,false,false)
  }
  words("entry/0",label("entry/0","FEDS_TB"),r+3,b+5,0.6,1,type[id("entry/0")]?.colour??"#ff96e1",true)
  words("use-skin",label("use-skin","FES_SET"),l,b+5,0.6,1,pending?type[id("use-skin")]?.colour??"#ff96e1":"#c35aa5")
}
