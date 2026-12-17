// Philly Pulse Telegram robot: posts what is new in the app to a Telegram channel —
// events, new businesses, ads from people and vacancies — each with a link back to the app.
// At most 6 posts a run (the robot runs every 3 hours), so the channel is never spammed.
//
// Setup (free):
//   1. In Telegram open @BotFather → /newbot → copy the token.
//   2. Create a public channel (e.g. @phillypulse_app) and add the bot as an administrator.
//   3. GitHub → Settings → Secrets and variables → Actions:
//        secret   TG_BOT_TOKEN = the token
//        variable TG_CHANNEL   = @your_channel_name
// The first run only remembers what already exists and posts nothing.
import { readFile, writeFile } from 'node:fs/promises';

const TOKEN = process.env.TG_BOT_TOKEN || '', CHANNEL = process.env.TG_CHANNEL || '';
const SITE = 'https://phillypulse.app';
const FS = 'https://firestore.googleapis.com/v1/projects/phillypulseapp/databases/(default)/documents/';
const KEY = 'AIzaSyBOKr6BqHzfRvTOQzF4a5X5gQAtlnpSBNQ'; // public web key of the app
const MAX = 6;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s };

if (!TOKEN || !CHANNEL) { console.log('No TG_BOT_TOKEN / TG_CHANNEL yet — Telegram robot skipped.'); process.exit(0) }

// Firestore REST values → plain JS
function val(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return +v.integerValue;
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
  if ('mapValue' in v) return obj(v.mapValue.fields);
  return null;
}
const obj = f => { const o = {}; for (const k in f || {}) o[k] = val(f[k]); return o };
async function list(col) {
  const out = []; let page = '';
  for (let i = 0; i < 20; i++) {
    const r = await fetch(FS + col + '?pageSize=300&key=' + KEY + (page ? '&pageToken=' + page : ''));
    if (!r.ok) { console.log('Firestore', col, r.status); break }
    const j = await r.json();
    for (const d of j.documents || []) out.push({ id: d.name.split('/').pop(), ...obj(d.fields) });
    if (!j.nextPageToken) break; page = j.nextPageToken;
  }
  return out;
}

const CAT = { job: '💼 Работа', svc: '🛠 Услуги', sell: '🛍 Продам / отдам', home: '🏠 Аренда жилья', realty: '🏡 Недвижимость' };
const HOOD = { ne: 'Northeast', cc: 'Center City', south: 'South Philly', fishtown: 'Fishtown', mont: 'Montgomery County', bucks: 'Bucks County', nj: 'New Jersey' };
const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const ruDate = d => { const [y, m, dd] = String(d).split('-').map(Number); return dd + ' ' + ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'][m - 1] };

const items = [];
for (const e of await list('events')) {
  if (!e.title || !e.date || e.date < today) continue;
  const body = '<b>' + esc(e.title) + '</b>\n📅 ' + ruDate(e.date) + (e.time ? ', ' + esc(e.time) : '') + (e.place ? '\n📍 ' + esc(e.place) : '') + (e.details ? '\n\n' + esc(cut(e.details, 400)) : '');
  const url = SITE + '/?e=' + encodeURIComponent(e.id);
  // Every upcoming event is announced once (key "evp:", so events from before the robot started are announced too) …
  items.push({ id: 'evp:' + e.id, ts: Date.parse(e.date) - 30 * 864e5, ev: 1, text: '🎭 ' + body, url, btn: 'Подробнее в Philly Pulse' });
  // … and reminded once more 1–2 days before it happens.
  const days = (Date.parse(e.date) - Date.parse(today)) / 864e5;
  if (days >= 0 && days <= 2) items.push({ id: 'evsoon:' + e.id, ts: Date.parse(e.date) - 864e5, ev: 1, text: (days < 1 ? '⏰ <b>Сегодня!</b>\n' : days < 2 ? '⏰ <b>Завтра!</b>\n' : '⏰ <b>Послезавтра!</b>\n') + body, url, btn: 'Подробнее в Philly Pulse' });
}
for (const d of await list('deals')) {
  if (!d.store || !d.publishedAt) continue;
  if (d.activeUntil && d.activeUntil < Date.now()) continue;
  items.push({
    id: 'biz:' + d.id, ts: +d.publishedAt,
    text: '🏪 <b>Новый бизнес в справочнике: ' + esc(d.store) + '</b>' + (d.activity ? '\n' + esc(d.activity) : '') + (d.title ? '\n\n' + esc(cut(d.title, 200)) : '') + (d.details ? '\n' + esc(cut(d.details, 300)) : '') + (d.address ? '\n📍 ' + esc(d.address) : (HOOD[d.hood] ? '\n📍 ' + HOOD[d.hood] : '')) + (d.phone ? '\n📞 ' + esc(d.phone) : ''),
    url: SITE + '/#deals', btn: 'Все бизнесы в Philly Pulse'
  });
}
for (const u of await list('userPosts')) {
  const P = (u.posts && typeof u.posts === 'object') ? u.posts : u; // posts live in the "posts" map of each user's document
  for (const pid in P) {
    const p = P[pid];
    if (!p || typeof p !== 'object' || typeof p.text !== 'string' || !CAT[p.cat] || !p.ts) continue;
    items.push({
      id: 'post:' + u.id + '~' + pid, ts: +p.ts,
      text: '<b>' + CAT[p.cat] + '</b>' + (HOOD[p.hood] ? ' · ' + HOOD[p.hood] : '') + (p.org ? '\n' + esc(p.org) : '') + '\n\n' + esc(cut(p.text, 600)) + (p.tel ? '\n📞 ' + esc(p.tel) : ''),
      url: SITE + '/?p=' + encodeURIComponent(u.id + '~' + pid), btn: 'Открыть в Philly Pulse'
    });
  }
}
const ads = await readFile('ads.json', 'utf8').then(JSON.parse).catch(() => ({}));
for (const j of ads.jobs || []) {
  items.push({
    id: 'job:' + j.id, ts: +j.ts || Date.now(),
    text: '💼 <b>Вакансия: ' + esc(j.t || j.title) + '</b>' + (j.company ? '\n🏢 ' + esc(j.company) : '') + (j.place ? '\n📍 ' + esc(j.place) : '') + '\nНужен русский или украинский язык.',
    url: SITE + '/?p=' + encodeURIComponent('robot~' + j.id), btn: 'Подробнее в Philly Pulse'
  });
}

const cnt = k => items.filter(i => i.id.startsWith(k)).length;
console.log('Found in the app: events', cnt('evp:'), '· businesses', cnt('biz:'), '· ads from people', cnt('post:'), '· vacancies', cnt('job:'));
const state = await readFile('tg-state.json', 'utf8').then(JSON.parse).catch(() => null);
if (!state) {
  await writeFile('tg-state.json', JSON.stringify({ posted: items.map(i => i.id) }));
  console.log('Telegram: first run — remembered', items.length, 'existing items, posted nothing.');
  process.exit(0);
}
const done = new Set(state.posted || []);
// One-time welcome post, pinned at the top of the channel.
const WELCOME = '👋 <b>Philly Pulse — русскоязычная Филадельфия</b>\n\nЗдесь появляется всё новое из приложения Philly Pulse:\n🎭 концерты и события на русском и украинском\n🏪 новые русскоговорящие бизнесы и скидки\n💼 работа и вакансии\n🏠 аренда, услуги, продам / отдам\n\n📲 Приложение бесплатное: phillypulse.app\nРазместить объявление или свой бизнес — тоже бесплатно.\n\nПодписывайтесь и делитесь с друзьями 🙌';
if (!state.welcome) {
  const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: CHANNEL, text: WELCOME, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: [[{ text: '📲 Открыть Philly Pulse', url: SITE }]] } }) }).catch(() => null);
  const j = r && await r.json().catch(() => null);
  if (j && j.ok) {
    state.welcome = j.result.message_id;
    const p = await fetch('https://api.telegram.org/bot' + TOKEN + '/pinChatMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: CHANNEL, message_id: j.result.message_id, disable_notification: true }) }).then(x => x.json()).catch(() => null);
    console.log('Welcome post sent', p && p.ok ? 'and pinned' : '(could not pin — give the bot the right to pin or edit messages, or pin it by hand)');
  } else console.log('Welcome post failed', j && j.description);
  await sleep(1500);
}
const fresh = items.filter(i => !done.has(i.id) && i.ts > Date.now() - 14 * 864e5).sort((a, b) => a.ts - b.ts);
// mark very old unseen items as done so they never get posted
for (const i of items) if (!done.has(i.id) && i.ts <= Date.now() - 14 * 864e5 && !i.ev) done.add(i.id);
// A reminder that is due replaces a first announcement that has not gone out yet (no double post).
for (const i of items) if (i.id.startsWith('evsoon:') && !done.has(i.id)) done.add('evp:' + i.id.slice(7));
const evFresh = items.filter(i => i.ev && !done.has(i.id)).sort((a, b) => a.ts - b.ts);
console.log('Not posted yet:', fresh.length + evFresh.length);
const other = fresh.filter(i => !i.ev);
const all = [...evFresh, ...other];
// Each run: up to 3 events, the rest of the places for ads, businesses and vacancies.
let queue = [...evFresh.slice(0, 3), ...other.slice(0, MAX - Math.min(3, evFresh.length))];
if (queue.length < MAX) queue = [...queue, ...evFresh.slice(3, 3 + MAX - queue.length)];
let sent = 0;
for (const it of queue) {
  const r = await fetch('https://api.telegram.org/bot' + TOKEN + '/sendMessage', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHANNEL, text: it.text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: [[{ text: it.btn, url: it.url }]] } })
  }).catch(e => ({ ok: false, status: e.message }));
  if (r.ok) { done.add(it.id); sent++ } else { console.log('Telegram error', r.status, r.text ? await r.text() : ''); if ([400, 401, 403, 404].includes(r.status)) break }
  await sleep(1500);
}
await writeFile('tg-state.json', JSON.stringify({ posted: [...done].slice(-5000), welcome: state.welcome || 0 }));
console.log('Telegram: posted', sent, 'waiting', Math.max(0, all.length - sent));
