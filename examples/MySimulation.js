import { PlotSimulationApp } from "../src/apps/PlotSimApp.js";
import { Color } from "../Penelope.js";

export class MySimulation extends PlotSimulationApp {
  constructor() {
    super("#gl-canvas", { fixedDt: 1 / 60, maxStepsPerFrame: 8 });

    // 1. Simulation parameters
    this.paramA = 1.5;
    this.paramB = 0.2;

    // 2. Simulation state
    this.x = 1.0;
    this.v = 0.0;
  }

  onInit() {
    const overlay = document.getElementById("plot-overlay");

    // Setup Plot Panel(s)
    this.panel = this.createPanel(overlay, {
      x: 320,
      y: 60,
      width: 600,
      height: 360,
      title: "State Trajectory",
      xWindow: 15.0
    });
    this.panel.plot.setYRange(-2.0, 2.0);

    // Add Curves
    this.curveX = this.panel.addCurve("x", Color.CYAN, 1024);
    this.curveV = this.panel.addCurve("v", Color.ORANGE, 1024);

    // Build UI Controls directly from JS
    this.ui
      .addSlider("Param A", "paramA", { min: 0.1, max: 5.0, step: 0.1 })
      .addSlider("Param B", "paramB", { min: 0.0, max: 2.0, step: 0.05, resetOnChange: true })
      .addButton("Reset", "reset");

    this.onReset();
  }

  onStep(dt, simTime) {
    // Advance simulation math at fixedDt (zero allocations!)
    const acc = -this.paramA * this.x - this.paramB * this.v;
    this.v += acc * dt;
    this.x += this.v * dt;

    // Stream data to curves
    this.curveX.pushPoint(simTime, this.x);
    this.curveV.pushPoint(simTime, this.v);
  }

  onReset() {
    this.x = 1.0;
    this.v = 0.0;
    this.panel.clear();
  }
}

