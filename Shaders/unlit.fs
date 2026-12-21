#version 300 es
precision highp float;
#include "GlobalUBO"

in vec2 v_uv;
in vec4 v_color;

uniform vec4 u_color;

out vec4 fragColor;

void main()
{
  fragColor = u_color * v_color;
}

