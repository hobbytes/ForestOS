// fo-shader
// name: Сияние
// name_en: Aurora
// order: 40
// preview: background:radial-gradient(ellipse at 50% 46%, rgba(40,180,140,.45), transparent 58%), linear-gradient(180deg, #04070c 0%, #07131a 55%, #040806 100%);
//
// Две тонкие завесы сияния над кромкой леса.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.006, 0.011, 0.018);
  col += vec3(0.014, 0.020, 0.028) * f.y;

  for (int i = 0; i < 2; i++){
    float fi = float(i);
    float band = sin(f.x * (2.2 + fi * 0.8) + fbm(vec2(f.x * 1.6 + t * 0.02, fi)) * 2.0 + t * 0.04);
    float y = 0.50 + fi * 0.11 + band * 0.03;
    float d = abs(f.y - y);
    float glow = exp(-pow(d / (0.055 + fi * 0.02), 2.0));
    float curtain = 0.25 + 0.75 * fbm(vec2(f.x * 16.0 + t * 0.18, fi * 4.0 + t * 0.04));
    vec3 c = mix(vec3(0.10, 0.62, 0.44), vec3(0.16, 0.42, 0.64), fi);
    col += c * glow * curtain * (0.55 - fi * 0.18);
  }

  for (int i = 0; i < 24; i++){
    float fi = float(i);
    vec2 sf = vec2(hash1(fi * 1.7), hash1(fi * 3.3));
    float d = length(p - (sf - 0.5) * ext * 0.96);
    float tw = 0.75 + 0.25 * sin(t * 0.5 + fi);
    col += exp(-pow(d / 0.0014, 2.0)) * tw * vec3(0.9, 0.95, 1.0) * 0.85;
  }

  for (int l = 0; l < 2; l++){
    float fl = float(l);
    float edge = 0.30 - fl * 0.06 + treeLine(f.x, 5.0 + fl * 13.0, 0.9 + fl * 0.7);
    float mask = smoothstep(edge + 0.004, edge - 0.004, f.y);
    vec3 tree = mix(vec3(0.020, 0.040, 0.034), vec3(0.003, 0.008, 0.008), fl);
    col = mix(col, tree, mask);
  }

  col *= 1.0 - 0.30 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
