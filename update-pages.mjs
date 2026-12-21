// Philly Pulse pages robot: builds a normal web page for every business in the directory
// and for every kind of business, plus sitemap.xml, so Google can find them
// ("русский стоматолог Филадельфия" → phillypulse.app/biz/...).
// Pages go to the pages/ folder of this repository. GitHub Pages serves them, and
// Netlify shows them under phillypulse.app/biz/ (see _redirects on the site).
import { mkdir, writeFile, rm } from 'node:fs/promises';

const SITE = 'https://phillypulse.app';
const FS = 'https://firestore.googleapis.com/v1/projects/phillypulseapp/databases/(default)/documents/';
const KEY = 'AIzaSyBOKr6BqHzfRvTOQzF4a5X5gQAtlnpSBNQ'; // public web key of the app

function val(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return +v.integerValue;
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return Date.parse(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
  if ('mapValue' in v) { const o = {}; for (const k in v.mapValue.fields || {}) o[k] = val(v.mapValue.fields[k]); return o }
  return null;
}
async function list(col) {
  const out = []; let page = '';
  for (let i = 0; i < 20; i++) {
    const r = await fetch(FS + col + '?pageSize=300&key=' + KEY + (page ? '&pageToken=' + page : ''));
    if (!r.ok) throw new Error('Firestore ' + col + ' ' + r.status);
    const j = await r.json();
    for (const d of j.documents || []) { const o = { id: d.name.split('/').pop() }; for (const k in d.fields || {}) o[k] = val(d.fields[k]); out.push(o) }
    if (!j.nextPageToken) break; page = j.nextPageToken;
  }
  return out;
}

const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' };
const slugify = s => String(s || '').toLowerCase().split('').map(c => TR[c] ?? c).join('').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'biz';
const HOOD = { ne: 'Northeast Philadelphia', cc: 'Center City', south: 'South Philly', fishtown: 'Fishtown', mont: 'Montgomery County', bucks: 'Bucks County', nj: 'New Jersey' };
const actName = a => String(a || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

const CSS = `*{box-sizing:border-box}body{margin:0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111827;background:#f3f5f9}
a{color:#1E5BD8}header{background:#1E5BD8;color:#fff;padding:14px 18px}header a{color:#fff;text-decoration:none;font-weight:800;font-size:19px}
main{max-width:760px;margin:0 auto;padding:18px}.card{background:#fff;border-radius:16px;padding:18px;margin:0 0 14px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
h1{font-size:26px;line-height:1.2;margin:0 0 6px}h2{font-size:18px;margin:0 0 8px}.muted{color:#6b7280;font-size:14px}.row{margin:6px 0}
.btn{display:inline-block;background:#1E5BD8;color:#fff!important;text-decoration:none;font-weight:700;border-radius:12px;padding:12px 18px;margin:6px 8px 0 0}
.btn.g{background:#fff;color:#1E5BD8!important;border:2px solid #1E5BD8}ul.l{list-style:none;padding:0;margin:0}ul.l li{padding:10px 0;border-bottom:1px solid #eef0f4}
ul.l li:last-child{border:0}.tags a{display:inline-block;background:#eef3fd;border-radius:999px;padding:5px 11px;margin:0 6px 8px 0;text-decoration:none;font-size:14px}
footer{max-width:760px;margin:0 auto;padding:6px 18px 30px;font-size:13px;color:#6b7280}`;
const shell = (title, desc, canon, body, ld) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canon}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canon}"><meta property="og:image" content="${SITE}/pics/og-v2.jpg">
<link rel="icon" href="${SITE}/pics/favicon-64.png">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}<style>${CSS}</style></head>
<body><header><a href="${SITE}/">Philly Pulse</a> <span style="opacity:.85;font-size:14px">· русскоязычная Филадельфия</span></header><main>${body}
<div class="card"><h2>Philly Pulse — приложение русскоязычной Филадельфии</h2><p class="muted" style="margin:0 0 6px">Справочник русскоговорящих бизнесов, объявления, работа, события и новости Филадельфии на русском. Бесплатно.</p>
<a class="btn" href="${SITE}/">Открыть приложение</a><a class="btn g" href="${SITE}/biz/">Все бизнесы</a></div></main>
<footer>© Philly Pulse · <a href="${SITE}/">phillypulse.app</a></footer></body></html>`;

const deals = (await list('deals')).filter(d => d.store && !(d.activeUntil && d.activeUntil < Date.now()));
const used = new Set(), byAct = new Map(), urls = [];
for (const d of deals.sort((a, b) => String(a.store).localeCompare(String(b.store), 'ru'))) {
  let s = slugify(d.store); if (used.has(s)) s += '-' + slugify(d.id).slice(-6); used.add(s); d.slug = s;
  const a = actName(d.activity) || 'Другое'; if (!byAct.has(a)) byAct.set(a, []); byAct.get(a).push(d);
}
const actSlug = new Map([...byAct.keys()].map(a => [a, slugify(a)]));

await rm('pages', { recursive: true, force: true });
await mkdir('pages/biz', { recursive: true });

for (const d of deals) {
  const a = actName(d.activity), where = d.address || HOOD[d.hood] || 'Philadelphia';
  const canon = `${SITE}/biz/${d.slug}/`;
  const title = `${d.store}${a ? ' — ' + a : ''} | Philadelphia, по-русски | Philly Pulse`;
  const desc = `${d.store}${a ? ': ' + a.toLowerCase() : ''}. Говорим по-русски. ${where}.${d.phone ? ' Тел. ' + d.phone + '.' : ''} ${d.title || ''}`.slice(0, 300);
  const tel = d.phone ? String(d.phone).replace(/[^0-9+]/g, '') : '';
  const site = /^https?:\/\//.test(d.site || '') ? d.site : (d.site ? 'https://' + d.site : '');
  const ld = { '@context': 'https://schema.org', '@type': 'LocalBusiness', name: d.store, description: [a, d.title, d.details].filter(Boolean).join('. '), url: canon, knowsLanguage: ['ru', 'en'], areaServed: 'Philadelphia, PA' };
  if (d.phone) ld.telephone = d.phone; if (d.address) ld.address = d.address; if (site) ld.sameAs = [site];
  const body = `<div class="card"><p class="muted" style="margin:0 0 4px"><a href="${SITE}/biz/">Бизнесы</a>${a ? ` › <a href="${SITE}/biz/c/${actSlug.get(a)}/">${esc(a)}</a>` : ''}</p>
<h1>${esc(d.store)}</h1>${a ? `<div class="muted">${esc(d.activity)}</div>` : ''}<div class="row">🗣 Говорим по-русски</div>
${d.title ? `<div class="row" style="font-weight:700">${esc(d.title)}</div>` : ''}${d.details ? `<p style="white-space:pre-wrap">${esc(d.details)}</p>` : ''}
<div class="row">📍 ${esc(where)}${d.address ? ` · <a href="https://maps.google.com/?q=${encodeURIComponent(d.address)}" rel="nofollow">карта</a>` : ''}</div>
${d.phone ? `<div class="row">📞 <a href="tel:${esc(tel)}">${esc(d.phone)}</a></div>` : ''}${site ? `<div class="row">🌐 <a href="${esc(site)}" rel="nofollow noopener">${esc(String(d.site).replace(/^https?:\/\//, ''))}</a></div>` : ''}
${d.code ? `<div class="row">🎁 Скидка для пользователей Philly Pulse — код в приложении</div>` : ''}
${tel ? `<a class="btn" href="tel:${esc(tel)}">Позвонить</a>` : ''}<a class="btn g" href="${SITE}/#deals">Смотреть в приложении</a></div>`;
  await mkdir('pages/biz/' + d.slug, { recursive: true });
  await writeFile(`pages/biz/${d.slug}/index.html`, shell(title, desc, canon, body, ld));
  urls.push(canon);
}

for (const [a, ds] of byAct) {
  const s = actSlug.get(a), canon = `${SITE}/biz/c/${s}/`;
  const title = `${a} в Филадельфии — говорят по-русски | Philly Pulse`;
  const body = `<div class="card"><p class="muted" style="margin:0 0 4px"><a href="${SITE}/biz/">Бизнесы</a></p><h1>${esc(a)} — по-русски в Филадельфии</h1>
<p class="muted">Русскоговорящие бизнесы из справочника Philly Pulse: ${ds.length}.</p><ul class="l">${ds.map(d => `<li><a href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b></a><div class="muted">${esc(d.address || HOOD[d.hood] || '')}${d.phone ? ' · ' + esc(d.phone) : ''}</div></li>`).join('')}</ul></div>`;
  await mkdir('pages/biz/c/' + s, { recursive: true });
  await writeFile(`pages/biz/c/${s}/index.html`, shell(title, `${a} в Филадельфии и пригородах, где говорят по-русски: ${ds.slice(0, 5).map(d => d.store).join(', ')}.`, canon, body));
  urls.push(canon);
}

const acts = [...byAct.entries()].sort((x, y) => y[1].length - x[1].length);
await writeFile('pages/biz/index.html', shell('Русскоговорящие бизнесы Филадельфии — справочник | Philly Pulse',
  `Справочник русскоговорящих бизнесов Филадельфии и пригородов: ${deals.length} компаний — врачи, юристы, ремонт, автосервис, красота и другое.`, `${SITE}/biz/`,
  `<div class="card"><h1>Русскоговорящие бизнесы Филадельфии</h1><p class="muted">${deals.length} компаний в справочнике Philly Pulse. Выберите, что ищете:</p>
<div class="tags">${acts.map(([a, ds]) => `<a href="${SITE}/biz/c/${actSlug.get(a)}/">${esc(a)} (${ds.length})</a>`).join('')}</div></div>
<div class="card"><h2>Все компании</h2><ul class="l">${deals.map(d => `<li><a href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b></a><div class="muted">${esc(actName(d.activity))}${d.hood && HOOD[d.hood] ? ' · ' + HOOD[d.hood] : ''}</div></li>`).join('')}</ul></div>`));
urls.unshift(`${SITE}/`, `${SITE}/biz/`);

const day = new Date().toISOString().slice(0, 10);
await writeFile('pages/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${u}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`);
console.log('pages: businesses', deals.length, 'kinds', byAct.size);
