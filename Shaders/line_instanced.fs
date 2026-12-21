#version 300 es
precision highp float;

in vec4 v_color;
in vec2 v_uv;
flat in float v_halfPx;
flat in float v_dash;

out vec4 fragColor;

void main()
{
  // Anti-aliased line width edge
  float edgeAlpha = 1.0 - smoothstep(v_halfPx - 0.75, v_halfPx + 0.75, abs(v_uv.y));

  // Optional world-space dashing
  float dashAlpha = 1.0;
  if (v_dash > 0.0)
  {
    float phase = mod(v_uv.x, v_dash) / v_dash;
    float fw = fwidth(v_uv.x) / v_dash;
    dashAlpha = 1.0 - smoothstep(0.5 - fw, 0.5 + fw, phase);
  }

  float alpha = v_color.a * edgeAlpha * dashAlpha;
  if (alpha <= 0.001) discard;

  fragColor = vec4(v_color.rgb, alpha);
  fragColor = vec4(1.0, 0.0, 1.0, 1.0);
}

