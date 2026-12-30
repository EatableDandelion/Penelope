import {
  App, Color, KeyCode,
  CameraOrigin, PassID, ShaderID
} from "penelope";

export class MySimulation extends App
{
  constructor(canvasSelector = "#gl-canvas")
  {
    super(canvasSelector, true);

    this.hudCam = this.gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });
    this.gfx.setRenderLayer([
      { passes: [PassID.HUD], camera: this.hudCam, postProcess: false }
    ]);

    // 1. Simulation parameters
    this.paramA = 1.5;
    this.paramB = 0.2;

    // 2. Simulation state
    this.x = 1.0;
    this.v = 0.0;
    this.paused = false;

    this._lastW = 0;
    this._lastH = 0;
  }

  async init()
  {
    await this.assets.loadAll({
      shaders: [ShaderID.LINE_INSTANCED, ShaderID.TEXT_INSTANCED, ShaderID.UI_ROUNDED]
    });

    this.gfx.createUI();

    // Slot 1 (Top-Left)
    this.p1 = this.gfx.createPlot2D({ title: "Position x(t)", xWindow: 15.0 });
    this.p1.setYRange(-2, 2);
    this.cX = this.p1.addCurve("x", Color.CYAN);

    // Slot 2 (Top-Right)
    this.p2 = this.gfx.createPlot2D({ title: "Velocity v(t)", xWindow: 15.0 });
    this.p2.setYRange(-3, 3);
    this.cV = this.p2.addCurve("v", Color.ORANGE);

    // Slot 3 (Bottom-Left)
    this.p3 = this.gfx.createPlot2D({ title: "Phase Portrait (v vs x)" });
    this.p3.setXRange(-2, 2);
    this.p3.setYRange(-3, 3);
    this.cPhase = this.p3.addCurve("phase", Color.GREEN);

    // Slot 4 (Bottom-Right)
    this.p4 = this.gfx.createPlot2D({ title: "Total Energy E(t)", xWindow: 15.0 });
    this.p4.setYRange(0, 3);
    this.cEnergy = this.p4.addCurve("energy", Color.YELLOW);

    this.plots = [this.p1, this.p2, this.p3, this.p4];
    this.updateLayout();
    this.reset();
  }

  updateLayout()
  {
    const cssW = this.gfx.canvas.clientWidth;
    const cssH = this.gfx.canvas.clientHeight;
    if (cssW === this._lastW && cssH === this._lastH) return;
    this._lastW = cssW;
    this._lastH = cssH;

    const left = 290, right = 32, top = 36, bottom = 52, gapX = 56, gapY = 58;
    const w = Math.max(100, Math.floor((cssW - left - right - gapX) * 0.5));
    const h = Math.max(100, Math.floor((cssH - top - bottom - gapY) * 0.5));

    for (let i = 0; i < this.plots.length; i++)
    {
      const row = Math.floor(i / 2);
      const col = i % 2;
      this.plots[i].setRect(
        left + col * (w + gapX),
        bottom + (1 - row) * (h + gapY),
        w,
        h
      );
    }
  }

  reset()
  {
    this.time = 0.0;
    this.x = 1.0;
    this.v = 0.0;
    for (let i = 0; i < this.plots.length; i++)
      this.plots[i].clear();
  }

  update(dt)
  {
    if (this.paused) return;

    const acc = -this.paramA * this.x - this.paramB * this.v;
    this.v += acc * dt;
    this.x += this.v * dt;

    const energy = 0.5 * this.v * this.v + 0.5 * this.paramA * this.x * this.x;

    this.cX.addPoint(this.time, this.x);
    this.cV.addPoint(this.time, this.v);
    this.cPhase.addPoint(this.x, this.v);
    this.cEnergy.addPoint(this.time, energy);
  }

  render(alpha)
  {
    if (this.input.wasKeyPressed(KeyCode.Space)) this.paused = !this.paused;
    if (this.input.wasKeyPressed(KeyCode.KeyR)) this.reset();

    this.updateLayout();

    const h = this.gfx.canvas.clientHeight;
    this.paramA = this.gfx.addSlider(145, h - 75, 200, 14, 0.1, 5.0, this.paramA, 0.1, 7, false, "Param A");

    const prevB = this.paramB;
    this.paramB = this.gfx.addSlider(145, h - 140, 200, 14, 0.0, 2.0, this.paramB, 0.05, 7, false, "Param B");
    if (this.paramB !== prevB) this.reset();

    if (this.gfx.addButton(145, h - 205, 200, 36, 8, this.paused ? "Resume (Space)" : "Pause (Space)"))
      this.paused = !this.paused;

    if (this.gfx.addButton(145, h - 255, 200, 36, 8, "Reset (R)"))
      this.reset();

    for (let i = 0; i < this.plots.length; i++)
      this.plots[i].render();
  }
}

