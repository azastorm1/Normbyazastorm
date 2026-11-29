/* Norm by Azastorm — заставка при первом входе:
   цифровой глаз → космос внутри зрачка → яркая звезда → логотип NORM → сайт.
   Посетитель сам «летит» колесом мыши (на телефоне — двумя пальцами). 3D-сцена — в intro3d.js (three.js);
   без WebGL показывается облегчённая версия. Заставка идёт один раз за сеанс. */
(function () {
  'use strict';
  var intro = document.getElementById('intro');
  if (!intro) return;
  var root = document.documentElement;

  function startSite() {
    document.body.classList.add('site-ready');
    window.dispatchEvent(new CustomEvent('norm:intro-done'));
  }
  var seen = false;
  try { seen = sessionStorage.getItem('normIntro') === '1'; } catch (e) {}
  // переход со страницы «Вешалка» в корзину, к вещи или в раздел (#shop, #builder) — сразу на место, без заставки
  var inside = false;
  try { inside = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
  if (/[?&](cart|p)=/.test(location.search) || (inside && location.hash)) { seen = true; try { sessionStorage.setItem('normIntro', '1'); } catch (e) {} }
  if (seen) { intro.remove(); startSite(); return; }

  // язык — как у сайта (app.js): сохранённый или язык браузера
  var lang = '';
  try { lang = localStorage.getItem('lang') || ''; } catch (e) {}
  if (!/^(ru|uz|en)$/.test(lang)) { var nl = (navigator.language || 'ru').slice(0, 2); lang = /^(ru|uz|en)$/.test(nl) ? nl : 'ru'; }
  var TXT = {
    ru: { wheel: 'Прокрутите колёсико, чтобы войти', touch: 'Используйте два пальца, чтобы погрузиться в космос' },
    uz: { wheel: "Kirish uchun g'ildirakni aylantiring", touch: "Kosmosga sho'ng'ish uchun ikki barmoqdan foydalaning" },
    en: { wheel: 'Scroll the wheel to enter', touch: 'Use two fingers to dive into space' }
  }[lang];

  var mq = function (q) { return !!(window.matchMedia && window.matchMedia(q).matches); };
  var touch = mq('(pointer: coarse)') || (navigator.maxTouchPoints > 0 && !mq('(pointer: fine)'));
  var hint = document.getElementById('introHint'), bar = document.getElementById('introBar'), skip = document.getElementById('skipIntro');
  if (hint) {
    hint.classList.add(touch ? 'touch' : 'wheel');
    hint.querySelector('.ih-txt').textContent = touch ? TXT.touch : TXT.wheel;
  }
  root.classList.add('intro-on');

  // пока идёт заставка, страница под ней не прокручивается и не масштабируется
  var finished = false, ctl = null, lite = false, watchdog = 0;
  function block(e) { if (!finished && e.cancelable) e.preventDefault(); }
  var KEYS = { ' ': 1, PageUp: 1, PageDown: 1, End: 1, Home: 1, ArrowUp: 1, ArrowDown: 1 };
  function onKey(e) {
    if (finished) return;
    if (e.key === 'Escape') { finish(true); return; }
    if (KEYS[e.key] && e.target === document.body) e.preventDefault();
  }
  window.addEventListener('wheel', block, { passive: false });
  window.addEventListener('touchmove', block, { passive: false });
  document.addEventListener('gesturestart', block);
  window.addEventListener('keydown', onKey);
  if (skip) skip.addEventListener('click', function () { finish(true); });

  function finish(fast) {
    if (finished) return;
    finished = true; clearTimeout(watchdog);
    try { sessionStorage.setItem('normIntro', '1'); } catch (e) {}
    intro.classList.add(fast ? 'out-fast' : 'out');
    root.classList.remove('intro-on');
    window.removeEventListener('wheel', block); window.removeEventListener('touchmove', block);
    document.removeEventListener('gesturestart', block); window.removeEventListener('keydown', onKey);
    startSite();
    setTimeout(function () { try { if (ctl) ctl.dispose(); } catch (e) {} intro.remove(); }, fast ? 700 : 1700);
  }

  // запасной вариант без WebGL: звезда вспыхивает и превращается в NORM
  function runLite() {
    if (lite || finished) return;
    lite = true; clearTimeout(watchdog);
    try { if (ctl) ctl.dispose(); } catch (e) {}
    ctl = null;
    intro.classList.add('lite');
    setTimeout(function () { finish(false); }, 3600);
  }

  var gl2 = false;
  try {
    var tc = document.createElement('canvas'), g = tc.getContext('webgl2');
    gl2 = !!g;
    var lose = g && g.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  } catch (e) {}
  if (!gl2) { runLite(); return; }

  // если 3D не запустилось за 15 с (очень медленный интернет) — облегчённая версия
  watchdog = setTimeout(runLite, 15000);
  // модуль intro3d.js сам вызовет эту функцию, когда загрузится (так разрешает политика безопасности сайта)
  window.__normIntro3d = function (run) {
    window.__normIntro3d = null;
    if (finished || lite) return;
    ctl = run({
      canvas: document.getElementById('introCanvas'),
      touch: touch,
      ready: function () { clearTimeout(watchdog); if (!lite) intro.classList.add('ready'); },
      progress: function (p) {
        if (bar) bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
        intro.classList.toggle('moving', p > 0.012);
      },
      finish: function () { finish(false); },
      fail: function () { if (intro.classList.contains('ready')) finish(true); else runLite(); }
    });
  };
  var s = document.createElement('script');
  s.type = 'module'; s.src = '/intro3d.js?v=1';
  s.onerror = function () { console.warn('Заставка 3D не загрузилась'); runLite(); };
  document.head.appendChild(s);
})();
