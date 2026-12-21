import { PostPass, FULLSCREEN_VS } from './PostProcess.js';
import { RenderTarget } from '../render/RenderTarget.js';
import { TextureFormat, TextureFilter } from '../render/Texture.js';
import { Shader } from '../render/Shader.js';

const THRESHOLD_FS = `#version 300 es
precision highp float;

uniform sampler2D u_sceneTex;
uniform vec2 u_thresholdParams; // x = threshold, y = softKnee

in vec2 v_uv;
out vec4 out_color;

void main()
{
  vec3 color = texture(u_sceneTex, v_uv).rgb;
  float brightness = max(color.r, max(color.g, color.b));

  float threshold = u_thresholdParams.x;
  float knee = threshold * u_thresholdParams.y + 1e-5;

  float soft = brightness - threshold + knee;
  soft = clamp(soft, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee);

  float contrib = max(soft, brightness - threshold) / max(brightness, 1e-5);
  out_color = vec4(color * max(contrib, 0.0), 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;

uniform sampler2D u_tex;
uniform vec2 u_texelStep;

in vec2 v_uv;
out vec4 out_color;

void main()
{
  vec3 sum = texture(u_tex, v_uv).rgb * 0.2270270270;
  sum += texture(u_tex, v_uv + u_texelStep * 1.3846153846).rgb * 0.3162162162;
  sum += texture(u_tex, v_uv - u_texelStep * 1.3846153846).rgb * 0.3162162162;
  sum += texture(u_tex, v_uv + u_texelStep * 3.2307692308).rgb * 0.0702702703;
  sum += texture(u_tex, v_uv - u_texelStep * 3.2307692308).rgb * 0.0702702703;
  out_color = vec4(sum, 1.0);
}
`;

const ADDITIVE_COMBINE_FS = `#version 300 es
precision highp float;

uniform sampler2D u_sceneTex;
uniform sampler2D u_bloomTex;
uniform float u_intensity;

in vec2 v_uv;
out vec4 out_color;

void main()
{
  vec3 hdr = texture(u_sceneTex, v_uv).rgb;
  vec3 bloom = texture(u_bloomTex, v_uv).rgb;
  out_color = vec4(hdr + bloom * u_intensity, 1.0);
}
`;

export class BloomPass extends PostPass
{
  constructor(gl, width = 800, height = 600)
  {
    super(gl, width, height);

    this.hasFloatLinear = Boolean(gl.getExtension('OES_texture_float_linear'));
    const halfW = Math.max(1, this.width >> 1);
    const halfH = Math.max(1, this.height >> 1);

    this.pingRT = new RenderTarget(gl, halfW, halfH, [TextureFormat.RGBA16F], false);
    this.pongRT = new RenderTarget(gl, halfW, halfH, [TextureFormat.RGBA16F], false);
    this.applyFilterMode(this.pingRT.colorTexture);
    this.applyFilterMode(this.pongRT.colorTexture);

    this.thresholdShader = new Shader(gl, FULLSCREEN_VS, THRESHOLD_FS);
    this.blurShader      = new Shader(gl, FULLSCREEN_VS, BLUR_FS);
    this.combineShader   = new Shader(gl, FULLSCREEN_VS, ADDITIVE_COMBINE_FS);

    this.threshLocs = {
      u_sceneTex: this.thresholdShader.getUniformLocation("u_sceneTex"),
      u_thresholdParams: this.thresholdShader.getUniformLocation("u_thresholdParams")
    };
    this.blurLocs = {
      u_tex: this.blurShader.getUniformLocation("u_tex"),
      u_texelStep: this.blurShader.getUniformLocation("u_texelStep")
    };
    this.combLocs = {
      u_sceneTex: this.combineShader.getUniformLocation("u_sceneTex"),
      u_bloomTex: this.combineShader.getUniformLocation("u_bloomTex"),
      u_intensity: this.combineShader.getUniformLocation("u_intensity")
    };

    this.threshold  = 1.0;
    this.softKnee   = 0.5;
    this.intensity  = 0.75;
    this.blurPasses = 3;
  }

  applyFilterMode(tex)
  {
    const filter = this.hasFloatLinear ? TextureFilter.LINEAR : TextureFilter.NEAREST;
    tex.minFilter = filter;
    tex.magFilter = filter;
    tex.applySamplerParams();
  }

  resize(width, height)
  {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    if (w === this.width && h === this.height) return;

    super.resize(w, h);
    const halfW = Math.max(1, w >> 1);
    const halfH = Math.max(1, h >> 1);

    this.pingRT.resize(halfW, halfH);
    this.pongRT.resize(halfW, halfH);
    this.applyFilterMode(this.pingRT.colorTexture);
    this.applyFilterMode(this.pongRT.colorTexture);
  }

  render(inputTex, targetFboID, width, height)
  {
    const gl = this.gl;

    // 1. Threshold: inputTex -> pingRT
    this.pingRT.bind();
    gl.viewport(0, 0, this.pingRT.width, this.pingRT.height);
    this.thresholdShader.bind();
    inputTex.bind(0);
    if (this.threshLocs.u_sceneTex !== null) gl.uniform1i(this.threshLocs.u_sceneTex, 0);
    if (this.threshLocs.u_thresholdParams !== null)
    {
      gl.uniform2f(this.threshLocs.u_thresholdParams, this.threshold, this.softKnee);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Separable Gaussian Blur: pingRT <-> pongRT
    const invW = 1.0 / this.pingRT.width;
    const invH = 1.0 / this.pingRT.height;
    this.blurShader.bind();
    if (this.blurLocs.u_tex !== null) gl.uniform1i(this.blurLocs.u_tex, 0);

    for (let i = 0; i < this.blurPasses; i++)
    {
      this.pongRT.bind();
      this.pingRT.colorTexture.bind(0);
      if (this.blurLocs.u_texelStep !== null) gl.uniform2f(this.blurLocs.u_texelStep, invW, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.pingRT.bind();
      this.pongRT.colorTexture.bind(0);
      if (this.blurLocs.u_texelStep !== null) gl.uniform2f(this.blurLocs.u_texelStep, 0.0, invH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 3. Additive HDR Combine: inputTex + pingRT -> targetFboID
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFboID);
    gl.viewport(0, 0, width, height);
    this.combineShader.bind();
    inputTex.bind(0);
    this.pingRT.colorTexture.bind(1);
    if (this.combLocs.u_sceneTex !== null) gl.uniform1i(this.combLocs.u_sceneTex, 0);
    if (this.combLocs.u_bloomTex !== null) gl.uniform1i(this.combLocs.u_bloomTex, 1);
    if (this.combLocs.u_intensity !== null) gl.uniform1f(this.combLocs.u_intensity, this.intensity);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  destroy()
  {
    if (this.pingRT) { this.pingRT.destroy(); this.pingRT = null; }
    if (this.pongRT) { this.pongRT.destroy(); this.pongRT = null; }
    if (this.thresholdShader) { this.thresholdShader.destroy(); this.thresholdShader = null; }
    if (this.blurShader) { this.blurShader.destroy(); this.blurShader = null; }
    if (this.combineShader) { this.combineShader.destroy(); this.combineShader = null; }
    super.destroy();
  }
}

