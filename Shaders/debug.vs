#version 300 es
#include "GlobalUBO"

layout(location = 0) in vec3 a_pos;
layout(location = 4) in vec4 a_color;

out vec4 v_color;

void main()
{
  v_color     = a_color;
  gl_Position = u_viewProj * vec4(a_pos, 1.0);
}

