import { useEffect, useRef, useState } from "react"
import { Circle, CircleAlert, CircleCheck, FolderOpen, LoaderCircle } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"

type Connection = NonNullable<Awaited<ReturnType<Window["studio"]["connect"]>>>
const installationChecks = [
  { pending:"Check installation folder", complete:"Installation folder found" },
  { pending:"Verify game files", complete:"Game files verified" },
  { pending:"Open Studio data", complete:"Studio data opened" },
]
const checkpoints = {
  folder: { row:0, text:"Checking installation folder…" },
  executable: { row:1, text:"Looking for gta-vc.exe…" },
  files: { row:1, text:"Verifying game files…" },
  studio: { row:2, text:"Opening Studio data…" },
}
function connectionError(error:unknown) {
  return String(error).replace(/^Error: /,"").replace(/^Error invoking remote method 'studio:[^']+': (?:Error: )?/,"")
}
export function ConnectDialog({ open, setOpen, folder, setFolder, connected,closed,finalFocus }: {
  open: boolean; setOpen: (open: boolean) => void; folder: string
  setFolder: (path: string) => void; connected: (value: Connection) => void;closed:()=>void;finalFocus:()=>boolean|HTMLElement|null
}) {
  const operation = useRef<string|null>(null)
  const selection = useRef(0)
  const [choosing,setChoosing]=useState(false)
  const [checkpoint,setCheckpoint]=useState<keyof typeof checkpoints>("folder")
  const [phase,setPhase] = useState<"idle"|"validating"|"committing">("idle")
  const busy = phase !== "idle"
  const [error, setError] = useState("")
  const currentStep = busy || error ? checkpoints[checkpoint].row : 0
  const status = busy ? checkpoints[checkpoint].text : ""
  useEffect(()=>window.studio.connectionCheck(({id,check})=>{
    if(operation.current===id) setCheckpoint(check==="folder" ? "executable" : "files")
  }),[])
  useEffect(()=>window.studio.connectionCommit(id=>{
    if(operation.current===id){setCheckpoint("studio");setPhase("committing")}
  }),[])
  const change = (path: string) => { setFolder(path); setError(""); setCheckpoint("folder") }
  async function choose(load:()=>Promise<string|null>) {
    const token=++selection.current
    setChoosing(true)
    try {
      const path=await load()
      if(token===selection.current && path) change(path)
    }catch(e){
      if(token===selection.current){setCheckpoint("folder");setError(connectionError(e))}
    }
    finally{if(token===selection.current) setChoosing(false)}
  }
  function dismiss() {
    if(operation.current){
      if(phase!=="committing") window.studio.cancelConnection(operation.current).catch(e=>setError(connectionError(e)))
      return
    }
    setError("")
    selection.current++
    setChoosing(false)
    setOpen(false)
  }
  return <Dialog open={open} onOpenChangeComplete={next=>{if(!next)closed()}}
    onOpenChange={next => { if (!next) dismiss() }}>
    <DialogContent className="connect-dialog sm:max-w-md" showCloseButton={false} finalFocus={finalFocus}
      onDragOver={event=>{
        if(event.dataTransfer.types.includes("Files")){
          event.preventDefault();event.dataTransfer.dropEffect=busy?"none":"copy"
        }
      }}
      onDrop={event=>{
        event.preventDefault()
        if(busy) return
        const files=Array.from(event.dataTransfer.files)
        if(files.length!==1){
          selection.current++;setChoosing(false);setCheckpoint("folder");setError("Drop one installation folder.");return
        }
        void choose(()=>window.studio.droppedFolder(files[0]))
      }}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><FolderOpen aria-hidden="true" className="size-4 shrink-0"/>Connect Game</DialogTitle>
        <DialogDescription className="text-xs leading-4">
          Choose your Vice City folder. Studio will check it before connecting.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={async event => {
        event.preventDefault()
        if (operation.current || choosing || !folder.trim()) return
        const id = crypto.randomUUID()
        operation.current=id
        setPhase("validating"); setError(""); setCheckpoint("folder")
        try {
          const result = await window.studio.connect(folder.trim(),id)
          if (operation.current!==id) return
          if (result) connected(result)
          setOpen(false)
        }
        catch (e) { setError(connectionError(e)) }
        finally { if(operation.current===id){operation.current=null;setPhase("idle")} }
      }}>
        <Field><FieldLabel htmlFor="installation">Installation Folder</FieldLabel>
          <div className="connection-folder" data-state={error ? "invalid" : phase}>
            <InputGroup className="flex-1">
              <InputGroupAddon aria-hidden="true">
                <FolderOpen aria-hidden="true"/>
              </InputGroupAddon>
              <InputGroupInput id="installation" value={folder} readOnly={busy} title={folder || undefined} className="read-only:text-muted-foreground"
                placeholder="Select the game installation folder…"
                aria-invalid={!!error} aria-describedby="connection-status" onChange={event => {
                  selection.current++;setChoosing(false);change(event.target.value)
                }} />
            </InputGroup>
            <Button type="button" variant="outline" disabled={busy||choosing} onClick={()=>choose(()=>window.studio.browse())}>
              <FolderOpen data-icon="inline-start" aria-hidden="true" />Browse
            </Button>
          </div>
          <ScrollArea className="connection-feedback">
            <p id="connection-status" role="status" className="sr-only">{error || status}</p>
            <ol className="connection-checks" aria-label="Installation checks" role="list">
              {installationChecks.map((step,index)=>{
                const state = index < currentStep ? "complete"
                  : index > currentStep ? "pending" : error ? "error" : busy ? "active" : "pending"
                const Icon = state === "complete" ? CircleCheck
                  : state === "active" ? LoaderCircle : state === "error" ? CircleAlert : Circle
                const text = state === "error" ? error
                  : state === "active" ? status : step[state]
                return <li key={step.pending} data-state={state} aria-current={state==="active" ? "step" : undefined}>
                  <Icon aria-hidden="true" className={state==="active" ? "motion-safe:animate-spin" : undefined} />
                  <span>{text}</span>
                </li>
              })}
            </ol>
          </ScrollArea>
        </Field>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={phase==="committing"} onClick={dismiss}>Cancel</Button>
          <Button type="submit" disabled={busy || choosing || !folder.trim()}>Connect</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
