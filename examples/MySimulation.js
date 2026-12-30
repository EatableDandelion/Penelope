import { App, Color, ShaderID, KeyCode } from "../Penelope.js";

export class MySimulation extends App
{
  constructor(canvasSelector = "#gl-canvas")
  {
    super(canvasSelector, true);

    // 1. Simulation parameters
    this.paramA = 1.5;
    this.paramB = 0.2;

    // 2. Simulation state
    this.x = 1.0;
    this.v = 0.0;
    this.paused = false;
  }

  async init()
  {
    await this.assets.loadAll({
      shaders: [ShaderID.LINE_INSTANCED, ShaderID.TEXT_INSTANCED, ShaderID.UI_ROUNDED]
    });

    this.gfx.createUI();

    this.plot = this.gfx.createPlot2D({
      x: 320,
      y: 60,
      width: 600,
      height: 360,
      title: "State Trajectory",
      xWindow: 15.0
    });
    this.plot.setYRange(-2.0, 2.0);

    this.curveX = this.plot.addCurve("x", Color.CYAN, 1024);
    this.curveV = this.plot.addCurve("v", Color.ORANGE, 1024);

    this.reset();
  }

  reset()
  {
    this.time = 0.0;
    this.x = 1.0;
    this.v = 0.0;
    this.plot.clear();
  }

  update(dt)
  {
    if (this.paused) return;

    const acc = -this.paramA * this.x - this.paramB * this.v;
    this.v += acc * dt;
    this.x += this.v * dt;

    this.curveX.addPoint(this.time, this.x);
    this.curveV.addPoint(this.time, this.v);
  }

  render(alpha)
  {
    if (this.input.wasKeyPressed(KeyCode.Space)) this.paused = !this.paused;
    if (this.input.wasKeyPressed(KeyCode.KeyR)) this.reset();

    const h = this.gfx.canvas.clientHeight;
    this.paramA = this.gfx.addSlider(150, h - 80, 200, 14, 0.1, 5.0, this.paramA, 0.1, 7, false, "Param A");

    const prevB = this.paramB;
    this.paramB = this.gfx.addSlider(150, h - 145, 200, 14, 0.0, 2.0, this.paramB, 0.05, 7, false, "Param B");
    if (this.paramB !== prevB) this.reset();

    if (this.gfx.addButton(150, h - 210, 200, 38, 8, this.paused ? "Resume (Space)" : "Pause (Space)"))
      this.paused = !this.paused;

    if (this.gfx.addButton(150, h - 260, 200, 38, 8, "Reset (R)"))
      this.reset();

    this.plot.render();
  }
}

