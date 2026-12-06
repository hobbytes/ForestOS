// fo-shader
// name: Светлячки
// name_en: Fireflies
// order: 20
// preview: background:radial-gradient(circle at 60% 56%, rgba(255,232,150,.95) 0%, rgba(150,170,90,.22) 9%, #0a1410 42%, #050a08 100%);
//
// Тёплые огоньки над тёмной травой.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.008, 0.016, 0.011);
  col += smoothstep(0.12, -0.55, p.y) * vec3(0.022, 0.042, 0.028);

  for (int i = 0; i < 14; i++){
    float fi = float(i);
    vec2 base = (vec2(hash1(fi * 3.1), hash1(fi * 5.7)) - 0.5) * ext * 0.90;
    float sp = 0.10 + 0.10 * hash1(fi * 7.3);
    vec2 off = vec2(sin(t * sp + fi * 2.1), cos(t * sp * 0.8 + fi * 1.7)) * (0.012 + 0.020 * hash1(fi * 9.1));
    vec2 q = base + off;
    float d = length(p - q);
    float pulse = 0.55 + 0.45 * sin(t * (0.35 + hash1(fi) * 0.45) + fi * 3.0);
    float core = exp(-pow(d / 0.0042, 2.0));
    float halo = exp(-pow(d / 0.018, 2.0)) * 0.30;
    vec3 warm = mix(vec3(1.0, 0.90, 0.55), vec3(0.85, 1.0, 0.60), hash1(fi * 4.4));
    col += (core + halo * pulse) * warm * pulse;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
