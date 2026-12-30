// @ts-check
import { wrapGLDebug, assertFinite } from './src/core/GLDebug.js';
import {
  Z_UP, UP_VECTOR, ShaderID, ShaderFlag, Uniform, CameraOrigin,
  GlobalParam, DrawMode, BufferUsage
} from './src/core/Constants.js';
import { Color } from './src/core/Color.js';
import { Input, KeyCode, MouseButton } from './src/core/Input.js';
import { AssetManager } from './src/core/AssetManager.js';

import { Custom_Shader_Text, Shader } from './src/render/Shader.js';
import { Mesh, AttribLoc } from './src/render/Mesh.js';
import { Material, UniformList, UniformType, PassID, UBO } from './src/render/Material.js';
import { Transform, Transform2D } from './src/render/Transform.js';
import { Camera, Camera2D, ProjectionType } from './src/render/Camera.js';
import { Renderer } from './src/render/Renderer.js';
import { Light, LightType, LightUBO } from './src/render/Light.js';
import { Geometry2D } from './src/render/Geometry2D.js';
import { DebugDraw } from './src/render/DebugDraw.js';
import { CamController, AxisView } from './src/render/CamController.js';
import { Texture, TextureDesc, TextureFormat, TextureWrap, TextureFilter } from './src/render/Texture.js';
import { RenderTarget } from './src/render/RenderTarget.js';
import { InstancedBatch } from './src/render/InstancedBatch.js';
import { LineBatch } from './src/render/LineBatch.js';
import { TextBatch, TextAlignment } from './src/render/TextBatch.js';

import { GBuffer } from './src/pipelines/GBuffer.js';
import { PostPass, PostProcess, ShaderPass } from './src/pipelines/PostProcess.js';
import { BloomPass } from './src/pipelines/BloomPass.js';
import { Shadow1D } from './src/pipelines/Shadow1D.js';
import { GPUPicker } from './src/pipelines/Picker.js';
import { QuickEntity, installExpressMode } from './src/pipelines/Express.js';

import { Plot2D, Curve } from './src/plot/Plot2D.js';
import { UITheme, PenelopeUI } from './src/ui/PenelopeUI.js'
import { App } from './src/apps/App.js'

export 
{
  Custom_Shader_Text, Shader, Mesh, AttribLoc, Light, LightType, LightUBO, DebugDraw, Z_UP, UP_VECTOR,
  Geometry2D, Material, UniformList, UniformType, PassID, UBO,
  Transform, Transform2D, Camera, Camera2D, ProjectionType, Renderer, 
  wrapGLDebug, assertFinite, 
  InstancedBatch, LineBatch,TextBatch, TextAlignment,
  AssetManager, Input, KeyCode, MouseButton,
  CamController, AxisView, RenderTarget, GBuffer,
  Texture, TextureDesc, TextureFormat, TextureWrap, TextureFilter,
  PostPass, PostProcess, ShaderPass, BloomPass, Shadow1D, GPUPicker,
  ShaderID, ShaderFlag, Uniform, CameraOrigin, GlobalParam, DrawMode, 
  BufferUsage, Plot2D, Curve, Color, UITheme, PenelopeUI, App
};


export class PnlpConfig
{
  constructor()
  {
    this.debug = false;
    this.deferred = false;
    this.initialQueueCapacity = 256;
    this.maxLights = null;
    this.antialias = true;
    this.alpha = false;
    this.depth = true;
    this.stencil = false;
    this.premultipliedAlpha = false;
    this.preserveDrawingBuffer = false;
  }
}

export class Penelope 
{
  constructor(canvas, config = new PnlpConfig()) 
  {

    if(typeof canvas === "string") canvas = document.querySelector(canvas);

    if(!canvas)
    {
      throw new Error("Invalid canvas element passed to Penelope.");
    }

    const rawGL = canvas.getContext("webgl2", {
      antialias: config.antialias,
      alpha: config.alpha,
      depth: config.depth,
      stencil: config.stencil,
      premultipliedAlpha: config.premultipliedAlpha,
      preserveDrawingBuffer: config.preserveDrawingBuffer
    });

    if (!rawGL) 
    {
      throw new Error("WebGL2 is not supported on this browser/device.");
    }
    this.deferred = config.deferred;
    this.maxLights = config.maxLights ?? (config.deferred ? 64 : 8);
    this.gl = config.debug ? wrapGLDebug(rawGL) : rawGL;
    this.canvas = canvas;
    this.renderer = new Renderer(this.gl, config.initialQueueCapacity, 
                                 this.maxLights);
    this.gbuffer = null;
    this.renderOptions = { targetRenderTarget: null, gbuffer: null, 
                           keepQueue: false};
    this.post = null;
    this.debug = null;
    this.shadow1D = null;
    this.input = null;
    this.batches = [];
    this.globalParameterSlots = new Map([["time", 0]]);
    this.nextParameterSlot = 1;
    this.running = false;
    this.renderLayers = [];
    this.managedResources = new Set();
    this.assets = null;
    installExpressMode(this);
    this.ui = null;
  }

  runApp(app) 
  {
    this.running = true;
    const self = this;
    function frame(now) 
    {
      if (!self.running || !app.running) return;
      app.step(now);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  initDeferred(gbufferShader, lightShader, 
               width = this.canvas.width, height = this.canvas.height,
               instancedGBufferShader = null)
  {
    if(this.maxLights < 64)
    {
      this.maxLights = 64;
      this.renderer.lightUBO.destroy();
      this.renderer.lightUBO = new LightUBO(this.gl, this.maxLights);
    }

    if(this.gbuffer)
    {
      this.gbuffer.destroy();
    }

    this.gbuffer = new GBuffer(this.gl, width, height, 
                               gbufferShader, lightShader,
                               instancedGBufferShader);
    this.deferred = true;
    return this.gbuffer;
  }


  addRenderLayer(passes, camera = null,
                 postProcess = false, clearTarget = null)
  {
    // Accept array of passes or set
    const passSet = passes instanceof Set ? passes :
                    (Array.isArray(passes) ? new Set(passes) : null);

    this.renderLayers.push({camera: camera ?? null,
                            passes: passSet,
                            postProcess: Boolean(postProcess),
                            clearTarget: clearTarget});
    return this;
  }

  setRenderLayer(layers)
  {
    this.renderLayers.length = 0;
    if(!layers) return this;
    for(let i = 0; i<layers.length; i++)
    {
      const l = layers[i];
      this.addRenderLayer(l.passes, l.camera, l.postProcess, l.clearTarget);
    }
    return this;
  }

  useAssets(assets)
  {
    this.assets = assets;
    return this;
  }

  resolveTexture(texOrPath, assetMgr)
  {
    if(!texOrPath) return null;

    if(typeof texOrPath === "string")
    {
      if(!assetMgr)
        throw new Error(`Penelope: cannot resolve texture path "${texOrPath}"`);
      return assetMgr.getTexture(texOrPath);
    }
    return texOrPath;
  }

  createUnlitMaterial(opts = {})
  {
    const assetMgr = opts.assets ?? this.assets;
    const albedoTex = this.resolveTexture(opts.albedoMap, assetMgr);

    const defines = [];
    if(albedoTex) defines.push(ShaderFlag.ALBEDO_MAP);
    if(opts.instanced) defines.push(ShaderFlag.INSTANCED);

    const shader = opts.shader ?? (assetMgr ? assetMgr.getShader(ShaderID.UNLIT, defines) : null);

    if(!shader)
      throw new Error("Penelope.createUnlitMaterial: shader could not be loaded");

    const mat = this.createMaterial(shader, opts.pass ?? PassID.OPAQUE);
    mat.addUniform(UniformType.VEC4, Uniform.COLOR, Color.toFloat4(opts.color ?? Color.WHITE));

    if(albedoTex)
      mat.addTexture(Uniform.ALBEDO_MAP, albedoTex);

    return mat;
  }

  createLitMaterial(opts = {})
  {
    const assetMgr = opts.assets ?? this.assets;
    const albedoTex = this.resolveTexture(opts.albedoMap, assetMgr);
    const normalTex = this.resolveTexture(opts.normalMap, assetMgr);
    const heightTex = this.resolveTexture(opts.heightMap, assetMgr);

    const defines = [];
    if (albedoTex) defines.push(ShaderFlag.ALBEDO_MAP);
    if (normalTex) defines.push(ShaderFlag.NORMAL_MAP);
    if (heightTex) defines.push(ShaderFlag.HEIGHT_MAP);
    if (opts.instanced) defines.push(ShaderFlag.INSTANCED);
    if (opts.deferred ?? this.deferred) defines.push(ShaderFlag.DEFERRED_PASS);

    const shader = opts.shader ?? (assetMgr ? assetMgr.getShader(ShaderID.LIT, defines) : null);
    if (!shader)
    {
      throw new Error("Penelope.createLitMaterial: call gfx.useAssets(assets) or pass opts.shader.");
    }

    const mat = this.createMaterial(shader, opts.pass ?? PassID.OPAQUE);
    mat.addUniform(UniformType.VEC4, Uniform.COLOR, Color.toFloat4(opts.color ?? Color.WHITE));
    const amb = (opts.ambient && opts.ambient.length >= 3) ? opts.ambient : [0.08, 0.09, 0.11];
    mat.addUniform(UniformType.VEC3, Uniform.AMBIENT, amb);
    mat.addUniform(UniformType.FLOAT, Uniform.SHININESS, opts.shininess ?? 32.0);


    if (albedoTex)
    {
      mat.addTexture(Uniform.ALBEDO_MAP, albedoTex);
    }
    if (normalTex)
    {
      mat.addTexture(Uniform.NORMAL_MAP, normalTex);
      mat.addUniform(UniformType.FLOAT, Uniform.NORMAL_SCALE, opts.normalScale ?? 1.0);
    }
    if (heightTex)
    {
      mat.addTexture(Uniform.HEIGHT_MAP, heightTex);
      mat.addUniform(UniformType.FLOAT, Uniform.HEIGHT_SCALE, opts.heightScale ?? 0.04);
      mat.addUniform(UniformType.FLOAT, Uniform.HEIGHT_SHADOW_STRENGTH, opts.heightShadowStrength ?? 0.8);
    }

    return mat;
  }

  setLightDir(dx, dy, dz) 
  {
    this.renderer.ubo.setLightDir(dx, dy, dz);
  }

  /**
   * Registers a human-readable name for a GlobalUBO u_params slot (0..7).
   */
  registerGlobalParameter(name, slotIndex = null) 
  {
    if (this.globalParameterSlots.has(name)) {
      return this.globalParameterSlots.get(name);
    }
    const idx = slotIndex !== null ? slotIndex : this.nextParameterSlot++;
    if (idx < 0 || idx >= 8) {
      throw new Error(`Penelope.registerGlobalParam: slot ${idx} out of range (0..7)`);
    }
    this.globalParameterSlots.set(name, idx);
    return idx;
  }
  
  setGlobalParameter(i, value) 
  {
    let idx;
    if(typeof i === 'number')
    {
      idx = i;
    }
    else
    {
      idx = this.globalParameterSlots.get(i);
      if(idx === undefined)
        throw new Error(`Penelope.setGlobalParameter: unknown parameter "${i}". Call registerGlobalParameter() first.`);
    }
    this.renderer.ubo.setParameters(idx, value);
  }


  resize(cssWidth = this.canvas.clientWidth, 
         cssHeight = this.canvas.clientHeight, maxDPR = 2) 
  {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, maxDPR);
    const width = Math.max(1, Math.round(cssWidth * pixelRatio));
    const height = Math.max(1, Math.round(cssHeight * pixelRatio));

    if (this.canvas.width !== width || this.canvas.height !== height) 
    {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    
    if(this.post) this.post.resize(width, height);
    
    return { width, height, pixelRatio };
  }

  beginFrame(camera = null, timeSeconds = null)
  {
    const vp = this.resize();
    if(camera)
      camera.setViewport(0, 0, vp.width, vp.height, vp.pixelRatio);

    for(let i = 0; i<this.renderLayers.length; i++)
    {
      const layerCam = this.renderLayers[i].camera;
      if(layerCam)
        layerCam.setViewport(0, 0, vp.width, vp.height, vp.pixelRatio);
    }

    if(timeSeconds !== null)
      this.setGlobalParameter("time", timeSeconds);

    if(this.ui) this.ui.begin();

    return vp;
  }

  endFrame(camera)
  {
    if(this.ui) this.ui.flush();

    for(let i = 0; i<this.batches.length; i++)
      this.batches[i].flush();

    if(this.debug) this.debug.flush(this);

    if(camera || this.renderLayers.length > 0)
    {
      this.render(camera);
    }

    if(this.input) this.input.endFrame();
  }

  loop(onUpdate, camera = null) 
  {
    this.running = true;
    let lastTime = 0;

    const tick = (timeMs) => {
      if (!this.running) return;
      const t = timeMs * 0.001;
      const dt = lastTime ? (t - lastTime) : 0.0;
      lastTime = t;

      const vp = this.beginFrame(camera, t);
      onUpdate(dt, t, vp);
      this.endFrame(camera);

      requestAnimationFrame(tick);
    };
  
    requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
  }

  trackResource(resource)
  {
    if(resource && typeof resource.destroy === "function" && 
       !this.managedResources.has(resource))
    {
      this.managedResources.add(resource);
      const origDestroy = resource.destroy.bind(resource);
      resource.destroy = () => {
        this.managedResources.delete(resource);
        origDestroy();
      }
    }
    return resource;
  }

  createCamera2D(opts = {})
  {
    return new Camera2D(opts, 0, 0, this.canvas.width, this.canvas.height); 
  }

  createCamera(x = 0, y = 0, width = this.canvas.width, 
               height = this.canvas.height, perspective = true)
  {
    let camera = new Camera(x, y, width, height);
    if(perspective)
      camera.setPerspective(45.0, 0.1, 100.0);
    else
      camera.setOrthographic();
    return camera;
  }

  createTransform2D()
  {
    return new Transform2D();
  }

  createTransform3D()
  {
    return new Transform();
  }

  createShader(vs, fs, defines = "", customText = null) 
  { 
    return this.trackResource(new Shader(this.gl, vs, fs, this.maxLights, defines, customText)); 
  }

  createMesh(drawStyle = DrawMode.TRIANGLES, usage = BufferUsage.STATIC_DRAW)
  { 
    return this.trackResource(new Mesh(this.gl, drawStyle, usage)); 
  }

  createMaterial(shader, passIDOrUniforms = PassID.OPAQUE, uniforms = null) 
  {
    const isMap = typeof passIDOrUniforms === "object" && passIDOrUniforms !== null;
    const passID = isMap ? PassID.OPAQUE : passIDOrUniforms;
    const props = isMap ? passIDOrUniforms : uniforms;

    const mat = new Material(passID, shader);
    if (props) {
      for (const [name, val] of Object.entries(props)) {
        if (val && val.texID !== undefined) {
          mat.addTexture(name, val);
        } else if (typeof val === "number") {
          mat.addUniform(UniformType.FLOAT, name, val);
        } else if (val && val.length === 2) {
          mat.addUniform(UniformType.VEC2, name, val);
        } else if (val && val.length === 3) {
          mat.addUniform(UniformType.VEC3, name, val);
        } else if (val && val.length === 4) {
          mat.addUniform(UniformType.VEC4, name, val);
        } else if (typeof val !== "string" && val && val.length === 3) {
  mat.addUniform(UniformType.VEC3, name, val);
	}
      }
    }
    return this.trackResource(mat);
  }


  createTexture(desc = new TextureDesc())
  {
    return this.trackResource(new Texture(this.gl, desc));
  }

  createRenderTarget(widthOrOpts = this.canvas.width, height = this.canvas.height, format = TextureFormat.RGBA16F, hasDepth = true, scale = 1.0)
  {
    if(typeof widthOrOpts === "object" && widthOrOpts !== null)
    {
      const o = widthOrOpts;
      const rt = new RenderTarget(this.gl, 
                      o.width ?? this.canvas.width, 
                      o.height ?? this.canvas.height, 
                      o.format ?? TextureFormat.RGBA16F, 
                      o.depth ?? o.hasDepth ?? true, 
                      o.scale ?? 1.0);
      return this.trackResource(rt);
    }
    const rt = new RenderTarget(this.gl, widthOrOpts, height, format, hasDepth, scale);
    return this.trackResource(rt);
  }

  createLight(type = LightType.DIRECTIONAL, opts = null)
  {
    const light = new Light(type);
    if (!opts) return light;

    if (opts.position)   light.setPosition(...opts.position);
    if (opts.direction)  light.setDirection(...opts.direction);
    if (opts.color)      light.setColor(...opts.color);
    if (opts.intensity !== undefined) light.intensity = opts.intensity;
    if (opts.radius !== undefined)    light.radius = opts.radius;
    if (opts.coneAngles) light.setConeAngles(...opts.coneAngles);

    if (opts.castShadow !== undefined)     light.castShadow = opts.castShadow;
    if (opts.shadowBias !== undefined)     light.shadowBias = opts.shadowBias;
    if (opts.shadowSoftness !== undefined) light.shadowSoftness = opts.shadowSoftness;

    if (opts.add !== false) {
      this.addLight(light);
    }
    if (light.castShadow && this.shadow1D) {
      this.shadow1D.addLight(light);
    }
    return light;
  }

  createGBuffer(gbufferShader, lightingShader, width = this.canvas.width, 
                height = this.canvas.height, instancedGBufferShader = null)
  {
    return new GBuffer(this.gl, width, height, 
                       gbufferShader, lightingShader,
                       instancedGBufferShader);
  }

  createPicker(idShaderOrOpts, width = 256, height = 256) 
  {
    if(typeof idShaderOrOpts === "object" && idShaderOrOpts !== null && idShaderOrOpts.shader)
    {
      const o = idShaderOrOpts;
      return this.trackResource(new GPUPicker(this, o.shader, 
                                              o.width ?? 256, 
                                              o.height ?? 256));
    }
    return this.trackResource(new GPUPicker(this, idShaderOrOpts, width, height));
  }

  createShadow1D(maxShadowLightsOrOpts = 8, resolution = 1024)
  {
    let maxLights = maxShadowLightsOrOpts;
    let res = resolution;
    if (typeof maxShadowLightsOrOpts === "object" && maxShadowLightsOrOpts !== null)
    {
      maxLights = maxShadowLightsOrOpts.maxLights ?? 8;
      res = maxShadowLightsOrOpts.resolution ?? 1024;
    }

    if (this.shadow1D) this.shadow1D.destroy();
    this.shadow1D = new Shadow1D(this.gl, maxLights, res);
    this.renderer.setShadow1D(this.shadow1D);
    return this.shadow1D;
  }

  createPostProcess(widthOrOpts = this.canvas.width, height = this.canvas.height)
  {
    let w = widthOrOpts;
    let h = height;
    if (typeof widthOrOpts === "object" && widthOrOpts !== null)
    {
      w = widthOrOpts.width ?? this.canvas.width;
      h = widthOrOpts.height ?? this.canvas.height;
    }

    if (this.post) this.post.destroy();
    this.post = new PostProcess(this.gl, w, h);
    return this.post;
  }

  createPlot2D(options = {})
  {
    return this.trackResource(new Plot2D(this, options));
  }

  createInput(target = this.canvas)
  {
    if(this.input) this.input.destroy();

    this.input = new Input(target);
    return this.input;
  }

  createDebugDraw(debugShader)
  {
    if(this.debug) this.debug.destroy();
    this.debug = new DebugDraw(this, debugShader);
    return this.debug;
  }

  createBloomPass({ threshold = 1.0, softKnee = 0.5, intensity = 0.8, blurPasses = 3 } = {}) 
  {
    const post = this.post ?? this.createPostProcess();
    const bloom = post.addPass(new BloomPass(this.gl, this.canvas.width, this.canvas.height));
    bloom.threshold = threshold;
    bloom.softKnee = softKnee;
    bloom.intensity = intensity;
    bloom.blurPasses = blurPasses;
    return bloom;
  }

  createInstancedBatch(mesh, material, maxInstances = 4096)
  {
    const batch = new InstancedBatch(this, mesh, material, maxInstances);
    this.batches.push(batch);
    return batch;
  }

  createLineBatch(options = {})
  {
    const assetMgr = options.assets ?? this.assets;
    const shader = options.shader ?? (assetMgr ? assetMgr.getShader(ShaderID.LINE_INSTANCED) : null);
    if(!shader)
      throw new Error("Penelope.createLineBatch: could not load shader");

    const batch = new LineBatch(this, shader, options.maxLines ?? 4096);
    this.batches.push(batch);
    return batch;
  }

  createTextBatch(options = {})
  {
    const assetMgr = options.assets ?? this.assets;
    const shader = options.shader ?? (assetMgr ? assetMgr.getShader(ShaderID.TEXT_INSTANCED) : null);
    if(!shader)
      throw new Error("Penelope.createTextBatch: could not load shader");
    const batch = new TextBatch(this, shader, options);
    this.batches.push(batch);
    return batch;
  }

  createUI(uiShader, maxBoxes = 256, theme = UITheme.SLATE)
  {
    const shader = uiShader ?? (this.assets ? this.assets.getShader(ShaderID.UI_ROUNDED) : null);
    if(!shader)
      throw new Error("Penelope.createUI: could not load shader");

    if(this.ui) this.ui.destroy();

    this.ui = new PenelopeUI(this, this.input, shader, maxBoxes, theme);

    return this.ui;
  }

  bake(source, width = 512, height = 512, options = {})
  {
    return this.trackResource(this.renderer.bake(source, width, height, options));
  }


  bakeNormalFromHeight(heightTex, strength = 2.5, options = {})
  {
    return this.trackResource(this.renderer.bakeNormalFromHeight(heightTex, strength, options));
  }


  addLight(light)
  {
    return this.renderer.addLight(light);
  }

  addDirectionalLight(opts = {}) {
    return this.createLight(LightType.DIRECTIONAL, opts);
  }

  addPointLight(opts = {}) {
    return this.createLight(LightType.POINT, opts);
  }

  addSpotLight(opts = {}) {
    return this.createLight(LightType.SPOT, opts);
  }

  removeLight(light)
  {
    this.renderer.removeLight(light);
  }

  clearLights()
  {
    this.renderer.clearLights();
  }

  addButton(x, y, w, h, r = 1, title = "")
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addButton: ui has not been created.`);
      return false;
    }

    return this.ui.addButton(x, y, w, h, r, title);
  }

  addSlider(x, y, w, h, minVal = 0, maxVal = 1, val = 0.5*(maxVal+minVal), step = (maxVal - minVal)*0.1, r = 1, infinite = false, title = "")
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addSlider: ui has not been created.`);
      return val;
    }

    return this.ui.addSlider(x, y, w, h, minVal, maxVal, val, step, r, infinite, title);
  }

  addProgressBar(x, y, w, h, minVal = 0, maxVal = 1, val = 0.5*(maxVal+minVal), r = Math.min(w*0.5, h*0.5), title = "")
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addProgressBar: ui has not been created.`);
      return val;
    }

    return this.ui.addProgressBar(x, y, w, h, minVal, maxVal, val, r, title);
  }

  addKnob(x, y, r, minVal = 0, maxVal = 1, value = 0.5, infinite = false, title = "", verticalHandle = false)
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addKnob: ui has not been created.`);
      return value;
    }

    return this.ui.addKnob(x, y, r, minVal, maxVal, value, infinite, title, verticalHandle);
  }

  addWeathervane(x, y, r, minVal = 0, maxVal = 1, value = 0.5, title = "", nLabels = 4)
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addWeathervane: ui has not been created.`);
      return value;
    }

    return this.ui.addWeathervane(x, y, r, minVal, maxVal, value, title, nLabels);
  }

  addToggle(x, y, w, h, position = false, title = "")
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addToggle: ui has not been created.`);
      return position;
    }

    return this.ui.addToggle(x, y, w, h, position, title);
  }

  addFoldableMenu(x, y, w, headerH, bodyH, open = true, r = 6, title = "")
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addFoldableMenu: ui has not been created.`);
      return open;
    }

    return this.ui.addFoldableMenu(x, y, w, headerH, bodyH, open, r, title);
  }

  addSparkline(x, y, w, h, data, n, r = Math.min(w*0.5,h*0.5), title = "", stats = true)
  {
    if(!this.ui)
    {
      console.warn(`Penelope.addSparkline: ui has not been created.`);
      return;
    }

    this.ui.addSparkline(x, y, w, h, data, n, r, title, stats);
  }

  add2DPad(x, y, w, h, minVal, maxVal, val, r = 5, title = "", infinite = false)
  {
    if(!this.ui)
    {
      console.warn(`Penelope.add2DPad: ui has not been created.`);
    }

    this.ui.add2DPad(x, y, w, h, minVal, maxVal, val, r, title, infinite);
  }

  setUITheme(theme)
  {
    if(this.ui) this.ui.setTheme(theme);
  }

  submit(mesh, material, model = null, uniformList = null) 
  {
    const mat = (model !== null && typeof model.getModelMatrix === "function") ? model.getModelMatrix() : model; 
    this.renderer.submit(mesh, material, mat, uniformList);
  }

  render(camera, targetRenderTarget = null, keepQueue = false) 
  {
    if(typeof targetRenderTarget === 'boolean')
    {
      keepQueue = targetRenderTarget;
      targetRenderTarget = null;
    }

    const opts = this.renderOptions;
    opts.targetRenderTarget = targetRenderTarget;
    opts.deferred = this.deferred;
    opts.gbuffer = (this.deferred && this.gbuffer) ? this.gbuffer : null;

    if (this.renderLayers.length > 0 && targetRenderTarget === null)
    {
      const lastIdx = this.renderLayers.length - 1;
      for (let i = 0; i < this.renderLayers.length; i++)
      {
        const layer = this.renderLayers[i];
        const cam = layer.camera ?? camera;
        const usePost = layer.postProcess && this.post !== null;

        opts.targetRenderTarget = usePost ? this.post.getSceneTarget() : null;
        opts.keepQueue = keepQueue || (i < lastIdx);
        opts.passFilter = layer.passes;
        opts.clearTarget = layer.clearTarget !== null ? layer.clearTarget : (i === 0);

        this.renderer.render(cam, opts);

        if (usePost)
        {
          this.post.render();
        }
      }
      return;
    }

    const usePost = this.post !== null && targetRenderTarget === null;
    opts.targetRenderTarget = usePost ? this.post.getSceneTarget() : targetRenderTarget;
    opts.keepQueue = keepQueue;
    opts.passFilter = null;
    opts.clearTarget = true;

    this.renderer.render(camera, opts);

    if (usePost)
    {
      this.post.render();
    }
  }

  destroy() 
  {
    this.stop();
    if(this.post)
    {
      this.post.destroy();
      this.post = null;
    }
    if(this.shadow1D)
    {
      this.shadow1D.destroy();
      this.shadow1D = null;
    }
    if(this.debug)
    {
      this.debug.destroy();
      this.debug = null;
    }   
    if(this.input)
    {
      this.input.destroy();
      this.input = null;
    }
    if(this.gbuffer)
    {
      this.gbuffer.destroy();
      this.gbuffer = null;
    }
    if(this.ui)
    {
      this.ui.destroy();
      this.ui = null;
    }

    for(let i = 0; i<this.batches.length; i++)
      this.batches[i].destroy();
    this.batches.length = 0;

    for(const res of this.managedResources)
      res.destroy();
    this.managedResources.clear();

    this.renderer.destroy();
    this.gl = null;
    this.canvas = null;
  }
}

