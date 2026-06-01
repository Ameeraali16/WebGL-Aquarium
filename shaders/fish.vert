#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec2 a_uv;

uniform mat4  u_model;
uniform mat4  u_view;
uniform mat4  u_proj;
uniform mat3  u_normalMat;
uniform float u_time;

out vec3 v_worldPos;
out vec3 v_normal;
out vec2 v_uv;

void main() {
  vec3 pos = a_pos;

  // Fish faces +Z. Head at z=+6.4, tail at z=-10.
  // tailWeight: 0 at head, 1 at tail
  float tailWeight = clamp((-pos.z + 6.4) / 16.46, 0.0, 1.0);
  // Wiggle X side-to-side, phase driven by z position along body
  pos.x += sin(u_time * 3.0 - pos.z * 0.5) * 1.8 * tailWeight;

  vec4 wp    = u_model * vec4(pos, 1.0);
  v_worldPos = wp.xyz;
  v_normal   = normalize(u_normalMat * a_normal);
  v_uv       = a_uv;
  gl_Position = u_proj * u_view * wp;
}