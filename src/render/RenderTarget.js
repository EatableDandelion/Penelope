import { Texture, TextureDesc, TextureFormat, TextureFilter, TextureWrap } from './Texture.js';

export class RenderTarget
{
  constructor(gl, width = 800, height = 600, format = TextureFormat.RGBA16F, hasDepth = true, scale = 1.0, depthAsTexture = false)
  {
    if (!gl)
    {
      throw new Error("RenderTarget.constructor: invalid WebGL2 context");
    }

    this.colorFormats = Array.isArray(format) ? format : [format];

    // Enable float color attachments in WebGL2 when using RGBA16F / R32F
    for(let i = 0; i < this.colorFormats.length; i++)
    {
      const fmt = this.colorFormats[i];
      if (fmt === TextureFormat.RGBA16F || fmt === TextureFormat.R32F || fmt === TextureFormat.RGBA32F)
      {
        gl.getExtension("EXT_color_buffer_float");
        break;
      }
    }

    this.gl = gl;
    this.baseWidth = Math.max(1, width | 0);
    this.baseHeight = Math.max(1, height | 0);
    this.scale = Math.max(0.1, scale);
    this.hasDepth = Boolean(hasDepth);
    this.depthAsTexture = Boolean(depthAsTexture);


    this.width = Math.max(1, Math.round(this.baseWidth * this.scale));
    this.height = Math.max(1, Math.round(this.baseHeight * this.scale));
    this.fboID = gl.createFramebuffer();

    this.colorTextures = new Array(this.colorFormats.length);
    this.drawBuffers = new Array(this.colorFormats.length);

    for(let i = 0; i < this.colorFormats.length; i++)
    {
      const fmt = this.colorFormats[i];
      const filter = (fmt === TextureFormat.R32F || 
                      fmt === TextureFormat.DEPTH24 ||
                      fmt === TextureFormat.RGBA32F) 
                      ? TextureFilter.NEAREST : TextureFilter.LINEAR;

      const desc = new TextureDesc();
      desc.width = this.width;
      desc.height = this.height;
      desc.format = fmt;
      desc.wrapS = TextureWrap.CLAMP_TO_EDGE;
      desc.wrapT = TextureWrap.CLAMP_TO_EDGE;
      desc.minFilter = filter;
      desc.magFilter = filter;

      this.colorTextures[i] = new Texture(gl, desc); // o Texture
      this.drawBuffers[i] = gl.COLOR_ATTACHMENT0 + i;
    }

    this.depthTexture = null;
    this.depthRboID = null;

    if(this.hasDepth)
    {
      if(this.depthAsTexture)
      {
        const depthDesc = new TextureDesc();
        depthDesc.width = this.width;
        depthDesc.height = this.height;
        depthDesc.format = TextureFormat.DEPTH24;
        depthDesc.wrapS = TextureWrap.CLAMP_TO_EDGE;
        depthDesc.wrapT = TextureWrap.CLAMP_TO_EDGE;
        depthDesc.minFilter = TextureFilter.NEAREST;
        depthDesc.magFilter = TextureFilter.NEAREST;
        this.depthTexture = new Texture(gl, depthDesc);
      }
      else
      {
        this.depthRboID = gl.createRenderbuffer();
      }
    }

    this.rebuildAttachments();
  }

  get colorTexture()
  {
    return this.colorTextures.length > 0 ? this.colorTextures[0] : null;
  }

  setScale(scale)
  {
    const clamped = Math.max(0.1, scale);
    if (Math.abs(this.scale - clamped) < 1e-5) return false;

    this.scale = clamped;
    return this.resize(this.baseWidth, this.baseHeight);
  }

  resize(baseWidth, baseHeight)
  {
    const bw = Math.max(1, baseWidth | 0);
    const bh = Math.max(1, baseHeight | 0);
    const scaledW = Math.max(1, Math.round(bw * this.scale));
    const scaledH = Math.max(1, Math.round(bh * this.scale));

    this.baseWidth = bw;
    this.baseHeight = bh;

    if (this.width === scaledW && this.height === scaledH)
    {
      return false;
    }

    this.width = scaledW;
    this.height = scaledH;
    this.rebuildAttachments();
    return true;
  }

  rebuildAttachments()
  {
    const gl = this.gl;
  
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboID);

    if(this.colorTextures.length === 0)
    {
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    }
    
    for(let i = 0; i < this.colorTextures.length; i++)
    {
      const tex = this.colorTextures[i];
      tex.allocate(this.width, this.height);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0 + i,
        gl.TEXTURE_2D,
        tex.texID,
        0
      );
    }

    gl.drawBuffers(this.drawBuffers.length > 0 ? this.drawBuffers : [gl.NONE]);

    if (this.hasDepth)
    {
      if(this.depthAsTexture)
      {
        this.depthTexture.allocate(this.width, this.height);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,
                                gl.DEPTH_ATTACHMENT,
                                gl.TEXTURE_2D,
                                this.depthTexture.texID, 0);
      }
      else
      {
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRboID);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, this.width, this.height);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          this.depthRboID
        );
        gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      }
    }

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE)
    {
      throw new Error(`RenderTarget incomplete framebuffer status: 0x${status.toString(16)}`);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  readPixel(x, y, outUint8 = new Uint8Array(4))
  {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboID);
    gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, outUint8);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return outUint8;
  }


  bind()
  {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboID);
    gl.viewport(0, 0, this.width, this.height);
  }

  unbind(canvasWidth = this.baseWidth, canvasHeight = this.baseHeight)
  {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvasWidth, canvasHeight);
  }

  destroy()
  {
    const gl = this.gl;
    for(let i = 0; i<this.colorTextures.length; i++)
    {
      this.colorTextures[i].destroy();
    }
    this.colorTextures.length = 0;

    if (this.depthTexture)
    {
      this.depthTexture.destroy();
      this.depthTexture = null;
    }
    if (this.depthRboID)
    {
      gl.deleteRenderbuffer(this.depthRboID);
      this.depthRboID = null;
    }
    if (this.fboID)
    {
      gl.deleteFramebuffer(this.fboID);
      this.fboID = null;
    }
    this.gl = null;
  }
}

