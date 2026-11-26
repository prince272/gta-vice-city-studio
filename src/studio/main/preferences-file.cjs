const fs=require("node:fs/promises")
const {createHash,randomUUID}=require("node:crypto")

function preferencesFile(filename){
  let damaged,readFailed=false
  return {
    async read(){
      let bytes
      try {bytes=await fs.readFile(filename)}
      catch(error){readFailed=error.code!=="ENOENT";throw error}
      readFailed=false
      try{
        const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes))
        if(!value || typeof value!=="object" || Array.isArray(value))throw Error("Invalid Studio preferences.")
        damaged=undefined
        return value
      }catch(error){damaged=bytes;throw error}
    },
    async write(json){
      if(readFailed)throw Error("Studio could not read its preferences. The existing file has been preserved.")
      if(damaged){
        const backup=filename+".recovery-"+createHash("sha256").update(damaged).digest("hex")
        try {await fs.writeFile(backup,damaged,{flag:"wx"})}
        catch(error){
          if(error.code!=="EEXIST")throw error
          if(!(await fs.readFile(backup)).equals(damaged))throw Error("The preference recovery copy has changed.")
        }
        if(!(await fs.readFile(filename)).equals(damaged))throw Error("The preference file changed during recovery.")
      }
      const temporary=filename+"."+randomUUID()+".new"
      const handle=await fs.open(temporary,"wx")
      try{
        try{await handle.writeFile(json)}finally{await handle.close()}
        await fs.rename(temporary,filename)
        damaged=undefined
      }finally{await fs.rm(temporary,{force:true})}
    },
  }
}
module.exports={preferencesFile}
