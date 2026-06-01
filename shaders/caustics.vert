#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec2 a_uv;

uniform sampler2D u_water;
uniform vec3      u_light;

const float IOR_AIR   = 1.0;
const float IOR_WATER = 1.333;
const float POOL_BOT  = -1.0;
const float WATER_Y   = 0.5;
const float WAVE_AMP  = 0.12;

out vec3 v_oldPos;
out vec3 v_newPos;

vec3 toFloor(vec3 origin, vec3 rd) {
  float t = (POOL_BOT - origin.y) / rd.y;
  return origin + rd * t;
}

void main() {
  vec4 info    = texture(u_water, a_uv);
  float h      = clamp(info.r, -1.0, 1.0) * WAVE_AMP;
  vec2  nxz    = info.ba;
  float ny     = sqrt(max(0.0, 1.0 - dot(nxz, nxz)));
  vec3  normal = normalize(vec3(nxz.x, ny, nxz.y));

  vec3 surfPos = vec3(a_pos.x, WATER_Y + h, a_pos.z);

  vec3 flatR = refract(-u_light, vec3(0,1,0), IOR_AIR/IOR_WATER);
  v_oldPos   = toFloor(surfPos, flatR);

  vec3 wavyR = refract(-u_light, normal, IOR_AIR/IOR_WATER);
  if (length(wavyR) < 0.001) wavyR = flatR;
  v_newPos   = toFloor(surfPos, wavyR);

  v_newPos.xz = clamp(v_newPos.xz, vec2(-1.0), vec2(1.0));

  gl_Position = vec4(v_newPos.xz, 0.0, 1.0);
}