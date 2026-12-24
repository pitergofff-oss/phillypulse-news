// Videos for the app: the owner's picks (picks.json, YouTube ids or links) + the latest videos of the @PhillyPulse channel (public RSS).
import { readFile, writeFile } from 'node:fs/promises';
const CH = 'UCYF_3Vp9d9KrednAx6fHqiw';
const idOf = s => { const m = String(s || '').match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([\w-]{11})/) || String(s || '').match(/^([\w-]{11})$/); return m ? m[1] : ''; };
const dec = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const picks = await readFile('picks.json', 'utf8').then(JSON.parse).catch(() => []);
const old = await readFile('videos.json', 'utf8').then(JSON.parse).catch(() => ({ items: [] }));
let feed = [];
try {
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${CH}`, { headers: { 'User-Agent': 'Mozilla/5.0 PhillyPulseBot' } });
  if (r.ok) {
    const x = await r.text();
    feed = [...x.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(m => {
      const e = m[1], g = re => (e.match(re) || [])[1] || '';
      return { id: g(/<yt:videoId>([^<]+)/), title: dec(g(/<title>([^<]*)/)), date: g(/<published>([^<]+)/).slice(0, 10), views: +g(/views="(\d+)"/) || 0, short: /\/shorts\//.test(g(/<link rel="alternate" href="([^"]+)/)) };
    }).filter(v => v.id);
  } else console.log('videos: feed', r.status);
} catch (e) { console.log('videos: feed failed', e.message); }
const byId = new Map([...(old.items || []), ...feed].map(v => [v.id, v]));
const items = [];
for (const p of picks) { const id = idOf(p.url || p.id || p); if (!id) continue; const v = byId.get(id) || {}; items.push({ id, title: p.title || (v.title ? v.title.replace(/\s*#[^\s#]+/g, '').trim() : ''), date: v.date || '', pin: true }); }
const PHL = /филадельф|філадельф|philly|philadelphia|phillypulse|northeast|bustleton|somerton|septa/i;
const clean = t => t.replace(/\s*#[^\s#]+/g, '').trim();
for (const v of feed) if (PHL.test(v.title) && !items.some(i => i.id === v.id)) items.push({ id: v.id, title: clean(v.title), date: v.date, short: v.short || undefined });
if (!feed.length && old.items) for (const v of old.items) if (!v.pin && !items.some(i => i.id === v.id)) items.push(v);
await writeFile('videos.json', JSON.stringify({ updated: new Date().toISOString(), items: items.slice(0, 24) }));
console.log('videos:', items.length, 'picks', picks.length, 'feed', feed.length);
