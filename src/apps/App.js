
import { Penelope, PnlpConfig, AssetManager, CamController, Geometry2D } from "../../Penelope.js";
import { Vec3 } from "../core/Math/Vec.js";

export class App
{
  constructor(canvasSelector = "#gl-canvas", is2D = true)
  {
    const config = new PnlpConfig();
    this.gfx = new Penelope(canvasSelector, config);
    this.time = 0;
    this.input = this.gfx.createInput();
    this.assets = new AssetManager(this.gfx);
    this.gfx.useAssets(this.assets);
    this.frameRate = 60.0;
    this.dt = 1.0/this.frameRate;
    this.accumulator = 0.0;
    this.lastTime = 0.0;
    this.running = false;
    this.is2D = is2D;
    this.camera = this.gfx.createCamera(0, 0, this.gfx.canvas.width, this.gfx.canvas.height, !this.is2D);
    this.camera.clearColor.set([0.1, 0.1, 0.15, 1.0]);
  }

  //Hooks
  async init() {}

  update(dt) {}

  render(dt) {}

  async start()
  {
    await this.init();
    this.running = true;
    this.accumulator = 0.0;
    this.lastTime = performance.now();
    this.gfx.runApp(this);
  }

  step(t)
  {
    if(!this.running) return;
   
    const currentDt = Math.min((t - this.lastTime) * 0.001, 0.1);
    this.lastTime = t;

    this.accumulator += currentDt;

    let count = 0;
    while(this.accumulator >= this.dt && count < 100)
    {
      this.update(this.dt);
      this.accumulator -= this.dt;
      this.time += this.dt;
      count++;
    }

    const alpha = this.accumulator / this.dt;
    this.gfx.beginFrame(this.camera, this.time);
    this.render(alpha);
    this.gfx.endFrame(this.camera);
  }

  stop()
  {
    this.running = false;
    this.gfx.stop();
  }

  destroy()
  {
    this.stop();
    this.assets?.destroy();
    this.gfx?.destroy();
    this.gfx = null;
  }
}

