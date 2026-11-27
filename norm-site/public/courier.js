// Мини-курьер на скутере: после оформления заказа появляется на кнопке, газует
// и уезжает влево за край экрана, оставляя дым из-под колёс. Потом вызывает done().
(function () {
  'use strict';
  // курьер смотрит влево (переднее колесо слева); viewBox 84×66
  var SVG = '<svg viewBox="0 0 84 66" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
    // коробка доставки на багажнике
    '<rect x="57" y="13" width="23" height="21" rx="3.5" fill="#c8f24a"/>' +
    '<rect x="57" y="13" width="23" height="5" rx="2.5" fill="#a6cf2c"/>' +
    '<text x="68.5" y="30.5" text-anchor="middle" font-family="Manrope,Arial,sans-serif" font-weight="800" font-size="11" fill="#0b0c10">N</text>' +
    '<path d="M55 35.5h25" stroke="#6b6f7d" stroke-width="2.4" stroke-linecap="round"/>' +
    // корпус, пол, передний щит, крыло
    '<path d="M41 51c0-9.5 7-15 17-15h14c6 0 9.5 5 9.5 10.5V51z" fill="#b7a7ff"/>' +
    '<path d="M76 41h5.5" stroke="#8c7ae8" stroke-width="2" stroke-linecap="round"/>' +
    '<rect x="21" y="47" width="25" height="5" rx="2.5" fill="#9483ef"/>' +
    '<path d="M20 52h7.5L26.5 27 19 24.5z" fill="#b7a7ff"/>' +
    '<path d="M8 53c0-6.5 4.3-10 9.5-10S27 46.5 27 53z" fill="#9483ef"/>' +
    '<circle cx="18" cy="31" r="3" fill="#fff4b8"/>' +
    '<path d="M19.5 24.5l-6-2.5" stroke="#d9dbe0" stroke-width="3" stroke-linecap="round"/>' +
    // сиденье и курьер
    '<rect x="44" y="32" width="20" height="5" rx="2.5" fill="#2a2d38"/>' +
    '<path d="M51 33.5 39 37.5 35 48" stroke="#3b3f4e" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
    '<path d="M33 48h5" stroke="#15161c" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M51 33 45.5 18" stroke="#f2f1ee" stroke-width="8.5" stroke-linecap="round"/>' +
    '<path d="M45 19.5 33 25 16 23" stroke="#f2f1ee" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>' +
    '<circle cx="42.5" cy="10.5" r="7.6" fill="#c8f24a"/>' +
    '<path d="M35.2 8.6h6.3v5.2h-6.6a2.6 2.6 0 0 1 .3-5.2z" fill="#0b0c10"/>' +
    '<path d="M45 4.5a7.6 7.6 0 0 1 5 5" stroke="#e9ff9c" stroke-width="1.6" stroke-linecap="round" fill="none"/>' +
    // колёса (крутятся при езде)
    wheel(17.5, 56.5) + wheel(64, 56.5) +
    '</svg>';
  function wheel(x, y) {
    return '<g class="wh"><circle cx="' + x + '" cy="' + y + '" r="8.2" fill="#15161c" stroke="#e8e8ec" stroke-width="2.4"/>' +
      '<path d="M' + x + ' ' + (y - 5.5) + 'v11M' + (x - 5.5) + ' ' + y + 'h11" stroke="#8d909c" stroke-width="1.6"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="2.2" fill="#e8e8ec"/></g>';
  }

  // клуб дыма: появляется маленьким, растёт, отплывает назад-вверх и тает
  function puff(layer, x, y, size, dx, dy, grow, dur, op, cls) {
    var p = document.createElement('i');
    p.className = cls || 'smoke';
    p.style.cssText = 'left:' + (x - size / 2) + 'px;top:' + (y - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px';
    layer.appendChild(p);
    var a = p.animate([
      { transform: 'translate(0,0) scale(.3)', opacity: op },
      { transform: 'translate(' + dx * .55 + 'px,' + dy * .5 + 'px) scale(' + grow * .75 + ')', opacity: op * .75, offset: .35 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + grow + ')', opacity: 0 }
    ], { duration: dur, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
    a.onfinish = function () { p.remove(); };
  }
  var rnd = function (a, b) { return a + Math.random() * (b - a); };

  // рисунок курьера и клубы дыма — для других анимаций (дорожка заказа, пыль)
  window.NormCourier = { svg: SVG, puff: puff };

  window.normCourier = function (btn, done) {
    var finish = function () { if (done) { var d = done; done = null; d(); } };
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!btn || !btn.animate || reduce) return finish();

    var r = btn.getBoundingClientRect(), sx = window.scrollX, sy = window.scrollY;
    var W = 80, H = Math.round(80 * 66 / 84), k = W / 84;
    var layer = document.createElement('div');
    layer.className = 'courier-layer'; layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
    var c = document.createElement('div');
    c.className = 'courier'; c.innerHTML = SVG;
    // стоит колёсами на верхнем крае кнопки, ближе к правому краю
    var x0 = r.right + sx - W - Math.min(18, r.width * .1), y0 = r.top + sy - H + 2;
    c.style.cssText = 'left:' + x0 + 'px;top:' + y0 + 'px;width:' + W + 'px;height:' + H + 'px';
    layer.appendChild(c);
    var svg = c.firstChild;
    var rear = function (dx) { return { x: x0 + dx + 64 * k, y: y0 + 64.5 * k }; };      // низ заднего колеса
    var pipe = function () { return { x: x0 + 82 * k, y: y0 + 42 * k }; };               // выхлоп

    // 1) появление с пружинкой
    svg.animate([
      { transform: 'translateY(-22px) scale(.2)', opacity: 0 },
      { transform: 'translateY(3px) scale(1.08)', opacity: 1, offset: .65 },
      { transform: 'translateY(0) scale(1)', opacity: 1 }
    ], { duration: 360, easing: 'cubic-bezier(.3,1.3,.5,1)' });
    btn.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(2px)' }, { transform: 'translateY(0)' }], { duration: 260, delay: 200, easing: 'ease-out' });

    // 2) газует на месте: дрожит, из выхлопа — облачка
    setTimeout(function () {
      svg.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(1px,-1.5px)' }, { transform: 'translate(-1px,0)' }, { transform: 'translate(1px,-1px)' }, { transform: 'translate(0,0)' }],
        { duration: 380, easing: 'linear' });
      [0, 120, 250].forEach(function (t) {
        setTimeout(function () { var p = pipe(); puff(layer, p.x, p.y, rnd(9, 13), rnd(12, 20), rnd(-10, -4), rnd(1.6, 2.2), rnd(650, 850), .75); }, t);
      });
    }, 380);

    // 3) старт: «свечка» на заднем колесе и разгон влево за край экрана, дым из-под колёс
    setTimeout(function () {
      c.classList.add('go');
      svg.animate([
        { transform: 'rotate(0deg)' }, { transform: 'rotate(10deg)', offset: .3 }, { transform: 'rotate(2deg)' }
      ], { duration: 650, easing: 'ease-out', fill: 'forwards' });
      var dist = Math.max(260, x0 - sx + W + 40), D = 1050, t0 = performance.now(), lastPuff = 0, x = 0;
      // первый плотный клуб на старте
      for (var i = 0; i < 4; i++) { var s0 = rear(0); puff(layer, s0.x + rnd(-4, 6), s0.y - rnd(0, 4), rnd(14, 22), rnd(14, 30), rnd(-16, -6), rnd(2, 2.8), rnd(900, 1200), .85); }
      (function step(now) {
        var t = Math.min(1, (now - t0) / D);
        x = -dist * Math.pow(t, 2.2);
        c.style.transform = 'translateX(' + x + 'px)';
        if (now - lastPuff > 38 && t < .93) {
          lastPuff = now;
          var s = rear(x);
          puff(layer, s.x + rnd(-3, 5), s.y - rnd(0, 5), rnd(10, 20) * (1 - t * .3), rnd(8, 24), rnd(-18, -6), rnd(1.6, 2.6), rnd(750, 1100), .8);
        }
        if (t < 1) requestAnimationFrame(step);
        else {
          c.remove();
          setTimeout(finish, 120);
          setTimeout(function () { layer.remove(); }, 1300);
        }
      })(t0);
    }, 800);
  };
})();
