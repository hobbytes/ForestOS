// fo-shader
// name: Лес в тумане
// name_en: Forest in the mist
// order: 30
// preview: background:linear-gradient(180deg, #05080c 0%, #0b1318 52%, #060a09 100%), radial-gradient(circle at 30% 28%, rgba(220,230,220,.35), transparent 26%); background-blend-mode:screen;
//
// Луна, дымка у горизонта и три слоя елей.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.016, 0.026, 0.033);
  col += vec3(0.024, 0.036, 0.042) * f.y;

  vec2 moon = vec2(0.24, 0.76);
  float md = length(p - (moon - 0.5) * ext);
  col += exp(-pow(md / 0.030, 2.0)) * vec3(1.0, 1.0, 0.94) * 1.10;
  col += exp(-pow(md / 0.18, 2.0)) * vec3(0.16, 0.20, 0.19);

  float mist = fbm(vec2(f.x * 3.0 + t * 0.010, f.y * 5.0 - t * 0.004));
  col += mist * vec3(0.075, 0.10, 0.095) * smoothstep(0.58, 0.30, f.y);

  for (int l = 0; l < 3; l++){
    float fl = float(l);
    float base = 0.30 - fl * 0.055;
    float edge = base + treeLine(f.x, 3.0 + fl * 11.0, 0.9 + fl * 0.6);
    float mask = smoothstep(edge + 0.004, edge - 0.004, f.y);
    vec3 tree = mix(vec3(0.050, 0.080, 0.072), vec3(0.004, 0.009, 0.008), fl / 2.0);
    col = mix(col, tree, mask);
  }

  col *= 1.0 - 0.32 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
