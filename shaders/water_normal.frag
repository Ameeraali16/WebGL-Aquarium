#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
out vec4 fragColor;

void main() {
  // If we are at the border, the water is flat against the tank walls
  if (v_uv.x <= u_texel.x || v_uv.x >= 1.0 - u_texel.x || 
      v_uv.y <= u_texel.y || v_uv.y >= 1.0 - u_texel.y) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0); // height 0, normal looking up (0, 1, 0) loaded as x=0, z=0
    return;
  }

  float l = texture(u_tex, v_uv - vec2(u_texel.x, 0.0)).r;
  float r = texture(u_tex, v_uv + vec2(u_texel.x, 0.0)).r;
  float d = texture(u_tex, v_uv - vec2(0.0, u_texel.y)).r;
  float u = texture(u_tex, v_uv + vec2(0.0, u_texel.y)).r;

  // The normal of the surface at this point
  vec3 normal = normalize(vec3(l - r, 2.0, d - u));

  // Pack: height in R, normal.xz in BA (normal.y can be recovered via sqrt)
  float h = texture(u_tex, v_uv).r;
  fragColor = vec4(h, 0.0, normal.x, normal.z);
}