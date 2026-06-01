#version 300 es
precision mediump float;

in vec3 v_worldPos;
in vec3 v_normal;
in vec2 v_uv;

uniform sampler2D   u_texture;
uniform sampler2D   u_causticTex;
uniform vec3        u_light;
uniform vec3        u_eyePos;
uniform sampler2D   u_water;
uniform sampler2D   u_shadowMap;
uniform mat4        u_lightMat;

const float WATER_Y   = 0.5;
const float IOR_AIR   = 1.0;
const float IOR_WATER = 1.333;

out vec4 fragColor;

float getCaustic(vec3 worldPos) {
  vec3 refL = refract(-u_light, vec3(0,1,0), IOR_AIR/IOR_WATER);
  float t   = (WATER_Y - worldPos.y) / refL.y;
  vec2 cUV  = clamp((worldPos.xz + refL.xz * t) * 0.5 + 0.5, vec2(0.01), vec2(0.99));
  return texture(u_causticTex, cUV).r * step(worldPos.y, WATER_Y - 0.01);
}

float waterShadow(vec3 worldPos) {
  return exp(-max(WATER_Y - worldPos.y, 0.0) * 0.35);
}

// PCF shadow map lookup — 3x3 samples for soft edges
float shadowMapFactor(vec3 worldPos) {
  vec4 lsPos = u_lightMat * vec4(worldPos, 1.0);
  vec3 ndc   = lsPos.xyz / lsPos.w;
  vec2 uv    = ndc.xy * 0.5 + 0.5;
  float depth = ndc.z * 0.5 + 0.5;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 1.0;

  float bias = 0.003;
  float shadow = 0.0;
  vec2 texel = vec2(1.0 / 1024.0);
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float closest = texture(u_shadowMap, uv + vec2(x,y) * texel).r;
      shadow += (depth - bias > closest) ? 0.0 : 1.0;
    }
  }
  return shadow / 9.0;
}

void main() {
  vec3 N = normalize(v_normal);
  vec3 L = normalize(u_light);
  vec3 V = normalize(u_eyePos - v_worldPos);
  vec3 H = normalize(L + V);

  vec3 base = texture(u_texture, v_uv).rgb;

  float NdotL = max(dot(N, L), 0.0);
  float spec  = pow(max(dot(N, H), 0.0), 64.0) * NdotL;

  // Shadow map — only affects lit faces (NdotL > 0)
  float smShadow = shadowMapFactor(v_worldPos);
  float litFactor = NdotL * smShadow;

  float ambientStr = 0.06;
float shadowDark = mix(0.18, 1.0, smShadow);   // shadowed areas get 0.18, lit areas get 1.0
vec3 color = base * ambientStr
           + base * NdotL * 0.90 * shadowDark
           + vec3(0.4) * spec * smShadow * 0.25;
  float wShadow = waterShadow(v_worldPos);
  color *= wShadow;

  float caustic = getCaustic(v_worldPos);
  color += caustic * wShadow * smShadow * vec3(0.35, 0.75, 1.0) * 1.4;

  float depth = clamp((WATER_Y - v_worldPos.y) / 1.5, 0.0, 1.0);
  color *= mix(vec3(0.65, 0.95, 1.0), vec3(0.25, 0.60, 0.88), depth);

  fragColor = vec4(color, 1.0);
}