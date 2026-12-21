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

// Saddle cases (center = 0.25 * (p0 + p1 + p2 + p3) >= threshold):
// mask === 5:  connected ? Int8Array.of(7, 6, 5, 4) : Int8Array.of(7, 4, 5, 6)
// mask === 10: connected ? Int8Array.of(6, 5, 4, 7) : Int8Array.of(6, 7, 4, 5)

// Corner slots: 0 = BL, 1 = BR, 2 = TR, 3 = TL
// Edge slots:   4 = Bottom, 5 = Right, 6 = Top, 7 = Left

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

// Saddle cap cases:
// mask === 5:  connected ? Int8Array.of(0, 4, 5, 0, 5, 2, 0, 2, 6, 0, 6, 7) : Int8Array.of(0, 4, 7, 5, 2, 6)
// mask === 10: connected ? Int8Array.of(4, 1, 5, 4, 5, 6, 4, 6, 3, 4, 3, 7) : Int8Array.of(4, 1, 5, 7, 6, 3)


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
  }

  update(gfx)
  {
    if (!this.dirty) return;

    if (!this.areaMesh) this.areaMesh = gfx.createMesh();
    if (!this.edgeMesh)
    {
      this.edgeMesh = gfx.createMesh();
      this.edgeMesh.setDrawMode(DrawMode.LINES);
    }

    MarchingSquares.extractSegments(this);
    MarchingSquares.buildCapMesh(this);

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
    if(i < 0 || i >= this.Nx) return 0;
    if(j < 0 || j >= this.Ny) return 0;
    const idx = i * this.Ny + j;
    if(this.data[idx] !== value)
    {
      this.data[idx] = value;
      this.dirty = true;
    }
  }

  /** Bilinearly interpolates the scalar field at world (x, y). */
  sample(x, y)
  {
    const fx = (x - this.xmin) / this.dx;
    const fy = (y - this.ymin) / this.dy;
    const i = Math.floor(fx);
    const j = Math.floor(fy);

    if (i < 0 || i >= this.Nx - 1 || j < 0 || j >= this.Ny - 1) return 0.0;

    const tx = fx - i;
    const ty = fy - j;

    const v00 = this.getValue(i,     j);
    const v10 = this.getValue(i + 1, j);
    const v01 = this.getValue(i,     j + 1);
    const v11 = this.getValue(i + 1, j + 1);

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
  static raycast(terrain, ox, oy, dx, dy, maxDist = Infinity)
  {
    const border = terrain.border;
    if (!border || border.length === 0) return null;

    let bestT = maxDist;
    let hitNx = 0, hitNy = 0;
    let hit = false;

    for (let k = 0; k < border.length; k += 4)
    {
      const x1 = border[k],     y1 = border[k + 1];
      const x2 = border[k + 2], y2 = border[k + 3];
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
  constructor()
  {}

  static extractSegments(terrain)
  {
    const Nx = terrain.Nx;
    const Ny = terrain.Ny;
    const dx = terrain.dx;
    const dy = terrain.dy;
    const z = terrain.z;
    const threshold = terrain.threshold;

    let segments2D = [];
    let segments3D = [];

    const getHEdge = (i, j, p0, p1) =>
    {
      const alpha = Math.abs(p1-p0) < 1e-6 ? 0.5 :(threshold - p0) / (p1 - p0);
      const x = terrain.xmin + (i + alpha) * dx;
      const y = terrain.ymin + j * dy;
      return [x, y];
    }

    const getVEdge = (i, j, p0, p1) =>
    {
      const alpha = Math.abs(p1-p0) < 1e-6 ? 0.5 :(threshold - p0) / (p1 - p0);
      const x = terrain.xmin + i * dx;
      const y = terrain.ymin + (j + alpha) * dy;
      return [x, y]
    }


    let slots = [null, null, null, null];

    for(let i = 0; i<terrain.Nx-1; i++)
    {
      for(let j = 0; j<terrain.Ny-1; j++)
      {
        const cell = this.evalCell(i, j, terrain);
        const mask = cell.mask;

        if(mask === 0 || mask === 15) continue;

        if(((mask & 1) !== 0) !== ((mask & 2) !== 0)) 
          slots[0] = getHEdge(i, j, cell.p0, cell.p1);
        if(((mask & 2) !== 0) !== ((mask & 4) !== 0)) 
          slots[1] = getVEdge(i+1, j, cell.p1, cell.p2);
        if(((mask & 8) !== 0) !== ((mask & 4) !== 0)) 
          slots[2] = getHEdge(i, j+1, cell.p3, cell.p2);
        if(((mask & 1) !== 0) !== ((mask & 8) !== 0)) 
          slots[3] = getVEdge(i, j, cell.p0, cell.p3);

        let edge = EDGE_SEGMENTS[mask];
        if (mask === 5) 
        {
          edge = cell.connected
            ? Int8Array.of(7, 6, 5, 4)
            : Int8Array.of(7, 4, 5, 6);
        } 
        else if (mask === 10) 
        {
          edge = cell.connected
            ? Int8Array.of(6, 5, 4, 7)
            : Int8Array.of(6, 7, 4, 5);
        }

        for (let k = 0; k < edge.length; k++) {
          const pt = slots[edge[k] - 4];
          segments2D.push(pt[0], pt[1]);
          segments3D.push(pt[0], pt[1], z);
        }
      }
    }

    if(segments2D.length === 0)
    {
      if(terrain.edgeMesh) terrain.edgeMesh.count = 0;
      terrain.border = new Float32Array(0);
      return;
    }

    terrain.edgeMesh.uploadPositions(new Float32Array(segments3D));
    terrain.border = new Float32Array(segments2D);
  }

  static buildCapMesh(terrain)
  {
    const Nx = terrain.Nx;
    const Ny = terrain.Ny;
    const dx = terrain.dx;
    const dy = terrain.dy;
    const z = terrain.z;
    const threshold = terrain.threshold;
    const corners = new Int32Array(Nx * Ny).fill(-1);
    const hEdges = new Int32Array((Nx-1) * Ny).fill(-1);
    const vEdges = new Int32Array(Nx * (Ny-1)).fill(-1);

    let vertices = [];
    let indices = [];

    const addVertex = (x, y) =>
    {
      const index = vertices.length / 3;
      vertices.push(x, y, z);
      return index;
    }

    const getCorner = (i, j) =>
    {
      const idx = i*Ny + j;
      if(corners[idx] === -1)
      {
        const x = terrain.xmin + i * dx;
        const y = terrain.ymin + j * dy;
        corners[idx] = addVertex(x, y);
      }

      return corners[idx];
    }

    const getHEdge = (i, j, p0, p1) =>
    {
      const idx = i*Ny + j;
      if(hEdges[idx] === -1)
      {
        const alpha = Math.abs(p1-p0) < 1e-6 ? 0.5 :(threshold - p0) / (p1 - p0);
        const x = terrain.xmin + (i + alpha) * dx;
        const y = terrain.ymin + j * dy;
        hEdges[idx] = addVertex(x, y);
      }

      return hEdges[idx];
    }

    const getVEdge = (i, j, p0, p1) =>
    {
      const idx = i*(Ny - 1) + j;
      if(vEdges[idx] === -1)
      {
        const alpha = Math.abs(p1-p0) < 1e-6 ? 0.5 :(threshold - p0) / (p1 - p0);
        const x = terrain.xmin + i * dx;
        const y = terrain.ymin + (j + alpha) * dy;
        vEdges[idx] = addVertex(x, y);
      }

      return vEdges[idx];
    }


    let slots = new Int32Array(8);

    for(let i = 0; i<terrain.Nx-1; i++)
    {
      for(let j = 0; j<terrain.Ny-1; j++)
      {
        const cell = this.evalCell(i, j, terrain);
        const mask = cell.mask;

        if(mask === 0) continue;

        if(mask & 1) slots[0] = getCorner(i, j);
        if(mask & 2) slots[1] = getCorner(i+1, j);
        if(mask & 4) slots[2] = getCorner(i+1, j+1);
        if(mask & 8) slots[3] = getCorner(i, j+1);

        if(((mask & 1) !== 0) !== ((mask & 2) !== 0)) 
          slots[4] = getHEdge(i, j, cell.p0, cell.p1);
        if(((mask & 2) !== 0) !== ((mask & 4) !== 0)) 
          slots[5] = getVEdge(i+1, j, cell.p1, cell.p2);
        if(((mask & 8) !== 0) !== ((mask & 4) !== 0)) 
          slots[6] = getHEdge(i, j+1, cell.p3, cell.p2);
        if(((mask & 1) !== 0) !== ((mask & 8) !== 0)) 
          slots[7] = getVEdge(i, j, cell.p0, cell.p3);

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
          indices.push(slots[tris[k]]);
        }
      }
    }

    if(indices.length === 0) 
    {
      if(terrain.areaMesh) terrain.areaMesh.count = 0;
      return;
    }

    terrain.areaMesh.uploadPositions(new Float32Array(vertices));
    terrain.areaMesh.uploadIndices(new Uint32Array(indices));

    const vertCount = vertices.length / 3;
    const normals = new Float32Array(vertCount * 3);
    const tangents = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    for (let v = 0; v < vertCount; v++) 
    {
      const vx = vertices[v*3];
      const vy = vertices[v*3+1];
      if(terrain.normalFn)
      {
        const n = terrain.normalFn(vx, vy)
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
      uvs[v*2+0] = (vx-terrain.xmin) * terrain.uScale;
      uvs[v*2+1] = (vy-terrain.ymin) * terrain.vScale;
    }
    terrain.areaMesh.uploadNormals(normals);
    terrain.areaMesh.uploadTangents(tangents);
    terrain.areaMesh.uploadUVs(uvs);
  }

  static submitShadows(shadow1D, terrain, mode = "gpu")
  {
    const border = terrain.border;
    if (!border || border.length === 0) return;

    if(mode === "cpu") 
    {
      for (let k = 0; k < border.length; k += 4) 
      {
        shadow1D.addSegmentShadow(border[k+2], border[k+3], border[k], border[k+1]);
      }
    } 
    else 
    {
      for (let k = 0; k < border.length; k += 4) 
      {
        shadow1D.pushGpuSegment(border[k+2], border[k+3], border[k], border[k+1]);
      }
    }
  }


  static evalCell(i, j, terrain)
  {
    if(i < 0 || i >= terrain.Nx-1 || j < 0 || j >= terrain.Ny-1) 
      return {mask:0, connected:false, p0:0, p1:0, p2:0, p3:0} 

    const p0 = terrain.getValue(i, j);
    const p1 = terrain.getValue(i+1, j);
    const p2 = terrain.getValue(i+1, j+1);
    const p3 = terrain.getValue(i, j+1);

    const t = terrain.threshold;
    const b0 = p0 >= t ? 1 : 0; 
    const b1 = p1 >= t ? 1 : 0; 
    const b2 = p2 >= t ? 1 : 0; 
    const b3 = p3 >= t ? 1 : 0; 

    const mask = (b3 << 3) | (b2 << 2) | (b1 << 1) | b0;

    const connected = (mask === 5 || mask === 10) ?
      (0.25 * (p0 + p1 + p2 + p3) >= t) : false;
    return {mask, connected, p0, p1, p2, p3} 
  }

  /**
   * Grid-accelerated 2D raycast using Amanatides & Woo DDA + cell mask testing.
   * Returns { t, x, y, nx, ny, i, j } on hit, or null.
   */
  static raycast(terrain, ox, oy, dirX, dirY, maxDist = Infinity)
  {
    const { xmin, xmax, ymin, ymax, dx, dy, Nx, Ny, threshold } = terrain;
    const cols = Nx - 1;
    const rows = Ny - 1;

    // 1. Clip ray to terrain AABB [xmin..xmax, ymin..ymax]
    let tMin = 0.0;
    let tMax = maxDist;

    if (Math.abs(dirX) < 1e-8)
    {
      if (ox < xmin || ox > xmax) return null;
    }
    else
    {
      const invDx = 1.0 / dirX;
      let tx1 = (xmin - ox) * invDx;
      let tx2 = (xmax - ox) * invDx;
      if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
      tMin = Math.max(tMin, tx1);
      tMax = Math.min(tMax, tx2);
      if (tMin > tMax) return null;
    }

    if (Math.abs(dirY) < 1e-8)
    {
      if (oy < ymin || oy > ymax) return null;
    }
    else
    {
      const invDy = 1.0 / dirY;
      let ty1 = (ymin - oy) * invDy;
      let ty2 = (ymax - oy) * invDy;
      if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
      tMin = Math.max(tMin, ty1);
      tMax = Math.min(tMax, ty2);
      if (tMin > tMax) return null;
    }

    // 2. Initialize DDA cell coordinates at entry point
    const startX = ox + dirX * (tMin + 1e-6);
    const startY = oy + dirY * (tMin + 1e-6);

    let i = Math.max(0, Math.min(cols - 1, Math.floor((startX - xmin) / dx)));
    let j = Math.max(0, Math.min(rows - 1, Math.floor((startY - ymin) / dy)));

    const stepI = dirX >= 0 ? 1 : -1;
    const stepJ = dirY >= 0 ? 1 : -1;

    const tDeltaX = Math.abs(dirX) > 1e-8 ? Math.abs(dx / dirX) : Infinity;
    const tDeltaY = Math.abs(dirY) > 1e-8 ? Math.abs(dy / dirY) : Infinity;

    const nextGridX = xmin + (stepI > 0 ? (i + 1) : i) * dx;
    const nextGridY = ymin + (stepJ > 0 ? (j + 1) : j) * dy;

    let tMaxX = Math.abs(dirX) > 1e-8 ? tMin + (nextGridX - startX) / dirX : Infinity;
    let tMaxY = Math.abs(dirY) > 1e-8 ? tMin + (nextGridY - startY) / dirY : Infinity;

    // Reusable edge points for boundary cell testing
    const pts = [[0, 0], [0, 0], [0, 0], [0, 0]];
    let tCurrent = tMin;

    // 3. March cell-by-cell along the ray
    while (i >= 0 && i < cols && j >= 0 && j < rows && tCurrent <= tMax)
    {
      const cell = this.evalCell(i, j, terrain);
      const mask = cell.mask;

      // Immediate hit if ray enters inside solid interior
      if (mask === 15)
      {
        return {
          t: tCurrent,
          x: ox + dirX * tCurrent,
          y: oy + dirY * tCurrent,
          nx: -dirX,
          ny: -dirY,
          i,
          j
        };
      }

      // Only test segment intersection on boundary cells (mask 1..14)
      if (mask !== 0)
      {
        const x0 = xmin + i * dx;
        const y0 = ymin + j * dy;

        if (((mask & 1) !== 0) !== ((mask & 2) !== 0))
        {
          const d = cell.p1 - cell.p0;
          const a = Math.abs(d) < 1e-6 ? 0.5 : (threshold - cell.p0) / d;
          pts[0][0] = x0 + a * dx; pts[0][1] = y0;
        }
        if (((mask & 2) !== 0) !== ((mask & 4) !== 0))
        {
          const d = cell.p2 - cell.p1;
          const a = Math.abs(d) < 1e-6 ? 0.5 : (threshold - cell.p1) / d;
          pts[1][0] = x0 + dx; pts[1][1] = y0 + a * dy;
        }
        if (((mask & 8) !== 0) !== ((mask & 4) !== 0))
        {
          const d = cell.p2 - cell.p3;
          const a = Math.abs(d) < 1e-6 ? 0.5 : (threshold - cell.p3) / d;
          pts[2][0] = x0 + a * dx; pts[2][1] = y0 + dy;
        }
        if (((mask & 1) !== 0) !== ((mask & 8) !== 0))
        {
          const d = cell.p3 - cell.p0;
          const a = Math.abs(d) < 1e-6 ? 0.5 : (threshold - cell.p0) / d;
          pts[3][0] = x0; pts[3][1] = y0 + a * dy;
        }

        let edge = EDGE_SEGMENTS[mask];
        if (mask === 5)  edge = cell.connected ? Int8Array.of(7, 6, 5, 4) : Int8Array.of(7, 4, 5, 6);
        if (mask === 10) edge = cell.connected ? Int8Array.of(6, 5, 4, 7) : Int8Array.of(6, 7, 4, 5);

        let bestT = Infinity;
        let hitNx = 0, hitNy = 0;

        for (let k = 0; k < edge.length; k += 2)
        {
          const pA = pts[edge[k] - 4];
          const pB = pts[edge[k + 1] - 4];
          const sx = pB[0] - pA[0];
          const sy = pB[1] - pA[1];

          const denom = dirX * sy - dirY * sx;
          if (Math.abs(denom) < 1e-7) continue;

          const qpx = pA[0] - ox;
          const qpy = pA[1] - oy;
          const t = (qpx * sy - qpy * sx) / denom;
          const u = (qpx * dirY - qpy * dirX) / denom;

          if (t >= 0.0 && t <= maxDist && t < bestT && u >= 0.0 && u <= 1.0)
          {
            bestT = t;
            const invLen = 1.0 / Math.hypot(sx, sy);
            hitNx =  sy * invLen;
            hitNy = -sx * invLen;
          }
        }

        if (bestT < Infinity)
        {
          return {
            t: bestT,
            x: ox + dirX * bestT,
            y: oy + dirY * bestT,
            nx: hitNx,
            ny: hitNy,
            i,
            j
          };
        }
      }

      // 4. Advance to next grid cell
      if (tMaxX < tMaxY)
      {
        tCurrent = tMaxX;
        tMaxX += tDeltaX;
        i += stepI;
      }
      else
      {
        tCurrent = tMaxY;
        tMaxY += tDeltaY;
        j += stepJ;
      }
    }

    return null;
  }


}
