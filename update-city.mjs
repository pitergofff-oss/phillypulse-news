// Philly Pulse "Важно сегодня" robot: official weather warnings (US National Weather Service)
// and SEPTA service alerts for Northeast Philadelphia routes, translated into Russian.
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
const cache = new Map([...(old.weather || []), ...(old.septa || [])].filter(x => x.key && x.ru).map(x => [x.key, x.ru]));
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

const out = { updated: new Date().toISOString(), weather, septa: septa.slice(0, 12) };
await writeFile('city.json', JSON.stringify(out, null, 1));
console.log('weather', weather.length, '| septa', septa.length);
