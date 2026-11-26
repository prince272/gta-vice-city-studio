import {createHash} from "node:crypto"
import fs from "node:fs/promises"
import path from "node:path"

// Read the pixels and their publication metadata in the same renderer task.
export async function captureFrame(canvas) {
  const data=await canvas.evaluate(node=>({
    png:node.toDataURL("image/png"),width:node.width,height:node.height,metadata:{...node.dataset},
  }))
  return decodeFrame(data)
}

export function decodeFrame({png,...data}) {
  const bytes=Buffer.from(png.slice(png.indexOf(",")+1),"base64")
  return {...data,bytes,sha256:createHash("sha256").update(bytes).digest("hex")}
}

export async function retainFrame(output,evidence,file,frame,details) {
  const {bytes,...observation}=frame
  await fs.writeFile(path.join(path.dirname(output),file),bytes)
  const frames=evidence.paintFrames??=[]
  frames.push({...details,file,...observation})
}
