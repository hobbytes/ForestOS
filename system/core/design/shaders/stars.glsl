// fo-shader
// name: Ночное небо
// name_en: Starfield
// order: 10
// preview: background:#000; background-image:radial-gradient(1.2px 1.2px at 18% 28%, #fff, transparent), radial-gradient(1px 1px at 62% 44%, #fff, transparent), radial-gradient(1px 1px at 80% 22%, #e9eef7, transparent), radial-gradient(1px 1px at 35% 72%, #dfe6f2, transparent), radial-gradient(1px 1px at 72% 84%, #fff, transparent);
//
// Ночное небо: редкие белые звёзды и падающая звезда.
// Доступно: uTime (секунды), uDay (доля суток 0..1), uRes (размер в px),
// foF(fc) — координаты 0..1, foP(fc) — px от центра по меньшей стороне,
// foExt() — размеры экрана в единицах foP.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.0);
  col += vec3(0.004, 0.006, 0.012) * f.y;

  for (int i = 0; i < 44; i++){
    float fi = float(i);
    vec2 sf = vec2(hash1(fi * 1.37), hash1(fi * 2.71));
    vec2 d = p - (sf - 0.5) * ext * 0.96;
    float bright = 0.30 + 0.70 * pow(hash1(fi * 4.19), 2.0);
    float r = 0.0011 + 0.0017 * bright;
    float core = exp(-pow(length(d) / r, 2.0));
    float halo = exp(-pow(length(d) / (r * 5.0), 2.0)) * 0.10;
    float tw = 0.82 + 0.18 * sin(t * (0.30 + hash1(fi * 6.7) * 0.55) + fi * 1.3);
    col += (core + halo) * bright * tw;
  }

  float period = 12.0;
  float k = floor(t / period);
  float ph = fract(t / period);
  if (ph < 0.07){
    float seed = hash1(k * 3.3);
    vec2 start = vec2(mix(-0.40, 0.40, seed), ext.y * 0.22);
    vec2 dir = normalize(vec2(0.85, -0.5));
    float prog = ph / 0.07;
    vec2 head = start + dir * prog * 0.85;
    vec2 d = p - head;
    float along = dot(d, dir);
    float perp = abs(dot(d, vec2(-dir.y, dir.x)));
    float tail = smoothstep(0.0010, 0.0, perp) * smoothstep(0.10, 0.0, along);
    col += tail * pow(1.0 - prog, 1.6) * 0.9;
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
