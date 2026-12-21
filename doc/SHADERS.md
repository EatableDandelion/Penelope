# Penelope Engine — Custom Shader Authoring Contract (`SHADERS.md`)

A quick reference for writing custom `.vs` and `.fs` GLSL ES 3.00 shaders compatible with Penelope Engine's preprocessor, VAOs, UBOs, and render pipelines.

---

## 1. Mandatory Header Rules
* **`#version 300 es` must be on Line 1** with **no leading comments or blank lines** (WebGL2 strict requirement).
* `Shader.js` automatically injects `#define` flags (e.g. `INSTANCED`, `DEFERRED_PASS`, `USE_ALBEDO_MAP`, `USE_NORMAL_MAP`, `USE_HEIGHT_MAP`) immediately after `#version 300 es`.
* Fragment shaders must declare `precision highp float;` (and `precision highp sampler2D;` if needed).

```glsl
#version 300 es
precision highp float;
```

---

## 2. Vertex Attribute Locations (`AttribLoc` in `Mesh.js`)
Your `.vs` inputs must match the fixed VAO attribute locations bound by `Mesh.js`:

| Location | GLSL Declaration | Source Buffer | Notes |
|---|---|---|---|
| `0` | `layout(location = 0) in vec3 a_pos;` | `mesh.uploadPositions(...)` | Local vertex position (Z-up) |
| `1` | `layout(location = 1) in vec3 a_normal;` | `mesh.uploadNormals(...)` | Local vertex normal |
| `2` | `layout(location = 2) in vec2 a_uv;` | `mesh.uploadUVs(...)` | Texture coordinates |
| `3..6` | `layout(location = 3) in mat4 a_instanceModel;` | `mesh.uploadInstanceMatrices(...)` | Consumes locations `3, 4, 5, 6` (`#ifdef INSTANCED`) |
| `7` | `layout(location = 7) in vec4 a_instanceColor;` | `mesh.uploadInstanceColors(...)` | Per-instance RGBA tint (`#ifdef INSTANCED`) |
| `8` | `layout(location = 8) in vec4 a_tangent;` | `mesh.uploadTangents(...)` | `xyz` = tangent, `w` = handedness (`±1.0`) |

### Standard Instanced vs. Non-Instanced Vertex Boilerplate
```glsl
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec2 a_uv;

#ifdef INSTANCED
  layout(location = 3) in mat4 a_instanceModel;
  layout(location = 7) in vec4 a_instanceColor;
  out vec4 v_instanceColor;
#else
  uniform mat4 u_model;
#endif

void main() {
  #ifdef INSTANCED
    mat4 model = a_instanceModel;
    v_instanceColor = a_instanceColor;
  #else
    mat4 model = u_model;
  #endif

  vec4 worldPos = model * vec4(a_pos, 1.0);
  gl_Position = u_viewProj * worldPos;
}
```

---

## 3. Built-In `#include` Macros (`Shader.js`)
Use `#include "<Name>"` anywhere after `#version 300 es`. `Shader.js` expands these before compilation.

### A. `#include "GlobalUBO"` (Binding `0`)
Available in both `.vs` and `.fs`:
```glsl
layout(std140) uniform GlobalUBO {
  mat4 u_viewProj;      // Active camera view-projection matrix
  vec4 u_cameraPos;     // xyz = world camera position, w = unused
  vec4 u_lightDir;      // xyz = global sun direction (from gfx.setLightDir)
  vec4 u_viewport;      // xy = viewport width/height, zw = 1/width, 1/height
  vec4 u_params[2];     // 8 custom floats (indices 0..7 via gfx.setGlobalParameter)
  mat4 u_invViewProj;   // Inverse view-projection matrix
};
```
* **Accessing custom global parameters:** Slot `0` is pre-registered as `"time"` (`u_params[0].x`). Additional slots `1..7` map linearly across `u_params[0].yzw` and `u_params[1].xyzw` (`u_params[slot >> 2][slot & 3]`).

### B. `#include "LightUBO"` (Binding `1`)
Declares the active scene light array (sized dynamically to `maxLights`: `8` in Forward, `64` in Deferred):
```glsl
layout(std140) uniform LightUBO {
  ivec4 u_lightMeta;                  // x = active light count
  vec4 u_lightPosType[MAX_LIGHTS];    // xyz = world pos, w = type (1=DIR, 2=POINT, 3=SPOT)
  vec4 u_lightDirRadius[MAX_LIGHTS];  // xyz = normalized dir, w = attenuation radius
  vec4 u_lightColInt[MAX_LIGHTS];     // rgb = color * intensity, w = innerConeCos
  vec4 u_lightConeShadow[MAX_LIGHTS]; // x = outerConeCos, y = shadowIndex (<0 = none), z = bias, w = softness
};
```

### C. `#include "Lighting"` (Fragment Shaders Only)
Automatically includes `LightUBO`, declares the 1D shadow samplers (`u_shadowAtlas`, `u_gpuShadowAtlas`, `u_shadowParams`), optionally enables `USE_HEIGHT_MAP` parallax/crevice shadows, and defines:
```glsl
vec3 computeLighting(
  vec3 worldPos,   // Fragment world position
  vec3 N,          // Normalized world normal
  vec3 V,          // Normalized view vector: normalize(u_cameraPos.xyz - worldPos)
  vec3 albedo,     // Linear/sRGB base albedo RGB
  float shininess, // Specular power (e.g. 32.0; <= 0 disables specular)
  vec3 ambient,    // Ambient RGB term
  vec2 uv,         // Surface UV (used if USE_HEIGHT_MAP is defined; pass vec2(0.0) otherwise)
  mat3 TBN         // Tangent-Bitangent-Normal matrix (used if USE_HEIGHT_MAP is defined; pass mat3(1.0) otherwise)
);
```
> **Warning:** Because `#include "Lighting"` already expands `#include "LightUBO"`, **never** include both `"LightUBO"` and `"Lighting"` in the same `.fs` file or GLSL will throw a `redefinition of an interface block name` error.

---

## 4. Reserved & Engine-Managed Uniform Names
`Shader.js` warns if a material does not supply a declared uniform **unless** it is managed by the engine or registered via `shader.ignoreUniform(name)`:

| Uniform Name | Owner / Upload Path |
|---|---|
| `u_model` | `Renderer` (`uModelLocations`) — uploaded per draw call from `Transform` |
| `u_pickId` | `GPUPicker` (`uModelLocations`) — uploaded per draw call during ID picking |
| `u_shadowAtlas` | `Shadow1D.bindUniforms` — Layer 1 analytical 1D shadow texture (`MAX_UNITS - 2`) |
| `u_gpuShadowAtlas` | `Shadow1D.bindUniforms` — Layer 2 GPU ray-segment 1D shadow texture (`MAX_UNITS - 1`) |
| `u_shadowParams` | `Shadow1D.bindUniforms` — `vec2(nbSamples, maxNbLights)` |

* If you write a custom per-draw uniform passed via `UniformList` (the 4th argument to `gfx.submit`), register it once on the shader:
  ```javascript
  shader.ignoreUniform("u_customTint");
  shader.uModelLocations.set("u_customTint", shader.getUniformLocation("u_customTint"));
  ```

---

## 5. Deferred GBuffer MRT Contract (`#ifdef DEFERRED_PASS`)
When compiling an `OPAQUE` shader with `#define DEFERRED_PASS` for `GBuffer.js`, output to the two MRT color attachments instead of shaded color:

```glsl
#ifdef DEFERRED_PASS
  layout(location = 0) out vec4 g_albedoSpec; // rgb = albedo, a = shininess / 255.0 (or specular factor)
  layout(location = 1) out vec4 g_normal;     // xyz = world-space normal (unpacked or encoded to match deferred_light.fs), w = 1.0
#else
  out vec4 fragColor;
#endif
```
*(Check your existing `Shaders/lit.fs` and `Shaders/deferred_light.fs` to match the exact normal/shininess packing convention.)*

---

## 6. Post-Processing Pass Contract (`ShaderPass`)
Custom fullscreen passes passed to `new ShaderPass(gfx.gl, fragmentSource)` receive a fullscreen triangle with `v_uv` (`vec2` in `[0, 1]`) and `u_tex` (`sampler2D` holding the previous HDR pass output):

```glsl
#version 300 es
precision highp float;

in vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_strength; // Bound via pass.uniforms.addUniform(...)

out vec4 fragColor;

void main() {
  vec4 hdr = texture(u_tex, v_uv);
  fragColor = vec4(hdr.rgb * u_strength, hdr.a);
}
```
