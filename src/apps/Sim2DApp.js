import {
  Penelope, PnlpConfig, AssetManager, Geometry2D, PassID,
  CameraOrigin, KeyCode, MouseButton, ShaderID, ShaderFlag, Color, Curve
} from "penelope";
import { PlotPanel, ParameterBinder } from "./PlotSimApp.js";

/**
 * Base class for 2D spatial simulations with a zoomable/pannable Camera2D,
 * zero-GC InstancedBatch + SDF LineBatch, and un-bloomed 2D HUD plots.
 */
export class Sim2DApp {
  constructor(canvasSelector = "#gl-canvas", {
    uiSelector = "#ui",
    zoom = 32.0,
    fixedDt = 1 / 60,
    maxStepsPerFrame = 8,
    maxSprites = 4096,
    maxLines = 4096
  } = {}) {
    const cfg = new PnlpConfig();
    cfg.debug = false;

    this.gfx = new Penelope(canvasSelector, cfg);
    this.canvas = this.gfx.canvas;
    this.input = this.gfx.createInput();
    this.assets = new AssetManager(this.gfx);
    this.gfx.useAssets(this.assets);

    // Layer 0: 2D World Camera (zoom = pixels per world unit)
    this.camera = this.gfx.createCamera2D({
      zoom,
      origin: CameraOrigin.CENTER,
      clearColor: [0.045, 0.06, 0.095, 1.0]
    });

    // Layer 1: Bottom-Left Pixel-Space HUD Camera
    this.hudCam = this.gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });

    this.gfx.setRenderLayer([
      {
        passes: [PassID.BACKGROUND, PassID.OPAQUE, PassID.CUTOUT, PassID.TRANSPARENT],
        camera: this.camera,
        postProcess: false
      },
      {
        passes: [PassID.HUD],
        camera: this.hudCam,
        postProcess: false
      }
    ]);

    this.ui = new ParameterBinder(this, uiSelector);
    this.plots = [];
    this.panels = [];

    this.maxSprites = maxSprites;
    this.maxLines = maxLines;
    this.sprites = null;
    this.lines = null;

    this.fixedDt = fixedDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this._accumulator = 0;
    this.simTime = 0;
    this.paused = false;

    // Pre-allocated mouse world position (Float32Array[2])
    this.mouseWorld = new Float32Array(2);
  }

  async _initBatches() {
    await this.assets.loadAll({
      shaders: [
        { path: ShaderID.UNLIT, defines: ShaderFlag.INSTANCED },
        ShaderID.LINE_INSTANCED
      ]
    });

    const quad = Geometry2D.createQuad(this.gfx, 1.0, 1.0);
    const instMat = this.gfx.createUnlitMaterial({
      instanced: true,
      color: Color.WHITE,
      pass: PassID.OPAQUE
    });

    this.sprites = this.gfx.createInstancedBatch(quad, instMat, this.maxSprites);
    this.lines = this.gfx.createLineBatch(this.assets.getShader(ShaderID.LINE_INSTANCED), this.maxLines);
  }

  // --- Lifecycle Hooks (Override in Subclasses) ---
  onInit() {}
  onStep(dt, simTime) {}
  onUpdate(dt) {}
  onRender(dt, simTime) {}
  onReset() {}

  // --- Builders (Compatible with PlotPanel) ---
  createPlot(x, y, width, height, options = {}) {
    const plot = this.gfx.createPlot2D({
      bounds: { x, y, w: width, h: height },
      showGrid: true,
      autoScrollX: true,
      xWindow: 15.0,
      ...options
    });
    this.plots.push(plot);
    return plot;
  }

  createCurve(plot, name, color = Color.GREEN, capacity = 600) {
    const c = Color.toFloat4(color);
    const curve = new Curve(this.gfx, "t", name, 0, name, capacity)
      .setColor(c[0], c[1], c[2], c[3]);
    plot.addCurve(curve);
    return curve;
  }

  createPanel(overlayContainer, options) {
    const panel = new PlotPanel(this, overlayContainer, options);
    this.panels.push(panel);
    return panel;
  }

  // --- Controls ---
  async run() {
    await this._initBatches();
    this.onInit();
    this.gfx.loop((dt) => this._tick(dt), this.camera);
  }

  reset() {
    this.simTime = 0;
    this._accumulator = 0;
    for (let i = 0; i < this.panels.length; i++) {
      this.panels[i].clear();
    }
    this.onReset();
  }

  togglePause() {
    this.paused = !this.paused;
  }

  _updateCameraControls() {
    if (this.input.wheelDelta) {
      const factor = this.input.wheelDelta > 0 ? 0.9 : 1.11;
      this.camera.setZoom(Math.max(6.0, Math.min(200.0, this.camera.zoom * factor)));
    }
    if (this.input.isMouseDown(MouseButton.RIGHT)) {
      this.camera.setPosition(
        this.camera.x - this.input.mdX / this.camera.zoom,
        this.camera.y + this.input.mdY / this.camera.zoom
      );
    }
    this.camera.screenToWorld2D(this.input.mX, this.input.mY, this.mouseWorld);
  }

  _tick(dt) {
    if (this.input.wasKeyPressed(KeyCode.Space)) this.togglePause();
    if (this.input.wasKeyPressed(KeyCode.KeyR)) this.reset();

    this._updateCameraControls();
    this.onUpdate(dt);

    if (!this.paused) {
      this._accumulator += Math.min(dt, 0.25);
      let steps = 0;
      while (this._accumulator >= this.fixedDt && steps < this.maxStepsPerFrame) {
        this.onStep(this.fixedDt, this.simTime);
        this.simTime += this.fixedDt;
        this._accumulator -= this.fixedDt;
        steps++;
      }
    }

    for (let i = 0; i < this.panels.length; i++) {
      this.panels[i].plot.update();
      this.panels[i].plot.submit();
      this.panels[i].syncLabels();
    }

    this.onRender(dt, this.simTime);
  }

  destroy() {
    for (let i = 0; i < this.panels.length; i++) {
      this.panels[i].destroy();
    }
    this.panels.length = 0;
    this.plots.length = 0;
    this.assets.destroy();
    this.gfx.destroy();
  }
}

