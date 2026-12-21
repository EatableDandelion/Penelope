#version 300 es
precision highp float;

#ifdef INSTANCED
in vec4 v_pickId;
#else
uniform vec4 u_pickId;
#endif

out vec4 fragColor;

void main() {
#ifdef INSTANCED
  fragColor = v_pickId;
#else
  fragColor = u_pickId;
#endif
}

