// Philly Pulse "Важно сегодня" robot: official weather warnings (US National Weather Service)
// and SEPTA service alerts for Northeast Philadelphia routes, translated into Russian.
// Also important notices: City of Philadelphia, Philadelphia schools, IRS, Social Security, federal holidays.
// Writes city.json next to news.json. Runs in the same GitHub Action as the news robot.
import { readFile, writeFile } from 'node:fs/promises';

const EMAIL = process.env.MYMEMORY_EMAIL || '';
const UA = { 'User-Agent': 'PhillyPulse city robot (https://phillypulse.app, ' + (EMAIL || 'contact via site') + ')', 'Accept': 'application/geo+json, application/json' };
const ent = s => String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const strip = s => ent(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cut = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;

async function tr(text) {
  if (!text) return '';
  const u = 'https://api.mymemory.translated.net/get?langpair=en|ru&q=' + encodeURIComponent(text.slice(0, 480)) + (EMAIL ? '&de=' + encodeURIComponent(EMAIL) : '');
  try {
    const r = await fetch(u); const j = await r.json();
    const t = j && j.responseData && j.responseData.translatedText;
    if (!t || j.responseStatus != 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) return null;
    return ent(t);
  } catch { return null; }
}

const old = await readFile('city.json', 'utf8').then(JSON.parse).catch(() => ({}));
const cache = new Map([...(old.weather || []), ...(old.septa || []), ...(old.notices || [])].filter(x => x.key && x.ru).map(x => [x.key, x.ru]));
async function ru(key, en) { if (cache.has(key)) return cache.get(key); const t = await tr(en); if (t) cache.set(key, t); return t || ''; }

// Common warning names, so the most important words are always right even without the translator.
const EVENT_RU = {
  'Winter Storm Warning': 'Предупреждение о сильной метели', 'Winter Storm Watch': 'Возможна сильная метель',
  'Winter Weather Advisory': 'Снег и гололёд', 'Blizzard Warning': 'Буран', 'Ice Storm Warning': 'Ледяной дождь',
  'Extreme Cold Warning': 'Сильный мороз', 'Cold Weather Advisory': 'Мороз', 'Wind Chill Advisory': 'Морозный ветер',
  'Heat Advisory': 'Жара', 'Extreme Heat Warning': 'Сильная жара', 'Excessive Heat Warning': 'Сильная жара',
  'Wind Advisory': 'Сильный ветер', 'High Wind Warning': 'Очень сильный ветер', 'Dense Fog Advisory': 'Густой туман',
  'Flood Warning': 'Наводнение', 'Flood Watch': 'Возможно наводнение', 'Flash Flood Warning': 'Внезапное наводнение',
  'Flood Advisory': 'Подтопления', 'Coastal Flood Advisory': 'Подтопление у реки', 'Severe Thunderstorm Warning': 'Сильная гроза',
  'Severe Thunderstorm Watch': 'Возможна сильная гроза', 'Tornado Warning': 'Торнадо', 'Tornado Watch': 'Возможен торнадо',
  'Air Quality Alert': 'Плохой воздух', 'Special Weather Statement': 'Важное о погоде', 'Freeze Warning': 'Заморозки',
  'Frost Advisory': 'Заморозки', 'Red Flag Warning': 'Опасность пожаров', 'Tropical Storm Warning': 'Тропический шторм', 'Hurricane Warning': 'Ураган'
};

// 1. Weather warnings for Philadelphia (city center and the Northeast)
const weather = [];
const seen = new Set();
for (const pt of ['39.9526,-75.1652', '40.0870,-75.0390']) {
  try {
    const r = await fetch('https://api.weather.gov/alerts/active?point=' + pt, { headers: UA });
    const j = await r.json();
    for (const f of (j.features || [])) {
      const p = f.properties || {};
      if (!p.id || seen.has(p.id) || p.status !== 'Actual' || p.messageType === 'Cancel') continue;
      seen.add(p.id);
      const head = cut(strip(p.headline || p.event), 300);
      weather.push({
        key: 'nws:' + p.id, event: p.event, title: EVENT_RU[p.event] || '',
        ru: await ru('nws:' + p.id, head), en: head,
        severity: p.severity || '', starts: p.onset || p.effective || '', ends: p.ends || p.expires || '',
        link: 'https://forecast.weather.gov/MapClick.php?lat=39.9526&lon=-75.1652'
      });
    }
  } catch (e) { console.log('weather failed', pt, e.message); }
}

// 2. SEPTA alerts — only routes that serve Northeast Philadelphia and its Russian-speaking areas
const NE = new Set(['bus_route_1', 'bus_route_14', 'bus_route_18', 'bus_route_19', 'bus_route_20', 'bus_route_24', 'bus_route_26', 'bus_route_28',
  'bus_route_50', 'bus_route_58', 'bus_route_59', 'bus_route_66', 'bus_route_67', 'bus_route_70', 'bus_route_73', 'bus_route_77', 'bus_route_84', 'bus_route_88',
  'bus_route_R', 'bus_route_J', 'bus_route_K', 'rr_route_wtr', 'rr_route_fxc', 'rr_route_trent', 'rr_route_newark', 'rr_route_wtren', 'rr_route_fox',
  'rr_route_west trenton', 'rr_route_fox chase', 'rr_route_trenton', 'rr_route_tre', 'rr_route_ft', 'rr_route_wt',
  'rr_route_mfl', 'rr_route_l1', 'mfl', 'l1', 'generic']);
const septa = [];
try {
  const r = await fetch('https://www3.septa.org/api/Alerts/get_alert_data.php', { headers: UA });
  const list = await r.json();
  for (const a of (Array.isArray(list) ? list : [])) {
    const id = String(a.route_id || '').toLowerCase();
    const name = String(a.route_name || a.route_id || '').trim();
    const isNE = NE.has(id) || /market.?frankford|\bL1\b|west trenton|fox chase|trenton|roosevelt|bustleton|frankford/i.test(name);
    if (!isNE) continue;
    const msg = strip(a.current_message || a.advisory_message || a.detour_message || '');
    if (!msg || msg.length < 12) continue;
    const en = cut(msg, 300);
    const key = 'septa:' + id + ':' + en.slice(0, 80);
    septa.push({ key, route: name, ru: await ru(key, en), en, updated: a.last_updated || '', link: 'https://www.septa.org/service-alerts/' });
  }
} catch (e) { console.log('septa failed', e.message); }


// 3. Important notices (only items with important words; at most 10 days old)
const notices = [];
const DAY = 864e5, NOW = Date.now();
const HUA = { 'User-Agent': 'Mozilla/5.0 (compatible; PhillyPulse city robot; https://phillypulse.app)', 'Accept': 'text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8' };
async function text(u) { try { const r = await fetch(u, { headers: HUA }); if (!r.ok) { console.log('notice source', r.status, u); return ''; } return await r.text(); } catch (e) { console.log('notice source failed', u, e.message); return ''; } }
function rssItems(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<item[\s\S]*?<\/item>/gi)) {
    const it = m[0], g = t => { const x = it.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>', 'i')); return x ? strip(x[1].replace(/<!\[CDATA\[|\]\]>/g, '')) : ''; };
    out.push({ title: g('title'), link: g('link'), ts: Date.parse(g('pubDate')) || 0 });
  }
  return out;
}
async function addNotice(src, it, maxAge) {
  if (!it.title || !it.ts || NOW - it.ts > (maxAge || 10) * DAY || it.ts > NOW + DAY) return;
  const en = cut(it.title, 220), key = src + ':' + en.slice(0, 90);
  if (notices.some(n => n.key === key)) return;
  notices.push({ key, src, en, ru: await ru(key, en), link: /^https:\/\//.test(it.link || '') ? it.link : '', ts: it.ts });
}
// City of Philadelphia
const PHILA_RE = /snow emergency|code blue|code red|heat health|warming cent|cooling cent|closed|closure|closing|cancel|deadline|new law|ordinance|signs? into law|fee|fine|tax|parking|trash|recycling|sanitation|holiday schedule|detour|street closure|emergency|boil water|ban\b|free\b/i;
for (const u of ['https://www.phila.gov/feed/', 'https://www.phila.gov/the-latest/feed/']) {
  const items = rssItems(await text(u)); if (!items.length) continue;
  for (const it of items) if (PHILA_RE.test(it.title)) await addNotice('phila', it);
  break;
}
// School District of Philadelphia
const SCH_RE = /clos|cancel|dismissal|delay|snow|virtual|weather|important|deadline|registration|selection|calendar|schedule|holiday/i;
for (const it of rssItems(await text('https://www.philasd.org/feed/'))) if (SCH_RE.test(it.title)) await addNotice('school', it);
// IRS: only news for ordinary people
{
  const html = await text('https://www.irs.gov/newsroom/news-releases-for-current-month');
  const IRS_RE = /filing season|refund|deadline|taxpayers|scam|free file|credit|identity|relief.*(pennsylvania|new jersey)|reminder|individual/i;
  for (const m of html.matchAll(/<a[^>]+href="(\/newsroom\/[^"#?]+)"[^>]*>([\s\S]{8,220}?)<\/a>[\s\S]{0,400}?IR-\d{4}-\d+,\s*([A-Z][a-z]{2,4}\.?\s+\d{1,2},\s*\d{4})/g)) {
    const title = strip(m[2]); if (!IRS_RE.test(title) || /exempt organi|diesel|payroll provider|tax professional/i.test(title)) continue;
    await addNotice('irs', { title, link: 'https://www.irs.gov' + m[1], ts: Date.parse(m[3].replace('.', '')) });
  }
}
// Social Security
{
  const html = await text('https://www.ssa.gov/news/en/press/releases/');
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*<\/a>|([A-Z][a-z]+ \d{1,2}, \d{4})\s*<\/[^>]+>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]{8,220}?)<\/a>/g)) {
    const date = m[2] || m[3], link = m[1] || m[4], title = strip(m[5] || '');
    if (!title) continue;
    await addNotice('ssa', { title, link: link.startsWith('http') ? link : 'https://www.ssa.gov' + link, ts: Date.parse(date) }, 21);
  }
}
// Federal holidays: what is closed (from 3 days before to the day itself)
{
  const nth = (y, mo, wd, n) => { const d = new Date(Date.UTC(y, mo, 1)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() + 1); d.setUTCDate(d.getUTCDate() + 7 * (n - 1)); return d; };
  const last = (y, mo, wd) => { const d = new Date(Date.UTC(y, mo + 1, 0)); while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() - 1); return d; };
  const fixed = (y, mo, day) => { const d = new Date(Date.UTC(y, mo, day)); const w = d.getUTCDay(); if (w === 6) d.setUTCDate(d.getUTCDate() - 1); if (w === 0) d.setUTCDate(d.getUTCDate() + 1); return d; };
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const t0 = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
    const H = [[fixed(y, 0, 1), 'Новый год'], [nth(y, 0, 1, 3), 'День Мартина Лютера Кинга'], [nth(y, 1, 1, 3), 'День президентов'], [last(y, 4, 1), 'День памяти (Memorial Day)'],
      [fixed(y, 5, 19), 'Джунтинс (Juneteenth)'], [fixed(y, 6, 4), 'День независимости'], [nth(y, 8, 1, 1), 'День труда (Labor Day)'], [nth(y, 9, 1, 2), 'День Колумба'],
      [fixed(y, 10, 11), 'День ветеранов'], [nth(y, 10, 4, 4), 'День благодарения'], [fixed(y, 11, 25), 'Рождество']];
    for (const [d, name] of H) {
      const diff = (d.getTime() - t0) / DAY; if (diff < 0 || diff > 3) continue;
      const when = diff === 0 ? 'Сегодня' : diff === 1 ? 'Завтра' : d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
      notices.push({ key: 'hol:' + d.toISOString().slice(0, 10), src: 'holiday', en: '', ru: when + ' — ' + name + ': почта, банки и госучреждения закрыты.', link: 'https://www.opm.gov/policy-data-oversight/pay-leave/federal-holidays/', ts: d.getTime() });
    }
  }
}
notices.sort((a, b) => b.ts - a.ts);

const out = { updated: new Date().toISOString(), weather, septa: septa.slice(0, 12), notices: notices.slice(0, 8) };
await writeFile('city.json', JSON.stringify(out, null, 1));
console.log('weather', weather.length, '| septa', septa.length, '| notices', notices.length, notices.map(n => n.src).join(','));
