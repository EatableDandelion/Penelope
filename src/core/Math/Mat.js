
import { Vec, Vec2, Vec3, warn, multiply } from './Vec.js'


export class Mat
{
  constructor(M, N = 0, values = [])
  {
    this.M = M;
    N == 0 ? this.N = M : this.N = N;
    this.values = new Float32Array(this.M*this.N);

    if(values.length > 0)
    {
      for(let i = 0; i<this.M; i++)
        for(let j = 0; j<this.N; j++)
          this.set(i, j, values[i*this.N+j]);
    }
  }

  get(i,j)
  {
    if(i < 0 || i >= this.M || j<0 || j >= this.N)
    {
      warn(`Mat.get: index (${i}, ${j}) out of bounds (${this.M}x${this.N})`);
      return 0;
    }
    return this.values[i+j*this.M];
  }

  set(i,j,value)
  {
    if(i < 0 || i >= this.M || j<0 || j >= this.N)
    {
      warn(`Mat.set: index (${i}, ${j}) out of bounds (${this.M}x${this.N})`);
      return;
    }
    this.values[i+j*this.M] = value;
  }

  add(other, out=null)
  {

    let res = out || new Mat(this.M, this.N);

    if(this.M != other.M || this.N != other.N)
    {
      warn("Mat.add: Matrix size mismatch.");

      return res;
    }

    for(let i = 0; i<this.M; i++)
      for(let j = 0; j<this.N; j++)
        res.values[i+j*this.M] = this.values[i+j*this.M]+other.values[i+j*this.M];
    return res;
  }

  addTo(other, alpha = 1.0)
  {
    if(this.M != other.M || this.N != other.N)
    {
      warn("Mat.add: Matrix size mismatch.");

      return this;
    }
    for(let i = 0; i<this.M; i++)
      for(let j = 0; j<this.N; j++)
        this.values[i+j*this.M] += alpha*other.values[i+j*this.M];
    return this;
  }

  subtract(other, out=null)
  {

    let res = out || new Mat(this.M, this.N);

    if(this.M != other.M || this.N != other.N)
    {
      warn("Mat.subtract: Matrix size mismatch.");
      return res;
    }


    for(let i = 0; i<this.M; i++)
      for(let j = 0; j<this.N; j++)
        res.values[i+j*this.M] = this.values[i+j*this.M]-other.values[i+j*this.M];

    return res;
  }

  multiply(other, out=null)
  {
    if(typeof other === "number")
    {
      let res = out || new Mat(this.M, this.N);

      for(let i = 0; i<this.M; i++)
        for(let j = 0; j<this.N; j++)
          res.values[i+j*this.M] = this.values[i+j*this.M]*other;

      return res;
    }
    else if(other instanceof Mat)
    {
      if(this.N != other.M)
      {
        warn(`Mat.multiply: Matrix size mismatch (${this.M}x${this.N} vs ${other.M}x${other.N}).`);
        return out || new Mat(this.M, other.N);
      }

      let res = (out && out !== this && out !== other) ? out : new Mat(this.M, other.N);

      for(let i = 0; i<this.M; i++){
        for(let j = 0; j<other.N; j++){
          let sum = 0.0;
          for(let k = 0; k<this.N; k++)
            sum += this.values[i+k*this.M]*other.values[k+j*other.M];
          res.values[i+j*res.M] = sum;
        }
      }

      if(out && res !== out)
      {
        out.values.set(res.values);
        return out;
      }

      return res;
    }
    else if(other instanceof Vec || other instanceof Vec2 || other instanceof Vec3)
    {

      let res = out || (this.M==2? new Vec2(): 
        this.M==3? new Vec3():
        new Vec(this.M));

      if(this.N != other.size())
      {
        warn(`Mat.multiply: Matrix-vector size mismatch (${this.M}x${this.N} vs ${other.size()}).`);
        return res;
      }

      for(let i = 0; i<this.M; i++)
      {
        let sum = 0.0;
        for(let j = 0; j<this.N; j++)
        {
          sum += this.values[i+this.M*j]*other.get(j);
        }
        res.set(i,sum);
      }
      return res;
    }
    else
    {
      warn("Mat.multiply: undefined type: "+typeof other);
      return out || new Vec(this.M);
    }
  }

  getTransposed()
  {
    let res = new Mat(this.N, this.M);

    for(let i = 0; i<this.M; i++)
    {
      for(let j = 0; j<this.N; j++)
      {
        res.set(j,i,this.get(i,j));
      }
    }

    return res;
  }

  transpose()
  {
    if(this.M === this.N)
    {
      for(let i = 0; i<this.M; i++)
      {
        for(let j = i+1; j<this.N; j++)
        {
          let tmp = this.get(i,j);
          this.set(i,j,this.get(j,i));
          this.set(j,i,tmp);
        }
      }
      return this;
    }

    let temp = this.copy();
    this.M = temp.N;
    this.N = temp.M;

    for(let i = 0; i<this.M; i++)
    {
      for(let j = 0; j<this.N; j++)
      {
        this.set(i,j,temp.get(j,i));
      }
    }

    return this;
  }

  getInverse(out = null)
  {
    if (this.M != this.N)
    {
      warn("Mat.getInverse: Matrix must be square.");
      return out || new Mat(this.M, this.N);
    }

    let n = this.M;
    let A = this.copy();
    let inv = out || new Mat(n, n);

    // Initialize inv as the identity matrix
    for (let i = 0; i < n; i++)
      inv.set(i, i, 1.0);

    for (let i = 0; i < n; i++)
    {
      // Find the largest pivot in column i for numerical stability
      let pivotRow = i;
      let maxVal = Math.abs(A.get(i, i));
      for (let r = i + 1; r < n; r++)
      {
        let val = Math.abs(A.get(r, i));
        if (val > maxVal)
        {
          maxVal = val;
          pivotRow = r;
        }
      }

      if (maxVal < 1e-8)
      {
        warn("Mat.getInverse: Matrix is singular (not invertible).");
        return new Mat(n, n);
      }

      // Swap current row with pivotRow in both A and inv
      if (pivotRow != i)
      {
        for (let c = 0; c < n; c++)
        {
          let tmpA = A.get(i, c);
          A.set(i, c, A.get(pivotRow, c));
          A.set(pivotRow, c, tmpA);

          let tmpInv = inv.get(i, c);
          inv.set(i, c, inv.get(pivotRow, c));
          inv.set(pivotRow, c, tmpInv);
        }
      }

      // Scale pivot row so the diagonal element becomes 1
      let pivot = A.get(i, i);
      for (let c = 0; c < n; c++)
      {
        A.set(i, c, A.get(i, c) / pivot);
        inv.set(i, c, inv.get(i, c) / pivot);
      }

      // Eliminate all other entries in column i
      for (let r = 0; r < n; r++)
      {
        if (r != i)
        {
          let factor = A.get(r, i);
          for (let c = 0; c < n; c++)
          {
            A.set(r, c, A.get(r, c) - factor * A.get(i, c));
            inv.set(r, c, inv.get(r, c) - factor * inv.get(i, c));
          }
        }
      }
    }

    return inv;
  }

  copy()
  {
    let res = new Mat(this.M, this.N);
    res.values.set(this.values);
    return res;
  }

  size(i = null)
  {
    if(i === null) return [this.M, this.N];
    if(i === 0) return this.M;
    if(i === 1) return this.N;
    warn("Mat.size: incorrect parameter: "+i);
    return 0;
  }
}

export class Mat22 extends Mat
{
  constructor(values = [])
  {
    super(2, 2, values);
  }

  static identity()
  {
    return new Mat22([
      1, 0,
      0, 1
    ]);
  }

  static scale(x, y)
  {
    return new Mat22([
      x, 0,
      0, y
    ]);
  }

  static rotate(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat22([
      c, -s,
      s,  c
    ]);
  }

  multiply(other, out = null)
  {
    if (other instanceof Mat && other.M === 2 && other.N === 2)
    {
      const a = this.values;
      const b = other.values;
      const res = (out && out !== this && out !== other) ? out : new Mat22();
      const r = res.values;

      const a00 = a[0], a10 = a[1];
      const a01 = a[2], a11 = a[3];

      const b00 = b[0], b10 = b[1];
      const b01 = b[2], b11 = b[3];

      r[0] = a00 * b00 + a01 * b10;
      r[1] = a10 * b00 + a11 * b10;
      r[2] = a00 * b01 + a01 * b11;
      r[3] = a10 * b01 + a11 * b11;

      if (out && res !== out)
      {
        out.values.set(r);
        return out;
      }
      return res;
    }

    if (other instanceof Vec2)
    {
      const a = this.values;
      const x = other.x, y = other.y;
      const res = out || new Vec2();

      res.x = a[0] * x + a[2] * y;
      res.y = a[1] * x + a[3] * y;
      return res;
    }

    return super.multiply(other, out);
  }

  getInverse(out = null)
  {
    const m = this.values;
    const res = (out && out !== this) ? out : new Mat22();
    const r = res.values;

    const m00 = m[0], m10 = m[1];
    const m01 = m[2], m11 = m[3];

    let det = m00 * m11 - m01 * m10;

    if (Math.abs(det) < 1e-8)
    {
      warn("Mat22.getInverse: Matrix is singular (not invertible).");
      return res;
    }

    det = 1.0 / det;

    r[0] =  m11 * det;
    r[1] = -m10 * det;
    r[2] = -m01 * det;
    r[3] =  m00 * det;

    if (out && res !== out)
    {
      out.values.set(r);
      return out;
    }
    return res;
  }
}



export class Mat33 extends Mat
{
  constructor(values = [])
  {
    super(3, 3, values);
  }

  static identity()
  {
    return new Mat33([
      1, 0, 0,
      0, 1, 0,
      0, 0, 1
    ]);
  }

  static translate(x, y)
  {
    return new Mat33([
      1, 0, x,
      0, 1, y,
      0, 0, 1
    ]);
  }

  static scale(x, y, z = 1)
  {
    return new Mat33([
      x, 0, 0,
      0, y, 0,
      0, 0, z
    ]);
  }

  static rotateX(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat33([
      1, 0,  0,
      0, c, -s,
      0, s,  c
    ]);
  }

  static rotateY(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat33([
      c, 0, s,
      0, 1, 0,
      -s, 0, c
    ]);
  }

  static rotateZ(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat33([
      c, -s, 0,
      s,  c, 0,
      0,  0, 1
    ]);
  }

  multiply(other, out = null)
  {
    if (other instanceof Mat && other.M === 3 && other.N === 3)
    {
      const a = this.values;
      const b = other.values;
      const res = (out && out !== this && out !== other) ? out : new Mat33();
      const r = res.values;

      const a00 = a[0], a10 = a[1], a20 = a[2];
      const a01 = a[3], a11 = a[4], a21 = a[5];
      const a02 = a[6], a12 = a[7], a22 = a[8];

      for (let col = 0; col < 3; col++)
      {
        const offset = col * 3;
        const b0 = b[offset], b1 = b[offset + 1], b2 = b[offset + 2];

        r[offset]     = a00 * b0 + a01 * b1 + a02 * b2;
        r[offset + 1] = a10 * b0 + a11 * b1 + a12 * b2;
        r[offset + 2] = a20 * b0 + a21 * b1 + a22 * b2;
      }

      if (out && res !== out)
      {
        out.values.set(r);
        return out;
      }
      return res;
    }

    if (other instanceof Vec3)
    {
      const a = this.values;
      const x = other.x, y = other.y, z = other.z;
      const res = out || new Vec3();

      res.x = a[0] * x + a[3] * y + a[6] * z;
      res.y = a[1] * x + a[4] * y + a[7] * z;
      res.z = a[2] * x + a[5] * y + a[8] * z;
      return res;
    }

    if (other instanceof Vec2)
    {
      const a = this.values;
      const x = other.x, y = other.y;
      const res = out || new Vec2();

      res.x = a[0] * x + a[3] * y + a[6];
      res.y = a[1] * x + a[4] * y + a[7];
      return res;
    }

    return super.multiply(other, out);
  }

  getInverse(out = null)
  {
    const m = this.values;
    const res = (out && out !== this) ? out : new Mat33();
    const r = res.values;

    const m00 = m[0], m10 = m[1], m20 = m[2];
    const m01 = m[3], m11 = m[4], m21 = m[5];
    const m02 = m[6], m12 = m[7], m22 = m[8];

    const c00 =  (m11 * m22 - m21 * m12);
    const c10 = -(m10 * m22 - m20 * m12);
    const c20 =  (m10 * m21 - m20 * m11);

    let det = m00 * c00 + m01 * c10 + m02 * c20;

    if (Math.abs(det) < 1e-8)
    {
      warn("Mat33.getInverse: Matrix is singular (not invertible).");
      return res;
    }

    det = 1.0 / det;

    r[0] = c00 * det;
    r[1] = c10 * det;
    r[2] = c20 * det;

    r[3] = -(m01 * m22 - m21 * m02) * det;
    r[4] =  (m00 * m22 - m20 * m02) * det;
    r[5] = -(m00 * m21 - m20 * m01) * det;

    r[6] =  (m01 * m12 - m11 * m02) * det;
    r[7] = -(m00 * m12 - m10 * m02) * det;
    r[8] =  (m00 * m11 - m10 * m01) * det;

    if (out && res !== out)
    {
      out.values.set(r);
      return out;
    }
    return res;
  }
}


export class Mat44 extends Mat
{
  constructor(values = [])
  {
    super(4, 4, values);	
  }

  static identity()
  {
    return new Mat44([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ]);
  }

  static translate(x, y, z)
  {
    return new Mat44([
      1, 0, 0, x,
      0, 1, 0, y,
      0, 0, 1, z,
      0, 0, 0, 1
    ]);
  }

  static scale(x, y, z)
  {
    return new Mat44([
      x, 0, 0, 0,
      0, y, 0, 0,
      0, 0, z, 0,
      0, 0, 0, 1
    ]);
  }


  static rotateX(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat44(
      [1, 0, 0, 0,
        0, c,-s, 0,
        0, s, c, 0,
        0, 0, 0, 1]); 
  }

  static rotateY(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat44(
      [c, 0, s, 0,
        0, 1, 0, 0,
        -s, 0, c, 0,
        0, 0, 0, 1]); 
  }

  static rotateZ(alphaDeg)
  {
    let alphaRad = alphaDeg * Math.PI / 180.0;
    let c = Math.cos(alphaRad);
    let s = Math.sin(alphaRad);

    return new Mat44(
      [c,-s, 0, 0,
        s, c, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1]); 
  }

  static orthographic(l, r, b, t, n, f, out = null)
  {
    let res = out || new Mat44();
    res.values.set( 
       [2/(r-l),        0,            0,        0,
        0,            2/(t-b),        0,        0,
        0,              0,          2/(n-f),    0,
    (l+r)/(l-r),   (b+t)/(b-t),  (n+f)/(n-f), 	1]);
    return res;
  }

  static perspective(fovDeg, AR, near, far, out = null)
  {
    let fov = fovDeg*Math.PI/180.0;
    let f = Math.tan(Math.PI*0.5-0.5*fov);
    let r = 1.0/(near-far);
    let x = 0;
    let y = 0;

    let res = out || new Mat44();
    
    res.values.set( 
      [f/AR,  0,     0,            0,
        0,    f,     0,            0,
        0,    0, (near+far)*r,    -1,
        x,    y,  near*far*r*2,    0]);

    return res;                 
  }

  static projection(width, height, depth)
  {
    return new Mat44(
      [2/width,    0,        0,    -1,
        0,      -2/height,    0,     1,
        0,          0,     2/depth,  0,
        0,          0,        0,     1]); 
  }

  static fromQuaternion(q)
  {
    let xx = q.x * q.x, yy = q.y * q.y, zz = q.z * q.z;
    let xy = q.x * q.y, xz = q.x * q.z, yz = q.y * q.z;
    let wx = q.w * q.x, wy = q.w * q.y, wz = q.w * q.z;

    return new Mat44([
      1 - 2*(yy + zz),  2*(xy - wz),      2*(xz + wy),      0,
      2*(xy + wz),      1 - 2*(xx + zz),  2*(yz - wx),      0,
      2*(xz - wy),      2*(yz + wx),      1 - 2*(xx + yy),  0,
      0,                0,                0,                1
    ]);
  }

  multiply(other, out=null)
  {
    if(typeof other === "number")
    {
      let res = out || new Mat44();

      for(let i = 0; i<4; i++)
        for(let j = 0; j<4; j++)
          res.set(i,j, this.get(i,j)*other);

      return res;
    }
    else if(other instanceof Mat && other.M == 4 && other.N == 4)
    {
      const a = this.values;
      const b = other.values;
      const res = (out && out !== this && out !== other) ? out : new Mat44();
      const r = res.values;

      const a00 = a[0], a10 = a[1], a20 = a[2], a30 = a[3];
      const a01 = a[4], a11 = a[5], a21 = a[6], a31 = a[7];
      const a02 = a[8], a12 = a[9], a22 = a[10], a32 = a[11];
      const a03 = a[12], a13 = a[13], a23 = a[14], a33 = a[15];

      for (let col = 0; col < 4; col++)
      {
        const offset = col * 4;
        const b0 = b[offset], b1 = b[offset + 1], b2 = b[offset + 2], b3 = b[offset + 3];

        r[offset]     = a00 * b0 + a01 * b1 + a02 * b2 + a03 * b3;
        r[offset + 1] = a10 * b0 + a11 * b1 + a12 * b2 + a13 * b3;
        r[offset + 2] = a20 * b0 + a21 * b1 + a22 * b2 + a23 * b3;
        r[offset + 3] = a30 * b0 + a31 * b1 + a32 * b2 + a33 * b3;
      }

      if (out && res !== out)
      {
        out.values.set(r);
        return out;
      }
      return res;
    }
    else if(other instanceof Vec3)
    {
      const a = this.values;
      const x = other.x, y = other.y, z = other.z;
      const res = out || new Vec3();

      res.x = a[0] * x + a[4] * y + a[8]  * z + a[12];
      res.y = a[1] * x + a[5] * y + a[9]  * z + a[13];
      res.z = a[2] * x + a[6] * y + a[10] * z + a[14];
      return res;
    }

    return super.multiply(other, out);
  }

  getInverse(out = null)
  {
    const m = this.values;
    const res = (out && out !== this) ? out : new Mat44();
    const r = res.values;

    const m00 = m[0], m10 = m[1], m20 = m[2],  m30 = m[3];
    const m01 = m[4], m11 = m[5], m21 = m[6],  m31 = m[7];
    const m02 = m[8], m12 = m[9], m22 = m[10], m32 = m[11];
    const m03 = m[12], m13 = m[13], m23 = m[14], m33 = m[15];

    const b00 = m00 * m11 - m10 * m01;
    const b01 = m00 * m21 - m20 * m01;
    const b02 = m00 * m31 - m30 * m01;
    const b03 = m10 * m21 - m20 * m11;
    const b04 = m10 * m31 - m30 * m11;
    const b05 = m20 * m31 - m30 * m21;
    const b06 = m02 * m13 - m12 * m03;
    const b07 = m02 * m23 - m22 * m03;
    const b08 = m02 * m33 - m32 * m03;
    const b09 = m12 * m23 - m22 * m13;
    const b10 = m12 * m33 - m32 * m13;
    const b11 = m22 * m33 - m32 * m23;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;

    if (Math.abs(det) < 1e-8)
    {
      warn("Mat44.getInverse: Matrix is singular (not invertible).");
      return res;
    }

    det = 1.0 / det;

    r[0]  = ( m11 * b11 - m21 * b10 + m31 * b09) * det;
    r[1]  = (-m10 * b11 + m20 * b10 - m30 * b09) * det;
    r[2]  = ( m13 * b05 - m23 * b04 + m33 * b03) * det;
    r[3]  = (-m12 * b05 + m22 * b04 - m32 * b03) * det;
    r[4]  = (-m01 * b11 + m21 * b08 - m31 * b07) * det;
    r[5]  = ( m00 * b11 - m20 * b08 + m30 * b07) * det;
    r[6]  = (-m03 * b05 + m23 * b02 - m33 * b01) * det;
    r[7]  = ( m02 * b05 - m22 * b02 + m32 * b01) * det;
    r[8]  = ( m01 * b10 - m11 * b08 + m31 * b06) * det;
    r[9]  = (-m00 * b10 + m10 * b08 - m30 * b06) * det;
    r[10] = ( m03 * b04 - m13 * b02 + m33 * b00) * det;
    r[11] = (-m02 * b04 + m12 * b02 - m32 * b00) * det;
    r[12] = (-m01 * b09 + m11 * b07 - m21 * b06) * det;
    r[13] = ( m00 * b09 - m10 * b07 + m20 * b06) * det;
    r[14] = (-m03 * b03 + m13 * b01 - m23 * b00) * det;
    r[15] = ( m02 * b03 - m12 * b01 + m22 * b00) * det;

    if (out && res !== out)
    {
      out.values.set(r);
      return out;
    }

    return res;
  }
}

export function transpose(M)
{
  return M.transpose();
}

export function getInverse(M)
{
  return M.getInverse();
}
