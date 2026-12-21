import { Mesh } from '../render/Mesh.js'


export class MeshLoader
{
  static async loadOBJ(gfx, url)
  {
    const res = await fetch(url);
    if (!res.ok)
    {
      throw new Error(`Failed to load OBJ mesh: ${url} (${res.status})`);
    }

    const text = await res.text();
    return MeshLoader.parseOBJ(gfx, text);
  }

  static parseOBJ(gfx, text)
  {
    const rawPos  = [];
    const rawUV   = [];
    const rawNorm = [];

    const outPos  = [];
    const outUV   = [];
    const outNorm = [];
    const indices = [];

    const vertexMap = new Map();
    let hasUV = false;
    let hasNorm = false;

    const lines = text.split(/\r?\n/);

    for (let i = 0; i < lines.length; ++i)
    {
      const line = lines[i].trim();
      if (line.length === 0 || line.charCodeAt(0) === 35 /* '#' */) continue;

      const parts = line.split(/\s+/);
      const tag = parts[0];

      if (tag === "v")
      {
        rawPos.push(
          parseFloat(parts[1]),
          parseFloat(parts[2]),
          parseFloat(parts[3])
        );
      }
      else if (tag === "vt")
      {
        rawUV.push(
          parseFloat(parts[1]),
          parseFloat(parts[2])
        );
      }
      else if (tag === "vn")
      {
        rawNorm.push(
          parseFloat(parts[1]),
          parseFloat(parts[2]),
          parseFloat(parts[3])
        );
      }
      else if (tag === "f")
      {
        const faceVertCount = parts.length - 1;
        if (faceVertCount < 3) continue;

        const faceIndices = new Uint32Array(faceVertCount);

        for (let f = 0; f < faceVertCount; ++f)
        {
          const token = parts[f + 1];
          let idx = vertexMap.get(token);

          if (idx === undefined)
          {
            const segs = token.split("/");
            const vRaw  = parseInt(segs[0], 10);
            const vtRaw = segs[1] ? parseInt(segs[1], 10) : 0;
            const vnRaw = segs[2] ? parseInt(segs[2], 10) : 0;

            const vIdx  = (vRaw  < 0 ? (rawPos.length  / 3) + vRaw  : vRaw  - 1) * 3;
            const vtIdx = vtRaw !== 0 ? (vtRaw < 0 ? (rawUV.length   / 2) + vtRaw : vtRaw - 1) * 2 : -1;
            const vnIdx = vnRaw !== 0 ? (vnRaw < 0 ? (rawNorm.length / 3) + vnRaw : vnRaw - 1) * 3 : -1;

            idx = outPos.length / 3;
            vertexMap.set(token, idx);

            outPos.push(rawPos[vIdx], rawPos[vIdx + 1], rawPos[vIdx + 2]);

            if (vtIdx >= 0)
            {
              hasUV = true;
              outUV.push(rawUV[vtIdx], rawUV[vtIdx + 1]);
            }
            else
            {
              outUV.push(0.0, 0.0);
            }

            if (vnIdx >= 0)
            {
              hasNorm = true;
              outNorm.push(rawNorm[vnIdx], rawNorm[vnIdx + 1], rawNorm[vnIdx + 2]);
            }
            else
            {
              outNorm.push(0.0, 0.0, 1.0);
            }
          }

          faceIndices[f] = idx;
        }

        for (let t = 1; t < faceVertCount - 1; ++t)
        {
          indices.push(faceIndices[0], faceIndices[t], faceIndices[t + 1]);
        }
      }
    }

    const posArr = new Float32Array(outPos);
    const uvArr = new Float32Array(outUV);
    const normArr = new Float32Array(outNorm);
    const idxArr = new Uint32Array(indices);

    const mesh = gfx.createMesh();
    mesh.uploadPositions(posArr);
    if (hasUV)   mesh.uploadUVs(uvArr);
    if (hasNorm) mesh.uploadNormals(normArr);
    if(hasUV && hasNorm && idxArr.length > 0)
      mesh.uploadTangents(Mesh.computeTangents(posArr, normArr, uvArr, idxArr));
    mesh.uploadIndices(idxArr);

    return mesh;
  }
}

