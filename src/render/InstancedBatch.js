import { AttribLoc } from "../core/Constants.js"

export class InstancedBatch
{
  constructor(pnlp, mesh, material, maxSprites = 4096)
  {
    this.pnlp = pnlp;    
    this.material = material;
    this.mesh = mesh;
    this.count = 0;
    this.maxSprites = maxSprites;
    this.matrices = new Float32Array(this.maxSprites*16);
    this.colors = new Float32Array(this.maxSprites*4);
    this.textureOffsets = new Float32Array(this.maxSprites*4);
  }

  drawTransform(transform, u0 = 0, v0 = 0, du = 1, dv = 1,
                r = 1, g = 1, b = 1, a = 1)
  {
    if(this.count >= this.maxSprites) return;
    this.matrices.set(transform.getModelMatrix().values, this.count*16);

    let m = this.count * 4;
    this.colors[m + 0] = r;
    this.colors[m + 1] = g;
    this.colors[m + 2] = b;
    this.colors[m + 3] = a;

    this.textureOffsets[m + 0] = u0;
    this.textureOffsets[m + 1] = v0;
    this.textureOffsets[m + 2] = du;
    this.textureOffsets[m + 3] = dv;

    this.count++;
  }

  draw(cmd) {
    if (this.count >= this.maxSprites) return;

    const u0 = cmd.u0 ?? cmd.u ?? 0.0;
    const v0 = cmd.v0 ?? cmd.v ?? 0.0;
    const du = cmd.du ?? 1.0;
    const dv = cmd.dv ?? 1.0;

    let r, g, b, a;
    if (typeof cmd.color === "number") {
      const c = cmd.color >>> 0;
      r = (c & 255) / 255.0;
      g = ((c >>> 8) & 255) / 255.0;
      b = ((c >>> 16) & 255) / 255.0;
      a = ((c >>> 24) & 255) / 255.0;
    } else if (cmd.color) {
      r = cmd.color[0];
      g = cmd.color[1];
      b = cmd.color[2];
      a = cmd.color[3] ?? 1.0;
    } else {
      r = cmd.r ?? 1.0;
      g = cmd.g ?? 1.0;
      b = cmd.b ?? 1.0;
      a = cmd.a ?? 1.0;
    }

    if (cmd.transform) {
      this.drawTransform(cmd.transform, u0, v0, du, dv, r, g, b, a);
      return;
    }

    const x = cmd.x ?? 0.0;
    const y = cmd.y ?? 0.0;
    const z = cmd.z ?? 0.0;
    const rot = cmd.rot ?? 0.0;
    const sx = cmd.sx ?? cmd.scale ?? 1.0;
    const sy = cmd.sy ?? cmd.scale ?? 1.0;

    this.draw2D(x, y, z, rot, sx, sy, u0, v0, du, dv, r, g, b, a);
  }


  drawSprite(x, y, rot = 0.0, scale = 1.0, packedColor = 0xffffffff,
             u0 = 0.0, v0 = 0.0, du = 1.0, dv = 1.0) {
    const c = packedColor >>> 0;
    const r = (c & 255) / 255.0;
    const g = ((c >>> 8) & 255) / 255.0;
    const b = ((c >>> 16) & 255) / 255.0;
    const a = ((c >>> 24) & 255) / 255.0;
    this.draw2D(x, y, 0.0, rot, scale, scale, u0, v0, du, dv, r, g, b, a);
  }



  draw2D(x, y, z, theta, sx, sy = sx, u0 = 0, v0 = 0, du = 1, dv = 1,
         r = 1, g = 1, b = 1, a = 1)
  {
    if(this.count >= this.maxSprites) return;
    let m = this.count * 16;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    this.matrices[m + 0]  = c*sx;
    this.matrices[m + 1]  = s*sx;
    this.matrices[m + 2]  = 0.0;
    this.matrices[m + 3]  = 0.0;

    this.matrices[m + 4]  = -s*sy;
    this.matrices[m + 5]  = c*sy;
    this.matrices[m + 6]  = 0.0;
    this.matrices[m + 7]  = 0.0;

    this.matrices[m + 8]  = 0.0;
    this.matrices[m + 9]  = 0.0;
    this.matrices[m + 10] = 1.0;
    this.matrices[m + 11] = 0.0;

    this.matrices[m + 12] = x;
    this.matrices[m + 13] = y;
    this.matrices[m + 14] = z;
    this.matrices[m + 15] = 1.0;
   
    m = this.count * 4;
    this.colors[m + 0] = r;
    this.colors[m + 1] = g;
    this.colors[m + 2] = b;
    this.colors[m + 3] = a;

    this.textureOffsets[m + 0] = u0;
    this.textureOffsets[m + 1] = v0;
    this.textureOffsets[m + 2] = du;
    this.textureOffsets[m + 3] = dv;

    this.count++;
  }

  flush()
  {
    if(this.count === 0) return;

    this.mesh.uploadInstanceMatrices(this.matrices, this.count);
    this.mesh.uploadInstanceAttribute(AttribLoc.INSTANCE_COLOR, this.colors,4, this.count);
    this.mesh.uploadInstanceAttribute(AttribLoc.INSTANCE_UV, this.textureOffsets, 4, this.count);
    this.pnlp.submit(this.mesh, this.material, null);
    this.count = 0;
  }

  destroy()
  {
    this.matrices = null;
    this.colors = null;
    this.textureOffsets = null;
  }
}
