// 3D-конструктор Norm by Azastorm.
// Реалистичные модели одежды — GLB из /models (подготовлены заранее: выровнены, в единицах сцены).
// Пока модель грузится (или если не загрузилась) — показываем упрощённую модель, построенную кодом.
// Принты — текстуры, которые рисует app.js (NormBuilder.renderPrint).
// Координаты: 1 единица мира = 100 px сцены 720x900, центр сцены (360, 450) = (0, 0).
// Если WebGL недоступен — ничего не делаем, остаётся плоский конструктор.
import * as THREE from '/vendor/three.module.min.js';

const MV = '?v=1'; // поменять при обновлении файлов моделей (они кэшируются браузером)
const GLB = { tee: '/models/tee.glb' + MV, polo: '/models/polo.glb' + MV, hoodie: '/models/hoodie.glb' + MV, cap: '/models/cap.glb' + MV, joggers: '/models/joggers.glb' + MV };

const NB = window.NormBuilder;
const host = document.querySelector('.stage3d');
if (NB && host) { try { init(); } catch (e) { console.warn('3D-конструктор недоступен:', e); } }

function init() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  if (!renderer.getContext()) return;
  const V3 = THREE.Vector3;
  const PR_SCALE = 1.5;                        // во сколько раз текстура принта больше сцены 720x900
  const SW = NB.W, SH = NB.H;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  const cvs = renderer.domElement;
  cvs.className = 'gl';
  host.appendChild(cvs);
  host.classList.add('is3d');

  // ---------- сцена ----------
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 0.8, 0.1, 100);
  // студийный свет: тёплый ключевой сбоку-сверху, холодный заполняющий, контровые для силуэта
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1c1e26, 0.9));
  const key = new THREE.DirectionalLight(0xfff6ec, 3.4); key.position.set(6, 8, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe7ff, 0.75); fill.position.set(-8, 0, 6); scene.add(fill);
  const rim = new THREE.DirectionalLight(0xc3d2ff, 2.2); rim.position.set(-5, 5, -8); scene.add(rim);
  const rim2 = new THREE.DirectionalLight(0xffffff, 1.2); rim2.position.set(7, 2, -6); scene.add(rim2);
  const top = new THREE.DirectionalLight(0xffffff, 0.8); top.position.set(0, 10, 1); scene.add(top);

  const group = new THREE.Group(); scene.add(group);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; scene.add(shadow);

  // ---------- текстуры ----------
  const knit = normalTex((x, y) => {               // трикотаж: мелкие петли + шум
    const v = Math.abs((x % 8) / 8 - 0.5) * 2;
    return (Math.sin(((y % 6) / 6 + v * 0.5) * Math.PI * 2) * 0.5 + 0.5) * 0.75 + Math.random() * 0.25;
  }, 1.1);
  const rib = normalTex((x) => Math.sin(x / 256 * Math.PI * 2 * 24) * 0.5 + 0.5 + Math.random() * 0.08, 1.6);
  const TILE = 1.15;                                // размер плитки трикотажа в единицах мира

  const prints = {};
  ['front', 'back'].forEach(s => {
    const c = document.createElement('canvas'); c.width = SW * PR_SCALE; c.height = SH * PR_SCALE;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    prints[s] = { canvas: c, tex: t };
  });

  // ---------- материалы ----------
  let fabricMats = [];
  // смена цвета «заливает» вещь снизу вверх: ниже uFill — новый цвет, выше — старый (uOld), на границе — светлая полоска
  const REDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const uFill = { value: 1e6 };
  let fillAnim = null;
  const modelBox = new THREE.Box3();
  function fabric(normal, k = 1) {
    const m = new THREE.MeshPhysicalMaterial({
      roughness: 0.92, metalness: 0, sheen: 0.55, sheenRoughness: 0.8,
      normalMap: normal, normalScale: new THREE.Vector2(0.32, 0.32), side: THREE.DoubleSide
    });
    m.userData.k = k; m.userData.old = new THREE.Color();
    m.onBeforeCompile = sh => {
      sh.uniforms.uOld = { value: m.userData.old }; sh.uniforms.uFill = uFill;
      sh.vertexShader = 'varying float vFillY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFillY = position.y;');
      sh.fragmentShader = 'uniform vec3 uOld;\nuniform float uFill;\nvarying float vFillY;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );',
        'float fillT = smoothstep(uFill - 0.1, uFill + 0.1, vFillY);\n' +
        'vec3 fillC = mix(diffuse, uOld, fillT) + vec3(0.12) * (1.0 - smoothstep(0.0, 0.16, abs(vFillY - uFill)));\n' +
        'vec4 diffuseColor = vec4( fillC, opacity );');
    };
    m.customProgramCacheKey = () => 'normFill';
    fabricMats.push(m); return m;
  }
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.35, metalness: 0.15 });
  function setColor(hex, animate) {
    const base = new THREE.Color(hex);
    fabricMats.forEach(m => {
      if (!fillAnim) m.userData.old.copy(m.color);       // пока идёт заливка — старый цвет не трогаем
      m.color.copy(base).multiplyScalar(m.userData.k);
      m.sheenColor.copy(base).lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(0.45);
    });
    if (animate && !REDUCE && !modelBox.isEmpty()) fillAnim = { t0: performance.now(), y0: modelBox.min.y - 0.2, y1: modelBox.max.y + 0.2 };
    else if (!fillAnim) uFill.value = 1e6;
    dirty = true;
  }

  // ---------- геометрия ----------
  const se = (th, a, b, n) => { const c = Math.cos(th), s = Math.sin(th); return [a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // поверхность по замкнутым кольцам (все кольца одной длины), швы сглажены, нормали наружу
  function loft(rings) {
    const R = rings.length, N = rings[0].length, C = N + 1;
    const pos = [], uv = [], idx = [];
    let vAcc = 0;
    for (let r = 0; r < R; r++) {
      if (r > 0) vAcc += rings[r][0].distanceTo(rings[r - 1][0]);
      let acc = 0;
      for (let k = 0; k <= N; k++) {
        const p = rings[r][k % N];
        if (k > 0) acc += p.distanceTo(rings[r][k - 1]);
        pos.push(p.x, p.y, p.z); uv.push(acc / TILE, vAcc / TILE);
      }
    }
    for (let r = 0; r < R - 1; r++) for (let k = 0; k < N; k++) {
      const a = r * C + k, b = a + 1, c = a + C, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = geo(pos, uv, idx);
    g.userData.seam = { R, C };
    finish(g, (i) => { const r = Math.floor(i / C); let cx = 0, cy = 0, cz = 0; for (const p of rings[r]) { cx += p.x; cy += p.y; cz += p.z; } return new V3(cx / N, cy / N, cz / N); });
    return g;
  }
  // открытая сетка (карман, планка, козырёк)
  function grid(rows) {
    const R = rows.length, C = rows[0].length, pos = [], uv = [], idx = [];
    rows.forEach((row, r) => row.forEach((p, k) => { pos.push(p.x, p.y, p.z); uv.push(k / TILE * 0.2, r / TILE * 0.2); }));
    for (let r = 0; r < R - 1; r++) for (let k = 0; k < C - 1; k++) { const a = r * C + k, b = a + 1, c = a + C, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = geo(pos, uv, idx); g.computeVertexNormals(); return g;
  }
  function geo(pos, uv, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); return g;
  }
  function fixSeam(g) {
    const s = g.userData.seam; if (!s) return;
    const n = g.attributes.normal;
    for (let r = 0; r < s.R; r++) {
      const a = r * s.C, b = a + s.C - 1;
      const v = new V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
    }
  }
  // нормали наружу: если в среднем смотрят к центру кольца — разворачиваем треугольники
  function finish(g, centerOf) {
    g.computeVertexNormals(); fixSeam(g);
    const p = g.attributes.position, n = g.attributes.normal;
    let sum = 0;
    for (let i = 0; i < p.count; i += 7) { const c = centerOf(i); sum += (p.getX(i) - c.x) * n.getX(i) + (p.getY(i) - c.y) * n.getY(i) + (p.getZ(i) - c.z) * n.getZ(i); }
    if (sum < 0) {
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
      g.index.needsUpdate = true; g.computeVertexNormals(); fixSeam(g);
    }
  }
  // складки: смещаем вершины вдоль нормали
  function wrinkle(g, f) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = f(x, y, z);
      p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
    }
    g.computeVertexNormals(); fixSeam(g);
  }
  const tube = (pts, r, closed = false, seg = 96) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), seg, r, 10, closed);

  // ---------- корпус (футболка / поло / худи) ----------
  const TORSO = {
    tee: { W: 1.85, D: 0.66, hem: -2.95, sh: 2.15, rise: 0.2, n: 2.8, nw: 0.62, nd: 0.46, neckY: 2.42, scoop: 0.18 },
    polo: { W: 1.75, D: 0.64, hem: -2.95, sh: 2.2, rise: 0.2, n: 2.8, nw: 0.58, nd: 0.44, neckY: 2.5, scoop: 0.08 },
    hoodie: { W: 1.95, D: 0.78, hem: -2.7, sh: 2.05, rise: 0.22, n: 2.6, nw: 0.66, nd: 0.5, neckY: 2.35, scoop: 0.1 }
  };
  const tw = (S, t) => S.W * (1 + 0.025 * Math.sin(Math.PI * t) - 0.03 * t * t);
  const td = (S, t) => S.D * (1 - 0.18 * t * t);
  function torsoPt(S, th, t) {
    const w = tw(S, t), [x, z] = se(th, w, td(S, t), S.n), ax = Math.min(1, Math.abs(x) / w);
    return new V3(x, lerp(S.hem, S.sh, t) + Math.pow(t, 3) * S.rise * (1 - ax * ax), z);
  }
  const neckPt = (S, th) => { const [x, z] = se(th, S.nw, S.nd, 2.2), s = Math.sin(th); return new V3(x, S.neckY - S.scoop * Math.max(0, s) + 0.04 * Math.max(0, -s), z + 0.06); };
  function frontZ(S, x, t) { // z передней поверхности корпуса в точке x на высоте t
    const w = tw(S, t), c = Math.pow(Math.min(0.999, Math.abs(x) / w), S.n / 2);
    return td(S, t) * Math.pow(Math.sqrt(1 - c * c), 2 / S.n);
  }
  const tOf = (S, y) => clamp((y - S.hem) / (S.sh - S.hem), 0, 1);
  const N_AROUND = 80;

  function torso(S) {
    const rings = [];
    for (let i = 0; i <= 30; i++) { const t = i / 30, ring = []; for (let k = 0; k < N_AROUND; k++) ring.push(torsoPt(S, k / N_AROUND * Math.PI * 2, t)); rings.push(ring); }
    const top = rings[rings.length - 1];
    for (let j = 1; j <= 6; j++) {
      const s = j / 6, ring = [];
      for (let k = 0; k < N_AROUND; k++) { const p = top[k].clone().lerp(neckPt(S, k / N_AROUND * Math.PI * 2), s); p.y += 0.05 * Math.sin(Math.PI * s); ring.push(p); }
      rings.push(ring);
    }
    const g = loft(rings);
    wrinkle(g, (x, y, z) => 0.016 * Math.sin(y * 2.3 + x * 1.3) * Math.sin(x * 3.1 + z) +
      (y < S.hem + 0.9 ? 0.028 * Math.sin(x * 6.5) * (1 - (y - S.hem) / 0.9) : 0));
    return { g, hemRing: rings[0], neckRing: rings[rings.length - 1] };
  }
  function sleeve(S, sign, o) {
    const root = new V3(sign * S.W * 0.8, S.sh - o.r0 * 0.85, 0);
    const dir = new V3(sign * Math.cos(o.ang), -Math.sin(o.ang), 0);
    const perp = new V3(-dir.y, dir.x, 0).normalize(), Z = new V3(0, 0, 1);
    const ring = (s, r) => { const c = root.clone().addScaledVector(dir, s); c.y -= 0.03 * s * s / o.len; const out = []; for (let k = 0; k < 44; k++) { const f = k / 44 * Math.PI * 2; out.push(c.clone().addScaledVector(perp, r * Math.cos(f)).addScaledVector(Z, r * o.dr * Math.sin(f))); } return out; };
    const rings = [];
    for (let i = 0; i <= 14; i++) { const s = lerp(-0.55, o.len, i / 14); rings.push(ring(s, lerp(o.r0, o.r1, clamp(s / o.len, 0, 1)))); }
    const g = loft(rings);
    wrinkle(g, (x, y, z) => 0.02 * Math.sin(x * 4.1 + y * 5.3) * Math.sin(z * 6 + y * 2));
    const parts = [{ g, mat: 'fabric' }];
    const end = rings[rings.length - 1];
    if (o.cuff) {
      const cr = [ring(o.len - 0.05, o.r1 * 0.92), ring(o.len + o.cuff, o.r1 * 0.8)];
      parts.push({ g: loft(cr), mat: 'rib' });
      parts.push({ g: tube(cr[1], 0.03, true, 48), mat: 'rib' });
    } else if (o.band) {
      const cr = [ring(o.len - 0.02, o.r1 + 0.015), ring(o.len + o.band, o.r1 + 0.005)];
      parts.push({ g: loft(cr), mat: 'rib' });
      parts.push({ g: tube(cr[1], 0.025, true, 48), mat: 'rib' });
    } else parts.push({ g: tube(end, 0.028, true, 48), mat: 'fabric' });
    return parts;
  }

  function buildTop(kind) {
    const S = TORSO[kind], parts = [], printable = [];
    const T = torso(S);
    parts.push({ g: T.g, mat: 'fabric' }); printable.push(T.g);
    const sl = kind === 'hoodie' ? { ang: 1.2, len: 3.4, r0: 0.7, r1: 0.46, dr: 0.9, cuff: 0.42 }
      : kind === 'polo' ? { ang: 0.55, len: 1.4, r0: 0.64, r1: 0.52, dr: 0.85, band: 0.18 }
        : { ang: 0.52, len: 1.55, r0: 0.68, r1: 0.55, dr: 0.85 };
    parts.push(...sleeve(S, 1, sl), ...sleeve(S, -1, sl));

    if (kind === 'hoodie') {
      // резинка по низу
      const band = []; for (const y of [S.hem + 0.04, S.hem - 0.42]) { const ring = []; for (let k = 0; k < N_AROUND; k++) { const [x, z] = se(k / N_AROUND * Math.PI * 2, S.W * 0.95, S.D * 0.95, S.n); ring.push(new V3(x, y, z)); } band.push(ring); }
      parts.push({ g: loft(band), mat: 'rib' }, { g: tube(band[1], 0.035, true), mat: 'rib' });
      // капюшон
      const hood = new THREE.SphereGeometry(1, 56, 36, Math.PI, Math.PI, 0, Math.PI * 0.8);
      const hc = new V3(0, S.neckY + 0.32, -0.22);
      hood.applyMatrix4(new THREE.Matrix4().compose(hc, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, 0, 0)), new V3(0.98, 1.22, 0.98)));
      parts.push({ g: hood, mat: 'fabric' });
      const rimPts = []; for (let i = 0; i <= 40; i++) { const a = lerp(-0.8, 0.8, i / 40) * Math.PI; rimPts.push(new V3(Math.sin(a) * 0.98, Math.cos(a) * 1.22, 0).applyEuler(new THREE.Euler(-0.18, 0, 0)).add(hc)); }
      parts.push({ g: tube(rimPts, 0.07), mat: 'rib' });
      // шнурки
      [-1, 1].forEach(sg => {
        const z = (y, x) => frontZ(S, x, tOf(S, y)) + 0.06;
        const y0 = S.neckY - S.scoop - 0.08;
        const pts = [new V3(sg * 0.26, y0, z(y0, 0.26)), new V3(sg * 0.28, y0 - 0.6, z(y0 - 0.6, 0.28)), new V3(sg * 0.31, y0 - 1.2, z(y0 - 1.2, 0.31))];
        parts.push({ g: tube(pts, 0.032, false, 32), mat: 'fabric' });
        const tip = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 12); tip.translate(sg * 0.31, y0 - 1.3, z(y0 - 1.2, 0.31)); parts.push({ g: tip, mat: 'trim' });
      });
      // карман-кенгуру по форме корпуса
      const rows = [], y0 = S.hem + 0.4, y1 = S.hem + 1.5;
      for (let j = 0; j <= 10; j++) {
        const v = j / 10, y = lerp(y0, y1, v), hw = lerp(1.16, 0.86, v), row = [];
        for (let i = 0; i <= 22; i++) { const u = i / 22, x = lerp(-hw, hw, u); row.push(new V3(x, y, frontZ(S, x, tOf(S, y)) + 0.035 + 0.035 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v))); }
        rows.push(row);
      }
      parts.push({ g: grid(rows), mat: 'fabric' });
      const edge = [...rows.map(r => r[0]), ...rows[10].slice(1), ...rows.map(r => r[22]).reverse().slice(1), ...rows[0].slice(1, -1).reverse()];
      parts.push({ g: tube(edge.map(p => p.clone().add(new V3(0, 0, 0.01))), 0.022, true, 200), mat: 'seam' });
    } else {
      parts.push({ g: tube(T.hemRing, 0.035, true, 160), mat: 'fabric' });
    }

    if (kind === 'tee') parts.push({ g: tube(T.neckRing, 0.065, true, 120), mat: 'rib' });
    if (kind === 'polo') {
      // воротник: стойка + отворот
      const nr = T.neckRing, c = new V3(0, 0, 0.06);
      const off = (p, out, up) => { const d = new V3(p.x - c.x, 0, p.z - c.z).normalize(); return p.clone().addScaledVector(d, out).add(new V3(0, up, 0)); };
      const rings = [nr.map(p => off(p, 0.02, -0.02)), nr.map(p => off(p, 0.03, 0.17)), nr.map(p => off(p, 0.2, 0.12)), nr.map(p => off(p, 0.42, -0.22))];
      parts.push({ g: loft(rings), mat: 'fabric' }, { g: tube(rings[3], 0.022, true, 120), mat: 'fabric' });
      // планка с пуговицами
      const yTop = S.neckY - S.scoop - 0.02, rows = [];
      for (let j = 0; j <= 6; j++) { const y = lerp(yTop - 1.1, yTop, j / 6), row = []; for (let i = 0; i <= 4; i++) { const x = lerp(-0.17, 0.17, i / 4); row.push(new V3(x, y, frontZ(S, x, tOf(S, y)) + 0.025)); } rows.push(row); }
      parts.push({ g: grid(rows), mat: 'fabric' });
      parts.push({ g: tube([...rows.map(r => r[0]), ...rows.map(r => r[4]).reverse()].map(p => p.clone().add(new V3(0, 0, 0.008))), 0.014, true, 60), mat: 'seam' });
      [0.3, 0.7].forEach(f => { const y = yTop - 1.1 * f; const b = new THREE.CylinderGeometry(0.065, 0.065, 0.035, 20); b.rotateX(Math.PI / 2); b.translate(0, y, frontZ(S, 0, tOf(S, y)) + 0.06); parts.push({ g: b, mat: 'trim' }); });
    }
    return { parts, printable, bottom: kind === 'hoodie' ? S.hem - 0.45 : S.hem, shadowW: 4.2, view: { y: 0.1, dist: 16.8 } };
  }

  // ---------- кепка ----------
  function buildCap() {
    const parts = [], cx = 1.66, cy = 1.5, cz = 1.78, base = new V3(0, 0.05, -0.15);
    // купол: спереди выше, сзади ниже (как у бейсболки)
    const shape = (x, y, z) => new V3(x, base.y + (y - base.y) * (1 + 0.14 * (z - base.z) / cz), z);
    const crown = new THREE.SphereGeometry(1, 72, 28, 0, Math.PI * 2, 0, Math.PI / 2);
    crown.applyMatrix4(new THREE.Matrix4().compose(base, new THREE.Quaternion(), new V3(cx, cy, cz)));
    const cp = crown.attributes.position;
    for (let i = 0; i < cp.count; i++) { const v = shape(cp.getX(i), cp.getY(i), cp.getZ(i)); cp.setXYZ(i, v.x, v.y, v.z); }
    crown.computeVertexNormals();
    wrinkle(crown, (x, y, z) => 0.008 * Math.sin(x * 5 + z * 3));
    const knitCap = knit.clone(); knitCap.repeat.set(14, 5); knitCap.needsUpdate = true;
    parts.push({ g: crown, mat: 'fabric', normal: knitCap });
    const ell = (th, a) => shape(Math.sin(th) * Math.cos(a) * cx * 1.004, base.y + Math.cos(th) * cy * 1.004, base.z + Math.sin(th) * Math.sin(a) * cz * 1.004);
    // 6 панелей по 60°, передняя панель — по центру (без шва посередине лба)
    [0, 60, 120, 180, 240, 300].map(d => d * Math.PI / 180).forEach(a => {
      const pts = []; for (let i = 0; i <= 24; i++) pts.push(ell(i / 24 * Math.PI / 2 * 0.995, a)); parts.push({ g: tube(pts, 0.012, false, 48), mat: 'seam' });
    });
    const btn = new THREE.SphereGeometry(0.13, 20, 12); btn.scale(1, 0.45, 1); btn.translate(base.x, base.y + cy, base.z); parts.push({ g: btn, mat: 'fabric' });
    const sweat = []; for (let k = 0; k < 96; k++) { const a = k / 96 * Math.PI * 2; sweat.push(new V3(Math.cos(a) * cx, 0, Math.sin(a) * cz).add(base)); }
    parts.push({ g: tube(sweat, 0.025, true, 160), mat: 'fabric' });
    // козырёк: только спереди, длиннее по центру, края изогнуты вниз
    const rows = [];
    for (let j = 0; j <= 8; j++) {
      const s = j / 8, row = [];
      for (let i = 0; i <= 40; i++) {
        const d = lerp(-1.0, 1.0, i / 40), a = Math.PI / 2 + d, L = 1.32 * Math.pow(Math.cos(d), 2.2);
        const p = new V3(Math.cos(a) * cx, 0, Math.sin(a) * cz).add(base).add(new V3(Math.cos(a) * 0.6, 0, Math.sin(a)).normalize().multiplyScalar(L * s));
        p.y += -0.02 - s * (0.08 + 0.62 * Math.pow(Math.sin(d), 2));
        row.push(p);
      }
      rows.push(row);
    }
    parts.push({ g: grid(rows), mat: 'fabric' }, { g: tube(rows[8], 0.03, false, 80), mat: 'fabric' });
    parts.push({ g: tube(rows[7].map(p => p.clone().add(new V3(0, 0.01, 0))), 0.006, false, 80), mat: 'seam' }); // строчка у края
    // кепку показываем в лёгком повороте ¾ — так она читается как бейсболка
    return { parts, printable: [crown], bottom: -0.4, shadowW: 3.6, view: { y: 0.7, dist: 11.5, el: 0.26 }, frontRot: 0.42 };
  }

  // ---------- джоггеры без манжета ----------
  // у модели манжета — часть общей ткани, поэтому «без манжета» = штанины ниже колена распрямляем:
  // каждый срез штанины расширяем до ширины у колена (без сужения и резинки внизу), край остаётся открытым
  function straightLegs(src) {
    const g = src.clone(), p = g.attributes.position;
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, H = g.boundingBox.max.y - y0, yK = y0 + 0.5 * H, NBIN = 60;
    const bin = y => clamp(Math.floor((y - y0) / H * NBIN), 0, NBIN - 1);
    const st = [0, 1].map(() => Array.from({ length: NBIN }, () => ({ x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 })));
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y > yK) continue;
      const o = st[x < 0 ? 0 : 1][bin(y)];
      if (x < o.x0) o.x0 = x; if (x > o.x1) o.x1 = x; if (z < o.z0) o.z0 = z; if (z > o.z1) o.z1 = z;
    }
    const bk = bin(yK) - 1, yC = y0 + 0.09 * H;   // ниже yC — бывшая манжета (двойной слой резинки)
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i); if (y > yK) continue;
      const x = p.getX(i), z = p.getZ(i), s = x < 0 ? 0 : 1, o = st[s][bin(y)], r = st[s][bk];
      if (o.x1 <= o.x0 || r.x1 <= r.x0) continue;
      const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2, rx = (o.x1 - o.x0) / 2, rz = (o.z1 - o.z0) / 2;
      const tx = (r.x1 - r.x0) / 2 * 1.03, tz = (r.z1 - r.z0) / 2, rcx = (r.x0 + r.x1) / 2, rcz = (r.z0 + r.z1) / 2;
      if (y < yC) {
        // манжету раскладываем в ровную открытую трубку (оба слоя ложатся на одну поверхность)
        const a = Math.atan2((z - cz) / Math.max(0.01, rz), (x - cx) / Math.max(0.01, rx));
        p.setXYZ(i, rcx + tx * Math.cos(a), y, rcz + tz * Math.sin(a));
        continue;
      }
      let t = clamp((yK - y) / (yK - yC), 0, 1); t = t * t * (3 - 2 * t);
      const kx = 1 + (Math.min(1.9, tx / Math.max(0.01, rx)) - 1) * t, kz = 1 + (Math.min(1.9, tz / Math.max(0.01, rz)) - 1) * t;
      const ncx = cx + (rcx - cx) * t, ncz = cz + (rcz - cz) * t;
      p.setXYZ(i, ncx + (x - cx) * kx, y, ncz + (z - cz) * kz);
    }
    g.computeVertexNormals();
    return g;
  }

  // ---------- джоггеры ----------
  function buildJoggers(cuffOn = true) {
    const parts = [], printable = [];
    const W = 1.6, D = 0.82, n = 2.4;
    // резинка пояса
    const wb = []; for (const y of [2.95, 3.38]) { const r = []; for (let k = 0; k < N_AROUND; k++) { const [x, z] = se(k / N_AROUND * Math.PI * 2, W * 0.99, D * 0.99, n); r.push(new V3(x, y, z)); } wb.push(r); }
    parts.push({ g: loft(wb), mat: 'rib' }, { g: tube(wb[1], 0.04, true, 160), mat: 'rib' });
    // штанины идут от самого пояса; вверху их сечения «квадратнее» и перекрываются — по центру получается шов,
    // ниже шагового шва (~y 0.95) штанины расходятся
    const legX = y => y > 1.1 ? lerp(0.8, 0.74, (y - 1.1) / 1.9) : lerp(0.8, 0.76, (1.1 - y) / 5.2);
    const legR = y => y > 1.4 ? 0.87 : y > 0.4 ? lerp(0.87, 0.74, 1.4 - y) : y > -1.2 ? lerp(0.74, 0.64, (0.4 - y) / 1.6) : cuffOn ? lerp(0.64, 0.47, (-1.2 - y) / 2.92) : 0.65;
    [-1, 1].forEach(sg => {
      const rings = [], yTop = 2.98, yAnk = -4.12;
      for (let i = 0; i <= 34; i++) {
        const t = i / 34, y = lerp(yTop, yAnk, t), cxl = sg * legX(y), rx = legR(y), rz = rx * lerp(1.0, 0.96, t);
        const ne = y > 1.3 ? 3.4 : y > 0.5 ? lerp(3.4, 2, (1.3 - y) / 0.8) : 2, r = [];
        for (let k = 0; k < 48; k++) { const [x, z] = se(k / 48 * Math.PI * 2, rx, rz, ne); r.push(new V3(cxl + x, y, z)); }
        rings.push(r);
      }
      const g = loft(rings);
      wrinkle(g, (x, y, z) => (y < -2.9 ? 0.05 * Math.sin(y * 10 + x * 3) * ((-2.9 - y) / 1.2) : 0) + (Math.abs(y + 1.1) < 0.5 ? 0.02 * Math.sin(y * 14 + z * 4) : 0) + 0.01 * Math.sin(x * 6 + y * 2));
      parts.push({ g, mat: 'fabric' }); printable.push(g);
      if (cuffOn) {
        // манжета
        const cuff = []; for (const [y, r0] of [[yAnk + 0.04, 0.46], [yAnk - 0.42, 0.42]]) { const r = []; for (let k = 0; k < 48; k++) { const f = k / 48 * Math.PI * 2; r.push(new V3(sg * 0.76 + r0 * Math.cos(f), y, r0 * 0.96 * Math.sin(f))); } cuff.push(r); }
        parts.push({ g: loft(cuff), mat: 'rib' }, { g: tube(cuff[1], 0.03, true, 64), mat: 'rib' });
      } else parts.push({ g: tube(rings[rings.length - 1], 0.035, true, 64), mat: 'fabric' }); // открытый подгиб
      // шнурок
      const zf = D * 0.99 + 0.05;
      parts.push({ g: tube([new V3(sg * 0.12, 3.15, zf), new V3(sg * 0.17, 2.6, zf + 0.04), new V3(sg * 0.21, 2.15, zf + 0.06)], 0.03, false, 32), mat: 'fabric' });
      const tip = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 12); tip.translate(sg * 0.22, 2.05, zf + 0.06); parts.push({ g: tip, mat: 'trim' });
    });
    return { parts, printable, bottom: -4.6, shadowW: 3.2, view: { y: -0.2, dist: 16.8 } };
  }

  // ---------- реалистичные модели (GLB) ----------
  const glb = {};
  let loaderP = null, near = false;
  function loadGLB(item) {
    if (glb[item] || !GLB[item]) return;
    glb[item] = 'loading';
    loaderP = loaderP || import('/vendor/GLTFLoader.js').then(m => new m.GLTFLoader());
    loaderP.then(l => l.loadAsync(GLB[item])).then(g => {
      glb[item] = extract(g.scene);
      if (NB.item() === item) { lastItem = null; update(true); }
    }).catch(e => { glb[item] = 'failed'; console.warn('3D-модель не загрузилась:', item, e); });
  }
  // из сцены GLB — плоские float-геометрии в координатах мира + роль части и масштаб плитки трикотажа
  function extract(root) {
    root.updateMatrixWorld(true);
    const parts = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      const src = o.geometry, g = new THREE.BufferGeometry();
      ['position', 'normal', 'uv'].forEach(name => {
        const a = src.attributes[name]; if (!a) return;
        const n = a.itemSize, arr = new Float32Array(a.count * n);
        for (let i = 0; i < a.count; i++) { arr[i * n] = a.getX(i); arr[i * n + 1] = a.getY(i); if (n > 2) arr[i * n + 2] = a.getZ(i); }
        g.setAttribute(name, new THREE.BufferAttribute(arr, n));
      });
      if (src.index) g.setIndex(new THREE.BufferAttribute(src.index.array.slice(), 1));
      g.applyMatrix4(o.matrixWorld);
      const ud = o.userData || {}, role = ud.role || o.name || 'fabric', rep = ud.uvRepeat || [1, 1];
      let tex = null;
      if (role !== 'trim') { tex = (role === 'rib' ? rib : knit).clone(); tex.repeat.set(rep[0], rep[1]); tex.needsUpdate = true; }
      parts.push({ g, role, tex });
    });
    return parts;
  }
  function buildGLB(item, src, cuffOn = true) {
    const parts = [], printable = [], all = [], box = new THREE.Box3();
    if (item === 'joggers' && !cuffOn) src = src.map(pt => pt.role === 'fabric' ? Object.assign({}, pt, { g: straightLegs(pt.g) }) : pt);
    src.forEach(pt => {
      // кепка — гладкий твил, без трикотажной фактуры
      parts.push(pt.role === 'trim' ? { g: pt.g, mat: 'trim' } : { g: pt.g, mat: 'fabric', normal: item === 'cap' ? null : pt.tex, ns: 0.2, k: pt.role === 'cord' ? 0.88 : 1 });
      if (pt.role === 'fabric') printable.push(pt.g);
      all.push(pt.g);
      pt.g.computeBoundingBox(); box.union(pt.g.boundingBox);
    });
    const size = box.getSize(new V3()), fr = item === 'cap' ? 0.42 : 0, el = item === 'cap' ? 0.26 : 0.07;
    // камера: вся вещь в кадре 4:5 (по ширине учитываем поворот ¾)
    const tv = Math.tan(THREE.MathUtils.degToRad(15));
    const hw = Math.max(size.x, size.x * Math.cos(fr) + size.z * Math.sin(fr)) / 2, hh = size.y / 2 + Math.sin(el) * size.z / 2;
    const dist = Math.max(hh / tv, hw / (tv * 0.8)) * 1.08 + size.z / 2;
    return {
      parts, printable, occluders: all, bottom: box.min.y, shadowW: clamp(size.x * 0.62, 3, 5),
      view: { y: (box.min.y + box.max.y) / 2 + (el > 0.1 ? -size.y * 0.05 : 0), dist, el }, frontRot: fr
    };
  }

  // ---------- слой принта поверх ткани ----------
  // берём треугольники, смотрящие вперёд (или назад), UV — прямая проекция на сцену 720x900.
  // occ (для GLB): карта глубины «что ближе всего к зрителю», чтобы принт не попадал на внутренние слои ткани
  function overlay(geoms, side, occ) {
    const pos = [], nor = [], uv = [], sgn = side === 'front' ? 1 : -1;
    let depthAt = null;
    if (occ) {
      const G = 128, X0 = -6, CS = 12 / G, d = new Float32Array(G * G).fill(-1e9);
      const bin = (x, y) => { const i = Math.floor((x - X0) / CS), j = Math.floor((y - X0) / CS); return i < 0 || j < 0 || i >= G || j >= G ? -1 : j * G + i; };
      const put = (x, y, z) => { const b = bin(x, y); if (b >= 0 && z > d[b]) d[b] = z; };
      occ.forEach(g => {
        const p = g.attributes.position, ix = g.index.array;
        for (let i = 0; i < ix.length; i += 3) {
          const a = ix[i], b = ix[i + 1], c = ix[i + 2];
          const ax = p.getX(a), ay = p.getY(a), az = sgn * p.getZ(a), bx = p.getX(b), by = p.getY(b), bz = sgn * p.getZ(b), cx = p.getX(c), cy = p.getY(c), cz = sgn * p.getZ(c);
          put(ax, ay, az); put(bx, by, bz); put(cx, cy, cz);
          put((ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3);
          put((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); put((bx + cx) / 2, (by + cy) / 2, (bz + cz) / 2); put((ax + cx) / 2, (ay + cy) / 2, (az + cz) / 2);
        }
      });
      depthAt = (x, y) => { const b = bin(x, y); return b < 0 ? -1e9 : d[b]; };
    }
    geoms.forEach(g => {
      const p = g.attributes.position, n = g.attributes.normal, ix = g.index ? g.index.array : null, cnt = ix ? ix.length : p.count;
      for (let i = 0; i < cnt; i += 3) {
        const a = ix ? ix[i] : i, b = ix ? ix[i + 1] : i + 1, c = ix ? ix[i + 2] : i + 2;
        const nz = (n.getZ(a) + n.getZ(b) + n.getZ(c)) / 3 * sgn;
        if (nz < 0.1) continue;
        if (depthAt) {
          const mx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, my = (p.getY(a) + p.getY(b) + p.getY(c)) / 3, mz = sgn * (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
          const slope = Math.min(4, Math.sqrt(Math.max(0, 1 - nz * nz)) / nz);
          if (mz < depthAt(mx, my) - 0.12 - 0.1 * slope) continue;
        }
        for (const v of [a, b, c]) {
          const x = p.getX(v) + n.getX(v) * 0.006, y = p.getY(v) + n.getY(v) * 0.006, z = p.getZ(v) + n.getZ(v) * 0.006;
          pos.push(x, y, z); nor.push(n.getX(v), n.getY(v), n.getZ(v));
          uv.push((SW / 2 + sgn * x * 100) / SW, (SH / 2 + y * 100) / SH);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: prints[side].tex, transparent: true, depthWrite: false, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.renderOrder = 2; m.userData.side = side;
    return m;
  }

  // ---------- сборка вещи ----------
  let model = null, overlays = [], blockers = [], view = { y: 0.1, dist: 16.8 }, frontRot = 0;
  function build(item) {
    if (model) { group.remove(model); model.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.userData.side) o.material.dispose(); }); }
    fabricMats.forEach(m => m.dispose()); fabricMats = [];
    const mats = { fabric: fabric(knit), rib: fabric(rib), seam: fabric(knit, 0.62), trim: trimMat };
    const real = glb[item] && typeof glb[item] === 'object';
    if (!real && near) loadGLB(item);
    const cuffOn = NB.cuff ? NB.cuff() : true;
    const spec = real ? buildGLB(item, glb[item], cuffOn) : item === 'cap' ? buildCap() : item === 'joggers' ? buildJoggers(cuffOn) : buildTop(TORSO[item] ? item : 'tee');
    model = new THREE.Group(); blockers = [];
    spec.parts.forEach(pt => {
      let mat = mats[pt.mat];
      if (pt.normal !== undefined) { mat = fabric(pt.normal, pt.k || 1); if (pt.ns) mat.normalScale.set(pt.ns, pt.ns); }
      const mesh = new THREE.Mesh(pt.g, mat);
      model.add(mesh);
      if (spec.printable.indexOf(pt.g) < 0) blockers.push(mesh);
    });
    overlays = ['front', 'back'].map(s => overlay(spec.printable, s, spec.occluders));
    modelBox.makeEmpty();
    spec.parts.forEach(pt => { if (!pt.g.boundingBox) pt.g.computeBoundingBox(); modelBox.union(pt.g.boundingBox); });
    fillAnim = null; uFill.value = 1e6;
    overlays.forEach(o => model.add(o));
    group.add(model);
    shadow.position.set(0, spec.bottom - 0.08, 0); shadow.scale.set(spec.shadowW, spec.shadowW * 0.34, 1);
    view = spec.view; placeCamera();
    const fr = spec.frontRot || 0; tRot += fr - frontRot; frontRot = fr;
    setColor(NB.color());
  }
  function placeCamera() {
    const el = view.el || 0.07;
    camera.position.set(0, view.y + Math.sin(el) * view.dist, Math.cos(el) * view.dist);
    camera.lookAt(0, view.y, 0);
  }

  // ---------- принты ----------
  let lastItem = null, lastColor = null, lastCount = -1, lastCuff = true, pending = false, full = true, dirty = true;
  function renderPrints(showSel, onlySide) {
    ['front', 'back'].forEach(s => {
      if (onlySide && s !== onlySide) return;
      NB.renderPrint(s, prints[s].canvas, PR_SCALE, showSel);
      prints[s].tex.needsUpdate = true;
    });
    dirty = true;
  }
  function apply() {
    pending = false;
    const item = NB.item(), color = NB.color(), cnt = NB.layerCount(), cuff = NB.cuff ? NB.cuff() : true;
    let rebuilt = false;
    if (item !== lastItem || cuff !== lastCuff) { build(item); lastItem = item; lastCuff = cuff; full = true; rebuilt = true; }
    if (color !== lastColor) { setColor(color, !rebuilt && lastColor !== null); lastColor = color; full = true; }
    if (cnt !== lastCount) { lastCount = cnt; full = true; }
    renderPrints(true, full ? null : NB.side());
    full = false;
  }
  function update(forceFull) { if (forceFull) full = true; if (!pending) { pending = true; requestAnimationFrame(apply); } }

  // ---------- вращение и перетаскивание ----------
  let rotY = -0.7, tilt = 0, tRot = 0, tTilt = 0, drag = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hitAt(e, objs) {
    const r = cvs.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(objs, false)[0];
    return h && h.object.userData.side && h.uv ? { side: h.object.userData.side, x: h.uv.x * SW, y: (1 - h.uv.y) * SH } : null;
  }
  cvs.addEventListener('pointerdown', e => {
    cvs.setPointerCapture(e.pointerId);
    const h = hitAt(e, [...overlays, ...blockers]);
    if (h && NB.pickAt(h.side, h.x, h.y)) { drag = { layer: true, side: h.side }; cvs.style.cursor = 'grabbing'; return; }
    drag = { x0: e.clientX, y0: e.clientY, r0: tRot, t0: tTilt };
    cvs.style.cursor = 'grabbing';
  });
  cvs.addEventListener('pointermove', e => {
    if (drag && drag.layer) {
      const h = hitAt(e, overlays.filter(o => o.userData.side === drag.side));
      if (h) NB.dragTo(h.x, h.y);
      return;
    }
    if (drag) {
      tRot = drag.r0 + (e.clientX - drag.x0) * 0.011;
      tTilt = clamp(drag.t0 + (e.clientY - drag.y0) * 0.005, -0.3, 0.45);
      return;
    }
    const h = hitAt(e, [...overlays, ...blockers]);
    cvs.style.cursor = h && NB.hitAt(h.side, h.x, h.y) ? 'move' : 'grab';
  });
  const end = () => {
    if (!drag) return;
    if (drag.layer) NB.release();
    else {
      const f = Math.cos(tRot - frontRot);
      if (f < -0.3 && NB.side() === 'front') NB.setSide('back');
      else if (f > 0.3 && NB.side() === 'back') NB.setSide('front');
    }
    drag = null; cvs.style.cursor = 'grab';
  };
  cvs.addEventListener('pointerup', end); cvs.addEventListener('pointercancel', end);

  function face(side) {
    const target = (side === 'back' ? Math.PI : 0) + frontRot;
    tRot = target + Math.round((tRot - target) / (Math.PI * 2)) * Math.PI * 2; tTilt = 0;
  }

  // ---------- размер и цикл ----------
  function resize() {
    const w = Math.max(200, host.clientWidth), h = Math.round(w * 1.25);
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true;
  }
  new ResizeObserver(resize).observe(host);
  resize();
  // модели грузим, только когда конструктор близко к экрану
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    near = true; io.disconnect(); loadGLB(NB.item());
  }, { rootMargin: '600px 0px' });
  io.observe(host);
  (function loop() {
    requestAnimationFrame(loop);
    const dr = tRot - rotY, dt = tTilt - tilt;
    if (Math.abs(dr) > 1e-4 || Math.abs(dt) > 1e-4) { rotY += dr * 0.16; tilt += dt * 0.16; dirty = true; }
    if (fillAnim) {
      const t = Math.min(1, (performance.now() - fillAnim.t0) / 900), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      uFill.value = fillAnim.y0 + (fillAnim.y1 - fillAnim.y0) * e; dirty = true;
      if (t >= 1) { fillAnim = null; uFill.value = 1e6; }
    }
    if (!dirty) return;
    group.rotation.set(tilt, rotY, 0);
    renderer.render(scene, camera); dirty = false;
  })();

  // снимок для заказа: вещь строго спереди/сзади, без рамок выделения
  function capture(side, w, h) {
    const pr = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2());
    renderPrints(false);
    group.rotation.set(0, (side === 'back' ? Math.PI : 0) + frontRot, 0);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    out.getContext('2d').drawImage(cvs, 0, 0, w, h);
    renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); camera.aspect = size.x / size.y; camera.updateProjectionMatrix();
    renderPrints(true);
    return out;
  }

  if (document.fonts) document.fonts.addEventListener('loadingdone', () => update(true));
  window.Norm3D = { ready: true, update, face, capture, reset: () => face(NB.side()) };
  apply();
  NB.redraw();
}

// карта нормалей из функции высоты
function normalTex(hf, strength) {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = hf(x, y);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + (x + 1) % S] - h[y * S + (x - 1 + S) % S], dy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
    let nx = -dx * strength, ny = -dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// мягкая тень под вещью
function shadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
