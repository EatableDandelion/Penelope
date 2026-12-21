// @ts-check

const _scratch = new Float32Array(4);

export class Color
{
  static WHITE       = new Float32Array([1.0, 1.0, 1.0, 1.0]);
  static BLACK       = new Float32Array([0.0, 0.0, 0.0, 1.0]);
  static TRANSPARENT = new Float32Array([0.0, 0.0, 0.0, 0.0]);
  static RED         = new Float32Array([1.0, 0.2, 0.2, 1.0]);
  static GREEN       = new Float32Array([0.2, 0.9, 0.35, 1.0]);
  static BLUE        = new Float32Array([0.2, 0.55, 1.0, 1.0]);
  static YELLOW      = new Float32Array([1.0, 0.85, 0.2, 1.0]);
  static CYAN        = new Float32Array([0.22, 0.74, 0.97, 1.0]);
  static MAGENTA     = new Float32Array([0.95, 0.3, 0.85, 1.0]);
  static ORANGE      = new Float32Array([1.0, 0.5, 0.15, 1.0]);
  static GRAY        = new Float32Array([0.5, 0.52, 0.55, 1.0]);

  // Packed Uint32 (0xAABBGGRR) presets for InstancedBatch / drawSprite
  static U32_WHITE   = 0xffffffff;
  static U32_BLACK   = 0xff000000;
  static U32_RED     = 0xff3333ff;
  static U32_GREEN   = 0xff59e633;
  static U32_BLUE    = 0xffff8c33;
  static U32_YELLOW  = 0xff33d9ff;
  static U32_CYAN    = 0xfff8bd38;
  static U32_ORANGE  = 0xff2680ff;
  
  /**
   * Parses "#RGB", "#RGBA", "#RRGGBB", or "#RRGGBBAA" into `out` (Float32Array[4]).
   * Zero heap allocations.
   */
  static fromHex(hex, out = new Float32Array(4))
  {
    const start = hex.charCodeAt(0) === 35 ? 1 : 0; // Strip leading '#'
    const len = hex.length - start;

    if (len === 3 || len === 4)
    {
      const r = parseInt(hex[start], 16);
      const g = parseInt(hex[start + 1], 16);
      const b = parseInt(hex[start + 2], 16);
      const a = len === 4 ? parseInt(hex[start + 3], 16) : 15;
      out[0] = (r * 17) / 255.0;
      out[1] = (g * 17) / 255.0;
      out[2] = (b * 17) / 255.0;
      out[3] = (a * 17) / 255.0;
      return out;
    }

    const num = parseInt(hex.slice(start), 16) >>> 0;
    if (len === 8)
    {
      out[0] = ((num >>> 24) & 255) / 255.0;
      out[1] = ((num >>> 16) & 255) / 255.0;
      out[2] = ((num >>> 8) & 255) / 255.0;
      out[3] = (num & 255) / 255.0;
    }
    else
    {
      out[0] = ((num >>> 16) & 255) / 255.0;
      out[1] = ((num >>> 8) & 255) / 255.0;
      out[2] = (num & 255) / 255.0;
      out[3] = 1.0;
    }
    return out;
  }

  /**
   * Packs normalized [0..1] RGBA floats into a little-endian Uint32 (0xAABBGGRR).
   * Matches InstancedBatch `cmd.color` and `drawSprite(..., packedColor)`.
   */
  static toUint32(r, g, b, a = 1.0)
  {
    const ri = r <= 0.0 ? 0 : r >= 1.0 ? 255 : ((r * 255.0 + 0.5) | 0);
    const gi = g <= 0.0 ? 0 : g >= 1.0 ? 255 : ((g * 255.0 + 0.5) | 0);
    const bi = b <= 0.0 ? 0 : b >= 1.0 ? 255 : ((b * 255.0 + 0.5) | 0);
    const ai = a <= 0.0 ? 0 : a >= 1.0 ? 255 : ((a * 255.0 + 0.5) | 0);
    return ((ai << 24) | (bi << 16) | (gi << 8) | ri) >>> 0;
  }

  /**
   * Converts a hex string directly into a packed Uint32 (0xAABBGGRR) with zero allocations.
   */
  static hexToUint32(hex)
  {
    Color.fromHex(hex, _scratch);
    return Color.toUint32(_scratch[0], _scratch[1], _scratch[2], _scratch[3]);
  }

  /**
   * Unpacks a Uint32 (0xAABBGGRR) into `out` (Float32Array[4]).
   */
  static fromUint32(packed, out = new Float32Array(4))
  {
    const c = packed >>> 0;
    out[0] = (c & 255) / 255.0;
    out[1] = ((c >>> 8) & 255) / 255.0;
    out[2] = ((c >>> 16) & 255) / 255.0;
    out[3] = ((c >>> 24) & 255) / 255.0;
    return out;
  }

  /**
   * Normalizes a hex string, packed Uint32, or float array into `out` (Float32Array[4]).
   */
  static toFloat4(input, out = new Float32Array(4))
  {
    if (typeof input === "string") return Color.fromHex(input, out);
    if (typeof input === "number") return Color.fromUint32(input, out);
    out[0] = input[0];
    out[1] = input[1];
    out[2] = input[2];
    out[3] = input[3] ?? 1.0;
    return out;
  }
  
    // Built-in scientific colormaps (arrays of RGBA stops)
  // Built-in scientific colormaps (arrays of RGBA stops)
  static MAP_VIRIDIS = Object.freeze([
    new Float32Array([0.267, 0.005, 0.329, 1.0]),
    new Float32Array([0.230, 0.322, 0.545, 1.0]),
    new Float32Array([0.128, 0.567, 0.551, 1.0]),
    new Float32Array([0.369, 0.789, 0.383, 1.0]),
    new Float32Array([0.993, 0.906, 0.144, 1.0])
  ]);

  static MAP_COOLWARM = Object.freeze([
    new Float32Array([0.230, 0.299, 0.754, 1.0]),
    new Float32Array([0.865, 0.865, 0.865, 1.0]),
    new Float32Array([0.706, 0.016, 0.150, 1.0])
  ]);

  static MAP_INFERNO = Object.freeze([
    new Float32Array([0.001, 0.000, 0.014, 1.0]),
    new Float32Array([0.341, 0.062, 0.429, 1.0]),
    new Float32Array([0.735, 0.216, 0.330, 1.0]),
    new Float32Array([0.978, 0.558, 0.035, 1.0]),
    new Float32Array([0.988, 0.998, 0.645, 1.0])
  ]);


  static sampleGradient(t, stops, out = new Float32Array(4))
  {
    const n = stops.length;
    if (n === 0) { out[0] = 1; out[1] = 1; out[2] = 1; out[3] = 1; return out; }
    if (n === 1 || t <= 0.0)
    {
      const s = stops[0];
      out[0] = s[0]; out[1] = s[1]; out[2] = s[2]; out[3] = s[3] ?? 1.0;
      return out;
    }
    if (t >= 1.0)
    {
      const s = stops[n - 1];
      out[0] = s[0]; out[1] = s[1]; out[2] = s[2]; out[3] = s[3] ?? 1.0;
      return out;
    }

    const scaled = t * (n - 1);
    const idx = scaled | 0;
    const f = scaled - idx;
    const c0 = stops[idx];
    const c1 = stops[idx + 1];

    out[0] = c0[0] + (c1[0] - c0[0]) * f;
    out[1] = c0[1] + (c1[1] - c0[1]) * f;
    out[2] = c0[2] + (c1[2] - c0[2]) * f;
    const a0 = c0[3] ?? 1.0;
    const a1 = c1[3] ?? 1.0;
    out[3] = a0 + (a1 - a0) * f;
    return out;
  }

}

