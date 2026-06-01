#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2      u_texel;
uniform float     u_damping;
uniform vec2      u_drop;
uniform float     u_dropRadius;
uniform float     u_dropStrength;
out vec4 fragColor;

void main() {
  if (v_uv.x < u_texel.x*2.0 || v_uv.x > 1.0-u_texel.x*2.0 ||
      v_uv.y < u_texel.y*2.0 || v_uv.y > 1.0-u_texel.y*2.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  float h  = texture(u_tex, v_uv).r;
  float hp = texture(u_tex, v_uv).g;
  float l  = texture(u_tex, v_uv - vec2(u_texel.x, 0.0)).r;
  float r  = texture(u_tex, v_uv + vec2(u_texel.x, 0.0)).r;
  float u  = texture(u_tex, v_uv + vec2(0.0, u_texel.y)).r;
  float d  = texture(u_tex, v_uv - vec2(0.0, u_texel.y)).r;

  float next = (2.0*h - hp) + 0.25*(l + r + u + d - 4.0*h);
  next *= u_damping;

  if (u_drop.x >= 0.0) {
    float dist = length(v_uv - u_drop) / u_dropRadius;
    if (dist < 1.0) {
      float profile = (cos(dist * 3.14159) + 1.0) * 0.5;
      next += u_dropStrength * profile;
    }
  }

  next = clamp(next, -1.0, 1.0);
  fragColor = vec4(next, h, 0.0, 1.0);
}