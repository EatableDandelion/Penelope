#version 300 es
precision highp float;
#include "GlobalUBO"
#include "Lighting"

uniform sampler2D u_gAlbedo;
uniform sampler2D u_gNormal;
uniform sampler2D u_gDepth;
uniform vec3 u_ambient;

in vec2 v_uv;
out vec4 fragColor;

vec3 reconstructWorldPos(vec2 uv, float depth)
{
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 worldPos = u_invViewProj * ndc;
  return worldPos.xyz / worldPos.w;
}

void main()
{
  float depth = texture(u_gDepth, v_uv).r;
  if (depth >= 1.0) discard;

  gl_FragDepth = depth;
  vec4 gAlbedo = texture(u_gAlbedo, v_uv);
  vec3 N = normalize(texture(u_gNormal, v_uv).xyz);
  vec3 worldPos = reconstructWorldPos(v_uv, depth);
  vec3 V = normalize(u_cameraPos.xyz - worldPos);

  vec3 lit = computeLighting(worldPos, N, V, gAlbedo.rgb, gAlbedo.a * 256.0, u_ambient, v_uv, mat3(1.0));

  fragColor = vec4(lit, 1.0);
}

