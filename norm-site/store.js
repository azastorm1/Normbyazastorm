'use strict';
// Постоянное хранение данных сайта во внешней базе Postgres (бесплатный Neon), чтобы заказы, аккаунты, правки
// в админке и загруженные фото не пропадали, когда Render стирает сервер (каждое обновление сайта и «засыпание»
// бесплатного тарифа после 15 минут без посетителей).
//
// Включается переменной окружения DATABASE_URL (строка подключения из Neon). Без неё сайт работает как раньше —
// только с файлом data/db.json и папкой data/uploads (так и задумано для компьютера владельца).
//
// Как устроено:
//  - restoreSync() — при запуске, ДО чтения db.json: дочерний процесс (node store.js restore <папка>) скачивает базу
//    и все загруженные фото в папку данных. Если Neon не отвечает — несколько попыток, потом выход с ошибкой
//    (Render перезапустит сервер). Так пустой сервер никогда не затрёт хорошие данные в Neon.
//  - pushDb(json) — после каждого save(): база уходит в Postgres. Одна запись за раз; если пока шла запись база
//    поменялась ещё раз — следом уходит самая свежая версия. При ошибке — повтор через 3 с.
//  - pushFile / removeFile — новое фото в Postgres / удаление.
//  - при остановке сервера (SIGTERM от Render) ждём, пока всё недописанное допишется (до 8 с).
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');

const URL_ = process.env.DATABASE_URL || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SCHEMA = 'CREATE TABLE IF NOT EXISTS norm_kv (k text PRIMARY KEY, v text NOT NULL, at timestamptz NOT NULL DEFAULT now());' +
  'CREATE TABLE IF NOT EXISTS norm_files (name text PRIMARY KEY, data bytea NOT NULL, at timestamptz NOT NULL DEFAULT now());';
const FILE_RE = /^[a-f0-9]+\.(png|jpg|webp)$/;

let pool = null;
function db() {
  if (!pool) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: URL_, max: 1, idleTimeoutMillis: 20000, connectionTimeoutMillis: 20000 });
    pool.on('error', e => console.error('[store] соединение:', e.message));
  }
  return pool;
}

// ---- запуск: скачать базу и фото (в отдельном процессе, чтобы server.js мог дальше читать db.json как обычно) ----
function restoreSync(dataDir) {
  if (!URL_) return { enabled: false };
  try {
    const out = execFileSync(process.execPath, [__filename, 'restore', dataDir], { env: process.env, stdio: ['ignore', 'pipe', 'inherit'], timeout: 120000 });
    const r = JSON.parse(String(out).trim().split('\n').pop());
    console.log('[store] из базы: ' + (r.db ? 'данные сайта' : 'данных ещё нет (первый запуск)') + ', фото: ' + r.files);
    process.on('SIGTERM', () => { flush(8000).finally(() => process.exit(0)); });
    process.on('SIGINT', () => { flush(8000).finally(() => process.exit(0)); });
    return Object.assign({ enabled: true }, r);
  } catch (e) {
    console.error('[store] не удалось получить данные из базы — сервер не запускаем, чтобы не потерять данные:', e.message);
    process.exit(1);
  }
}

async function restore(dataDir) {
  const c = db();
  for (let i = 0; ; i++) { // Neon после простоя просыпается пару секунд
    try { await c.query(SCHEMA); break; } catch (e) { if (i >= 6) throw e; console.error('[store] база не отвечает, ещё попытка:', e.message); await sleep(3000); }
  }
  const up = path.join(dataDir, 'uploads'); fs.mkdirSync(up, { recursive: true });
  const r = await c.query("SELECT v FROM norm_kv WHERE k = 'db'");
  let hasDb = false;
  if (r.rows.length) {
    JSON.parse(r.rows[0].v); // проверка, что это целый JSON
    const f = path.join(dataDir, 'db.json'), t = f + '.tmp';
    fs.writeFileSync(t, r.rows[0].v); fs.renameSync(t, f); hasDb = true;
  }
  const files = await c.query('SELECT name, data FROM norm_files');
  let n = 0;
  for (const row of files.rows) {
    if (!FILE_RE.test(row.name)) continue;
    const f = path.join(up, row.name);
    if (!fs.existsSync(f) || fs.statSync(f).size !== row.data.length) fs.writeFileSync(f, row.data);
    n++;
  }
  await c.end();
  return { db: hasDb, files: n };
}

// ---- запись ----
let pending = null, busy = false;
function pushDb(json) { if (!URL_) return; pending = json; if (!busy) drainDb(); }
async function drainDb() {
  busy = true;
  while (pending !== null) {
    const v = pending; pending = null;
    try {
      await db().query("INSERT INTO norm_kv (k, v, at) VALUES ('db', $1, now()) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, at = now()", [v]);
    } catch (e) {
      console.error('[store] не записалось, повтор через 3 с:', e.message);
      if (pending === null) pending = v;
      await sleep(3000);
    }
  }
  busy = false;
}

const fileQ = []; let fbusy = false;
function pushFile(name, buf) { if (!URL_ || !FILE_RE.test(name)) return; fileQ.push({ name, buf }); if (!fbusy) drainFiles(); }
function removeFile(name) { if (!URL_ || !FILE_RE.test(name)) return; fileQ.push({ name, del: true }); if (!fbusy) drainFiles(); }
async function drainFiles() {
  fbusy = true;
  while (fileQ.length) {
    const j = fileQ[0];
    try {
      if (j.del) await db().query('DELETE FROM norm_files WHERE name = $1', [j.name]);
      else await db().query('INSERT INTO norm_files (name, data, at) VALUES ($1, $2, now()) ON CONFLICT (name) DO UPDATE SET data = EXCLUDED.data, at = now()', [j.name, j.buf]);
      fileQ.shift();
    } catch (e) {
      console.error('[store] фото не записалось, повтор через 3 с:', e.message);
      await sleep(3000);
    }
  }
  fbusy = false;
}

async function flush(ms) {
  const end = Date.now() + ms;
  while ((busy || pending !== null || fbusy || fileQ.length) && Date.now() < end) await sleep(100);
}

module.exports = { enabled: !!URL_, restoreSync, pushDb, pushFile, removeFile, flush };

// node store.js restore <папка данных> — вызывается из restoreSync
if (require.main === module && process.argv[2] === 'restore') {
  restore(path.resolve(process.argv[3]))
    .then(r => { process.stdout.write(JSON.stringify(r) + '\n'); process.exit(0); })
    .catch(e => { console.error('[store] restore:', e.message); process.exit(1); });
}
