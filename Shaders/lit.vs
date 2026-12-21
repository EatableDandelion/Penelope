#version 300 es
#include "GlobalUBO"

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_tangent;
layout(location = 3) in vec2 a_uv;
layout(location = 4) in vec4 a_color;

#ifdef INSTANCED
  layout(location = 5) in mat4 a_instanceModel;
  layout(location = 9) in vec4 a_instanceColor;
  layout(location = 10) in vec4 a_instanceUV;
#else
  uniform mat4 u_model;
#endif

out vec3 v_worldPos;
out vec3 v_worldNormal;
out vec2 v_uv;
out vec4 v_color;
out mat3 v_TBN;

void main()
{
  #ifdef INSTANCED
    mat4 modelMat = a_instanceModel;
    v_color       = a_instanceColor;
    v_uv          = a_instanceUV.xy + a_uv * a_instanceUV.zw;
  #else
    mat4 modelMat = u_model;
    v_color       = a_color;
    v_uv          = a_uv;
  #endif

  mat3 normalMat = mat3(modelMat);
  vec4 worldPos  = modelMat * vec4(a_pos, 1.0);
  v_worldPos     = worldPos.xyz;
  vec3 N         = normalize(normalMat * a_normal);
  v_worldNormal  = N;
  

  vec3 rawT = normalMat * a_tangent;
  if (dot(rawT, rawT) < 1e-5)
  {
    rawT = abs(N.z) < 0.999 ? cross(vec3(0.0, 0.0, 1.0), N) : cross(vec3(1.0, 0.0, 0.0), N);
  }
  vec3 T = normalize(rawT - dot(rawT, N) * N);
  vec3 B = cross(N, T);
  v_TBN  = mat3(T, B, N);

  gl_Position = u_viewProj * worldPos;
}

