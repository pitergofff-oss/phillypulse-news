// Philly Pulse news robot: collects headlines from open RSS feeds,
// translates title + short summary to Russian, writes news.json.
import { readFile, writeFile } from 'node:fs/promises';

const FEEDS = {
  philly: [
    ['PhillyVoice', 'https://www.phillyvoice.com/feed/'],
    ['WHYY', 'https://whyy.org/feed/'],
    ['Billy Penn', 'https://billypenn.com/feed/'],
  ],
  us: [
    ['NPR', 'https://feeds.npr.org/1001/rss.xml'],
    ['PBS NewsHour', 'https://www.pbs.org/newshour/feeds/rss/headlines'],
  ],
};
const KEEP = { philly: 30, us: 25 };      // items per section
const PER_SOURCE = 12;                     // max items per source
const MAX_AGE = 4 * 24 * 3600e3;           // 4 days
const SKIP = /newscast for|^watch live|^live:|podcast/i;
const EMAIL = process.env.MYMEMORY_EMAIL || '';

const ent = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&apos;|&#039;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const clean = s => ent(ent(s || '')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>', 'i')); return m ? m[1] : ''; };
const cut = (s, n) => s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n) > n * 0.6 ? s.lastIndexOf(' ', n) : n).replace(/[,;:.\s]+$/, '') + '…';

// Picture for a news item: from the RSS item itself, otherwise later from the article's og:image.
const okImg = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '') && !/\.(svg|gif)(\?|$)|pixel|tracking|feedburner|gravatar|1x1/i.test(u) ? u : '';
const attr = (x, re) => { const m = x.match(re); return m ? ent(m[1]) : ''; };
function pickImg(x) {
  return okImg(attr(x, /<media:content[^>]*url=["']([^"']+)["'][^>]*>/i))
    || okImg(attr(x, /<media:thumbnail[^>]*url=["']([^"']+)["']/i))
    || okImg(attr(x, /<enclosure[^>]*url=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["']/i))
    || okImg(attr(x, /<enclosure[^>]*type=["']image[^"']*["'][^>]*url=["']([^"']+)["']/i))
    || okImg(attr(ent(tag(x, 'content:encoded') + tag(x, 'description')), /<img[^>]*src=["']([^"']+)["']/i));
}
async function ogImage(link) {
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 8000);
    const r = await fetch(link, { signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PhillyPulseNewsBot/1.0; +https://phillypulse.app)' } });
    clearTimeout(tm); if (!r.ok) return '';
    const h = (await r.text()).slice(0, 300000);
    return okImg(attr(h, /<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*content=["']([^"']+)["']/i)
      || attr(h, /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i));
  } catch { return ''; }
}

async function feed(src, url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'PhillyPulseNewsBot/1.0 (+https://phillypulse.app)' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const xml = await r.text();
    return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(x => {
      const title = clean(tag(x, 'title'));
      const link = clean(tag(x, 'link')) || clean(tag(x, 'guid'));
      const ts = Date.parse(clean(tag(x, 'pubDate')) || clean(tag(x, 'dc:date'))) || 0;
      const sum = cut(clean(tag(x, 'description')).replace(/💌[^]*?newsletter[^.!]*[.!]\s*/i, '').replace(/(Sign up for|Subscribe to)[^.!]*newsletter[^.!]*[.!]\s*/gi, '').trim(), 260);
      return { src, title, link, ts, sum, img: pickImg(x) };
    }).filter(i => i.title && /^https:\/\//.test(i.link) && !SKIP.test(i.title) && Date.now() - i.ts < MAX_AGE)
      .slice(0, PER_SOURCE);
  } catch (e) { console.log('feed failed', src, e.message); return []; }
}

let used = 0;
async function tr(text) {
  if (!text) return '';
  const u = 'https://api.mymemory.translated.net/get?langpair=en|ru&q=' + encodeURIComponent(text.slice(0, 480)) + (EMAIL ? '&de=' + encodeURIComponent(EMAIL) : '');
  try {
    const r = await fetch(u); const j = await r.json();
    const t = j && j.responseData && j.responseData.translatedText;
    if (!t || j.responseStatus != 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(t)) return null;
    used += text.length; return ent(t);
  } catch { return null; }
}

const old = await readFile('news.json', 'utf8').then(JSON.parse).catch(() => ({}));
const cache = new Map();
for (const k of ['philly', 'us']) for (const i of old[k] || []) if (i.ru) cache.set(i.link, i);

// Free MyMemory quota: ~50,000 chars/day with an email (MYMEMORY_EMAIL), ~5,000 without.
// The robot runs 8 times a day, so each run spends a share of it.
let budget = EMAIL ? 6000 : 600;
const out = { updated: new Date().toISOString(), note: 'Auto-translated headlines and short summaries; full articles at the original links.' };
const sections = {};
for (const k of ['philly', 'us']) {
  const all = (await Promise.all(FEEDS[k].map(([s, u]) => feed(s, u)))).flat();
  const seen = new Set();
  sections[k] = all.sort((a, b) => b.ts - a.ts).filter(i => !seen.has(i.title) && seen.add(i.title)).slice(0, KEEP[k])
    .map(i => { const c = cache.get(i.link); return c ? { ...c, img: c.img || i.img || '', sumDone: c.sumDone ?? (!!c.s || !i.sum), ts: i.ts, _en: i.sum } : { t: i.title, s: i.sum, src: i.src, link: i.link, img: i.img || '', ts: i.ts, ru: false, _en: i.sum, _title: i.title }; });
}
// Pass 1: titles, alternating US / Philly so both sections get translated.
const queue = [];
const L = Math.max(sections.us.length, sections.philly.length);
for (let n = 0; n < L; n++) for (const k of ['us', 'philly']) { const it = sections[k][n]; if (it && !it.ru) queue.push(it); }
let titles = 0, sums = 0;
for (const it of queue) {
  if (budget < it._title.length) break;
  const t = await tr(it._title);
  if (t === null) break;               // quota exhausted or service down: try again next run
  budget -= it._title.length; titles++;
  Object.assign(it, { t, s: '', ru: true, sumDone: false });
}
// Pass 2: short summaries for translated items that don't have one yet (newest first).
const need = [...sections.us, ...sections.philly].filter(it => it.ru && !it.sumDone && it._en).sort((a, b) => b.ts - a.ts);
for (const it of need) {
  if (budget < it._en.length) continue;
  const s = await tr(it._en);
  if (s === null) break;
  budget -= it._en.length; sums++;
  it.s = s; it.sumDone = true;
}
// Pictures: items without one get the article's og:image (once per item, a few in parallel).
const noImg = [...sections.us, ...sections.philly].filter(it => !it.img && !it.imgTried).slice(0, 40);
let pics = 0;
for (let n = 0; n < noImg.length; n += 5) await Promise.all(noImg.slice(n, n + 5).map(async it => { it.img = await ogImage(it.link); it.imgTried = true; if (it.img) pics++; }));
for (const k of ['philly', 'us']) out[k] = sections[k].map(({ _en, _title, ...rest }) => rest);
await writeFile('news.json', JSON.stringify(out, null, 1));
const cnt = k => out[k].filter(i => i.ru).length + '/' + out[k].length;
console.log('translated philly', cnt('philly'), 'us', cnt('us'), '| this run: titles', titles, 'summaries', sums, '| chars', used, '| pictures', [...sections.us, ...sections.philly].filter(i => i.img).length, '(new', pics + ')');
