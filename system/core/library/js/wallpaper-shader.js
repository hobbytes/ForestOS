/**
 * Forest OS — анимированные обои (WebGL).
 *
 * Тематические, спокойные фоны: ночное небо, светлячки, лес в тумане и
 * сияние над лесом. Мало деталей, много воздуха: чёрное небо, белые звёзды,
 * тёплые огоньки, силуэты елей.
 *
 * Координаты считаются от меньшей стороны экрана (p), поэтому на телефоне
 * звёзды и огоньки круглые, а не растянутые.
 *
 * Уважает prefers-reduced-motion (один кадр), пауза при скрытой вкладке,
 * ограничение DPR, запасной вариант на Canvas 2D без WebGL.
 */
(function () {
  'use strict';

  var MODES = { stars: 0, fireflies: 1, forest: 2, aurora: 3 };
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
    'vec3 modeStars(vec2 uv, vec2 p, float t){',
    '  vec3 col = vec3(0.0);',
    '  col += vec3(0.004, 0.006, 0.012) * (0.35 + 0.65 * uv.y);',

    '  for (int i = 0; i < 48; i++){',
    '    float fi = float(i);',
    '    vec2 sp = vec2(hash1(fi * 1.37) - 0.5, (hash1(fi * 2.71) - 0.5) * 0.92);',
    '    sp.x += 0.003 * sin(t * 0.05 + fi);',
    '    float d = length(p - sp);',
    '    float bright = 0.30 + 0.70 * pow(hash1(fi * 4.19), 2.0);',
    '    float r = 0.0016 + 0.0018 * bright;',
    '    float core = exp(-pow(d / r, 2.0));',
    '    float halo = exp(-pow(d / (r * 4.0), 2.0)) * 0.10;',
    '    float tw = 0.80 + 0.20 * sin(t * (0.35 + hash1(fi * 6.7) * 0.7) + fi * 1.3);',
    '    col += (core + halo) * bright * tw * vec3(1.0, 1.0, 1.0);',
    '  }',

    '  float period = 11.0;',
    '  float k = floor(t / period);',
    '  float ph = fract(t / period);',
    '  if (ph < 0.09){',
    '    float seed = hash1(k * 3.3);',
    '    vec2 start = vec2(mix(-0.55, 0.55, seed), mix(0.34, 0.46, hash1(k + 5.0)));',
    '    vec2 dir = normalize(vec2(0.85, -0.5));',
    '    float prog = ph / 0.09;',
    '    vec2 head = start + dir * prog * 0.9;',
    '    vec2 d = p - head;',
    '    float along = dot(d, dir);',
    '    float perp = abs(dot(d, vec2(-dir.y, dir.x)));',
    '    float tail = smoothstep(0.0012, 0.0, perp) * smoothstep(0.11, 0.0, along);',
    '    col += tail * vec3(1.0) * pow(1.0 - prog, 1.6) * 0.9;',
    '  }',
    '  return col;',
    '}',

    /* несколько тёплых огоньков над тёмной травой */
    'vec3 modeFireflies(vec2 uv, vec2 p, float t){',
    '  vec3 col = vec3(0.008, 0.016, 0.011);',
    '  col += smoothstep(0.12, -0.55, p.y) * vec3(0.022, 0.042, 0.028);',

    '  for (int i = 0; i < 15; i++){',
    '    float fi = float(i);',
    '    vec2 base = vec2(hash1(fi * 3.1) - 0.5, (hash1(fi * 5.7) - 0.5) * 0.85);',
    '    float sp = 0.10 + 0.10 * hash1(fi * 7.3);',
    '    vec2 off = vec2(sin(t * sp + fi * 2.1), cos(t * sp * 0.8 + fi * 1.7)) * (0.035 + 0.045 * hash1(fi * 9.1));',
    '    vec2 q = base + off;',
    '    float d = length(p - q);',
    '    float pulse = 0.55 + 0.45 * sin(t * (0.35 + hash1(fi) * 0.45) + fi * 3.0);',
    '    float core = exp(-pow(d / 0.0080, 2.0));',
    '    float halo = exp(-pow(d / 0.030, 2.0)) * 0.45;',
    '    vec3 warm = mix(vec3(1.0, 0.90, 0.55), vec3(0.85, 1.0, 0.60), hash1(fi * 4.4));',
    '    col += (core + halo * pulse) * warm * pulse;',
    '  }',
    '  return col;',
    '}',

    /* силуэт елей: острые верхушки на строке */
    'float treeLine(float x, float seed, float density){',
    '  float x2 = x * density + seed;',
    '  float n = noise(vec2(x2, seed * 1.7));',
    '  float h = 0.050 + 0.120 * n;',
    '  h += 0.050 * pow(abs(sin(x2 * 9.0 + n * 5.0)), 4.0);',
    '  return h;',
    '}',

    'vec3 modeForest(vec2 uv, vec2 p, float t){',
    '  vec3 col = vec3(0.016, 0.026, 0.033);',
    '  col += vec3(0.024, 0.036, 0.042) * (0.30 + 0.70 * uv.y);',

    /* луна за лесом */
    '  vec2 moon = vec2(0.20, 0.24);',
    '  float md = length(p - moon);',
    '  col += exp(-pow(md / 0.030, 2.0)) * vec3(1.00, 1.00, 0.92) * 1.10;',
    '  col += exp(-pow(md / 0.18, 2.0)) * vec3(0.16, 0.20, 0.19);',

    /* туман */
    '  float mist = fbm(vec2(p.x * 1.6 + t * 0.008, p.y * 2.4 - t * 0.004));',
    '  col += mist * vec3(0.10, 0.135, 0.125) * smoothstep(0.42, -0.08, p.y);',

    /* три слоя елей */
    '  for (int l = 0; l < 3; l++){',
    '    float fl = float(l);',
    '    float base = 0.04 - fl * 0.10;',
    '    float h = treeLine(p.x, 3.0 + fl * 11.0, 0.55 + fl * 0.35);',
    '    float edge = base + h;',
    '    float mask = smoothstep(edge + 0.006, edge - 0.006, p.y);',
    '    vec3 tree = mix(vec3(0.050, 0.080, 0.072), vec3(0.004, 0.009, 0.008), fl / 2.0);',
    '    col = mix(col, tree, mask);',
    '  }',

    '  float vig = 1.0 - 0.35 * dot(uv - 0.5, uv - 0.5);',
    '  return col * vig;',
    '}',

    /* мягкие полосы сияния над лесом */
    'vec3 modeAurora(vec2 uv, vec2 p, float t){',
    '  vec3 col = vec3(0.006, 0.011, 0.018);',
    '  col += vec3(0.014, 0.020, 0.028) * (0.25 + 0.75 * uv.y);',

    '  for (int i = 0; i < 3; i++){',
    '    float fi = float(i);',
    '    float x = p.x * (0.9 + fi * 0.25) + t * (0.02 + fi * 0.01) + fi * 3.0;',
    '    float band = sin(x * 1.6 + fbm(vec2(p.x * 1.2 + t * 0.02, fi)) * 2.2);',
    '    float y = 0.06 + fi * 0.08 + band * 0.12;',
    '    float d = abs(p.y - y);',
    '    float glow = exp(-pow(d / (0.075 + fi * 0.03), 2.0));',
    '    vec3 c = mix(vec3(0.10, 0.55, 0.40), vec3(0.18, 0.35, 0.62), fi / 2.0);',
    '    col += c * glow * (0.55 - fi * 0.08);',
    '  }',

    '  for (int i = 0; i < 26; i++){',
    '    float fi = float(i);',
    '    vec2 sp = vec2(hash1(fi * 1.7) - 0.5, (hash1(fi * 3.3) - 0.5) * 0.9);',
    '    float d = length(p - sp);',
    '    float tw = 0.75 + 0.25 * sin(t * 0.5 + fi);',
    '    col += exp(-pow(d / 0.0018, 2.0)) * tw * vec3(0.9, 0.95, 1.0) * 0.85;',
    '  }',

    '  for (int l = 0; l < 2; l++){',
    '    float fl = float(l);',
    '    float edge = 0.0 - fl * 0.09 + treeLine(p.x, 5.0 + fl * 13.0, 0.6 + fl * 0.4);',
    '    float mask = smoothstep(edge + 0.006, edge - 0.006, p.y);',
    '    vec3 tree = mix(vec3(0.020, 0.040, 0.034), vec3(0.003, 0.008, 0.008), fl);',
    '    col = mix(col, tree, mask);',
    '  }',

    '  float vig = 1.0 - 0.32 * dot(uv - 0.5, uv - 0.5);',
    '  return col * vig;',
    '}',

    'void main(){',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;',
    '  float t = uTime;',
    '  vec3 col;',
    '  if (uMode == 0) { col = modeStars(uv, p, t); }',
    '  else if (uMode == 1) { col = modeFireflies(uv, p, t); }',
    '  else if (uMode == 2) { col = modeForest(uv, p, t); }',
    '  else { col = modeAurora(uv, p, t); }',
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

  function render(time) {
    var t = (time - startTime) / 1000;
    if (pauseAt) { t -= (performance.now() - pauseAt) / 1000; }
    gl.uniform2f(uniforms.res, canvas.width, canvas.height);
    gl.uniform1f(uniforms.time, t);
    gl.uniform1i(uniforms.mode, MODES[mode] || 0);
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
  window.FO_WALL = { setShader: setShader, setImage: setImage };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
