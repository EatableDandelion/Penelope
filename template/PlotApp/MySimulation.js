import { PlotSimulationApp } from "./PlotSimApp.js";
import { Color } from "./Penelope.js";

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


  // Configure 2x2 grid (fills Top-Left -> Top-Right -> Bottom-Left -> Bottom-Right)
  this.setMultiplot(2, 2);

  // Slot 1 (Top-Left)
  this.p1 = this.createPanel(overlay, { title: "Position x(t)", xWindow: 15.0 });
  this.p1.plot.setYRange(-2, 2);
  this.cX = this.p1.addCurve("x", Color.CYAN);

  // Slot 2 (Top-Right)
  this.p2 = this.createPanel(overlay, { title: "Velocity v(t)", xWindow: 15.0 });
  this.p2.plot.setYRange(-3, 3);
  this.cV = this.p2.addCurve("v", Color.ORANGE);

  // Slot 3 (Bottom-Left)
  this.p3 = this.createPanel(overlay, { title: "Phase Portrait (v vs x)", autoScrollX: false });
  this.p3.plot.setXRange(-2, 2);
  this.p3.plot.setYRange(-3, 3);
  this.cPhase = this.p3.addCurve("phase", Color.GREEN);

  // Slot 4 (Bottom-Right)
  this.p4 = this.createPanel(overlay, { title: "Total Energy E(t)", xWindow: 15.0 });
  this.p4.plot.setYRange(0, 3);
  this.cEnergy = this.p4.addCurve("energy", Color.YELLOW);



    // Build UI Controls directly from JS
    this.ui
      .addSlider("Param A", "paramA", { min: 0.1, max: 5.0, step: 0.1 })
      .addSlider("Param B", "paramB", { min: 0.0, max: 2.0, step: 0.05, resetOnChange: true })
      .addButton("Reset", "reset");

    this.onReset();
  }

onStep(dt, simTime) {
  const acc = -this.paramA * this.x - this.paramB * this.v;
  this.v += acc * dt;
  this.x += this.v * dt;

  const energy = 0.5 * this.v * this.v + 0.5 * this.paramA * this.x * this.x;

  this.cX.pushPoint(simTime, this.x);
  this.cV.pushPoint(simTime, this.v);
  this.cPhase.pushPoint(this.x, this.v);
  this.cEnergy.pushPoint(simTime, energy);
}

onReset() {
  this.x = 1.0;
  this.v = 0.0;
  this.p1.clear();
  this.p2.clear();
  this.p3.clear();
  this.p4.clear();
}

}

