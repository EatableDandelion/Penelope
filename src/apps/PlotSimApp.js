import { Penelope, PnlpConfig, KeyCode, CameraOrigin, Color, Plot2D, Curve } from "../../Penelope.js";

/**
 * Bundles a Penelope Plot2D with an HTML DOM overlay for crisp axis tick labels and titles.
 */
export class PlotPanel {
  constructor(app, overlayContainer, { x, y, width, height, ...plotOptions }) {
    this.app = app;
    this.plot = app.createPlot(x, y, width, height, plotOptions);
    this.curves = [];

    this.root = document.createElement("div");
    this.root.style.cssText = "position:absolute;inset:0;pointer-events:none;font:12px monospace;color:#cbd5e1;";
    overlayContainer.appendChild(this.root);

    this.titleEl = document.createElement("div");
    this.titleEl.style.cssText = "position:absolute;font-weight:bold;color:#f1f5f9;";
    this.root.appendChild(this.titleEl);

    this.xLabelEl = document.createElement("div");
    this.xLabelEl.style.cssText = "position:absolute;transform:translateX(-50%);color:#94a3b8;";
    this.root.appendChild(this.xLabelEl);

    this.yLabelEl = document.createElement("div");
    this.yLabelEl.style.cssText = "position:absolute;transform:translate(-50%,50%) rotate(-90deg);color:#94a3b8;white-space:nowrap;";
    this.root.appendChild(this.yLabelEl);

    this.legendEl = document.createElement("div");
    this.legendEl.style.cssText = "position:absolute;display:none;flex-direction:column;gap:3px;padding:4px 7px;background:rgba(15,23,42,0.78);border:1px solid #334155;border-radius:4px;font-size:11px;transform:translate(-100%,0);";
    this.root.appendChild(this.legendEl);

    this._xSpans = [];
    this._ySpans = [];
    this._legendRows = [];
    this._x = -1;
    this._y = -1;
    this._w = -1;
    this._h = -1;

    this._positionChrome(x, y, width, height);
  }

  _positionChrome(x, y, width, height) {
    this._x = x;
    this._y = y;
    this._w = width;
    this._h = height;

    this.titleEl.style.left = `${x}px`;
    this.titleEl.style.bottom = `${y + height + 6}px`;

    this.xLabelEl.style.left = `${x + width * 0.5}px`;
    this.xLabelEl.style.bottom = `${Math.max(2, y - 34)}px`;

    this.yLabelEl.style.left = `${Math.max(10, x - 44)}px`;
    this.yLabelEl.style.bottom = `${y + height * 0.5}px`;

    this.legendEl.style.left = `${x + width - 8}px`;
    this.legendEl.style.bottom = `${y + height - 8}px`;
  }

  addCurve(name, color = Color.GREEN, capacity = 600) {
    const curve = this.app.createCurve(this.plot, name, color, capacity);
    this.curves.push(curve);
    return curve;
  }

  syncLabels() {
    this.titleEl.textContent = this.plot.title;
    this.xLabelEl.textContent = this.plot.xLabel;
    this.yLabelEl.textContent = this.plot.yLabel;

    this._syncAxis(this.plot.xLabels, this._xSpans);
    this._syncAxis(this.plot.yLabels, this._ySpans);
    this._syncLegend();
  }

  _syncLegend() {
    const items = this.plot.getLegendItems();
    if (items.length === 0) {
      this.legendEl.style.display = "none";
      return;
    }

    this.legendEl.style.display = "flex";
    for (let i = 0; i < items.length; i++) {
      let row = this._legendRows[i];
      if (!row) {
        const el = document.createElement("div");
        el.style.cssText = "display:flex;align-items:center;gap:6px;white-space:nowrap;";
        const swatch = document.createElement("span");
        swatch.style.cssText = "display:inline-block;width:12px;height:3px;border-radius:1px;";
        const text = document.createElement("span");
        el.appendChild(swatch);
        el.appendChild(text);
        this.legendEl.appendChild(el);
        row = this._legendRows[i] = { el, swatch, text };
      }
      const c = items[i].color;
      row.el.style.display = "flex";
      row.swatch.style.background = `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
      row.text.textContent = items[i].name;
    }
    for (let i = items.length; i < this._legendRows.length; i++) {
      this._legendRows[i].el.style.display = "none";
    }
  }

  _syncAxis(labels, pool) {
    for (let i = 0; i < labels.length; i++) {
      let span = pool[i];
      if (!span) {
        span = document.createElement("span");
        span.style.cssText = "position:absolute;transform:translate(-50%,50%);";
        this.root.appendChild(span);
        pool[i] = span;
      }
      span.style.display = "block";
      span.style.left = `${labels[i].x}px`;
      span.style.bottom = `${labels[i].y}px`;
      span.textContent = labels[i].text;
    }
    for (let i = labels.length; i < pool.length; i++) {
      pool[i].style.display = "none";
    }
  }

  setRect(x, y, width, height) {
    if (this._x === x && this._y === y && this._w === width && this._h === height) return;
    this.plot.frame.setRect(x, y, width, height);
    this.plot._rebuildAxes();
    this._positionChrome(x, y, width, height);
  }

  clear() {
    for (let i = 0; i < this.curves.length; i++) {
      this.curves[i].clear();
    }
  }

  destroy() {
    this.root.remove();
  }
}


/**
 * Two-way binder connecting HTML range sliders and buttons to simulation class properties/methods.
 */
export class ParameterBinder {
    constructor(simInstance, containerSelector = "#ui") {
    this.sim = simInstance;
    this.container = typeof containerSelector === "string"
      ? document.querySelector(containerSelector)
      : containerSelector;
  }

  /**
   * Dynamically creates a label + readout + range slider inside `this.container`
   * and binds it two-way to `this.sim[propertyName]`.
   */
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

  /**
   * Dynamically creates a button inside `this.container` wired to `this.sim[methodName]`.
   */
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
 * Abstract base class managing Penelope WebGL2 context, orthographic HUD camera,
 * fixed-timestep simulation loop, and Plot2D lifecycle.
 */
export class PlotSimulationApp {
  constructor(canvasSelector = "#gl-canvas", { uiSelector = "#ui", fixedDt = 1 / 60, maxStepsPerFrame = 8 } = {}) {
    const cfg = new PnlpConfig();
    cfg.debug = false;

    this.gfx = new Penelope(canvasSelector, cfg);
    this.canvas = this.gfx.canvas;
    this.input = this.gfx.createInput();

    this.hudCam = this.gfx.createCamera2D({
      origin: CameraOrigin.BOTTOM_LEFT
    });

    this.ui = new ParameterBinder(this, uiSelector); // <-- ADD THIS LINE
    this.plots = [];
    this.panels = [];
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
  createPlot(x, y, width, height, options = {}) {
    // V34 createPlot2D auto-tracks the plot in gfx.managedResources
    const plot = this.gfx.createPlot2D({
      bounds: { x, y, w: width, h: height },
      showGrid: true,
      autoScrollX: true,
      xWindow: 20.0,
      ...options
    });
    this.plots.push(plot);
    return plot;
  }

  /**
   * Configures a gnuplot-style grid layout (rows x cols) filled left-to-right, top-to-bottom.
   * Subsequent `createPanel(overlay, opts)` calls automatically take the next grid slot.
   */
setMultiplot(rows, cols, {
  left = 320, right = 32, top = 36, bottom = 52, gapX = 56, gapY = 58
} = {}) {
  this._multiplot = {
    rows, cols, index: 0, panels: [],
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

createPanel(overlayContainer, options = {}) {
  let finalOpts = options;
  let isMultiplot = false;
  if (this._multiplot && options.x === undefined && options.y === undefined) {
    const slot = this._multiplot.index++;
    finalOpts = { ...this._calcMultiplotRect(slot), ...options };
    isMultiplot = true;
  }
  const panel = new PlotPanel(this, overlayContainer, finalOpts);
  this.panels.push(panel);
  if (isMultiplot) this._multiplot.panels.push(panel);
  return panel;
}



  createCurve(plot, name, color = Color.GREEN, capacity = 600) {
    const c = Color.toFloat4(color);
    const curve = new Curve(this.gfx, "t", name, 0, name, capacity)
      .setColor(c[0], c[1], c[2], c[3]);
    plot.addCurve(curve);
    return curve;
  }

  // --- Controls ---
  run() {
    this.onInit();
    this.gfx.loop((dt) => this._tick(dt), this.hudCam);
  }

  reset() {
    this.simTime = 0;
    this._accumulator = 0;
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
  const mpPanels = this._multiplot.panels;
  for (let i = 0; i < mpPanels.length; i++) {
    const r = this._calcMultiplotRect(i);
    mpPanels[i].setRect(r.x, r.y, r.width, r.height);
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
      this.plots[i].update();
      this.plots[i].submit();
    }

    for (let i = 0; i < this.panels.length; i++) {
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
    this.gfx.destroy(); // Automatically destroys all tracked Plot2Ds too!
  }
}

