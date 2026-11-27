// Анимации Norm by Azastorm (в духе курьера): полёт в корзину, коробка из конструктора, штамп,
// мусорка, следы кроссовок, дорожка заказа, раздача образа, карточка участника, глаз, швы, тряска.
// Если в системе выключены анимации — всё срабатывает мгновенно.
(function () {
  'use strict';
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) || !Element.prototype.animate;
  var I = window.I18N || { ru: {} };
  var T = function (k) { var l = document.documentElement.lang || 'ru'; return (I[l] && I[l][k]) || (I.ru && I.ru[k]) || k; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var rnd = function (a, b) { return a + Math.random() * (b - a); };
  var $ = function (id) { return document.getElementById(id); };

  // общий слой поверх страницы (координаты = координаты окна)
  function layer() {
    var l = $('fxLayer');
    if (!l) { l = document.createElement('div'); l.id = 'fxLayer'; l.setAttribute('aria-hidden', 'true'); document.body.appendChild(l); }
    return l;
  }
  function node(cls, html, css) {
    var n = document.createElement('div'); n.className = cls;
    if (html) n.innerHTML = html; if (css) n.style.cssText = css;
    layer().appendChild(n); return n;
  }
  function mid(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r }; }
  function visible(r) { return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }
  function puff(x, y, s, dx, dy, g, d, o, cls) { if (window.NormCourier) window.NormCourier.puff(layer(), x, y, s, dx, dy, g, d, o, cls); }

  // ---------- корзина: прыжок и перещёлкивание счётчика ----------
  function bumpCart() {
    var b = $('cartBtn'), n = $('cartCount'); if (!b || reduce) return;
    b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22) rotate(-7deg)' }, { transform: 'scale(.93) rotate(5deg)' }, { transform: 'scale(1.05) rotate(-2deg)' }, { transform: 'scale(1)' }],
      { duration: 560, easing: 'ease-out' });
    if (n) n.animate([{ transform: 'perspective(60px) rotateX(90deg)', filter: 'brightness(1.6)' }, { transform: 'perspective(60px) rotateX(0)', filter: 'none' }],
      { duration: 420, easing: 'cubic-bezier(.3,1.6,.5,1)' });
  }

  // ---------- полёт по дуге в корзину ----------
  function flyNode(n, done, dur) {
    var cart = $('cartBtn'); if (!cart) { n.remove(); return done && done(); }
    var r = n.getBoundingClientRect(), to = mid(cart);
    var sx = r.left + r.width / 2, sy = r.top + r.height / 2, dx = to.x - sx, dy = to.y - sy;
    var lift = Math.min(240, Math.abs(dx) * .3 + 90), kf = [];
    for (var i = 0; i <= 14; i++) {
      var t = i / 14, e = t * t * (3 - 2 * t);
      kf.push({ transform: 'translate(' + dx * e + 'px,' + (dy * e - lift * 4 * t * (1 - t)) + 'px) scale(' + (1 - .84 * e) + ') rotate(' + (-28 * e) + 'deg)', opacity: t > .92 ? .5 : 1 });
    }
    var a = n.animate(kf, { duration: dur || 760, easing: 'linear', fill: 'forwards' });
    a.onfinish = function () { n.remove(); bumpCart(); if (done) done(); };
  }
  function flyToCart(from, src, done) {
    if (reduce || !from || !from.getBoundingClientRect) { bumpCart(); return done && done(); }
    var r = from.getBoundingClientRect();
    if (!visible(r) || !r.width) { bumpCart(); return done && done(); }
    var w = Math.max(54, Math.min(110, r.width * .45)), h = w * 1.2;
    var n = node('fx-fly', '', 'left:' + (r.left + r.width / 2 - w / 2) + 'px;top:' + (r.top + r.height / 2 - h / 2) + 'px;width:' + w + 'px;height:' + h + 'px');
    if (src) n.style.backgroundImage = 'url("' + String(src).replace(/"/g, '%22') + '")';
    n.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 140 });
    setTimeout(function () { flyNode(n, done); }, 120);
  }

  // ---------- конструктор: вещь складывается в коробку, коробка улетает в корзину ----------
  var BOX = '<svg viewBox="0 0 100 70" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M6 20h88v46a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#c79a63"/>' +
    '<path d="M6 20h88v7H6z" fill="#5e4329"/><path d="M76 20h18v46a4 4 0 0 1-4 4H76z" fill="#b4874f"/>' +
    '<rect x="42" y="27" width="16" height="43" fill="#c8f24a"/>' +
    '<text x="50" y="56" text-anchor="middle" font-family="Manrope,Arial,sans-serif" font-weight="800" font-size="13" fill="#0b0c10">N</text>' +
    '<g class="lid"><rect x="2" y="10" width="96" height="13" rx="3" fill="#d4a86f"/><rect x="42" y="10" width="16" height="13" fill="#b6dd3c"/></g></svg>';
  function boxToCart(preview, done) {
    var st = document.querySelector('.stage3d') || document.querySelector('.stage-wrap');
    if (reduce || !st) { bumpCart(); return done && done(); }
    var r = st.getBoundingClientRect();
    if (!visible(r)) { bumpCart(); return done && done(); }
    var gw = Math.min(250, r.width * .5), gh = gw * 560 / 450, cx = r.left + r.width / 2, cy = r.top + r.height * .42;
    var bw = gw * .9, bh = bw * .7, by = Math.min(r.top + r.height * .8, innerHeight - bh / 2 - 10);
    var box = node('fx-box', BOX, 'left:' + (cx - bw / 2) + 'px;top:' + (by - bh / 2) + 'px;width:' + bw + 'px;height:' + bh + 'px');
    var g = node('fx-garment', '', 'left:' + (cx - gw / 2) + 'px;top:' + (cy - gh / 2) + 'px;width:' + gw + 'px;height:' + gh + 'px');
    if (preview) g.style.backgroundImage = 'url("' + preview + '")';
    box.querySelector('.lid').style.opacity = '0';
    g.animate([{ opacity: 0, transform: 'scale(1.1)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, fill: 'forwards' });
    box.animate([{ opacity: 0, transform: 'translateY(40px) scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 160, easing: 'cubic-bezier(.3,1.4,.5,1)', fill: 'both' });
    var dy = by - bh * .25 - cy;
    var a = g.animate([
      { transform: 'translateY(0) scale(1,1)', opacity: 1 },
      { transform: 'translateY(0) scale(1,.5)', opacity: 1, offset: .32 },          // пополам
      { transform: 'translateY(' + dy * .3 + 'px) scale(.6,.45)', opacity: 1, offset: .6 }, // ещё раз
      { transform: 'translateY(' + dy + 'px) scale(.5,.3)', opacity: 0 }             // в коробку
    ], { duration: 820, delay: 300, easing: 'ease-in-out', fill: 'forwards' });
    a.onfinish = function () {
      g.remove();
      var lid = box.querySelector('.lid'); lid.style.opacity = '';
      lid.animate([{ transform: 'translateY(-26px) rotate(-12deg)', opacity: 0 }, { transform: 'translateY(0) rotate(0)', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'forwards' });
      box.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08,.9)' }, { transform: 'scale(1)' }], { duration: 260, delay: 240 });
      setTimeout(function () { flyNode(box, done, 820); }, 600);
    };
  }

  // ---------- конструктор: штамп «печатает» принт ----------
  var STAMP = '<svg viewBox="0 0 60 80" xmlns="http://www.w3.org/2000/svg"><circle cx="30" cy="13" r="11" fill="#d4a86f"/><circle cx="26" cy="9" r="3.5" fill="#e8c493"/>' +
    '<rect x="25" y="20" width="10" height="22" rx="2" fill="#b4874f"/><rect x="5" y="41" width="50" height="21" rx="5" fill="#2a2d38"/>' +
    '<rect x="11" y="46" width="38" height="4" rx="2" fill="#3b3f4e"/><rect x="7" y="62" width="46" height="8" rx="2" fill="#c8f24a"/></svg>';
  function stamp() {
    var st = document.querySelector('.stage3d'); if (reduce || !st) return;
    var r = st.getBoundingClientRect(); if (!visible(r)) return;
    var w = Math.max(54, Math.min(84, r.width * .14)), h = w * 80 / 60, x = r.left + r.width / 2, y = r.top + r.height * .42;
    var s = node('fx-stamp', STAMP, 'left:' + (x - w / 2) + 'px;top:' + (y - h) + 'px;width:' + w + 'px;height:' + h + 'px');
    s.animate([
      { transform: 'translateY(-140px)', opacity: 0 },
      { transform: 'translateY(-90px)', opacity: 1, offset: .2 },
      { transform: 'translateY(0) scaleY(1)', opacity: 1, offset: .45, easing: 'ease-out' },
      { transform: 'translateY(3px) scaleY(.9)', opacity: 1, offset: .52 },
      { transform: 'translateY(0) scaleY(1)', opacity: 1, offset: .62 },
      { transform: 'translateY(-120px)', opacity: 0 }
    ], { duration: 950, easing: 'ease-in', fill: 'forwards' }).onfinish = function () { s.remove(); };
    setTimeout(function () {
      var ring = node('fx-ink', '', 'left:' + (x - w) + 'px;top:' + (y - w * .35) + 'px;width:' + w * 2 + 'px;height:' + w * .7 + 'px');
      ring.animate([{ transform: 'scale(.4)', opacity: .9 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' }).onfinish = function () { ring.remove(); };
      for (var i = 0; i < 8; i++) {
        var a = Math.PI * (i / 7), d = node('fx-dot', '', 'left:' + x + 'px;top:' + y + 'px');
        d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: 'translate(' + Math.cos(a) * -w * .9 + 'px,' + (-Math.sin(a) * w * .45) + 'px) scale(.3)', opacity: 0 }],
          { duration: 480, easing: 'ease-out', fill: 'forwards' }).onfinish = (function (q) { return function () { q.remove(); }; })(d);
      }
    }, 420);
  }

  // ---------- корзина: вещь сминается в комок и летит в мусорку ----------
  var BIN = '<svg viewBox="0 0 40 50" xmlns="http://www.w3.org/2000/svg"><path d="M7 15h26l-2.6 31a3 3 0 0 1-3 2.7H12.6a3 3 0 0 1-3-2.7z" fill="#3b3f4e"/>' +
    '<path d="M15 20v24M20 20v24M25 20v24" stroke="#5c6070" stroke-width="2" stroke-linecap="round"/>' +
    '<g class="lid"><rect x="4" y="9" width="32" height="5.5" rx="2.5" fill="#a7a9b4"/><rect x="15" y="5" width="10" height="5" rx="2" fill="#a7a9b4"/></g></svg>';
  var BALL = '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="10" fill="#e9e8e3"/>' +
    '<path d="M5 9l5 3-2 5M12 3l1 6 6-1M14 13l5 4M9 13l5 1-1 7" stroke="#b7b6b0" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>';
  function trash(item, done) {
    if (reduce || !item) return done && done();
    var r = item.getBoundingClientRect();
    item.style.pointerEvents = 'none';
    var bw = 34, bh = 42, bx = r.right - bw - 12, byy = r.top + r.height / 2 - bh / 2 + 4;
    var bin = node('fx-bin', BIN, 'left:' + bx + 'px;top:' + byy + 'px;width:' + bw + 'px;height:' + bh + 'px');
    var lid = bin.querySelector('.lid');
    bin.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'both' });
    lid.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-38deg)' }], { duration: 200, delay: 140, fill: 'forwards' });
    item.animate([
      { transform: 'scale(1) rotate(0)', borderRadius: '18px', opacity: 1 },
      { transform: 'scale(.55,.4) rotate(8deg)', borderRadius: '40px', opacity: 1, offset: .5 },
      { transform: 'scale(.12) rotate(-25deg)', borderRadius: '50%', opacity: 0 }
    ], { duration: 320, easing: 'ease-in', fill: 'forwards' });
    setTimeout(function () {
      var s = 22, b = node('fx-ball', BALL, 'left:' + (r.left + 40 - s / 2) + 'px;top:' + (r.top + r.height / 2 - s / 2) + 'px;width:' + s + 'px;height:' + s + 'px');
      var dx = bx + bw / 2 - (r.left + 40), dy = byy + 6 - (r.top + r.height / 2), kf = [];
      for (var i = 0; i <= 10; i++) { var t = i / 10; kf.push({ transform: 'translate(' + dx * t + 'px,' + (dy * t - 70 * 4 * t * (1 - t)) + 'px) rotate(' + 540 * t + 'deg) scale(' + (1 - .25 * t) + ')' }); }
      b.animate(kf, { duration: 460, easing: 'ease-in', fill: 'forwards' }).onfinish = function () {
        b.remove();
        lid.animate([{ transform: 'rotate(-38deg)' }, { transform: 'rotate(0)' }], { duration: 160, fill: 'forwards' });
        bin.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-9deg)' }, { transform: 'rotate(7deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'rotate(0)' }], { duration: 360, delay: 120 });
        setTimeout(function () {
          bin.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(8px)' }], { duration: 200, fill: 'forwards' }).onfinish = function () { bin.remove(); };
          if (done) done();
        }, 520);
      };
    }, 290);
  }
  function qtyPop(el, dir) {
    if (reduce || !el) return;
    el.animate([{ transform: 'translateY(' + (dir > 0 ? 10 : -10) + 'px) scale(.6)', opacity: 0 }, { transform: 'translateY(0) scale(1.25)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }],
      { duration: 320, easing: 'ease-out' });
  }

  // ---------- магазин: следы кроссовок по ряду брендов ----------
  // отпечаток подошвы кроссовка (носок вверху), с протектором
  var PRINT = '<svg viewBox="0 0 16 36" xmlns="http://www.w3.org/2000/svg"><path class="sole" d="M8 1c4.6 0 7 4.6 7 10.5 0 4.6-1.8 6.6-1.8 9.6 0 3.6 1.2 6.4.2 9.6-1 3.4-9.8 3.4-10.8 0-1-3.2.2-6 .2-9.6 0-3-1.8-5-1.8-9.6C1 5.6 3.4 1 8 1z"/>' +
    '<path class="tread" d="M3.5 7h9M2.6 10.5h10.8M2.8 14h10.4M4 17.5h8M4 25h8M3.7 28.5h8.6M4.4 32h7.2"/></svg>';
  function footprints(row) {
    if (reduce || !row) return;
    var r = row.getBoundingClientRect(); if (!visible(r) || !r.width) return;
    // идут цепочкой слева направо по краю под рядом брендов
    var step = 40, right = Math.min(r.right, innerWidth) - 20, n = Math.max(0, Math.min(24, Math.floor((right - r.left - 10) / step)));
    for (var i = 0; i < n; i++) (function (i) {
      setTimeout(function () {
        var x = r.left + 16 + i * step, y = r.bottom + 9 + (i % 2 ? 6 : -1);
        var f = node('fx-print', PRINT, 'left:' + (x - 8) + 'px;top:' + (y - 18) + 'px');
        var rot = 'rotate(' + (90 + (i % 2 ? 6 : -6)) + 'deg)';
        f.animate([{ transform: rot + ' scale(.5)', opacity: 0 }, { transform: rot + ' scale(1)', opacity: .8, offset: .12 }, { transform: rot + ' scale(1)', opacity: .6, offset: .55 }, { transform: rot + ' scale(1)', opacity: 0 }],
          { duration: 1300, fill: 'forwards' }).onfinish = function () { f.remove(); };
      }, i * 90);
    })(i);
  }

  // ---------- конфетти ----------
  function confetti(x, y, n, spread) {
    if (reduce) return;
    var cols = ['#c8f24a', '#b7a7ff', '#8fd3ff', '#ffb4a2', '#f2f1ee'];
    for (var i = 0; i < (n || 40); i++) {
      var w = rnd(5, 9), h = rnd(8, 15);
      var p = node('fx-conf', '', 'left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;background:' + cols[i % cols.length]);
      var ang = -Math.PI / 2 + (Math.random() - .5) * (spread || 2.4), v = rnd(140, 360), g = rnd(380, 600), rot = rnd(-900, 900), kf = [];
      for (var k = 0; k <= 10; k++) { var t = k / 10; kf.push({ transform: 'translate(' + Math.cos(ang) * v * t + 'px,' + (Math.sin(ang) * v * t + g * t * t) + 'px) rotate(' + rot * t + 'deg)', opacity: t > .75 ? 1 - (t - .75) * 4 : 1 }); }
      p.animate(kf, { duration: rnd(1100, 1600), easing: 'linear', fill: 'forwards' }).onfinish = (function (q) { return function () { q.remove(); }; })(p);
    }
  }

  // ---------- регистрация: карточка участника ----------
  function memberCard(name) {
    var year = new Date().getFullYear();
    var c = document.createElement('div');
    c.className = 'fx-member'; c.setAttribute('role', 'status');
    c.innerHTML = '<div class="mc-top"><span class="mc-logo">Norm<small>by Azastorm</small></span><span class="mc-tag">MEMBER</span></div>' +
      '<i class="mc-chip"></i><div class="mc-name">' + esc(name || 'Norm') + '</div>' +
      '<div class="mc-bot"><span>' + esc(T('welcome')) + '</span><span>' + esc(T('member_since')) + ' ' + year + '</span></div>';
    document.body.appendChild(c);
    var gone = false, close = function () {
      if (gone) return; gone = true;
      if (reduce) return c.remove();
      c.animate([{ transform: 'translate(-50%,0) rotate(-3deg)', opacity: 1 }, { transform: 'translate(-50%,140%) rotate(6deg)', opacity: 0 }], { duration: 420, easing: 'ease-in', fill: 'forwards' }).onfinish = function () { c.remove(); };
    };
    c.addEventListener('click', close);
    if (!reduce) {
      c.animate([{ transform: 'translate(-50%,150%) rotate(-12deg)', opacity: 0 }, { transform: 'translate(-50%,-8%) rotate(-2deg)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,0) rotate(-3deg)', opacity: 1 }],
        { duration: 700, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'forwards' });
      setTimeout(function () { var m = mid(c); confetti(m.x, m.r.top + 10, 60, 2.8); }, 560);
    }
    setTimeout(close, 3600);
  }

  // ---------- выход: человечек на иконке машет рукой ----------
  function wave(btn) {
    if (reduce || !btn) return;
    var svg = btn.querySelector('svg'); if (!svg) return;
    var arm = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    arm.setAttribute('d', 'M17.5 15.5 21 10'); arm.setAttribute('class', 'arm');
    svg.appendChild(arm);
    arm.animate([{ transform: 'rotate(-18deg)' }, { transform: 'rotate(22deg)' }], { duration: 220, iterations: 6, direction: 'alternate', easing: 'ease-in-out' }).onfinish = function () { arm.remove(); };
    btn.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-3px)' }, { transform: 'translateY(0)' }], { duration: 400, iterations: 2 });
  }

  // ---------- ошибка в поле: тряска ----------
  function shake(el) {
    if (!el) return;
    el.classList.add('fx-err'); setTimeout(function () { el.classList.remove('fx-err'); }, 1400);
    if (reduce) return;
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }],
      { duration: 420, easing: 'ease-out' });
  }

  // ---------- «Твой лук»: карточки раздаются, кроссовки приземляются с пылью ----------
  function dealLook(cards, shoe, sum) {
    if (reduce) return;
    if (sum) sum.animate([{ transform: 'translateY(16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 150, easing: 'ease-out', fill: 'backwards' });
    Array.prototype.forEach.call(cards || [], function (c, i) {
      c.animate([
        { transform: 'translate(-70px,-40px) rotate(-14deg) scale(.82)', opacity: 0 },
        { transform: 'translate(4px,2px) rotate(1.5deg) scale(1.01)', opacity: 1, offset: .75 },
        { transform: 'none', opacity: 1 }
      ], { duration: 560, delay: 260 + i * 170, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
    });
    if (!shoe) return;
    shoe.style.opacity = '0';
    var run = function () {
      shoe.style.opacity = '';
      shoe.animate([
        { transform: 'translateY(-160px) rotate(-4deg)', opacity: 0 },
        { transform: 'translateY(0) rotate(0)', opacity: 1, offset: .62, easing: 'ease-out' },
        { transform: 'translateY(0) scale(1.015,.975)', offset: .74 },
        { transform: 'none', opacity: 1 }
      ], { duration: 720, easing: 'ease-in' });
      setTimeout(function () {
        var r = shoe.getBoundingClientRect(), y = r.bottom - 4;
        for (var i = 0; i < 10; i++) {
          var left = i % 2 === 0, x = left ? r.left + rnd(10, r.width * .3) : r.right - rnd(10, r.width * .3);
          puff(x, y, rnd(22, 38), (left ? -1 : 1) * rnd(24, 70), rnd(-22, -6), rnd(1.8, 2.8), rnd(750, 1100), .9, 'smoke dust');
        }
        var tag = shoe.querySelector('.tag.best');
        if (tag) tag.animate([{ transform: 'scale(.3)', boxShadow: '0 0 0 0 rgba(200,242,74,.8)' }, { transform: 'scale(1.18)', boxShadow: '0 0 0 10px rgba(200,242,74,0)', offset: .6 }, { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(200,242,74,0)' }],
          { duration: 600, easing: 'ease-out' });
      }, 450);
    };
    if (!('IntersectionObserver' in window)) return run();
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); setTimeout(run, 120); }
    }, { threshold: .35 });
    io.observe(shoe);
  }

  // ---------- «Проверить заказ»: дорожка этапов, по ней едет курьер ----------
  var STAGES = ['new', 'confirmed', 'sewing', 'printing', 'shipped', 'done'];
  var NEEDLE = '<svg viewBox="0 0 20 40" xmlns="http://www.w3.org/2000/svg"><path d="M10 2v30" stroke="#e8e8ec" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="10" cy="7" rx="1.6" ry="3" fill="none" stroke="#0b0c10" stroke-width="1.2"/><path d="M10 32l-1.4-4h2.8z" fill="#e8e8ec"/><path d="M11 6c6 2 7 9 2 14" stroke="#c8f24a" stroke-width="1.6" fill="none"/></svg>';
  function trackRoad(box, status) {
    if (!box) return;
    if (status === 'cancelled') { box.innerHTML = '<div class="road-cancel">✕ ' + esc(T('st_cancelled')) + '</div>'; shake(box.firstChild); return; }
    var idx = Math.max(0, STAGES.indexOf(status)), n = STAGES.length, pct = function (i) { return i / (n - 1) * 100; };
    var tool = status === 'sewing' ? '<i class="road-tool needle">' + NEEDLE + '</i>' : status === 'printing' ? '<i class="road-tool stampi">' + STAMP + '</i>' : '';
    box.innerHTML = '<div class="road"><div class="road-track"><div class="road-line"><i class="road-fill"></i></div>' +
      STAGES.map(function (s, i) { return '<i class="road-dot' + (i < idx ? ' done' : '') + (i === idx ? ' now' : '') + '" style="left:' + pct(i) + '%"></i>'; }).join('') +
      tool.replace('<i class="road-tool', '<i style="left:' + pct(idx) + '%" class="road-tool') +
      '<div class="road-courier">' + (window.NormCourier ? window.NormCourier.svg : '') + '</div></div>' +
      '<div class="road-labels">' + STAGES.map(function (s, i) { return '<span class="' + (i === idx ? 'now' : '') + (i === 0 ? ' first' : i === n - 1 ? ' last' : '') + '" style="left:' + pct(i) + '%">' + esc(T('st_' + s)) + '</span>'; }).join('') + '</div>' +
      '<p class="road-now"><b>' + esc(T('st_' + status)) + '</b> · ' + esc(T('track_step').replace('{n}', idx + 1).replace('{m}', n)) + '</p></div>';
    var cour = box.querySelector('.road-courier'), fill = box.querySelector('.road-fill'), dots = box.querySelectorAll('.road-dot');
    var target = pct(idx);
    var arrive = function () {
      cour.classList.remove('go');
      var d = dots[idx]; if (d) d.classList.add('pop');
      if (status === 'done' && !reduce) { var m = mid(d || cour); confetti(m.x, m.y, 50, 2.6); }
    };
    if (reduce) { cour.style.left = target + '%'; fill.style.width = target + '%'; return arrive(); }
    cour.style.left = '0%'; fill.style.width = '0%';
    var D = 500 + idx * 300, t0 = performance.now(), last = 0;
    cour.classList.add('go');
    (function step(now) {
      var t = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - t, 3), p = target * e;
      cour.style.left = p + '%'; fill.style.width = p + '%';
      if (now - last > 45 && t < .95 && idx > 0) {
        last = now;
        var r = cour.getBoundingClientRect();
        puff(r.left + r.width * .22, r.bottom - 3, rnd(7, 13), rnd(-16, -6), rnd(-10, -3), rnd(1.5, 2.2), rnd(500, 750), .7);
      }
      if (t < 1) requestAnimationFrame(step); else arrive();
    })(t0);
  }

  // ---------- глаз на главной: зрачок следит за курсором, иногда моргает ----------
  function initEye() {
    var card = document.querySelector('.eye-card'); if (!card || reduce) return;
    var live = document.createElement('div'); live.className = 'eye-live'; live.setAttribute('aria-hidden', 'true');
    live.innerHTML = '<div class="eye-open"><i class="eye-sclera"></i><i class="eye-iris"></i><i class="eye-lid"></i></div>';
    var img = card.querySelector('img'); card.insertBefore(live, img ? img.nextSibling : null);
    var iris = live.querySelector('.eye-iris'), lid = live.querySelector('.eye-lid');
    var tx = 0, ty = 0, x = 0, y = 0, lastMove = 0, on = true, raf = 0;
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var r = iris.getBoundingClientRect(); if (!r.width) return;
      var dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 320);
      tx = dx / d * k; ty = dy / d * k; lastMove = performance.now();
    }, { passive: true });
    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') return;
      var r = iris.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1;
      tx = dx / d; ty = dy / d; lastMove = performance.now();
    }, { passive: true });
    // без курсора — сам оглядывается
    setInterval(function () { if (performance.now() - lastMove > 2600) { tx = rnd(-1, 1); ty = rnd(-.6, .6); } }, 1900);
    function blink() {
      if (on) lid.animate([{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)', offset: .45 }, { transform: 'translateY(0)', offset: .55 }, { transform: 'translateY(-100%)' }], { duration: 230, easing: 'ease-in-out' });
      setTimeout(blink, Math.random() < .2 ? 330 : rnd(2800, 6000));
    }
    setTimeout(blink, 1800);
    function loop() {
      x += (tx - x) * .12; y += (ty - y) * .12;
      iris.style.transform = 'translate(' + (x * 13).toFixed(2) + '%,' + (y * 7).toFixed(2) + '%)';
      raf = on ? requestAnimationFrame(loop) : 0;
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
      on = es[0].isIntersecting; if (on && !raf) raf = requestAnimationFrame(loop);
    }).observe(card);
    raf = requestAnimationFrame(loop);
  }

  // ---------- швы между разделами: строчка «прошивается» при прокрутке ----------
  function initSeams() {
    if (!('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target); e.target.classList.add('sewn');
      });
    }, { rootMargin: '0px 0px -12% 0px' });
    ['look', 'shop', 'builder', 'collection', 'order'].forEach(function (id) {
      var s = $(id); if (!s) return;
      var seam = document.createElement('div'); seam.className = 'seam' + (reduce ? ' sewn' : ''); seam.setAttribute('aria-hidden', 'true');
      seam.innerHTML = '<i class="seam-line"></i><i class="seam-needle">' + NEEDLE + '</i>';
      s.insertBefore(seam, s.firstChild);
      if (!reduce) io.observe(seam);
    });
  }

  function init() { initEye(); initSeams(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.NormFX = {
    reduce: reduce, bumpCart: bumpCart, flyToCart: flyToCart, boxToCart: boxToCart, stamp: stamp, trash: trash, qtyPop: qtyPop,
    footprints: footprints, confetti: confetti, memberCard: memberCard, wave: wave, shake: shake, dealLook: dealLook, trackRoad: trackRoad
  };
})();
