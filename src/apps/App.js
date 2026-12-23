
import { Penelope, PnlpConfig, AssetManager, CamController, Geometry2D } from "../../Penelope.js";
import { Vec3 } from "../core/Math/Vec.js";

export class App
{
  constructor(canvasSelector = "#gl-canvas", opts = {})
  {
    const cfg = new PnlpConfig();
    cfg.debug = opts.debug ?? true;
    cfg.deferred = opts.deferred ?? false;

    this.gfx = new Penelope(canvasSelector, cfg);

    this.assets = new AssetManager(this.gfx);
    this.gfx.useAssets(this.assets);

    this.input = this.gfx.createInput();

    this.is2D = (opts.mode === "2d");
    this.camera = this.gfx.createCamera(0, 0, this.gfx.canvas.width, this.gfx.canvas.height, !this.is2D);
    this.camera.clearColor.set(opts.clearColor ?? [0.08, 0.1, 0.14, 1.0]);

    this.fixedDt = opts.fixedDt ?? (1.0 / 60.0);
    this.maxFrameDt = opts.maxFrameDt ?? 0.1;
    this.accumulator = 0.0;

    this.running = false;
    this.time = 0.0;
    this.fixedTime = 0.0;
    this.lastTime = 0.0;
  }

  async start()
  {
    const extra = this.preload();
    await this.setupMode(extra);
    await this.init();

    this.running = true;
    this.accumulator = 0.0;
    this.lastTime = performance.now();
    this.gfx.runApp(this);
  }

  step(now)
  {
    const frameDt = Math.min((now - this.lastTime) * 0.001, this.maxFrameDt);
    this.lastTime = now;
    this.time += frameDt;
    this.accumulator += frameDt;

    // 1. Deterministic fixed-rate simulation ticks (physics, orbits, AI, collisions)
    while (this.accumulator >= this.fixedDt)
    {
      this.fixedTime += this.fixedDt;
      this.fixedUpdate(this.fixedDt);
      this.accumulator -= this.fixedDt;
    }

    // 2. Frame-rate updates (camera smoothing, input polling, UI)
    this.preUpdate(frameDt);
    this.update(frameDt);

    // 3. Interpolated rendering (alpha in [0, 1) between previous & current physics tick)
    const alpha = this.accumulator / this.fixedDt;
    this.gfx.beginFrame(this.camera, this.time);
    this.render(alpha);
    this.gfx.endFrame(this.camera);
  }

  stop() { this.running = false; this.gfx.stop(); }

  // Hooks
  preload() { return {}; }
  async setupMode(extra) {}
  async init() {}
  fixedUpdate(fixedDt) {}
  preUpdate(dt) {}
  update(dt) {}
  render(alpha) {}

  destroy()
  {
    this.stop();
    this.assets.destroy();
    this.gfx.destroy();
  }
}




export class App2D extends App
{
  constructor(canvasSelector = "#gl-canvas", opts = {})
  {
    super(canvasSelector, { ...opts, mode: "2d" });

    this.halfHeight = opts.halfHeight ?? 8.0;
    this.camera.setOrthographic(this.halfHeight, -10.0, 10.0);
    this.camera.lookAt(new Vec3(0, 0, 5), new Vec3(0, 0, 0), new Vec3(0, 1, 0));

    this.maxSprites = opts.maxSprites ?? 4096;
    this.maxLines = opts.maxLines ?? 4096;
    this.maxChars = opts.maxChars ?? 4096;
    this.useLighting = opts.lit ?? false;

    this.quad = null;
    this.spriteMat = null;
    this.sprites = null;
    this.lines = null;
    this.texts = null;
  }

  async setupMode(extra)
  {
    const spriteShaderPath = this.useLighting ? "Shaders/lit" : "Shaders/unlit";

    await this.assets.loadAll({
      ...extra,
      shaders: [
        { path: spriteShaderPath, defines: "INSTANCED" },
        "Shaders/line_instanced", "Shaders/text_instanced",
        ...(extra.shaders ?? [])
      ]
    });

    this.quad = Geometry2D.createQuad(this.gfx, 1.0, 1.0);
    const shader = this.assets.getShader(spriteShaderPath, "INSTANCED");

    this.spriteMat = this.useLighting
      ? this.gfx.createMaterial(shader, {
          u_color: new Float32Array([1.0, 1.0, 1.0, 1.0]),
          u_ambient: new Float32Array([0.2, 0.22, 0.28]),
          u_shininess: 32.0
        })
      : this.gfx.createMaterial(shader, {
          u_color: new Float32Array([1.0, 1.0, 1.0, 1.0])
        });

    this.sprites = this.gfx.createInstancedBatch(this.quad, this.spriteMat, this.maxSprites);
    this.lines = this.gfx.createLineBatch({maxLines: this.maxLines});
    this.texts = this.gfx.createTextBatch({maxChars: this.maxChars});
  }

  destroy()
  {
    this.spriteMat?.destroy();
    this.quad?.destroy();
    super.destroy();
  }
}

export class App3D extends App
{
  constructor(canvasSelector = "#gl-canvas", opts = {})
  {
    super(canvasSelector, { ...opts, mode: "3d" });

    this.camera.setPerspective(opts.fov ?? 45.0, opts.near ?? 0.1, opts.far ?? 200.0);
    this.camCtrl = new CamController(this.input, new Vec3(0, 0, 0), this.camera);
    this.camCtrl.distance = opts.distance ?? 5.0;

    this.litShader = null;
    this.debug = null;
    this.sun = null;
  }

  async setupMode(extra)
  {
    await this.assets.loadAll({
      ...extra,
      shaders: [
        "Shaders/lit",
        "Shaders/debug",
        ...(extra.shaders ?? [])
      ]
    });

    this.litShader = this.assets.getShader("Shaders/lit");
    this.debug = this.gfx.createDebugDraw(this.assets.getShader("Shaders/debug"));

    this.sun = this.gfx.addDirectionalLight({
      direction: [0.5, 0.8, -0.7],
      color: [1.0, 0.96, 0.92, 1.2]
    });
  }

  preUpdate(dt)
  {
    this.camCtrl.update(dt);
  }
}

