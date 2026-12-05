'use strict';
// Norm by Azastorm — сервер магазина. Нужен Node.js 18+ и npm install (ИИ-стилист — @anthropic-ai/sdk, внешняя база — pg).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), dns = require('dns').promises;

// ---- .env ----
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach(l => {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (e) {}

const PORT = +process.env.PORT || 3000;
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const UP = path.join(DATA, 'uploads');
const PUB = path.join(__dirname, 'public');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const SECURE = PUBLIC_URL.startsWith('https://');
if (!ADMIN_PASSWORD) { console.error('Ошибка: задайте ADMIN_PASSWORD в файле .env'); process.exit(1); }
fs.mkdirSync(UP, { recursive: true });
// постоянное хранение во внешней базе (Neon), если задан DATABASE_URL: сначала скачиваем данные, потом читаем db.json
const store = require('./store');
const STORE_INFO = store.restoreSync(DATA);
const HAS_PG = (() => { try { require.resolve('pg'); return true; } catch (e) { return false; } })();

// ---- база (один JSON-файл) ----
const DB_FILE = path.join(DATA, 'db.json');
const DEFAULT = {
  settings: {
    prices: { base: 0, print: 0, emb: 0, custom: 0 },
    colors: [
      { id: 'navy', hex: '#16213a', ru: 'Тёмно-синяя', uz: "To'q ko'k", en: 'Navy' },
      { id: 'white', hex: '#f4f3ef', ru: 'Белая', uz: 'Oq', en: 'White' },
      { id: 'red', hex: '#c0344d', ru: 'Красная', uz: 'Qizil', en: 'Red' }
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    contacts: { instagram: 'norm.byazastorm', telegram: '', phone: '' },
    leadTime: { ru: '', uz: '', en: '' }, payment: { ru: '', uz: '', en: '' }, delivery: { ru: '', uz: '', en: '' },
    site: { hero: '', lookbook: [], process: [], about: { ru: '', uz: '', en: '' } },
    tees: {},
    printArea: { front: { x: 36, y: 26, w: 28 }, back: { x: 25, y: 22, w: 50 } }
  },
  designs: [], orders: [], products: [], users: [], counter: 0, sneakersSeeded: false
};
let db;
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { db = JSON.parse(JSON.stringify(DEFAULT)); }
for (const k of Object.keys(DEFAULT)) if (!(k in db)) db[k] = JSON.parse(JSON.stringify(DEFAULT[k]));
for (const k of Object.keys(DEFAULT.settings)) if (!(k in db.settings)) db.settings[k] = JSON.parse(JSON.stringify(DEFAULT.settings[k]));
function save() { const t = DB_FILE + '.tmp', s = JSON.stringify(db); fs.writeFileSync(t, s); fs.renameSync(t, DB_FILE); store.pushDb(s); }
save();

// ---- \u0442\u043e\u0432\u0430\u0440\u044b \u043a\u043e\u043b\u043b\u0435\u043a\u0446\u0438\u0438 ----
const CATS = ['tee', 'polo', 'hoodie', 'cap', 'joggers', 'shorts', 'sneakers'];
// что изображено на фото коллекции /collection/nNN.jpg: [категория, название]
const COLLECTION = [null,
  ['tee', 'Eagle Tee'], ['tee', 'Signature Tee White'], ['tee', 'Letter Tee'], ['tee', 'Norm Logo Tee'], ['joggers', 'Two Letters Pants'],
  ['tee', "O'zbekona Tee"], ['tee', 'From Zero Tee'], ['tee', 'Another Life Tee'], ['tee', 'Silence Within Tee'], ['tee', 'Golden Youth Tee'],
  ['tee', 'Social Media Tee White'], ['tee', 'Two Letters Tee'], ['shorts', "O'zbekona Shorts"], ['shorts', 'Norm Shorts White'], ['shorts', 'Swallow Shorts'],
  ['tee', 'Signature Tee Navy'], ['cap', 'Norm Cap Black'], ['shorts', 'Norm Shorts Burgundy'], ['tee', 'Social Media Tee Navy'], ['joggers', 'Swallow Pants'],
  ['cap', 'Norm Cap Navy'], ['polo', 'Rider Polo'], ['polo', 'Horse Polo'], ['hoodie', 'Another Life Hoodie'], ['hoodie', 'Norm Hoodie Burgundy'],
  ['hoodie', 'Norm Hoodie Black'], ['hoodie', 'Not From Paris Hoodie'], ['hoodie', 'Script Hoodie Grey'], ['hoodie', 'Norm Zip Set'], ['hoodie', 'Swallow Zip Hoodie']
];
if (!Array.isArray(db.products) || !db.products.length) {
  db.products = COLLECTION.slice(1).map(([cat, nm], i) => ({
    id: 'p' + String(i + 1).padStart(2, '0'),
    name: { ru: nm, uz: nm, en: nm },
    category: cat,
    price: 0,
    sizes: ['S', 'M', 'L', 'XL'],
    available: true,
    leadTime: '',
    desc: { ru: '', uz: '', en: '' },
    photo: '/collection/n' + String(i + 1).padStart(2, '0') + '.jpg',
    createdAt: new Date().toISOString()
  }));
  save();
}

// ---- цвета, стили и кроссовки (нужны для подбора образа) ----
const SHOE_SIZES = ['39', '40', '41', '42', '43', '44', '45'];
const PCOLORS = { black: 1, white: 1, navy: 1, burgundy: 1, grey: 1, beige: 1 };
const PSTYLES = { min: 1, graph: 1, sport: 1, street: 1 };
const COLOR_NAME = {
  black: { ru: 'чёрный', uz: 'qora', en: 'black' }, white: { ru: 'белый', uz: 'oq', en: 'white' },
  navy: { ru: 'тёмно-синий', uz: "to'q ko'k", en: 'navy' }, burgundy: { ru: 'бордовый', uz: "to'q qizil", en: 'burgundy' },
  grey: { ru: 'серый', uz: 'kulrang', en: 'grey' }, beige: { ru: 'бежевый', uz: 'bej', en: 'beige' }
};
const STYLE_NAME = {
  min: { ru: 'Минимализм', uz: 'Minimalizm', en: 'Minimal' }, graph: { ru: 'Графика', uz: 'Grafika', en: 'Graphics' },
  sport: { ru: 'Спорт', uz: 'Sport', en: 'Sport' }, street: { ru: 'Уличное', uz: "Ko'cha", en: 'Street' }
};
// цвет вещей на фото коллекции (по номеру фото)
const PHOTO_COLOR = { 1: 'black', 2: 'white', 3: 'navy', 4: 'white', 5: 'navy', 6: 'black', 7: 'white', 8: 'white', 9: 'navy', 10: 'black',
  11: 'white', 12: 'navy', 13: 'black', 14: 'white', 15: 'burgundy', 16: 'navy', 17: 'black', 18: 'burgundy', 19: 'navy', 20: 'white',
  21: 'navy', 22: 'white', 23: 'white', 24: 'navy', 25: 'burgundy', 26: 'black', 27: 'grey', 28: 'grey', 29: 'grey', 30: 'navy' };
function guessStyles(p) {
  const n = ((p.name && p.name.ru) || '').toLowerCase();
  if (/graphic/.test(n)) return ['graph', 'street'];
  if (/oversize/.test(n)) return ['street', 'graph'];
  if (/basic/.test(n)) return ['min', 'street'];
  if (/heavy/.test(n)) return ['street', 'min'];
  if (/cargo/.test(n)) return ['street', 'sport'];
  if (/panel/.test(n)) return ['sport', 'street'];
  if (/logo/.test(n)) return ['min', 'sport'];
  if (/washed/.test(n)) return ['street', 'min'];
  if (/polo/.test(n) || p.category === 'polo') return ['min', 'sport'];
  return { tee: ['min', 'street'], hoodie: ['street', 'min'], cap: ['min', 'street'], joggers: ['street', 'sport'], shorts: ['street', 'sport'] }[p.category] || ['min'];
}
// существующим товарам добавляем цвет и стили (один раз)
let migrated = false;
db.products.forEach(p => {
  if (p.category === 'sneakers') return;
  if (!('color' in p)) { const m = /\/collection\/n(\d+)\.jpg$/.exec(p.photo || ''); p.color = (m && PHOTO_COLOR[+m[1]]) || ''; migrated = true; }
  if (!Array.isArray(p.styles)) { p.styles = guessStyles(p); migrated = true; }
  if (typeof p.brand !== 'string') { p.brand = ''; migrated = true; }
});
// один раз раскладываем вещи коллекции по правильным вкладкам (раньше категории стояли по порядку номеров фото).
// Название меняем, только если оно шаблонное (его не задавали вручную в админке).
if (db.catalogFixV !== 1) {
  const AUTO_NAME = /^(Norm \d+|(Basic|Graphic|Oversize) Tee \d+|(Heavy|Graphic) Hoodie \d+|(Logo|Washed) Cap \d+|(Cargo|Panel) Joggers \d+|Norm Polo \d+)$/;
  // шаблоны цен/размеров/сроков, которые раньше стояли по категориям. Шорты новые — цену не придумываем (0 = «по запросу»).
  const SZ = ['S', 'M', 'L', 'XL'];
  const TPL = {
    tee: { prices: [189000, 219000, 249000, 279000], lead: '5–7 дней', sizes: SZ }, polo: { prices: [279000], lead: '5–7 дней', sizes: SZ },
    hoodie: { prices: [549000, 599000], lead: '7–10 дней', sizes: SZ }, cap: { prices: [149000, 169000], lead: '7–9 дней', sizes: ['One size'] },
    joggers: { prices: [429000, 459000], lead: '7–10 дней', sizes: SZ }, shorts: { prices: [0], lead: '', sizes: SZ }
  };
  const isTpl = (p, cat) => TPL[cat] && TPL[cat].prices.includes(+p.price) && (p.sizes || []).join() === TPL[cat].sizes.join();
  const moved = [];
  db.products.forEach(p => {
    const m = /^\/collection\/n(\d{2})\.jpg$/.exec(p.photo || ''), c = m && COLLECTION[+m[1]];
    if (!c || p.category === 'sneakers') return;
    const old = p.category;
    p.category = c[0];
    if (old !== c[0] && isTpl(p, old)) moved.push(p);
    if (AUTO_NAME.test((p.name && p.name.ru) || '')) { p.name = { ru: c[1], uz: c[1], en: c[1] }; p.styles = guessStyles(p); }
  });
  moved.forEach(p => {
    const t = TPL[p.category]; if (!t) return;
    const k = db.products.filter(q => q.category === p.category).sort((a, b) => a.id.localeCompare(b.id)).indexOf(p);
    p.price = t.prices[k % t.prices.length]; p.sizes = t.sizes.slice(); p.leadTime = t.lead;
  });
  db.catalogFixV = 1; migrated = true;
}
// ---- прайс-лист бренда («не окончательные цены»; последний — 05.12.2026: футболки 200 000, джоггеры 450 000) ----
// цена за вещь по типу: готовые вещи коллекции и основа в конструкторе. 0 = «по запросу».
const PRICE_LIST = { tee: 200000, polo: 250000, cap: 150000, shorts: 350000, joggers: 450000, hoodie: 300000 };
// зип-худи (на молнии) — отдельная цена; в магазине они во вкладке «Худи», узнаём по слову Zip в названии
const ZIP_PRICE = 350000;
const isZip = p => p.category === 'hoodie' && /\bzip\b/i.test((p.name && (p.name.en || p.name.ru)) || '');
const listPrice = p => isZip(p) ? ZIP_PRICE : (PRICE_LIST[p.category] || 0);
// комплекты (прайс-лист 05.12.2026): цена пары вещей вместе; скидка = сумма по прайсу − цена комплекта.
// Если комплект по прайсу не дешевле, чем по отдельности, скидки просто нет (покупатель платит сумму по отдельности).
// «Худи и джоггер» 650 000 и «Зипка и джоггер» 700 000 — одна пара hoodie+joggers: скидка 100 000 в обоих случаях
// (300 000 + 450 000 − 650 000 = 350 000 + 450 000 − 700 000).
const BUNDLES = [
  { a: 'tee', b: 'shorts', price: 550000 }, { a: 'tee', b: 'joggers', price: 600000 }, { a: 'tee', b: 'cap', price: 350000 },
  { a: 'tee', b: 'polo', price: 500000 }, { a: 'polo', b: 'shorts', price: 600000 }, { a: 'polo', b: 'joggers', price: 650000 },
  { a: 'polo', b: 'cap', price: 400000 }, { a: 'shorts', b: 'joggers', price: 700000 }, { a: 'shorts', b: 'cap', price: 450000 },
  { a: 'joggers', b: 'cap', price: 550000 }, { a: 'hoodie', b: 'joggers', price: 650000 }
];
// один раз: цены из прайса всем вещам коллекции и в настройки (на Render база новая после каждого обновления — применяется каждый раз)
if (db.pricesV !== 4) {
  db.settings.prices = Object.assign({ base: 0, print: 0, emb: 0, custom: 0 }, db.settings.prices, { items: Object.assign({}, PRICE_LIST) });
  db.settings.bundles = BUNDLES.map(x => Object.assign({}, x));
  db.products.forEach(p => { if (p.category !== 'sneakers' && listPrice(p) > 0) p.price = listPrice(p); });
  db.pricesV = 4; migrated = true;
}
// скидка за комплекты в заказе: units — список типов вещей (по штуке); выгодные пары подбираются первыми
function bundleDiscount(units, s) {
  const items = (s.prices && s.prices.items) || {}, left = {}, pairs = [];
  units.forEach(c => { left[c] = (left[c] || 0) + 1; });
  const list = (s.bundles || []).map(x => ({ a: x.a, b: x.b, off: Math.max(0, (+items[x.a] || 0) + (+items[x.b] || 0) - (+x.price || 0)) }))
    .filter(x => x.off > 0 && x.a !== x.b).sort((x, y) => y.off - x.off);
  list.forEach(x => { while (left[x.a] > 0 && left[x.b] > 0) { left[x.a]--; left[x.b]--; pairs.push(x); } });
  return { off: pairs.reduce((t, x) => t + x.off, 0), pairs: pairs.map(x => x.a + '+' + x.b) };
}

// кроссовки: один раз заполняем каталог демо-моделями (потом всё правится в админке).
// SNEAKER_SEED_V — версия набора; при её смене старые демо-модели (id s01…) заменяются новыми.
const SNEAKER_SEED_V = 2;
let seed = [];
try { seed = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed-sneakers.json'), 'utf8')); } catch (e) { console.error('seed-sneakers.json:', e.message); }
const seedDesc = (x, color) => ({
  ru: x.brand + ' — ' + x.model + '. Цвет: ' + COLOR_NAME[color].ru + '. Подходит для образов: ' + x.styles.map(k => STYLE_NAME[k].ru).join(', ') + '.',
  uz: x.brand + ' — ' + x.model + '. Rangi: ' + COLOR_NAME[color].uz + '. Mos uslublar: ' + x.styles.map(k => STYLE_NAME[k].uz).join(', ') + '.',
  en: x.brand + ' — ' + x.model + '. Colour: ' + COLOR_NAME[color].en + '. Fits looks: ' + x.styles.map(k => STYLE_NAME[k].en).join(', ') + '.'
});
if (db.sneakersSeedV !== SNEAKER_SEED_V) {
  if (seed.length) db.products = db.products.filter(p => !(p.category === 'sneakers' && /^s\d{2}$/.test(p.id)));
  seed.forEach((x, i) => {
    const id = 'sn' + String(i + 1).padStart(2, '0');
    if (db.products.some(p => p.id === id)) return;
    db.products.push({
      id, brand: x.brand, name: { ru: x.model, uz: x.model, en: x.model }, category: 'sneakers', color: x.color, styles: x.styles,
      price: x.price, sizes: SHOE_SIZES.slice(), available: true, leadTime: '',
      desc: seedDesc(x, x.color),
      photo: x.photo || '/sneakers/' + id + '.svg', createdAt: new Date().toISOString()
    });
  });
  if (seed.length) { db.sneakersSeeded = true; db.sneakersSeedV = SNEAKER_SEED_V; migrated = true; }
}
// настоящие фото: демо-моделям, у которых ещё стоит заглушка, ставим фото из seed-sneakers.json.
// Цвет и описание обновляем, только если описание не меняли вручную в админке.
seed.forEach((x, i) => {
  const id = 'sn' + String(i + 1).padStart(2, '0'), p = db.products.find(q => q.id === id);
  if (!x.photo || !p || p.photo !== '/sneakers/' + id + '.svg') return;
  p.photo = x.photo;
  if (COLOR_NAME[p.color] && p.desc && p.desc.ru === seedDesc(x, p.color).ru) { p.color = x.color; p.desc = seedDesc(x, x.color); }
  migrated = true;
});
// ---- вторая сторона вещи: карточку в магазине поворачивают колесом мыши (на телефоне — свайпом) ----
// Ключ — исходное фото коллекции. b — фото другой стороны; f — новое основное фото (коллажи разрезаны на перед и спину).
// Часть товаров — одна и та же вещь, снятая спереди и сзади: у них вторая сторона — фото соседнего товара.
const SIDE = s => '/collection/sides/' + s + '.jpg', COLL = n => '/collection/n' + n + '.jpg';
// одна вещь, выставленная двумя товарами (перед и спина) — по просьбе владельца оставляем один товар:
// ключ — лишний товар, значение — товар, у которого его фото становится второй стороной.
// Golden Youth Tee — это спина Eagle Tee; 29.11.2026 владелец попросил убрать и остальные «раздвоившиеся» пары.
const MERGED = {
  p10: 'p01',
  p02: 'p08', // Signature Tee White → Another Life Tee
  p04: 'p11', // Norm Logo Tee → Social Media Tee White
  p16: 'p19', // Signature Tee Navy → Social Media Tee Navy
  p18: 'p15', // Norm Shorts Burgundy → Swallow Shorts
  p22: 'p23', // Rider Polo → Horse Polo
  p24: 'p30', // Another Life Hoodie → Swallow Zip Hoodie
  p28: 'p27'  // Script Hoodie Grey → Not From Paris Hoodie
};
if (db.mergeV !== 2) {
  const gone = db.products.filter(p => MERGED[p.id] && /^\/collection\/n\d{2}\.jpg$/.test(p.photo || ''));
  // вещь была в наличии, если в наличии был хоть один из двух товаров
  gone.forEach(p => { const keep = db.products.find(q => q.id === MERGED[p.id]); if (keep && p.available !== false) keep.available = true; });
  db.products = db.products.filter(p => !gone.includes(p));
  db.mergeV = 2; migrated = true;
}
const SIDES = {
  '01': { b: COLL('10') }, '09': { b: COLL('03') }, // владелец: у Silence Within спереди тот же принт, что у Letter Tee

  '02': { b: COLL('08') }, '08': { b: COLL('02') }, '04': { b: COLL('11') }, '11': { b: COLL('04') },
  '15': { b: COLL('18') }, '18': { b: COLL('15') }, '16': { b: COLL('19') }, '19': { b: COLL('16') },
  '22': { b: COLL('23') }, '23': { b: COLL('22') }, '24': { b: COLL('30') }, '30': { b: COLL('24') },
  '27': { b: COLL('28') }, '28': { b: COLL('27') },
  '03': { b: SIDE('n03-b') }, '05': { b: SIDE('n05-b') }, '06': { b: SIDE('n06-f') }, '07': { b: SIDE('n07-f') },
  '12': { b: SIDE('n12-f') }, '17': { b: SIDE('n17-b') }, '20': { b: SIDE('n20-b') }, '21': { b: SIDE('n21-b') },
  '25': { f: SIDE('n25-f'), b: SIDE('n25-b') }, '26': { f: SIDE('n26-f'), b: SIDE('n26-b') }, '29': { f: SIDE('n29-f'), b: SIDE('n29-b') }
};
if (db.sidesV !== 3) {
  db.products.forEach(p => {
    const m = /^\/collection\/n(\d{2})\.jpg$/.exec(p.photo || ''), s = m && SIDES[m[1]];
    if (!s || p.photo2) return;
    if (s.f) p.photo = s.f;
    p.photo2 = s.b;
  });
  db.sidesV = 3; migrated = true;
}
// Norm Zip Set — по просьбе владельца это два отдельных товара: зип-худи (p29) и штаны (p31)
if (db.splitV !== 1) {
  const zs = db.products.find(p => p.id === 'p29');
  if (zs) {
    if (((zs.name && zs.name.ru) || '') === 'Norm Zip Set') zs.name = { ru: 'Norm Zip Hoodie', uz: 'Norm Zip Hoodie', en: 'Norm Zip Hoodie' };
    zs.photo = SIDE('n29-f'); zs.photo2 = SIDE('n29-b');
  }
  if (!db.products.some(p => p.id === 'p31')) {
    const nm = 'Norm Pants Grey', pants = { id: 'p31', name: { ru: nm, uz: nm, en: nm }, category: 'joggers' };
    const ref = db.products.find(p => p.category === 'joggers' && p.leadTime) || {};
    db.products.push(Object.assign(pants, {
      brand: '', color: 'grey', styles: guessStyles(pants), price: PRICE_LIST.joggers, sizes: ['S', 'M', 'L', 'XL'], available: true,
      leadTime: ref.leadTime || '', desc: Object.assign({ ru: '', uz: '', en: '' }, zs && zs.desc),
      photo: SIDE('n31-f'), photo2: SIDE('n31-b'), createdAt: new Date().toISOString()
    }));
  }
  db.splitV = 1; migrated = true;
}
// новое худи (29.11.2026): спина — красная надпись NORM, стекающая вместе с узором ковра; перед — подпись Norm by azastorm.
// Ставим сразу после остальных худи, чтобы в «Всё» оно было рядом с ними.
if (db.dripV !== 1) {
  if (!db.products.some(p => p.id === 'p32')) {
    const nm = 'Norm Drip Hoodie', h = { id: 'p32', name: { ru: nm, uz: nm, en: nm }, category: 'hoodie' };
    const ref = db.products.find(p => p.category === 'hoodie' && p.leadTime) || {};
    Object.assign(h, {
      brand: '', color: 'black', styles: ['street', 'graph'], price: listPrice(h), sizes: ['S', 'M', 'L', 'XL'], available: true,
      leadTime: ref.leadTime || '',
      desc: {
        ru: 'Чёрное худи. На спине большой принт: красная надпись NORM стекает вниз вместе с серым узором ковра. На груди — надпись Norm by azastorm.',
        uz: "Qora xudi. Orqasida katta pechat: qizil NORM yozuvi kulrang gilam naqshi bilan birga pastga oqib tushadi. Ko'kragida — Norm by azastorm yozuvi.",
        en: 'Black hoodie. Big back print: a red NORM drips down together with a grey carpet pattern. Norm by azastorm script on the chest.'
      },
      photo: SIDE('n32-b'), photo2: SIDE('n32-f'), createdAt: new Date().toISOString()
    });
    const at = db.products.map(p => p.category).lastIndexOf('hoodie');
    db.products.splice(at < 0 ? db.products.length : at + 1, 0, h);
  }
  db.dripV = 1; migrated = true;
}
// новые вещи линии Normisyou (05.12.2026): белое худи и тёмно-синие джоггеры; у обоих есть перед и спина.
// Худи ставим после остальных худи, джоггеры — после остальных джоггеров.
if (db.normisyouV !== 1) {
  const addAfter = (cat, p) => { const at = db.products.map(q => q.category).lastIndexOf(cat); db.products.splice(at < 0 ? db.products.length : at + 1, 0, p); };
  const lead = cat => (db.products.find(q => q.category === cat && q.leadTime) || {}).leadTime || '';
  if (!db.products.some(p => p.id === 'p33')) {
    const nm = 'Normisyou Hoodie', h = { id: 'p33', name: { ru: nm, uz: nm, en: nm }, category: 'hoodie' };
    addAfter('hoodie', Object.assign(h, {
      brand: '', color: 'white', styles: ['street', 'graph'], price: listPrice(h), sizes: ['S', 'M', 'L', 'XL'], available: true,
      leadTime: lead('hoodie'),
      desc: {
        ru: 'Белое худи. На груди и на обоих рукавах — надпись Normisyou тёмно-синим. На спине — рассыпающийся циферблат с короной и надписью «Who cares, I’m already late».',
        uz: "Oq xudi. Ko'kragida va ikkala yengida — to'q ko'k rangda Normisyou yozuvi. Orqasida — toj va «Who cares, I’m already late» yozuvi bilan sochilib ketayotgan soat siferblati.",
        en: 'White hoodie. Navy Normisyou script on the chest and both sleeves. On the back, a scattering clock face with a crown and “Who cares, I’m already late”.'
      },
      photo: SIDE('n33-f'), photo2: SIDE('n33-b'), createdAt: new Date().toISOString()
    }));
  }
  if (!db.products.some(p => p.id === 'p34')) {
    const nm = 'Normisyou Pants', j = { id: 'p34', name: { ru: nm, uz: nm, en: nm }, category: 'joggers' };
    addAfter('joggers', Object.assign(j, {
      brand: '', color: 'navy', styles: ['street', 'min'], price: listPrice(j), sizes: ['S', 'M', 'L', 'XL'], available: true,
      leadTime: lead('joggers'),
      desc: {
        ru: 'Тёмно-синие широкие джоггеры на резинке с завязками. Вдоль левой штанины — белая надпись Normisyou, сзади — маленькая белая корона.',
        uz: "To'q ko'k keng joggerlar, rezinkali va bog'ichli. Chap pochasi bo'ylab — oq Normisyou yozuvi, orqasida — kichkina oq toj.",
        en: 'Navy wide-leg joggers with an elastic drawstring waist. White Normisyou script down the left leg and a small white crown on the back.'
      },
      photo: SIDE('n34-f'), photo2: SIDE('n34-b'), createdAt: new Date().toISOString()
    }));
  }
  db.normisyouV = 1; migrated = true;
}
if (migrated) save();
const PHOTO_RE = /^(\/uploads\/[a-f0-9]+\.(png|jpg|webp)|\/collection\/n\d{2}\.jpg|\/collection\/sides\/n\d{2}-[fb]\.jpg|\/sneakers\/sn?\d{2}\.svg|\/images\/sneakers\/[a-z0-9-]+\.jpg)$/;
function cleanProduct(b, cur) {
  cur = cur || {};
  const n = b.name && typeof b.name === 'object' ? b.name : {};
  const d = b.desc && typeof b.desc === 'object' ? b.desc : {};
  const out = {
    id: cur.id || 'p' + crypto.randomBytes(4).toString('hex'),
    name: { ru: str(n.ru, 80) || str(cur.name && cur.name.ru, 80), uz: str(n.uz, 80), en: str(n.en, 80) },
    category: CATS.includes(b.category) ? b.category : (cur.category || 'tee'),
    brand: str(b.brand, 40).trim(),
    color: PCOLORS[b.color] ? b.color : '',
    styles: Array.from(new Set((Array.isArray(b.styles) ? b.styles : []).filter(x => PSTYLES[x]))),
    price: num(b.price, 0, 1e9, 0),
    sizes: (Array.isArray(b.sizes) ? b.sizes : []).map(x => str(x, 8).trim()).filter(Boolean).slice(0, 10),
    available: b.available !== false,
    leadTime: str(b.leadTime, 60),
    desc: { ru: str(d.ru, 600), uz: str(d.uz, 600), en: str(d.en, 600) },
    photo: typeof b.photo === 'string' && PHOTO_RE.test(b.photo) ? b.photo : (cur.photo || ''),
    // вторая сторона (необязательно): пустая строка — убрать
    photo2: b.photo2 === '' ? '' : typeof b.photo2 === 'string' && PHOTO_RE.test(b.photo2) ? b.photo2 : (cur.photo2 || ''),
    createdAt: cur.createdAt || new Date().toISOString()
  };
  return out;
}

// ---- утилиты ----
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8' };
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'"
};
function json(res, code, obj, extra) { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC, extra || {})); res.end(JSON.stringify(obj)); }
function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    if (!/application\/json/.test(req.headers['content-type'] || '')) return reject({ code: 415, msg: 'JSON expected' });
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject({ code: 413, msg: 'Too large' }); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject({ code: 400, msg: 'Bad JSON' }); } });
    req.on('error', () => reject({ code: 400, msg: 'Error' }));
  });
}
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const num = (v, lo, hi, d) => { v = +v; return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
function saveImage(d) {
  if (typeof d !== 'string') return null;
  const i = d.indexOf(','); if (i < 0) return null;
  const m = /^data:image\/(png|jpeg|webp);base64$/.exec(d.slice(0, i)); if (!m) return null;
  const buf = Buffer.from(d.slice(i + 1), 'base64');
  if (!buf.length || buf.length > 6 * 1024 * 1024) return null;
  const name = crypto.randomBytes(12).toString('hex') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
  fs.writeFileSync(path.join(UP, name), buf); store.pushFile(name, buf);
  return { url: '/uploads/' + name, buf, mime: 'image/' + m[1], name };
}
function rmFile(url) { if (typeof url === 'string' && /^\/uploads\/[a-f0-9]+\.(png|jpg|webp)$/.test(url)) { fs.unlink(path.join(DATA, url), () => {}); store.removeFile(path.basename(url)); } }

// ---- сессии админа ----
const sessions = new Map(), fails = new Map();
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
function cookie(req, n) { const m = new RegExp('(?:^|; )' + n + '=([^;]*)').exec(req.headers.cookie || ''); return m ? m[1] : ''; }
function isAdmin(req) { const s = sessions.get(cookie(req, 'sid')); return !!(s && s > Date.now()); }
const ip = req => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

// ---- аккаунты покупателей ----
// Сессия — подписанная cookie «nu» (переживает перезапуск сервера). Пароли — scrypt с солью.
const USER_KEY = sha('norm-user-session:' + (process.env.SESSION_SECRET || ADMIN_PASSWORD));
const GOOGLE_ID = process.env.GOOGLE_CLIENT_ID || '', GOOGLE_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const PROVIDERS = { google: !!(GOOGLE_ID && GOOGLE_SECRET) }; // вход через Apple владелец попросил убрать (29.11.2026)
const b64u = b => Buffer.from(b).toString('base64url');
const hmacU = s => crypto.createHmac('sha256', USER_KEY).update(s).digest('base64url');
function userToken(id) { const p = b64u(JSON.stringify({ u: id, e: Date.now() + 30 * 864e5 })); return p + '.' + hmacU(p); }
function currentUser(req) {
  const t = cookie(req, 'nu'), i = t.indexOf('.'); if (i < 1) return null;
  const p = t.slice(0, i), s = Buffer.from(t.slice(i + 1)), good = Buffer.from(hmacU(p));
  if (s.length !== good.length || !crypto.timingSafeEqual(s, good)) return null;
  let d; try { d = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!d || !(d.e > Date.now())) return null;
  return db.users.find(x => x.id === d.u) || null;
}
const userCookie = (v, age) => 'nu=' + v + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + age + (SECURE ? '; Secure' : '');
const pubUser = u => u && { name: u.name, email: u.email || '', phone: u.phone || '', via: u.google ? 'google' : u.email ? 'email' : 'phone' };
const scryptP = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw), salt, 32, (e, k) => e ? no(e) : ok(k)));
async function hashPass(pw) { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + (await scryptP(pw, salt)).toString('hex'); }
async function checkPass(pw, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) { await scryptP(pw, Buffer.alloc(16)); return false; } // одинаковое время ответа
  const [s, h] = stored.split(':'), k = await scryptP(pw, Buffer.from(s, 'hex')), hb = Buffer.from(h, 'hex');
  return k.length === hb.length && crypto.timingSafeEqual(k, hb);
}
const normEmail = v => { v = str(v, 120).trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v : ''; };
function normPhone(v) {
  let d = str(v, 30).replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;              // местный номер Узбекистана без кода
  return d.length >= 10 && d.length <= 15 ? '+' + d : '';
}
const authFails = new Map(), regRate = new Map();
function authLocked(req) { const f = authFails.get(ip(req)); return !!(f && f.until > Date.now()); }
function authFail(req) { const k = ip(req), f = authFails.get(k) || { n: 0, until: 0 }; f.n++; if (f.n >= 8) { f.until = Date.now() + 15 * 60e3; f.n = 0; } authFails.set(k, f); }
function newUser(fields) { const u = Object.assign({ id: crypto.randomBytes(9).toString('hex'), name: '', createdAt: new Date().toISOString() }, fields); db.users.push(u); save(); return u; }
function baseUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
  return proto + '://' + String(req.headers.host || 'localhost');
}
// payload id_token, полученного напрямую от Google по HTTPS (подпись не перепроверяем — токен пришёл не от браузера)
function jwtPayload(t) { try { return JSON.parse(Buffer.from(String(t).split('.')[1], 'base64url').toString('utf8')); } catch (e) { return null; } }
async function tokenRequest(url, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(10000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.id_token) throw new Error('token');
  return jwtPayload(d.id_token);
}
function redirect(res, to, cookies) { res.writeHead(302, Object.assign({ Location: to, 'Cache-Control': 'no-store' }, SEC, cookies && cookies.length ? { 'Set-Cookie': cookies } : {})); res.end(); }
// вход через соцсеть: свой аккаунт на каждый id провайдера (без склейки по почте — почта при обычной регистрации не подтверждается)
function socialLogin(res, prov, sub, email, name) {
  let u = db.users.find(x => x[prov] === sub);
  if (!u) u = newUser({ [prov]: sub, name: str(name, 80).trim() || (email ? email.split('@')[0] : 'Norm'), email: normEmail(email) });
  else if (!u.name && name) { u.name = str(name, 80).trim(); save(); }
  redirect(res, '/?auth=ok', [userCookie(userToken(u.id), 30 * 86400), 'oas=; Path=/; Max-Age=0']);
}

// ---- заказы ----
const rate = new Map();
function priceOf(c, s, designs) {
  if (c.mode === 'ready') { const pr = db.products.find(x => x.id === c.productId); return pr ? +pr.price || 0 : 0; }
  // основа в конструкторе — цена этой вещи по прайсу, если она задана, иначе общая базовая
  const p = s.prices, own = +((p.items || {})[c.item]) || 0;
  let t = (own || +p.base || 0) + ((c.kind === 'emb' ? +p.emb : +p.print) || 0);
  if (c.mode === 'photo' || c.mode === 'ref') t += +p.custom || 0;
  if (c.mode === 'design') { const d = designs.find(x => x.id === c.designId); if (d) t += +d.extra || 0; }
  return t;
}
function readySize(c) { const pr = c && c.mode === 'ready' && db.products.find(x => x.id === c.productId); return !!(pr && (pr.sizes || []).includes(c.size)); }
function cleanConfig(c, s) {
  c = c || {};
  const custom = /^#[0-9a-f]{6}$/i.test(c.customHex || '') ? c.customHex : '';
  const color = custom ? 'custom' : (s.colors.find(x => x.id === c.color) ? c.color : s.colors[0].id);
  return {
    color, customHex: custom, item: ITEM[c.item] ? c.item : 'tee', zip: !!c.zip, cuff: !!c.cuff,
    font: /^[A-Za-z0-9 ]{1,40}$/.test(c.font || '') ? c.font : 'Manrope',
    runs: (Array.isArray(c.runs) ? c.runs : []).slice(0, 40).map(r => ({ t: str(r && r.t, 40), f: /^[A-Za-z0-9 ]{1,40}$/.test((r && r.f) || '') ? r.f : '', c: /^#[0-9a-f]{6}$/i.test((r && r.c) || '') ? r.c : '' })), tcolor: /^#[0-9a-f]{6}$/i.test(c.tcolor || '') ? c.tcolor : '', kind: c.kind === 'emb' ? 'emb' : 'print', place: c.place === 'back' ? 'back' : 'front',
    size: (s.sizes.includes(c.size) || readySize(c)) ? str(c.size, 8) : '', mode: ['text', 'photo', 'ref', 'design', 'ready'].includes(c.mode) ? c.mode : 'text',
    productId: str(c.productId, 40), productName: str(c.productName, 80), leadTime: str(c.leadTime, 60),
    layers: (Array.isArray(c.layers) ? c.layers : []).slice(0, 12).map(l => ({ side: l && l.side === 'back' ? 'back' : 'front', type: ['text', 'image', 'link'].includes(l && l.type) ? l.type : 'text', t: str(l && l.t, 60) })),
    text: str(c.text, 40), desc: str(c.desc, 600), ref: str(c.ref, 300), designId: str(c.designId, 40),
    scale: num(c.scale, 20, 250, 100), dx: num(c.dx, -60, 60, 0), dy: num(c.dy, -60, 60, 0)
  };
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// ---- загрузка референса по ссылке (Pinterest и др.) ----
const REF_HOSTS = ['pinterest.com', 'pinterest.ru', 'pinterest.co.uk', 'pin.it', 'pinimg.com', 'behance.net', 'imgur.com', 'unsplash.com', 'pexels.com'].concat((process.env.REF_HOSTS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
const hostOk = h => { h = h.toLowerCase(); return REF_HOSTS.some(x => h === x || h.endsWith('.' + x) || (x === 'pinterest.com' && /(^|\.)pinterest\.(?:com|ru|de|fr|es|it|jp|ca|ch|at|nl|se|dk|pt|ie|ph|nz|cl|co\.uk|com\.au|com\.mx|com\.br)$/.test(h))); };
function priv(ip) {
  if (ip.includes(':')) { const l = ip.toLowerCase(), m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(l); if (m) return priv(m[1]); return l === '::1' || l === '::' || /^f[cd]/.test(l) || /^fe[89ab]/.test(l); }
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
}
async function safeFetch(urlStr, hops) {
  const u = new URL(urlStr);
  if (!/^https?:$/.test(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || !hostOk(u.hostname)) throw new Error('host');
  const addrs = await dns.lookup(u.hostname, { all: true });
  if (!addrs.length || addrs.some(a => priv(a.address))) throw new Error('private');
  const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Accept': 'text/html,image/*;q=0.9,*/*;q=0.5', 'Accept-Language': 'en' } });
  if ([301, 302, 303, 307, 308].includes(r.status)) { if ((hops || 0) >= 4) throw new Error('redirects'); return safeFetch(new URL(r.headers.get('location'), u).href, (hops || 0) + 1); }
  return r;
}
async function readLimited(r, max) {
  const chunks = []; let n = 0;
  for await (const c of r.body) { n += c.length; if (n > max) throw new Error('big'); chunks.push(c); }
  return Buffer.concat(chunks);
}
function sniff(b) { if (b[0] === 0x89 && b[1] === 0x50) return 'image/png'; if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg'; if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP') return 'image/webp'; return ''; }
async function refImage(link) {
  let r = await safeFetch(link), buf = await readLimited(r, 6e6), mime = sniff(buf);
  if (!mime) {
    const html = buf.toString('utf8', 0, 1500000);
    const m = /<meta[^>]+(?:property|name)=["']og:image(?::url)?["'][^>]*content=["']([^"']+)["']/i.exec(html) || /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']og:image["']/i.exec(html);
    if (!m) throw new Error('noimage');
    let img = m[1].replace(/&amp;/g, '&').replace(/\/(?:\d+x\d*|\d+x)\//, '/736x/');
    r = await safeFetch(new URL(img, link).href); buf = await readLimited(r, 6e6); mime = sniff(buf);
    if (!mime) throw new Error('noimage');
  }
  return 'data:' + mime + ';base64,' + buf.toString('base64');
}
const refRate = new Map();

const ai = require('./ai.js');
const aiText = (v, n) => str(v, n).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

const ITEM = { tee: 'футболка', polo: 'поло финка', hoodie: 'худи', cap: 'кепка', joggers: 'джоггеры', shorts: 'шорты', sneakers: 'кроссовки' };
// ---- API ----
async function api(req, res, u) {
  const p = u.pathname, m = req.method;
  try {
    if (m === 'GET' && p === '/api/public') return json(res, 200, { settings: db.settings, designs: db.designs.filter(d => d.published !== false), products: db.products, ai: ai.enabled() });

    // ИИ-стилист: три ответа о характере → образ из каталога. Если ИИ недоступен, сайт подберёт образ сам.
    if (m === 'POST' && p === '/api/ai/look') {
      const b = await readJson(req, 8e3);
      const lang = ['ru', 'uz', 'en'].includes(b.lang) ? b.lang : 'ru';
      const answers = (Array.isArray(b.answers) ? b.answers : []).slice(0, 3).map(x => ({ q: aiText(x && x.q, 140), a: aiText(x && x.a, 160) }));
      if (answers.length !== 3 || answers.some(x => !x.q || !x.a)) return json(res, 400, { error: 'invalid' });
      return json(res, 200, await ai.look({ answers, lang, products: db.products, ip: ip(req) }));
    }

    if (m === 'POST' && p === '/api/orders') {
      const k = ip(req), now = Date.now(), r = (rate.get(k) || []).filter(t => now - t < 3600e3);
      if (r.length >= 10) return json(res, 429, { error: 'rate' });
      const b = await readJson(req, 12e6);
      if (b.website) return json(res, 200, { number: 'N-0' }); // ловушка для ботов
      const cu = b.customer || {}, name = str(cu.name, 80).trim(), phone = str(cu.phone, 30).trim();
      if (name.length < 2 || phone.replace(/\D/g, '').length < 7) return json(res, 400, { error: 'invalid' });
      const rawItems = Array.isArray(b.items) && b.items.length ? b.items.slice(0, 12) : [{ config: b.config, preview: b.preview, photo: b.photo, refImage: b.refImage }];
      const items = [];
      for (const it of rawItems) {
        const cfg = cleanConfig(it.config || b.config, db.settings);
        const prev = saveImage(it.preview || b.preview);
        const ph = cfg.mode === 'photo' ? saveImage(it.photo || b.photo) : null;
        const rf = cfg.mode === 'ref' ? saveImage(it.refImage || b.refImage) : null;
        const qty = Math.max(1, Math.min(20, parseInt(it.qty, 10) || 1));
        // у готовой вещи из магазина картинка заказа — фото товара из каталога (чтобы в админке было видно, что именно заказали)
        const prod = cfg.mode === 'ready' && db.products.find(q => q.id === cfg.productId);
        items.push({ config: cfg, preview: prev ? prev.url : (prod && prod.photo) || '', photo: ph ? ph.url : '', refImg: rf ? rf.url : '', qty, price: priceOf(cfg, db.settings, db.designs) });
      }
      if (!items.length) return json(res, 400, { error: 'empty' });
      r.push(now); rate.set(k, r);
      db.counter++;
      // скидка за комплекты: каждая вещь с ценой — по типу (у готовых — по товару в каталоге)
      const units = [];
      items.forEach(x => {
        if (!(x.price > 0)) return;
        const pr = x.config.mode === 'ready' && db.products.find(q => q.id === x.config.productId);
        for (let i = 0; i < x.qty; i++) units.push(pr ? pr.category : x.config.item);
      });
      const bundle = bundleDiscount(units, db.settings);
      const total = Math.max(0, items.reduce((a, x) => a + x.price * x.qty, 0) - bundle.off);
      const first = items[0];
      const o = {
        id: crypto.randomBytes(8).toString('hex'), number: 'N-' + (1000 + db.counter), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        status: 'new', note: '', lang: ['ru', 'uz', 'en'].includes(b.lang) ? b.lang : 'ru',
        leadTime: str(b.leadTime, 120),
        customer: { name, phone, city: str(cu.city, 120), comment: str(cu.comment, 600) },
        items,
        config: first.config, price: total, preview: first.preview, photo: first.photo, refImg: first.refImg, rights: true
      };
      if (bundle.off) { o.discount = bundle.off; o.bundles = bundle.pairs; }
      const acc = currentUser(req); if (acc) o.userId = acc.id; // заказ виден в «Мои заказы»
      db.orders.unshift(o); save();
      return json(res, 200, { number: o.number });
    }

    if (m === 'GET' && p === '/api/ref-image') {
      const k = ip(req), now = Date.now(), r = (refRate.get(k) || []).filter(t => now - t < 3600e3);
      if (r.length >= 20) return json(res, 429, { error: 'rate' });
      r.push(now); refRate.set(k, r);
      try { return json(res, 200, { image: await refImage(str(u.searchParams.get('url'), 500)) }); }
      catch (e) { return json(res, 422, { error: e.message === 'host' ? 'host' : 'fail' }); }
    }

    if (m === 'GET' && p === '/api/track') {
      const n = str(u.searchParams.get('number'), 20).trim().toUpperCase(), ph = str(u.searchParams.get('phone'), 30).replace(/\D/g, '');
      const o = db.orders.find(x => x.number === n && ph.length >= 7 && x.customer.phone.replace(/\D/g, '').endsWith(ph.slice(-7)));
      return o ? json(res, 200, { number: o.number, status: o.status, updatedAt: o.updatedAt }) : json(res, 404, { error: 'not_found' });
    }

    // служебная проверка: где хранятся данные (внешняя база или только файл на сервере) и установлен ли драйвер базы
    if (m === 'GET' && p === '/api/health') return json(res, 200, { ok: true, storage: STORE_INFO.enabled ? 'database' : 'file', restored: !!STORE_INFO.db, pg: HAS_PG, up: Math.round(process.uptime()) });

    // ---- аккаунты ----
    if (m === 'GET' && p === '/api/auth/me') return json(res, 200, { user: pubUser(currentUser(req)) || null, providers: PROVIDERS });

    if (m === 'POST' && p === '/api/auth/register') {
      const k = ip(req), now = Date.now(), r = (regRate.get(k) || []).filter(t => now - t < 3600e3);
      if (r.length >= 6) return json(res, 429, { error: 'rate' });
      const b = await readJson(req, 4000);
      const name = str(b.name, 80).trim(), pw = String(b.password || '');
      if (name.length < 2) return json(res, 400, { error: 'name' });
      const fields = { name };
      if (b.method === 'phone') { fields.phone = normPhone(b.phone); if (!fields.phone) return json(res, 400, { error: 'phone' }); }
      else { fields.email = normEmail(b.email); if (!fields.email) return json(res, 400, { error: 'email' }); }
      if (pw.length < 8 || pw.length > 200) return json(res, 400, { error: 'password' });
      if (db.users.some(x => x.pass && (fields.email ? x.email === fields.email : x.phone === fields.phone))) return json(res, 409, { error: 'exists' });
      fields.pass = await hashPass(pw);
      r.push(now); regRate.set(k, r);
      const u = newUser(fields);
      return json(res, 200, { user: pubUser(u) }, { 'Set-Cookie': userCookie(userToken(u.id), 30 * 86400) });
    }

    if (m === 'POST' && p === '/api/auth/login') {
      if (authLocked(req)) return json(res, 429, { error: 'rate' });
      const b = await readJson(req, 2000), login = str(b.login, 120).trim(), pw = String(b.password || '').slice(0, 200);
      const email = login.includes('@') ? normEmail(login) : '', phone = email ? '' : normPhone(login);
      const u = (email || phone) ? db.users.find(x => x.pass && (email ? x.email === email : x.phone === phone)) : null;
      if (!(await checkPass(pw, u && u.pass)) || !u) { authFail(req); return json(res, 401, { error: 'bad' }); }
      authFails.delete(ip(req));
      return json(res, 200, { user: pubUser(u) }, { 'Set-Cookie': userCookie(userToken(u.id), 30 * 86400) });
    }

    if (m === 'POST' && p === '/api/auth/logout') return json(res, 200, { ok: true }, { 'Set-Cookie': userCookie('', 0) });

    if (m === 'GET' && p === '/api/auth/orders') {
      const u = currentUser(req); if (!u) return json(res, 401, { error: 'auth' });
      return json(res, 200, { orders: db.orders.filter(o => o.userId === u.id).slice(0, 50).map(o => ({
        number: o.number, createdAt: o.createdAt, status: o.status, price: o.price,
        items: (o.items || []).reduce((a, x) => a + (x.qty || 1), 0) || 1, preview: o.preview || ''
      })) });
    }

    // Google: https://developers.google.com/identity/protocols/oauth2/web-server
    if (m === 'GET' && p === '/api/auth/google') {
      if (!PROVIDERS.google) return redirect(res, '/?auth=soon');
      const st = crypto.randomBytes(16).toString('hex');
      const q = new URLSearchParams({ client_id: GOOGLE_ID, redirect_uri: baseUrl(req) + '/api/auth/google/callback', response_type: 'code', scope: 'openid email profile', state: st, prompt: 'select_account' });
      return redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + q, ['oas=' + st + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=600' + (SECURE ? '; Secure' : '')]);
    }
    if (m === 'GET' && p === '/api/auth/google/callback') {
      const st = u.searchParams.get('state') || '', code = u.searchParams.get('code') || '';
      if (!PROVIDERS.google || !code || !st || st !== cookie(req, 'oas')) return redirect(res, '/?auth=fail');
      try {
        const t = await tokenRequest('https://oauth2.googleapis.com/token', { code, client_id: GOOGLE_ID, client_secret: GOOGLE_SECRET, redirect_uri: baseUrl(req) + '/api/auth/google/callback', grant_type: 'authorization_code' });
        if (!t || !t.sub || t.aud !== GOOGLE_ID || !/^(https:\/\/)?accounts\.google\.com$/.test(t.iss || '')) throw new Error('claims');
        return socialLogin(res, 'google', String(t.sub), t.email_verified ? t.email : '', t.name);
      } catch (e) { console.error('google login', e.message); return redirect(res, '/?auth=fail'); }
    }

    if (m === 'POST' && p === '/api/admin/login') {
      const k = ip(req), f = fails.get(k) || { n: 0, until: 0 };
      if (f.until > Date.now()) return json(res, 429, { error: 'locked' });
      const b = await readJson(req, 2000);
      if (crypto.timingSafeEqual(sha(b.password || ''), sha(ADMIN_PASSWORD))) {
        fails.delete(k); const sid = crypto.randomBytes(32).toString('hex'); sessions.set(sid, Date.now() + 7 * 864e5);
        return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=' + sid + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800' + (SECURE ? '; Secure' : '') });
      }
      f.n++; if (f.n >= 5) { f.until = Date.now() + 10 * 60e3; f.n = 0; } fails.set(k, f);
      return json(res, 401, { error: 'bad' });
    }

    if (!p.startsWith('/api/admin/')) return json(res, 404, { error: 'not_found' });
    if (!isAdmin(req)) return json(res, 401, { error: 'auth' });

    if (m === 'POST' && p === '/api/admin/logout') { sessions.delete(cookie(req, 'sid')); return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; Max-Age=0; Path=/' }); }
    if (m === 'GET' && p === '/api/admin/data') return json(res, 200, { settings: db.settings, designs: db.designs, orders: db.orders, products: db.products });

    if (m === 'PUT' && p === '/api/admin/settings') {
      const b = await readJson(req, 1e6), s = db.settings, o = {};
      const bp = b.prices || {}; o.prices = {}; for (const k of ['base', 'print', 'emb', 'custom']) o.prices[k] = num(bp[k], 0, 1e9, 0);
      // цены по прайсу и комплекты в админке не редактируются — сохраняем как есть
      o.prices.items = Object.assign({}, PRICE_LIST, s.prices && s.prices.items); o.bundles = s.bundles || BUNDLES;
      o.colors = (Array.isArray(b.colors) ? b.colors : []).slice(0, 12).filter(c => /^[a-z0-9_-]{1,20}$/.test(c.id) && /^#[0-9a-f]{6}$/i.test(c.hex)).map(c => ({ id: c.id, hex: c.hex, ru: str(c.ru, 40) || c.id, uz: str(c.uz, 40), en: str(c.en, 40) }));
      if (!o.colors.length) return json(res, 400, { error: 'colors' });
      o.sizes = (Array.isArray(b.sizes) ? b.sizes : []).map(x => str(x, 8).trim()).filter(Boolean).slice(0, 12); if (!o.sizes.length) return json(res, 400, { error: 'sizes' });
      const bc = b.contacts || {}; o.contacts = { instagram: str(bc.instagram, 60).replace(/^@/, ''), telegram: str(bc.telegram, 60).replace(/^@/, ''), phone: str(bc.phone, 30) };
      for (const k of ['leadTime', 'payment', 'delivery']) { const x = b[k] || {}; o[k] = { ru: str(x.ru, 600), uz: str(x.uz, 600), en: str(x.en, 600) }; }
      o.tees = {}; const bt = b.tees || {};
      for (const c of o.colors) { o.tees[c.id] = {}; for (const side of ['front', 'back']) { const v = bt[c.id] && bt[c.id][side]; if (typeof v === 'string' && /^\/uploads\/[a-f0-9]+\.(png|jpg|webp)$/.test(v)) o.tees[c.id][side] = v; } }
      const pa = b.printArea || {}; o.printArea = {};
      for (const side of ['front', 'back']) { const a = pa[side] || {}; o.printArea[side] = { x: num(a.x, 0, 90, 30), y: num(a.y, 0, 90, 25), w: num(a.w, 5, 90, 40) }; }
      const urlOk = v => typeof v === 'string' && /^\/uploads\/[a-f0-9]+\.(png|jpg|webp)$/.test(v);
      const bs = b.site || {}, ba = bs.about || {};
      o.site = { hero: urlOk(bs.hero) ? bs.hero : '', lookbook: (Array.isArray(bs.lookbook) ? bs.lookbook : []).filter(urlOk).slice(0, 8), process: (Array.isArray(bs.process) ? bs.process : []).filter(urlOk).slice(0, 4), about: { ru: str(ba.ru, 1500), uz: str(ba.uz, 1500), en: str(ba.en, 1500) } };
      const collect = x => { const set = new Set(); Object.values(x.tees || {}).forEach(t => Object.values(t).forEach(v => set.add(v))); const st = x.site || {}; if (st.hero) set.add(st.hero); (st.lookbook || []).concat(st.process || []).forEach(v => set.add(v)); return set; };
      const used = collect(o); collect(s).forEach(v => { if (!used.has(v)) rmFile(v); });
      db.settings = o; save(); return json(res, 200, { ok: true, settings: o });
    }

    if (m === 'POST' && p === '/api/admin/upload') {
      const b = await readJson(req, 9e6), im = saveImage(b.image);
      return im ? json(res, 200, { url: im.url }) : json(res, 400, { error: 'image' });
    }

    if (m === 'POST' && p === '/api/admin/designs') {
      const b = await readJson(req, 9e6), n = b.name || {};
      if (!str(n.ru, 80).trim()) return json(res, 400, { error: 'name' });
      let d = b.id && db.designs.find(x => x.id === b.id);
      if (!d) { d = { id: crypto.randomBytes(6).toString('hex'), src: '' }; db.designs.push(d); }
      if (b.image) { const im = saveImage(b.image); if (!im) return json(res, 400, { error: 'image' }); rmFile(d.src); d.src = im.url; }
      if (!d.src) { db.designs = db.designs.filter(x => x !== d); return json(res, 400, { error: 'image' }); }
      d.name = { ru: str(n.ru, 80), uz: str(n.uz, 80), en: str(n.en, 80) }; d.extra = num(b.extra, 0, 1e9, 0); d.published = b.published !== false;
      save(); return json(res, 200, { ok: true });
    }
    let mm;
    if (m === 'DELETE' && (mm = /^\/api\/admin\/designs\/([a-f0-9]+)$/.exec(p))) {
      const d = db.designs.find(x => x.id === mm[1]); if (d) { rmFile(d.src); db.designs = db.designs.filter(x => x !== d); save(); } return json(res, 200, { ok: true });
    }
    if (m === 'PATCH' && (mm = /^\/api\/admin\/orders\/([a-f0-9]+)$/.exec(p))) {
      const o = db.orders.find(x => x.id === mm[1]); if (!o) return json(res, 404, { error: 'not_found' });
      const b = await readJson(req, 20000);
      if (['new', 'confirmed', 'sewing', 'printing', 'shipped', 'done', 'cancelled'].includes(b.status)) o.status = b.status;
      if (typeof b.note === 'string') o.note = str(b.note, 2000);
      if (typeof b.leadTime === 'string') o.leadTime = str(b.leadTime, 120);
      if (typeof b.deadline === 'string') o.deadline = str(b.deadline, 40);
      o.updatedAt = new Date().toISOString(); save(); return json(res, 200, { ok: true });
    }
    if (m === 'DELETE' && (mm = /^\/api\/admin\/orders\/([a-f0-9]+)$/.exec(p))) {
      const o = db.orders.find(x => x.id === mm[1]); if (o) { rmFile(o.preview); rmFile(o.photo); rmFile(o.refImg); db.orders = db.orders.filter(x => x !== o); save(); } return json(res, 200, { ok: true });
    }
    if (m === 'POST' && p === '/api/admin/products') {
      const b = await readJson(req, 9e6);
      let prod = b.id ? db.products.find(x => x.id === b.id) : null;
      if (b.image) { const im = saveImage(b.image); if (!im) return json(res, 400, { error: 'image' }); b.photo = im.url; }
      if (b.image2) { const im = saveImage(b.image2); if (!im) return json(res, 400, { error: 'image' }); b.photo2 = im.url; }
      else if (b.noPhoto2) b.photo2 = '';
      if (!prod) { prod = cleanProduct(b, null); db.products.push(prod); }
      else { const merged = cleanProduct(Object.assign({}, prod, b), prod); Object.assign(prod, merged); }
      if (!prod.name.ru) prod.name.ru = 'Norm';
      if (!prod.sizes.length) prod.sizes = prod.category === 'sneakers' ? SHOE_SIZES.slice() : db.settings.sizes.slice(0, 4);
      save(); return json(res, 200, { ok: true, product: prod });
    }
    let pm;
    if (m === 'DELETE' && (pm = /^\/api\/admin\/products\/([a-z0-9]+)$/.exec(p))) {
      db.products = db.products.filter(x => x.id !== pm[1]); save(); return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'not_found' });
  } catch (e) {
    if (e && e.code && e.msg) return json(res, e.code, { error: e.msg });
    console.error(e); return json(res, 500, { error: 'server' });
  }
}

// ---- статика ----
function serveFile(res, file, cache) {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, SEC); return res.end('Not found'); }
    res.writeHead(200, Object.assign({ 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cache }, SEC)); res.end(buf);
  });
}
http.createServer((req, res) => {
  let u; try { u = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); return res.end(); }
  if (u.pathname.startsWith('/api/')) return api(req, res, u);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, SEC); return res.end(); }
  let p; try { p = decodeURIComponent(u.pathname); } catch (e) { res.writeHead(400); return res.end(); }
  if (p.startsWith('/uploads/')) {
    const f = path.join(UP, path.basename(p));
    return serveFile(res, f, 'public, max-age=31536000, immutable');
  }
  if (p === '/' ) p = '/index.html'; else if (p === '/admin' || p === '/admin/') p = '/admin.html';
  const f = path.join(PUB, path.normalize(p));
  if (!f.startsWith(PUB + path.sep)) { res.writeHead(403, SEC); return res.end(); }
  // 3D-модели, библиотеки, принты и текстуры заставки большие и меняются редко (при обновлении меняем ?v=) — кэшируем на неделю
  // rail/ — вырезанные вещи для «Вешалки»: в manifest.json ссылки с ?v=<хэш>, так что новая версия картинки получит новый адрес
  serveFile(res, f, /^\/(models|vendor|prints|space|rail)\//.test(p) && p !== '/rail/manifest.json' ? 'public, max-age=604800' : 'no-cache');
}).listen(PORT, () => console.log('Norm by Azastorm: http://localhost:' + PORT + '  (админка: /admin)'));
