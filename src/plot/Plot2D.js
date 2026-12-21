import { Geometry2D } from "../render/Geometry2D.js";
import { PassID, UniformType } from "../render/Material.js";
import { AttribLoc } from "../core/Constants.js";
import { DrawMode, BufferUsage } from '../core/Constants.js';

/**
 * Maps data coordinates (xData, yData) <-> HUD pixel coordinates (xScreen, yScreen).
 * Y-up in data space maps to bottom-to-top in HUD screen space (origin bottom-left).
 */
export class PlotFrame {
  constructor(x0, y0, width, height, xMin = 0, xMax = 1, yMin = 0, yMax = 1) {
    this.x0 = x0;
    this.y0 = y0;
    this.width = width;
    this.height = height;
    this.xMin = xMin;
    this.xMax = xMax;
    this.yMin = yMin;
    this.yMax = yMax;
  }

  setRect(x0, y0, width, height) {
    this.x0 = x0;
    this.y0 = y0;
    this.width = width;
    this.height = height;
  }

  getScreenX(xData) {
    const span = this.xMax - this.xMin || 1.0;
    return this.x0 + ((xData - this.xMin) / span) * this.width;
  }

  getScreenY(yData) {
    const span = this.yMax - this.yMin || 1.0;
    return this.y0 + ((yData - this.yMin) / span) * this.height;
  }

  getDataX(xScreen) {
    const span = this.xMax - this.xMin || 1.0;
    return this.xMin + ((xScreen - this.x0) / (this.width || 1.0)) * span;
  }

  getDataY(yScreen) {
    const span = this.yMax - this.yMin || 1.0;
    return this.yMin + ((yScreen - this.y0) / (this.height || 1.0)) * span;
  }
}

/**
 * Single data series supporting both external `allData` containers and
 * a zero-allocation internal streaming ring buffer (`pushPoint(x, y)`).
 */
export class Curve {
  constructor(gfx, xVar = "x", yVar = "y", dataIndex = 0, name = "", maxPoints = 2048) {
    this.gfx = gfx;
    this.xVar = xVar;
    this.yVar = yVar;
    this.dataIndex = dataIndex;
    this.name = name;
    this.maxPoints = maxPoints;

    this.color = new Float32Array([1.0, 0.25, 0.25, 1.0]);
    this.symbolSize = 4.0;      // Radius in pixels
    this.lineThickness = 2.0;   // Reserved for future Polyline upgrade
    this.lineVisible = true;
    this.symbolVisible = false;

    this._count = 0;

    // Internal streaming ring buffer (zero per-frame allocations)
    this._ringX = new Float32Array(maxPoints);
    this._ringY = new Float32Array(maxPoints);
    this._ringHead = 0;         // Next write index
    this._ringSize = 0;         // Active samples (0..maxPoints)
    this._useRing = false;
    this._dirty = false;

    // Pre-allocated GPU line buffers (Z = 0 in HUD ortho space)
    this._linePositions = new Float32Array(maxPoints * 3);
    this._lineMesh = gfx.createMesh();
    this._lineMesh.setDrawMode(DrawMode.LINE_STRIP);
    this._lineMesh.uploadPositions(this._linePositions);

    this._lineMat = gfx.createMaterial(gfx.shaders.unlit, PassID.HUD);
    this._lineMat.addUniform(UniformType.VEC4, "u_color", this.color);

    // Instanced symbol buffers (1 shared unit circle per curve)
    this._instanceMatrices = new Float32Array(maxPoints * 16);
    this._instanceColors = new Float32Array(maxPoints * 4);
    this._symbolMesh = Geometry2D.createCircle(gfx, 1.0, 16);
    this._symbolMesh.uploadInstanceMatrices(this._instanceMatrices, 0);
    this._symbolMesh.uploadInstanceAttribute(AttribLoc.INSTANCE_COLOR, this._instanceColors, 4, 0);

    this._symbolMat = null;
  }

  setColor(r, g, b, a = 1.0) {
    this.color[0] = r;
    this.color[1] = g;
    this.color[2] = b;
    this.color[3] = a;
    this._lineMat.setUniform("u_color", this.color);
    this._dirty = true;
    return this;
  }

  setInstancedShader(instancedUnlitShader) {
    if (this._symbolMat) this._symbolMat.destroy();
    this._symbolMat = this.gfx.createMaterial(instancedUnlitShader, PassID.HUD);
    this._symbolMat.addUniform(UniformType.VEC4, "u_color", new Float32Array([1, 1, 1, 1]));
    return this;
  }

  /**
   * Appends a sample to the internal ring buffer in O(1) with zero heap allocations.
   */
  pushPoint(x, y) {
    this._useRing = true;
    this._ringX[this._ringHead] = x;
    this._ringY[this._ringHead] = y;
    this._ringHead = (this._ringHead + 1) % this.maxPoints;
    if (this._ringSize < this.maxPoints) this._ringSize++;
    this._dirty = true;
  }

  /**
   * Resets the internal ring buffer without freeing memory.
   */
  clear() {
    this._ringHead = 0;
    this._ringSize = 0;
    this._count = 0;
    this._dirty = true;
  }

  /**
   * Returns oldest & newest X values in the ring buffer (for auto-scrolling).
   */
  getRingXSpan(outSpan) {
    if (this._ringSize === 0) return false;
    const oldestIdx = this._ringSize === this.maxPoints ? this._ringHead : 0;
    const newestIdx = (this._ringHead - 1 + this.maxPoints) % this.maxPoints;
    outSpan[0] = this._ringX[oldestIdx];
    outSpan[1] = this._ringX[newestIdx];
    return true;
  }

  _writeVertex(i, sx, sy) {
    const p3 = i * 3;
    this._linePositions[p3]     = sx;
    this._linePositions[p3 + 1] = sy;
    this._linePositions[p3 + 2] = 0.0;

    if (this.symbolVisible && this._symbolMat) {
      const r = this.symbolSize;
      const m16 = i * 16;
      this._instanceMatrices[m16]      = r;  this._instanceMatrices[m16 + 1]  = 0;  this._instanceMatrices[m16 + 2]  = 0; this._instanceMatrices[m16 + 3]  = 0;
      this._instanceMatrices[m16 + 4]  = 0;  this._instanceMatrices[m16 + 5]  = r;  this._instanceMatrices[m16 + 6]  = 0; this._instanceMatrices[m16 + 7]  = 0;
      this._instanceMatrices[m16 + 8]  = 0;  this._instanceMatrices[m16 + 9]  = 0;  this._instanceMatrices[m16 + 10] = 1; this._instanceMatrices[m16 + 11] = 0;
      this._instanceMatrices[m16 + 12] = sx; this._instanceMatrices[m16 + 13] = sy; this._instanceMatrices[m16 + 14] = 0; this._instanceMatrices[m16 + 15] = 1;

      const c4 = i * 4;
      this._instanceColors[c4]     = this.color[0];
      this._instanceColors[c4 + 1] = this.color[1];
      this._instanceColors[c4 + 2] = this.color[2];
      this._instanceColors[c4 + 3] = this.color[3];
    }
  }

  /**
   * Syncs GPU buffers from either the internal ring buffer or `allData`.
   */
  update(allData, frame, force = false) {
    if (this._useRing) {
      if (!this._dirty && !force) return;
      this._dirty = false;

      const size = this._ringSize;
      this._count = size;
      if (size === 0) return;

      const cap = this.maxPoints;
      const start = size === cap ? this._ringHead : 0;

      for (let i = 0; i < size; i++) {
        const idx = (start + i) % cap;
        this._writeVertex(i, frame.getScreenX(this._ringX[idx]), frame.getScreenY(this._ringY[idx]));
      }
    } else {
      const data = Array.isArray(allData) ? allData[this.dataIndex] : allData;
      if (!data || !data.has(this.xVar) || !data.has(this.yVar)) {
        this._count = 0;
        return;
      }

      const size = Math.min(data.getSize(this.xVar), data.getSize(this.yVar), this.maxPoints);
      this._count = size;
      if (size === 0) return;

      for (let i = 0; i < size; i++) {
        this._writeVertex(i, frame.getScreenX(data.get(this.xVar, i)), frame.getScreenY(data.get(this.yVar, i)));
      }
    }

    this._lineMesh.uploadPositions(this._linePositions.subarray(0, this._count * 3));
    this._lineMesh.count = this._count;

    if (this.symbolVisible && this._symbolMat) {
      this._symbolMesh.uploadInstanceMatrices(this._instanceMatrices, this._count);
      this._symbolMesh.uploadInstanceAttribute(AttribLoc.INSTANCE_COLOR, this._instanceColors, 4, this._count);

    }
  }

  submit(identityModel) {
    if (this._count === 0) return;

    if (this.lineVisible && this._count >= 2) {
      this.gfx.submit(this._lineMesh, this._lineMat, identityModel);
    }
    if (this.symbolVisible && this._symbolMat) {
      this.gfx.submit(this._symbolMesh, this._symbolMat, null);
    }
  }

  getXMin(allData) {
    if (this._useRing) {
      let min = Infinity;
      for (let i = 0; i < this._ringSize; i++) if (this._ringX[i] < min) min = this._ringX[i];
      return this._ringSize ? min : 0;
    }
    return allData[this.dataIndex].getMin(this.xVar);
  }

  getXMax(allData) {
    if (this._useRing) {
      let max = -Infinity;
      for (let i = 0; i < this._ringSize; i++) if (this._ringX[i] > max) max = this._ringX[i];
      return this._ringSize ? max : 1;
    }
    return allData[this.dataIndex].getMax(this.xVar);
  }

  getYMin(allData) {
    if (this._useRing) {
      let min = Infinity;
      for (let i = 0; i < this._ringSize; i++) if (this._ringY[i] < min) min = this._ringY[i];
      return this._ringSize ? min : 0;
    }
    return allData[this.dataIndex].getMin(this.yVar);
  }

  getYMax(allData) {
    if (this._useRing) {
      let max = -Infinity;
      for (let i = 0; i < this._ringSize; i++) if (this._ringY[i] > max) max = this._ringY[i];
      return this._ringSize ? max : 1;
    }
    return allData[this.dataIndex].getMax(this.yVar);
  }

  destroy() {
    this._lineMesh.destroy();
    this._lineMat.destroy();
    this._symbolMesh.destroy();
    if (this._symbolMat) this._symbolMat.destroy();
  }
}

/**
 * 2D HUD Plotter rendered via an orthographic pixel-space Camera in PassID.HUD.
 */
export class Plot2D {
  constructor(gfx, x0OrOpts, y0 = 0, width = 400, height = 200, options = {}) {
    this.gfx = gfx;

    let x0 = x0OrOpts;
    let opts = options;
    if (typeof x0OrOpts === "object" && x0OrOpts !== null) {
      opts = x0OrOpts;
      const b = opts.bounds ?? opts;
      x0 = b.x ?? b.x0 ?? 0;
      y0 = b.y ?? b.y0 ?? 0;
      width = b.w ?? b.width ?? 400;
      height = b.h ?? b.height ?? 200;
    }

    this.frame = new PlotFrame(x0, y0, width, height, 0, 1, 0, 1);
    this.curves = new Map();

    this.nbMajorXTicks = opts.nbMajorXTicks ?? 6;
    this.nbMajorYTicks = opts.nbMajorYTicks ?? 6;
    this.nbMinorXTicks = opts.nbMinorXTicks ?? 4;
    this.nbMinorYTicks = opts.nbMinorYTicks ?? 4;
    this.showGrid = opts.showGrid ?? true;

    this.autoScrollX = opts.autoScrollX ?? false;
    this.xWindow = opts.xWindow ?? null;
    this.title = opts.title ?? "";
    this.xLabel = opts.xLabel ?? "";
    this.yLabel = opts.yLabel ?? "";
    this.showLegend = opts.showLegend ?? true;
    this._legendCache = [];

    this._spanScratch = new Float32Array(2);
    this._rangeDirty = false;

    this._identity = new Float32Array([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);

    // Pre-allocated axis/tick/grid line buffers
    this._maxAxisVerts = 2048;
    this._axisVerts = new Float32Array(this._maxAxisVerts * 3);
    this._axisMesh = gfx.createMesh();
    this._axisMesh.setDrawMode(DrawMode.LINES);
    this._axisMesh.uploadPositions(this._axisVerts);

    this._axisMat = gfx.createMaterial(gfx.shaders.unlit, PassID.HUD);
    this._axisMat.addUniform(UniformType.VEC4, "u_color", new Float32Array([0.85, 0.88, 0.92, 0.9]));

    this._gridMat = gfx.createMaterial(gfx.shaders.unlit, PassID.HUD);
    this._gridMat.addUniform(UniformType.VEC4, "u_color", new Float32Array([0.35, 0.4, 0.48, 0.35]));
    this._gridMesh = gfx.createMesh();
    this._gridMesh.setDrawMode(DrawMode.LINES);
    this._gridVerts = new Float32Array(this._maxAxisVerts * 3);
    this._gridMesh.uploadPositions(this._gridVerts);

    this.xLabels = [];
    this.yLabels = [];

    this._rebuildAxes();
  }

  addCurve(curve) {
    const id = this.curves.size;
    this.curves.set(id, curve);
    return id;
  }

  getCurve(id) {
    return this.curves.get(id);
  }

  setLabels({ title, xLabel, yLabel, showLegend } = {}) {
    if (title !== undefined) this.title = title;
    if (xLabel !== undefined) this.xLabel = xLabel;
    if (yLabel !== undefined) this.yLabel = yLabel;
    if (showLegend !== undefined) this.showLegend = showLegend;
    return this;
  }

  getLegendItems() {
    this._legendCache.length = 0;
    if (!this.showLegend) return this._legendCache;

    for (const curve of this.curves.values()) {
      if (curve.name) {
        this._legendCache.push({
          name: curve.name,
          color: curve.color,
          visible: curve.lineVisible || curve.symbolVisible
        });
      }
    }
    return this._legendCache;
  }


  setXRange(xMin, xMax) {
    if (this.frame.xMin === xMin && this.frame.xMax === xMax) return;
    this.frame.xMin = xMin;
    this.frame.xMax = xMax;
    this._rangeDirty = true;
    this._rebuildAxes();
  }

  setYRange(yMin, yMax) {
    if (this.frame.yMin === yMin && this.frame.yMax === yMax) return;
    this.frame.yMin = yMin;
    this.frame.yMax = yMax;
    this._rangeDirty = true;
    this._rebuildAxes();
  }

  resetRange(allData = null) {
    if (this.curves.size === 0) return;

    let first = true;
    let xMin = 0, xMax = 1, yMin = 0, yMax = 1;

    for (const c of this.curves.values()) {
      if (first) {
        xMin = c.getXMin(allData); xMax = c.getXMax(allData);
        yMin = c.getYMin(allData); yMax = c.getYMax(allData);
        first = false;
      } else {
        xMin = Math.min(xMin, c.getXMin(allData));
        xMax = Math.max(xMax, c.getXMax(allData));
        yMin = Math.min(yMin, c.getYMin(allData));
        yMax = Math.max(yMax, c.getYMax(allData));
      }
    }

    if (xMin === xMax) { xMin -= 0.5; xMax += 0.5; }
    if (yMin === yMax) { yMin -= 0.5; yMax += 0.5; }

    this.frame.xMin = xMin;
    this.frame.xMax = xMax;
    this.frame.yMin = yMin;
    this.frame.yMax = yMax;
    this._rangeDirty = true;
    this._rebuildAxes();
  }

  /**
   * Call once per frame before `submit()`. Only uploads curves that changed.
   */
  update(allData = null) {
    if (this.autoScrollX) {
      let minX = Infinity, maxX = -Infinity;
      for (const c of this.curves.values()) {
        if (c._useRing && c.getRingXSpan(this._spanScratch)) {
          if (this._spanScratch[0] < minX) minX = this._spanScratch[0];
          if (this._spanScratch[1] > maxX) maxX = this._spanScratch[1];
        }
      }
      if (maxX > -Infinity) {
        const x0 = this.xWindow !== null ? maxX - this.xWindow : minX;
        const x1 = maxX === x0 ? x0 + 1.0 : maxX;
        this.setXRange(x0, x1);
      }
    }

    const force = this._rangeDirty;
    this._rangeDirty = false;

    for (const curve of this.curves.values()) {
      curve.update(allData, this.frame, force);
    }
  }

  /**
   * Submits axes, gridlines, and active curves (zero allocations).
   */
  submit() {
    if (this.showGrid && this._gridMesh.count > 0) {
      this.gfx.submit(this._gridMesh, this._gridMat, this._identity);
    }
    if (this._axisMesh.count > 0) {
      this.gfx.submit(this._axisMesh, this._axisMat, this._identity);
    }
    for (const curve of this.curves.values()) {
      curve.submit(this._identity);
    }
  }

  _pushLine(buf, ptr, x1, y1, x2, y2) {
    if (ptr + 6 > buf.length) return ptr;
    buf[ptr++] = x1; buf[ptr++] = y1; buf[ptr++] = 0;
    buf[ptr++] = x2; buf[ptr++] = y2; buf[ptr++] = 0;
    return ptr;
  }

  _niceStep(min, max, ticks) {
    const raw = (max - min) / Math.max(1, ticks - 1);
    if (raw <= 0 || !Number.isFinite(raw)) return { start: min, step: 1 };
    const pow10 = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / pow10;
    const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
    const step = niceNorm * pow10;
    const start = Math.ceil(min / step) * step;
    return { start, step };
  }

  formatNumber(num) {
    if (Math.abs(num) < 1e-12) return "0";
    const exp = Math.floor(Math.log10(Math.abs(num)));
    if (exp >= -2 && exp <= 3) return Number(num.toPrecision(3)).toString();
    return (num / Math.pow(10, exp)).toFixed(2) + "e" + exp;
  }

  _rebuildAxes() {
    const { x0, y0, width, height, xMin, xMax, yMin, yMax } = this.frame;
    const x1 = x0 + width;
    const y1 = y0 + height;

    let aPtr = 0;
    let gPtr = 0;
    this.xLabels.length = 0;
    this.yLabels.length = 0;

    aPtr = this._pushLine(this._axisVerts, aPtr, x0, y0, x1, y0);
    aPtr = this._pushLine(this._axisVerts, aPtr, x0, y0, x0, y1);
    aPtr = this._pushLine(this._axisVerts, aPtr, x0, y1, x1, y1);
    aPtr = this._pushLine(this._axisVerts, aPtr, x1, y0, x1, y1);

    const xTick = this._niceStep(xMin, xMax, this.nbMajorXTicks);
    const dxMinor = xTick.step / (this.nbMinorXTicks + 1);
    for (let x = xTick.start - xTick.step; x <= xMax + xTick.step * 0.5; x += xTick.step) {
      if (x >= xMin - 1e-9 && x <= xMax + 1e-9) {
        const sx = this.frame.getScreenX(x);
        aPtr = this._pushLine(this._axisVerts, aPtr, sx, y0, sx, y0 - 8);
        gPtr = this._pushLine(this._gridVerts, gPtr, sx, y0, sx, y1);
        this.xLabels.push({ text: this.formatNumber(x), x: sx, y: y0 - 12 });
      }
      for (let j = 1; j <= this.nbMinorXTicks; j++) {
        const xm = x + j * dxMinor;
        if (xm > xMin && xm < xMax) {
          const sxm = this.frame.getScreenX(xm);
          aPtr = this._pushLine(this._axisVerts, aPtr, sxm, y0, sxm, y0 - 4);
        }
      }
    }

    const yTick = this._niceStep(yMin, yMax, this.nbMajorYTicks);
    const dyMinor = yTick.step / (this.nbMinorYTicks + 1);
    for (let y = yTick.start - yTick.step; y <= yMax + yTick.step * 0.5; y += yTick.step) {
      if (y >= yMin - 1e-9 && y <= yMax + 1e-9) {
        const sy = this.frame.getScreenY(y);
        aPtr = this._pushLine(this._axisVerts, aPtr, x0, sy, x0 - 8, sy);
        gPtr = this._pushLine(this._gridVerts, gPtr, x0, sy, x1, sy);
        this.yLabels.push({ text: this.formatNumber(y), x: x0 - 12, y: sy });
      }
      for (let j = 1; j <= this.nbMinorYTicks; j++) {
        const ym = y + j * dyMinor;
        if (ym > yMin && ym < yMax) {
          const sym = this.frame.getScreenY(ym);
          aPtr = this._pushLine(this._axisVerts, aPtr, x0, sym, x0 - 4, sym);
        }
      }
    }

    this._axisMesh.uploadPositions(this._axisVerts.subarray(0, aPtr));
    this._axisMesh.count = aPtr / 3;

    this._gridMesh.uploadPositions(this._gridVerts.subarray(0, gPtr));
    this._gridMesh.count = gPtr / 3;
  }

  destroy() {
    this._axisMesh.destroy();
    this._axisMat.destroy();
    this._gridMesh.destroy();
    this._gridMat.destroy();
    for (const c of this.curves.values()) c.destroy();
    this.curves.clear();
  }
}

