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
const MAX_NEW = 14;                        // new translations per run (free quota)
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

async function feed(src, url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'PhillyPulseNewsBot/1.0 (+https://phillypulse.app)' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const xml = await r.text();
    return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map(x => {
      const title = clean(tag(x, 'title'));
      const link = clean(tag(x, 'link')) || clean(tag(x, 'guid'));
      const ts = Date.parse(clean(tag(x, 'pubDate')) || clean(tag(x, 'dc:date'))) || 0;
      const sum = cut(clean(tag(x, 'description')), 260);
      return { src, title, link, ts, sum };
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

const out = { updated: new Date().toISOString(), note: 'Auto-translated headlines and short summaries; full articles at the original links.' };
let fresh = 0;
for (const k of ['philly', 'us']) {
  const all = (await Promise.all(FEEDS[k].map(([s, u]) => feed(s, u)))).flat();
  const seen = new Set();
  const items = all.sort((a, b) => b.ts - a.ts).filter(i => !seen.has(i.title) && seen.add(i.title)).slice(0, KEEP[k]);
  out[k] = [];
  for (const i of items) {
    const c = cache.get(i.link);
    if (c) { out[k].push({ ...c, ts: i.ts }); continue; }
    let t = null, s = '';
    if (fresh < MAX_NEW) {
      t = await tr(i.title);
      if (t !== null && i.sum) s = (await tr(i.sum)) ?? '';
      fresh++;
    }
    out[k].push(t ? { t, s: s || '', src: i.src, link: i.link, ts: i.ts, ru: true }
                   : { t: i.title, s: i.sum, src: i.src, link: i.link, ts: i.ts, ru: false });
  }
}
await writeFile('news.json', JSON.stringify(out, null, 1));
console.log('philly', out.philly.length, 'us', out.us.length, 'new translations', fresh, 'chars', used);
