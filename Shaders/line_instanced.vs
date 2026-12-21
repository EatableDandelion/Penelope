#version 300 es
#include "GlobalUBO"

layout(location = 0) in vec3 a_pos;      // [-0.5..0.5] unit quad
layout(location = 12) in vec4 a_points;  // (x0, y0, x1, y1)
layout(location = 13) in vec2 a_style;   // (widthPx, dashPeriod)
layout(location = 14) in vec4 a_color;   // (r, g, b, a)

out vec4 v_color;
out vec2 v_uv;         // x = world distance along line, y = signed perp distance in pixels
flat out float v_halfPx;
flat out float v_dash;

void main()
{
  vec2 p0 = a_points.xy;
  vec2 p1 = a_points.zw;
  vec2 delta = p1 - p0;
  float len = length(delta);

  float halfPx = 0.5 * a_style.x;
  float padPx = 1.5;
  float totalHalfPx = halfPx + padPx;

  // Interpolate along segment in world space
  float t = a_pos.x + 0.5;
  vec2 worldXY = mix(p0, p1, t);
  vec4 clip = u_viewProj * vec4(worldXY, 0.25, 1.0);

  // Compute screen-space perpendicular direction directly from projected endpoints
  vec4 clip0 = u_viewProj * vec4(p0, 0.25, 1.0);
  vec4 clip1 = u_viewProj * vec4(p1, 0.25, 1.0);
  vec2 vp = max(u_viewport.xy, vec2(1.0));
  vec2 screenDelta = (clip1.xy / clip1.w - clip0.xy / clip0.w) * vp;
  float screenLen = length(screenDelta);
  vec2 screenDir = (screenLen > 1e-5) ? (screenDelta / screenLen) : vec2(1.0, 0.0);
  vec2 screenPerp = vec2(-screenDir.y, screenDir.x);

  // Offset in pixels -> NDC -> clip space
  vec2 pxOffset = screenPerp * (a_pos.y * 2.0 * totalHalfPx);
  clip.xy += (pxOffset * 2.0 / vp) * clip.w;

  v_color = a_color;
  v_uv = vec2(t * len, a_pos.y * 2.0 * totalHalfPx);
  v_halfPx = halfPx;
  v_dash = a_style.y;

  gl_Position = clip;
}

