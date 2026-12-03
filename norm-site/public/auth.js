// Вход и регистрация покупателей: кнопки в шапке, окно с вариантами (почта, телефон, Google), «Мои заказы».
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var I = window.I18N;
  var T = function (k) { var l = document.documentElement.lang || 'ru'; return (I[l] && I[l][k]) || I.ru[k] || k; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var modal = $('authModal'), body = $('authBody');
  if (!modal || !body) return;

  var ICON = {
    email: '<svg viewBox="0 0 24 24" class="ico"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>',
    phone: '<svg viewBox="0 0 24 24" class="ico"><rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M11 18.5h2"/></svg>',
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>'
  };
  var STATUS = ['new', 'confirmed', 'sewing', 'printing', 'shipped', 'done', 'cancelled'];
  var me = null, providers = {}, view = '', msgKey = '';
  var pending = null;            // что сделать сразу после входа/регистрации (оформить заказ)
  var RESUME = 'normResumeOrder'; // флаг на время входа через Google (страница перезагружается)

  function call(url, data) {
    var opt = data === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.ok_ = r.ok; return d; });
    });
  }

  // ---------- шапка ----------
  function header() {
    $('authGuest').hidden = !!me;
    $('authUser').hidden = !me;
    $('uMenu').hidden = true; $('userBtn').setAttribute('aria-expanded', 'false');
    if (me) { $('userName').textContent = (me.name || '').split(' ')[0] || T('account'); $('userBtn').title = me.name || ''; }
  }
  function prefill() {
    if (!me) return;
    if ($('fName') && !$('fName').value) $('fName').value = me.name || '';
    if ($('fPhone') && !$('fPhone').value && me.phone) $('fPhone').value = me.phone;
  }
  $('loginBtn').addEventListener('click', function () { open('login'); });
  $('regBtn').addEventListener('click', function () { open('register'); });
  $('userBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    var m = $('uMenu'); m.hidden = !m.hidden; this.setAttribute('aria-expanded', String(!m.hidden));
  });
  document.addEventListener('click', function (e) { if (!e.target.closest('#authUser')) { $('uMenu').hidden = true; $('userBtn').setAttribute('aria-expanded', 'false'); } });
  $('myOrdersBtn').addEventListener('click', function () { $('uMenu').hidden = true; open('orders'); });
  $('logoutBtn').addEventListener('click', function () {
    call('/api/auth/logout', {}).then(function () {
      me = null; header();
      if (window.NormFX) window.NormFX.wave($('loginBtn'));   // человечек машет на прощание
    }).catch(function () {});
  });

  // ---------- окно ----------
  function open(v, msg) {
    view = v; msgKey = msg || (pending && v !== 'orders' ? 'need_login' : '');
    render(); modal.hidden = false;
    var f = body.querySelector('input'); if (f && window.innerWidth > 700) f.focus();
  }
  function close() { modal.hidden = true; view = ''; pending = null; }
  $('authClose').addEventListener('click', close);
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  function tabs(active) {
    return '<div class="seg auth-tabs">' + ['login', 'register'].map(function (k) {
      return '<button type="button" data-v="' + k + '"' + (k === active ? ' class="on"' : '') + '>' + esc(T(k)) + '</button>';
    }).join('') + '</div>';
  }
  function opt(k) {
    return '<button type="button" class="auth-opt ' + k + '" data-go="' + k + '"><span class="ic">' + ICON[k] + '</span><span>' + esc(T('via_' + k)) + '</span><span class="arr">→</span></button>';
  }
  function msg() { return '<p class="note auth-msg" id="authMsg" role="alert">' + (msgKey ? esc(T(msgKey)) : '') + '</p>'; }
  function field(name, type, label, extra) {
    return '<label><span>' + esc(T(label)) + '</span><input name="' + name + '" type="' + type + '" ' + (extra || '') + '></label>';
  }

  function render() {
    var h = '';
    if (view === 'register') {
      h = tabs('register') + '<h2 id="authTitle">' + esc(T('reg_title')) + '</h2><p class="sub">' + esc(T('reg_sub')) + '</p>' +
        '<div class="auth-opts">' + opt('email') + opt('phone') + opt('google') + '</div>' + msg();
    } else if (view === 'reg-email' || view === 'reg-phone') {
      var ph = view === 'reg-phone';
      h = tabs('register') + '<h2 id="authTitle">' + esc(T(ph ? 'via_phone' : 'via_email')) + '</h2><p class="sub">' + esc(T('reg_sub2')) + '</p>' +
        '<form id="authForm" novalidate>' +
        field('name', 'text', 'name', 'autocomplete="name" maxlength="80"') +
        (ph ? field('phone', 'tel', 'phone', 'autocomplete="tel" inputmode="tel" maxlength="30" placeholder="+998 90 123 45 67"')
          : field('email', 'email', 'email', 'autocomplete="email" maxlength="120" placeholder="name@mail.com"')) +
        field('password', 'password', 'password', 'autocomplete="new-password" maxlength="200" placeholder="' + esc(T('pass_hint')) + '"') +
        msg() + '<button class="btn" type="submit">' + esc(T('create_acc')) + '</button></form>' +
        '<p class="auth-foot"><button type="button" class="linkbtn" data-v="register">' + esc(T('back_methods')) + '</button></p>';
    } else if (view === 'login') {
      h = tabs('login') + '<h2 id="authTitle">' + esc(T('login_title')) + '</h2><p class="sub">' + esc(T('login_sub')) + '</p>' +
        '<form id="authForm" novalidate>' +
        field('login', 'text', 'login_id', 'autocomplete="username" maxlength="120" placeholder="name@mail.com / +998…"') +
        field('password', 'password', 'password', 'autocomplete="current-password" maxlength="200"') +
        msg() + '<button class="btn" type="submit">' + esc(T('login')) + '</button></form>' +
        '<div class="auth-or">' + esc(T('or')) + '</div><div class="auth-opts">' + opt('google') + '</div>';
    } else if (view === 'orders') {
      h = '<h2 id="authTitle">' + esc(T('my_orders')) + '</h2><p class="sub">' + esc(me ? me.name : '') + '</p><div class="olist" id="olist"><p class="note">…</p></div>';
      loadOrders();
    }
    body.innerHTML = h;
  }

  body.addEventListener('click', function (e) {
    var t = e.target.closest('[data-v],[data-go]'); if (!t) return;
    if (t.dataset.v) return open(t.dataset.v);
    var go = t.dataset.go;
    if (go === 'email' || go === 'phone') return open('reg-' + go);
    if (!providers[go]) { var m = $('authMsg'); if (m) m.textContent = T('soon'); return; }
    if (pending) { try { sessionStorage.setItem(RESUME, '1'); } catch (er) {} }  // после возврата с Google — к оформлению
    location.href = '/api/auth/' + go;            // Google
  });

  body.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, val = function (n) { return f.elements[n] ? f.elements[n].value.trim() : ''; };
    var m = $('authMsg'), btn = f.querySelector('button[type=submit]');
    // сообщение об ошибке + тряска нужного поля
    var FIELD = { err_name: 'name', err_email: 'email', err_phone: 'phone', err_pass: 'password', err_bad: 'password', err_exists: view === 'reg-phone' ? 'phone' : 'email' };
    var say = function (k) {
      m.textContent = T(k);
      var inp = f.elements[FIELD[k]] || (k === 'err_bad' ? f.elements.login : null);
      if (window.NormFX && inp) window.NormFX.shake(inp);
    };
    var url, data;
    if (view === 'login') {
      if (!val('login') || !f.elements.password.value) return say('err_bad');
      url = '/api/auth/login'; data = { login: val('login'), password: f.elements.password.value };
    } else {
      var ph = view === 'reg-phone';
      if (val('name').length < 2) return say('err_name');
      if (ph ? val('phone').replace(/\D/g, '').length < 9 : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val('email'))) return say(ph ? 'err_phone' : 'err_email');
      if (f.elements.password.value.length < 8) return say('err_pass');
      url = '/api/auth/register';
      data = { method: ph ? 'phone' : 'email', name: val('name'), password: f.elements.password.value };
      if (ph) data.phone = val('phone'); else data.email = val('email');
    }
    btn.disabled = true; m.textContent = '';
    call(url, data).then(function (d) {
      btn.disabled = false;
      if (d.ok_ && d.user) {
        var fresh = view !== 'login', next = pending;
        me = d.user; header(); prefill(); close();
        if (fresh && window.NormFX) window.NormFX.memberCard(me.name);   // карточка участника + конфетти
        if (next) next();                                                // продолжить оформление заказа
        return;
      }
      say({ name: 'err_name', email: 'err_email', phone: 'err_phone', password: 'err_pass', exists: 'err_exists', rate: 'err_rate', bad: 'err_bad' }[d.error] || 'err_net');
    }).catch(function () { btn.disabled = false; say('err_net'); });
  });

  function money(n) { return n ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' сум' : T('on_request'); }
  function loadOrders() {
    call('/api/auth/orders').then(function (d) {
      var box = $('olist'); if (!box) return;
      if (!d.ok_) { me = null; header(); return open('login'); }
      if (!d.orders.length) { box.innerHTML = '<p class="note">' + esc(T('no_orders')) + '</p>'; return; }
      var loc = { ru: 'ru-RU', uz: 'uz-UZ', en: 'en-GB' }[document.documentElement.lang] || 'ru-RU';
      box.innerHTML = d.orders.map(function (o) {
        var st = STATUS.indexOf(o.status) >= 0 ? T('st_' + o.status) : o.status;
        return '<div class="orow">' + (o.preview ? '<img src="' + esc(o.preview) + '" alt="" loading="lazy">' : '') +
          '<div class="oi"><b>' + esc(o.number) + '</b><span>' + esc(new Date(o.createdAt).toLocaleDateString(loc)) + ' · ' + esc(T('items_n')) + ': ' + (+o.items || 1) + ' · ' + esc(money(o.price)) + '</span></div>' +
          '<span class="st st-' + esc(o.status) + '">' + esc(st) + '</span></div>';
      }).join('');
    }).catch(function () { var box = $('olist'); if (box) box.innerHTML = '<p class="note">' + esc(T('err_net')) + '</p>'; });
  }

  // смена языка — перерисовать открытое окно
  var langBox = $('lang');
  if (langBox) langBox.addEventListener('click', function () { setTimeout(function () { header(); if (!modal.hidden) render(); }, 0); });

  // ---------- старт ----------
  var ready = call('/api/auth/me').then(function (d) {
    me = d.user || null; providers = d.providers || {};
    header(); prefill();
    var resume = false;
    try { resume = sessionStorage.getItem(RESUME) === '1'; sessionStorage.removeItem(RESUME); } catch (er) {}
    var q = new URLSearchParams(location.search), a = q.get('auth');
    if (a) {
      q.delete('auth'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
      if (a === 'fail') open('login', 'err_oauth');
      else if (a === 'soon') open('register', 'soon');
    }
    // вернулись после входа через Google, начатого из оформления заказа — показать форму заказа
    if (resume && me) {
      var sec = $('order'), fm = $('formMsg');
      if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (fm) fm.textContent = T('can_order');
    }
  }).catch(function () { header(); });

  // для app.js: заказ можно оформить только после входа
  window.NormAuth = {
    user: function () { return me; },
    // cb выполнится сразу, если покупатель вошёл, иначе — после входа или регистрации
    require: function (cb) {
      ready.then(function () {
        if (me) return cb();
        pending = cb; open('register');
      });
    },
    // сервер ответил «нужен вход» (например, сессия истекла)
    lost: function () { me = null; header(); }
  };
})();
