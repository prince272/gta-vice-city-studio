import {useState} from "react"
import {Check,FolderOpen,ImagePlus,Replace,RotateCcw,Search,Trash2} from "lucide-react"
import {createPortal} from "react-dom"
import type {AssetInspection} from "./assets-browser"
import {Button} from "@/components/ui/button"
import {FieldError} from "@/components/ui/field"
import {imageDictionary,stockImages,frontendImages,frontendMasks,type ImageId,type MaskId} from "../../core/image-resources"
import type {AuthoredRevision,EditCommand} from "../../core/menu-document"
import {formatStudioNumber} from "../../core/number-format"
import {ResourceThumbnail} from "./image-resource-picker"
import type {AssetMatch,UsageSearch} from "../../core/asset-search"
import {PropertyOwner} from "./property-owner"

export function ImageAssets({matches,usage,sourceOnScreen,identity,saved,disabled,edit,assignment,selection,inspect,properties}:AssetInspection & {
  matches:AssetMatch;usage:UsageSearch;sourceOnScreen:ReadonlySet<string>;identity:string;saved:AuthoredRevision;disabled:boolean;edit:(request:EditCommand)=>Promise<boolean>;
  assignment:(id:ImageId|MaskId,mask:boolean)=>EditCommand|undefined
}){
  const [detail,setDetail]=useState<"uses"|"replace">()
  const rows=[
    ...Object.entries(frontendImages).map(([id,resource])=>({id,label:resource.label,image:id as ImageId,mask:false})),
    ...Object.entries(frontendMasks).map(([id,resource])=>({id,label:resource.label,image:resource.carrier as ImageId,mask:true})),
  ]
  const visible=rows.filter(item=>{
    const stock=Object.hasOwn(stockImages,item.image)
    const imported=saved.imageAssets[item.id as ImageId]
    const issue=saved.imageIssues?.[item.id]
    const uses=usage(saved.imageUses[item.id]??[])
    return matches({terms:[item.label,item.id,stock?imageDictionary(item.id):undefined,item.mask?"Mask":"Image",
      stock?"TXD":undefined,imported?(stock?"Replaced PNG":"Imported PNG"):undefined,
      issue?"Unavailable":undefined,issue,...uses.terms],imported:!!imported,issue,onScreen:uses.onScreen || sourceOnScreen.has(item.id)})
  })
  const selected=rows.find(item=>item.id===selection?.id && selection.kind===(item.mask?"mask":"image"))
  const metadata=selected && (selected.mask?stockImages[selected.image as keyof typeof stockImages]:frontendImages[selected.image])
  const stock=selected && Object.hasOwn(stockImages,selected.id)
  const imported=selected && saved.imageAssets[selected.id as keyof typeof saved.imageAssets]
  const uses=selected?saved.imageUses[selected.id]??[]:[]
  const command=selected && assignment(selected.id as ImageId|MaskId,selected.mask)
  return <section aria-label="Image assets" className="flex min-w-0 flex-col gap-2 p-2">
    <div className="flex items-center justify-between gap-1"><h2 className="text-sm font-medium">Images</h2>
      <Button variant="outline" size="sm" disabled={disabled} onClick={()=>void edit({command:"image-import"})}>
        <ImagePlus data-icon="inline-start" aria-hidden/>Import Image
      </Button></div>
    {visible.length===0?<p className="text-xs">No matching images</p>:
      <ul className="grid gap-1">{visible.map(item=><li key={item.id}>
        <Button variant={selected?.id===item.id?"default":"ghost"} size="sm" aria-pressed={selected?.id===item.id}
          aria-description={item.id} className="w-full justify-start" onClick={()=>{inspect({kind:item.mask?"mask":"image",id:item.id});setDetail(undefined)}}>
          <ResourceThumbnail identity={identity} image={item.image} mask={item.mask}/><span className="truncate">{item.label}</span>
        </Button></li>)}</ul>}
    {selected && metadata && properties && createPortal(<section aria-label="Selected image" className="grid gap-2 rounded-md border p-2 text-xs">
      <PropertyOwner name={selected.label} descriptor={selected.mask?"Mask":"Image"}/>
      <p className="break-all">{selected.id}</p>
      <p>{formatStudioNumber(metadata.width)} × {formatStudioNumber(metadata.height)} texels · {selected.mask?"Mask":imported?"Imported PNG":selected.id.split("/")[0]}</p>
      {Object.hasOwn(stockImages,selected.image) && <details><summary>Installed source</summary>
        <p className="break-all">{imageDictionary(selected.id)} · {selected.mask?frontendMasks[selected.id as MaskId].entry:
          stockImages[selected.image as keyof typeof stockImages].entry}</p>
        <p>{stockImages[selected.image as keyof typeof stockImages].compression===1?"DXT1":"DXT3"} · {formatStudioNumber(stockImages[selected.image as keyof typeof stockImages].width)} × {formatStudioNumber(stockImages[selected.image as keyof typeof stockImages].height)} texels</p>
      </details>}
      {imported && <details><summary>Source details</summary><p>{formatStudioNumber(imported.size)} bytes · {imported.alpha?"Alpha":"Opaque"} · RGBA8 · Single mip level</p>
        <p className="break-all">Source SHA-256 {imported.source}</p><p className="break-all">Raster SHA-256 {imported.raster}</p></details>}
      {saved.imageIssues?.[selected.id] && <FieldError>{saved.imageIssues[selected.id]}</FieldError>}
      <div className="flex flex-wrap gap-1">
        {command && <Button size="sm" variant="outline" disabled={disabled} onClick={()=>void edit(command)}>
          <Check data-icon="inline-start" aria-hidden/>Use {selected.mask?"Mask":"Image"}
        </Button>}
        <Button size="sm" variant="ghost" onClick={()=>setDetail(detail==="uses"?undefined:"uses")}>
          <Search data-icon="inline-start" aria-hidden/>Find Uses
        </Button>
        {!selected.mask && <Button size="sm" variant="ghost" disabled={disabled} onClick={()=>setDetail("replace")}>
          <Replace data-icon="inline-start" aria-hidden/>Replace Image
        </Button>}
        {imported && stock && <Button size="sm" variant="ghost" disabled={disabled} onClick={()=>void edit({command:"image-restore",asset:selected.id})}>
          <RotateCcw data-icon="inline-start" aria-hidden/>Reset Asset to Original
        </Button>}
        {imported && !stock &&
          <Button size="sm" variant="ghost" disabled={disabled || uses.length>0} title={uses.length?"Remove the listed uses before deleting this image.":undefined}
            onClick={()=>void edit({command:"image-delete",asset:selected.id})}><Trash2 data-icon="inline-start" aria-hidden/>Delete Image</Button>}
      </div>
      {detail && <><h3>Uses ({formatStudioNumber(uses.length)})</h3>
        {uses.length?<ul aria-label="Image uses">{uses.map(({owner,field,scope})=><li key={JSON.stringify([owner,field,scope])} className="mb-1 break-all">
          <strong>{saved.sharedDesigns[owner]?.name??saved.editor[owner]?.["core.name"]??saved.instances[owner]?.name??owner}</strong>
          {(saved.sharedDesigns[owner] || saved.instances[owner] || saved.editor[owner]?.["core.name"]) && <div>{owner}</div>}
          <div>{scope} · {field}</div></li>)}</ul>:<p>No uses</p>}
        {detail==="replace" && <Button size="sm" disabled={disabled} onClick={()=>void edit({command:"image-replace",asset:selected.id})}>
          <FolderOpen data-icon="inline-start" aria-hidden/>Choose Replacement
        </Button>}</>}
    </section>,properties)}
  </section>
}
