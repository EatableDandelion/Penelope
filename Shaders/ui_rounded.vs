#version 300 es
#include "GlobalUBO"
precision highp float;

layout(location = 0) in vec3 a_position;
layout(location = 5) in mat4 a_instanceModel;

out vec2 v_localPos;     // Pixel offset from widget center [-w/2..w/2, -h/2..h/2]
out vec2 v_halfSize;     // (w/2, h/2)
out vec2 v_uv;           // Normalized [0..1] inside widget
out vec4 v_fillColor;
out vec4 v_borderColor;
out vec4 v_params;       // x = radius, y = timeSinceClick, z = hoverTime, w = widgetType

void main()
{
  vec4 rect = a_instanceModel[0];
  float pad = 12.0; // Extra margin around widget for outer SDF glow
  vec2 paddedSize = rect.zw + pad * 2.0;

  vec2 uv01 = a_position.xy + 0.5;
  vec2 worldPos = (rect.xy - pad) + uv01 * paddedSize;

  v_halfSize = rect.zw * 0.5;
  v_localPos = a_position.xy * paddedSize;
  v_uv = uv01;
  v_fillColor = a_instanceModel[1];
  v_borderColor = a_instanceModel[2];
  v_params = a_instanceModel[3]; // x = radius, y = clickTime, z = glowStrength (0..1)

  gl_Position = u_viewProj * vec4(worldPos, 0.0, 1.0);
}


