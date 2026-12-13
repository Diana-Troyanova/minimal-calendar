const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const webpush = require('web-push');
const { scanSources, toEvents } = require('./monitor.cjs');
const { dueReminders } = require('./scheduler.cjs');
const SITE = 'https://diana-troyanova.github.io/minimal-calendar/';
const ORIGIN = new URL(SITE).origin;
const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const file = path.join(dataDir, 'state.json');
// Fail on corrupt persisted storage rather than silently losing subscriptions or rotating keys.
const db = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {
  keys: webpush.generateVAPIDKeys(), clients: {}, opportunities: {}, checks: [], checkedAt: null,
};
function save() {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(`${file}.tmp`, file);
}
save();
webpush.setVapidDetails(SITE, db.keys.publicKey, db.keys.privateKey);
const fingerprint = value => crypto.createHash('sha256').update(value).digest('hex');
let scanning = false, sending = false;
const rates = new Map();
function assert(condition, message, status = 400) { if (!condition) throw Object.assign(new Error(message), { status }); }
function subscriptionValid(s) {
  try {
    const url = new URL(s.endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname) || /(^|\.)notify\.windows\.com$/.test(url.hostname) || /(^|\.)push\.services\.mozilla\.com$/.test(url.hostname)) &&
      /^[A-Za-z0-9_-]{80,100}$/.test(s.keys.p256dh) && /^[A-Za-z0-9_-]{20,30}$/.test(s.keys.auth);
  } catch { return false; }
}
function sanitizeEvents(events) {
  assert(Array.isArray(events) && events.length <= 500, 'Слишком много событий');
  return events.filter(e => !String(e.id).startsWith('career-2027-')).map(e => {
    assert(typeof e.id === 'string' && e.id.length < 150 && typeof e.title === 'string' && e.title.length <= 300, 'Некорректное событие');
    assert(/^\d{4}-\d{2}-\d{2}$/.test(e.date) && !Number.isNaN(Date.parse(`${e.date}T00:00Z`)), 'Некорректная дата');
    assert(!e.startTime || /^([01]\d|2[0-3]):[0-5]\d$/.test(e.startTime), 'Некорректное время');
    return { id: e.id, title: e.title, date: e.date, allDay: !!e.allDay, startTime: e.startTime || '09:00', repeat: ['daily','weekly','monthly'].includes(e.repeat) ? e.repeat : 'none', reminders: [...new Set((e.reminders || []).filter(m => Number.isInteger(m) && m >= 0 && m <= 43200))].slice(0, 10) };
  });
}
async function push(client, payload) {
  try {
    await webpush.sendNotification(client.subscription, JSON.stringify(payload), { TTL: 3600, timeout: 15000 });
    return true;
  } catch (error) {
    if ([404, 410].includes(error.statusCode)) { client.expired = true; }
    console.error('Push delivery failed:', error.statusCode || 'network');
    return false;
  }
}
async function reminders() {
  if (sending) return;
  sending = true;
  try {
    const now = new Date();
    const publicEvents = Object.values(db.opportunities).flatMap(toEvents);
    for (const [id, client] of Object.entries(db.clients)) {
      if (client.expired) { delete db.clients[id]; continue; }
      const hidden = new Set(client.hidden || []);
      const personal = client.events.filter(e => !e.id.startsWith('auto-'));
      const overrides = new Map(client.events.map(e => [e.id, e]));
      const events = [...personal, ...publicEvents.filter(e => !hidden.has(e.id)).map(e => ({ ...e, reminders: overrides.get(e.id)?.reminders || e.reminders }))];
      for (const item of dueReminders(events, now, client.timeZone)) {
        if (client.delivered[item.key]) continue;
        const ok = await push(client, { title: item.event.title, body: item.minutes ? `Напоминание за ${item.minutes >= 1440 ? `${item.minutes / 1440} дн.` : `${item.minutes} мин.`}` : 'Событие сегодня', tag: item.key, url: SITE });
        if (ok) { client.delivered[item.key] = now.getTime(); save(); }
      }
      client.delivered = Object.fromEntries(Object.entries(client.delivered).filter(([, time]) => now.getTime() - time < 32 * 86400000));
    }
    save();
  } finally { sending = false; }
}
async function scan() {
  if (scanning) return;
  scanning = true;
  try {
    const result = await scanSources();
    const updates = [];
    for (const item of result.opportunities) {
      const previous = db.opportunities[item.id];
      if (!previous || previous.fingerprint !== item.fingerprint) updates.push(item);
      db.opportunities[item.id] = item;
    }
    // Keep entries when an individual source fails; expire past dated opportunities only.
    const today = new Date().toISOString().slice(0, 10);
    for (const [id, item] of Object.entries(db.opportunities)) {
      if (item.dates.length && item.dates.every(d => d.date < today)) delete db.opportunities[id];
    }
    db.checks = result.checks; db.checkedAt = result.checkedAt;
    save();
    for (const client of Object.values(db.clients)) {
      if (client.expired || !updates.length) continue;
      const tag = `updates-${fingerprint(updates.map(i => i.fingerprint).sort().join(','))}`;
      if (client.delivered[tag]) continue;
      if (await push(client, {
        title: `Новые анонсы и изменения: ${updates.length}`,
        body: `${updates.slice(0, 3).map(i => i.title).join(', ')}. ${updates.some(item => item.dates.length) ? 'Подтверждённые даты добавлены в календарь.' : 'Анонсы пока без точных дат. Подробности на сайте.'}`, tag, url: SITE,
      })) { client.delivered[tag] = Date.now(); save(); }
    }
  } catch (error) { console.error('Monitor failed:', error.message); }
  finally { scanning = false; }
}
function respond(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
}
async function readJson(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; assert(Buffer.byteLength(raw) < 400000, 'Слишком большой запрос', 413); }
  try { return JSON.parse(raw || '{}'); } catch { throw Object.assign(new Error('Некорректный JSON'), { status: 400 }); }
}
const server = http.createServer(async (req, res) => {
  if (req.headers.origin === ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ORIGIN);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,POST,DELETE,OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/health') return respond(res, 200, { ok: true, checkedAt: db.checkedAt, scanning });
    if (req.method === 'GET' && url.pathname === '/api/config') return respond(res, 200, { publicKey: db.keys.publicKey });
    if (req.method === 'GET' && url.pathname === '/api/feed') {
      return respond(res, 200, { checkedAt: db.checkedAt, nextCheckAt: db.checkedAt && new Date(Date.parse(db.checkedAt) + 6 * 3600000).toISOString(), opportunities: Object.values(db.opportunities), events: Object.values(db.opportunities).flatMap(toEvents), checks: db.checks });
    }
    assert(req.headers.origin === ORIGIN, 'Источник запроса не разрешён', 403);
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    assert(/^[a-f0-9]{64}$/.test(token), 'Требуется ключ устройства', 401);
    const id = fingerprint(token);
    const bucket = Math.floor(Date.now() / 60000);
    const rate = rates.get(id);
    const count = rate?.bucket === bucket ? rate.count + 1 : 1;
    assert(count <= 20, 'Слишком много запросов', 429);
    if (rates.size > 2000) rates.clear();
    rates.set(id, { bucket, count });
    if (url.pathname === '/api/device' && req.method === 'PUT') {
      const body = await readJson(req);
      assert(subscriptionValid(body.subscription), 'Неподдерживаемая push-подписка');
      try { new Intl.DateTimeFormat('en', { timeZone: body.timeZone }); } catch { throw Object.assign(new Error('Некорректный часовой пояс'), { status: 400 }); }
      assert(typeof body.timeZone === 'string', 'Нужен часовой пояс');
      const existing = db.clients[id];
      assert(existing || Object.keys(db.clients).length < 100, 'Достигнут лимит устройств', 429);
      assert(!Object.entries(db.clients).some(([key,c]) => key !== id && c.subscription.endpoint === body.subscription.endpoint), 'Подписка уже привязана к другому ключу', 409);
      db.clients[id] = { subscription: body.subscription, timeZone: body.timeZone, events: sanitizeEvents(body.events || []), hidden: (Array.isArray(body.hidden) ? body.hidden : []).filter(v => typeof v === 'string' && v.length < 150).slice(0, 500), delivered: existing?.delivered || {}, updatedAt: Date.now() };
      save(); return respond(res, 200, { ok: true });
    }
    assert(db.clients[id], 'Устройство не подключено', 404);
    if (url.pathname === '/api/device' && req.method === 'DELETE') { delete db.clients[id]; save(); return respond(res, 200, { ok: true }); }
    if (url.pathname === '/api/test' && req.method === 'POST') {
      const ok = await push(db.clients[id], { title: 'Pulse: фоновые уведомления включены', body: 'Это сообщение доставлено сервером. Вкладку календаря можно закрыть.', tag: 'test', url: SITE });
      return respond(res, ok ? 200 : 502, { ok });
    }
    respond(res, 404, { error: 'Не найдено' });
  } catch (error) { respond(res, error.status || 500, { error: error.status ? error.message : 'Ошибка сервера' }); }
});
if (require.main === module) {
  server.listen(Number(process.env.PORT) || 3000, '0.0.0.0', () => console.log('Pulse server ready'));
  setInterval(reminders, 30000);
  setInterval(scan, 6 * 3600000);
  setTimeout(scan, 1000);
  reminders();
}
module.exports = { server, subscriptionValid, sanitizeEvents };
