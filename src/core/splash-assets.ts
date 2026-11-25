export interface SplashAsset {
  id:string;path:string;size:number;sha256:string;role:string
  texture?:string;width?:number;height?:number;error?:string
}

// Stock call sites with a resolved basename. Script-supplied names depend on the active script.
const loadingPairs=[[1,2],[3,4],[5,11],[6,8],[9,10],[7,12]]
function stockSplashUses(asset:SplashAsset):string[]{
  const base=asset.path.split("/").pop()?.replace(/\.txd$/i,"").toLowerCase()
  if(base==="loadsc0")return ["Initial loading artwork · LoadingScreen"]
  const island=/^splash([1-3])$/.exec(base??"")
  if(island){
    const uses=["Island loading artwork · GetLevelSplashScreen · level "+island[1]]
    if(island[1]==="1")uses.push("Saved-game loading artwork · CGame::InitialiseWhenRestarting")
    return uses
  }
  const loading=/^loadsc(\d+)$/.exec(base??"")
  const pair=loading?loadingPairs.findIndex(pair=>pair.includes(Number(loading[1]))):-1
  return pair>=0?["Random loading artwork · GetRandomSplashScreen · pair "+(pair+1)]:[]
}

export function splashUses(asset:SplashAsset,outroImage:string){
  const uses=stockSplashUses(asset)
  const reference="splash:"+asset.path.slice(asset.path.lastIndexOf("/")+1,-4).toLowerCase()
  if(reference===outroImage)uses.push("Outro Image · MENUPAGE_OUTRO/image/outro")
  else if(reference==="splash:outro")uses.push("Reset baseline · Outro Image · MENUPAGE_OUTRO/image/outro")
  return uses
}
