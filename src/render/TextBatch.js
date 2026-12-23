import { Geometry2D } from "./Geometry2D.js";
import { AttribLoc } from "./Mesh.js";
import { PassID } from "./Material.js";
import { Color } from "../core/Color.js";
import { Mat44 } from "../core/Math/Mat.js";
import { Texture, TextureDesc, TextureFormat, TextureWrap, TextureFilter } from './Texture.js';

export const TextAlignment = Object.freeze({
  LEFT: "left",
  RIGHT: "right",
  CENTER: "center",
  JUSTIFIED: "justified"
});

export class TextBatch 
{
  constructor(pnlp, textShader, options = {}) 
  {
    this.pnlp = pnlp;
    this.maxChars = options.maxChars ?? 4096;
    this.count = 0;
    this.nbCols = options.nbCols ?? 16;
    this.nbRows = options.nbRows ?? 6;
    const startChar = options.startChar ?? " ";
    this.startCharCode = startChar.charCodeAt(0);
    this.totalChars = this.nbCols * this.nbRows;

    this.du = 1.0 / this.nbCols;
    this.dv = 1.0 / this.nbRows;

    const fontTex = options.fontTex ?? this.createDefaultAtlas(
                      this.nbCols, 
                      this.nbRows, 
                      this.startCharCode, 
                      options.fontFamily ?? "monospace", 
                      options.glyphPx ?? 32);

    this.ownsAtlas = !options.fontTex;
    this.fontTex = fontTex;

    const cellW = fontTex ? (fontTex.width / this.nbCols) : 16;
    const cellH = fontTex ? (fontTex.height / this.nbRows) : 32;
    this.aspect = cellW / cellH; 
    this.advance = 0.92;

    this.defaultColor = options.color ?? Color.WHITE;

    this.identity = Mat44.identity();

    this.quadMesh = Geometry2D.createQuad(pnlp, 1.0, 1.0);
    this.material = pnlp.createMaterial(textShader);
    this.material.passID = PassID.HUD;

    this.material.addTexture("u_fontAtlas", fontTex);

    this.points = new Float32Array(this.maxChars * 4); // (x, y, dx, dy)
    this.uvs = new Float32Array(this.maxChars * 4);    // (u, v, du, dv) 
    this.colors = new Float32Array(this.maxChars * 4); // (r, g, b, a)
  }

  draw(string, xScreen, yScreen, fontSize = 16.0, 
       alignment = TextAlignment.LEFT, color = this.defaultColor, 
       angleDeg = 0, maxWidth = 0)
  {
    const charW = fontSize * this.aspect;
    const defaultDx = charW * this.advance;
    const totalLen = string.length;

    const cos = Math.cos(angleDeg * Math.PI / 180.0);
    const sin = Math.sin(angleDeg * Math.PI / 180.0);

    let lineStart = 0;
    let localY = 0;


    while (lineStart <= totalLen)
    {

      let lineEnd = string.indexOf("\n", lineStart);
      if (lineEnd === -1) lineEnd = totalLen;

      const lineLen = lineEnd - lineStart;
      let localX = 0;
      let dx = defaultDx;

      if (alignment === TextAlignment.JUSTIFIED && maxWidth > 0 && lineLen > 1)
      {
        dx = (maxWidth - charW) / (lineLen - 1);
      }
      else if (alignment === TextAlignment.CENTER)
      {
        localX -= lineLen * dx * 0.5;
      }
      else if (alignment === TextAlignment.RIGHT)
      {
        localX -= lineLen * dx;
      }

      for (let i = lineStart; i < lineEnd; i++)
      {
        const rx = xScreen + localX * cos - localY * sin;
        const ry = yScreen + localX * sin + localY * cos;
        this.drawChar(string.charCodeAt(i), rx, ry, fontSize, color);
        localX += dx;
      }

      if (lineEnd === totalLen) break;
      lineStart = lineEnd + 1;
      localY -= fontSize * 1.2;
    }
  }


  drawChar(c, x, y, charH, color)
  {
    if (this.count >= this.maxChars) return;

    const code = typeof c === "number" ? c : c.charCodeAt(0);

    const index = code - this.startCharCode;
    if(index < 0 || index >= this.totalChars) return;

    const col = index % this.nbCols;
    const row = Math.floor(index / this.nbCols);
    const u = col * this.du;
    const v = row * this.dv;

    const p = this.count * 4;
    this.points[p + 0] = x;
    this.points[p + 1] = y;
    this.points[p + 2] = charH * this.aspect;
    this.points[p + 3] = charH;

    this.uvs[p + 0] = u;
    this.uvs[p + 1] = v;
    this.uvs[p + 2] = this.du;
    this.uvs[p + 3] = this.dv;

    this.colors[p + 0] = color[0];
    this.colors[p + 1] = color[1];
    this.colors[p + 2] = color[2];
    this.colors[p + 3] = color[3];

    this.count++;
  }

  flush() {
    if (this.count === 0) return;
    this.quadMesh.uploadInstanceAttribute(AttribLoc.CUSTOM_INSTANCE + 0, this.points, 4, this.count);
    this.quadMesh.uploadInstanceAttribute(AttribLoc.CUSTOM_INSTANCE + 1, this.uvs, 4, this.count);
    this.quadMesh.uploadInstanceAttribute(AttribLoc.CUSTOM_INSTANCE + 2, this.colors, 4, this.count);
    this.pnlp.submit(this.quadMesh, this.material, this.identity);
    this.count = 0;
  }

  createDefaultAtlas(nbCols, nbRows, startCharCode, fontFamily = "monospace", glyphPx = 32)
  {
    const cellW = Math.ceil(glyphPx * 0.65);
    const cellH = Math.ceil(glyphPx * 1.25);
    const width = nbCols * cellW;
    const height = nbRows * cellH;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    ctx.font = `${glyphPx}px ${fontFamily}`;
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";

    const total = nbCols * nbRows;
    for (let i = 0; i < total; i++)
    {
      const code = startCharCode + i;
      if (code > 126) break;
      const col = i % nbCols;
      const row = Math.floor(i / nbCols);
      ctx.fillText(
        String.fromCharCode(code),
        (col + 0.5) * cellW,
        (row + 0.5) * cellH
      );
    }

    const desc = new TextureDesc();
    desc.width = width;
    desc.height = height;
    desc.format = TextureFormat.RGBA8;
    desc.minFilter = TextureFilter.LINEAR;
    desc.magFilter = TextureFilter.LINEAR;
    desc.wrapS = TextureWrap.CLAMP_TO_EDGE;
    desc.wrapT = TextureWrap.CLAMP_TO_EDGE;

    const tex = new Texture(this.pnlp.gl, desc);
    tex.uploadImage(canvas, false);
    return tex;
  }


  destroy() {
    this.material.destroy();
    this.quadMesh.destroy();
    if(this.ownsAtlas) this.fontTex.destroy();
    this.points = null;
    this.uvs = null;
    this.colors = null;
  }
}

