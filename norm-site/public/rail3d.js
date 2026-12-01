// «Вешалка» в 3D: каждая вещь — объёмная мягкая ткань. По контуру фото строится «подушка»: перед (само фото),
// закруглённые бока и спинка (тот же цвет ткани без принта), поэтому повёрнутая вещь видна с толщиной, а не как картонка.
// Верх держится на крючке, низ мягче и отстаёт, когда вещь качается или поворачивается; в покое чуть «дышит» от воздуха.
// На странице две вешалки (серая стена и тёмная витрина) — у каждой свой холст: NormRail3D.create(контейнер, { hanger }).
// Позы вещей задаёт rail.js, здесь — только ткань и картинка. Если WebGL нет, rail.js остаётся на обычных картинках.
import * as THREE from '/vendor/three.module.min.js';

const C = 16, R = 22, N = C * R;   // сетка ткани: C точек поперёк (по кругу от левого края к правому), R — сверху вниз
const LIGHT = new THREE.Vector3(-0.32, 0.46, 0.83).normalize();

const VS = `
varying vec2 vUv; varying vec3 vN;
void main() { vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const VS_CLOTH = `
attribute float aSide; attribute vec2 aUvC; varying vec2 vUv; varying vec2 vUvC; varying vec3 vN; varying float vSide;
void main() { vUv = uv; vUvC = aUvC; vSide = aSide; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// ткань: цвет фото × мягкий свет по нормали (бока темнее — видно объём); спинка — размытый цвет той же ткани без принта.
// Цвета в текстуре уже умножены на прозрачность. uIn = 1 — изнанка (внутренность вещи, видна сквозь проём под рукавом): тёмная ткань.
// Контур берём из настоящего места на фото (vUv), а цвет у краёв — чуть ближе к середине (vUvC): так светлая кайма вырезки
// не растягивается полосами по бокам.
const FS_CLOTH = `
uniform sampler2D map; uniform float uOp; uniform vec3 uL; uniform float uIn;
varying vec2 vUv; varying vec2 vUvC; varying vec3 vN; varying float vSide;
void main() {
  vec4 t = texture2D(map, vUv);
  if (t.a < 0.004) discard;
  vec4 tc = texture2D(map, vUvC);
  vec3 c = (tc.a > 0.3 ? tc.rgb / tc.a : t.rgb / t.a) * t.a;
  if (uIn > 0.5) { vec4 b = texture2D(map, vUv, 4.5); gl_FragColor = vec4(b.rgb / max(b.a, 0.05) * t.a * 0.62, t.a) * uOp; return; }
  if (vSide > 0.5) { vec4 b = texture2D(map, vUv, 4.5); c = b.rgb / max(b.a, 0.05) * t.a * 0.84; }
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float w = clamp((dot(n, uL) + 0.45) / 1.45, 0.0, 1.0);
  float l = 0.5 + 0.54 * w + 0.04 * n.y;
  gl_FragColor = vec4(c * l, t.a) * uOp;
}`;
// тень на стене: заранее размытый маленький силуэт вещи (shadowTexture)
const FS_SHADOW = `
uniform sampler2D map; uniform float uOp; uniform float uA; varying vec2 vUv; varying vec3 vN;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(map, vUv).a * uA * uOp); }`;
// серебристая проволока крючка: металлический отблеск
const FS_WIRE = `
uniform vec3 uL; uniform vec3 uC; varying vec2 vUv; varying vec3 vN;
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float d = max(dot(n, uL), 0.0), s = pow(max(dot(reflect(-uL, n), vec3(0.0, 0.0, 1.0)), 0.0), 18.0);
  gl_FragColor = vec4(uC * (0.42 + 0.62 * d) + vec3(0.55) * s, 1.0);
}`;
const SH_M = 0.18; // запас вокруг силуэта под размытие (доля размера вещи)

function boxBlur(a, w, h, r) {
  const t = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; const o = y * w;
    for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { t[o + x] = s / n; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0;
    for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { a[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
}
function shadowTexture(img, w, h) {
  const sh = 80, sw = Math.max(8, Math.round(sh * w / h)), pw = Math.round(sw * (1 + 2 * SH_M)), ph = Math.round(sh * (1 + 2 * SH_M));
  const c = document.createElement('canvas'); c.width = pw; c.height = ph;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  const paint = () => {
    const x = c.getContext('2d', { willReadFrequently: true });
    x.clearRect(0, 0, pw, ph); x.drawImage(img, Math.round(sw * SH_M), Math.round(sh * SH_M), sw, sh);
    const d = x.getImageData(0, 0, pw, ph), a = new Float32Array(pw * ph);
    for (let k = 0; k < a.length; k++) a[k] = d.data[k * 4 + 3] / 255;
    boxBlur(a, pw, ph, 4); boxBlur(a, pw, ph, 4); boxBlur(a, pw, ph, 3);
    for (let k = 0; k < a.length; k++) { d.data[k * 4] = d.data[k * 4 + 1] = d.data[k * 4 + 2] = 0; d.data[k * 4 + 3] = Math.round(a[k] * 255); }
    x.putImageData(d, 0, 0); t.needsUpdate = true;
  };
  if (img.complete && img.naturalWidth) paint(); else img.addEventListener('load', paint, { once: true });
  return t;
}

// контур вещи по строкам: для каждой строки сетки — где ткань начинается и кончается (доли ширины картинки).
// Берём с запасом по соседним строкам, чтобы ни один кусок вещи не обрезался.
const profCache = new Map();
function profile(img) {
  const key = img.currentSrc || img.src;
  if (profCache.has(key)) return profCache.get(key);
  let out = null;
  try {
    const cw = 96, ch = 160, c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, cw, ch);
    const a = x.getImageData(0, 0, cw, ch).data, lo = new Float32Array(ch), hi = new Float32Array(ch);
    for (let y = 0; y < ch; y++) {
      let l = -1, r = -1;
      for (let q = 0; q < cw; q++) if (a[(y * cw + q) * 4 + 3] > 20) { if (l < 0) l = q; r = q; }
      lo[y] = l < 0 ? 2 : l / cw; hi[y] = r < 0 ? -1 : (r + 1) / cw;
    }
    out = [];
    for (let j = 0; j < R; j++) {
      const y0 = Math.max(0, Math.floor((j - 1) / (R - 1) * ch)), y1 = Math.min(ch - 1, Math.ceil((j + 1) / (R - 1) * ch));
      let l = 2, r = -1;
      for (let y = y0; y <= y1; y++) { if (lo[y] < l) l = lo[y]; if (hi[y] > r) r = hi[y]; }
      if (r <= l) { l = 0; r = 1; }
      out.push([Math.max(0, l - 1.5 / cw), Math.min(1, r + 1.5 / cw)]);
    }
  } catch (e) { out = null; }
  profCache.set(key, out);
  return out;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// толщина вещи (доля ширины корпуса), как у настоящей вещи на плечиках: у крючка тонко, самая толстая — грудь,
// к низу ткань сходится почти в ноль (сбоку — «капля», а не коробка).
// Кепки на фото уже сняты вполоборота (объём есть на самом снимке) — им только лёгкий изгиб.
function depthK(kind, v) {
  if (kind === 'cap') return 0.05;
  if (kind === 'bottom') return 0.13 - 0.09 * sstep(0, 1, v);
  if (kind === 'flat') return 0.03;
  return 0.05 + 0.21 * sstep(0, 0.22, v) - 0.21 * sstep(0.28, 1, v);
}
// форма вещи в покое: каждая строка — «линза» от левого края ткани до правого (посередине толсто, к швам по бокам тонко —
// перед и спинка сходятся острым краем, как у настоящей вещи; точки гуще к краям, чтобы край был гладким);
// перед выпуклый вперёд, спинка (thick) — назад. Картинка ложится на перед без искажений: координаты = место на фото.
function restShape(it, prof) {
  const d = it.d, L = it.L, uv = it.uv.array, uc = it.uvc.array, TH = it.thick, fr = d.kind === 'cap' ? 0.7 : 0.56;
  // толщина считается от ширины корпуса (а не от ширины с рукавами), иначе плечи футболок раздуваются
  const body = [];
  for (let j = 0; j < R; j++) { const v = j / (R - 1); if (v >= 0.35 && v <= 0.95) body.push(prof ? prof[j][1] - prof[j][0] : 1); }
  body.sort((p, q) => p - q);
  const ref = (body[body.length >> 1] || 1) * 1.05;
  for (let j = 0; j < R; j++) {
    const v = j / (R - 1), a = prof ? prof[j][0] : 0, b = prof ? prof[j][1] : 1, mid = (a + b) / 2;
    const depth = depthK(d.kind, v) * Math.min(b - a, ref) * d.w * (d.thick || 1);
    for (let i = 0; i < C; i++) {
      const k = j * C + i, ph = Math.PI * i / (C - 1), u = a + (b - a) * (1 - Math.cos(ph)) / 2, sn = Math.pow(Math.sin(ph), 1.6);
      const e = 1 - sn, ui = u + Math.sign(mid - u) * Math.min(Math.abs(mid - u), 0.035 * e * e);
      L[k * 3] = u * d.w - d.hx; L[k * 3 + 1] = -(d.drop + v * d.h); L[k * 3 + 2] = depth * fr * sn;
      TH[k] = depth * sn;
      uv[k * 2] = uv[(N + k) * 2] = u; uv[k * 2 + 1] = uv[(N + k) * 2 + 1] = 1 - v;
      uc[k * 2] = uc[(N + k) * 2] = ui; uc[k * 2 + 1] = uc[(N + k) * 2 + 1] = 1 - v;
    }
  }
  const dist = (p, q) => Math.hypot(L[q * 3] - L[p * 3], L[q * 3 + 1] - L[p * 3 + 1], L[q * 3 + 2] - L[p * 3 + 2]);
  for (let j = 0; j < R; j++) for (let i = 0; i < C - 1; i++) it.restH[j * (C - 1) + i] = dist(j * C + i, j * C + i + 1);
  for (let j = 0; j < R - 1; j++) for (let i = 0; i < C; i++) it.restV[j * C + i] = dist(j * C + i, (j + 1) * C + i);
  for (let j = 0; j < R; j++) for (let i = 0; i < C - 2; i++) it.restH2[j * (C - 2) + i] = dist(j * C + i, j * C + i + 2);
  for (let j = 0; j < R - 2; j++) for (let i = 0; i < C; i++) it.restV2[j * C + i] = dist(j * C + i, (j + 2) * C + i);
  it.uv.needsUpdate = it.uvc.needsUpdate = true; it.init = false;
}

// крючок — простой «вопросик» над тросом, ось Y вверх; y0 — где ножка уходит в вещь
function hookCurve(y0, s) {
  const segs = [
    [[0, y0], [0, y0 * 0.55], [0, y0 * 0.55], [0, y0 * 0.55]],
    [[0, y0 * 0.55], [0, y0 * 0.3], [-7 * s, y0 * 0.22], [-7 * s, 0.5 * s]],
    [[-7 * s, 0.5 * s], [-7 * s, -8.5 * s], [8 * s, -9.5 * s], [8 * s, -1.5 * s]],
    [[8 * s, -1.5 * s], [8 * s, 2 * s], [6 * s, 3.5 * s], [3.5 * s, 3.5 * s]]
  ];
  const pts = [];
  segs.forEach((b, si) => {
    for (let k = si ? 1 : 0; k <= 10; k++) {
      const t = k / 10, mt = 1 - t;
      const x = mt * mt * mt * b[0][0] + 3 * mt * mt * t * b[1][0] + 3 * mt * t * t * b[2][0] + t * t * t * b[3][0];
      const y = mt * mt * mt * b[0][1] + 3 * mt * mt * t * b[1][1] + 3 * mt * t * t * b[2][1] + t * t * t * b[3][1];
      pts.push(new THREE.Vector3(x, -y, 0));
    }
  });
  return new THREE.CatmullRomCurve3(pts);
}

// ценник: белая бирка, чёрная жирная цена (как в витрине из ролика)
const tagTex = new Map();
function tagTexture(text, out) {
  const key = text + '|' + (out ? 1 : 0);
  if (tagTex.has(key)) return tagTex.get(key);
  const c = document.createElement('canvas'), x = c.getContext('2d'), fs = 30, font = '800 ' + fs + 'px Archivo, "Segoe UI", system-ui, sans-serif';
  x.font = font;
  c.width = Math.ceil(x.measureText(text).width) + 34; c.height = 52;
  const draw = () => {
    x.clearRect(0, 0, c.width, c.height);
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(3, 5, c.width - 4, c.height - 6);
    x.fillStyle = '#ffffff'; x.fillRect(1, 1, c.width - 4, c.height - 6);
    x.fillStyle = out ? '#a2434f' : '#111111'; x.font = font; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.fillText(text, (c.width - 3) / 2, (c.height - 5) / 2 + 1);
  };
  draw();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
  if (document.fonts && document.fonts.load) document.fonts.load(font).then(() => { draw(); t.needsUpdate = true; }).catch(() => {});
  const v = { tex: t, aspect: c.width / c.height };
  tagTex.set(key, v);
  return v;
}

const MAT_WOOD = new THREE.MeshBasicMaterial({ color: 0xc9a27a });
const MAT_CLIP = new THREE.MeshBasicMaterial({ color: 0x2b2c31 });

// одна витрина (свой холст и своя сцена)
function create(container, opts) {
  opts = opts || {};
  const inst = { ok: false };
  let renderer = null, scene = null, camera = null, canvas = null, W = 1, H = 1, S = 1, D = 1300, time = 0, items = [];
  const wireMat = new THREE.ShaderMaterial({ uniforms: { uL: { value: LIGHT }, uC: { value: new THREE.Color(opts.wire || 0xb9bcc1) } }, vertexShader: VS, fragmentShader: FS_WIRE, side: THREE.DoubleSide });
  const shadowA = opts.shadow == null ? 0.3 : opts.shadow;

  function makeItem(d) {
    const it = { d, P: new Float32Array(N * 3), Q: new Float32Array(N * 3), L: new Float32Array(N * 3), T: new Float32Array(N * 3),
      pin: new Uint8Array(N), K: new Float32Array(R), restH: new Float32Array(R * (C - 1)), restV: new Float32Array((R - 1) * C),
      restH2: new Float32Array(R * (C - 2)), restV2: new Float32Array((R - 2) * C), maxDev: new Float32Array(R),
      thick: new Float32Array(N), init: false, visible: false, z: 0, op: 1, rank: 0, sc: 1, phase: Math.random() * 6.28 };
    const pinRows = d.kind === 'cap' ? 1 : 3;
    for (let k = 0; k < N; k++) it.pin[k] = ((k / C) | 0) < pinRows ? 1 : 0;
    // ткань тяжёлая и плотная (как худи из плотного футера): держит форму, низ чуть мягче верха; дальше maxDev от формы точка не уходит
    for (let j = 0; j < R; j++) {
      const v = j / (R - 1);
      it.K[j] = (d.kind === 'cap' ? 700 : 560) * Math.pow(1 - v, 1.2) + (d.kind === 'cap' ? 300 : 170);
      it.maxDev[j] = (2 + (d.kind === 'cap' ? 3 : 12) * v) * S;
    }

    // в буфере две оболочки: 0..N-1 — перед (фото), N..2N-1 — спинка; по краям контура они сходятся
    const g = new THREE.BufferGeometry();
    it.pos = new THREE.BufferAttribute(new Float32Array(N * 6), 3); it.pos.setUsage(THREE.DynamicDrawUsage);
    it.nor = new THREE.BufferAttribute(new Float32Array(N * 6), 3); it.nor.setUsage(THREE.DynamicDrawUsage);
    it.uv = new THREE.BufferAttribute(new Float32Array(N * 4), 2);
    it.uvc = new THREE.BufferAttribute(new Float32Array(N * 4), 2);
    const side = new Float32Array(N * 2).fill(1, N), idx = [];
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) {
      const a = j * C + i, b = a + 1, c = a + C, e = c + 1;
      idx.push(a, c, b, b, c, e);                          // перед смотрит на покупателя
      idx.push(N + a, N + b, N + c, N + b, N + e, N + c);  // спинка — в обратную сторону
    }
    g.setAttribute('position', it.pos); g.setAttribute('normal', it.nor); g.setAttribute('uv', it.uv); g.setAttribute('aUvC', it.uvc); g.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); g.setIndex(idx);
    it.geo = g;
    restShape(it, null);

    const tex = new THREE.Texture(d.img);
    tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const loaded = () => { tex.needsUpdate = true; restShape(it, profile(d.img)); };
    if (d.img.complete && d.img.naturalWidth) loaded();
    else d.img.addEventListener('load', loaded, { once: true });
    it.tex = tex;
    // сначала изнанка (обратные стороны, тёмная), поверх — лицевая сторона; у выпуклой «подушки» так ничего не перекрывается неправильно
    it.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uOp: { value: 1 }, uL: { value: LIGHT }, uIn: { value: 0 } }, vertexShader: VS_CLOTH, fragmentShader: FS_CLOTH,
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.FrontSide });
    it.imat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uOp: { value: 1 }, uL: { value: LIGHT }, uIn: { value: 1 } }, vertexShader: VS_CLOTH, fragmentShader: FS_CLOTH,
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.BackSide });
    it.stex = shadowTexture(d.img, d.w, d.h);
    it.smat = new THREE.ShaderMaterial({ uniforms: { map: { value: it.stex }, uOp: { value: 1 }, uA: { value: shadowA } }, vertexShader: VS, fragmentShader: FS_SHADOW,
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide });
    it.mesh = new THREE.Mesh(g, it.mat); it.mesh.frustumCulled = false; it.mesh.matrixAutoUpdate = false;
    it.imesh = new THREE.Mesh(g, it.imat); it.imesh.frustumCulled = false; it.imesh.matrixAutoUpdate = false;

    // крючок, ценник; у тёмной витрины — деревянная шейка плечиков; у шорт и штанов — планка с зажимами
    it.grp = new THREE.Group(); it.grp.rotation.order = 'ZYX'; it.grp.matrixAutoUpdate = false;
    it.shadow = new THREE.Mesh(new THREE.PlaneGeometry(d.w * (1 + 2 * SH_M), d.h * (1 + 2 * SH_M)), it.smat); it.shadow.frustumCulled = false;
    it.shadowC = { x: d.w / 2 - d.hx, y: -(d.drop + d.h / 2) };
    it.grp.add(it.shadow);
    const y0 = d.kind === 'bottom' ? d.drop - 4 * S : d.kind === 'cap' || d.kind === 'flat' ? d.drop + 8 * S : d.drop + 0.05 * d.h;
    it.hook = new THREE.Mesh(new THREE.TubeGeometry(hookCurve(y0, S), 60, Math.max(0.9, 1.15 * S), 6, false), wireMat);
    it.hook.position.z = d.kind === 'top' ? -3 * S : 2 * S; it.grp.add(it.hook);
    if (opts.hanger === 'wood' && d.kind === 'top') {
      const neck = new THREE.Mesh(new THREE.BoxGeometry(7 * S, 12 * S, 5 * S), MAT_WOOD); neck.position.set(0, -(d.drop - 5 * S), 1 * S); it.grp.add(neck);
    }
    if (d.kind === 'bottom') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84 * d.w, 2.4 * S, 2.4 * S), wireMat); bar.position.set(0, -y0, 12 * S); it.grp.add(bar);
      [-0.34, 0.34].forEach(k => { const cl = new THREE.Mesh(new THREE.BoxGeometry(9 * S, 15 * S, 5 * S), MAT_CLIP); cl.position.set(k * d.w, -(y0 + 6 * S), 15 * S); it.grp.add(cl); });
    }
    const tg = tagTexture(d.tag, d.out), th = 17 * S, tw = th * tg.aspect;
    const tagMat = new THREE.MeshBasicMaterial({ map: tg.tex, alphaTest: 0.5 });
    const pivot = new THREE.Group(); pivot.position.set(6 * S, -(d.drop * 0.36), 22 * S);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), tagMat); tag.position.set(tw / 2, -th / 2, 0); pivot.add(tag); it.grp.add(pivot);
    it.tagMat = tagMat; it.tagPivot = pivot;

    it.mesh.visible = it.imesh.visible = it.grp.visible = false;   // показываем, только когда rail.js задал позу (иначе крючок висел бы в центре холста)
    scene.add(it.imesh, it.mesh, it.grp);
    return it;
  }

  function disposeItem(it) {
    scene.remove(it.imesh, it.mesh, it.grp);
    it.geo.dispose(); it.tex.dispose(); it.stex.dispose(); it.mat.dispose(); it.imat.dispose(); it.smat.dispose(); it.tagMat.dispose();
    it.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }

  function targets(it) {
    const e = it.grp.matrix.elements, L = it.L, T = it.T;
    for (let k = 0; k < N * 3; k += 3) {
      const x = L[k], y = L[k + 1], z = L[k + 2];
      T[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
      T[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      T[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  }

  function link(P, pin, a, b, rest, k) {
    const a3 = a * 3, b3 = b * 3, dx = P[b3] - P[a3], dy = P[b3 + 1] - P[a3 + 1], dz = P[b3 + 2] - P[a3 + 2];
    const dd = Math.sqrt(dx * dx + dy * dy + dz * dz); if (dd < 1e-6) return;
    const pa = pin[a], pb = pin[b]; if (pa && pb) return;
    const f = (dd - rest) / dd * k, wa = pa ? 0 : pb ? 1 : 0.5, wb = pb ? 0 : pa ? 1 : 0.5;
    P[a3] += dx * f * wa; P[a3 + 1] += dy * f * wa; P[a3 + 2] += dz * f * wa;
    P[b3] -= dx * f * wb; P[b3 + 1] -= dy * f * wb; P[b3 + 2] -= dz * f * wb;
  }

  function step(it, h, inp) {
    const P = it.P, Q = it.Q, T = it.T, K = it.K, pin = it.pin, hh = h * h, keep = Math.exp(-15 * h);   // сильное затухание — без дрожи
    const br = inp.breath, ph = it.phase;
    const windX = (Math.sin(time * 0.6 + ph) * 0.6 + Math.sin(time * 1.5 + ph * 1.7) * 0.4) * 70 * S * br;
    const windZ = Math.sin(time * 0.85 + ph * 2.3) * 90 * S * br;
    const rad = 110 * S, rad2 = rad * rad, spd = Math.min(1400, Math.hypot(inp.vx, inp.vy));
    const cvx = Math.max(-1400, Math.min(1400, inp.vx)), cvy = Math.max(-1400, Math.min(1400, inp.vy));
    const pk = D / Math.max(200, D - it.z), cx = inp.x / pk, cy = inp.y / pk;
    let e = 0;
    for (let k = 0; k < N; k++) {
      const k3 = k * 3;
      if (pin[k]) { P[k3] = Q[k3] = T[k3]; P[k3 + 1] = Q[k3 + 1] = T[k3 + 1]; P[k3 + 2] = Q[k3 + 2] = T[k3 + 2]; continue; }
      const j = (k / C) | 0, v = j / (R - 1), kk = K[j];
      const px = P[k3], py = P[k3 + 1], pz = P[k3 + 2];
      const vx = (px - Q[k3]) * keep, vy = (py - Q[k3 + 1]) * keep, vz = (pz - Q[k3 + 2]) * keep;
      let ax = kk * (T[k3] - px) + windX * v * v, ay = kk * (T[k3 + 1] - py), az = kk * (T[k3 + 2] - pz) + windZ * v * v;
      if (inp.active) {
        const dx = px - cx, dy = py - cy, d2 = dx * dx + dy * dy;
        if (d2 < rad2) { const f = 1 - Math.sqrt(d2) / rad, f2 = f * f; ax += cvx * 0.05 * f2; ay += cvy * 0.02 * f2; az -= (150 + spd * 0.05) * S * f2; }
      }
      Q[k3] = px; Q[k3 + 1] = py; Q[k3 + 2] = pz;
      P[k3] = px + vx + ax * hh; P[k3 + 1] = py + vy + ay * hh; P[k3 + 2] = pz + vz + az * hh;
      e += vx * vx + vy * vy + vz * vz;
    }
    const sc = it.sc, rh = it.restH, rv = it.restV, rh2 = it.restH2, rv2 = it.restV2;
    for (let pass = 0; pass < 3; pass++) {
      for (let j = 0; j < R; j++) for (let i = 0; i < C - 1; i++) link(P, pin, j * C + i, j * C + i + 1, rh[j * (C - 1) + i] * sc, 0.9);
      for (let j = 0; j < R - 1; j++) for (let i = 0; i < C; i++) link(P, pin, j * C + i, (j + 1) * C + i, rv[j * C + i] * sc, 0.9);
      for (let j = 0; j < R; j++) for (let i = 0; i < C - 2; i++) link(P, pin, j * C + i, j * C + i + 2, rh2[j * (C - 2) + i] * sc, 0.3);
      for (let j = 0; j < R - 2; j++) for (let i = 0; i < C; i++) link(P, pin, j * C + i, (j + 2) * C + i, rv2[j * C + i] * sc, 0.3);
    }
    const md = it.maxDev;
    for (let k = 0; k < N; k++) {
      if (pin[k]) continue;
      const k3 = k * 3, dx = P[k3] - T[k3], dy = P[k3 + 1] - T[k3 + 1], dz = P[k3 + 2] - T[k3 + 2], len = Math.sqrt(dx * dx + dy * dy + dz * dz), lim = md[(k / C) | 0];
      if (len > lim) { const s = lim / len; P[k3] = T[k3] + dx * s; P[k3 + 1] = T[k3 + 1] + dy * s; P[k3 + 2] = T[k3 + 2] + dz * s; }
    }
    return e;
  }

  function writeGeo(it) {
    const P = it.P, pos = it.pos.array, nor = it.nor.array, TH = it.thick, e = it.grp.matrix.elements;
    const zx = e[8], zy = e[9], zz = e[10];   // «назад» вещи с учётом её поворота
    pos.set(P);
    for (let k = 0; k < N; k++) {
      const k3 = k * 3, b3 = (N + k) * 3, t = TH[k];
      pos[b3] = P[k3] - zx * t; pos[b3 + 1] = P[k3 + 1] - zy * t; pos[b3 + 2] = P[k3 + 2] - zz * t;
    }
    for (let s = 0; s < 2; s++) {
      const o = s * N, sg = s ? -1 : 1;
      for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
        const k = o + j * C + i, k3 = k * 3;
        const l = (i > 0 ? k - 1 : k) * 3, r = (i < C - 1 ? k + 1 : k) * 3, u = (j > 0 ? k - C : k) * 3, w = (j < R - 1 ? k + C : k) * 3;
        const ux = pos[r] - pos[l], uy = pos[r + 1] - pos[l + 1], uz = pos[r + 2] - pos[l + 2];
        const vx = pos[w] - pos[u], vy = pos[w + 1] - pos[u + 1], vz = pos[w + 2] - pos[u + 2];
        const nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
        const len = (Math.hypot(nx, ny, nz) || 1) * sg; nor[k3] = nx / len; nor[k3 + 1] = ny / len; nor[k3 + 2] = nz / len;
      }
    }
    it.pos.needsUpdate = true; it.nor.needsUpdate = true;
  }

  try {
    canvas = document.createElement('canvas'); canvas.className = 'rail-gl'; canvas.setAttribute('aria-hidden', 'true');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(40, 1, 1, 20000);
    container.insertBefore(canvas, container.querySelector('.scroller'));
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); inst.ok = false; if (inst.onLost) inst.onLost(); });
    inst.ok = true;
  } catch (e) { if (canvas && canvas.parentNode) canvas.remove(); return inst; }

  inst.resize = function (w, h, s, d) {
    W = w; H = h; S = s; D = d;
    renderer.setSize(w, h, false); canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    camera.fov = 2 * Math.atan(h / 2 / d) * 180 / Math.PI; camera.aspect = w / h; camera.position.set(0, 0, d); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
  };
  // list: [{ img, kind: 'top'|'bottom'|'cap'|'flat', thick (толщина, 1 — как худи), w, h, drop, hx, tag, out }]
  inst.setItems = function (list, view) {
    items.forEach(disposeItem);
    inst.resize(view.W, view.H, view.S, view.D);
    items = list.map(makeItem);
  };
  // x, y — точка крючка (ось Y вверх, 0 — центр холста), z — насколько вещь выдвинута, ry/rz — поворот и качание (радианы)
  inst.pose = function (i, x, y, z, ry, rz, sc, op, rank) {
    const it = items[i]; if (!it) return;
    if (!it.visible) { it.visible = true; it.mesh.visible = it.imesh.visible = it.grp.visible = true; }
    // поправка на перспективу: вещь слева и справа от центра видна под одинаковым углом
    const yaw = ry + Math.atan2(-x, D) * 0.9;
    it.tagPivot.rotation.y = -yaw;   // бирка смотрит на покупателя, даже когда вещь боком
    it.grp.position.set(x, y, z); it.grp.rotation.set(0, yaw, rz); it.grp.scale.setScalar(sc); it.grp.updateMatrix(); it.grp.updateMatrixWorld(true);
    it.z = z; it.op = op; it.rank = rank; it.sc = sc;
  };
  inst.hide = function (i) {
    const it = items[i]; if (!it || !it.visible) return;
    it.visible = false; it.init = false; it.mesh.visible = it.imesh.visible = it.grp.visible = false;
  };
  // inp: { x, y, vx, vy — курсор в координатах холста (ось Y вверх), active, breath 0..1 }. Возвращает «энергию» движения ткани.
  inst.render = function (dt, inp) {
    if (!inst.ok) return 0;
    time += dt;
    const steps = dt > 0.024 ? 2 : 1, h = Math.min(0.033, dt) / steps;
    let energy = 0;
    for (const it of items) {
      if (!it.visible) continue;
      targets(it);
      if (!it.init) { it.P.set(it.T); it.Q.set(it.T); it.init = true; }
      for (let s = 0; s < steps; s++) energy += step(it, h, inp);
      writeGeo(it);
      const z = it.z, c = it.shadowC;
      it.shadow.position.set(c.x + 5 * S + z * 0.12, c.y - 10 * S - z * 0.3, -26 * S - z); it.shadow.scale.setScalar(1 + z / (900 * S)); it.shadow.updateMatrix();
      it.mat.uniforms.uOp.value = it.imat.uniforms.uOp.value = it.op;
      it.smat.uniforms.uOp.value = it.op * (1 - Math.min(0.45, z / (220 * S)));
      it.mesh.renderOrder = it.rank; it.imesh.renderOrder = it.rank - 0.5; it.shadow.renderOrder = -1000 + it.rank;
    }
    renderer.render(scene, camera);
    return energy;
  };
  // какая вещь под точкой (координаты холста, ось Y вверх); -1 — никакая
  inst.pick = function (x, y) {
    let best = -1, bestRank = -1e9;
    items.forEach((it, i) => {
      if (!it.visible || !it.init || it.op < 0.5) return;
      const pk = D / Math.max(200, D - it.z), P = it.P;
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let k = 0; k < N * 3; k += 3) { const px = P[k], py = P[k + 1]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
      const mx = (x1 - x0) * 0.06;
      if (x / pk > x0 + mx && x / pk < x1 - mx && y / pk > y0 && y / pk < y1 + it.d.drop * 0.5 && it.rank > bestRank) { best = i; bestRank = it.rank; }
    });
    return best;
  };
  return inst;
}

window.NormRail3D = { create };
window.dispatchEvent(new Event('norm:rail3d'));
