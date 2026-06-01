#version 300 es
precision highp float;

in vec3 v_worldPos;
in vec3 v_normal;
in vec2 v_uv;
flat in int v_isWall;

uniform sampler2D u_tiles;
uniform sampler2D u_causticTex;
uniform sampler2D u_water;
uniform vec3      u_light;
uniform vec3      u_eyePos;
uniform float     u_opacity;
uniform int       u_isWall;

uniform vec3  u_fishPos0;
uniform vec3  u_fishPos1;
uniform vec3  u_fishPos2;
uniform float u_fishScale;
uniform vec3  u_rockPos;
uniform float u_rockRadius;

uniform vec3  u_lightCenter;
uniform vec3  u_lightRight;
uniform vec3  u_lightUp;
uniform float u_lightWidth;
uniform float u_lightHeight;
uniform sampler2D u_shadowMap;
uniform mat4      u_lightMat;

const float IOR_AIR   = 1.0;
const float IOR_WATER = 1.333;
const float WATER_Y   = 0.5;

out vec4 fragColor;

/* --- Gaussian caustics --- */
float getCaustic(vec3 worldPos) {
  vec3 refL = refract(-u_light, vec3(0,1,0), IOR_AIR/IOR_WATER);
  float t   = (WATER_Y - worldPos.y) / refL.y;
  vec2  cUV = clamp((worldPos.xz + refL.xz * t) * 0.5 + 0.5, vec2(0.01), vec2(0.99));

  float depth = max(WATER_Y - worldPos.y, 0.0);
  float blurR = 0.012 + depth * 0.045;

  float raw = 0.0, wSum = 0.0;
  vec2 offsets[9] = vec2[9](
    vec2(-1,-1), vec2( 0,-1), vec2( 1,-1),
    vec2(-1, 0), vec2( 0, 0), vec2( 1, 0),
    vec2(-1, 1), vec2( 0, 1), vec2( 1, 1)
  );
  float weights[9] = float[9](
    0.0625, 0.125, 0.0625,
    0.125,  0.25,  0.125,
    0.0625, 0.125, 0.0625
  );
  for (int i = 0; i < 9; i++) {
    raw  += texture(u_causticTex, cUV + offsets[i] * blurR).r * weights[i];
    wSum += weights[i];
  }
  raw /= wSum;
  raw = pow(raw, 0.7);
  return raw * step(worldPos.y, WATER_Y - 0.01);
}

/* --- Light rectangle aligned with refracted light --- */
float lightRect(vec3 worldPos) {
  vec3 refL = refract(-u_light, vec3(0,1,0), IOR_AIR/IOR_WATER);
  float t = (WATER_Y - worldPos.y) / refL.y;
  vec2 waterXZ = worldPos.xz + refL.xz * t;
  float fadeX = smoothstep(1.0, 0.70, abs(waterXZ.x));
  float fadeY = smoothstep(1.0, 0.70, abs(waterXZ.y));
  return fadeX * fadeY;
}

/*
 * PCF shadow lookup.
 * For floor fragments that are directly under the rock (within its XZ footprint
 * projected along the light direction), we skip shadow testing entirely and
 * return "lit" so the floor doesn't incorrectly self-shadow through the rock
 * mesh.  The actual rock occlusion shadow is painted by the shadow map for
 * fragments that are OUTSIDE that footprint.
 *
 * We also use a tighter, slope-scaled bias to prevent acne without peter-panning.
 */
float sampleShadow(vec3 worldPos, vec3 N, vec3 L) {
  vec4  lsPos   = u_lightMat * vec4(worldPos, 1.0);
  vec3  lsNDC   = lsPos.xyz / lsPos.w;
  vec2  smUV    = lsNDC.xy * 0.5 + 0.5;
  float smDepth = lsNDC.z  * 0.5 + 0.5;

  // Outside shadow frustum → assume lit
  if (smUV.x < 0.0 || smUV.x > 1.0 || smUV.y < 0.0 || smUV.y > 1.0)
    return 1.0;

  // Slope-scale bias — boost near rock base to avoid acne on steep shadow angle
  float cosTheta   = clamp(dot(N, L), 0.001, 1.0);
  float distToRock = length(worldPos.xz - u_rockPos.xz);
  // Extra bias within ~2× rock radius so the curved underside doesn't self-shadow
  float rockProximity = smoothstep(u_rockRadius * 2.0, 0.0, distToRock);
  float bias = 0.003 + 0.008 * (1.0 - cosTheta) + 0.018 * rockProximity;

  // 3×3 PCF
  float shadow = 0.0;
  vec2  texel  = vec2(1.0 / 1024.0);
  for (int sx = -1; sx <= 1; sx++) {
    for (int sy = -1; sy <= 1; sy++) {
      float closest = texture(u_shadowMap,
                        smUV + vec2(float(sx), float(sy)) * texel).r;
      shadow += (smDepth - bias > closest) ? 0.0 : 1.0;
    }
  }
  return shadow / 9.0;
}

void main() {
  if (u_isWall != v_isWall) discard;

  vec3 N = normalize(v_normal);
  vec3 L = normalize(u_light);
  vec3 V = normalize(u_eyePos - v_worldPos);

  float depth = clamp((WATER_Y - v_worldPos.y) / 1.5, 0.0, 1.0);

  if (v_isWall == 0) {
    if (u_eyePos.y < -1.0) discard;

    vec2 floorUV = vec2(v_worldPos.x * 0.62, v_worldPos.z * 0.35) + 0.5;
    vec3 base    = texture(u_tiles, floorUV).rgb;

    float NdotL = max(dot(N, L), 0.0);
    vec3  color = base * 0.06 + base * NdotL * 0.18;

    float smShadow = sampleShadow(v_worldPos, N, L);

    // Light rectangle footprint — only where not in shadow
    float lf = lightRect(v_worldPos);
    color += base * lf * vec3(0.95, 0.98, 1.00) * 0.55 * smShadow;

    // Gaussian caustics — shadow-gated
    float caustic = getCaustic(v_worldPos);
    vec3 causticColor = caustic * vec3(0.95, 0.98, 1.00) * 1.2;
    color = mix(color, color + causticColor, smShadow * 0.35);

    // Underwater scatter
    vec3 scatter = mix(vec3(0.01, 0.05, 0.12), vec3(0.00, 0.02, 0.06), depth);
    color += scatter;

    // Underwater tint
    color = mix(color, color * vec3(0.70, 0.88, 1.00), 0.55);

    // Apply shadow
    fragColor = vec4(color * mix(0.38, 1.0, smShadow), 1.0);

  } else {
    vec3  toEye  = normalize(u_eyePos - v_worldPos);
    float cosA   = max(dot(N, toEye), 0.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - cosA, 5.0);

    vec3 glassBase = vec3(0.04, 0.22, 0.70);
    vec3 color     = glassBase * 0.06;

    if (v_worldPos.y < WATER_Y) {
      float caustic = getCaustic(v_worldPos);
      float wAtten  = exp(-depth * 1.2);

      color += caustic * wAtten * vec3(0.06, 0.22, 0.32) * 2.0;
      color += glassBase * 0.28;

      color *= mix(vec3(0.5, 0.85, 1.0), vec3(0.15, 0.50, 0.82), depth);
    } else {
      color = glassBase * 0.04;
    }

    color += vec3(0.2, 0.65, 0.82) * pow(1.0 - cosA, 3.0) * 0.90;

    vec3  H    = normalize(L + toEye);
    float spec = pow(max(dot(N, H), 0.0), 128.0);
    color     += vec3(0.8, 0.9, 1.0) * spec * 0.3;

    fragColor = vec4(color * 2.2, 0.22 + fresnel * 0.52);
  }
}
