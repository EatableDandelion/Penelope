# Penelope Engine V1.0 — Developer API Guide

## 1. Core Architecture & Mental Model
* **Coordinate System**: Right-handed **Z-up** (`+X` right/forward identity, `+Y` left, `+Z` up).
* **Facade Pattern**: `Penelope` (`gfx`) accepts a canvas element or CSS selector (`new Penelope("#gl-canvas")`) and serves as the single entry point for creating resources/subsystems (`createCamera`, `createCamera2D`, `createTransform3D`, `createTransform2D`, `createInstancedBatch`, `createLineBatch`, `createTextBatch`, `createMesh`, `createMaterial`, `createUnlitMaterial`, `createLitMaterial`, `createTexture`, `createLight`, `createRenderTarget`, `createPlot2D`, `createUI`, `createInput`, `createDebugDraw`, `createShadow1D`, `createPostProcess`, `createBloomPass`, `createPicker`) and driving the frame loop (`beginFrame`, `endFrame`, `loop`, `runApp`, `stop`).
* **Unified Resource Lifecycle**: All GPU resources created via `gfx` (`Mesh`, `Material`, `Shader`, `Texture`, `RenderTarget`, `Plot2D`, `PenelopeUI`, `GPUPicker`, `bake`, `bakeNormalFromHeight`) are tracked in `gfx.managedResources` and automatically freed on `gfx.destroy()` (while still supporting early manual `.destroy()` calls safely).
* **Zero Per-Frame Heap Allocations**: Reuse `Transform`, `Material`, `Color`, typed arrays, scratch draw commands (`batch.draw(cmd)`), and `UniformList` instances across frames; `gfx.endFrame()` (or `gfx.loop()`) automatically flushes batches, `PenelopeUI`, & `DebugDraw`, routes `PostProcess` / render layers, and resets `Input` accumulators.
* **Two Render Pipelines + Multi-Layer Routing**:
  * **Forward** (`ForwardPipeline`, `cfg.deferred = false`, default): Renders sorted passes (`BACKGROUND` -> `OPAQUE` -> `CUTOUT` -> `TRANSPARENT` -> `HUD`).
  * **Deferred** (`DeferredPipeline`, `cfg.deferred = true` + `gfx.initDeferred(...)`): Renders `OPAQUE` & `CUTOUT` geometry into MRT `GBuffer` (Albedo+Shininess, World Normal, Depth24), runs a fullscreen lighting pass, blits depth to the target framebuffer, and then renders Forward `TRANSPARENT` / `HUD` passes on top.
  * **Multi-Layer Frame Routing** (`gfx.addRenderLayer(...)` / `gfx.setRenderLayer(...)`): Splits a single frame across multiple camera + pass-filter + post-processing stages (e.g., HDR bloom on 3D `OPAQUE` world, followed by a crisp un-bloomed `Camera2D` `HUD` pass).

---

## 2. Quick-Start Minimal Application
```javascript
import {
  Penelope, PnlpConfig, AssetManager, CamController,
  ShaderID, Color
} from "./Penelope.js";
import { Vec3 } from "./src/core/Math/Vec.js";

const cfg = new PnlpConfig();
cfg.debug = true; // Wraps WebGL2 calls with GLDebug finite/error checks

const gfx    = new Penelope("#gl-canvas", cfg);
const assets = new AssetManager(gfx);
const input  = gfx.createInput();

await assets.loadAll({
  shaders: [ShaderID.LIT, ShaderID.DEBUG],
  meshes: ["Models/cube.obj"]
});
gfx.useAssets(assets);

const debug = gfx.createDebugDraw(assets.getShader(ShaderID.DEBUG));

// Fluent Transform chaining + direct submission
const transform = gfx.createTransform3D().setPosition(0, 0, 0.5);

// Preset material factory auto-resolves shader variants and standard uniforms
const material = gfx.createLitMaterial({
  color: Color.fromHex("#99d999"),
  ambient: [0.1, 0.12, 0.15],
  shininess: 32.0
});

// Lighting (auto-adds to renderer; supports declarative options or method chaining)
gfx.addDirectionalLight({
  direction: [0.5, 0.8, -0.6],
  color: [1.0, 0.95, 0.9, 1.1]
});

// Camera + Orbit/Pan/Zoom Controller
const camera = gfx.createCamera();
const camCtrl = new CamController(input, new Vec3(0, 0, 0), camera);
camCtrl.distance = 4.0;

const mesh = assets.getMesh("Models/cube.obj");

// Managed loop: automatically runs beginFrame(camera, t) & endFrame(camera)
gfx.loop((dt, t) => {
  camCtrl.update(dt);
  debug.drawAxes(0, 0, 0, 1.0);
  gfx.submit(mesh, material, transform); // Accepts Transform or Mat44 directly
}, camera);
```

---

## 3. Subsystems & Code Examples

### A. Frozen Constants & Enums (`Constants.js`)
All standard shader paths, `#define` flags, uniform names, attribute locations, and camera origins are exported from `Penelope.js` as frozen enums to eliminate magic strings:
```javascript
import {
  ShaderID, ShaderFlag, Uniform, AttribLoc,
  CameraOrigin, GlobalParam, PassID
} from "./Penelope.js";

// ShaderID: LIT, UNLIT, DEBUG, PICK_ID, LINE_INSTANCED, TEXT_INSTANCED, UI_ROUNDED, DEFERRED_LIGHT, POST_TONEMAP, ...
// ShaderFlag: ALBEDO_MAP, NORMAL_MAP, HEIGHT_MAP, INSTANCED, DEFERRED_PASS
// Uniform: COLOR, AMBIENT, SHININESS, ALBEDO_MAP, NORMAL_MAP, HEIGHT_MAP, MODEL, ...
// CameraOrigin: CENTER ("center"), BOTTOM_LEFT ("bottom-left")
// GlobalParam: TIME ("time")
```


### B. Asset Loading (`AssetManager`)
Loads `.vs`/`.fs` shader pairs (with optional `#define` strings or arrays, and optional `Custom_Shader_Text` overrides—automatically deduplicated and sorted so variant order never compiles duplicate programs), `.obj` meshes (automatically computing tangents when UVs & normals exist), and textures in parallel.
```javascript
await assets.loadAll({
  shaders: [
    ShaderID.LIT,
    { path: ShaderID.LIT, defines: ShaderFlag.NORMAL_MAP },
    { path: ShaderID.LIT, defines: [ShaderFlag.NORMAL_MAP, ShaderFlag.ALBEDO_MAP] }, // Order-independent
    { path: ShaderID.LIT, defines: ShaderFlag.INSTANCED }
  ],
  meshes: ["Models/cube.obj", "Models/ship.obj"],
  textures: ["Textures/hull_albedo.png", "Textures/hull_normal.png"]
});
gfx.useAssets(assets); // Enables string texture paths & auto-shader resolution in material factories

const normalShader = assets.getShader(ShaderID.LIT, ShaderFlag.NORMAL_MAP);
const comboShader  = assets.getShader(ShaderID.LIT, [ShaderFlag.ALBEDO_MAP, ShaderFlag.NORMAL_MAP]);
const shipMesh     = assets.getMesh("Models/ship.obj");
const albedoTex    = assets.getTexture("Textures/hull_albedo.png");
```

### C. Hierarchical Scene Graph & Z-Up Transforms (`Transform`, `Transform2D`)
All mutators return `this` for fluent chaining, `attach()` / `detach()` build zero-GC parent-child hierarchies with dirty propagation, and `gfx.submit(...)` accepts `Transform` / `Transform2D` instances directly.
```javascript
// 1. 3D Transform + Parent-Child Scene Graph
const hull = gfx.createTransform3D()
  .setPosition(2.0, -1.0, 0.5)
  .setRotation(Math.PI * 0.25, new Vec3(0, 0, 1));

const turret = gfx.createTransform3D()
  .setPosition(0.5, 0.0, 0.4)
  .setScale(0.5);

hull.attach(turret); // turret inherits hull's world position, rotation, and scale

hull.rotate(0.02, new Vec3(0, 0, 1), true) // Automatically marks turret dirty too
    .translate(0.1, 0.0, 0.0, true);

const fwd  = hull.getForward(); // Local +X in world space
const left = hull.getLeft();    // Local +Y in world space
const up   = hull.getUp();      // Local +Z in world space
gfx.submit(hullMesh, material, hull);
gfx.submit(turretMesh, material, turret);

// 2. Fast 2D Transform (Complex number XY rotation + Z depth layer + parent-child attach)
const t2d = gfx.createTransform2D()
  .setPosition(3.0, 1.5, 0.1)
  .setScale(0.75, 0.75)
  .setRotation(Math.PI * 0.5);

t2d.rotate(0.05).translate(0.2, 0.0, true);
gfx.submit(quadMesh, unlitMat, t2d);
```

### D. 3D & 2D Cameras, Picking & Controller (`Camera`, `Camera2D`, `CamController`, `AxisView`)
`Camera` stores its screen viewport rectangle in `screenX` / `screenY` / `width` / `height` and exposes world-space `x`, `y`, `z` getters/setters backed by `transform.position`. `Camera2D` provides a dedicated orthographic 2D facade with magnification `zoom`, `origin` (`CameraOrigin.CENTER` or `CameraOrigin.BOTTOM_LEFT`), and zero-GC `screenToWorld2D`.
```javascript
// 1. 3D Perspective / Orthographic Camera
const cam = gfx.createCamera(0, 0, canvas.width, canvas.height, true); // true = perspective
cam.setPerspective(45.0, 0.1, 200.0);
cam.lookAt(new Vec3(0, -5, 4), new Vec3(0, 0, 0)); // Default up = (0, 0, 1)

// Screen <-> World conversion (CSS pixel coordinates)
const ray = cam.screenToWorld(input.mX, input.mY, canvas.clientHeight);
const screenPt = cam.worldToScreen(1.0, 2.0, 0.0, canvas.clientHeight);

// Interactive controller (LMB = orbit, RMB or Shift+LMB = pan, Wheel = zoom)
const ctrl = new CamController(input, new Vec3(0, 0, 0), cam);
ctrl.damping = 12.0; // Smooth exponential focus damping (0 = instant)
ctrl.setAxisView(AxisView.ISO); // Presets: AxisView.XY, YZ, XZ, ISO
ctrl.autoscale(new Vec3(-5, -5, 0), new Vec3(5, 5, 2), 1.25); // Frame AABB

// 2. First-Class 2D Camera
const cam2D = gfx.createCamera2D({
  x: 0,
  y: 0,
  zoom: 40.0,                    // Pixels per world unit
  origin: CameraOrigin.CENTER,   // Or CameraOrigin.BOTTOM_LEFT for pixel-space HUDs
  clearColor: [0.06, 0.07, 0.1, 1.0]
});
cam2D.setPosition(5.0, -2.0).setZoom(50.0);

// Zero-GC 2D mouse picking into a pre-allocated Float32Array(2)
const worldXY = new Float32Array(2);
cam2D.screenToWorld2D(input.mX, input.mY, worldXY);
```

### E. Input Polling (`Input`, `KeyCode`, `MouseButton`)
Layout-independent physical `KeyboardEvent.code` mapping (`KeyW`, `KeyA`, `ShiftLeft`, `Space`, etc.).
```javascript
const input = gfx.createInput();

// Inside update loop:
if (input.isKeyDown(KeyCode.KeyW))          { /* held */ }
if (input.wasKeyPressed(KeyCode.Space))     { /* edge-triggered down */ }
if (input.wasKeyReleased(KeyCode.Space))    { /* edge-triggered up */ }
if (input.wasMousePressed(MouseButton.LEFT)){ /* click at input.mClickX, input.mClickY */ }
if (input.wasWheelMoved())                  { /* scroll delta: input.wheelX, input.wheelY */ }
```


### F. Procedural Meshes, 2D Geometry & Instancing (`Mesh`, `Geometry2D`)
```javascript
// 1. Custom indexed mesh with tangents
const customMesh = gfx.createMesh();
customMesh.uploadPositions(positionsFloat32);
customMesh.uploadNormals(normalsFloat32);
customMesh.uploadUVs(uvsFloat32);
customMesh.uploadTangents(Mesh.computeTangents(positionsFloat32, normalsFloat32, uvsFloat32, indicesUint32));
customMesh.uploadIndices(indicesUint32);

// 2. Built-in 2D XY primitives (Z = 0, normal = +Z)
const quadMesh   = Geometry2D.createQuad(gfx, 2.0, 1.0);
const circleMesh = Geometry2D.createCircle(gfx, 0.5, 32);
const ringMesh   = Geometry2D.createRing(gfx, 0.3, 0.5, 32);
const polyMesh   = Geometry2D.createPolygon(gfx, new Float32Array([0, 0, 1, 0, 0.5, 1]));
const gridMesh   = Geometry2D.createGrid(gfx, 10.0, 10.0, 1.0, 1.0); // GL_LINES

// 3. Hardware Instancing (requires shader compiled with "#define INSTANCED")
const count = 100;
const matrices = new Float32Array(count * 16); // Column-major mat4 per instance
const colors   = new Float32Array(count * 4);  // RGBA tint per instance
// Standard AttribLoc layout:
// POSITION: 0, NORMAL: 1, TANGENT: 2, UV: 3, COLOR: 4
// INSTANCE_MODEL: 5..8, INSTANCE_COLOR: 9 (vec4), INSTANCE_UV: 10 (vec4: u0, v0, du, dv)
// CUSTOM_INSTANCE: 12..15 (4 custom vec4 slots)
customMesh.uploadInstanceMatrices(matrices, count);
customMesh.uploadInstanceAttribute(AttribLoc.INSTANCE_COLOR, colors, 4, count);
customMesh.uploadInstanceAttribute(AttribLoc.INSTANCE_UV, uvs, 4, count);

gfx.submit(customMesh, instancedMaterial, null);
```

### G. Materials, Preset Factories, Zero-GC `Color` & Textures (`Material`, `Color`, `Texture`, `PassID`)
```javascript
// 1. Zero-GC Color Utility (Presets, Hex parsing, Packed Uint32 0xAABBGGRR, Gradients)
const rgbaScratch = new Float32Array(4);
Color.fromHex("#38bdf8", rgbaScratch);               // Allocation-free hex -> Float32Array(4)
const packedU32 = Color.toUint32(0.2, 0.9, 0.4, 1.0); // Or Color.hexToUint32("#38bdf8") / Color.U32_CYAN
Color.sampleGradient(0.5, Color.MAP_VIRIDIS, rgbaScratch); // Built-in MAP_VIRIDIS, MAP_COOLWARM, MAP_INFERNO

// 2. Preset Material Factories (auto-resolve shader #defines, texture paths, and default uniforms)
const litMat = gfx.createLitMaterial({
  albedoMap: "Textures/brick_diff.png", // Accepts Texture instance OR AssetManager path string
  normalMap: "Textures/brick_norm.png",
  heightMap: heightTex,
  normalScale: 1.0,
  heightScale: 0.045,
  heightShadowStrength: 0.85,
  color: Color.WHITE,
  ambient: [0.08, 0.09, 0.11],
  shininess: 48.0,
  instanced: false,
  pass: PassID.OPAQUE
});

const unlitMat = gfx.createUnlitMaterial({
  albedoMap: spriteAtlasTex,
  color: Color.CYAN,
  instanced: true,
  pass: PassID.TRANSPARENT
});

// 3. Low-level Material & Per-Object Uniform Overrides
const desc = new TextureDesc(256, 256, TextureFormat.RGBA8);
desc.wrapS = TextureWrap.REPEAT;
desc.wrapT = TextureWrap.REPEAT;
desc.minFilter = TextureFilter.LINEAR_MIPMAP_LINEAR;
desc.generateMipmaps = true;

const tex = gfx.createTexture(desc);
tex.uploadData(rgbaUint8Array, 256, 256);

// Update existing uniform later without reallocating
litMat.setUniform(Uniform.NORMAL_SCALE, 1.2);

// Per-draw uniform override (shares material state without cloning Material)
const override = new UniformList();
override.addUniform(UniformType.VEC4, Uniform.COLOR, Color.RED);
gfx.submit(mesh, litMat, transform, override);
```

### H. Multi-Layer Frame Routing (`addRenderLayer`, `setRenderLayer`)
Splits rendering into ordered layers per frame, each with its own pass filter (`Set` or `Array` of `PassID`), camera, post-processing toggle, and clear flag:
```javascript
const worldCam = gfx.createCamera();
const hudCam   = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });

gfx.createBloomPass({ threshold: 1.0, intensity: 0.85 });

// Layer 0: 3D world with HDR Bloom (clears target, keeps queue for Layer 1)
// Layer 1: Crisp un-bloomed 2D HUD, PenelopeUI & Plot2D overlay (preserves Layer 0 color buffer)
gfx.setRenderLayer([
  { passes: [PassID.BACKGROUND, PassID.OPAQUE, PassID.TRANSPARENT], camera: worldCam, postProcess: true },
  { passes: [PassID.HUD], camera: hudCam, postProcess: false }
]);
```

### I. Lights & Layer 1/2 1D Polar Shadows (`Light`, `Shadow1D`)
Supports up to `config.maxLights` (default `8` Forward, `64` Deferred) simultaneous lights (`DIRECTIONAL`, `POINT`, `SPOT`) and analytical XY circle/segment shadows.
```javascript
const shadow1D = gfx.createShadow1D({ maxLights: 8, resolution: 1024 });

const lamp = gfx.addPointLight({
  position: [0.0, 0.0, 0.5],
  color: [1.0, 0.85, 0.6, 4.0], // [r, g, b, intensity]
  radius: 8.0,
  castShadow: true,
  shadowBias: 0.05,
  shadowSoftness: 1.5
});

// Or imperative method chaining:
const spot = gfx.createLight(LightType.SPOT)
  .setPosition(-2.0, 0.0, 0.5)
  .setDirection(1.0, 0.0, 0.0)
  .setConeAngles(15.0, 30.0)
  .setColor(1.0, 0.9, 0.7, 5.0);
spot.radius = 10.0;
spot.castShadow = true;
gfx.addLight(spot);
shadow1D.addLight(spot);

// Per-frame blocker update (before gfx.render):
shadow1D.clear();
shadow1D.addCircleShadow(1.5, 0.5, 0.4);          // Layer 1 CPU circle
shadow1D.addSegmentShadow(-1.0, -1.0, -0.5, 1.2); // Layer 1 CPU segment
shadow1D.submitBox(boxTransform.getModelMatrix(), 0.5, 0.5); // Layer 2 GPU OBB
shadow1D.submitCaster(mesh, meshTransform.getModelMatrix()); // Layer 2 GPU mesh edges
```

### J. Deferred Rendering (`GBuffer.js`)
```javascript
await assets.loadAll({
  shaders: [
    { path: ShaderID.LIT, defines: ShaderFlag.DEFERRED_PASS },
    { path: ShaderID.LIT, defines: [ShaderFlag.DEFERRED_PASS, ShaderFlag.INSTANCED] },
    ShaderID.DEFERRED_LIGHT
  ]
});

gfx.initDeferred(
  assets.getShader(ShaderID.LIT, ShaderFlag.DEFERRED_PASS),
  assets.getShader(ShaderID.DEFERRED_LIGHT),
  canvas.width,
  canvas.height,
  assets.getShader(ShaderID.LIT, [ShaderFlag.DEFERRED_PASS, ShaderFlag.INSTANCED])
);

// When cfg.deferred = true, gfx.createLitMaterial(...) automatically appends DEFERRED_PASS!
const defMat = gfx.createLitMaterial({ color: Color.WHITE, shininess: 48.0 });
```

### K. Offscreen Render Targets & Debug Drawing (`RenderTarget.js`, `DebugDraw.js`)
```javascript
// Offscreen FBO rendering (accepts named descriptor object or positional args)
const rt = gfx.createRenderTarget({
  width: 512,
  height: 512,
  format: TextureFormat.RGBA16F,
  depth: true,
  scale: 1.0
});
gfx.submit(mesh, material, transform);
gfx.render(camera, { targetRenderTarget: rt }); // Renders into rt.colorTexture instead of canvas

// Immediate-mode 3D line overlays (rendered in PassID.HUD by default)
const debug = gfx.createDebugDraw(assets.getShader(ShaderID.DEBUG));
debug.drawAxes(0, 0, 0, 1.5);
debug.drawLine(0, 0, 0, 1, 1, 1, 1, 1, 0, 1);
debug.drawRay(new Vec3(0, 0, 0), new Vec3(1, 0, 0), 3.0);
debug.drawBox(-1, -1, 0, 1, 1, 2, 0.2, 0.9, 0.9);
debug.drawCircleXY(0, 0, 0.05, 1.5, 32, 1, 0.3, 0.2);
debug.drawLightGizmo(lamp);
```

### L. HDR Post-Processing, Bloom & Custom Shader Passes (`PostProcess`, `BloomPass`, `ShaderPass`)
```javascript
import { ShaderPass, UniformType } from "./Penelope.js";

const bloom = gfx.createBloomPass({
  threshold: 1.0,
  softKnee: 0.5,
  intensity: 0.8,
  blurPasses: 3
});
gfx.post.exposure = 1.0;

// Optional: chain any custom fullscreen fragment shader (reads u_tex and v_uv)
const customPass = gfx.post.addPass(new ShaderPass(gfx.gl, myFragmentShaderSrc));
customPass.uniforms.addUniform(UniformType.FLOAT, "u_strength", 1.1);
customPass.enabled = true;
```

### M. GPU Texture Baking (`bake`, `bakeNormalFromHeight`)
```javascript
// 1. Bake a procedural heightmap (shader source string -> defaults to REPEAT wrap)
const heightTex = gfx.bake(heightBakeFS, 512, 512, {
  format: TextureFormat.RGBA8,
  filter: TextureFilter.LINEAR,
  mipmaps: false
});

// 2. Convert heightmap -> tangent-space RGB normal map
const normalTex = gfx.bakeNormalFromHeight(heightTex, 3.5);
heightTex.destroy(); // Free intermediate texture early (or let gfx.destroy() clean it up)

// 3. Bake a collection of XY meshes/triangles top-down (array -> defaults to CLAMP_TO_EDGE wrap)
const bakedGroundTex = gfx.bake(
  [
    { mesh: roadTrianglesMesh, material: roadMat, model: roadTransform.getModelMatrix() },
    { mesh: decalTrianglesMesh, material: decalMat, model: decalTransform.getModelMatrix() }
  ],
  1024,
  1024,
  {
    bounds: { minX: -10, maxX: 10, minY: -10, maxY: 10 },
    clearColor: [0.15, 0.18, 0.14, 1.0]
  }
);
```

### N. Marching Squares & Deformable 2D/2.5D Terrain (`DeformableTerrain`, `MarchingSquares`)
```javascript
import { DeformableTerrain, MarchingSquares } from "./src/geometry/MarchingSquares.js";

const terrain = new DeformableTerrain(dataFloat32, -10, 10, -10, 10, 64, 64);
terrain.threshold = 0.5;
terrain.z = 0.0;

terrain.setValue(i, j, 0.0);
terrain.update(gfx);

MarchingSquares.submitShadows(shadow1D, terrain, "gpu");

if (terrain.areaMesh && terrain.areaMesh.count !== 0)
  gfx.submit(terrain.areaMesh, capMat, modelMatrix);
if (terrain.edgeMesh && terrain.edgeMesh.count !== 0)
  gfx.submit(terrain.edgeMesh, edgeMat, modelMatrix);

const density = terrain.sample(wx, wy);
const normal  = terrain.getNormal(wx, wy);
const hit     = MarchingSquares.raycast(terrain, ox, oy, dirX, dirY, maxDist);

terrain.destroy();
```

### O. Offscreen GPU Color-ID Picking (`GPUPicker`)
```javascript
import { MouseButton, ShaderID } from "./Penelope.js";

await assets.loadAll({
  shaders: [ShaderID.LIT, ShaderID.PICK_ID],
  meshes: ["Models/ship.obj"]
});

const picker = gfx.createPicker({
  shader: assets.getShader(ShaderID.PICK_ID),
  width: 256,
  height: 256
});

picker.resize(vp.width >> 1, vp.height >> 1);

// Run BEFORE submitting main visual scene meshes:
if (input.wasMousePressed(MouseButton.LEFT)) {
  picker.submit(shipMesh, shipTransform.getModelMatrix(), 101); // IDs must be >= 1
  const hitId = picker.pick(camera, input.mX, input.mY, canvas.clientWidth, canvas.clientHeight);
  if (hitId !== 0) {
    console.log("Selected object ID:", hitId);
  }
}
```

### P. Zero-Boilerplate Express Mode (`Express.js`)
```javascript
import { Penelope, Color } from "./Penelope.js";

const gfx   = new Penelope("#gl-canvas");
const floor = gfx.addQuad({ pos: [0, 0, -0.5], scale: 6, color: Color.fromHex("#404757") });
const box   = gfx.addCube({ pos: [0, 0, 0.2], color: Color.GREEN });
const dot   = gfx.addCircle({ pos: [1.5, 0, 0.05], scale: 0.4, lit: false, color: Color.YELLOW });

gfx.run((dt, t) => {
  box.rotateZ(dt * 1.5);
  box.z = 0.2 + Math.sin(t * 3.0) * 0.15;
  dot.x = Math.cos(t) * 1.5;
  dot.y = Math.sin(t) * 1.5;
});
```

### Q. 2D HUD Plotting & Live Streaming Ring Buffers (`Plot2D`, `Curve`)
Pure WebGL2 2D plotting backed by `LineBatch` and `TextBatch` (zero DOM overlays required). Supports sliding time windows (`xWindow`), independent axis autoscaling (`autoscaleX`, `autoscaleY`, `setXRange`, `setYRange`), automatic nice tick steps (`1, 2, 5`), legends, and rotated Y-axis titles:
```javascript
import { Penelope, AssetManager, CameraOrigin, ShaderID, Color } from "./Penelope.js";

const gfx = new Penelope("#gl-canvas");
const assets = new AssetManager(gfx);
await assets.loadAll({ shaders: [ShaderID.LINE_INSTANCED, ShaderID.TEXT_INSTANCED] });
gfx.useAssets(assets);

const hudCam = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });

// Pure WebGL2 Plot2D (tracked automatically in gfx.managedResources)
const plot = gfx.createPlot2D({
  x: 60,
  y: 50,
  width: 480,
  height: 210,
  title: "Sine Wave",
  xTitle: "Time (s)",
  yTitle: "Amplitude",
  xWindow: 5.0
});
plot.setYRange(-1.5, 1.5);

const liveCurve = plot.addCurve("sin(3t)", Color.GREEN, 300);

gfx.loop((dt, t) => {
  liveCurve.addPoint(t, Math.sin(t * 3.0));
  plot.render();
}, hudCam);
```

### R. Instanced Sprite, Thick SDF Line & Bitmap Text Batches (`InstancedBatch`, `LineBatch`, `TextBatch`)
Supports zero-GC reusable scratch command structs (`batch.draw(cmd)`), concise `drawSprite(...)`, `drawTransform(...)`, `draw2D(...)`, thick solid/dashed lines, and multi-line aligned/rotated HUD text:
```javascript
import { TextAlignment } from "./Penelope.js";

const quad = Geometry2D.createQuad(gfx, 1.0, 1.0);
const instMat = gfx.createLitMaterial({ instanced: true, color: Color.WHITE });

const spriteBatch = gfx.createInstancedBatch(quad, instMat, 4096);
const lineBatch   = gfx.createLineBatch({ maxLines: 2048 });
const textBatch   = gfx.createTextBatch({ maxChars: 2048 });

// 1. Zero-GC reusable scratch command struct (for 2D sprites OR 3D Transform / Transform2D)
const spriteCmd = { x: 0, y: 0, z: 0, rot: 0, scale: 1.0, color: Color.U32_CYAN };
spriteBatch.draw(spriteCmd);

const transformCmd = { transform: playerTransform2D, color: Color.U32_WHITE };
spriteBatch.draw(transformCmd);

// 2. Concise positional sprite helper: (x, y, rot, scale, packedUint32Color, u0, v0, du, dv)
spriteBatch.drawSprite(2.0, 1.0, 0.5, 1.2, Color.U32_ORANGE);

// 3. Thick solid & dashed screen-space SDF lines (accepts Color or r, g, b, a):
lineBatch.draw(0, 0, 5, 2, 3.0, Color.CORAL, 0.0);
lineBatch.draw(0, 0, -4, 3, 1.75, 0.3, 0.85, 1.0, 0.7, 0.5);

// 4. Multi-line aligned & rotated HUD text (auto-generates ASCII font atlas if fontTex omitted):
textBatch.draw("FPS: 60\nREADY", 20, 60, 16.0, TextAlignment.LEFT, Color.WHITE, 0.0);
```

### S. Minimal Application Base Class (`App.js`)
`App` provides a lightweight fixed-timestep (`60 Hz`) simulation shell with `Penelope`, `AssetManager`, `Input`, `Camera`, `init()`, `update(dt)`, `render(alpha)`, `start()`, `stop()`, and `destroy()`:
```javascript
import { App, ShaderID } from "./Penelope.js";

export class MyApp extends App
{
  constructor()
  {
    super("#gl-canvas", true); // true = 2D camera, false = 3D camera
  }

  async init()
  {
    await this.assets.loadAll({ shaders: [ShaderID.UI_ROUNDED, ShaderID.TEXT_INSTANCED] });
    this.gfx.createUI();
  }

  update(dt) { /* Fixed 60 Hz simulation step */ }

  render(alpha)
  {
    if (this.gfx.addButton(140, 60, 180, 38, 8, "Action")) { /* clicked */ }
  }
}

const app = new MyApp();
await app.start();
```

### T. Immediate-Mode SDF Rounded UI (`PenelopeUI`, `UITheme`)
Single-draw-call instanced SDF rounded-rectangle UI rendered in `PassID.HUD` with 6 built-in color themes (`UITheme.SLATE`, `AMBER`, `LIGHT`, `EMERALD`, `CRIMSON`, `BLUEPRINT`) and default pulsing hover/active borders:
```javascript
import { UITheme } from "./Penelope.js";

await assets.loadAll({ shaders: [ShaderID.UI_ROUNDED, ShaderID.TEXT_INSTANCED] });
const ui = gfx.createUI(null, 256, UITheme.SLATE);
ui.setTheme(UITheme.EMERALD);

const padXY = new Float32Array([0.0, 0.0]);
let menuOpen = true, active = false, speed = 2.0, gain = 0.5;

// Inside gfx.loop (with a BOTTOM_LEFT Camera2D):
menuOpen = gfx.addFoldableMenu(150, 420, 220, 36, 160, menuOpen, 8, "Settings");
if (menuOpen) {
  if (gfx.addButton(150, 370, 190, 34, 8, "Reset")) speed = 2.0;
  active = gfx.addToggle(95, 325, 50, 24, active, "Run");
  speed  = gfx.addSlider(150, 275, 190, 14, 0, 5, speed, 0.1, 7, false, "Speed");
}
gfx.addProgressBar(420, 420, 200, 16, 0, 5, speed, 8, "Progress");
gain = gfx.addKnob(370, 340, 28, 0, 1, gain, false, "Gain", false);
gfx.addWeathervane(470, 340, 28, 0, 1, gain, "Heading", 4);
gfx.add2DPad(420, 200, 140, 140, -1, 1, padXY, 8, "XY Pad", false);
gfx.addSparkline(420, 80, 200, 60, historyArray, historyArray.length, 6, "Telemetry", true);
```

### U. Pluggable Custom Shader Hooks (`Custom_Shader_Text`)
Inject custom GLSL uniforms and surface/widget functions directly into `ShaderID.UI_ROUNDED` (`shadeWidget`), `ShaderID.LIT` (`shadeSurface`, Forward & Deferred), and `ShaderID.UNLIT` (`shadeUnlit`):
```javascript
import { Custom_Shader_Text, ShaderID } from "./Penelope.js";

const customUI = new Custom_Shader_Text(
  `
  vec4 shadeWidget(float d, vec2 uv, vec2 localPos, vec2 halfSize, vec4 fill, vec4 border, vec4 params)
  {
    float bodyAlpha = 1.0 - smoothstep(-0.75, 0.75, d);
    vec3 tint = fill.rgb + u_flash * border.rgb * 0.25;
    return vec4(tint, fill.a * bodyAlpha);
  }
  `,
  `uniform float u_flash;`
);

await assets.loadAll({
  shaders: [
    { path: ShaderID.UI_ROUNDED, customText: customUI },
    ShaderID.TEXT_INSTANCED
  ]
});
const customShader = assets.getShader(ShaderID.UI_ROUNDED, "", customUI);
const ui = gfx.createUI(customShader);
```

---

## 4. Quick Reference & Common Gotchas

| **Topic** | **Rule / Signature** |
|---|---|
| **Pass Ordering** | `PassID.BACKGROUND` (0) -> `OPAQUE` (10) -> `CUTOUT` (20) -> `TRANSPARENT` (30) -> `HUD` (40) |
| **Shader `include`s** | `#include "GlobalUBO"` (binding `0`), `#include "LightUBO"` (binding `1`), `#include "Lighting"` |
| **Shader `define`s** | `ShaderFlag.DEFERRED_PASS`, `INSTANCED`, `ALBEDO_MAP`, `NORMAL_MAP`, `HEIGHT_MAP` |
| **Custom Shader Hooks** | Pass `Custom_Shader_Text(bodyGLSL, uniformsGLSL)` to `assets.loadAll` / `getShader` to override `shadeWidget`, `shadeSurface`, or `shadeUnlit` |
| **Camera Viewport vs. Pos** | `camera.screenX` / `screenY` / `width` / `height` define the WebGL viewport rect; `camera.x` / `y` / `z` read/write `camera.transform.position` |
| **DebugDraw Circles** | Method is `drawCircleXY(cx, cy, z, radius, segs, r, g, b, a)` (not `drawCircle`) |
| **Shadow1D Atlas Units** | `Shadow1D.bindUniforms` binds Layer 1 and Layer 2 to top-down units `MAX_COMBINED_TEXTURE_IMAGE_UNITS - 2` and `- 1` |
| **GPUPicker Ordering & IDs** | Submit and call `picker.pick(...)` **before** submitting main frame meshes (`render` flushes the queue); reserve ID `0` for background misses |
| **Named UBO Params** | `gfx.registerGlobalParameter("wind")` allocates a slot (`0..7`, `GlobalParam.TIME` is pre-registered at `0`); set via `gfx.setGlobalParameter("wind", val)` |
| **Resource Lifecycle** | `gfx.destroy()` automatically destroys `post`, `shadow1D`, `debug`, `input`, `batches`, `gbuffer`, and everything in `gfx.managedResources` (`Mesh`, `Material`, `Shader`, `Texture`, `RenderTarget`, `Plot2D`, `PenelopeUI`, `GPUPicker`); call `assets.destroy()` separately |
| **AttribLoc Layout** | `POSITION` (0), `NORMAL` (1), `TANGENT` (2), `UV` (3), `COLOR` (4), `INSTANCE_MODEL` (5..8), `INSTANCE_COLOR` (9), `INSTANCE_UV` (10), `CUSTOM_INSTANCE` (12..15) |
| **Custom Instancing** | Pass explicit `instanceCount` to `mesh.uploadInstanceAttribute(loc, data, components, count)` so pre-allocated buffers don't overwrite `mesh.instanceCount` |
| **TypedArray Freezing** | Never call `Object.freeze()` on populated `Float32Array` instances (throws `TypeError` in JS); freeze outer JS arrays of stops instead |



