#version 300 es
#extension GL_OES_standard_derivatives : enable
precision highp float;

in vec3 v_oldPos;
in vec3 v_newPos;

out vec4 fragColor;

void main() {
  vec3 dx_old = dFdx(v_oldPos);
  vec3 dy_old = dFdy(v_oldPos);
  vec3 dx_new = dFdx(v_newPos);
  vec3 dy_new = dFdy(v_newPos);

  float oldArea = length(cross(dx_old, dy_old));
  float newArea = length(cross(dx_new, dy_new));

  float brightness = oldArea / max(newArea, 1e-6);
  brightness *= 0.25;

  fragColor = vec4(brightness, brightness, brightness, 1.0);
}