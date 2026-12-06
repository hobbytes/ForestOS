// fo-shader
// name: Первый снег
// name_en: First snow
// order: 60
// preview: background:radial-gradient(circle at 38% 26%, rgba(255,255,255,.45), transparent 26%), linear-gradient(180deg, #0a1118 0%, #0d1820 62%, #04080a 100%);
//
// Редкие медленные снежинки над елями.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.014, 0.020, 0.030);
  col += vec3(0.018, 0.024, 0.034) * f.y;

  for (int i = 0; i < 60; i++){
    float fi = float(i);
    float speed = 0.008 + 0.018 * hash1(fi * 5.11);
    float fy = fract(hash1(fi * 2.37) + t * speed);
    float fx = fract(hash1(fi * 7.9) + 0.012 * sin(t * 0.6 + fi * 1.7));
    vec2 d = p - (vec2(fx, fy) - 0.5) * ext;
    float r = 0.0018 + 0.0018 * hash1(fi * 3.3);
    float tw = 0.55 + 0.45 * sin(t * 0.9 + fi * 2.1);
    col += exp(-pow(length(d) / r, 2.0)) * 0.55 * tw * vec3(0.92, 0.96, 1.0);
  }

  for (int l = 0; l < 2; l++){
    float fl = float(l);
    float edge = 0.22 - fl * 0.06 + treeLine(f.x, 7.0 + fl * 9.0, 0.8 + fl * 0.6) * 0.9;
    float mask = smoothstep(edge + 0.004, edge - 0.004, f.y);
    vec3 tree = mix(vec3(0.022, 0.032, 0.042), vec3(0.006, 0.010, 0.014), fl);
    col = mix(col, tree, mask);
  }

  col *= 1.0 - 0.30 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
