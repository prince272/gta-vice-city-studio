const { contextBridge, ipcRenderer, webUtils } = require("electron")
const bridge = {}
for(const name of ["skinAssets","skinModel","skinModels","skinTexture","skinButtons"]){
  bridge[name]=(...values)=>ipcRenderer.invoke("studio:"+name,...values)
}
bridge.droppedFolder = file => ipcRenderer.invoke("studio:droppedFolder",webUtils.getPathForFile(file))
for (const name of ["preferences", "layout", "camera", "documentWorkspace", "theme", "browse", "connect", "cancelConnection", "disconnect","beginGameDialog","endGameDialog","design","imagePixels","splashAssets","splashPixels","fontFaces", "copyElements", "edit", "play", "bounds", "hide", "stop", "exit"]) {
  bridge[name] = (...values) => ipcRenderer.invoke("studio:" + name, ...values)
}
for (const name of ["appearance", "gameFailure","connectionCheck","connectionCommit","gameText","splashChange","imageIssues","persistence"]) {
  bridge[name] = callback => {
    const listener = (_event, value) => callback(value)
    ipcRenderer.on("studio:" + name, listener)
    return () => ipcRenderer.removeListener("studio:" + name, listener)
  }
}
contextBridge.exposeInMainWorld("studio", bridge)
