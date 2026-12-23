import {
  Penelope, PnlpConfig, AssetManager, Geometry2D, PassID,
  CameraOrigin, KeyCode, MouseButton, ShaderID, ShaderFlag, Color
} from "penelope";
import { ParameterBinder } from "./PlotSimApp.js";

/**
 * Base class for 2D spatial simulations with a zoomable/pannable Camera2D,
 * zero-GC InstancedBatch + SDF LineBatch, and pure-WebGL 2D HUD plots.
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

    this.camera = this.gfx.createCamera2D({
      zoom,
      origin: CameraOrigin.CENTER,
      clearColor: [0.045, 0.06, 0.095, 1.0]
    });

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

    this.maxSprites = maxSprites;
    this.maxLines = maxLines;
    this.sprites = null;
    this.lines = null;

    this.fixedDt = fixedDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this._accumulator = 0;
    this.simTime = 0;
    this.paused = false;

    this.mouseWorld = new Float32Array(2);
  }

  async _initBatches() {
    await this.assets.loadAll({
      shaders: [
        { path: ShaderID.UNLIT, defines: ShaderFlag.INSTANCED },
        ShaderID.LINE_INSTANCED,
        ShaderID.TEXT_INSTANCED
      ]
    });

    const quad = Geometry2D.createQuad(this.gfx, 1.0, 1.0);
    const instMat = this.gfx.createUnlitMaterial({
      instanced: true,
      color: Color.WHITE,
      pass: PassID.OPAQUE
    });

    this.sprites = this.gfx.createInstancedBatch(quad, instMat, this.maxSprites);
    this.lines = this.gfx.createLineBatch({ maxLines: this.maxLines });
  }

  onInit() {}
  onStep(dt, simTime) {}
  onUpdate(dt) {}
  onRender(dt, simTime) {}
  onReset() {}

  createPlot(xOrOpts, y, width, height, options = {}) {
    const finalOpts = (typeof xOrOpts === "object" && xOrOpts !== null)
      ? xOrOpts
      : { x: xOrOpts, y, width, height, ...options };
    const plot = this.gfx.createPlot2D(finalOpts);
    this.plots.push(plot);
    return plot;
  }

  async run() {
    await this._initBatches();
    this.onInit();
    this.gfx.loop((dt) => this._tick(dt), this.camera);
  }

  reset() {
    this.simTime = 0;
    this._accumulator = 0;
    for (let i = 0; i < this.plots.length; i++) {
      const curves = this.plots[i].curves;
      for (let c = 0; c < curves.length; c++) curves[c].clear();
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

    for (let i = 0; i < this.plots.length; i++) {
      this.plots[i].render();
    }

    this.onRender(dt, this.simTime);
  }

  destroy() {
    this.plots.length = 0;
    this.assets.destroy();
    this.gfx.destroy();
  }
}

