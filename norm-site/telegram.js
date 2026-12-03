'use strict';
// Уведомления о новых заказах в Telegram: текст заказа и картинки (макеты, фото клиента, референсы, фото товара).
// Включается двумя переменными в .env / Render → Environment:
//   TELEGRAM_BOT_TOKEN — токен бота от @BotFather;
//   TELEGRAM_CHAT_ID   — куда слать: id личного чата или группы (можно несколько через запятую).
// Заказ на сайте принимается в любом случае. Если Telegram недоступен, отправка повторяется (до ~13 минут).
const fs = require('fs'), path = require('path');

const cfg = () => ({
  token: String(process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  chats: String(process.env.TELEGRAM_CHAT_ID || '').split(/[\s,;]+/).filter(Boolean)
});
const enabled = () => { const c = cfg(); return !!(c.token && c.chats.length); };

const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = n => (+n || 0) > 0 ? String(Math.round(+n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' сум' : 'цена уточняется';
const L = v => v && typeof v === 'object' ? (v.ru || v.en || v.uz || '') : String(v || '');
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const MODE = { text: 'надпись', photo: 'фото клиента', ref: 'по референсу', design: 'дизайн из каталога' };
const LANG = { ru: 'русский', uz: 'узбекский', en: 'английский' };
const VIA = { google: 'Google', email: 'почта', phone: 'телефон' };
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const MAX_TEXT = 4000;                              // у Telegram предел 4096 символов
const DELAYS = [5e3, 30e3, 120e3, 600e3];           // паузы между повторами при сбое сети / Telegram
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- текст заказа ----------
function itemLines(it, i, h) {
  const x = it.config || {}, type = h.itemName(x.item);
  const prod = x.mode === 'ready' ? h.product(x.productId) : null;
  const title = x.mode === 'ready' ? (L(prod && prod.name) || x.productName || cap(type)) + ' (' + type + ')' : cap(type);
  const color = x.customHex ? 'свой цвет ' + x.customHex : h.colorName(prod && prod.color ? prod.color : x.color);
  const head = (i + 1) + '. <b>' + esc(title) + '</b> — ' + esc([color, x.size && 'размер ' + x.size].filter(Boolean).join(', ')) +
    ' — ' + (+it.qty || 1) + ' шт × ' + esc(money(it.price));
  const det = [];
  if (x.mode !== 'ready') {
    det.push((MODE[x.mode] || x.mode) + ', ' + (x.kind === 'emb' ? 'вышивка' : 'принт'));
    if (x.mode === 'design') det.push('дизайн: ' + (h.designName(x.designId) || x.designId));
    const lay = (x.layers || []).map(l => (l.side === 'back' ? 'сзади' : 'спереди') + ': ' +
      (l.type === 'text' ? '«' + l.t + '»' : l.type === 'link' ? 'картинка по ссылке' : 'картинка'));
    if (lay.length) det.push(lay.join('; '));
    else if (x.text) det.push('надпись «' + x.text + '» ' + (x.place === 'back' ? 'сзади' : 'спереди'));
    if (x.font && (x.text || (x.layers || []).some(l => l.type === 'text'))) det.push('шрифт ' + x.font);
    if (x.item === 'joggers') det.push(x.cuff ? 'с манжетом' : 'без манжета');
    if (x.zip) det.push('на молнии');
  }
  if (x.ref) det.push('референс: ' + x.ref);
  if (x.desc) det.push('пожелания: ' + x.desc);
  return det.length ? [head, '     ' + esc(det.join(' · '))] : [head];
}

function orderText(o, h) {
  const c = o.customer || {}, u = h.user;
  const when = new Date(o.createdAt).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const head = ['🆕 <b>Новый заказ ' + esc(o.number) + '</b>', esc(when), '', '👤 ' + esc(c.name), '📞 ' + esc(c.phone)];
  if (c.city) head.push('🏙 ' + esc(c.city));
  if (c.comment) head.push('💬 ' + esc(c.comment));
  if (u) head.push('🔑 Аккаунт: ' + esc([u.name, u.email || u.phone].filter(Boolean).join(', ')) + (VIA[u.via] ? ' (' + VIA[u.via] + ')' : ''));
  head.push('', '🛍 <b>Вещи</b>');
  const items = [];
  (o.items || []).forEach((it, i) => items.push(...itemLines(it, i, h)));
  const tail = [''];
  if (o.discount) tail.push('🎁 Скидка за комплект: −' + esc(money(o.discount)));
  tail.push('💰 <b>Итого: ' + esc(money(o.price)) + '</b>');
  if (o.leadTime) tail.push('⏱ Срок: ' + esc(o.leadTime));
  tail.push('🌐 Язык сайта: ' + (LANG[o.lang] || o.lang));
  if (/^https:\/\//.test(h.admin || '')) tail.push('', '<a href="' + esc(h.admin) + '">Открыть админку</a>');
  // слишком длинный заказ: обрезаем список вещей по строкам (теги не разрываются — каждая строка закрыта)
  const room = MAX_TEXT - head.join('\n').length - tail.join('\n').length - 20;
  let list = items.join('\n');
  if (list.length > room) { const keep = []; let n = 0; for (const l of items) { if (n + l.length + 1 > room) break; keep.push(l); n += l.length + 1; } list = keep.join('\n') + '\n… (остальное — в админке)'; }
  return head.join('\n') + '\n' + list + '\n' + tail.join('\n');
}

// ---------- картинки ----------
function orderPhotos(o, h) {
  const out = [];
  (o.items || []).forEach((it, i) => {
    const ready = it.config && it.config.mode === 'ready';
    [[it.preview, ready ? 'фото товара' : 'макет'], [it.photo, 'фото клиента'], [it.refImg, 'референс']].forEach(([url, what]) => {
      const f = url && h.file(url);
      if (f && MIME[path.extname(f).toLowerCase()]) out.push({ file: f, caption: o.number + ' · ' + (i + 1) + '. ' + what });
    });
  });
  return out.slice(0, 30);
}

// ---------- Telegram Bot API ----------
class TgError extends Error {
  constructor(msg, status, retry, after) { super(msg); this.status = status; this.retry = retry; this.after = after; }
}
async function call(method, body) {
  const form = body instanceof FormData;
  let r;
  try {
    r = await fetch('https://api.telegram.org/bot' + cfg().token + '/' + method, {
      method: 'POST', body: form ? body : JSON.stringify(body),
      headers: form ? undefined : { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60000)
    });
  } catch (e) { throw new TgError(method + ': нет связи (' + ((e.cause && e.cause.code) || e.name) + ')', 0, true); }
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.ok) return d.result;
  const after = d.parameters && d.parameters.retry_after;
  throw new TgError(method + ': ' + r.status + ' ' + (d.description || ''), r.status, r.status === 429 || r.status >= 500, after);
}
async function retry(fn) {
  for (let a = 0; ; a++) {
    try { return await fn(); }
    catch (e) {
      if (!e.retry || a >= DELAYS.length) throw e;
      console.error('telegram: ' + e.message + ' — повтор через ' + Math.round(Math.max(DELAYS[a], (e.after || 0) * 1e3) / 1e3) + ' с');
      await sleep(Math.max(DELAYS[a], (e.after || 0) * 1e3));
    }
  }
}
function sendText(chat, text) {
  return call('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } })
    .catch(e => {   // на всякий случай: если разметка не понравилась Telegram — шлём без неё
      if (e.status !== 400 || !/parse|entit/i.test(e.message)) throw e;
      return call('sendMessage', { chat_id: chat, text: text.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), link_preview_options: { is_disabled: true } });
    });
}
// до 10 картинок одним альбомом; type: 'photo' (сжатые) или 'document' (файлом — если фото Telegram не принял)
function sendAlbum(chat, list, replyTo, type) {
  const fd = new FormData();
  fd.append('chat_id', String(chat));
  if (replyTo) fd.append('reply_parameters', JSON.stringify({ message_id: replyTo, allow_sending_without_reply: true }));
  const blob = p => new Blob([fs.readFileSync(p.file)], { type: MIME[path.extname(p.file).toLowerCase()] });
  if (list.length === 1) {
    fd.append(type, blob(list[0]), path.basename(list[0].file)); fd.append('caption', list[0].caption);
    return call(type === 'photo' ? 'sendPhoto' : 'sendDocument', fd);
  }
  fd.append('media', JSON.stringify(list.map((p, i) => ({ type, media: 'attach://f' + i, caption: p.caption }))));
  list.forEach((p, i) => fd.append('f' + i, blob(p), path.basename(p.file)));
  return call('sendMediaGroup', fd);
}
async function deliver(chat, text, photos) {
  const msg = await retry(() => sendText(chat, text));
  for (let i = 0; i < photos.length; i += 10) {
    const part = photos.slice(i, i + 10);
    await retry(() => sendAlbum(chat, part, msg.message_id, 'photo').catch(e => {
      if (e.status !== 400) throw e;
      return sendAlbum(chat, part, msg.message_id, 'document');
    }));
  }
}

// h — помощники из server.js: user, admin, itemName(id), colorName(id), designName(id), product(id), file(url)
function notifyOrder(o, h) {
  if (!enabled()) return;
  let text, photos;
  try { text = orderText(o, h); photos = orderPhotos(o, h).filter(p => fs.existsSync(p.file)); }
  catch (e) { console.error('telegram ' + o.number + ': ' + e.message); return; }
  for (const chat of cfg().chats) deliver(chat, text, photos)
    .then(() => console.log('telegram ' + o.number + ' → ' + chat + ': отправлено (картинок: ' + photos.length + ')'))
    .catch(e => console.error('telegram ' + o.number + ' → ' + chat + ': ' + e.message));
}

module.exports = { enabled, notifyOrder, orderText };
