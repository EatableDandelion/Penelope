import { Mat44 } from '../core/Math/Mat.js';
import { Transform } from './Transform.js';
import { CameraOrigin, Z_UP, UP_VECTOR } from '../core/Constants.js';

export const ProjectionType = Object.freeze({
  PERSPECTIVE:  1,
  ORTHOGRAPHIC: 2
});


export class Camera 
{
  constructor(screenX = 0, screenY = 0, width = 800, height = 600) 
  {
    this.transform = new Transform();

    // Camera position in the screen
    this.screenX = screenX;
    this.screenY = screenY;
    this.width = width;
    this.height = height;
    this.pixelRatio = 1.0; //Ratio between physical device and canvas

    this.clearColor = new Float32Array([0.1, 0.1, 0.12, 1.0]);

    // Projection settings
    this.projectionType = ProjectionType.PERSPECTIVE;
    this.fovDeg = 45.0;
    this.near = 0.1;
    this.far = 1000.0;
    this.orthoZoom = 5.0;

    //Matrices
    this.viewMatrix = Mat44.identity();
    this.projMatrix = Mat44.identity();
    this.viewProjMatrix = Mat44.identity();

    this.projDirty = true;
    this.viewDirty = true;

    this.invViewProj = Mat44.identity();
    this.nearPt = new Float32Array(3);
    this.farPt = new Float32Array(3);
    this.rayOut = { origin: new Float32Array(3), direction: new Float32Array(3)};
    this.screenOut = { x: 0, y: 0, ndcZ: 0, visible: false};
  }

  setViewport(screenX, screenY, width, height, pixelRatio = this.pixelRatio) 
  {
    if(this.screenX === screenX && this.screenY === screenY &&
      this.width === width && this.height === height &&
      this.pixelRatio === pixelRatio) 
    {
      return;
    }

    this.screenX = screenX;
    this.screenY = screenY;
    this.width = width;
    this.height = height;
    this.pixelRatio = pixelRatio;
    this.projDirty = true;
    this.viewDirty = true;
  }

  setPerspective(fovDeg = this.fovDeg, near = this.near, far = this.far) 
  {
    this.projectionType = ProjectionType.PERSPECTIVE;
    this.fovDeg = fovDeg;
    this.near = near;
    this.far = far;
    this.projDirty = true;
  }

  setOrthographic(orthoZoom = this.orthoZoom, near = this.near, far = this.far) 
  {
    this.projectionType = ProjectionType.ORTHOGRAPHIC;
    this.orthoZoom = orthoZoom;
    this.near = near;
    this.far = far;
    this.projDirty = true;
  }

  lookAt(eye, target, up = null) 
  {

    const ex = eye.x ?? eye[0];
    const ey = eye.y ?? eye[1];
    const ez = eye.z ?? eye[2];

    const tx = target.x ?? target[0];
    const ty = target.y ?? target[1];
    const tz = target.z ?? target[2];

    let ux = up ? (up.x ?? up[0]) : UP_VECTOR[0];
    let uy = up ? (up.y ?? up[1]) : UP_VECTOR[1];
    let uz = up ? (up.z ?? up[2]) : UP_VECTOR[2];

    this.transform.setPosition(ex, ey, ez);

    let fx = tx - ex;
    let fy = ty - ey;
    let fz = tz - ez;

    let f_norm = Math.sqrt(fx*fx + fy*fy + fz*fz);

    if(f_norm < 1e-6)
    {
      fx = 1.0;
      fy = 0.0;
      fz = 0.0;
    }
    else
    {
      fx /= f_norm;
      fy /= f_norm;
      fz /= f_norm;
    }

    let rx =  fy * uz - fz * uy;  
    let ry = -fx * uz + fz * ux;  
    let rz =  fx * uy - fy * ux;  
    let r_norm = Math.sqrt(rx*rx + ry*ry + rz*rz); 
   
    if(r_norm < 1e-6)
    {
      if(Z_UP)
      {
        rx = -fz;  
        ry = 0.0;  
        rz = fx;  
        r_norm = Math.sqrt(rx*rx + rz*rz);
      }
      else
      {
        rx = fy;  
        ry = -fx;  
        rz = 0.0;  
        r_norm = Math.sqrt(rx*rx + ry*ry);
      }
    }

    rx /= r_norm;
    ry /= r_norm;
    rz /= r_norm;

    ux =  ry * fz - rz * fy;  
    uy = -rx * fz + rz * fx;  
    uz =  rx * fy - ry * fx;

    const r_e = rx*ex + ry*ey + rz*ez;
    const u_e = ux*ex + uy*ey + uz*ez;
    const f_e = fx*ex + fy*ey + fz*ez;

    this.viewMatrix.values.set([rx,   ux,  -fx,  0,
                                ry,   uy,  -fy,  0,
                                rz,   uz,  -fz,  0,
                               -r_e, -u_e, f_e,  1]);
    this.viewDirty = false;
    this.transform.dirty = false;
    this.getProjectionMatrix().multiply(this.viewMatrix, this.viewProjMatrix);
  }

  updateProjection() 
  {
    const aspect = this.height > 0 ? (this.width / this.height) : 1.0;
    if(this.projectionType === ProjectionType.PERSPECTIVE)
    {
      Mat44.perspective(this.fovDeg, aspect, this.near, this.far, this.projMatrix);
    }
    else
    {
      const halfH = this.orthoZoom;
      const halfW = halfH * aspect;
      Mat44.orthographic(-halfW, halfW, -halfH, halfH, this.near, this.far, this.projMatrix);
    }
    this.projDirty = false;
  }

  getViewMatrix() 
  {
    if(this.viewDirty || this.transform.dirty)
    {
      this.transform.getModelMatrix().getInverse(this.viewMatrix);
      this.viewDirty = false;
    } 
    return this.viewMatrix;
  }

  getProjectionMatrix() 
  {
    if (this.projDirty) 
    {
      this.updateProjection();
    }
    return this.projMatrix;
  }

  getViewProjectionMatrix() 
  {
    const needsUpdate = this.projDirty || this.viewDirty || this.transform.dirty;
    if(needsUpdate)
    {
      this.getProjectionMatrix().multiply(this.getViewMatrix(), this.viewProjMatrix);
    }
    return this.viewProjMatrix;
  }

  get x() {return this.transform.position.x;}

  set x(v)
  {
    if(this.transform.position.x !== v)
    {
      this.transform.position.x = v;
      this.viewDirty = true;
    }
  }

  get y() {return this.transform.position.y;}

  set y(v)
  {
    if(this.transform.position.y !== v)
    {
      this.transform.position.y = v;
      this.viewDirty = true;
    }
  }

  get z() {return this.transform.position.z;}

  set z(v)
  {
    if(this.transform.position.z !== v)
    {
      this.transform.position.z = v;
      this.viewDirty = true;
    }
  }

  unprojectNDC(ndcX, ndcY, ndcZ, invM, out3)
  {
    const x = invM[0] * ndcX + invM[4] * ndcY + invM[8]  * ndcZ + invM[12];
    const y = invM[1] * ndcX + invM[5] * ndcY + invM[9]  * ndcZ + invM[13];
    const z = invM[2] * ndcX + invM[6] * ndcY + invM[10] * ndcZ + invM[14];
    const w = invM[3] * ndcX + invM[7] * ndcY + invM[11] * ndcZ + invM[15];

    const invW = Math.abs(w) > 1e-7 ? (1.0 / w) : 1.0;
    out3[0] = x * invW;
    out3[1] = y * invW;
    out3[2] = z * invW;
  }

  screenToWorld(xScreen, yScreen, canvasHeightPx = this.screenY + this.height, out = this.rayOut)
  {
    if (this.width <= 0 || this.height <= 0) return out;

    const px = xScreen * this.pixelRatio;
    const py = canvasHeightPx - (yScreen * this.pixelRatio);

    const ndcX = ((px - this.screenX) / this.width)  * 2.0 - 1.0;
    const ndcY = ((py - this.screenY) / this.height) * 2.0 - 1.0;

    this.getViewProjectionMatrix().getInverse(this.invViewProj);
    const invM = this.invViewProj.values;

    this.unprojectNDC(ndcX, ndcY, -1.0, invM, this.nearPt);
    this.unprojectNDC(ndcX, ndcY,  1.0, invM, this.farPt);

    out.origin[0] = this.nearPt[0];
    out.origin[1] = this.nearPt[1];
    out.origin[2] = this.nearPt[2];

    const dx = this.farPt[0] - this.nearPt[0];
    const dy = this.farPt[1] - this.nearPt[1];
    const dz = this.farPt[2] - this.nearPt[2];
    const len = Math.hypot(dx, dy, dz);

    if (len > 1e-7)
    {
      out.direction[0] = dx / len;
      out.direction[1] = dy / len;
      out.direction[2] = dz / len;
    }
    else
    {
      out.direction[0] = 0.0;
      out.direction[1] = 0.0;
      out.direction[2] = -1.0;
    }

    return out;
  }

  worldToScreen(x, y, z, canvasHeightPx = this.screenY + this.height, out = this.screenOut)
  {
    const m = this.getViewProjectionMatrix().values;

    const cx = m[0] * x + m[4] * y + m[8]  * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9]  * z + m[13];
    const cz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];

    if (cw <= 1e-6)
    {
      out.visible = false;
      return out;
    }

    const invW = 1.0 / cw;
    const ndcX = cx * invW;
    const ndcY = cy * invW;
    const ndcZ = cz * invW;

    const px = this.screenX + (ndcX * 0.5 + 0.5) * this.width;
    const py = this.screenY + (ndcY * 0.5 + 0.5) * this.height;

    const invDPR = this.pixelRatio > 0 ? (1.0 / this.pixelRatio) : 1.0;
    out.x = px * invDPR;
    out.y = (canvasHeightPx - py) * invDPR;
    out.ndcZ = ndcZ;
    out.visible = (ndcX >= -1.0 && ndcX <= 1.0 &&
      ndcY >= -1.0 && ndcY <= 1.0 &&
      ndcZ >= -1.0 && ndcZ <= 1.0);

    return out;
  }

}

export class Camera2D extends Camera
{
  constructor(opts = {}, screenX = 0, screenY = 0, 
    width = 800, height = 600) 
  {
    super(screenX, screenY, width, height);
    super.projectionType = ProjectionType.ORTHOGRAPHIC;
    super.near = opts.near ?? -100.0;
    super.far = opts.far ?? 100.0;

    this.zoom = opts.zoom ?? 1.0;
    this.origin = opts.origin ?? CameraOrigin.CENTER;
    this.transform.setPosition(opts.x ?? 0, opts.y ?? 0, 10.0);

    if(opts.clearColor)
      this.clearColor = new Float32Array(opts.clearColor);
  }

  setPosition(x, y)
  {
    super.x = x;
    super.y = y;
    return this;
  }

  getZoom() 
  {
    return this.zoom;
  }

  setZoom(z)
  {
    if(z > 1e-6 && z !== this.zoom)
    {
      this.zoom = z;
      this.projDirty = true;
    }
    return this;
  }

  setOrigin(origin)
  {
    this.origin = origin;
    this.viewDirty = true;
    return this;
  }

  updateProjection()
  {
    const cssH = this.height / (this.pixelRatio || 1.0);
    this.orthoZoom = (cssH * 0.5) / this.zoom;
    super.updateProjection();
  }

  getViewMatrix()
  {
    if (this.viewDirty || this.transform.dirty || this.projDirty)
    {
      const cssW = this.width / (this.pixelRatio || 1.0);
      const cssH = this.height / (this.pixelRatio || 1.0);
      const halfW = (cssW * 0.5) / this.zoom;
      const halfH = (cssH * 0.5) / this.zoom;

      const px = this.transform.position.x;
      const py = this.transform.position.y;
      const cx = this.origin === CameraOrigin.BOTTOM_LEFT ? (px + halfW) : px;
      const cy = this.origin === CameraOrigin.BOTTOM_LEFT ? (py + halfH) : py;

      const m = this.viewMatrix.values;

      m[0] = 1.0; m[4] = 0.0; m[8]  = 0.0; m[12] = -cx;
      m[1] = 0.0; m[5] = 1.0; m[9]  = 0.0; m[13] = -cy;
      m[2] = 0.0; m[6] = 0.0; m[10] = 1.0; m[14] = -10.0;
      m[3] = 0.0; m[7] = 0.0; m[11] = 0.0; m[15] = 1.0;
    
      this.viewDirty = false;
      this.transform.dirty = false;
    }
    return this.viewMatrix;
  }

  screenToWorld2D(mX, mY, out)
  {
    const ray = super.screenToWorld(mX, mY);
    out[0] = ray.origin[0];
    out[1] = ray.origin[1];
    return out;
  }

}

