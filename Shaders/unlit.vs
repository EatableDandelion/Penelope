#version 300 es
#include "GlobalUBO"

layout(location = 0) in vec3 a_pos;
layout(location = 3) in vec2 a_uv;
layout(location = 4) in vec4 a_color;

#ifdef INSTANCED
  layout(location = 5) in mat4 a_instanceModel;
  layout(location = 9) in vec4 a_instanceColor;
  layout(location = 10) in vec4 a_instanceUV;
#else
  uniform mat4 u_model;
#endif


out vec2 v_uv;
out vec4 v_color;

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
  gl_Position = u_viewProj * modelMat * vec4(a_pos, 1.0);
}

