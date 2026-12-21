
import { Mat44 } from '../core/Math/Mat.js';
import { UBO, PassID, Material, UniformList, UniformType } from './Material.js';
import { LightUBO } from './Light.js';
import { Shadow1D } from '../pipelines/Shadow1D.js';
import { Shader } from './Shader.js';
import { RenderTarget } from './RenderTarget.js';
import { TextureFormat, TextureWrap, TextureFilter } from './Texture.js';
import { FULLSCREEN_VS } from '../pipelines/PostProcess.js';
import { Camera } from './Camera.js';
import { Vec3 } from '../core/Math/Vec.js';



export class Renderer 
{
  constructor(gl, initialCapacity = 256, maxLights = 8) 
  {
    this.gl = gl;
    this.ubo = new UBO(gl);
    this.lightUBO = new LightUBO(gl, maxLights);
    this.lights = [];

    this.invViewProj = new Mat44();
    this.deferredLocs = { shaderID: -1,
                          u_gAlbedo: null,
                          u_gNormal: null,
                          u_gDepth: null,
                          u_ambient: null }

    this.ambientColor = new Float32Array([0.08, 0.08, 0.10]);

    this.shadow1D = null;

    this.renderQueue = new Array(initialCapacity);
    for (let i = 0; i < initialCapacity; i++) 
    {
      this.renderQueue[i] = { mesh: null, material: null, 
                              model: null, uniformList: null };
    }
    this.count = 0;
    
    this.bakeVAO = gl.createVertexArray();
    this.identityMat = new Mat44();
  }

  addLight(light)
  {
    this.lights.push(light);
    return light;
  }

  removeLight(light)
  {
    const idx = this.lights.indexOf(light);
    if(idx !== -1) this.lights.splice(idx, 1);
  }

  clearLights()
  {
    this.lights.length = 0;
  }

  setShadow1D(shadow1D)
  {
    this.shadow1D = shadow1D;
  }


  submit(mesh, material, model = null, uniformList = null) 
  {
    if(!material || !material.shader || !mesh || !mesh.visible || mesh.count <=0) return;

    if(this.count === this.renderQueue.length)
    {
      const oldLength = this.count;
      for (let i = 0; i < oldLength; i++) 
      {
        this.renderQueue[i+this.count] = { mesh: null, material: null, model: null, uniformList: null };
      }
    }

    const slot = this.renderQueue[this.count++];
    slot.mesh = mesh;
    slot.material = material;
    slot.model = model;
    slot.uniformList = uniformList;
  }


  uploadFrameUBOs(camera)
  {
    const vp = camera.getViewProjectionMatrix();
    const rawVP = vp.values ?? vp;
    this.ubo.setViewProj(rawVP);
    vp.getInverse(this.invViewProj);
    this.ubo.setInvViewProj(this.invViewProj);


    const camPos = camera.transform.position;
    this.ubo.setCameraPos(camPos.get(0), camPos.get(1), camPos.get(2));
    this.ubo.setViewport(camera.width, camera.height, camera.pixelRatio, camera.orthoZoom)
    this.ubo.upload();
    this.lightUBO.upload(this.lights);

    if (this.shadow1D)
    {
      this.shadow1D.upload();
      this.shadow1D.renderGpuPass();
    }
  }

_matchesPass(passFilter, passID)
{
  if (passFilter === null || passFilter === undefined) return true;
  if (passFilter instanceof Set) return passFilter.has(passID);
  if (Array.isArray(passFilter)) return passFilter.includes(passID);
  return passFilter === passID;
}


  drawPassRange(startIdx, endIdx, passFilter = null, gbuffer = null)
  {
    let currentPassID = -1;
    let currentShaderID = -1;
    let currentMaterialID = -1;


    for (let i = startIdx; i < endIdx; i++)
    {
      const item = this.renderQueue[i];
      const material = item.material;

      if (!this._matchesPass(passFilter, material.passID)) continue;


      // Chose shader
      let shader;
      
      if(gbuffer !== null)
      {
        shader = (item.mesh.instanceCount > 0 && 
                  gbuffer.instancedGBufferShader !== null) ?
                  gbuffer.instancedGBufferShader :
                  gbuffer.gbufferShader
      }
      else
      {
        shader = material.shader;
        if(material.passID !== currentPassID)
        {
          this.applyPassState(material.passID);
          currentPassID = material.passID;
        }
      }

      // Bind shader if changed
      if(shader.id !== currentShaderID)
      {
        shader.bind();
        if(gbuffer === null)
        {
          if(this.shadow1D) this.shadow1D.bindUniforms(shader);
          else Shadow1D.unbindUniforms(this.gl, shader);
        }
        currentShaderID = shader.id;
        currentMaterialID = -1;
      }

      // Bind material if changed
      if(material.id !== currentMaterialID)
      {
        material.upload(shader);
        currentMaterialID = material.id;
      }

      // Upload uniforms and model
      if (item.uniformList !== null)
      {
        shader.uploadModelUniforms(item.uniformList);
      }

      
      shader.uploadModel(item.model ?? this.identityMat);

      // Draw
      item.mesh.draw();
    }
  }


  endFrame(keepQueue)
  {
    if(!keepQueue) this.clearRenderQueue();
    const gl = this.gl;
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
  }

  beginViewport(camera, targetFboID = null, clearTarget = true)
  {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFboID);
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(camera.screenX, camera.screenY, camera.width, camera.height);
    gl.scissor(camera.screenX, camera.screenY, camera.width, camera.height);

    if (clearTarget && camera.clearColor !== null)
    {
      const c = camera.clearColor;
      gl.depthMask(true);
      gl.clearColor(c[0], c[1], c[2], c[3]);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
  }

  render(camera, renderOpts)
  {
    if(renderOpts.deferred)
    {
      this.renderDeferred(camera, 
                          renderOpts.passFilter ?? null,
                          renderOpts.gbuffer, 
                          renderOpts.targetRenderTarget,
                          renderOpts.keepQueue,
                          renderOpts.clearTarget ?? true);
    }
    else
    {
      this.renderForward(camera, 
                         renderOpts.passFilter ?? null,
                         renderOpts.targetRenderTarget,
                         renderOpts.keepQueue,
                         renderOpts.clearTarget ?? true);
    }
  }


  renderForward(camera, passFilter, targetRenderTarget = null, keepQueue = false, clearTarget = true) 
  {
    if(!camera || camera.width <= 0 || camera.height <= 0)
    {
      if(!keepQueue) this.clearRenderQueue();
      return
    }

    const targetFboID = targetRenderTarget ? targetRenderTarget.fboID : null

    this.uploadFrameUBOs(camera);
    this.beginViewport(camera, targetFboID, clearTarget);
    this.sortRenderQueue();
    this.drawPassRange(0, this.count, passFilter);
    this.endFrame(keepQueue);
  }



  renderDeferred(camera, passFilter, gbuffer, targetRenderTarget = null, 
                 keepQueue = false, clearTarget = true)
  {
    if (!camera || !gbuffer || camera.width <= 0 || camera.height <= 0)
    {
      if (!keepQueue) this.clearRenderQueue();
      return;
    }

    const gl = this.gl;
    const targetFboID = targetRenderTarget ? targetRenderTarget.fboID : null;


    this.uploadFrameUBOs(camera);
    this.sortRenderQueue();

    let geomStart = 0;
    while (geomStart < this.count && this.renderQueue[geomStart].material.passID < PassID.OPAQUE)
    {
      geomStart++;
    }

    let forwardStart = geomStart;
    while (forwardStart < this.count && this.renderQueue[forwardStart].material.passID <= PassID.CUTOUT)
    {
      forwardStart++;
    }

    const runDeferredStage = this._matchesPass(passFilter, PassID.OPAQUE) ||
                         this._matchesPass(passFilter, PassID.CUTOUT);

              

    if(runDeferredStage)
    {
      gbuffer.resize(camera.width, camera.height);
    
      // STAGE 1: G-Buffer Geometry Pass (OPAQUE & CUTOUT)
      gbuffer.beginGeometryPass();
      gl.disable(gl.SCISSOR_TEST);
      this.applyPassState(PassID.OPAQUE);
      this.drawPassRange(geomStart, forwardStart, passFilter, gbuffer);


      // STAGE 2: Target Clear + Background + Fullscreen Deferred Lighting + Depth Blit
      this.beginViewport(camera, targetFboID, clearTarget);
      this.drawPassRange(0, geomStart, passFilter);

      const lightShader = gbuffer.lightingShader;
      lightShader.bind();

      if (this.deferredLocs.shaderID !== lightShader.id)
      {
        this.deferredLocs.shaderID  = lightShader.id;
        this.deferredLocs.u_gAlbedo = lightShader.getUniformLocation("u_gAlbedo");
        this.deferredLocs.u_gNormal = lightShader.getUniformLocation("u_gNormal");
        this.deferredLocs.u_gDepth  = lightShader.getUniformLocation("u_gDepth");
        this.deferredLocs.u_ambient = lightShader.getUniformLocation("u_ambient");
      }

      gbuffer.bindTextures(0);

      if(this.shadow1D) this.shadow1D.bindUniforms(lightShader);
      else Shadow1D.unbindUniforms(this.gl, lightShader);

      if (this.deferredLocs.u_gAlbedo !== null) gl.uniform1i(this.deferredLocs.u_gAlbedo, 0);
      if (this.deferredLocs.u_gNormal !== null) gl.uniform1i(this.deferredLocs.u_gNormal, 1);
      if (this.deferredLocs.u_gDepth  !== null) gl.uniform1i(this.deferredLocs.u_gDepth, 2);
      if (this.deferredLocs.u_ambient !== null) gl.uniform3fv(this.deferredLocs.u_ambient, this.ambientColor);

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.ALWAYS);
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      gl.bindVertexArray(gbuffer.emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);

      gl.depthFunc(gl.LESS);
    }
    else
    {
      this.beginViewport(camera, targetFboID, clearTarget);
      this.drawPassRange(0, geomStart, passFilter);
    }

    // STAGE 3: Forward Pass (TRANSPARENT & HUD)
    this.drawPassRange(forwardStart, this.count, passFilter);
    this.endFrame(keepQueue);
  }

  applyPassState(passID)
  {
    const gl = this.gl;
    if (passID === PassID.BACKGROUND) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.disable(gl.BLEND);
    } else if (passID === PassID.OPAQUE || passID === PassID.CUTOUT) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    } else if (passID === PassID.TRANSPARENT) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } else if (passID === PassID.HUD) {
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }
  }

bake(source, width = 512, height = 512, options = {})
{
  const gl = this.gl;
  const isScene = Array.isArray(source);

  const format   = options.format   ?? TextureFormat.RGBA8;
  const wrap     = options.wrap     ?? (isScene ? TextureWrap.CLAMP_TO_EDGE : TextureWrap.REPEAT);
  const filter   = options.filter   ?? TextureFilter.LINEAR_MIPMAP_LINEAR;
  const mipmaps  = options.mipmaps  ?? (filter === TextureFilter.LINEAR_MIPMAP_LINEAR);
  const hasDepth = options.hasDepth ?? isScene;

  const rt = new RenderTarget(gl, width, height, [format], hasDepth);

  if (isScene)
  {
    const bounds = options.bounds ?? { minX: -1.0, maxX: 1.0, minY: -1.0, maxY: 1.0 };
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cy = (bounds.minY + bounds.maxY) * 0.5;
    const halfW = Math.max((bounds.maxX - bounds.minX) * 0.5, 1e-4);
    const halfH = Math.max((bounds.maxY - bounds.minY) * 0.5, 1e-4);
    const texAspect = width / height;

    const cam = new Camera(0, 0, width, height);
    cam.setOrthographic(Math.max(halfH, halfW / texAspect), -50.0, 50.0);
    cam.lookAt(new Vec3(cx, cy, 10.0), new Vec3(cx, cy, 0.0), new Vec3(0.0, 1.0, 0.0));
    cam.clearColor = new Float32Array(options.clearColor ?? [0.0, 0.0, 0.0, 0.0]);

    const savedCount = this.count;
    this.count = 0;

    for (let i = 0; i < source.length; i++)
    {
      const it = source[i];
      this.submit(it.mesh, it.material, it.model ?? null, it.uniformList ?? null);
    }

    this.renderForward(cam, null, rt, false);
    this.count = savedCount;
  }
  else
  {
    const ownsShader = typeof source === "string";
    const shader = ownsShader
      ? new Shader(gl, FULLSCREEN_VS, source, this.lightUBO.maxLights)
      : source;

    rt.bind();
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);

    shader.bind();
    if (options.uniforms) shader.uploadMaterial(options.uniforms);

    gl.bindVertexArray(this.bakeVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (ownsShader) shader.destroy();
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  // Shared post-bake step: detach Texture, destroy FBO, apply wrap/filter/mipmaps
  const tex = rt.colorTexture;
  rt.colorTextures.length = 0;
  rt.destroy();

  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.minFilter = filter;
  tex.magFilter = (filter === TextureFilter.NEAREST) ? TextureFilter.NEAREST : TextureFilter.LINEAR;
  tex.applySamplerParams();

  if (mipmaps)
  {
    gl.bindTexture(gl.TEXTURE_2D, tex.texID);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  return tex;
}


bakeNormalFromHeight(heightTex, strength = 2.5, options = {})
{
  const fs = `#version 300 es
  precision highp float;
  uniform sampler2D u_heightMap;
  uniform float u_strength;
  uniform vec2 u_texelSize;
  in vec2 v_uv;
  out vec4 out_color;

  void main()
  {
    float hL = texture(u_heightMap, v_uv - vec2(u_texelSize.x, 0.0)).r;
    float hR = texture(u_heightMap, v_uv + vec2(u_texelSize.x, 0.0)).r;
    float hD = texture(u_heightMap, v_uv - vec2(0.0, u_texelSize.y)).r;
    float hU = texture(u_heightMap, v_uv + vec2(0.0, u_texelSize.y)).r;

    vec3 n = normalize(vec3((hL - hR) * u_strength, (hD - hU) * u_strength, 1.0));
    out_color = vec4(n * 0.5 + 0.5, 1.0);
  }`;

  const uniforms = new Material(PassID.OPAQUE);
  uniforms.addTexture("u_heightMap", heightTex);
  uniforms.addUniform(UniformType.FLOAT, "u_strength", strength);
  uniforms.addUniform(UniformType.VEC2, "u_texelSize", new Float32Array([1.0 / heightTex.width, 1.0 / heightTex.height]));

  return this.bake(fs, heightTex.width, heightTex.height, { ...options, uniforms });
}


  sortRenderQueue()
  {
    for(let i = 1; i<this.count; i++)
    {
      const keyItem = this.renderQueue[i];
      const keyMat = keyItem.material;

      let j = i-1;

      while(j >= 0) 
      {
        const curMat = this.renderQueue[j].material;
        const cmp = (curMat.passID - keyMat.passID) ||
          (curMat.shader.id - keyMat.shader.id) ||
          (curMat.id - keyMat.id);

        if(cmp <= 0) break;

        this.renderQueue[j+1] = this.renderQueue[j];
        j--;
      }

      this.renderQueue[j+1] = keyItem;
    }
  }

  clearRenderQueue() 
  {
    for(let i = 0; i<this.count; i++)
    {
      this.renderQueue[i].mesh = null;
      this.renderQueue[i].material= null;
      this.renderQueue[i].model = null;
      this.renderQueue[i].uniformList = null;
    }
    this.count = 0;
  }

  destroy() 
  {
    this.clearRenderQueue();
    this.ubo.destroy();
    this.lightUBO.destroy();
    this.lights.length = 0;
    this.renderQueue = [];
    if (this.bakeVAO && this.gl) 
    { 
      this.gl.deleteVertexArray(this.bakeVAO); 
      this.bakeVAO = null; 
    }
    this.shadow1D = null;
    this.gl = null;
  }
}

