// Страница проверки вибрации на телефоне (/vibro.html)
(function () {
  'use strict';
  var ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var iosVer = (/OS (\d+)_/.exec(ua) || [])[1];
  var inApp = /Telegram|Instagram|FBAN|FBAV|Line\/|wv\)/.test(ua) ? 'да' : 'нет';
  var browser = /Telegram/.test(ua) ? 'Telegram' : /Instagram/.test(ua) ? 'Instagram' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' :
    /YaBrowser/.test(ua) ? 'Яндекс' : /EdgA|Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'другой';
  var canVib = typeof navigator.vibrate === 'function';
  var row = function (k, v, cls) { return '<div><span>' + k + '</span><b class="' + (cls || '') + '">' + v + '</b></div>'; };
  document.getElementById('info').innerHTML =
    row('Устройство', ios ? 'iPhone / iPad' + (iosVer ? ', iOS ' + iosVer : '') : (/Android/.test(ua) ? 'Android' : 'компьютер / другое')) +
    row('Браузер', browser) + row('Внутри приложения', inApp) +
    row('Вибрация (Android)', canVib ? 'поддерживается' : 'нет', canVib ? 'yes' : 'no') +
    (ios ? row('Тактильный «тап» iPhone', iosVer && +iosVer >= 18 ? 'возможен (iOS 18+)' : 'нет (нужен iOS 18+)', iosVer && +iosVer >= 18 ? 'yes' : 'no') : '');
  var res = document.getElementById('res');
  document.querySelectorAll('button[data-v]').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = b.dataset.v.split(',').map(Number);
      if (!canVib) { res.textContent = 'Этот браузер не умеет вибрировать' + (ios ? ' (iPhone: попробуйте золотую кнопку ниже)' : '') + '.'; return; }
      var ok = false; try { ok = navigator.vibrate(p.length > 1 ? p : p[0]); } catch (e) {}
      res.textContent = ok ? 'Команда на вибрацию отправлена — почувствовали?' : 'Браузер отказал в вибрации.';
    });
  });
  if (ios) {
    var t = document.getElementById('iosTap'); t.hidden = false;
    t.addEventListener('click', function () { res.textContent = 'Нажато — почувствовали лёгкий «тап»?'; });
  }
})();
