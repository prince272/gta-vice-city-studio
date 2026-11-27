import {statisticsLayout} from "../core/standard-menu-preview"
import {TextAlign,TextWrap,captionTypography} from "../core/caption-typography"
import type {CaptionLines} from "../core/menu-caption"
import type {TextDetail,textSurface} from "./menu-text"
import type {StandardTypography} from "./standard-menu-text"
import type {InkBounds} from "./ink-bounds"

// Draw the initial portion of ConstructStatLine using isolated zero-counter sample data.
// The provider has additional rows once its mission and player predicates change.
const sampleKeys=["PER_COM","NMISON","ST_TIME","DAYSPS","NUMSHV","FEST_RP","PERPIC","PE_WAST","PE_WSOT",
  "CAR_EXP","BOA_EXP","HEL_DST","TYREPOP","ST_STAR","ST_STGN","TM_BUST","TM_DED","ST_HEAD"]

export function paintStatistics(ctx:CanvasRenderingContext2D,detail:TextDetail|undefined,drawText:ReturnType<typeof textSurface>,
  caption:(key:string)=>CaptionLines,styles:StandardTypography,values:Record<string,number>|undefined,
  english:boolean,steps:number,observe:(owner:string,ink:InkBounds)=>void){
  const get=(key:keyof typeof statisticsLayout.fields)=>values?.[key]??statisticsLayout.fields[key].original
  const {width,height}=ctx.canvas, menuX=(x:number)=>width/2+(x-320)*height/480,menuY=(y:number)=>y*height/448
  const rowHeight=get("sp.stats.row"),period=(sampleKeys.length+7)*rowHeight
  const upper=get("sp.stats.fadeTop"),lower=get("sp.stats.fadeBottom"),fade=get("sp.stats.fadeLength")
  const of=caption("FEST_OO").flat().map(run=>run.text).join("")
  const samples:Record<string,string>={PER_COM:"0%",ST_TIME:" 0:00",FEST_RP:`  0 ${of} 0`,PERPIC:`  0 ${of} 3`}
  const draw=(part:string,lines:CaptionLines,x:number,y:number,align:TextAlign,scale:number,verticalScale:number,opacity=255)=>{
    const owner=statisticsLayout.owner+"/"+part,style=styles[owner],heading=part==="rating-heading"
    const layout={...captionTypography(undefined),align,wrapping:TextWrap.NoWrap,anchorX:x,paddingX:0,menuCoordinates:true}
    drawText(ctx,lines,menuX(x),menuY(y),scale,style?.colour??(heading?"#ff96e1":"#000000"),
      heading?"row":"sample",style?.size,detail,style?.face,undefined,{
        typography:layout,verticalScale,fade:opacity,observe:ink=>observe(owner,ink)})
  }
  sampleKeys.forEach((key,index)=>{
    const offset=100+index*rowHeight-steps*100/150
    const y=50+((offset-50)%period+period)%period
    if(y<=upper-10 || y>=lower+21)return
    const intensity=fade===0?255:Math.max(0,Math.min(255,5*(y-upper),5*(lower-y)))
    const alpha=y>=upper+fade && y<=lower-fade?255:Math.trunc(intensity)
    if(!alpha)return
    const scale=english?0.43:0.37
    draw("label",caption(key),get("sp.stats.left"),y,TextAlign.Left,scale,0.75,alpha)
    draw("value",[[{text:samples[key]??"0"}]],640-get("sp.stats.right"),y,TextAlign.Right,scale,0.75,alpha)
  })
  draw("rating-heading",styles[statisticsLayout.owner+"/rating-heading"]?.caption?.lines??caption("CRIMRA"),
    get("sp.stats.ratingX"),get("sp.stats.titleY"),TextAlign.Center,0.65,1.05)
  const rating=caption("RATNG1").flat().map(run=>run.text).join("")+"(0)"
  draw("rating-value",[[{text:rating}]],get("sp.stats.ratingX"),get("sp.stats.ratingY"),TextAlign.Center,0.42,0.9)
}
