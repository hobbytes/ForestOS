/**
 * Forest OS — движок анимированных обоев (WebGL).
 *
 * Сами шейдеры лежат отдельными файлами в system/core/design/shaders/*.glsl.
 * Чтобы добавить свой: положите туда файл, где есть
 *
 *   // fo-shader
 *   // name: Мои обои          (подпись на русском)
 *   // name_en: My wallpaper   (подпись на английском)
 *   // order: 95               (порядок в списке, по желанию)
 *   // preview: background:... (CSS-превью плитки, по желанию)
 *   void mainImage(out vec4 fragColor, in vec2 fragCoord){ ... }
 *
 * и он появится в Параметрах → Обои без правки кода.
 *
 * Внутри mainImage доступны: uTime (сек), uDay (доля суток 0..1), uRes (px),
 * foF() — координаты 0..1, foP() — px от центра по меньшей стороне,
 * foExt() — размеры экрана в единицах foP, а также hash1/hash21/noise/fbm/
 * treeLine из общего прелюда.
 */
(function () {
  'use strict';

  var DIR = 'system/core/design/shaders/';
  /* старые id из сохранённых настроек */
  var LEGACY = { nebula: 'stars', waves: 'forest' };

  var host = null;
  var canvas = null;
  var gl = null;
  var program = null;
  var uniforms = {};
  var buffer = null;
  var mode = '';
  var raf = 0;
  var running = false;
  var startTime = 0;
  var pauseAt = 0;
  var reduced = false;
  var failed = false;
  var loadToken = 0;
  var sourceCache = {};

  var VS = [
    'attribute vec2 aPos;',
    'void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  var PRELUDE = [
    'precision highp float;',
    'uniform vec2 uRes;',
    'uniform float uTime;',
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

    'float treeLine(float x, float seed, float density){',
    '  float x2 = x * density + seed;',
    '  float n = noise(vec2(x2, seed * 1.7));',
    '  float h = 0.025 + 0.045 * n;',
    '  h += 0.085 * pow(abs(sin(x2 * 9.0 + n * 4.0)), 10.0);',
    '  return h;',
    '}',

    'vec2 foF(vec2 fc){ return fc / uRes; }',
    'vec2 foP(vec2 fc){ float u = min(uRes.x, uRes.y); return (fc - 0.5 * uRes) / u; }',
    'vec2 foExt(){ float u = min(uRes.x, uRes.y); return uRes / u; }',

    '#line 1'
  ].join('\n');

  var EPILOGUE = [
    'void main(){',
    '  vec4 c = vec4(0.0);',
    '  mainImage(c, gl_FragCoord.xy);',
    '  gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compile(type, source) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      if (window.console) { console.warn('Forest wallpaper: ' + gl.getShaderInfoLog(sh)); }
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function buildProgram(source) {
    var vs = compile(gl.VERTEX_SHADER, VS);
    var fs = compile(gl.FRAGMENT_SHADER, PRELUDE + '\n' + source + '\n' + EPILOGUE);
    if (!vs || !fs) { return false; }
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (window.console) { console.warn('Forest wallpaper: ' + gl.getProgramInfoLog(program)); }
      return false;
    }
    gl.useProgram(program);
    if (buffer) { gl.deleteBuffer(buffer); }
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    uniforms.res = gl.getUniformLocation(program, 'uRes');
    uniforms.time = gl.getUniformLocation(program, 'uTime');
    uniforms.day = gl.getUniformLocation(program, 'uDay');
    return true;
  }

  function loadSource(id) {
    if (sourceCache[id]) { return Promise.resolve(sourceCache[id]); }
    return fetch(DIR + id + '.glsl', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) { throw new Error('http ' + r.status); }
        return r.text();
      })
      .then(function (text) {
        sourceCache[id] = text;
        return text;
      });
  }

  function applyShader(id) {
    var token = ++loadToken;
    return loadSource(id)
      .then(function (src) {
        if (token !== loadToken) { return; }
        if (!buildProgram(src)) { throw new Error('compile'); }
        failed = false;
        startTime = performance.now();
        start();
      })
      .catch(function (err) {
        if (token !== loadToken) { return; }
        failed = true;
        if (window.console) { console.warn('Forest wallpaper: shader "' + id + '" failed — ' + err.message); }
        if (canvas) { drawStatic2D(); }
      });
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
    var ctx = canvas.getContext('2d');
    if (!ctx) { return; }
    var s = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(window.innerWidth * s));
    canvas.height = Math.max(1, Math.round(window.innerHeight * s));
    var w = canvas.width, h = canvas.height;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 140; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.25 + Math.random() * 0.6).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(x, y, (Math.random() * 1.2 + 0.3) * s, 0, Math.PI * 2);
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
    reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    canvas = document.createElement('canvas');
    canvas.className = 'fo-shader-canvas';
    host.appendChild(canvas);

    try {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' })
        || canvas.getContext('experimental-webgl');
    } catch (e) {
      gl = null;
    }

    if (!gl) {
      failed = true;
      drawStatic2D();
      return;
    }

    applyShader(mode);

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
    if (!next || next === mode) { return; }
    mode = next;
    if (host) { host.setAttribute('data-shader', next); }
    stop();
    if (!canvas || failed || !gl) {
      if (canvas) { destroy(); }
      mount();
      return;
    }
    applyShader(next);
  }

  function destroy() {
    stop();
    if (canvas && canvas.parentNode) { canvas.parentNode.removeChild(canvas); }
    canvas = null;
    gl = null;
    running = false;
    failed = false;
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
    if (!next) { return; }
    var h = ensureHost();
    if (!h) { return; }
    h.setAttribute('data-shader', next);
    hideImage(true);
    if (!canvas) {
      mount();
    } else {
      set(next);
    }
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
      if (reduced && gl && program) { render(startTime); }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
