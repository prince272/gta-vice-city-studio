import {skinCameraValue,type SkinModel} from "../core/skin-setup"

export interface SkinPosePresenter{
  HEAPF32:Float32Array
  _studioSkinPose(width:number,height:number,fov:number,angle:number,turn:number,elapsed:number,threshold:number,
    authoredLight:number,r:number,g:number,b:number,a:number):number
}

// Use an isolated framebuffer and camera. Neither the connected game camera
// nor its player texture is read back, replaced or advanced by Design.
export function playerPreview(model:SkinModel,bitmap:ImageBitmap){
  const canvas=document.createElement("canvas")
  const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,depth:true,premultipliedAlpha:false,preserveDrawingBuffer:true})
  if(!gl)throw Error("The player preview needs WebGL 2.")
  const program=gl.createProgram()!
  function shader(type:number,code:string){
    const shader=gl!.createShader(type)!
    gl!.shaderSource(shader,code);gl!.compileShader(shader)
    if(!gl!.getShaderParameter(shader,gl!.COMPILE_STATUS)){
      const error=gl!.getShaderInfoLog(shader);gl!.deleteShader(shader)
      throw Error("The player preview shader could not initialize. "+error)
    }
    gl!.attachShader(program,shader);gl!.deleteShader(shader)
  }
  try{
    shader(gl.VERTEX_SHADER,`#version 300 es
      layout(location=0) in vec3 position;
      layout(location=1) in vec2 uv;
      uniform vec3 origin;
      uniform vec2 projection;
      uniform vec4 viewport;
      uniform vec2 turn;
      out vec2 textureUV;
      void main() {
        vec3 camera=origin+vec3(turn.x*position.x+turn.y*position.z,position.y,-turn.y*position.x+turn.x*position.z);
        vec2 projected=vec2(-camera.x*projection.x,camera.y*projection.y);
        gl_Position=vec4(projected*viewport.xy+camera.z*viewport.zw,1.00002*camera.z-0.0200002,camera.z);
        textureUV=uv;
      }`)
    shader(gl.FRAGMENT_SHADER,`#version 300 es
      precision mediump float;
      uniform sampler2D skin;
      uniform vec4 ambient;
      in vec2 textureUV;
      out vec4 colour;
      void main() {colour=texture(skin,textureUV)*ambient;}`)
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error("The player preview program could not initialize.")
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER,model.attributes,gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,32,0)
    gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,32,24)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,model.indices,gl.STATIC_DRAW)
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,bitmap)
    gl.enable(gl.DEPTH_TEST)
  }catch(error){gl.getExtension("WEBGL_lose_context")?.loseContext();throw error}
  const uniforms=Object.fromEntries(["origin","projection","viewport","turn","ambient"].map(key=>[key,gl.getUniformLocation(program,key)]))
  return {
    close(){gl.getExtension("WEBGL_lose_context")?.loseContext()},
    draw(width:number,height:number,pose:Float32Array,camera:Record<string,number>|undefined,viewport:{x:number;y:number;width:number;height:number}){
      if(canvas.width!==width)canvas.width=width
      if(canvas.height!==height)canvas.height=height
      gl.viewport(0,0,width,height);gl.disable(gl.SCISSOR_TEST)
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      if(skinCameraValue(camera,"sp.skin.preview.clip")){
        const left=Math.floor(viewport.x),bottom=Math.floor(height-viewport.y-viewport.height)
        gl.scissor(left,bottom,Math.ceil(viewport.x+viewport.width)-left,Math.ceil(height-viewport.y)-bottom)
        gl.enable(gl.SCISSOR_TEST)
      }
      gl.uniform3f(uniforms.origin,skinCameraValue(camera,"sp.skin.preview.x"),skinCameraValue(camera,"sp.skin.preview.y"),skinCameraValue(camera,"sp.skin.preview.z"))
      gl.uniform2f(uniforms.projection,pose[1],pose[2])
      gl.uniform4f(uniforms.viewport,viewport.width/width,viewport.height/height,
        (2*viewport.x+viewport.width)/width-1,1-(2*viewport.y+viewport.height)/height)
      gl.uniform2f(uniforms.turn,pose[3],pose[4])
      gl.uniform4f(uniforms.ambient,pose[5],pose[6],pose[7],pose[8])
      gl.drawElements(gl.TRIANGLES,model.indices.length,gl.UNSIGNED_SHORT,0)
      return canvas
    },
  }
}
