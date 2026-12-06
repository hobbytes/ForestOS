// fo-shader
// name: Туман
// name_en: Mist
// order: 70
// preview: background:linear-gradient(180deg, #0d1214 0%, #1b2224 46%, #0a0f10 100%);
//
// Слои рваной дымки над едва различимым лесом.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.055, 0.060, 0.062);
  col += vec3(0.030, 0.034, 0.036) * f.y;

  vec2 moon = vec2(0.72, 0.72);
  float md = length(p - (moon - 0.5) * ext);
  col += exp(-pow(md / 0.16, 2.0)) * vec3(0.085, 0.095, 0.092);

  float far = 0.30 + treeLine(f.x, 13.0, 0.55) * 0.50;
  col = mix(col, vec3(0.032, 0.038, 0.038), smoothstep(far + 0.005, far - 0.005, f.y));

  for (int i = 0; i < 4; i++){
    float fi = float(i);
    float y = 0.26 + fi * 0.135;
    float n = fbm(vec2(f.x * 3.2 + t * (0.014 + fi * 0.004), f.y * 1.8 + fi * 2.3));
    float band = exp(-pow((f.y - y - (n - 0.5) * 0.20) / (0.075 + fi * 0.025), 2.0));
    col = mix(col, vec3(0.175, 0.190, 0.188), band * (0.55 - fi * 0.07));
  }

  float edge = 0.18 + treeLine(f.x, 3.0, 0.7) * 0.60;
  col = mix(col, vec3(0.020, 0.026, 0.026), smoothstep(edge + 0.006, edge - 0.006, f.y));

  col *= 1.0 - 0.22 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
