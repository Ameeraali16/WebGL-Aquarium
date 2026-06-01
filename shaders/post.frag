#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_scene;
uniform vec2      u_texel;
out vec4 fragColor;

vec3 bloom(vec2 uv) {
  float threshold = 0.85;
  vec3 b = vec3(0.0);
  float total = 0.0;
  for (int x = -3; x <= 3; x++) {
    for (int y = -3; y <= 3; y++) {
      vec3 s = texture(u_scene, uv + vec2(x,y) * u_texel * 3.0).rgb;
      float brightness = dot(s, vec3(0.2126, 0.7152, 0.0722));
      if (brightness > threshold) { b += s; total += 1.0; }
    }
  }
  return total > 0.0 ? b / total : vec3(0.0);
}

void main() {
  vec3 color = texture(u_scene, v_uv).rgb;
  color += bloom(v_uv) * 0.30;
  // Gamma correction
  color = pow(max(color, 0.0), vec3(1.0 / 2.2));
  fragColor = vec4(color, 1.0);
}
