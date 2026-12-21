
import { PassID } from '../core/Constants.js';
export { PassID }

export const UniformType = Object.freeze({
  FLOAT: 1,
  VEC2:  2,
  VEC3:  3,
  VEC4:  4,
  MAT4:  5,
  INT:   6,
  IVEC4: 7
});

export class UniformList
{
  constructor()
  {
    this.uniforms = new Map();
  }

  addUniform(type, name, value)
  {
    if(type == UniformType.FLOAT || type == UniformType.INT)
    {
      this.uniforms.set(name, {type: type, 
                               value: value?.values ?? value});
    }
    else
    {
      const raw = (ArrayBuffer.isView(value) || Array.isArray(value))
        ? value
        : (value?.values ?? value);
      const buffer = (type === UniformType.IVEC4) ? new Int32Array(raw)
                                                  : new Float32Array(raw);
      
      this.uniforms.set(name, {type: type, value: buffer});
    }
  }

  setUniform(name, value)
  {
    const entry = this.uniforms.get(name);
    if(!entry) return;

    if(entry.type === UniformType.FLOAT || entry.type === UniformType.INT)
    {
      entry.value = value?.values ?? value;
    }
    else
    {
      const raw = (ArrayBuffer.isView(value) || Array.isArray(value))
        ? value
        : (value?.values ?? value);
      entry.value.set(raw);
    }
  }


  has(name)
  {
    return this.uniforms.has(name);
  }

  get(name)
  {
    return this.uniforms.get(name)?.value;
  }

  destroy()
  {
    this.uniforms.clear();
  }
}


let nextMaterialID = 1;



export class Material extends UniformList
{
  constructor(passID = PassID.OPAQUE, shader = null)
  {
    super();
    this.id = nextMaterialID++; // To avoid bind duplication
    this.passID = passID;       // Render queue sort priority
    this.shader = shader;
    this.textures = new Map();
  }

  upload(shader = this.shader)
  {
    shader.uploadMaterial(this);
  }

  addTexture(name, texture)
  {
    this.textures.set(name, texture);
  }

  setTexture(name, texture)
  {
    this.textures.set(name, texture);
  }

  getTexture(name)
  {
    return this.textures.get(name) ?? null;
  }

  destroy()
  {
    super.destroy();
    this.textures.clear();
    this.shader = null;
  }
}



export class UBO 
{
  constructor(gl) 
  {
    const UBO_BINDING = 0;
    const UBO_SIZE = 52;
    this.gl = gl;
    this.bindingPoint = UBO_BINDING;

    this.data = new Float32Array(UBO_SIZE);

    this.viewProj  	= this.data.subarray(0, 16);
    this.cameraPos 	= this.data.subarray(16, 20);
    this.lightDir  	= this.data.subarray(20, 24);
    this.viewport  	= this.data.subarray(24, 28);
    this.params    	= this.data.subarray(28, 36);
    this.invViewProj    = this.data.subarray(36, 52);

    this.uboID = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.uboID);
    gl.bufferData(gl.UNIFORM_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, this.bindingPoint, this.uboID);


    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }

  setViewProj(mat44) 
  {
    const raw = ArrayBuffer.isView(mat44) ? mat44 : (mat44.values ?? mat44);
    this.viewProj.set(raw);
  }
  
  setInvViewProj(mat44) 
  {
    const raw = ArrayBuffer.isView(mat44) ? mat44 : (mat44.values ?? mat44);
    this.invViewProj.set(raw);
  }

  setCameraPos(x, y, z) 
  {
    if(x.get) 
    {
      this.cameraPos[0] = x.get(0);
      this.cameraPos[1] = x.get(1);
      this.cameraPos[2] = x.get(2);
    } 
    else 
    {
      this.cameraPos[0] = x;
      this.cameraPos[1] = y;
      this.cameraPos[2] = z;
    }
    this.cameraPos[3] = 1.0;
  }

  setLightDir(dx, dy, dz) 
  {
    if(dx.get) 
    {
      this.lightDir[0] = dx.get(0);
      this.lightDir[1] = dx.get(1);
      this.lightDir[2] = dx.get(2);
    } 
    else 
    {
      this.lightDir[0] = dx;
      this.lightDir[1] = dy;
      this.lightDir[2] = dz;
    }
    this.lightDir[3] = 0.0;
  }

  setViewport(width, height, pixelRatio = 1.0, orthoZoom = 1.0) 
  {
    this.viewport[0] = width;
    this.viewport[1] = height;
    this.viewport[2] = pixelRatio;
    this.viewport[3] = orthoZoom;
  }

  setParameters(idx, value) 
  {
    if(idx < 0 || idx >= this.params.length)
    {
      console.warn(`UBO.setParameters: index ${idx} out of bounds (0..${this.params.length - 1})`);
      return;
    }

    this.params[idx] = value;
  }

  upload() {
    if(this.uboID)
    {
      const gl = this.gl;
      gl.bindBuffer(gl.UNIFORM_BUFFER, this.uboID);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.data);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    }
  }

  destroy() {
    if(this.uboID)
    {
      this.gl.deleteBuffer(this.uboID);
      this.uboID = null;
      this.data.fill(0);
    }
  }
}


