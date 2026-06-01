#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec2 a_uv;
layout(location=3) in float a_isWall;

uniform mat4 u_model;
uniform mat4 u_view;
uniform mat4 u_proj;
uniform mat3 u_normalMat;

out vec3 v_worldPos;
out vec3 v_normal;
out vec2 v_uv;
flat out int v_isWall;

void main() {
  vec4 wp    = u_model * vec4(a_pos, 1.0);
  v_worldPos = wp.xyz;
  v_normal   = normalize(u_normalMat * a_normal);
  v_uv       = a_uv;
  v_isWall   = int(a_isWall + 0.5);
  gl_Position = u_proj * u_view * wp;
}
