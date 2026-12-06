/**
 * Forest OS — анимированные обои (WebGL).
 *
 * Тематические спокойные фоны: ночное небо, светлячки, лес в тумане и
 * сияние над лесом.
 *
 * Система координат:
 *   f   — 0..1 по экрану (x слева направо, y снизу вверх): раскладка;
 *   p   — пиксели, нормированные на МЕНЬШУЮ сторону: круглые формы,
 *         одинаковый размер деталей на телефоне и на мониторе;
 *   ext — полные размеры экрана в единицах p (ext = uRes / min(uRes)).
 * Поэтому на телефоне картинка не растягивается и не «раздувается».
 */
(function () {
  'use strict';

  var MODES = { stars: 0, fireflies: 1, forest: 2, aurora: 3, lake: 4, snow: 5, mist: 6, rain: 7, daylight: 8 };
  /* старые id из сохранённых настроек */
  var LEGACY = { nebula: 'stars', waves: 'forest' };

  var host = null;
  var canvas = null;
  var gl = null;
  var program = null;
  var uniforms = {};
  var buffer = null;
  var mode = 'stars';
  var raf = 0;
  var running = false;
  var startTime = 0;
  var pauseAt = 0;
  var reduced = false;
  var failed = false;

  var VS = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  var FS = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
    'uniform int uMode;',
    'uniform float uDay;',

    'float hash21(vec2 p){',
    '  p = fract(p * vec2(443.897, 441.423));',
    '  p += dot(p, p.yx + 19.19);',
    '  return fract((p.x + p.y) * p.x);',
    '}',

    'float hash1(float n){ return fract(sin(n * 12.9898) * 43758.5453123); }',

    'float noise(vec2 p){',
    '  vec2 i = floor(p), f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),',
    '             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',

    'float fbm(vec2 p){',
    '  float v = 0.0, a = 0.5;',
    '  for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 7.3; a *= 0.5; }',
    '  return v;',
    '}',

    /* редкие белые звёзды и падающая звезда */
    'vec3 modeStars(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.0);',
    '  col += vec3(0.004, 0.006, 0.012) * f.y;',

    '  for (int i = 0; i < 60; i++){',
    '    float fi = float(i);',
    '    vec2 sf = vec2(hash1(fi * 1.37), hash1(fi * 2.71));',
    '    vec2 d = p - (sf - 0.5) * ext * 0.96;',
    '    float bright = 0.30 + 0.70 * pow(hash1(fi * 4.19), 2.0);',
    '    float r = 0.0011 + 0.0017 * bright;',
    '    float core = exp(-pow(length(d) / r, 2.0));',
    '    float halo = exp(-pow(length(d) / (r * 5.0), 2.0)) * 0.10;',
    '    float tw = 0.82 + 0.18 * sin(t * (0.30 + hash1(fi * 6.7) * 0.55) + fi * 1.3);',
    '    col += (core + halo) * bright * tw;',
    '  }',

    '  float period = 12.0;',
    '  float k = floor(t / period);',
    '  float ph = fract(t / period);',
    '  if (ph < 0.07){',
    '    float seed = hash1(k * 3.3);',
    '    vec2 start = vec2(mix(-0.40, 0.40, seed), ext.y * 0.22);',
    '    vec2 dir = normalize(vec2(0.85, -0.5));',
    '    float prog = ph / 0.07;',
    '    vec2 head = start + dir * prog * 0.85;',
    '    vec2 d = p - head;',
    '    float along = dot(d, dir);',
    '    float perp = abs(dot(d, vec2(-dir.y, dir.x)));',
    '    float tail = smoothstep(0.0010, 0.0, perp) * smoothstep(0.10, 0.0, along);',
    '    col += tail * pow(1.0 - prog, 1.6) * 0.9;',
    '  }',
    '  return col;',
    '}',

    /* несколько тёплых огоньков */
    'vec3 modeFireflies(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.006, 0.012, 0.009);',
    '  col += smoothstep(0.35, 0.0, f.y) * vec3(0.016, 0.030, 0.020);',

    '  for (int i = 0; i < 14; i++){',
    '    float fi = float(i);',
    '    vec2 base = (vec2(hash1(fi * 3.1), hash1(fi * 5.7)) - 0.5) * ext * 0.90;',
    '    float sp = 0.10 + 0.10 * hash1(fi * 7.3);',
    '    vec2 off = vec2(sin(t * sp + fi * 2.1), cos(t * sp * 0.8 + fi * 1.7)) * (0.012 + 0.020 * hash1(fi * 9.1));',
    '    vec2 q = base + off;',
    '    float d = length(p - q);',
    '    float pulse = 0.55 + 0.45 * sin(t * (0.35 + hash1(fi) * 0.45) + fi * 3.0);',
    '    float core = exp(-pow(d / 0.0042, 2.0));',
    '    float halo = exp(-pow(d / 0.018, 2.0)) * 0.30;',
    '    vec3 warm = mix(vec3(1.0, 0.90, 0.55), vec3(0.85, 1.0, 0.60), hash1(fi * 4.4));',
    '    col += (core + halo * pulse) * warm * pulse;',
    '  }',
    '  return col;',
    '}',

    /* силуэт елей: верхушки в долях высоты */
    'float treeLine(float x, float seed, float density){',
    '  float x2 = x * density + seed;',
    '  float n = noise(vec2(x2, seed * 1.7));',
    '  float h = 0.025 + 0.045 * n;',
    '  h += 0.085 * pow(abs(sin(x2 * 9.0 + n * 4.0)), 10.0);',
    '  return h;',
    '}',

    'vec3 modeForest(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.020, 0.030, 0.038);',
    '  col += vec3(0.016, 0.024, 0.028) * f.y;',

    /* луна */
    '  vec2 moon = vec2(0.24, 0.76);',
    '  vec2 mp = (moon - 0.5) * ext;',
    '  float md = length(p - mp);',
    '  col += exp(-pow(md / 0.030, 2.0)) * vec3(1.0, 1.0, 0.94) * 1.15;',
    '  col += exp(-pow(md / 0.16, 2.0)) * vec3(0.14, 0.18, 0.17);',

    /* туман у горизонта */
    '  float mist = fbm(vec2(f.x * 3.0 + t * 0.010, f.y * 5.0 - t * 0.004));',
    '  col += mist * vec3(0.075, 0.10, 0.095) * smoothstep(0.58, 0.30, f.y);',

    /* три слоя елей у нижней кромки */
    '  for (int l = 0; l < 3; l++){',
    '    float fl = float(l);',
    '    float base = 0.30 - fl * 0.055;',
    '    float edge = base + treeLine(f.x, 3.0 + fl * 11.0, 0.9 + fl * 0.6);',
    '    float mask = smoothstep(edge + 0.004, edge - 0.004, f.y);',
    '    vec3 tree = mix(vec3(0.045, 0.072, 0.066), vec3(0.004, 0.010, 0.009), fl / 2.0);',
    '    col = mix(col, tree, mask);',
    '  }',

    '  float vig = 1.0 - 0.32 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    /* мягкие полосы сияния над лесом */
    'vec3 modeAurora(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.006, 0.011, 0.018);',
    '  col += vec3(0.012, 0.018, 0.024) * f.y;',

    '  for (int i = 0; i < 2; i++){',
    '    float fi = float(i);',
    '    float band = sin(f.x * (2.2 + fi * 0.8) + fbm(vec2(f.x * 1.6 + t * 0.02, fi)) * 2.0 + t * 0.04);',
    '    float y = 0.50 + fi * 0.11 + band * 0.03;',
    '    float d = abs(f.y - y);',
    '    float glow = exp(-pow(d / (0.055 + fi * 0.02), 2.0));',
    '    float curtain = 0.25 + 0.75 * fbm(vec2(f.x * 16.0 + t * 0.18, fi * 4.0 + t * 0.04));',
    '    vec3 c = mix(vec3(0.10, 0.62, 0.44), vec3(0.16, 0.42, 0.64), fi);',
    '    col += c * glow * curtain * (0.55 - fi * 0.18);',
    '  }',

    '  for (int i = 0; i < 24; i++){',
    '    float fi = float(i);',
    '    vec2 sf = vec2(hash1(fi * 1.7), hash1(fi * 3.3));',
    '    float d = length(p - (sf - 0.5) * ext * 0.96);',
    '    float tw = 0.75 + 0.25 * sin(t * 0.5 + fi);',
    '    col += exp(-pow(d / 0.0014, 2.0)) * tw * vec3(0.9, 0.95, 1.0) * 0.8;',
    '  }',

    '  for (int l = 0; l < 2; l++){',
    '    float fl = float(l);',
    '    float edge = 0.30 - fl * 0.06 + treeLine(f.x, 5.0 + fl * 13.0, 0.9 + fl * 0.7);',
    '    float mask = smoothstep(edge + 0.004, edge - 0.004, f.y);',
    '    vec3 tree = mix(vec3(0.020, 0.040, 0.034), vec3(0.003, 0.008, 0.008), fl);',
    '    col = mix(col, tree, mask);',
    '  }',

    '  float vig = 1.0 - 0.30 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    /* луна над водой: отражение, рябь, тёмный берег */
    'vec3 modeLake(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.014, 0.020, 0.028);',
    '  col += vec3(0.012, 0.018, 0.024) * f.y;',

    '  vec2 moon = vec2(0.64, 0.74);',
    '  vec2 mp = (moon - 0.5) * ext;',
    '  float md = length(p - mp);',
    '  col += exp(-pow(md / 0.028, 2.0)) * vec3(1.0, 1.0, 0.95) * 1.15;',
    '  col += exp(-pow(md / 0.17, 2.0)) * vec3(0.10, 0.13, 0.15);',

    '  float horizon = 0.44;',
    '  if (f.y < horizon){',
    '    float deep = smoothstep(horizon, 0.0, f.y);',
    '    vec3 water = vec3(0.004, 0.010, 0.018);',
    '    float refl = exp(-pow(abs(f.x - moon.x) / (0.055 + 0.30 * (horizon - f.y)), 2.0));',
    '    float ripple = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(f.y * 260.0 + fbm(vec2(f.x * 7.0, f.y * 26.0 + t * 0.35)) * 7.0), 2.0);',
    '    water += refl * ripple * vec3(0.42, 0.46, 0.48) * deep;',
    '    col = mix(col, water, smoothstep(horizon + 0.004, horizon - 0.004, f.y));',
    '  } else {',
    '    float d = f.y - horizon;',
    '    col *= 1.0 - 0.25 * exp(-d * 40.0);',
    '  }',

    /* тёмная кромка леса на берегу */
    '  float treeTop = horizon + 0.010 + treeLine(f.x, 9.0, 0.7) * 0.12;',
    '  float mask = smoothstep(treeTop + 0.003, treeTop - 0.003, f.y) * (1.0 - smoothstep(horizon + 0.003, horizon - 0.003, f.y));',
    '  col = mix(col, vec3(0.004, 0.008, 0.008), mask);',

    '  float vig = 1.0 - 0.30 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    /* первый снег: редкие медленные снежинки над елями */
    'vec3 modeSnow(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.014, 0.020, 0.030);',
    '  col += vec3(0.018, 0.024, 0.034) * f.y;',

    '  for (int i = 0; i < 60; i++){',
    '    float fi = float(i);',
    '    float speed = 0.008 + 0.018 * hash1(fi * 5.11);',
    '    float fy = fract(hash1(fi * 2.37) + t * speed);',
    '    float fx = fract(hash1(fi * 7.9) + 0.012 * sin(t * 0.6 + fi * 1.7));',
    '    vec2 d = p - (vec2(fx, fy) - 0.5) * ext;',
    '    float r = 0.0018 + 0.0018 * hash1(fi * 3.3);',
    '    float tw = 0.55 + 0.45 * sin(t * 0.9 + fi * 2.1);',
    '    col += exp(-pow(length(d) / r, 2.0)) * 0.55 * tw * vec3(0.92, 0.96, 1.0);',
    '  }',

    '  for (int l = 0; l < 2; l++){',
    '    float fl = float(l);',
    '    float edge = 0.22 - fl * 0.06 + treeLine(f.x, 7.0 + fl * 9.0, 0.8 + fl * 0.6) * 0.9;',
    '    float mask = smoothstep(edge + 0.004, edge - 0.004, f.y);',
    '    vec3 tree = mix(vec3(0.022, 0.032, 0.042), vec3(0.006, 0.010, 0.014), fl);',
    '    col = mix(col, tree, mask);',
    '  }',

    '  float vig = 1.0 - 0.30 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    /* туман: мягкие слои дымки над едва различимым лесом */
    'vec3 modeMist(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.055, 0.060, 0.062);',
    '  col += vec3(0.030, 0.034, 0.036) * f.y;',

    '  vec2 moon = vec2(0.72, 0.72);',
    '  float md = length(p - (moon - 0.5) * ext);',
    '  col += exp(-pow(md / 0.16, 2.0)) * vec3(0.085, 0.095, 0.092);',
    '  float far = 0.30 + treeLine(f.x, 13.0, 0.55) * 0.50;',
    '  col = mix(col, vec3(0.032, 0.038, 0.038), smoothstep(far + 0.005, far - 0.005, f.y));',

    '  for (int i = 0; i < 4; i++){',
    '    float fi = float(i);',
    '    float y = 0.26 + fi * 0.135;',
    '    float n = fbm(vec2(f.x * 3.2 + t * (0.014 + fi * 0.004), f.y * 1.8 + fi * 2.3));',
    '    float band = exp(-pow((f.y - y - (n - 0.5) * 0.20) / (0.075 + fi * 0.025), 2.0));',
    '    col = mix(col, vec3(0.175, 0.190, 0.188), band * (0.55 - fi * 0.07));',
    '  }',

    '  float edge = 0.18 + treeLine(f.x, 3.0, 0.7) * 0.60;',
    '  col = mix(col, vec3(0.020, 0.026, 0.026), smoothstep(edge + 0.006, edge - 0.006, f.y));',

    '  float vig = 1.0 - 0.22 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    /* дождь: мелкие тонкие штрихи в мелкой сетке, три слоя по глубине */
    'float rainLayer(vec2 f, float t, float cols, float rows, float speed, float len, float slant, float density){',
    '  vec2 q = vec2(f.x * cols + f.y * slant * cols, f.y * rows - t * speed * rows);',
    '  vec2 cell = floor(q);',
    '  vec2 g = fract(q);',
    '  float h = hash21(cell);',
    '  if (h > density) { return 0.0; }',
    '  float rx = 0.18 + 0.64 * hash21(cell + 5.3);',
    '  float thick = 0.12 + 0.08 * hash21(cell + 11.7);',
    '  float across = smoothstep(thick, 0.0, abs(g.x - rx));',
    '  float l = len * (0.55 + 0.90 * hash21(cell + 9.1));',
    '  float along = smoothstep(l, 0.0, abs(g.y - 0.5));',
    '  return across * along * (0.55 + 0.45 * h);',
    '}',

    'vec3 modeRain(vec2 f, vec2 p, vec2 ext, float t){',
    '  vec3 col = vec3(0.020, 0.028, 0.038);',
    '  col += vec3(0.012, 0.018, 0.026) * f.y;',

    '  float r = 0.0;',
    '  r += rainLayer(f, t, 150.0, 90.0, 1.10, 0.22, 0.10, 0.18) * 0.35;',
    '  r += rainLayer(f, t * 1.12, 110.0, 64.0, 1.25, 0.26, 0.13, 0.15) * 0.55;',
    '  r += rainLayer(f, t * 0.95, 76.0, 40.0, 1.45, 0.30, 0.16, 0.12) * 0.75;',
    '  col += r * vec3(0.62, 0.70, 0.80) * 0.60;',

    '  col += fbm(vec2(f.x * 2.0 + t * 0.02, f.y * 3.0)) * vec3(0.018, 0.026, 0.032);',

    '  float edge = 0.20 + treeLine(f.x, 11.0, 0.8) * 0.50;',
    '  col = mix(col, vec3(0.010, 0.015, 0.017), smoothstep(edge + 0.004, edge - 0.004, f.y));',

    '  float vig = 1.0 - 0.28 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    /* сутки: небо, солнце и луна зависят от местного времени (uDay) */
    'vec3 modeDaylight(vec2 f, vec2 p, vec2 ext, float t){',
    '  float h = uDay * 24.0;',
    '  float sun = sin((h - 6.0) / 24.0 * 6.28318);',

    '  vec3 topNight = vec3(0.008, 0.016, 0.038);',
    '  vec3 botNight = vec3(0.028, 0.042, 0.070);',
    '  vec3 topDay   = vec3(0.170, 0.400, 0.680);',
    '  vec3 botDay   = vec3(0.520, 0.700, 0.850);',

    '  float dayMix = smoothstep(-0.12, 0.25, sun);',
    '  vec3 top = mix(topNight, topDay, dayMix);',
    '  vec3 bot = mix(botNight, botDay, dayMix);',

    '  float warm = exp(-pow(sun / 0.16, 2.0));',
    '  top = mix(top, vec3(0.30, 0.20, 0.34), warm * 0.45);',
    '  bot = mix(bot, vec3(0.95, 0.48, 0.22), warm * 0.75);',

    '  vec3 col = mix(bot, top, smoothstep(0.0, 1.0, f.y));',

    '  float dayT = clamp((h - 6.0) / 12.0, 0.0, 1.0);',
    '  vec2 sunPos = vec2(0.16 + 0.68 * dayT, 0.24 + 0.48 * sin(dayT * 3.14159));',
    '  float nightT = (h >= 18.0 ? (h - 18.0) : (h + 6.0)) / 12.0;',
    '  vec2 moonPos = vec2(0.16 + 0.68 * nightT, 0.24 + 0.48 * sin(nightT * 3.14159));',

    '  float sunVis = smoothstep(-0.12, 0.05, sun);',
    '  float moonVis = smoothstep(-0.03, -0.20, sun);',

    '  vec2 sp = (sunPos - 0.5) * ext;',
    '  col += exp(-pow(length(p - sp) / 0.022, 2.0)) * vec3(1.0, 0.94, 0.78) * 1.20 * sunVis;',
    '  col += exp(-pow(length(p - sp) / 0.10, 2.0)) * vec3(0.95, 0.62, 0.30) * 0.22 * sunVis;',

    '  vec2 mp = (moonPos - 0.5) * ext;',
    '  col += exp(-pow(length(p - mp) / 0.020, 2.0)) * vec3(0.95, 0.97, 1.0) * 1.10 * moonVis;',
    '  col += exp(-pow(length(p - mp) / 0.09, 2.0)) * vec3(0.35, 0.42, 0.55) * 0.22 * moonVis;',

    '  float starVis = 1.0 - smoothstep(-0.22, 0.05, sun);',
    '  for (int i = 0; i < 40; i++){',
    '    float fi = float(i);',
    '    vec2 sf = vec2(hash1(fi * 1.37), hash1(fi * 2.71));',
    '    float d = length(p - (sf - 0.5) * ext * 0.96);',
    '    float tw = 0.70 + 0.30 * sin(t * 0.5 + fi);',
    '    col += exp(-pow(d / 0.0014, 2.0)) * tw * starVis * vec3(0.9, 0.95, 1.0) * 0.9;',
    '  }',

    '  float edge = 0.16 + treeLine(f.x, 15.0, 1.6) * 0.45;',
    '  vec3 tree = mix(vec3(0.010, 0.020, 0.016), vec3(0.050, 0.060, 0.045), 1.0 - dayMix);',
    '  col = mix(col, tree, smoothstep(edge + 0.005, edge - 0.005, f.y));',

    '  float vig = 1.0 - 0.25 * dot(f - 0.5, f - 0.5);',
    '  return col * vig;',
    '}',

    'void main(){',
    '  vec2 f = gl_FragCoord.xy / uRes;',
    '  float unit = min(uRes.x, uRes.y);',
    '  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / unit;',
    '  vec2 ext = uRes / unit;',
    '  float t = uTime;',
    '  vec3 col;',
    '  if (uMode == 0) { col = modeStars(f, p, ext, t); }',
    '  else if (uMode == 1) { col = modeFireflies(f, p, ext, t); }',
    '  else if (uMode == 2) { col = modeForest(f, p, ext, t); }',
    '  else if (uMode == 3) { col = modeAurora(f, p, ext, t); }',
    '  else if (uMode == 4) { col = modeLake(f, p, ext, t); }',
    '  else if (uMode == 5) { col = modeSnow(f, p, ext, t); }',
    '  else if (uMode == 6) { col = modeMist(f, p, ext, t); }',
    '  else if (uMode == 7) { col = modeRain(f, p, ext, t); }',
    '  else { col = modeDaylight(f, p, ext, t); }',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compile(type, source) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function initGL() {
    var vs = compile(gl.VERTEX_SHADER, VS);
    var fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) { return false; }
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { return false; }
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    uniforms.res = gl.getUniformLocation(program, 'uRes');
    uniforms.time = gl.getUniformLocation(program, 'uTime');
    uniforms.mode = gl.getUniformLocation(program, 'uMode');
    uniforms.day = gl.getUniformLocation(program, 'uDay');
    return true;
  }

  function dpr() {
    var d = window.devicePixelRatio || 1;
    var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return Math.min(d, mobile ? 1.25 : 1.5);
  }

  function resize() {
    if (!canvas) { return; }
    var s = dpr();
    var w = Math.max(1, Math.round(window.innerWidth * s));
    var h = Math.max(1, Math.round(window.innerHeight * s));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (gl) { gl.viewport(0, 0, w, h); }
  }

  function drawStatic2D() {
    var s = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(window.innerWidth * s));
    canvas.height = Math.max(1, Math.round(window.innerHeight * s));
    var ctx = canvas.getContext('2d');
    if (!ctx) { return; }
    var w = canvas.width, h = canvas.height;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 140; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      var r = Math.random() * 1.2 + 0.3;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + Math.random() * 0.6).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  var dayCache = { at: 0, v: 0 };

  /* доля суток 0..1: локальное время устройства, либо data-hour для превью */
  function dayFraction() {
    var attr = host ? host.getAttribute('data-hour') : null;
    if (attr !== null && attr !== '') {
      var forced = parseFloat(attr);
      if (!isNaN(forced)) { return (((forced % 24) + 24) % 24) / 24; }
    }
    var now = Date.now();
    if (now - dayCache.at < 5000) { return dayCache.v; }
    var d = new Date();
    dayCache.at = now;
    dayCache.v = (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400;
    return dayCache.v;
  }

  function render(time) {
    var t = (time - startTime) / 1000;
    if (pauseAt) { t -= (performance.now() - pauseAt) / 1000; }
    gl.uniform2f(uniforms.res, canvas.width, canvas.height);
    gl.uniform1f(uniforms.time, t);
    gl.uniform1i(uniforms.mode, MODES[mode] || 0);
    gl.uniform1f(uniforms.day, dayFraction());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now) {
    if (!running) { return; }
    render(now);
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running || failed) { return; }
    resize();
    if (reduced) { render(startTime); return; }
    running = true;
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function mount() {
    host = document.getElementById('fo-shader-bg');
    if (!host || canvas) { return; }
    mode = host.getAttribute('data-shader') || 'stars';
    if (LEGACY[mode]) { mode = LEGACY[mode]; }
    if (!(mode in MODES)) { mode = 'stars'; }
    reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    canvas = document.createElement('canvas');
    canvas.className = 'fo-shader-canvas';
    host.appendChild(canvas);

    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' })
        || canvas.getContext('experimental-webgl');
      if (!gl || !initGL()) { failed = true; }
    } catch (e) {
      failed = true;
    }

    if (failed) {
      drawStatic2D();
      return;
    }

    startTime = performance.now();
    start();

    window.addEventListener('resize', function () {
      clearTimeout(mount._rz);
      mount._rz = setTimeout(function () {
        resize();
        if (reduced) { render(startTime); }
      }, 150);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stop();
        pauseAt = performance.now();
      } else if (pauseAt) {
        startTime += performance.now() - pauseAt;
        pauseAt = 0;
        start();
      }
    });

    window.addEventListener('pagehide', stop);
  }

  function set(next) {
    if (LEGACY[next]) { next = LEGACY[next]; }
    if (!(next in MODES)) { return; }
    mode = next;
    if (host) { host.setAttribute('data-shader', next); }
    if (!canvas) { mount(); return; }
    if (reduced && gl) { render(startTime); }
  }

  function destroy() {
    stop();
    if (canvas && canvas.parentNode) { canvas.parentNode.removeChild(canvas); }
    canvas = null;
    gl = null;
    running = false;
  }

  function ensureHost() {
    var c = document.getElementById('background-container');
    if (!c) { return null; }
    var h = document.getElementById('fo-shader-bg');
    if (!h) {
      h = document.createElement('div');
      h.id = 'fo-shader-bg';
      c.appendChild(h);
    }
    return h;
  }

  function hideImage(hide) {
    var img = document.getElementById('background-wall');
    if (img) { img.style.display = hide ? 'none' : ''; }
  }

  function setImage(src) {
    destroy();
    var h = document.getElementById('fo-shader-bg');
    if (h && h.parentNode) { h.parentNode.removeChild(h); }
    var c = document.getElementById('background-container');
    if (!c) { return; }
    var img = document.getElementById('background-wall');
    if (!img) {
      img = document.createElement('img');
      img.id = 'background-wall';
      img.setAttribute('draggable', 'false');
      img.style.cssText = 'position:absolute; z-index:-99999; width:100%; height:100%; object-fit:cover; user-select:none;';
      c.appendChild(img);
    }
    img.style.display = '';
    img.src = src || 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
  }

  function setShader(next) {
    if (LEGACY[next]) { next = LEGACY[next]; }
    if (!(next in MODES)) { return; }
    mode = next;
    var h = ensureHost();
    if (!h) { return; }
    h.setAttribute('data-shader', next);
    hideImage(true);
    mount();
    set(next);
  }

  window.FO_WALL_SHADER = { mount: mount, set: set, stop: stop, destroy: destroy };
  window.FO_WALL = {
    setShader: setShader,
    setImage: setImage,
    /* h = 0..24 чтобы посмотреть «сутки» в нужный час, null — вернуть реальное время */
    setHour: function (h) {
      var el = document.getElementById('fo-shader-bg');
      if (!el) { return; }
      if (h === null || h === undefined) { el.removeAttribute('data-hour'); }
      else { el.setAttribute('data-hour', String(h)); }
      if (reduced && gl) { render(startTime); }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
