import { Penelope, PnlpConfig, AssetManager, CamController, ShaderID, Uniform } from "../Penelope.js";
import { Vec3 } from "../src/core/Math/Vec.js";

export class Main {
  constructor(canvasOrSelector) {
    const cfg = new PnlpConfig();
    cfg.debug = true;
    this.gfx = new Penelope(canvasOrSelector, cfg);
    this.assets = new AssetManager(this.gfx);
    this.input = this.gfx.createInput();
  }

  async init() {
    await this.assets.loadAll({
      shaders: [ShaderID.LIT, ShaderID.DEBUG],
      meshes: ["Models/cube.obj"]
    });

    this.debug = this.gfx.createDebugDraw(this.assets.getShader(ShaderID.DEBUG));
    const litShader = this.assets.getShader(ShaderID.LIT);

    // 1. Subsystems (created first so lights with castShadow: true auto-register)
    this.bloom = this.gfx.createBloomPass({ threshold: 1.0, intensity: 0.8 });
    this.shadow1D = this.gfx.createShadow1D(8, 1024);

    // 2. Lights (auto-added to renderer + shadow1D)
    this.gfx.addDirectionalLight({
      direction: [0.5, 0.8, -0.6],
      color: [1.0, 0.95, 0.9, 1.1]
    });

    this.fillLight = this.gfx.addPointLight({
      position: [-1.5, -1.5, 0.5],
      color: [0.3, 0.6, 1.0, 4.0],
      radius: 6.0,
      castShadow: true,
      shadowBias: 0.05,
      shadowSoftness: 1.2
    });

    // 3. Camera + Controller
    this.camera = this.gfx.createCamera();
    this.camCtrl = new CamController(this.input, new Vec3(0, 0, 0), this.camera);
    this.camCtrl.distance = 3.2;

    // 4. Cube & Ground Plane
    this.mesh = this.assets.getMesh("Models/cube.obj");
    this.zAxis = new Vec3(0, 0, 1);

    this.transform = this.gfx.createTransform3D();
    this.transform.setScale(0.75);
    this.material = this.gfx.createMaterial(litShader, {
      [Uniform.COLOR]: [0.6, 0.85, 0.6, 1.0],
      [Uniform.AMBIENT]: [0.1, 0.12, 0.15],
      [Uniform.SHININESS]: 32.0
    });

    this.floorTr = this.gfx.createTransform3D();
    this.floorTr.setPosition(0.0, 0.0, -0.45);
    this.floorTr.setScale(6.0, 6.0, 0.1);
    this.floorMat = this.gfx.createMaterial(litShader, {
      [Uniform.COLOR]: [0.35, 0.38, 0.42, 1.0],
      [Uniform.AMBIENT]: [0.05, 0.06, 0.08],
      [Uniform.SHININESS]: 24.0
    });
  }

  start() {
    this.gfx.loop((dt) => {
      this.camCtrl.update(dt);

      this.shadow1D.clear();
      this.shadow1D.submitBox(this.transform.getModelMatrix(), 0.5, 0.5);

      this.debug.drawAxes(0, 0, 0, 1.5);
      this.debug.drawLightGizmo(this.fillLight);

      this.transform.rotate(dt * 1.5, this.zAxis);

      this.gfx.submit(this.mesh, this.floorMat, this.floorTr.getModelMatrix());
      this.gfx.submit(this.mesh, this.material, this.transform.getModelMatrix());
    }, this.camera);
  }

  destroy() {
    this.assets.destroy();
    this.gfx.destroy();
  }
}

const app = new Main("#gl-canvas");
window.app = app;

await app.init();
app.start();
