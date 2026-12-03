(function () {
  'use strict';
  var I = window.I18N, lang = 'ru';
  try { lang = localStorage.getItem('lang') || ''; } catch (e) {}
  if (!I[lang]) { var nl = (navigator.language || 'ru').slice(0, 2); lang = I[nl] ? nl : 'ru'; }

  var $ = function (id) { return document.getElementById(id); };
  var T = function (k) { return (I[lang] && I[lang][k]) || I.ru[k] || k; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var CATS = ['tee', 'polo', 'hoodie', 'cap', 'joggers'];
  var FONTS = ['Manrope', 'Inter', 'Montserrat', 'Unbounded', 'Russo One', 'Bebas Neue', 'Oswald', 'Playfair Display', 'Cormorant Garamond', 'Righteous', 'Bowlby One', 'Rubik Mono One', 'Pacifico', 'Lobster', 'Marck Script', 'Caveat', 'Comfortaa', 'Mrs Saint Delafield'];
  var SHOP_CATS = ['tee', 'polo', 'hoodie', 'cap', 'joggers', 'shorts', 'sneakers'];
  var BRANDS = ['New Balance', 'ASICS', 'Salomon', 'Nike', 'Adidas', 'On Running', 'Skechers', 'Golden Goose'];
  var DATA = null, PRODUCTS = [], CART = [];

  try { CART = JSON.parse(localStorage.getItem('cart') || '[]') || []; } catch (e) { CART = []; }

  function money(n) {
    if (!n) return T('price') === 'Стоимость' ? 'по запросу' : 'on request';
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0сум';
  }
  function L(o, fb) { return o ? (o[lang] || o.ru || fb || '') : (fb || ''); }
  function catName(c) { return T(c) || c; }

  // ---------------- язык ----------------
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(function (e) { e.textContent = T(e.dataset.i18n); });
    document.querySelectorAll('#lang button').forEach(function (b) { b.classList.toggle('on', b.dataset.l === lang); });
    try { localStorage.setItem('lang', lang); } catch (e) {}
    if (DATA) { renderFilters(); renderShop(); renderQuiz(); renderLook(); renderBuilderControls(); updateCartUI(); renderSocials(); renderCollection(); draw(); }
  }
  $('lang').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    lang = b.dataset.l; applyLang();
  });

  // ---------------- данные ----------------
  function load() {
    fetch('/api/public', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      DATA = d;
      PRODUCTS = (d.products || []).slice();
      applyLang();
      renderCollection();
      renderSocials();
      updateCartUI();
      deepLink();
    }).catch(function (e) {
      console.error('LOAD FAIL', e && e.message, e && e.stack);
      var box = $('shopGrid'); if (box) box.innerHTML = '<p class="sub">Не удалось загрузить данные. Обновите страницу.</p>';
    });
  }

  // ссылки со страницы «Вешалка»: /?cart=1 — открыть корзину, /?p=ID — открыть вещь в магазине
  function deepLink() {
    var q = new URLSearchParams(location.search), changed = false;
    if (q.has('cart')) { q.delete('cart'); changed = true; openCart(); }
    var pid = q.get('p');
    if (pid) {
      q.delete('p'); changed = true;
      var p = PRODUCTS.filter(function (x) { return x.id === pid; })[0];
      if (p) { var sh = $('shop'); if (sh) sh.scrollIntoView({ behavior: 'instant' }); openProduct(p); }
    }
    if (changed) try { history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch (e) {}
  }

  function colors() { return (DATA && DATA.settings.colors) || [{ id: 'navy', hex: '#16213a', ru: 'Тёмно-синяя' }]; }
  function sizes() { return (DATA && DATA.settings.sizes) || ['S', 'M', 'L', 'XL']; }
  function prices() { return (DATA && DATA.settings.prices) || { base: 0, print: 0, custom: 0 }; }
  // скидка за комплекты (как на сервере): cats — типы вещей по штуке; выгодные пары подбираются первыми
  function bundleOff(cats) {
    var s = (DATA && DATA.settings) || {}, items = (s.prices && s.prices.items) || {}, left = {}, off = 0;
    cats.forEach(function (c) { left[c] = (left[c] || 0) + 1; });
    (s.bundles || []).map(function (x) { return { a: x.a, b: x.b, off: Math.max(0, (+items[x.a] || 0) + (+items[x.b] || 0) - (+x.price || 0)) }; })
      .filter(function (x) { return x.off > 0 && x.a !== x.b; })
      .sort(function (x, y) { return y.off - x.off; })
      .forEach(function (x) { while (left[x.a] > 0 && left[x.b] > 0) { left[x.a]--; left[x.b]--; off += x.off; } });
    return off;
  }

  // ---------------- квиз: ИИ-стилист ----------------
  // три вопроса о характере (не об одежде); ответ — вариант или свои слова.
  // Образ собирает ИИ на сервере; если он недоступен — подбор по правилам ниже.
  var QUIZ = [
    { k: 'a1', q: 'aq1', opts: ['calm', 'social', 'creative', 'leader', 'rebel'] },
    { k: 'a2', q: 'aq2', opts: ['city', 'sport', 'party', 'project', 'home'] },
    { k: 'a3', q: 'aq3', opts: ['solid', 'energy', 'bold', 'easy', 'mystery'] }
  ];
  var quiz = { a1: '', a2: '', a3: '' }, quizOwn = { a1: '', a2: '', a3: '' }, quizBusy = false;
  function quizAnswer(s) { return quiz[s.k] === 'own' ? quizOwn[s.k].trim() : (quiz[s.k] ? T(s.q + '_' + quiz[s.k]) : ''); }
  function quizReady() { return QUIZ.every(function (s) { return quizAnswer(s).length >= 2; }); }
  function renderQuiz() {
    var box = $('quizSteps'); if (!box) return;
    var ai = !!(DATA && DATA.ai);
    $('quizTitle').innerHTML = esc(T(ai ? 'quiz_title_ai' : 'quiz_title')) + (ai ? ' <span class="ai-pill">AI</span>' : '');
    $('quizSub').textContent = T(ai ? 'quiz_sub_ai' : 'quiz_sub');
    box.innerHTML = QUIZ.map(function (s) {
      return '<div class="qstep"><h4>' + esc(T(s.q)) + '</h4><div class="opts">' +
        s.opts.concat(['own']).map(function (o) {
          return '<button type="button" data-k="' + s.k + '" data-v="' + o + '"' + (quiz[s.k] === o ? ' class="on"' : '') + '>' +
            esc(o === 'own' ? T('own') : T(s.q + '_' + o)) + '</button>';
        }).join('') + '</div>' +
        (quiz[s.k] === 'own' ? '<input type="text" class="qown" data-k="' + s.k + '" maxlength="120" placeholder="' + esc(T('own_ph')) + '" value="' + esc(quizOwn[s.k]) + '">' : '') +
        '</div>';
    }).join('');
    $('quizPick').disabled = quizBusy || !quizReady();
  }
  $('quizSteps').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || quizBusy) return;
    quiz[b.dataset.k] = b.dataset.v; renderQuiz();
    var inp = b.dataset.v === 'own' && $('quizSteps').querySelector('.qown[data-k="' + b.dataset.k + '"]');
    if (inp) inp.focus();
  });
  $('quizSteps').addEventListener('input', function (e) {
    var inp = e.target.closest('.qown'); if (!inp) return;
    quizOwn[inp.dataset.k] = inp.value;
    $('quizPick').disabled = quizBusy || !quizReady();
  });
  $('quizSteps').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.closest('.qown') && quizReady()) $('quizPick').click();
  });

  // запасной подбор без ИИ: ответы → стиль → образ по цветовой логике
  var KEY_STYLE = {
    calm: { min: 2 }, social: { street: 2 }, creative: { graph: 2 }, leader: { min: 1, street: 1 }, rebel: { street: 1, graph: 1 },
    city: { street: 1, min: 1 }, sport: { sport: 2 }, party: { graph: 1, street: 1 }, project: { graph: 1, min: 1 }, home: { min: 2 },
    solid: { min: 2 }, energy: { sport: 2 }, bold: { graph: 2 }, easy: { min: 1, sport: 1 }, mystery: { min: 1, street: 1 }
  };
  var STYLE_WORDS = {
    sport: /спорт|бег|зал|трен|футбол|sport|gym|run|train|yugur|mashq/i,
    graph: /творч|рису|арт|музык|дизайн|ярк|art|music|draw|design|bright|ijod|rasm|musiqa/i,
    street: /улиц|город|друз|тус|вечерин|street|city|friend|party|ko'cha|shahar|do'st/i,
    min: /спок|тих|дом|книг|уют|calm|quiet|home|book|cosy|cozy|tinch|uy|kitob/i
  };
  var STYLE_ITEM = { min: 'tee', graph: 'tee', sport: 'joggers', street: 'hoodie' };
  var STYLE_KEY = { min: 'q3a', graph: 'q3b', sport: 'q3c', street: 'q3d' };
  // кроме стиля, каждый ответ подсказывает, какие вещи и цвета ближе человеку
  var STYLE_CAT = { min: { tee: 2, polo: 1 }, graph: { tee: 2, hoodie: 1 }, sport: { joggers: 2, shorts: 1, hoodie: 1 }, street: { hoodie: 2, tee: 1, joggers: 1 } };
  var KEY_CAT = {
    calm: { tee: 1, polo: 1 }, social: { tee: 1, hoodie: 1 }, creative: { tee: 2 }, leader: { polo: 2, tee: 1 }, rebel: { hoodie: 2 },
    city: { hoodie: 1, tee: 1 }, sport: { joggers: 1, shorts: 1 }, party: { tee: 1, hoodie: 1 }, project: { polo: 1, tee: 1 }, home: { hoodie: 2, joggers: 1 },
    solid: { polo: 1, tee: 1 }, energy: { shorts: 1, joggers: 1 }, bold: { hoodie: 1, tee: 1 }, easy: { shorts: 1, tee: 1 }, mystery: { hoodie: 1, joggers: 1 }
  };
  var KEY_COLOR = {
    calm: { white: 1, grey: 1, beige: 1 }, social: { white: 1, navy: 1 }, creative: { burgundy: 2, white: 1 }, leader: { black: 2, navy: 1 }, rebel: { black: 2, burgundy: 1 },
    city: { grey: 1, navy: 1, black: 1 }, sport: { white: 1, grey: 1, navy: 1 }, party: { black: 2, burgundy: 1 }, project: { navy: 1, white: 1 }, home: { grey: 2, beige: 1 },
    solid: { navy: 2, black: 1 }, energy: { white: 1, burgundy: 1 }, bold: { burgundy: 2, black: 1 }, easy: { white: 2, beige: 1 }, mystery: { black: 2, navy: 1 }
  };
  var COLOR_WORDS = { black: /чёрн|черн|black|qora/i, white: /бел|white|\boq\b/i, navy: /син|navy|blue|ko'k/i, burgundy: /бордо|красн|вишн|red|burgundy|qizil/i, grey: /сер(ый|ая|ое|ые)|grey|gray|kulrang/i, beige: /беж|песоч|beige|bej/i };
  var CAT_WORDS = { hoodie: /худи|толстов|hoodie|xudi/i, tee: /футбол|t-?shirt|\btee\b|futbolka/i, polo: /поло|polo/i, joggers: /штан|брюк|джогг|pants|jogger|shim/i, shorts: /шорт|shorts/i };
  function quizPrefs() {
    var cat = {}, col = {}, add = function (dst, src) { Object.keys(src || {}).forEach(function (k) { dst[k] = (dst[k] || 0) + src[k]; }); };
    QUIZ.forEach(function (s) {
      var v = quiz[s.k]; add(cat, KEY_CAT[v]); add(col, KEY_COLOR[v]);
      if (v === 'own') {
        var t = quizOwn[s.k];
        Object.keys(COLOR_WORDS).forEach(function (c) { if (COLOR_WORDS[c].test(t)) col[c] = (col[c] || 0) + 3; });
        Object.keys(CAT_WORDS).forEach(function (c) { if (CAT_WORDS[c].test(t)) cat[c] = (cat[c] || 0) + 3; });
      }
    });
    return { cat: cat, col: col };
  }
  // недавно показанные вещи — следующий подбор их избегает, чтобы образы не повторялись
  function lookSeen() { try { return JSON.parse(localStorage.getItem('lookSeen') || '[]'); } catch (e) { return []; } }
  function rememberLook(items) {
    var seen = lookSeen(); items.forEach(function (p) { seen.unshift(p.id); });
    try { localStorage.setItem('lookSeen', JSON.stringify(seen.slice(0, 14))); } catch (e) {}
  }
  // случайный выбор с весами
  function pickW(list, w) {
    var tot = 0, ws = list.map(function (x) { var v = Math.max(0, w(x)); tot += v; return v; });
    if (!tot) return list[0];
    var r = Math.random() * tot;
    for (var i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }
  // случайная вещь среди почти лучших: чем ближе к лучшей по очкам, тем вероятнее
  function pickTop(list, score, spread) {
    if (!list.length) return null;
    var sc = list.map(function (p) { return { p: p, s: score(p) }; }).sort(function (a, b) { return b.s - a.s; });
    var floor = sc[0].s - spread, near = sc.filter(function (x) { return x.s >= floor; });
    return pickW(near, function (x) { return 0.6 + (x.s - floor); }).p;
  }
  // голоса одного ответа за стили: { min: 2 } и т. п.
  function answerVotes(s) {
    var v = quiz[s.k], out = {}, add = KEY_STYLE[v] || {};
    if (v === 'own') Object.keys(STYLE_WORDS).forEach(function (st) { if (STYLE_WORDS[st].test(quizOwn[s.k])) out[st] = 2; });
    Object.keys(add).forEach(function (st) { out[st] = add[st]; });
    return out;
  }
  function rulesStyle() {
    var sc = { min: 0, graph: 0, sport: 0, street: 0 }, votes = QUIZ.map(answerVotes);
    votes.forEach(function (vt) { Object.keys(vt).forEach(function (st) { sc[st] += vt[st]; }); });
    // стиль с наибольшим числом голосов; при ничьей — случайный из лидеров
    var best = Math.max(sc.min, sc.graph, sc.sport, sc.street);
    var leaders = ['min', 'street', 'graph', 'sport'].filter(function (s) { return sc[s] === best; });
    var style = leaders[Math.floor(Math.random() * leaders.length)];
    return { style: style, sc: sc, votes: votes, prefs: quizPrefs() };
  }
  // снимок ответов, чтобы объяснение не зависело от того, что человек нажмёт потом
  function quizSnap() { return QUIZ.map(function (s) { return { q: s.q, key: quiz[s.k], own: quizOwn[s.k].trim() }; }); }
  function rulesLook(rs, ans) {
    var style = rs.style, q = { size: lookSize, style: style, prefs: rs.prefs, seen: lookSeen() }, outfit = buildOutfit(q), m = matchShoes(q, outfit)[0];
    rememberLook(outfit.items);
    return { source: 'rules', style: style, outfit: outfit, why: {}, shoe: m ? { p: m.p, r: m, q: q } : null, rs: rs, ans: ans };
  }
  // ответ ИИ (id вещей из каталога) → образ на странице
  function aiLook(d, rs, ans) {
    if (!d || !Array.isArray(d.items)) return null;
    var byId = function (id) { return PRODUCTS.filter(function (p) { return p.id === id; })[0]; };
    var items = [], why = {};
    d.items.forEach(function (x) { var p = x && byId(x.id); if (p && items.indexOf(p) < 0) { items.push(p); why[p.id] = x.why || ''; } });
    if (!items.length) return null;
    var st = STYLE_KEY[d.style] ? d.style : rs.style, outfit = outfitMeta(items), sp = d.shoe && byId(d.shoe.id), shoe = null;
    if (sp) shoe = { p: sp, why: d.shoe.why || '' };
    else { var q = { style: st }, m = matchShoes(q, outfit)[0]; if (m) shoe = { p: m.p, r: m, q: q }; }
    var reasons = (Array.isArray(d.reasons) ? d.reasons : []).map(function (r) { return String(r || ''); });
    return { source: 'ai', title: d.title || '', portrait: d.portrait || '', style: st, outfit: outfit, why: why, shoe: shoe, reasons: reasons, ans: ans };
  }

  var LOOK = null, lookSize = 'M';
  try { lookSize = localStorage.getItem('lookSize') || 'M'; } catch (e) {}
  $('quizPick').addEventListener('click', function () {
    if (quizBusy || !quizReady()) return;
    var btn = $('quizPick'), rs = rulesStyle(), ans = quizSnap();
    var show = function (look) {
      quizBusy = false; btn.classList.remove('sending'); btn.textContent = T('pick_look'); btn.disabled = false;
      LOOK = look; renderLook();
      var el = $('look'); el.hidden = false;
      FX.dealLook($('lookList').children, $('shoesList').firstElementChild, $('lookSum'));
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (!(DATA && DATA.ai)) return show(rulesLook(rs, ans));
    quizBusy = true; btn.disabled = true; btn.classList.add('sending'); btn.textContent = T('ai_thinking');
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 50000);
    fetch('/api/ai/look', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ lang: lang, answers: QUIZ.map(function (s) { return { q: T(s.q), a: quizAnswer(s) }; }) })
    }).then(function (r) { return r.json(); })
      .then(function (d) { clearTimeout(timer); show((d && d.ok && aiLook(d.look, rs, ans)) || rulesLook(rs, ans)); })
      .catch(function () { clearTimeout(timer); show(rulesLook(rs, ans)); });
  });
  $('quizAgain').addEventListener('click', function () {
    quiz = { a1: '', a2: '', a3: '' }; quizOwn = { a1: '', a2: '', a3: '' }; LOOK = null; renderQuiz(); $('look').hidden = true;
    document.getElementById('top').scrollIntoView({ behavior: 'smooth' });
  });

  // ---- цветовая логика ----
  // насколько цвет X сочетается с цветом Y (0–10); матрица несимметрична: первый ключ — цвет одежды
  var FIT = {
    black:    { black: 9, white: 10, navy: 6, burgundy: 6, grey: 7, beige: 6 },
    white:    { black: 9, white: 8,  navy: 8, burgundy: 7, grey: 8, beige: 7 },
    navy:     { black: 6, white: 10, navy: 6, burgundy: 5, grey: 8, beige: 9 },
    burgundy: { black: 8, white: 9,  navy: 4, burgundy: 6, grey: 7, beige: 8 },
    grey:     { black: 9, white: 9,  navy: 8, burgundy: 8, grey: 6, beige: 7 },
    beige:    { black: 8, white: 9,  navy: 9, burgundy: 8, grey: 7, beige: 8 }
  };
  var DARKNESS = { black: 1, navy: 1, burgundy: 1, grey: .5, white: 0, beige: 0 };
  var HEX = { black: '#16171c', white: '#f4f3ef', navy: '#1d2c52', burgundy: '#6e1f33', grey: '#a3a5ad', beige: '#d8cbb3' };
  var SLOT = { tee: 'top', polo: 'top', hoodie: 'top', joggers: 'bottom', shorts: 'bottom', cap: 'cap' };
  var SLOT_W = { top: 1, bottom: 1, cap: .5 };

  function pairFit(a, b) {
    if (!FIT[a] || !FIT[b]) return 6;
    return (FIT[a][b] + FIT[b][a]) / 2;
  }
  function hasStyle(p, st) { return (p.styles || []).indexOf(st) >= 0; }
  function sizeFor(p, size) { return (p.sizes || []).indexOf(size) >= 0 ? size : (p.sizes || [])[0] || sizes()[0]; }

  // образ: главная вещь по ответам + вещи, цвета которых сочетаются с ней.
  // Тип главной вещи и сами вещи выбираются случайно среди подходящих (с весами по ответам) —
  // разные ответы дают разные образы, а повторный подбор — новое сочетание.
  function buildOutfit(q) {
    var pool = PRODUCTS.filter(function (p) { return p.available !== false && p.category !== 'sneakers' && SLOT[p.category]; });
    var pc = q.prefs || { cat: {}, col: {} }, seen = q.seen || [];
    var inSize = function (p) { return (p.sizes || []).indexOf(q.size) >= 0; };
    var base = function (p) {
      return (inSize(p) ? 4 : 0) + (hasStyle(p, q.style) ? 5 : 0) + (p.color ? 1 : 0) + (pc.col[p.color] || 0) * 1.6 - (seen.indexOf(p.id) >= 0 ? 4 : 0);
    };
    var item = q.item;
    if (!item) {
      var catW = {};
      ['tee', 'polo', 'hoodie', 'joggers', 'shorts'].forEach(function (c) { catW[c] = ((STYLE_CAT[q.style] || {})[c] || 0) + (pc.cat[c] || 0); });
      var cats = Object.keys(catW).filter(function (c) { return catW[c] > 0 && pool.some(function (p) { return p.category === c; }); });
      item = cats.length ? pickW(cats, function (c) { return catW[c] * catW[c]; }) : STYLE_ITEM[q.style];
    }
    var main = pickTop(pool.filter(function (p) { return p.category === item; }), base, 4);
    if (!main) return { items: [], palette: [], tone: 'mixed', total: 0 };
    var items = [main], taken = {}; taken[SLOT[main.category]] = 1;
    ['top', 'bottom', 'cap'].forEach(function (slot) {
      if (taken[slot]) return;
      var cands = pool.filter(function (p) { return SLOT[p.category] === slot && items.indexOf(p) < 0; });
      if (!cands.length) return;
      var sc = function (p) {
        var harmony = items.reduce(function (a, it) { return a + pairFit(it.color, p.color); }, 0) / items.length;
        return harmony * 1.5 + base(p);
      };
      items.push(pickTop(cands, sc, 3)); taken[slot] = 1;
    });
    return outfitMeta(items);
  }
  // гамма, тон и сумма образа из готового списка вещей
  function outfitMeta(items) {
    var wsum = 0, dsum = 0, palette = [];
    items.forEach(function (p) {
      var w = SLOT_W[SLOT[p.category]] || 1;
      if (p.color && DARKNESS[p.color] != null) { wsum += w; dsum += w * DARKNESS[p.color]; if (palette.indexOf(p.color) < 0) palette.push(p.color); }
    });
    var dark = wsum ? dsum / wsum : .5;
    return {
      items: items, palette: palette, tone: dark >= .66 ? 'dark' : (dark <= .34 ? 'light' : 'mixed'), dark: dark,
      total: items.reduce(function (a, p) { return a + (+p.price || 0); }, 0)
    };
  }

  // кроссовки: одна, самая подходящая пара. Цвет к одежде + тон образа + стиль;
  // при равенстве решают: нет ли конфликта с какой-то вещью, главный ли это стиль модели, перекличка цвета, главная вещь
  function matchShoes(q, outfit) {
    if (!outfit.items.length || !outfit.palette.length) return [];
    var shoes = PRODUCTS.filter(function (p) { return p.category === 'sneakers' && p.available !== false && FIT.black[p.color] != null; });
    var main = outfit.items[0], res = [];
    shoes.forEach(function (sh) {
      var wsum = 0, csum = 0, minFit = 10;
      outfit.items.forEach(function (p) {
        if (!p.color || !FIT[p.color]) return;
        var w = SLOT_W[SLOT[p.category]] || 1, f = FIT[p.color][sh.color];
        wsum += w; csum += w * f; minFit = Math.min(minFit, f);
      });
      if (!wsum) return;
      var color = csum / wsum, sd = DARKNESS[sh.color], tone = 0;
      if (outfit.tone === 'dark') tone = sd === 0 ? 1.2 : (sd === 1 ? 1.5 : .6);
      else if (outfit.tone === 'light') tone = sd === 1 ? .6 : 1.5;
      else tone = sd === .5 ? 1 : .6;
      var style = hasStyle(sh, q.style) ? 3 : 0;
      var mainStyle = outfit.items.some(function (p) { return hasStyle(p, q.style) && hasStyle(p, (sh.styles || [])[0]); }) ? 0.5 : 0;
      var total = color + tone + style + mainStyle;
      if (color < 6.5 || total < 9.5) return;
      var primary = (sh.styles || [])[0] === q.style ? 0.8 : 0;                                   // это главный стиль модели
      var echo = outfit.palette.indexOf(sh.color) >= 0 && sh.color !== 'black' && sh.color !== 'white' ? 0.4 : 0; // цвет перекликается с одеждой
      var withMain = main && main.color && FIT[main.color] ? FIT[main.color][sh.color] * 0.15 : 0;  // сочетание с главной вещью
      // общая эстетика: сколько стилей пары совпадает со стилями вещей образа
      var shared = outfit.items.reduce(function (a, p) { return a + (sh.styles || []).filter(function (s) { return hasStyle(p, s); }).length; }, 0);
      var score = total + minFit * 0.25 + primary + echo + withMain + Math.min(shared, 6) * 0.2;
      res.push({ p: sh, score: score, styleHit: !!style });
    });
    res.sort(function (a, b) { return b.score - a.score || (+a.p.price || 0) - (+b.p.price || 0); });
    // из почти равных по очкам пар — случайная, чтобы кроссовки тоже не повторялись
    var near = res.filter(function (r) { return r.score >= (res[0] ? res[0].score : 0) - 0.8; });
    return near.length ? [near[Math.floor(Math.random() * near.length)]] : [];
  }

  function shoeReasons(r, q, outfit) {
    var sh = r.p, sd = DARKNESS[sh.color], out = [];
    var echo = outfit.palette.indexOf(sh.color) >= 0 && sh.color !== 'black' && sh.color !== 'white';
    if (outfit.tone === 'dark') out.push(sd === 0 ? T('r_contrast') : (sd === 1 ? T('r_tonal') : T('r_neutral')));
    else if (outfit.tone === 'light') out.push(sd === 1 ? T('r_dark_accent') : (sd === .5 ? T('r_neutral') : T('r_light')));
    else {
      var minFit = Math.min.apply(null, outfit.items.filter(function (x) { return x.color && FIT[x.color]; }).map(function (x) { return FIT[x.color][sh.color]; }));
      out.push(sd === .5 ? T('r_neutral') : (minFit >= 8 ? T('r_base') : T('r_balanced')));
    }
    if (echo) out[0] = T('r_echo').replace('{c}', T('c_' + sh.color));
    if (r.styleHit) out.push(T('r_style').replace('{s}', T(STYLE_KEY[q.style])));
    return out;
  }

  // «Почему именно этот образ»: каждый ответ человека → как он повлиял на выбор, плюс цвета
  function colorList(pal) {
    var n = pal.map(function (c) { return T('c_' + c); });
    return n.length > 1 ? n.slice(0, -1).join(', ') + ' ' + T('and_word') + ' ' + n[n.length - 1] : (n[0] || '');
  }
  function renderWhy() {
    var box = $('lookWhy'), lk = LOOK, outfit = lk.outfit, rows = [];
    var chip = function (t, cls) { return '<span class="wchip ' + cls + '" title="' + esc(t) + '">' + esc(t) + '</span>'; };
    var label = function (a) { return a.key === 'own' ? a.own : T(a.q + '_' + a.key); };
    var chips = function (list) { return list.map(function (a) { return chip(label(a), 'ans'); }).join(''); };
    if (lk.source === 'ai' && lk.reasons && lk.reasons.some(Boolean)) {
      // ИИ сам объясняет, как каждый ответ повлиял на образ
      lk.ans.forEach(function (a, i) { if (lk.reasons[i]) rows.push([chips([a]), lk.reasons[i]]); });
    } else if (lk.rs) {
      // без ИИ: какие ответы определили стиль, какие тянули в другую сторону и почему перевесили
      var rs = lk.rs, st = lk.style, stName = T(STYLE_KEY[st]), hits = [], miss = {}, neutral = [];
      lk.ans.forEach(function (a, i) {
        var vt = rs.votes[i], ks = Object.keys(vt);
        if (vt[st]) hits.push(a);
        else if (ks.length) { var top = ks.reduce(function (x, y) { return vt[y] > vt[x] ? y : x; }); (miss[top] = miss[top] || []).push(a); }
        else neutral.push(a);
      });
      if (!hits.length) rows.push([chips(lk.ans), T('why_default').replace('{s}', stName)]);
      else {
        rows.push([chips(hits), T('why_hit').replace('{s}', stName) + ' ' + T('why_st_' + st)]);
        // ответы за другой стиль: проиграли по голосам или была ничья (ничьи — одной строкой)
        var tieAns = [], tieSt = [];
        Object.keys(miss).forEach(function (ms) {
          if (rs.sc[ms] === rs.sc[st]) { tieAns = tieAns.concat(miss[ms]); tieSt.push(T('why_q').replace('{s}', T(STYLE_KEY[ms]))); return; }
          rows.push([chips(miss[ms]), T(miss[ms].length > 1 ? 'why_missN' : 'why_miss1').replace('{s}', T(STYLE_KEY[ms]))]);
        });
        if (tieAns.length) rows.push([chips(tieAns), T(tieSt.length > 1 ? 'why_tieN' : 'why_tie').replace('{s}', tieSt.join(' ' + T('and_word') + ' '))]);
        if (neutral.length) rows.push([chips(neutral), T('why_neutral')]);
      }
      var main = outfit.items[0];
      if (main) rows.push([chip(L(main.name), 'item'), T('why_main_' + st)]);
    }
    var pal = outfit.palette;
    if (pal.length) {
      var txt = T(lk.source === 'ai' ? 'why_colors_ai' : 'why_colors_rules').replace('{c}', colorList(pal)) + ' ' + T(pal.length > 1 ? 'why_tone_' + outfit.tone : 'why_mono');
      var minFit = 10;
      pal.forEach(function (a, i) { pal.slice(i + 1).forEach(function (b) { minFit = Math.min(minFit, pairFit(a, b)); }); });
      if (pal.length > 1 && minFit >= 8) txt += ' ' + T('why_match');
      rows.push(['<span class="wchip dots">' + pal.map(function (c) { return '<i style="background:' + HEX[c] + '"></i>'; }).join('') + '</span>', txt]);
    }
    box.hidden = !rows.length;
    box.innerHTML = '<h3>' + esc(T('why_title')) + '</h3><ol class="why-rows">' + rows.map(function (r, i) {
      return '<li class="wrow" style="--i:' + i + '"><div class="wchips">' + r[0] + '</div><p>' + esc(r[1]) + '</p></li>';
    }).join('') + '</ol>';
  }

  // сумма образа: если вещи складываются в комплект — цена со скидкой и зачёркнутая полная
  function lookTotal(outfit) {
    var off = bundleOff(outfit.items.filter(function (p) { return +p.price > 0; }).map(function (p) { return p.category; }));
    return '<div class="ls-item"><span>' + esc(T('look_total')) + '</span><b>' + money(outfit.total - off) +
      (off ? ' <s class="ls-old">' + money(outfit.total) + '</s>' : '') + '</b>' +
      (off ? '<em class="ls-off">' + esc(T('bundle_off')) + ' −' + money(off) + '</em>' : '') + '</div>';
  }

  function renderLook() {
    if (!LOOK) return;
    var outfit = LOOK.outfit, shoe = LOOK.shoe, ai = LOOK.source === 'ai', list = $('lookList'), sum = $('lookSum'), sl = $('shoesList');
    list.innerHTML = ''; sl.innerHTML = ''; sum.innerHTML = '';
    // заголовок: у ИИ — название образа и портрет человека, без ИИ — по стилю
    $('lookKicker').hidden = !ai;
    $('lookTitle').textContent = ai && LOOK.title ? LOOK.title : T('fb_t_' + LOOK.style);
    $('lookSub').textContent = ai && LOOK.portrait ? LOOK.portrait : T('fb_p_' + LOOK.style);
    renderWhy();
    $('lookEmpty').hidden = !!outfit.items.length;
    sum.hidden = !outfit.items.length;
    outfit.items.forEach(function (p) { list.appendChild(lookCard(p, LOOK.why[p.id])); });
    if (outfit.items.length) {
      sum.innerHTML =
        '<div class="ls-item"><span>' + esc(T('look_palette')) + '</span><div class="dots">' +
          outfit.palette.map(function (c) { return '<i title="' + esc(T('c_' + c)) + '" style="background:' + HEX[c] + '"></i>'; }).join('') + '</div></div>' +
        '<div class="ls-item"><span>' + esc(T('look_style')) + '</span><b>' + esc(T(STYLE_KEY[LOOK.style])) + ' · ' + esc(T('tone_' + outfit.tone)) + '</b></div>' +
        lookTotal(outfit) +
        '<div class="ls-item"><span>' + esc(T('look_size')) + '</span><div class="ls-sizes">' +
          sizes().map(function (s) { return '<button type="button" data-s="' + esc(s) + '"' + (s === lookSize ? ' class="on"' : '') + '>' + esc(s) + '</button>'; }).join('') + '</div></div>' +
        '<button class="btn" id="addLook">' + esc(T('add_look')) + '</button>';
      sum.querySelector('.ls-sizes').addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        lookSize = b.dataset.s; try { localStorage.setItem('lookSize', lookSize); } catch (er) {}
        sum.querySelectorAll('.ls-sizes button').forEach(function (x) { x.classList.toggle('on', x === b); });
        list.querySelectorAll('.lookcard .lsz').forEach(function (x, i) { x.textContent = sizeFor(outfit.items[i], lookSize); });
      });
      $('addLook').addEventListener('click', function () {
        // вещи образа по очереди улетают в корзину, потом она открывается
        var imgs = list.querySelectorAll('.lookcard img');
        outfit.items.forEach(function (p, i) { setTimeout(function () { addReady(p, sizeFor(p, lookSize), imgs[i]); }, FX.reduce ? 0 : i * 170); });
        setTimeout(openCart, FX.reduce ? 0 : outfit.items.length * 170 + 900);
      });
    }
    $('shoesBox').hidden = !outfit.items.length && !shoe;
    $('shoesEmpty').hidden = !!shoe;
    if (shoe) sl.appendChild(shoeCard(shoe, outfit));
  }

  function isPlaceholder(p) { return !!p.photo && p.photo.indexOf('/sneakers/') === 0; }

  function lookCard(p, why) {
    var el = document.createElement('div');
    el.className = 'lookcard';
    el.innerHTML = '<span class="tag">' + esc(catName(p.category)) + '</span>' +
      '<img src="' + esc(p.photo) + '" alt="' + esc(L(p.name)) + '" loading="lazy">' +
      '<div class="meta"><b>' + esc(L(p.name)) + '</b>' +
      '<div class="pr" style="margin-top:4px;font-weight:800">' + money(p.price) + '</div>' +
      (why ? '<p class="lwhy">' + esc(why) + '</p>' : '') +
      '<div class="muted" style="margin:6px 0 12px">' +
        (p.color ? '<span class="col"><i style="background:' + (HEX[p.color] || '#888') + '"></i>' + esc(T('c_' + p.color)) + '</span> · ' : '') +
        '<span class="lsz">' + esc(sizeFor(p, lookSize)) + '</span>' + (p.leadTime ? ' · ' + esc(p.leadTime) : '') + '</div>' +
      '<button class="mini">' + esc(T('add_cart')) + '</button></div>';
    el.querySelector('button').addEventListener('click', function () { addReady(p, sizeFor(p, lookSize), el.querySelector('img')); });
    return el;
  }

  // shoe: { p, why } от ИИ или { p, r, q } от правил
  function shoeCard(shoe, outfit) {
    var p = shoe.p, el = document.createElement('div');
    var reasons = shoe.why ? [shoe.why] : (shoe.r ? shoeReasons(shoe.r, shoe.q, outfit) : []);
    el.className = 'lookcard shoecard shoe-best';
    el.innerHTML = '<span class="tag best">' + esc(T('best_pick')) + '</span>' +
      (isPlaceholder(p) ? '<span class="soon">' + esc(T('photo_soon')) + '</span>' : '') +
      '<img src="' + esc(p.photo) + '" alt="' + esc(p.brand + ' ' + L(p.name)) + '" loading="lazy">' +
      '<div class="meta"><div class="brand">' + esc(p.brand) + '</div><b>' + esc(L(p.name)) + '</b>' +
      '<div class="pr" style="margin-top:4px;font-weight:800">' + money(p.price) + '</div>' +
      '<ul class="why">' + reasons.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' +
      '<button class="mini">' + esc(T('open_shop')) + '</button></div>';
    el.querySelector('button').addEventListener('click', function () { goToProduct(p); });
    el.querySelector('img').addEventListener('click', function () { goToProduct(p); });
    el.querySelector('img').style.cursor = 'pointer';
    return el;
  }

  // из рекомендации — в магазин, к карточке товара
  function goToProduct(p) {
    filter = p.category; brandFilter = 'all';
    renderFilters(); renderShop();
    document.getElementById('shop').scrollIntoView({ behavior: 'smooth', block: 'start' });
    var card = document.querySelector('.pcard[data-pid="' + p.id + '"]');
    if (card) card.classList.add('pulse');
    openProduct(p);
  }

  // ---------------- магазин ----------------
  var filter = 'all', brandFilter = 'all';
  function renderFilters() {
    var box = $('filters'); if (!box) return;
    var all = [['all', T('filter_all')]].concat(SHOP_CATS.map(function (c) { return [c, T(c)]; }));
    box.innerHTML = all.map(function (x) {
      return '<button data-c="' + x[0] + '"' + (filter === x[0] ? ' class="on"' : '') + '>' + esc(x[1]) + '</button>';
    }).join('');
    var bf = $('brandFilters');
    if (bf) {
      bf.hidden = filter !== 'sneakers';
      bf.innerHTML = [['all', T('brand_all')]].concat(BRANDS.map(function (b) { return [b, b]; })).map(function (x) {
        return '<button data-b="' + esc(x[0]) + '"' + (brandFilter === x[0] ? ' class="on"' : '') + '>' + esc(x[1]) + '</button>';
      }).join('');
    }
  }
  $('filters').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var was = filter;
    filter = b.dataset.c; brandFilter = 'all'; renderFilters(); renderShop(); afterFilter();
    if (filter === 'sneakers' && was !== 'sneakers') FX.footprints($('brandFilters'));
  });
  $('brandFilters').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    brandFilter = b.dataset.b; renderFilters(); renderShop(); afterFilter();
  });

  // полоса вкладок прилипает под шапкой: высота шапки → CSS-переменная, класс stuck → фон под вкладками
  var shopBar = $('shopBar'), hdr = document.querySelector('header'), hdrH = 70, stuckRaf = 0;
  function checkStuck() { if (shopBar) shopBar.classList.toggle('stuck', shopBar.getBoundingClientRect().top <= hdrH + 1); }
  function measureHdr() { hdrH = hdr ? hdr.offsetHeight : 0; document.documentElement.style.setProperty('--hdr-h', hdrH + 'px'); checkStuck(); }
  window.addEventListener('scroll', function () { if (!stuckRaf) stuckRaf = requestAnimationFrame(function () { stuckRaf = 0; checkStuck(); }); }, { passive: true });
  window.addEventListener('resize', measureHdr);
  if (window.ResizeObserver && hdr) new ResizeObserver(measureHdr).observe(hdr);
  measureHdr();
  // после смены вкладки: выбранная вкладка — в поле зрения (на телефоне строка листается вбок);
  // если полоса прилипла — возвращаем к началу товаров, чтобы не оказаться посреди пустоты
  function afterFilter() {
    var smooth = FX.reduce ? 'auto' : 'smooth';
    [$('filters'), $('brandFilters')].forEach(function (row) {
      var on = row && !row.hidden && row.querySelector('button.on');
      if (on && row.scrollWidth > row.clientWidth) row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: smooth });
    });
    if (shopBar && shopBar.classList.contains('stuck')) {
      window.scrollTo({ top: $('shopGrid').getBoundingClientRect().top + window.scrollY - hdrH - shopBar.offsetHeight - 14, behavior: smooth });
    }
  }

  function renderShop() {
    var grid = $('shopGrid'); if (!grid) return;
    var norm = function (s) { return String(s || '').trim().toLowerCase(); };
    var list = PRODUCTS.filter(function (p) {
      if (filter !== 'all' && p.category !== filter) return false;
      if (filter === 'sneakers' && brandFilter !== 'all') return norm(p.brand) === norm(brandFilter);
      return true;
    });
    if (!list.length) { grid.innerHTML = '<p class="sub">—</p>'; return; }
    grid.innerHTML = '';
    list.forEach(function (p) { grid.appendChild(productCard(p)); });
    if (window.NormShop3D) window.NormShop3D.attach(grid); // 3D-карточки (shop3d.js)
  }

  // ---------------- вещь с двух сторон: колесо мыши над фото (на телефоне — свайп вбок) поворачивает карточку ----------------
  function flipHTML(p, alt) {
    return '<div class="flip"><div class="face f1"><img loading="lazy" draggable="false" src="' + esc(p.photo) + '" alt="' + alt + '"></div>' +
      '<div class="face f2"><img loading="lazy" draggable="false" src="' + esc(p.photo2) + '" alt="' + alt + '"></div></div>' +
      '<span class="flip-hint" aria-hidden="true"><i>⟲</i>' + esc(T('flip_hint')) + '</span>';
  }
  // host — блок с фото; card — карточка (ей ставится «уже поворачивали»); clickTurns — клик по фото тоже поворачивает
  function bindFlip(host, card, clickTurns) {
    var flip = host.querySelector('.flip'); if (!flip) return;
    host.classList.add('flip-host'); host.title = T('flip_tip');
    var angle = 0, acc = 0, lastWheel = 0, lock = 0, sx = 0, sy = 0, down = false, swiped = false;
    function turn(dir) {
      angle += dir * 180; flip.style.transform = 'rotateY(' + angle + 'deg)';
      host.classList.toggle('flipped', Math.abs(Math.round(angle / 180)) % 2 === 1);
      (card || host).classList.add('turned');
    }
    host.addEventListener('wheel', function (e) {
      if (e.ctrlKey) return; // жест масштаба на тачпаде
      var d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX; if (!d) return;
      e.preventDefault();
      if (e.deltaMode === 1) d *= 33; else if (e.deltaMode === 2) d *= 400;
      var now = performance.now();
      if (now - lastWheel > 220) acc = 0;
      lastWheel = now; acc += d;
      // один щелчок колеса — один поворот; тачпад накапливает мелкие сдвиги
      if (Math.abs(acc) >= 50 && now >= lock) { turn(acc > 0 ? 1 : -1); acc = 0; lock = now + 420; }
    }, { passive: false });
    host.addEventListener('pointerdown', function (e) { if (e.button) return; down = true; swiped = false; sx = e.clientX; sy = e.clientY; });
    host.addEventListener('pointermove', function (e) {
      if (!down || swiped) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.3) { swiped = true; turn(dx > 0 ? 1 : -1); }
    });
    var up = function () { down = false; };
    host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up); host.addEventListener('pointerleave', up);
    host.addEventListener('dragstart', function (e) { e.preventDefault(); });
    // после свайпа клик не открывает товар; в окне товара клик по фото поворачивает его
    host.addEventListener('click', function (e) {
      if (swiped) { e.stopPropagation(); e.preventDefault(); swiped = false; return; }
      if (clickTurns) { e.stopPropagation(); turn(1); }
    }, true);
  }

  function productCard(p) {
    var el = document.createElement('article');
    var out = p.available === false, shoe = p.category === 'sneakers', two = !!p.photo2;
    var alt = esc((p.brand ? p.brand + ' ' : '') + L(p.name));
    el.className = 'pcard' + (shoe ? ' shoe' : '') + (two ? ' two' : '');
    el.dataset.pid = p.id;
    el.innerHTML = '<div class="ph">' + (two ? flipHTML(p, alt) : '<img loading="lazy" src="' + esc(p.photo) + '" alt="' + alt + '">') +
      (out ? '<span class="badge out">' + esc(T('out_stock')) + '</span>' : '') +
      (isPlaceholder(p) ? '<span class="soon">' + esc(T('photo_soon')) + '</span>' : '') + '</div>' +
      '<div class="info">' + (shoe && p.brand ? '<div class="brand">' + esc(p.brand) + '</div>' : '') +
      '<div class="nm"><b>' + esc(L(p.name)) + '</b><span class="pr">' + money(p.price) + '</span></div>' +
      '<div class="sz">' + esc(shoe ? T('shoe_size') : catName(p.category)) + ' · ' + esc((p.sizes || []).join(' ')) + '</div>' +
      '<div class="ld">' + (p.leadTime ? esc(T('lead')) + ': ' + esc(p.leadTime) : '') + '</div></div>';
    el.addEventListener('click', function () { openProduct(p); });
    if (two) bindFlip(el.querySelector('.ph'), el, false);
    return el;
  }

  function openProduct(p) {
    var out = p.available === false;
    $('pmBody').innerHTML = '<div class="pm"><div class="pm-ph">' + (p.photo2 ? flipHTML(p, '') : '<img src="' + esc(p.photo) + '" alt="">') + '</div><div>' +
      (p.brand ? '<div class="brand">' + esc(p.brand) + '</div>' : '') + '<h2 style="margin-bottom:6px">' + esc(L(p.name)) + '</h2>' +
      '<div class="muted">' + esc(catName(p.category)) + '</div>' +
      '<div class="pr">' + money(p.price) + '</div>' +
      '<p class="sub">' + esc(L(p.desc, '')) + '</p>' +
      '<h3>' + esc(p.category === 'sneakers' ? T('shoe_size') : T('sizes_l')) + '</h3><div class="row" id="pmSizes">' +
      (p.sizes || []).map(function (s) { return '<span data-s="' + esc(s) + '">' + esc(s) + '</span>'; }).join('') + '</div>' +
      (p.leadTime ? '<p class="muted">' + esc(T('lead')) + ': ' + esc(p.leadTime) + '</p>' : '') +
      (out || isPlaceholder(p) ? '<p class="muted">' + [out ? T('out_stock') : '', isPlaceholder(p) ? T('photo_soon') : ''].filter(Boolean).map(esc).join(' · ') + '</p>' : '') +
      '<button class="btn" id="pmAdd"' + (out ? ' disabled' : '') + '>' + esc(T('add_cart')) + '</button>' +
      '</div></div>';
    $('pmodal').hidden = false;
    if (p.photo2) bindFlip($('pmBody').querySelector('.pm-ph'), null, true);
    var chosen = (p.sizes || [])[0] || '';
    var row = $('pmSizes');
    if (row) {
      row.querySelectorAll('span').forEach(function (s) {
        if (s.dataset.s === chosen) s.style.borderColor = 'rgba(200,242,74,.7)';
        s.addEventListener('click', function () {
          chosen = s.dataset.s;
          row.querySelectorAll('span').forEach(function (x) { x.style.borderColor = ''; });
          s.style.borderColor = 'rgba(200,242,74,.7)';
        });
      });
    }
    var add = $('pmAdd');
    if (add) add.addEventListener('click', function () { addReady(p, chosen, $('pmBody').querySelector('img')); $('pmodal').hidden = true; });
  }
  $('pmClose').addEventListener('click', function () { $('pmodal').hidden = true; });
  $('pmodal').addEventListener('click', function (e) { if (e.target === $('pmodal')) $('pmodal').hidden = true; });

  function renderCollection() {
    var box = $('coll'); if (!box) return;
    var srcs = [];
    PRODUCTS.forEach(function (p) { if (p.photo && p.category !== 'sneakers' && srcs.indexOf(p.photo) < 0) srcs.push(p.photo); });
    for (var i = 1; i <= 30; i++) { var s = '/collection/n' + String(i).padStart(2, '0') + '.jpg'; if (srcs.indexOf(s) < 0) srcs.push(s); }
    box.innerHTML = srcs.map(function (s) {
      return '<figure><img loading="lazy" src="' + esc(s) + '" alt="Norm"></figure>';
    }).join('');
  }

  function renderSocials() {
    var c = (DATA && DATA.settings.contacts) || {};
    var html = '';
    if (c.instagram) html += '<a href="https://instagram.com/' + esc(c.instagram) + '" target="_blank" rel="noopener">Instagram</a>';
    if (c.telegram) html += '<a href="https://t.me/' + esc(c.telegram.replace(/^@/, '')) + '" target="_blank" rel="noopener">Telegram</a>';
    if (c.phone) html += '<a href="tel:' + esc(c.phone) + '">' + esc(c.phone) + '</a>';
    html += '<a href="https://www.tiktok.com/@' + esc(c.tiktok || 'norm.byazastorm') + '" target="_blank" rel="noopener">TikTok</a>';
    if ($('socials')) $('socials').innerHTML = html;
    if ($('footYear')) $('footYear').textContent = '© ' + new Date().getFullYear() + ' · ' + T('footer_rights');
  }

  // ---------------- корзина ----------------
  function saveCart() { try { localStorage.setItem('cart', JSON.stringify(CART)); } catch (e) {} }
  function uid() { return Math.random().toString(36).slice(2, 9); }

  var FX = window.NormFX || { bumpCart: function () {}, flyToCart: function (a, b, d) { if (d) d(); }, boxToCart: function (a, d) { if (d) d(); }, stamp: function () {}, trash: function (a, d) { d(); }, qtyPop: function () {}, footprints: function () {}, shake: function () {}, dealLook: function () {}, trackRoad: null };

  // from — картинка, из которой вещь «летит» в корзину
  function addReady(p, size, from) {
    size = size || (p.sizes || [])[0] || sizes()[0];
    CART.push({
      id: uid(), kind: 'ready', title: (p.brand ? p.brand + ' ' : '') + L(p.name), sub: catName(p.category) + ' · ' + size,
      price: +p.price || 0, qty: 1, photo: p.photo,
      config: { mode: 'ready', productId: p.id, productName: (p.brand ? p.brand + ' ' : '') + L(p.name), item: p.category, size: size, color: colors()[0].id, leadTime: p.leadTime || '' }
    });
    saveCart(); updateCartUI();
    if (from) FX.flyToCart(from, p.photo); else flashCart();
  }

  var HANGER = '<svg viewBox="0 0 96 70" aria-hidden="true"><path d="M48 4a6 6 0 1 1 6 6c-3 0-6 2-6 6v4" fill="none" stroke="#a7a9b4" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M48 20 8 50a4 4 0 0 0 2.4 7.2h75.2A4 4 0 0 0 88 50z" fill="none" stroke="#f2f1ee" stroke-width="3.2" stroke-linejoin="round"/></svg>';
  var qtyHit = null; // какая позиция корзины только что изменилась (+/−)
  function updateCartUI() {
    var count = CART.reduce(function (a, x) { return a + x.qty; }, 0);
    $('cartCount').textContent = count;
    var cats = [];
    CART.forEach(function (x) { if (!(x.price > 0)) return; for (var i = 0; i < x.qty; i++) cats.push(x.config && x.config.item); });
    var off = bundleOff(cats), total = Math.max(0, CART.reduce(function (a, x) { return a + x.price * x.qty; }, 0) - off);
    $('cartTotal').textContent = money(total);
    $('sumTotal').textContent = CART.length ? money(total) : '—';
    // строка «Скидка за комплект» в корзине и в оформлении
    ['cartDisc', 'sumDisc'].forEach(function (id) { var e = $(id); if (!e) return; e.hidden = !off; e.lastElementChild.textContent = off ? '−' + money(off) : ''; });
    var body = $('cartBody');
    if (!CART.length) { body.innerHTML = '<div class="cart-empty">' + HANGER + '<p class="muted">' + esc(T('cart_empty')) + '</p></div>'; return; }
    body.innerHTML = '';
    CART.forEach(function (it) {
      var el = document.createElement('div'); el.className = 'citem';
      el.innerHTML = '<img src="' + esc(it.photo) + '" alt="">' +
        '<div class="ci"><b>' + esc(it.title) + '</b><span>' + esc(it.sub) + '</span>' +
        '<div class="ops"><button data-m="-1">−</button><span class="q">' + it.qty + '</span><button data-m="1">+</button>' +
        '<button class="rm" data-rm="1">' + esc(T('remove')) + '</button></div></div>';
      el.querySelectorAll('[data-m]').forEach(function (b) {
        b.addEventListener('click', function () {
          var q = Math.max(1, Math.min(20, it.qty + (+b.dataset.m)));
          if (q === it.qty) return;
          qtyHit = { id: it.id, dir: q > it.qty ? 1 : -1 };
          it.qty = q; saveCart(); updateCartUI();
        });
      });
      el.querySelector('[data-rm]').addEventListener('click', function () {
        FX.trash(el, function () { CART = CART.filter(function (x) { return x !== it; }); saveCart(); updateCartUI(); });
      });
      body.appendChild(el);
      if (qtyHit && qtyHit.id === it.id) FX.qtyPop(el.querySelector('.q'), qtyHit.dir);
    });
    qtyHit = null;
  }
  function flashCart() { FX.bumpCart(); }

  function openCart() { $('cart').classList.add('open'); $('scrim').classList.add('on'); $('cart').setAttribute('aria-hidden', 'false'); }
  function closeCart() { $('cart').classList.remove('open'); $('scrim').classList.remove('on'); $('cart').setAttribute('aria-hidden', 'true'); }
  $('cartBtn').addEventListener('click', openCart);
  $('cartClose').addEventListener('click', closeCart);
  $('scrim').addEventListener('click', closeCart);
  $('cartCheckout').addEventListener('click', function () {
    if (!CART.length) return;
    closeCart(); document.getElementById('order').scrollIntoView({ behavior: 'smooth' });
  });

  // ---------------- конструктор ----------------
  var canvas = $('stage'), ctx = canvas.getContext('2d');
  var CW = 720, CH = 900;
  var B = {
    item: 'tee', color: colors()[0].id, custom: '', size: '', side: 'front',
    layers: [], sel: null, angle: 0, drag: null, zipping: false, cuff: true   // cuff — джоггеры с манжетом внизу (или прямые без него)
  };
  // размер принта не зависит от маленькой зоны (у джоггеров зона — только бедро)
  function zoneUnit(z) { return Math.max(z.w, 170); }

  function colorHex() {
    if (B.color === 'custom') return B.custom || '#16213a';
    var c = colors().find(function (x) { return x.id === B.color; });
    return c ? c.hex : '#16213a';
  }

  // зона печати (в координатах канвы)
  function zone() {
    var z = {
      tee: { x: 262, y: 268, w: 196, h: 300 },
      polo: { x: 262, y: 335, w: 196, h: 255 }, // ниже планки с пуговицами
      hoodie: { x: 268, y: 300, w: 184, h: 250 },
      cap: { x: 262, y: 300, w: 196, h: 120 },
      joggers: { x: 385, y: 370, w: 100, h: 160 } // левое бедро
    }[B.item] || { x: 262, y: 268, w: 196, h: 300 };
    return z;
  }

  var imgCache = {};
  function imgFor(src) {
    if (!imgCache[src]) {
      var im = new Image(); im.onload = draw; im.src = src; imgCache[src] = im;
    }
    return imgCache[src];
  }

  function drawLayer(l) {
    var z = zone();
    var cx = z.x + l.x * z.w, cy = z.y + l.y * z.h;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(l.rot * Math.PI / 180);
    if (l.type === 'text') {
      var fs = Math.max(10, zoneUnit(z) * 0.3 * l.scale);
      ctx.font = '800 ' + fs + 'px ' + (l.font || 'Manrope') + ', Manrope, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = l.color || '#f4f3ef';
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
      ctx.fillText(l.text || 'Norm', 0, 0);
      var m = ctx.measureText(l.text || 'Norm');
      l._box = { x: -m.width / 2, y: -fs / 2, w: m.width, h: fs };
    } else {
      var im = imgFor(l.src);
      var w = zoneUnit(z) * 0.72 * l.scale, h = w;
      if (im.complete && im.naturalWidth) h = w * (im.naturalHeight / im.naturalWidth);
      ctx.globalAlpha = 1;
      if (im.complete && im.naturalWidth) {
        // лёгкая печать: умножаем на ткань
        ctx.drawImage(im, -w / 2, -h / 2, w, h);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(-w / 2, -h / 2, w, h);
      }
      l._box = { x: -w / 2, y: -h / 2, w: w, h: h };
    }
    ctx.restore();
    return { cx: cx, cy: cy };
  }

  // плоские основы (запасной режим без 3D). Файлы в /base подписаны не по содержимому — сопоставлено по фото.
  var BASE_SRC = { tee: '/base/tee.jpg', polo: '/base/joggers.jpg', hoodie: '/base/polo.jpg', cap: '/base/cap.jpg', joggers: '/base/cap.jpg' };

  function drawGarment() {
    var im = imgFor(BASE_SRC[B.item] || BASE_SRC.tee);
    if (!im.complete || !im.naturalWidth) return;
    var h = 760, w = h * im.naturalWidth / im.naturalHeight;
    if (w > 600) { w = 600; h = w * im.naturalHeight / im.naturalWidth; }
    var x = (CW - w) / 2, y = (CH - h) / 2 + 10;
    ctx.save();
    ctx.filter = 'grayscale(1)';
    ctx.drawImage(im, x, y, w, h);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = colorHex();
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  function draw() {
    if (!canvas) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, CW, CH);
    var bg = ctx.createRadialGradient(360, 380, 60, 360, 460, 620);
    bg.addColorStop(0, 'rgba(255,255,255,.07)'); bg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, CW, CH);

    // тень под вещью
    ctx.save();
    ctx.filter = 'blur(28px)'; ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath(); ctx.ellipse(360, B.item === 'cap' ? 545 : 820, 210, 34, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    drawGarment();
    drawPrintLayers(B.side, true);
    if (window.Norm3D) window.Norm3D.update();
  }

  function isLightColor(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ''); if (!m) return false;
    return (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) > 150;
  }

  // слои одной стороны + рамка выделения + подсказка «пусто» (в координатах сцены 720x900)
  function drawPrintLayers(side, showSel, onFabric) {
    B.layers.filter(function (l) { return l.side === side; }).forEach(function (l) {
      var pos = drawLayer(l);
      if (l === B.sel && showSel) {
        var b = l._box;
        ctx.save();
        ctx.translate(pos.cx, pos.cy); ctx.rotate(l.rot * Math.PI / 180);
        ctx.strokeStyle = 'rgba(200,242,74,.9)'; ctx.lineWidth = 1.6; ctx.setLineDash([6, 5]);
        ctx.strokeRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16);
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(200,242,74,.9)';
        [[b.x - 8, b.y - 8], [b.x + b.w + 8, b.y - 8], [b.x - 8, b.y + b.h + 8], [b.x + b.w + 8, b.y + b.h + 8]].forEach(function (p) {
          ctx.beginPath(); ctx.arc(p[0], p[1], 4, 0, Math.PI * 2); ctx.fill();
        });
        ctx.restore();
      }
    });

    if (showSel && !B.layers.some(function (l) { return l.side === side; })) {
      ctx.save();
      var z = zone();
      // на 3D-ткани рамка контрастная к цвету вещи, на плоской сцене — как раньше
      var ink = onFabric ? (isLightColor(colorHex()) ? '0,0,0' : '255,255,255') : '255,255,255';
      ctx.strokeStyle = 'rgba(' + ink + ',' + (onFabric ? '.32' : '.14') + ')'; ctx.lineWidth = 1.4; ctx.setLineDash([8, 8]);
      ctx.strokeRect(z.x, z.y, z.w, z.h);
      ctx.setLineDash([]);
      if (!onFabric) {
        ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.font = '600 15px Manrope, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(T('no_layers').slice(0, 42), z.x + z.w / 2, z.y + z.h / 2);
      }
      ctx.restore();
    }
  }

  // принт стороны на прозрачном холсте (текстура для 3D-модели). scale — во сколько раз холст больше 720x900
  function renderPrint(side, target, scale, showSel) {
    var main = ctx;
    ctx = target.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, target.width, target.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawPrintLayers(side, showSel, true);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx = main;
  }

  // координаты из события
  function canvasPos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * CW, y: (e.clientY - r.top) / r.height * CH };
  }
  function hit(p) {
    var zoneBox = zone();
    var found = null;
    B.layers.filter(function (l) { return l.side === B.side; }).forEach(function (l) {
      var cx = zoneBox.x + l.x * zoneBox.w, cy = zoneBox.y + l.y * zoneBox.h;
      var b = l._box || { x: -40, y: -20, w: 80, h: 40 };
      var dx = p.x - cx, dy = p.y - cy;
      var a = -l.rot * Math.PI / 180;
      var rx = dx * Math.cos(a) - dy * Math.sin(a), ry = dx * Math.sin(a) + dy * Math.cos(a);
      if (rx > b.x - 6 && rx < b.x + b.w + 6 && ry > b.y - 6 && ry < b.y + b.h + 6) found = l;
    });
    return found;
  }

  // захват слоя в точке p (координаты сцены). true — слой найден и тащится
  function pickAt(p) {
    var l = hit(p);
    if (!l) return false;
    B.sel = l; B.drag = { l: l, p: p, x: l.x, y: l.y };
    renderLayerList(); draw(); syncAdjust();
    return true;
  }
  function dragTo(p) {
    if (!B.drag || !B.drag.l) return;
    var l = B.drag.l, z = zone();
    // принт и текст можно ставить на любую часть вещи (рукава, низ, штанины) — ограничиваем только краями сцены
    l.x = Math.max((12 - z.x) / z.w, Math.min((CW - 12 - z.x) / z.w, B.drag.x + (p.x - B.drag.p.x) / z.w));
    l.y = Math.max((12 - z.y) / z.h, Math.min((CH - 12 - z.y) / z.h, B.drag.y + (p.y - B.drag.p.y) / z.h));
    draw();
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (!pickAt(canvasPos(e))) B.drag = { tilt: true, x0: e.clientX, angle: B.angle };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!B.drag) return;
    if (B.drag.tilt) {
      var d = (e.clientX - B.drag.x0) / 6;
      B.angle = Math.max(-32, Math.min(32, B.drag.angle + d));
      canvas.style.transform = 'rotateY(' + B.angle + 'deg)';
      return;
    }
    dragTo(canvasPos(e));
  });
  window.addEventListener('pointerup', function () { B.drag = null; });

  $('resetView').addEventListener('click', function () {
    B.angle = 0; canvas.style.transform = 'rotateY(0deg)';
    if (window.Norm3D) window.Norm3D.face(B.side);
  });

  function setSide(s) {
    if (B.side === s) return;
    B.side = s; B.sel = null; renderSides(); renderLayerList(); syncAdjust(); draw();
  }

  // API для 3D-конструктора (public/builder3d.js)
  window.NormBuilder = {
    W: CW, H: CH,
    item: function () { return B.item; },
    cuff: function () { return B.item !== 'joggers' || B.cuff !== false; },
    color: colorHex,
    side: function () { return B.side; },
    layerCount: function () { return B.layers.length; },
    renderPrint: renderPrint,
    pickAt: function (side, x, y) { if (side !== B.side) setSide(side); return pickAt({ x: x, y: y }); },
    dragTo: function (x, y) { dragTo({ x: x, y: y }); },
    hitAt: function (side, x, y) { return side === B.side && !!hit({ x: x, y: y }); },
    dragging: function () { return !!(B.drag && B.drag.l); },
    release: function () { B.drag = null; },
    setSide: setSide,
    redraw: function () { draw(); }
  };

  // стороны
  function renderSides() {
    $('sides').innerHTML = ['front', 'back'].map(function (s) {
      return '<button data-s="' + s + '"' + (B.side === s ? ' class="on"' : '') + '>' + esc(T(s)) + '</button>';
    }).join('');
  }
  $('sides').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    B.side = b.dataset.s; B.sel = null; renderSides(); renderLayerList(); syncAdjust(); draw();
    if (window.Norm3D) window.Norm3D.face(B.side);
  });

  function renderBuilderControls() {
    // вид одежды
    $('chItem').innerHTML = CATS.map(function (c) {
      return '<button data-v="' + c + '"' + (B.item === c ? ' class="on"' : '') + '>' + esc(T(c)) + '</button>';
    }).join('');
    // джоггеры: с манжетом или без
    $('cuffBlk').hidden = B.item !== 'joggers';
    $('chCuff').innerHTML = [['1', 'cuff_on'], ['0', 'cuff_off']].map(function (o) {
      return '<button data-v="' + o[0] + '"' + ((B.cuff !== false) === (o[0] === '1') ? ' class="on"' : '') + '>' + esc(T(o[1])) + '</button>';
    }).join('');
    // цвета
    $('chColor').innerHTML = colors().map(function (c) {
      return '<button data-v="' + esc(c.id) + '"' + (B.color === c.id ? ' class="on"' : '') + '><span class="sw" style="background:' + esc(c.hex) + '"></span>' + esc(L(c, c.id)) + '</button>';
    }).join('') + '<button data-v="custom"' + (B.color === 'custom' ? ' class="on"' : '') + '><span class="sw" style="background:' + esc(B.custom || '#16213a') + '"></span>' + esc(T('custom')) + '</button>';
    // размеры
    $('chSize').innerHTML = sizes().map(function (s) {
      return '<button data-v="' + esc(s) + '"' + (B.size === s ? ' class="on"' : '') + '>' + esc(s) + '</button>';
    }).join('');
    // шрифты
    $('fontSel').innerHTML = FONTS.map(function (f) { return '<option value="' + f + '">' + f + '</option>'; }).join('');
    renderSides(); renderLayerList(); updatePrice();
  }

  $('chItem').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    B.item = b.dataset.v; renderBuilderControls(); draw();
  });
  $('chCuff').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    B.cuff = b.dataset.v === '1'; renderBuilderControls(); draw();
  });
  $('chColor').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    B.color = b.dataset.v; if (B.color === 'custom') B.custom = $('ccol').value;
    renderBuilderControls(); draw();
  });
  $('ccol').addEventListener('input', function () {
    B.custom = this.value; B.color = 'custom';
    renderBuilderControls(); draw();
  });
  $('chSize').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    B.size = b.dataset.v; renderBuilderControls();
  });

  // добавление слоёв
  document.querySelectorAll('[data-add]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var t = btn.dataset.add;
      $('spText').hidden = t !== 'text';
      $('spPhoto').hidden = t !== 'image';
      $('spLink').hidden = t !== 'link';
      if (t === 'text') { $('txtIn').value = $('txtIn').value || 'Norm'; $('txtIn').focus(); }
    });
  });

  function addLayer(l) {
    l.id = uid(); l.side = B.side; l.x = 0.5; l.y = 0.42; l.scale = 1; l.rot = 0;
    B.layers.push(l); B.sel = l;
    renderLayerList(); updatePrice(); draw();
    FX.stamp();
  }
  $('applyText').addEventListener('click', function () {
    var v = $('txtIn').value.trim() || 'Norm';
    addLayer({ type: 'text', text: v, font: $('fontSel').value, color: $('tcolor').value });
  });
  $('photoIn').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    if (f.size > 6 * 1024 * 1024) { $('linkMsg').textContent = 'Файл больше 6 МБ'; return; }
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () { addLayer({ type: 'image', src: im.src }); draw(); };
      im.src = fr.result;
    };
    fr.readAsDataURL(f);
    this.value = '';
  });
  $('linkBtn').addEventListener('click', function () {
    var url = $('linkIn').value.trim();
    if (!url) return;
    $('linkMsg').textContent = '…';
    fetch('/api/ref-image?url=' + encodeURIComponent(url)).then(function (r) { return r.json(); }).then(function (d) {
      if (d.image) { $('linkMsg').textContent = ''; addLayer({ type: 'image', src: d.image, link: url, desc: $('descIn').value.trim() }); draw(); }
      else $('linkMsg').textContent = 'Не удалось загрузить. Попробуй другую ссылку.';
    }).catch(function () { $('linkMsg').textContent = 'Не удалось загрузить.'; });
  });

  function renderLayerList() {
    var box = $('layerList');
    var list = B.layers.filter(function (l) { return l.side === B.side; });
    $('noLayers').hidden = !!list.length;
    box.innerHTML = '';
    list.forEach(function (l) {
      var el = document.createElement('button');
      el.className = 'layeritem' + (l === B.sel ? ' on' : '');
      var th = l.type === 'image' ? '<img class="th" src="' + esc(l.src) + '" alt="">' : '<span class="th">Aa</span>';
      var label = l.type === 'image' ? (l.desc || T('m_photo')) : (l.text || 'Norm');
      el.innerHTML = th + '<span class="lb"><b>' + esc(label) + '</b><span>' + esc(T(l.type === 'image' ? 'm_photo' : 'm_text')) + ' · ' + (l.side === 'front' ? T('front') : T('back')) + '</span></span>';
      el.addEventListener('click', function () { B.sel = l; renderLayerList(); syncAdjust(); draw(); });
      box.appendChild(el);
    });
    if (B.sel && B.layers.indexOf(B.sel) < 0) B.sel = null;
    syncAdjust();
  }

  function syncAdjust() {
    var a = $('adjust');
    if (!B.sel) { a.hidden = true; return; }
    a.hidden = false;
    $('sc').value = Math.round(B.sel.scale * 100);
    $('rot').value = B.sel.rot;
  }
  $('sc').addEventListener('input', function () { if (B.sel) { B.sel.scale = +this.value / 100; draw(); } });
  $('rot').addEventListener('input', function () { if (B.sel) { B.sel.rot = +this.value; draw(); } });
  $('delLayer').addEventListener('click', function () {
    if (!B.sel) return;
    B.layers = B.layers.filter(function (l) { return l !== B.sel; });
    B.sel = null; renderLayerList(); updatePrice(); draw();
  });

  function currentTotal() {
    if (!DATA) return 0;
    var p = prices(), t = baseFor(B.item) + (+p.print || 0);
    if (B.layers.some(function (l) { return l.type === 'image'; })) t += +p.custom || 0;
    return t;
  }
  // основа вещи в конструкторе: цена по прайсу для этого типа, иначе общая базовая
  function baseFor(item) { var p = prices(); return +((p.items || {})[item]) || +p.base || 0; }
  function updatePrice() { $('price').textContent = baseFor(B.item) ? money(currentTotal()) : '—'; }

  $('addToCart').addEventListener('click', function () {
    if (!B.layers.length) { addToCartBrief('Добавь хотя бы один элемент'); return; }
    var size = B.size || sizes()[0];
    var preview = snapshot();
    var cfg = {
      mode: B.layers.some(function (l) { return l.type === 'image'; }) ? 'photo' : 'text',
      item: B.item, color: B.color, customHex: B.color === 'custom' ? B.custom : '',
      size: size, text: (B.layers.find(function (l) { return l.type === 'text'; }) || {}).text || '',
      layers: B.layers.map(function (l) { return { side: l.side, type: l.type === 'image' ? 'image' : 'text', t: l.text || l.desc || '' }; }),
      zip: B.zip, cuff: B.item === 'joggers' && B.cuff !== false
    };
    CART.push({
      id: uid(), kind: 'builder', title: catName(B.item), sub: size + ' · ' + (colors().find(function (c) { return c.id === B.color; }) || { ru: 'свой' })[lang] +
        (B.item === 'joggers' ? ' · ' + T(B.cuff !== false ? 'cuff_on' : 'cuff_off').toLowerCase() : ''),
      price: currentTotal(), qty: 1, photo: preview, config: cfg
    });
    saveCart(); updateCartUI();
    // вещь складывается в коробку Norm, коробка улетает в корзину, потом корзина открывается
    FX.boxToCart(preview, openCart);
  });
  function addToCartBrief(msg) {
    var b = $('addToCart'); var old = b.textContent;
    b.textContent = msg; b.disabled = true;
    setTimeout(function () { b.textContent = old; b.disabled = false; }, 1600);
  }

  // снапшот: фронт + спина
  function snapshot() {
    // 3D-режим: снимаем модель спереди и сзади
    if (window.Norm3D && window.Norm3D.ready) {
      try {
        var f = window.Norm3D.capture('front', 450, 560), bk = window.Norm3D.capture('back', 450, 560);
        var o3 = document.createElement('canvas'); o3.width = 900; o3.height = 560;
        var x3 = o3.getContext('2d');
        x3.fillStyle = '#0b0c10'; x3.fillRect(0, 0, 900, 560);
        x3.drawImage(f, 0, 0); x3.drawImage(bk, 450, 0);
        x3.fillStyle = 'rgba(255,255,255,.25)'; x3.font = '600 12px Manrope, sans-serif';
        x3.fillText('FRONT', 14, 20); x3.fillText('BACK', 464, 20);
        return o3.toDataURL('image/jpeg', 0.72);
      } catch (e) { /* упало — снимаем плоскую сцену */ }
    }
    var side = B.side, sel = B.sel;
    B.sel = null;
    var c1 = document.createElement('canvas'); c1.width = CW; c1.height = CH;
    var c2 = document.createElement('canvas'); c2.width = CW; c2.height = CH;
    var mainCtx = ctx;
    // фронт
    var old = ctx;
    function renderTo(target, sd) {
      var tmp = target.getContext('2d');
      ctx = tmp;
      B.side = sd;
      draw();
      ctx = mainCtx;
    }
    renderTo(c1, 'front'); renderTo(c2, 'back');
    B.side = side; B.sel = sel;
    var out = document.createElement('canvas');
    out.width = 900; out.height = 560;
    var o = out.getContext('2d');
    o.fillStyle = '#0b0c10'; o.fillRect(0, 0, out.width, out.height);
    o.drawImage(c1, 0, 0, CW, CH, 0, 0, 450, 560);
    o.drawImage(c2, 0, 0, CW, CH, 450, 0, 450, 560);
    o.fillStyle = 'rgba(255,255,255,.25)'; o.font = '600 12px Manrope, sans-serif';
    o.fillText('FRONT', 14, 20); o.fillText('BACK', 464, 20);
    return out.toDataURL('image/jpeg', 0.72);
  }

  // ---------------- оформление ----------------
  function submitOrder(e) {
    if (e) e.preventDefault();
    var msg = $('formMsg'), Auth = window.NormAuth;
    if (!CART.length) { msg.textContent = 'Корзина пуста — добавь вещь из магазина или конструктора'; FX.shake($('submitBtn')); return; }
    // заказ — только для зарегистрированных: сначала вход/регистрация, потом оформление продолжится само
    if (Auth && !Auth.user()) { msg.textContent = T('need_login'); Auth.require(function () { msg.textContent = ''; submitOrder(); }); return; }
    var name = $('fName').value.trim(), phone = $('fPhone').value.trim();
    if (name.length < 2) { msg.textContent = 'Укажи имя'; $('fName').focus(); FX.shake($('fName')); return; }
    if (phone.replace(/\D/g, '').length < 7) { msg.textContent = 'Укажи телефон'; $('fPhone').focus(); FX.shake($('fPhone')); return; }
    var btn = $('submitBtn'); btn.disabled = true; msg.textContent = T('sending');
    var label = btn.textContent; btn.textContent = T('sending'); btn.classList.add('sending'); // иголка с ниткой бежит по кнопке
    var unsend = function () { btn.classList.remove('sending'); btn.textContent = label; };
    var lead = CART.map(function (x) { return x.config.leadTime || ''; }).filter(Boolean)[0] || '';
    var payload = {
      customer: { name: name, phone: phone, city: $('fCity').value.trim(), comment: $('fComment').value.trim() },
      lang: lang, leadTime: lead, website: $('website').value,
      items: CART.map(function (x) { return { config: x.config, preview: x.photo, qty: x.qty }; })
    };
    fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        btn.disabled = false; unsend();
        if (res.ok) {
          $('okNum').textContent = res.d.number;
          // сначала курьер уезжает с кнопки, потом окно «Заказ принят»
          var showOk = function () { $('modal').hidden = false; };
          if (window.normCourier) window.normCourier(btn, showOk); else showOk();
          CART = []; saveCart(); updateCartUI();
          $('form').reset(); msg.textContent = '';
        } else if (res.d.error === 'auth') {           // сессия истекла или вход не выполнен
          msg.textContent = T('need_login');
          if (Auth) { Auth.lost(); Auth.require(function () { msg.textContent = ''; submitOrder(); }); }
        } else { msg.textContent = res.d.error === 'invalid' ? 'Проверь имя и телефон' : 'Ошибка. Попробуй ещё раз.'; }
      })
      .catch(function () { btn.disabled = false; unsend(); msg.textContent = 'Нет связи с сервером.'; });
  }
  $('form').addEventListener('submit', submitOrder);
  $('okClose').addEventListener('click', function () { $('modal').hidden = true; });

  $('trkBtn').addEventListener('click', function () {
    var n = $('trkNum').value.trim(), ph = $('trkPhone').value.trim();
    fetch('/api/track?number=' + encodeURIComponent(n) + '&phone=' + encodeURIComponent(ph))
      .then(function (r) { return r.json(); }).then(function (d) {
        if (!d.status) { $('trkRes').textContent = T('track_nf'); FX.shake($('trkNum')); FX.shake($('trkPhone')); return; }
        // дорожка этапов: курьер едет до текущего статуса
        if (FX.trackRoad) FX.trackRoad($('trkRes'), d.status);
        else $('trkRes').textContent = T('track_res') + ': ' + T('st_' + d.status);
      }).catch(function () { $('trkRes').textContent = T('err_net'); });
  });

  // ---------------- старт ----------------
  applyLang();
  load();
  document.body.classList.add('site-ready');
  window.addEventListener('norm:intro-done', function () { draw(); });
})();
