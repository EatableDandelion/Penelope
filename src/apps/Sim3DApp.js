import {
  Penelope, PnlpConfig, AssetManager, CamController, PassID,
  CameraOrigin, KeyCode, ShaderID } from "penelope";
import { Vec3 } from "../core/Math/Vec.js";
import { ParameterBinder } from "./PlotSimApp.js";

/**
 * Base class for 3D interactive simulations with live un-bloomed 2D HUD plots
 * and dynamic JS UI sliders.
 */
export class Sim3DApp {
  constructor(canvasSelector = "#gl-canvas", {
    uiSelector = "#ui",
    fixedDt = 1 / 60,
    maxStepsPerFrame = 8,
    bloom = true,
    bloomThreshold = 1.0,
    bloomIntensity = 0.75
  } = {}) {
    const cfg = new PnlpConfig();
    cfg.debug = false;

    this.gfx = new Penelope(canvasSelector, cfg);
    this.canvas = this.gfx.canvas;
    this.input = this.gfx.createInput();
    this.assets = new AssetManager(this.gfx);
    this.gfx.useAssets(this.assets);

    this.camera = this.gfx.createCamera();
    this.camera.clearColor = new Float32Array([0.045, 0.06, 0.095, 1.0]);
    this.camCtrl = new CamController(this.input, new Vec3(0, 0, 0), this.camera);
    this.camCtrl.distance = 6.0;

    this.hudCam = this.gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });

    if (bloom) {
      this.gfx.createBloomPass({
        threshold: bloomThreshold,
        softKnee: 0.4,
        intensity: bloomIntensity
      });
    }

    this.gfx.setRenderLayer([
      {
        passes: [PassID.BACKGROUND, PassID.OPAQUE, PassID.CUTOUT, PassID.TRANSPARENT],
        camera: this.camera,
        postProcess: bloom
      },
      {
        passes: [PassID.HUD],
        camera: this.hudCam,
        postProcess: false
      }
    ]);

    this.sun = this.gfx.addDirectionalLight({
      direction: [0.5, 0.8, -0.7],
      color: [1.0, 0.96, 0.9, 1.25]
    });
    this.debug = null;

    this.ui = new ParameterBinder(this, uiSelector);
    this.plots = [];

    this.fixedDt = fixedDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this._accumulator = 0;
    this.simTime = 0;
    this.paused = false;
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
    await this.assets.loadAll({
      shaders: [
        ShaderID.LIT,
        ShaderID.DEBUG,
        ShaderID.LINE_INSTANCED,
        ShaderID.TEXT_INSTANCED
      ]
    });
    this.debug = this.gfx.createDebugDraw(this.assets.getShader(ShaderID.DEBUG));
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

  _tick(dt) {
    if (this.input.wasKeyPressed(KeyCode.Space)) this.togglePause();
    if (this.input.wasKeyPressed(KeyCode.KeyR)) this.reset();

    this.camCtrl.update(dt);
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

    this.gfx.submitEntities();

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

