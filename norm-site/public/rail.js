// Страница «Вешалка»: вещи висят на штанге. Курсор (на телефоне — свайп) ведёт вдоль штанги, ближняя вещь поворачивается лицом,
// остальные висят вполоборота и качаются, когда их задеваешь. Клик — карточка: повернуть, размер, в корзину.
// Корзина общая с главной страницей (localStorage 'cart'), формат позиции — как addReady в app.js.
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
  var HGT = { hoodie: 318, tee: 246, polo: 292, shorts: 214, joggers: 352, cap: 112 };   // высота вещи при сцене 600 px
  var MAXW = { hoodie: 330, tee: 322, polo: 300, shorts: 292, joggers: 250, cap: 190 };
  var DROP = { top: 46, bottom: 36, cap: 52 };                                               // от штанги до верха вещи
  var touch = !!(window.matchMedia && matchMedia('(hover: none), (pointer: coarse)').matches);
  var still2 = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  document.documentElement.classList.toggle('touch', touch);
  // как в магазине: все вещи висят боком (SIDE°), вещь под курсором (на телефоне — в центре) поворачивается к покупателю лишь немного (TURN°),
  // соседние чуть раздвигаются (SPREAD px)
  var SIDE = touch ? 70 : 75, TURN = touch ? 34 : 40, SPREAD = touch ? 40 : 64, K = 70, C = 5.2, PUSH = still2 ? 0 : (touch ? 0.1 : 0.22);
  var hovA = touch ? 1 : 0;

  var show = $('showroom'), scroller = $('scroller'), track = $('track'), rod = $('rod');
  var DATA = null, MAN = {}, ALL = [], LIST = [], cat = '', G = [];
  var S = 1, SW = 0, SH = 0, ROD = 0, SAG = 0, FLOOR = 0, SP = 0, CW = 0, PADL = 0;
  var pan = 0, panT = 0, focus = 0, focusT = 0, prevFocus = 0, mouseIn = false, mouseX = 0, cur = -1;
  var raf = 0, idle = 0, lastT = 0, PERS = 1300, trackT = '';
  var mouseY = 0, mvx = 0, mvy = 0, lastMoveT = 0, lastAct = performance.now(), RAD = Math.PI / 180;

  // ---------- мягкие вещи в 3D (rail3d.js); без WebGL остаются обычные картинки ----------
  var GL = null;
  function glReady() {
    var R3 = window.NormRail3D; if (!R3 || GL) return;
    if (!R3.init(show)) return;
    GL = R3; show.classList.add('gl');
    if (G.length) { layout(); glItems(); }
    wake();
  }
  function glItems() {
    if (!GL) return;
    GL.setItems(G.map(function (g) { return { img: g.img, kind: g.m ? g.kind : 'flat', w: g.w, h: g.h, drop: g.drop, hx: g.hx, tag: tagText(g.p), out: g.p.available === false }; }),
      { W: SW, H: SH, S: S, D: +PERS });
    G.forEach(function (g) { g.T1 = g.o1 = g.zi = null; });
  }
  window.addEventListener('norm:rail3d', glReady);
  window.addEventListener('norm:rail3d-lost', function () { GL = null; show.classList.remove('gl'); show.style.cursor = ''; layout(); wake(); });

  // ---------- язык ----------
  function applyLang() {
    document.documentElement.lang = lang;
    document.title = T('nav_rail') + ' — Norm by Azastorm';
    document.querySelectorAll('[data-i18n]').forEach(function (e) { e.textContent = T(e.dataset.i18n); });
    document.querySelectorAll('#lang button').forEach(function (b) { b.classList.toggle('on', b.dataset.l === lang); });
    $('railSub').textContent = T(touch ? 'rail_sub_touch' : 'rail_sub');
    $('cartBtn').setAttribute('aria-label', T('cart'));
    try { localStorage.setItem('lang', lang); } catch (e) {}
    if (DATA) { renderTabs(); G.forEach(function (g) { g.el.setAttribute('aria-label', L(g.p.name) + ' — ' + money(g.p.price)); g.tag.innerHTML = tagHTML(g.p); }); setCurrent(cur, true); if (!$('sheet').hidden) renderSheet(); }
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

  // ---------- вкладки ----------
  function catsWithItems() { return CATS.filter(function (c) { return ALL.some(function (p) { return p.category === c; }); }); }
  function renderTabs() {
    var cs = catsWithItems().concat(['all']);
    $('cats').innerHTML = cs.map(function (c) {
      var n = c === 'all' ? ALL.length : ALL.filter(function (p) { return p.category === c; }).length;
      return '<button type="button" role="tab" data-c="' + c + '" aria-selected="' + (c === cat) + '" class="' + (c === cat ? 'on' : '') + '">' + esc(T(c === 'all' ? 'filter_all' : c)) + '<span>' + n + '</span></button>';
    }).join('');
  }
  $('cats').addEventListener('click', function (e) { var b = e.target.closest('button[data-c]'); if (b && b.dataset.c !== cat) setCat(b.dataset.c, true); });

  // ---------- вешалки и ценники ----------
  function tagText(p) { return p.available === false ? T('out_stock') : (p.price ? grp(p.price, ' ') : '—'); }
  function tagHTML(p) { return esc(tagText(p)); }
  function hookPath(hx, y0, s) {
    return 'M' + f1(hx) + ' ' + f1(y0) + ' L' + f1(hx) + ' ' + f1(y0 * 0.55) +
      ' C' + f1(hx) + ' ' + f1(y0 * 0.3) + ' ' + f1(hx - 8 * s) + ' ' + f1(y0 * 0.22) + ' ' + f1(hx - 8 * s) + ' ' + f1(0.5 * s) +
      ' C' + f1(hx - 8 * s) + ' ' + f1(-9.5 * s) + ' ' + f1(hx + 9 * s) + ' ' + f1(-10.5 * s) + ' ' + f1(hx + 9 * s) + ' ' + f1(-1.5 * s) +
      ' C' + f1(hx + 9 * s) + ' ' + f1(2.5 * s) + ' ' + f1(hx + 6.5 * s) + ' ' + f1(4.5 * s) + ' ' + f1(hx + 4 * s) + ' ' + f1(4.5 * s);
  }
  // back — то, что за вещью, front — перед ней. Плечики спрятаны внутри вещи (как на настоящей вешалке):
  // у верха видно только крючок, который уходит в воротник; у шорт и штанов — планка с зажимами.
  function hanger(kind, w, h, hx, drop, s) {
    var y0 = kind === 'bottom' ? drop - 4 * s : kind === 'cap' ? drop + 10 * s : drop + 0.05 * h, back = '', front = '';
    var ww = Math.max(2, 2.6 * s);
    var hook = '<path class="wire" stroke-width="' + f1(ww) + '" d="' + hookPath(hx, y0, s) + '"/>' +
      '<path class="wire-hi" stroke-width="' + f1(Math.max(0.8, ww * 0.3)) + '" d="M' + f1(hx - 7.2 * s) + ' ' + f1(-1 * s) + ' C' + f1(hx - 7 * s) + ' ' + f1(-7.5 * s) + ' ' + f1(hx + 3 * s) + ' ' + f1(-9 * s) + ' ' + f1(hx + 7 * s) + ' ' + f1(-5 * s) + '"/>';
    if (kind === 'bottom') {
      front += '<path class="wire" stroke-width="' + f1(ww) + '" d="M' + f1(hx - 0.42 * w) + ' ' + f1(y0) + ' L' + f1(hx + 0.42 * w) + ' ' + f1(y0) + '"/>';
      [-0.34, 0.34].forEach(function (k) { front += '<rect class="clip" x="' + f1(hx + k * w - 5 * s) + '" y="' + f1(y0 - 2 * s) + '" width="' + f1(10 * s) + '" height="' + f1(16 * s) + '" rx="' + f1(2 * s) + '"/>'; });
    }
    if (kind === 'top') back += hook; else front += hook;
    var ay = kind === 'bottom' ? y0 * 0.62 : drop * 0.56, ty = kind === 'bottom' ? y0 * 0.36 : drop * 0.3;
    front += '<path class="string" d="M' + f1(hx + 1.5 * s) + ' ' + f1(ay) + ' Q' + f1(hx + 8 * s) + ' ' + f1(ay + 4 * s) + ' ' + f1(hx + 14 * s) + ' ' + f1(ty + 10 * s) + '"/>';
    return { back: back, front: front, tagX: hx + 13 * s, tagY: ty };
  }

  // ---------- сборка вешалки ----------
  function setCat(c, user) {
    cat = c;
    LIST = c === 'all' ? CATS.reduce(function (a, k) { return a.concat(ALL.filter(function (p) { return p.category === k; })); }, [])
      : ALL.filter(function (p) { return p.category === c; });
    renderTabs();
    try { history.replaceState(null, '', '#' + c); } catch (e) {}
    build(user);
  }
  function build(animate) {
    track.innerHTML = ''; G = []; cur = -1;
    var t0 = performance.now();
    LIST.forEach(function (p, i) {
      var m = MAN[p.photo] || null, kind = KIND[p.category] || 'top';
      var el = document.createElement('button'); el.type = 'button'; el.className = 'g';
      el.setAttribute('aria-label', L(p.name) + ' — ' + money(p.price));
      el.innerHTML = '<div class="hang"><svg class="hgr hb" aria-hidden="true"></svg>' +
        '<img alt="" draggable="false" decoding="async" src="' + esc(m ? m.img : p.photo) + '"' + (m ? '' : ' class="flat"') + '>' +
        '<svg class="hgr hf" aria-hidden="true"></svg><span class="tag' + (p.available === false ? ' out' : '') + '"></span></div>';
      var slot = document.createElement('div'); slot.className = 'slot';
      var sh = document.createElement('div'); sh.className = 'shd';
      track.appendChild(slot); track.appendChild(sh); track.appendChild(el);
      var g = { p: p, m: m, kind: kind, el: el, slot: slot, sh: sh, hang: el.firstChild, img: el.querySelector('img'), hb: el.querySelector('.hb'), hf: el.querySelector('.hf'), tag: el.querySelector('.tag'),
        sw: 0, v: animate && !still2 ? (Math.random() - 0.5) * 30 : 0, t0: animate && !still2 ? t0 + i * 55 : 0, i: i };
      g.tag.innerHTML = tagHTML(p);
      // вещь (вместе с вешалкой) появляется, когда загрузилась её картинка — без пустых вешалок на медленном интернете
      g.ready = g.img.complete && g.img.naturalWidth > 0;
      if (!g.ready) {
        var shown = function () { if (g.ready) return; g.ready = true; if (!still2) { g.t0 = performance.now(); g.v = (Math.random() - 0.5) * 30; } wake(); };
        g.img.addEventListener('load', shown, { once: true }); g.img.addEventListener('error', shown, { once: true });
      }
      el.addEventListener('click', function () { openSheet(i); });
      el.addEventListener('focus', function () { goTo(i, true); });
      G.push(g);
    });
    $('loading').hidden = true;
    $('dots').innerHTML = LIST.length > 1 ? LIST.map(function (p, i) { return '<button type="button" aria-label="' + esc(L(p.name)) + '" data-i="' + i + '"></button>'; }).join('') : '';
    layout(); glItems(); lastAct = performance.now();
    var start = touch ? 0 : Math.floor((LIST.length - 1) / 2);
    if (touch) { scroller.scrollLeft = 0; } else { focus = focusT = G.length ? G[start].cx : 0; pan = panT = clamp(focus - SW / 2, 0, Math.max(0, CW - SW)); }
    prevFocus = focus;
    setCurrent(start, true);
    wake();
  }
  function layout() {
    SW = show.clientWidth; SH = show.clientHeight; S = SH / 600;
    ROD = 62 * S; SAG = Math.min(16, SW * 0.012) * S; FLOOR = SH * 0.845;
    var n = Math.max(1, LIST.length);
    SP = touch ? Math.min(SW * 0.46, 200 * S) : clamp((SW - 160) / n, 120 * S, 152 * S);
    PADL = touch ? (SW - SP) / 2 : Math.max(70, (SW - n * SP) / 2);
    CW = touch ? n * SP + (SW - SP) : Math.max(SW, n * SP + PADL * 2);
    track.style.width = CW + 'px';
    var hs = touch ? Math.min(1, SW / 400) : 1;
    PERS = f1(1300 * S);
    G.forEach(function (g, i) {
      var c = g.p.category, m = g.m, gw = m ? (m.gw || m.w) : 0, gh = m ? (m.gh || m.h) : 0, ar = m ? gw / gh : 0.78;
      var h = HGT[c] * S * hs, w = h * ar;
      if (w > MAXW[c] * S * hs) { w = MAXW[c] * S * hs; h = w / ar; }
      g.w = w; g.h = h; g.drop = DROP[g.kind] * S; g.cx = PADL + SP * (i + 0.5); g.hx = (m ? m.hookX : 0.5) * w;
      g.el.style.left = f1(g.cx - g.hx) + 'px'; g.el.style.width = f1(w) + 'px'; g.el.style.height = f1(g.drop + h) + 'px';
      g.hang.style.width = f1(w) + 'px'; g.hang.style.height = f1(g.drop + h) + 'px'; g.hang.style.transformOrigin = f1(g.hx) + 'px 0';
      // в картинке вокруг вещи есть поля под «впечённую» тень — сдвигаем так, чтобы сама вещь встала на место
      if (m) { var k = h / gh; g.img.style.width = f1(m.w * k) + 'px'; g.img.style.height = ''; g.img.style.left = f1(-(m.gx || 0) * k) + 'px'; g.img.style.top = f1(g.drop - (m.gy || 0) * k) + 'px'; }
      else { g.img.style.width = f1(w) + 'px'; g.img.style.height = f1(h) + 'px'; g.img.style.left = '0'; g.img.style.top = f1(g.drop) + 'px'; }
      g.T1 = g.T2 = g.o1 = g.zi = g.so = g.st = null; g.vis = null;
      var hg = hanger(g.kind, w, h, g.hx, g.drop, S);
      [g.hb, g.hf].forEach(function (sv) { sv.setAttribute('width', f1(w)); sv.setAttribute('height', f1(g.drop + h)); });
      g.hb.innerHTML = hg.back; g.hf.innerHTML = hg.front;
      g.tag.style.left = f1(hg.tagX) + 'px'; g.tag.style.top = f1(hg.tagY) + 'px';
      g.tag.style.height = f1(21 * S) + 'px'; g.tag.style.fontSize = f1(Math.max(9, 11 * S)) + 'px'; g.tag.style.padding = '0 ' + f1(7 * S) + 'px';
      g.el.style.top = GL ? f1(ROD) + 'px' : '0';   // в 3D-режиме кнопка — только рамка фокуса для клавиатуры
      g.slot.style.left = f1(g.cx - SP / 2) + 'px'; g.slot.style.width = f1(SP) + 'px';
      g.sh.style.left = f1(g.cx - w * 0.38) + 'px'; g.sh.style.width = f1(w * 0.76) + 'px'; g.sh.style.top = f1(FLOOR + 8 * S) + 'px';
    });
    // штанга с лёгким провисом и креплениями к стене
    var y1 = ROD + SAG * 2;
    rod.setAttribute('viewBox', '0 0 ' + SW + ' ' + SH);
    rod.innerHTML = '<defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e7077"/><stop offset=".45" stop-color="#2b2c31"/><stop offset="1" stop-color="#15161a"/></linearGradient></defs>' +
      '<path d="M-20 ' + f1(ROD) + ' Q' + f1(SW / 2) + ' ' + f1(y1) + ' ' + f1(SW + 20) + ' ' + f1(ROD) + '" fill="none" stroke="rgba(0,0,0,.18)" stroke-width="' + f1(7 * S) + '" transform="translate(0 ' + f1(7 * S) + ')" style="filter:blur(3px)"/>' +
      '<path d="M-20 ' + f1(ROD) + ' Q' + f1(SW / 2) + ' ' + f1(y1) + ' ' + f1(SW + 20) + ' ' + f1(ROD) + '" fill="none" stroke="url(#rg)" stroke-width="' + f1(7 * S) + '" stroke-linecap="round"/>' +
      '<path d="M-20 ' + f1(ROD - 1.6 * S) + ' Q' + f1(SW / 2) + ' ' + f1(y1 - 1.6 * S) + ' ' + f1(SW + 20) + ' ' + f1(ROD - 1.6 * S) + '" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="' + f1(1.2 * S) + '"/>';
  }
  function rodY(x) { var t = clamp(x / Math.max(1, SW), 0, 1); return ROD + SAG * 4 * t * (1 - t); }
  function easeOutBack(t) { var c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

  // ---------- кадр ----------
  function wake() { idle = 0; if (!raf) { lastT = 0; raf = requestAnimationFrame(frame); } }
  function frame(t) {
    raf = 0;
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60; lastT = t;
    var moving = false;
    if (touch) { pan = scroller.scrollLeft; focus = pan + SW / 2; }
    else {
      if (mouseIn && CW > SW) panT = clamp((mouseX - 60) / Math.max(1, SW - 120), 0, 1) * (CW - SW);
      if (mouseIn) focusT = mouseX + panT;
      var kp = Math.min(1, dt * 6), kf = Math.min(1, dt * 10);
      pan += (panT - pan) * kp; focus += (focusT - focus) * kf;
      if (Math.abs(panT - pan) > 0.3 || Math.abs(focusT - focus) > 0.3) moving = true;
      var tr = 'translate3d(' + f1(-pan) + 'px,0,0)'; if (tr !== trackT) { track.style.transform = tr; trackT = tr; }
    }
    var fv = (focus - prevFocus) / dt; prevFocus = focus;
    // курсор над вешалкой — вещь под ним поворачивается; ушёл — все снова висят боком
    var hT = touch || mouseIn ? 1 : 0; hovA += (hT - hovA) * Math.min(1, dt * 6);
    if (Math.abs(hT - hovA) > 0.004) moving = true;
    var now = performance.now(), best = -1, bestD = 1e9, v0 = pan - SP, v1 = pan + SW + SP;
    // пишем в стили только у видимых вещей и только то, что изменилось — так кадры не тормозят
    for (var i = 0; i < G.length; i++) {
      var g = G[i], d = (g.cx - focus) / SP, ad = Math.abs(d);
      if (ad < bestD) { bestD = ad; best = i; }
      if (g.cx + g.w < v0 || g.cx - g.w > v1) {
        if (g.vis !== false) { g.el.style.visibility = g.sh.style.visibility = 'hidden'; g.vis = false; if (GL) GL.hide(i); }
        g.sw = g.v = 0; continue;
      }
      if (g.vis === false) g.el.style.visibility = g.sh.style.visibility = '';
      g.vis = true;
      var a = Math.exp(-d * d * 2.2) * hovA;
      var ry = -(SIDE + (TURN - SIDE) * a), z = a * 58 * S, sc = 1 + a * 0.03;
      var shx = (d > 0 ? 1 : -1) * SPREAD * S * (1 - Math.exp(-ad * 2.5)) * hovA;   // соседи раздвигаются
      // качание на крючке: пружина + толчок, когда курсор (или свайп) проходит рядом
      g.v += (-K * g.sw - C * g.v - fv * a * PUSH) * dt; g.sw += g.v * dt;
      if (g.sw > 9) { g.sw = 9; g.v *= -0.3; } else if (g.sw < -9) { g.sw = -9; g.v *= -0.3; }
      if (Math.abs(g.v) > 0.04 || Math.abs(g.sw) > 0.04) moving = true;
      var e = 1, op = 1;
      if (!g.ready) { e = 0; op = 0; }
      else if (g.t0) { var k2 = (now - g.t0) / 560; if (k2 < 1) { e = k2 < 0 ? 0 : easeOutBack(k2); op = clamp(k2 * 2.4, 0, 1); moving = true; } else g.t0 = 0; }
      var y = rodY(g.cx + shx - pan) + (1 - e) * -110 * S;
      if (GL) {
        // 3D: отдаём позу вещи (точка крючка, поворот, качание) — ткань и картинку считает rail3d.js
        GL.pose(i, g.cx + shx - pan - SW / 2, SH / 2 - y, z, ry * RAD, -g.sw * RAD, sc, op, 100 - Math.round(ad * 10));
      } else {
        var T1 = 'translate3d(' + f1(shx) + 'px,' + f1(y) + 'px,0) perspective(' + PERS + 'px) translateZ(' + f1(z) + 'px) rotateY(' + ry.toFixed(1) + 'deg) rotateZ(' + g.sw.toFixed(2) + 'deg) scale(' + sc.toFixed(3) + ')';
        if (T1 !== g.T1) { g.hang.style.transform = T1; g.T1 = T1; }
        var T2 = 'rotateY(' + (-ry).toFixed(0) + 'deg) rotate(6deg)';   // ценник смотрит на покупателя
        if (T2 !== g.T2) { g.tag.style.transform = T2; g.T2 = T2; }
        var o1 = op.toFixed(2); if (o1 !== g.o1) { g.el.style.opacity = o1; g.o1 = o1; }
        var zi = 100 - Math.round(ad * 10); if (zi !== g.zi) { g.el.style.zIndex = zi; g.zi = zi; }
      }
      var so = ((0.4 + a * 0.25) * op).toFixed(2); if (so !== g.so) { g.sh.style.opacity = so; g.so = so; }
      var st = 'translateX(' + Math.round(shx + Math.sin(g.sw * Math.PI / 180) * (g.drop + g.h) * 0.8) + 'px) scaleX(' + (0.35 + 0.65 * Math.cos(ry * Math.PI / 180) + a * 0.08).toFixed(2) + ')';
      if (st !== g.st) { g.sh.style.transform = st; g.st = st; }
    }
    if (GL) {
      // ткань: курсор продавливает её, в покое она ещё ~5 с чуть «дышит», потом всё замирает (не тратим батарею)
      var br = still2 ? 0 : clamp(1 - (now - lastAct - 5000) / 1500, 0, 1), dec = Math.exp(-dt * 6);
      mvx *= dec; mvy *= dec;
      var en = GL.render(dt, { x: mouseX - SW / 2, y: SH / 2 - mouseY, vx: mvx, vy: -mvy, active: mouseIn && !touch, breath: br });
      if (en > 0.02 || br > 0) moving = true;
    }
    if (best !== cur && best >= 0) setCurrent(best);
    idle = moving ? 0 : idle + 1;
    if (idle < 12) raf = requestAnimationFrame(frame);
  }
  function setCurrent(i, force) {
    if (i === cur && !force) return; cur = i;
    var p = LIST[i];
    $('nowName').textContent = p ? L(p.name) : '—';
    $('nowPrice').textContent = p ? (p.available === false ? T('out_stock') : money(p.price)) : '';
    $('nowHint').textContent = p ? T(touch ? 'rail_hint_touch' : 'rail_hint') : '';
    $('dots').querySelectorAll('button').forEach(function (b, k) { b.classList.toggle('on', k === i); });
  }
  // перейти к вещи: на телефоне — прокрутка, на компьютере — курсор «встаёт» на неё
  function goTo(i, smooth) {
    var g = G[i]; if (!g) return;
    if (touch) scroller.scrollTo({ left: g.cx - SW / 2, behavior: smooth ? 'smooth' : 'auto' });
    else { mouseIn = false; focusT = g.cx; panT = clamp(g.cx - SW / 2, 0, Math.max(0, CW - SW)); }
    wake();
  }

  // ---------- управление ----------
  show.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse') return;
    var r = show.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = performance.now();
    if (mouseIn && lastMoveT) { var dtm = Math.max(8, t - lastMoveT); mvx = mvx * 0.5 + (x - mouseX) / dtm * 500; mvy = mvy * 0.5 + (y - mouseY) / dtm * 500; }
    mouseIn = true; mouseX = x; mouseY = y; lastMoveT = t; lastAct = t;
    if (GL) show.style.cursor = GL.pick(x - SW / 2, SH / 2 - y) >= 0 ? 'pointer' : '';
    wake();
  });
  show.addEventListener('pointerleave', function (e) {
    if (e.pointerType !== 'mouse') return;
    mouseIn = false; lastMoveT = 0; if (G[cur]) focusT = G[cur].cx; wake();   // вещь под курсором остаётся лицом
  });
  scroller.addEventListener('scroll', function () { lastAct = performance.now(); wake(); }, { passive: true });
  // в 3D-режиме вещь под пальцем/курсором находим сами (кнопки-картинки спрятаны)
  show.addEventListener('click', function (e) {
    if (!GL || e.target.closest('.g')) return;
    var r = show.getBoundingClientRect(), i = GL.pick(e.clientX - r.left - SW / 2, SH / 2 - (e.clientY - r.top));
    if (i >= 0) openSheet(i);
  });
  $('dots').addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) goTo(+b.dataset.i, true); });
  show.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); var i = clamp(cur + (e.key === 'ArrowRight' ? 1 : -1), 0, G.length - 1);
    if (G[i]) G[i].el.focus({ preventScroll: true });
  });
  var rT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(rT); rT = setTimeout(function () {
      var keep = cur; layout(); glItems();
      if (touch) scroller.scrollLeft = G[keep] ? G[keep].cx - SW / 2 : 0;
      else if (G[keep]) { focus = focusT = G[keep].cx; pan = panT = clamp(focus - SW / 2, 0, Math.max(0, CW - SW)); }
      wake();
    }, 120);
  });

  // ---------- карточка вещи ----------
  var sIdx = 0, side = 0, size = '';
  function openSheet(i) {
    sIdx = i; side = 0;
    var p = LIST[i]; size = (p.sizes || []).indexOf('M') >= 0 ? 'M' : (p.sizes || [])[0] || '';
    $('sheet').hidden = false; document.body.style.overflow = 'hidden';
    renderSheet();
    $('sClose').focus({ preventScroll: true });
  }
  function closeSheet() {
    $('sheet').hidden = true; document.body.style.overflow = '';
    goTo(sIdx, false);
    if (G[sIdx]) G[sIdx].el.focus({ preventScroll: true });
  }
  function sideSrc(p, sd) { var src = sd ? p.photo2 : p.photo; return { src: src, m: MAN[src] || null }; }
  function renderStage() {
    var p = LIST[sIdx], st = $('sStage'), s = sideSrc(p, side), kind = KIND[p.category] || 'top';
    var W = st.clientWidth, H = st.clientHeight, sc = H / 600, drop = DROP[kind] * sc;
    var gw = s.m ? (s.m.gw || s.m.w) : 0, gh = s.m ? (s.m.gh || s.m.h) : 0, ar = s.m ? gw / gh : 856 / 1100;
    var h = Math.min(H * 0.86 - 54 - drop - 14 * sc, (kind === 'cap' ? 0.34 : kind === 'bottom' && p.category === 'shorts' ? 0.6 : 0.8) * W / ar);
    var w = h * ar, hx = (s.m ? s.m.hookX : 0.5) * w, hg = hanger(s.m ? kind : 'cap', w, h, hx, drop, sc), k = s.m ? h / gh : 1;
    var ist = s.m ? 'left:' + f1(-(s.m.gx || 0) * k) + 'px;top:' + f1(drop - (s.m.gy || 0) * k) + 'px;width:' + f1(s.m.w * k) + 'px'
      : 'left:0;top:' + f1(drop) + 'px;width:' + f1(w) + 'px;height:' + f1(h) + 'px';
    var box = $('sHang');
    box.style.width = f1(w) + 'px'; box.style.height = f1(drop + h) + 'px'; box.style.marginLeft = f1(-hx) + 'px'; box.style.transformOrigin = f1(hx) + 'px 0';
    box.innerHTML = '<div class="s-turnbox" style="position:relative;width:100%;height:100%;transform-origin:' + f1(hx) + 'px 0">' +
      '<svg class="hgr" width="' + f1(w) + '" height="' + f1(drop + h) + '" aria-hidden="true">' + hg.back + '</svg>' +
      '<img alt="' + esc(L(p.name)) + '" src="' + esc(s.m ? s.m.img : s.src) + '"' + (s.m ? '' : ' class="flat"') + ' style="' + ist + '">' +
      '<svg class="hgr" width="' + f1(w) + '" height="' + f1(drop + h) + '" aria-hidden="true">' + hg.front + '</svg></div>';
  }
  function renderSheet() {
    var p = LIST[sIdx]; if (!p) return;
    $('sIdx').textContent = String(sIdx + 1).padStart(2, '0') + ' / ' + String(LIST.length).padStart(2, '0');
    $('sName').textContent = L(p.name);
    $('sPrice').textContent = money(p.price);
    $('sTurn').hidden = !p.photo2;
    $('sSizes').innerHTML = (p.sizes || []).map(function (z) { return '<button type="button" data-s="' + esc(z) + '" class="' + (z === size ? 'on' : '') + '">' + esc(z) + '</button>'; }).join('');
    var out = p.available === false;
    $('sAdd').disabled = out; $('sAdd').textContent = out ? T('out_stock') : T('add_cart') + (p.price ? ' · ' + money(p.price) : '');
    $('sShop').href = '/?p=' + encodeURIComponent(p.id);
    $('sDesc').textContent = L(p.desc) + (p.leadTime ? (L(p.desc) ? '\n' : '') + T('lead') + ': ' + p.leadTime : '');
    $('sPrev').hidden = $('sNext').hidden = LIST.length < 2;
    renderStage();
  }
  $('sSizes').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-s]'); if (!b) return; size = b.dataset.s;
    $('sSizes').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
  });
  $('sAdd').addEventListener('click', function () { var p = LIST[sIdx]; if (p && p.available !== false) addToCart(p, size || (p.sizes || [])[0] || 'M'); });
  $('sTurn').addEventListener('click', function () {
    var box = $('sHang').firstChild; if (!box || !box.animate || still2) { side = 1 - side; renderStage(); return; }
    box.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(90deg)' }], { duration: 170, easing: 'ease-in' }).onfinish = function () {
      side = 1 - side; renderStage();
      var nb = $('sHang').firstChild; if (nb) nb.animate([{ transform: 'rotateY(-90deg)' }, { transform: 'rotateY(0deg)' }], { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1.2)' });
    };
  });
  function step(k) { var n = LIST.length; if (n < 2) return; sIdx = (sIdx + k + n) % n; side = 0; var p = LIST[sIdx]; if ((p.sizes || []).indexOf(size) < 0) size = (p.sizes || []).indexOf('M') >= 0 ? 'M' : (p.sizes || [])[0] || ''; renderSheet(); }
  $('sPrev').addEventListener('click', function () { step(-1); });
  $('sNext').addEventListener('click', function () { step(1); });
  $('sClose').addEventListener('click', closeSheet);
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) closeSheet(); });
  document.addEventListener('keydown', function (e) {
    if ($('sheet').hidden) return;
    if (e.key === 'Escape') closeSheet();
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  });
  // свайп по фото в карточке на телефоне — соседняя вещь
  (function () {
    var sx = 0, sy = 0, on = false, st = $('sStage');
    st.addEventListener('touchstart', function (e) { var t0 = e.touches[0]; sx = t0.clientX; sy = t0.clientY; on = true; }, { passive: true });
    st.addEventListener('touchend', function (e) {
      if (!on) return; on = false; var t1 = e.changedTouches[0], dx = t1.clientX - sx, dy = t1.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
    }, { passive: true });
  })();

  // ---------- старт ----------
  applyLang(); updateCount();
  if (window.NormRail3D) glReady();
  Promise.all([
    fetch('/api/public', { cache: 'no-store' }).then(function (r) { return r.json(); }),
    fetch('/rail/manifest.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
  ]).then(function (res) {
    DATA = res[0]; MAN = res[1] || {};
    ALL = (DATA.products || []).filter(function (p) { return p.category !== 'sneakers' && CATS.indexOf(p.category) >= 0 && p.photo; });
    var want = (location.hash || '').replace('#', ''), have = catsWithItems();
    applyLang();
    setCat(want === 'all' || have.indexOf(want) >= 0 ? want : (have.indexOf('hoodie') >= 0 ? 'hoodie' : have[0] || 'all'), true);
    // остальные вкладки подгружаем заранее, чтобы при переключении вещи появлялись сразу
    setTimeout(function () { ALL.forEach(function (p) { var m = MAN[p.photo]; if (m) { var im = new Image(); im.decoding = 'async'; im.src = m.img; } }); }, 1500);
  }).catch(function () { $('loading').textContent = '⚠'; });
})();
