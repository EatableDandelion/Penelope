import { Mesh } from './Mesh.js';
import { PassID } from './Material.js';
import { LightType } from './Light.js';
import { DrawMode, BufferUsage } from '../core/Constants.js';

export class DebugDraw
{
  constructor(gfx, debugShader, maxLines = 4096, passID = PassID.HUD)
  {
    this.gl = gfx.gl;
    this.maxLines = maxLines;
    this.lineCount = 0;

    // 2 vertices per line: 3 floats pos + 4 floats RGBA color
    this.posBuffer = new Float32Array(maxLines * 6);
    this.colBuffer = new Float32Array(maxLines * 8);

    this.mesh = new Mesh(this.gl, DrawMode.LINES, BufferUsage.DYNAMIC_DRAW);
    this.material = gfx.createMaterial(debugShader, passID);
  }

  setPassID(passID)
  {
    this.material.passID = passID;
  }

  clear()
  {
    this.lineCount = 0;
  }

  drawLine(x1, y1, z1, x2, y2, z2, r = 1.0, g = 1.0, b = 1.0, a = 1.0)
  {
    if (this.lineCount >= this.maxLines) return;

    const pBase = this.lineCount * 6;
    this.posBuffer[pBase + 0] = x1;
    this.posBuffer[pBase + 1] = y1;
    this.posBuffer[pBase + 2] = z1;
    this.posBuffer[pBase + 3] = x2;
    this.posBuffer[pBase + 4] = y2;
    this.posBuffer[pBase + 5] = z2;

    const cBase = this.lineCount * 8;
    this.colBuffer[cBase + 0] = r;
    this.colBuffer[cBase + 1] = g;
    this.colBuffer[cBase + 2] = b;
    this.colBuffer[cBase + 3] = a;
    this.colBuffer[cBase + 4] = r;
    this.colBuffer[cBase + 5] = g;
    this.colBuffer[cBase + 6] = b;
    this.colBuffer[cBase + 7] = a;

    ++this.lineCount;
  }

  drawAxes(x = 0.0, y = 0.0, z = 0.0, length = 1.0)
  {
    this.drawLine(x, y, z, x + length, y, z, 1.0, 0.2, 0.2, 1.0); // +X Red
    this.drawLine(x, y, z, x, y + length, z, 0.2, 1.0, 0.2, 1.0); // +Y Green
    this.drawLine(x, y, z, x, y, z + length, 0.2, 0.4, 1.0, 1.0); // +Z Blue
  }

  drawRay(origin, dir, length = 5.0, r = 1.0, g = 0.9, b = 0.2, a = 1.0)
  {
    const ox = origin.get ? origin.get(0) : origin[0];
    const oy = origin.get ? origin.get(1) : origin[1];
    const oz = origin.get ? origin.get(2) : origin[2];

    const dx = dir.get ? dir.get(0) : dir[0];
    const dy = dir.get ? dir.get(1) : dir[1];
    const dz = dir.get ? dir.get(2) : dir[2];

    this.drawLine(
      ox, oy, oz,
      ox + dx * length, oy + dy * length, oz + dz * length,
      r, g, b, a
    );
  }

  drawBox(minX, minY, minZ, maxX, maxY, maxZ, r = 0.2, g = 0.9, b = 0.9, a = 1.0)
  {
    // Bottom face (-Z)
    this.drawLine(minX, minY, minZ, maxX, minY, minZ, r, g, b, a);
    this.drawLine(maxX, minY, minZ, maxX, maxY, minZ, r, g, b, a);
    this.drawLine(maxX, maxY, minZ, minX, maxY, minZ, r, g, b, a);
    this.drawLine(minX, maxY, minZ, minX, minY, minZ, r, g, b, a);

    // Top face (+Z)
    this.drawLine(minX, minY, maxZ, maxX, minY, maxZ, r, g, b, a);
    this.drawLine(maxX, minY, maxZ, maxX, maxY, maxZ, r, g, b, a);
    this.drawLine(maxX, maxY, maxZ, minX, maxY, maxZ, r, g, b, a);
    this.drawLine(minX, maxY, maxZ, minX, minY, maxZ, r, g, b, a);

    // Vertical edges
    this.drawLine(minX, minY, minZ, minX, minY, maxZ, r, g, b, a);
    this.drawLine(maxX, minY, minZ, maxX, minY, maxZ, r, g, b, a);
    this.drawLine(maxX, maxY, minZ, maxX, maxY, maxZ, r, g, b, a);
    this.drawLine(minX, maxY, minZ, minX, maxY, maxZ, r, g, b, a);
  }

  drawCircleXY(cx, cy, z, radius, segments = 32, r = 1.0, g = 1.0, b = 1.0, a = 1.0)
  {
    const segs = Math.max(3, segments | 0);
    const step = (Math.PI * 2.0) / segs;

    let prevX = cx + radius;
    let prevY = cy;

    for (let i = 1; i <= segs; ++i)
    {
      const angle = i * step;
      const nextX = cx + Math.cos(angle) * radius;
      const nextY = cy + Math.sin(angle) * radius;
      this.drawLine(prevX, prevY, z, nextX, nextY, z, r, g, b, a);
      prevX = nextX;
      prevY = nextY;
    }
  }

  drawNormals(positions, normals, length = 0.2, r = 0.3, g = 0.8, b = 1.0, a = 1.0)
  {
    const vertCount = (positions.length / 3) | 0;
    for (let i = 0; i < vertCount; ++i)
    {
      const px = positions[i * 3 + 0];
      const py = positions[i * 3 + 1];
      const pz = positions[i * 3 + 2];

      const nx = normals[i * 3 + 0];
      const ny = normals[i * 3 + 1];
      const nz = normals[i * 3 + 2];

      this.drawLine(px, py, pz, px + nx * length, py + ny * length, pz + nz * length, r, g, b, a);
    }
  }

  drawLightGizmo(light, segments = 24)
  {
    if (!light || !light.enabled) return;

    const px = light.position[0];
    const py = light.position[1];
    const pz = light.position[2];
    const r = light.color[0];
    const g = light.color[1];
    const b = light.color[2];

    if (light.type === LightType.DIRECTIONAL)
    {
      this.drawRay(light.position, light.direction, 1.5, r, g, b, 1.0);
    }
    else if (light.type === LightType.POINT)
    {
      this.drawCircleXY(px, py, pz, light.radius, segments, r, g, b, 0.7);
    }
    else if (light.type === LightType.SPOT)
    {
      // Draw center beam + XY outer cone edges (ideal for 2D ship floodlights!)
      const dx = light.direction[0];
      const dy = light.direction[1];
      const dz = light.direction[2];
      const len = light.radius;

      this.drawLine(px, py, pz, px + dx * len, py + dy * len, pz + dz * len, r, g, b, 1.0);

      const baseAngle = Math.atan2(dy, dx);
      const halfCone = Math.acos(Math.max(-1.0, Math.min(1.0, light.outerConeCos)));

      const a1 = baseAngle - halfCone;
      const a2 = baseAngle + halfCone;

      this.drawLine(px, py, pz, px + Math.cos(a1) * len, py + Math.sin(a1) * len, pz, r, g, b, 0.85);
      this.drawLine(px, py, pz, px + Math.cos(a2) * len, py + Math.sin(a2) * len, pz, r, g, b, 0.85);
    }
  }

  flush(gfx)
  {
    if (this.lineCount === 0) return;

    const vertCount = this.lineCount * 2;
    this.mesh.uploadPositions(this.posBuffer.subarray(0, vertCount * 3));
    this.mesh.uploadColor(this.colBuffer.subarray(0, vertCount * 4));
    this.mesh.count = vertCount;

    gfx.submit(this.mesh, this.material);
    this.lineCount = 0;
  }

  destroy()
  {
    this.mesh.destroy();
    this.material.destroy();
    this.posBuffer = null;
    this.colBuffer = null;
    this.gl = null;
  }
}
