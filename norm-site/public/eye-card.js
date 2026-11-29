// Norm by Azastorm — живой «цифровой глаз» в карточке на главной.
// Тот же шейдер, что в 3D-заставке (eye-shader.js), только без портала: золотая матрица, кольца сканера, цифры.
// Под холстом лежит неподвижный кадр (/img/eye-digital.jpg) — он виден, пока нет WebGL2 или глаз ещё грузится.
import { EYE_FS } from '/eye-shader.js';

const PHOTO = '/space/eye-photo.jpg?v=1';
const IMG_W = 774, IMG_H = 1080, PUP_X = 326, PUP_Y = 674, IRIS = 109;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

const card = document.querySelector('.eye-card');
if (card) init(card);

function init(card) {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const debug = /[?&]eyetest/.test(location.search);
  const canvas = document.createElement('canvas');
  canvas.className = 'eye-gl'; canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: debug, powerPreference: 'low-power' });
  if (!gl) return;

  // ---- шейдеры ----
  const VS = '#version 300 es\nin vec2 aPos;\nvoid main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';
  const FS = '#version 300 es\nprecision highp float;\nprecision highp int;\nlayout(location = 0) out highp vec4 pc_fragColor;\n#define gl_FragColor pc_fragColor\n#define texture2D texture\n' + EYE_FS;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS);
  const prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('Глаз на главной: шейдер не собрался', gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
    return;
  }
  gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);   // один треугольник на весь холст
  const aPos = gl.getAttribLocation(prog, 'aPos'); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ['uRes', 'uLook', 'uImg', 'uPup', 'uTime', 'uZoom', 'uK', 'uEyePx', 'uIris', 'uDil', 'uBlink', 'uEnergy', 'uAlpha', 'uOpen', 'uShift', 'uHas', 'uBoot', 'uGlyph', 'uPhoto']
    .forEach(n => { U[n] = gl.getUniformLocation(prog, n); });
  gl.uniform2f(U.uImg, IMG_W, IMG_H); gl.uniform2f(U.uPup, PUP_X, PUP_Y); gl.uniform1f(U.uIris, IRIS);
  gl.uniform1f(U.uDil, 0); gl.uniform1f(U.uOpen, 0); gl.uniform1f(U.uShift, 0); gl.uniform1f(U.uAlpha, 1);
  gl.uniform1f(U.uGlyph, 12); gl.uniform1f(U.uHas, 0); gl.uniform1i(U.uPhoto, 0);

  // ---- фото глаза ----
  let hasPhoto = false;
  const img = new Image();
  img.onload = () => {
    if (lost) return;
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);   // как в заставке (three.js): фото без пересчёта цвета
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1f(U.uHas, 1); hasPhoto = true;
    kick();
  };
  img.onerror = () => { card.classList.remove('gl-on'); };
  img.src = PHOTO;
  card.classList.add('gl-on');   // неподвижный кадр прячется — глаз появится «живым»

  // ---- размеры ----
  let W = 0, H = 0;
  const fit = () => {
    const r = card.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h; gl.viewport(0, 0, W, H);
    // радужка ≈ 46% высоты карточки: помещаются весь глаз, кольца и цифры
    const K = 2 * IRIS / 0.46;
    gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uK, K); gl.uniform1f(U.uEyePx, 2 * IRIS / K * H);
    if (reduce || !running) kick();
  };

  // ---- курсор: глаз следит, при движении зрачок сужается, при наведении — чуть приближает ----
  let mx = 0, my = 0, gx = 0, gy = 0, energy = 0, lastMove = -9, sacX = 0, sacY = 0, sacAt = 1.5, hover = 0, hoverT = 0, px = null, py = null;
  window.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect(); if (!r.width) return;
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), s = Math.max(r.width, 260) * 1.3;
    mx = clamp(dx / s, -1, 1); my = clamp(dy / s, -1, 1); lastMove = time;
    if (px !== null) energy = Math.min(1, energy + Math.hypot(e.clientX - px, e.clientY - py) / 700);
    px = e.clientX; py = e.clientY;
  }, { passive: true });
  card.addEventListener('pointerenter', () => { hoverT = 1; });
  card.addEventListener('pointerleave', () => { hoverT = 0; });

  // ---- кадр ----
  let time = 0, last = 0, raf = 0, running = false, visible = true, lost = false, shown = false;
  let blinkAt = 3 + Math.random() * 3, blinkT = -1;
  const draw = () => {
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uZoom, 1 + hover * 0.12);
    gl.uniform2f(U.uLook, clamp(gx, -1, 1), -clamp(gy, -1, 1));
    gl.uniform1f(U.uEnergy, energy);
    gl.uniform1f(U.uBoot, reduce ? 1 : sstep(0.7, 2.2, time));
    // сначала глаз открывается из щели, потом иногда моргает: «шторка» сходится к золотой линии и раскрывается
    const open = time < 1.2 ? 1 - sstep(0.15, 1.15, time) : 0;
    gl.uniform1f(U.uBlink, Math.max(open, blinkT < 0 ? 0 : Math.pow(Math.sin(Math.PI * clamp(blinkT / 0.34)), 0.7)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (hasPhoto && !shown) { shown = true; canvas.classList.add('on'); }
  };
  const update = dt => {
    time += dt;
    if (time > sacAt) { sacX = (Math.random() - 0.5) * 0.9; sacY = (Math.random() - 0.5) * 0.7; sacAt = time + 0.8 + Math.random() * 2.6; }
    const idle = time - lastMove > 2.5 ? 1 : 0.25, k = 1 - Math.exp(-dt * 7);
    gx += ((mx * 0.85 + sacX * idle) - gx) * k; gy += ((my * 0.85 + sacY * idle) - gy) * k;
    energy *= Math.exp(-dt * 1.6);
    hover += (hoverT - hover) * (1 - Math.exp(-dt * 4));
    if (blinkT >= 0) { blinkT += dt; if (blinkT > 0.34) { blinkT = -1; blinkAt = time + (Math.random() < 0.2 ? 0.35 : 3 + Math.random() * 4); } }
    else if (time > blinkAt) blinkT = 0;
  };
  const frame = now => {
    raf = 0; if (!running) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
    update(dt); draw();
    raf = requestAnimationFrame(frame);
  };
  // один кадр (без движения: «уменьшить анимацию» в системе или пока не видно)
  function kick() {
    if (lost || !W) return;
    if (reduce) { time = 3; draw(); return; }
    if (!running) draw();
  }
  const setRunning = () => {
    const want = !reduce && !lost && started && visible && !document.hidden;
    if (want === running) return;
    running = want; last = 0;
    if (running && !raf) raf = requestAnimationFrame(frame);
  };

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; running = false; canvas.classList.remove('on'); card.classList.remove('gl-on'); });
  card.insertBefore(canvas, card.querySelector('.eye-cap'));
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(card); else window.addEventListener('resize', fit);
  fit();
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; setRunning(); }).observe(card);
  document.addEventListener('visibilitychange', setRunning);

  // пока идёт заставка, глаз на главной не рисуется — видеокарта занята космосом
  let started = false;
  const go = () => { if (started) return; started = true; fit(); setRunning(); };
  if (document.documentElement.classList.contains('intro-on')) window.addEventListener('norm:intro-done', go, { once: true });
  else go();

  // для подготовки неподвижного кадра: /?eyetest → window.__eyeCard.snap(720)
  if (debug) window.__eyeCard = {
    snap(size) {
      W = canvas.width = size; H = canvas.height = size; gl.viewport(0, 0, W, H);
      const K = 2 * IRIS / 0.46; gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uK, K); gl.uniform1f(U.uEyePx, 2 * IRIS / K * H);
      const keep = { time, gx, gy, energy, hover, blinkT };
      time = 6.2; gx = 0.08; gy = -0.04; energy = 0; hover = 0; blinkT = -1; draw();
      const url = canvas.toDataURL('image/jpeg', 0.88);
      ({ time, gx, gy, energy, hover, blinkT } = keep); W = H = 0; fit();
      return url;
    },
    ready: () => hasPhoto && shown
  };
}
