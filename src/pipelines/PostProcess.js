import { RenderTarget } from '../render/RenderTarget.js';
import { TextureFormat } from '../render/Texture.js';
import { Shader } from '../render/Shader.js';
import { UniformList } from '../render/Material.js';


export const FULLSCREEN_VS = `#version 300 es
out vec2 v_uv;
void main()
{
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  v_uv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const TONEMAP_FS = `#version 300 es
precision highp float;

uniform sampler2D u_tex;
uniform float u_exposure;

in vec2 v_uv;
out vec4 out_color;

vec3 acesToneMap(vec3 x)
{
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main()
{
  vec3 color = texture(u_tex, v_uv).rgb * u_exposure;
  color = acesToneMap(color);
  //color = pow(color, vec3(1.0 / 2.2));
  out_color = vec4(color, 1.0);
}
`;

export class PostPass
{
  constructor(gl, width = 800, height = 600)
  {
    this.gl = gl;
    this.width = Math.max(1, width | 0);
    this.height = Math.max(1, height | 0);
    this.enabled = true;
  }

  resize(width, height)
  {
    this.width = Math.max(1, width | 0);
    this.height = Math.max(1, height | 0);
  }

  render(inputTex, targetFboID, width, height) {}

  destroy()
  {
    this.gl = null;
  }
}

export class PostProcess
{
  constructor(gl, width = 800, height = 600)
  {
    this.gl = gl;
    this.width = Math.max(1, width | 0);
    this.height = Math.max(1, height | 0);

    this.sceneRT = new RenderTarget(gl, this.width, this.height, [TextureFormat.RGBA16F], true);
    this.pongA   = new RenderTarget(gl, this.width, this.height, [TextureFormat.RGBA16F], false);
    this.pongB   = new RenderTarget(gl, this.width, this.height, [TextureFormat.RGBA16F], false);

    this.tonemapShader = new Shader(gl, FULLSCREEN_VS, TONEMAP_FS);
    this.tonemapLocs = {
      u_tex: this.tonemapShader.getUniformLocation("u_tex"),
      u_exposure: this.tonemapShader.getUniformLocation("u_exposure")
    };

    this.emptyVAO = gl.createVertexArray();
    this.passes = [];
    this.exposure = 1.0;
  }

  addPass(pass)
  {
    this.passes.push(pass);
    return pass;
  }

  getSceneTarget()
  {
    return this.sceneRT;
  }

  resize(width, height)
  {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    if (w === this.width && h === this.height) return;

    this.width = w;
    this.height = h;
    this.sceneRT.resize(w, h);
    this.pongA.resize(w, h);
    this.pongB.resize(w, h);

    for (let i = 0; i < this.passes.length; i++)
    {
      this.passes[i].resize(w, h);
    }
  }

  render(finalFboID = null)
  {
    const gl = this.gl;

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.CULL_FACE);

    gl.bindVertexArray(this.emptyVAO);

    let readTex = this.sceneRT.colorTexture;
    let writeRT = this.pongA;

    for (let i = 0; i < this.passes.length; i++)
    {
      const pass = this.passes[i];
      if (!pass.enabled) continue;

      pass.render(readTex, writeRT.fboID, this.width, this.height);
      readTex = writeRT.colorTexture;
      writeRT = (writeRT === this.pongA) ? this.pongB : this.pongA;
    }

    // Final Tone Map + sRGB Gamma -> target framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, finalFboID);
    gl.viewport(0, 0, this.width, this.height);
    this.tonemapShader.bind();
    readTex.bind(0);
    if (this.tonemapLocs.u_tex !== null) gl.uniform1i(this.tonemapLocs.u_tex, 0);
    if (this.tonemapLocs.u_exposure !== null) gl.uniform1f(this.tonemapLocs.u_exposure, this.exposure);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  destroy()
  {
    for (let i = 0; i < this.passes.length; i++) this.passes[i].destroy();
    this.passes.length = 0;
    if (this.sceneRT) { this.sceneRT.destroy(); this.sceneRT = null; }
    if (this.pongA)   { this.pongA.destroy(); this.pongA = null; }
    if (this.pongB)   { this.pongB.destroy(); this.pongB = null; }
    if (this.tonemapShader) { this.tonemapShader.destroy(); this.tonemapShader = null; }
    if (this.emptyVAO && this.gl) { this.gl.deleteVertexArray(this.emptyVAO); this.emptyVAO = null; }
    this.gl = null;
  }
}

export class ShaderPass extends PostPass
{
  constructor(gl, fsSource, width = 800, height = 600)
  {
    super(gl, width, height);
    this.shader = new Shader(gl, FULLSCREEN_VS, fsSource);
    this.uTexLoc = this.shader.getUniformLocation("u_tex");
    this.shader.ignoreUniform("u_tex");
    this.uniforms = new UniformList(); // Optional custom uniforms (time, strength, etc.)
  }

  render(inputTex, targetFboID, width, height)
  {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFboID);
    gl.viewport(0, 0, width, height);

    this.shader.bind();
    inputTex.bind(0);
    if (this.uTexLoc !== null) gl.uniform1i(this.uTexLoc, 0);

    // Upload any custom uniforms added to this.uniforms
    this.shader.uploadMaterial(this.uniforms);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy()
  {
    if (this.shader) { this.shader.destroy(); this.shader = null; }
    super.destroy();
  }
}


