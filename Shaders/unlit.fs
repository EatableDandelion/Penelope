#version 300 es
precision highp float;
#include "GlobalUBO"

in vec2 v_uv;
in vec4 v_color;

uniform vec4 u_color;

#ifdef USE_ALBEDO_MAP
  uniform sampler2D u_albedoMap;
#endif

//CUSTOM_UNIFORMS

#ifndef CUSTOM_SHADER_ACTIVE
vec4 shadeUnlit(vec4 baseColor, vec2 uv) { return baseColor; }
#endif

//CUSTOM_SHADER_BODY

out vec4 fragColor;

void main()
{
  vec4 baseColor = u_color * v_color;
  #ifdef USE_ALBEDO_MAP
    baseColor *= texture(u_albedoMap, v_uv);
  #endif

  fragColor = shadeUnlit(baseColor, v_uv);
}

