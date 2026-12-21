# Penelope Engine (V34)

A lightweight, zero-allocation **WebGL2 2D/3D Rendering, Simulation & CAD Engine** written in pure ES6+ JavaScript with zero external dependencies.

Built on a right-handed **Z-up** coordinate system (`+X` forward, `+Y` left, `+Z` up), Penelope provides a single-entry facade (`Penelope`) for Forward and Deferred rendering, multi-layer viewport routing, 1D polar shadows, HDR bloom, GPU texture baking, live streaming 2D plotting, and modular simulation templates.

---

## Key Features

* **Zero-Allocation Runtime**: Pre-allocated render queues, typed-array ring buffers, reusable scratch commands (`batch.draw(cmd)`), and UBO uploads designed to avoid per-frame garbage collection spikes.
* **Forward & Deferred Rendering**:
  * **Forward Pipeline**: Sorted passes (`BACKGROUND` -> `OPAQUE` -> `CUTOUT` -> `TRANSPARENT` -> `HUD`) supporting up to `8` simultaneous lights.
  * **Deferred Pipeline**: MRT `GBuffer` (Albedo + Shininess, World Normal, Depth24) with fullscreen lighting supporting up to `64` simultaneous lights and forward transparent/HUD overlays.
* **Multi-Layer Frame & Viewport Routing (`setRenderLayer`)**: Render multiple cameras, pass filters, scissor-cleared sub-viewports (e.g., 4-pane CAD layouts), and per-layer post-processing toggles in a single frame.
* **2D & 3D Cameras + Orbit/Pan/Zoom Controller**:
  * `Camera`: Perspective & orthographic 3D camera with `screenToWorld` raycasting and `CamController` (`XY`, `YZ`, `XZ`, `ISO` presets + smooth damping).
  * `Camera2D`: Orthographic 2D camera with magnification `zoom`, `CENTER` or `BOTTOM_LEFT` pixel origins, and zero-GC `screenToWorld2D`.
* **High-Throughput Batching**:
  * `InstancedBatch`: Hardware-instanced 2D/3D sprites and meshes with per-instance transforms, packed `Uint32` colors, and UV rects.
  * `LineBatch`: Screen-space anti-aliased thick & dashed SDF lines (`gl.TRIANGLES` ribbon expansion).
* **1D Polar Shadows & Deformable Terrain**:
  * `Shadow1D`: Two-layer analytical CPU circle/segment + GPU ray-cast polar shadow atlases (`R32F` & `RGBA16F`).
  * `MarchingSquares` / `DeformableTerrain`: Real-time scalar-field contouring, collision raycasting, and automatic shadow caster extraction.
* **HDR Post-Processing & GPU Tools**:
  * `PostProcess` + `BloomPass` (ACES filmic tone mapping + separable Gaussian blur).
  * `GPUPicker`: Offscreen 24-bit RGBA8 object ID picking.
  * GPU Baking (`gfx.bake` / `gfx.bakeNormalFromHeight`): Procedural shader baking and height-to-tangent-normal conversion.
* **Live 2D Telemetry Plotting (`Plot2D` & `Curve`)**: Real-time streaming ring buffers, auto-scrolling X windows, grid/tick generation, and pooled DOM axis/legend overlays.
* **Express Mode (`Express.js`)**: Prototype 3D scenes in 5 lines of code using built-in inline shaders and cached primitives (`gfx.addCube`, `addQuad`, `addCircle`, `gfx.run`).

---

## Project Structure

```text
Penelope/
├── Penelope.js            # Main engine facade & unified resource lifecycle
├── Constants.js           # Frozen enums (ShaderID, ShaderFlag, Uniform, AttribLoc, CameraOrigin)
├── Renderer.js            # Forward/Deferred queue, UBO uploads, multi-layer viewport routing
├── Camera.js              # 3D Camera & 2D Camera2D
├── CamController.js       # Orbit / Pan / Zoom controller + AxisView presets
├── Transform.js           # 3D Transform (Z-up) & fast complex-number Transform2D
├── Mesh.js                # VAO/VBO/IBO wrapper, tangent computation, instanced attributes
├── Geometry2D.js          # Quad, Circle, Ring, Polygon, and Grid builders
├── Material.js            # Material, UniformList, GlobalUBO (binding 0)
├── Shader.js              # GLSL ES 3.00 compiler, #include & #define preprocessor
├── Texture.js             # WebGL2 Texture & TextureDesc presets
├── RenderTarget.js        # Offscreen FBO wrapper
├── GBuffer.js             # Deferred MRT G-Buffer
├── Light.js               # Directional, Point, Spot lights & LightUBO (binding 1)
├── Shadow1D.js            # Layer 1 CPU + Layer 2 GPU 1D polar shadow atlases
├── PostProcess.js         # HDR framebuffer chain & ACES tone mapping
├── BloomPass.js           # Threshold + Kawase/Gaussian HDR bloom
├── Picker.js              # Offscreen 24-bit color-ID GPUPicker
├── InstancedBatch.js      # Zero-GC instanced mesh/sprite batcher
├── LineBatch.js           # Screen-space thick & dashed SDF line batcher
├── DebugDraw.js           # Immediate-mode 3D wireframe & gizmo batcher
├── MarchingSquares.js     # Deformable 2D/2.5D scalar terrain & raycasting
├── Plot2D.js              # HUD 2D plotter & streaming Curve ring buffers
├── Color.js               # Zero-GC color presets, hex conversion, Uint32 packing & colormaps
├── Input.js               # Physical KeyCode, MouseButton & wheel polling
├── AssetManager.js        # Parallel .vs/.fs/.obj/image loader & shader variant cache
├── Express.js             # Zero-asset quick-prototyping API
├── GLDebug.js             # WebGL2 proxy error & NaN/Infinity checker
├── Shaders/               # Built-in GLSL ES 3.00 vertex/fragment shaders & includes
└── doc/
    ├── API_GUIDE.md       # Complete developer API reference
    └── ARCHITECTURE.md    # Frame execution pipeline & GPU resource ownership
```

---

## Getting Started

Because Penelope uses native ES Modules (`<script type="module">`), serve the root folder over HTTP:

```bash
python3 -m http.server 8000
```

Then open `http://127.0.0` in your browser to explore the 7 built-in regression and feature demos.

### Clean Imports via Import Map

Add an `<script type="importmap">` in your HTML `<head>` so templates in any subfolder can import `"penelope"` cleanly:

```html
<script type="importmap">
{
  "imports": {
    "penelope": "./Penelope.js",
    "penelope/": "./"
  }
}
</script>
```

---

## Quick Examples

### 1. Express Mode (Zero External Assets)
```javascript
import { Penelope, Color } from "penelope";

const gfx = new Penelope("#gl-canvas");
gfx.addQuad({ pos: [0, 0, -0.5], scale: 6, color: Color.fromHex("#384052") });
const box = gfx.addCube({ pos: [0, 0, 0.25], color: Color.GREEN });

gfx.run((dt, t) => {
  box.rotateZ(dt * 1.4);
  box.z = 0.25 + Math.sin(t * 2.5) * 0.15;
});
```

### 2. Simulation & CAD Application Templates
Penelope includes ready-to-extend OOP base classes with fixed-timestep loops (`60 Hz`), `Space`/`R` pause/reset hotkeys, dynamic JS sliders (`ParameterBinder`), and un-bloomed HUD plots (`PlotPanel`):

* **`PlotSimulationApp`** (`PlotSimApp.js`): Headless numerical/economic simulation runner with gnuplot-style auto-resizing `setMultiplot(rows, cols)`, axis labels, and legends.
* **`Sim2DApp`** (`Sim2DApp.js`): Zoomable/pannable `Camera2D` world + `InstancedBatch` agents + SDF `LineBatch` + live HUD telemetry plot.
* **`Sim3DApp`** (`Sim3DApp.js`): Interactive 3D orbit viewport with HDR Bloom + `DebugDraw` gizmos + crisp un-bloomed 2D HUD plot.
* **`NavalCadApp`**: Multi-viewport orthographic (`XZ` Sheer, `XY` Plan) + 3D shaded hull CAD workspace with live hydrostatic `GZ(φ)` stability curves.

---

## Documentation

* **[`doc/API_GUIDE.md`](doc/API_GUIDE.md)** — Full class & method reference, shader `#define` flags, and common gotchas.
* **[`doc/ARCHITECTURE.md`](doc/ARCHITECTURE.md)** — Per-frame pipeline diagram, UBO/texture binding slots, and GPU memory ownership matrix.

