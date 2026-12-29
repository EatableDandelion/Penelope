import { MeshLoader } from './MeshLoader.js';
import { TextureDesc } from '../render/Texture.js';

const ENGINE_ROOT = new URL("../../", import.meta.url).href;


export class AssetManager
{
  constructor(gfx)
  {
    if(!gfx)
    {
      throw new Error("AssetManager.constructor: invalid Penelope");
    }

    this.gfx = gfx;
    this.shaders = new Map();
    this.meshes = new Map();
    this.textures = new Map();
    this.pending = new Map();
  }


  async loadShader(basePath, defines = "", customText = null)
  {
    const cacheKey = AssetManager._shaderCacheKey(basePath, defines, customText);
    const cached = this.shaders.get(cacheKey);
    if(cached) return cached;

    const key = `shader:${cacheKey}`;
    if(this.pending.has(key)) return this.pending.get(key);

    const promise = (async () => {
     	const resBase = this.resolve(basePath);
      const [vsRes, fsRes] = await Promise.all([
        fetch(`${resBase}.vs`),
        fetch(`${resBase}.fs`)
      ]);

      if(!vsRes.ok) throw new Error(`Failed to load vertex shader: ${resBase}.vs (${vsRes.status})`);
      if(!fsRes.ok) throw new Error(`Failed to load fragment shader: ${resBase}.fs (${fsRes.status})`);

      const [vsSrc, fsSrc] = await Promise.all([vsRes.text(), fsRes.text()]);

      const canonicalDefines = AssetManager.normalizeDefines(defines);
      const shader = this.gfx.createShader(vsSrc, fsSrc, canonicalDefines, customText);

      this.shaders.set(cacheKey, shader);
      this.pending.delete(key);
      return shader;
    })();

    this.pending.set(key, promise);
    return promise;
  }


  async loadMesh(path)
  {
    const cached = this.meshes.get(path);
    if(cached) return cached;

    const key = `mesh:${path}`;
    if(this.pending.has(key)) return this.pending.get(key);

    const promise = (async () => {
      const mesh = await MeshLoader.loadOBJ(this.gfx, this.resolve(path));
      this.meshes.set(path, mesh);
      this.pending.delete(key);
      return mesh;
    })();

    this.pending.set(key, promise);
    return promise;
  }

async loadTexture(path, desc = new TextureDesc(), flipY = true)
{
  const cached = this.textures.get(path);
  if (cached) return cached;

  const key = `texture:${path}`;
  if (this.pending.has(key)) return this.pending.get(key);

  const promise = (async () => {
    const res = await fetch(this.resolve(path));
    if (!res.ok) throw new Error(`Failed to load texture: ${path} (${res.status})`);

    const blob = await res.blob();
    const bitmap = await createImageBitmap(blob, {
      imageOrientation: flipY ? "flipY" : "none"
    });

    const tex = this.gfx.createTexture(desc);
    tex.uploadImage(bitmap, false); // Already flipped by createImageBitmap
    bitmap.close();

    this.textures.set(path, tex);
    this.pending.delete(key);
    return tex;
  })();

  this.pending.set(key, promise);
  return promise;
}

  resolve(path)
  {
    return new URL(path, ENGINE_ROOT).href;
  }

  getShader(basePath, defines = "", customText = null)
  {
    const canonicalDefines = AssetManager.normalizeDefines(defines);
    const cacheKey = AssetManager._shaderCacheKey(basePath, defines, customText);

    const shader = this.shaders.get(cacheKey);

    if(!shader)
      throw new Error(`Shader not loaded: "${cacheKey}"`);

    return shader;
  }

  getMesh(basePath)
  {
    const mesh = this.meshes.get(basePath);

    if(!mesh)
      throw new Error(`mesh not loaded: "${basePath}"`);

    return mesh;
  }


  getTexture(path)
  {
    const tex = this.textures.get(path);
    if (!tex) throw new Error(`Texture not loaded: "${path}"`);
    return tex;
  }

  async loadAll(manifest = {})
  {
    const tasks = [];

    if(manifest.shaders)
    {
      for(const entry of manifest.shaders)
      {
        if(typeof entry === "string")
          tasks.push(this.loadShader(entry));
        else
          tasks.push(this.loadShader(entry.path, entry.defines || "", entry.customText ?? null));
      }
    }

    if(manifest.meshes)
    {
      for(const path of manifest.meshes)
        tasks.push(this.loadMesh(path));
    }

    if(manifest.textures)
    {
      for(const path of manifest.textures)
        tasks.push(this.loadTexture(path));
    }

    await Promise.all(tasks);
  }

  /**
   * Normalizes shader #define strings or arrays into a canonical, sorted,
   * deduplicated "#define FLAG" block so variant order never compiles duplicates.
   * Accepts:
   *   - "" or null/undefined -> ""
   *   - ["#define A", "B"] or ["A", "B"] -> "#define A\n#define B"
   *   - "#define B\n#define A" -> "#define A\n#define B"
   */
  static normalizeDefines(defines) {
    if (!defines) return "";

    const rawLines = Array.isArray(defines)
      ? defines.flatMap((d) => String(d).split(/\r?\n/))
      : String(defines).split(/\r?\n/);

    const unique = new Set();
    for (let line of rawLines) {
      line = line.trim();
      if (!line) continue;
      if (!line.startsWith("#define ")) {
        line = `#define ${line}`;
      }
      // Collapse internal runs of whitespace so "#define  FOO   1" == "#define FOO 1"
      line = line.replace(/\s+/g, " ");
      unique.add(line);
    }

    return Array.from(unique).sort().join("\n");
  }

  //To save a shader as a key
  static _shaderCacheKey(basePath, defines = "", customText = null)
  {
    const canonicalDefines = AssetManager.normalizeDefines(defines);
    const customStr = customText
      ? (typeof customText === "string"
          ? customText
          : `${customText.uniforms ?? customText.custom_uniforms ?? ""}|${customText.shader_body ?? customText.custom_shader_body ?? ""}`)
      : "";
    return `${basePath}|${canonicalDefines}|${customStr}`;
  }



  destroy()
  {
    for(const shader of this.shaders.values())
      shader.destroy();
    this.shaders.clear();

    for(const mesh of this.meshes.values())
      mesh.destroy();
    this.meshes.clear();

    for(const texture of this.textures.values())
      texture.destroy();
    this.textures.clear();

    this.pending.clear();
    this.gfx = null;
  }
}



