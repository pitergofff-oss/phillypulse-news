// Philly Pulse pages robot: builds a normal web page for every business in the directory
// and for every kind of business, plus sitemap.xml, so Google can find them
// ("русский стоматолог Филадельфия" → phillypulse.app/biz/...).
// Pages go to the pages/ folder of this repository. GitHub Pages serves them, and
// Netlify shows them under phillypulse.app/biz/ (see _redirects on the site).
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
const evKey = e => e.date + ':' + String(e.title || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '').replace(/^(концерт|спектакль|шоу)/, '').slice(0, 18);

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
const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', é: 'e', è: 'e', ê: 'e', ë: 'e', á: 'a', à: 'a', â: 'a', ä: 'a', ó: 'o', ò: 'o', ô: 'o', ö: 'o', ú: 'u', ù: 'u', û: 'u', ü: 'u', í: 'i', ï: 'i', ñ: 'n', ç: 'c' };
const slugify = s => String(s || '').toLowerCase().split('').map(c => TR[c] ?? c).join('').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'biz';
const HOOD = { ne: 'Northeast Philadelphia', bustleton: 'Bustleton', somerton: 'Somerton', cc: 'Center City', south: 'South Philly', fishtown: 'Fishtown', mont: 'Montgomery County', bucks: 'Bucks County', nj: 'New Jersey' };
const actName = a => String(a || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

const CSS = `.owner summary{cursor:pointer;font-weight:700;color:#1E5BD8}.owner[open] summary{margin-bottom:8px}*{box-sizing:border-box}body{margin:0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111827;background:#f3f5f9}
a{color:#1E5BD8}header{background:#1E5BD8;color:#fff;padding:14px 18px}header a{color:#fff;text-decoration:none;font-weight:800;font-size:19px}
main{max-width:760px;margin:0 auto;padding:18px}.card{background:#fff;border-radius:16px;padding:18px;margin:0 0 14px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
h1{font-size:26px;line-height:1.2;margin:0 0 6px}h2{font-size:18px;margin:0 0 8px}.muted{color:#6b7280;font-size:14px}.row{margin:6px 0}
.btn{display:inline-block;background:#1E5BD8;color:#fff!important;text-decoration:none;font-weight:700;border-radius:12px;padding:12px 18px;margin:6px 8px 0 0}
.btn.g{background:#fff;color:#1E5BD8!important;border:2px solid #1E5BD8}ul.l{list-style:none;padding:0;margin:0}ul.l li{padding:10px 0;border-bottom:1px solid #eef0f4}
ul.l li:last-child{border:0}.tags a{display:inline-block;background:#eef3fd;border-radius:999px;padding:5px 11px;margin:0 6px 8px 0;text-decoration:none;font-size:14px}
footer{max-width:760px;margin:0 auto;padding:6px 18px 30px;font-size:13px;color:#6b7280}`;
// Same «🇺🇦 UA» switch as in the app: the choice is shared (localStorage on phillypulse.app), Google translates the page
const LANGJS = `<style>.goog-te-banner-frame,iframe.skiptranslate,.skiptranslate>iframe,#goog-gt-tt,.goog-te-balloon-frame{display:none!important}body{top:0!important}.goog-text-highlight{background:none!important;box-shadow:none!important}</style><script>
function ppLang(){var uk=false;try{uk=localStorage.getItem('pp.lang')==='uk';localStorage.setItem('pp.lang',uk?'ru':'uk')}catch(e){}var v=uk?'':'/ru/uk',x=uk?';expires=Thu, 01 Jan 1970 00:00:00 GMT':'',h=location.hostname;document.cookie='googtrans='+v+';path=/'+x;document.cookie='googtrans='+v+';path=/;domain=.'+h.replace(/^www\\./,'')+x;location.reload()}
(function(){var uk=false;try{uk=localStorage.getItem('pp.lang')==='uk'}catch(e){}if(!uk)return;document.addEventListener('DOMContentLoaded',function(){var b=document.getElementById('langbtn');if(b)b.textContent='Рус';[].forEach.call(document.querySelectorAll('[data-uk]'),function(e){e.textContent=e.getAttribute('data-uk')})});
if(!/googtrans=\\/ru\\/uk/.test(document.cookie))document.cookie='googtrans=/ru/uk;path=/';window.googleTranslateElementInit=function(){try{new google.translate.TranslateElement({pageLanguage:'ru',includedLanguages:'uk',autoDisplay:false},'gt')}catch(e){}};
document.addEventListener('DOMContentLoaded',function(){document.querySelectorAll('a[data-u]').forEach(function(a){a.href='https://translate.google.com/translate?sl=en&tl=uk&hl=uk&u='+encodeURIComponent(a.getAttribute('data-u'))})});var s=document.createElement('script');s.src='https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';s.async=true;document.head.appendChild(s)})();</script>`;
const shell = (title, desc, canon, body, ld, og) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canon}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canon}"><meta property="og:image" content="${og || SITE + '/pics/og-v2.jpg'}">${og ? `<meta property="og:type" content="article"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:site_name" content="Philly Pulse"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${og}">` : ''}
<link rel="icon" href="${SITE}/pics/favicon-64.png">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}<style>${CSS}</style></head>
<body><header><a href="${SITE}/">Philly Pulse</a> <span style="opacity:.85;font-size:14px" data-uk="· Филадельфия на родном языке">· русскоязычная Филадельфия</span><button type="button" id="langbtn" class="notranslate" translate="no" onclick="ppLang()" style="float:right;border:1px solid rgba(255,255,255,.6);background:transparent;color:#fff;border-radius:14px;padding:4px 10px;font-weight:700;font-size:13px;cursor:pointer">🇺🇦 UA</button></header><div id="gt" style="display:none"></div>${LANGJS}<main>${body}
<div class="card"><h2 data-uk="Philly Pulse — вся Филадельфия в одном месте">Philly Pulse — приложение русскоязычной Филадельфии</h2><p class="muted" style="margin:0 0 6px" data-uk="Бизнесы, где говорят по-русски и по-украински, объявления, работа, события и новости Филадельфии. Бесплатно.">Справочник русскоговорящих бизнесов, объявления, работа, события и новости Филадельфии на русском. Бесплатно.</p>
<a class="btn" href="${SITE}/">Открыть приложение</a><a class="btn g" href="${SITE}/biz/">Все бизнесы</a><a class="btn g" href="${SITE}/guide/">Полезные гиды</a></div></main>
<footer>© Philly Pulse · <a href="${SITE}/">phillypulse.app</a> · <a href="${SITE}/reklama/">Реклама</a> · <a href="mailto:info@phillypulse.app">info@phillypulse.app</a></footer><script>(function(){try{if(navigator.webdriver||/bot|crawl|spider|slurp|google|bing|yandex|baidu|duckduck|facebookexternalhit|meta-external|headless|lighthouse|preview|python|curl/i.test(navigator.userAgent)||localStorage.getItem('pp.owner'))return;var p=localStorage.getItem('pp.cpid')||localStorage.getItem('pp.pid');if(!p){p='g'+Math.random().toString(36).slice(2,14);localStorage.setItem('pp.pid',p)}var sent=0;function go(){if(sent||document.hidden)return;sent=1;fetch('https://firestore.googleapis.com/v1/projects/phillypulseapp/databases/(default)/documents/presence/'+encodeURIComponent(p)+'?key=AIzaSyBOKr6BqHzfRvTOQzF4a5X5gQAtlnpSBNQ',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:{ts:{integerValue:String(Date.now())}}}),keepalive:true}).catch(function(){})}['pointerdown','touchstart','scroll','keydown','wheel'].forEach(function(e){addEventListener(e,go,{once:true,passive:true,capture:true})});setTimeout(go,8000)}catch(e){}})()</script><script>(function(){var EBP=null,EBN=0;function ebId(u){try{var x=new URL(u,location.href);if(!/(^|\\.)eventbrite\\.[a-z.]+$/.test(x.hostname))return '';var m=x.pathname.match(/^\\/e\\/[^?#]*?(\\d{9,})\\/?$/);return m?m[1]:''}catch(e){return ''}}
function ebLoad(){if(window.EBWidgets)return Promise.resolve();if(EBP)return EBP;EBP=new Promise(function(ok,no){var s=document.createElement('script');s.src='https://www.eventbrite.com/static/widgets/eb_widgets.js';s.async=true;s.onload=function(){window.EBWidgets?ok():no()};s.onerror=no;document.head.appendChild(s);setTimeout(no,6000)});EBP.catch(function(){EBP=null});return EBP}
document.addEventListener('click',function(ev){if(ev.defaultPrevented||ev.button!==0||ev.metaKey||ev.ctrlKey||ev.shiftKey)return;var a=ev.target.closest&&ev.target.closest('a[href]');if(!a)return;var id=ebId(a.href);if(!id)return;ev.preventDefault();var href=a.href,done=false,t=setTimeout(function(){if(!done){done=true;window.open(href,'_blank','noopener')}},6500);
ebLoad().then(function(){if(done)return;var bid='ebtrig'+(++EBN),b=document.createElement('button');b.type='button';b.id=bid;b.style.display='none';document.body.appendChild(b);
window.EBWidgets.createWidget({widgetType:'checkout',eventId:id,modal:true,modalTriggerElementId:bid,onOrderComplete:function(){}});setTimeout(function(){if(done)return;done=true;clearTimeout(t);b.click()},150)}).catch(function(){if(!done){done=true;clearTimeout(t);window.open(href,'_blank','noopener')}})},true)})();</script></body></html>`;

const deals = (await list('deals')).filter(d => d.store && !(d.activeUntil && d.activeUntil < Date.now()));
// Businesses Claude added from banners (site/manual-biz.json) get pages too, even before they are in Firestore.
for (const x of await readFile('site/manual-biz.json', 'utf8').then(JSON.parse).catch(() => [])) {
  const ex0 = x && deals.find(d => d.id === 'pub-' + x.id);
  if (ex0) { for (const k of ['site', 'phone', 'address']) if (!ex0[k] && x[k]) ex0[k] = x[k] }
  const ex = ex0 && ex0.source === 'manual' ? ex0 : null;
  if (ex) Object.assign(ex, { activity: x.activity || ex.activity, details: x.details || ex.details || '', site: ex.site || x.site || '', phone: ex.phone || x.phone || '', address: ex.address || x.address || '', publishedAt: x.added ? Date.parse(x.added) : ex.publishedAt });
  if (x && x.id && x.store && !deals.some(d => d.id === 'pub-' + x.id)) deals.push({ publishedAt: x.added ? Date.parse(x.added) : 0, id: 'pub-' + x.id, store: x.store, activity: x.activity || '', hood: x.hood || 'ne', address: x.address || '', phone: x.phone || '', cat: x.cat || 'shop', site: x.site || '', details: x.details || '', title: '', code: '', unclaimed: true });
}
// Official sites Claude found (site/biz-sites.json): fill in only where a business has none.
{ const BS = await readFile('site/biz-sites.json', 'utf8').then(JSON.parse).catch(() => ({}));
  const P = BS._phones || {}, F = BS._fix || {}, C = new Set(BS._closed || []);
  for (const d of deals) { const u = BS[d.id]; if (typeof u === 'string' && /^https?:\/\//.test(u) && !d.site) d.site = u; if (P[d.id] && !d.phone) d.phone = P[d.id]; if (F[d.id]) Object.assign(d, F[d.id]); }
  for (let i = deals.length - 1; i >= 0; i--) if (C.has(deals[i].id)) deals.splice(i, 1); }
// Partner (affiliate) ticket links from site/affiliates.json (domain -> "ref=CODE" or a template with {url}).
const AFF = await readFile('site/affiliates.json', 'utf8').then(JSON.parse).catch(() => ({}));
const affLink = u => { try { const x = new URL(u), h = x.hostname.replace(/^www\./, ''), k = Object.keys(AFF).find(d => d[0] !== '_' && (h === d || h.endsWith('.' + d))), v = k && String(AFF[k] || '').trim(); if (!v) return u;
  if (v.includes('{url}')) return v.replace('{url}', encodeURIComponent(u)); new URLSearchParams(v).forEach((val, key) => x.searchParams.set(key, val)); return x.toString() } catch { return u } };
const used = new Set(), byAct = new Map(), urls = [];
for (const d of deals.sort((a, b) => String(a.store).localeCompare(String(b.store), 'ru'))) {
  let s = slugify(d.store); if (used.has(s)) s += '-' + slugify(d.id).slice(-6); used.add(s); d.slug = s;
  const a = actName(d.activity) || 'Другое'; if (!byAct.has(a)) byAct.set(a, []); byAct.get(a).push(d);
}
// English names: people search "russian speaking psychotherapy philadelphia" in English
const EQ = { 'Риелтор': 'realtor', 'Ресторан': 'restaurant', 'Семейный врач, терапевт': 'family doctor', 'Гастроном, продуктовый магазин': 'grocery store',
  'Церковь, религиозная община': 'church', 'Синагога, еврейская община': 'synagogue', 'Мечеть, исламский центр': 'mosque', 'Помощь иммигрантам': 'immigrant services', 'Стоматология': 'dentist', 'Психолог, психотерапевт': 'psychologist & psychotherapist', 'Медицинский центр, клиника': 'medical clinic',
  'Гинеколог': 'gynecologist (OB/GYN)', 'Хиропрактик': 'chiropractor', 'Туристическое агентство': 'travel agency', 'Страхование': 'insurance agent',
  'Педиатр': 'pediatrician', 'Окулист и оптика': 'eye doctor & optician', 'Нотариус': 'notary', 'Мастер на час': 'handyman',
  'Дневной центр для взрослых': 'adult day care', 'Банкетный зал': 'banquet hall', 'Аптека': 'pharmacy', 'Адвокат по травмам': 'personal injury lawyer',
  'Физиотерапия': 'physical therapy', 'Уход на дому': 'home care', 'Иммиграционный адвокат': 'immigration lawyer', 'Бухгалтер, налоги': 'accountant & tax preparer',
  'Кардиолог': 'cardiologist', 'Детский сад, присмотр за детьми': 'daycare', 'Автомастерская, ремонт двигателя': 'auto repair', 'Пекарня': 'bakery',
  'Мясной магазин': 'butcher shop', 'Адвокат по банкротству': 'bankruptcy lawyer', 'Подолог': 'podiatrist', 'Дом престарелых, assisted living': 'assisted living',
  'Продажа автомобилей': 'car dealer', 'Спа-салон': 'spa', 'Полы и плитка': 'flooring & tile contractor', 'Кухни и ванные': 'kitchen & bathroom remodeling',
  'Курсы и обучение профессии': 'training courses', 'Дизайн жилых и коммерческих интерьеров': 'interior designer', 'Общественная организация': 'community organization' };
const actSlug = new Map([...byAct.keys()].map(a => [a, slugify(a)]));
const acts0 = [...byAct.entries()].sort((x, y) => y[1].length - x[1].length);

// IndexNow (Bing, Yandex, Seznam, Naver): once a day tell the search engines which pages exist.
// The key file f135a371438efdad5133691f5d804ce8.txt lies in the root of phillypulse.app (site zip).
const INDEXNOW_KEY = 'f135a371438efdad5133691f5d804ce8';
const lastPing = await readFile('pages/indexnow.json', 'utf8').then(JSON.parse).catch(() => ({}));
await rm('pages', { recursive: true, force: true });
await mkdir('pages/biz', { recursive: true });

for (const d of deals) {
  const a = actName(d.activity), where = d.address || HOOD[d.hood] || 'Philadelphia';
  const canon = `${SITE}/biz/${d.slug}/`;
  const title = EQ[a] ? `${d.store} — Russian-speaking ${EQ[a]} in Philadelphia | Philly Pulse` : `${d.store}${a ? ' — ' + a : ''} | Philadelphia, по-русски | Philly Pulse`;
  const desc = `${d.store}${EQ[a] ? ' — Russian-speaking ' + EQ[a] + ' in Philadelphia' : ''}${a ? '. ' + a : ''}. Говорим по-русски. ${where}.${d.phone ? ' Тел. ' + d.phone + '.' : ''} ${d.title || ''}`.slice(0, 300);
  const tel = d.phone ? String(d.phone).replace(/[^0-9+]/g, '') : '';
  const site = /^https?:\/\//.test(d.site || '') ? d.site : (d.site ? 'https://' + d.site : '');
  const ld = { '@context': 'https://schema.org', '@type': 'LocalBusiness', name: d.store, description: [a, d.title, d.details].filter(Boolean).join('. '), url: canon, knowsLanguage: ['ru', 'en'], areaServed: 'Philadelphia, PA' };
  if (d.phone) ld.telephone = d.phone; if (d.address) ld.address = d.address; if (site) ld.sameAs = [site];
  const body = `<div class="card"><p class="muted" style="margin:0 0 4px"><a href="${SITE}/biz/">Бизнесы</a>${a ? ` › <a href="${SITE}/biz/c/${actSlug.get(a)}/">${esc(a)}</a>` : ''}</p>
<h1>${esc(d.store)}</h1>${a ? `<div class="muted">${esc(d.activity)}${EQ[a] ? ` · <span lang="en">Russian-speaking ${esc(EQ[a])}</span>` : ''}</div>` : ''}<div class="row">🗣 Говорим по-русски</div>
${d.title ? `<div class="row" style="font-weight:700">${esc(d.title)}</div>` : ''}${d.details ? `<p style="white-space:pre-wrap">${esc(d.details)}</p>` : ''}
<div class="row">📍 ${esc(where)}${d.address ? ` · <a href="https://maps.google.com/?q=${encodeURIComponent(d.address)}" rel="nofollow">карта</a>` : ''}</div>
${d.phone ? `<div class="row">📞 <a href="tel:${esc(tel)}">${esc(d.phone)}</a></div>` : ''}${site ? `<div class="row">🌐 <a href="${esc(site)}" rel="nofollow noopener">${esc(String(d.site).replace(/^https?:\/\//, ''))}</a></div>` : ''}
${d.code ? `<div class="row">🎁 Скидка для пользователей Philly Pulse — код в приложении</div>` : ''}
${tel ? `<a class="btn" href="tel:${esc(tel)}">Позвонить</a>` : ''}<a class="btn g" href="${SITE}/#deals">Смотреть в приложении</a></div>
<details class="card owner"><summary>Это ваш бизнес? Значок «Мы в Philly Pulse» для вашего сайта</summary>
<p class="muted">Поставьте значок на свой сайт или в Facebook — клиенты увидят, что вас можно найти в Philly Pulse, а ваша страница поднимется в Google. Бесплатно.</p>
<p><img src="${SITE}/pics/badge-ru.png" alt="Мы в Philly Pulse" width="186" height="56"> <img src="${SITE}/pics/badge-ru-dark.png" alt="Мы в Philly Pulse" width="186" height="56"></p>
<p class="muted" style="margin-bottom:4px">Скопируйте код и вставьте на свой сайт:</p>
<textarea readonly onclick="this.select()" style="width:100%;height:84px;font:13px monospace;border:1px solid #d5deee;border-radius:10px;padding:8px">${esc(`<a href="${canon}?from=badge" target="_blank" rel="noopener"><img src="${SITE}/pics/badge-ru.png" alt="Мы в Philly Pulse" width="186" height="56"></a>`)}</textarea>
<p class="muted">Ссылка для Facebook и Instagram: <a href="${canon}">${canon}</a></p></details>`;
  await mkdir('pages/biz/' + d.slug, { recursive: true });
  await writeFile(`pages/biz/${d.slug}/index.html`, shell(title, desc, canon, body, ld));
  urls.push(canon);
}

// Ukrainian pages: Ukrainians search in Ukrainian ("стоматолог Філадельфія"). Native Ukrainian text, no machine translation.
const UQ = { 'Риелтор': 'Ріелтор', 'Ресторан': 'Ресторан', 'Семейный врач, терапевт': 'Сімейний лікар', 'Гастроном, продуктовый магазин': 'Європейський продуктовий магазин',
  'Церковь, религиозная община': 'Церква, релігійна громада', 'Синагога, еврейская община': 'Синагога, єврейська громада', 'Мечеть, исламский центр': 'Мечеть, ісламський центр', 'Помощь иммигрантам': 'Допомога іммігрантам', 'Стоматология': 'Стоматолог', 'Психолог, психотерапевт': 'Психолог', 'Медицинский центр, клиника': 'Медичний центр, клініка',
  'Гинеколог': 'Гінеколог', 'Хиропрактик': 'Хіропрактик', 'Туристическое агентство': 'Туристичне агентство', 'Страхование': 'Страховий агент',
  'Педиатр': 'Педіатр', 'Окулист и оптика': 'Окуліст і оптика', 'Нотариус': 'Нотаріус', 'Мастер на час': 'Майстер на годину',
  'Дневной центр для взрослых': 'Денний центр для літніх людей', 'Банкетный зал': 'Банкетна зала', 'Аптека': 'Аптека', 'Адвокат по травмам': 'Адвокат у справах про травми',
  'Физиотерапия': 'Фізіотерапія', 'Уход на дому': 'Догляд удома (home care)', 'Иммиграционный адвокат': 'Імміграційний адвокат', 'Бухгалтер, налоги': 'Бухгалтер і податки',
  'Кардиолог': 'Кардіолог', 'Детский сад, присмотр за детьми': 'Дитячий садок', 'Автомастерская, ремонт двигателя': 'Автосервіс', 'Пекарня': 'Пекарня',
  'Мясной магазин': "М'ясна крамниця", 'Адвокат по банкротству': 'Адвокат з банкрутства', 'Подолог': 'Подолог', 'Дом престарелых, assisted living': 'Будинок для літніх людей (assisted living)',
  'Продажа автомобилей': 'Продаж автомобілів', 'Спа-салон': 'Спа-салон', 'Полы и плитка': 'Майстри: підлога і плитка', 'Кухни и ванные': 'Майстри: кухні та ванні',
  'Курсы и обучение профессии': 'Курси та навчання професії', 'Дизайн жилых и коммерческих интерьеров': 'Дизайнер інтер\'єрів', 'Общественная организация': 'Громадська організація' };
// How people actually search: "русский стоматолог в Филадельфии". One phrase per kind of business.
const Q = { 'Риелтор': 'Русский риелтор', 'Ресторан': 'Русский ресторан', 'Семейный врач, терапевт': 'Русский врач-терапевт', 'Гастроном, продуктовый магазин': 'Русский магазин',
  'Церковь, религиозная община': 'Русскоязычные и украиноязычные церкви', 'Синагога, еврейская община': 'Русскоязычная синагога', 'Мечеть, исламский центр': 'Мечеть', 'Помощь иммигрантам': 'Помощь иммигрантам на русском', 'Стоматология': 'Русский стоматолог', 'Психолог, психотерапевт': 'Русский психолог', 'Медицинский центр, клиника': 'Русская клиника',
  'Гинеколог': 'Русский гинеколог', 'Хиропрактик': 'Русский хиропрактик', 'Туристическое агентство': 'Русское турагентство', 'Страхование': 'Русский страховой агент',
  'Педиатр': 'Русский педиатр', 'Окулист и оптика': 'Русский окулист', 'Нотариус': 'Русский нотариус', 'Мастер на час': 'Русский мастер на час',
  'Дневной центр для взрослых': 'Русский дневной центр для пожилых', 'Банкетный зал': 'Русский банкетный зал', 'Аптека': 'Русская аптека', 'Адвокат по травмам': 'Русский адвокат по травмам',
  'Физиотерапия': 'Русская физиотерапия', 'Уход на дому': 'Русский уход на дому (home care)', 'Иммиграционный адвокат': 'Русский иммиграционный адвокат', 'Бухгалтер, налоги': 'Русский бухгалтер и налоги',
  'Кардиолог': 'Русский кардиолог', 'Детский сад, присмотр за детьми': 'Русский детский сад', 'Автомастерская, ремонт двигателя': 'Русский автосервис', 'Пекарня': 'Русская пекарня',
  'Мясной магазин': 'Русский мясной магазин', 'Адвокат по банкротству': 'Русский адвокат по банкротству', 'Подолог': 'Русский подолог', 'Дом престарелых, assisted living': 'Русский дом престарелых',
  'Продажа автомобилей': 'Русский автодилер', 'Спа-салон': 'Русский спа-салон', 'Полы и плитка': 'Русские мастера: полы и плитка', 'Кухни и ванные': 'Русские мастера: кухни и ванные',
  'Курсы и обучение профессии': 'Курсы на русском языке', 'Дизайн жилых и коммерческих интерьеров': 'Русский дизайнер интерьеров', 'Общественная организация': 'Русская община' };
for (const [a, ds] of byAct) {
  const s = actSlug.get(a), canon = `${SITE}/biz/c/${s}/`, q = Q[a] || (a + ' по-русски');
  const en = EQ[a];
  const title = en ? `Russian-speaking ${en} in Philadelphia — ${q} | Philly Pulse` : `${q} в Филадельфии — ${ds.length} ${ds.length === 1 ? 'место' : ds.length < 5 ? 'места' : 'мест'}, говорят по-русски | Philly Pulse`;
  const intro = `<p>${esc(q)} в Филадельфии и пригородах — Northeast Philadelphia, Bustleton, Somerton, Bucks и Montgomery County. Здесь собраны места из справочника Philly Pulse, где с вами поговорят по-русски: адреса, телефоны и скидки для наших пользователей.</p>`;
  const others = acts0.filter(([b]) => b !== a).slice(0, 12).map(([b]) => `<a href="${SITE}/biz/c/${actSlug.get(b)}/">${esc(Q[b] || b)}</a>`).join('');
  const ldList = { '@context': 'https://schema.org', '@type': 'ItemList', name: `${q} в Филадельфии`, itemListElement: ds.map((d, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/biz/${d.slug}/`, name: d.store })) };
  const body = `<div class="card"><p class="muted" style="margin:0 0 4px"><a href="${SITE}/biz/">Бизнесы</a></p><h1>${esc(q)} в Филадельфии</h1>${en ? `<p class="muted" lang="en" style="margin:2px 0 6px">Russian-speaking ${esc(en)} in Philadelphia, PA — ${ds.length} ${ds.length === 1 ? 'listing' : 'listings'} with addresses and phone numbers</p>` : ''}
<p class="muted">${esc(a)} · говорят по-русски · ${ds.length} в справочнике Philly Pulse${UQ[a] ? ` · <a href="${SITE}/biz/ua/${s}/" lang="uk">Українською</a>` : ''}</p>${intro}<ul class="l">${ds.map(d => `<li><a href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b></a><div class="muted">${esc(d.address || HOOD[d.hood] || '')}${d.phone ? ' · ' + esc(d.phone) : ''}</div></li>`).join('')}</ul></div>`;
  await mkdir('pages/biz/c/' + s, { recursive: true });
  await writeFile(`pages/biz/c/${s}/index.html`, shell(title, `${en ? `Russian-speaking ${en} in Philadelphia: ${ds.slice(0, 4).map(d => d.store).join(', ')}. ` : ''}${q} в Филадельфии и пригородах — телефоны, адреса, скидки, всё по-русски.`.slice(0, 300), canon, body + `<div class="card"><h2>Ещё по-русски в Филадельфии</h2><div class="tags">${others}</div><p class="muted">Ваш бизнес говорит по-русски? <a href="${SITE}/?from=seo-cat#me">Добавьте его бесплатно</a>.</p></div>`, ldList));
  urls.push(canon);
}

const UHOOD = { 'Northeast Philadelphia': 'Північно-Східна Філадельфія' };
const shellUk = (title, desc, canon, ruUrl, body) => `<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${canon}">
<link rel="alternate" hreflang="uk" href="${canon}">${ruUrl ? `<link rel="alternate" hreflang="ru" href="${ruUrl}">` : ''}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${canon}"><meta property="og:image" content="${SITE}/pics/og-v2.jpg">
<link rel="icon" href="${SITE}/pics/favicon-64.png"><style>${CSS}</style></head>
<body><header><a href="${SITE}/">Philly Pulse</a> <span style="opacity:.85;font-size:14px">· Вся Філадельфія в одному місці</span></header><main>${body}
<div class="card"><h2>Philly Pulse — безкоштовний застосунок</h2><p class="muted" style="margin:0 0 6px">Оголошення, робота, афіша, знижки та довідник бізнесів Філадельфії. Перемикач 🇺🇦 UA — і все українською.</p><a class="btn" href="${SITE}/">Відкрити Philly Pulse</a></div></main>
<footer>Philly Pulse · phillypulse.app · дані з довідника, перевіряйте телефон і адресу перед візитом</footer><script>(function(){try{if(navigator.webdriver||/bot|crawl|spider|slurp|google|bing|yandex|baidu|duckduck|facebookexternalhit|meta-external|headless|lighthouse|preview|python|curl/i.test(navigator.userAgent)||localStorage.getItem('pp.owner'))return;var p=localStorage.getItem('pp.cpid')||localStorage.getItem('pp.pid');if(!p){p='g'+Math.random().toString(36).slice(2,14);localStorage.setItem('pp.pid',p)}var sent=0;function go(){if(sent||document.hidden)return;sent=1;fetch('https://firestore.googleapis.com/v1/projects/phillypulseapp/databases/(default)/documents/presence/'+encodeURIComponent(p)+'?key=AIzaSyBOKr6BqHzfRvTOQzF4a5X5gQAtlnpSBNQ',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fields:{ts:{integerValue:String(Date.now())}}}),keepalive:true}).catch(function(){})}['pointerdown','touchstart','scroll','keydown','wheel'].forEach(function(e){addEventListener(e,go,{once:true,passive:true,capture:true})});setTimeout(go,8000)}catch(e){}})()</script><script>(function(){var EBP=null,EBN=0;function ebId(u){try{var x=new URL(u,location.href);if(!/(^|\\.)eventbrite\\.[a-z.]+$/.test(x.hostname))return '';var m=x.pathname.match(/^\\/e\\/[^?#]*?(\\d{9,})\\/?$/);return m?m[1]:''}catch(e){return ''}}
function ebLoad(){if(window.EBWidgets)return Promise.resolve();if(EBP)return EBP;EBP=new Promise(function(ok,no){var s=document.createElement('script');s.src='https://www.eventbrite.com/static/widgets/eb_widgets.js';s.async=true;s.onload=function(){window.EBWidgets?ok():no()};s.onerror=no;document.head.appendChild(s);setTimeout(no,6000)});EBP.catch(function(){EBP=null});return EBP}
document.addEventListener('click',function(ev){if(ev.defaultPrevented||ev.button!==0||ev.metaKey||ev.ctrlKey||ev.shiftKey)return;var a=ev.target.closest&&ev.target.closest('a[href]');if(!a)return;var id=ebId(a.href);if(!id)return;ev.preventDefault();var href=a.href,done=false,t=setTimeout(function(){if(!done){done=true;window.open(href,'_blank','noopener')}},6500);
ebLoad().then(function(){if(done)return;var bid='ebtrig'+(++EBN),b=document.createElement('button');b.type='button';b.id=bid;b.style.display='none';document.body.appendChild(b);
window.EBWidgets.createWidget({widgetType:'checkout',eventId:id,modal:true,modalTriggerElementId:bid,onOrderComplete:function(){}});setTimeout(function(){if(done)return;done=true;clearTimeout(t);b.click()},150)}).catch(function(){if(!done){done=true;clearTimeout(t);window.open(href,'_blank','noopener')}})},true)})();</script></body></html>`;
const ukActs = [...byAct.entries()].filter(([a]) => UQ[a]).sort((x, y) => y[1].length - x[1].length);
for (const [a, ds] of ukActs) {
  const s = actSlug.get(a), canon = `${SITE}/biz/ua/${s}/`, q = UQ[a];
  const title = `${q} у Філадельфії — без англійської | Philly Pulse`;
  const others = ukActs.filter(([b]) => b !== a).slice(0, 14).map(([b]) => `<a href="${SITE}/biz/ua/${actSlug.get(b)}/">${esc(UQ[b])}</a>`).join('');
  const body = `<div class="card"><p class="muted" style="margin:0 0 4px"><a href="${SITE}/biz/ua/">Бізнеси</a></p><h1>${esc(q)} у Філадельфії</h1>
<p>${esc(q)} у Філадельфії та передмістях — Північно-Східна Філадельфія, Bustleton, Somerton, округи Bucks і Montgomery. Тут зібрано місця з довідника Philly Pulse, де можна обійтися без англійської: адреси, телефони та знижки для наших користувачів.</p>
<ul class="l">${ds.map(d => `<li><a href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b></a><div class="muted">${esc(d.address || UHOOD[HOOD[d.hood]] || HOOD[d.hood] || '')}${d.phone ? ' · ' + esc(d.phone) : ''}</div></li>`).join('')}</ul></div>
<div class="card"><h2>Ще у Філадельфії</h2><div class="tags">${others}</div></div>`;
  await mkdir('pages/biz/ua/' + s, { recursive: true });
  await writeFile(`pages/biz/ua/${s}/index.html`, shellUk(title, `${q} у Філадельфії та передмістях: ${ds.slice(0, 5).map(d => d.store).join(', ')}. Телефони, адреси, знижки — без англійської.`.slice(0, 300), canon, `${SITE}/biz/c/${s}/`, body));
  urls.push(canon);
}
await mkdir('pages/biz/ua', { recursive: true });
await writeFile('pages/biz/ua/index.html', shellUk('Бізнеси Філадельфії без англійської — довідник | Philly Pulse', `Довідник бізнесів Філадельфії та передмість, де можна обійтися без англійської: лікарі, юристи, ремонт, автосервіс і не тільки.`, `${SITE}/biz/ua/`, `${SITE}/biz/`,
  `<div class="card"><h1>Бізнеси Філадельфії без англійської</h1><p class="muted">Оберіть, що шукаєте:</p><div class="tags">${ukActs.map(([a, ds]) => `<a href="${SITE}/biz/ua/${actSlug.get(a)}/">${esc(UQ[a])} (${ds.length})</a>`).join('')}</div></div>`));
urls.push(`${SITE}/biz/ua/`);
console.log('pages: ukrainian', ukActs.length);

const acts = [...byAct.entries()].sort((x, y) => y[1].length - x[1].length);
await writeFile('pages/biz/index.html', shell('Русскоговорящие бизнесы Филадельфии — справочник | Philly Pulse',
  `Справочник русскоговорящих бизнесов Филадельфии и пригородов: ${deals.length} компаний — врачи, юристы, ремонт, автосервис, красота и другое.`, `${SITE}/biz/`,
  `<div class="card"><h1>Русскоговорящие бизнесы Филадельфии</h1><p class="muted">${deals.length} компаний в справочнике Philly Pulse. Выберите, что ищете:</p>
<div class="tags">${acts.map(([a, ds]) => `<a href="${SITE}/biz/c/${actSlug.get(a)}/">${esc(Q[a] || a)} (${ds.length})</a>`).join('')}</div></div>
<div class="card"><h2>Все компании</h2><ul class="l">${deals.map(d => `<li><a href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b></a><div class="muted">${esc(actName(d.activity))}${d.hood && HOOD[d.hood] ? ' · ' + HOOD[d.hood] : ''}</div></li>`).join('')}</ul></div>`));
// Event pages with schema.org Event markup, so events can show in Google's event search
// ("русский концерт Филадельфия", "куда пойти на выходных").
{
  const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const evs = [], seenT = new Set();
  for (const e of await list('events').catch(() => [])) if (e.title && e.date >= today) { seenT.add(evKey(e)); evs.push(e) }
  const ej = await readFile('events.json', 'utf8').then(JSON.parse).catch(() => ({}));
  for (const e of ej.items || []) if (e.title && e.date >= today && !seenT.has(evKey(e))) { seenT.add(evKey(e)); evs.push(e) }
  evs.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  globalThis.EVS = evs;
  const MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const ruD = d => { const [, m, dd] = d.split('-').map(Number); return dd + ' ' + MON[m - 1] };
  const t24 = t => { const m = String(t || '').match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i); if (!m) return ''; let h = +m[1]; if (m[3]) { h = h % 12 + (/pm/i.test(m[3]) ? 12 : 0) } return String(h).padStart(2, '0') + ':' + m[2] };
  const evUsed = new Set(), evLinks = [];
  for (const e of evs.slice(0, 200)) {
    const title = String(e.title).replace(/^[^\p{L}\p{N}«"]+/u, '').trim() || String(e.title);
    let sl = slugify(title).slice(0, 50) + '-' + e.date; if (evUsed.has(sl)) sl += '-' + evUsed.size; evUsed.add(sl);
    const canon = `${SITE}/e/${sl}/`, tm = t24(e.time);
    (globalThis.EVURL ||= new Map()).set(evKey(e), canon);
    const place = String(e.place || '').trim(), [pname, ...paddr] = place.split(',');
    const ld = { '@context': 'https://schema.org', '@type': 'Event', name: title, startDate: e.date + (tm ? 'T' + tm + ':00-05:00' : ''), eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', inLanguage: 'ru',
      location: { '@type': 'Place', name: (pname || 'Philadelphia').trim(), address: { '@type': 'PostalAddress', streetAddress: paddr.join(',').trim() || place || 'Philadelphia, PA', addressLocality: 'Philadelphia', addressRegion: 'PA', addressCountry: 'US' } },
      description: String(e.details || title).slice(0, 300), image: [`${SITE}/pics/og-v2.jpg`] };
    // Fields Google Search Console asks for (endDate, organizer, performer, offers.price/priceCurrency).
    // Only real data: price from the text ("$60", "от $60", "бесплатно"), performer from "Имя — шоу" titles.
    { const sd = ld.startDate; if (tm) { const [h, m] = tm.split(':').map(Number), t = h * 60 + m + 120;
        ld.endDate = t < 1440 ? `${e.date}T${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}:00-05:00` : `${e.date}T23:59:00-05:00`; } else ld.endDate = sd; }
    const vname = (pname || '').trim();
    if (e.organizer) ld.organizer = { '@type': 'Organization', name: String(e.organizer) };
    else if (vname && !/^\d/.test(vname) && !/street|broad st/i.test(vname)) ld.organizer = { '@type': 'Organization', name: vname };
    const pm = title.match(/^(.{3,60}?)\s+[—–-]\s+/);
    if (e.performer) ld.performer = { '@type': 'PerformingGroup', name: String(e.performer) };
    else if (pm && !/^(спектакль|концерт|вечер|праздник|парад|фестиваль|ярмарка)/i.test(pm[1])) ld.performer = { '@type': 'Person', name: pm[1].replace(/[«»"]/g, '').trim() };
    const txt = `${e.price || ''} ${e.details || ''} ${e.why || ''}`, pr = txt.match(/\$\s?(\d+(?:\.\d{1,2})?)/);
    const free = /бесплатн|безкоштовн|\bfree\b/i.test(txt);
    if ((e.link && /^https:\/\//.test(e.link)) || pr || free) {
      ld.offers = { '@type': 'Offer', url: e.link && /^https:\/\//.test(e.link) ? affLink(e.link) : canon, availability: 'https://schema.org/InStock', validFrom: today };
      if (pr) { ld.offers.price = pr[1]; ld.offers.priceCurrency = 'USD' } else if (free) { ld.offers.price = '0'; ld.offers.priceCurrency = 'USD' }
    }
    const body = `<div class="card"><p class="muted" data-uk="Афиша Philly Pulse">Афиша русскоязычной Филадельфии</p><h1>${esc(title)}</h1>
<div class="row">📅 <b>${ruD(e.date)}${e.time ? ', ' + esc(e.time) : ''}</b></div>${place ? `<div class="row">📍 ${esc(place)}</div>` : ''}
${e.details ? `<p>${esc(e.details)}</p>` : ''}${e.link && /^https:\/\//.test(e.link) ? `<a class="btn" href="${esc(affLink(e.link))}" rel="nofollow sponsored noopener">Билеты и подробности</a>` : ''}<a class="btn g" href="${SITE}/?from=seo-event#events">Вся афиша в Philly Pulse</a></div>`;
    await mkdir('pages/e/' + sl, { recursive: true });
    await writeFile(`pages/e/${sl}/index.html`, shell(`${title} — ${ruD(e.date)}, Филадельфия | Philly Pulse`, `${title}: ${ruD(e.date)}${e.time ? ' в ' + e.time : ''}${place ? ', ' + place : ''}. Афиша русскоязычной Филадельфии.`.slice(0, 300), canon, body, ld));
    urls.push(canon); evLinks.push(`<li><a href="${canon}"><b>${esc(title)}</b></a><div class="muted">${ruD(e.date)}${e.time ? ', ' + esc(e.time) : ''}${place ? ' · ' + esc(pname.trim()) : ''}</div></li>`);
  }
  await mkdir('pages/e', { recursive: true });
  await writeFile('pages/e/index.html', shell('Афиша Филадельфии на русском и украинском — концерты, спектакли, праздники | Philly Pulse', `Концерты на русском и украинском, спектакли, стендап и праздники в Филадельфии и пригородах: ${evs.length} событий.`, `${SITE}/e/`,
    `<div class="card"><h1 data-uk="Афиша для своих в Филадельфии">Афиша русскоязычной Филадельфии</h1><p class="muted">Концерты, спектакли, стендап и праздники на русском и украинском.</p><ul class="l">${evLinks.join('')}</ul><p><a href="${SITE}/w/">📰 Обзор недели: афиша, новые бизнесы и вакансии</a></p></div>`));
  urls.push(`${SITE}/e/`);
  // "Куда пойти на выходных в Филадельфии": the coming Friday–Sunday (this one, if it is already the weekend)
  { const dow = new Date(today + 'T12:00:00Z').getUTCDay(), add = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
    const fri = dow === 5 || dow === 6 || dow === 0 ? add(dow === 0 ? -2 : 5 - dow) : add(5 - dow), sun = add((dow === 0 ? 0 : 7 - dow));
    const wk = evs.filter(e => e.date >= (fri < today ? today : fri) && e.date <= sun);
    const span = ruD(fri).split(' ')[0] + (fri.slice(5, 7) === sun.slice(5, 7) ? '–' + ruD(sun) : ' ' + ruD(fri).split(' ')[1] + ' – ' + ruD(sun));
    const items = wk.map(e => { const t = String(e.title).replace(/^[^\p{L}\p{N}«"]+/u, '').trim(); return `<li><b>${esc(t)}</b><div class="muted">${ruD(e.date)}${e.time ? ', ' + esc(e.time) : ''}${e.place ? ' · ' + esc(String(e.place).split(',')[0]) : ''}</div></li>` }).join('');
    const upcoming = evs.filter(e => e.date > sun).slice(0, 6).map(e => `<li>${esc(String(e.title).replace(/^[^\p{L}\p{N}«"]+/u, '').trim())}<div class="muted">${ruD(e.date)}</div></li>`).join('');
    await mkdir('pages/e/vyhodnye', { recursive: true });
    await writeFile('pages/e/vyhodnye/index.html', shell(`Куда пойти на выходных в Филадельфии — ${span} | Philly Pulse`,
      `Куда пойти на выходных ${span} в Филадельфии: русскоязычные концерты, спектакли, детские праздники и вечеринки${wk.length ? ' — ' + wk.length + ' событий' : ''}.`, `${SITE}/e/vyhodnye/`,
      `<div class="card"><p class="muted" data-uk="Афиша Philly Pulse">Афиша русскоязычной Филадельфии</p><h1>Куда пойти на выходных: ${span}</h1>
<p>Русскоязычные концерты, спектакли, детские праздники и вечеринки в Филадельфии и пригородах на ближайшие выходные. Список обновляется каждый день.</p>
${items ? `<ul class="l">${items}</ul>` : '<p class="muted">На эти выходные событий пока нет — загляните в общую афишу.</p>'}
<a class="btn g" href="${SITE}/?from=seo-weekend#events">Вся афиша и «Пойду» — в Philly Pulse</a></div>${upcoming ? `<div class="card"><h2>Скоро</h2><ul class="l">${upcoming}</ul><p><a href="${SITE}/e/">Все события по датам</a></p></div>` : ''}`));
    urls.push(`${SITE}/e/vyhodnye/`); console.log('pages: weekend', span, wk.length); }
  console.log('pages: events', evLinks.length);
}
// «Чем заняться в Филадельфии»: a guide with photos (Wikipedia/Wikimedia Commons, free licences), filters by kind.
{
  const G = [
    ['Liberty_Bell', 'Колокол Свободы', 'history,free', 'Символ американской независимости с знаменитой трещиной. Вход свободный, очередь обычно движется быстро.', 'Old City'],
    ['Independence_Hall', 'Индепенденс-холл', 'history', 'Здесь подписали Декларацию независимости и Конституцию США. Вход по билетам на время — бронируйте заранее.', 'Old City'],
    ["Elfreth's_Alley", 'Улица Элфрет', 'history,free', 'Одна из старейших жилых улиц Америки: домики XVIII века, отличное место для фото.', 'Old City'],
    ['Museum_of_the_American_Revolution', 'Музей Американской революции', 'history,museum', 'Интерактивный музей о войне за независимость, с палаткой Джорджа Вашингтона.', 'Old City'],
    ['National_Constitution_Center', 'Центр Конституции', 'history,museum,kids', 'Музей о Конституции США, интересный и взрослым, и школьникам.', 'Old City'],
    ['Eastern_State_Penitentiary', 'Тюрьма Истерн Стейт', 'history,museum', 'Заброшенная тюрьма-музей, где сидел Аль Капоне. Атмосферная аудиоэкскурсия.', 'Fairmount'],
    ['Philadelphia_Museum_of_Art', 'Музей искусств и «лестница Рокки»', 'museum', 'Один из крупнейших художественных музеев США. Пробежать по ступенькам, как Рокки, можно бесплатно.', 'Fairmount'],
    ['Franklin_Institute', 'Институт Франклина', 'museum,kids', 'Научный музей с гигантским сердцем, по которому можно пройти. Детям нравится.', 'Center City'],
    ['Barnes_Foundation', 'Фонд Барнса', 'museum', 'Коллекция импрессионистов: Ренуар, Сезанн, Матисс — в необычной развеске.', 'Center City'],
    ['Academy_of_Natural_Sciences_of_Drexel_University', 'Академия естественных наук', 'museum,kids', 'Скелеты динозавров, бабочки и живые животные — хороший музей для детей.', 'Center City'],
    ['Philadelphia_Zoo', 'Филадельфийский зоопарк', 'kids', 'Первый зоопарк Америки. Летом животные гуляют по сетчатым переходам над головами посетителей.', 'West Philadelphia'],
    ['Please_Touch_Museum', 'Музей «Трогай руками»', 'kids', 'Музей для малышей, где всё можно трогать. Внутри — старинная карусель.', 'Fairmount Park'],
    ['Sesame_Place_Philadelphia', 'Sesame Place', 'kids', 'Парк развлечений «Улицы Сезам» с аквапарком летом и праздниками зимой.', 'Langhorne, Bucks County'],
    ['Adventure_Aquarium', 'Аквариум Adventure', 'kids', 'Акулы, бегемоты и пингвины — на другом берегу реки, в Камдене.', 'Camden, NJ'],
    ['Fairmount_Park', 'Фэрмаунт-парк', 'nature,free', 'Огромный городской парк вдоль реки Скулкилл: велодорожки, пикники, смотровые площадки.', 'Fairmount'],
    ['Wissahickon_Valley_Park', 'Долина Виссахикон', 'nature,free', 'Лесные тропы, ручей и крытый мост — словно не в городе. Любимое место для прогулок.', 'Northwest Philadelphia'],
    ['Pennypack_Park', 'Пеннипек-парк', 'nature,free', 'Лесной парк прямо в Северо-Восточной Филадельфии: тропы вдоль ручья, велосипеды, пикники.', 'Northeast Philadelphia'],
    ['Boathouse_Row', 'Боутхаус-роу', 'nature,free', 'Старинные лодочные домики на реке — вечером они подсвечены огнями.', 'Fairmount'],
    ['Longwood_Gardens', 'Сады Лонгвуд', 'nature', 'Знаменитые сады и оранжереи. Зимой — праздничная иллюминация.', 'Kennett Square'],
    ['Spruce_Street_Harbor_Park', 'Spruce Street Harbor Park', 'nature,free', 'Гамаки, фонарики и еда у реки Делавэр — летом. Зимой рядом каток.', 'Penn\'s Landing'],
    ['Reading_Terminal_Market', 'Рынок Reading Terminal', 'food,free', 'Крытый рынок с десятками прилавков: амишская выпечка, сэндвичи, сладости.', 'Center City'],
    ['Italian_Market', 'Итальянский рынок', 'food,free', 'Старейший уличный рынок Америки: сыры, специи, кафе, мясные лавки.', 'South Philadelphia'],
    ['Christmas_Village_in_Philadelphia', 'Рождественская ярмарка', 'winter,free', 'Немецкая ярмарка с глинтвейном и подарками у мэрии — в декабре.', 'Center City'],
    ['Dilworth_Park', 'Каток в Dilworth Park', 'winter,kids', 'Зимний каток прямо у мэрии, рядом с рождественской ярмаркой.', 'Center City'],
    ["Penn's_Landing", 'Каток RiverRink Winterfest', 'winter,kids', 'Зимний городок на набережной Делавэра: каток, домики с обогревом, костры, еда. Катание на коньках платное (билет на каток и прокат коньков), бесплатно только погулять по городку.', "Penn's Landing, 101 S Columbus Blvd"],
    ['King_of_Prussia_(mall)', 'King of Prussia Mall', 'shop', 'Один из крупнейших торговых центров США.', 'King of Prussia'],
    ['Philadelphia_Mills', 'Franklin Mall (бывший Philadelphia Mills)', 'shop', 'Большой аутлет-молл с выгодными ценами — в Северо-Восточной Филадельфии, у Woodhaven Road. Многие до сих пор зовут его Franklin Mills.', 'Northeast Philadelphia'],
    ['Willow_Grove_Park_Mall', 'Willow Grove Park Mall', 'shop,kids', 'Трёхэтажный молл на углу Easton Road и Moreland Road: Bloomingdale\'s, Macy\'s, Nordstrom Rack, Primark, больше 120 магазинов, карусель у входа, The Cheesecake Factory.', 'Willow Grove, Montgomery County'],
    ['Oxford_Valley_Mall', 'Oxford Valley Mall', 'shop', 'Главный молл Bucks County рядом с Sesame Place: Macy\'s, JCPenney и около сотни магазинов, фуд-корт на втором этаже, батутный центр Jump Zone.', 'Langhorne, Bucks County'],
    ['Philadelphia_Premium_Outlets', 'Philadelphia Premium Outlets', 'shop', 'Открытый аутлет-центр с фирменными магазинами по сниженным ценам — около часа от Северо-Востока.', 'Limerick, Montgomery County'],
    ['Montgomery_Mall_(Pennsylvania)', 'Montgomery Mall', 'shop', 'Крытый молл на Route 309 с универмагами, магазинами и ресторанами.', 'North Wales, Montgomery County'],
    ['Plymouth_Meeting_Mall', 'Plymouth Meeting Mall', 'shop', 'Молл с магазинами, ресторанами и развлечениями рядом с I-476.', 'Plymouth Meeting'],
    ['Fashion_District_Philadelphia', 'Fashion District Philadelphia', 'shop', 'Молл в центре города над станцией метро: аутлеты, Primark, кино, рестораны и развлечения.', 'Center City, 1101 Market St'],
    ['Liberty_Place', 'The Shops at Liberty Place', 'shop', 'Магазины и фуд-корт под стеклянным атриумом у небоскрёбов Liberty Place.', 'Center City, 16th & Chestnut'],
    ['Cherry_Hill_Mall', 'Cherry Hill Mall', 'shop', 'Один из лучших моллов региона: Macy\'s, Nordstrom, Apple, Zara, lululemon, рестораны — за мостом, в Нью-Джерси.', 'Cherry Hill, NJ'],
    ['Christiana_Mall', 'Christiana Mall (без налога)', 'shop', 'Крупнейший молл Делавэра: в Делавэре нет налога с продаж, поэтому сюда ездят за крупными покупками. Nordstrom, Macy\'s, Target, Cabela\'s — около 30 минут от Center City по I-95.', 'Newark, Delaware'],
  ];
  // Seasonal places are shown only in their season (MM-DD from–to, Philadelphia time)
  const SEASON = { Christmas_Village_in_Philadelphia: ['11-15', '12-27'], Dilworth_Park: ['11-10', '02-28'], "Penn's_Landing": ['11-27', '02-28'], Spruce_Street_Harbor_Park: ['05-15', '09-30'] };
  { const md = new Date(Date.now() - 5 * 3600e3).toISOString().slice(5, 10);
    const inS = ([a, b]) => a <= b ? md >= a && md <= b : md >= a || md <= b;
    const hid = G.filter(g => SEASON[g[0]] && !inS(SEASON[g[0]])).map(g => g[0]);
    G.splice(0, G.length, ...G.filter(g => !hid.includes(g[0])));
    if (hid.length) console.log('pages: guide out of season', hid.join(',')); }
  // Official sites of the places (checked at every run; a dead link falls back to Google Maps)
  const SITEOF = { 'Liberty_Bell': 'https://www.nps.gov/inde/planyourvisit/libertybellcenter.htm', 'Independence_Hall': 'https://www.nps.gov/inde/planyourvisit/independencehall.htm',
    "Elfreth's_Alley": 'https://www.elfrethsalley.org/', 'Museum_of_the_American_Revolution': 'https://www.amrevmuseum.org/', 'National_Constitution_Center': 'https://constitutioncenter.org/',
    'Eastern_State_Penitentiary': 'https://www.easternstate.org/', 'Philadelphia_Museum_of_Art': 'https://philamuseum.org/', 'Franklin_Institute': 'https://fi.edu/',
    'Barnes_Foundation': 'https://www.barnesfoundation.org/', 'Academy_of_Natural_Sciences_of_Drexel_University': 'https://ansp.org/', 'Philadelphia_Zoo': 'https://philadelphiazoo.org/',
    'Please_Touch_Museum': 'https://www.pleasetouchmuseum.org/', 'Sesame_Place_Philadelphia': 'https://sesameplace.com/philadelphia/', 'Adventure_Aquarium': 'https://www.adventureaquarium.com/',
    'Fairmount_Park': 'https://myphillypark.org/', 'Wissahickon_Valley_Park': 'https://www.fow.org/', 'Pennypack_Park': 'https://www.visitphilly.com/outdoor-activities/philadelphia/pennypack-park/', 'Boathouse_Row': 'https://boathouserow.org/',
    'Longwood_Gardens': 'https://longwoodgardens.org/', 'Spruce_Street_Harbor_Park': 'https://www.delawareriverwaterfront.com/places/spruce-street-harbor-park', 'Reading_Terminal_Market': 'https://readingterminalmarket.org/',
    'Italian_Market': 'https://italianmarketphilly.org/', 'Christmas_Village_in_Philadelphia': 'https://www.philachristmas.com/', 'Dilworth_Park': 'https://centercityphila.org/parks/dilworth-park/winter/rothman-rink', "Penn's_Landing": 'https://www.delawareriverwaterfront.com/where-to-go/blue-cross-riverrink-winterfest',
    'King_of_Prussia_(mall)': 'https://www.simon.com/mall/king-of-prussia', 'Philadelphia_Mills': '', 'Willow_Grove_Park_Mall': 'https://www.willowgroveparkmall.com/', 'Oxford_Valley_Mall': 'https://www.simon.com/mall/oxford-valley-mall', 'Philadelphia_Premium_Outlets': 'https://www.premiumoutlets.com/outlet/philadelphia', 'Montgomery_Mall_(Pennsylvania)': '', 'Plymouth_Meeting_Mall': '', 'Fashion_District_Philadelphia': 'https://www.fashiondistrictphiladelphia.com/', 'Liberty_Place': '', 'Cherry_Hill_Mall': 'https://www.cherryhillmall.com/', 'Christiana_Mall': 'https://www.shopchristianamall.com/' };
  const TRUSTED = new Set(['Please_Touch_Museum', 'Wissahickon_Valley_Park', 'King_of_Prussia_(mall)']); // official sites that turn robots away but open fine for people
  const live = {};
  await Promise.all(Object.entries(SITEOF).filter(([, u]) => u).map(async ([k, u]) => {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 10000);
    const r = await fetch(u, { redirect: 'follow', signal: ac.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PhillyPulseBot/1.0; +https://phillypulse.app)' } }).catch(() => null); clearTimeout(t);
    live[k] = !!(r && (r.ok || r.status === 403 || r.status === 401)) || TRUSTED.has(k); // 403: site blocks robots but works for people
  }));
  const TAGS = [['all', 'Все'], ['history', 'История'], ['museum', 'Музеи'], ['kids', 'С детьми'], ['nature', 'Парки и природа'], ['free', 'Бесплатно'], ['food', 'Еда и рынки'], ['winter', 'Зимой'], ['shop', 'Шопинг']];
  const EMO = { history: '🏛', museum: '🖼', kids: '🧸', nature: '🌳', food: '🥨', winter: '⛸', shop: '🛍', free: '🎟' };
  const img = {};
  const LOCALIMG = { "Penn's_Landing": `${SITE}/pics/guide-riverrink.jpg` }; // photos sent by the site owner
  for (let i = 0; i < G.length; i += 20) {
    const titles = G.slice(i, i + 20).map(g => g[0]).join('|');
    const j = await fetch('https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&format=json&pithumbsize=640&redirects=1&titles=' + encodeURIComponent(titles),
      { headers: { 'User-Agent': 'PhillyPulseBot/1.0 (https://phillypulse.app)' } }).then(r => r.json()).catch(() => null);
    const q = j && j.query; if (!q) continue;
    const back = {}; for (const n of q.normalized || []) back[n.to] = n.from; for (const r of q.redirects || []) back[r.to] = back[r.from] || r.from;
    for (const p of Object.values(q.pages || {})) if (p.thumbnail) { const k = (back[p.title] || p.title).replace(/ /g, '_'); img[k] = p.thumbnail.source; img[p.title.replace(/ /g, '_')] = p.thumbnail.source }
  }
  Object.assign(img, LOCALIMG);
  const cards = G.map(([wk, name, tags, txt, where]) => {
    const t = tags.split(','), src = img[wk] || img[wk.replace(/%27/g, "'")];
    const pic = src ? `<img src="${esc(src)}" alt="${esc(name)}" loading="lazy">` : `<div class="gph">${EMO[t[0]] || '📍'}</div>`;
    return `<article class="gc" data-tags="${t.join(' ')}">${pic}<div class="gb">${t.includes('free') ? '<span class="gfree">бесплатно</span>' : ''}<h3>${esc(name)}</h3><p>${esc(txt)}</p><div class="muted">📍 ${esc(where)} · <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(wk.replace(/_/g, ' ').replace(/\(mall\)/, 'Mall').replace('Philadelphia_Mills', 'Franklin Mall') + ', ' + where + ', PA')}" rel="nofollow noopener">карта</a></div>${SITEOF[wk] && live[wk] ? `<a class="gsite" href="https://translate.google.com/translate?sl=en&tl=ru&hl=ru&u=${encodeURIComponent(SITEOF[wk])}" data-u="${esc(SITEOF[wk])}" rel="noopener" target="_blank">Официальный сайт ›</a>` : `<a class="gsite" href="https://www.google.com/search?q=${encodeURIComponent(wk.replace(/_/g, ' ') + ' Philadelphia official site')}" rel="nofollow noopener" target="_blank">Найти сайт ›</a>`}</div></article>`;
  }).join('');
  const chips = TAGS.map(([k, n], i) => `<button type="button" class="gchip${i ? '' : ' on'}" data-t="${k}">${n} (${k === 'all' ? G.length : G.filter(g => g[2].split(',').includes(k)).length})</button>`).join('');
  const css = `<style>.gchips{display:flex;gap:8px;overflow-x:auto;padding:4px 0 12px}.gchip{flex:none;border:1px solid #d6dbe4;background:#fff;border-radius:20px;padding:8px 14px;font-size:14px;cursor:pointer}.gchip.on{background:#1E5BD8;border-color:#1E5BD8;color:#fff}
.ggrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}.gc{background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)}.gc img,.gph{width:100%;height:150px;object-fit:cover;display:block;background:linear-gradient(135deg,#1E5BD8,#0E8A5F)}
.gph{display:grid;place-items:center;font-size:54px}.gb{padding:10px 12px 12px}.gb h3{margin:4px 0 4px;font-size:17px}.gb p{margin:0 0 8px;font-size:14px;line-height:1.4}.gfree{display:inline-block;background:#e6f6ee;color:#0b6e4c;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:700}.gc[hidden]{display:none}.gsite{display:inline-block;margin-top:8px;padding:7px 12px;border-radius:12px;background:#1E5BD8;color:#fff!important;text-decoration:none;font-weight:700;font-size:14px}</style>`;
  const js = `<script>document.addEventListener('click',e=>{const b=e.target.closest('.gchip');if(!b)return;document.querySelectorAll('.gchip').forEach(x=>x.classList.toggle('on',x===b));const t=b.dataset.t;document.querySelectorAll('.gc').forEach(c=>c.hidden=!(t==='all'||c.dataset.tags.split(' ').includes(t)))})</script>`;
  const body = `${css}<div class="card"><h1>Чем заняться в Филадельфии</h1><p>Филадельфия — город, где родилась Америка: здесь Колокол Свободы и Индепенденс-холл, большие музеи, огромные парки и рынки с вкусной едой. Мы собрали ${G.length} мест, куда стоит сходить с семьёй и гостями, — от бесплатных прогулок до детских музеев. Часы работы и цены уточняйте на сайтах мест перед поездкой.</p>
<p class="muted">Свежие концерты и праздники на русском — в <a href="${SITE}/e/">афише</a> и на странице <a href="${SITE}/e/vyhodnye/">«Куда пойти на выходных»</a>.</p></div>
<div class="gchips">${chips}</div><div class="ggrid">${cards}</div><p class="muted" style="font-size:12px;margin-top:10px">Фото: Wikimedia Commons, свободные лицензии. Часы работы и цены — на официальных сайтах мест.</p>${js}`;
  const ld = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Чем заняться в Филадельфии', itemListElement: G.map((g, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'TouristAttraction', name: g[1], description: g[3], address: g[4] + ', PA' } })) };
  await mkdir('pages/e/chem-zanyatsya', { recursive: true });
  await writeFile('pages/e/chem-zanyatsya/index.html', shell('Чем заняться в Филадельфии — ' + G.length + ' мест: история, музеи, парки, с детьми | Philly Pulse',
    'Чем заняться в Филадельфии: Колокол Свободы, музеи, парки, зоопарк, рынки и места для детей — гид на русском с фото, картой и официальными сайтами.', `${SITE}/e/chem-zanyatsya/`, body, ld));
  // The same guide as data for the app's own «Чем заняться» section
  await writeFile('guide.json', JSON.stringify({ updated: new Date().toISOString(), tags: TAGS, items: G.map(([wk, name, tags, txt, where]) => ({
    id: wk, name, tags: tags.split(','), txt, where, img: img[wk] || '',
    site: SITEOF[wk] && live[wk] ? SITEOF[wk] : '', map: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(wk.replace(/_/g, ' ').replace(/\(mall\)/, 'Mall') + ', ' + where + ', PA') })) }));
  urls.push(`${SITE}/e/chem-zanyatsya/`); console.log('pages: guide', G.length, 'photos', Object.keys(img).length, 'sites ok', Object.values(live).filter(Boolean).length, 'dead', Object.keys(live).filter(k => !live[k]).join(',') || '-');
}
urls.unshift(`${SITE}/`, `${SITE}/biz/`);


// ---- Weekly article "Неделя в русскоязычной Филадельфии": one issue per week (Monday–Sunday, Philadelphia time).
// The current week is rebuilt on every run; finished weeks stay as they were (kept in weekly/*.json).
try {
  const { readdir } = await import('node:fs/promises');
  const MONW = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const DOW = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const rd = d => { const [y, m, dd] = d.split('-').map(Number); return dd + ' ' + MONW[m - 1] };
  const today = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const dw = new Date(today + 'T12:00:00Z').getUTCDay(), plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  // From Saturday on, the issue for the coming week is written (it also lists this weekend's events).
  const mon = dw === 6 || dw === 0 ? plus(today, dw === 6 ? 2 : 1) : plus(today, -((dw + 6) % 7)), sun = plus(mon, 6);
  const span = rd(mon).split(' ')[0] + (mon.slice(5, 7) === sun.slice(5, 7) ? '–' + rd(sun) : ' ' + rd(mon).split(' ')[1] + ' – ' + rd(sun)) + ' ' + sun.slice(0, 4);
  const clean = t => String(t || '').replace(/^[^\p{L}\p{N}«"]+/u, '').trim();
  const evs = (globalThis.EVS || []).filter(e => e.date >= today && e.date <= sun);
  const byDay = new Map(); for (const e of evs) { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e) }
  const evHtml = [...byDay.entries()].map(([d, L]) => `<h3>${DOW[new Date(d + 'T12:00:00Z').getUTCDay()]}, ${rd(d)}</h3><ul class="l">${L.map(e => { const u = (globalThis.EVURL || new Map()).get(evKey(e)); const t = esc(clean(e.title)); return `<li>${u ? `<a href="${u}"><b>${t}</b></a>` : `<b>${t}</b>`}<div class="muted">${e.time ? esc(e.time) + ' · ' : ''}${esc(String(e.place || 'Philadelphia').split(',')[0])}</div></li>` }).join('')}</ul>`).join('');
  const weekAgo = Date.now() - 7 * 864e5;
  const nb = deals.filter(d => d.publishedAt && d.publishedAt > weekAgo && d.slug).sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 12);
  const nbHtml = nb.map(d => `<li><a href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b></a><div class="muted">${esc(actName(d.activity))}${d.hood && HOOD[d.hood] ? ' · ' + esc(HOOD[d.hood]) : ''}</div></li>`).join('');
  const ads = await readFile('ads.json', 'utf8').then(JSON.parse).catch(() => ({}));
  const jobs = (ads.jobs || []).slice(0, 10);
  const pay = j => j.max ? (j.max > 1000 ? `до $${Math.round(j.max / 1000)} тыс. в год` : `до $${j.max} в час`) : '';
  const jbHtml = jobs.map(j => `<li><b>${esc(j.t || j.title)}</b><div class="muted">${esc(j.company || '')}${j.place ? ' · ' + esc(String(j.place).split(',')[0]) : ''}${pay(j) ? ' · ' + pay(j) : ''}</div>${/^https:\/\//.test(j.link || '') ? `<a href="${esc(j.link)}" rel="nofollow noopener">Подробнее и отклик</a>` : ''}</li>`).join('');
  const parts = [evs.length ? `${evs.length} ${evs.length % 10 === 1 && evs.length % 100 !== 11 ? 'событие' : 'событий'} в афише` : '', nb.length ? `${nb.length} новых бизнесов в каталоге` : '', jobs.length ? `${jobs.length} свежих вакансий` : ''].filter(Boolean);
  const title = `Неделя в русскоязычной Филадельфии: ${span}`;
  const intro = `Что происходит в русско- и украиноязычной Филадельфии на этой неделе: ${parts.join(', ') || 'афиша, новые бизнесы и вакансии'}. Обзор собирается из афиши, каталога бизнесов и раздела «Работа» Philly Pulse и обновляется каждый день до воскресенья.`;
  const body = `<div class="card"><p class="muted">Обзор недели · Philly Pulse</p><h1>${esc(title)}</h1><p>${esc(intro)}</p></div>
${evHtml ? `<div class="card"><h2>Куда пойти</h2>${evHtml}<p><a href="${SITE}/e/">Вся афиша по датам</a></p></div>` : ''}
${nbHtml ? `<div class="card"><h2>Новые в каталоге</h2><ul class="l">${nbHtml}</ul><p><a href="${SITE}/biz/">Весь справочник бизнесов</a></p></div>` : ''}
${jbHtml ? `<div class="card"><h2>Работа</h2><ul class="l">${jbHtml}</ul><p class="muted">Вакансии с сайтов работодателей и поиска работы. Проверяйте актуальность по ссылке.</p></div>` : ''}
<div class="card"><h2>Ваш бизнес или событие — бесплатно</h2><p>Добавьте бизнес в справочник или событие в афишу Philly Pulse, и оно попадёт в следующий обзор.</p><a class="btn" href="${SITE}/?from=seo-weekly#deals">Добавить бесплатно</a> <a class="btn g" href="${SITE}/w/">Все выпуски</a></div>`;
  await mkdir('weekly', { recursive: true });
  await writeFile(`weekly/${mon}.json`, JSON.stringify({ mon, sun, title, intro, body, updated: new Date().toISOString() }));
  const issues = [];
  for (const f of (await readdir('weekly')).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse()) {
    const w = JSON.parse(await readFile('weekly/' + f, 'utf8')); const canon = `${SITE}/w/${w.mon}/`;
    const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: w.title, datePublished: w.mon, dateModified: w.updated.slice(0, 10), inLanguage: 'ru', author: { '@type': 'Organization', name: 'Philly Pulse' }, publisher: { '@type': 'Organization', name: 'Philly Pulse', url: SITE }, image: [`${SITE}/pics/og-v2.jpg`], mainEntityOfPage: canon };
    await mkdir('pages/w/' + w.mon, { recursive: true });
    await writeFile(`pages/w/${w.mon}/index.html`, shell(`${w.title} | Philly Pulse`, w.intro.slice(0, 300), canon, w.body, ld));
    urls.push(canon); issues.push(`<li><a href="${canon}"><b>${esc(w.title)}</b></a></li>`);
  }
  await writeFile('pages/w/index.html', shell('Обзор недели в русскоязычной Филадельфии — все выпуски | Philly Pulse', 'Еженедельный обзор: куда пойти, новые русскоязычные бизнесы и свежие вакансии в Филадельфии.', `${SITE}/w/`,
    `<div class="card"><h1>Обзор недели в русскоязычной Филадельфии</h1><p class="muted">Каждую неделю: афиша, новые бизнесы в каталоге и вакансии.</p><ul class="l">${issues.join('')}</ul></div>`));
  urls.push(`${SITE}/w/`);
  console.log('pages: weekly', mon, 'events', evs.length, 'new biz', nb.length, 'jobs', jobs.length);
} catch (e) { console.log('weekly failed', e.message) }
// Articles (guides) written by Claude in articles/*.md → phillypulse.app/guide/<slug>/
// Front matter: title, description, date, updated, emoji, color (#hex), and lists "key:" (short facts, "emoji|text")
// and "sources:" (URLs). In the text: "## " headings, lists, **bold**, links, "> " tip boxes ("> ⚠️ ..." for warnings),
// and {{biz:<activity>}} — the directory businesses of that kind as cards. Also writes pages/articles.json for the app.
try {
  const { readdir } = await import('node:fs/promises');
  const today0 = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
  const files = (await readdir('articles').catch(() => [])).filter(f => /\.md$/.test(f));
  const MONR = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const ruDate = d => { const [y, m, dd] = String(d).split('-').map(Number); return m ? `${dd} ${MONR[m - 1]} ${y}` : d };
  const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g, (m, a, u) => `<a href="${u.startsWith('/') ? SITE + u : u}"${u.startsWith('/') || u.startsWith(SITE) ? '' : ' rel="noopener" target="_blank"'}>${a}</a>`);
  const PAL = ['#1E5BD8', '#7b4fe0', '#e8590c', '#0f9d76', '#d6336c', '#1098ad', '#5c7cfa', '#f08c00'];
  const ini = s => String(s).replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '•';
  const bizList = a => { const all = byAct.get(a) || [], ds = all.slice(0, 12); if (!ds.length) return '';
    return `<div class="bz"><div class="bz-h">📍 ${esc(Q[a] || actName(a))} — в справочнике Philly Pulse</div>${ds.map((d, i) => `<div class="bz-c"><span class="bz-a" style="background:${PAL[i % PAL.length]}">${esc(ini(d.store))}</span><a class="bz-t" href="${SITE}/biz/${d.slug}/"><b>${esc(d.store)}</b><small>${esc(d.address || HOOD[d.hood] || '')}</small></a>${d.phone ? `<a class="bz-p" href="tel:${esc(String(d.phone).replace(/[^\d+]/g, ''))}" aria-label="Позвонить">📞</a>` : ''}</div>`).join('')}${all.length > ds.length || true ? `<a class="bz-all" href="${SITE}/biz/c/${actSlug.get(a)}/">Все: ${esc(actName(a))} (${all.length}) →</a>` : ''}</div>` };
  const md = src => { const out = [], toc = [], faq = []; let list = null, para = [], quote = null, inFaq = false, q = null;
    const qa = t => { if (q) q.a.push(t.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')) };
    const flushP = () => { if (para.length) { qa(para.join(' ')); out.push(`<p>${inl(para.join(' '))}</p>`); para = [] } };
    const flushL = () => { if (list) { list.i.forEach(qa); out.push(`<${list.t} class="${list.t === 'ol' ? 'steps' : 'chk'}">${list.i.map(x => `<li>${inl(x)}</li>`).join('')}</${list.t}>`); list = null } };
    const flushQ = () => { if (quote) { const t = quote.join(' '), warn = /^(⚠️|❗|🚫)/.test(t), m = t.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*/u);
      out.push(`<div class="tip${warn ? ' warn' : ''}"><span class="tip-i">${m ? m[1] : '💡'}</span><div>${inl(m ? t.slice(m[0].length) : t)}</div></div>`); quote = null } };
    const flush = () => { flushP(); flushL(); flushQ() };
    for (const raw of src.split('\n')) { const l = raw.trim(); let m;
      if (!l) { flush(); continue }
      if ((m = l.match(/^\{\{biz:(.+)\}\}$/))) { flush(); out.push(bizList(m[1].trim())); continue }
      if ((m = l.match(/^>\s?(.*)/))) { flushP(); flushL(); (quote ||= []).push(m[1]); continue }
      if ((m = l.match(/^(#{2,3})\s+(.+)/))) { flush(); if (m[1] === '##') { q = null; inFaq = /вопрос|питання|faq/i.test(m[2]); const id = 's' + (toc.length + 1); toc.push([id, m[2]]); out.push(`<h2 id="${id}"><span class="hn">${toc.length}</span>${inl(m[2])}</h2>`) }
        else if (inFaq && /\?\s*$/.test(m[2])) { q = { q: m[2].replace(/\*\*/g, ''), a: [] }; faq.push(q); out.push(`<h3 class="faq-q">❓ ${inl(m[2])}</h3>`) } else { q = null; out.push(`<h3>${inl(m[2])}</h3>`) } continue }
      if ((m = l.match(/^[-*]\s+(.+)/)) || (m = l.match(/^\d+[.)]\s+(.+)/))) { const t = /^\d/.test(l) ? 'ol' : 'ul'; flushP(); flushQ(); if (list && list.t !== t) flushL(); (list ||= { t, i: [] }).i.push(m[1]); continue }
      flushL(); flushQ(); para.push(l) }
    flush(); return { html: out.join('\n'), toc, faq: faq.filter(x => x.a.length), words: src.replace(/\{\{[^}]+\}\}/g, '').split(/\s+/).length } };
  const ACSS = `<style>.ah{border-radius:22px;padding:26px 22px 22px;margin:0 0 14px;color:#fff;position:relative;overflow:hidden;box-shadow:0 8px 24px rgba(20,40,90,.18)}
.ah:after{content:"";position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.12)}
.ah .ae{font-size:54px;line-height:1;display:block;margin-bottom:10px;position:relative;z-index:1}.ah h1{color:#fff;font-size:27px;position:relative;z-index:1}
.ah p{margin:8px 0 0;opacity:.92;position:relative;z-index:1}.ah .bc{font-size:13px;opacity:.85;margin-bottom:10px;position:relative;z-index:1}.ah .bc a{color:#fff}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;position:relative;z-index:1}.chips span{background:rgba(255,255,255,.2);border-radius:999px;padding:4px 11px;font-size:13px;font-weight:600}
.keys{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.key{background:var(--kc);border-radius:14px;padding:12px}.key i{font-style:normal;font-size:24px;display:block}.key b{display:block;font-size:14.5px;line-height:1.35;margin-top:4px}
.toc ol{margin:0;padding-left:20px}.toc li{margin:5px 0}.toc a{text-decoration:none;font-weight:600}
.art{font-size:16.5px;line-height:1.65}.art h2{display:flex;align-items:center;gap:10px;font-size:20px;margin:26px 0 10px;scroll-margin-top:12px}
.art h2 .hn{flex:none;width:30px;height:30px;border-radius:50%;background:var(--ac);color:#fff;display:grid;place-items:center;font-size:15px}.art h3{font-size:17px;margin:18px 0 6px}
ul.chk{list-style:none;padding:0}ul.chk li{position:relative;padding:8px 0 8px 32px;border-bottom:1px dashed #e5e9f2}ul.chk li:last-child{border:0}
ul.chk li:before{content:"✓";position:absolute;left:0;top:8px;width:22px;height:22px;border-radius:50%;background:var(--kc);color:var(--ac);font-weight:800;display:grid;place-items:center;font-size:13px}
ol.steps{list-style:none;padding:0;counter-reset:st}ol.steps li{counter-increment:st;position:relative;padding:10px 12px 10px 50px;margin:8px 0;background:#f6f8fc;border-radius:14px}
ol.steps li:before{content:counter(st);position:absolute;left:12px;top:10px;width:28px;height:28px;border-radius:9px;background:var(--ac);color:#fff;font-weight:800;display:grid;place-items:center}
.art h3.faq-q{background:var(--kc);border-radius:12px;padding:10px 12px;margin:16px 0 6px}
.tip{display:flex;gap:12px;background:#fff8e1;border-left:5px solid #f5b400;border-radius:14px;padding:14px;margin:16px 0}.tip.warn{background:#fff0f0;border-color:#e03131}.tip-i{font-size:24px;line-height:1}
.bz{background:linear-gradient(180deg,#f2f6ff,#fff);border:1px solid #dfe7fb;border-radius:18px;padding:14px;margin:18px 0}.bz-h{font-weight:800;margin-bottom:8px}
.bz-c{display:flex;align-items:center;gap:12px;background:#fff;border-radius:14px;padding:10px;margin:8px 0;box-shadow:0 1px 3px rgba(0,0,0,.06)}
.bz-a{flex:none;width:42px;height:42px;border-radius:12px;color:#fff;font-weight:800;display:grid;place-items:center;font-size:15px}.bz-t{flex:1;min-width:0;text-decoration:none;color:#111827}.bz-t b{display:block}.bz-t small{display:block;color:#6b7280;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bz-p{flex:none;width:40px;height:40px;border-radius:50%;background:#e7f7ee;display:grid;place-items:center;text-decoration:none;font-size:18px}.bz-all{display:inline-block;margin-top:6px;font-weight:700;text-decoration:none}
details.src summary{cursor:pointer;font-weight:700;color:#374151}details.src li{font-size:14px;word-break:break-all}
.cta{background:linear-gradient(135deg,#1E5BD8,#7b4fe0);color:#fff;border-radius:20px;padding:20px;margin:0 0 14px}.cta h2{color:#fff}.cta p{opacity:.9;margin:4px 0 6px}.cta .btn{background:#fff;color:#1E5BD8!important}
.shr{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;margin:0 0 14px}.shr a,.shr button{border:0;cursor:pointer;font:inherit;text-decoration:none;display:grid;place-items:center;height:46px;min-width:46px;border-radius:23px;color:#fff!important;font-weight:800;font-size:19px}
.shr-m{background:#111827;padding:0 20px;font-size:16px!important;flex:1 1 100%;max-width:340px}.shr-fb{background:#1877f2;font-family:Arial,sans-serif;font-size:24px!important}.shr-tg{background:#29a9eb}.shr-wa{background:#25d366}.shr-vb{background:#7360f2}.shr-cp{background:#e5e7eb;color:#111!important}
.gt{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}.gtile{display:block;border-radius:18px;padding:16px;color:#fff!important;text-decoration:none;min-height:150px;position:relative;overflow:hidden;box-shadow:0 4px 14px rgba(20,40,90,.15)}
.gtile i{font-style:normal;font-size:38px;display:block;margin-bottom:8px}.gtile b{display:block;font-size:16px;line-height:1.3}.gtile small{display:block;opacity:.85;margin-top:6px;font-size:12.5px}</style>`;
  const tint = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})` };
  const grad = c => `linear-gradient(135deg,${c},${tint(c, .75)})`;
  const OGI = await readFile('site/og/index.json', 'utf8').then(JSON.parse).catch(() => ({}));
  const arts = [];
  for (const f of files) {
    const txt = await readFile('articles/' + f, 'utf8'), fm = txt.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/); if (!fm) continue;
    const meta = { sources: [], key: [] }; let inList = '';
    for (const l of fm[1].split('\n')) { let m;
      if ((m = l.match(/^(\w+):\s*(.*)$/))) { inList = ['sources', 'key'].includes(m[1]) ? m[1] : ''; if (!inList) meta[m[1]] = m[2].trim().replace(/^"|"$/g, '') }
      else if (inList && (m = l.match(/^\s*-\s*(.+)$/))) meta[inList].push(m[1].trim()) }
    meta.sources = meta.sources.filter(u => /^https?:\/\//.test(u));
    if (!meta.title || meta.draft === 'true' || (meta.date && meta.date > today0)) continue;
    const slug = f.replace(/\.md$/, ''), color = /^#[0-9a-f]{6}$/i.test(meta.color || '') ? meta.color : PAL[arts.length % PAL.length];
    arts.push({ ...meta, slug, color, emoji: meta.emoji || '📘', canon: `${SITE}/guide/${slug}/`, r: md(fm[2]) });
  }
  arts.sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.slug.localeCompare(b.slug));
  for (const a of arts) {
    const mins = Math.max(2, Math.round(a.r.words / 170));
    const ld = { '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.description || '', datePublished: a.date, dateModified: a.updated || a.date, inLanguage: 'ru', author: { '@type': 'Organization', name: 'Philly Pulse', url: SITE }, publisher: { '@type': 'Organization', name: 'Philly Pulse', url: SITE, logo: { '@type': 'ImageObject', url: `${SITE}/pics/icon-512.png` } }, image: [`${SITE}/pics/og-v2.jpg`], mainEntityOfPage: a.canon };
    const more = arts.filter(x => x !== a).slice(0, 4);
    const ldAll = a.r.faq.length ? { '@context': 'https://schema.org', '@graph': [Object.assign({}, ld, { '@context': undefined }), { '@type': 'FAQPage', mainEntity: a.r.faq.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a.join(' ') } })) }] } : ld;
    const ogi = OGI[a.slug] ? `${SITE}/og/${a.slug}.jpg?v=${OGI[a.slug]}` : '';
    if (ogi) ld.image = [ogi.split('?')[0]];
    const shareTxt = a.title + ' — Philly Pulse', u = encodeURIComponent(a.canon + '?from=share'), tx = encodeURIComponent(shareTxt);
    const share = `<div class="shr"><button type="button" class="shr-m" onclick="ppShare()">📤 Поделиться</button><a class="shr-fb" href="https://www.facebook.com/sharer/sharer.php?u=${u}" target="_blank" rel="noopener" aria-label="Facebook">f</a><a class="shr-tg" href="https://t.me/share/url?url=${u}&text=${tx}" target="_blank" rel="noopener" aria-label="Telegram">✈</a><a class="shr-wa" href="https://wa.me/?text=${tx}%20${u}" target="_blank" rel="noopener" aria-label="WhatsApp">✆</a><a class="shr-vb" href="viber://forward?text=${tx}%20${u}" aria-label="Viber">☎</a><button type="button" class="shr-cp" onclick="ppCopy(this)" aria-label="Скопировать ссылку">🔗</button></div>`;
    const keys = a.key.map(k => { const [e, ...t] = k.split('|'); return t.length ? [e.trim(), t.join('|').trim()] : ['✅', k] });
    const body = `${ACSS}<div style="--ac:${a.color};--kc:${tint(a.color, .1)}">
<div class="ah" style="background:${grad(a.color)}"><div class="bc"><a href="${SITE}/guide/">📚 Полезное</a> › гид</div><span class="ae">${a.emoji}</span><h1>${esc(a.title)}</h1>${a.description ? `<p>${esc(a.description)}</p>` : ''}
<div class="chips"><span>🗓 ${ruDate(a.updated || a.date)}</span><span>⏱ ${mins} мин чтения</span><span>✔️ Проверено по официальным источникам</span></div></div>
${share}
${keys.length ? `<div class="card"><h2>⚡ Коротко о главном</h2><div class="keys">${keys.map(([e, t]) => `<div class="key"><i>${esc(e)}</i><b>${inl(t)}</b></div>`).join('')}</div></div>` : ''}
${a.r.toc.length > 2 ? `<div class="card toc"><h2>📑 Содержание</h2><ol>${a.r.toc.map(([id, t]) => `<li><a href="#${id}">${esc(t.replace(/\*\*/g, ''))}</a></li>`).join('')}</ol></div>` : ''}
<div class="card art">${a.r.html}
${a.sources.length ? `<details class="src"><summary>🔗 Источники (${a.sources.length})</summary><ul>${a.sources.map(u => `<li><a href="${esc(u)}" rel="noopener" target="_blank">${esc(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 80))}</a></li>`).join('')}</ul></details>` : ''}
<p class="muted">Информация проверена на дату обновления. Правила и цены меняются — уточняйте у официальных источников.</p></div>
<div class="card" style="text-align:center"><h2>Полезно? Отправьте тем, кому пригодится 💙</h2>${share}</div>
<div class="cta"><h2>📱 Вся русскоязычная Филадельфия в одном приложении</h2><p>Справочник бизнесов, афиша, объявления, работа и новости — бесплатно.</p><a class="btn" href="${SITE}/?from=guide">Открыть Philly Pulse</a></div>
${more.length ? `<div class="card"><h2>📚 Читайте также</h2><div class="gt">${more.map(x => `<a class="gtile" style="background:${grad(x.color)}" href="${x.canon}"><i>${x.emoji}</i><b>${esc(x.title)}</b></a>`).join('')}</div></div>` : ''}</div>`;
    await mkdir('pages/guide/' + a.slug, { recursive: true });
    const sjs = `<script>var PPU=${JSON.stringify(a.canon + '?from=share')},PPT=${JSON.stringify(shareTxt)};function ppShare(){if(navigator.share){navigator.share({title:PPT,url:PPU}).catch(function(){})}else{location.href='https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(PPU)}}function ppCopy(b){var d=function(){b.textContent='✅';setTimeout(function(){b.textContent='🔗'},1500)};if(navigator.clipboard)navigator.clipboard.writeText(PPU).then(d,function(){prompt('Ссылка:',PPU)});else prompt('Ссылка:',PPU)}</script>`;
    await writeFile(`pages/guide/${a.slug}/index.html`, shell(`${a.title} | Philly Pulse`, (a.description || a.title).slice(0, 300), a.canon, body + sjs, ldAll, ogi));
    urls.push(a.canon);
  }
  await writeFile('pages/articles.json', JSON.stringify({ updated: new Date().toISOString(), items: arts.map(a => ({ slug: a.slug, title: a.title, desc: a.description || '', emoji: a.emoji, color: a.color, date: a.updated || a.date, url: a.canon })) }));
  if (arts.length) {
    await mkdir('pages/guide', { recursive: true });
    await writeFile('pages/guide/index.html', shell('Полезное для русскоязычных в Филадельфии — гиды и советы | Philly Pulse', 'Практические гиды на русском: документы, права, дети, налоги, врачи и жизнь в Филадельфии.', `${SITE}/guide/`,
      `${ACSS}<div class="ah" style="background:${grad('#1E5BD8')}"><span class="ae">📚</span><h1>Полезное: жизнь в Филадельфии на русском</h1><p>Простые гиды с проверенными фактами, ссылками на официальные источники и русскоговорящих специалистов.</p><div class="chips"><span>📘 ${arts.length} гидов</span><span>🆕 Новые каждую неделю</span></div></div>
<div class="gt">${arts.map(a => `<a class="gtile" style="background:${grad(a.color)}" href="${a.canon}"><i>${a.emoji}</i><b>${esc(a.title)}</b><small>${esc((a.description || '').length > 110 ? a.description.slice(0, 110).replace(/\s+\S*$/, '') + '…' : (a.description || ''))}</small></a>`).join('')}</div><div style="height:14px"></div>`));
    urls.push(`${SITE}/guide/`);
  }
  { const cats = [...byAct.entries()].filter(([k, v]) => v.length).sort((x, y) => y[1].length - x[1].length);
    const L = ['# Philly Pulse', '', '> Philly Pulse (phillypulse.app) — бесплатное приложение и сайт для русскоязычных и украиноязычных жителей Филадельфии, Bucks County и Montgomery County: справочник русскоговорящих бизнесов и специалистов (врачи, стоматологи, юристы, бухгалтеры, садики, салоны красоты, автосервисы, магазины, церкви и общины), афиша событий, объявления, работа, новости и практические гиды на русском. Free Russian-language community app for Philadelphia: directory of Russian-speaking businesses, events, classifieds and guides.', '',
      'Факты в гидах проверены по официальным источникам (pa.gov, phila.gov, irs.gov и др.), ссылки на них — внизу каждой статьи. Данные о бизнесах — с их официальных сайтов и из открытых источников; адрес и телефон лучше уточнять перед визитом.', '',
      '## Главное', `- [Приложение Philly Pulse](${SITE}/): лента объявлений, афиша, справочник, новости`, `- [Справочник русскоговорящих бизнесов](${SITE}/biz/): все категории`, `- [Полезное — гиды на русском](${SITE}/guide/): документы, права, дети, налоги и жизнь в Филадельфии`, '',
      '## Гиды', ...arts.map(a => `- [${a.title}](${a.canon}): ${a.description || ''}`), '',
      '## Категории справочника', ...cats.map(([k, v]) => `- [${actName(k)}](${SITE}/biz/c/${actSlug.get(k)}/): ${v.length}`), '',
      '## Optional', `- [Карта сайта](${SITE}/sitemap.xml)`, ''];
    await writeFile('pages/llms.txt', L.join('\n')); }
  console.log('pages: articles', arts.length);
} catch (e) { console.log('articles failed', e.message) }
urls.push(`${SITE}/reklama/`);
const day = new Date().toISOString().slice(0, 10);
await writeFile('pages/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${u}</loc><lastmod>${day}</lastmod></url>`).join('\n')}\n</urlset>\n`);
console.log('pages: businesses', deals.length, 'kinds', byAct.size);
// Once a day: all pages. In between: only pages that appeared since the last ping (new businesses show up in Bing/Yandex within hours).
const sent = new Set(Array.isArray(lastPing.sent) ? lastPing.sent : []);
const fresh = urls.filter(u => !sent.has(u));
const pingList = lastPing.day !== day ? urls : fresh;
if (pingList.length) {
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: 'phillypulse.app', key: INDEXNOW_KEY, keyLocation: `${SITE}/${INDEXNOW_KEY}.txt`, urlList: pingList.slice(0, 10000) }) }).catch(e => ({ status: 'error ' + e.message }));
  const ok = r.status === 200 || r.status === 202;
  console.log('IndexNow: sent', pingList.length, lastPing.day !== day ? '(all)' : '(new)', 'pages, answer', r.status);
  await writeFile('pages/indexnow.json', JSON.stringify({ day: ok && lastPing.day !== day ? day : lastPing.day || '', status: r.status, n: pingList.length, sent: ok ? urls : [...sent] }));
} else await writeFile('pages/indexnow.json', JSON.stringify(lastPing));
