// fo-shader
// name: Сутки
// name_en: Day cycle
// order: 90
// preview: background:linear-gradient(180deg, #050a16 0%, #2a3a6a 22%, #e08a4a 48%, #ffd9a0 54%, #4a86c8 78%, #050a16 100%);
//
// Живой фон по местному времени: небо, солнце, луна и звёзды зависят от uDay.
void mainImage(out vec4 fragColor, in vec2 fragCoord){
  vec2 f = foF(fragCoord);
  vec2 p = foP(fragCoord);
  vec2 ext = foExt();
  float t = uTime;

  float h = uDay * 24.0;
  float sun = sin((h - 6.0) / 24.0 * 6.28318);

  vec3 topNight = vec3(0.008, 0.016, 0.038);
  vec3 botNight = vec3(0.028, 0.042, 0.070);
  vec3 topDay   = vec3(0.170, 0.400, 0.680);
  vec3 botDay   = vec3(0.520, 0.700, 0.850);

  float dayMix = smoothstep(-0.12, 0.25, sun);
  vec3 top = mix(topNight, topDay, dayMix);
  vec3 bot = mix(botNight, botDay, dayMix);

  float warm = exp(-pow(sun / 0.16, 2.0));
  top = mix(top, vec3(0.30, 0.20, 0.34), warm * 0.45);
  bot = mix(bot, vec3(0.95, 0.48, 0.22), warm * 0.75);

  vec3 col = mix(bot, top, smoothstep(0.0, 1.0, f.y));

  float dayT = clamp((h - 6.0) / 12.0, 0.0, 1.0);
  vec2 sunPos = vec2(0.16 + 0.68 * dayT, 0.24 + 0.48 * sin(dayT * 3.14159));
  float nightT = (h >= 18.0 ? (h - 18.0) : (h + 6.0)) / 12.0;
  vec2 moonPos = vec2(0.16 + 0.68 * nightT, 0.24 + 0.48 * sin(nightT * 3.14159));

  float sunVis = smoothstep(-0.12, 0.05, sun);
  float moonVis = smoothstep(-0.03, -0.20, sun);

  vec2 sp = (sunPos - 0.5) * ext;
  col += exp(-pow(length(p - sp) / 0.022, 2.0)) * vec3(1.0, 0.94, 0.78) * 1.20 * sunVis;
  col += exp(-pow(length(p - sp) / 0.10, 2.0)) * vec3(0.95, 0.62, 0.30) * 0.22 * sunVis;

  vec2 mp = (moonPos - 0.5) * ext;
  col += exp(-pow(length(p - mp) / 0.020, 2.0)) * vec3(0.95, 0.97, 1.0) * 1.10 * moonVis;
  col += exp(-pow(length(p - mp) / 0.09, 2.0)) * vec3(0.35, 0.42, 0.55) * 0.22 * moonVis;

  float starVis = 1.0 - smoothstep(-0.22, 0.05, sun);
  for (int i = 0; i < 40; i++){
    float fi = float(i);
    vec2 sf = vec2(hash1(fi * 1.37), hash1(fi * 2.71));
    float d = length(p - (sf - 0.5) * ext * 0.96);
    float tw = 0.70 + 0.30 * sin(t * 0.5 + fi);
    col += exp(-pow(d / 0.0014, 2.0)) * tw * starVis * vec3(0.9, 0.95, 1.0) * 0.9;
  }

  float edge = 0.16 + treeLine(f.x, 15.0, 1.6) * 0.45;
  vec3 tree = mix(vec3(0.010, 0.020, 0.016), vec3(0.050, 0.060, 0.045), 1.0 - dayMix);
  col = mix(col, tree, smoothstep(edge + 0.005, edge - 0.005, f.y));

  col *= 1.0 - 0.25 * dot(f - 0.5, f - 0.5);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
