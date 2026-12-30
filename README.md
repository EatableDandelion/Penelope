# Penelope Engine (V1.0)

A lightweight, zero-allocation **WebGL2 2D/3D Rendering, Instanced SDF UI, Live Plotting & Naval CAD Engine** written in pure ES6+ JavaScript with zero external dependencies.

Built on a right-handed **Z-up** coordinate system (`+X` forward, `+Y` left, `+Z` up), Penelope provides a single-entry facade (`Penelope`) for Forward and Deferred rendering, multi-layer viewport routing, 1D polar shadows, HDR bloom, GPU texture baking, immediate-mode SDF rounded UI (`PenelopeUI`), pure-WebGL2 live 2D plotting (`Plot2D`), and modular application templates.

---

## Key Features

* **Zero-Allocation Runtime**: Pre-allocated render queues, typed-array ring buffers, reusable scratch commands (`batch.draw(cmd)`), and UBO uploads designed to avoid per-frame garbage collection spikes.
* **Forward & Deferred Rendering**:
  * **Forward Pipeline**: Sorted passes (`BACKGROUND` -> `OPAQUE` -> `CUTOUT` -> `TRANSPARENT` -> `HUD`) supporting up to `8` simultaneous lights.
  * **Deferred Pipeline**: MRT `GBuffer` (Albedo + Shininess, World Normal, Depth24) with fullscreen lighting supporting up to `64` simultaneous lights and forward transparent/HUD overlays.
* **Pluggable Custom Shader Hooks (`Custom_Shader_Text`)**: Inject custom GLSL uniforms and surface/widget functions directly into `ShaderID.UI_ROUNDED` (`shadeWidget`), `ShaderID.LIT` (`shadeSurface`, Forward & Deferred), and `ShaderID.UNLIT` (`shadeUnlit`) with automatic cache deduplication.
* **Multi-Layer Frame & Viewport Routing (`setRenderLayer`)**: Render multiple cameras, pass filters, scissor-cleared sub-viewports (e.g., 4-pane CAD layouts), and per-layer post-processing toggles in a single frame.
* **Hierarchical Scene Graph, Cameras & Orbit/Pan/Zoom Controller**:
  * `Transform` & `Transform2D`: Zero-GC parent-child hierarchies (`attach()`, `detach()`, recursive dirty-flag propagation).
  * `Camera`: Perspective & orthographic 3D camera with `screenToWorld` raycasting and `CamController` (`XY`, `YZ`, `XZ`, `ISO` presets + smooth damping).
  * `Camera2D`: Orthographic 2D camera with magnification `zoom`, `CENTER` or `BOTTOM_LEFT` pixel origins, and zero-GC `screenToWorld2D`.
* **High-Throughput Batching**:
  * `InstancedBatch`: Hardware-instanced 2D/3D sprites and meshes with per-instance transforms, packed `Uint32` colors, and UV rects.
  * `LineBatch`: Screen-space anti-aliased thick & dashed SDF lines (`gl.TRIANGLES` ribbon expansion).
  * `TextBatch`: Single-draw-call instanced ASCII bitmap text with multi-line alignment and rotation.
* **Immediate-Mode SDF Rounded UI (`PenelopeUI` & `UITheme`)**: Single-draw-call instanced SDF rounded widgets (`addButton`, `addSlider`, `addProgressBar`, `addKnob`, `addWeathervane`, `addToggle`, `addFoldableMenu`, `addSparkline`, `add2DPad`) with 6 built-in themes and zero DOM overlays.
* **Pure-WebGL2 Live 2D Plotting (`Plot2D` & `Curve`)**: Real-time streaming ring buffers, auto-scrolling X windows, nice tick generation, rotated axis titles, and legends rendered completely in WebGL2 (`PassID.HUD`).
* **1D Polar Shadows & Deformable Terrain**:
  * `Shadow1D`: Two-layer analytical CPU circle/segment + GPU ray-cast polar shadow atlases (`R32F` & `RGBA16F`).
  * `MarchingSquares` / `DeformableTerrain`: Real-time scalar-field contouring, collision raycasting, and automatic shadow caster extraction.
* **HDR Post-Processing & GPU Tools**:
  * `PostProcess` + `BloomPass` (ACES filmic tone mapping + separable Gaussian blur).
  * `GPUPicker`: Offscreen 24-bit RGBA8 object ID picking.
  * GPU Baking (`gfx.bake` / `gfx.bakeNormalFromHeight`): Procedural shader baking and height-to-tangent-normal conversion.
* **Express Mode (`Express.js`)**: Prototype 3D scenes in 5 lines of code using built-in inline shaders and cached primitives (`gfx.addCube`, `addQuad`, `addCircle`, `gfx.run`).

---

## Project Structure

```text
Penelope/
├── index.html                  # Landing page & live WebGL2 preview
├── Penelope.js                 # Unified barrel entry point & main engine facade
├── LICENSE                     # MIT License
├── src/
│   ├── core/                   # Math, Input, Color, AssetManager, Constants, GLDebug
│   ├── render/                 # Renderer, Transform, Camera, CamController, Mesh, Shader, Material, Texture, RenderTarget, InstancedBatch, LineBatch, TextBatch, DebugDraw, Geometry2D
│   ├── pipelines/              # Forward/Deferred pipelines, GBuffer, Light, Shadow1D, PostProcess, BloomPass, Picker, Express
│   ├── geometry/               # MarchingSquares & DeformableTerrain
│   ├── ui/                     # PenelopeUI immediate-mode SDF widgets & UITheme presets
│   ├── plot/                   # Pure-WebGL2 Plot2D & streaming Curve ring buffers
│   └── apps/                   # Minimal fixed-timestep App shell & NavalCadApp
├── Shaders/                    # Built-in GLSL ES 3.00 vertex/fragment shaders & #include chunks
├── Models/                     # Built-in 3D OBJ assets
├── Textures/                   # Built-in texture assets
├── template/
│   ├── 2DApp/                  # 2D simulation starter template (Camera2D + InstancedBatch + Plot2D + PenelopeUI)
│   ├── 3DApp/                  # 3D simulation starter template (CamController + Bloom + DebugDraw + Plot2D + PenelopeUI)
│   └── PlotApp/                # 2x2 multiplot scientific simulation starter template
├── examples/                   # Interactive feature demos (showcase, solar_defense, indexSim)
├── tests/
│   ├── runner.html             # Automated in-browser unit, pixel-readback & iframe smoke test runner
│   ├── test.js                 # Math, color packing, TextBatch, Plot2D, PenelopeUI & disposal tests
│   ├── ui_test.html            # Interactive PenelopeUI SDF widget showcase
│   └── test.html               # Naval CAD multi-viewport test
└── doc/
    ├── API_GUIDE.md            # Complete developer API reference
    └── ARCHITECTURE.md         # Frame execution pipeline & GPU resource ownership
```

---

## Getting Started

Penelope uses native ES Modules (`<script type="module">`) with zero build steps. `AssetManager.resolve(path)` automatically resolves relative asset paths (`Shaders/`, `Models/`, `Textures/`) from any subfolder depth.

### Run Demos & Validation Tests

Serve the repository over HTTP:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/index.html`, `http://localhost:8000/tests/runner.html`, or `http://localhost:8000/tests/ui_test.html` in your browser.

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

### 2. Fixed-Timestep Application Shell & Starter Templates (`App.js`)

Penelope provides a minimal fixed-timestep (`60 Hz`) `App` base class (`src/apps/App.js`) with `init()`, `update(dt)`, `render(alpha)`, `start()`, `stop()`, and `destroy()`, paired with pure-WebGL2 `PenelopeUI` widgets and `Plot2D` telemetry:

* **`template/2DApp/`**: Zoomable/pannable `Camera2D` world + `InstancedBatch` sprites + SDF `LineBatch` + live `Plot2D` telemetry + `PenelopeUI` controls.
* **`template/3DApp/`**: Interactive 3D orbit viewport (`CamController`) + HDR Bloom + `DebugDraw` gizmos + un-bloomed `Plot2D` & `PenelopeUI` HUD.
* **`template/PlotApp/`**: Responsive 2×2 scientific multiplot (`Position`, `Velocity`, `Phase Portrait`, `Total Energy`) + `PenelopeUI` sliders and hotkeys.
* **`NavalCadApp`** (`src/apps/NavalCadApp.js`): Multi-viewport orthographic (`XZ` Sheer, `XY` Plan) + 3D shaded hull CAD workspace with live hydrostatic `GZ(φ)` stability curves.

---

## Documentation

* **[`doc/API_GUIDE.md`](doc/API_GUIDE.md)** — Full class & method reference, `PenelopeUI` widgets, `Custom_Shader_Text` hooks, and common gotchas.
* **[`doc/ARCHITECTURE.md`](doc/ARCHITECTURE.md)** — Per-frame pipeline diagram, UBO/texture binding slots, and GPU memory ownership matrix.

