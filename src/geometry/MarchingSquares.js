import { DrawMode, BufferUsage } from '../core/Constants.js';
//
// Edge slot indices:
// 4 = Bottom edge (between BL 0 and BR 1)
// 5 = Right edge  (between BR 1 and TR 2)
// 6 = Top edge    (between TL 3 and TR 2)
// 7 = Left edge   (between BL 0 and TL 3)

const EDGE_SEGMENTS = [
  Int8Array.of(),           // 0:  Empty
  Int8Array.of(7, 4),       // 1:  BL solid      -> Left to Bottom
  Int8Array.of(4, 5),       // 2:  BR solid      -> Bottom to Right
  Int8Array.of(7, 5),       // 3:  BL + BR solid -> Left to Right
  Int8Array.of(5, 6),       // 4:  TR solid      -> Right to Top
  Int8Array.of(),           // 5:  Saddle BL+TR  -> resolved dynamically
  Int8Array.of(4, 6),       // 6:  BR + TR solid -> Bottom to Top
  Int8Array.of(7, 6),       // 7:  All except TL -> Left to Top
  Int8Array.of(6, 7),       // 8:  TL solid      -> Top to Left
  Int8Array.of(6, 4),       // 9:  BL + TL solid -> Top to Bottom
  Int8Array.of(),           // 10: Saddle BR+TL  -> resolved dynamically
  Int8Array.of(6, 5),       // 11: All except TR -> Top to Right
  Int8Array.of(5, 7),       // 12: TR + TL solid -> Right to Left
  Int8Array.of(5, 4),       // 13: All except BR -> Right to Bottom
  Int8Array.of(4, 7),       // 14: All except BL -> Bottom to Left
  Int8Array.of()            // 15: Full
];


const CAP_TRIANGLES = [
  Int8Array.of(),                              // 0:  Empty
  Int8Array.of(0, 4, 7),                       // 1:  BL
  Int8Array.of(4, 1, 5),                       // 2:  BR
  Int8Array.of(0, 1, 5,  0, 5, 7),             // 3:  BL + BR
  Int8Array.of(5, 2, 6),                       // 4:  TR
  Int8Array.of(),                              // 5:  Saddle BL+TR -> resolved dynamically
  Int8Array.of(4, 1, 2,  4, 2, 6),             // 6:  BR + TR
  Int8Array.of(0, 1, 2,  0, 2, 6,  0, 6, 7),   // 7:  All except TL
  Int8Array.of(7, 6, 3),                       // 8:  TL
  Int8Array.of(0, 4, 6,  0, 6, 3),             // 9:  BL + TL
  Int8Array.of(),                              // 10: Saddle BR+TL -> resolved dynamically
  Int8Array.of(0, 1, 5,  0, 5, 6,  0, 6, 3),   // 11: All except TR
  Int8Array.of(7, 5, 2,  7, 2, 3),             // 12: TR + TL
  Int8Array.of(0, 4, 5,  0, 5, 2,  0, 2, 3),   // 13: All except BR
  Int8Array.of(4, 1, 2,  4, 2, 3,  4, 3, 7),   // 14: All except BL
  Int8Array.of(0, 1, 2,  0, 2, 3)              // 15: Full
];

export class DeformableTerrain
{
  constructor(data, xmin, xmax, ymin, ymax, Nx, Ny)
  {
    this.data = data;
    this.xmin = Math.min(xmin, xmax);
    this.xmax = Math.max(xmin, xmax);
    this.ymin = Math.min(ymin, ymax);
    this.ymax = Math.max(ymin, ymax);
    this.Nx = Nx;
    this.Ny = Ny;
    this.threshold = 0.5;
    this.dirty = true;
    this.areaMesh = null;
    this.edgeMesh = null;
    this.border = null;
    this.dx = (this.xmax - this.xmin) / (Nx - 1);
    this.dy = (this.ymax - this.ymin) / (Ny - 1);
    this.z = 0.0;
    this.uScale = 1.0 / (this.xmax - this.xmin);
    this.vScale = 1.0 / (this.ymax - this.ymin);
    this.normalFn = null;
    this.mesher = new MarchingSquares(this);
  }

  update(gfx)
  {
    if (!this.dirty) return;

    this.areaMesh = this.mesher.buildCapMesh(gfx, this.areaMesh);
    this.edgeMesh = this.mesher.extractSegments(gfx, this.edgeMesh);

    this.dirty = false;
  }


  getValue(i, j)
  {
    if(i < 0 || i >= this.Nx) return 0;
    if(j < 0 || j >= this.Ny) return 0;
    return this.data[i * this.Ny + j];
  }

  setValue(i, j, value)
  {
    if(i < 0 || i >= this.Nx) return;
    if(j < 0 || j >= this.Ny) return;
    const idx = i * this.Ny + j;
    if(this.data[idx] !== value)
    {
      this.data[idx] = value;
      this.dirty = true;
    }
  }

  sample(x, y)
  {
    const fx = (x - this.xmin) / this.dx;
    const fy = (y - this.ymin) / this.dy;
    const i = Math.floor(fx);
    const j = Math.floor(fy);

    if (i < 0 || i >= this.Nx - 1 || j < 0 || j >= this.Ny - 1) return 0.0;

    const tx = fx - i;
    const ty = fy - j;

    const v00 = this.getValue(i, j);
    const v10 = this.getValue(i+1, j);
    const v01 = this.getValue(i, j+1);
    const v11 = this.getValue(i+1, j+1);

    const b = v00 + (v10 - v00) * tx;
    const t = v01 + (v11 - v01) * tx;
    return b + (t - b) * ty;
  }

  /** Returns outward unit normal [nx, ny] pointing from solid toward empty space. */
  getNormal(x, y)
  {
    // Central difference using grid step (dx, dy)
    const gx = (this.sample(x + this.dx, y) - this.sample(x - this.dx, y)) / (2.0 * this.dx);
    const gy = (this.sample(x, y + this.dy) - this.sample(x, y - this.dy)) / (2.0 * this.dy);

    // Negate gradient because solid is high value (>= threshold) and empty is low
    const len = Math.hypot(gx, gy);
    if (len < 1e-6) return [0.0, 1.0];
    return [-gx / len, -gy / len];
  }

  /** Ray-vs-segments intersection. Returns closest { t, x, y, nx, ny } or null. */
  raycast(ox, oy, dx, dy, maxDist = Infinity)
  {
    const border = this.border;
    if (!border || border.length === 0) return null;

    let bestT = maxDist;
    let hitNx = 0, hitNy = 0;
    let hit = false;

    for (let k = 0; k < border.length; k += 6)
    {
      const x1 = border[k],     y1 = border[k + 1];
      const x2 = border[k + 3], y2 = border[k + 4];
      const sx = x2 - x1,       sy = y2 - y1;

      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) < 1e-7) continue; // Parallel

      const qpx = x1 - ox, qpy = y1 - oy;
      const t = (qpx * sy - qpy * sx) / denom;
      const u = (qpx * dy - qpy * dx) / denom;

      if (t >= 0.0 && t < bestT && u >= 0.0 && u <= 1.0)
      {
        bestT = t;
        const invLen = 1.0 / Math.hypot(sx, sy);
        hitNx =  sy * invLen; // Outward normal for CCW contour
        hitNy = -sx * invLen;
        hit = true;
      }
    }

    return hit ? { t: bestT, x: ox + dx * bestT, y: oy + dy * bestT, nx: hitNx, ny: hitNy } : null;
  }


  destroy()
  {
    if(this.edgeMesh) 
    {
      this.edgeMesh.destroy();
      this.edgeMesh = null;
    }
    if(this.areaMesh) 
    {
      this.areaMesh.destroy();
      this.areaMesh = null;
    }
  }
}

export class MarchingSquares
{
  constructor(terrain)
  {
    const Nx = terrain.Nx;
    const Ny = terrain.Ny;

    this.terrain = terrain;
    this.cellInfo = {mask: 0, connected: false, p0: 0, p1: 0, p2: 0, p3: 0};
    this.slots = new Int32Array(8);
    const maxCells = (Nx - 1) * (Ny - 1);
    this.vertices = new Float32Array(Nx * Ny * 9);
    this.indices = new Uint32Array(maxCells * 12);
    this.corners = new Int32Array(Nx * Ny).fill(-1);
    this.hEdges = new Int32Array((Nx-1) * Ny).fill(-1);
    this.vEdges = new Int32Array(Nx * (Ny-1)).fill(-1);
    this.segments = new Float32Array(maxCells * 12);
    
    this.vertexCount = 0;
    this.indexCount = 0;
    this.segPointCount = 0;
  }

  getHEdge(i, j, p0, p1)
  {
    const idx = i*this.terrain.Ny + j;
    if(this.hEdges[idx] === -1)
    {
      const t = this.terrain.threshold;
      const alpha = Math.abs(p1-p0) < 1e-6 ? 0.5 :(t- p0) / (p1 - p0);
      const x = this.terrain.xmin + (i + alpha) * this.terrain.dx;
      const y = this.terrain.ymin + j * this.terrain.dy;
      this.hEdges[idx] = this.addVertex(x, y);
    }

    return this.hEdges[idx];
  }

  getVEdge(i, j, p0, p1)
  {
    const idx = i*(this.terrain.Ny - 1) + j;
    if(this.vEdges[idx] === -1)
    {
      const t = this.terrain.threshold;
      const alpha = Math.abs(p1-p0) < 1e-6 ? 0.5 :(t- p0) / (p1 - p0);
      const x = this.terrain.xmin + i * this.terrain.dx;
      const y = this.terrain.ymin + (j + alpha) * this.terrain.dy;
      this.vEdges[idx] = this.addVertex(x, y);
    }

    return this.vEdges[idx];
  }

  addVertex(x, y)
  {
    this.vertices[this.vertexCount * 3 + 0] = x;
    this.vertices[this.vertexCount * 3 + 1] = y;
    this.vertices[this.vertexCount * 3 + 2] = this.terrain.z;
    return this.vertexCount++;
  }

  // returns vertex if it exists, creates one if it doesnt
  getCorner(i, j)
  {
    const idx = i*this.terrain.Ny + j;
    if(this.corners[idx] === -1)
    {
      const x = this.terrain.xmin + i * this.terrain.dx;
      const y = this.terrain.ymin + j * this.terrain.dy;
      this.corners[idx] = this.addVertex(x, y);
    }

    return this.corners[idx];
  }

  buildCapMesh(gfx, mesh = null)
  {
    if(!mesh) mesh = gfx.createMesh();

    const Nx = this.terrain.Nx;
    const Ny = this.terrain.Ny;
    const z = this.terrain.z;

    this.corners.fill(-1);
    this.hEdges.fill(-1);
    this.vEdges.fill(-1);
    this.slots.fill(-1); 
    this.vertexCount = 0;
    this.indexCount = 0;

    for(let i = 0; i<Nx-1; i++)
    {
      for(let j = 0; j<Ny-1; j++)
      {
        const cell = this.evalCell(i, j);
        const mask = cell.mask;

        if(mask === 0) continue;

        if(mask & 1) this.slots[0] = this.getCorner(i, j);
        if(mask & 2) this.slots[1] = this.getCorner(i+1, j);
        if(mask & 4) this.slots[2] = this.getCorner(i+1, j+1);
        if(mask & 8) this.slots[3] = this.getCorner(i, j+1);

        if(((mask & 1) !== 0) !== ((mask & 2) !== 0)) 
          this.slots[4] = this.getHEdge(i, j, cell.p0, cell.p1);
        if(((mask & 2) !== 0) !== ((mask & 4) !== 0)) 
          this.slots[5] = this.getVEdge(i+1, j, cell.p1, cell.p2);
        if(((mask & 8) !== 0) !== ((mask & 4) !== 0)) 
          this.slots[6] = this.getHEdge(i, j+1, cell.p3, cell.p2);
        if(((mask & 1) !== 0) !== ((mask & 8) !== 0)) 
          this.slots[7] = this.getVEdge(i, j, cell.p0, cell.p3);

        let tris = CAP_TRIANGLES[mask];
        if (mask === 5) 
        {
          tris = cell.connected
            ? Int8Array.of(0, 4, 5, 0, 5, 2, 0, 2, 6, 0, 6, 7)
            : Int8Array.of(0, 4, 7, 5, 2, 6);
        } 
        else if (mask === 10) 
        {
          tris = cell.connected
            ? Int8Array.of(4, 1, 5, 4, 5, 6, 4, 6, 3, 4, 3, 7)
            : Int8Array.of(4, 1, 5, 7, 6, 3);
        }

        for (let k = 0; k < tris.length; k++) {
          this.indices[this.indexCount++] = this.slots[tris[k]];
        }
      }
    }

    if(this.indexCount === 0) 
    {
      mesh.count = 0;
      return mesh;
    }

    mesh.uploadPositions(this.vertices.subarray(0, this.vertexCount * 3));
    mesh.uploadIndices(this.indices.subarray(0, this.indexCount));

    const normals = new Float32Array(this.vertexCount * 3);
    const tangents = new Float32Array(this.vertexCount * 3);
    const uvs = new Float32Array(this.vertexCount * 2);
    for (let v = 0; v < this.vertexCount; v++) 
    {
      const vx = this.vertices[v*3];
      const vy = this.vertices[v*3+1];
      if(this.terrain.normalFn)
      {
        const n = this.terrain.normalFn(vx, vy)
        normals[v * 3 + 0] = n[0]; 
        normals[v * 3 + 1] = n[1]; 
        normals[v * 3 + 2] = n[2]; 
        tangents[v * 3 + 0] = n[2]; 
        tangents[v * 3 + 1] = 0.0; 
        tangents[v * 3 + 2] = -n[0]; 
      }
      else
      {
        normals[v * 3 + 2] = 1.0; // (0, 0, +1) up
        tangents[v*3] = 1.0;
      }
      uvs[v*2+0] = (vx-this.terrain.xmin) * this.terrain.uScale;
      uvs[v*2+1] = (vy-this.terrain.ymin) * this.terrain.vScale;
    }
    mesh.uploadNormals(normals);
    mesh.uploadTangents(tangents);
    mesh.uploadUVs(uvs);

    return mesh;
  }

  //Extracts the isoline
  extractSegments(gfx, mesh)
  {
    if(!mesh)
    {
      mesh = gfx.createMesh();
      mesh.setDrawMode(DrawMode.LINES);
    }

    const Nx = this.terrain.Nx;
    const Ny = this.terrain.Ny;
    const z = this.terrain.z;

    this.slots.fill(-1);
    this.segPointCount = 0;

    for(let i = 0; i<Nx-1; i++)
    {
      for(let j = 0; j<Ny-1; j++)
      {
        const cell = this.evalCell(i, j);
        const mask = cell.mask;

        if(mask === 0 || mask === 15) continue;

        if(((mask & 1) !== 0) !== ((mask & 2) !== 0)) 
          this.slots[4] = this.hEdges[i * Ny + j];
        if(((mask & 2) !== 0) !== ((mask & 4) !== 0)) 
          this.slots[5] = this.vEdges[(i + 1) * (Ny - 1) + j];
        if(((mask & 8) !== 0) !== ((mask & 4) !== 0)) 
          this.slots[6] = this.hEdges[i * Ny + j + 1];
        if(((mask & 1) !== 0) !== ((mask & 8) !== 0)) 
          this.slots[7] = this.vEdges[i * (Ny - 1) + j];

        let edge = EDGE_SEGMENTS[mask];
        if (mask === 5) 
        {
          edge = cell.connected ? Int8Array.of(7, 6, 5, 4) : Int8Array.of(7, 4, 5, 6);
        } 
        else if (mask === 10) 
        {
          edge = cell.connected ? Int8Array.of(6, 5, 4, 7) : Int8Array.of(6, 7, 4, 5);
        }

        for (let k = 0; k < edge.length; k++) 
        {
          const vBase = this.slots[edge[k]] * 3;
          const vx = this.vertices[vBase + 0];
          const vy = this.vertices[vBase + 1];

          const p3 = this.segPointCount * 3;

          this.segments[p3 + 0] = vx;
          this.segments[p3 + 1] = vy;
          this.segments[p3 + 2] = z;

          this.segPointCount++;
        }
      }
    }

    if(this.segPointCount === 0)
    {
      mesh.count = 0;
      this.terrain.border = this.segments.subarray(0, this.segPointCount*3);
      return mesh;
    }

    this.terrain.border = this.segments.subarray(0, this.segPointCount*3);

    mesh.uploadPositions(this.terrain.border);
    return mesh;
  }

  submitShadows(shadow1D, mode = "gpu")
  {
    const border = this.terrain.border;
    if (!border || border.length === 0) return;

    if(mode === "cpu") 
    {
      for (let k = 0; k < border.length; k += 6) 
      {
        shadow1D.addSegmentShadow(border[k+3], border[k+4], border[k], border[k+1]);
      }
    } 
    else 
    {
      for (let k = 0; k < border.length; k += 6) 
      {
        shadow1D.pushGpuSegment(border[k+3], border[k+4], border[k], border[k+1]);
      }
    }
  }


  evalCell(i, j)
  {
    const c = this.cellInfo;
    if(i < 0 || i >= this.terrain.Nx-1 || j < 0 || j >= this.terrain.Ny-1)
    {
      c.mask = 0;
      c.connected = false;
      c.p0 = c.p1 = c.p2 = c.p3 = 0;
      return c;
    }

    const p0 = this.terrain.getValue(i, j);
    const p1 = this.terrain.getValue(i+1, j);
    const p2 = this.terrain.getValue(i+1, j+1);
    const p3 = this.terrain.getValue(i, j+1);

    const t = this.terrain.threshold;
    const b0 = p0 >= t ? 1 : 0; 
    const b1 = p1 >= t ? 1 : 0; 
    const b2 = p2 >= t ? 1 : 0; 
    const b3 = p3 >= t ? 1 : 0; 

    const mask = (b3 << 3) | (b2 << 2) | (b1 << 1) | b0;

    c.mask = mask;
    c.connected = (mask === 5 || mask === 10) ?
      (0.25 * (p0 + p1 + p2 + p3) >= t) : false;
    c.p0 = p0; 
    c.p1 = p1; 
    c.p2 = p2;
    c.p3 = p3;

    return c; 
  }
}
