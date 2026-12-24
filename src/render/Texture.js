export const TextureFormat = Object.freeze({
  RGBA8:   0,
  RGBA16F: 1,
  R32F:    2,
  DEPTH24: 3,
  RGBA32F: 4
});

export const TextureWrap = Object.freeze({
  CLAMP_TO_EDGE: 1,
  REPEAT:        2
});

export const TextureFilter = Object.freeze({
  NEAREST:              1,
  LINEAR:               2,
  LINEAR_MIPMAP_LINEAR: 3
});

export class TextureDesc
{
  constructor()
  {
    this.width = 1;
    this.height = 1;
    this.format = TextureFormat.RGBA8;
    this.wrapS = TextureWrap.CLAMP_TO_EDGE;
    this.wrapT = TextureWrap.CLAMP_TO_EDGE;
    this.minFilter = TextureFilter.LINEAR;
    this.magFilter = TextureFilter.LINEAR;
    this.generateMipmaps = false;
  }
}

export class Texture
{
  constructor(gl, desc = new TextureDesc())
  {
    if (!gl)
    {
      throw new Error("Texture.constructor: invalid WebGL2 context");
    }

    this.gl = gl;
    this.texID = gl.createTexture();
    this.width = Math.max(1, desc.width | 0);
    this.height = Math.max(1, desc.height | 0);
    this.format = desc.format ?? TextureFormat.RGBA8;
    this.wrapS = desc.wrapS ?? TextureWrap.CLAMP_TO_EDGE;
    this.wrapT = desc.wrapT ?? TextureWrap.CLAMP_TO_EDGE;
    this.minFilter = desc.minFilter ?? TextureFilter.LINEAR;
    this.magFilter = desc.magFilter ?? TextureFilter.LINEAR;
    this.generateMipmaps = Boolean(desc.generateMipmaps);

    this.applySamplerParams();
  }

  getGLFormatInfo()
  {
    const gl = this.gl;

    if(this.format === TextureFormat.RGBA16F)
    {
      return { internalFormat: gl.RGBA16F, 
               format: gl.RGBA, 
               type: gl.HALF_FLOAT,
               filterable: false};
    }

    if(this.format === TextureFormat.RGBA32F)
    {
      return { internalFormat: gl.RGBA32F, 
               format: gl.RGBA, 
               type: gl.FLOAT,
               filterable: false};
    }

    if(this.format === TextureFormat.R32F)
    {
      return { internalFormat: gl.R32F, 
               format: gl.RED, 
               type: gl.FLOAT,
               filterable: false };
    }
  
    if(this.format === TextureFormat.DEPTH24)
    {
      return { internalFormat: gl.DEPTH_COMPONENT24, 
               format: gl.DEPTH_COMPONENT, 
               type: gl.UNSIGNED_INT,
               filterable: false };
    }

    return { internalFormat: gl.RGBA8, 
             format: gl.RGBA, 
             type: gl.UNSIGNED_BYTE,
             filterable: true };
  }

  toGLWrap(wrap)
  {
    const gl = this.gl;
    return wrap === TextureWrap.REPEAT ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  }

  toGLFilter(filter)
  {
    const gl = this.gl;
    if (filter === TextureFilter.NEAREST) return gl.NEAREST;
    if (filter === TextureFilter.LINEAR_MIPMAP_LINEAR) return gl.LINEAR_MIPMAP_LINEAR;
    return gl.LINEAR;
  }

  applySamplerParams()
  {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texID);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, this.toGLWrap(this.wrapS));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, this.toGLWrap(this.wrapT));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, this.toGLFilter(this.minFilter));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, this.toGLFilter(this.magFilter));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Allocate empty storage (used by RenderTarget FBOs or dynamic buffers)
  allocate(width = this.width, height = this.height)
  {
    const gl = this.gl;
    this.width = Math.max(1, width | 0);
    this.height = Math.max(1, height | 0);
    const info = this.getGLFormatInfo();

    // Note: WebGL2 requires FLOAT instead of HALF_FLOAT when passing null data to RGBA16F
    const uploadType = (this.format === TextureFormat.RGBA16F) ? gl.FLOAT : info.type;

    gl.bindTexture(gl.TEXTURE_2D, this.texID);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      info.internalFormat,
      this.width,
      this.height,
      0,
      info.format,
      uploadType,
      null
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Upload TypedArray data (Uint8Array for RGBA8, Float32Array for RGBA16F / R32F)
  uploadData(data, width = this.width, height = this.height)
  {
    const gl = this.gl;
    this.width = Math.max(1, width | 0);
    this.height = Math.max(1, height | 0);
    const info = this.getGLFormatInfo();
    const uploadType = (this.format === TextureFormat.RGBA16F) ? gl.FLOAT : info.type;

    gl.bindTexture(gl.TEXTURE_2D, this.texID);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      info.internalFormat,
      this.width,
      this.height,
      0,
      info.format,
      uploadType,
      data
    );

    if (this.generateMipmaps)
    {
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Sub-region update without reallocating GPU storage
  uploadSubData(data, xOffset = 0, yOffset = 0, width = this.width, height = this.height)
  {
    const gl = this.gl;
    const info = this.getGLFormatInfo();
    const uploadType = (this.format === TextureFormat.RGBA16F) ? gl.FLOAT : info.type;

    gl.bindTexture(gl.TEXTURE_2D, this.texID);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      xOffset,
      yOffset,
      width,
      height,
      info.format,
      uploadType,
      data
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  // Upload HTMLImageElement / ImageBitmap / HTMLCanvasElement
  uploadImage(source, flipY = true)
  {
    const gl = this.gl;
    this.width = Math.max(1, source.width | 0);
    this.height = Math.max(1, source.height | 0);
    const info = this.getGLFormatInfo();

    gl.bindTexture(gl.TEXTURE_2D, this.texID);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);

    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      info.internalFormat,
      info.format,
      info.type,
      source
    );

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

    if (this.generateMipmaps)
    {
      gl.generateMipmap(gl.TEXTURE_2D);
    }

    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  bind(unit = 0)
  {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.texID);
  }

  destroy()
  {
    if (this.texID)
    {
      this.gl.deleteTexture(this.texID);
      this.texID = null;
      this.gl = null;
    }
  }
}

