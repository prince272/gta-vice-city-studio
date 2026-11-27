import {useEffect,useRef,useState} from "react"
import {defaultSkin,skinLayout,type SkinAsset,type SkinModel,type SkinReferences} from "../../core/skin-setup"
import {playerPreview} from "../../designer/player-preview"
import {frontendTextures} from "../../designer/texture-dictionary"

export const skinButtonIds=["upOff","upOn","downOff","downOn"] as const
type ButtonId=typeof skinButtonIds[number]
const sprites=Object.fromEntries(skinButtonIds.map(id=>[id,{entry:id,width:64,height:64,compression:1,embeddedMask:"buttonA"}]))
async function buttonSprites(bytes:Uint8Array<ArrayBuffer>){
  const result=new Map<ButtonId,ImageBitmap>()
  try{
    for(const [id,data] of frontendTextures(bytes,sprites,{buttonA:{entry:"buttonA"}})){
      result.set(id as ButtonId,await createImageBitmap(data))
    }
    return result
  }catch(error){result.forEach(image=>image.close());throw error}
}

export function useSkinPreview(identity:string,active:boolean,visible:number,references:Readonly<Record<string,SkinReferences>>){
  const [assets,setAssets]=useState<SkinAsset[]>([])
  const [model,setModel]=useState<SkinModel>()
  const [bitmap,setBitmap]=useState<ImageBitmap>()
  const [player,setPlayer]=useState<ReturnType<typeof playerPreview>>()
  const [buttons,setButtons]=useState<Map<ButtonId,ImageBitmap>>()
  const [errors,setErrors]=useState<Record<string,string>>({})
  const [focus,setFocus]=useState(defaultSkin),[applied,setApplied]=useState(defaultSkin)
  const [offset,setOffset]=useState(0)
  const angle=useRef(0)
  const last=useRef(0)
  const first=Math.max(0,Math.min(assets.length-visible,offset))
  const modelId=references[skinLayout.preview]?.["sp.skin.model"]??skinLayout.resources["sp.skin.model"].original
  useEffect(()=>{setApplied(defaultSkin);setFocus(defaultSkin);setOffset(0)},[identity])
  useEffect(()=>{
    if(!active){setFocus(applied);setOffset(0);return}
    let current=true,owned:Map<ButtonId,ImageBitmap>|undefined
    function report(key:string,error:unknown){if(current)setErrors(previous=>({...previous,[key]:String(error)}))}
    setAssets([]);setButtons(undefined);setErrors({})
    angle.current=0;last.current=0
    void window.studio.skinAssets(identity).then(items=>{if(current)setAssets(items)}).catch(error=>report("list",error))
    void window.studio.skinButtons(identity).then(buttonSprites).then(sprites=>{
      if(current){owned=sprites;setButtons(sprites)}else sprites.forEach(image=>image.close())
    }).catch(error=>report("buttons",error))
    return ()=>{current=false;owned?.forEach(image=>image.close())}
  },[identity,active])
  useEffect(()=>{
    let current=true
    setModel(undefined)
    if(!active)return
    setErrors(previous=>({...previous,model:""}))
    void window.studio.skinModel(identity,modelId).then(value=>{if(current)setModel(value)})
      .catch(error=>{if(current)setErrors(previous=>({...previous,model:String(error)}))})
    return ()=>{current=false}
  },[identity,active,modelId])
  useEffect(()=>{
    let current=true,owned:ImageBitmap|undefined
    setBitmap(undefined)
    if(!active)return
    setErrors(previous=>({...previous,texture:""}))
    void window.studio.skinTexture(identity,focus).then(bytes=>createImageBitmap(new Blob([bytes],{type:"image/bmp"})))
      .then(image=>{if(current){owned=image;setBitmap(image)}else image.close()})
      .catch(error=>{if(current)setErrors(previous=>({...previous,texture:String(error)}))})
    return ()=>{current=false;owned?.close()}
  },[identity,active,focus])
  useEffect(()=>{
    setPlayer(undefined)
    if(!active || !bitmap || !model)return
    try{
      const result=playerPreview(model,bitmap)
      setPlayer(result);setErrors(previous=>({...previous,renderer:""}))
      return ()=>result.close()
    }catch(error){setErrors(previous=>({...previous,renderer:String(error)}))}
  },[active,model,bitmap])
  function select(index:number){
    const next=Math.max(0,Math.min(assets.length-1,index)),item=assets[next]
    if(!item)return
    setFocus(item.id)
    if(next<first)setOffset(next)
    else if(next>=first+visible)setOffset(next-visible+1)
  }
  function page(direction:number){
    if(assets.length<=visible)return
    const index=assets.findIndex(item=>item.id===focus),end=assets.length-visible
    const offset=Math.max(0,Math.min(end,first+direction*visible))
    const at=direction<0?(first===0?0:Math.min(index,offset+visible-1)):
      first===end?assets.length-1:Math.max(index,offset)
    setOffset(offset);setFocus(assets[at].id)
  }
  return {assets,model,player,buttons,references,angle,last,first,focus,applied,visible,select,errors:Object.values(errors).filter(Boolean),
    apply:()=>{if(bitmap && model && assets.some(item=>item.id===focus && !item.error))setApplied(focus)},
    step:(step:number)=>select(assets.findIndex(item=>item.id===focus)+step),
    page,
    restore:()=>select(assets.findIndex(item=>item.id===applied)),
  }
}
export type SkinPreview=ReturnType<typeof useSkinPreview>
