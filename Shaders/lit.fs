#version 300 es
precision highp float;
#include "GlobalUBO"

#ifndef DEFERRED_PASS
  #include "Lighting"
#else
  #ifdef USE_HEIGHT_MAP
    uniform sampler2D u_heightMap;
    uniform float u_heightScale;
  #endif
#endif

in vec3 v_worldPos;
in vec3 v_worldNormal;
in vec2 v_uv;
in vec4 v_color;
in mat3 v_TBN;

uniform vec4 u_color;
uniform vec3 u_ambient;
uniform float u_shininess;

#ifdef USE_ALBEDO_MAP
  uniform sampler2D u_albedoMap;
#endif

#ifdef USE_NORMAL_MAP
  uniform sampler2D u_normalMap;
  uniform float u_normalScale;
#endif

//CUSTOM_UNIFORMS

#ifndef CUSTOM_SHADER_ACTIVE
void shadeSurface(inout vec4 baseColor, inout vec3 N, inout float shininess, vec2 uv, vec3 worldPos, vec3 V) {}
#endif

//CUSTOM_SHADER_BODY

layout(location = 0) out vec4 fragColor;
#ifdef DEFERRED_PASS
  layout(location = 1) out vec4 out_gNormal;
#endif

void main()
{
  mat3 TBN = v_TBN;
  if (!gl_FrontFacing) TBN = mat3(-TBN[0], -TBN[1], -TBN[2]);
  vec3 geomN = normalize(TBN[2]);
  vec3 N = geomN;
  vec3 V = normalize(u_cameraPos.xyz - v_worldPos);
  vec2 uv = v_uv;

  #ifdef USE_HEIGHT_MAP
    float hScale = (u_heightScale != 0.0) ? u_heightScale : 0.04;
    float edgeFade = smoothstep(0.0, 0.25, abs(dot(geomN, V)));

    // 1. Parallax UV offset along view ray in tangent space
    vec3 tV = normalize(vec3(dot(V, TBN[0]), dot(V, TBN[1]), dot(V, TBN[2])));
    float hCenter = texture(u_heightMap, uv).r;
    uv -= (tV.xy / max(tV.z, 0.25)) * ((1.0 - hCenter) * hScale * 0.5 * edgeFade);

    // 2. Central-difference gradient normal from heightmap texel size
    vec2 texel = 1.0 / vec2(textureSize(u_heightMap, 0));
    float hL = texture(u_heightMap, uv - vec2(texel.x, 0.0)).r;
    float hR = texture(u_heightMap, uv + vec2(texel.x, 0.0)).r;
    float hD = texture(u_heightMap, uv - vec2(0.0, texel.y)).r;
    float hU = texture(u_heightMap, uv + vec2(0.0, texel.y)).r;

    float bumpStrength = hScale * 80.0 * edgeFade;
    vec3 heightN = normalize(vec3((hL - hR) * bumpStrength, (hD - hU) * bumpStrength, 1.0));
    N = normalize(TBN * heightN);
  #endif

  #ifdef USE_NORMAL_MAP
    vec3 mapN = texture(u_normalMap, uv).xyz * 2.0 - 1.0;
    float nScale = (u_normalScale != 0.0) ? u_normalScale : 1.0;
    nScale *= smoothstep(0.0, 0.25, abs(dot(geomN, V)));
    mapN.xy *= nScale;
    N = normalize(TBN * normalize(mapN));
  #endif

  #ifdef INSTANCED
    vec4 baseColor = u_color * v_color;
  #else
    vec4 baseColor = u_color;
  #endif

  #ifdef USE_ALBEDO_MAP
    baseColor *= texture(u_albedoMap, uv);
  #endif

  float shininess = u_shininess;
  shadeSurface(baseColor, N, shininess, uv, v_worldPos, V);

  #ifdef DEFERRED_PASS
    fragColor = vec4(baseColor.rgb, clamp(shininess / 256.0, 0.0, 1.0));
    out_gNormal = vec4(N, 1.0);
  #else
    vec3 lit = computeLighting(v_worldPos, N, V, baseColor.rgb, shininess, u_ambient, uv, TBN);
    fragColor = vec4(lit, baseColor.a);
  #endif
}

