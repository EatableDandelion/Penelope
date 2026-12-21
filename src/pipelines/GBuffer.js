import { RenderTarget } from '../render/RenderTarget.js'
import { TextureFormat } from '../render/Texture.js'

export class GBuffer
{
  constructor(gl, width, height, gbufferShader, 
              lightingShader, instancedGBufferShader = null)
  {
    this.gl = gl;

    this.rt = new RenderTarget(gl, width, height, 
               [TextureFormat.RGBA8, TextureFormat.RGBA16F],//albedo, normal
               true, 1.0, true);

    this.gbufferShader = gbufferShader;
    this.lightingShader = lightingShader;
    this.emptyVAO = gl.createVertexArray();
    this.dummyVBO = gl.createBuffer();
    gl.bindVertexArray(this.emptyVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dummyVBO);
    gl.bufferData(gl.ARRAY_BUFFER, 4, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.instancedGBufferShader = instancedGBufferShader;
  }

  getAlbedoTexture() 
  {
    return this.rt.colorTextures[0];
  }

  getNormalTexture() 
  {
    return this.rt.colorTextures[1];
  }

  getDepthTexture() 
  {
    return this.rt.depthTexture;
  }

  resize(width, height)
  {
    return this.rt.resize(width, height);
  }

  beginGeometryPass()
  {
    const gl = this.gl;
    this.rt.bind();
    gl.clearColor(0.0, 0.0, 0.0, 0.0);
    gl.clearDepth(1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  bindTextures(startUnit = 0)
  {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + startUnit);
    gl.bindTexture(gl.TEXTURE_2D, this.rt.colorTextures[0].texID);

    gl.activeTexture(gl.TEXTURE0 + startUnit + 1);
    gl.bindTexture(gl.TEXTURE_2D, this.rt.colorTextures[1].texID);

    gl.activeTexture(gl.TEXTURE0 + startUnit + 2);
    gl.bindTexture(gl.TEXTURE_2D, this.rt.depthTexture.texID);
  }

  blitDepthTo(targetFboID = null, targetWidth = this.rt.width, 
              targetHeight = this.rt.height)
  {
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.rt.fboID);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targetFboID);
    gl.blitFramebuffer(
      0, 0, this.rt.width, this.rt.height,
      0, 0, targetWidth, targetHeight,
      gl.DEPTH_BUFFER_BIT,
      gl.NEAREST
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targetFboID);
  }

  destroy()
  {
    if(this.rt)
    {
      this.rt.destroy();
      this.rt = null;
    }

    if(this.emptyVAO && this.gl)
    {
      this.gl.deleteVertexArray(this.emptyVAO);
      this.emptyVAO = null;
    }

    this.gbufferShader = null;
    this.lightingShader = null;
    this.instancedGBufferShader = null;
    this.gl.deleteBuffer(this.dummyVBO);
    this.gl = null;
  }
}
