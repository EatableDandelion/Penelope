import { Mesh } from './Mesh.js';
import { DrawMode, BufferUsage } from '../core/Constants.js';

export class Geometry2D
{
  static createQuad(gfx, width = 1.0, height = 1.0)
  {
    const hw = width * 0.5;
    const hh = height * 0.5;

    const positions = new Float32Array([
      -hw, -hh, 0.0,
       hw, -hh, 0.0,
       hw,  hh, 0.0,
      -hw,  hh, 0.0
    ]);

    const normals = new Float32Array([
      0.0, 0.0, 1.0,
      0.0, 0.0, 1.0,
      0.0, 0.0, 1.0,
      0.0, 0.0, 1.0
    ]);

    const uvs = new Float32Array([
      0.0, 0.0,
      1.0, 0.0,
      1.0, 1.0,
      0.0, 1.0
    ]);

    const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);

    const mesh = gfx.createMesh();
    mesh.uploadPositions(positions);
    mesh.uploadNormals(normals);
    mesh.uploadUVs(uvs);
    mesh.uploadIndices(indices);
    return mesh;
  }

  static createCircle(gfx, radius = 0.5, segments = 32)
  {
    const segs = Math.max(3, segments | 0);
    const vertCount = segs + 1;

    const positions = new Float32Array(vertCount * 3);
    const normals   = new Float32Array(vertCount * 3);
    const uvs       = new Float32Array(vertCount * 2);
    const indices   = new Uint32Array(segs * 3);

    // Center vertex
    positions[0] = 0.0; positions[1] = 0.0; positions[2] = 0.0;
    normals[0]   = 0.0; normals[1]   = 0.0; normals[2]   = 1.0;
    uvs[0]       = 0.5; uvs[1]       = 0.5;

    const step = (Math.PI * 2.0) / segs;

    for (let i = 0; i < segs; ++i)
    {
      const angle = i * step;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const v = i + 1;
      positions[v * 3 + 0] = cos * radius;
      positions[v * 3 + 1] = sin * radius;
      positions[v * 3 + 2] = 0.0;

      normals[v * 3 + 0] = 0.0;
      normals[v * 3 + 1] = 0.0;
      normals[v * 3 + 2] = 1.0;

      uvs[v * 2 + 0] = cos * 0.5 + 0.5;
      uvs[v * 2 + 1] = sin * 0.5 + 0.5;

      const next = (i + 1 === segs) ? 1 : (i + 2);
      indices[i * 3 + 0] = 0;
      indices[i * 3 + 1] = v;
      indices[i * 3 + 2] = next;
    }

    const mesh = gfx.createMesh();
    mesh.uploadPositions(positions);
    mesh.uploadNormals(normals);
    mesh.uploadUVs(uvs);
    mesh.uploadIndices(indices);
    return mesh;
  }

  static createRing(gfx, innerRadius = 0.25, outerRadius = 0.5, segments = 32)
  {
    const segs = Math.max(3, segments | 0);
    const vertCount = segs * 2;

    const positions = new Float32Array(vertCount * 3);
    const normals   = new Float32Array(vertCount * 3);
    const uvs       = new Float32Array(vertCount * 2);
    const indices   = new Uint32Array(segs * 6);

    const step = (Math.PI * 2.0) / segs;
    const invOuter = outerRadius > 1e-6 ? (0.5 / outerRadius) : 0.0;

    for (let i = 0; i < segs; ++i)
    {
      const angle = i * step;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const vIn  = i * 2;
      const vOut = i * 2 + 1;

      positions[vIn * 3 + 0] = cos * innerRadius;
      positions[vIn * 3 + 1] = sin * innerRadius;
      positions[vIn * 3 + 2] = 0.0;

      positions[vOut * 3 + 0] = cos * outerRadius;
      positions[vOut * 3 + 1] = sin * outerRadius;
      positions[vOut * 3 + 2] = 0.0;

      normals[vIn  * 3 + 2] = 1.0;
      normals[vOut * 3 + 2] = 1.0;

      uvs[vIn  * 2 + 0] = cos * innerRadius * invOuter + 0.5;
      uvs[vIn  * 2 + 1] = sin * innerRadius * invOuter + 0.5;
      uvs[vOut * 2 + 0] = cos * 0.5 + 0.5;
      uvs[vOut * 2 + 1] = sin * 0.5 + 0.5;

      const nextIn  = ((i + 1) % segs) * 2;
      const nextOut = nextIn + 1;

      const idx = i * 6;
      indices[idx + 0] = vIn;
      indices[idx + 1] = vOut;
      indices[idx + 2] = nextOut;

      indices[idx + 3] = vIn;
      indices[idx + 4] = nextOut;
      indices[idx + 5] = nextIn;
    }

    const mesh = gfx.createMesh();
    mesh.uploadPositions(positions);
    mesh.uploadNormals(normals);
    mesh.uploadUVs(uvs);
    mesh.uploadIndices(indices);
    return mesh;
  }

  static createPolygon(gfx, flatXY)
  {
    const vertCount = (flatXY.length / 2) | 0;
    if (vertCount < 3)
    {
      throw new Error("Geometry2D.createPolygon requires at least 3 XY vertices.");
    }

    let minX = Infinity, minY = Infinity;
    let maxX = -Infinity, maxY = -Infinity;

    for (let i = 0; i < vertCount; ++i)
    {
      const x = flatXY[i * 2 + 0];
      const y = flatXY[i * 2 + 1];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }

    const invW = (maxX - minX) > 1e-6 ? (1.0 / (maxX - minX)) : 0.0;
    const invH = (maxY - minY) > 1e-6 ? (1.0 / (maxY - minY)) : 0.0;

    const positions = new Float32Array(vertCount * 3);
    const normals   = new Float32Array(vertCount * 3);
    const uvs       = new Float32Array(vertCount * 2);
    const indices   = new Uint32Array((vertCount - 2) * 3);

    for (let i = 0; i < vertCount; ++i)
    {
      const x = flatXY[i * 2 + 0];
      const y = flatXY[i * 2 + 1];

      positions[i * 3 + 0] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = 0.0;

      normals[i * 3 + 2] = 1.0;

      uvs[i * 2 + 0] = (x - minX) * invW;
      uvs[i * 2 + 1] = (y - minY) * invH;
    }

    for (let t = 0; t < vertCount - 2; ++t)
    {
      indices[t * 3 + 0] = 0;
      indices[t * 3 + 1] = t + 1;
      indices[t * 3 + 2] = t + 2;
    }

    const mesh = gfx.createMesh();
    mesh.uploadPositions(positions);
    mesh.uploadNormals(normals);
    mesh.uploadUVs(uvs);
    mesh.uploadIndices(indices);
    return mesh;
  }

  static createGrid(gfx, width = 10.0, height = 10.0, stepX = 1.0, stepY = 1.0)
  {
    const cols = Math.max(1, Math.floor(width / stepX));
    const rows = Math.max(1, Math.floor(height / stepY));

    const lineCount = (cols + 1) + (rows + 1);
    const positions = new Float32Array(lineCount * 6);

    const hw = (cols * stepX) * 0.5;
    const hh = (rows * stepY) * 0.5;

    let ptr = 0;

    // Vertical lines (parallel to Y)
    for (let c = 0; c <= cols; ++c)
    {
      const x = -hw + c * stepX;
      positions[ptr++] = x; positions[ptr++] = -hh; positions[ptr++] = 0.0;
      positions[ptr++] = x; positions[ptr++] =  hh; positions[ptr++] = 0.0;
    }

    // Horizontal lines (parallel to X)
    for (let r = 0; r <= rows; ++r)
    {
      const y = -hh + r * stepY;
      positions[ptr++] = -hw; positions[ptr++] = y; positions[ptr++] = 0.0;
      positions[ptr++] =  hw; positions[ptr++] = y; positions[ptr++] = 0.0;
    }

    const mesh = gfx.createMesh(DrawMode.LINES, BufferUsage.STATIC_DRAW);
    mesh.uploadPositions(positions);
    return mesh;
  }
}

