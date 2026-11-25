import {useMemo,type ReactNode} from "react"
import {frontendImages,type ImageId} from "../../core/image-resources"
import {outroImageField,splashReference,type StageImageRef} from "../../core/outro-stage"
import {ImageResourcePicker,type ImageResourceOption} from "./image-resource-picker"
import {SplashPreview,useSplashCatalogue} from "./splash-assets"

export function OutroImagePicker({identity,value,disabled,preview,commit,reset}:{
  identity:string;value:StageImageRef;disabled:boolean;preview:(value?:StageImageRef)=>void
  commit:(value:StageImageRef)=>void;reset:ReactNode
}){
  const catalogue=useSplashCatalogue(identity)
  const splashOptions=useMemo(()=>(catalogue?.items??[]).map(asset=>({
    value:splashReference(asset),label:asset.path,error:asset.error,
    thumbnail:<SplashPreview asset={asset} load={catalogue!.load}/>
  })),[catalogue])
  const items:ImageResourceOption<StageImageRef>[]=[...splashOptions,...Object.entries(frontendImages).map(([key,image])=>({
    value:key as ImageId,label:image.label,raster:key as ImageId,error:image.issue,
  }))]
  return <ImageResourcePicker identity={identity} field={outroImageField} label="Outro Image" value={value}
    items={items} disabled={disabled} preview={preview} commit={commit} reset={reset}/>
}
