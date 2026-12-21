import { AttribLoc, DrawMode, BufferUsage } from '../core/Constants.js';
export { AttribLoc };

export class Mesh
{
  constructor(gl, drawStyle = DrawMode.TRIANGLES, usage = BufferUsage.STATIC_DRAW)
  {
    this.gl = gl;
    this.drawStyle = drawStyle;
    this.usage = usage;
    this.count = 0;
    this.instanceCount = 0;
    this.vboCapacities = new Array(5).fill(0);
    this.instanceMatrixCapacity = 0;
    this.instanceVBOs = new Map();
    this.instanceCapacities = new Map();
    this.customStride = 0;
    this.eboCapacity = 0;
    this.visible = true;
    this.indexed = false;

    this.vao = gl.createVertexArray();
    this.vbos = [null, null, null, null, null];
    this.instanceMatrixVBO = null;
    this.instanceColorVBO = null;
    this.instanceUVVBO = null;
    this.customInstanceVBO = null;
    this.ebo = gl.createBuffer();

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
  }

  uploadAttribute(attIdx, data, components = 3)
  {
    if (!data || data.byteLength === 0) return;
    const gl = this.gl;

    if (!this.vbos[attIdx])
    {
      this.vbos[attIdx] = gl.createBuffer();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[attIdx]);
      gl.enableVertexAttribArray(attIdx);
      gl.vertexAttribPointer(attIdx, components, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbos[attIdx]);
    if (data.byteLength > this.vboCapacities[attIdx])
    {
      gl.bufferData(gl.ARRAY_BUFFER, data, this.usage);
      this.vboCapacities[attIdx] = data.byteLength;
    }
    else
    {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  uploadPositions(positions)
  {
    this.uploadAttribute(AttribLoc.POSITION, positions, 3);
    if (!this.indexed && positions)
      this.count = positions.length / 3;
    this.positions = positions;
  }

  uploadNormals(normals)
  {
    this.uploadAttribute(AttribLoc.NORMAL, normals, 3);
  }

  uploadTangents(tangents)
  {
    this.uploadAttribute(AttribLoc.TANGENT, tangents, 3);
  }

  uploadUVs(uvs)
  {
    this.uploadAttribute(AttribLoc.UV, uvs, 2);
  }

  uploadColor(colors)
  {
    this.uploadAttribute(AttribLoc.COLOR, colors, 4);
  }

  uploadIndices(indices)
  {
    if (!indices || indices.length === 0)
    {
      this.indexed = false;
      this.count = 0;
      return;
    }

    const gl = this.gl;

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    if (indices.byteLength > this.eboCapacity)
    {
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, this.usage);
      this.eboCapacity = indices.byteLength;
    }
    else
    {
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, indices);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

    this.indexed = true;
    this.count = indices.length;
    this.indices = indices;
  }

  /**
   * Uploads packed column-major mat4 floats (16 floats per instance).
   * Pass instanceCount = 0 to disable instancing and revert to standard draws.
   */
  uploadInstanceMatrices(matrices, instanceCount = matrices ? (matrices.length >> 4) : 0, usage = this.gl.DYNAMIC_DRAW)
  {
    if (!matrices || instanceCount <= 0)
    {
      this.instanceCount = 0;
      return;
    }

    const gl = this.gl;
    const byteLength = instanceCount * 64; // 16 floats * 4 bytes

    if (!this.instanceMatrixVBO)
    {
      this.instanceMatrixVBO = gl.createBuffer();
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceMatrixVBO);

      for (let col = 0; col < 4; col++)
      {
        const loc = AttribLoc.INSTANCE_MODEL + col;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, col * 16);
        gl.vertexAttribDivisor(loc, 1);
      }

      gl.bindVertexArray(null);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceMatrixVBO);
    if (byteLength > this.instanceMatrixCapacity)
    {
      gl.bufferData(gl.ARRAY_BUFFER, byteLength, usage);
      this.instanceMatrixCapacity = byteLength;
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, matrices.subarray(0, instanceCount * 16));
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this.instanceCount = instanceCount;
  }

  /**
   * Uploads packed per-instance floats (4 floats per instance).
   */
  uploadInstanceAttribute(loc, data, components = 4, instanceCount = null, 
                          usage = this.gl.DYNAMIC_DRAW)
  {
    if (!data) return;
    const count = instanceCount ?? ((data.length/components) | 0);
    if(count <= 0) return;

    const gl = this.gl;
    const floatCount = count * components;
    const byteLength = floatCount * 4; 

    let vbo = this.instanceVBOs.get(loc);
    if (!vbo)
    {
      vbo = gl.createBuffer();
      this.instanceVBOs.set(loc, vbo);
      this.instanceCapacities.set(loc, 0);

      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, components, gl.FLOAT, false, components*4,0);
      gl.vertexAttribDivisor(loc, 1);
      gl.bindVertexArray(null);
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    if (byteLength > this.instanceCapacities.get(loc))
    {
      gl.bufferData(gl.ARRAY_BUFFER, byteLength, usage);
      this.instanceCapacities.set(loc, byteLength);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, floatCount);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    if(instanceCount !== null || this.instanceCount === 0)
      this.instanceCount = count;
  }

  setDrawMode(mode)
  {
    this.drawStyle = mode;
    return this;
  }

  static computeTangents(positions, normals, uvs, indices = null)
  {
    const vertCount = (positions.length / 3) | 0;
    const tan1 = new Float32Array(vertCount * 3);
    const tan2 = new Float32Array(vertCount * 3);
    const tangents = new Float32Array(vertCount * 3);

    const triCount = indices ? ((indices.length / 3) | 0) : ((vertCount / 3) | 0);

    for (let t = 0; t < triCount; t++)
    {
      const i0 = indices ? indices[t * 3 + 0] : (t * 3 + 0);
      const i1 = indices ? indices[t * 3 + 1] : (t * 3 + 1);
      const i2 = indices ? indices[t * 3 + 2] : (t * 3 + 2);

      const x0 = positions[i0 * 3 + 0], y0 = positions[i0 * 3 + 1], z0 = positions[i0 * 3 + 2];
      const x1 = positions[i1 * 3 + 0], y1 = positions[i1 * 3 + 1], z1 = positions[i1 * 3 + 2];
      const x2 = positions[i2 * 3 + 0], y2 = positions[i2 * 3 + 1], z2 = positions[i2 * 3 + 2];

      const u0 = uvs[i0 * 2 + 0], v0 = uvs[i0 * 2 + 1];
      const u1 = uvs[i1 * 2 + 0], v1 = uvs[i1 * 2 + 1];
      const u2 = uvs[i2 * 2 + 0], v2 = uvs[i2 * 2 + 1];

      const dx1 = x1 - x0, dy1 = y1 - y0, dz1 = z1 - z0;
      const dx2 = x2 - x0, dy2 = y2 - y0, dz2 = z2 - z0;

      const du1 = u1 - u0, dv1 = v1 - v0;
      const du2 = u2 - u0, dv2 = v2 - v0;

      const denom = du1 * dv2 - du2 * dv1;
      const r = Math.abs(denom) > 1e-8 ? (1.0 / denom) : 0.0;

      const sx = (dv2 * dx1 - dv1 * dx2) * r;
      const sy = (dv2 * dy1 - dv1 * dy2) * r;
      const sz = (dv2 * dz1 - dv1 * dz2) * r;

      const tx = (du1 * dx2 - du2 * dx1) * r;
      const ty = (du1 * dy2 - du2 * dy1) * r;
      const tz = (du1 * dz2 - du2 * dz1) * r;

      tan1[i0 * 3 + 0] += sx; tan1[i0 * 3 + 1] += sy; tan1[i0 * 3 + 2] += sz;
      tan1[i1 * 3 + 0] += sx; tan1[i1 * 3 + 1] += sy; tan1[i1 * 3 + 2] += sz;
      tan1[i2 * 3 + 0] += sx; tan1[i2 * 3 + 1] += sy; tan1[i2 * 3 + 2] += sz;

      tan2[i0 * 3 + 0] += tx; tan2[i0 * 3 + 1] += ty; tan2[i0 * 3 + 2] += tz;
      tan2[i1 * 3 + 0] += tx; tan2[i1 * 3 + 1] += ty; tan2[i1 * 3 + 2] += tz;
      tan2[i2 * 3 + 0] += tx; tan2[i2 * 3 + 1] += ty; tan2[i2 * 3 + 2] += tz;
    }

    for (let i = 0; i < vertCount; i++)
    {
      const nx = normals[i * 3 + 0];
      const ny = normals[i * 3 + 1];
      const nz = normals[i * 3 + 2];

      const tx = tan1[i * 3 + 0];
      const ty = tan1[i * 3 + 1];
      const tz = tan1[i * 3 + 2];

      // Gram-Schmidt orthogonalize: T' = normalize(T - N * dot(N, T))
      const ndott = nx * tx + ny * ty + nz * tz;
      let ox = tx - nx * ndott;
      let oy = ty - ny * ndott;
      let oz = tz - nz * ndott;
      const len = Math.hypot(ox, oy, oz);

      if (len > 1e-6)
      {
        const inv = 1.0 / len;
        ox *= inv;
        oy *= inv;
        oz *= inv;
      }
      else
      {
        // Safe orthogonal fallback for degenerate UVs
        if (Math.abs(nz) < 0.999)
        {
          const fl = 1.0 / Math.hypot(-ny, nx);
          ox = -ny * fl; oy = nx * fl; oz = 0.0;
        }
        else
        {
          ox = 1.0; oy = 0.0; oz = 0.0;
        }
      }

      // Check handedness against tan2; flip tangent if UV island is mirrored
      const cx = ny * tz - nz * ty;
      const cy = nz * tx - nx * tz;
      const cz = nx * ty - ny * tx;
      const w = (cx * tan2[i * 3 + 0] + cy * tan2[i * 3 + 1] + cz * tan2[i * 3 + 2]) < 0.0 ? -1.0 : 1.0;

      tangents[i * 3 + 0] = ox * w;
      tangents[i * 3 + 1] = oy * w;
      tangents[i * 3 + 2] = oz * w;
    }

    return tangents;
  }


  draw()
  {
    if (this.count <= 0 || !this.visible) return;
    const gl = this.gl;

    gl.bindVertexArray(this.vao);

    if (this.instanceCount > 0)
    {
      if (this.indexed)
      {
        gl.drawElementsInstanced(this.drawStyle, this.count, gl.UNSIGNED_INT, 0, this.instanceCount);
      }
      else
      {
        gl.drawArraysInstanced(this.drawStyle, 0, this.count, this.instanceCount);
      }
    }
    else if (this.indexed)
    {
      gl.drawElements(this.drawStyle, this.count, gl.UNSIGNED_INT, 0);
    }
    else
    {
      gl.drawArrays(this.drawStyle, 0, this.count);
    }

    gl.bindVertexArray(null);
  }

  destroy()
  {
    const gl = this.gl;

    if (this.vao)
    {
      gl.deleteVertexArray(this.vao);
      this.vao = null;
    }
    for (let i = 0; i < this.vbos.length; i++)
    {
      if (this.vbos[i])
      {
        gl.deleteBuffer(this.vbos[i]);
        this.vbos[i] = null;
        this.vboCapacities[i] = 0;
      }
    }
    if (this.instanceMatrixVBO)
    {
      gl.deleteBuffer(this.instanceMatrixVBO);
      this.instanceMatrixVBO = null;
      this.instanceMatrixCapacity = 0;
    }
    for(const vbo of this.instanceVBOs.values())
    {
      gl.deleteBuffer(vbo);
    }
    this.instanceVBOs.clear();
    this.instanceCapacities.clear();
    if (this.ebo)
    {
      gl.deleteBuffer(this.ebo);
      this.ebo = null;
      this.eboCapacity = 0;
      this.count = 0;
      this.instanceCount = 0;
    }
  }
}

