// Share pages for ads: phillypulse.app/p/<uid>.<pid>/ shows the ad's own photo and text in Facebook/WhatsApp/Telegram previews,
// then sends people into the app on that ad. Runs every few minutes from share.yml.
import { mkdir, writeFile, readdir, rm } from 'node:fs/promises';
const SITE = 'https://phillypulse.app';
const FS = 'https://firestore.googleapis.com/v1/projects/phillypulseapp/databases/(default)/documents/';
const KEY = 'AIzaSyBOKr6BqHzfRvTOQzF4a5X5gQAtlnpSBNQ'; // public web key of the app
const val = v => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'mapValue' in v ? obj(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(val) : null;
const obj = f => { const o = {}; for (const k in f || {}) o[k] = val(f[k]); return o };
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const CAT = { job: 'Работа', svc: 'Услуги', sell: 'Продам', free: 'Отдам даром', food: 'Домашняя еда', kids: 'Дети', lost: 'Потерялось / нашлось', ride: 'Подвезу', help: 'Помощь соседям', home: 'Аренда жилья', realty: 'Недвижимость', q: 'Вопрос', tip: 'Совет', news: 'Новость' };
async function list(col) {
  const out = []; let page = '';
  for (let i = 0; i < 20; i++) {
    const r = await fetch(FS + col + '?pageSize=300&key=' + KEY + (page ? '&pageToken=' + page : ''));
    if (!r.ok) { console.log('share: Firestore', col, r.status); return null }
    const j = await r.json();
    for (const d of j.documents || []) out.push({ id: d.name.split('/').pop(), ...obj(d.fields) });
    if (!j.nextPageToken) break; page = j.nextPageToken;
  }
  return out;
}
async function image(id) {
  const r = await fetch(FS + 'postImages/' + encodeURIComponent(id) + '?key=' + KEY);
  if (!r.ok) return null;
  const d = obj((await r.json()).fields); const m = String(d.img || '').match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/);
  return m ? { ext: m[1] === 'jpg' ? 'jpeg' : m[1], buf: Buffer.from(m[2], 'base64') } : null;
}
const users = await list('userPosts').catch(e => { console.log('share: fetch failed', e.message); return null });
if (!users) process.exit(0);
const keep = new Set(), since = Date.now() - 90 * 864e5;
let made = 0;
for (const u of users) {
  const P = (u.posts && typeof u.posts === 'object') ? u.posts : {};
  for (const pid in P) {
    const p = P[pid];
    if (!p || typeof p.text !== 'string' || !p.ts || +p.ts < since) continue;
    const slug = (u.id + '.' + pid).replace(/[^A-Za-z0-9._-]/g, '');
    keep.add(slug);
    const dir = 'pages/p/' + slug;
    await mkdir(dir, { recursive: true });
    let img = SITE + '/pics/og-v2.jpg', w = 1200, h = 630;
    if (p.img) { const im = await image(u.id + '~' + pid); if (im) { const fn = 'photo.' + (im.ext === 'jpeg' ? 'jpg' : im.ext); await writeFile(dir + '/' + fn, im.buf); img = SITE + '/p/' + slug + '/' + fn; w = h = 0 } }
    const lines = p.text.trim().split('\n').filter(Boolean), cat = CAT[p.cat] || 'Объявление';
    const title = (lines[0] || cat).slice(0, 90), desc = (lines.slice(1).join(' ') || (cat + ' · Philly Pulse — объявления Филадельфии. Бесплатно.')).slice(0, 200);
    const app = SITE + '/?p=' + encodeURIComponent(u.id + '~' + pid);
    await writeFile(dir + '/index.html', `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${esc(cat)} | Philly Pulse</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">
<meta property="og:type" content="article"><meta property="og:site_name" content="Philly Pulse"><meta property="og:title" content="${esc(title.toLowerCase().startsWith(cat.toLowerCase().split(' ')[0]) ? title : cat + ': ' + title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}/p/${slug}/"><meta property="og:image" content="${img}">${w ? `<meta property="og:image:width" content="${w}"><meta property="og:image:height" content="${h}">` : ''}<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${app}"><meta http-equiv="refresh" content="0;url=${app}"><script>location.replace(${JSON.stringify(app)})</script></head>
<body style="font-family:system-ui;padding:24px"><p><a href="${app}">Открыть объявление в Philly Pulse</a></p></body></html>`);
    made++;
  }
}
// remove pages of deleted or old ads
try { for (const d of await readdir('pages/p')) if (!keep.has(d)) await rm('pages/p/' + d, { recursive: true, force: true }) } catch (_) {}
console.log('share pages:', made);
