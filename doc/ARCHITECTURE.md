# Penelope Engine V34 — Architecture & Data-Flow Reference (`ARCHITECTURE.md`)

A high-level blueprint of how **Penelope Engine V34** routes data each frame, manages WebGL2 state, and owns GPU resources. Use this guide when debugging rendering passes, multi-layer routing, or extending the engine (e.g., Deferred Light Volumes, Instanced Picking, or Static Batching).

---

## 1. Module Dependency & Facade Map

```text
                        ┌─────────────────────────────────────────┐
                        │            User Application             │
                        │ (Main.js / App / PlotSimulationApp /    │
                        │          Express gfx.run())             │
                        └────────────────────┬────────────────────┘
                                             │
                                             ▼
┌──────────────────────┐        ┌─────────────────────────┐        ┌──────────────────────┐
│    AssetManager      │───────▶│      Penelope (gfx)       │◀───────│     Express.js       │
│  .vs/.fs/.obj/imgs   │        │   (Single Entry Facade) │        │  Fallback Shaders &  │
└──────────────────────┘        │  + managedResources Set │        │  Primitives/Entities │
                                └────────────┬────────────┘        └──────────────────────┘
                                             │
          ┌──────────────────┬───────────────┼───────────────┬──────────────────┐
          ▼                  ▼               ▼               ▼                  ▼
┌──────────────────┐ ┌──────────────┐ ┌─────────────┐ ┌─────────────┐ ┌──────────────────┐
│     Renderer     │ │  PostProcess │ │  Shadow1D   │ │  GPUPicker  │ │ Input/CamCtrl/   │
│ Forward/Deferred │ │ HDR + Bloom  │ │ Layer 1 & 2 │ │ OffscreenID │ │ DebugDraw/Terrain│
│ + RenderLayers   │ │              │ │             │ │             │ │ /Plot2D/Batches  │
└────────┬─────────┘ └──────────────┘ └─────────────┘ └─────────────┘ └──────────────────┘
         │
         ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                       Core WebGL2 Wrappers (Zero-Alloc Runtime)                        │
│ Camera/Camera2D │ Transform/2D │ Mesh (VAO/VBO) │ Material │ Shader │ Texture │ Color │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Per-Frame Execution Pipeline (`gfx.beginFrame` → `gfx.endFrame`)

Every frame follows a deterministic, zero-heap-allocation flow:

```text
1. gfx.beginFrame(camera, timeSeconds)
   ├── gfx.resize() ──▶ updates <canvas> physical size + post.resize(w, h)
   ├── camera.setViewport(0, 0, w, h, dpr) ──▶ recomputes viewProj & invViewProj
   ├── For each layer in gfx.renderLayers:
   │     └── layer.camera?.setViewport(0, 0, w, h, dpr)
   └── gfx.setGlobalParameter(GlobalParam.TIME, timeSeconds)

2. User Update & Submission Phase
   ├── Optional Offscreen Pick (on click/hover, BEFORE visual submits):
   │     picker.submit(mesh, model, id) ──▶ picker.pick(...) ──▶ renders RGBA8 FBO & readPixels
   ├── Optional 1D Shadow Casters:
   │     shadow1D.clear() ──▶ addCircleShadow / addSegmentShadow (Layer 1)
   │                        ──▶ submitBox / submitCaster (Layer 2)
   ├── Optional Deformable Terrain:
   │     terrain.update(gfx) ──▶ MarchingSquares.submitShadows(...)
   ├── Optional 2D HUD Plotting:
   │     curve.pushPoint(x, y) ──▶ plot.update(allData?) ──▶ plot.submit() (queues PassID.HUD)
   ├── Optional Instanced / Thick SDF Line Batches:
   │     spriteBatch.draw(cmd) / lineBatch.draw(...) ──▶ writes into pre-allocated typed arrays
   └── Scene Queueing:
         gfx.submit(mesh, material, transformOrMat4, uniformList?) ──▶ pushes into Renderer.renderQueue

3. gfx.endFrame(camera)
   ├── For each batch in gfx.batches (InstancedBatch, LineBatch):
   │     └── batch.flush() ──▶ uploads subarrays & submits instanced draw call
   ├── debug.flush(gfx) ──▶ batches GL_LINES into PassID.HUD draw call
   ├── gfx.render(camera, targetRT)
   │     ├── [IF gfx.renderLayers.length > 0]
   │     │     └── Iterates ordered layers (e.g., Layer 0: 3D OPAQUE + Bloom → Layer 1: Camera2D HUD):
   │     │           ├── Uploads GlobalUBO & LightUBO for layer.camera
   │     │           ├── Sorts renderQueue once; filters by layer.passes (PassID Set)
   │     │           ├── Clears target on layer 0 (or layer.clearTarget), preserves prior layers otherwise
   │     │           ├── Keeps queue until final layer (keepQueue = i < lastIdx)
   │     │           └── Runs post.render() only on layers with layer.postProcess === true
   │     │
   │     └── [IF Single-Camera Mode (renderLayers empty)]
   │           ├── Uploads GlobalUBO (binding 0) & LightUBO (binding 1)
   │           ├── Updates Shadow1D: uploads Layer 1 R32F atlas + runs Layer 2 GPU ray pass
   │           ├── Sorts renderQueue by (passID, shader.id, material.id)
   │           │
   │           ├── [IF Forward Mode]
   │           │     └── Draws BACKGROUND(0) → OPAQUE(10) → CUTOUT(20) → TRANSPARENT(30) → HUD(40)
   │           │
   │           └── [IF Deferred Mode]
   │                 ├── 1. Binds GBuffer MRT FBO ──▶ draws OPAQUE(10) & CUTOUT(20) into Albedo+Spec & WorldNormal
   │                 ├── 2. Binds target FBO (or PostProcess HDR FBO) ──▶ fullscreen Deferred Light pass
   │                 ├── 3. Blits GBuffer 24-bit depth buffer onto target FBO
   │                 └── 4. Draws Forward TRANSPARENT(30) → HUD(40) on top
   │           └── [IF gfx.post active] ──▶ post.render() (BloomPass / ShaderPass → ACES Tone Map)
   └── input.endFrame() ──▶ resets per-frame pressed/released/wheel/mouse deltas
```

---

## 3. WebGL2 State & Binding Conventions

To keep draw calls fast and predictable, Penelope Engine V34 enforces fixed hardware binding points and vertex attribute locations:

| Resource Type | Binding Slot | Owner | Notes |
|---|---|---|---|
| **Uniform Buffer 0** | `GL_UNIFORM_BUFFER` index `0` | `GlobalUBO` (`Material.js`) | `u_viewProj`, `u_cameraPos`, `u_lightDir`, `u_viewport`, `u_params[2]`, `u_invViewProj` |
| **Uniform Buffer 1** | `GL_UNIFORM_BUFFER` index `1` | `LightUBO` (`Light.js`) | `u_lightMeta` + `vec4[maxLights]` arrays (`8` Forward, `64` Deferred) |
| **Vertex Attributes** | `AttribLoc` `0..15` (`Constants.js`) | `Mesh` (`Mesh.js`) | `0` Pos, `1` Norm, `2` Tan, `3` UV, `4` Color, `5..8` InstModel, `9` InstColor, `10` InstUV, `12..15` Custom |
| **Texture Units `0..N`** | `TEXTURE0` .. `TEXTURE(max-3)` | `Material.upload()` | Sequential per-material samplers (`u_albedoMap`, `u_normalMap`, `u_heightMap`, etc.) |
| **Shadow1D Layer 1** | `MAX_COMBINED_TEXTURE_IMAGE_UNITS - 2` | `Shadow1D.bindUniforms()` | `u_shadowAtlas` (`R32F` CPU analytical polar distance atlas) |
| **Shadow1D Layer 2** | `MAX_COMBINED_TEXTURE_IMAGE_UNITS - 1` | `Shadow1D.bindUniforms()` | `u_gpuShadowAtlas` (`RGBA16F` GPU ray-segment polar distance atlas) |

---

## 4. GPU Resource Ownership & Unified Disposal Matrix

All GPU resources created through `Penelope` (`gfx.createMesh`, `createMaterial`, `createUnlitMaterial`, `createLitMaterial`, `createShader`, `createTexture`, `createRenderTarget`, `createPlot2D`, `createPicker`, `bake`, `bakeNormalFromHeight`) are automatically registered in `gfx.managedResources` via `gfx.trackResource(...)`. Calling `.destroy()` early removes the resource from `managedResources` automatically; anything still alive is cleaned up on `gfx.destroy()`.

| Subsystem | Owned WebGL Handles | Destroyed By |
|---|---|---|
| **`Penelope` (`gfx`)** | Context reference + managed subsystems (`post`, `shadow1D`, `debug`, `input`, `batches`, `gbuffer`, `Express` cache) + `managedResources` Set | `gfx.destroy()` (call last) |
| **`Renderer`** | `GlobalUBO`, `LightUBO`, fullscreen bake VAO | `gfx.destroy()` |
| **`AssetManager`** | All disk-loaded `Shader`, `Mesh`, and `Texture` instances | `assets.destroy()` (independent of `gfx.destroy()`) |
| **`Mesh`** | `VAO`, `vbos[0..4]`, `ebo`, `instanceMatrixVBO`, `instanceVBOs` Map | `mesh.destroy()` or `gfx.destroy()` (if created via `gfx`) |
| **`Shader`** | `WebGLProgram` (`glProgramID`) | `shader.destroy()` or `gfx.destroy()` |
| **`Texture`** | `WebGLTexture` (`texID`) | `tex.destroy()` or `gfx.destroy()` |
| **`RenderTarget`** | `WebGLFramebuffer` (`fboID`), color `Texture`(s), depth `Renderbuffer` | `rt.destroy()` or `gfx.destroy()` |
| **`GBuffer`** | MRT `RenderTarget` (Albedo+Spec, Normal, Depth24) | `gbuffer.destroy()` or `gfx.destroy()` |
| **`PostProcess`** | Ping-pong `RGBA16F` `RenderTarget`s, ACES tone-map shader, attached `PostPass`es | `post.destroy()` or `gfx.destroy()` |
| **`Shadow1D`** | Layer 1 `R32F` `Texture`, Layer 2 `RGBA16F` `RenderTarget`, segment `Texture`, ray `Shader`, empty `VAO` | `shadow1D.destroy()` or `gfx.destroy()` |
| **`GPUPicker`** | `RGBA8` `RenderTarget`, internal pick `Material` | `picker.destroy()` or `gfx.destroy()` |
| **`InstancedBatch` / `LineBatch`** | Dynamic instance VBOs / `Mesh` + `Material` | `batch.destroy()` or `gfx.destroy()` |
| **`Plot2D` / `Curve`** | Axis & grid `Mesh`/`Material`s (`PassID.HUD`), per-curve line `Mesh`, instanced symbol `Mesh`, `Material`s | `plot.destroy()` or `gfx.destroy()` |
| **`DeformableTerrain`** | `areaMesh` (`Mesh`), `edgeMesh` (`Mesh`) | `terrain.destroy()` (plus `gfx.destroy()` cleans up its meshes) |

---

## 5. Extension Hooks for Future Backlog Features

1. **Deferred Instanced Light Volumes (`Renderer.js`):**
   * Hook into `Renderer.renderDeferred()` right after the fullscreen lighting pass.
   * Bind a unit sphere/cone `Mesh` with instanced `{ pos, radius, color }` attributes, set `gl.blendFunc(gl.ONE, gl.ONE)`, `gl.cullFace(gl.FRONT)`, and `gl.depthFunc(gl.GEQUAL)`.
2. **Instanced `GPUPicker` (`Picker.js` + `Shaders/pick_id`):**
   * Load `ShaderID.PICK_ID` with `defines: ShaderFlag.INSTANCED` (`pick_id.vs` / `pick_id.fs` already read `a_instanceColor`).
   * Add `GPUPicker.encodeInstanceColors(ids, outFloat32)` and `submitInstanced(mesh)` using a second `instancedMaterial`.
3. **Static Geometry Batching (`StaticBatch.js`):**
   * Concatenate transformed vertex arrays (`positions`, `normals`, `uvs`, `tangents`) and offset `indices` for static meshes sharing a `Material` into a single `Mesh` with `keepCPUData = false`.
4. **2D Spatial Grid / Heatmap Layer (`ColorGrid2D` in `Plot2D.js`):**
   * Pair `Color.sampleGradient(t, Color.MAP_VIRIDIS, out)` with a vertex-colored `Mesh` (`AttribLoc.COLOR`) or `R32F`/`RGBA8` `Texture` quad inside `PlotFrame` for scalar field visualization `z = f(x, y)`.

