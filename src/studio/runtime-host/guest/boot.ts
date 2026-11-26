import { ArchiveStreamer } from "../../../../vendors/wasm-com-br/packages/runtime/src/streaming"
import { mountPersistent } from "../../../../vendors/wasm-com-br/packages/runtime/src/saves"
import type { EmscriptenModule } from "../../../../vendors/wasm-com-br/packages/runtime/src/types"
import { formatStudioNumber } from "../../../core/number-format"
import { gameRevision, runtimeEntries } from "./wire"

const canvas = document.querySelector<HTMLCanvasElement>("#canvas")!
const sizeToRaster=()=>canvas.style.setProperty("--raster-ratio",String(canvas.width/Math.max(1,canvas.height)))
new MutationObserver(sizeToRaster).observe(canvas,{attributes:true,attributeFilter:["width","height"]})
sizeToRaster()
const status = document.querySelector<HTMLElement>("#progress")!
const directory = new URL("./", location.href)
const progress = (message: string) => { status.textContent = message }
const streamer = new ArchiveStreamer(message => console.error(message))
const gameRoot = "/gtavc"
type Engine = EmscriptenModule & {
  ccall(name:string,result:string,types:string[],args:unknown[]):number
  _StudioSuspendFrame(suspend:number):void
  _ViceSetResolution(width:number,height:number):void
}
let engine:Engine | undefined
let resumeFrame:(()=>void) | undefined
let signalReady:()=>void
let rejectReady:(reason:unknown)=>void
const ready=new Promise<void>((resolve,reject)=>{signalReady=resolve;rejectReady=reject})
ready.catch(()=>{})
Object.defineProperty(globalThis,"studioReady",{value:ready})
Object.defineProperty(globalThis,"studioPause", {value:()=>{
  if (resumeFrame) return
  Object.defineProperty(globalThis,"studioPlayBarrier",{configurable:true,
    value:new Promise<void>(resolve=>{resumeFrame=resolve})})
  engine?._StudioSuspendFrame(1)
  document.exitPointerLock()
  canvas.blur()
}})

async function mount(module: EmscriptenModule) {
  const response = await fetch(new URL("ViceAssets", directory))
  if (!response.ok) throw new Error("Game manifest unavailable")
  const listing = await response.json()
  const entries = runtimeEntries(listing?.entries)
  const streamThreshold = listing.streamThreshold
  if(!Number.isSafeInteger(streamThreshold) || streamThreshold<1)throw Error("Invalid game streaming threshold.")
  await streamer.ready
  module.FS.mkdirTree(gameRoot)
  let index = 0
  for (const entry of entries) {
    const url = new URL("game/" + entry.path.split("/").map(encodeURIComponent).join("/"), directory).href
    const cut = entry.path.lastIndexOf("/")
    const mount = gameRoot + "/" + entry.path.slice(0, cut)
    module.FS.mkdirTree(mount)
    if (entry.size >= streamThreshold) {
      streamer.mount(module, { mount, name: entry.path.slice(cut + 1), url, size: entry.size })
    } else {
      const file = await fetch(url)
      if (!file.ok) throw new Error("Could not load " + entry.path)
      const bytes=new Uint8Array(await file.arrayBuffer())
      if(bytes.length!==entry.size)throw Error("Game file length changed: " + entry.path)
      module.FS.writeFile(gameRoot + "/" + entry.path, bytes)
    }
    if ((++index % 25) === 0) progress(`Loading game files (${formatStudioNumber(index)}/${formatStudioNumber(entries.length)})`)
  }
  await mountPersistent(module, gameRoot + "/userfiles", console.info)
  module.FS.chdir(gameRoot)
}

async function boot() {
  if (!crossOriginIsolated) throw new Error("Game host requires an isolated browser context")
  const url = new URL("reVC.js", directory).href
  const readRevision = async () => {
    const response = await fetch(new URL("revision", directory))
    if (!response.ok) throw new Error("The saved revision could not be loaded")
    return gameRevision(await response.json())
  }
  const published = await readRevision()
  let preview=published.preview
  const { default: createGame } = await import(/* @vite-ignore */ url)
  await createGame({
    canvas, studioPreviewWidth:preview.width, studioPreviewHeight:preview.height, print: console.info, printErr: console.error,
    locateFile: (name: string) => new URL(name, directory).href,
    preRun: [(module: EmscriptenModule) => {
      module.addRunDependency("studio-assets")
      mount(module).then(() => module.removeRunDependency("studio-assets")).catch(failed)
    }],
    onRuntimeInitialized(this: Engine) {
      engine=this
      const apply = (data: typeof published) => {
        const metrics=new Float32Array(data.mainRows.flatMap((row:{x:number;y:number;scale:number})=>[row.x,row.y,row.scale]))
        if (!this.ccall("StudioInitializeRevision","number",["number","number","number","array","number"],
          [data.revision,data.logoX,data.logoY,new Uint8Array(metrics.buffer),metrics.length]))
          throw new Error("The engine rejected the saved revision")
      }
      apply(published)
      const resume=()=>{
        if (resumeFrame) {
          this._StudioSuspendFrame(0)
          Reflect.deleteProperty(globalThis,"studioPlayBarrier")
          resumeFrame()
          resumeFrame=undefined
        }
        canvas.focus()
      }
      Object.defineProperty(globalThis,"studioResume",{value:resume})
      Object.defineProperty(globalThis,"studioApplyRevision",{value:async () => {
        const saved=await readRevision()
        apply(saved)
        if(preview.width!==saved.preview.width || preview.height!==saved.preview.height){
          preview=saved.preview
          this._ViceSetResolution(preview.width,preview.height)
        }
        resume()
      }})
      // Only the diagnostic build supplies the source-side test operations.
      if ("_StudioMenuRequest" in this) Object.defineProperty(globalThis, "__studioEngine", { value: this })
      signalReady()
      progress("")
      canvas.focus()
    },
    onAbort: failed,
  })
}
function failed(reason: unknown) {
  rejectReady(reason)
  progress("Game startup failed. " + String(reason))
  console.error(status.textContent)
}
boot().catch(failed)
