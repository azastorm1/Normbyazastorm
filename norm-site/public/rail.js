// Страница «Вешалка» — как витрина из ролика.
// Серая стена: вещи плотно висят на тросе и повёрнуты «веером» к курсору — вещь под курсором смотрит прямо на покупателя.
// Тёмная витрина «after dark»: вся коллекция, вещи висят боком на деревянных плечиках, под курсором поворачиваются вполоборота.
// Клик — белый экран с вещью: вид 1/2, размер, в корзину. Корзина общая с главной (localStorage 'cart', формат как addReady в app.js).
// Мягкая 3D-ткань — rail3d.js (у каждой вешалки свой холст); без WebGL — обычные картинки.
(function () {
  'use strict';
  var I = window.I18N, lang = 'ru';
  try { lang = localStorage.getItem('lang') || ''; } catch (e) {}
  if (!I[lang]) { var nl = (navigator.language || 'ru').slice(0, 2); lang = I[nl] ? nl : 'ru'; }
  var $ = function (id) { return document.getElementById(id); };
  var T = function (k) { return (I[lang] && I[lang][k]) || I.ru[k] || k; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var L = function (o) { return o ? (o[lang] || o.ru || '') : ''; };
  var grp = function (n, sep) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep); };
  var money = function (n) { return n ? grp(n, ' ') + ' сум' : T('on_request'); };
  var f1 = function (n) { return Math.round(n * 10) / 10; };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  var CATS = ['hoodie', 'tee', 'polo', 'shorts', 'joggers', 'cap'];
  var KIND = { hoodie: 'top', tee: 'top', polo: 'top', shorts: 'bottom', joggers: 'bottom', cap: 'cap' };
  var HGT = { hoodie: 196, tee: 150, polo: 176, shorts: 128, joggers: 226, cap: 70 };   // высота вещи при высоте вешалки 300
  var MAXW = { hoodie: 205, tee: 205, polo: 190, shorts: 185, joggers: 160, cap: 120 };
  var THICK = { hoodie: 1, tee: 0.55, polo: 0.62, shorts: 0.9, joggers: 0.9, cap: 1 };   // толщина вещи в 3D (худи — самая объёмная)
  var touch = !!(window.matchMedia && matchMedia('(hover: none), (pointer: coarse)').matches);
  var still2 = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.documentElement.classList.toggle('touch', touch);
  var RAD = Math.PI / 180;
  var DATA = null, MAN = {}, ALL = [], cat = '', railA = null, railB = null;

  // ---------- язык ----------
  function applyLang() {
    document.documentElement.lang = lang;
    document.title = T('nav_rail') + ' — Norm by Azastorm';
    document.querySelectorAll('[data-i18n]').forEach(function (e) { e.textContent = T(e.dataset.i18n); });
    document.querySelectorAll('#lang button').forEach(function (b) { b.classList.toggle('on', b.dataset.l === lang); });
    $('hintA').textContent = T(touch ? 'rail_hint_touch' : 'rail_hint');
    $('cartBtn').setAttribute('aria-label', T('cart'));
    try { localStorage.setItem('lang', lang); } catch (e) {}
    if (DATA) { renderCats(); [railA, railB].forEach(function (r) { if (r) r.relabel(); }); if (!$('pv').hidden) renderPV(); }
  }
  $('lang').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; lang = b.dataset.l; applyLang(); });

  // ---------- корзина (как на главной) ----------
  function readCart() { try { return JSON.parse(localStorage.getItem('cart') || '[]') || []; } catch (e) { return []; } }
  function updateCount() { $('cartCount').textContent = readCart().reduce(function (a, x) { return a + (+x.qty || 0); }, 0); }
  window.addEventListener('storage', function (e) { if (e.key === 'cart') updateCount(); });
  function addToCart(p, size) {
    var cart = readCart(), title = (p.brand ? p.brand + ' ' : '') + L(p.name);
    var color = ((DATA.settings && DATA.settings.colors) || [])[0];
    cart.push({
      id: Math.random().toString(36).slice(2, 9), kind: 'ready', title: title, sub: T(p.category) + ' · ' + size,
      price: +p.price || 0, qty: 1, photo: p.photo,
      config: { mode: 'ready', productId: p.id, productName: title, item: p.category, size: size, color: color ? color.id : 'navy', leadTime: p.leadTime || '' }
    });
    try { localStorage.setItem('cart', JSON.stringify(cart)); } catch (e) {}
    updateCount();
    var b = $('cartBtn'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
    toast('✓ ' + T('added') + ' · ' + esc(title) + ' · ' + esc(size), '<a href="/?cart=1">' + esc(T('rail_go_cart')) + '</a>');
  }
  var toastT = 0;
  function toast(text, link) {
    var t = $('toast'); t.innerHTML = '<span>' + text + '</span>' + (link || ''); t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 4800);
  }

  // ---------- крючок, бирка ----------
  function tagText(p) { return p.available === false ? T('out_stock') : (p.price ? grp(p.price, ' ') : '—'); }
  function hookPath(hx, y0, s) {
    return 'M' + f1(hx) + ' ' + f1(y0) + ' L' + f1(hx) + ' ' + f1(y0 * 0.55) +
      ' C' + f1(hx) + ' ' + f1(y0 * 0.3) + ' ' + f1(hx - 7 * s) + ' ' + f1(y0 * 0.22) + ' ' + f1(hx - 7 * s) + ' ' + f1(0.5 * s) +
      ' C' + f1(hx - 7 * s) + ' ' + f1(-8.5 * s) + ' ' + f1(hx + 8 * s) + ' ' + f1(-9.5 * s) + ' ' + f1(hx + 8 * s) + ' ' + f1(-1.5 * s) +
      ' C' + f1(hx + 8 * s) + ' ' + f1(2 * s) + ' ' + f1(hx + 6 * s) + ' ' + f1(3.5 * s) + ' ' + f1(hx + 3.5 * s) + ' ' + f1(3.5 * s);
  }
  // back — за вещью, front — перед ней; wood — деревянная шейка плечиков (тёмная витрина и крупный вид)
  function hanger(kind, w, h, hx, drop, s, wood) {
    var y0 = kind === 'bottom' ? drop - 4 * s : kind === 'cap' ? drop + 8 * s : drop + 0.05 * h, back = '', front = '';
    var ww = Math.max(1.8, 2.3 * s);
    var hook = '<path class="wire" stroke-width="' + f1(ww) + '" d="' + hookPath(hx, y0, s) + '"/>' +
      '<path class="wire-hi" stroke-width="' + f1(Math.max(0.7, ww * 0.3)) + '" d="M' + f1(hx - 6.3 * s) + ' ' + f1(-1 * s) + ' C' + f1(hx - 6 * s) + ' ' + f1(-6.8 * s) + ' ' + f1(hx + 2.5 * s) + ' ' + f1(-8.2 * s) + ' ' + f1(hx + 6 * s) + ' ' + f1(-4.6 * s) + '"/>';
    if (kind === 'bottom') {
      front += '<path class="wire" stroke-width="' + f1(ww) + '" d="M' + f1(hx - 0.42 * w) + ' ' + f1(y0) + ' L' + f1(hx + 0.42 * w) + ' ' + f1(y0) + '"/>';
      [-0.34, 0.34].forEach(function (k) { front += '<rect class="clip" x="' + f1(hx + k * w - 4.5 * s) + '" y="' + f1(y0 - 2 * s) + '" width="' + f1(9 * s) + '" height="' + f1(15 * s) + '" rx="' + f1(2 * s) + '"/>'; });
    }
    if (kind === 'top') { back += hook; if (wood) front += '<rect class="wood" x="' + f1(hx - 3.5 * s) + '" y="' + f1(drop - 11 * s) + '" width="' + f1(7 * s) + '" height="' + f1(12 * s) + '" rx="' + f1(1.5 * s) + '"/>'; }
    else front += hook;
    return { back: back, front: front, tagX: hx + 6 * s, tagY: drop * 0.36 };
  }

  // ---------- одна вешалка ----------
  // cfg: { theme: 'wall' | 'night', nameEl, dotsEl }
  function createRail(root, cfg) {
    var night = cfg.theme === 'night';
    var scroller = root.querySelector('.scroller'), track = root.querySelector('.track'), rod = root.querySelector('svg.rod');
    var LIST = [], G = [], cur = -1;
    var S = 1, SW = 0, SH = 0, ROD = 0, SAG = 0, SP = 0, CW = 0, PADL = 0, PERS = 1300;
    var pan = 0, panT = 0, focus = 0, focusT = 0, prevFocus = 0, mouseIn = false, mouseX = 0, mouseY = 0, mvx = 0, mvy = 0, lastMoveT = 0, lastAct = performance.now();
    var raf = 0, idle = 0, lastT = 0, trackT = '', inView = true, gl = null, hovA = night ? 0 : 1;
    // серая стена — «веер» к курсору (FAN° у дальних вещей), тёмная — все боком (SIDE°), под курсором вполоборота (TURN°)
    // K/CD — качание на крючке: тяжёлая вещь чуть качнётся и сразу успокоится (без дрожи); WR — скорость поворота (~1 с, без рывка в начале)
    var FAN = 58, SIDE = 78, TURN = 30, SPREAD = night ? 40 : 30, K = 30, CD = 8.5, PUSH = still2 ? 0 : (touch ? 0.015 : 0.03), WR = 4.2, easing = false;
    // плавная пружина без перелёта: значение мягко разгоняется и мягко тормозит у цели
    function ease(g, k, target, w, dt) {
      var x = g[k], kv = k + 'v';
      if (x == null || still2) { g[k] = target; g[kv] = 0; return target; }
      var v = g[kv] + (w * w * (target - x) - 2 * w * g[kv]) * dt;
      x += v * dt; g[k] = x; g[kv] = v;
      if (Math.abs(target - x) > (k === 'ha' ? 0.002 : 0.05) || Math.abs(v) > 0.05) easing = true;
      return x;
    }
    var DROP = night ? { top: 34, bottom: 26, cap: 40 } : { top: 26, bottom: 20, cap: 32 };

    function glReady() {
      if (gl || !window.NormRail3D) return;
      var g3 = window.NormRail3D.create(root, { hanger: night ? 'wood' : 'wire', wire: night ? 0xd2d5d9 : 0xaeb1b6, shadow: night ? 0.22 : 0.3 });
      if (!g3.ok) return;
      gl = g3; root.classList.add('gl');
      gl.onLost = function () { gl = null; root.classList.remove('gl'); root.style.cursor = ''; layout(); wake(); };
      if (G.length) { layout(); glItems(); }
      wake();
    }
    function glItems() {
      if (!gl) return;
      gl.setItems(G.map(function (g) { return { img: g.img, kind: g.m ? g.kind : 'flat', thick: THICK[g.p.category] || 1, w: g.w, h: g.h, drop: g.drop, hx: g.hx, tag: tagText(g.p), out: g.p.available === false }; }),
        { W: SW, H: SH, S: S, D: +PERS });
      G.forEach(function (g) { g.T1 = g.T2 = g.o1 = g.zi = null; });
    }

    function setList(list, animate) {
      LIST = list; track.innerHTML = ''; G = []; cur = -1;
      var t0 = performance.now();
      LIST.forEach(function (p, i) {
        var m = MAN[p.photo] || null, kind = KIND[p.category] || 'top';
        var el = document.createElement('button'); el.type = 'button'; el.className = 'g';
        el.innerHTML = '<div class="hang"><svg class="hgr hb" aria-hidden="true"></svg>' +
          '<img alt="" draggable="false" decoding="async" src="' + esc(m ? m.img : p.photo) + '"' + (m ? '' : ' class="flat"') + '>' +
          '<svg class="hgr hf" aria-hidden="true"></svg><span class="tag' + (p.available === false ? ' out' : '') + '"></span></div>';
        var slot = document.createElement('div'); slot.className = 'slot';
        var sh = document.createElement('div'); sh.className = 'shd';
        track.appendChild(slot); track.appendChild(sh); track.appendChild(el);
        var g = { p: p, m: m, kind: kind, el: el, slot: slot, sh: sh, hang: el.firstChild, img: el.querySelector('img'), hb: el.querySelector('.hb'), hf: el.querySelector('.hf'), tag: el.querySelector('.tag'),
          sw: 0, v: animate && !still2 ? (Math.random() - 0.5) * 30 : 0, t0: animate && !still2 ? t0 + i * 45 : 0 };
        g.ready = g.img.complete && g.img.naturalWidth > 0;
        if (!g.ready) {
          var shown = function () { if (g.ready) return; g.ready = true; if (!still2) { g.t0 = performance.now(); g.v = (Math.random() - 0.5) * 30; } wake(); };
          g.img.addEventListener('load', shown, { once: true }); g.img.addEventListener('error', shown, { once: true });
        }
        el.addEventListener('click', function () { openPV(LIST, i, api); });
        el.addEventListener('focus', function () { goTo(i, true); });
        G.push(g);
      });
      relabel(true);
      if (cfg.dotsEl) cfg.dotsEl.innerHTML = LIST.length > 1 ? LIST.map(function (p, i) { return '<button type="button" aria-label="' + esc(L(p.name)) + '" data-i="' + i + '"></button>'; }).join('') : '';
      layout(); glItems(); lastAct = performance.now();
      // на телефоне тёмная витрина начинается со второй вещи — видно три сразу, как в ролике
      var start = touch ? (night && LIST.length > 2 ? 1 : 0) : Math.floor((LIST.length - 1) / 2);
      if (touch) scroller.scrollLeft = start * SP;
      else { focus = focusT = G.length ? G[start].cx : 0; pan = panT = clamp(focus - SW / 2, 0, Math.max(0, CW - SW)); }
      prevFocus = focus;
      setCurrent(start, true);
      wake();
    }
    function relabel(noGL) {
      G.forEach(function (g) { g.el.setAttribute('aria-label', L(g.p.name) + ' — ' + money(g.p.price)); g.tag.textContent = tagText(g.p); });
      if (gl && G.length && !noGL) glItems();   // бирки в 3D рисуются заново (язык «нет в наличии»)
      setCurrent(cur, true);
    }

    function layout() {
      SW = root.clientWidth; SH = root.clientHeight; S = SH / 300;
      ROD = night ? 3 : 20 * S; SAG = night ? 0 : Math.min(44, SW * 0.026);
      var n = Math.max(1, LIST.length);
      SP = touch ? SW * (night ? 0.33 : 0.36) : (night ? 118 : 80) * S;
      PADL = touch ? (SW - SP) / 2 : Math.max(60, (SW - n * SP) / 2);
      CW = touch ? n * SP + (SW - SP) : Math.max(SW, n * SP + PADL * 2);
      track.style.width = CW + 'px';
      PERS = f1(1300 * S);
      G.forEach(function (g, i) {
        var c = g.p.category, m = g.m, gw = m ? (m.gw || m.w) : 0, gh = m ? (m.gh || m.h) : 0, ar = m ? gw / gh : 0.78;
        var h = HGT[c] * S, w = h * ar;
        if (w > MAXW[c] * S) { w = MAXW[c] * S; h = w / ar; }
        g.w = w; g.h = h; g.drop = DROP[g.kind] * S; g.cx = PADL + SP * (i + 0.5); g.hx = (m ? m.hookX : 0.5) * w;
        g.el.style.left = f1(g.cx - g.hx) + 'px'; g.el.style.width = f1(w) + 'px'; g.el.style.height = f1(g.drop + h) + 'px';
        g.el.style.top = gl ? f1(ROD) + 'px' : '0';
        g.hang.style.width = f1(w) + 'px'; g.hang.style.height = f1(g.drop + h) + 'px'; g.hang.style.transformOrigin = f1(g.hx) + 'px 0';
        if (m) { var k = h / gh; g.img.style.width = f1(m.w * k) + 'px'; g.img.style.height = ''; g.img.style.left = f1(-(m.gx || 0) * k) + 'px'; g.img.style.top = f1(g.drop - (m.gy || 0) * k) + 'px'; }
        else { g.img.style.width = f1(w) + 'px'; g.img.style.height = f1(h) + 'px'; g.img.style.left = '0'; g.img.style.top = f1(g.drop) + 'px'; }
        g.T1 = g.T2 = g.o1 = g.zi = g.so = g.st = null; g.vis = null;
        var hg = hanger(g.kind, w, h, g.hx, g.drop, S, night);
        [g.hb, g.hf].forEach(function (sv) { sv.setAttribute('width', f1(w)); sv.setAttribute('height', f1(g.drop + h)); });
        g.hb.innerHTML = hg.back; g.hf.innerHTML = hg.front;
        g.tag.style.left = f1(hg.tagX) + 'px'; g.tag.style.top = f1(hg.tagY) + 'px';
        g.tag.style.height = f1(15 * S) + 'px'; g.tag.style.fontSize = f1(Math.max(8.5, 9.5 * S)) + 'px'; g.tag.style.padding = '0 ' + f1(5 * S) + 'px';
        g.slot.style.left = f1(g.cx - SP / 2) + 'px'; g.slot.style.width = f1(SP) + 'px';
        g.sh.style.left = f1(g.cx - w * 0.36) + 'px'; g.sh.style.width = f1(w * 0.72) + 'px'; g.sh.style.top = f1(ROD + g.drop + h + 12 * S) + 'px';
      });
      if (rod) {   // тонкий трос с провисом
        var y1 = ROD + SAG * 2;
        rod.setAttribute('viewBox', '0 0 ' + SW + ' ' + SH);
        rod.innerHTML = '<path d="M-20 ' + f1(ROD) + ' Q' + f1(SW / 2) + ' ' + f1(y1) + ' ' + f1(SW + 20) + ' ' + f1(ROD) + '" fill="none" stroke="#2a2a2d" stroke-width="' + f1(2.6 * S) + '" stroke-linecap="round"/>' +
          '<path d="M-20 ' + f1(ROD - 0.7 * S) + ' Q' + f1(SW / 2) + ' ' + f1(y1 - 0.7 * S) + ' ' + f1(SW + 20) + ' ' + f1(ROD - 0.7 * S) + '" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="' + f1(0.8 * S) + '"/>';
      }
      if (gl) gl.resize(SW, SH, S, +PERS);
    }
    function rodY(x) { var t = clamp(x / Math.max(1, SW), 0, 1); return ROD + SAG * 4 * t * (1 - t); }
    function easeOutBack(t) { var c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

    function wake() { idle = 0; if (!raf && inView) { lastT = 0; raf = requestAnimationFrame(frame); } }
    function frame(t) {
      raf = 0;
      var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60; lastT = t;
      var moving = false;
      if (touch) { pan = scroller.scrollLeft; focus = pan + SW / 2; }
      else {
        if (mouseIn && CW > SW) panT = clamp((mouseX - 60) / Math.max(1, SW - 120), 0, 1) * (CW - SW);
        if (mouseIn) focusT = mouseX + panT;
        pan += (panT - pan) * Math.min(1, dt * 3); focus += (focusT - focus) * Math.min(1, dt * 5);
        if (Math.abs(panT - pan) > 0.3 || Math.abs(focusT - focus) > 0.3) moving = true;
        var tr = 'translate3d(' + f1(-pan) + 'px,0,0)'; if (tr !== trackT) { track.style.transform = tr; trackT = tr; }
      }
      var fv = (focus - prevFocus) / dt; prevFocus = focus;
      if (night) { var hT = !touch && mouseIn ? 1 : 0; hovA += (hT - hovA) * Math.min(1, dt * 3); if (Math.abs(hT - hovA) > 0.004) moving = true; }
      var now = performance.now(), best = -1, bestD = 1e9, v0 = pan - SP * 2, v1 = pan + SW + SP * 2;
      easing = false;
      for (var i = 0; i < G.length; i++) {
        var g = G[i], d = (g.cx - focus) / SP, ad = Math.abs(d);
        if (ad < bestD) { bestD = ad; best = i; }
        if (g.cx + g.w < v0 || g.cx - g.w > v1) {
          if (g.vis !== false) { g.el.style.visibility = g.sh.style.visibility = 'hidden'; g.vis = false; if (gl) gl.hide(i); }
          g.sw = g.v = 0; g.ry = g.ha = g.sx = null; continue;
        }
        if (g.vis === false) g.el.style.visibility = g.sh.style.visibility = '';
        g.vis = true;
        // цели поворота/выдвижения/раздвигания, а сами значения догоняют их плавно (ease)
        var aT = Math.exp(-d * d * 1.6) * hovA, ryT;
        if (night) ryT = -(SIDE + (TURN - SIDE) * aT);
        else ryT = -(d > 0 ? 1 : -1) * FAN * (1 - Math.exp(-ad * 1.6));
        if (g.kind === 'cap') ryT *= 0.35;   // кепка на фото уже вполоборота — сильно не крутим
        var shxT = (d > 0 ? 1 : -1) * SPREAD * S * (1 - Math.exp(-ad * 2.5)) * (night ? hovA : 1);
        var ry = ease(g, 'ry', ryT, WR, dt), a = clamp(ease(g, 'ha', aT, WR, dt), 0, 1), shx = ease(g, 'sx', shxT, WR * 1.1, dt);
        var z = a * (night ? 50 : 30) * S, sc = 1 + a * 0.035;
        g.v += (-K * g.sw - CD * g.v - fv * Math.exp(-d * d * 1.6) * PUSH) * dt; g.sw += g.v * dt;
        if (g.sw > 2.5) { g.sw = 2.5; g.v = 0; } else if (g.sw < -2.5) { g.sw = -2.5; g.v = 0; }
        if (Math.abs(g.v) > 0.04 || Math.abs(g.sw) > 0.04) moving = true;
        var e = 1, op = 1;
        if (!g.ready) { e = 0; op = 0; }
        else if (g.t0) { var k2 = (now - g.t0) / 560; if (k2 < 1) { e = k2 < 0 ? 0 : easeOutBack(k2); op = clamp(k2 * 2.4, 0, 1); moving = true; } else g.t0 = 0; }
        var y = rodY(g.cx + shx - pan) + (1 - e) * -90 * S;
        if (gl) gl.pose(i, g.cx + shx - pan - SW / 2, SH / 2 - y, z, ry * RAD, -g.sw * RAD, sc, op, 100 - Math.round(ad * 10));
        else {
          var T1 = 'translate3d(' + f1(shx) + 'px,' + f1(y) + 'px,0) perspective(' + PERS + 'px) translateZ(' + f1(z) + 'px) rotateY(' + ry.toFixed(1) + 'deg) rotateZ(' + g.sw.toFixed(2) + 'deg) scale(' + sc.toFixed(3) + ')';
          if (T1 !== g.T1) { g.hang.style.transform = T1; g.T1 = T1; }
          var T2 = 'rotateY(' + (-ry).toFixed(0) + 'deg)'; if (T2 !== g.T2) { g.tag.style.transform = T2; g.T2 = T2; }
          var o1 = op.toFixed(2); if (o1 !== g.o1) { g.el.style.opacity = o1; g.o1 = o1; }
          var zi = 100 - Math.round(ad * 10); if (zi !== g.zi) { g.el.style.zIndex = zi; g.zi = zi; }
        }
        var so = ((0.5 + a * 0.3) * op).toFixed(2); if (so !== g.so) { g.sh.style.opacity = so; g.so = so; }
        var st = 'translateX(' + Math.round(shx) + 'px) scaleX(' + (0.4 + 0.6 * Math.cos(ry * RAD)).toFixed(2) + ')';
        if (st !== g.st) { g.sh.style.transform = st; g.st = st; }
      }
      if (gl) {
        var br = still2 ? 0 : clamp(1 - (now - lastAct - 5000) / 1500, 0, 1), dec = Math.exp(-dt * 6);
        mvx *= dec; mvy *= dec;
        var en = gl.render(dt, { x: mouseX - SW / 2, y: SH / 2 - mouseY, vx: mvx, vy: -mvy, active: mouseIn && !touch, breath: br });
        if (en > 0.02 || br > 0) moving = true;
      }
      if (best !== cur && best >= 0) setCurrent(best);
      if (easing) moving = true;
      idle = moving ? 0 : idle + 1;
      if (idle < 12 && inView) raf = requestAnimationFrame(frame);
    }
    function setCurrent(i, force) {
      if (i === cur && !force) return; cur = i;
      var p = LIST[i];
      if (cfg.nameEl) cfg.nameEl.textContent = p ? L(p.name) : ' ';
      if (cfg.dotsEl) cfg.dotsEl.querySelectorAll('button').forEach(function (b, k) { b.classList.toggle('on', k === i); });
    }
    function goTo(i, smooth) {
      var g = G[i]; if (!g) return;
      if (touch) scroller.scrollTo({ left: g.cx - SW / 2, behavior: smooth ? 'smooth' : 'auto' });
      else { mouseIn = false; focusT = g.cx; panT = clamp(g.cx - SW / 2, 0, Math.max(0, CW - SW)); }
      wake();
    }

    root.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = performance.now();
      if (mouseIn && lastMoveT) { var dtm = Math.max(8, t - lastMoveT); mvx = mvx * 0.5 + (x - mouseX) / dtm * 500; mvy = mvy * 0.5 + (y - mouseY) / dtm * 500; }
      mouseIn = true; mouseX = x; mouseY = y; lastMoveT = t; lastAct = t;
      if (gl) root.style.cursor = gl.pick(x - SW / 2, SH / 2 - y) >= 0 ? 'pointer' : '';
      wake();
    });
    root.addEventListener('pointerleave', function (e) {
      if (e.pointerType !== 'mouse') return;
      mouseIn = false; lastMoveT = 0; if (G[cur]) focusT = G[cur].cx; wake();   // вещь под курсором остаётся лицом
    });
    scroller.addEventListener('scroll', function () { lastAct = performance.now(); wake(); }, { passive: true });
    root.addEventListener('click', function (e) {
      if (!gl || e.target.closest('.g')) return;
      var r = root.getBoundingClientRect(), cx = e.clientX - r.left, cy = e.clientY - r.top, i = gl.pick(cx - SW / 2, SH / 2 - cy);
      // мимо силуэта, но рядом с вещью, которая сейчас повёрнута к покупателю, — открываем её
      if (i < 0 && G[cur]) { var g = G[cur]; if (Math.abs(cx - (g.cx - pan)) < Math.max(SP, g.w * 0.6) && cy > ROD && cy < ROD + g.drop + g.h + 24 * S) i = cur; }
      if (i >= 0) openPV(LIST, i, api);
    });
    root.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); var i = clamp(cur + (e.key === 'ArrowRight' ? 1 : -1), 0, G.length - 1);
      if (G[i]) G[i].el.focus({ preventScroll: true });
    });
    if (cfg.dotsEl) cfg.dotsEl.addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) goTo(+b.dataset.i, true); });
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { inView = es[0].isIntersecting; if (inView) wake(); }, { rootMargin: '120px 0px' }).observe(root);
    window.addEventListener('norm:rail3d', glReady);

    var api = {
      setList: setList, relabel: relabel, glReady: glReady, goTo: goTo,
      resize: function () { var keep = cur; layout(); glItems(); if (touch) scroller.scrollLeft = G[keep] ? G[keep].cx - SW / 2 : 0; else if (G[keep]) { focus = focusT = G[keep].cx; pan = panT = clamp(focus - SW / 2, 0, Math.max(0, CW - SW)); } wake(); }
    };
    return api;
  }

  // ---------- категории (подпись над заголовком) ----------
  function catsWithItems() { return CATS.filter(function (c) { return ALL.some(function (p) { return p.category === c; }); }); }
  function listFor(c) {
    return c === 'all' ? CATS.reduce(function (a, k) { return a.concat(ALL.filter(function (p) { return p.category === k; })); }, [])
      : ALL.filter(function (p) { return p.category === c; });
  }
  function renderCats() {
    $('cats').innerHTML = catsWithItems().concat(['all']).map(function (c) {
      return '<button type="button" role="tab" data-c="' + c + '" aria-selected="' + (c === cat) + '" class="' + (c === cat ? 'on' : '') + '">' + esc(T(c === 'all' ? 'filter_all' : c)) + '</button>';
    }).join('');
  }
  function setCat(c, animate) {
    cat = c; renderCats();
    try { history.replaceState(null, '', '#' + c); } catch (e) {}
    railA.setList(listFor(c), animate);
  }
  $('cats').addEventListener('click', function (e) { var b = e.target.closest('button[data-c]'); if (b && b.dataset.c !== cat) setCat(b.dataset.c, true); });

  // ---------- вещь крупно (белый экран) ----------
  var pvList = [], pvIdx = 0, pvSide = 0, pvSize = '', pvRail = null;
  function openPV(list, i, rail) {
    pvList = list; pvIdx = i; pvSide = 0; pvRail = rail;
    var p = list[i]; pvSize = (p.sizes || []).indexOf('M') >= 0 ? 'M' : (p.sizes || [])[0] || '';
    $('pv').hidden = false; document.body.style.overflow = 'hidden';
    renderPV();
    $('pvClose').focus({ preventScroll: true });
  }
  function closePV() { $('pv').hidden = true; document.body.style.overflow = ''; if (pvRail) pvRail.goTo(pvIdx, false); }
  function sideSrc(p, sd) { var src = sd ? p.photo2 : p.photo; return { src: src, m: MAN[src] || null }; }
  function renderStage() {
    var p = pvList[pvIdx], st = $('pvStage'), s = sideSrc(p, pvSide), kind = KIND[p.category] || 'top';
    var W = st.clientWidth, H = st.clientHeight, sc = H / 520, drop = 40 * sc;
    var gw = s.m ? (s.m.gw || s.m.w) : 0, gh = s.m ? (s.m.gh || s.m.h) : 0, ar = s.m ? gw / gh : 856 / 1100;
    var h = Math.min(H - drop - 30 * sc, (kind === 'cap' ? 0.5 : p.category === 'shorts' ? 0.7 : 0.9) * W / ar);
    var w = h * ar, hx = (s.m ? s.m.hookX : 0.5) * w, hg = hanger(s.m ? kind : 'cap', w, h, hx, drop, sc * 1.2, true), k = s.m ? h / gh : 1;
    var ist = s.m ? 'left:' + f1(-(s.m.gx || 0) * k) + 'px;top:' + f1(drop - (s.m.gy || 0) * k) + 'px;width:' + f1(s.m.w * k) + 'px'
      : 'left:0;top:' + f1(drop) + 'px;width:' + f1(w) + 'px;height:' + f1(h) + 'px';
    var box = $('pvHang');
    box.style.width = f1(w) + 'px'; box.style.height = f1(drop + h) + 'px'; box.style.marginLeft = f1(-hx) + 'px'; box.style.transformOrigin = f1(hx) + 'px 0'; box.style.top = f1(14 * sc) + 'px';
    box.innerHTML = '<div style="position:relative;width:100%;height:100%;transform-origin:' + f1(hx) + 'px 0">' +
      '<svg class="hgr" width="' + f1(w) + '" height="' + f1(drop + h) + '" aria-hidden="true">' + hg.back + '</svg>' +
      '<img alt="' + esc(L(p.name)) + '" src="' + esc(s.m ? s.m.img : s.src) + '"' + (s.m ? '' : ' class="flat"') + ' style="' + ist + '">' +
      '<svg class="hgr" width="' + f1(w) + '" height="' + f1(drop + h) + '" aria-hidden="true">' + hg.front + '</svg></div>';
  }
  function renderPV() {
    var p = pvList[pvIdx]; if (!p) return;
    $('pvIdx').textContent = String(pvIdx + 1).padStart(2, '0') + ' / ' + String(pvList.length).padStart(2, '0');
    $('pvName').textContent = L(p.name);
    $('pvPrice').textContent = money(p.price);
    $('pvTabs').innerHTML = p.photo2 ? [0, 1].map(function (k) { return '<button type="button" data-v="' + k + '" class="' + (k === pvSide ? 'on' : '') + '">' + esc(T(k ? 'rail_view2' : 'rail_view1')) + '</button>'; }).join('') : '';
    $('pvSizes').innerHTML = (p.sizes || []).map(function (z) { return '<button type="button" data-s="' + esc(z) + '" class="' + (z === pvSize ? 'on' : '') + '">' + esc(z) + '</button>'; }).join('');
    var out = p.available === false;
    $('pvAdd').disabled = out; $('pvAdd').textContent = out ? T('out_stock') : T('add_cart');
    $('pvShop').href = '/?p=' + encodeURIComponent(p.id);
    renderStage();
  }
  $('pvTabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-v]'); if (!b || +b.dataset.v === pvSide) return;
    var box = $('pvHang').firstChild, next = +b.dataset.v;
    var swap = function () { pvSide = next; renderPV(); var nb = $('pvHang').firstChild; if (nb && nb.animate && !still2) nb.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }], { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1.2)' }); };
    if (box && box.animate && !still2) box.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)' }], { duration: 170, easing: 'ease-in' }).onfinish = swap; else swap();
  });
  $('pvSizes').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-s]'); if (!b) return; pvSize = b.dataset.s;
    $('pvSizes').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
  });
  $('pvAdd').addEventListener('click', function () { var p = pvList[pvIdx]; if (p && p.available !== false) addToCart(p, pvSize || (p.sizes || [])[0] || 'M'); });
  function pvStep(k) { var n = pvList.length; if (n < 2) return; pvIdx = (pvIdx + k + n) % n; pvSide = 0; var p = pvList[pvIdx]; if ((p.sizes || []).indexOf(pvSize) < 0) pvSize = (p.sizes || []).indexOf('M') >= 0 ? 'M' : (p.sizes || [])[0] || ''; renderPV(); }
  $('pvClose').addEventListener('click', closePV);
  document.addEventListener('keydown', function (e) {
    if ($('pv').hidden) return;
    if (e.key === 'Escape') closePV(); else if (e.key === 'ArrowLeft') pvStep(-1); else if (e.key === 'ArrowRight') pvStep(1);
  });
  (function () {   // свайп по вещи — соседняя вещь
    var sx = 0, sy = 0, on = false, st = $('pvStage');
    st.addEventListener('touchstart', function (e) { var t0 = e.touches[0]; sx = t0.clientX; sy = t0.clientY; on = true; }, { passive: true });
    st.addEventListener('touchend', function (e) {
      if (!on) return; on = false; var t1 = e.changedTouches[0], dx = t1.clientX - sx, dy = t1.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) pvStep(dx < 0 ? 1 : -1);
    }, { passive: true });
  })();

  // ---------- старт ----------
  var rT = 0;
  window.addEventListener('resize', function () { clearTimeout(rT); rT = setTimeout(function () { [railA, railB].forEach(function (r) { if (r) r.resize(); }); if (!$('pv').hidden) renderStage(); }, 120); });
  applyLang(); updateCount();
  Promise.all([
    fetch('/api/public', { cache: 'no-store' }).then(function (r) { return r.json(); }),
    fetch('/rail/manifest.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
  ]).then(function (res) {
    DATA = res[0]; MAN = res[1] || {};
    ALL = (DATA.products || []).filter(function (p) { return p.category !== 'sneakers' && CATS.indexOf(p.category) >= 0 && p.photo; });
    railA = createRail($('railA'), { theme: 'wall', nameEl: $('nameA'), dotsEl: $('dotsA') });
    railB = createRail($('railB'), { theme: 'night', nameEl: $('nameB'), dotsEl: $('dotsB') });
    var want = (location.hash || '').replace('#', ''), have = catsWithItems();
    applyLang();
    setCat(want === 'all' || have.indexOf(want) >= 0 ? want : (have.indexOf('hoodie') >= 0 ? 'hoodie' : have[0] || 'all'), true);
    railB.setList(listFor('all'), false);
    if (window.NormRail3D) { railA.glReady(); railB.glReady(); }
    // остальные картинки подгружаем заранее, чтобы при переключении вещи появлялись сразу
    setTimeout(function () { ALL.forEach(function (p) { var m = MAN[p.photo]; if (m) { var im = new Image(); im.decoding = 'async'; im.src = m.img; } }); }, 1500);
  }).catch(function (e) { console.error(e); });
})();
