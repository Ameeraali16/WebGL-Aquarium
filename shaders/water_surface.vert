#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec2 a_uv;

uniform sampler2D u_water;
uniform mat4 u_view;
uniform mat4 u_proj;
uniform vec3 u_eyePos;

out vec3 v_pos;
out vec2 v_uv;
out vec3 v_normal;
out vec3 v_eye;

const float WATER_Y   = 0.5;   // water rests at y=0.5 in the [-1,1] tank
const float WAVE_AMP  = 0.12;  // wave height ±0.10 world units

void main() {
  vec4 info = texture(u_water, a_uv);
  float h   = clamp(info.r, -1.0, 1.0) * WAVE_AMP;

  vec3 pos  = a_pos;
  pos.y     = WATER_Y + h;

  vec2 nxz  = info.ba;
  float ny  = sqrt(max(0.0, 1.0 - dot(nxz, nxz)));
  v_normal  = normalize(vec3(nxz.x, ny, nxz.y));

  v_pos = pos;
  v_uv  = a_uv;
  v_eye = normalize(u_eyePos - pos);

  gl_Position = u_proj * u_view * vec4(pos, 1.0);
}
