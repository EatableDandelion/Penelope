#version 300 es
precision highp float;

uniform sampler2D u_fontAtlas;

in vec4 v_color;
in vec2 v_uv;

out vec4 fragColor;

void main()
{
  float mask = texture(u_fontAtlas, v_uv).a;
  float alpha = clamp(mask * 1.35, 0.0, 1.0) * v_color.a;
  if (alpha < 0.02) discard;

  fragColor = vec4(v_color.rgb, alpha);
}


