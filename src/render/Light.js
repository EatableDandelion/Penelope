export const MAX_LIGHTS = 8;

export const LightType = Object.freeze({
  DIRECTIONAL: 1,
  POINT: 2,
  SPOT: 3
});

export class Light
{
  constructor(type = LightType.DIRECTIONAL)
  {
    this.type = type;
    this.position     = new Float32Array([0.0, 0.0, 5.0]);
    this.direction    = new Float32Array([0.0, 0.0, -1.0]);
    this.color        = new Float32Array([1.0, 1.0, 1.0]);
    this.intensity    = 1.0;
    this.radius       = 10.0;
    this.innerConeCos = Math.cos(15.0 * Math.PI / 180.0);
    this.outerConeCos = Math.cos(25.0 * Math.PI / 180.0);
    this.enabled      = true;
    this.castShadow   = false;
    this.shadowIndex  = -1; // Slot in ShadowMap1D atlas/array (-1 = none)
    this.shadowBias   = 0.05;
    this.shadowSoftness = 1.5;
  }

  setPosition(x, y, z)
  {
    this.position[0] = x;
    this.position[1] = y;
    this.position[2] = z;
    return this;
  }

  setDirection(dx, dy, dz)
  {
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-6)
    {
      this.direction[0] = dx / len;
      this.direction[1] = dy / len;
      this.direction[2] = dz / len;
    }
    return this;
  }

  setColor(r, g, b, intensity = this.intensity)
  {
    this.color[0] = r;
    this.color[1] = g;
    this.color[2] = b;
    this.intensity = intensity;
    return this;
  }

  setConeAngles(innerDeg, outerDeg)
  {
    this.innerConeCos = Math.cos(innerDeg * Math.PI / 180.0);
    this.outerConeCos = Math.cos(outerDeg * Math.PI / 180.0);
    return this;
  }
}

export class LightUBO
{
  constructor(gl, maxLights = 8)
  {
    this.gl = gl;
    this.maxLights = maxLights;
    const byteSize = 16 + 64 * maxLights;
    this.buffer   = new ArrayBuffer(byteSize);
    this.metaView = new Int32Array(this.buffer, 0, 4);
    this.dataView = new Float32Array(this.buffer, 16, 16*maxLights);

    this.uboID = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.uboID);
    gl.bufferData(gl.UNIFORM_BUFFER, byteSize, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, this.uboID);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }

  upload(lights)
  {
    const gl = this.gl;
    const max = this.maxLights;
    let count = 0;

    for (let i = 0; i < lights.length && count < max; ++i)
    {
      const l = lights[i];
      if (!l || !l.enabled) continue;

      const basePos  = (0 * max + count) * 4;
      const baseDir  = (1 * max + count) * 4;
      const baseCol  = (2 * max + count) * 4;
      const baseCone = (3 * max + count) * 4;

      this.dataView[basePos + 0] = l.position[0];
      this.dataView[basePos + 1] = l.position[1];
      this.dataView[basePos + 2] = l.position[2];
      this.dataView[basePos + 3] = l.type;

      this.dataView[baseDir + 0] = l.direction[0];
      this.dataView[baseDir + 1] = l.direction[1];
      this.dataView[baseDir + 2] = l.direction[2];
      this.dataView[baseDir + 3] = l.radius;

      this.dataView[baseCol + 0] = l.color[0] * l.intensity;
      this.dataView[baseCol + 1] = l.color[1] * l.intensity;
      this.dataView[baseCol + 2] = l.color[2] * l.intensity;
      this.dataView[baseCol + 3] = l.innerConeCos;

      this.dataView[baseCone + 0] = l.outerConeCos;
      this.dataView[baseCone + 1] = l.castShadow ? l.shadowIndex : -1.0;
      this.dataView[baseCone + 2] = l.shadowBias;
      this.dataView[baseCone + 3] = l.shadowSoftness;

      ++count;
    }

    this.metaView[0] = count;

    gl.bindBuffer(gl.UNIFORM_BUFFER, this.uboID);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.buffer);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }

  destroy()
  {
    if (this.uboID)
    {
      this.gl.deleteBuffer(this.uboID);
      this.uboID = null;
    }
    this.gl = null;
  }
}

