#version 300 es
#include "GlobalUBO"

layout(location = 0) in vec3 a_pos;
#ifdef INSTANCED
layout(location = 5) in mat4 a_instanceModel;
layout(location = 9) in vec4 a_instanceColor;
out vec4 v_pickId;
#else
uniform mat4 u_model;
#endif

void main() {
#ifdef INSTANCED
  v_pickId = a_instanceColor;
  gl_Position = u_viewProj * a_instanceModel * vec4(a_pos, 1.0);
#else
  gl_Position = u_viewProj * u_model * vec4(a_pos, 1.0);
#endif
}

