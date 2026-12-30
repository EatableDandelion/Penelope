import {
  App, Color, MouseButton, KeyCode,
  CameraOrigin, PassID, ShaderID, Geometry2D
} from "penelope";

export class MySim2D extends App
{
  constructor(canvasSelector = "#gl-canvas")
  {
    super(canvasSelector, true);

    this.camera = this.gfx.createCamera2D({ zoom: 30.0, origin: CameraOrigin.CENTER });
    this.hudCam = this.gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });

    this.gfx.setRenderLayer([
      { passes: [PassID.OPAQUE, PassID.TRANSPARENT], camera: this.camera, postProcess: false },
      { passes: [PassID.HUD], camera: this.hudCam, postProcess: false }
    ]);

    // 1. Parameters
    this.speed = 5.0;
    this.count = 150;
    this.paused = false;

    // 2. State (SoA buffers for zero-GC updates)
    this.px = new Float32Array(this.count);
    this.py = new Float32Array(this.count);
    this.vx = new Float32Array(this.count);
    this.vy = new Float32Array(this.count);
    this.mouseWorld = new Float32Array(2);
    this._cmd = { x: 0, y: 0, z: 0, rot: 0, sx: 0.35, sy: 0.18, color: Color.U32_CYAN };
  }

  async init()
  {
    await this.assets.loadAll({
      shaders: [
        { path: ShaderID.UNLIT, defines: "INSTANCED" },
        ShaderID.LINE_INSTANCED,
        ShaderID.TEXT_INSTANCED,
        ShaderID.UI_ROUNDED
      ]
    });

    this.quad = Geometry2D.createQuad(this.gfx, 1.0, 1.0);
    const shader = this.assets.getShader(ShaderID.UNLIT, "INSTANCED");
    this.spriteMat = this.gfx.createMaterial(shader, { u_color: Color.WHITE });

    this.sprites = this.gfx.createInstancedBatch(this.quad, this.spriteMat, 1024);
    this.lines = this.gfx.createLineBatch({ maxLines: 1024 });
    this.lines.material.passID = PassID.OPAQUE;

    this.gfx.createUI();

    this.plot = this.gfx.createPlot2D({
      x: 72, y: 46, width: 360, height: 150,
      title: "Mean Speed", xTitle: "Time (s)", yTitle: "Speed",
      xWindow: 15.0
    });
    this.plot.setYRange(0, 10.0);
    this.speedCurve = this.plot.addCurve("|v|", Color.GREEN, 900);

    this.reset();
  }

  reset()
  {
    this.time = 0.0;
    this.plot.clear();
    for (let i = 0; i < this.count; i++)
    {
      this.px[i] = (Math.random() * 2 - 1) * 8.0;
      this.py[i] = (Math.random() * 2 - 1) * 8.0;
      const a = Math.random() * Math.PI * 2;
      this.vx[i] = Math.cos(a) * this.speed;
      this.vy[i] = Math.sin(a) * this.speed;
    }
  }

  update(dt)
  {
    if (this.paused) return;

    const L = 10.0;
    for (let i = 0; i < this.count; i++)
    {
      const spd = Math.hypot(this.vx[i], this.vy[i]) || 1e-4;
      this.vx[i] = (this.vx[i] / spd) * this.speed;
      this.vy[i] = (this.vy[i] / spd) * this.speed;

      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;

      if (this.px[i] < -L || this.px[i] > L) this.vx[i] = -this.vx[i];
      if (this.py[i] < -L || this.py[i] > L) this.vy[i] = -this.vy[i];
    }
    this.speedCurve.addPoint(this.time, this.speed);
  }

  render(alpha)
  {
    if (this.input.wasKeyPressed(KeyCode.Space)) this.paused = !this.paused;
    if (this.input.wasKeyPressed(KeyCode.KeyR)) this.reset();

    if (this.input.wheelY !== 0)
    {
      this.camera.zoom = Math.max(5.0, Math.min(200.0, this.camera.zoom * (this.input.wheelY < 0 ? 1.1 : 0.9)));
    }

    const L = 10.0;
    this.lines.draw(-L, -L,  L, -L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);
    this.lines.draw( L, -L,  L,  L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);
    this.lines.draw( L,  L, -L,  L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);
    this.lines.draw(-L,  L, -L, -L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);

    if (this.input.isMouseDown(MouseButton.LEFT))
    {
      this.camera.screenToWorld2D(this.input.getMouseX(), this.input.getMouseY(), this.mouseWorld);
      this.sprites.drawSprite(this.mouseWorld[0], this.mouseWorld[1], 0, 0.45, Color.U32_YELLOW);
    }

    const cmd = this._cmd;
    for (let i = 0; i < this.count; i++)
    {
      cmd.x = this.px[i];
      cmd.y = this.py[i];
      cmd.rot = Math.atan2(this.vy[i], this.vx[i]);
      this.sprites.draw(cmd);
    }

    // Pure-WebGL2 HUD Widgets + Plot
    const h = this.gfx.canvas.clientHeight;
    this.speed = this.gfx.addSlider(145, h - 55, 190, 14, 1.0, 10.0, this.speed, 0.5, 7, false, "Speed");
    if (this.gfx.addButton(145, h - 105, 190, 34, 8, "Reset (R)")) this.reset();

    this.plot.render();
  }
}

