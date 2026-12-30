import {
  App, Color, CamController, KeyCode, Geometry2D,
  CameraOrigin, PassID, ShaderID, UP_VECTOR
} from "penelope";
import { Vec3 } from "../../src/core/Math/Vec.js";

function createUnitCube(gfx)
{
  const p = new Float32Array([
    // +Z (top)
    -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
    // -Z (bottom)
    -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,  0.5,-0.5,-0.5, -0.5,-0.5,-0.5,
    // +X (front)
     0.5,-0.5,-0.5,  0.5, 0.5,-0.5,  0.5, 0.5, 0.5,  0.5,-0.5, 0.5,
    // -X (back)
    -0.5, 0.5,-0.5, -0.5,-0.5,-0.5, -0.5,-0.5, 0.5, -0.5, 0.5, 0.5,
    // +Y (left)
     0.5, 0.5,-0.5, -0.5, 0.5,-0.5, -0.5, 0.5, 0.5,  0.5, 0.5, 0.5,
    // -Y (right)
    -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5,-0.5, 0.5, -0.5,-0.5, 0.5
  ]);
  const n = new Float32Array([
     0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
     0, 0,-1,  0, 0,-1,  0, 0,-1,  0, 0,-1,
     1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
     0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
     0,-1, 0,  0,-1, 0,  0,-1, 0,  0,-1, 0
  ]);
  const idx = new Uint32Array([
     0, 1, 2,  0, 2, 3,
     4, 5, 6,  4, 6, 7,
     8, 9,10,  8,10,11,
    12,13,14, 12,14,15,
    16,17,18, 16,18,19,
    20,21,22, 20,22,23
  ]);
  const mesh = gfx.createMesh();
  mesh.uploadPositions(p);
  mesh.uploadNormals(n);
  mesh.uploadIndices(idx);
  return mesh;
}

export class MySim3D extends App
{
  constructor(canvasSelector = "#gl-canvas")
  {
    super(canvasSelector, false);

    this.hudCam = this.gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT });
    this.bloom = this.gfx.createBloomPass({ threshold: 1.0, intensity: 0.8 });

    this.gfx.setRenderLayer([
      { passes: [PassID.OPAQUE, PassID.TRANSPARENT], camera: this.camera, postProcess: true },
      { passes: [PassID.HUD], camera: this.hudCam, postProcess: false }
    ]);

    this.camCtrl = new CamController(this.input, new Vec3(0, 0, 0), this.camera);
    this.camCtrl.distance = 6.0;

    // 1. Parameters
    this.stiffness = 6.0;
    this.damping = 0.08;
    this.paused = false;

    // 2. State
    this.x = 1.8;
    this.y = 0.0;
    this.z = 0.7;
    this.vx = 0.0;
    this.vy = 1.7;
    this.vz = 0.0;
    this._rotAxis = new Vec3(...UP_VECTOR);
  }

  async init()
  {
    await this.assets.loadAll({
      shaders: [
        ShaderID.LIT, ShaderID.UNLIT, ShaderID.DEBUG,
        ShaderID.LINE_INSTANCED, ShaderID.TEXT_INSTANCED, ShaderID.UI_ROUNDED
      ]
    });

    this.gfx.addDirectionalLight({
      direction: [0.5, 0.8, -0.6],
      color: [1.0, 0.95, 0.9, 1.2]
    });

    this.debug = this.gfx.createDebugDraw(this.assets.getShader(ShaderID.DEBUG));
    this.debug.material.passID = PassID.OPAQUE;
    this.gfx.createUI();

    // 3D Scene Objects
    this.floorMesh = Geometry2D.createQuad(this.gfx, 8.0, 8.0);
    this.floorMat  = this.gfx.createLitMaterial({ color: Color.fromHex("#334155") });
    this.floorTr   = this.gfx.createTransform3D().setPosition(0, 0, -1.5);

    this.gridMesh  = Geometry2D.createGrid(this.gfx, 8.0, 8.0, 1.0, 1.0);
    this.gridMat   = this.gfx.createUnlitMaterial({ color: [0.4, 0.52, 0.7, 0.5], pass: PassID.TRANSPARENT });
    this.gridTr    = this.gfx.createTransform3D().setPosition(0, 0, -1.495);

    this.cubeMesh = createUnitCube(this.gfx);
    this.massMat  = this.gfx.createLitMaterial({ color: [0.25, 1.5, 2.0, 1.0] });
    this.massTr   = this.gfx.createTransform3D().setScale(0.45);

    // Bottom-left Telemetry Plot
    this.plot = this.gfx.createPlot2D({
      x: 72, y: 46, width: 380, height: 165,
      title: "3D Telemetry",
      xTitle: "Time (s)",
      yTitle: "Meters",
      xWindow: 15.0
    });
    this.plot.setYRange(-2.5, 2.8);
    this.curveR = this.plot.addCurve("Radius", Color.CYAN, 900);
    this.curveZ = this.plot.addCurve("Height Z", Color.ORANGE, 900);

    // Seed initial t=0 point so the plot renders immediately
    this.reset();
  }

  reset()
  {
    this.time = 0.0;
    this.plot.clear();
    this.x = 1.8; this.y = 0.0; this.z = 0.7;
    this.vx = 0.0; this.vy = 1.7; this.vz = 0.0;
    this.curveR.addPoint(this.time, Math.hypot(this.x, this.y, this.z));
    this.curveZ.addPoint(this.time, this.z);
  }

  update(dt)
  {
    if (this.paused) return;

    const ax = -this.stiffness * this.x - this.damping * this.vx;
    const ay = -this.stiffness * this.y - this.damping * this.vy;
    const az = -this.stiffness * this.z - this.damping * this.vz;

    this.vx += ax * dt; this.vy += ay * dt; this.vz += az * dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;

    this.curveR.addPoint(this.time, Math.hypot(this.x, this.y, this.z));
    this.curveZ.addPoint(this.time, this.z);
  }

  render(alpha)
  {
    if (this.input.wasKeyPressed(KeyCode.Space)) this.paused = !this.paused;
    if (this.input.wasKeyPressed(KeyCode.KeyR)) this.reset();

    this.camCtrl.update(this.dt);

    this.massTr.setPosition(this.x, this.y, this.z).rotate(this.dt * 1.4, this._rotAxis);
    this.gfx.submit(this.floorMesh, this.floorMat, this.floorTr);
    this.gfx.submit(this.gridMesh, this.gridMat, this.gridTr);
    this.gfx.submit(this.cubeMesh, this.massMat, this.massTr);

    this.debug.drawAxes(0, 0, -1.49, 1.0);
    this.debug.drawLine(0, 0, 0, this.x, this.y, this.z, 1.0, 0.85, 0.25, 1.0);

    // Pure-WebGL2 HUD Widgets + Plot
    const h = this.gfx.canvas.clientHeight;
    this.stiffness = this.gfx.addSlider(145, h - 55, 190, 14, 1.0, 15.0, this.stiffness, 0.5, 7, false, "Stiffness k");
    this.damping   = this.gfx.addSlider(145, h - 115, 190, 14, 0.0, 0.8, this.damping, 0.02, 7, false, "Damping c");
    if (this.gfx.addButton(145, h - 170, 190, 34, 8, "Reset (R)")) this.reset();

    this.plot.render();
  }
}

