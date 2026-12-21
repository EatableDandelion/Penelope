
import { Texture, TextureDesc, TextureFormat, TextureWrap, TextureFilter } from '../render/Texture.js'
import { RenderTarget } from '../render/RenderTarget.js'
import { Shader } from '../render/Shader.js';
import { Light, LightType } from '../render/Light.js';

// Replace POLAR_SHADOW_VS / POLAR_SHADOW_FS and renderGpuPass() in Shadow1D.js:

const GPU_RAY_VS = `#version 300 es
void main()
{
  // Fullscreen triangle covering [-1, 1]
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const GPU_RAY_FS = `#version 300 es
precision highp float;

uniform vec4 u_lightsXYR[8];    // xy = lightPos.xy, z = radius, w = castShadow (>0.5)
uniform sampler2D u_segTex;     // width = maxSegments, height = 1, RGBA32F: (ax, ay, bx, by)
uniform int u_segCount;
uniform vec2 u_atlasSize;       // x = nbSamples, y = maxNbLights

out vec4 out_dist;

void main()
{
  int row = int(gl_FragCoord.y);
  vec4 light = u_lightsXYR[row];
  if (light.w < 0.5)
  {
    out_dist = vec4(1e6, 0.0, 0.0, 1.0);
    return;
  }

  float u = gl_FragCoord.x / u_atlasSize.x; // Already pixel-center aligned (i + 0.5) / N
  float theta = -3.14159265359 + u * 6.28318530718;
  vec2 D = vec2(cos(theta), sin(theta));
  vec2 L = light.xy;
  float minT = light.z > 0.0 ? light.z : 1e6;

  for (int s = 0; s < u_segCount; ++s)
  {
    vec4 seg = texelFetch(u_segTex, ivec2(s, 0), 0);
    vec2 a = seg.xy - L;
    vec2 e = seg.zw - seg.xy;

    float denom = D.x * e.y - D.y * e.x;
    if (abs(denom) < 1e-7) continue;

    float segU = (a.x * D.y - a.y * D.x) / denom;
    if (segU < 0.0 || segU > 1.0) continue;

    float t = (a.x * e.y - a.y * e.x) / denom;
    if (t > 0.0 && t < minT)
    {
      minT = t;
    }
  }

  out_dist = vec4(minT, 0.0, 0.0, 1.0);
}
`;


export class Shadow1D
{
  constructor(gl, maxNbLights = 8, nbSamples = 256, maxGpuSegments = 2048)
  {
    this.gl = gl;
    const maxUnits = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
    this.defaultUnit = maxUnits - 2;
    this.defaultGpuUnit = maxUnits - 1;
    this.maxNbLights = maxNbLights;
    this.maxGpuSegments = maxGpuSegments;
    let desc = new TextureDesc()
    desc.width = nbSamples;
    desc.height = maxNbLights;
    desc.format = TextureFormat.R32F;
    desc.wrapS = TextureWrap.REPEAT;
    desc.wrapT = TextureWrap.CLAMP_TO_EDGE;
    desc.minFilter = TextureFilter.NEAREST;
    desc.magFilter = TextureFilter.NEAREST;
    this.atlas = new Texture(gl, desc);
    this.atlas.allocate(nbSamples, maxNbLights);
    this.lights = new Array(maxNbLights).fill(null);
    this.nbSamples = nbSamples
    this.dtheta = 2*Math.PI / this.nbSamples;
    this.data = new Float32Array(maxNbLights * nbSamples).fill(1e6);
    this.cos = new Float32Array(nbSamples);
    this.sin = new Float32Array(nbSamples);
    for(let i = 0; i<this.nbSamples; i++)
    {
      const theta = -Math.PI + (i + 0.5) * this.dtheta;
      this.cos[i] = Math.cos(theta);
      this.sin[i] = Math.sin(theta);
    }
    this.dirty = true;
    this.locsCache = new Map();
    
    // Layer 2: GPU Fullscreen Ray-Segment Shadow Pass (RGBA16F)
    this.gpuRT = new RenderTarget(gl, nbSamples, maxNbLights, [TextureFormat.RGBA16F], false);
    const gpuTex = this.gpuRT.colorTexture;
    gpuTex.wrapS = TextureWrap.REPEAT;
    gpuTex.wrapT = TextureWrap.CLAMP_TO_EDGE;
    gpuTex.minFilter = TextureFilter.NEAREST;
    gpuTex.magFilter = TextureFilter.NEAREST;
    gpuTex.applySamplerParams();

    const segDesc = new TextureDesc();
    segDesc.width = maxGpuSegments;
    segDesc.height = 1;
    segDesc.format = TextureFormat.RGBA16F;
    segDesc.wrapS = TextureWrap.CLAMP_TO_EDGE;
    segDesc.wrapT = TextureWrap.CLAMP_TO_EDGE;
    segDesc.minFilter = TextureFilter.NEAREST;
    segDesc.magFilter = TextureFilter.NEAREST;
    
    //this.segTex.allocate(maxGpuSegments, 1);

    this.segData = new Float32Array(maxGpuSegments * 4);
    this.segTex = new Texture(gl, segDesc);
    this.segTex.uploadData(this.segData, maxGpuSegments, 1);
    
    this.segCount = 0;
    this.lightPack = new Float32Array(maxNbLights * 4);

    this.rayShader = new Shader(gl, GPU_RAY_VS, GPU_RAY_FS, maxNbLights);
    this.rayLocs = {
      u_lightsXYR: this.rayShader.getUniformLocation("u_lightsXYR[0]"),
      u_segTex: this.rayShader.getUniformLocation("u_segTex"),
      u_segCount: this.rayShader.getUniformLocation("u_segCount"),
      u_atlasSize: this.rayShader.getUniformLocation("u_atlasSize")
    };
    this.emptyVAO = gl.createVertexArray();
  }


  pushGpuSegment(x1, y1, x2, y2)
  {
    if (this.segCount >= this.maxGpuSegments) return;
    const o = this.segCount * 4;
    this.segData[o + 0] = x1;
    this.segData[o + 1] = y1;
    this.segData[o + 2] = x2;
    this.segData[o + 3] = y2;
    this.segCount++;
  }

  submitBox(model, hx = 0.5, hy = 0.5)
  {
    const m = model.values ?? model;
    const x0 = m[0] * -hx + m[4] * -hy + m[12];
    const y0 = m[1] * -hx + m[5] * -hy + m[13];
    const x1 = m[0] *  hx + m[4] * -hy + m[12];
    const y1 = m[1] *  hx + m[5] * -hy + m[13];
    const x2 = m[0] *  hx + m[4] *  hy + m[12];
    const y2 = m[1] *  hx + m[5] *  hy + m[13];
    const x3 = m[0] * -hx + m[4] *  hy + m[12];
    const y3 = m[1] * -hx + m[5] *  hy + m[13];

    this.pushGpuSegment(x0, y0, x1, y1);
    this.pushGpuSegment(x1, y1, x2, y2);
    this.pushGpuSegment(x2, y2, x3, y3);
    this.pushGpuSegment(x3, y3, x0, y0);
  }

  submitCaster(mesh, model)
  {
    if (!mesh || !mesh.visible || !mesh.positions) return;
    const pos = mesh.positions;
    const idx = mesh.indices;
    const m = model ? (model.values ?? model) : null;
    const triCount = idx ? ((idx.length / 3) | 0) : ((pos.length / 9) | 0);

    for (let t = 0; t < triCount; t++)
    {
      const i0 = (idx ? idx[t * 3 + 0] : (t * 3 + 0)) * 3;
      const i1 = (idx ? idx[t * 3 + 1] : (t * 3 + 1)) * 3;
      const i2 = (idx ? idx[t * 3 + 2] : (t * 3 + 2)) * 3;

      let x0 = pos[i0], y0 = pos[i0 + 1], z0 = pos[i0 + 2];
      let x1 = pos[i1], y1 = pos[i1 + 1], z1 = pos[i1 + 2];
      let x2 = pos[i2], y2 = pos[i2 + 1], z2 = pos[i2 + 2];

      if (m)
      {
        const wx0 = m[0] * x0 + m[4] * y0 + m[8]  * z0 + m[12];
        const wy0 = m[1] * x0 + m[5] * y0 + m[9]  * z0 + m[13];
        const wx1 = m[0] * x1 + m[4] * y1 + m[8]  * z1 + m[12];
        const wy1 = m[1] * x1 + m[5] * y1 + m[9]  * z1 + m[13];
        const wx2 = m[0] * x2 + m[4] * y2 + m[8]  * z2 + m[12];
        const wy2 = m[1] * x2 + m[5] * y2 + m[9]  * z2 + m[13];
        x0 = wx0; y0 = wy0;
        x1 = wx1; y1 = wy1;
        x2 = wx2; y2 = wy2;
      }

      this.pushGpuSegment(x0, y0, x1, y1);
      this.pushGpuSegment(x1, y1, x2, y2);
      this.pushGpuSegment(x2, y2, x0, y0);
    }
  }

  clear()
  {
    for (let i = 0; i < this.maxNbLights; i++)
    {
      const l = this.lights[i];
      this.fillLight(l, i);
    }
    this.segCount = 0;
    this.dirty = true;
  }



  addLight(light)
  {
    if(!light || light.type === LightType.DIRECTIONAL) return -1;
    if(light.shadowIndex > -1 && this.lights[light.shadowIndex] === light)
    {
      return light.shadowIndex;
    }

    const idx = this.lights.indexOf(null);

    if(idx === -1) return -1;

    this.lights[idx] = light;
    light.shadowIndex = idx;
    this.fillLight(light, idx);
    return idx;
  }

  removeLight(light)
  {
    if(!light) return;

    const idx = light.shadowIndex;
  
    if(idx < 0 || idx >= this.maxNbLights) return;
    if(this.lights[idx] === light) this.lights[idx] = null;
    light.shadowIndex = -1;
  }

  fillLight(light, idx)
  {
    const maxDist = (light && light.radius > 0) ? light.radius : 1e6;
    const rowOffset = idx * this.nbSamples;
    this.data.fill(maxDist, rowOffset, rowOffset + this.nbSamples);
    this.dirty = true;
  }

  addCircleShadow(x1, y1, R)
  {
    for(let i = 0; i<this.lights.length; i++)
    {
      if(this.lights[i] === null) continue;
      const l = this.lights[i];
      if(!l.castShadow) continue;

      const rowOffset = i*this.nbSamples;

      const x0 = l.position[0];
      const y0 = l.position[1];

      const dx = x1 - x0;
      const dy = y1 - y0;

      const d = Math.hypot(dx, dy);

      if(d <= R)
      {
        this.data.fill(0.0, rowOffset, rowOffset + this.nbSamples);
        this.dirty = true;
        continue;
      }

      const dalpha = Math.asin(R/d);
      const alpha = Math.atan2(dy, dx);
      
      const j0 = Math.floor((alpha - dalpha + Math.PI) / this.dtheta);
      const j1 = Math.ceil((alpha + dalpha + Math.PI) / this.dtheta);
      const R2 = R * R;

      for(let j = j0; j<=j1; j++)
      {
        let bin = (j%this.nbSamples + this.nbSamples)%this.nbSamples;
        const Dx = this.cos[bin];
        const Dy = this.sin[bin];
        const b = dx*Dx + dy*Dy;
        const disc =  R2 - (d*d - b*b);
        if(b > 0.0 && disc >= 0.0)
        {
          this.shade(i, bin, b - Math.sqrt(disc));
        }
      }
    }
  }

  addSegmentShadow(x1, y1, x2, y2)
  {
    for (let i = 0; i < this.lights.length; i++)
    {
      const l = this.lights[i];
      if (l === null || !l.castShadow) continue;

      const x0 = l.position[0];
      const y0 = l.position[1];
      const ax = x1 - x0;
      const ay = y1 - y0;
      const bx = x2 - x0;
      const by = y2 - y0;
      const ex = bx - ax;
      const ey = by - ay;

      const thetaA = Math.atan2(ay, ax);
      const thetaB = Math.atan2(by, bx);
      let span = thetaB - thetaA;
      if (span > Math.PI) span -= 2.0 * Math.PI;
      if (span < -Math.PI) span += 2.0 * Math.PI;

      const startAngle = span >= 0.0 ? thetaA : thetaB;
      const j0 = Math.floor((startAngle + Math.PI) / this.dtheta - 0.5);
      const j1 = Math.ceil((startAngle + Math.abs(span) + Math.PI) / this.dtheta - 0.5);

      for (let j = j0; j <= j1; j++)
      {
        const bin = (j % this.nbSamples + this.nbSamples) % this.nbSamples;
        const Dx = this.cos[bin];
        const Dy = this.sin[bin];

        const denom = Dx * ey - Dy * ex;
        if (Math.abs(denom) < 1e-7) continue;

        const u = (ax * Dy - ay * Dx) / denom;
        if (u < 0.0 || u > 1.0) continue;

        const t = (ax * ey - ay * ex) / denom;
        if (t > 0.0)
        {
          this.shade(i, bin, t);
        }
      }
    }
  }

  shade(i, j, d)
  {
    const idx = i*this.nbSamples + j 
    if(this.data[idx] > d)
    {
      this.data[idx] = d;
      this.dirty = true;
    }
  }


  renderGpuPass()
  {
    const gl = this.gl;
    this.gpuRT.bind();
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, this.nbSamples, this.maxNbLights);

    if (this.segCount === 0)
    {
      gl.clearColor(1e6, 0.0, 0.0, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return;
    }

    this.segTex.uploadSubData(this.segData, 0, 0, this.segCount, 1);

    for (let i = 0; i < this.maxNbLights; i++)
    {
      const l = this.lights[i];
      const o = i * 4;
      if (l && l.enabled && l.castShadow)
      {
        this.lightPack[o + 0] = l.position[0];
        this.lightPack[o + 1] = l.position[1];
        this.lightPack[o + 2] = l.radius > 0 ? l.radius : 1e6;
        this.lightPack[o + 3] = 1.0;
      }
      else
      {
        this.lightPack[o + 3] = 0.0;
      }
    }

    const wasCull = gl.isEnabled(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    this.rayShader.bind();
    this.segTex.bind(0);
    if (this.rayLocs.u_segTex !== null) gl.uniform1i(this.rayLocs.u_segTex, 0);
    if (this.rayLocs.u_segCount !== null) gl.uniform1i(this.rayLocs.u_segCount, this.segCount);
    if (this.rayLocs.u_atlasSize !== null) gl.uniform2f(this.rayLocs.u_atlasSize, this.nbSamples, this.maxNbLights);
    if (this.rayLocs.u_lightsXYR !== null) gl.uniform4fv(this.rayLocs.u_lightsXYR, this.lightPack);

    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    if(wasCull) gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.segCount = 0;
  }



  bindUniforms(shader, unit = this.defaultUnit, gpuUnit = this.defaultGpuUnit)
{
  const gl = this.gl;
  let locs = this.locsCache.get(shader.id);
  if (!locs)
  {
    shader.ignoreUniform("u_shadowAtlas");
    shader.ignoreUniform("u_gpuShadowAtlas");
    shader.ignoreUniform("u_shadowParams");
    locs = {
      u_shadowAtlas: shader.getUniformLocation("u_shadowAtlas"),
      u_gpuShadowAtlas: shader.getUniformLocation("u_gpuShadowAtlas"),
      u_shadowParams: shader.getUniformLocation("u_shadowParams")
    };
    this.locsCache.set(shader.id, locs);
  }

  if (locs.u_shadowAtlas === null && locs.u_gpuShadowAtlas === null && locs.u_shadowParams === null) return;

  if (locs.u_shadowAtlas !== null)
  {
    this.bind(unit);
    gl.uniform1i(locs.u_shadowAtlas, unit);
  }
  if (locs.u_gpuShadowAtlas !== null)
  {
    this.gpuRT.colorTexture.bind(gpuUnit);
    gl.uniform1i(locs.u_gpuShadowAtlas, gpuUnit);
  }
  if (locs.u_shadowParams !== null)
  {
    gl.uniform2f(locs.u_shadowParams, this.nbSamples, this.maxNbLights);
  }
}

  static unbindCache = new WeakMap();

  static unbindUniforms(gl, shader)
  {
    let loc = Shadow1D.unbindCache.get(shader);
    if(loc === undefined)
    {
      shader.ignoreUniform("u_shadowAtlas");
      shader.ignoreUniform("u_shadowParams");
      shader.ignoreUniform("u_gpuShadowAtlas");
      loc = shader.getUniformLocation("u_shadowParams");
      Shadow1D.unbindCache.set(shader, loc);
    }
    if(loc !== null) gl.uniform2f(loc, 0.0, 0.0);
  }

  bind(unit = 0)
  {
    this.atlas.bind(unit);
  }

  upload()
  {
    if(!this.dirty) return;
    this.atlas.uploadSubData(this.data, 0, 0, this.nbSamples, this.maxNbLights);
    this.dirty = false;
  }

  destroy()
  {
    if (this.atlas) { this.atlas.destroy(); this.atlas = null; }
    if (this.gpuRT) { this.gpuRT.destroy(); this.gpuRT = null; }
    if (this.segTex) { this.segTex.destroy(); this.segTex = null; }
    if (this.rayShader) { this.rayShader.destroy(); this.rayShader = null; }
    if (this.emptyVAO && this.gl) { this.gl.deleteVertexArray(this.emptyVAO); this.emptyVAO = null; }

    this.lights.fill(null);
    this.locsCache.clear();
    this.gl = null;
  }

}
