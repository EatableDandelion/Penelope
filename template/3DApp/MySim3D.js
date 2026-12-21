import { Sim3DApp } from "./Sim3DApp.js";
import { Color } from "penelope";

export class MySim3D extends Sim3DApp {
  constructor() {
    super("#gl-canvas", { bloom: true });

    // 1. Parameters
    this.stiffness = 6.0;
    this.damping = 0.08;

    // 2. State
    this.x = 1.8;
    this.y = 0.0;
    this.z = 0.7;
    this.vx = 0.0;
    this.vy = 1.7;
    this.vz = 0.0;
  }

  onInit() {
    const overlay = document.getElementById("plot-overlay");

    // 3D Scene Objects
    this.floor = this.gfx.addQuad({ pos: [0, 0, -1.5], scale: 8.0, color: Color.fromHex("#1e293b") });
    this.mass  = this.gfx.addCube({ pos: [this.x, this.y, this.z], scale: 0.45, color: [0.25, 1.5, 2.0, 1.0] });

    // Bottom-left Telemetry Plot
    this.panel = this.createPanel(overlay, {
      x: 56, y: 42, width: 380, height: 165,
      title: "3D Telemetry",
      xLabel: "Time (s)",
      yLabel: "Meters"
    });
    this.panel.plot.setYRange(-2.5, 2.8);
    this.curveR = this.panel.addCurve("Radius", Color.CYAN, 900);
    this.curveZ = this.panel.addCurve("Height Z", Color.ORANGE, 900);

    // UI Sliders
    this.ui
      .addSlider("Stiffness k", "stiffness", { min: 1.0, max: 15.0, step: 0.5 })
      .addSlider("Damping c", "damping", { min: 0.0, max: 0.8, step: 0.02 })
      .addButton("Reset", "reset");
  }

  onStep(dt, simTime) {
    const ax = -this.stiffness * this.x - this.damping * this.vx;
    const ay = -this.stiffness * this.y - this.damping * this.vy;
    const az = -this.stiffness * this.z - this.damping * this.vz;

    this.vx += ax * dt; this.vy += ay * dt; this.vz += az * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;

    this.curveR.pushPoint(simTime, Math.hypot(this.x, this.y, this.z));
    this.curveZ.pushPoint(simTime, this.z);
  }

  onRender(dt) {
    this.mass.setPosition(this.x, this.y, this.z).rotateZ(dt * 1.4);
    this.debug.drawAxes(0, 0, -1.49, 1.0);
    this.debug.drawLine(0, 0, 0, this.x, this.y, this.z, 1.0, 0.85, 0.25, 1.0);
  }

  onReset() {
    this.x = 1.8; this.y = 0.0; this.z = 0.7;
    this.vx = 0.0; this.vy = 1.7; this.vz = 0.0;
  }
}

