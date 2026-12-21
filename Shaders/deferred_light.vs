#version 300 es
precision highp float;

out vec2 v_uv;

void main()
{
  // Generates 3 vertices covering the entire [-1, 1] NDC viewport:
  // ID 0 -> uv (0, 0), ndc (-1, -1)
  // ID 1 -> uv (2, 0), ndc ( 3, -1)
  // ID 2 -> uv (0, 2), ndc (-1,  3)
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  v_uv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}

