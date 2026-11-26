function serializeServiceInput(input) {
  try {
    return JSON.stringify(input,function(key,value) {
      const supplied=this[key]
      if(supplied===null || typeof supplied==="string" || typeof supplied==="boolean" ||
          Number.isFinite(supplied) || Array.isArray(supplied))return value
      // Renderer commands use optional object properties. Missing array
      // elements, in contrast, would silently become explicit null values.
      if(supplied===undefined && !Array.isArray(this))return undefined
      if(typeof supplied==="object"){
        const prototype=Object.getPrototypeOf(supplied)
        if(prototype===Object.prototype || prototype===null)return value
      }
      throw new TypeError()
    })
  } catch {
    throw new TypeError("Studio requests require valid JSON values with finite numbers.")
  }
}
module.exports = {serializeServiceInput}
