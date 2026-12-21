
import { Complex, Quaternion } from '../core/Math/Quaternion.js'
import { Vec2, Vec3 } from '../core/Math/Vec.js'
import { Mat44 } from '../core/Math/Mat.js'

export class Transform
{
  constructor()
  {
    this.position = new Vec3();
    this.rotation = Quaternion.identity();
    this.scale = new Vec3(1,1,1);
    this.model = Mat44.identity();
    this.dirty = true;
    this.temp = new Vec3();
    this.dq = new Quaternion();
  }

  getPosition()
  {
    return this.position;
  }

  setPosition(x, y, z)
  {
    this.position.x = x;  
    this.position.y = y;  
    this.position.z = z;  
    this.dirty = true;
    return this;
  }

  translate(x, y, z, local = false)
  {
    if(local)
    {
      this.temp.set(x, y, z);
      this.rotation.rotateVectorTo(this.temp, this.temp);
      this.translate(this.temp.x, this.temp.y, this.temp.z);
      return this;
    }
    this.position.x += x;  
    this.position.y += y;  
    this.position.z += z;  
    this.dirty = true;
    return this;
  }

  setRotation(angleRadOrQuat, axis)
  {
    if(axis === undefined)
    {
      this.rotation.copyFrom(angleRadOrQuat);
    }
    else
    {
      this.rotation = Quaternion.fromAxisAngle(angleRadOrQuat, axis, this.rotation);
    }
    this.dirty = true;
    return this;
  }

  rotate(angleRad, axis, local = true)
  {
    this.dq = Quaternion.fromAxisAngle(angleRad, axis, this.dq);
    if(local)
    {
      this.rotation.multiplyTo(this.dq);
    }
    else
    {
      this.rotation.copyFrom(this.dq.multiplyTo(this.rotation));
    }
    this.rotation.normalize();
    this.dirty = true;
    return this;
  }

  setScale(sx, sy = sx, sz = sx)
  {
    this.scale.x = sx;
    this.scale.y = sy;
    this.scale.z = sz;
    this.dirty = true;
    return this;
  }

  updateModel() 
  {
    const m = this.model.values;
    const q = this.rotation;
    const x = q.x, y = q.y, z = q.z, w = q.w;

    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;

    const sx = this.scale.x;
    const sy = this.scale.y;
    const sz = this.scale.z;

    // Column 0 (X basis * sx)
    m[0] = (1.0 - (yy + zz)) * sx;
    m[1] = (xy + wz) * sx;
    m[2] = (xz - wy) * sx;
    m[3] = 0.0;

    // Column 1 (Y basis * sy)
    m[4] = (xy - wz) * sy;
    m[5] = (1.0 - (xx + zz)) * sy;
    m[6] = (yz + wx) * sy;
    m[7] = 0.0;

    // Column 2 (Z basis * sz)
    m[8]  = (xz + wy) * sz;
    m[9]  = (yz - wx) * sz;
    m[10] = (1.0 - (xx + yy)) * sz;
    m[11] = 0.0;

    // Column 3 (Translation)
    m[12] = this.position.x;
    m[13] = this.position.y;
    m[14] = this.position.z;
    m[15] = 1.0;

    this.dirty = false;
  }

  getModelMatrix()
  {
    if(this.dirty)
    {
      this.updateModel();
    }
    return this.model;
  }

  getForward(out = null)
  {
    let res = out || new Vec3();
    res.set(1,0,0);
    return this.rotation.rotateVectorTo(res, res);
  }

  getLeft(out = null)
  {
    let res = out || new Vec3();
    res.set(0,1,0);
    return this.rotation.rotateVectorTo(res, res);
  }

  getUp(out = null)
  {
    let res = out || new Vec3();
    res.set(0,0,1);
    return this.rotation.rotateVectorTo(res, res);
  }
}

export class Transform2D
{
  constructor()
  {
    this.position = new Vec3();
    this.rotation = Complex.identity();
    this.scale = new Vec2(1,1);
    this.model = Mat44.identity();
    this.dirty = true;
    this.temp = new Vec2();
    this.dq = new Complex();
  }

  setPosition(x, y, z = this.position.z)
  {
    this.position.x = x;  
    this.position.y = y;  
    this.position.z = z;  
    this.dirty = true;
    return this;
  }

  translate(x, y, local = false)
  {
    if(local)
    {
      this.temp.set(x, y);
      this.rotation.rotateVectorTo(this.temp, this.temp);
      this.translate(this.temp.x, this.temp.y);
      return this;
    }
    this.position.x += x;  
    this.position.y += y;  
    this.dirty = true;
    return this;
  }

  setRotation(angleRad)
  {
    if(typeof angleRad !== 'number')
    {
      this.rotation.copyFrom(angleRad);
    }
    else
    {
      this.rotation = Complex.fromAngle(angleRad, this.rotation);
    }
    this.dirty = true;
    return this;
  }

  rotate(angleRad, local = true)
  {
    this.dq = Complex.fromAngle(angleRad, this.dq);
    this.rotation.multiplyTo(this.dq);
    this.rotation.normalize();
    this.dirty = true;
    return this;
  }

  setScale(sx, sy = sx)
  {
    this.scale.x = sx;
    this.scale.y = sy;
    this.dirty = true;
    return this;
  }

  updateModel() 
  {
    const m = this.model.values;
    const c = this.rotation.r;
    const s = this.rotation.i;

    m[0] = c*this.scale.x;
    m[1] = s*this.scale.x;

    m[4] = -s*this.scale.y;
    m[5] = c*this.scale.y;

    m[12] = this.position.x;
    m[13] = this.position.y;
    m[14] = this.position.z;

    this.dirty = false;
  }

  getModelMatrix()
  {
    if(this.dirty)
    {
      this.updateModel();
    }
    return this.model;
  }

  getForward(out = null)
  {
    let res = out || new Vec2();
    res.set(1,0);
    return this.rotation.rotateVectorTo(res, res);
  }

  getLeft(out = null)
  {
    let res = out || new Vec2();
    res.set(0,1);
    return this.rotation.rotateVectorTo(res, res);
  }

  getUp(out = null)
  {
    let res = out || new Vec3();
    res.set(0,0,1);
    return res;
  }
}
