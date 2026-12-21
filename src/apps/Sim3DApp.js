import {
  Penelope, PnlpConfig, CamController, PassID,
  CameraOrigin, KeyCode, Color, Curve
} from "penelope";
import { Vec3 } from "penelope/Math/Vec.js";
import { PlotPanel, ParameterBinder } from "./PlotSimApp.js";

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

    // Layer 0 Camera: 3D Perspective + Orbit/Pan/Zoom Controller
    this.camera = this.gfx.createCamera();
    this.camera.clearColor = new Float32Array([0.045, 0.06, 0.095, 1.0]);
    this.camCtrl = new CamController(this.input, new Vec3(0, 0, 0), this.camera);
    this.camCtrl.distance = 6.0;

    // Layer 1 Camera: Bottom-Left Pixel-Space 2D HUD
    this.hudCam = this.gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });

    if (bloom) {
      this.gfx.createBloomPass({
        threshold: bloomThreshold,
        softKnee: 0.4,
        intensity: bloomIntensity
      });
    }

    // Multi-Layer Routing: Bloom on 3D world, un-bloomed crisp plots on HUD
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

    // Default studio lighting + 3D debug line drawer
    this.sun = this.gfx.addDirectionalLight({
      direction: [0.5, 0.8, -0.7],
      color: [1.0, 0.96, 0.9, 1.25]
    });
    this.debug = this.gfx.createDebugDraw(this.gfx.shaders.unlit);

    // Dynamic sliders/buttons + HUD plot panels
    this.ui = new ParameterBinder(this, uiSelector);
    this.plots = [];
    this.panels = [];

    this.fixedDt = fixedDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this._accumulator = 0;
    this.simTime = 0;
    this.paused = false;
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
  run() {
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

    // Queue Express entities (addCube / addQuad / addCircle / addMesh)
    this.gfx.submitEntities();

    // Update & queue HUD plots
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
    this.gfx.destroy();
  }
}

