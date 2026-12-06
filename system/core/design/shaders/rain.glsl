// fo-shader
// name: Дождь
// name_en: Rain
// order: 80
// preview: background:repeating-linear-gradient(105deg, rgba(255,255,255,.10) 0 1px, transparent 1px 9px), linear-gradient(180deg, #0b1117 0%, #0e1720 60%, #05090c 100%);
//
// Лёгкий дождь: узкие короткие штрихи, падающие вниз, и несколько капель,
// медленно стекающих по «стеклу» с коротким хвостом.

/* слой мелких капель: каждая — тонкий короткий штрих, падает вниз */
float rainLayer(vec2 f, float t, float cols, float rows, float speed, float len, float slant, float density){
  vec2 q = vec2(f.x * cols + f.y * slant * cols, f.y * rows + t * speed * rows);
  vec2 cell = floor(q);
  vec2 g = fract(q);
  float h = hash21(cell);
  if (h > density) { return 0.0; }
  float rx = 0.18 + 0.64 * hash21(cell + 5.3);
  float thick = 0.11 + 0.07 * hash21(cell + 11.7);
  float l = len * (0.55 + 0.90 * hash21(cell + 9.1));
  float across = smoothstep(thick, 0.0, abs(g.x - rx));
  float along = smoothstep(l, 0.0, abs(g.y - 0.5));
  return across * along * (0.55 + 0.45 * h);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  vec3 col = vec3(0.020, 0.028, 0.038);
  col += vec3(0.012, 0.018, 0.026) * f.y;

  float r = 0.0;
  r += rainLayer(f, t, 150.0, 90.0, 0.85, 0.16, 0.10, 0.20) * 0.32;
  r += rainLayer(f, t * 1.10, 110.0, 64.0, 1.00, 0.20, 0.13, 0.16) * 0.45;
  r += rainLayer(f, t * 0.95, 76.0, 40.0, 1.15, 0.24, 0.16, 0.12) * 0.60;
  col += r * vec3(0.62, 0.70, 0.80) * 0.55;

  for (int i = 0; i < 7; i++){
    float fi = float(i);
    float x = 0.10 + 0.80 * hash1(fi * 3.71);
    float speed = 0.010 + 0.018 * hash1(fi * 5.13);
    float start = hash1(fi * 7.29);
    float y = 1.0 - fract(start + t * speed);
    x += 0.014 * sin(t * 0.25 + fi * 2.0);
    vec2 d = p - (vec2(x, y) - 0.5) * ext;
    float body = exp(-pow(length(d * vec2(1.0, 0.72)) / 0.010, 2.0));
    float rim = max(exp(-pow(length(d * vec2(1.0, 0.72)) / 0.013, 2.0)) - body, 0.0);
    float trail = exp(-pow(abs(d.x) / 0.0035, 2.0)) * smoothstep(0.0, 0.02, d.y) * exp(-d.y * 14.0);
    col += (body * 0.38 + rim * 0.28 + trail * 0.22) * vec3(0.72, 0.80, 0.90);
  }

  col += fbm(vec2(f.x * 2.0 + t * 0.02, f.y * 3.0)) * vec3(0.016, 0.022, 0.028);

  float edge = 0.20 + treeLine(f.x, 11.0, 0.8) * 0.50;
  col = mix(col, vec3(0.010, 0.015, 0.017), smoothstep(edge + 0.004, edge - 0.004, f.y));

  col *= 1.0 - 0.28 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
