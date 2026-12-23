import { Geometry2D } from "./Geometry2D.js";
import { AttribLoc } from "./Mesh.js";
import { PassID } from "./Material.js";
import { Mat44 } from "../core/Math/Mat.js";
import { Color } from "../core/Color.js";

export class LineBatch 
{
  constructor(pnlp, lineShader, maxLines = 4096) 
  {
    this.pnlp = pnlp;
    this.maxLines = maxLines;
    this.count = 0;
    this.identity = Mat44.identity();

    this.quadMesh = Geometry2D.createQuad(pnlp, 1.0, 1.0);
    this.material = pnlp.createMaterial(lineShader);
    this.material.passID = PassID.HUD;

    this.points = new Float32Array(maxLines * 4); // loc 12: (x0, y0, x1, y1)
    this.styles = new Float32Array(maxLines * 2); // loc 13: (widthPx, dashPeriod)
    this.colors = new Float32Array(maxLines * 4); // loc 14: (r, g, b, a)
  }

  draw(x0, y0, x1, y1, widthPx = 2.0, rOrColor = 1, g = 0.0, b = 1, a = 1, dashPeriod = 0.0)
  {
    if (this.count >= this.maxLines) return;

    const p = this.count * 4;
    const s = this.count * 2;

    this.points[p + 0] = x0;
    this.points[p + 1] = y0;
    this.points[p + 2] = x1;
    this.points[p + 3] = y1;

    this.styles[s + 0] = widthPx;

    if (typeof rOrColor === "object" && rOrColor !== null)
    {
      this.styles[s + 1] = g; // Defaults to 0.0 (solid) when omitted!
      this.colors[p + 0] = rOrColor[0];
      this.colors[p + 1] = rOrColor[1];
      this.colors[p + 2] = rOrColor[2];
      this.colors[p + 3] = rOrColor[3];
    }
    else
    {
      this.styles[s + 1] = dashPeriod;
      this.colors[p + 0] = rOrColor;
      this.colors[p + 1] = g;
      this.colors[p + 2] = b;
      this.colors[p + 3] = a;
    }

    this.count++;
  }


  flush() {
    if (this.count === 0) return;
    this.quadMesh.uploadInstanceAttribute(AttribLoc.CUSTOM_INSTANCE + 0, this.points, 4, this.count);
    this.quadMesh.uploadInstanceAttribute(AttribLoc.CUSTOM_INSTANCE + 1, this.styles, 2, this.count);
    this.quadMesh.uploadInstanceAttribute(AttribLoc.CUSTOM_INSTANCE + 2, this.colors, 4, this.count);
    this.pnlp.submit(this.quadMesh, this.material, this.identity);
    this.count = 0;
  }

  destroy() {
    this.material.destroy();
    this.quadMesh.destroy();
    this.points = null;
    this.styles = null;
    this.colors = null;
  }
}

