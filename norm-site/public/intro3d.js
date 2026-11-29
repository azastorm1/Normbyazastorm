// Norm by Azastorm — 3D-заставка: цифровой глаз → космос внутри зрачка → яркая звезда → логотип NORM из частиц.
// Камерой управляет посетитель: колесо мыши (на телефоне — два пальца; можно и одним пальцем вверх-вниз).
// Запускается из intro.js: run({ canvas, touch, ready, progress, finish, fail }) → { dispose }.
// Текстуры планет — Solar System Scope (CC BY 4.0), лежат в /space.
import * as THREE from '/vendor/three.module.min.js';

const V = '?v=1';
const TEX = name => '/space/' + name + '.webp' + V;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// фазы по общему прогрессу 0…1
const P_EYE = 0.3;               // глаз: наезд камеры и «падение» в зрачок
const P_FLY0 = 0.22, P_FLY1 = 0.88;  // полёт по космосу
const P_NEAR0 = 0.86, P_NEAR1 = 0.945; // подлёт к звезде, вспышка
const P_LOGO = 0.93;             // частицы звезды собираются в NORM
const WHEEL_PX = 4000;           // столько пикселей прокрутки колеса — весь путь

export function run(o) {
  const canvas = o.canvas, touch = !!o.touch;
  const weak = touch || (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
  const Q = weak
    ? { dpr: Math.min(window.devicePixelRatio || 1, 1.5), farStars: 2200, nearStars: 1000, dust: 450, rocks: 200, logo: 9000, seg: 40, nebula: 5 }
    : { dpr: Math.min(window.devicePixelRatio || 1, 1.75), farStars: 6000, nearStars: 2800, dust: 800, rocks: 520, logo: 22000, seg: 64, nebula: 8 };
  let dpr = Q.dpr;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !weak, powerPreference: 'high-performance', alpha: false });
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 недоступен');
  } catch (e) { o.fail && o.fail(e); return { dispose() {} }; }
  let failed = false;
  const fail = e => { if (failed) return; failed = true; console.warn('Заставка 3D остановлена:', e); o.fail && o.fail(e); };
  renderer.debug.onShaderError = (gl, prog, vs, fs) => { console.error('Шейдер заставки:', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)); fail('shader'); };
  renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.autoClear = false;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  let W = 0, H = 0, disposed = false;

  // ================= ГЛАЗ (полноэкранный шейдер поверх космоса; зрачок прозрачный — сквозь него виден космос) =================
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const overlay = new THREE.Scene();
  const quad = new THREE.PlaneGeometry(2, 2);
  const QUAD_VS = 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const eyeU = {
    uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uZoom: { value: 1 }, uFit: { value: 0.5 },
    uDil: { value: 0 }, uBlink: { value: 1 }, uEnergy: { value: 0 }, uAlpha: { value: 1 }, uOpen: { value: 0 }, uShift: { value: 0 },
    uLook: { value: new THREE.Vector2() }, uCenter: { value: new THREE.Vector2() }
  };
  const eye = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: eyeU, vertexShader: QUAD_VS, fragmentShader: EYE_FS,
    transparent: true, depthTest: false, depthWrite: false
  }));
  eye.frustumCulled = false; eye.renderOrder = 1; overlay.add(eye);
  // затемнение космоса перед логотипом и вспышка звезды
  const blackU = { uA: { value: 0 } };
  const black = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: blackU, vertexShader: QUAD_VS, fragmentShader: 'uniform float uA; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uA); }',
    transparent: true, depthTest: false, depthWrite: false
  }));
  black.frustumCulled = false; black.renderOrder = 2; overlay.add(black);
  const flashU = { uF: { value: 0 }, uRes: eyeU.uRes };
  const flash = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: flashU, vertexShader: QUAD_VS, fragmentShader: `
      uniform float uF; uniform vec2 uRes;
      void main(){
        vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y; float r = length(p);
        vec3 c = mix(vec3(1.0, 0.98, 0.93), vec3(1.0, 0.66, 0.26), clamp(smoothstep(0.0, 0.95, r) * 0.6 + (1.0 - uF) * 0.9, 0.0, 1.0));
        float k = pow(uF, 1.4) * exp(-r * r * (4.5 - 4.3 * uF));
        gl_FragColor = vec4(c * k * 1.1, 1.0);
      }`,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending
  }));
  flash.frustumCulled = false; flash.renderOrder = 3; overlay.add(flash);

  // ================= КОСМОС =================
  const space = new THREE.Scene();
  space.fog = new THREE.FogExp2(0x020206, 0.00022);
  const cam = new THREE.PerspectiveCamera(56, 1, 0.5, 30000);
  const SUN = new THREE.Vector3(-430, 60, -540);
  const STAR = new THREE.Vector3(0, 10, -4620);
  const sunLight = new THREE.PointLight(0xfff0dc, 3.6, 0, 0); sunLight.position.copy(SUN);
  space.add(sunLight, new THREE.AmbientLight(0x4a5272, 1.0));
  const texLoader = new THREE.TextureLoader();
  const loadTex = (name, cb, color = true) => texLoader.load(TEX(name), t => {
    if (disposed) { t.dispose(); return; }
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso; cb(t);
  }, undefined, () => {});
  const spinners = [], updaters = [];

  // --- текстуры-«свечения», нарисованные на холсте ---
  const canvasTex = (w, h, draw, srgb = true) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const glowTex = canvasTex(256, 256, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.1, 'rgba(255,250,235,.9)'); r.addColorStop(0.3, 'rgba(255,220,170,.32)');
    r.addColorStop(0.6, 'rgba(255,190,120,.07)'); r.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
  const raysTex = canvasTex(1024, 1024, (g, s) => {
    const R = rng(11); g.translate(s / 2, s / 2); g.globalCompositeOperation = 'lighter';
    const ray = (a, len, w, al) => {
      g.save(); g.rotate(a);
      const gr = g.createLinearGradient(0, 0, len, 0);
      gr.addColorStop(0, 'rgba(255,240,210,' + al + ')'); gr.addColorStop(0.5, 'rgba(255,210,140,' + al * 0.35 + ')'); gr.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.closePath(); g.fill(); g.restore();
    };
    for (let i = 0; i < 120; i++) ray(R() * Math.PI * 2, s * (0.1 + R() * 0.36), 0.5 + R() * 1.6, 0.05 + R() * 0.28);
    for (let i = 0; i < 4; i++) ray(i * Math.PI / 2, s * 0.495, 3.2, 0.95);
    for (let i = 0; i < 4; i++) ray(Math.PI / 4 + i * Math.PI / 2, s * 0.3, 1.6, 0.45);
  });
  const streakTex = canvasTex(512, 64, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.abs(x / w - 0.5) * 2, dy = Math.abs(y / h - 0.5) * 2;
      const v = Math.pow(1 - dx, 2.2) * Math.exp(-dy * dy * 9) * 255, i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = v;
    }
    g.putImageData(img, 0, 0);
  });
  const sprite = (tex, color, opacity, scale) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    s.scale.setScalar(scale); return s;
  };

  // --- звёзды: дальняя сфера и звёзды вокруг пути (дают параллакс) ---
  const STAR_VS = `
    attribute float aSize; attribute vec3 aColor; attribute float aPh;
    uniform float uTime, uPx, uAtt; varying vec3 vC;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float s = aSize * uPx * (uAtt > 0.5 ? 240.0 / max(-mv.z, 1.0) : 1.0);
      gl_PointSize = clamp(s, 1.0, 7.0 * uPx);
      vC = aColor * (0.7 + 0.3 * sin(uTime * (0.7 + aPh * 2.4) + aPh * 37.0)) * clamp(s / uPx, 0.35, 1.0);
    }`;
  const STAR_FS = 'varying vec3 vC; void main(){ float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vC * a * a, 1.0); }';
  const pxU = { value: dpr };
  const starPoints = (n, place, att, seed, sizeA, sizeB) => {
    const R = rng(seed), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      place(R, v); pos.set([v.x, v.y, v.z], i * 3);
      const t = R(); // цвет звезды: голубые, белые, золотистые
      const c = t < 0.2 ? [0.7, 0.8, 1.0] : t < 0.75 ? [1.0, 0.97, 0.92] : t < 0.93 ? [1.0, 0.86, 0.6] : [1.0, 0.7, 0.45];
      const b = 0.45 + R() * 0.75; col.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
      size[i] = sizeA + Math.pow(R(), 4) * sizeB; ph[i] = R();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: timeU, uPx: pxU, uAtt: { value: att ? 1 : 0 } }, vertexShader: STAR_VS, fragmentShader: STAR_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    m.frustumCulled = false; space.add(m); return m;
  };
  const timeU = { value: 0 };
  starPoints(Q.farStars, (R, v) => {
    const u = R() * 2 - 1, a = R() * Math.PI * 2, r = 7000 + R() * 2500, s = Math.sqrt(1 - u * u);
    v.set(Math.cos(a) * s * r, u * r * 0.8, Math.sin(a) * s * r - 1500);
  }, false, 3, 1.1, 2.4);
  starPoints(Q.nearStars, (R, v) => {
    let x, y; do { x = (R() * 2 - 1) * 1300; y = (R() * 2 - 1) * 850; } while (Math.abs(x) < 90 && Math.abs(y) < 60);
    v.set(x, y, 600 - R() * 5600);
  }, true, 5, 0.9, 2.6);

  // --- туманности: облака шума, нарисованные один раз ---
  const nebulaTex = seed => canvasTex(256, 256, (g, s) => {
    const R = rng(seed), N = 64, P = new Float32Array(N * N); for (let i = 0; i < P.length; i++) P[i] = R();
    const vn = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
      const a = P[((yi & 63) * N) + (xi & 63)], b = P[((yi & 63) * N) + ((xi + 1) & 63)], c = P[(((yi + 1) & 63) * N) + (xi & 63)], d = P[(((yi + 1) & 63) * N) + ((xi + 1) & 63)];
      return lerp(lerp(a, b, u), lerp(c, d, u), w);
    };
    const fbm = (x, y) => { let v = 0, a = 0.5; for (let o = 0; o < 5; o++) { v += a * vn(x, y); x = x * 2.03 + 11.7; y = y * 2.03 + 3.1; a *= 0.5; } return v; };
    const img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const nx = x / s * 4, ny = y / s * 4, wv = fbm(nx + 5.2, ny + 1.3);
      const f = fbm(nx + wv * 2.2, ny + wv * 2.2), dx = x / s - 0.5, dy = y / s - 0.5, fall = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 2);
      const v = Math.min(1, Math.pow(Math.max(0, f - 0.3) * 2.3, 1.5) * fall * 1.9), i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.min(255, v * 255);
    }
    g.putImageData(img, 0, 0);
  });
  const buildNebulae = () => {
    const texs = [nebulaTex(21), nebulaTex(42), nebulaTex(77)];
    // фиолетово-синие облака по сторонам, золотые — вокруг звезды в конце пути
    const L = [
      [-2300, 700, -3200, 5200, 0x8a52ff, 0.75], [2200, -600, -2400, 4600, 0x3d7bff, 0.65], [200, 300, -7600, 7400, 0xff9a3c, 0.85],
      [-1500, -1000, -800, 3400, 0xff4fa3, 0.42], [1700, 1100, -1300, 3800, 0x6f5bff, 0.5], [-900, -1300, -6200, 5200, 0xff7a2a, 0.6],
      [-700, 1500, -2000, 3800, 0x3fb6ff, 0.38], [2400, 400, -5400, 4800, 0xb04dff, 0.5]
    ].slice(0, Q.nebula);
    L.forEach(([x, y, z, sc, color, op], i) => {
      const s = sprite(texs[i % 3], color, op, sc); s.position.set(x, y, z); s.material.rotation = i * 1.7; space.add(s);
    });
  };

  // --- Солнце ---
  const SUN_R = 72;
  const sunU = { uMap: { value: null }, uHas: { value: 0 }, uTime: timeU };
  const sun = new THREE.Mesh(new THREE.SphereGeometry(SUN_R, 48, 32), new THREE.ShaderMaterial({
    uniforms: sunU,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `
      uniform sampler2D uMap; uniform float uHas, uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        vec3 a = texture2D(uMap, vUv + vec2(uTime * 0.003, 0.0)).rgb, b = texture2D(uMap, vec2(vUv.x * 2.0 - uTime * 0.005, vUv.y)).rgb;
        vec3 c = mix(vec3(1.0, 0.72, 0.32), a * 0.65 + b * 0.55, uHas);
        float ndv = clamp(dot(vN, vV), 0.0, 1.0), limb = pow(ndv, 0.4);
        c = c * vec3(1.55, 1.2, 0.82) * limb + vec3(1.0, 0.5, 0.12) * (1.0 - limb) * 0.9;
        gl_FragColor = vec4(c * 1.2, 1.0);
      }`
  }));
  sun.position.copy(SUN); space.add(sun);
  [[SUN_R * 3.2, 0xfff3dc, 1.0], [SUN_R * 7, 0xffcf8a, 0.75], [SUN_R * 16, 0xff9a40, 0.3], [SUN_R * 30, 0xff7a20, 0.08]].forEach(([s, c, op]) => { const g = sprite(glowTex, c, op, s); g.position.copy(SUN); space.add(g); });
  loadTex('sun', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; sunU.uMap.value = t; sunU.uHas.value = 1; }, false);

  // --- планеты (размеры художественные, не в масштабе) ---
  const sphere = new THREE.SphereGeometry(1, Q.seg, Math.round(Q.seg * 0.75));
  const ATM_VS = 'varying vec3 vN; varying vec3 vV; varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }';
  // атмосфера — мягкий ореол за краем планеты (задняя сторона оболочки): ярче у планеты, гаснет наружу
  const ATM_FS = `
    uniform vec3 uColor, uSun; uniform float uStr, uLimb; varying vec3 vN; varying vec3 vV; varying vec3 vW;
    void main(){
      float v = clamp(-dot(vN, vV) / uLimb, 0.0, 1.0);
      float lit = smoothstep(-0.4, 0.6, dot(vN, normalize(uSun - vW)));
      gl_FragColor = vec4(uColor * pow(v, 2.0) * lit * uStr, 1.0);
    }`;
  const atmosphere = (r, s, color, str) => {
    const m = new THREE.Mesh(sphere, new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uSun: { value: SUN }, uStr: { value: str }, uLimb: { value: Math.sqrt(1 - 1 / (s * s)) } },
      vertexShader: ATM_VS, fragmentShader: ATM_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide
    }));
    m.scale.setScalar(r * s); return m;
  };
  const planet = (name, pos, r, tilt, spin, base, atm) => {
    const g = new THREE.Group(); g.position.set(pos[0], pos[1], pos[2]); g.rotation.z = tilt; g.rotation.x = 0.15;
    const mat = new THREE.MeshStandardMaterial({ color: base, roughness: 0.96, metalness: 0 });
    const m = new THREE.Mesh(sphere, mat); m.scale.setScalar(r); m.rotation.y = Math.random() * 6; g.add(m);
    loadTex(name, t => { mat.map = t; mat.color.set(0xffffff); mat.needsUpdate = true; });
    if (atm) g.add(atmosphere(r, atm[2] || 1.1, atm[0], atm[1]));
    space.add(g); spinners.push([m, spin]); pois.push({ pos: g.position, r });
    return { g, m, r, pos: g.position };
  };
  const pois = [{ pos: SUN, r: 72, k: 0.3 }]; // Солнце и планеты: камера на них «засматривается», пролетая мимо
  planet('mercury', [-260, -30, -560], 4.6, 0.03, 0.06, 0x8c8580);
  planet('venus', [-150, 70, -700], 9, 0.05, 0.03, 0xd9b77a, [0xffe1b0, 1.1, 1.1]);
  const earth = planet('earth', [160, -40, -900], 11, 0.41, 0.12, 0x3b6db0, [0x5ca0ff, 1.7, 1.12]);
  // облака Земли и Луна
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.9, roughness: 1 });
  const clouds = new THREE.Mesh(sphere, cloudMat); clouds.scale.setScalar(11.15); clouds.visible = false; earth.g.add(clouds); spinners.push([clouds, 0.16]);
  loadTex('earth-clouds', t => { cloudMat.alphaMap = t; cloudMat.needsUpdate = true; clouds.visible = true; }, false);
  const moonMat = new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 1 });
  const moon = new THREE.Mesh(sphere, moonMat); moon.scale.setScalar(3); moon.position.set(190, -22, -872); space.add(moon);
  loadTex('moon', t => { moonMat.map = t; moonMat.color.set(0xffffff); moonMat.needsUpdate = true; });
  planet('mars', [-120, 110, -1150], 6.6, 0.44, 0.11, 0xb5552f, [0xff9a70, 0.45, 1.05]);
  planet('jupiter', [260, -110, -1750], 48, 0.05, 0.22, 0xc9a27a, [0xffe0b8, 0.35, 1.05]);
  const saturn = planet('saturn', [-300, 90, -2350], 34, 0.47, 0.2, 0xd6c08e, [0xffe8c0, 0.3, 1.05]);
  planet('uranus', [220, 170, -2900], 18, 1.7, 0.12, 0xa6dfe6, [0x9ff4ff, 1.0, 1.1]);
  planet('neptune', [-200, -150, -3350], 17, 0.5, 0.13, 0x4a6fd8, [0x6f9bff, 1.2, 1.1]);
  // кольца Сатурна: текстура по радиусу + тень планеты на кольцах
  {
    const ringGeo = new THREE.RingGeometry(1.24, 2.27, 160, 1), p = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - 1.24) / (2.27 - 1.24), 0.5);
    const ringU = { uMap: { value: null }, uHas: { value: 0 }, uSun: { value: SUN }, uPlanet: { value: saturn.pos }, uR: { value: saturn.r } };
    const ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
      uniforms: ringU, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: `
        uniform sampler2D uMap; uniform float uHas, uR; uniform vec3 uSun, uPlanet; varying vec2 vUv; varying vec3 vW;
        void main(){
          vec4 t = texture2D(uMap, vec2(vUv.x, 0.5));
          vec4 f = vec4(vec3(0.82, 0.74, 0.6), 0.65 * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.9, vUv.x) * (0.6 + 0.4 * sin(vUv.x * 90.0)));
          t = mix(f, t, uHas);
          vec3 L = normalize(uSun - vW), oc = vW - uPlanet; float b = dot(oc, L), h = b * b - (dot(oc, oc) - uR * uR);
          float sh = (b < 0.0) ? 1.0 - smoothstep(-uR * 0.6, uR * 0.2, h) * 0.85 : 1.0;
          gl_FragColor = vec4(t.rgb * sh * 1.05, t.a * 0.95);
        }`
    }));
    ring.scale.setScalar(saturn.r); ring.rotation.x = -Math.PI / 2; saturn.g.add(ring);
    loadTex('saturn-ring', t => { ringU.uMap.value = t; ringU.uHas.value = 1; }, false);
  }

  // --- путь камеры: змейкой между планетами, в конце — яркая звезда ---
  const curve = new THREE.CatmullRomCurve3([
    [0, 0, 280], [-40, 0, -250], [-120, 40, -690], [100, -15, -880], [-60, 70, -1160], [0, 20, -1360], [150, -60, -1700],
    [-170, 60, -2300], [150, 120, -2880], [-130, -100, -3330], [-40, -30, -3800], [0, 10, -4200]
  ].map(a => new THREE.Vector3(a[0], a[1], a[2])), false, 'centripetal');
  const pathPts = curve.getSpacedPoints(400);
  const pathAtZ = z => { let best = pathPts[0], bd = 1e9; for (const p of pathPts) { const d = Math.abs(p.z - z); if (d < bd) { bd = d; best = p; } } return best; };

  // --- пояс астероидов ---
  let rocks = null; const rockData = [];
  {
    const geo = new THREE.IcosahedronGeometry(1, 1), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { // одинаковые вершины смещаются одинаково — без щелей
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.72 + 0.5 * (Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5453 % 1 + 1) % 1;
      p.setXYZ(i, x * k, y * k * 0.85, z * k);
    }
    geo.computeVertexNormals();
    rocks = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x5e5550, roughness: 1, flatShading: true }), Q.rocks);
    const R = rng(9), m4 = new THREE.Matrix4(), qn = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < Q.rocks; i++) {
      // тонкий широкий пояс поперёк пути: издалека — полоска, вблизи — пролетающие камни
      let tries = 0; do { const x = (R() * 2 - 1) * 1000; v.set(x, (R() + R() - 1) * 26 + x * 0.06 + 20, -1300 - R() * 120); tries++; } while (tries < 20 && Math.hypot(v.x - pathAtZ(v.z).x, v.y - pathAtZ(v.z).y) < 22);
      const sc = 0.35 + Math.pow(R(), 4) * 3.6; s.set(sc, sc * (0.7 + R() * 0.5), sc);
      e.set(R() * 6, R() * 6, R() * 6); qn.setFromEuler(e); m4.compose(v, qn, s); rocks.setMatrixAt(i, m4);
      rockData.push({ p: v.clone(), s: s.clone(), e: e.clone(), w: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.8) });
    }
    space.add(rocks);
  }

  // --- космическая пыль: штрихи, вытянутые по скорости полёта ---
  const dustU = { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(170, 120, 560) }, uA: { value: 0 }, uStretch: { value: 0.04 } };
  {
    const n = Q.dust, pos = new Float32Array(n * 6), end = new Float32Array(n * 2), R = rng(5);
    for (let i = 0; i < n; i++) {
      const x = R() * 170, y = R() * 120, z = R() * 560;
      pos.set([x, y, z, x, y, z], i * 6); end[i * 2] = 0; end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const dust = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      uniforms: dustU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aEnd; uniform vec3 uCam, uVel, uBox; uniform float uA, uStretch; varying float vA;
        void main(){
          vec3 p = mod(position - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
          p -= uVel * uStretch * aEnd;
          vec4 mv = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float d = length(p - uCam);
          vA = uA * (1.0 - smoothstep(uBox.z * 0.18, uBox.z * 0.48, d)) * smoothstep(4.0, 14.0, d) * (1.0 - aEnd * 0.85);
        }`,
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.9, 0.76) * vA, 1.0); }'
    }));
    dust.frustumCulled = false; space.add(dust);
  }

  // --- яркая звезда в глубине ---
  const star = new THREE.Group(); star.position.copy(STAR); space.add(star);
  const sHalo = sprite(glowTex, 0xffd28a, 0.7, 520), sCore = sprite(glowTex, 0xffffff, 1, 60), sRays = sprite(raysTex, 0xffe2b0, 0.8, 900);
  const sStreakH = sprite(streakTex, 0xffe6c0, 0.55, 1), sStreakV = sprite(streakTex, 0xffe6c0, 0.35, 1);
  sStreakV.material.rotation = Math.PI / 2;
  star.add(sHalo, sRays, sStreakH, sStreakV, sCore);
  {
    const n = weak ? 260 : 600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), ph = new Float32Array(n), R = rng(17);
    for (let i = 0; i < n; i++) {
      const u = R() * 2 - 1, a = R() * Math.PI * 2, r = 30 + Math.pow(R(), 0.6) * 260, s = Math.sqrt(1 - u * u);
      pos.set([Math.cos(a) * s * r, u * r * 0.6, Math.sin(a) * s * r], i * 3); col.set([1.0, 0.82 + R() * 0.15, 0.5 + R() * 0.3], i * 3);
      size[i] = 1.2 + R() * 2.2; ph[i] = R();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uTime: timeU, uPx: pxU, uAtt: { value: 1 } }, vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    pts.frustumCulled = false; star.add(pts); updaters.push(dt => { pts.rotation.y += dt * 0.08; });
  }

  // ================= ЛОГОТИП NORM: частицы звезды собираются в буквы =================
  const logoScene = new THREE.Scene();
  const logoCam = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  const logo = new THREE.Group(); logoScene.add(logo);
  const logoU = { uM: { value: 0 }, uTime: timeU, uPx: pxU, uScale: { value: 40 }, uFade: { value: 1 }, uInt: { value: 0.55 } };
  let logoReady = false, logoBuilding = false, textMats = null, TW = 10, logoH = 3;
  async function buildLogo() {
    if (logoBuilding) return; logoBuilding = true;
    try { await Promise.race([document.fonts.load('700 120px Unbounded'), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
    if (disposed) return;
    const hasFont = document.fonts && document.fonts.check('700 120px Unbounded');
    const family = hasFont ? 'Unbounded, Manrope, sans-serif' : '"Arial Black", "Segoe UI Black", Manrope, sans-serif';
    const weight = hasFont ? 700 : 900;
    const cw = 1600, ch = 560;
    const mk = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
    const probe = mk().getContext('2d'); probe.font = weight + ' 300px ' + family;
    const fs = Math.min(300 * (cw * 0.8) / Math.max(1, probe.measureText('NORM').width), ch * 0.56);
    const write = (g, fill) => { g.font = weight + ' ' + fs + 'px ' + family; g.textAlign = 'center'; g.textBaseline = 'middle'; if ('letterSpacing' in g) g.letterSpacing = Math.round(fs * 0.04) + 'px'; g.fillStyle = fill; g.fillText('NORM', cw / 2, ch / 2); };
    // маска букв → точки
    const mask = mk(), mg = mask.getContext('2d'); write(mg, '#fff');
    const data = mg.getImageData(0, 0, cw, ch).data;
    let x0 = cw, x1 = 0, y0 = ch, y1 = 0; const inside = [], edge = [];
    const A = (x, y) => data[(y * cw + x) * 4 + 3];
    for (let y = 1; y < ch - 1; y += 2) for (let x = 1; x < cw - 1; x += 2) {
      if (A(x, y) < 128) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      (A(x - 2, y) < 128 || A(x + 2, y) < 128 || A(x, y - 2) < 128 || A(x, y + 2) < 128 ? edge : inside).push(x, y);
    }
    if (!inside.length) { logoBuilding = false; return; }
    const bcx = (x0 + x1) / 2, bcy = (y0 + y1) / 2, k = TW / (x1 - x0);
    logoH = (y1 - y0) * k;
    // плоские слои: металлический фасад, «толщина» букв и свечение
    const plane = (tex, z, order, extra) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cw * k, ch * k), new THREE.MeshBasicMaterial(Object.assign({ map: tex, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, opacity: 0 }, extra || {})));
      m.position.set((cw / 2 - bcx) * k, -(ch / 2 - bcy) * k, z); m.renderOrder = order; logo.add(m); return m;
    };
    const face = mk(), fg = face.getContext('2d');
    const gr = fg.createLinearGradient(0, ch / 2 - fs * 0.42, 0, ch / 2 + fs * 0.42);
    gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.26, '#ffe6ad'); gr.addColorStop(0.49, '#dba348'); gr.addColorStop(0.52, '#9d6519');
    gr.addColorStop(0.72, '#f3c870'); gr.addColorStop(1, '#fff0cc');
    write(fg, gr);
    fg.globalCompositeOperation = 'source-atop'; // тонкая «шлифовка» металла
    for (let y = 0; y < ch; y += 3) { fg.fillStyle = 'rgba(255,255,255,' + (0.03 + 0.05 * Math.abs(Math.sin(y * 0.37))) + ')'; fg.fillRect(0, y, cw, 1); }
    const side = mk(), sg = side.getContext('2d'); write(sg, '#7a4c14');
    const glow = mk(), gg = glow.getContext('2d'); gg.shadowColor = 'rgba(255,186,90,1)'; gg.shadowBlur = 70; write(gg, 'rgba(255,214,150,.85)'); gg.shadowBlur = 26; write(gg, 'rgba(255,230,180,.6)');
    const T = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };
    const sideT = T(side), sides = [];
    const depthN = weak ? 8 : 14;
    for (let i = depthN; i >= 1; i--) { const m = plane(sideT, -i * 0.018, 10 - i / 100, { color: new THREE.Color().setScalar(0.55 + 0.45 * (1 - i / depthN)), alphaTest: 0.45, transparent: false }); m.material.opacity = 1; m.visible = false; sides.push(m); }
    const glowM = plane(T(glow), -0.05, 9, { blending: THREE.AdditiveBlending });
    const faceM = plane(T(face), 0, 11);
    // блик, пробегающий по буквам
    const sweepU = { uMap: { value: faceM.material.map }, uS: { value: -1 }, uA: { value: 0 } };
    const sweep = new THREE.Mesh(faceM.geometry, new THREE.ShaderMaterial({
      uniforms: sweepU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D uMap; uniform float uS, uA; varying vec2 vUv; void main(){ float a = texture2D(uMap, vUv).a; float b = exp(-pow((vUv.x + (1.0 - vUv.y) * 0.3 - uS) / 0.05, 2.0)); gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * a * b * uA, 1.0); }'
    }));
    sweep.position.copy(faceM.position); sweep.position.z = 0.001; sweep.renderOrder = 12; logo.add(sweep);
    textMats = { sides, glowM, faceM, sweepU };
    // частицы
    const n = Q.logo, R = rng(31);
    const pos = new Float32Array(n * 3), st = new Float32Array(n * 3), ct = new Float32Array(n * 3), dl = new Float32Array(n), sd = new Float32Array(n), sz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const src = R() < 0.42 ? edge : inside, j = Math.floor(R() * (src.length / 2)) * 2;
      const px = src[j] + (R() - 0.5) * 2, py = src[j + 1] + (R() - 0.5) * 2;
      pos.set([(px - bcx) * k, -(py - bcy) * k, (R() - 0.5) * 0.22], i * 3);
      // старт — внутри звезды (центр экрана), дальше — дуга через случайную точку «взрыва»
      const u = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - u * u), r0 = Math.pow(R(), 2) * 0.35;
      st.set([Math.cos(a) * s * r0, u * r0, Math.sin(a) * s * r0], i * 3);
      const a2 = R() * Math.PI * 2, r2 = 1.5 + R() * 5.5;
      ct.set([Math.cos(a2) * r2 * 1.3, Math.sin(a2) * r2 * 0.75, 1 + R() * 5], i * 3);
      dl[i] = R() * 0.4; sd[i] = R(); sz[i] = R() < 0.02 ? 2.6 + R() * 1.5 : 0.55 + R() * 0.8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aStart', new THREE.BufferAttribute(st, 3));
    g.setAttribute('aCtrl', new THREE.BufferAttribute(ct, 3)); g.setAttribute('aDelay', new THREE.BufferAttribute(dl, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 1)); g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: logoU, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: LOGO_VS, fragmentShader: LOGO_FS
    }));
    pts.frustumCulled = false; pts.renderOrder = 13; logo.add(pts);
    fitLogo(); logoReady = true;
  }
  function fitLogo() {
    const aspect = W / Math.max(1, H), f = aspect < 0.8 ? 0.84 : aspect < 1.3 ? 0.72 : 0.6;
    const tan = Math.tan(THREE.MathUtils.degToRad(logoCam.fov / 2));
    const D = Math.max(TW / (2 * f * tan * aspect), logoH / (2 * 0.3 * tan));
    logoCam.position.set(0, 0, D); logoCam.lookAt(0, 0, 0);
    logoU.uScale.value = D * (weak ? 2.6 : 2.1);
  }

  // ================= управление: колесо, пальцы, клавиши =================
  let target = 0, prog = 0, locked = false, outro = 0, finished = false;
  // длительности в мс: короче ~40 мс многие телефоны просто не ощущают
  const HAPTICS = [
    { p: 0.09, v: [70], t: 1 },             // зрачок раскрывается
    { p: 0.27, v: [90, 60, 150], t: 2 },    // падение в космос
    { p: 0.885, v: [260], t: 1 },           // вспышка звезды
    { p: 0.965, v: [110, 90, 170], t: 2 }   // звезда собирается в NORM
  ];
  const add = d => { if (locked || failed) return; target = clamp(target + d); };
  const onWheel = e => {
    e.preventDefault();
    let dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * H : e.deltaY;
    if (Math.abs(e.deltaX) > Math.abs(dy)) dy = e.deltaMode === 1 ? e.deltaX * 33 : e.deltaX;
    add(clamp(dy, -240, 240) / WHEEL_PX);
  };
  // ---- вибрация на телефоне ----
  // Android: navigator.vibrate — браузер разрешает её только после первого касания экрана.
  // iPhone: сайтам вибрация недоступна; на iOS 18+ лёгкий «тап» даёт переключатель <input switch>,
  // если нажать его в момент касания — поэтому на iPhone толчки срабатывают при касаниях.
  const canVib = touch && typeof navigator.vibrate === 'function';
  const iosTap = (() => {
    if (!touch || canVib || !/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent)) return null;
    const l = document.createElement('label'), i = document.createElement('input');
    i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; l.setAttribute('aria-hidden', 'true'); l.appendChild(i);
    l.style.cssText = 'position:fixed;left:-200px;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(l); return l;
  })();
  let touched = false, tapQ = 0, lastBuzz = 0;
  const buzz = (pattern, taps) => {
    const now = performance.now(); if (now - lastBuzz < 120) return; lastBuzz = now;
    if (canVib) { if (touched) try { navigator.vibrate(pattern); } catch (e) {} }
    else if (iosTap) tapQ = Math.min(3, tapQ + (taps || 1));
  };
  // iPhone: «тап» возможен только в момент касания — отдаём накопленные толчки, а на отпускание пальцев — всегда
  const iosFlush = always => { if (iosTap && (tapQ > 0 || always)) { tapQ = Math.max(0, tapQ - 1); try { iosTap.click(); } catch (e) {} } };
  const firstTouch = () => {
    if (touched) return; touched = true;
    if (canVib) try { navigator.vibrate([70, 90, 120]); } catch (e) {} // «сердцебиение»: глаз почувствовал касание
    else if (iosTap) try { iosTap.click(); } catch (e) {}
  };

  let pinch = 0, lastY = null;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const onTouchStart = e => {
    iosFlush();
    if (e.touches.length >= 2) { pinch = dist(e.touches); lastY = null; }
    else if (e.touches.length === 1) { lastY = e.touches[0].clientY; gazeTouch(e.touches[0]); }
  };
  const onTouchMove = e => {
    if (e.cancelable) e.preventDefault();
    if (e.touches.length >= 2) {
      const d = dist(e.touches); if (pinch > 0 && d > 0) add(Math.log(d / pinch) * 0.34); pinch = d; lastY = null;
    } else if (e.touches.length === 1) {
      const y = e.touches[0].clientY; if (lastY !== null) add((lastY - y) / (H * 2.4)); lastY = y; gazeTouch(e.touches[0]);
    }
  };
  const onTouchEnd = e => {
    if (!touched) firstTouch(); else iosFlush(e.touches.length === 0);
    if (e.touches.length >= 2) pinch = dist(e.touches);
    else if (e.touches.length === 1) { pinch = 0; lastY = e.touches[0].clientY; }
    else { pinch = 0; lastY = null; }
  };
  const onGesture = e => e.preventDefault(); // Safari: не масштабировать страницу щипком
  const onKey = e => {
    if (['ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { add(0.04); e.preventDefault(); }
    else if (['ArrowUp', 'PageUp'].includes(e.key)) { add(-0.04); e.preventDefault(); }
  };
  // «живой» глаз: следит за курсором, моргает, зрачок реагирует на движение
  let mx = 0, my = 0, energy = 0, lastMove = 0;
  const onMove = e => {
    const nx = e.clientX / Math.max(1, W) * 2 - 1, ny = -(e.clientY / Math.max(1, H) * 2 - 1);
    energy = Math.min(1, energy + Math.hypot(nx - mx, ny - my) * 1.6); mx = nx; my = ny; lastMove = time;
  };
  const gazeTouch = t => onMove({ clientX: t.clientX, clientY: t.clientY });
  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  document.addEventListener('gesturestart', onGesture); document.addEventListener('gesturechange', onGesture);
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointermove', onMove, { passive: true });

  // ================= размеры =================
  const fit = () => {
    W = window.innerWidth; H = window.innerHeight;
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    const b = renderer.getDrawingBufferSize(new THREE.Vector2()); eyeU.uRes.value.copy(b);
    cam.aspect = W / H; cam.updateProjectionMatrix();
    logoCam.aspect = W / H; logoCam.updateProjectionMatrix();
    eyeU.uFit.value = Math.min(0.54, 0.41 * W / H);
    pxU.value = dpr;
    if (logoReady) fitLogo();
  };
  const onResize = () => fit();
  window.addEventListener('resize', onResize);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!disposed) fail('context lost'); });
  fit();

  // ================= кадр =================
  let time = 0, last = 0, raf = 0, frames = 0, slow = 0, nebulaDone = false;
  let blinkAt = 2.4, blinkT = -1, sacX = 0, sacY = 0, sacAt = 1.5, gx = 0, gy = 0;
  const camPos = new THREE.Vector3(), prevPos = new THREE.Vector3(), vel = new THREE.Vector3(), look = new THREE.Vector3(), lookS = new THREE.Vector3(0, 0, -1000);
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), fwd = new THREE.Vector3(), poi = new THREE.Vector3(), starNear = STAR.clone().add(new THREE.Vector3(0, 0, 38));
  let fov = 56, roll = 0, firstFrame = true, readySent = false;
  const m4 = new THREE.Matrix4(), qn = new THREE.Quaternion(), eul = new THREE.Euler();
  const debug = /[?&]introtest/.test(location.search);
  if (debug) window.__intro = { set: p => { target = prog = clamp(p); }, get: () => prog, state: () => ({ prog, locked, outro, logoReady, dpr }) };

  function update(dt) {
    time += dt; timeU.value = time;
    // прогресс: плавно догоняет прокрутку; в космосе — не быстрее, чем нужно, чтобы планеты успели проплыть мимо
    if (!locked) {
      const d = (target - prog) * (1 - Math.exp(-dt * 3.2)), vmax = prog > 0.24 && prog < 0.86 ? 0.3 : 0.5;
      prog += clamp(d, -vmax * dt, vmax * dt);
      if (prog > 0.994 && logoReady) { locked = true; }
    } else { prog = Math.min(1, prog + dt * 0.08); outro += dt; }
    if (prog > 0.62 && !logoBuilding) buildLogo();
    o.progress && o.progress(prog);
    // вибрация в ключевые моменты: зрачок раскрывается, падение в космос, вспышка звезды, рождение логотипа
    for (const h of HAPTICS) if (!h.done && prog >= h.p) { h.done = true; buzz(h.v, h.t); }

    // ---- глаз ----
    const e = clamp(prog / P_EYE);
    const zoom = Math.exp(Math.pow(e, 1.25) * Math.log(24));
    if (time > blinkAt && e < 0.12) { blinkT = 0; blinkAt = time + 3 + Math.random() * 3.5; }
    let blink = time < 1.1 ? 1 - sstep(0.15, 1.1, time) : 0; // глаз открывается при появлении
    if (blinkT >= 0) { blinkT += dt; blink = Math.max(blink, Math.sin(Math.min(1, blinkT / 0.24) * Math.PI)); if (blinkT > 0.24) blinkT = -1; }
    if (time > sacAt) { sacX = (Math.random() - 0.5) * 0.9; sacY = (Math.random() - 0.5) * 0.7; sacAt = time + 0.8 + Math.random() * 2.6; }
    const idle = time - lastMove > 2.5 ? 1 : 0.25;
    gx += ((mx * 0.85 + sacX * idle) - gx) * (1 - Math.exp(-dt * 7)); gy += ((my * 0.85 + sacY * idle) - gy) * (1 - Math.exp(-dt * 7));
    energy *= Math.exp(-dt * 1.6);
    const lookK = 1 - sstep(0.0, 0.5, e);
    eyeU.uTime.value = time; eyeU.uZoom.value = zoom; eyeU.uDil.value = sstep(0.4, 1.0, e); eyeU.uOpen.value = sstep(0.3, 0.95, e);
    eyeU.uBlink.value = blink; eyeU.uEnergy.value = energy;
    eyeU.uLook.value.set(clamp(gx, -1, 1) * 0.1 * lookK, clamp(gy, -1, 1) * 0.055 * lookK);
    eyeU.uCenter.value.copy(eyeU.uLook.value).multiplyScalar(sstep(1.2, 3.5, zoom));
    eyeU.uAlpha.value = 1 - sstep(0.93, 1.0, e);
    eyeU.uShift.value = 0.04 * (1 - sstep(0.0, 0.35, e)); // в начале глаз чуть выше центра — под ним подсказка
    eye.visible = e < 0.999;

    // ---- камера в космосе ----
    const u = sstep(P_FLY0, P_FLY1, prog);
    curve.getPointAt(u, camPos);
    camPos.z += 260 * (1 - sstep(0, P_FLY0 + 0.04, prog)); // во время «падения» в зрачок космос надвигается
    const near = sstep(P_NEAR0, P_NEAR1, prog), nearE = near * near * near;
    camPos.lerp(starNear, nearE);
    curve.getPointAt(Math.min(1, u + 0.03), look);
    // пролетая мимо планеты, камера на неё «засматривается»
    fwd.subVectors(look, camPos).normalize(); poi.set(0, 0, 0); let wsum = 0;
    for (const pl of pois) {
      tmp.subVectors(pl.pos, camPos); const d = tmp.length(), ahead = tmp.dot(fwd) / d;
      if (!pl.felt && prog > P_FLY0 && d < Math.max(pl.r * 8, 150)) { pl.felt = true; buzz([45], 1); } // толчок, когда пролетаешь планету
      const w = sstep(Math.max(pl.r * 14, 280), pl.r * 3.5, d) * sstep(0.15, 0.55, ahead) * (pl.k || 0.5);
      if (w > 0.001) { poi.addScaledVector(pl.pos, w); wsum += w; }
    }
    if (wsum > 0) look.lerp(poi.divideScalar(wsum), Math.min(0.45, wsum));
    look.lerp(STAR, sstep(0.62, 0.97, u));
    look.x += mx * 30 * (1 - near); look.y += my * 18 * (1 - near);
    lookS.lerp(look, 1 - Math.exp(-dt * 5));
    cam.position.copy(camPos); cam.lookAt(lookS);
    // крен на поворотах
    tmp.subVectors(look, camPos).normalize(); tmp2.subVectors(lookS, camPos).normalize();
    roll += (clamp((tmp.x - tmp2.x) * -6, -0.35, 0.35) - roll) * (1 - Math.exp(-dt * 3));
    cam.rotateZ(roll);
    // скорость → длина штрихов пыли и «растяжение» перспективы
    if (firstFrame) { prevPos.copy(camPos); firstFrame = false; }
    tmp.subVectors(camPos, prevPos).divideScalar(Math.max(dt, 1e-3)); prevPos.copy(camPos);
    vel.lerp(tmp, 1 - Math.exp(-dt * 6));
    const speed = vel.length();
    fov += ((56 + clamp(speed / 1400) * 18 + near * 8) - fov) * (1 - Math.exp(-dt * 4));
    cam.fov = fov; cam.updateProjectionMatrix();
    dustU.uCam.value.copy(camPos); dustU.uVel.value.copy(vel);
    dustU.uA.value = sstep(0.2, 0.3, prog) * (1 - sstep(0.86, 0.92, prog)) * clamp(0.12 + speed / 1100, 0, 0.55);
    dustU.uStretch.value = Math.min(0.04, 34 / Math.max(speed, 1)); // штрихи не длиннее ~34 единиц — планеты не теряются
    spinners.forEach(([m, s]) => { m.rotation.y += s * dt * 0.12; });
    updaters.forEach(f => f(dt));
    if (rocks && Math.abs(camPos.z + 1360) < 600) {
      rockData.forEach((r, i) => { eul.set(r.e.x + time * r.w.x, r.e.y + time * r.w.y, r.e.z + time * r.w.z); qn.setFromEuler(eul); m4.compose(r.p, qn, r.s); rocks.setMatrixAt(i, m4); });
      rocks.instanceMatrix.needsUpdate = true;
    }
    // ---- звезда: ярче и крупнее по мере приближения ----
    const sd = cam.position.distanceTo(STAR), upp = 2 * sd * Math.tan(THREE.MathUtils.degToRad(fov / 2)) / Math.max(1, H);
    const close = sstep(3500, 120, sd), pulse = 1 + Math.sin(time * 2.2) * 0.04;
    sCore.scale.setScalar(Math.max(60, 14 * upp) * pulse);
    sHalo.scale.setScalar(Math.max(520, 90 * upp) * (1 + close * 0.6)); sHalo.material.opacity = 0.45 + close * 0.55;
    sRays.scale.setScalar(Math.max(900, 260 * upp) * (1 + close * 0.5)); sRays.material.opacity = 0.45 + close * 0.55; sRays.material.rotation = time * 0.03;
    const sl = Math.max(2600, 900 * upp); sStreakH.scale.set(sl * (1 + close), Math.max(24, 7 * upp), 1); sStreakV.scale.set(sl * 0.5, Math.max(16, 5 * upp), 1);

    // ---- вспышка и логотип ----
    // свет звезды заливает экран и быстро гаснет, пока из него вылетают частицы
    const fl = sstep(0.88, 0.94, prog) * (1 - sstep(0.94, 0.968, prog));
    flashU.uF.value = locked ? Math.max(0, flashU.uF.value - dt * 0.5) : fl;
    blackU.uA.value = sstep(0.925, 0.955, prog);
    const m = clamp((prog - P_LOGO) / (1 - P_LOGO));
    logoU.uM.value = m;
    logo.visible = logoReady && m > 0;
    if (logoReady && textMats) {
      const dim = sstep(1.6, 2.8, outro);
      const textA = sstep(0.8, 1.0, m);
      textMats.faceM.material.opacity = textA;
      textMats.sides.forEach(s => { s.visible = textA > 0.35; });
      textMats.glowM.material.opacity = sstep(0.55, 1.0, m) * (0.85 - dim * 0.75) * (1 + Math.sin(time * 1.7) * 0.06);
      logoU.uInt.value = (0.55 - textA * 0.32) * (1 - dim * 0.6);
      textMats.sweepU.uS.value = outro > 0.3 ? -0.3 + (outro - 0.3) * 1.15 : -1;
      textMats.sweepU.uA.value = outro > 0.3 && outro < 2.3 ? 0.9 : 0;
      const sc = 1 + dim * 0.05; logo.scale.setScalar(sc);
      logo.rotation.y = mx * 0.16 + Math.sin(time * 0.55) * 0.07;
      logo.rotation.x = -my * 0.1 + Math.cos(time * 0.45) * 0.03;
    }
    // финал: логотип держится, свечение гаснет, открывается сайт
    if (locked && outro > 2.1 && !finished) { finished = true; o.finish && o.finish(); }
  }

  function render() {
    renderer.clear();
    if (blackU.uA.value < 0.999) renderer.render(space, cam);
    renderer.render(overlay, ortho);
    if (logo.visible) { renderer.clearDepth(); renderer.render(logoScene, logoCam); }
  }

  function frame(now) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
    try { update(dt); render(); } catch (err) { console.error(err); fail(err); return; }
    frames++;
    if (frames === 2 && !readySent) { readySent = true; o.ready && o.ready(); }
    if (frames === 8 && !nebulaDone) { nebulaDone = true; setTimeout(() => { if (!disposed) buildNebulae(); }, 0); }
    // слабое устройство: если кадры долгие, уменьшаем разрешение
    if (frames > 20) { slow = dt > 0.034 ? slow + 1 : Math.max(0, slow - 1); if (slow > 40 && dpr > 0.75) { dpr = Math.max(0.75, dpr - 0.25); slow = 0; fit(); } }
  }
  raf = requestAnimationFrame(frame);

  return {
    dispose() {
      if (disposed) return; disposed = true; cancelAnimationFrame(raf);
      window.removeEventListener('wheel', onWheel); window.removeEventListener('touchstart', onTouchStart); window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd); window.removeEventListener('touchcancel', onTouchEnd);
      document.removeEventListener('gesturestart', onGesture); document.removeEventListener('gesturechange', onGesture);
      window.removeEventListener('keydown', onKey); window.removeEventListener('pointermove', onMove); window.removeEventListener('resize', onResize);
      if (debug) delete window.__intro;
      if (iosTap) iosTap.remove();
      if (canVib) try { navigator.vibrate(0); } catch (e) {}
      [space, overlay, logoScene].forEach(s => s.traverse(ob => {
        if (ob.geometry) ob.geometry.dispose();
        if (ob.material) { const m = ob.material; ['map', 'alphaMap'].forEach(k => m[k] && m[k].dispose()); if (m.uniforms) Object.values(m.uniforms).forEach(u => u.value && u.value.isTexture && u.value.dispose()); m.dispose(); }
      }));
      renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) {}
    }
  };
}

// ---------- шейдер глаза ----------
const EYE_FS = `
uniform vec2 uRes, uLook, uCenter;
uniform float uTime, uZoom, uFit, uDil, uBlink, uEnergy, uAlpha, uOpen, uShift;
// цифры 0-9 и знаки + - : / = x, шрифт 3×5 (по 3 бита на строку)
const int GLY[16] = int[16](31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695, 1488, 448, 1040, 4772, 3640, 23213);
float hash(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
float glyph(vec2 g, int id){
  if (g.x < 0.0 || g.x >= 1.0 || g.y < 0.0 || g.y >= 1.0) return 0.0;
  int cx = int(g.x * 3.0), cy = int((1.0 - g.y) * 5.0);
  return float((GLY[id] >> ((4 - cy) * 3 + (2 - cx))) & 1);
}
// строки символов, бегущие по горизонтали
float codeRows(vec2 q, float L, float seed){
  vec2 c = q / vec2(L * 0.78, L);
  float row = floor(c.y), rr = hash(vec2(row, seed));
  c.x += uTime * (rr - 0.5) * 4.0;
  vec2 id = floor(c), f = fract(c);
  float r = hash(id + seed);
  if (r < 0.4 || rr < 0.18) return 0.0;
  int g = int(hash(id + seed + floor(uTime * (1.0 + r * 3.0) + r * 7.0)) * 16.0);
  return glyph((f - vec2(0.16, 0.12)) / vec2(0.68, 0.76), g) * (0.45 + 0.55 * r);
}
// тонкие горизонтальные линии-пунктиры
float hLines(vec2 q, float L, float seed){
  float y = q.y / L, row = floor(y), fy = fract(y), rr = hash(vec2(row, seed + 5.0));
  float x = q.x / (L * (2.0 + rr * 9.0)) + uTime * (rr - 0.5) * 2.5;
  float seg = step(0.35, hash(vec2(floor(x), row + seed)));
  float w = 0.07 + 0.05 * rr, aa = fwidth(y) * 1.3;
  return (1.0 - smoothstep(w, w + aa, abs(fy - 0.5))) * seg * (0.35 + 0.65 * rr);
}
// вес слоя деталей: видно, пока символы не мельче ~4px и не крупнее ~150px
float detailW(float L){ float px = L * uZoom * uFit * uRes.y; return smoothstep(3.5, 8.0, px) * (1.0 - smoothstep(45.0, 120.0, px)); }

void main(){
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec2 q = (p - vec2(0.0, uShift)) / (uFit * uZoom) + uCenter;
  float t = uTime, aa = 1.5 / (uFit * uZoom * uRes.y);

  // ---- фон: вихрь цифровых линий, сходящихся к глазу ----
  vec2 e2 = q * vec2(0.93, 1.68);
  float r = length(e2), a = atan(e2.y, e2.x + 1e-6);
  float lr = log(max(r, 1e-4)) * 30.0 - t * 0.32;
  float li = floor(lr), lf = fract(lr), hl = hash(vec2(li, 1.7));
  float wdt = 0.035 + 0.07 * hl;
  float line = 1.0 - smoothstep(wdt, wdt + fwidth(lr) * 1.4, abs(lf - 0.5));
  float segN = 4.0 + floor(hl * 26.0);
  float sa = a / 6.2831853 * segN + t * (hash(vec2(li, 9.1)) - 0.5) * 0.9;
  float seg = step(0.3, hash(vec2(li, floor(sa))));
  float fade = exp(-max(r - 0.9, 0.0) * 1.15);
  vec3 lineCol = mix(vec3(1.0, 0.74, 0.34), vec3(0.74, 0.79, 0.9), smoothstep(0.95, 2.0, r));
  vec3 col = lineCol * line * seg * (0.1 + 0.6 * hash(vec2(li, 4.4))) * fade;
  // обрывки данных
  vec2 dc = vec2(sa * 3.0, lr), did = floor(dc), dfr = fract(dc);
  float dh = hash(did + 3.3);
  float rect = step(0.972, dh) * step(0.15, dfr.x) * step(dfr.x, 0.85) * step(0.3, dfr.y) * step(dfr.y, 0.7);
  col += mix(vec3(1.0, 0.82, 0.5), vec3(0.85, 0.9, 1.0), hash(did + 1.1)) * rect * fade * (0.5 + 0.4 * sin(t * 3.0 + dh * 60.0));
  // золотая пыль
  vec2 gp = q * 70.0, gid = floor(gp);
  float gh = hash(gid + 7.0);
  col += vec3(1.0, 0.8, 0.45) * step(0.94, gh) * smoothstep(0.16, 0.0, length(fract(gp) - 0.5)) * (0.4 + 0.6 * sin(t * 2.0 + gh * 50.0)) * exp(-max(r - 0.85, 0.0) * 1.8) * (1.0 - smoothstep(2.0, 5.0, uZoom));

  // ---- форма глаза: веки ----
  float xx = clamp(q.x, -1.0, 1.0);
  float sh = pow(max(1.0 - xx * xx, 0.0), 0.82), sl = pow(max(1.0 - xx * xx, 0.0), 1.05);
  float yUp = mix(0.56 * sh, -0.06 * sh, uBlink), yLo = mix(-0.5 * sl, -0.06 * sh, uBlink);
  float inEye = smoothstep(-aa, aa, yUp - q.y) * smoothstep(-aa, aa, q.y - yLo) * step(abs(q.x), 1.0);

  // ---- радужка и зрачок ----
  vec2 dq = q - uLook; float d = length(dq), R = 0.5;
  float ph = mix(0.43, 0.3, uDil) * (1.0 - uEnergy * 0.04);
  float pw = mix(0.036, 0.31, uDil) * (1.0 + 0.07 * sin(t * 1.3)) * (1.0 - uEnergy * 0.3 * (1.0 - uDil));
  float ty = clamp(abs(dq.y) / ph, 0.0, 1.0);
  float wy = pw * pow(max(1.0 - ty * ty, 0.0), mix(0.85, 0.5, uDil));
  float pe = max(abs(dq.x) - wy, 0.0) + max(abs(dq.y) - ph, 0.0) * 0.6;
  float inPup = (1.0 - smoothstep(-aa, aa, abs(dq.x) - wy)) * (1.0 - smoothstep(-aa, aa, abs(dq.y) - ph));
  float depth = clamp((wy - abs(dq.x)) / max(wy, 1e-4), 0.0, 1.0);

  vec3 eyeC;
  // белок — тёмная мозаика из «пикселей»
  vec2 sc = q / 0.02, sid = floor(sc), sf = fract(sc); float sv = hash(sid + 2.0);
  float edg = smoothstep(0.0, 0.14, min(min(sf.x, sf.y), min(1.0 - sf.x, 1.0 - sf.y)));
  vec3 scl = (vec3(0.045, 0.05, 0.065) + vec3(0.11, 0.11, 0.13) * sv * sv) * (0.55 + 0.45 * edg);
  scl += vec3(0.55, 0.3, 0.07) * exp(-max(d - R, 0.0) / 0.07) * 0.45 * (0.4 + sv);
  scl += vec3(1.0, 0.82, 0.5) * step(0.982, hash(sid + 9.0)) * (0.5 + 0.5 * sin(t * 2.5 + sv * 40.0)) * 0.7;
  scl *= 0.2 + 0.8 * smoothstep(0.0, 0.09, min(yUp - q.y, q.y - yLo));
  eyeC = scl;
  if (d < R * 1.08) {
    vec2 dir = dq / max(d, 1e-4); float rn = d / R;
    float f1 = vnoise(dir * 34.0 + vec2(rn * 2.4, -rn * 1.6) + t * 0.03);
    float f2 = vnoise(dir * 96.0 + rn * 5.0 - t * 0.05);
    float fib = f1 * 0.62 + f2 * 0.38, fil = smoothstep(0.55, 0.95, fib);
    float slit = exp(-pe / (R * 0.2));
    float heat = slit * 1.15 + fil * 0.55 * (1.0 - rn * 0.6) + uEnergy * 0.18;
    vec3 ic = mix(vec3(0.16, 0.05, 0.01), vec3(0.92, 0.42, 0.07), smoothstep(0.0, 0.45, heat));
    ic = mix(ic, vec3(1.0, 0.8, 0.38), smoothstep(0.42, 0.95, heat));
    ic = mix(ic, vec3(1.0, 0.97, 0.86), smoothstep(0.95, 1.5, heat));
    ic *= 0.32 + 0.95 * fib;
    // тысячи цифровых линий с символами; при наезде камеры проявляются всё более мелкие слои
    float lines = 0.0, glyphs = 0.0;
    for (int k = 0; k < 3; k++) {
      float L = 0.018 / pow(4.0, float(k));
      float w1 = detailW(L), w2 = detailW(L * 0.45);
      if (w1 > 0.001) glyphs += codeRows(q, L, float(k) * 13.0) * w1;
      if (w2 > 0.001) lines += hLines(q, L * 0.45, float(k) * 7.0) * w2;
    }
    vec3 gold = vec3(1.0, 0.78, 0.36);
    ic = ic * (0.72 + 0.4 * lines) + gold * glyphs * (0.35 + heat * 0.9) + gold * lines * 0.2 * (0.3 + heat);
    float limb = smoothstep(0.84, 1.0, rn);
    ic *= 1.0 - limb * 0.85;
    ic += vec3(1.0, 0.55, 0.12) * exp(-abs(rn - 1.0) * 40.0) * 0.35;
    ic += vec3(1.0, 0.92, 0.7) * exp(-pe / 0.012) * 1.1;   // свет из щели зрачка
    eyeC = mix(scl, ic, 1.0 - smoothstep(R - aa, R + aa, d));
  }
  eyeC = mix(eyeC, vec3(0.0), inPup);
  col = mix(col, eyeC, inEye);
  // золотые искры по краям век
  float lidGlow = (exp(-abs(q.y - yUp) / 0.007) + exp(-abs(q.y - yLo) / 0.007) * 0.8) * step(abs(q.x), 1.0) * smoothstep(1.0, 0.65, abs(xx));
  col += vec3(1.0, 0.8, 0.45) * lidGlow * (0.45 + 0.55 * vnoise(vec2(q.x * 140.0, t * 2.0))) * 0.7 * (1.0 - uBlink * 0.5);
  // вертикальный луч света через зрачок
  float beam = (exp(-abs(q.x) * 220.0) * 0.8 + exp(-abs(q.x) * 28.0) * 0.16) * exp(-max(abs(q.y) - 0.35, 0.0) * 1.8);
  col += vec3(1.0, 0.86, 0.55) * beam * (1.0 - uBlink * 0.7) * (1.0 - uDil);
  col *= 1.0 - smoothstep(0.55, 1.3, length(p)) * 0.75;
  // зрачок прозрачный: сквозь него виден космос (сначала — едва, потом целиком)
  float alpha = 1.0 - inPup * inEye * mix(0.28, 1.0, uOpen) * smoothstep(0.0, 0.6, depth);
  gl_FragColor = vec4(col, alpha * uAlpha);
}`;

// ---------- частицы логотипа ----------
const LOGO_VS = `
uniform float uM, uTime, uPx, uScale;
attribute vec3 aStart, aCtrl; attribute float aDelay, aSeed, aSize;
varying float vT; varying float vSeed; varying vec2 vXY;
void main(){
  float t = clamp((uM - aDelay) / 0.6, 0.0, 1.0);
  float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  vec3 p = mix(mix(aStart, aCtrl, e), mix(aCtrl, position, e), e);   // дуга: из звезды через «взрыв» в букву
  p.xy += vec2(sin(uTime * 1.9 + aSeed * 31.0), cos(uTime * 1.6 + aSeed * 17.0)) * 0.012 * e;
  p.z += sin(uTime * 1.3 + aSeed * 11.0) * 0.03 * e;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPx * uScale * (1.0 + (1.0 - e) * 1.4) / max(-mv.z, 0.1);
  vT = e; vSeed = aSeed; vXY = position.xy;
}`;
const LOGO_FS = `
uniform float uTime, uInt;
varying float vT; varying float vSeed; varying vec2 vXY;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-r * r * 4.0);
  float band = 0.5 + 0.5 * sin(vXY.y * 1.7 - vXY.x * 0.45 + uTime * 1.4);
  vec3 metal = mix(vec3(0.85, 0.56, 0.2), vec3(1.0, 0.96, 0.86), smoothstep(0.2, 0.95, band));
  vec3 c = mix(vec3(1.0, 0.9, 0.72) * 1.7, metal, vT);
  float tw = 0.7 + 0.3 * sin(uTime * 6.0 + vSeed * 50.0);
  gl_FragColor = vec4(c * a * tw * uInt, 1.0);
}`;

// intro.js ждёт этот вызов (модуль подключается тегом <script type="module">, как разрешает политика безопасности сайта)
if (typeof window.__normIntro3d === 'function') window.__normIntro3d(run);
