// Philly Pulse events robot: looks for upcoming Russian, Ukrainian and other
// post-Soviet concerts, shows and performances around Philadelphia on Ticketmaster
// and SeatGeek, and saves them to events.json. The app shows them to the owner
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
  const w = why(e.title, e.place); if (!w) return;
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

if (!TM && !SG) console.log('No TM_API_KEY or SEATGEEK_CLIENT_ID secret yet — keeping the old list.');
if (TM) await ticketmaster().catch(e => console.log('Ticketmaster failed', e.message));
if (SG) await seatgeek().catch(e => console.log('SeatGeek failed', e.message));

const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const old = await readFile('events.json', 'utf8').then(JSON.parse).catch(() => ({ items: [] }));
const firstSeen = new Map((old.items || []).map(e => [e.id, e.seen]));
let items = [...found.values()];
if (!items.length && !TM && !SG) items = old.items || []; // keep what we had if there are no keys
const now = new Date().toISOString();
items = items.filter(e => e.date >= today).map(e => ({ ...e, seen: firstSeen.get(e.id) || now })).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 150);
await writeFile('events.json', JSON.stringify({ updated: now, items }, null, 1));
console.log('events.json:', items.length, 'events');
