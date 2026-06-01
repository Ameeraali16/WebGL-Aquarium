#version 300 es
precision highp float;

in vec3 v_pos;
in vec2 v_uv;
in vec3 v_normal;
in vec3 v_eye;

uniform samplerCube u_cubemap;
uniform sampler2D   u_tiles;
uniform sampler2D   u_causticTex;
uniform sampler2D   u_water;
uniform vec3        u_light;

const float IOR_AIR   = 1.0;
const float IOR_WATER = 1.333;
const float POOL_HALF = 1.0;
const float POOL_BOT  = -1.0;
const float WATER_Y   = 0.5;
const float WAVE_AMP  = 0.10;

out vec4 fragColor;

// Slab intersection — find t where ray hits pool interior
float boxHit(vec3 ro, vec3 rd) {
  // Box is [-1,1] x [-1, WATER_Y] x [-1,1]
  vec3 bmin = vec3(-POOL_HALF, POOL_BOT,  -POOL_HALF);
  vec3 bmax = vec3( POOL_HALF, WATER_Y,    POOL_HALF);
  vec3 t1 = (bmin - ro) / rd;
  vec3 t2 = (bmax - ro) / rd;
  // For a ray starting INSIDE the box, tFar gives the exit face
  vec3 tF = max(t1, t2);
  float tExit = min(min(tF.x, tF.y), tF.z);
  return max(tExit, 0.001);
}

float getCaustic(vec3 p) {
  vec3 refL = refract(-u_light, vec3(0,1,0), IOR_AIR/IOR_WATER);
  float t   = (WATER_Y - p.y) / refL.y;
  vec2 cUV  = (p.xz + refL.xz * t) * 0.5 + 0.5;
  return texture(u_causticTex, cUV).r;
}

vec3 getWallColor(vec3 p) {
  // UV by dominant axis
  vec2 uv;
  float ax = abs(p.x), ay = abs(p.y), az = abs(p.z);
  if (ax >= az && ax >= ay)      uv = p.yz * 0.5 + 0.5;
  else if (az >= ax && az >= ay) uv = p.xy * 0.5 + 0.5;
  else                            uv = p.xz * 0.5 + 0.5;

  vec3 base = texture(u_tiles, uv * 4.0).rgb;

  // All hit points through refraction are underwater — apply caustics
  float c = getCaustic(p);
  base *= 0.4 + c * 2.2;

  // Underwater tint
  float depth = WATER_Y - p.y;  // 0 at surface, 1.5 at floor
  vec3 tint = mix(vec3(0.6,0.92,1.0), vec3(0.25,0.65,0.9), clamp(depth/1.5, 0.0, 1.0));
  return base * tint;
}

vec3 traceRay(vec3 origin, vec3 dir) {
  // Reflection escaping upward → skybox
  if (dir.y > 0.0) {
    vec3 sky = texture(u_cubemap, dir).rgb;
    // Sharp sun disk
    sky += vec3(8.0, 6.5, 4.5) * pow(max(0.0, dot(normalize(u_light), dir)), 2000.0);
    return sky;
  }

  float t   = boxHit(origin, dir);
  vec3  hit = origin + dir * t;
  hit = clamp(hit, vec3(-POOL_HALF, POOL_BOT, -POOL_HALF),
                   vec3( POOL_HALF, WATER_Y,   POOL_HALF));
  return getWallColor(hit);
}

void main() {
  vec3 N = normalize(v_normal);
  vec3 V = normalize(v_eye);

  // Schlick Fresnel for water (n=1.333)
  float R0     = pow((IOR_AIR - IOR_WATER)/(IOR_AIR + IOR_WATER), 2.0);
  float cosT   = max(dot(N, V), 0.0);
  float fresnel = R0 + (1.0 - R0) * pow(1.0 - cosT, 5.0);

  vec3 reflDir = reflect(-V, N);
  vec3 refrDir = refract(-V, N, IOR_AIR/IOR_WATER);
  if (length(refrDir) < 0.001) refrDir = reflDir;

  vec3 reflCol = traceRay(v_pos, reflDir);
  vec3 refrCol = traceRay(v_pos, refrDir);

  // Water absorbs red slightly at depth
  refrCol *= vec3(0.55, 0.88, 1.0);

  vec3 col = mix(refrCol, reflCol, clamp(fresnel, 0.0, 1.0));

  // Sun specular highlight directly on water surface
  vec3 H     = normalize(u_light + V);
  float spec = pow(max(dot(N, H), 0.0), 768.0);
  col += vec3(1.0, 0.96, 0.85) * spec * 2.0;

 col = mix(col, vec3(0.05, 0.28, 0.55), 0.35);   // blend in deep water blue
col += vec3(0.0, 0.08, 0.18);                    // additive blue lift
fragColor = vec4(col, 0.55 + fresnel * 0.40);  
}
