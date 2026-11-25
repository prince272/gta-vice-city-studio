type StudioAppearance = {theme:"light"|"dark"|"system";dark:boolean}
interface Window {
  studio: {
    preferences(): Promise<StudioAppearance & { recent: string; layouts:Partial<Record<"across"|"down",Record<string,number>>> }>
    layout(group:"across"|"down",value:Record<string,number>):Promise<void>
    camera(session:string,id:string,view:import("../../core/menu-document").CanvasView):Promise<void>
    documentWorkspace(session:string,state:import("../../core/menu-document").DocumentWorkspace):Promise<void>
    theme(value: StudioAppearance["theme"]): Promise<StudioAppearance>
    browse(): Promise<string | null>
    droppedFolder(file:File):Promise<string>
    disconnect(session:string):Promise<void>
    beginGameDialog(session:string):Promise<string|null>
    endGameDialog(token:string,bounds:DOMRectInit):Promise<boolean>
    cancelConnection(id:string): Promise<boolean>
    connectionCheck(callback:(value:{id:string;check:"folder"|"executable"})=>void):()=>void
    connectionCommit(callback:(id:string)=>void):()=>void
    imageIssues(callback:(value:{identity:string;revision:number;issues:Record<string,string>})=>void):()=>void
    gameText(callback:(value:{identity:string;gameText:import("../../core/game-text").GameTextInventory})=>void):()=>void
    connect(folder: string, id:string): Promise<{ name: string; files: number; identity: string; screens: import("../../core/menu-document").MenuDocument[];
      englishText:Record<string,string>;
      gameText:import("../../core/game-text").GameTextInventory;
      authored:import("../../core/menu-document").AuthoredRevision;views:Record<string,import("../../core/menu-document").CanvasView>;
      documents:import("../../core/menu-document").DocumentWorkspace } | null>
    copyElements(session:string,revision:number,elements:string[]):Promise<string>
    edit(command:import("../../core/menu-document").EditCommand & {identity:string;revision:number}):
      Promise<import("../../core/menu-document").AuthoredRevision>
    play(bounds: DOMRectInit): Promise<void>
    bounds(bounds: DOMRectInit): Promise<void>
    imagePixels(session:string,asset:string,raster:string):Promise<{bytes:Uint8Array<ArrayBuffer>|null;width:number;height:number}>
    splashAssets(session:string):Promise<import("../../core/splash-assets").SplashAsset[]>
    splashPixels(session:string,id:string):Promise<{width:number;height:number;rgba:Uint8Array<ArrayBuffer>}>
    splashChange(callback:(event:{identity:string})=>void):()=>void
    fontFaces(session:string):Promise<import("../../core/font-resources").StudioFontFace[]>
    design(session:string): Promise<{module:Uint8Array<ArrayBuffer>; dictionary:Uint8Array<ArrayBuffer>;
      fonts:import("../../core/font-resources").StudioFontData[]}>
    hide(): Promise<void>
    stop(): Promise<void>
    exit(): Promise<void>
    appearance(callback: (value:StudioAppearance) => void): () => void
    gameFailure(callback: (reason: string) => void): () => void
  }
}
