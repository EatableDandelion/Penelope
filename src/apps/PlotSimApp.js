import {
  Penelope, PnlpConfig, AssetManager, KeyCode,
  CameraOrigin, ShaderID, Color
} from "../../Penelope.js";

/**
 * Two-way binder connecting HTML range sliders and buttons to simulation class properties/methods.
 */
export class ParameterBinder 
{
  constructor(simInstance, containerSelector = "#ui") {
    this.sim = simInstance;
    this.container = typeof containerSelector === "string"
      ? document.querySelector(containerSelector)
      : containerSelector;
  }

  addSlider(label, propertyName, { min = 0, max = 1, step = 0.01, decimals = 2, resetOnChange = false } = {}) {
    if (!this.container) return this;

    const initialVal = this.sim[propertyName] ?? min;

    const row = document.createElement("label");
    row.textContent = label + " ";

    const display = document.createElement("span");
    display.textContent = Number(initialVal).toFixed(decimals);
    row.appendChild(display);

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = min;
    slider.max = max;
    slider.step = step;
    slider.value = initialVal;

    slider.addEventListener("input", () => {
      const val = parseFloat(slider.value);
      this.sim[propertyName] = val;
      display.textContent = val.toFixed(decimals);
      if (resetOnChange) this.sim.reset();
    });

    this.container.appendChild(row);
    this.container.appendChild(slider);
    return this;
  }

  addButton(label, methodName, ...args) {
    if (!this.container) return this;

    const btn = document.createElement("button");
    btn.textContent = label;
    btn.addEventListener("click", () => this.sim[methodName](...args));
    this.container.appendChild(btn);
    return this;
  }

  bindSlider(inputId, valueDisplayId, propertyName, { resetOnChange = false } = {}) {
    const slider = document.getElementById(inputId);
    const display = document.getElementById(valueDisplayId);
    if (!slider) return this;

    slider.value = this.sim[propertyName];
    if (display) display.textContent = Number(slider.value).toFixed(2);

    slider.addEventListener("input", () => {
      const val = parseFloat(slider.value);
      this.sim[propertyName] = val;
      if (display) display.textContent = val.toFixed(2);
      if (resetOnChange) this.sim.reset();
    });

    return this;
  }

  bindButton(buttonId, methodName, ...args) {
    const btn = document.getElementById(buttonId);
    if (btn) {
      btn.addEventListener("click", () => this.sim[methodName](...args));
    }
    return this;
  }
}

/**
 * Base class managing Penelope WebGL2 context, orthographic HUD camera,
 * fixed-timestep simulation loop, and pure-WebGL Plot2D lifecycle.
 */
export class PlotSimulationApp {
  constructor(canvasSelector = "#gl-canvas", { uiSelector = "#ui", fixedDt = 1 / 60, maxStepsPerFrame = 8 } = {}) {
    const cfg = new PnlpConfig();
    cfg.debug = false;

    this.gfx = new Penelope(canvasSelector, cfg);
    this.canvas = this.gfx.canvas;
    this.input = this.gfx.createInput();
    this.assets = new AssetManager(this.gfx);
    this.gfx.useAssets(this.assets);

    this.hudCam = this.gfx.createCamera2D({
      origin: CameraOrigin.BOTTOM_LEFT
    });

    this.ui = new ParameterBinder(this, uiSelector);
    this.plots = [];
    this.fixedDt = fixedDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this._accumulator = 0;
    this.simTime = 0;
    this.paused = false;
    this._multiplot = null;
    this._lastLayoutW = 0;
    this._lastLayoutH = 0;
  }

  // --- Lifecycle Hooks (Override in Subclasses) ---
  onInit() {}
  onStep(dt, simTime) {}
  onUpdate(dt) {}
  onRender(dt, simTime) {}
  onReset() {}

  // --- Builders ---
  setMultiplot(rows, cols, {
    left = 320, right = 32, top = 36, bottom = 52, gapX = 56, gapY = 58
  } = {}) {
    this._multiplot = {
      rows, cols, index: 0, plots: [],
      left, right, top, bottom, gapX, gapY
    };
    return this;
  }

  _calcMultiplotRect(slot) {
    const mp = this._multiplot;
    const row = Math.floor(slot / mp.cols);
    const col = slot % mp.cols;

    const cssW = this.canvas.clientWidth;
    const cssH = this.canvas.clientHeight;

    const availW = Math.max(100, cssW - mp.left - mp.right - mp.gapX * (mp.cols - 1));
    const availH = Math.max(100, cssH - mp.top - mp.bottom - mp.gapY * (mp.rows - 1));

    const w = Math.floor(availW / mp.cols);
    const h = Math.floor(availH / mp.rows);
    const x = mp.left + col * (w + mp.gapX);
    const y = mp.bottom + (mp.rows - 1 - row) * (h + mp.gapY);

    return { x, y, width: w, height: h };
  }

    createPlot(xOrOpts, y, width, height, options = {}) {
    let finalOpts;
    let isMultiplot = false;

    if (typeof xOrOpts === "object" && xOrOpts !== null) {
      if (this._multiplot && xOrOpts.x === undefined) {
        const slot = this._multiplot.index++;
        finalOpts = { ...this._calcMultiplotRect(slot), ...xOrOpts };
        isMultiplot = true;
      } else {
        finalOpts = { ...xOrOpts };
      }
    } else if (xOrOpts === undefined && this._multiplot) {
      const slot = this._multiplot.index++;
      finalOpts = { ...this._calcMultiplotRect(slot), ...options };
      isMultiplot = true;
    } else {
      finalOpts = { x: xOrOpts, y, width, height, ...options };
    }

    const plot = this.gfx.createPlot2D(finalOpts);
    this.plots.push(plot);
    if (isMultiplot) this._multiplot.plots.push(plot);
    return plot;
  }


  // --- Controls ---
  async run() {
    await this.assets.loadAll({
      shaders: [ShaderID.LINE_INSTANCED, ShaderID.TEXT_INSTANCED]
    });
    this.onInit();
    this.gfx.loop((dt) => this._tick(dt), this.hudCam);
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
    if (this.input.wasKeyPressed(KeyCode.Space)) {
      this.togglePause();
    }
    if (this.input.wasKeyPressed(KeyCode.KeyR)) {
      this.reset();
    }

    const cssW = this.canvas.clientWidth;
    const cssH = this.canvas.clientHeight;
    if (this._multiplot && (cssW !== this._lastLayoutW || cssH !== this._lastLayoutH)) {
      this._lastLayoutW = cssW;
      this._lastLayoutH = cssH;
      const mpPlots = this._multiplot.plots;
      for (let i = 0; i < mpPlots.length; i++) {
        const r = this._calcMultiplotRect(i);
        mpPlots[i].setRect(r.x, r.y, r.width, r.height);
      }
    }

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

