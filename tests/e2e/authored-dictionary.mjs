import assert from "node:assert/strict"

export function parseDictionary(bytes){
  assert.equal(bytes.toString("ascii",0,4),"TABL")
  assert.equal(bytes.readUInt32LE(4),12)
  assert.equal(bytes.toString("ascii",8,12),"MAIN")
  const table=bytes.readUInt32LE(16)
  assert.equal(bytes.toString("ascii",table,table+4),"TKEY")
  const keyStart=table+8, keyEnd=keyStart+bytes.readUInt32LE(table+4)
  assert.equal((keyEnd-keyStart)%12,0)
  assert.equal(bytes.toString("ascii",keyEnd,keyEnd+4),"TDAT")
  const data=keyEnd+8
  assert.equal(data+bytes.readUInt32LE(keyEnd+4),bytes.length)
  const values={}
  for(let at=keyStart;at<keyEnd;at+=12){
    const key=bytes.toString("ascii",at+4,at+12).replace(/\0+$/u,"")
    const start=data+bytes.readUInt32LE(at)
    let end=start
    while(end+1<bytes.length && bytes.readUInt16LE(end)!==0)end+=2
    assert.ok(end+1<bytes.length,"The saved caption must have a UTF-16 terminator")
    values[key]=bytes.toString("utf16le",start,end)
  }
  return values
}
