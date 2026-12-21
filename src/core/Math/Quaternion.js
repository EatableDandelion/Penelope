import { Vec2, Vec3, norm } from './Vec.js'

export class Quaternion
{
  constructor(x = 0, y = 0, z = 0, w = 1)
  {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  static identity()
  {
    return new Quaternion(0,0,0,1);
  }

  conj()
  {
    return new Quaternion(-this.x, -this.y, -this.z, this.w);
  }

  add(v)
  {
    return new Quaternion(this.x+v.x, this.y+v.y, this.z+v.z, this.w+v.w);
  }

  addTo(v, alpha = null)
  {
    if(alpha === null)
    {
      this.x += v.x; 
      this.y += v.y;
      this.z += v.z;
      this.w += v.w;
    }
    else
    {
      this.x += alpha*v.x; 
      this.y += alpha*v.y;
      this.z += alpha*v.z;
      this.w += alpha*v.w;
    }

    return this;
  }

  subtract(v)
  {
    return new Quaternion(this.x-v.x, this.y-v.y, this.z-v.z, this.w-v.w);
  }

  multiply(b)
  {
    if(typeof b === "number")
    {
      return new Quaternion(this.x*b,this.y*b,this.z*b,this.w*b);
    }
    return new Quaternion(
      this.w*b.x + this.x*b.w + this.y*b.z - this.z*b.y,
      this.w*b.y - this.x*b.z + this.y*b.w + this.z*b.x,
      this.w*b.z + this.x*b.y - this.y*b.x + this.z*b.w,
      this.w*b.w - this.x*b.x - this.y*b.y - this.z*b.z);
  }

  multiplyTo(b)
  {
    if(typeof b === "number")
    {
      this.x *= b; 
      this.y *= b; 
      this.z *= b; 
      this.w *= b; 
      return this;
    }
    let x = this.w*b.x + this.x*b.w + this.y*b.z - this.z*b.y;
    let y = this.w*b.y - this.x*b.z + this.y*b.w + this.z*b.x;
    let z = this.w*b.z + this.x*b.y - this.y*b.x + this.z*b.w;
    let w = this.w*b.w - this.x*b.x - this.y*b.y - this.z*b.z;
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  div(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      console.warn("Quaternion.div: division by zero");
      return Quaternion.identity();
    }
    return this.multiply(1.0/s);
  }

  divTo(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      console.warn("Quaternion.divTo: division by zero");
      return this;
    }
    return this.multiplyTo(1.0/s);
  }

  normalize()
  {
    let l = Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w);
    this.divTo(l);
    return this;
  }

  getNormalized()
  {
    let l = Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w);
    return this.div(l);
  }


  static fromAxisAngle(angleRad, axis, out = null)
  {
    let res = out || new Quaternion();
    let l = norm(axis);
    let half = angleRad*0.5;
    let s = Math.sin(half);
    res.x = axis.x*s/l;
    res.y = axis.y*s/l;
    res.z = axis.z*s/l;
    res.w = Math.cos(half);
    return res;
  }

  rotateVector(v)
  {
    return this.rotateVectorTo(v, new Vec3());
  }

  copyFrom(q)
  {
    this.x = q.x;
    this.y = q.y;
    this.z = q.z;
    this.w = q.w;
    return this;
  }
  
  // In-place axis-angle setter (no allocation)
  setFromAxisAngle(angleRad, ax, ay, az)
  {
    const invLen = 1.0 / (Math.hypot(ax, ay, az) || 1.0);
    const half = angleRad * 0.5;
    const s = Math.sin(half);
    this.x = ax * invLen * s;
    this.y = ay * invLen * s;
    this.z = az * invLen * s;
    this.w = Math.cos(half);
    return this;
  }

  // this = b * this (world-space pre-multiplication, no allocation)
  premultiplyTo(b)
  {
    const x = b.w*this.x + b.x*this.w + b.y*this.z - b.z*this.y;
    const y = b.w*this.y - b.x*this.z + b.y*this.w + b.z*this.x;
    const z = b.w*this.z + b.x*this.y - b.y*this.x + b.z*this.w;
    const w = b.w*this.w - b.x*this.x - b.y*this.y - b.z*this.z;
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  // Rotates v into out without allocating temporary Vec3s (v and out may alias)
  rotateVectorTo(v, out)
  {
    const qx = this.x, qy = this.y, qz = this.z, qw = this.w;
    const vx = v.x, vy = v.y, vz = v.z;

    // t = 2 * cross(q.xyz, v)
    const tx = 2.0 * (qy * vz - qz * vy);
    const ty = 2.0 * (qz * vx - qx * vz);
    const tz = 2.0 * (qx * vy - qy * vx);

    // out = v + qw * t + cross(q.xyz, t)
    out.x = vx + qw * tx + (qy * tz - qz * ty);
    out.y = vy + qw * ty + (qz * tx - qx * tz);
    out.z = vz + qw * tz + (qx * ty - qy * tx);
    return out;
  }
}

export class Complex
{
  constructor(r = 1, i = 0)
  {
    this.r = r;
    this.i = i;
  }

  static identity()
  {
    return new Complex(1,0);
  }

  conj()
  {
    return new Complex(this.r, -this.i);
  }

  add(v)
  {
    return new Complex(this.r+v.r, this.i+v.i);
  }

  addTo(v, alpha = null)
  {
    if(alpha === null)
    {
      this.r += v.r; 
      this.i += v.i;
    }
    else
    {
      this.r += alpha*v.r; 
      this.i += alpha*v.i;
    }

    return this;
  }

  subtract(v)
  {
    return new Complex(this.r-v.r, this.i-v.i);
  }

  multiply(b)
  {
    if(typeof b === "number")
    {
      return new Complex(this.r*b,this.i*b);
    }
    return new Complex(this.r*b.r - this.i*b.i, this.r*b.i + this.i*b.r);
  }

  multiplyTo(b)
  {
    if(typeof b === "number")
    {
      this.r *= b; 
      this.i *= b; 
      return this;
    }
    const r = this.r;
    const i = this.i;
    this.r = r*b.r - i*b.i;
    this.i = r*b.i + i*b.r;
    return this;
  }

  div(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      console.warn("Quaternion.div: division by zero");
      return Complex.identity();
    }
    return this.multiply(1.0/s);
  }

  divTo(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      console.warn("Quaternion.divTo: division by zero");
      return this;
    }
    return this.multiplyTo(1.0/s);
  }

  normalize()
  {
    let l = Math.sqrt(this.r*this.r+this.i*this.i);
    this.divTo(l);
    return this;
  }

  getNormalized()
  {
    let l = Math.sqrt(this.r*this.r+this.i*this.i);
    return this.div(l);
  }


  static fromAngle(angleRad, out = null)
  {
    let res = out || new Complex();
    res.r = Math.cos(angleRad);
    res.i = Math.sin(angleRad);
    return res;
  }

  rotateVector(v)
  {
    return this.rotateVectorTo(v, new Vec2());
  }

  copyFrom(c)
  {
    this.r = c.r;
    this.i = c.i;
    return this;
  }
  
  // In-place axis-angle setter (no allocation)
  setFromAngle(angleRad)
  {
    this.r = Math.cos(angleRad);
    this.i = Math.sin(angleRad);
    return this;
  }

  // Rotates v into out without allocating temporary Vec2s (v and out may alias)
  rotateVectorTo(v, out)
  {
    const vx = v.x;
    const vy = v.y;
    out.x = vx*this.r - vy*this.i;
    out.y = vx*this.i + vy*this.r;
    return out;
  }
}
