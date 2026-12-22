#version 300 es
precision highp float;

uniform sampler2D u_fontAtlas;

in vec4 v_color;
in vec2 v_uv;

out vec4 fragColor;

void main()
{
  vec4 pixel = texture(u_fontAtlas, v_uv);
  
  if (pixel.a < 0.01) discard;

  fragColor = pixel * v_color;
}

