
export const mathConfig = {
  onWarn: (msg) => console.warn(`[Mathlib] ${msg}`),
  debug: false
};

export function warn(msg)
{
  if(mathConfig.debug)
  {
    throw new Error(msg);
  }
  mathConfig.onWarn?.(msg);
}


export class Vec
{
    constructor(arg)
    {
      if(Array.isArray(arg) || ArrayBuffer.isView(arg))
      {
        this.values = Float32Array.from(arg);
        this.n = arg.length;
      }
      else
      {
        this.n = arg;
        this.values = new Float32Array(arg);
      }
    }

    set(i, val)
    {
        this.values[i] = val;
    }

    get(i)
    {
        return this.values[i];
    }

    add(other, out = null)
    {
        let res = out || new Vec(this.n);

        if(typeof other === "number")
        {
            for(let i = 0; i<this.n; i++)
                res.set(i, this.get(i) + other);
        }
        else
        {   
            if(this.n != other.n)
            {
              warn("Vec.add: vector size mismatch");
              return new Vec(this.n);
            }

            for(let i = 0; i<this.n; i++)
                res.set(i, this.get(i) + other.get(i));
        }

        return res;
    }

    addTo(other, alpha = 1.0)
    {
        if(typeof other === "number")
        {
            for(let i = 0; i<this.n; i++)
                this.values[i] = this.get(i) + alpha*other;
        }
        else
        {   
            if(this.n != other.n)
            {
              warn("Vec.addTo: vector size mismatch");
              return this;
            }
            for(let i = 0; i<this.n; i++)
                this.values[i] = this.get(i) + alpha*other.get(i);
        }

        return this;
    }

    subtract(other, out = null)
    {
        let res = out || new Vec(this.n);

        if(typeof other === "number")
        {
            for(let i = 0; i<this.n; i++)
                res.set(i, this.get(i) - other);
        }
        else
        {   
            if(this.n != other.n)
            {
              warn("Vec.subtract: vector size mismatch");
              return new Vec(this.n);
            }
            for(let i = 0; i<this.n; i++)
                res.set(i, this.get(i) - other.get(i));
        }

        return res; 
    }

    //Scalar multiplication or pointwise
    multiply(other, out = null)
    {
        let res = out || new Vec(this.n);

        if(typeof other === "number")
        {
            for(let i = 0; i<this.n; i++)
                res.set(i, this.get(i) * other);
        }
        else
        {   
            if(this.n != other.n)
            {
              warn("Vec.multiply: vector size mismatch");
              return new Vec(this.n);
            }
            for(let i = 0; i<this.n; i++)
                res.set(i, this.get(i) * other.get(i));
        }

        return res; 
    }    

    multiplyTo(other)
    {
        if(typeof other === "number")
        {
            for(let i = 0; i<this.n; i++)
                this.values[i] = this.get(i) * other;
        }
        else
        {   
            if(this.n != other.n)
            {
              warn("Vec.multiplyTo: vector size mismatch");
              return this;
            }
            for(let i = 0; i<this.n; i++)
                this.values[i] = this.get(i) * other.get(i);
        }

        return this; 
    }   

    //Scalar division
    div(s)
    {
        if(Math.abs(s) < 1e-8)
        {
          warn("Vec.div: division by zero");
          return new Vec(this.n);
        }
        return this.multiply(1.0/s);
    }    

    divTo(s)
    {
        if(Math.abs(s) < 1e-8)
        {
          warn("Vec.divTo: division by zero");
          return this;
        }
        return this.multiplyTo(1.0/s);
    }    

    dot(other)
    {
        let res = 0.0;

        if(this.n != other.n)
        {
          warn("Vec.dot: vector size mismatch");
          return res;
        }
        for(let i = 0; i<this.n; i++)
            res += this.get(i) * other.get(i);

        return res;
    }

    getNormalized()
    {
      let l = Math.sqrt(this.dot(this));
      return this.div(l);
    }

    toVec2()
    {
      return new Vec2(this.values[0], this.values[1]);
    }

    toVec3()
    {
      return new Vec3(this.values[0], this.values[1], this.values[2]);
    }

    size()
    {
      return this.n;
    }

    copy()
    {
      return new Vec(this.values);
    }

    copyFrom(vec)
    {
      for(let i = 0; i<this.n; i++)
        this.values[i] = vec.values[i];
      return this;
    }

    reset()
    {
      for(let i = 0; i<this.n; i++)
        this.values[i] = 0.0;
    }
}

export class Vec2
{
  constructor(x = 0, y = x)
  {
    this.x = x;
    this.y = y;
  }

  cross(v)
  {
    return this.x*v.y - this.y*v.x;
  }

  dot(v)
  {
    return this.x*v.x + this.y*v.y;
  }

  add(s)
  {
    if(typeof s === "number")
    {
      return new Vec2(this.x+s, this.y+s);
    }
    else if(s instanceof Vec2)
    {
      return new Vec2(this.x+s.x, this.y+s.y);
    }
    else
    {
      warn("Vec2.add: incorrect type");
      return new Vec2();
    }
  }

  addTo(v, alpha = 1.0)
  {
    this.x +=alpha*v.x; this.y +=alpha*v.y;

    return this;
  }

  subtract(s)
  {
    if(typeof s === "number")
    {
      return new Vec2(this.x-s, this.y-s);
    }
    else if(s instanceof Vec2)
    {
      return new Vec2(this.x-s.x, this.y-s.y);
    }
    else
    {
      warn("Vec2.subtract: incorrect type");
      return new Vec2();
    }
  }

  multiply(s)
  {
    if(typeof s === "number")
    {
      return new Vec2(this.x*s, this.y*s);
    }
    else if(s instanceof Vec2)
    {
      return new Vec2(this.x*s.x, this.y*s.y);
    }
    else
    {
      warn("Vec2.multiply: incorrect type");
      return new Vec2();
    }
  }

  multiplyTo(s)
  {
    if(typeof s === "number")
    {
      this.x *= s; 
      this.y *= s;
    }
    else if(s instanceof Vec2)
    {
      this.x *= s.x; 
      this.y *= s.y;
    }
    else
    {
      warn("Vec2.multiplyTo: incorrect type");
    }
    return this;
  }

  div(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      warn("Vec2.div: division by zero");
      return new Vec2();
    }
    return this.multiply(1.0/s);
  }

  divTo(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      warn("Vec2.divTo: division by zero");
      return this;
    }
    return this.multiplyTo(1.0/s);
  }

  getNormalized()
  {
    let l = Math.sqrt(this.dot(this));
    return this.div(l);
  }

  set(i, val)
  {
    switch(i)
    {
      case 0:
        this.x = val; return;
      case 1:
        this.y = val; return;
      default:
        warn("Vec2.set: index out of bound:"+i);
        return 0;
    }
    return this;
  }

  get(i)
  {
    switch(i)
    {
      case 0:
        return this.x;
      case 1:
        return this.y;
      default:
        warn("Vec2.get: index out of bound:"+i);
        return 0;
    }
  }

  toVec()
  {
    return new Vec([this.x, this.y]);
  }

  size()
  {
    return 2;
  }

  copy()
  {
    return new Vec2(this.x, this.y);
  }

  copyFrom(vec2)
  {
    this.x = vec2.x;
    this.y = vec2.y;
    return this;
  }

  reset()
  {
    this.x = 0.0;
    this.y = 0.0;
  }
}

export class Vec3
{
  constructor(x = 0, y = x, z = x)
  {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  cross(v, out = null)
  {
    let res = out || new Vec3();
  
    res.set(this.y*v.z - this.z*v.y,
           -this.x*v.z + this.z*v.x, 
            this.x*v.y - this.y*v.x);

    return res;
  }

  dot(v)
  {
    return this.x*v.x + this.y*v.y + this.z*v.z;
  }

  add(s)
  {
    if(typeof s === "number")
    {
      return new Vec3(this.x+s, this.y+s, this.z+s);
    }
    else if(s instanceof Vec3)
    {
      return new Vec3(this.x+s.x, this.y+s.y, this.z+s.z);
    }
    else
    {
      warn("Vec3.add: incorrect type");
      return new Vec3();
    }
  }

  addTo(v, alpha = 1.0)
  {
    this.x +=alpha*v.x; 
    this.y +=alpha*v.y;
    this.z +=alpha*v.z;

    return this;
  }

  subtract(s)
  {
    if(typeof s === "number")
    {
      return new Vec3(this.x-s, this.y-s, this.z-s);
    }
    else if(s instanceof Vec3)
    {
      return new Vec3(this.x-s.x, this.y-s.y, this.z-s.z);
    }
    else
    {
      warn("Vec3.subtract: incorrect type");
      return new Vec3();
    }
  }

  multiply(s)
  {
    if(typeof s === "number")
    {
      return new Vec3(this.x*s, this.y*s, this.z*s);
    }
    else if(s instanceof Vec3)
    {
      return new Vec3(this.x*s.x, this.y*s.y, this.z*s.z);
    }
    else
    {
      warn("Vec3.multiply: incorrect type");
      return new Vec3();
    }
  }

  multiplyTo(s)
  {
    if(typeof s === "number")
    {
      this.x *= s; 
      this.y *= s;
      this.z *= s;
    }
    else if(s instanceof Vec3)
    {
      this.x *= s.x; 
      this.y *= s.y;
      this.z *= s.z;
    }
    else
    {
      warn("Vec3.multiplyTo: incorrect type");
    }
    return this;
  }

  div(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      warn("Vec3.div: division by zero");
      return new Vec3();
    }
    return this.multiply(1.0/s);
  }

  divTo(s)
  {
    if(Math.abs(s) < 1e-8)
    {
      warn("Vec3.divTo: division by zero");
      return this;
    }
    return this.multiplyTo(1.0/s);
  }

  getNormalized()
  {
    let l = Math.sqrt(this.dot(this));
    return this.div(l);
  }

  toVec(w = null)
  {
    return w === null ? new Vec([this.x, this.y, this.z])
                      : new Vec([this.x, this.y, this.z, w]);
  }

  set(i, val, z = null)
  {
    if(z === null)
    {
      switch(i)
      {
        case 0:
          this.x = val; return;
        case 1:
          this.y = val; return;
        case 2:
          this.z = val; return;
        default:
          warn("Vec3.set: index out of bound:"+i);
          return this;
      }
    }
    else
    {
      this.x = i;
      this.y = val;
      this.z = z;
    }
    return this;
  }

  get(i)
  {
    switch(i)
    {
      case 0:
        return this.x;
      case 1:
        return this.y;
      case 2:
        return this.z;
      default:
        warn("Vec3.get: index out of bound:"+i);
        return 0;
    }
  }

  size()
  {
    return 3;
  }

  copy()
  {
    return new Vec3(this.x, this.y, this.z);
  }

  copyTo(v)
  {
    v.x = this.x;
    v.y = this.y;
    v.z = this.z;
    return v;
  }

  copyFrom(vec3)
  {
    this.x = vec3.x;
    this.y = vec3.y;
    this.z = vec3.z;
    return this;
  }

  reset()
  {
    this.set(0,0,0);
  }
}

export function add(a, b)
{
    if(typeof a == "number" && typeof b == "number") return a+b;
    if(typeof a == "number") return b.add(a);
    return a.add(b);
}

export function subtract(a, b)
{
    if(typeof a == "number" && typeof b == "number") return a-b;
    if(typeof a == "number") return (b.subtract(a)).multiplyTo(-1.0);
    return a.subtract(b);
}

export function multiply(a, b)
{
    if(typeof a == "number" && typeof b == "number") return a*b;
    if(typeof a == "number") return b.multiply(a);
    if(typeof b == "number") return a.multiply(b);
    return a.multiply(b);
}

export function div(v0, v1)
{
    return v0.div(v1);
}

export function dot(v0, v1)
{
    return v0.dot(v1);
}

export function distanceSquare(v0, v1)
{
    let dx = subtract(v0, v1);
    return dot(dx, dx);
}
    
export function distance(v0, v1)
{
    return Math.sqrt(distanceSquare(v0, v1));
}

export function cross(v0, v1)
{
    if(v0.cross) return v0.cross(v1);

    if(v0.n == 2 && v1.n == 2)
        return v0.get(0)*v1.get(1) - v0.get(1)*v1.get(0);

    let res = new Vec(3);
    res.set(0, v0.get(1)*v1.get(2) - v0.get(2)*v1.get(1));
    res.set(1,-v0.get(0)*v1.get(2) + v0.get(2)*v1.get(0));
    res.set(2, v0.get(0)*v1.get(1) - v0.get(1)*v1.get(0));

    return res;
}

export function norm(v)
{
  return Math.sqrt(dot(v,v));
}

export function normalize(v)
{
  return v.divTo(norm(v)); 
}

export function size(v)
{
  return v.size();
}

export function snap(v, step)
{
    const snapVal = (val) => Math.round(val/step)*step;

    if(v instanceof Vec2) 
    {
      return new Vec2(snapVal(v.x), snapVal(v.y));
    }

    if(v instanceof Vec3) 
    {
      return new Vec3(snapVal(v.x), snapVal(v.y), snapVal(v.z));
    }

    let res = new Vec(v.n);

    for(let i = 0; i<v.n; i++)
    {
        res.set(i, snapVal(v.get(i)));
    }

    return res;
}
