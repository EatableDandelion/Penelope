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
├── Penelope.js                 # Unified barrel entry point & main engine facade
├── runTest.sh                  # Static ES import/shader validator & local HTTP test runner
├── LICENSE                     # MIT License
├── src/
│   ├── core/                   # Math, Transforms, Camera, Camera2D, Input, Color, AssetManager, Constants
│   ├── render/                 # Renderer, Mesh, Shader, Material, Texture, RenderTarget, InstancedBatch, LineBatch, DebugDraw, GLDebug
│   ├── pipelines/              # Forward/Deferred rendering passes, GBuffer, Light, Shadow1D, PostProcess, BloomPass, Picker
│   ├── cad/                    # CamController, Geometry2D, MarchingSquares, CAD workspace utilities
│   ├── plot/                   # Plot2D & streaming Curve ring buffers
│   └── apps/                   # Express.js, PlotSimApp, Sim2DApp, Sim3DApp, NavalCadApp templates
├── Shaders/                    # Built-in GLSL ES 3.00 vertex/fragment shaders & #include chunks
├── Models/                     # Built-in 3D OBJ assets
├── Textures/                   # Built-in texture assets
├── examples/                   # Interactive feature demos & simulation templates
├── tests/
│   ├── runner.html             # Automated in-browser unit & iframe smoke test runner
│   └── test.js                 # Math, color packing, define deduplication, scissor & disposal tests
└── doc/
    ├── API_GUIDE.md            # Complete developer API reference
    └── ARCHITECTURE.md         # Frame execution pipeline & GPU resource ownership
```

---

## Getting Started

Penelope uses native ES Modules (`<script type="module">`) with zero build steps. `AssetManager.resolve(path)` automatically resolves relative asset paths (`Shaders/`, `Models/`, `Textures/`) from any subfolder depth.

### Run Demos & Validation Tests

Use the included `runTest.sh` script to run static ES import and `.vs`/`.fs` shader pair checks, start a local server on port `8000`, and launch any HTML file:

```bash
./runTest.sh tests/runner.html
```

Or serve the repository manually over HTTP:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/tests/runner.html` (or any demo under `examples/`) in your browser.

### Clean Imports via Import Map

Add a `<script type="importmap">` in your HTML `<head>` so apps and demos in any subfolder can import `"penelope"` cleanly:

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

* **`PlotSimulationApp`** (`src/apps/PlotSimApp.js`): Headless numerical/economic simulation runner with gnuplot-style auto-resizing `setMultiplot(rows, cols)`, axis labels, and legends.
* **`Sim2DApp`** (`src/apps/Sim2DApp.js`): Zoomable/pannable `Camera2D` world + `InstancedBatch` agents + SDF `LineBatch` + live HUD telemetry plot.
* **`Sim3DApp`** (`src/apps/Sim3DApp.js`): Interactive 3D orbit viewport with HDR Bloom + `DebugDraw` gizmos + crisp un-bloomed 2D HUD plot.
* **`NavalCadApp`** (`src/apps/NavalCadApp.js`): Multi-viewport orthographic (`XZ` Sheer, `XY` Plan) + 3D shaded hull CAD workspace with live hydrostatic `GZ(φ)` stability curves.

---

## Documentation

* **[`doc/API_GUIDE.md`](doc/API_GUIDE.md)** — Full class & method reference, shader `#define` flags, and common gotchas.
* **[`doc/ARCHITECTURE.md`](doc/ARCHITECTURE.md)** — Per-frame pipeline diagram, UBO/texture binding slots, and GPU memory ownership matrix.

