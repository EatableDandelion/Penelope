
import { Vec3 } from '../core/Math/Vec.js'
import { KeyCode, MouseButton } from "../core/Input.js"
import { ProjectionType } from "./Camera.js"
import { Z_UP } from "../core/Constants.js"

const DEG2RAD = Math.PI / 180.0;
const MIN_PITCH = -90.0 * DEG2RAD;
const MAX_PITCH = 90.0 * DEG2RAD;

export const AxisView = Object.freeze({
                                        XY:  0,
                                        YZ:  1,
                                        XZ:  2,
                                        ISO: 3
                                      });

export class CamController
{
  constructor(input, target, camera)
  {
    this.input = input;
    this.target = target;
    this.camera = camera;
    this.distance = 10.0; //distance to target
    this.zoomRate = 0.15;
    this.minDistance = 0.05;
    this.maxDistance = 5000.0;
    this.orbitSpeed = 0.005;

    this.targetOffset = new Vec3();
    this.focus = new Vec3();
    this.desiredFocus = new Vec3();
    this.panOffset = new Vec3();
    this.eye = new Vec3();
    this.forward = new Vec3();
    this.up = new Vec3();
    this.right = new Vec3();
    this.initialized = false;

    this.panButton = MouseButton.RIGHT;
    this.orbitButton = MouseButton.LEFT;
    this.enablePan = true;
    this.enableZoom = true;

    this.yaw = 0.0;
    this.pitch = 25.0*DEG2RAD;
    this.damping = 0.0;
  }

  update(dt = 1.0 / 60.0)
  {
    const inp = this.input;
    const shiftHeld = inp.isKeyDown(KeyCode.ShiftLeft);
    if(inp.wasMouseMoved())
    {
      const panActive = this.enablePan && (inp.isMouseDown(this.panButton)
                        || shiftHeld && inp.isMouseDown(this.orbitButton));

      const orbitActive = !panActive && (this.orbitButton === null ||
                                      inp.isMouseDown(this.orbitButton));

      if(panActive)
      {
        this.pan(inp.mdX, inp.mdY);
      }
      else if(orbitActive)
      {
        this.orbit(inp.mdX, inp.mdY);
      }
    }
    if(this.enableZoom && inp.wasWheelMoved())
    {
      this.zoom(inp.wheelY);
    }

    this.applyToCamera(dt);
  }

  autoscale(min, max, padding = 1.25)
  {
    const minX = min.x ?? min[0];
    const minY = min.y ?? min[1];
    const minZ = min.z ?? min[2];

    const maxX = max.x ?? max[0];
    const maxY = max.y ?? max[1];
    const maxZ = max.z ?? max[2];

    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);

    const dx = maxX - minX;
    const dy = maxY - minY;
    const dz = maxZ - minZ;

    const radius = Math.max(this.minDistance, 0.5 * Math.hypot(dx, dy, dz));

    const aspect = (this.camera.height > 0) ? (this.camera.width / this.camera.height) : 1.0;
    let dist = radius * padding;

    if (this.camera.projectionType === ProjectionType.ORTHOGRAPHIC)
    {
      const orthoHalfH = aspect < 1.0 ? (radius * padding) / aspect : (radius * padding);
      this.camera.setOrthographic(Math.max(this.minDistance, Math.min(this.maxDistance, orthoHalfH)));
    }
    else
    {
      const vHalfFov = Math.max(0.01, this.camera.fovDeg * DEG2RAD * 0.5);
      const hHalfFov = Math.atan(Math.tan(vHalfFov) * aspect);
      const limitingHalfFov = Math.min(vHalfFov, hHalfFov);
      dist = (radius * padding) / Math.sin(limitingHalfFov);
    }

    this.desiredFocus.set(cx, cy, cz);
    this.focusOn(this.desiredFocus, dist);
  }

  getFlatForward(out)
  {
     return Z_UP ? out.set(Math.cos(this.yaw), Math.sin(this.yaw), 0.0) :
                   out.set(Math.sin(this.yaw), 0.0, Math.cos(this.yaw));
  }

  getFlatRight(out)
  {
    return Z_UP ? out.set(Math.sin(this.yaw), -Math.cos(this.yaw), 0.0) :
                  out.set(Math.cos(this.yaw), 0.0, -Math.sin(this.yaw));
  }

  saveState(out = {})
  {
    out.yaw = this.yaw;
    out.pitch = this.pitch;
    out.distance = this.distance;
    out.panX = this.panOffset.x;
    out.panY = this.panOffset.y;
    out.panZ = this.panOffset.z;
    out.orthoZoom = this.camera.orthoZoom;
    return out;
  }

  loadState(state)
  {
    this.yaw = state.yaw;
    this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, state.pitch));
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, state.distance));
    this.panOffset.set(state.panX || 0.0, state.panY || 0.0, state.panZ || 0.0);

    if (state.orthoZoom !== undefined)
    {
      this.camera.setOrthographic(state.orthoZoom);
    }

    this.initialized = false;
    this.applyToCamera(0.0);
  }


  orbit(dx, dy)
  {
    this.yaw -= dx * this.orbitSpeed;
    this.pitch += dy * this.orbitSpeed;
    this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch));
  }

  zoom(amt)
  {
    const factor = amt < 0 ? 1.0-this.zoomRate : 1.0+this.zoomRate;
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, factor*this.distance));

    if(this.camera.projectionType === ProjectionType.ORTHOGRAPHIC)
    {
      this.camera.setOrthographic(Math.max(this.minDistance, 
                                  Math.min(this.maxDistance,
                                  this.camera.orthoZoom * factor)));
    }
  }

  pan(dx0, dy0)
  {
    this.computeBasis();

    const dpr = this.camera.pixelRatio || 1.0;
    const viewportH = Math.max(1, this.camera.height || 1);
    let worldHeight = 0.0;
    
    if(this.camera.projectionType === ProjectionType.ORTHOGRAPHIC)
    {
      worldHeight = 2.0*this.camera.orthoZoom;
    }
    else
    {
      const fovRad = this.camera.fovDeg * DEG2RAD;
      worldHeight = 2.0*this.distance*Math.tan(fovRad*0.5);
    }
    const scale = (worldHeight / viewportH) * dpr;

    const dx = -dx0 * scale;
    const dy = dy0 * scale;

    this.panOffset.x += this.right.x*dx + this.up.x*dy;
    this.panOffset.y += this.right.y*dx + this.up.y*dy;
    this.panOffset.z += this.right.z*dx + this.up.z*dy;
  }

  focusOn(target, distance = this.distance)
  {
    if(this.target.position)
    {
      this.target.position.copyFrom(target);
    }
    else
    {
      this.target.copyFrom(target);
    }

    this.panOffset.reset();
    this.distance = Math.max(this.minDistance, Math.min(this.maxDistance, distance));
    this.initialized = false;
    this.applyToCamera(0.0);
  }

  setAxisView(view)
  {
    switch(view)
    {
      case AxisView.XY:
        this.yaw = 90.0 * DEG2RAD;
        this.pitch = MAX_PITCH;
        break;
      case AxisView.YZ:
        this.yaw = 180.0 * DEG2RAD;
        this.pitch = 0.0;
        break;
      case AxisView.XZ:
        this.yaw = -90.0 * DEG2RAD;
        this.pitch = 0;
        break;    
      case AxisView.ISO:
      default:
        this.yaw = -135.0 * DEG2RAD;
        this.pitch = 35.264 * DEG2RAD;
        break;    
    }
    this.initialized = false;
    this.applyToCamera(0.0);
  }

  applyToCamera(dt = 1.0/60.0)
  {
    const target = this.target.position ? this.target.position:this.target;
   
    this.desiredFocus.set(target.x + this.targetOffset.x + this.panOffset.x,
                          target.y + this.targetOffset.y + this.panOffset.y,
                          target.z + this.targetOffset.z + this.panOffset.z);

    if(!this.initialized || this.damping <= 0.0)
    {
      this.focus.copyFrom(this.desiredFocus);
      this.initialized = true;
    }
    else
    {
      const alpha = 1.0 - Math.exp(-this.damping * dt);
      this.focus.x += (this.desiredFocus.x - this.focus.x)*alpha;
      this.focus.y += (this.desiredFocus.y - this.focus.y)*alpha;
      this.focus.z += (this.desiredFocus.z - this.focus.z)*alpha;
    }

    this.computeBasis();

    this.eye.set(this.focus.x - this.distance*this.forward.get(0),
                 this.focus.y - this.distance*this.forward.get(1),
                 this.focus.z - this.distance*this.forward.get(2));

    this.camera.lookAt(this.eye, this.focus, this.up); 
  }

  computeBasis()
  {

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);

    if(Z_UP)
    {
      this.forward.set(cp*cy, cp*sy, -sp);
      this.right.set(sy, -cy, 0.0);
      this.up.set(sp * cy, sp * sy, cp);
    }
    else
    {
      this.forward.set(cp*sy, -sp, cp*cy);
      this.right.set(cy, 0.0, -sy);
      this.up.set(sp * sy, cp, sp * cy);
    }
  }
}
