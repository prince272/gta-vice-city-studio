import type {ImageId} from "./image-resources"
import type {SplashAsset} from "./splash-assets"
import paint from "../../resources/catalogue/outro-paint.json" with {type:"json"}
import type {Rgba8,OutroPaintField} from "./menu-appearance"

export function outroPaintProperty(owner:string){
  const field=(paint.owners as Record<string,OutroPaintField>)[owner]
  return field?{field,label:paint.fields[field].label,original:paint.fields[field].original as unknown as Rgba8}:undefined
}

export const outroImageField="sp.loading.outroImage"
export const stockOutroImage="splash:outro"
export type StageImageRef=ImageId | `splash:${string}`
export function splashReference(asset:SplashAsset):`splash:${string}`{
  return "splash:"+asset.path.slice(asset.path.lastIndexOf("/")+1,-4).toLowerCase() as `splash:${string}`
}
export const outroScreen="MENUPAGE_OUTRO"
export const outroArt=outroScreen+"/image/outro"
export const outroLogo=outroScreen+"/image/vc_logo"
export const outroLeft=outroScreen+"/side-fill/left"
export const outroRight=outroScreen+"/side-fill/right"

// Source order in CMenuManager::DrawQuitGameScreen, including ASPECT_RATIO_SCALE.
export const outroParts=[
  {path:"image/vc_logo",parent:"",name:"Vice City Logo",type:"Image",role:"Inverse fade",source:"FRONTEN1/vc_logo (MENUSPRITE_VCLOGO)"},
  {path:"side-fill/left",parent:"",name:"Left Side Fill",type:"Panel",role:"Aspect-ratio matte",source:"DrawQuitGameScreen · left side"},
  {path:"side-fill/right",parent:"",name:"Right Side Fill",type:"Panel",role:"Aspect-ratio matte",source:"DrawQuitGameScreen · right side"},
  {path:"image/outro",parent:"",name:"Outro Image",type:"Image",role:"Stage artwork",source:"LoadSplash(OUTRO) · txd/outro.txd"},
]
export const outroSamples=[
  {id:"start",label:"Start (0%)",alpha:0},
  {id:"midpoint",label:"Midpoint (50%)",alpha:128},
  {id:"settled",label:"Settled (100%)",alpha:255},
]
export function outroLayout(width:number,height:number){
  const artWidth=height*4/3,edge=(width-artWidth)/2
  return {
    [outroLogo]:{x:28*width/640,y:8*height/448,width:130*height/480-width/640,height:130*height/448},
    [outroLeft]:{x:0,y:0,width:Math.max(0,edge),height},
    [outroRight]:{x:width-edge,y:0,width:Math.max(0,edge),height},
    [outroArt]:{x:edge,y:0,width:artWidth,height},
  }
}
export function outroProperties(id:string,alpha:number){
  if(id===outroScreen)return [
    {id:"sp.outro.alpha",label:"Outro Opacity",value:String(alpha)},
    {id:"sp.outro.timer",label:"Exit Threshold",value:"Full fade and more than 750 ms since the first draw · exit signal 150"},
  ]
  if(id===outroArt || id===outroLogo)return [
    {id:"sp.outro.alpha",label:id===outroLogo?"Logo Opacity":"Outro Opacity",value:String(id===outroLogo?255-alpha:alpha)},
  ]
  return []
}
