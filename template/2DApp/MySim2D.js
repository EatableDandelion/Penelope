import { Sim2DApp } from "./Sim2DApp.js";
import { MouseButton, Color } from "penelope";

export class MySim2D extends Sim2DApp {
  constructor() {
    super("#gl-canvas", { zoom: 30.0 });

    // 1. Parameters
    this.speed = 5.0;
    this.count = 150;

    // 2. State (SoA buffers for zero-GC updates)
    this.px = new Float32Array(this.count);
    this.py = new Float32Array(this.count);
    this.vx = new Float32Array(this.count);
    this.vy = new Float32Array(this.count);
    this._cmd = { x: 0, y: 0, z: 0, rot: 0, sx: 0.35, sy: 0.18, color: Color.U32_CYAN };
  }

  onInit() {
    const overlay = document.getElementById("plot-overlay");

    this.panel = this.createPanel(overlay, {
      x: 56, y: 42, width: 360, height: 150,
      title: "Mean Speed", xLabel: "Time (s)", yLabel: "Speed"
    });
    this.panel.plot.setYRange(0, 10.0);
    this.speedCurve = this.panel.addCurve("|v|", Color.GREEN, 900);

    this.ui
      .addSlider("Speed", "speed", { min: 1.0, max: 10.0, step: 0.5 })
      .addButton("Reset", "reset");

    this.onReset();
  }

  onReset() {
    for (let i = 0; i < this.count; i++) {
      this.px[i] = (Math.random() * 2 - 1) * 8.0;
      this.py[i] = (Math.random() * 2 - 1) * 8.0;
      const a = Math.random() * Math.PI * 2;
      this.vx[i] = Math.cos(a) * this.speed;
      this.vy[i] = Math.sin(a) * this.speed;
    }
  }

  onStep(dt, simTime) {
    const L = 10.0;
    for (let i = 0; i < this.count; i++) {
      const spd = Math.hypot(this.vx[i], this.vy[i]) || 1e-4;
      this.vx[i] = (this.vx[i] / spd) * this.speed;
      this.vy[i] = (this.vy[i] / spd) * this.speed;

      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;

      if (this.px[i] < -L || this.px[i] > L) this.vx[i] = -this.vx[i];
      if (this.py[i] < -L || this.py[i] > L) this.vy[i] = -this.vy[i];
    }
    this.speedCurve.pushPoint(simTime, this.speed);
  }

  onRender() {
    const L = 10.0;
    this.lines.draw(-L, -L,  L, -L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);
    this.lines.draw( L, -L,  L,  L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);
    this.lines.draw( L,  L, -L,  L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);
    this.lines.draw(-L,  L, -L, -L, 2.0, 0.3, 0.45, 0.65, 0.8, 0.0);

    if (this.input.isMouseDown(MouseButton.LEFT)) {
      this.sprites.drawSprite(this.mouseWorld[0], this.mouseWorld[1], 0, 0.45, Color.U32_YELLOW);
    }

    const cmd = this._cmd;
    for (let i = 0; i < this.count; i++) {
      cmd.x = this.px[i];
      cmd.y = this.py[i];
      cmd.rot = Math.atan2(this.vy[i], this.vx[i]);
      this.sprites.draw(cmd);
    }
  }
}

