#version 300 es
#include "GlobalUBO"

layout(location = 0) in vec3 a_pos;    // [-0.5 to 0.5]
layout(location = 12) in vec4 a_rect;  // (x, y, dx, dy)
layout(location = 13) in vec4 a_uv;    // (u, v, du, dv)
layout(location = 14) in vec4 a_color; // (r, g, b, a)

out vec4 v_color;
out vec2 v_uv;

void main()
{
  vec2 q = a_pos.xy + 0.5;
  v_uv = a_uv.xy + a_uv.zw * vec2(q.x, 1.0 - q.y); 

  v_color = a_color;

  vec2 pos = a_rect.xy + a_rect.zw * q;
  
  gl_Position = u_viewProj * vec4(pos, 0.0, 1.0);
}

