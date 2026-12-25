// Philly Pulse ads robot. Writes ads.json next to news.json.
//
// 1) jobs — vacancies for Russian / Ukrainian speakers around Philadelphia from the
//    Jooble jobs API (made for showing on other sites, with a link back to the job).
//    The app shows them in «Объявления» automatically. Checked once a day,
//    2 requests, because the free key has a limited number of requests.
// 2) candidates — ads from open Russian-language boards (Ad&Life, Bazar.club, RusRek).
//    They are NOT published: the owner sees them in «Я» and publishes only after
//    the author agrees.
//
// Free keys (GitHub → Settings → Secrets and variables → Actions → New repository secret):
//   JOOBLE_KEY — free, request it at https://jooble.org/api/about (comes by email)
import { readFile, writeFile } from 'node:fs/promises';

const JKEY = process.env.JOOBLE_KEY || '';
const EMAIL = process.env.MYMEMORY_EMAIL || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ent = s => String(s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n));
const strip = s => ent(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const cut = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;
const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36) };

const old = await readFile('ads.json', 'utf8').then(JSON.parse).catch(() => ({}));
const now = new Date().toISOString();

async function tr(text) {
  if (!text) return '';
  const u = 'https://api.mymemory.translated.net/get?langpair=en|ru&q=' + encodeURIComponent(text.slice(0, 480)) + (EMAIL ? '&de=' + encodeURIComponent(EMAIL) : '');
  try { const r = await fetch(u); const j = await r.json(); const t = j && j.responseData && j.responseData.translatedText; if (!t || j.responseStatus != 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) return ''; return ent(t) } catch { return '' }
}

// ---------- 1. Jobs from Jooble ----------
function jobHood(place) {
  const a = String(place || '');
  if (/, ?NJ\b|New Jersey/i.test(a)) return 'nj';
  if (/Bensalem|Langhorne|Levittown|Bristol|Doylestown|Warminster|Newtown|Feasterville|Trevose|Southampton/i.test(a)) return 'bucks';
  if (/Jenkintown|Abington|Glenside|Huntingdon Valley|Willow Grove|Horsham|Norristown|King of Prussia|Elkins Park|Cheltenham|Lansdale/i.test(a)) return 'mont';
  if (/Bustleton|Somerton|Northeast|Fox Chase|Rhawnhurst|Mayfair|Holmesburg|Torresdale/i.test(a)) return 'ne';
  return 'cc';
}
async function jooble() {
  // The free key has a limited number of requests (2 per check), so look once a day.
  const last = Date.parse(old.jobsUpdated || 0) || 0;
  if (Date.now() - last < 22 * 3600e3 && Array.isArray(old.jobs)) { console.log('Jooble: checked recently, keeping'); return { jobs: old.jobs, at: old.jobsUpdated } }
  const map = new Map(), oldTr = new Map((old.jobs || []).map(j => [j.id, j.t]));
  for (const keywords of ['russian', 'ukrainian']) {
    let j = null;
    try {
      const r = await fetch('https://jooble.org/api/' + JKEY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keywords, location: 'Philadelphia, PA', radius: '50', page: '1' }) });
      if (r.ok) j = await r.json(); else console.log('Jooble', r.status);
    } catch (e) { console.log('Jooble failed', e.message) }
    await sleep(500);
    for (const x of (j && j.jobs) || []) {
      const all = (x.title || '') + ' ' + (x.snippet || '');
      if (!/russian|ukrainian/i.test(all) || /russian (river|dressing|doll)/i.test(all)) continue;
      const id = 'jb-' + (x.id || hash(x.link));
      if (map.has(id) || !/^https:\/\//.test(x.link || '')) continue;
      const nums = String(x.salary || '').replace(/,/g, '').match(/\d+(\.\d+)?k?/gi) || [];
      const val = n => n ? Math.round(parseFloat(n) * (/k$/i.test(n) ? 1000 : 1)) : 0;
      map.set(id, {
        id, title: strip(x.title), company: strip(x.company), place: strip(x.location), hood: jobHood(x.location),
        desc: cut(strip(x.snippet), 320), min: val(nums[0]), max: val(nums[1] || nums[0]), link: x.link,
        ts: Math.min(Date.parse(x.updated) || Date.now(), Date.now())
      });
    }
  }
  if (!map.size && Array.isArray(old.jobs)) return { jobs: old.jobs, at: old.jobsUpdated };
  const jobs = [...map.values()].sort((a, b) => b.ts - a.ts).slice(0, 60);
  for (const jb of jobs) { jb.t = oldTr.get(jb.id) || await tr(jb.title); await sleep(200) }
  console.log('Jooble: jobs', jobs.length);
  return { jobs, at: now };
}

// ---------- 2. Candidates from Russian-language boards ----------
const SOURCES = [
  { name: 'Ad&Life', url: 'https://adandlife.com/classified.aspx' },
  { name: 'Bazar.club', url: 'https://www.bazar.club/philadelphia' },
  { name: 'RusRek', url: 'https://rusrek.com/mall/philadelphia/' },
  { name: 'RusRek', url: 'https://rusrek.com/mall/job_help_wanted-b381934_0-ru/philadelphia/' },
  { name: 'RusRek', url: 'https://rusrek.com/mall/apartments_housing-b381982_0-ru/philadelphia/' }
];
const PHONE = /(?:\+?1[\s.-]?)?\(?\b(2\d\d|[3-9]\d\d)\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const AD_WORDS = /требу|ваканс|ищем|ищу|сда[юёе]|сдаётся|сдается|рент|комнат|квартир|продам|продаю|отдам|куплю|услуг|ремонт|няня|сиделк|уборк|работ|мастер|перевоз|ремонтир/i;
const BOILER = /на нашем сайте|на сайте|rusrek|bazar|bablogon|сервис объявлений|разместить объявление|доска объявлений|все объявления|подробнее о|cookie|войти|регистрац|©/i;
function cat(t) {
  if (/ищу работу|^работа|работа с |в неделю|требу|ваканс|ищем (сотруд|работ|водит|помощ)|зарплат|\$ ?\d+ ?(\/|в|за) ?час|cdl|дальнобой|водител/i.test(t)) return 'job';
  if (/продаю дом|продам дом|недвижим|риелт|риэлт|realtor|ипотек/i.test(t)) return 'realty';
  if (/сда[юёе]|сдаётся|сдается|рент|комнат|квартир|студи|bdr|спальн|basement/i.test(t)) return 'home';
  if (/продам|продаю|отдам|куплю|в хорошем состоянии/i.test(t)) return 'sell';
  return 'svc';
}
function suspicious(t) {
  return /whatsapp|what'?s app|telegram|телеграм|t\.me\/|\+7|\+380|\+1 ?\(?514|от \$?1[\s,]?500 в неделю|\$ ?5\d ?\/ ?час|ясновид|экстрасенс|гадал/i.test(t);
}
async function board(src) {
  let html = '';
  try {
    const r = await fetch(src.url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PhillyPulse robot; +https://phillypulse.app)', 'Accept-Language': 'ru,en;q=0.8' } });
    if (!r.ok) { console.log(src.name, src.url, r.status); return [] }
    html = await r.text();
  } catch (e) { console.log(src.name, 'failed', e.message); return [] }
  html = html.replace(/<(script|style|noscript|nav|header|footer|svg|form|select)[\s\S]*?<\/\1>/gi, ' ');
  const chunks = html.replace(/<\/(div|p|li|article|section|tr|td|h[1-6]|blockquote)>|<br\s*\/?>\s*<br\s*\/?>/gi, '\n§\n').split('§').map(strip);
  const out = [];
  for (const t of chunks) {
    if (t.length < 40 || t.length > 900 || !/[а-яё]/i.test(t) || BOILER.test(t)) continue;
    const ph = t.match(PHONE);
    if (!ph && !(t.length >= 80 && AD_WORDS.test(t))) continue;
    if (!AD_WORDS.test(t) && !ph) continue;
    out.push({ id: 'b-' + hash(t.toLowerCase().replace(/[^а-яёa-z0-9]/g, '').slice(0, 200)), text: t, tel: ph ? ph[0].trim() : '', src: src.name, url: src.url, cat: cat(t), sus: suspicious(t) });
  }
  console.log(src.name, src.url, 'ads', out.length);
  return out;
}
async function boards() {
  const seen = new Map((old.cands || []).map(c => [c.id, c.seen]));
  const map = new Map();
  for (const s of SOURCES) { for (const c of await board(s)) if (!map.has(c.id)) map.set(c.id, c); await sleep(1500) }
  if (!map.size && Array.isArray(old.cands)) return old.cands; // sites unreachable this time — keep the old list
  return [...map.values()].map(c => ({ ...c, seen: seen.get(c.id) || now })).sort((a, b) => b.seen.localeCompare(a.seen)).slice(0, 120);
}

let jobs = old.jobs || [], jobsUpdated = old.jobsUpdated || '';
if (JKEY) { const r = await jooble(); jobs = r.jobs; jobsUpdated = r.at } else console.log('No JOOBLE_KEY secret yet — no vacancies.');
// Vacancies that Claude adds by hand: manual-jobs.json (an array, same fields as Jooble jobs + until, src, note).
const manualJobs = await readFile('manual-jobs.json', 'utf8').then(JSON.parse).catch(() => []);
const todayJ = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
jobs = [...manualJobs.filter(j => !j.until || j.until >= todayJ), ...jobs.filter(j => !String(j.id).startsWith('mj-'))];
console.log('manual-jobs.json:', manualJobs.length);
const cands = await boards();
await writeFile('ads.json', JSON.stringify({ updated: now, jobsUpdated, jobs, cands }, null, 1));
console.log('ads.json: jobs', jobs.length, 'candidates', cands.length);
