
import { PassID } from '../render/Material.js';

export class DeferredPipeline
{
  constructor(renderer)
  {
    this.renderer = renderer;
    this.deferredLocs = { shaderID: -1,
      u_gAlbedo: null,
      u_gNormal: null,
      u_gDepth: null,
      u_ambient: null }
  }

  render(camera, passFilter, gbuffer, geomStart, geomEnd, count, 
    runDeferred, targetFboID, clearTarget = true)
  {
    const gl = this.renderer.gl;

    if(runDeferred)
    {
      gbuffer.resize(camera.width, camera.height);

      // STAGE 1: G-Buffer Geometry Pass (OPAQUE & CUTOUT)
      gbuffer.beginGeometryPass();
      gl.disable(gl.SCISSOR_TEST);
      this.renderer.applyPassState(PassID.OPAQUE);
      this.renderer.drawPassRange(geomStart, geomEnd, passFilter, gbuffer);


      // STAGE 2: Target Clear + Background + Fullscreen Deferred Lighting + Depth Blit
      this.renderer.beginViewport(camera, targetFboID, clearTarget);
      this.renderer.drawPassRange(0, geomStart, passFilter);
      this.runLightingStage(gbuffer, gl);
    }
    else
    {
      this.renderer.beginViewport(camera, targetFboID, clearTarget);
      this.renderer.drawPassRange(0, geomStart, passFilter);
    }

    // STAGE 3: Forward Pass (TRANSPARENT & HUD)
    this.renderer.drawPassRange(geomEnd, count, passFilter);
  }

  runLightingStage(gbuffer, gl)
  {
    const lightShader = gbuffer.lightingShader;
    lightShader.bind();

    if (this.deferredLocs.shaderID !== lightShader.id)
    {
      this.deferredLocs.shaderID  = lightShader.id;
      this.deferredLocs.u_gAlbedo = lightShader.getUniformLocation("u_gAlbedo");
      this.deferredLocs.u_gNormal = lightShader.getUniformLocation("u_gNormal");
      this.deferredLocs.u_gDepth  = lightShader.getUniformLocation("u_gDepth");
      this.deferredLocs.u_ambient = lightShader.getUniformLocation("u_ambient");
    }

    gbuffer.bindTextures(0);
  
    this.renderer.bindShadowUniforms(lightShader);

    if (this.deferredLocs.u_gAlbedo !== null) gl.uniform1i(this.deferredLocs.u_gAlbedo, 0);
    if (this.deferredLocs.u_gNormal !== null) gl.uniform1i(this.deferredLocs.u_gNormal, 1);
    if (this.deferredLocs.u_gDepth  !== null) gl.uniform1i(this.deferredLocs.u_gDepth, 2);
    if (this.deferredLocs.u_ambient !== null) gl.uniform3fv(this.deferredLocs.u_ambient, this.renderer.ambientColor);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.bindVertexArray(gbuffer.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    gl.depthFunc(gl.LESS);
  }
}
