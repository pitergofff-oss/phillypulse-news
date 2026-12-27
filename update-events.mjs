// Philly Pulse events robot: looks for upcoming Russian, Ukrainian and other
// post-Soviet concerts, shows and performances around Philadelphia on Ticketmaster
// and SeatGeek, plus every Philadelphia event of Event Cartel (eventcartel.com),
// and saves them to events.json. The app shows them to the owner
// as "candidates": the owner decides what to publish.
//
// Free keys (GitHub → Settings → Secrets and variables → Actions → New repository secret):
//   TM_API_KEY          — https://developer-acct.ticketmaster.com (Consumer Key)
//   SEATGEEK_CLIENT_ID  — https://seatgeek.com/account/develop (Client ID)
// Either one is enough; with both the robot finds more.
import { readFile, writeFile } from 'node:fs/promises';

const TM = process.env.TM_API_KEY || '';
const SG = process.env.SEATGEEK_CLIENT_ID || '';
const LAT = 39.9526, LON = -75.1652, MILES = 60;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Artists and groups that perform for Russian / Ukrainian / post-Soviet audiences.
// Add new names here at any time (Latin spelling as on ticket sites).
const ARTISTS = [
  'Maxim Galkin', 'Little Big', 'Leonid & Friends', 'Zemfira', 'Okean Elzy', 'Vakarchuk', 'Jamala', 'Kalush',
  'Go_A', 'Tina Karol', 'Vera Brezhneva', 'Monatik', 'Max Barskih', 'Ani Lorak', 'Dorofeeva', 'Antytila',
  'Boombox', 'DakhaBrakha', 'Onuka', 'Klavdia Petrivna', 'Artem Pivovarov', 'Ziferblat', 'Jerry Heil',
  'Valery Meladze', 'Irina Allegrova', 'Grigory Leps', 'Valeriya', 'Lolita', 'Leningrad', 'Shnurov',
  'Monetochka', 'Noize MC', 'Splean', 'Bi-2', 'Mumiy Troll', 'Grebenshchikov', 'Aquarium', 'DDT', 'Shevchuk',
  'Pelageya', 'Makarevich', 'Mashina Vremeni', 'Mgzavrebi', 'Trio Mandili', 'Iryna Bilyk', 'Irina Bilyk',
  'Ruslan Bely', 'Mikhail Shats', 'Rasul Chabdarov', 'Gennady Khazanov', 'Yan Levinzon', 'Airapetov',
  'Poperechny', 'Urgant', 'Igor Butman', 'Denis Matsuev', 'Daniil Trifonov', 'Evgeny Kissin', 'Netrebko',
  'Kurbasy', 'Bandurist', 'Prometheus Choir', 'Voloshky', 'Virsky', 'Grand Kyiv Ballet', 'Kyiv City Ballet',
  'Moscow Ballet', 'Russian Ballet', 'Ukrainian Ballet', 'National Opera of Ukraine', 'Kommuna Lux',
  'Lyapis', 'Max Korzh', 'Basta', 'Polina Gagarina', 'Dima Bilan', 'Nyusha', 'Zivert', 'Nadezhda Kadysheva',
  'Event Cartel', 'Show One', 'Cherry Orchard Festival', 'Comedy Club', 'KVN', 'Stand Up Club'
];
// Words that point to a Russian/Ukrainian/post-Soviet event when they appear in the title.
const WORDS = ['Russian', 'Ukrainian', 'Ukraine', 'Georgian', 'Armenian', 'Belarus', 'Moldova', 'Kazakh', 'Uzbek', 'Azerbaijan', 'Soviet', 'Odesa', 'Odessa', 'Kyiv'];
// Venues where nearly every ticketed show is for our audience.
const VENUES = ['KleinLife'];
// Titles that look like ours but are not.
const BLOCK = [/russian circles/i, /russian roulette/i, /russian doll/i, /russian river/i, /\bddt\b.*(tribute|rock band) ?$/i];

const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const CYR = /[Ѐ-ӿ]/;
function why(title, venue) {
  const t = norm(title), v = norm(venue);
  if (BLOCK.some(r => r.test(title))) return '';
  if (CYR.test(title)) return 'кириллица в названии';
  for (const n of VENUES) if (v.includes(norm(n))) return 'площадка ' + n;
  for (const a of ARTISTS) { const k = norm(a); if ((' ' + t + ' ').includes(' ' + k + ' ')) return 'артист ' + a; }
  for (const w of WORDS) if ((' ' + t + ' ').includes(' ' + norm(w))) return 'слово ' + w;
  return '';
}
function hood(city, zip, state) {
  city = String(city || '').toLowerCase(); zip = String(zip || '');
  if (state === 'NJ') return 'nj';
  if (/^191(11|14|15|16|24|35|36|49|52|54)/.test(zip)) return 'ne';
  if (/^1910[2-7]/.test(zip)) return 'cc';
  if (/^1914[5-8]/.test(zip)) return 'south';
  if (/^19125/.test(zip)) return 'fishtown';
  if (/philadelphia/.test(city)) return 'cc';
  if (/(doylestown|bensalem|langhorne|newtown|warminster|levittown|bristol|feasterville|southampton|richboro|trevose)/.test(city)) return 'bucks';
  return 'mont';
}

const found = new Map();
function add(e) {
  if (!e.title || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return;
  const w = e.why || why(e.title, e.place); if (!w) return;
  const key = norm(e.title).slice(0, 60) + '|' + e.date;
  if (found.has(key)) { const o = found.get(key); if (!o.link && e.link) o.link = e.link; return; }
  e.why = w;
  let h = 0; for (const c of norm(e.title)) h = (h * 31 + c.codePointAt(0)) >>> 0;
  const slug = norm(e.title).replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-').slice(0, 32).replace(/-+$/, '');
  e.id = 'bot-' + e.date + '-' + (slug ? slug + '-' : '') + h.toString(36);
  found.set(key, e);
}

async function getJson(u) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(u, { headers: { 'User-Agent': 'PhillyPulse events robot (https://phillypulse.app)' } }); if (r.status === 429) { await sleep(1500); continue } if (!r.ok) return null; return await r.json(); }
    catch { await sleep(800) }
  }
  return null;
}

// ---- Ticketmaster Discovery API ----
function tmEvent(x) {
  const v = (x._embedded && x._embedded.venues && x._embedded.venues[0]) || {};
  const addr = [v.name, v.address && v.address.line1, v.city && v.city.name, v.state && v.state.stateCode].filter(Boolean).join(', ');
  const s = (x.dates && x.dates.start) || {};
  return { title: x.name, date: s.localDate || '', time: (s.localTime || '').slice(0, 5), place: addr, link: x.url || '', src: 'Ticketmaster', hood: hood(v.city && v.city.name, v.postalCode, v.state && v.state.stateCode) };
}
async function tmSearch(params) {
  const u = 'https://app.ticketmaster.com/discovery/v2/events.json?apikey=' + TM + '&latlong=' + LAT + ',' + LON + '&radius=' + MILES + '&unit=miles&size=100&sort=date,asc&' + params;
  const j = await getJson(u); await sleep(260); // limit 5 requests a second
  return (j && j._embedded && j._embedded.events) || [];
}
async function ticketmaster() {
  let n = 0;
  for (const k of [...ARTISTS, ...WORDS]) for (const x of await tmSearch('keyword=' + encodeURIComponent(k))) { add(tmEvent(x)); n++ }
  for (const name of VENUES) {
    const j = await getJson('https://app.ticketmaster.com/discovery/v2/venues.json?apikey=' + TM + '&keyword=' + encodeURIComponent(name) + '&stateCode=PA'); await sleep(260);
    for (const v of (j && j._embedded && j._embedded.venues) || []) for (const x of await tmSearch('venueId=' + v.id)) { add(tmEvent(x)); n++ }
  }
  console.log('Ticketmaster: checked', n);
}

// ---- SeatGeek API ----
function sgEvent(x) {
  const v = x.venue || {};
  const [date, time] = String(x.datetime_local || '').split('T');
  return { title: x.title || x.short_title, date: date || '', time: x.time_tbd ? '' : (time || '').slice(0, 5), place: [v.name, v.address, v.city, v.state].filter(Boolean).join(', '), link: x.url || '', src: 'SeatGeek', hood: hood(v.city, v.postal_code, v.state) };
}
async function seatgeek() {
  let n = 0;
  for (const k of [...ARTISTS, ...WORDS, ...VENUES]) {
    const j = await getJson('https://api.seatgeek.com/2/events?client_id=' + SG + '&q=' + encodeURIComponent(k) + '&lat=' + LAT + '&lon=' + LON + '&range=' + MILES + 'mi&per_page=100');
    await sleep(150);
    for (const x of (j && j.events) || []) { add(sgEvent(x)); n++ }
  }
  console.log('SeatGeek: checked', n);
}


// ---- Event Cartel (eventcartel.com): the main promoter of Russian-language shows in Philly ----
// No key needed. Reads the Philadelphia list page, then each event page.
const EC = 'https://eventcartel.com';
const EC_LISTS = ['/events/all-categories/philadelphia/all-dates', '/events/concert/philadelphia/all-dates', '/events/theater/philadelphia/all-dates', '/events/family/philadelphia/all-dates'];
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
const unHtml = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
let ecLog = [];
async function getText(u) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept': 'text/html,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8' } });
      if (r.status === 429) { await sleep(2000); continue }
      const t = await r.text(); ecLog.push(r.status + ' ' + t.length + 'b ' + u.replace(EC, ''));
      return r.ok ? t : '';
    } catch (e) { ecLog.push('ERR ' + e.message + ' ' + u.replace(EC, '')); await sleep(800) }
  }
  return '';
}
export function ecLinks(html) {
  const out = new Set();
  const t = String(html).replace(/\\\//g, '/').replace(/\\u002F/gi, '/');
  for (const m of t.matchAll(/\/events\/[a-z-]+\/[A-Za-z0-9-]+-tickets-\d+/g)) out.add(m[0]);
  return [...out];
}
const VENUE_SLUG = [[/sweeneys-station-saloon/i, "Sweeney's Station Saloon"], [/sweeneys/i, "Sweeney's"], [/kleinlife/i, 'JCC KleinLife'], [/keswick/i, 'Keswick Theatre'], [/union-transfer/i, 'Union Transfer'], [/underground-arts/i, 'Underground Arts'], [/merriam/i, 'Merriam Theater'], [/kimmel/i, 'Kimmel Center'], [/miller-theater/i, 'Miller Theater'], [/fillmore/i, 'The Fillmore Philadelphia'], [/tla|theatre-of-living-arts/i, 'Theatre of Living Arts']];
export function ecParse(html, path) {
  const e = { title: '', date: '', time: '', place: '', zip: '' };
  // 1) JSON-LD Event, if the page has it
  for (const m of String(html).matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      let j = JSON.parse(m[1]); const arr = [].concat(j['@graph'] || j);
      const ev = arr.find(x => x && /Event/.test([].concat(x['@type']).join(' ')));
      if (ev) {
        e.title = unHtml(ev.name);
        const sd = String(ev.startDate || ''); if (/^\d{4}-\d{2}-\d{2}/.test(sd)) { e.date = sd.slice(0, 10); const tm = sd.match(/T(\d{2}:\d{2})/); if (tm && tm[1] !== '00:00') e.time = tm[1]; }
        const loc = [].concat(ev.location || [])[0] || {}; const a = loc.address || {};
        e.place = [loc.name, typeof a === 'string' ? a : [a.streetAddress, a.addressLocality, a.addressRegion].filter(Boolean).join(', ')].filter(Boolean).join(', ');
        e.zip = (typeof a === 'object' && a.postalCode) || '';
      }
    } catch {}
  }
  const text = unHtml(String(html).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '));
  // 2) title from <h1> or og:title
  if (!e.title) {
    const h1 = String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i), og = String(html).match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i);
    e.title = unHtml((h1 && h1[1]) || (og && og[1]) || '');
  }
  e.title = e.title.replace(/\s*[|–-]\s*EventCartel.*$/i, '').replace(/\s+(Concert|Show|Performance|Event)?\s*in Philadelphia(, ?PA)?\s*$/i, '').trim();
  // 3) date like "Dec. 20, 2026 8:00 PM" or "December 20, 2026"
  if (!e.date) {
    const d = text.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d\d)(?:,?\s+(?:at\s+)?(\d{1,2}):(\d{2})\s*([AP]M))?/i);
    if (d) {
      e.date = d[3] + '-' + pad(MON[d[1].toLowerCase()]) + '-' + pad(d[2]);
      if (d[4]) { let h = +d[4] % 12; if (/pm/i.test(d[6])) h += 12; e.time = pad(h) + ':' + d[5]; }
    }
  }
  // 4) place: street address on the page, venue from the link
  if (!e.zip) { const z = (text.match(/,\s*(PA|NJ)\s+(\d{5})/) || String(path).match(/-(?:pa|PA)-(\d{5})/) || [])[2] || (String(path).match(/(19\d{3}|08\d{3})/) || [])[1] || ''; e.zip = z; }
  if (!e.place) {
    const v = VENUE_SLUG.find(([r]) => r.test(path)); const addr = text.match(/\b\d{2,6} (?:[NSEW]\.? )?[A-Z][A-Za-z'-]+(?: [A-Z][A-Za-z'-]+){0,3} (?:Avenue|Ave|Street|St|Road|Rd|Boulevard|Blvd|Pike|Lane|Ln|Drive|Dr|Way|Highway|Hwy|Place|Pl)\.?, [A-Za-z .]{3,30}, (PA|NJ) \d{5}/);
    e.place = [v && v[1], addr && addr[0]].filter(Boolean).join(', ') || 'Philadelphia';
  }
  return e;
}
// Philadelphia events listed in the site map (newest event numbers first).
export function ecFromSitemap(xml) {
  const out = [];
  for (const m of String(xml).matchAll(/<loc>\s*https:\/\/eventcartel\.com(\/events\/[a-z-]+\/[^<\s]*?(?:philadelphia|glenside|bensalem|huntingdon-valley|jenkintown|cherry-hill)[^<\s]*?-tickets-(\d+))\s*<\/loc>/gi)) out.push([m[1], +m[2]]);
  return [...new Map(out).entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
async function eventcartel() {
  const links = new Set();
  for (const l of EC_LISTS) { for (const x of ecLinks(await getText(EC + l))) links.add(x); await sleep(400); }
  const fromList = links.size;
  for (const x of ecFromSitemap(await getText(EC + '/sitemap.xml')).slice(0, 40)) links.add(x);
  let n = 0, ok = 0, past = 0;
  const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  for (const path of [...links].slice(0, 80)) {
    const html = await getText(EC + path); await sleep(350); n++;
    if (!html) continue;
    const e = ecParse(html, path);
    if (!e.title || !e.date) { console.log('Event Cartel: could not read', path); continue; }
    if (e.date < today) { past++; continue; }
    const st = /,\s*NJ\b/.test(e.place) || /^08/.test(e.zip) ? 'NJ' : 'PA';
    add({ title: e.title, date: e.date, time: e.time, place: e.place, link: EC + path, src: 'Event Cartel', hood: hood(/philadelphia/i.test(e.place + path) ? 'philadelphia' : '', e.zip, st), why: 'афиша Event Cartel' });
    ok++;
  }
  console.log('Event Cartel: links from list', fromList, '· all links', links.size, '· pages', n, '· upcoming', ok, '· past', past);
  if (!ok) console.log('Event Cartel answers:\n  ' + ecLog.slice(0, 8).join('\n  '));
}


// ---- Public iCalendar feeds of community organisations (allowed: they publish them for calendars) ----
const ICAL = [['https://www.razomforukraine.org/events.ics', 'Razom for Ukraine']];
const NEAR = /philadelphia|jenkintown|horsham|north wales|glenside|bensalem|huntingdon valley|elkins park|abington|cherry hill|warminster|feasterville|langhorne|,\s*PA\b/i;
export function icalParse(txt) {
  const out = [], un = String(txt || '').replace(/\r?\n[ \t]/g, '');
  for (const b of un.split('BEGIN:VEVENT').slice(1)) {
    const g = k => { const m = b.match(new RegExp('^' + k + '(?:;[^:\\n]*)?:(.*)$', 'm')); return m ? m[1].trim().replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ') : '' };
    const d = g('DTSTART').match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
    if (!d) continue;
    out.push({ title: g('SUMMARY'), date: d[1] + '-' + d[2] + '-' + d[3], time: d[4] ? d[4] + ':' + d[5] : '', place: g('LOCATION'), link: g('URL'), text: g('DESCRIPTION') });
  }
  return out;
}
async function icalFeeds() {
  for (const [u, name] of ICAL) {
    let txt = '';
    try { const r = await fetch(u, { headers: { 'User-Agent': 'PhillyPulse events robot (https://phillypulse.app)' } }); txt = r.ok ? await r.text() : ''; console.log(name + ' iCal:', r.status); } catch (e) { console.log(name + ' iCal failed', e.message) }
    let n = 0;
    for (const e of icalParse(txt)) {
      if (!NEAR.test(e.place + ' ' + e.text.slice(0, 600))) continue;
      const zip = (e.place.match(/\b(0[78]\d{3}|19\d{3})\b/) || [])[1] || '';
      add({ title: e.title, date: e.date, time: e.time, place: e.place || 'Philadelphia', link: /^https:\/\//.test(e.link) ? e.link : '', src: name, hood: hood(/philadelphia/i.test(e.place) ? 'philadelphia' : e.place.split(',')[1] || '', zip, /\bNJ\b/.test(e.place) ? 'NJ' : 'PA'), why: 'календарь ' + name });
      n++;
    }
    console.log(name + ': events near Philadelphia', n);
  }
}

if (!TM && !SG) console.log('No TM_API_KEY or SEATGEEK_CLIENT_ID secret yet — keeping the old list.');
if (TM) await ticketmaster().catch(e => console.log('Ticketmaster failed', e.message));
if (SG) await seatgeek().catch(e => console.log('SeatGeek failed', e.message));
await icalFeeds().catch(e => console.log('iCal feeds failed', e.message));
// Event Cartel closes its site to robots (answers 403), so its shows come from a list
// that Claude prepares by hand: manual-events.json (an array of events). Upload a new one any time.
const manual = await readFile('manual-events.json', 'utf8').then(JSON.parse).catch(() => []);
for (const e of manual) add({ title: e.title, date: e.date, time: e.time || '', place: e.place || '', link: e.link || '', src: e.src || 'вручную', hood: e.hood || 'ne', why: e.why || 'список вручную', ...(e.details ? { details: e.details } : {}), ...(e.price ? { price: e.price } : {}), ...(e.auto ? { auto: true } : {}) });
console.log('manual-events.json:', manual.length, 'events');

const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const old = await readFile('events.json', 'utf8').then(JSON.parse).catch(() => ({ items: [] }));
const firstSeen = new Map((old.items || []).map(e => [e.id, e.seen]));
let items = [...found.values()];
if (!items.length) items = old.items || []; // keep what we had if there are no keys
const now = new Date().toISOString();
items = items.filter(e => e.date >= today).map(e => ({ ...e, seen: firstSeen.get(e.id) || now })).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 150);
await writeFile('events.json', JSON.stringify({ updated: now, items }, null, 1));
console.log('events.json:', items.length, 'events');
