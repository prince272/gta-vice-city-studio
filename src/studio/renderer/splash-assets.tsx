import {useEffect,useRef,useState} from "react"
import {createPortal} from "react-dom"
import {PropertyOwner} from "./property-owner"
import {Check,ImageOff} from "lucide-react"
import {Button} from "@/components/ui/button"
import {formatStudioNumber} from "../../core/number-format"
import {splashReference,type StageImageRef} from "../../core/outro-stage"
import {splashUses,type SplashAsset} from "../../core/splash-assets"
import {SourceAssetUses} from "./source-asset-uses"
import type {AssetInspection} from "./assets-browser"

export async function readSplashCanvas(identity:string,id:string){
  const {rgba,width,height}=await window.studio.splashPixels(identity,id)
  const original=new OffscreenCanvas(width,height)
  const context=original.getContext("2d")
  if(!context)throw Error("The splash preview could not initialize.")
  context.putImageData(new ImageData(new Uint8ClampedArray(rgba),width,height),0,0)
  return original
}

async function thumbnail(identity:string,id:string){
  const original=await readSplashCanvas(identity,id)
  const {width,height}=original
  const result=document.createElement("canvas")
  result.width=Math.min(width,320);result.height=Math.max(1,Math.round(height*result.width/width))
  const scaled=result.getContext("2d")
  if(!scaled)throw Error("The splash preview could not initialize.")
  scaled.drawImage(original,0,0,result.width,result.height)
  return result.toDataURL("image/png")
}

export function SplashPreview({asset,load,large=false}:{asset:SplashAsset;load:(id:string)=>Promise<string>;large?:boolean}){
  const frame=useRef<HTMLSpanElement>(null)
  const [preview,setPreview]=useState<{src?:string;error?:string}>({})
  useEffect(()=>{
    let active=true
    if(asset.error){setPreview({error:asset.error});return}
    const render=()=>load(asset.id).then(src=>{if(active)setPreview({src})},reason=>{if(active)setPreview({error:String(reason.message??reason)})})
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer.disconnect();void render()}})
    if(frame.current)observer.observe(frame.current)
    return ()=>{active=false;observer.disconnect()}
  },[asset,load])
  return <span ref={frame} className={large?"block":"inline-flex size-8 shrink-0 items-center justify-center"} title={preview.error}>
    {preview.src && !asset.error?<img src={preview.src} alt={large?(asset.texture+" splash preview"):""} className={large?"max-h-64 max-w-full object-contain":"size-8 object-contain"}/>:
      (preview.error || asset.error) && <ImageOff aria-label="Preview unavailable" className="size-4"/>}
    {large && preview.error && !asset.error && <span role="status">{preview.error}</span>}
  </span>
}

export function useSplashCatalogue(identity:string){
  const [catalogue,setCatalogue]=useState<{items:SplashAsset[];load:(id:string)=>Promise<string>;error?:string}>()
  useEffect(()=>{
    let live=true,generation=0
    const refresh=async()=>{
      const request=++generation
      try{
        const items=await window.studio.splashAssets(identity)
        if(!live || request!==generation)return
        const cache=new Map<string,Promise<string>>()
        setCatalogue({items,load(id){
          let entry=cache.get(id)
          if(!entry){entry=thumbnail(identity,id);cache.set(id,entry)}
          return entry
        }})
      }catch(reason){if(live && request===generation)setCatalogue({items:[],load:id=>thumbnail(identity,id),error:String(reason)})}
    }
    const stop=window.studio.splashChange(event=>{if(event.identity===identity)void refresh()})
    void refresh()
    return ()=>{live=false;stop()}
  },[identity])
  return catalogue
}

export function SplashAssets({identity,outroImage,matches,screen,selection,inspect,properties,disabled,useImage}:AssetInspection & {
  identity:string;outroImage:string;matches:import("../../core/asset-search").AssetMatch;screen:string;disabled:boolean;useImage?:(value:StageImageRef)=>Promise<boolean>
}){
  const catalogue=useSplashCatalogue(identity)
  const selected=selection?.kind==="splash"?catalogue?.items.find(asset=>asset.id===selection.id):undefined
  const items=catalogue?.items.filter(asset=>matches({terms:[asset.path,asset.id,asset.texture,asset.role,"Splash Images TXD",
    asset.error && "Unavailable",asset.error,...splashUses(asset,outroImage)],issue:asset.error,
    onScreen:screen==="MENUPAGE_OUTRO" && splashReference(asset)===outroImage}))
  return <section className="flex min-w-0 flex-col gap-2 p-2" aria-label="Splash image assets">
    <h2 className="text-sm font-medium">Splash Images</h2>
    {selected && catalogue && properties && createPortal(<section aria-label="Selected splash" className="min-w-0 rounded-md border p-2 text-xs">
      <PropertyOwner name={selected.texture??selected.path} descriptor="Splash Image"/>
      <SplashPreview key={selected.id} asset={selected} load={catalogue.load} large/>
      <p className="break-all">{selected.path}</p><p>{selected.role}</p>
      {selected.error?<p role="status">Unavailable · {selected.error}</p>:
        <p>{formatStudioNumber(selected.width!)} × {formatStudioNumber(selected.height!)} texels</p>}
      <p className="break-all">{selected.sha256}</p>
      {useImage && <Button size="sm" variant="outline" disabled={disabled || !!selected.error || splashReference(selected)===outroImage}
        onClick={()=>void useImage(splashReference(selected))}><Check data-icon="inline-start" aria-hidden/>Use Image</Button>}
      <SourceAssetUses key={"uses:"+selected.id} uses={splashUses(selected,outroImage)}/>
    </section>,properties)}
    {catalogue?.error?<p role="status">{catalogue.error}</p>:!items?<p role="status">Loading splash images…</p>:!items.length?
      <p className="text-xs text-muted-foreground">No matching splash images</p>:
      <ul className="grid gap-1">{items.map(asset=><li key={asset.id}><Button type="button" size="sm"
        className="h-auto w-full justify-start" variant={selected?.id===asset.id?"default":"ghost"}
        aria-label={asset.path} aria-pressed={selected?.id===asset.id} onClick={()=>inspect({kind:"splash",id:asset.id})}>
        <SplashPreview asset={asset} load={catalogue!.load}/><span className="truncate">{asset.texture??asset.path}</span>
      </Button></li>)}</ul>}
  </section>
}
