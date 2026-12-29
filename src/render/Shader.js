import { Material, UniformList, UniformType } from './Material.js';

export const GLSL_GLOBAL_UBO = `layout(std140) uniform GlobalUBO {mat4 u_viewProj; vec4 u_cameraPos; vec4 u_lightDir; vec4 u_viewport; vec4 u_params[2]; mat4 u_invViewProj;};`;

const LIGHTING_GLSL = `
#include "LightUBO"

uniform sampler2D u_shadowAtlas;
uniform sampler2D u_gpuShadowAtlas;
uniform vec2 u_shadowParams; // x = nbSamples, y = maxNbLights

#ifdef USE_HEIGHT_MAP
  uniform sampler2D u_heightMap;
  uniform float u_heightScale;
  uniform float u_heightShadowStrength;

  float computeHeightShadow(vec2 uv, vec3 L, mat3 TBN)
  {
    float strength = u_heightShadowStrength;
    if (strength <= 0.0) return 1.0;

    // Project light direction into tangent space
    vec3 tL = normalize(vec3(dot(L, TBN[0]), dot(L, TBN[1]), dot(L, TBN[2])));
    if (tL.z <= 0.02) return 1.0 - strength;

    float h0 = texture(u_heightMap, uv).r;
    float scale = (u_heightScale != 0.0) ? u_heightScale : 0.04;
    vec2 rayStep = (tL.xy / max(tL.z, 0.15)) * scale * 0.125;

    float shadow = 0.0;
    vec2 curUV = uv;
    for (int s = 1; s <= 8; ++s)
    {
      curUV += rayStep;
      float curH = texture(u_heightMap, curUV).r;
      float expectedH = h0 + float(s) * 0.125 * (1.0 - h0);
      float diff = curH - expectedH;
      if (diff > 0.0)
      {
        shadow = max(shadow, clamp(diff * 4.0, 0.0, 1.0));
      }
    }
    return 1.0 - shadow * clamp(strength, 0.0, 1.0);
  }
#endif

float sampleShadow1D(int shadowIdx, vec2 lightXY, vec2 fragXY, float bias, float softness)
{
  if (shadowIdx < 0 || u_shadowParams.y <= 0.0) return 1.0;

  vec2 d = fragXY - lightXY;
  float fragDist = length(d);
  if (fragDist <= 0.0001) return 1.0;

  float angle = atan(d.y, d.x);
  float uCenter = (angle + 3.14159265359) / 6.28318530718;
  float v = (float(shadowIdx) + 0.5) / u_shadowParams.y;
  float du = softness / max(u_shadowParams.x, 1.0);

  float vis = 0.0;
  for (int k = -1; k <= 1; ++k)
  {
    float u = fract(uCenter + float(k) * du);
    float blockerDist = min(texture(u_shadowAtlas, vec2(u, v)).r, texture(u_gpuShadowAtlas, vec2(u, v)).r);
    vis += step(fragDist - bias, blockerDist);
  }
  return vis / 3.0;
}

vec3 computeLighting(vec3 worldPos, vec3 N, vec3 V, vec3 albedo, float shininess, vec3 ambient, vec2 uv, mat3 TBN)
{
  vec3 totalLight = ambient;

  int count = u_lightMeta.x;
  for (int i = 0; i < count; ++i)
  {
    int type       = int(u_lightPosType[i].w + 0.5);
    vec3 lPos      = u_lightPosType[i].xyz;
    vec3 lDir      = u_lightDirRadius[i].xyz;
    float radius   = max(u_lightDirRadius[i].w, 0.001);
    vec3 lCol      = u_lightColInt[i].rgb;
    float inCos    = u_lightColInt[i].w;
    float outCos   = u_lightConeShadow[i].x;
    int shadowIdx  = int(floor(u_lightConeShadow[i].y + 0.5));
    float bias     = u_lightConeShadow[i].z;
    float softness = u_lightConeShadow[i].w;

    vec3 L;
    float atten = 1.0;
    float shadow = 1.0;

    if (type == 1) // DIRECTIONAL
    {
      L = normalize(-lDir);
    }
    else // POINT (2) or SPOT (3)
    {
      vec3 toLight = lPos - worldPos;
      float dist = length(toLight);
      L = toLight / max(dist, 0.0001);

      float falloff = clamp(1.0 - (dist / radius), 0.0, 1.0);
      atten = falloff * falloff;

      if (type == 3) // SPOT
      {
        float theta = dot(-L, normalize(lDir));
        atten *= smoothstep(outCos, inCos, theta);
      }

      shadow = sampleShadow1D(shadowIdx, lPos.xy, worldPos.xy, bias, softness);
    }

    float ndotl = max(dot(N, L), 0.0);

    #ifdef USE_HEIGHT_MAP
      if (ndotl > 0.0)
      {
        shadow *= computeHeightShadow(uv, L, TBN);
      }
    #endif

    vec3 contrib = lCol * ndotl;

    if (shininess > 0.0 && ndotl > 0.0)
    {
      vec3 H = normalize(L + V);
      float spec = pow(max(dot(N, H), 0.0), shininess);
      contrib += lCol * (spec * 0.35);
    }

    totalLight += contrib * (atten * shadow);
  }

  return albedo * totalLight;
}
`;



let nextShaderID = 1;

export class Custom_Shader_Text
{
  constructor(body = "", uniforms = "")
  {
    this.shader_body = body;
    this.uniforms = uniforms;
  }
}

function preprocessShader(src, maxLights = 8, defines = "", customText = null)
{
  let out = src.replace(/^\r?\n/, '');
  if (defines)
  {
    // Insert defines immediately after the #version 300 es line
    out = out.replace(/^(#version\s+300\s+es\s*\r?\n)/, `$1${defines}\n`);
  }
    if (customText)
  {
    const uniforms = typeof customText === "string" ? "" : (customText.uniforms ?? customText.custom_uniforms ?? "");
    const body = typeof customText === "string" ? customText : (customText.shader_body ?? customText.custom_shader_body ?? "");


    out = out.replace("//CUSTOM_UNIFORMS", uniforms);
    if (body)
    {
      out = out.replace(/^(#version\s+300\s+es\s*\r?\n)/, `$1#define CUSTOM_SHADER_ACTIVE\n`)
               .replace("//CUSTOM_SHADER_BODY", body);
    }
  }


  return out.replace(/^\s*#include\s+"Lighting"\s*$/gm, LIGHTING_GLSL)
            .replace(/^\s*#include\s+"GlobalUBO"\s*$/gm, GLSL_GLOBAL_UBO)
            .replace(/^\s*#include\s+"LightUBO"\s*$/gm, buildLightUBO(maxLights));
}



function buildLightUBO(maxLights = 8)
{
  return `layout(std140) uniform LightUBO { ivec4 u_lightMeta; vec4 u_lightPosType[${maxLights}]; vec4 u_lightDirRadius[${maxLights}]; vec4 u_lightColInt[${maxLights}]; vec4 u_lightConeShadow[${maxLights}]; };`;
}


export class Shader
{
  constructor(gl, vsSource, fsSource, maxLights = 8, 
              defines = "", customFS = "", modelNames = ["u_model"])
  {
    this.gl = gl;
    this.id = nextShaderID++;

    this.reservedUniforms = new Set(modelNames);

    this.glProgramID = gl.createProgram();

    let vs = this.createShaderPhase(gl, vsSource, gl.VERTEX_SHADER, maxLights, defines);
    let fs = this.createShaderPhase(gl, fsSource, gl.FRAGMENT_SHADER, maxLights, defines, customFS);

    gl.linkProgram(this.glProgramID);
  
    this.detachShaderPhase(gl, vs);
    this.detachShaderPhase(gl, fs);

    if(!gl.getProgramParameter(this.glProgramID, gl.LINK_STATUS))
    {
      const log = gl.getProgramInfoLog(this.glProgramID);
      gl.deleteProgram(this.glProgramID);
      this.glProgramID = null;
      throw new Error("Program link error:\n"+log);
    }

    const uboIdx = gl.getUniformBlockIndex(this.glProgramID, "GlobalUBO");

    if(uboIdx !== gl.INVALID_INDEX)
      gl.uniformBlockBinding(this.glProgramID, uboIdx, 0);

    const lightUboIdx = gl.getUniformBlockIndex(this.glProgramID, "LightUBO");

    if(lightUboIdx !== gl.INVALID_INDEX)
      gl.uniformBlockBinding(this.glProgramID, lightUboIdx, 1);

    this.uniforms = [];
    this.uModelLocations = new Map();
    for(let i = 0; i < modelNames.length; i++)
    {
      this.uModelLocations.set(modelNames[i], null);
    }
    this.reflectUniforms();
  }

  reflectUniforms()
  {
    const gl = this.gl;
    const program = this.glProgramID;
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    let nextTextureUnit = 0;

    for(let i = 0; i < count; i++)
    {
      const info = gl.getActiveUniform(program, i);
      if(!info) continue;

      const loc = gl.getUniformLocation(program, info.name);

      if(loc === null) continue;

      const name = (info.size > 1 && info.name.endsWith("[0]")) ?
                    info.name.slice(0, -3) : info.name;

      if(this.reservedUniforms.has(name))
      {
        if(this.uModelLocations.has(name))
          this.uModelLocations.set(name, loc);
        continue;
      }

      const isSampler = (info.type === gl.SAMPLER_2D || 
                         info.type === gl.SAMPLER_CUBE || 
                         info.type === gl.SAMPLER_2D_ARRAY || 
                         info.type === gl.SAMPLER_3D);

      this.uniforms.push({name, loc, type: info.type, size: info.size,
        isSampler, 
        defaultUnit: isSampler ? nextTextureUnit++:-1,
        defaultValue: isSampler ? null:this.getDefaultValue(gl,info.type, info.size)});
    }
  }
 
  ignoreUniform(name)
  {
    this.reservedUniforms.add(name);
    const idx = this.uniforms.findIndex(u => u.name === name);
    if(idx !== -1) this.uniforms.splice(idx, 1);
  }

  getDefaultValue(gl, glType, size)
  {
    switch (glType) {
      case gl.FLOAT:      
        return size > 1 ? new Float32Array(size) : 0.0;
      case gl.FLOAT_VEC2: 
        return new Float32Array(2 * size);
      case gl.FLOAT_VEC3: 
        return new Float32Array(3 * size);
      case gl.FLOAT_VEC4: 
        return new Float32Array(4 * size);
      case gl.FLOAT_MAT4:{
        const m = new Float32Array(16 * size);
        for (let i = 0; i < size; i++)
        {
          const o = i*16;
          m[o] = 1;
          m[o+5] = 1;
          m[o+10] = 1;
          m[o+15] = 1;
        }
        return m;}
      case gl.INT:
      case gl.BOOL:
        return size > 1 ? new Int32Array(size) : 0;
      case gl.INT_VEC4:
      case gl.BOOL_VEC4:
        return new Int32Array(4 * size);
      default:            
        return 0;
    }
  }

  uploadModelUniforms(uniformList)
  {
    if(!uniformList) return;
    const gl = this.gl;

    for(const [name, entry] of uniformList.uniforms)
    {
      const loc = this.uModelLocations.get(name);
      if(!loc) continue;
      this.setUniform(gl, loc, entry.type, entry.value);
    }
  }

  uploadModel(mat44, uModelName = "u_model")
  {
    const uModelLoc = this.uModelLocations.get(uModelName);
    if(uModelLoc)
    {
      const raw = ArrayBuffer.isView(mat44) ? mat44 : (mat44.values ?? mat44);
      this.gl.uniformMatrix4fv(uModelLoc, false, raw);
    }
  }


  uploadMaterial(material, modelMatrix)
  {
    const gl = this.gl;
    for(let i = 0; i < this.uniforms.length; i++)
    {
      const u = this.uniforms[i];

      if(u.isSampler)
      {
        const tex = material?.getTexture(u.name);
        if(tex)
        {
          tex.bind(u.defaultUnit);
          gl.uniform1i(u.loc, u.defaultUnit);
        }
        continue;
      }

      const name = u.name;
      const val = material?.has(name) ? material.get(name) 
                                        : u.defaultValue;

      this.setUniform(gl, u.loc, u.type, val);

    }
  }


  setUniform(gl, loc, type, val)
  {
    if (type === gl.FLOAT || type === UniformType.FLOAT)
    {
      if (ArrayBuffer.isView(val)) gl.uniform1fv(loc, val);
      else gl.uniform1f(loc, val);
    }
    else if (type === gl.FLOAT_VEC2 || type === UniformType.VEC2)
      gl.uniform2fv(loc, val);
    else if (type === gl.FLOAT_VEC3 || type === UniformType.VEC3) 
    {
  	if (val.length === 0) console.error("Empty VEC3 uniform:", this.uniforms);
  	gl.uniform3fv(loc, val);
    }
    else if (type === gl.FLOAT_VEC4 || type === UniformType.VEC4)
      gl.uniform4fv(loc, val);
    else if (type === gl.FLOAT_MAT4 || type === UniformType.MAT4)
      gl.uniformMatrix4fv(loc, false, val);
    else if (type === gl.INT || type === gl.BOOL || type === UniformType.INT)
    {
      if (ArrayBuffer.isView(val)) gl.uniform1iv(loc, val);
      else gl.uniform1i(loc, val);
    }
    else if (type === gl.INT_VEC4 || type === gl.BOOL_VEC4 || type === UniformType.IVEC4)
      gl.uniform4iv(loc, val);
    else
      console.warn("Undefined uniform type: " + type);
  }
  
  createShaderPhase(gl, src, type, maxLights, defines, customText = null)
  {
    const cleanSrc = preprocessShader(src.replace(/^\r?\n/, ''), maxLights, defines, customText);
    let idx = gl.createShader(type);
    gl.shaderSource(idx, cleanSrc);
    gl.compileShader(idx);

    if(!gl.getShaderParameter(idx, gl.COMPILE_STATUS))
    {
      const log = gl.getShaderInfoLog(idx);
      const numbered = cleanSrc.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
      gl.deleteShader(idx);
  	throw new Error(`${type === gl.VERTEX_SHADER ? 'VS' : 'FS'} compile error:\n${log}\n\n${numbered}`);

    }

    gl.attachShader(this.glProgramID, idx);

    return idx;
  }

  detachShaderPhase(gl, idx)
  {
    gl.detachShader(this.glProgramID, idx);
    gl.deleteShader(idx);
  }


  bind()
  {
    this.gl.useProgram(this.glProgramID);
  }

  getUniformLocation(name)
  {
    return this.glProgramID ? this.gl.getUniformLocation(this.glProgramID, name) : null; 
  }

  destroy()
  {
    this.uModelLocations.clear();
    if(this.glProgramID)
    {
      this.gl.deleteProgram(this.glProgramID);
      this.glProgramID = null;
    }
  }
}
