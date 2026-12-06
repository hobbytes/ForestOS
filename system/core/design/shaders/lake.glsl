// fo-shader
// name: Луна на воде
// name_en: Moon on the water
// order: 50
// preview: background:linear-gradient(180deg, #0a121a 0%, #0c1822 44%, #050b10 44%), radial-gradient(circle at 64% 22%, #f2f5f2 0%, rgba(230,240,240,.25) 8%, transparent 26%);
//
// Луна над водой: дорожка отражения и тёмная кромка леса на берегу.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.014, 0.020, 0.028);
  col += vec3(0.012, 0.018, 0.024) * f.y;

  vec2 moon = vec2(0.64, 0.74);
  float md = length(p - (moon - 0.5) * ext);
  col += exp(-pow(md / 0.028, 2.0)) * vec3(1.0, 1.0, 0.95) * 1.15;
  col += exp(-pow(md / 0.17, 2.0)) * vec3(0.10, 0.13, 0.15);

  float horizon = 0.44;
  if (f.y < horizon){
    float deep = smoothstep(horizon, 0.0, f.y);
    vec3 water = vec3(0.004, 0.010, 0.018);
    float refl = exp(-pow(abs(f.x - moon.x) / (0.055 + 0.30 * (horizon - f.y)), 2.0));
    float ripple = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(f.y * 260.0 + fbm(vec2(f.x * 7.0, f.y * 26.0 + t * 0.35)) * 7.0), 2.0);
    water += refl * ripple * vec3(0.42, 0.46, 0.48) * deep;
    col = mix(col, water, smoothstep(horizon + 0.004, horizon - 0.004, f.y));
  }

  float treeTop = horizon + 0.010 + treeLine(f.x, 9.0, 0.7) * 0.12;
  float mask = smoothstep(treeTop + 0.003, treeTop - 0.003, f.y)
             * (1.0 - smoothstep(horizon + 0.003, horizon - 0.003, f.y));
  col = mix(col, vec3(0.004, 0.008, 0.008), mask);

  col *= 1.0 - 0.30 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
