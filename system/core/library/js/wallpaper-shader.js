/**
 * Forest OS — анимированные обои (WebGL).
 *
 * Режимы: stars (звёздное небо), nebula (туманность), aurora (сияние).
 * Если WebGL недоступен — статичная звёздная картинка на canvas 2D.
 * Уважает prefers-reduced-motion (рисует один кадр), ставится на паузу,
 * когда вкладка скрыта, и ограничивает DPR, чтобы не греть GPU.
 */
(function () {
  'use strict';

  var MODES = { stars: 0, nebula: 1, aurora: 2, fireflies: 3, waves: 4 };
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
    '  for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; }',
    '  return v;',
    '}',

    'void starsLayer(inout vec3 col, vec2 uv, float t, int layers){',
    '  for (int l = 0; l < 3; l++){',
    '    if (l >= layers) break;',
    '    float fl = float(l);',
    '    float scale = 14.0 + fl * 26.0;',
    '    vec2 p = uv * scale + vec2(t * (0.006 + fl * 0.004), t * 0.002 * (1.0 + fl));',
    '    vec2 id = floor(p);',
    '    vec2 g = fract(p) - 0.5;',
    '    float h = hash21(id + fl * 31.7);',
    '    float h2 = hash21(id + 7.3 + fl);',
    '    if (h > 0.78){',
    '      float tw = 0.55 + 0.45 * sin(t * (0.6 + h2 * 2.4) + h * 40.0);',
    '      float size = 0.06 + 0.1 * h2;',
    '      float s = smoothstep(size, 0.0, length(g)) * tw;',
    '      vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.88, 0.75), h2);',
    '      col += s * tint * (0.35 + 0.65 * fl / 2.0);',
    '    }',
    '  }',
    '}',

    'vec3 modeStars(vec2 uv){',
    '  float t = uTime;',
    '  vec3 col = vec3(0.004, 0.006, 0.016);',
    '  float band = exp(-pow((uv.y - 0.52 + 0.12 * sin(uv.x * 3.1 + 0.6)) * 3.4, 2.0));',
    '  col += band * vec3(0.035, 0.045, 0.09) * (0.55 + 0.45 * fbm(uv * 3.0 + t * 0.01));',
    '  starsLayer(col, uv, t, 3);',

    '  float period = 7.0;',
    '  float k = floor(t / period);',
    '  float ph = fract(t / period);',
    '  if (ph < 0.12){',
    '    float seed = hash1(k);',
    '    vec2 start = vec2(seed, 0.55 + 0.35 * hash1(k + 3.0));',
    '    vec2 dir = normalize(vec2(0.8, -0.45));',
    '    float prog = ph / 0.12;',
    '    vec2 head = start + dir * prog * 0.75;',
    '    vec2 d = uv - head;',
    '    float along = dot(d, dir);',
    '    float perp = abs(dot(d, vec2(-dir.y, dir.x)));',
    '    float streak = smoothstep(0.0015, 0.0, perp) * smoothstep(0.16, 0.0, along);',
    '    col += streak * vec3(0.9, 0.95, 1.0) * (1.0 - prog);',
    '  }',

    '  vec2 q = uv - 0.5;',
    '  col *= 1.0 - 0.55 * dot(q, q);',
    '  return col;',
    '}',

    'vec3 modeNebula(vec2 uv){',
    '  float t = uTime * 0.02;',
    '  vec2 p = uv * 2.2;',
    '  float n1 = fbm(p + vec2(t, -t * 0.7));',
    '  float n2 = fbm(p * 1.7 + vec2(-t * 0.8, t * 1.1) + n1 * 1.5);',
    '  vec3 col = vec3(0.01, 0.012, 0.03);',
    '  col += pow(n2, 2.0) * vec3(0.25, 0.09, 0.45) * 1.6;',
    '  col += pow(n1, 3.0) * vec3(0.05, 0.22, 0.45) * 2.0;',
    '  starsLayer(col, uv, uTime, 2);',
    '  vec2 q = uv - 0.5;',
    '  col *= 1.0 - 0.5 * dot(q, q);',
    '  return col;',
    '}',

    'vec3 modeAurora(vec2 uv){',
    '  float t = uTime * 0.06;',
    '  vec3 col = vec3(0.005, 0.008, 0.02);',
    '  for (int i = 0; i < 4; i++){',
    '    float fi = float(i);',
    '    float y = 0.34 + 0.13 * fi + 0.04 * sin(uv.x * 3.0 + t * (0.6 + fi * 0.2) + fi);',
    '    float d = abs(uv.y - y);',
    '    float w = 0.055 + 0.02 * fi;',
    '    float glow = exp(-pow(d / w, 2.0));',
    '    float curtain = 0.55 + 0.45 * fbm(vec2(uv.x * 6.0 + t * 0.8, fi * 5.0 + t));',
    '    vec3 c = mix(vec3(0.10, 0.90, 0.55), vec3(0.35, 0.25, 0.90), fi / 3.0);',
    '    col += c * glow * curtain * (0.35 - 0.06 * fi);',
    '  }',
    '  starsLayer(col, uv, uTime, 2);',
    '  vec2 q = uv - 0.5;',
    '  col *= 1.0 - 0.5 * dot(q, q);',
    '  return col;',
    '}',

    'vec3 modeFireflies(vec2 uv){',
    '  float t = uTime * 0.5;',
    '  vec3 col = mix(vec3(0.008, 0.022, 0.020), vec3(0.015, 0.045, 0.055), uv.y);',
    '  float fog = fbm(uv * 2.6 + vec2(t * 0.02, 0.0));',
    '  col += fog * vec3(0.02, 0.055, 0.045) * 0.6;',
    '  col += smoothstep(0.45, 1.0, uv.y) * vec3(0.004, 0.02, 0.012);',
    '  for (int i = 0; i < 26; i++){',
    '    float fi = float(i);',
    '    float seed = hash1(fi * 7.13);',
    '    float seed2 = hash1(fi * 3.71 + 11.3);',
    '    vec2 p = vec2(seed, seed2);',
    '    p.x += 0.09 * sin(t * (0.35 + seed2 * 0.4) + fi * 1.7) + 0.03 * sin(t * 0.9 + fi);',
    '    p.y += 0.075 * cos(t * (0.28 + seed * 0.35) + fi * 2.1) + 0.025 * sin(t * 0.6 + fi * 1.3);',
    '    float d = length((uv - p) * vec2(1.55, 1.0));',
    '    float pulse = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(t * (0.9 + seed * 1.6) + fi * 2.3), 2.0);',
    '    float core = exp(-d * d * 1600.0) * pulse;',
    '    float halo = exp(-d * d * 90.0) * 0.30 * pulse;',
    '    vec3 c = mix(vec3(1.0, 0.82, 0.30), vec3(0.65, 1.0, 0.42), hash1(fi * 5.3));',
    '    col += (core + halo) * c;',
    '  }',
    '  vec2 q = uv - 0.5;',
    '  col *= 1.0 - 0.75 * dot(q, q);',
    '  return col;',
    '}',

    'vec3 modeWaves(vec2 uv){',
    '  uv.y = 1.0 - uv.y;',
    '  float t = uTime * 0.25;',
    '  vec3 col = mix(vec3(0.002, 0.006, 0.016), vec3(0.004, 0.012, 0.03), uv.y);',
    '  float moon = exp(-pow(length((uv - vec2(0.72, 0.16)) * vec2(1.0, 1.3)) / 0.05, 2.0));',
    '  col += moon * vec3(0.9, 0.93, 1.0) * 0.9;',
    '  for (int i = 0; i < 7; i++){',
    '    float fi = float(i);',
    '    float y = 0.36 + fi * 0.09;',
    '    float wob = 0.025 * sin(uv.x * (5.0 + fi) + t * (0.7 + fi * 0.1) + fi * 1.7)',
    '              + 0.018 * fbm(vec2(uv.x * 3.0 + t * 0.15, fi * 3.1));',
    '    float d = abs(uv.y - (y + wob));',
    '    float w = 0.012 + fi * 0.006;',
    '    float line = exp(-pow(d / w, 2.0));',
    '    float fade = smoothstep(0.30, 1.0, uv.y);',
    '    col += line * vec3(0.10, 0.28, 0.45) * (0.75 - fi * 0.06) * fade;',
    '  }',
    '  float path = exp(-pow(abs(uv.x - 0.72) / (0.05 + 0.25 * uv.y), 2.0));',
    '  float shimmer = pow(0.5 + 0.5 * sin(uv.y * 120.0 + t * 3.0 + fbm(uv * 6.0) * 6.0), 6.0);',
    '  col += path * shimmer * vec3(0.35, 0.45, 0.6) * smoothstep(0.32, 0.9, uv.y) * 0.8;',
    '  for (int i = 0; i < 40; i++){',
    '    float si = float(i);',
    '    vec2 sp = vec2(hash1(si * 2.7), 0.04 + 0.36 * hash1(si * 4.1));',
    '    float d = length((uv - sp) * vec2(1.6, 1.0));',
    '    float tw = 0.6 + 0.4 * sin(uTime * (0.8 + hash1(si * 9.1)) + si);',
    '    col += exp(-d * d * 5000.0) * tw * vec3(0.8, 0.9, 1.0) * 0.9;',
    '  }',
    '  vec2 q = uv - 0.5;',
    '  col *= 1.0 - 0.6 * dot(q, q);',
    '  return col;',
    '}',

    'void main(){',
    '  vec2 uv = gl_FragCoord.xy / uRes;',
    '  vec3 col;',
    '  if (uMode == 0) { col = modeStars(uv); }',
    '  else if (uMode == 1) { col = modeNebula(uv); }',
    '  else if (uMode == 2) { col = modeAurora(uv); }',
    '  else if (uMode == 3) { col = modeFireflies(uv); }',
    '  else { col = modeWaves(uv); }',
    '  float grain = hash21(gl_FragCoord.xy + fract(uTime) * 0.37) - 0.5;',
    '  col += grain * 0.012;',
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
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#04060d');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 700; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      var r = Math.random() * 1.4 + 0.2;
      var a = Math.random() * 0.8 + 0.2;
      ctx.fillStyle = 'rgba(220,232,255,' + a.toFixed(2) + ')';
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
