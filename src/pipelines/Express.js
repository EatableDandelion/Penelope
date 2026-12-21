import { PassID, UniformType } from "../render/Material.js";
import { Geometry2D } from "../render/Geometry2D.js";
import { LightType } from "../render/Light.js";
import { CamController } from "../render/CamController.js";
import { Vec3 } from "../core/Math/Vec.js";
import { Uniform } from "../core/Constants.js";

const UNLIT_VS = `#version 300 es
#include "GlobalUBO"
layout(location = 0) in vec3 a_pos;
uniform mat4 u_model;
void main() {
  gl_Position = u_viewProj * u_model * vec4(a_pos, 1.0);
}`;

const UNLIT_FS = `#version 300 es
precision highp float;
uniform vec4 u_color;
out vec4 fragColor;
void main() {
  fragColor = u_color;
}`;

const LIT_VS = `#version 300 es
#include "GlobalUBO"
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
uniform mat4 u_model;
out vec3 v_worldPos;
out vec3 v_worldNormal;
void main() {
  vec4 wp = u_model * vec4(a_pos, 1.0);
  v_worldPos = wp.xyz;
  v_worldNormal = normalize(mat3(u_model) * a_normal);
  gl_Position = u_viewProj * wp;
}`;

const LIT_FS = `#version 300 es
precision highp float;
#include "GlobalUBO"
#include "Lighting"

in vec3 v_worldPos;
in vec3 v_worldNormal;

uniform vec4 u_color;
uniform vec3 u_ambient;
uniform float u_shininess;

out vec4 fragColor;

void main() {
  vec3 N = normalize(v_worldNormal);
  vec3 V = normalize(u_cameraPos.xyz - v_worldPos);
  vec3 lit = computeLighting(v_worldPos, N, V, u_color.rgb, u_shininess, u_ambient, vec2(0.0), mat3(1.0));
  fragColor = vec4(lit, u_color.a);
}`;

const Z_AXIS = new Vec3(0, 0, 1);

/**
 * Lightweight scene entity created by gfx.addCube / addQuad / addCircle / addMesh.
 */
export class QuickEntity {
  constructor(gfx, mesh, material, opts = {}) {
    this.gfx = gfx;
    this.mesh = mesh;
    this.material = material;
    this.transform = gfx.createTransform3D();
    this.visible = opts.visible !== false;

    this._pos = new Float32Array(3);
    this._color = new Float32Array(opts.color ?? [0.85, 0.85, 0.9, 1.0]);
    this.material.setUniform(Uniform.COLOR, this._color);

    if (opts.pos) this.setPosition(opts.pos[0], opts.pos[1], opts.pos[2] ?? 0);
    if (opts.scale !== undefined) {
      if (Array.isArray(opts.scale)) this.transform.setScale(...opts.scale);
      else this.transform.setScale(opts.scale);
    }
    if (opts.rotZ !== undefined) {
      this.transform.setRotation(opts.rotZ, Z_AXIS);
    }
  }

  get x() { return this._pos[0]; }
  set x(v) { this._pos[0] = v; this.transform.setPosition(this._pos[0], this._pos[1], this._pos[2]); }

  get y() { return this._pos[1]; }
  set y(v) { this._pos[1] = v; this.transform.setPosition(this._pos[0], this._pos[1], this._pos[2]); }

  get z() { return this._pos[2]; }
  set z(v) { this._pos[2] = v; this.transform.setPosition(this._pos[0], this._pos[1], this._pos[2]); }

  setPosition(x, y, z = this._pos[2]) {
    this._pos[0] = x;
    this._pos[1] = y;
    this._pos[2] = z;
    this.transform.setPosition(x, y, z);
    return this;
  }

  setScale(sx, sy = sx, sz = sx) {
    this.transform.setScale(sx, sy, sz);
    return this;
  }

  rotateZ(rad, local = true) {
    this.transform.rotate(rad, Z_AXIS, local);
    return this;
  }

  rotate(rad, axis, local = true) {
    this.transform.rotate(rad, axis, local);
    return this;
  }

  get color() { return this._color; }
  set color(rgba) {
    this._color[0] = rgba[0];
    this._color[1] = rgba[1];
    this._color[2] = rgba[2];
    this._color[3] = rgba[3] ?? 1.0;
    this.material.setUniform(Uniform.COLOR, this._color);
  }

  destroy() {
    this.material.destroy();
    const list = this.gfx._expressEntities;
    if (list) {
      const idx = list.indexOf(this);
      if (idx !== -1) list.splice(idx, 1);
    }
  }
}

function buildUnitCube(gfx) {
  const h = 0.5;
  const p = new Float32Array([
    // +Z top
    -h,-h, h,  h,-h, h,  h, h, h, -h, h, h,
    // -Z bottom
    -h, h,-h,  h, h,-h,  h,-h,-h, -h,-h,-h,
    // +X right
     h,-h,-h,  h, h,-h,  h, h, h,  h,-h, h,
    // -X left
    -h, h,-h, -h,-h,-h, -h,-h, h, -h, h, h,
    // +Y back
     h, h,-h, -h, h,-h, -h, h, h,  h, h, h,
    // -Y front
    -h,-h,-h,  h,-h,-h,  h,-h, h, -h,-h, h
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

/**
 * Installs Express Mode properties and helpers onto a Penelope instance.
 */
export function installExpressMode(gfx) {
  const shaderCache = {};
  const meshCache = {};
  gfx._expressEntities = [];

  gfx.shaders = {
    get unlit() {
      return (shaderCache.unlit ??= gfx.createShader(UNLIT_VS, UNLIT_FS));
    },
    get lit() {
      return (shaderCache.lit ??= gfx.createShader(LIT_VS, LIT_FS));
    }
  };

  gfx.primitives = {
    get quad() {
      return (meshCache.quad ??= Geometry2D.createQuad(gfx, 1.0, 1.0));
    },
    get circle() {
      return (meshCache.circle ??= Geometry2D.createCircle(gfx, 0.5, 32));
    },
    get cube() {
      return (meshCache.cube ??= buildUnitCube(gfx));
    }
  };

  gfx.addMesh = (mesh, opts = {}) => {
    const lit = opts.lit !== false;
    const shader = opts.shader ?? (lit ? gfx.shaders.lit : gfx.shaders.unlit);
    const mat = gfx.createMaterial(shader, opts.passID ?? PassID.OPAQUE);
    mat.addUniform(UniformType.VEC4, Uniform.COLOR, new Float32Array(opts.color ?? [0.85, 0.85, 0.9, 1.0]));
    if (lit && !opts.shader) {
      mat.addUniform(UniformType.VEC3, Uniform.AMBIENT, new Float32Array(opts.ambient ?? [0.12, 0.14, 0.18]));
      mat.addUniform(UniformType.FLOAT, Uniform.SHININESS, opts.shininess ?? 32.0);
    }
    const entity = new QuickEntity(gfx, mesh, mat, opts);
    gfx._expressEntities.push(entity);
    return entity;
  };

  gfx.addCube = (opts = {}) => gfx.addMesh(gfx.primitives.cube, opts);
  gfx.addQuad = (opts = {}) => gfx.addMesh(gfx.primitives.quad, opts);
  gfx.addCircle = (opts = {}) => gfx.addMesh(gfx.primitives.circle, opts);

  gfx.submitEntities = () => {
    for (const e of gfx._expressEntities) {
      if (e.visible) {
        gfx.submit(e.mesh, e.material, e.transform);
      }
    }
  };

  gfx.run = (onUpdate = null, { camera = null, orbit = true, defaultLight = true } = {}) => {
    if (!camera) {
      camera = gfx.createCamera();
      camera.lookAt(new Vec3(0, -4.5, 3.0), new Vec3(0, 0, 0));
    }
    const input = gfx.input ?? gfx.createInput();
    const ctrl = orbit ? new CamController(input, new Vec3(0, 0, 0), camera) : null;

    if (defaultLight && gfx.renderer.lights.length === 0) {
      gfx.addDirectionalLight({ direction: [0.5, 0.8, -0.7], color: [1.0, 0.97, 0.92, 1.2] });
    }

    gfx.loop((dt, t, vp) => {
      if (ctrl) ctrl.update(dt);
      if (onUpdate) onUpdate(dt, t, vp);
      gfx.submitEntities();
    }, camera);

    return { camera, input, ctrl };
  };

  // Hook into destroy() so built-in shaders, primitives, and QuickEntities clean up automatically
  const origDestroy = gfx.destroy.bind(gfx);
  gfx.destroy = () => {
    for (const e of gfx._expressEntities.slice()) e.destroy();
    for (const m of Object.values(meshCache)) m.destroy();
    for (const s of Object.values(shaderCache)) s.destroy();
    origDestroy();
  };
}
