import { useEffect, useRef, useState } from "react"
import { CircleAlert, CircleCheck, FolderOpen, LoaderCircle } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"

type Connection = NonNullable<Awaited<ReturnType<Window["studio"]["connect"]>>>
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
  const [phase,setPhase] = useState<"idle"|"validating"|"committing">("idle")
  const busy = phase !== "idle"
  const [error, setError] = useState("")
  const checking = phase === "validating"
  const status = checking ? "Checking installation…"
    : phase === "committing" ? "Opening Studio data…" : ""
  const FolderIcon = error ? CircleAlert : phase === "committing" ? CircleCheck
    : checking ? LoaderCircle : FolderOpen
  useEffect(()=>window.studio.connectionCommit(id=>{
    if(operation.current===id) setPhase("committing")
  }),[])
  const change = (path: string) => { setFolder(path); setError("") }
  async function choose(load:()=>Promise<string|null>) {
    const token=++selection.current
    setChoosing(true)
    try {
      const path=await load()
      if(token===selection.current && path) change(path)
    }catch(e){if(token===selection.current) setError(connectionError(e))}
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
          selection.current++;setChoosing(false);setError("Drop one installation folder.");return
        }
        void choose(()=>window.studio.droppedFolder(files[0]))
      }}>
      <DialogHeader><DialogTitle>Connect Game</DialogTitle></DialogHeader>
      <form onSubmit={async event => {
        event.preventDefault()
        if (operation.current || choosing || !folder.trim()) return
        const id = crypto.randomUUID()
        operation.current=id
        setPhase("validating"); setError("")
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
                <FolderIcon className={checking && !error ? "text-foreground motion-safe:animate-spin" : undefined} />
              </InputGroupAddon>
              <InputGroupInput id="installation" value={folder} disabled={busy}
                placeholder="Select the game installation folder…"
                aria-invalid={!!error} aria-describedby="connection-status" onChange={event => {
                  selection.current++;setChoosing(false);change(event.target.value)
                }} />
            </InputGroup>
            <Button type="button" variant="outline" disabled={busy||choosing} onClick={()=>choose(()=>window.studio.browse())}>
              <FolderOpen aria-hidden="true" />Browse
            </Button>
          </div>
          <div className="connection-feedback">
            <div id="connection-status">
              <p role="status" className={!error && phase==="committing" ? "connection-notice connection-found" : "sr-only"}>
                {!error && phase==="committing" && <CircleCheck aria-hidden="true" />}
                {!error && status}
              </p>
              {error && <Alert variant="destructive" className="connection-notice connection-error"><CircleAlert aria-hidden="true" />
                <AlertDescription className="text-xs">{error}</AlertDescription>
              </Alert>}
            </div>
          </div>
        </Field>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={phase==="committing"} onClick={dismiss}>Cancel</Button>
          <Button type="submit" disabled={busy || choosing || !folder.trim()}>Connect</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
}
