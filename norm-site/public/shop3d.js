// 3D-карточки магазина Norm by Azastorm: вещь в карточке можно крутить колесом мыши (на телефоне — пальцем вбок).
// Модели — облегчённые GLB из /models/card, принты вырезаны из фото вещей (/prints; инструмент — Desktop\3d-models\prep-prints.js).
// Один WebGL-рендерер на страницу рисует по очереди все карточки, каждую — в её собственный <canvas>.
// Кроссовки — «пластинка» с фото, которая поворачивается так же. Если 3D недоступно — карточки остаются с фото.
import * as THREE from '/vendor/three.module.min.js';

const V = '?v=1'; // поменять при обновлении моделей или принтов (они кэшируются браузером на неделю)
const MODEL = kind => '/models/card/' + kind + '.glb' + V;
const PRINT = id => '/prints/' + id + '.webp' + V;

// физическая вещь: модель, принт спереди/сзади (или логотип сбоку у кепок)
const G = {
  eagle: { kind: 'tee', front: 'eagle-front' },
  letter: { kind: 'tee', front: 'letter-front', back: 'letter-back' },
  silence: { kind: 'tee', back: 'silence-back' },
  sigwhite: { kind: 'teeov', front: 'sigwhite-front', back: 'sigwhite-back' },
  smwhite: { kind: 'teeov', front: 'smwhite-front', back: 'smwhite-back' },
  ozbtee: { kind: 'teeov', back: 'ozbtee-back' },
  fromzero: { kind: 'teeov', front: 'fromzero-front', back: 'fromzero-back' },
  golden: { kind: 'teeov', back: 'golden-back' },
  twotee: { kind: 'teeov', front: 'twotee-front', back: 'twotee-back' },
  signavy: { kind: 'teeov', front: 'signavy-front', back: 'signavy-back' },
  ozbshorts: { kind: 'shorts', front: 'ozbshorts-front' },
  normshorts: { kind: 'shorts', front: 'normshorts-front' },
  swshorts: { kind: 'shorts', front: 'swshorts-front', back: 'swshorts-back' },
  twopants: { kind: 'pants', front: 'twopants-front', back: 'twopants-back' },
  swpants: { kind: 'pants', front: 'swpants-front', back: 'swpants-back' },
  rider: { kind: 'polo', front: 'rider-front', back: 'rider-back' },
  alhoodie: { kind: 'hoodie', back: 'alhoodie-back' },
  burg: { kind: 'hoodie', front: 'burg-front', back: 'burg-back' },
  black: { kind: 'hoodie', front: 'black-front', back: 'black-back' },
  nfp: { kind: 'hoodie', front: 'nfp-front', back: 'nfp-back' },
  zipset: { kind: 'hoodie', front: 'zipset-front', back: 'zipset-back' },
  swzip: { kind: 'hoodie', front: 'swzip-front' },
  capblack: { kind: 'cap', logo: 'capblack-logo' },
  capnavy: { kind: 'cap', logo: 'capnavy-logo' }
};
// товар → вещь и сторона, которой она повёрнута сначала (часть товаров — одна вещь, снятая спереди и сзади)
const P = {
  p01: ['eagle', 'front'], p02: ['sigwhite', 'front'], p03: ['letter', 'front'], p04: ['smwhite', 'front'], p05: ['twopants', 'front'],
  p06: ['ozbtee', 'back'], p07: ['fromzero', 'back'], p08: ['sigwhite', 'back'], p09: ['silence', 'back'], p10: ['golden', 'back'],
  p11: ['smwhite', 'back'], p12: ['twotee', 'back'], p13: ['ozbshorts', 'front'], p14: ['normshorts', 'front'], p15: ['swshorts', 'front'],
  p16: ['signavy', 'front'], p17: ['capblack', 'side'], p18: ['swshorts', 'back'], p19: ['signavy', 'back'], p20: ['swpants', 'front'],
  p21: ['capnavy', 'side'], p22: ['rider', 'front'], p23: ['rider', 'back'], p24: ['alhoodie', 'back'], p25: ['burg', 'front'],
  p26: ['black', 'front'], p27: ['nfp', 'front'], p28: ['nfp', 'back'], p29: ['zipset', 'front'], p30: ['swzip', 'front']
};
// логотип на боку кепки: центр (z, y) и ширина в долях размеров модели
const CAP_LOGO = { z: 0.44, y: 0.6, w: 0.22 };
// насколько плотно вещь заполняет карточку по ширине (у худи широко расставлены рукава — приближаем)
const FILL = { hoodie: 0.84 };

const REDUCE = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
let gl = null; // { renderer, scene, camera, shadow, knit, rib }
let meta = null, loader = null;
const kinds = {}, garments = {}, texCache = {};
const cards = new Map(); // .pcard → состояние карточки

function initGL() {
  if (gl !== null) return gl;
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    if (!renderer.getContext()) throw new Error('no webgl');
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    // студийный свет, как в конструкторе
    scene.add(new THREE.HemisphereLight(0xffffff, 0x24262e, 1.0));
    const key = new THREE.DirectionalLight(0xfff6ec, 3.2); key.position.set(6, 8, 7); scene.add(key);
    const fill = new THREE.DirectionalLight(0xdfe7ff, 0.9); fill.position.set(-8, 1, 6); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xc3d2ff, 1.8); rim.position.set(-5, 5, -8); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0xffffff, 1.1); rim2.position.set(7, 2, -6); scene.add(rim2);
    const top = new THREE.DirectionalLight(0xffffff, 0.7); top.position.set(0, 10, 1); scene.add(top);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    const camera = new THREE.PerspectiveCamera(26, 0.8, 0.1, 200);
    const knit = normalTex((x, y) => { const v = Math.abs((x % 8) / 8 - 0.5) * 2; return (Math.sin(((y % 6) / 6 + v * 0.5) * Math.PI * 2) * 0.5 + 0.5) * 0.75 + Math.random() * 0.25; }, 1.1);
    const rib = normalTex(x => Math.sin(x / 256 * Math.PI * 2 * 24) * 0.5 + 0.5 + Math.random() * 0.08, 1.6);
    gl = { renderer, scene, camera, shadow, knit, rib, current: null };
  } catch (e) { console.warn('3D-карточки недоступны:', e); gl = false; }
  return gl;
}

// ---------- модели ----------
function loadKind(kind) {
  if (kinds[kind]) return kinds[kind];
  loader = loader || import('/vendor/GLTFLoader.js').then(m => new m.GLTFLoader());
  return (kinds[kind] = loader.then(l => l.loadAsync(MODEL(kind))).then(g => prepKind(kind, g.scene)));
}
function prepKind(kind, root) {
  root.updateMatrixWorld(true);
  const parts = [], box = new THREE.Box3();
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
    g.applyMatrix4(o.matrixWorld); g.computeBoundingBox(); box.union(g.boundingBox);
    const ud = o.userData || {};
    parts.push({ g, role: ud.role || 'fabric', rep: ud.uvRepeat || [1, 1] });
  });
  const printable = parts.filter(p => p.role === 'fabric').map(p => p.g), all = parts.map(p => p.g);
  const ov = kind === 'cap' ? { side: overlayGeo(printable, all, 'x', 1, box) } : { front: overlayGeo(printable, all, 'z', 1, box), back: overlayGeo(printable, all, 'z', -1, box) };
  // камера: вещь целиком в кадре при любом повороте
  const size = box.getSize(new THREE.Vector3()), el = kind === 'cap' ? 0.32 : 0.1;
  const tv = Math.tan(THREE.MathUtils.degToRad(13)), aspect = 0.8;
  const hw = Math.max(size.x, size.z) / 2 * 1.02 * (FILL[kind] || 1), hh = size.y / 2 + Math.sin(el) * size.z / 2;
  const dist = Math.max(hh / tv, hw / (tv * aspect)) * 1.1 + Math.max(size.x, size.z) / 2;
  return { kind, parts, box, size, ov, view: { y: (box.min.y + box.max.y) / 2 - (kind === 'cap' ? size.y * 0.06 : 0), dist, el } };
}

// слой принта поверх ткани: треугольники, смотрящие вдоль оси (z — перед/спина, x — бок),
// UV — прямая проекция на рамку модели. Карта глубины отсекает внутренние слои ткани.
function overlayGeo(geoms, occ, axis, sgn, box) {
  const A = axis === 'z' ? 0 : 2, D = axis === 'z' ? 2 : 0; // A — горизонтальная ось картинки, D — глубина
  const lo = [box.min.x, box.min.y, box.min.z], hi = [box.max.x, box.max.y, box.max.z];
  const G = 128, a0 = lo[A], a1 = hi[A], b0 = lo[1], b1 = hi[1], d = new Float32Array(G * G).fill(-1e9);
  const bin = (a, b) => { const i = Math.floor((a - a0) / (a1 - a0) * G), j = Math.floor((b - b0) / (b1 - b0) * G); return i < 0 || j < 0 || i >= G || j >= G ? -1 : j * G + i; };
  const put = (a, b, z) => { const k = bin(a, b); if (k >= 0 && z > d[k]) d[k] = z; };
  const co = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)];
  occ.forEach(g => {
    const p = g.attributes.position, ix = g.index ? g.index.array : null, cnt = ix ? ix.length : p.count;
    for (let i = 0; i < cnt; i += 3) {
      const v = [0, 1, 2].map(j => co(p, ix ? ix[i + j] : i + j));
      v.forEach(q => put(q[A], q[1], sgn * q[D]));
      put((v[0][A] + v[1][A] + v[2][A]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, sgn * (v[0][D] + v[1][D] + v[2][D]) / 3);
    }
  });
  const pos = [], nor = [], uv = [];
  const w = a1 - a0, h = b1 - b0, gap = Math.max(w, h) * 0.02;
  geoms.forEach(g => {
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index ? g.index.array : null, cnt = ix ? ix.length : p.count;
    for (let i = 0; i < cnt; i += 3) {
      const id = [0, 1, 2].map(j => ix ? ix[i + j] : i + j), v = id.map(k => co(p, k)), nv = id.map(k => co(n, k));
      const nd = (nv[0][D] + nv[1][D] + nv[2][D]) / 3 * sgn;
      if (nd < 0.12) continue;
      const ma = (v[0][A] + v[1][A] + v[2][A]) / 3, mb = (v[0][1] + v[1][1] + v[2][1]) / 3, mz = sgn * (v[0][D] + v[1][D] + v[2][D]) / 3;
      const slope = Math.min(4, Math.sqrt(Math.max(0, 1 - nd * nd)) / nd), k = bin(ma, mb);
      if (k >= 0 && mz < d[k] - gap - gap * 0.8 * slope) continue;
      for (let j = 0; j < 3; j++) {
        const q = v[j], m = nv[j];
        pos.push(q[0] + m[0] * 0.008, q[1] + m[1] * 0.008, q[2] + m[2] * 0.008); nor.push(m[0], m[1], m[2]);
        // перед — как на фото; спина и бок — зеркально, как смотрит человек, стоящий сзади (сбоку)
        const u = axis === 'z' ? (sgn > 0 ? (q[0] - a0) / w : (a1 - q[0]) / w) : (sgn > 0 ? (a1 - q[2]) / w : (q[2] - a0) / w);
        uv.push(u, (q[1] - b0) / h);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function texture(id) {
  if (texCache[id]) return texCache[id];
  return (texCache[id] = new Promise((ok, no) => new THREE.TextureLoader().load(PRINT(id), t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; ok(t); }, undefined, no)));
}
function loadMeta() { return meta || (meta = fetch('/prints/prints.json' + V).then(r => r.json())); }

// ---------- вещь в сборе ----------
function garment(gid) {
  if (garments[gid]) return garments[gid];
  const spec = G[gid];
  return (garments[gid] = Promise.all([loadKind(spec.kind), loadMeta()]).then(([K, M]) => {
    const ids = [spec.front, spec.back, spec.logo].filter(Boolean);
    return Promise.all(ids.map(texture)).then(() => build(spec, K, M));
  }));
}
function build(spec, K, M) {
  const g = gl, info = M[spec.front || spec.back || spec.logo] || {};
  const base = new THREE.Color(info.color || '#888888');
  const group = new THREE.Group();
  K.parts.forEach(pt => {
    let mat;
    if (pt.role === 'trim') mat = new THREE.MeshStandardMaterial({ color: 0xd9dbe0, roughness: 0.35, metalness: 0.15 });
    else {
      const nt = spec.kind === 'cap' ? null : (pt.role === 'rib' ? g.rib : g.knit).clone();
      if (nt) { nt.repeat.set(pt.rep[0], pt.rep[1]); nt.needsUpdate = true; }
      mat = new THREE.MeshPhysicalMaterial({ roughness: 0.92, metalness: 0, sheen: 0.55, sheenRoughness: 0.8, normalMap: nt, normalScale: new THREE.Vector2(0.22, 0.22), side: THREE.DoubleSide });
      mat.color.copy(base).multiplyScalar(pt.role === 'cord' ? 0.88 : 1);
      mat.sheenColor.copy(base).lerp(new THREE.Color(0xffffff), 0.35).multiplyScalar(0.45);
    }
    group.add(new THREE.Mesh(pt.g, mat));
  });
  const decal = (geo, id, fit) => texCache[id].then(t0 => {
    const t = t0.clone(); t.needsUpdate = true; fit(t);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.renderOrder = 2; group.add(m);
  });
  const s = K.size, jobs = [];
  // принт растягиваем по высоте вещи, по ширине — с сохранением пропорций фото
  const fitHeight = id => t => { const a = (M[id] || {}).aspect || 1, k = s.x / (s.y * a); t.repeat.set(k, 1); t.offset.set(0.5 - 0.5 * k, 0); };
  if (spec.front) jobs.push(decal(K.ov.front, spec.front, fitHeight(spec.front)));
  if (spec.back) jobs.push(decal(K.ov.back, spec.back, fitHeight(spec.back)));
  if (spec.logo) jobs.push(decal(K.ov.side, spec.logo, t => {
    const a = (M[spec.logo] || {}).aspect || 1, uw = CAP_LOGO.w, vh = CAP_LOGO.w * s.z / a / s.y;
    t.repeat.set(1 / uw, 1 / vh); t.offset.set(-(CAP_LOGO.z - uw / 2) / uw, -(CAP_LOGO.y - vh / 2) / vh);
  }));
  return Promise.all(jobs).then(() => ({ group, K }));
}

// ---------- отрисовка карточки ----------
function draw(c) {
  if (!c.ready || !gl) return;
  const { renderer, scene, camera, shadow } = gl, K = c.K;
  const W = c.canvas.width, H = c.canvas.height;
  if (!W || !H) return;
  if (gl.current !== c.group) { if (gl.current) scene.remove(gl.current); scene.add(c.group); gl.current = c.group; }
  c.group.rotation.y = c.yaw;
  const sz = renderer.getSize(new THREE.Vector2());
  if (sz.x !== W || sz.y !== H) renderer.setSize(W, H, false);
  const v = K.view;
  camera.aspect = W / H; camera.updateProjectionMatrix();
  camera.position.set(0, v.y + Math.sin(v.el) * v.dist, Math.cos(v.el) * v.dist); camera.lookAt(0, v.y, 0);
  const sw = Math.min(Math.max(K.size.x, K.size.z) * 0.6, 5);
  shadow.position.set(0, K.box.min.y - 0.06, 0); shadow.scale.set(sw, sw * 0.42, 1);
  renderer.render(scene, camera);
  c.ctx.clearRect(0, 0, W, H); c.ctx.drawImage(renderer.domElement, 0, 0);
}
function sizeCanvas(c) {
  const r = c.host.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
  if (c.canvas.width !== W || c.canvas.height !== H) { c.canvas.width = W; c.canvas.height = H; return true; }
  return false;
}

// ---------- вращение: колесо, перетаскивание, инерция ----------
// Вещи в 3D останавливаются под любым углом. «Пластинка» кроссовок — всегда на одной из сторон (фото или оборот):
// щелчок колеса переворачивает её целиком, а после перетаскивания она доворачивается до ближайшей стороны.
function spin(c) {
  const plate = c.type === 'plate', PI = Math.PI;
  // «пластинку» ловим по всему фото: повёрнутая ребром, она почти не занимает места, и колесо листало бы страницу
  const el = plate ? c.host : c.canvas;
  const spun = () => c.card.classList.add('spun');
  const step = now => {
    const dt = Math.min(0.05, (now - (c.t || now)) / 1000); c.t = now;
    if (c.dragging) { c.raf = requestAnimationFrame(step); return; }
    if (Math.abs(c.vel) > 0.002) { c.target += c.vel * dt * 60; c.vel *= Math.pow(0.9, dt * 60); }
    const diff = c.target - c.yaw;
    c.yaw += REDUCE ? diff : diff * Math.min(1, dt * 12);
    c.apply();
    if (Math.abs(diff) > 0.0005 || Math.abs(c.vel) > 0.002) c.raf = requestAnimationFrame(step);
    else { c.yaw = c.target; c.apply(); c.raf = 0; c.t = 0; }
  };
  const kick = () => { if (!c.raf) { c.t = 0; c.raf = requestAnimationFrame(step); } };
  const face = a => Math.round(a / PI) * PI;
  // «пластинка» после перетаскивания (g0 — угол в начале, с учётом броска пальцем): на ближайшую сторону;
  // если её сдвинули с места на 20° и больше — на следующую, а случайный сдвиг на пару градусов — обратно
  const settle = g0 => {
    const f0 = face(g0), rest = Math.abs(g0 - f0) < 0.2, drag = c.target - g0;
    const a = c.target + Math.max(-PI, Math.min(PI, c.vel * 10));
    let fin = face(a);
    if (rest && Math.abs(drag) < 0.1) fin = f0;
    else if (rest && fin === f0 && Math.abs(a - g0) > 0.35) fin = f0 + Math.sign(a - g0) * PI;
    c.target = fin; c.vel = 0;
  };
  let wacc = 0, wt = 0, wlock = 0, wsnap = 0;
  el.addEventListener('wheel', e => {
    e.preventDefault(); // по желанию владельца: колесо над карточкой всегда крутит вещь
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
    const d = (Math.abs(dx) > Math.abs(dy) ? dx : dy) * 0.0045;
    spun(); c.vel = 0;
    if (!plate) { c.target += d; kick(); return; }
    // кроссовки: щелчок колеса (или ~80px на тачпаде) — переворот на другую сторону, не чаще ~4 раз в секунду
    const now = performance.now();
    if (now - wt > 200) wacc = 0;
    wt = now; wacc += d;
    let f = face(c.target);
    if (Math.abs(wacc) >= 0.35 && now >= wlock) { f += Math.sign(wacc) * PI; wacc = 0; wlock = now + 240; }
    c.target = f + Math.max(-0.35, Math.min(0.35, wacc)) * 0.6; // до переворота — лёгкий отклик на прокрутку
    clearTimeout(wsnap); wsnap = setTimeout(() => { wacc = 0; c.target = face(c.target); kick(); }, 220);
    kick();
  }, { passive: false });
  let sx = 0, sy = 0, lx = 0, lt = 0, g0 = 0, moved = false;
  el.addEventListener('dragstart', e => e.preventDefault()); // мышью крутим вещь, а не утаскиваем картинку
  el.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    sx = lx = e.clientX; sy = e.clientY; lt = performance.now(); moved = false; c.dragging = true; c.vel = 0;
    el.setPointerCapture && el.setPointerCapture(e.pointerId); kick();
  });
  el.addEventListener('pointermove', e => {
    if (!c.dragging) return;
    const dx = e.clientX - lx, now = performance.now();
    // вещь подхватываем там, где она сейчас, — без рывка
    if (!moved && Math.abs(e.clientX - sx) > 6 && Math.abs(e.clientX - sx) > Math.abs(e.clientY - sy)) { moved = true; c.target = g0 = c.yaw; el.classList.add('drag'); spun(); }
    if (moved) { c.target += dx * 0.012; c.yaw = c.target; c.vel = dx * 0.012 / Math.max(1, (now - lt) / 16.7); c.apply(); }
    lx = e.clientX; lt = now;
  });
  const up = () => {
    if (!c.dragging) return; c.dragging = false; el.classList.remove('drag');
    if (REDUCE) c.vel = 0;
    if (plate && moved) settle(g0);
    kick();
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  // после вращения клик не открывает товар
  el.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}

// ---------- подключение к карточкам ----------
const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries => entries.forEach(en => {
  const c = cards.get(en.target); if (!c) return;
  c.visible = en.isIntersecting;
  if (en.isIntersecting && !c.started) start(c);
}), { rootMargin: '300px 0px' }) : null;

function start(c) {
  c.started = true;
  if (c.type === 'plate') return;
  if (!initGL()) return;
  garment(c.gid).then(({ group, K }) => {
    c.group = group; c.K = K; c.ready = true;
    sizeCanvas(c); draw(c);
    c.card.classList.add('is3d');
  }).catch(e => console.warn('3D-карточка не собралась:', c.gid, e));
}

function attach(grid) {
  if (!grid) return;
  for (const [el, c] of cards) if (!el.isConnected) { if (io) io.unobserve(el); cards.delete(el); }
  grid.querySelectorAll('.pcard').forEach(card => {
    if (cards.has(card)) return;
    const pid = card.dataset.pid, host = card.querySelector('.ph'); if (!host) return;
    if (P[pid]) {
      const [gid, side] = P[pid];
      const canvas = document.createElement('canvas'); canvas.className = 'g3'; canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas); host.insertAdjacentHTML('beforeend', '<span class="rot3d" aria-hidden="true">3D ⟲</span>');
      // сначала — та сторона, что на фото, чуть в три четверти
      const yaw = side === 'back' ? Math.PI - 0.28 : side === 'side' ? -1.05 : 0.28;
      const c = { type: '3d', card, host, canvas, ctx: canvas.getContext('2d'), gid, yaw, target: yaw, vel: 0 };
      c.apply = () => draw(c);
      cards.set(card, c); spin(c); if (io) io.observe(card); else start(c);
    } else if (card.classList.contains('shoe')) {
      // кроссовки: фото на «пластинке», с обратной стороны — бренд и модель
      const img = host.querySelector('img'); if (!img) return;
      img.draggable = false;
      const plate = document.createElement('div'); plate.className = 'plate3d';
      const back = document.createElement('div'); back.className = 'pl-back';
      const brand = card.querySelector('.brand'), name = card.querySelector('.nm b');
      back.innerHTML = '<span>' + (brand ? brand.textContent : '') + '</span><b>' + (name ? name.textContent : '') + '</b><i>Norm by Azastorm</i>';
      img.replaceWith(plate); plate.appendChild(img); plate.appendChild(back);
      host.classList.add('plate-host'); host.insertAdjacentHTML('beforeend', '<span class="rot3d" aria-hidden="true">3D ⟲</span>');
      const c = { type: 'plate', card, host, plate, yaw: 0, target: 0, vel: 0 };
      c.apply = () => { plate.style.transform = 'rotateY(' + (c.yaw * 180 / Math.PI).toFixed(2) + 'deg)'; };
      cards.set(card, c); spin(c); card.classList.add('is3d');
    }
  });
}

// при изменении размеров окна — перерисовать видимые карточки
let rz = 0;
window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { for (const c of cards.values()) if (c.type === '3d' && c.ready) { sizeCanvas(c); if (c.visible) draw(c); } }, 150); });

window.NormShop3D = { attach };
attach(document.getElementById('shopGrid'));

// ---------- вспомогательное ----------
function normalTex(hf, strength) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), img = g.createImageData(S, S), h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = hf(x, y);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + (x + 1) % S] - h[y * S + (x - 1 + S) % S], dy = h[((y + 1) % S) * S + x] - h[((y - 1 + S) % S) * S + x];
    let nx = -dx * strength, ny = -dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * S + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function shadowTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.32)'); gr.addColorStop(0.6, 'rgba(0,0,0,.1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}
