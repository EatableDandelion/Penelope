#version 300 es
precision highp float;
#include "GlobalUBO"

in vec2 v_localPos;     // Pixel offset from widget center [-w/2..w/2, -h/2..h/2]
in vec2 v_halfSize;     // (w/2, h/2)
in vec2 v_uv;           // Normalized [0..1] inside widget
in vec4 v_fillColor;
in vec4 v_borderColor;
in vec4 v_params;       // x = radius, y = clickTime, z = glowStrength, w = widgetType

//CUSTOM_UNIFORMS

out vec4 outColor;

float sdRoundBox(vec2 p, vec2 b, float r)
{
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

#ifndef CUSTOM_SHADER_ACTIVE
vec4 shadeWidget(float d, vec2 uv, vec2 localPos, vec2 halfSize, vec4 fill, vec4 border, vec4 params)
{
  float t = u_params[0].x;
  float glowStrength = params.z;

  float borderWidth = 1.5;
  float bodyAlpha = 1.0 - smoothstep(-0.75, 0.75, d);
  float borderMask = smoothstep(-borderWidth - 0.75, -borderWidth + 0.75, d);

  float pulse = 0.85 + 0.25 * sin(t * 4.0) * glowStrength;
  vec4 bodyCol = mix(fill, vec4(border.rgb * pulse, border.a), borderMask);

  float outerDist = max(d, 0.0);
  float bloom = exp(-outerDist * 0.20) * glowStrength * pulse;
  vec4 bloomCol = vec4(border.rgb * 1.45, bloom * 0.70);

  vec4 col = mix(bloomCol, bodyCol, bodyAlpha);
  col.a = max(bodyCol.a * bodyAlpha, bloomCol.a);
  return col;
}
#endif


//CUSTOM_SHADER_BODY

void main()
{
  float r = min(v_params.x, min(v_halfSize.x, v_halfSize.y));
  float d = sdRoundBox(v_localPos, v_halfSize, r);

  vec4 col = shadeWidget(d, v_uv, v_localPos, v_halfSize, v_fillColor, v_borderColor, v_params);
  if (col.a <= 0.001) discard;
  outColor = col;
}

