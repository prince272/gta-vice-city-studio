import type {Point} from "./menu-document"

export const radarSprites=["","radar_centre","arrow","radar_north","radar_avery","radar_biker","radar_cortez","radar_diaz",
  "radar_kent","radar_lawyer","radar_phil","bikers","boatyard","club","cubans","filmstudio","gun","haitians","hardware",
  "radar_save","radar_strip","icecream","kcabs","lovefist","printworks","property","SunYard","spray","tshirt","tommy","phone",
  "RWildstyle","RFlash","RKchat","RFever","RVRock","RVCPR","REspantoso","REmotion","RWave","radar_waypoint"]
export const waypointSprite=40
const legendNumbers=[0,0,1,0,2,3,4,5,6,7,8,3,9,10,11,12,13,14,15,16,37,17,18,19,20,21,36,22,23,24,25,26,27,28,29,30,31,32,33,34,38]
export function radarWording(sprite:number){
  const number=sprite===-1?35:sprite===-2?38:legendNumbers[sprite]
  return number?"LG_"+String(number).padStart(2,"0"):undefined
}
export type RadarTrace={slot:number;world:Point;z:number;sprite:number;size:number;colour:string}
export type RadarSnapshot={player?:(Point & {z:number});traces:RadarTrace[];name:string}
// Coordinate blips have serialized world positions. Entity blips rely on
// live pool handles that only the running game can dereference.
export function readMapSave(bytes:Uint8Array,name:string):RadarSnapshot{
  const error=()=>new Error("Choose a supported Vice City PC save containing the player and radar blocks.")
  if(bytes.length<32 || bytes.length>4*1024*1024)throw error()
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u32=(at:number)=>data.getUint32(at,true),u16=(at:number)=>data.getUint16(at,true),f=(at:number)=>data.getFloat32(at,true)
  let checksum=0
  for(let i=0;i<bytes.length-4;i++)checksum=(checksum+bytes[i])>>>0
  if(checksum!==u32(bytes.length-4))throw error()
  const blocks:{at:number;end:number}[]=[]
  for(let offset=0;blocks.length<12;){
    if(offset+4>bytes.length-4)throw error()
    const length=u32(offset),at=offset+4,end=at+length
    if(!length || end>bytes.length-4)throw error()
    blocks.push({at,end});offset=at+Math.ceil(length/4)*4
  }
  const nested=(index:number)=>{
    const {at,end}=blocks[index]
    if(at+4>end || at+4+u32(at)>end)throw error()
    return {at:at+4,end:at+4+u32(at)}
  }
  const radar=nested(11),ped=nested(1),traces:RadarTrace[]=[]
  // sRadarTraceSave is 48 packed bytes in Radar.h, including its int16 sprite.
  if(radar.end-radar.at!==8+75*48 || u32(radar.at)!==0x00524452 || u32(radar.at+4)!==75*48)throw error()
  const bright=["712b49","5fa06a","80a7f3","e1e1e1","ffff00","ff00ff","00ffff"]
  const dark=["7f0000","007f00","00007f","7f7f7f","7f7f00","7f007f","007f7f"]
  for(let slot=0;slot<75;slot++){
    const at=radar.at+8+slot*48,kind=u32(at+8),display=u16(at+44),sprite=u16(at+46)
    if(!bytes[at+39] || (kind!==4 && kind!==5) || (display!==2 && display!==3) || sprite>=radarSprites.length)continue
    const world={x:f(at+16),y:f(at+20)},z=f(at+32)
    if(![world.x,world.y,z].every(Number.isFinite))throw error()
    const colour=u32(at),rgb=(bytes[at+38]?bright:dark)[colour]??(colour>>>8).toString(16).padStart(6,"0")
    traces.push({slot,world,z,sprite:sprite || -1,size:data.getInt16(at+42,true),colour:"#"+rgb})
  }
  // Print order in DrawBlips puts phones before the persistent service blips.
  const group=(sprite:number)=>sprite===30?0:[16,18,19,27].includes(sprite)?1:2
  traces.sort((a,b)=>group(a.sprite)-group(b.sprite))
  let player:RadarSnapshot["player"]
  if(ped.end-ped.at>=78 && u32(ped.at)===1 && u32(ped.at+4)===0){
    const at=ped.at+4+4+2+4+52
    player={x:f(at),y:f(at+4),z:f(at+8)}
    if(!Object.values(player).every(Number.isFinite))throw error()
  }
  return {name,player,traces}
}
