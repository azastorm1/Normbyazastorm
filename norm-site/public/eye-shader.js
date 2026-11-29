// Norm by Azastorm — шейдер «цифрового глаза» (общий для 3D-заставки и карточки на главной).
// Фото глаза: /space/eye-photo.jpg. Пишется под WebGL2 (GLSL ES 3.0) в стиле three.js ShaderMaterial:
// texture2D и gl_FragColor — через #define, точность задаёт тот, кто компилирует.

// ---------- шейдер глаза: фото настоящего глаза в цифровом виде (золотая светодиодная матрица, контуры,
// интерфейс сканера вокруг радужки), зрачок становится порталом в космос ----------
export const EYE_FS = `
uniform vec2 uRes, uLook, uImg, uPup;
uniform float uTime, uZoom, uK, uEyePx, uIris, uDil, uBlink, uEnergy, uAlpha, uOpen, uShift, uHas, uBoot, uGlyph;
uniform sampler2D uPhoto;
// цифры 0-9 и знаки + - : / = x, шрифт 3×5 (по 3 бита на строку)
const int GLY[16] = int[16](31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695, 1488, 448, 1040, 4772, 3640, 23213);
float hash(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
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
// вес слоя деталей: видно, пока символы не мельче ~4px и не крупнее ~120px
float detailW(float L){ float px = L * uZoom * uEyePx; return smoothstep(3.5, 8.0, px) * (1.0 - smoothstep(45.0, 120.0, px)); }
// экранная точка → точка фото (в пикселях фото)
vec2 toPhoto(vec2 fc, vec2 drift){
  vec2 s = (fc - 0.5 * uRes) / uRes.y - vec2(0.0, uShift);
  return uPup + vec2(1.0, -1.0) * s / uZoom * uK + drift;
}
float lumAt(vec2 ip){ return dot(texture2D(uPhoto, vec2(ip.x / uImg.x, 1.0 - ip.y / uImg.y)).rgb, vec3(0.3, 0.59, 0.11)); }
// золотая палитра: чёрный → бронза → золото → тёплый белый
vec3 goldR(float x){ return vec3(1.0, 0.72, 0.30) * smoothstep(0.0, 0.75, x) + vec3(0.0, 0.2, 0.48) * smoothstep(0.55, 1.0, x); }
// тонкая линия: 1 на расстоянии до w экранных пикселей, мягкий край
float lineW(float px, float w){ return 1.0 - smoothstep(w, w + 1.0, px); }
// яркость → тон точки; радужка тёмная, поэтому в ней тон поднят
float tone(float lum, float dc){
  float m = 1.0 - smoothstep(uIris - 6.0, uIris + 4.0, dc);
  return pow(mix(smoothstep(0.1, 0.92, lum), smoothstep(0.02, 0.5, lum), m * 0.85), 1.6);
}
// фокус на глазе: дальше ~2 радиусов радужки изображение гаснет
float focus(vec2 ip){ return mix(0.28, 1.0, 1.0 - smoothstep(1.7, 4.0, length(ip - uPup) / uIris)); }
// строка из 8 знаков: mode 0 — таймер 00:00:00, mode 1 — поток цифр 0000-000
float readout(vec2 uv, int mode){
  if (uv.x < 0.0 || uv.y < 0.0 || uv.y >= 1.0 || uv.x >= 6.4) return 0.0;
  float ci = floor(uv.x / 0.8); int i = int(ci); int id;
  vec2 g = vec2((uv.x - ci * 0.8) / 0.6, uv.y);
  if (mode == 0) {
    if (i == 2 || i == 5) id = 12;
    else {
      float v = i < 2 ? floor(uTime / 60.0) : (i < 5 ? floor(mod(uTime, 60.0)) : floor(fract(uTime) * 100.0));
      bool first = i == 0 || i == 3 || i == 6;
      id = int(mod(first ? floor(v / 10.0) : v, 10.0));
    }
  } else {
    if (i == 4) id = 11;
    else id = int(hash(vec2(ci, floor(uTime * (1.5 + ci * 1.3)))) * 10.0);
  }
  return glyph(g, id);
}

void main(){
  float t = uTime, S = max(1.0, uRes.y / 1000.0), early = 1.0 - uOpen;
  vec2 fc = gl_FragCoord.xy;
  vec2 p = (fc - 0.5 * uRes) / uRes.y;
  vec2 s = p - vec2(0.0, uShift);
  // редкие короткие «глитчи»: полосы кадра сдвигаются вбок
  float gb = step(0.9, hash(vec2(floor(t * 5.0), 3.7))) * early * uBoot;
  float band = floor(fc.y / (uRes.y * 0.035));
  float gsh = gb * step(0.6, hash(vec2(band, floor(t * 30.0)))) * (hash(vec2(band + 1.3, floor(t * 15.0))) - 0.5) * uRes.y * 0.05;
  vec2 fg = fc + vec2(gsh, 0.0);
  // «живой» кадр: камера чуть дышит и следует за курсором
  vec2 drift = (vec2(sin(t * 0.37), cos(t * 0.29)) * 3.0 + uLook * 16.0) / (0.6 + uZoom * 0.4);
  vec2 ip = toPhoto(fg, drift);                 // точка фото в пикселях
  float pxPer = uRes.y * uZoom / uK;            // экранных пикселей на пиксель фото
  vec2 em = min(ip, uImg - ip);
  float vig = 1.0 - smoothstep(0.3, 1.0, length(s * vec2(0.8, 1.12)));
  float mask = smoothstep(0.0, 150.0, min(em.x, em.y)) * mix(0.15, 1.0, vig) * focus(ip) * uHas;   // края растворяются в темноте

  // контуры (лучи, веко, радужка) — светящиеся линии
  float o = max(0.8, 1.3 / pxPer);
  float lx1 = lumAt(ip + vec2(o, 0.0)), lx0 = lumAt(ip - vec2(o, 0.0)), ly1 = lumAt(ip + vec2(0.0, o)), ly0 = lumAt(ip - vec2(0.0, o));
  float edgeL = smoothstep(0.06, 0.24, length(vec2(lx1 - lx0, ly1 - ly0)));
  float lumS = (lx1 + lx0 + ly1 + ly0) * 0.25;

  // светодиодная матрица: точка в каждой ячейке, её размер — яркость фото в этом месте
  float cs = max(4.0, floor(uRes.y / 190.0));
  vec2 cc = (floor(fg / cs) + 0.5) * cs, ipc = toPhoto(cc, drift);
  vec2 emc = min(ipc, uImg - ipc);
  vec2 sc = (cc - 0.5 * uRes) / uRes.y - vec2(0.0, uShift);
  float maskC = smoothstep(0.0, 150.0, min(emc.x, emc.y)) * mix(0.15, 1.0, 1.0 - smoothstep(0.3, 1.0, length(sc * vec2(0.8, 1.12)))) * focus(ipc) * uHas;
  float Lc = tone(lumAt(ipc), length(ipc - uPup)) * maskC;
  float dd = length((fg - cc) / cs), rr = 0.5 * sqrt(Lc) * 0.95;
  float dm = 1.0 - smoothstep(rr - 0.6 / cs, rr + 0.6 / cs, dd);
  float halo = exp(-max(dd - rr, 0.0) * 9.0) * Lc * 0.3;
  vec3 col = goldR(0.3 + 0.7 * Lc) * (0.55 + 0.6 * Lc) * (dm + halo);
  col += goldR(tone(lumS, length(ip - uPup))) * 0.13 * mask;          // слабая «подложка» изображения
  col += vec3(1.0, 0.86, 0.56) * edgeL * 0.5 * mask;

  // луч сканера проходит сверху вниз и подсвечивает точки и контуры
  float sy = 0.8 - mod(t * 0.26, 1.7);
  float beam = exp(-abs(s.y - sy) * 55.0);
  col += vec3(1.0, 0.85, 0.55) * (edgeL * 0.9 + dm * 0.35) * beam * mask * early;
  col += vec3(1.0, 0.8, 0.45) * lineW(abs(s.y - sy) * uRes.y, 0.4 * S) * 0.22 * mask * early;
  // тонкая сетка в темноте
  vec2 gv = abs(fract(fc / (56.0 * S)) - 0.5) * 56.0 * S;
  col += vec3(1.0, 0.78, 0.4) * max(lineW(28.0 * S - gv.x, 0.35), lineW(28.0 * S - gv.y, 0.35)) * 0.035 * (1.0 - mask) * early * uBoot;
  col *= mix(mix(0.22, 1.0, smoothstep(-0.5, -0.17, p.y)), 1.0, uOpen);   // низ кадра темнее — там подсказка

  // радужка и живой зрачок (чуть «дышит» и сужается, когда двигается курсор)
  vec2 dq = ip - uPup; float d = length(dq);
  vec2 v = vec2(dq.x, -dq.y) / uIris;          // в радиусах радужки, ось y вверх
  float rN = length(v), ang = atan(v.y, v.x), aN = fract(0.25 - ang / 6.2832);
  float ipx = uIris * pxPer;                    // радиус радужки в экранных пикселях
  float irisM = 1.0 - smoothstep(uIris - 4.0, uIris + 3.0, d);
  float rp = uIris * 0.37 * (1.0 + 0.07 * sin(t * 1.1) - uEnergy * 0.12);
  float pupM = 1.0 - smoothstep(rp - 5.0, rp + 6.0, d);
  col *= 1.0 - 0.6 * pupM * early;
  // радиальные «волокна» радужки — цифровые линии с бегущими импульсами
  float fa = ang / 6.2832 * 96.0, fh = hash(vec2(floor(fa), 1.7));
  float fib = lineW(abs(fract(fa) - 0.5) * 6.2832 / 96.0 * d * pxPer, 0.35 * S) * step(0.45, fh)
            * smoothstep(0.5, 0.6, rN) * (1.0 - smoothstep(0.88, 0.97, rN)) * (0.25 + 0.75 * pow(fract(rN * 1.6 - t * 0.45 + fh * 7.0), 5.0));
  col += vec3(1.0, 0.8, 0.45) * fib * 0.55 * early * uBoot;
  col += vec3(1.0, 0.84, 0.52) * lineW(abs(d - rp) * pxPer, 0.6 * S) * 0.55 * early * uBoot;   // контур зрачка

  // радужка «оцифровывается»: строки кода — слегка сразу, сильнее при приближении
  float digi = mix(0.3 * uBoot, 1.0, smoothstep(1.2, 2.4, uZoom)) * irisM * (1.0 - pupM);
  if (digi > 0.001) {
    vec2 q = dq / uIris * 0.5 * vec2(1.0, -1.0);
    float lines = 0.0, glyphs = 0.0;
    for (int k = 0; k < 3; k++) {
      float L = 0.018 / pow(4.0, float(k));
      float w1 = detailW(L), w2 = detailW(L * 0.45);
      if (w1 > 0.001) glyphs += codeRows(q, L, float(k) * 13.0) * w1;
      if (w2 > 0.001) lines += hLines(q, L * 0.45, float(k) * 7.0) * w2;
    }
    col += vec3(1.0, 0.78, 0.36) * (glyphs * 0.9 + lines * 0.28) * digi;
  }

  // интерфейс сканера вокруг радужки: кольца с делениями, рамка, прицел, цифры
  float hf = uBoot * (1.0 - smoothstep(0.15, 0.8, uOpen)) * (0.85 + uEnergy * 0.5);
  if (hf > 0.001) {
    float rev = smoothstep(0.0, 0.7, uBoot), hud = 0.0;
    vec2 av = abs(v);
    // кольцо 1: пунктир, медленно вращается; по нему бежит яркая «комета»
    float a1 = fract(aN + t * 0.02), r1 = lineW(abs(rN - 1.16) * ipx, 0.55 * S);
    hud += r1 * step(0.2, fract(a1 * 36.0)) * 0.75 * step(aN, rev);
    hud += lineW(abs(rN - 1.16) * ipx, 1.4 * S) * pow(fract(aN - t * 0.3), 10.0) * 1.6;
    // кольцо 2: деления (каждое 10-е — длиннее)
    float a2 = aN * 120.0, tickN = floor(a2 + 0.5), tl = mod(tickN, 10.0) < 0.5 ? 0.09 : 0.045;
    hud += lineW(abs(fract(a2 + 0.5) - 0.5) / 120.0 * 6.2832 * rN * ipx, 0.45 * S) * step(1.24, rN) * step(rN, 1.24 + tl) * 0.65 * step(aN, rev);
    // кольцо 3: три дуги, вращаются навстречу
    hud += lineW(abs(rN - 1.4) * ipx, 1.1 * S) * step(fract((aN - t * 0.05) * 3.0), 0.2) * 0.7 * rev;
    // уголки рамки вокруг радужки
    float B = 1.62, bl = 0.24;
    hud += (lineW(abs(av.x - B) * ipx, 0.55 * S) * step(B - bl, av.y) * step(av.y, B)
          + lineW(abs(av.y - B) * ipx, 0.55 * S) * step(B - bl, av.x) * step(av.x, B)) * 0.9 * rev;
    // прицел: пунктир по горизонтали и короткие засечки по вертикали
    hud += lineW(abs(v.y) * ipx, 0.45 * S) * step(1.5, av.x) * step(av.x, 2.15) * step(0.45, fract(av.x * 9.0)) * 0.5 * rev;
    hud += lineW(abs(v.x) * ipx, 0.45 * S) * step(1.5, av.y) * step(av.y, 1.78) * 0.5 * rev;
    // цифры у рамки: таймер сверху слева и поток данных снизу справа
    float gH = max(0.085, uGlyph * S / ipx), rd0 = step(0.75, uBoot);
    hud += readout((v - vec2(-B, B + 0.05)) / gH, 0) * 0.85 * rd0;
    hud += readout((v - vec2(B - 6.2 * gH, -B - 0.05 - gH)) / gH, 1) * 0.7 * rd0;
    col += vec3(1.0, 0.84, 0.52) * hud * hf;
  }

  // зрачок раскрывается в портал: внутри — космос, по краю — золотое кольцо света
  float pr = mix(rp, uIris * 2.6, uDil);
  float inP = 1.0 - smoothstep(pr - 1.5 / pxPer, pr + 1.5 / pxPer, d);
  float depth = clamp((pr - d) / max(pr, 1.0), 0.0, 1.0);
  col = mix(col, vec3(0.0), inP * uOpen);
  float rdp = abs(d - pr) * pxPer;   // расстояние до кольца в экранных пикселях
  col += vec3(1.0, 0.82, 0.5) * (exp(-rdp / 4.0) * 1.1 + exp(-rdp / 40.0) * 0.4) * uOpen;

  // золотая пыль в темноте вокруг
  vec2 gp = fc / 9.0, gid = floor(gp); float gh = hash(gid + 7.0);
  col += vec3(1.0, 0.8, 0.45) * step(0.985, gh) * smoothstep(0.3, 0.0, length(fract(gp) - 0.5)) * (0.3 + 0.7 * sin(t * 1.5 + gh * 50.0)) * (1.0 - mask) * 0.5;
  // лёгкий цифровой шум
  col += (hash(fc + floor(t * 24.0)) - 0.5) * 0.03;
  // в начале глаз «открывается»: щель раскрывается по вертикали, по её краю — золотая линия
  float slit = (1.0 - uBlink) * 0.62 - abs(s.y);
  col *= smoothstep(0.0, 0.05, slit);
  col += vec3(1.0, 0.82, 0.5) * exp(-abs(slit) * uRes.y * 0.25) * uBlink * (1.0 - uBlink) * 3.0 * (1.0 - smoothstep(0.3, 0.75, abs(s.x)));
  float alpha = 1.0 - inP * uOpen * smoothstep(0.0, 0.5, depth);
  gl_FragColor = vec4(max(col, 0.0), alpha * uAlpha);
}`;
