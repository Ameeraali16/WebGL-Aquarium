#version 300 es
layout(location=0) in vec3 a_pos;

uniform mat4 u_lightMat;
uniform mat4 u_model;
uniform float u_time;

void main() {
  vec3 pos = a_pos;
  // Fish wiggle (must match fish.vert so shadow aligns)
  float tailWeight = clamp((-pos.z + 6.4) / 16.46, 0.0, 1.0);
  pos.x += sin(u_time * 3.0 - pos.z * 0.5) * 1.8 * tailWeight;
  gl_Position = u_lightMat * u_model * vec4(pos, 1.0);
}