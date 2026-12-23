/* Kazetta — aplicativo principal (sem frameworks). */
{
const CFG = window.KZ_CONFIG;
const $ = s => document.querySelector(s);
const main = $('#conteudo');
const ESPN = 'https://site.api.espn.com/apis';
const RSS2JSON = 'https://api.rss2json.com/v1/api.json?rss_url=';

/* ---------- utilidades ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d){ try { const v = localStorage.getItem('kz:'+k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v){ try { localStorage.setItem('kz:'+k, JSON.stringify(v)); } catch {} }
};
const fmtAgo = ts => {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
};
const deco = document.createElement('textarea');
const unent = t => { deco.innerHTML = t || ''; return deco.value; };
const fmtDate = (iso, opts) => new Date(iso).toLocaleString('pt-BR', opts);
const timeout = ms => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600);
}

/* ---------- rede ---------- */
// 1º tenta o proxy próprio (/api/proxy, quando hospedado na Vercel); depois, o rss2json.
let proxyOK = null;
async function viaProxy(url){
  if (proxyOK === false || location.protocol === 'file:') return null;
  try {
    const r = await fetch('api/proxy?url=' + encodeURIComponent(url), { signal: timeout(12000) });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || /text\/html/.test(ct)) { proxyOK = false; return null; }
    proxyOK = true;
    return r;
  } catch { return null; }
}

let probe;
const probeProxy = () => probe ??= (async () => {
  if (location.protocol === 'file:') return false;
  try {
    const r = await fetch('api/proxy?url=' + encodeURIComponent('https://site.api.espn.com/apis/v2/sports/soccer/bra.1/standings'), { method: 'HEAD', signal: timeout(6000) });
    proxyOK = r.ok && !/text\/html/.test(r.headers.get('content-type') || '');
  } catch { proxyOK = false; }
  return proxyOK;
})();

const gnews = q => `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' ' + CFG.recency)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;

// Texto puro: decodifica entidades, tira qualquer tag e limita o tamanho (títulos de RSS às vezes trazem HTML)
const plain = (t, max = 400) => unent(String(t || '').replace(/<[^>]*>/g, ' ')).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// Só links http(s): um "javascript:" vindo de um feed nunca vira link clicável
const safeLink = u => { try { const x = new URL(String(u || '').trim()); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const safeItems = items => items.map(i => ({ ...i, title: plain(i.title), source: plain(i.source, 60), link: safeLink(i.link) })).filter(i => i.title && i.link);
function splitTitle(title, source){
  let t = plain(title), s = plain(source);
  const i = t.lastIndexOf(' - ');
  if (i > 20) { if (!s) s = t.slice(i + 3); t = t.slice(0, i); }
  return { title: t, source: s.trim() };
}

const hostName = u => { try { return new URL(u).hostname.replace(/^www\.|^rss\./, ''); } catch { return ''; } };
const isImg = u => /^https:\/\//.test(u || '') && !/\.(mp4|mp3|webm)(\?|$)/i.test(u);
const firstImgIn = html => (html || '').match(/<img[^>]+src=["']([^"']+)/i)?.[1] || '';

function parseRSS(xml, feedUrl){
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const chan = doc.querySelector('channel > title')?.textContent || '';
  return [...doc.querySelectorAll('item')].map(it => {
    const g = n => it.querySelector(n)?.textContent || '';
    const media = it.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('url')
      || it.getElementsByTagNameNS('*', 'thumbnail')[0]?.getAttribute('url')
      || it.querySelector('enclosure[type^="image"]')?.getAttribute('url') || firstImgIn(g('description'))
      || firstImgIn(it.getElementsByTagNameNS('*', 'encoded')[0]?.textContent);
    const isGoogle = /news\.google\./.test(feedUrl);
    const { title, source } = splitTitle(g('title'), g('source') || (isGoogle ? '' : cleanChan(chan, feedUrl)));
    const body = isGoogle ? '' : (it.getElementsByTagNameNS('*', 'encoded')[0]?.textContent || g('description'));
    return { title, source, link: g('link'), body, image: isGoogle ? '' : (isImg(media) ? media : ''), date: Date.parse(g('pubDate')) || Date.now() };
  });
}
const cleanChan = (t, url) => (t.split(/[|–—-]/)[0].trim() || hostName(url)).slice(0, 40);

// Fila para o rss2json: ele recusa muitas conversões simultâneas (HTTP 429)
let queue = Promise.resolve();
const queued = fn => { const p = queue.then(fn, fn); queue = p.catch(() => {}).then(() => new Promise(r => setTimeout(r, 350))); return p; };

// Um mesmo feed pode servir várias editorias (a CNN Brasil tem um feed só): baixa uma vez a cada 2 minutos
const feedMemo = new Map();
function rawFeed(url){
  const m = feedMemo.get(url);
  if (m && Date.now() - m.ts < 120000) return m.p;
  const p = (async () => {
    const r = await viaProxy(url);
    if (r) return parseRSS(decodeFeed(await r.arrayBuffer(), r.headers.get('content-type')), url);
    return viaRss2json(url);
  })();
  feedMemo.set(url, { ts: Date.now(), p });
  p.catch(() => feedMemo.delete(url));
  return p;
}
// Alguns feeds (Folha) vêm em ISO-8859-1: respeita o charset do cabeçalho ou da declaração XML
function decodeFeed(buf, ct){
  const head = new TextDecoder('latin1').decode(buf.slice(0, 300));
  const cs = (ct || '').match(/charset=([\w-]+)/i)?.[1] || head.match(/encoding=["']([\w-]+)/i)?.[1] || 'utf-8';
  try { return new TextDecoder(cs).decode(buf); } catch { return new TextDecoder().decode(buf); }
}
async function fetchFeed(src){
  const url = src.url || src, name = src.name || '';
  let items = safeItems(await rawFeed(url));
  if (src.path) items = items.filter(i => { try { return new URL(i.link).pathname.includes(src.path); } catch { return false; } });
  // match: só matérias cujo título trata do tema (feeds amplos de saúde/ciência)
  if (src.match) { try { const re = new RegExp(src.match, 'i'); items = items.filter(i => re.test(i.title)); } catch {} }
  return name ? items.map(i => ({ ...i, source: /news\.google\./.test(url) ? i.source : name })) : items;
}
function viaRss2json(url){
  return queued(async () => {
    const r = await fetch(RSS2JSON + encodeURIComponent(url), { signal: timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (j.status !== 'ok') throw new Error(j.message || 'HTTP ' + r.status);
    const isGoogle = /news\.google\./.test(url);
    return j.items.map(it => {
      const { title, source } = splitTitle(it.title, isGoogle ? '' : cleanChan(j.feed?.title || '', url));
      const img = it.thumbnail || (/(jpe?g|png|webp)/i.test(it.enclosure?.type || it.enclosure?.link || '') ? it.enclosure.link : '') || firstImgIn(it.description) || firstImgIn(it.content);
      // rss2json devolve pubDate em UTC, sem fuso
      return { title, source, link: it.link, body: isGoogle ? '' : (it.content || it.description || ''), image: !isGoogle && isImg(img) ? img : '', date: Date.parse(it.pubDate.replace(' ', 'T') + 'Z') || Date.now() };
    });
  });
}

async function fetchJSON(url){
  try {
    const r = await fetch(url, { signal: timeout(15000) });
    if (r.ok) return await r.json();
  } catch {}
  const p = await viaProxy(url);
  if (p) return p.json();
  throw new Error('Sem resposta da fonte de dados esportivos');
}

/* ---------- notícias (cache stale-while-revalidate) ---------- */
const inflight = {};
function cachedNews(id){ return store.get('news:' + id, null); }

async function loadTopic(topic, force){
  const c = cachedNews(topic.id);
  if (!force && c && Date.now() - c.ts < CFG.ttlMinutes * 60000) return c;
  if (inflight[topic.id]) return inflight[topic.id];
  inflight[topic.id] = (async () => {
    // Feeds diretos primeiro (estáveis); buscas do Google depois (amplas, às vezes limitadas)
    // Sem proxy próprio, as buscas do Google são puladas: o Google bloqueia o rss2json com frequência
    const hasProxy = await probeProxy();
    const urls = [...(topic.feeds || []), ...(hasProxy ? (topic.queries || []).map(gnews) : [])];
    const results = await Promise.allSettled(urls.map(fetchFeed));
    const seen = new Set(), items = [];
    for (const r of results) if (r.status === 'fulfilled') for (const it of r.value) {
      const key = it.title.toLowerCase().replace(/\W+/g, '').slice(0, 60);
      if (!it.title || seen.has(key)) continue;
      seen.add(key); items.push(it);
    }
    if (!items.length) {
      if (c) return { ...c, stale: true };
      throw new Error(results.find(r => r.status === 'rejected')?.reason?.message || 'Nenhuma notícia encontrada');
    }
    items.sort((a, b) => b.date - a.date);
    const top = items.slice(0, 40);
    for (const it of top) if (it.body) { bodies.set(it.link, it.body); idb.put(it.link, { html: it.body, ts: Date.now() }); }
    const data = { ts: Date.now(), items: top.map(({ body, ...rest }) => rest) };
    store.set('news:' + topic.id, data);
    return data;
  })().finally(() => delete inflight[topic.id]);
  return inflight[topic.id];
}

/* ---------- seções (Esportes é montada a partir das subeditorias) ---------- */
/* ---------- preferências (tela de Configurações) ---------- */
const prefs = {
  get team(){ return store.get('team', null); },          // { id, name, abbr, logo } ou null
  get only24(){ return store.get('only24', false); }       // esconder notícias com mais de 24 h
};
const DAY = 24 * 3600e3;
const fresh = items => prefs.only24 ? items.filter(i => Date.now() - i.date < DAY) : items;
const emptyMsg = () => prefs.only24 ? 'Nenhuma notícia nas últimas 24 horas.' : 'Nada encontrado.';
const teamRe = () => {
  const t = prefs.team; if (!t || t.id === CFG.teamId) return null;
  const c = CFG.teams?.[t.id] || {};
  try { return new RegExp(c.re || t.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), c.cs ? '' : 'i'); } catch { return null; }
};
// Subeditoria do time do coração, logo depois do Corinthians
function teamSub(){
  const t = prefs.team; if (!t || t.id === CFG.teamId) return null;
  const c = CFG.teams?.[t.id] || {};
  return { id: 'esp-time', name: t.name, color: '#0b6e4f', team: t.id,
    feeds: c.ge ? [{ url: `https://ge.globo.com/rss/ge/${c.ge}/`, name: 'ge' }] : [],
    queries: [c.q || `"${t.name}" futebol`] };
}
function applyTeam(){
  const esp = CFG.topics.find(t => t.id === 'esportes'); if (!esp) return;
  esp.subs = esp.subs.filter(s => s.id !== 'esp-time');
  const ts = teamSub(); if (ts) esp.subs.splice(1, 0, ts);
  ALL_TOPICS = [...CFG.topics, ...(CFG.pools || []).map(p => ({ ...p, hidden: true }))]
    .flatMap(t => t.subs ? [t, ...t.subs.map(s => ({ ...s, parent: t.id, kicker: t.kicker }))] : [t]);
}
let ALL_TOPICS = [];
applyTeam();
// ids antigos (matérias baixadas em versões anteriores)
const ALIAS = { direito: 'juridico', oeste: 'locais', corinthians: 'esp-corinthians', motocross: 'esp-motocross' };
const topicById = id => ALL_TOPICS.find(t => t.id === (ALIAS[id] || id));
const PESCA = /\bpesca|pescador|pescaria|tucunar|\banzol/i;
const titleKey = t => t.toLowerCase().replace(/\W+/g, '').slice(0, 60);
async function loadSection(t, force){
  if (!t.subs) return loadTopic(t, force).then(d => ({ ...d, items: fresh(d.items) }));
  const rs = await Promise.allSettled(t.subs.map(s => loadTopic(s, force)));
  const groups = {}; let ts = Date.now(), any = false;
  t.subs.forEach((s, i) => {
    const ok = rs[i].status === 'fulfilled';
    groups[s.id] = ok ? fresh(rs[i].value.items).map(it => ({ ...it, topic: s.id, sub: s.name })) : [];
    if (ok) { any = true; ts = Math.min(ts, rs[i].value.ts); }
  });
  if (!any) throw new Error(rs.find(r => r.status === 'rejected')?.reason?.message || 'Nenhuma notícia encontrada');
  // notícias de pesca que chegam pelos feeds gerais vão para a subeditoria Pesca
  if (groups['esp-pesca']) for (const k of Object.keys(groups)) if (k !== 'esp-pesca') {
    groups['esp-pesca'].push(...groups[k].filter(i => PESCA.test(i.title)).map(i => ({ ...i, topic: 'esp-pesca', sub: 'Pesca' })));
    groups[k] = groups[k].filter(i => !PESCA.test(i.title));
  }
  // manchetes do time do coração que chegam pelos feeds gerais (ge, ESPN, CNN, Folha) vão para a seção dele
  const tre = teamRe();
  if (tre && groups['esp-time'] && groups['esp-geral']) {
    const sub = t.subs.find(s => s.id === 'esp-time')?.name || '';
    groups['esp-time'].push(...groups['esp-geral'].filter(i => tre.test(i.title)).map(i => ({ ...i, topic: 'esp-time', sub })));
    groups['esp-geral'] = groups['esp-geral'].filter(i => !tre.test(i.title));
  }
  // a mesma notícia em duas subeditorias fica só na primeira (Corinthians > Motocross > Pesca > Mais esportes)
  const seen = new Set();
  for (const s of t.subs) groups[s.id] = groups[s.id].filter(i => { const k = titleKey(i.title); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => b.date - a.date);
  return { ts, groups, items: Object.values(groups).flat().sort((a, b) => b.date - a.date) };
}
// 4 notícias de Esportes para a capa: Corinthians em destaque, depois motocross, pesca e geral
function pickSports(d, n = 4){
  const g = d.groups, out = [];
  const take = (id, k) => { for (const i of (g[id] || [])) { if (out.length >= n || k <= 0) break; if (!out.includes(i)) { out.push(i); k--; } } };
  take('esp-corinthians', 2); take('esp-time', 1); take('esp-motocross', 1); take('esp-pesca', 1); take('esp-geral', n);
  take('esp-corinthians', n); take('esp-motocross', n);
  // outras seções com subeditorias (Almanaque): uma de cada, na ordem, com a ordem de prioridade da config
  const keys = Object.keys(g).filter(k => !k.startsWith('esp-'));
  const prio = d.prio || keys;
  for (let round = 0; out.length < n && round < 6; round++) for (const k of prio) { const i = (g[k] || []).filter(x => !out.includes(x))[0]; if (i && out.length < n) out.push(i); }
  return out;
}

/* ---------- salvos ---------- */
/* ---------- corpo das matérias: memória + IndexedDB (não cabe no localStorage) ---------- */
const bodies = new Map();
const idb = (() => {
  let dbp;
  const open = () => dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('kazetta', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('bodies');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('bodies', mode), req = fn(t.objectStore('bodies'));
      t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error);
    });
  };
  return {
    get: k => run('readonly', st => st.get(k)).catch(() => null),
    put: (k, v) => run('readwrite', st => st.put(v, k)).catch(() => {}),
    // apaga textos com mais de 5 dias, menos os das notícias salvas
    prune: keep => run('readwrite', st => {
      const c = st.openCursor();
      c.onsuccess = () => { const cur = c.result; if (!cur) return;
        if (Date.now() - (cur.value?.ts || 0) > 5 * 864e5 && !keep.has(cur.key)) cur.delete(); cur.continue(); };
    }).catch(() => {})
  };
})();

/* ---------- baixadas: texto + fotos guardados no aparelho para ler offline ---------- */
const OFFLINE_CACHE = 'kazetta-offline';
let saved = store.get('saved', []);
const isSaved = link => saved.some(s => s.link === link);
const busy = new Set();
const imgsIn = html => [...(html || '').matchAll(/<img[^>]+src=["']([^"']+)/gi)].map(m => m[1].replace(/&amp;/g, '&'));

async function downloadItem(it){
  if (busy.has(it.link)) return;
  if (isSaved(it.link)) return removeDownload(it);
  busy.add(it.link); syncDlButtons(it.link);
  toast('Baixando a matéria…');
  try {
    await ensureLibs();
    let html = bodies.get(it.link) || (await idb.get(it.link))?.html || '';
    let image = it.image || '', title = it.title;
    if (textLen(html) < 700 || looksCut(html)) {
      const got = await fetchFullArticle(it.link).catch(() => null);
      if (got && textLen(got.html) >= 500 && textLen(got.html) > textLen(html)) {
        html = got.html;
        if (!image && isImg(got.image)) image = got.image;
        if (got.title && (it.placeholder || /news\.google\./.test(it.link))) title = got.title;
      }
    }
    if (textLen(html) < 80) { toast(navigator.onLine ? 'Não foi possível baixar o texto desta matéria' : 'Sem internet para baixar agora'); return; }
    bodies.set(it.link, html);
    await idb.put(it.link, { html, ts: Date.now(), offline: true });
    // fotos: a principal e até 5 do texto
    const imgs = [...new Set([image, ...imgsIn(html)].filter(isImg))].slice(0, 6);
    try {
      const c = await caches.open(OFFLINE_CACHE);
      // pelo proxy a cópia fica "legível" (serve também para o cartão de compartilhamento offline); sem proxy, cópia opaca
      const viaP = await probeProxy();
      await Promise.all(imgs.map(async u => {
        if (viaP) { try { const r = await fetch('api/proxy?mode=image&url=' + encodeURIComponent(u)); if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return c.put(u, r); } catch {} }
        return fetch(u, { mode: 'no-cors', referrerPolicy: 'no-referrer' }).then(r => c.put(u, r)).catch(() => {});
      }));
    } catch {}
    saved = [{ ...it, title, image, imgs, savedAt: Date.now() }, ...saved.filter(x => x.link !== it.link)].slice(0, 300);
    store.set('saved', saved); syncDlCount();
    toast('Baixada: disponível sem internet');
  } finally {
    busy.delete(it.link); syncDlButtons(it.link);
    if (route === 'salvos') renderSaved();
  }
}
function removeDownload(it){
  const entry = saved.find(x => x.link === it.link);
  saved = saved.filter(x => x.link !== it.link);
  store.set('saved', saved); syncDlCount();
  try { caches.open(OFFLINE_CACHE).then(c => (entry?.imgs || []).forEach(u => c.delete(u))); } catch {}
  toast('Removida das baixadas');
  syncDlButtons(it.link);
  if (route === 'salvos') renderSaved();
}
function syncDlButtons(link){
  const s = isSaved(link), b = busy.has(link);
  document.querySelectorAll(`[data-save="${CSS.escape(link)}"]`).forEach(btn => {
    btn.setAttribute('aria-pressed', s); btn.classList.toggle('busy', b);
    btn.setAttribute('aria-label', b ? 'Baixando…' : s ? 'Remover das baixadas' : 'Baixar para ler offline');
    btn.title = btn.getAttribute('aria-label');
  });
  if (readerItem?.link === link) syncReaderSave();
}

/* ---------- render: notícias ---------- */
const itemIndex = new Map();
const DL_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path class="dl-arrow" d="M12 4v11m-5-5 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path class="dl-check" d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 20h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
const picHTML = (it, eager) => it.image
  ? `<a class="pic" href="${esc(it.link)}" tabindex="-1" aria-hidden="true"><img src="${esc(it.image)}" alt="" ${eager ? '' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" onerror="this.closest('.pic').remove()"></a>` : '';
// variantes: 'row' (lista, foto pequena à direita), 'card' (foto em cima), 'big' (manchete grande)
function storyHTML(it, topic, variant = 'row', withDek = false){
  if (it.sub || !topic) topic = topicById(it.topic) || topic;
  itemIndex.set(it.link, { ...it, topic: topic?.id ?? it.topic });
  const s = isSaved(it.link), lbl = s ? 'Remover das baixadas' : 'Baixar para ler offline';
  const dek = withDek ? excerpt(bodies.get(it.link), variant === 'big' ? 260 : 150, it.title) : '';
  return `<article class="story ${variant}${readSet.has(it.link) ? ' read' : ''}${it.image ? ' has-pic' : ''}" style="--c:${topic?.color || 'var(--ink)'}">
    ${picHTML(it, variant === 'big')}
    <div class="txt">
      <h3><a href="${esc(it.link)}">${esc(it.title)}</a></h3>
      ${dek ? `<p class="dek">${esc(dek)}</p>` : ''}
      <div class="src">${it.sub || it.area ? `<span class="tag">${esc(it.sub || it.area)}</span>` : ''}${it.source ? `<b>${esc(it.source)}</b><span>·</span>` : ''}<time datetime="${new Date(it.date).toISOString()}">${fmtAgo(it.date)}</time>${s ? '<span class="off">· disponível offline</span>' : ''}</div>
    </div>
    <button class="save" type="button" data-save="${esc(it.link)}" aria-pressed="${s}" aria-label="${lbl}" title="${lbl}">${DL_ICON}</button>
  </article>`;
}
const filterQ = items => {
  const q = $('#q').value.trim().toLowerCase();
  return q ? items.filter(i => (i.title + ' ' + i.source).toLowerCase().includes(q)) : items;
};
const errorNote = (msg, retry) => `<div class="note"><strong>Não foi possível carregar agora.</strong> ${esc(msg)}<br>
  <button class="btn" type="button" data-retry="${retry}">Tentar de novo</button></div>`;

/* ---------- telas esqueleto: a página aparece no formato final enquanto as notícias chegam ---------- */
const SK = {
  line: (w = '100%', h = 14) => `<span class="sk sk-line" style="width:${w};height:${h}px"></span>`,
  pic: (r = '16/9') => `<span class="sk sk-pic" style="aspect-ratio:${r}"></span>`,
  row: () => `<div class="sk-row"><span class="sk sk-thumb"></span><div class="sk-col">${SK.line('94%', 17)}${SK.line('72%', 17)}${SK.line('38%', 11)}</div></div>`,
  card: () => `<div class="sk-card">${SK.pic('3/2')}${SK.line('92%', 17)}${SK.line('74%', 17)}${SK.line('40%', 11)}</div>`,
  lead: () => `<div class="sk-lead"><div class="sk-col">${SK.pic('16/9')}${SK.line('88%', 30)}${SK.line('62%', 30)}${SK.line('100%', 13)}${SK.line('92%', 13)}${SK.line('35%', 11)}</div><div class="sk-side">${SK.row()}${SK.row()}${SK.row()}</div></div>`,
  cards: n => `<div class="sk-cards">${Array.from({ length: n }, SK.card).join('')}</div>`,
  head: () => `<div class="sk-head">${SK.line('170px', 26)}${SK.line('120px', 11)}</div>`,
  table: n => `<div class="sk-table">${Array.from({ length: n }, (_, i) => `<div class="sk-tr">${SK.line('22px', 13)}<span class="sk sk-dot"></span>${SK.line(`${55 + (i * 37) % 30}%`, 13)}${SK.line('28px', 13)}</div>`).join('')}</div>`
};
function skeleton(kind, label = 'Carregando notícias…'){
  const body = {
    capa: () => `<span class="sk sk-rates"></span>${SK.lead()}${SK.head()}${SK.cards(4)}`,
    topic: () => `${SK.lead()}${SK.cards(4)}`,
    edicao: () => `<div class="sk-center">${SK.line('110px', 11)}${SK.line('min(440px,80%)', 36)}${SK.line('min(300px,60%)', 11)}</div>${SK.lead()}${SK.head()}${SK.cards(5)}`,
    caderno: () => `<span class="sk sk-cover"></span>${SK.head()}${SK.lead()}${SK.head()}${SK.cards(3)}`,
    table: () => SK.table(10),
    list: () => `${SK.row()}${SK.row()}${SK.row()}`,
    mini: () => SK.table(6),
    reader: () => `<div class="sk-col">${['100%', '96%', '98%', '74%', '', '100%', '93%', '97%', '61%'].map(w => w ? SK.line(w, 15) : '<span class="sk-gap"></span>').join('')}</div>`
  }[kind] || (() => SK.cards(4));
  return `<div class="skeleton sk-${kind}" role="status" aria-busy="true"><span class="sr">${esc(label)}</span>${body()}</div>`;
}

// A capa se monta aos poucos: cada editoria aparece assim que chega
let frontGen = 0;
async function renderFront(force){
  const gen = ++frontGen;
  main.innerHTML = skeleton('capa', 'Montando a capa…');
  const blocks = CFG.topics.map(t => ({ t, d: null, err: '', pending: true }));
  let tm;
  const paint = () => { clearTimeout(tm); tm = setTimeout(() => { if (route === 'capa' && gen === frontGen) paintFront(blocks); }, 150); };
  await Promise.allSettled(blocks.map(b => loadSection(b.t, force)
    .then(d => { b.d = d; }).catch(e => { b.err = e.message; })
    .finally(() => { b.pending = false; paint(); })));
}

let timaoHTML = '';

/* ---------- cotação do dólar (AwesomeAPI), atualizada a cada minuto ---------- */
const RATES_URL = 'https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL';
let ratesHTML = (() => { const c = store.get('rates', null); return c ? renderRates(c) : '<p class="rates-wait">Carregando cotação…</p>'; })();
function renderRates(d){
  const brl = v => (+v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 4, maximumFractionDigits: 4 });
  const pct = v => `${+v > 0 ? '▲' : +v < 0 ? '▼' : '■'} ${Math.abs(+v).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  const cls = v => +v > 0 ? 'up' : +v < 0 ? 'down' : '';
  const u = d.USDBRL, e = d.EURBRL;
  const when = u.create_date ? new Date(u.create_date.replace(' ', 'T') + '-03:00').toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  return `<div class="rate main"><span class="rate-n">Dólar comercial</span><strong class="rate-v">${brl(u.bid)}</strong><span class="rate-p ${cls(u.pctChange)}">${pct(u.pctChange)} hoje</span>
      <span class="rate-r">mín. ${brl(u.low)} · máx. ${brl(u.high)}</span></div>
    ${e ? `<div class="rate"><span class="rate-n">Euro</span><strong class="rate-v">${brl(e.bid)}</strong><span class="rate-p ${cls(e.pctChange)}">${pct(e.pctChange)}</span></div>` : ''}
    <p class="rate-t">${when ? `Cotação das ${when}` : ''} · AwesomeAPI${navigator.onLine ? '' : ' · sem internet: último valor salvo'}</p>`;
}
async function updateRates(){
  try {
    const r = await fetch(RATES_URL, { cache: 'no-store', signal: timeout(10000) });
    if (!r.ok) throw 0;
    const d = await r.json(); if (!d.USDBRL) throw 0;
    const changed = store.get('rates', null)?.USDBRL?.bid !== d.USDBRL.bid;
    store.set('rates', d); ratesHTML = renderRates(d);
    const box = $('#rates'); if (box) { box.innerHTML = ratesHTML; if (changed) { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); } }
  } catch {}
}
setInterval(() => { if (document.visibilityState === 'visible' && route === 'capa') updateRates(); }, 60000);
const excerpt = (html, n, title = '') => {
  const d = document.createElement('div');
  d.innerHTML = window.DOMPurify ? DOMPurify.sanitize((html || '').replace(/<\/(p|div|h\d|li)>/gi, '</$1> '), { FORBID_TAGS: ['img'] }) : '';
  let t = d.textContent.replace(/\s+/g, ' ').trim();
  // não repete o título no começo do resumo
  if (title && t.toLowerCase().startsWith(title.toLowerCase())) t = t.slice(title.length).replace(/^[\s.:–-]+/, '');
  return t.length > n ? t.slice(0, t.lastIndexOf(' ', n)) + '…' : t;
};
function paintFront(blocks){
  const ok = blocks.filter(b => b.d?.items.length);
  if (!ok.length) {
    if (blocks.some(b => b.pending)) return;
    main.innerHTML = errorNote(blocks.find(b => b.err)?.err || 'Verifique sua conexão.', 'capa'); return;
  }
  // Manchete: prefere notícia com foto das últimas 12 h; ao lado, a 1ª de cada outra editoria
  const firsts = ok.map(b => { const pool = b.d.groups ? pickSports(b.d, 6) : b.d.items;
      return { ...(pool.find(i => i.image && Date.now() - i.date < 12 * 3600e3) || pool[0]), t: b.t }; })
    .sort((a, b) => (!!b.image - !!a.image) || (b.date - a.date));
  const lead = firsts[0];
  const side = firsts.slice(1, 5).sort((a, b) => b.date - a.date);
  const used = new Set(firsts.slice(0, 5).map(f => f.link));
  { const { t, ...it } = lead; itemIndex.set(it.link, { ...it, topic: it.topic || t.id }); }
  const kick = t => `<p class="kicker" style="--c:${t.color}">${esc(t.name)}</p>`;
  main.innerHTML = `
    <section class="rates" id="rates" aria-label="Cotações">${ratesHTML}</section>
    <section class="front" aria-label="Destaques">
      <div class="lead" style="--c:${lead.t.color}">
        ${picHTML(lead, true)}
        ${kick(lead.t)}
        <h2><a href="${esc(lead.link)}">${esc(lead.title)}</a></h2>
        ${(d => d ? `<p class="dek">${esc(d)}</p>` : '')(excerpt(bodies.get(lead.link), lead.image ? 220 : 320, lead.title))}
        <div class="src">${lead.source ? `<b>${esc(lead.source)}</b><span>·</span>` : ''}${fmtAgo(lead.date)}</div>
      </div>
      <div class="lead-side">${side.map(f => `<div class="side-item">${kick(f.t)}${storyHTML(f, f.t, 'row')}</div>`).join('')}</div>
    </section>
    ${blocks.map((b, bi) => (bi === 2 ? '<section class="topic-band game-band" id="game"></section>' : '') + `
      <section class="topic-band" style="--c:${b.t.color}">
        <div class="sec-head"><h2>${esc(b.t.name)}</h2><span class="meta">${esc(b.t.kicker)}</span><a class="more" href="#${b.t.id}">Ver tudo →</a></div>
        ${b.d ? (items => items.length ? `<div class="cards">${items.map(i => storyHTML(i, b.t, 'card')).join('')}</div>` : `<p class="empty">${emptyMsg()}</p>`)(
              b.d.groups ? pickSports({ groups: Object.fromEntries(Object.entries(b.d.groups).map(([k, v]) => [k, filterQ(v.filter(i => !used.has(i.link)))])) })
              : filterQ(b.d.items.filter(i => !used.has(i.link))).sort((x, y) => (!!y.image - !!x.image) || (y.date - x.date)).slice(0, 4).sort((x, y) => y.date - x.date))
              : b.pending ? skeleton('list') : errorNote(b.err || '', b.t.id)}
      </section>`).join('')}
    <section class="topic-band" id="capa-timao" style="--c:var(--ink)">${timaoHTML}</section>`;
  setStatus(Math.min(...ok.map(b => b.d.ts)));
  if (!paintFront.ratesOnce) { paintFront.ratesOnce = true; updateRates(); }
  try { window.KZGame?.mount($('#game')); } catch {}
  if (!blocks.some(b => b.pending)) miniTable();
}

async function renderSports(topic, force){
  main.innerHTML = `<div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2><span class="meta">${esc(topic.kicker)}</span></div>${skeleton(topic.layout === 'almanaque' ? 'caderno' : 'topic')}`;
  let d;
  try { d = await loadSection(topic, force); }
  catch (e) { if (route === topic.id) main.innerHTML = main.firstElementChild.outerHTML + errorNote(e.message, topic.id); }
  if (route !== topic.id) return;
  const tablesBox = '<section class="topic-band" id="tabelas"><div id="tablesBox"></div></section>';
  const worldBox = `<section class="topic-band world-band" id="mundo" aria-label="Outros campeonatos"></section>`;
  if (!d) { main.insertAdjacentHTML('beforeend', tablesBox + worldBox); renderTables(force, $('#tablesBox')); renderWorld(force); return; }
  const G = Object.fromEntries(Object.entries(d.groups).map(([k, v]) => [k, filterQ(v)]));
  const cor = G['esp-corinthians'] || [];
  const li = cor.findIndex(i => i.image && Date.now() - i.date < 24 * 3600e3);
  const lead = cor[li >= 0 ? li : 0] || pickSports({ groups: G }, 1)[0];
  if (!lead) {
    main.innerHTML = `<div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2><span class="meta">${esc(topic.kicker)}</span></div><p class="empty">${emptyMsg()}</p>${tablesBox}${worldBox}`;
    renderTables(force, $('#tablesBox')); renderWorld(force); return;
  }
  const side = pickSports({ groups: Object.fromEntries(Object.entries(G).map(([k, v]) => [k, v.filter(i => i !== lead)])) }, 4);
  const shown = new Set([lead, ...side]);
  const band = s => { const items = (G[s.id] || []).filter(i => !shown.has(i)).slice(0, s.id === 'esp-geral' ? 8 : 4);
    return `<section class="topic-band" style="--c:${s.color}"><div class="sec-head"><h2>${esc(s.name)}</h2><span class="meta">${items.length ? '' : 'sem notícias recentes'}</span></div>
      ${items.length ? `<div class="cards">${items.map(i => storyHTML({ ...i, sub: '' }, s, 'card')).join('')}</div>` : (s.id === 'esp-pesca' && !proxyOK ? '<p class="empty">As notícias de pesca vêm do Google Notícias e aparecem com o app publicado na Vercel.</p>' : '')}</section>`; };
  main.innerHTML = `
    <div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2><span class="meta">${esc(topic.kicker)} · <a href="#tabelas" class="jump">Tabelas do Timão ↓</a></span></div>
    ${lead ? `<div class="topic-top">${storyHTML(lead, topicById(lead.topic), 'big', true)}<div class="topic-side">${side.map(i => storyHTML(i, null, 'row')).join('')}</div></div>` : ''}
    ${band(topicById('esp-corinthians'))}${tablesBox}${worldBox}${topic.subs.filter(s => s.id !== 'esp-corinthians').map(band).join('')}`;
  setStatus(d.ts);
  renderTables(force, $('#tablesBox'));
  renderWorld(force);
  if (location.hash === '#tabelas') $('#tabelas')?.scrollIntoView();
}

/* ---------- Almanaque: caderno de nutrição, ciência da vida, natureza, arte e fé ---------- */
const ALM_ICONS = {
  nutricao: '<path d="M12 7c-1.5-2.2-5.5-2.4-6.8.6C3.6 11.3 6 18.5 9.2 19.6c1.1.4 1.9-.3 2.8-.3s1.7.7 2.8.3C18 18.5 20.4 11.3 18.8 7.6 17.5 4.6 13.5 4.8 12 7Z"/><path d="M12 7c0-2 1-3.6 3-4.2"/>',
  bio: '<path d="M7 3c0 6 10 6 10 12v6M17 3c0 6-10 6-10 12v6"/><path d="M8 6h8M8 18h8M9.5 9.5h5M9.5 14.5h5"/>',
  natureza: '<path d="M12 3 7 10h3l-4 6h12l-4-6h3Z"/><path d="M12 16v3"/><path d="M2 21c2-1.3 3.3-1.3 5 0s3.3 1.3 5 0 3.3-1.3 5 0 3.3 1.3 5 0"/>',
  arte: '<path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.4-1.2-1.6-1.2-2.8 0-1.1.9-1.9 2-1.9H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
  fe: '<path d="M12 2.5v19M7 8h10"/>'
};
const almIcon = k => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ALM_ICONS[k] || ''}</svg>`;
// Caixas "Para entender": orientações gerais e estáveis, escritas pelo Kazetta (não são notícias nem citações)
const ALM_GUIDE = {
  'alm-nutricao': { title: 'Como ler uma notícia de nutrição', items: [
    '<b>Que tipo de estudo é?</b> Estudo observacional mostra associação, não prova causa. Ensaio clínico com sorteio dos grupos é evidência mais forte.',
    '<b>Foi em pessoas?</b> Resultado em células ou animais ainda precisa ser confirmado em humanos.',
    '<b>Quantas pessoas e por quanto tempo?</b> Amostras pequenas e estudos curtos dizem pouco.',
    '<b>Quem pagou?</b> Veja se a pesquisa foi financiada por quem vende o produto.',
    '<b>Um estudo não muda tudo.</b> Recomendações vêm do conjunto das pesquisas. Para mudar sua dieta, fale com um nutricionista ou médico.'
  ]},
  'alm-bio': { title: 'Para entender', items: [
    '<b>Publicado ou pré-print?</b> Artigo publicado em revista científica passou pela revisão de outros cientistas; pré-print ainda não.',
    '<b>“Nova espécie”</b> quer dizer nova para a ciência: descrita e registrada formalmente pela primeira vez.'
  ]},
  'alm-natureza': { title: 'Para entender', items: [
    'Os oceanos cobrem cerca de 70% da superfície da Terra.',
    'O Oeste da Bahia fica no <b>Cerrado</b>, bioma de onde nascem rios de várias bacias brasileiras, entre elas a do São Francisco.'
  ]},
  'alm-arte': { title: 'Para entender', items: [
    'Ao ler sobre uma obra, procure autor, ano, técnica e onde ela pode ser vista.'
  ]},
  'alm-fe': { title: 'Sobre as fontes', items: [
    'Parte destas notícias vem de organizações ligadas à Igreja (ACN e Vatican News), que defendem a liberdade religiosa e têm ponto de vista próprio. Para fatos graves, confira também veículos jornalísticos.'
  ]}
};
async function renderAlmanac(topic, force){
  main.innerHTML = `<div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2><span class="meta">${esc(topic.kicker)}</span></div>${skeleton(topic.layout === 'almanaque' ? 'caderno' : 'topic')}`;
  let d;
  try { d = await loadSection(topic, force); }
  catch (e) { if (route === topic.id) main.innerHTML = main.firstElementChild.outerHTML + errorNote(e.message, topic.id); return; }
  if (route !== topic.id) return;
  const G = Object.fromEntries(Object.entries(d.groups).map(([k, v]) => [k, filterQ(v)]));
  const subs = topic.subs;
  const guide = id => { const g = ALM_GUIDE[id]; return g ? `<aside class="alm-guide"><h4>${esc(g.title)}</h4><ul>${g.items.map(i => `<li>${i}</li>`).join('')}</ul></aside>` : ''; };
  const section = (s, i) => {
    const items = (G[s.id] || []).map(x => ({ ...x, sub: '' }));
    const featured = i === 0;                         // Nutrição em destaque
    const li = Math.max(0, items.findIndex(x => x.image));
    const lead = items[li], rest = items.filter((_, k) => k !== li);
    const empty = !items.length ? `<p class="empty alm-empty">Sem notícias recentes de ${esc(s.name.toLowerCase())}.${!proxyOK && (s.queries || []).length ? ' Algumas fontes só aparecem com o app publicado na Vercel.' : ''}</p>` : '';
    return `<section class="alm-sec${featured ? ' alm-feat' : ''}" id="${esc(s.id)}" style="--c:${s.color}" aria-labelledby="h-${esc(s.id)}">
      <header class="alm-head"><span class="alm-ico">${almIcon(s.icon)}</span>
        <div><h3 id="h-${esc(s.id)}">${esc(s.name)}</h3><p>${esc(s.intro || '')}</p></div></header>
      ${empty}
      ${lead ? (featured
        ? `<div class="alm-feat-grid"><div class="alm-lead">${storyHTML(lead, s, 'big', true)}</div>
             <div class="alm-side">${rest.slice(0, 3).map(x => storyHTML(x, s, 'row')).join('')}${guide(s.id)}</div></div>
           ${rest.length > 3 ? `<div class="cards alm-cards">${rest.slice(3, 9).map(x => storyHTML(x, s, 'card')).join('')}</div>` : ''}`
        : `<div class="cards alm-cards">${[lead, ...rest].slice(0, 6).map(x => storyHTML(x, s, 'card')).join('')}</div>${guide(s.id)}`) : guide(s.id)}
    </section>`;
  };
  const day = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const total = subs.reduce((n, s) => n + (G[s.id] || []).length, 0);
  main.innerHTML = `
    <div class="almanaque">
      <header class="alm-cover">
        <p class="alm-kick">Caderno especial · ${esc(day)}</p>
        <h2 class="alm-title">Almanaque</h2>
        <p class="alm-sub">${esc(topic.kicker)}. Notícias para ler com calma e entender melhor.</p>
        <nav class="alm-index" aria-label="Seções do Almanaque">${subs.map(s => `<a href="#${esc(s.id)}" data-alm="${esc(s.id)}" style="--c:${s.color}"><span class="alm-ico sm">${almIcon(s.icon)}</span>${esc(s.name)} <small>${(G[s.id] || []).length}</small></a>`).join('')}</nav>
        <p class="alm-meta">${total} notícias${d.stale ? ' · versão salva' : ''}</p>
      </header>
      ${subs.map(section).join('')}
    </div>`;
  setStatus(d.ts);
}

/* ---------- Abas de grupo (ex.: Jurídico + Política + Economia numa aba só, no estilo do Almanaque) ---------- */
const GRP_ICONS = {
  juridico: '<path d="M12 3v18M6 21h12M5 7h14"/><path d="M5 7l-3 6a3 3 0 0 0 6 0L5 7ZM19 7l-3 6a3 3 0 0 0 6 0l-3-6Z"/>',
  politica: '<path d="M3 21h18M4 10h16M12 3 4 7.5V10h16V7.5L12 3Z"/><path d="M6.5 10v8M10 10v8M14 10v8M17.5 10v8"/>',
  economia: '<path d="M4 4v16h16"/><path d="m7 15 4-4 3 3 5-6"/><path d="M15 8h4v4"/>'
};
async function renderGroup(g, force){
  const members = g.members.map(id => CFG.topics.find(t => t.id === id)).filter(Boolean);
  main.innerHTML = `<div class="sec-head" style="--c:${g.color}"><h2>${esc(g.name)}</h2><span class="meta">${esc(g.kicker)}</span></div>${skeleton('caderno', 'Buscando notícias…')}`;
  const rs = await Promise.allSettled(members.map(t => loadSection(t, force)));
  if (route !== g.id) return;
  const data = members.map((t, i) => ({ t, d: rs[i].status === 'fulfilled' ? rs[i].value : null, err: rs[i].reason?.message || '' }));
  const icon = id => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${GRP_ICONS[id] || ''}</svg>`;
  const section = ({ t, d, err }) => {
    const items = d ? filterQ(d.items).map(i => ({ ...i, areas: areasOf(t, i) })) : [];
    // assuntos mais frequentes viram atalhos para a página completa já filtrada
    const counts = {}; for (const i of items) for (const a of i.areas) counts[a] = (counts[a] || 0) + 1;
    const top = (t.areas || []).filter(a => counts[a.name]).sort((a, b) => counts[b.name] - counts[a.name]).slice(0, 6);
    const shown = items.map(i => ({ ...i, area: i.areas[0] || '' }));
    const li = Math.max(0, shown.findIndex(i => i.image));
    const lead = shown[li], rest = shown.filter((_, k) => k !== li);
    return `<section class="alm-sec grp-sec" id="g-${esc(t.id)}" style="--c:${t.color}" aria-labelledby="gh-${esc(t.id)}">
      <header class="alm-head"><span class="alm-ico">${icon(t.id)}</span>
        <div><h3 id="gh-${esc(t.id)}">${esc(t.name)}</h3><p>${esc(t.kicker)}</p></div>
        <a class="grp-all" href="#${esc(t.id)}">Ver tudo${items.length ? ` <small>${items.length}</small>` : ''} →</a></header>
      ${t.indicators ? '<section class="ind-box" id="inds" aria-label="Indicadores econômicos"></section>' : ''}
      ${top.length ? `<div class="chips areas grp-areas" role="group" aria-label="Assuntos de ${esc(t.name)}">${top.map(a => `<button type="button" data-goarea="${esc(t.id)}|${esc(a.name)}">${esc(a.name)} <small>${counts[a.name]}</small></button>`).join('')}</div>` : ''}
      ${!d ? errorNote(err, g.id) : !lead ? `<p class="empty">${emptyMsg()}</p>` : `
        <div class="alm-feat-grid"><div class="alm-lead">${storyHTML(lead, t, 'big', true)}</div>
          <div class="alm-side">${rest.slice(0, 3).map(i => storyHTML(i, t, 'row')).join('')}</div></div>
        ${rest.length > 3 ? `<div class="cards alm-cards">${rest.slice(3, 6).map(i => storyHTML(i, t, 'card')).join('')}</div>` : ''}`}
    </section>`;
  };
  const total = data.reduce((n, x) => n + (x.d ? filterQ(x.d.items).length : 0), 0);
  main.innerHTML = `
    <div class="almanaque grupo" style="--c:${g.color}">
      <header class="alm-cover grp-cover">
        <p class="alm-kick">${esc(g.eyebrow || 'Caderno')}</p>
        <h2 class="alm-title">${esc(g.name)}</h2>
        <p class="alm-sub">${esc(g.intro || g.kicker)}</p>
        <nav class="alm-index" aria-label="Seções de ${esc(g.name)}">${members.map(t => `<a href="#g-${esc(t.id)}" data-alm="g-${esc(t.id)}" style="--c:${t.color}"><span class="alm-ico sm">${icon(t.id)}</span>${esc(t.name)} <small>${data.find(x => x.t === t).d ? filterQ(data.find(x => x.t === t).d.items).length : 0}</small></a>`).join('')}</nav>
        <p class="alm-meta">${total} notícias${data.some(x => x.d?.stale) ? ' · versão salva' : ''}</p>
      </header>
      ${data.map(section).join('')}
    </div>`;
  if ($('#inds')) paintIndicators(force);
  setStatus(Math.min(...data.filter(x => x.d).map(x => x.d.ts)) || Date.now());
}

/* ---------- subáreas das editorias (filtros no topo da página) ---------- */
// Siglas em maiúsculas (STF, PEC, IA, LEM…) são comparadas respeitando maiúsculas; o resto, não.
const areaCache = new Map();
function compileAreas(topic){
  if (!topic.areas) return null;
  if (areaCache.has(topic.id)) return areaCache.get(topic.id);
  const list = topic.areas.map(a => {
    const parts = a.re.split('|'), ac = [], ci = [];
    for (const p of parts) (/^(\\b)?[A-Z0-9][A-Z0-9\-\[\]{},.*]*(\\b)?$/.test(p) && /[A-Z]{2}/.test(p) ? ac : ci).push(p);
    const mk = (arr, fl) => { try { return arr.length ? new RegExp(arr.join('|'), fl) : null; } catch { return null; } };
    return { name: a.name, ac: mk(ac, ''), ci: mk(ci, 'i') };
  });
  areaCache.set(topic.id, list);
  return list;
}
const areasOf = (topic, it) => (compileAreas(topic) || []).filter(a => (a.ac && a.ac.test(it.title)) || (a.ci && a.ci.test(it.title))).map(a => a.name);
const areaSel = {};

/* ---------- indicadores econômicos (página Economia) ---------- */
const BCB = n => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${n}/dados/ultimos/10?formato=json`;
const brDate = s => { const [d, m, y] = s.split('/'); return new Date(+y, +m - 1, +d); };
async function loadIndicators(force){
  const c = store.get('ind', null);
  if (!force && c && Date.now() - c.ts < 5 * 60000) return c;
  const out = { ts: Date.now(), ...(c || {}) };
  const jobs = [
    fetch(RATES_URL, { cache: 'no-store', signal: timeout(10000) }).then(r => r.json()).then(d => { if (d.USDBRL) { out.rates = d; out.ratesAt = Date.now(); store.set('rates', d); } }),
    // Selic: a série 432 traz datas futuras (meta vigente até a próxima reunião); fica o valor de hoje
    fetch(BCB(432), { signal: timeout(10000) }).then(r => r.json()).then(a => { const v = a.filter(x => brDate(x.data) <= new Date()).pop() || a[0]; if (v) { out.selic = { v: +v.valor, at: Date.now() }; } }),
    fetch(BCB(13522), { signal: timeout(10000) }).then(r => r.json()).then(a => { const v = a[a.length - 1]; if (v) out.ipca = { v: +v.valor, ref: v.data, at: Date.now() }; }),
    // Ibovespa: Yahoo Finanças, só pelo proxy da Vercel (o Yahoo não aceita chamadas diretas do navegador)
    probeProxy().then(ok => ok ? fetch('api/proxy?url=' + encodeURIComponent('https://query1.finance.yahoo.com/v8/finance/chart/%5EBVSP?range=1d&interval=1d'), { signal: timeout(10000) })
      .then(r => r.ok ? r.json() : null).then(j => { const m = j?.chart?.result?.[0]?.meta; if (m?.regularMarketPrice) out.ibov = { v: m.regularMarketPrice, prev: m.chartPreviousClose || m.previousClose, t: (m.regularMarketTime || 0) * 1000, at: Date.now() }; }) : null)
  ];
  await Promise.allSettled(jobs);
  out.ts = Date.now();
  store.set('ind', out);
  return out;
}
function indicatorsHTML(d){
  const n = (v, dg = 2) => (+v).toLocaleString('pt-BR', { minimumFractionDigits: dg, maximumFractionDigits: dg });
  const hm = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const old = t => !t || Date.now() - t > 30 * 60000;   // mais de 30 min: não é "agora"
  const chg = p => `<span class="rate-p ${+p > 0 ? 'up' : +p < 0 ? 'down' : ''}">${+p > 0 ? '▲' : +p < 0 ? '▼' : '■'} ${n(Math.abs(+p))}%</span>`;
  const tile = (name, val, extra, note, stale) => `<div class="ind${stale ? ' stale' : ''}"><span class="ind-n">${name}</span><strong class="ind-v">${val}</strong>${extra || ''}<span class="ind-t">${note}</span></div>`;
  const u = d.rates?.USDBRL, e = d.rates?.EURBRL;
  const rt = u?.create_date ? Date.parse(u.create_date.replace(' ', 'T') + '-03:00') : d.ratesAt;
  const tiles = [
    u ? tile('Dólar comercial', 'R$ ' + n(u.bid, 4), chg(u.pctChange), `AwesomeAPI · ${old(d.ratesAt) ? 'salvo às ' : ''}${hm(rt)}`, old(d.ratesAt)) : '',
    e ? tile('Euro', 'R$ ' + n(e.bid, 4), chg(e.pctChange), `AwesomeAPI · ${old(d.ratesAt) ? 'salvo às ' : ''}${hm(rt)}`, old(d.ratesAt)) : '',
    d.ibov ? tile('Ibovespa', n(d.ibov.v, 0) + ' pts', d.ibov.prev ? chg((d.ibov.v / d.ibov.prev - 1) * 100) : '', `Yahoo Finanças · pregão de ${new Date(d.ibov.t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} (com atraso)`, old(d.ibov.at))
           : tile('Ibovespa', '—', '', 'Disponível com o app publicado na Vercel', true),
    d.selic ? tile('Selic (meta)', n(d.selic.v) + '% a.a.', '', 'Banco Central · taxa vigente', false) : '',
    d.ipca ? tile('IPCA 12 meses', n(d.ipca.v) + '%', '', `Banco Central · referência ${brDate(d.ipca.ref).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}`, false) : ''
  ].join('');
  return tiles ? `<div class="inds">${tiles}</div><p class="ind-foot">${navigator.onLine ? '' : 'Sem internet: valores salvos, não são cotações atuais. '}Cotações de câmbio e bolsa mudam ao longo do dia; Selic e IPCA são os últimos dados oficiais divulgados.</p>` : '';
}
async function paintIndicators(force){
  const box = $('#inds'); if (!box) return;
  const c = store.get('ind', null);
  if (c) box.innerHTML = indicatorsHTML(c);
  try { const d = await loadIndicators(force); if ($('#inds')) $('#inds').innerHTML = indicatorsHTML(d); }
  catch { if (!c) box.remove(); }
}
setInterval(() => { if (document.visibilityState === 'visible' && (route === 'economia' || (groupOf('economia')?.id === route))) paintIndicators(true); }, 120000);

async function renderTopic(topic, force){
  main.innerHTML = `<div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2><span class="meta">${esc(topic.kicker)}</span></div>${topic.indicators ? '<section class="ind-box" id="inds" aria-label="Indicadores econômicos"></section>' : ''}${skeleton('topic')}`;
  if (topic.indicators) paintIndicators(force);
  let d;
  try { d = await loadSection(topic, force); }
  catch (e) { if (route === topic.id) { $('.skeleton')?.remove(); main.insertAdjacentHTML('beforeend', errorNote(e.message, topic.id)); } return; }
  if (route !== topic.id) return;
  paintTopic(topic, d);
}
function paintTopic(topic, d){
  const all = filterQ(d.items).map(i => ({ ...i, areas: areasOf(topic, i) }));
  // filtros: só subáreas com notícia
  const counts = {}; for (const i of all) for (const a of i.areas) counts[a] = (counts[a] || 0) + 1;
  const chips = (topic.areas || []).filter(a => counts[a.name]);
  let sel = areaSel[topic.id]; if (sel && !counts[sel]) sel = areaSel[topic.id] = '';
  const items = (sel ? all.filter(i => i.areas.includes(sel)) : all).map(i => ({ ...i, area: sel || i.areas[0] || '' }));
  const indBox = $('#inds')?.outerHTML || '';
  const grp = groupOf(topic.id);
  main.innerHTML = `
    ${grp ? `<a class="crumb" href="#${esc(grp.id)}">← ${esc(grp.name)}</a>` : ''}
    <div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2>
      <span class="meta">${esc(topic.kicker)} · ${items.length} notícias${d.stale ? ' · versão salva' : ''}</span></div>
    ${indBox}
    ${chips.length > 1 ? `<div class="chips areas" role="group" aria-label="Assuntos de ${esc(topic.name)}">
      <button type="button" data-area="" aria-pressed="${!sel}">Tudo</button>${chips.map(a => `<button type="button" data-area="${esc(a.name)}" aria-pressed="${sel === a.name}">${esc(a.name)} <small>${counts[a.name]}</small></button>`).join('')}</div>` : ''}
    ${items.length ? (() => {
        // abre com a notícia mais recente que tem foto; o resto em cartões
        const li = Math.max(0, items.findIndex(i => i.image && Date.now() - i.date < 24 * 3600e3));
        const rest = items.filter((_, k) => k !== li);
        return `<div class="topic-top">${storyHTML(items[li], topic, 'big', true)}
          <div class="topic-side">${rest.slice(0, 4).map(i => storyHTML(i, topic, 'row')).join('')}</div></div>
          <div class="cards">${rest.slice(4).map(i => storyHTML(i, topic, 'card')).join('')}</div>`;
      })() : `<p class="empty">${$('#q').value.trim() ? 'Nenhuma manchete corresponde à busca.' : emptyMsg()}</p>`}`;
  paintTopic.last = { topic, d };
  setStatus(d.ts);
}

function renderSaved(){
  const items = filterQ(saved);
  main.innerHTML = `<p class="back"><a href="#capa">← Voltar para a capa</a></p><div class="sec-head"><h2>Baixadas</h2><span class="meta">${saved.length} ${saved.length === 1 ? 'matéria guardada' : 'matérias guardadas'} neste aparelho · abrem sem internet</span></div>
    ${items.length ? `<div class="cards">${items.map(i => storyHTML(i, topicById(i.topic), 'card')).join('')}</div>`
                   : `<div class="empty-dl"><p><strong>Nenhuma matéria baixada ainda.</strong></p>
                      <p>Toque no ícone ${DL_ICON} ao lado de uma notícia, ou em <strong>Baixar</strong> dentro da matéria, para guardar o texto e as fotos e ler mesmo sem internet.</p></div>`}`;
}

/* ---------- esportes ---------- */
const STAGES = { 'group stage': 'Fase de grupos', '1st phase': '1ª fase', '2nd phase': '2ª fase', 'round of 32': '16 avos', 'round of 16': 'Oitavas',
  'quarterfinals': 'Quartas', 'semifinals': 'Semifinal', 'final': 'Final', 'knockout round play-offs': 'Repescagem', 'regular season': '' };
const ptStage = s => { const k = (s || '').toLowerCase().trim(); return k in STAGES ? STAGES[k] : s; };
const teamLogo = t => t?.logos?.[0]?.href || t?.logo || '';
const stat = (e, n) => e.stats.find(s => s.name === n)?.displayValue ?? '';

async function loadStandings(comp, force){
  const key = 'std:' + comp.id, c = store.get(key, null);
  if (!force && c && Date.now() - c.ts < 30 * 60000) return c.data;
  try {
    const j = await fetchJSON(`${ESPN}/v2/sports/soccer/${comp.id}/standings`);
    const data = (j.children || []).map(g => ({
      name: g.name,
      rows: g.standings.entries.map(e => ({
        id: e.team.id, name: e.team.shortDisplayName || e.team.displayName, logo: teamLogo(e.team),
        rank: +stat(e, 'rank') || 0, P: stat(e, 'points'), J: stat(e, 'gamesPlayed'), V: stat(e, 'wins'),
        E: stat(e, 'ties'), D: stat(e, 'losses'), GP: stat(e, 'pointsFor'), GC: stat(e, 'pointsAgainst'), SG: stat(e, 'pointDifferential')
      })).sort((a, b) => a.rank - b.rank)
    }));
    store.set(key, { ts: Date.now(), data });
    return data;
  } catch (e) { if (c) return c.data; throw e; }
}

async function loadMatches(force){
  const key = 'matches', c = store.get(key, null);
  if (!force && c && Date.now() - c.ts < 30 * 60000) return c.data;
  const urls = CFG.competitions.flatMap(comp => [
    { comp, url: `${ESPN}/site/v2/sports/soccer/${comp.id}/teams/${CFG.teamId}/schedule` },
    { comp, url: `${ESPN}/site/v2/sports/soccer/${comp.id}/teams/${CFG.teamId}/schedule?fixture=true` }
  ]);
  const res = await Promise.allSettled(urls.map(u => fetchJSON(u.url).then(j => ({ comp: u.comp, j }))));
  const map = new Map();
  for (const r of res) if (r.status === 'fulfilled') for (const ev of r.value.j.events || []) {
    const cp = ev.competitions?.[0]; if (!cp) continue;
    const side = ha => cp.competitors.find(x => x.homeAway === ha) || {};
    const h = side('home'), a = side('away');
    const sc = x => x.score?.displayValue ?? (typeof x.score === 'string' ? x.score : '');
    map.set(ev.id, {
      id: ev.id, date: ev.date, comp: r.value.comp.name, stage: ptStage(ev.seasonType?.name || ''),
      done: !!cp.status?.type?.completed, live: cp.status?.type?.state === 'in', detail: cp.status?.type?.shortDetail || '',
      venue: cp.venue?.fullName || '',
      home: { id: h.team?.id, name: h.team?.shortDisplayName || h.team?.displayName, logo: teamLogo(h.team), score: sc(h) },
      away: { id: a.team?.id, name: a.team?.shortDisplayName || a.team?.displayName, logo: teamLogo(a.team), score: sc(a) }
    });
  }
  const data = [...map.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (!data.length) { if (c) return c.data; throw new Error('Calendário indisponível'); }
  store.set(key, { ts: Date.now(), data });
  return data;
}

const teamCell = (t, me) => `<span class="team">${t.logo ? `<img src="${esc(t.logo)}" alt="" loading="lazy" width="22" height="22" onerror="this.style.visibility='hidden'">` : ''}<span>${me ? `<strong>${esc(t.name)}</strong>` : esc(t.name)}</span></span>`;

function tableHTML(group, comp, caption){
  const n = group.rows.length, z = comp.zones;
  return `<div class="tbl-wrap"><table class="std">
    ${caption ? `<caption>${esc(caption)}</caption>` : ''}
    <thead><tr><th>#</th><th class="t">Time</th><th>P</th><th>J</th><th>V</th><th class="hide-sm">E</th><th class="hide-sm">D</th><th class="hide-sm">GP</th><th class="hide-sm">GC</th><th>SG</th></tr></thead>
    <tbody>${group.rows.map(r => {
      const fav = r.id === prefs.team?.id && r.id !== CFG.teamId;
      const cls = [r.id === CFG.teamId ? 'me' : '', fav ? 'fav' : '', z && r.rank <= z.top ? 'zt' : '', z && r.rank > n - z.bottom ? 'zb' : ''].join(' ');
      return `<tr class="${cls}"><td class="pos">${r.rank}</td><td class="t">${teamCell(r, r.id === CFG.teamId || fav)}</td><td class="pts">${esc(r.P)}</td><td>${esc(r.J)}</td><td>${esc(r.V)}</td>
        <td class="hide-sm">${esc(r.E)}</td><td class="hide-sm">${esc(r.D)}</td><td class="hide-sm">${esc(r.GP)}</td><td class="hide-sm">${esc(r.GC)}</td><td>${esc(r.SG)}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function matchHTML(m){
  const me = CFG.teamId;
  const when = fmtDate(m.date, { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  let res = '';
  if (m.done && m.home.score !== '' && m.away.score !== '') {
    const mine = m.home.id === me ? m.home : m.away, other = m.home.id === me ? m.away : m.home;
    const r = +mine.score > +other.score ? 'V' : +mine.score < +other.score ? 'D' : 'E';
    res = `<span class="res ${r}" title="${{V:'Vitória',E:'Empate',D:'Derrota'}[r]}">${r}</span>`;
  }
  const center = m.done || m.live ? `${esc(m.home.score)} × ${esc(m.away.score)}${m.live ? `<small>${esc(m.detail)}</small>` : ''}`
                                  : `<small>${esc(fmtDate(m.date, { hour: '2-digit', minute: '2-digit' }))}</small>`;
  return `<div class="match">
    <span class="team h">${teamCell(m.home, m.home.id === me)}</span>
    <span class="sc">${center}</span>
    <span class="team">${teamCell(m.away, m.away.id === me)}</span>
    <span class="match-meta">${res}${esc(m.comp)}${m.stage && !/serie a|paulista|brasileir/i.test(m.stage) ? ' · ' + esc(m.stage) : ''} · ${esc(when)}${m.venue ? ' · ' + esc(m.venue) : ''}</span>
  </div>`;
}

let activeComp = store.get('comp', CFG.competitions[0].id);
let tablesBox = null;
async function renderTables(force, box = tablesBox){
  if (!box || !box.isConnected) return;
  tablesBox = box;
  box.innerHTML = `<div class="sec-head"><h2>Tabelas do Timão</h2><span class="meta">Dados: ESPN</span></div>
    <div class="chips" role="group" aria-label="Campeonato">${CFG.competitions.map(c =>
      `<button type="button" data-comp="${c.id}" aria-pressed="${c.id === activeComp}">${esc(c.name)}</button>`).join('')}</div>
    <div class="sports"><div id="tblArea">${skeleton('table', 'Carregando tabela…')}</div>
    <aside id="jogos">${skeleton('list', 'Carregando jogos…')}</aside></div>`;
  const comp = CFG.competitions.find(c => c.id === activeComp) || CFG.competitions[0];
  const area = box.querySelector('#tblArea'), jogos = box.querySelector('#jogos');
  // Tabela
  if (comp.type === 'knockout') {
    area.innerHTML = `<p class="note" style="border-color:var(--ink)">A ${esc(comp.name)} é disputada em mata-mata — não há tabela de pontos. Os confrontos do Corinthians aparecem na lista de jogos.</p>`;
  } else {
    try {
      const groups = await loadStandings(comp, force);
      const mine = groups.filter(g => g.rows.some(r => r.id === CFG.teamId));
      const others = groups.filter(g => !mine.includes(g));
      area.innerHTML = groups.length ? mine.map(g => tableHTML(g, comp, groups.length > 1 ? `${comp.name} · ${g.name.replace('Group', 'Grupo')}` : `${comp.name} ${g.name}`)).join('') +
        (comp.zones ? `<p class="legend"><span><i style="background:#1f4fe0"></i>${comp.zones.top} primeiros</span><span><i style="background:#c0392b"></i>Zona de rebaixamento</span><span><i style="background:var(--hl);outline:1px solid var(--rule)"></i>Corinthians</span>${prefs.team && prefs.team.id !== CFG.teamId && groups.some(g => g.rows.some(r => r.id === prefs.team.id)) ? `<span><i class="fav-i"></i>${esc(prefs.team.name)}</span>` : ''}</p>` : '') +
        (others.length ? `<details class="more-groups"><summary>${others.length === 1 ? 'Ver o outro grupo' : `Ver os outros ${others.length} grupos`}</summary>${others.map(g => tableHTML(g, comp, g.name.replace('Group', 'Grupo'))).join('')}</details>` : '')
        : '<p class="empty">Tabela ainda não disponível para esta temporada.</p>';
    } catch (e) { area.innerHTML = errorNote(e.message, 'tabelas'); }
  }
  // Jogos
  try {
    const ms = await loadMatches(force);
    const now = Date.now();
    const next = ms.filter(m => !m.done && Date.parse(m.date) > now - 3 * 3600e3).slice(0, 5);
    const last = ms.filter(m => m.done).slice(-6).reverse();
    jogos.innerHTML = `
      <div class="sec-head"><h2 style="font-size:20px">Próximos jogos</h2></div>${next.map(matchHTML).join('') || '<p class="empty">Sem jogos marcados.</p>'}
      <div class="sec-head"><h2 style="font-size:20px">Últimos resultados</h2></div>${last.map(matchHTML).join('') || '<p class="empty">Sem resultados.</p>'}`;
  } catch (e) { jogos.innerHTML = errorNote(e.message, 'tabelas'); }
}

async function miniTable(){
  const box = $('#capa-timao'); if (!box) return;
  try {
    const comp = CFG.competitions[0];
    const [g] = await loadStandings(comp);
    const ms = await loadMatches().catch(() => []);
    const i = g.rows.findIndex(r => r.id === CFG.teamId);
    const slice = g.rows.slice(Math.max(0, i - 2), Math.max(0, i - 2) + 5);
    const next = ms.find(m => !m.done && Date.parse(m.date) > Date.now());
    if (!$('#capa-timao')) return;
    $('#capa-timao').innerHTML = timaoHTML = `<div class="sec-head"><h2>Timão na tabela</h2><a class="more" href="#tabelas">Todas as tabelas →</a></div>
      <div class="sports">${tableHTML({ rows: slice }, comp, `${comp.name} — posição atual`)}<div>${next ? `<p class="kicker">Próximo jogo</p>${matchHTML(next)}` : ''}</div></div>`;
  } catch { $('#capa-timao')?.remove(); }
}

/* ---------- outros campeonatos: carrossel lateral (ESPN) ---------- */
// Campeonato "em andamento" = teve ou terá rodada de 10 dias atrás até 14 dias à frente
async function leagueActive(lg, force){
  const key = 'act:' + lg.id, c = store.get(key, null);
  if (!force && c && Date.now() - c.ts < 6 * 3600e3) return c.v;
  let v;
  try {
    const j = await fetchJSON(`${ESPN}/site/v2/sports/${lg.id}/scoreboard`);
    const ds = (j.events || []).map(e => Date.parse(e.date)).filter(Boolean);
    const now = Date.now();
    const near = ds.filter(d => d > now - 10 * 864e5 && d < now + 14 * 864e5);
    v = near.length ? { ok: true, when: Math.min(...near.filter(d => d > now - 3 * 3600e3)) || 0, last: Math.max(...near) } : { ok: false };
    if (v.ok && !isFinite(v.when)) v.when = 0;
  } catch { v = { ok: true, when: 0, last: 0 }; }   // sem calendário: decide pela tabela
  store.set(key, { ts: Date.now(), v });
  return v;
}
async function leagueTable(lg, force){
  const key = 'w:' + lg.id, c = store.get(key, null);
  if (!force && c && Date.now() - c.ts < 3600e3) return c.data;
  try {
    const j = await fetchJSON(`${ESPN}/v2/sports/${lg.id}/standings`);
    const groups = (j.children?.length ? j.children : [j]).map(g => ({
      name: g.name || '',
      rows: (g.standings?.entries || []).map(e => {
        const who = e.team || e.athlete || {};
        const st = n => e.stats?.find(s => s.name === n);
        return {
          id: who.id, name: who.shortDisplayName || who.displayName || who.name || '', logo: teamLogo(who),
          flag: who.flag?.href || '', rank: +(st('rank')?.value ?? st('playoffSeed')?.value ?? 0),
          P: st('points')?.displayValue ?? '', J: st('gamesPlayed')?.displayValue ?? '', SG: st('pointDifferential')?.displayValue ?? '',
          V: st('wins')?.displayValue ?? '', D: st('losses')?.displayValue ?? '', PCT: st('winPercent')?.displayValue ?? '',
          PTS: st('championshipPts')?.displayValue ?? st('points')?.displayValue ?? ''
        };
      }).sort((a, b) => (a.rank || 999) - (b.rank || 999))
    })).filter(g => g.rows.length);
    const data = { name: j.name || lg.name, groups };
    store.set(key, { ts: Date.now(), data });
    return data;
  } catch (e) { if (c) return c.data; throw e; }
}
const ptGroup = n => n.replace(/^Group /, 'Grupo ').replace('Eastern Conference', 'Conferência Leste').replace('Western Conference', 'Conferência Oeste')
  .replace('Driver Standings', 'Pilotos').replace('Constructor Standings', 'Construtores').replace(/American Football Conference/, 'AFC').replace(/National Football Conference/, 'NFC');
function worldTable(lg, g, limit){
  const fav = prefs.team?.id;
  const rows = g.rows.slice(0, limit);
  const head = lg.kind === 'f1' ? '<th>#</th><th class="t">' + (/Constru/.test(ptGroup(g.name)) ? 'Equipe' : 'Piloto') + '</th><th>Pts</th>'
    : lg.kind === 'us' ? '<th>#</th><th class="t">Time</th><th>V</th><th>D</th><th>%</th>'
    : '<th>#</th><th class="t">Time</th><th>P</th><th>J</th><th>SG</th>';
  const cell = r => `<span class="team">${(r.logo || r.flag) ? `<img src="${esc(r.logo || r.flag)}" alt="" loading="lazy" width="20" height="20" onerror="this.style.visibility='hidden'">` : ''}<span>${esc(r.name)}</span></span>`;
  const row = (r, i) => `<tr class="${r.id && r.id === CFG.teamId && lg.kind === 'soccer' ? 'me' : r.id && r.id === fav && lg.kind === 'soccer' ? 'fav' : ''}"><td class="pos">${r.rank || i + 1}</td><td class="t">${cell(r)}</td>${
    lg.kind === 'f1' ? `<td class="pts">${esc(r.PTS)}</td>` : lg.kind === 'us' ? `<td>${esc(r.V)}</td><td>${esc(r.D)}</td><td class="pts">${esc(r.PCT)}</td>`
    : `<td class="pts">${esc(r.P)}</td><td>${esc(r.J)}</td><td>${esc(r.SG)}</td>`}</tr>`;
  return `<table class="std mini"><thead><tr>${head}</tr></thead><tbody>${rows.map(row).join('')}</tbody></table>`;
}
function worldCard(lg, d, act){
  const gs = d.groups;
  // F1: pilotos na frente; demais: no máximo 2 grupos abertos, o resto em "ver mais"
  const open = lg.kind === 'f1' ? gs.slice(0, 1) : gs.length > 2 ? gs.slice(0, 1) : gs;
  const rest = gs.filter(g => !open.includes(g));
  const lim = open.length > 1 ? 8 : 10;
  const when = act?.when ? `Próximos jogos: ${fmtDate(act.when, { weekday: 'short', day: '2-digit', month: 'short' })}`
    : act?.last ? `Última rodada: ${fmtDate(act.last, { day: '2-digit', month: 'short' })}` : '';
  const full = open.some(g => g.rows.length > lim) || rest.length;
  return `<article class="wcard" data-lg="${esc(lg.id)}">
    <header><h3>${esc(lg.name)}</h3>${when ? `<p>${esc(lg.kind === 'f1' && act?.when ? when.replace('jogos', 'corrida') : when)}</p>` : ''}</header>
    ${open.map(g => (open.length > 1 || gs.length > 1 ? `<p class="wgroup">${esc(ptGroup(g.name))}</p>` : '') + worldTable(lg, g, lim)).join('')}
    ${full ? `<details><summary>Ver tabela completa</summary>${gs.map(g => (gs.length > 1 ? `<p class="wgroup">${esc(ptGroup(g.name))}</p>` : '') + worldTable(lg, g, 99)).join('')}</details>` : ''}
  </article>`;
}
let worldGen = 0;
async function renderWorld(force){
  const box = $('#mundo'); if (!box) return;
  const gen = ++worldGen;
  box.innerHTML = `<div class="sec-head"><h2>Outros campeonatos</h2><span class="meta">Em andamento · deslize para o lado · Dados: ESPN</span>
      <span class="w-nav"><button type="button" class="r-btn" data-wscroll="-1" aria-label="Anterior">‹</button><button type="button" class="r-btn" data-wscroll="1" aria-label="Próximo">›</button></span></div>
    <div class="world" id="worldRow" tabindex="0" aria-label="Tabelas de outros campeonatos">${CFG.world.map(lg => `<article class="wcard wait" data-slot="${esc(lg.id)}"><header><h3>${esc(lg.name)}</h3></header>${skeleton('mini', 'Carregando tabela…')}</article>`).join('')}</div>`;
  const row = box.querySelector('#worldRow');
  // 4 de cada vez, para não disparar 30 pedidos juntos
  const list = [...CFG.world]; let shown = 0;
  const worker = async () => {
    for (let lg; (lg = list.shift());) {
      const slot = row.querySelector(`[data-slot="${CSS.escape(lg.id)}"]`);
      try {
        const act = await leagueActive(lg, force);
        if (gen !== worldGen) return;
        if (!act.ok) { slot?.remove(); continue; }
        const d = await leagueTable(lg, force);
        if (gen !== worldGen) return;
        if (!d.groups.length) { slot?.remove(); continue; }
        if (slot) { slot.outerHTML = worldCard(lg, d, act); shown++; }
      } catch { slot?.remove(); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (gen === worldGen && !shown && $('#worldRow')) $('#worldRow').outerHTML = '<p class="empty">Nenhum outro campeonato com rodada nestes dias.</p>';
}

/* ---------- Edição do Dia ---------- */
const EDC = CFG.edition || {};
const ED_CACHE = 'kazetta-edicao';
let edPending = null;
// junta as notícias de todas as editorias (e das fontes ocultas) já coletadas pelo app
async function edPools(force){
  const secs = [...CFG.topics, ...(CFG.pools || [])];
  const rs = await Promise.allSettled(secs.map(t => t.subs ? loadSection(t, force) : loadTopic(t, force)));
  const pools = {}; let ok = 0;
  secs.forEach((t, i) => {
    if (rs[i].status !== 'fulfilled') { pools[t.id] = []; return; }
    ok++;
    pools[t.id] = rs[i].value.items.map(it => ({ ...it, topic: it.topic || t.id }));
  });
  if (!ok) throw new Error(rs.find(r => r.status === 'rejected')?.reason?.message || 'Sem notícias');
  return pools;
}
async function buildEdition(force){
  const pools = await edPools(force);
  const sel = window.KZEdition.build(pools, { windowHours: EDC.windowHours || 24, credibility: EDC.credibility, topicWeight: EDC.topicWeight });
  if (!sel.lead) return null;
  // resumos: do texto do feed (memória ou IndexedDB), calculados agora para a edição abrir sem internet
  const dek = async (it, n) => { const h = bodies.get(it.link) || (await idb.get(it.link))?.html || ''; return excerpt(h, n, it.title); };
  sel.lead.dek = await dek(sel.lead, 300);
  for (const h of sel.highlights) h.dek = await dek(h, 140);
  // artigos alterados de cada mudança na lei (até 4), já guardados para abrir sem internet
  if (sel.laws) await Promise.all([...sel.laws.day, ...sel.laws.earlier].slice(0, 4).map(async l => { try { l.arts = await lawArticles(l); } catch {} }));
  const ed = { v: 2, day: window.KZEdition.dayKey(), builtAt: Date.now(), ...sel };
  // fotos da edição guardadas no aparelho (substitui as da edição anterior)
  try {
    const imgs = [sel.lead, ...sel.highlights, ...sel.regional, ...sel.sports].map(i => i.image).filter(isImg).slice(0, 14);
    await caches.delete(ED_CACHE); const c = await caches.open(ED_CACHE);
    Promise.all(imgs.map(u => fetch(u, { mode: 'no-cors', referrerPolicy: 'no-referrer' }).then(r => c.put(u, r)).catch(() => {})));
  } catch {}
  return ed;
}
const edDate = day => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
function edItem(it){ return { ...it, topic: it.topic || it.section }; }
function paintEdition(ed, note = ''){
  const T = id => topicById(id) || CFG.topics.find(t => t.id === id) || { name: '', color: 'var(--ink)' };
  const sec = it => { const t = T(it.section); return t; };
  const lead = edItem(ed.lead), lt = sec(lead);
  itemIndex.set(lead.link, lead);
  const when = d => fmtDate(d, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const old = ed.day !== window.KZEdition.dayKey();
  const q = window.KZEdition.quoteFor(ed.day);
  const list = items => items.map(i => storyHTML(edItem(i), T(i.topic || i.section), 'row')).join('');
  const block = (title, color, items, emptyTxt, href) => `<section class="ed-col" style="--c:${color}"><h3 class="ed-h">${esc(title)}${href ? ` <a class="more" href="#${href}">→</a>` : ''}</h3>
    ${items.length ? list(items) : `<p class="empty ed-none">${esc(emptyTxt)}</p>`}</section>`;
  main.dataset.ed = ed.builtAt;
  main.innerHTML = `
  <article class="edicao" aria-label="Edição do Dia">
    <header class="ed-head">
      <p class="ed-name">Edição do Dia</p>
      <h2 class="ed-date">${esc(edDate(ed.day))}</h2>
      <p class="ed-meta">Montada às ${esc(new Date(ed.builtAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))} · notícias das últimas ${EDC.windowHours || 24} horas · ${ed.total} assuntos avaliados
        · <button type="button" class="linkbtn" id="edRebuild">Montar de novo</button></p>
      ${old ? `<p class="note ed-old">Esta é a edição de ${esc(edDate(ed.day))}. ${navigator.onLine ? 'A de hoje está sendo montada…' : 'Sem internet para montar a de hoje.'}</p>` : ''}
      ${note ? `<p class="note ed-old">${esc(note)}</p>` : ''}
    </header>
    <div class="ed-new" id="edNew" hidden role="status"><span>Há notícias novas para a Edição do Dia.</span> <button type="button" class="btn" id="edShowNew">Ver edição atualizada</button></div>

    <section class="ed-lead" style="--c:${lt.color}">
      ${lead.image ? `<a class="ed-pic" href="${esc(lead.link)}" data-open="${esc(lead.link)}" tabindex="-1" aria-hidden="true"><img src="${esc(lead.image)}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('.ed-pic').remove()"></a>` : ''}
      <div class="ed-lead-txt">
        <p class="kicker" style="--c:${lt.color}">${esc(lt.name || 'Manchete')}</p>
        <h2 class="ed-title"><a href="${esc(lead.link)}">${esc(lead.title)}</a></h2>
        ${lead.dek ? `<p class="dek">${esc(lead.dek)}</p>` : ''}
        <p class="src"><b>${esc(lead.source || hostName(lead.link))}</b><span>·</span><time datetime="${new Date(lead.date).toISOString()}">${esc(when(lead.date))}</time>${lead.sources > 1 ? `<span>·</span><span>noticiado por ${lead.sources} veículos</span>` : ''}</p>
        <p class="ed-actions"><a class="btn" href="${esc(lead.link)}" data-open="${esc(lead.link)}">Ler a matéria completa</a>
          <button type="button" class="btn" data-share="${esc(lead.link)}">${SHARE_ICON}<span>Compartilhar</span></button></p>
      </div>
    </section>

    ${ed.highlights.length ? `<section class="ed-hl" aria-label="Destaques do dia"><h3 class="ed-h ed-h-main">Destaques do dia</h3>
      <div class="ed-hl-grid">${ed.highlights.map(h => { const t = T(h.topic || h.section); const it = edItem(h);
        return `<div class="ed-hl-item" style="--c:${t.color}"><p class="kicker" style="--c:${t.color}">${esc(t.name)}</p>${storyHTML(it, t, 'card', !!h.dek)}</div>`; }).join('')}</div></section>` : ''}

    ${lawsHTML(ed)}

    <section class="ed-pan" aria-label="Panorama nacional"><h3 class="ed-h ed-h-main">Panorama nacional</h3>
      <div class="ed-cols">${ed.panorama.map(p => block(p.name, T(p.id).color || '#444', p.items, `Sem destaques de ${p.name.toLowerCase()} nesta edição.`, CFG.topics.some(t => t.id === p.id) ? p.id : '')).join('')}</div></section>

    <div class="ed-cols two">
      ${block('Barreiras e Oeste da Bahia', T('locais').color, ed.regional, 'Sem notícias da região nas últimas horas.', 'locais')}
      ${block('Esportes', T('esportes').color, ed.sports, 'Sem destaques esportivos nesta edição.', 'esportes')}
    </div>

    <aside class="ed-quote"><blockquote><p>${esc(q.text)}</p><footer>${esc(q.by)}</footer></blockquote></aside>
    <p class="ed-foot">A seleção é automática, feita no seu aparelho a partir das fontes do Kazetta: atualidade, assunto, credibilidade do veículo e diversidade. Cada notícia leva ao veículo que a publicou.</p>
  </article>`;
  setStatus(ed.builtAt);
}
/* Artigos que mudaram: texto oficial no Planalto (via proxy) ou, sem ele, os artigos citados na notícia */
const htmlText = html => {
  const d = new DOMParser().parseFromString(String(html || '').replace(/<(br|\/p|\/div|\/h\d|\/li|\/tr|\/blockquote)[^>]*>/gi, '$&\n'), 'text/html');
  d.querySelectorAll('script,style,strike,s,del').forEach(n => n.remove());   // no Planalto, riscado = redação revogada
  return (d.body?.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n');
};
async function lawArticles(it){
  const key = 'lei:' + it.link, c = store.get(key, null);
  if (c && (c.official || Date.now() - c.ts < 6 * 3600e3)) return c;
  let bodyText = htmlText(bodies.get(it.link) || (await idb.get(it.link))?.html || '');
  let ref = window.KZLei.lawRef(it.title + '\n' + bodyText, it.date);
  const proxy = await probeProxy();
  // o feed traz só o começo da matéria: sem número da lei, lê a matéria inteira
  if (proxy && (!ref || bodyText.length < 1500 || !window.KZLei.citedArticles(bodyText).length)) {
    try { const got = await fetchFullArticle(it.link); if (got.html) { bodyText = htmlText(got.html); ref = window.KZLei.lawRef(it.title + '\n' + bodyText, it.date) || ref; } } catch {}
  }
  const out = { ts: Date.now(), ref: ref?.label || '', url: '', official: null, cited: window.KZLei.citedArticles(bodyText) };
  if (ref && proxy && ['lei', 'lcp', 'mpv', 'decreto', 'emc'].includes(ref.kind)) {
    const url = window.KZLei.planaltoUrl(ref);
    try {
      const r = await fetch('api/proxy?mode=article&url=' + encodeURIComponent(url), { signal: timeout(15000) });
      if (r.ok) {
        const buf = await r.arrayBuffer();
        const head = new TextDecoder('latin1').decode(buf.slice(0, 2000));
        const cs = (r.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || head.match(/charset=["']?([\w-]+)/i)?.[1] || 'windows-1252';
        let text = ''; try { text = htmlText(new TextDecoder(cs).decode(buf)); } catch { text = htmlText(new TextDecoder().decode(buf)); }
        // confere se é mesmo a norma certa antes de usar (número aparece no título do ato)
        const n = ref.num.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
        if (new RegExp(`N[ºo°.]*\\s*(${n}|${ref.num})\\b`, 'i').test(text.slice(0, 3000))) {
          out.url = url;
          out.official = window.KZLei.officialChanges(text);
        }
      }
    } catch {}
  }
  if (out.official || !proxy || !ref) store.set(key, out);
  return out;
}
const artsTxt = (arts, action) => {
  if (!arts.length) return action === 'revogado' ? 'dispositivos revogados' : 'alterações no texto';
  const list = arts.length > 1 ? `arts. ${arts.slice(0, -1).join(', ')} e ${arts.at(-1)}` : `art. ${arts[0]}`;
  return { 'nova redação': `nova redação do ${list}`, acrescentado: `incluído${arts.length > 1 ? 's os' : ' o'} ${list}`, revogado: `revogado${arts.length > 1 ? 's os' : ' o'} ${list}`, alterado: `alterado${arts.length > 1 ? 's os' : ' o'} ${list}` }[action] || list;
};
function lawArtsHTML(a){
  if (!a) return '';
  if (a.official?.length) return `<div class="law-arts"><p class="law-arts-h">Artigos que mudaram <span>texto oficial${a.ref ? ' · ' + esc(a.ref) : ''}</span></p>
    <ul>${a.official.map(c => `<li><b>${esc(c.law)}</b>: ${esc(artsTxt(c.arts, c.action))}</li>`).join('')}</ul>
    <a class="law-link" href="${esc(a.url)}" target="_blank" rel="noopener">Ler a norma no Planalto ↗</a></div>`;
  if (a.official && a.url) return `<div class="law-arts"><p class="law-arts-h">${esc(a.ref)} <span>texto oficial</span></p><p class="law-none">A norma não altera artigos de outras leis (é uma lei nova ou autônoma).</p><a class="law-link" href="${esc(a.url)}" target="_blank" rel="noopener">Ler a norma no Planalto ↗</a></div>`;
  if (a.cited.length) return `<div class="law-arts"><p class="law-arts-h">Artigos citados na notícia <span>confira no texto oficial</span></p><ul>${a.cited.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  return `<p class="law-none">${a.ref ? esc(a.ref) + ': ' : ''}a notícia não informa quais artigos mudaram.</p>`;
}

/* "Mudou na lei": leis sancionadas, vetos, promulgações, MPs e decretos noticiados no último dia */
function lawsHTML(ed){
  const L = ed.laws; if (!L) return '';
  const list = L.day.length ? L.day : L.earlier;
  const hm = d => fmtDate(d, Date.now() - d < 24 * 3600e3 ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const row = it => { const x = edItem(it); itemIndex.set(x.link, x);
    return `<li><span class="law-kind">${esc(it.kind)}</span>
      <div><a class="law-t" href="${esc(x.link)}" data-open="${esc(x.link)}">${esc(x.title)}</a>
      <p class="law-src"><b>${esc(x.source || hostName(x.link))}</b> · ${esc(hm(x.date))}${it.sources > 1 ? ` · noticiado por ${it.sources} veículos` : ''}</p>${lawArtsHTML(it.arts)}</div></li>`; };
  return `<section class="ed-law" aria-labelledby="lawH">
    <header><span class="law-mark" aria-hidden="true">§</span><div><h3 id="lawH">Mudou na lei</h3>
      <p>${L.day.length ? 'Sanções, vetos, promulgações, medidas provisórias e decretos noticiados nas últimas 24 horas.' : 'Nenhuma mudança na lei foi noticiada pelas fontes do Kazetta nas últimas 24 horas.'}</p></div></header>
    ${list.length ? `${!L.day.length ? '<p class="law-sub">Mais recentes (até 3 dias):</p>' : ''}<ol class="law-list">${list.map(row).join('')}</ol>` : ''}
    <p class="law-foot">São notícias sobre a mudança, não o texto da lei. Confira a redação oficial em <a href="https://normas.leg.br" target="_blank" rel="noopener">normas.leg.br</a> ou no <a href="https://www.in.gov.br/leiturajornal" target="_blank" rel="noopener">Diário Oficial da União</a>.</p>
  </section>`;
}
let edGen = 0;
async function renderEdition(force){
  const gen = ++edGen;
  const cached = store.get('edicao', null);
  const today = window.KZEdition.dayKey();
  const fresh = cached && cached.v >= 2 && cached.day === today && Date.now() - cached.builtAt < (EDC.refreshMinutes || 120) * 60000;
  if (cached?.lead) { if (String(main.dataset.ed) !== String(cached.builtAt) || !$('.edicao')) paintEdition(cached); }
  else {
    main.innerHTML = skeleton('edicao', 'Montando a Edição do Dia…');
    // primeira vez: monta já com as notícias guardadas no aparelho (se houver) enquanto busca as novas
    const pools = {};
    for (const t of [...CFG.topics, ...(CFG.pools || [])]) pools[t.id] = (t.subs ? t.subs.flatMap(s => (cachedNews(s.id)?.items || []).map(i => ({ ...i, topic: s.id, sub: s.name }))) : (cachedNews(t.id)?.items || []).map(i => ({ ...i, topic: t.id })));
    const quick = window.KZEdition.build(pools, { windowHours: EDC.windowHours || 24, credibility: EDC.credibility, topicWeight: EDC.topicWeight });
    if (quick.lead && quick.highlights.length >= 3) paintEdition({ v: 1, day: today, builtAt: Date.now(), ...quick }, 'Prévia com as notícias já guardadas; a edição completa está sendo montada.');
  }
  if (fresh && !force) return;
  if (!navigator.onLine && cached) return;
  try {
    const ed = await buildEdition(force);
    if (gen !== edGen) return;
    if (!ed) { if (!cached) main.innerHTML = '<p class="empty">Ainda não há notícias suficientes das últimas 24 horas para montar a Edição do Dia.</p>'; return; }
    const sameDay = cached?.day === ed.day;
    if (cached && sameDay && cached.v >= 2 && !window.KZEdition.changed(cached, ed)) {
      // nada importante mudou: mantém a edição na tela, só renova a data de montagem
      // o quadro "Mudou na lei" acompanha as novidades mesmo sem trocar a edição
      const next = { ...cached, builtAt: ed.builtAt, total: ed.total, laws: ed.laws };
      store.set('edicao', next);
      if (route === 'edicao' && $('.ed-law')) $('.ed-law').outerHTML = lawsHTML(next);
      return;
    }
    store.set('edicao', ed);
    if (route !== 'edicao') return;
    // o leitor está no meio da edição: não troca a página, só avisa
    if (cached && sameDay && !force && window.scrollY > 300) { edPending = ed; $('#edNew') && ($('#edNew').hidden = false); return; }
    paintEdition(ed);
  } catch (e) {
    if (gen !== edGen) return;
    if (!cached) main.innerHTML = errorNote(e.message, 'edicao');
  }
}

/* ---------- tamanho do texto ---------- */
const FONT_LABELS = [[1, 'Normal'], [1.12, 'Grande'], [1.25, 'Maior'], [1.4, 'Máximo']];
function setFont(v){
  store.set('fontScale', v);
  window.KZFont?.apply(v);
}
// botão "Aa" do leitor: passa para o próximo tamanho (e volta ao normal depois do máximo)
$('#rFont').addEventListener('click', () => {
  const sizes = FONT_LABELS.map(x => x[0]), cur = window.KZFont?.get() || 1;
  const next = sizes[(sizes.indexOf(cur) + 1) % sizes.length];
  setFont(next);
  toast('Texto: ' + FONT_LABELS.find(x => x[0] === next)[1]);
});

/* ---------- Fim de semana: só às segundas, com as principais notícias de sábado e domingo; some na terça ---------- */
const FDS_CACHE = 'kazetta-fds';
const isMonday = (d = new Date()) => d.getDay() === 1;
// sábado 00:00 até segunda 00:00 (hora do aparelho), da semana desta segunda
function weekendRange(d = new Date()){
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const sat = new Date(mon); sat.setDate(mon.getDate() - 2);
  return [sat.getTime(), mon.getTime()];
}
// fora da segunda, apaga o resumo guardado e as fotos dele
function purgeWeekend(){
  if (isMonday()) return;
  try { if (localStorage.getItem('kz:fds')) localStorage.removeItem('kz:fds'); } catch {}
  try { caches.delete(FDS_CACHE); } catch {}
}
function syncWeekendNav(){
  const on = isMonday();
  document.querySelectorAll('[href="#fds"]').forEach(a => { if (!a.closest('#fdsBar')) a.hidden = !on; });
  const bar = $('#fdsBar'); if (bar) bar.hidden = !(on && route === 'capa');
}
async function buildWeekend(force){
  const pools = await edPools(force);
  const range = weekendRange();
  const sel = window.KZEdition.build(pools, { range, credibility: EDC.credibility, topicWeight: EDC.topicWeight });
  if (!sel.lead) return null;
  const dek = async (it, n) => { const h = bodies.get(it.link) || (await idb.get(it.link))?.html || ''; return excerpt(h, n, it.title); };
  sel.lead.dek = await dek(sel.lead, 300);
  for (const h of sel.highlights) h.dek = await dek(h, 140);
  // Cultura, Tecnologia e Almanaque juntos numa coluna "Para ler com calma"
  const calm = sel.rest.filter(i => ['cultura', 'tecnologia', 'almanaque'].includes(i.section)).slice(0, 4);
  const fds = { v: 1, monday: window.KZEdition.dayKey(), range, builtAt: Date.now(), lead: sel.lead, highlights: sel.highlights,
    panorama: sel.panorama, regional: sel.regional, sports: sel.sports, calm, total: sel.total };
  try {
    const imgs = [sel.lead, ...sel.highlights].map(i => i.image).filter(isImg).slice(0, 8);
    await caches.delete(FDS_CACHE); const c = await caches.open(FDS_CACHE);
    Promise.all(imgs.map(u => fetch(u, { mode: 'no-cors', referrerPolicy: 'no-referrer' }).then(r => c.put(u, r)).catch(() => {})));
  } catch {}
  return fds;
}
function paintWeekend(w){
  const T = id => topicById(id) || CFG.topics.find(t => t.id === id) || { name: '', color: 'var(--ink)' };
  const lead = edItem(w.lead), lt = T(lead.section);
  itemIndex.set(lead.link, lead);
  const [sat, mon] = w.range, sun = new Date(mon - 86400e3);
  const fmtD = d => new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
  const when = d => fmtDate(d, { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const list = items => items.map(i => storyHTML(edItem(i), T(i.topic || i.section), 'row')).join('');
  const block = (title, color, items, emptyTxt, href) => `<section class="ed-col" style="--c:${color}"><h3 class="ed-h">${esc(title)}${href ? ` <a class="more" href="#${href}">→</a>` : ''}</h3>
    ${items.length ? list(items) : `<p class="empty ed-none">${esc(emptyTxt)}</p>`}</section>`;
  main.innerHTML = `
  <article class="edicao fds" aria-label="Resumo do fim de semana">
    <header class="ed-head">
      <p class="ed-name">Resumo do fim de semana</p>
      <h2 class="ed-date">Sábado e domingo, ${esc(new Date(sat).getMonth() === sun.getMonth() ? `${new Date(sat).getDate()} e ${fmtD(sun)}` : `${fmtD(sat)} e ${fmtD(sun)}`)}</h2>
      <p class="ed-meta">Montado às ${esc(new Date(w.builtAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))} · ${w.total} assuntos do fim de semana
        · <button type="button" class="linkbtn" id="fdsRebuild">Montar de novo</button></p>
      <p class="fds-note">Disponível só hoje: esta aba some na terça-feira.</p>
    </header>
    <section class="ed-lead" style="--c:${lt.color}">
      ${lead.image ? `<a class="ed-pic" href="${esc(lead.link)}" data-open="${esc(lead.link)}" tabindex="-1" aria-hidden="true"><img src="${esc(lead.image)}" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('.ed-pic').remove()"></a>` : ''}
      <div class="ed-lead-txt">
        <p class="kicker" style="--c:${lt.color}">${esc(lt.name || 'Manchete')}</p>
        <h2 class="ed-title"><a href="${esc(lead.link)}">${esc(lead.title)}</a></h2>
        ${lead.dek ? `<p class="dek">${esc(lead.dek)}</p>` : ''}
        <p class="src"><b>${esc(lead.source || hostName(lead.link))}</b><span>·</span><time datetime="${new Date(lead.date).toISOString()}">${esc(when(lead.date))}</time></p>
        <p class="ed-actions"><a class="btn" href="${esc(lead.link)}" data-open="${esc(lead.link)}">Ler a matéria completa</a>
          <button type="button" class="btn" data-share="${esc(lead.link)}">${SHARE_ICON}<span>Compartilhar</span></button></p>
      </div>
    </section>
    ${w.highlights.length ? `<section class="ed-hl" aria-label="Destaques do fim de semana"><h3 class="ed-h ed-h-main">Destaques do fim de semana</h3>
      <div class="ed-hl-grid">${w.highlights.map(h => { const t = T(h.topic || h.section); const it = edItem(h);
        return `<div class="ed-hl-item" style="--c:${t.color}"><p class="kicker" style="--c:${t.color}">${esc(t.name)}</p>${storyHTML(it, t, 'card', !!h.dek)}</div>`; }).join('')}</div></section>` : ''}
    <section class="ed-pan" aria-label="O que aconteceu no Brasil"><h3 class="ed-h ed-h-main">No Brasil</h3>
      <div class="ed-cols">${w.panorama.map(p => block(p.name, T(p.id).color || '#444', p.items, `Sem destaques de ${p.name.toLowerCase()} no fim de semana.`, CFG.topics.some(t => t.id === p.id) ? p.id : '')).join('')}</div></section>
    <div class="ed-cols fds-three">
      ${block('Barreiras e Oeste da Bahia', T('locais').color, w.regional, 'Sem notícias da região no fim de semana.', 'locais')}
      ${block('Esportes', T('esportes').color, w.sports, 'Sem destaques esportivos no fim de semana.', 'esportes')}
      ${block('Para ler com calma', T('almanaque').color || '#2f6b4f', w.calm, 'Nada de cultura, tecnologia ou Almanaque no fim de semana.', '')}
    </div>
    <p class="ed-foot">Seleção automática das notícias publicadas entre sábado e domingo, com os mesmos critérios da Edição do Dia. Cada notícia leva ao veículo que a publicou.</p>
  </article>`;
  setStatus(w.builtAt);
}
let fdsGen = 0;
async function renderWeekend(force){
  const gen = ++fdsGen;
  if (!isMonday()) { purgeWeekend(); location.replace('#capa'); return; }
  const today = window.KZEdition.dayKey();
  let w = store.get('fds', null);
  if (w && w.monday !== today) { store.set('fds', null); w = null; }
  if (w?.lead) paintWeekend(w); else main.innerHTML = skeleton('edicao', 'Montando o resumo do fim de semana…');
  if (w && !force && Date.now() - w.builtAt < 2 * 3600e3) return;
  if (!navigator.onLine && w) return;
  try {
    const nw = await buildWeekend(force);
    if (gen !== fdsGen || route !== 'fds') return;
    if (!nw) { if (!w) main.innerHTML = `<p class="empty">Não há notícias suficientes de sábado e domingo guardadas para montar o resumo. Os sites mantêm poucas notícias no feed; abra o Kazetta no fim de semana para guardar mais.</p>`; return; }
    store.set('fds', nw);
    if (!w || window.scrollY < 300 || force) paintWeekend(nw); // não troca a página no meio da leitura
  } catch (e) { if (gen === fdsGen && !w) main.innerHTML = errorNote(e.message, 'fds'); }
}

/* ---------- configurações ---------- */
let serieA = null;
async function openCfg(){
  const dlg = $('#cfg'), box = $('#cfgBody');
  dlg.hidden = false; document.body.classList.add('noscroll');
  const theme = window.KZTheme?.get() || 'auto', team = prefs.team, fs = window.KZFont?.get() || 1;
  const radio = (v, label) => `<label class="seg-o"><input type="radio" name="theme" value="${v}" ${theme === v ? 'checked' : ''}><span>${label}</span></label>`;
  const srcList = CFG.topics.map(t => {
    const fs = (t.subs ? t.subs.flatMap(s => s.feeds || []) : t.feeds || []).map(f => f.name);
    const qs = (t.subs ? t.subs.flatMap(s => s.queries || []) : t.queries || []).length;
    return `<li><b>${esc(t.name)}:</b> ${esc([...new Set(fs)].join(', ') || '—')}${qs ? ' + Google Notícias' : ''}</li>`;
  }).join('');
  box.innerHTML = `
    <section class="cfg-sec"><h3>Aparência</h3>
      <div class="seg" role="radiogroup" aria-label="Tema">${radio('auto', 'Automático')}${radio('light', 'Claro')}${radio('dark', 'Escuro')}</div>
      <p class="muted">Automático acompanha o modo claro/escuro do aparelho.</p></section>
    <section class="cfg-sec"><h3>Tamanho do texto</h3>
      <div class="seg seg4" role="radiogroup" aria-label="Tamanho do texto">${FONT_LABELS.map(([v, l], i) => `<label class="seg-o"><input type="radio" name="fs" value="${v}" ${fs === v ? 'checked' : ''}><span style="font-size:${15 + i * 2}px">${l}</span></label>`).join('')}</div>
      <p class="muted cfg-fs-demo" style="font-size:${17 * fs}px">Assim fica o texto das notícias.</p></section>
    <section class="cfg-sec"><h3>Time do coração</h3>
      <label class="sel"><span class="sr">Time da Série A</span><select id="cfgTeam"><option value="">Só o Corinthians (padrão)</option>
        ${team ? `<option value="${esc(team.id)}" selected>${esc(team.name)}</option>` : ''}</select></label>
      <p class="muted" id="cfgTeamNote">O Corinthians continua em destaque. O time escolhido ganha uma seção própria em Esportes, aparece na capa e fica marcado nas tabelas.</p></section>
    <section class="cfg-sec"><h3>Notícias antigas</h3>
      <label class="switch"><input type="checkbox" id="cfgOnly24" ${prefs.only24 ? 'checked' : ''}><span>Esconder notícias com mais de 24 horas</span></label>
      <p class="muted">Desligado, aparecem as notícias dos últimos dias. As matérias baixadas nunca são escondidas.</p></section>
    <section class="cfg-sec"><h3>Notificações</h3>
      <p class="muted">Avisos de notícias importantes e do resultado do Timão.</p>
      <button class="btn" type="button" id="cfgNotif">Configurar notificações</button></section>
    <section class="cfg-sec"><details><summary>Fontes de cada editoria</summary><ul class="cfg-src">${srcList}</ul>
      <p class="muted">As buscas do Google Notícias (incluindo Migalhas e CNN Esportes) só funcionam com o app publicado na Vercel.</p></details></section>`;
  $('#cfgClose').focus();
  box.querySelectorAll('input[name=fs]').forEach(r => r.addEventListener('change', () => {
    setFont(+r.value); $('.cfg-fs-demo').style.fontSize = (17 * +r.value) + 'px';
  }));
  box.querySelectorAll('input[name=theme]').forEach(r => r.addEventListener('change', () => {
    store.set('theme', r.value); window.KZTheme?.apply(r.value);
  }));
  $('#cfgOnly24').addEventListener('change', e => {
    store.set('only24', e.target.checked);
    toast(e.target.checked ? 'Mostrando só as últimas 24 horas' : 'Mostrando também as notícias mais antigas');
    go();
  });
  $('#cfgNotif').addEventListener('click', () => { closeCfg(); openNotif(); });
  // lista de times: a tabela atual da Série A (vale para a próxima temporada sem mexer no código)
  const sel = $('#cfgTeam');
  try {
    serieA ??= (await loadStandings(CFG.competitions.find(c => c.id === 'bra.1') || CFG.competitions[0]))[0].rows
      .map(r => ({ id: r.id, name: r.name, logo: r.logo })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    sel.innerHTML = '<option value="">Só o Corinthians (padrão)</option>' + serieA.filter(t => t.id !== CFG.teamId)
      .map(t => `<option value="${esc(t.id)}" ${t.id === prefs.team?.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  } catch { $('#cfgTeamNote').textContent = 'Não foi possível carregar a lista de times agora. Tente de novo com internet.'; }
  sel.addEventListener('change', () => {
    const t = serieA?.find(x => x.id === sel.value);
    store.set('team', t || null);
    try { localStorage.removeItem('kz:news:esp-time'); } catch {}
    applyTeam();
    toast(t ? `${t.name} adicionado em Esportes` : 'Time do coração removido');
    go();
  });
}
function closeCfg(){ $('#cfg').hidden = true; document.body.classList.remove('noscroll'); $('#cfgBtn').focus({ preventScroll: true }); }

/* ---------- fogos: vitória do Corinthians ---------- */
let lastVictoryCheck = 0;
async function checkVictory(preview){
  if (preview) return window.KZFx?.celebrate({ title: 'VITÓRIA DO TIMÃO!', line: 'Corinthians 2 × 1 Adversário', sub: 'Prévia da comemoração' });
  if (Date.now() - lastVictoryCheck < 10 * 60000) return;
  lastVictoryCheck = Date.now();
  try {
    const cached = store.get('matches', null);
    const ms = await loadMatches(!cached || Date.now() - cached.ts > 10 * 60000);
    const last = ms.filter(m => m.done).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
    if (!last || Date.now() - Date.parse(last.date) > 72 * 3600e3) return;
    const me = last.home.id === CFG.teamId ? last.home : last.away, op = me === last.home ? last.away : last.home;
    if (!(+me.score > +op.score)) return;
    const seen = store.get('fx', []);
    if (seen.includes(last.id)) return;
    store.set('fx', [...seen, last.id].slice(-30));
    window.KZFx?.celebrate({ title: 'VITÓRIA DO TIMÃO!', line: `Corinthians ${esc(me.score)} × ${esc(op.score)} ${esc(op.name)}`,
      sub: `${esc(last.comp)} · ${esc(fmtDate(last.date, { weekday: 'long', day: 'numeric', month: 'long' }))}` });
  } catch {}
}

/* ---------- notificações ---------- */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const PUSH_TOPICS = [['timao', 'Resultado dos jogos do Timão'], ...CFG.topics.map(t => [t.id, t.name])];
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOSdev = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
async function pushConfig(){ try { const r = await fetch('api/push?action=config', { cache: 'no-store', signal: timeout(8000) }); return r.ok ? await r.json() : null; } catch { return null; } }
async function currentSub(){ try { return await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { return null; } }
async function postPush(action, body){
  const r = await fetch('api/push?action=' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j;
}
async function openNotif(){
  const dlg = $('#notif'), box = $('#notifBody');
  dlg.hidden = false; document.body.classList.add('noscroll');
  box.innerHTML = '<p class="r-wait">Verificando…</p>';
  $('#notifClose').focus();
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!supported || (isIOSdev() && !isStandalone())) {
    box.innerHTML = isIOSdev()
      ? '<p>No iPhone e no iPad, as notificações só funcionam com o Kazetta <strong>instalado na Tela de Início</strong> (iOS 16.4 ou mais novo).</p><p>No Safari: <strong>Compartilhar → Adicionar à Tela de Início</strong>. Depois abra o Kazetta pelo ícone e volte aqui.</p>'
      : '<p>Este navegador não aceita notificações de apps web. No Windows, use o Microsoft Edge ou o Google Chrome.</p>';
    return;
  }
  const cfg = await pushConfig();
  if (!cfg) { box.innerHTML = '<p>O servidor de notificações não respondeu. Elas só funcionam com o Kazetta publicado na Vercel.</p>'; return; }
  if (!cfg.enabled) return renderSetup(box, cfg);
  const sub = await currentSub();
  const prefs = store.get('pushTopics', ['timao', 'juridico', 'esportes', 'locais']);
  const on = !!sub && Notification.permission === 'granted';
  box.innerHTML = `
    <label class="switch"><input type="checkbox" id="pushOn" ${on ? 'checked' : ''}><span>Receber notificações neste aparelho</span></label>
    <p class="muted">O Kazetta avisa só o que for importante: no máximo 6 por dia, nada entre 23h e 7h (menos o resultado do Timão).</p>
    <fieldset class="topics" ${on ? '' : 'disabled'}><legend>Quero ser avisado sobre</legend>
      ${PUSH_TOPICS.map(([id, name]) => `<label><input type="checkbox" value="${id}" ${prefs.includes(id) ? 'checked' : ''}> ${esc(name)}</label>`).join('')}
    </fieldset>
    <div class="notif-actions"><button class="btn" type="button" id="pushTest" ${on ? '' : 'disabled'}>Enviar notificação de teste</button></div>
    <p class="muted" id="pushMsg" aria-live="polite">${Notification.permission === 'denied' ? 'As notificações estão bloqueadas nas configurações do aparelho para este app. Libere por lá para ativar.' : ''}</p>`;
  const msg = t => { $('#pushMsg').textContent = t; };
  const topicsNow = () => [...box.querySelectorAll('.topics input:checked')].map(i => i.value);
  $('#pushOn').addEventListener('change', async e => {
    const want = e.target.checked;
    try {
      if (want) {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') { e.target.checked = false; msg('Permissão não concedida. Você pode liberar depois nas configurações do aparelho.'); return; }
        const reg = await navigator.serviceWorker.ready;
        const s2 = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(cfg.publicKey) });
        await postPush('subscribe', { subscription: s2.toJSON(), topics: topicsNow() });
        msg('Pronto! Este aparelho vai receber as notícias importantes.');
      } else {
        const s2 = await currentSub();
        if (s2) { await postPush('unsubscribe', { subscription: s2.toJSON() }).catch(() => {}); await s2.unsubscribe(); }
        msg('Notificações desligadas neste aparelho.');
      }
      box.querySelector('.topics').disabled = !want; $('#pushTest').disabled = !want;
    } catch (err) { e.target.checked = !want; msg('Não foi possível: ' + err.message); }
  });
  box.querySelector('.topics').addEventListener('change', async () => {
    const t = topicsNow(); store.set('pushTopics', t);
    const s2 = await currentSub(); if (s2) postPush('subscribe', { subscription: s2.toJSON(), topics: t }).then(() => msg('Preferências salvas.')).catch(err => msg(err.message));
  });
  $('#pushTest').addEventListener('click', async () => {
    const s2 = await currentSub(); if (!s2) return;
    try { await postPush('test', { subscription: s2.toJSON() }); msg('Teste enviado. Deve chegar em alguns segundos.'); } catch (err) { msg('Falhou: ' + err.message); }
  });
}
// Configuração única do servidor: gera as chaves aqui no aparelho (nada é enviado)
function renderSetup(box, cfg){
  box.innerHTML = `
    <p><strong>Falta configurar o servidor de notificações (uma vez só).</strong> Faltando agora: ${esc(cfg.missing.join(', '))}.</p>
    <ol class="setup">
      <li>Na Vercel, abra o projeto do Kazetta → <strong>Storage</strong> → <strong>Create Database</strong> → <strong>Upstash (Redis)</strong> → plano grátis → conecte ao projeto.</li>
      <li>Toque em <strong>Gerar chaves</strong> abaixo e copie as 3 linhas para <strong>Settings → Environment Variables</strong> do projeto (nome à esquerda, valor à direita).</li>
      <li>Em <strong>Deployments</strong>, abra o menu ⋯ do último deploy e escolha <strong>Redeploy</strong>.</li>
      <li>Em <strong>cron-job.org</strong> (grátis), crie uma tarefa a cada 15 minutos chamando o endereço mostrado abaixo.</li>
      <li>Volte aqui e ative as notificações em cada aparelho.</li>
    </ol>
    <button class="btn install" type="button" id="genKeys">Gerar chaves</button>
    <div id="keysOut"></div>`;
  $('#genKeys').addEventListener('click', async () => {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
    const priv = (await crypto.subtle.exportKey('jwk', kp.privateKey)).d;
    const secret = b64u(crypto.getRandomValues(new Uint8Array(24)));
    const cron = new URL('api/push?action=run&key=' + secret, location.href).href;
    const row = (k, v) => `<div class="kv"><code class="k">${k}</code><code class="v">${esc(v)}</code><button class="btn" type="button" data-copy="${esc(v)}">Copiar</button></div>`;
    $('#keysOut').innerHTML = `<p class="muted">Guarde estes valores só na Vercel. A chave privada e o segredo não devem ser compartilhados.</p>
      ${row('VAPID_PUBLIC_KEY', pub)}${row('VAPID_PRIVATE_KEY', priv)}${row('CRON_SECRET', secret)}
      <p class="muted">Endereço para o cron-job.org:</p>${row('URL', cron)}`;
  });
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-copy]'); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copiado'; } catch { b.textContent = 'Selecione e copie'; }
  });
}
function closeNotif(){ $('#notif').hidden = true; document.body.classList.remove('noscroll'); }
$('#cfgBtn').addEventListener('click', openCfg);
$('#cfgClose').addEventListener('click', closeCfg);
$('#cfg').addEventListener('click', e => { if (e.target.id === 'cfg') closeCfg(); });

$('#notifClose').addEventListener('click', closeNotif);
$('#notif').addEventListener('click', e => { if (e.target.id === 'notif') closeNotif(); });

// Abrir matéria vinda de notificação (?ler=endereço)
function openFromLink(link, topicId){
  const known = [...ALL_TOPICS.map(t => cachedNews(t.id)?.items || []), saved].flat().find(i => i.link === link);
  openReader(known || { title: 'Carregando matéria…', link, source: hostName(link), date: Date.now(), topic: topicId, image: '', placeholder: true });
}
navigator.serviceWorker?.addEventListener('message', e => {
  if (e.data?.type !== 'OPEN') return;
  const u = new URL(e.data.url, location.href), ler = u.searchParams.get('ler');
  if (u.hash && u.hash !== location.hash) location.hash = u.hash;
  if (ler) setTimeout(() => openFromLink(ler, u.hash.slice(1)), 300);
});

/* ---------- roteamento ---------- */
/* Abas: editorias de um mesmo grupo (CFG.groups) viram uma aba só, no lugar da primeira delas.
   As páginas de cada uma continuam existindo (#juridico, #politica, #economia), abertas a partir da aba do grupo. */
const GROUPS = CFG.groups || [];
const groupOf = id => GROUPS.find(g => g.members.includes(id));
const ROUTES = [{ id: 'capa', name: 'Capa' }, { id: 'edicao', name: 'Edição do Dia', color: 'var(--brand)' }, { id: 'fds', name: 'Fim de semana', color: 'var(--brand)' }];
for (const t of CFG.topics) {
  const g = groupOf(t.id);
  if (!g) ROUTES.push(t);
  else if (!ROUTES.includes(g)) ROUTES.push(g);
}
const HIDDEN = { salvos: 'Baixadas', baixadas: 'Baixadas' };
// endereços antigos continuam funcionando
const OLD = { direito: 'juridico', oeste: 'locais', corinthians: 'esportes', motocross: 'esportes', tabelas: 'esportes' };
let route = 'capa';
/* Seções (celular): grade com todas as editorias */
$('#secGrid').innerHTML = ROUTES.filter(r => !['capa', 'edicao'].includes(r.id)).map(r => { const t = CFG.topics.find(x => x.id === r.id);
  return `<a href="#${r.id}" style="--c:${r.color || 'var(--ink)'}"><b>${esc(r.name)}</b><small>${esc(r.id === 'fds' ? 'Só hoje: o que saiu no sábado e no domingo' : t?.kicker || '')}</small></a>`; }).join('');
const openSec = () => { $('#secSheet').hidden = false; document.body.classList.add('noscroll'); $('#secClose').focus(); };
const closeSec = () => { $('#secSheet').hidden = true; if ($('#reader').hidden) document.body.classList.remove('noscroll'); };
$('#secBtn').addEventListener('click', openSec);
$('#secClose').addEventListener('click', closeSec);
$('#secSheet').addEventListener('click', e => { if (e.target.id === 'secSheet' || e.target.closest('#secGrid a')) closeSec(); });
$('#cfgBtn2').addEventListener('click', () => openCfg());
$('#nav').innerHTML = ROUTES.map(r => `<a href="#${r.id}" data-r="${r.id}" style="--c:${r.color || 'var(--ink)'}">${esc(r.name)}</a>`).join('');
function syncDlCount(){ const n = saved.length; for (const el of [$('#dlCount'), $('#dlCount2')]) if (el) { el.textContent = n ? String(n) : ''; el.hidden = !n; } }

function go(force = false){
  route = (location.hash.slice(1) || 'capa');
  if (OLD[route]) route = OLD[route];
  if (route === 'baixadas') route = 'salvos';
  if (!ROUTES.some(r => r.id === route) && !CFG.topics.some(t => t.id === route) && !HIDDEN[route]) route = 'capa';
  $('#dlBtn').setAttribute('aria-current', route === 'salvos' ? 'page' : 'false');
  // interface: cabeçalho grande só na Capa; barra inferior marca a aba atual
  document.body.dataset.route = route;
  document.querySelectorAll('#tabbar [data-tab]').forEach(a => {
    const on = a.dataset.tab === route || (a.dataset.tab === 'secoes' && !['capa', 'edicao', 'salvos'].includes(route));
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const grp = groupOf(route)?.id;
  document.querySelectorAll('#nav a').forEach(a => {
    const on = a.dataset.r === route || a.dataset.r === grp;
    a.toggleAttribute('aria-current', on); if (on) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
  });
  const t = CFG.topics.find(x => x.id === route);
  document.title = route === 'capa' ? 'Kazetta' : `${(t?.name || HIDDEN[route] || ROUTES.find(r => r.id === route)?.name)} · Kazetta`;
  syncDlCount();
  if (route !== 'edicao') delete main.dataset.ed;
  // Fim de semana: aparece só às segundas; nos outros dias some do menu e o resumo guardado é apagado
  purgeWeekend(); syncWeekendNav();
  if (route === 'fds') return renderWeekend(force);
  if (route === 'capa') return renderFront(force);
  if (route === 'edicao') return renderEdition(force);
  if (route === 'salvos') return renderSaved();
  const g = GROUPS.find(x => x.id === route);
  if (g) return renderGroup(g, force);
  if (t.layout === 'almanaque') return renderAlmanac(t, force);
  if (t.subs) return renderSports(t, force);
  return renderTopic(t, force);
}

function setStatus(ts){
  const s = $('#status');
  if (!navigator.onLine) { s.textContent = 'Sem conexão · mostrando a última edição salva'; s.classList.add('off'); return; }
  s.classList.remove('off');
  s.textContent = ts ? `Atualizado ${fmtAgo(ts)}` : '';
}

/* ---------- eventos ---------- */
window.addEventListener('hashchange', () => {
  // "#tabelas" dentro da página de Esportes só rola até as tabelas
  if (location.hash === '#tabelas' && route === 'esportes' && $('#tabelas')) { $('#tabelas').scrollIntoView({ behavior: 'smooth' }); return; }
  go(); main.focus({ preventScroll: true }); window.scrollTo({ top: 0 });
});
main.addEventListener('click', e => {
  const art = e.target.closest('.story h3 a, .lead h2 a, .ed-title a, a.pic');
  if (art && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    const it = itemIndex.get(art.getAttribute('href'));
    if (it) { e.preventDefault(); openReader(it); return; }
  }
  const sv = e.target.closest('[data-save]');
  if (sv) {
    const it = itemIndex.get(sv.dataset.save) || saved.find(x => x.link === sv.dataset.save); if (!it) return;
    downloadItem(it);
    return;
  }
  const rt = e.target.closest('[data-retry]');
  if (rt) { go(true); return; }
  const ga = e.target.closest('[data-goarea]');
  if (ga) { e.preventDefault(); const [tid, area] = ga.dataset.goarea.split('|'); areaSel[tid] = area; location.hash = '#' + tid; return; }
  const al = e.target.closest('[data-alm]');
  if (al) { e.preventDefault(); document.getElementById(al.dataset.alm)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); return; }
  const shb = e.target.closest('[data-share]');
  if (shb) { const it = itemIndex.get(shb.dataset.share); if (it) openShare(it); return; }
  if (e.target.closest('#fdsRebuild')) { renderWeekend(true); return; }
  const op = e.target.closest('[data-open]');
  if (op && !e.ctrlKey && !e.metaKey) { const it = itemIndex.get(op.dataset.open); if (it) { e.preventDefault(); openReader(it); return; } }
  if (e.target.closest('#edRebuild')) { renderEdition(true); return; }
  if (e.target.closest('#edShowNew') && edPending) { const ed = edPending; edPending = null; paintEdition(ed); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  const ws = e.target.closest('[data-wscroll]');
  if (ws) { const r = $('#worldRow'); if (r) r.scrollBy({ left: +ws.dataset.wscroll * Math.max(280, r.clientWidth * .8), behavior: 'smooth' }); return; }
  const ar = e.target.closest('[data-area]');
  if (ar && paintTopic.last && paintTopic.last.topic.id === route) { areaSel[route] = ar.dataset.area; paintTopic(paintTopic.last.topic, paintTopic.last.d); $('.chips.areas')?.scrollIntoView({ block: 'nearest' }); return; }
  const cp = e.target.closest('[data-comp]');
  if (cp) { activeComp = cp.dataset.comp; store.set('comp', activeComp); renderTables(); }
  const rr = e.target.closest('[data-retry="tabelas"]'); if (rr) renderTables(true);
});
$('#refresh').addEventListener('click', async () => {
  const b = $('#refresh'); b.classList.add('spin'); b.disabled = true;
  try { await go(true); toast('Edição atualizada'); } finally { b.classList.remove('spin'); b.disabled = false; }
});
let qT; $('#q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => go(), 200); });
window.addEventListener('online', () => { setStatus(Date.now()); go(true); });
window.addEventListener('offline', () => setStatus());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && route !== 'salvos') go(); });

/* ---------- instalação PWA ---------- */
let deferred = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#install').hidden = false; });
$('#install').addEventListener('click', async () => {
  if (!deferred) return;
  deferred.prompt(); await deferred.userChoice; deferred = null; $('#install').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#install').hidden = true; toast('Kazetta instalado!'); });
// iPadOS se apresenta como Mac no Safari; o toque denuncia que é iPad
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (isIOS && !standalone && !store.get('iosHint', false)) $('#iosHint').hidden = false;
$('#iosClose').addEventListener('click', () => { $('#iosHint').hidden = true; store.set('iosHint', true); });

/* ---------- atualização automática ----------
   Quando um sw.js novo é publicado, o navegador o baixa em segundo plano.
   O app mostra o aviso; ao tocar em "Atualizar", troca de versão e recarrega. */
const askSW = (worker) => new Promise(res => {
  if (!worker) return res(null);
  const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data);
  worker.postMessage({ type: 'INFO' }, [ch.port2]);
  setTimeout(() => res(null), 1500);
});
let swReg = null, reloading = false;
async function showUpdate(worker){
  const info = await askSW(worker);
  $('#updText').textContent = info ? `Versão ${info.version}: ${info.notes}` : 'Há uma versão nova do Kazetta.';
  $('#update').hidden = false;
  $('#updNow').onclick = () => { $('#updNow').disabled = true; $('#updNow').textContent = 'Atualizando…'; worker.postMessage({ type: 'SKIP_WAITING' }); };
}
function watchUpdates(reg){
  swReg = reg;
  if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w); });
  });
  // procura versão nova ao abrir o app, ao voltar para ele e a cada 30 minutos
  const check = () => reg.update().catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  setInterval(check, 30 * 60000);
}
async function checkNow(){
  if (!swReg) { toast('Atualização automática indisponível neste navegador'); return; }
  toast('Procurando atualização…');
  try { await swReg.update(); } catch { toast('Sem conexão para verificar agora'); return; }
  setTimeout(() => { if ($('#update').hidden) toast('Você já está na versão mais recente'); }, 1500);
}
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) try {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    watchUpdates(reg);
    askSW(reg.active).then(i => { if (i) $('#ver').textContent = 'Versão ' + i.version; });
  }).catch(() => {});
} catch {}
$('#updLater').addEventListener('click', () => { $('#update').hidden = true; });
$('#checkUpd').addEventListener('click', checkNow);

/* ---------- modo leitura ---------- */
let readSet = new Set(store.get('read', []));
const markRead = link => { readSet.add(link); store.set('read', [...readSet].slice(-500)); };

// cada script é carregado uma vez só; chamadas simultâneas esperam o mesmo carregamento
const scriptLoads = new Map();
const loadScript = src => {
  if (scriptLoads.has(src)) return scriptLoads.get(src);
  const p = new Promise((res, rej) => {
    const el = document.createElement('script'); el.src = src; el.onload = res;
    el.onerror = () => { scriptLoads.delete(src); el.remove(); rej(new Error('Falha ao carregar ' + src)); };
    document.head.appendChild(el);
  });
  scriptLoads.set(src, p);
  return p;
};
const ensureLibs = () => Promise.all([window.DOMPurify || loadScript('js/vendor/purify.min.js'), window.Readability || loadScript('js/vendor/readability.js')]);
const textLen = html => { const d = document.createElement('div'); d.innerHTML = html || ''; return d.textContent.trim().length; };
const looksCut = html => /\[(…|\.\.\.)\]|continue lendo|leia mais|read more|\[&#8230;\]|…\s*$/i.test((html || '').slice(-400));

// Busca a página original pelo proxy (precisa da Vercel) e extrai o texto da matéria.
// Links do Google Notícias são primeiro convertidos no endereço real da matéria.
const resolved = new Map();
async function fetchFullArticle(link){
  const out = { html: '', page: '', url: link, title: '', image: '' };
  if (!(await probeProxy())) return out;
  let url = resolved.get(link) || link;
  if (/news\.google\./.test(url)) {
    const r = await fetch('api/proxy?mode=resolve&url=' + encodeURIComponent(url), { signal: timeout(15000) }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => ({})) : {};
    if (!j.url) return out;
    url = j.url; resolved.set(link, url);
  }
  out.url = url;
  const r = await fetch('api/proxy?mode=article&url=' + encodeURIComponent(url), { signal: timeout(20000) });
  if (!r.ok) return out;
  out.page = await r.text();
  out.url = r.headers.get('x-final-url') || url;
  await ensureLibs();
  const doc = new DOMParser().parseFromString(out.page, 'text/html');
  const base = doc.createElement('base'); base.href = out.url; doc.head.prepend(base);
  out.image = doc.querySelector('meta[property="og:image"]')?.content || '';
  const art = new Readability(doc, { charThreshold: 300 }).parse();
  out.html = art?.content || ''; out.title = art?.title || '';
  return out;
}

// Mostra a página original dentro do app, com scripts desligados (iframe isolado)
function pageView(page, url){
  const fr = document.createElement('iframe');
  fr.className = 'r-page'; fr.title = 'Página original';
  fr.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
  fr.setAttribute('referrerpolicy', 'no-referrer');
  fr.srcdoc = page.replace(/<head([^>]*)>/i, `<head$1><base href="${esc(url)}" target="_blank">`);
  return fr;
}

function cleanBody(html, it){
  const clean = DOMPurify.sanitize(html, {
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed', 'svg', 'noscript', 'source'],
    FORBID_ATTR: ['style', 'class', 'id', 'width', 'height', 'align', 'onerror', 'onload', 'srcset', 'sizes']
  });
  const box = document.createElement('div'); box.innerHTML = clean;
  box.querySelectorAll('p, div').forEach(p => {
    const t = p.textContent.trim();
    if (/apareceu primeiro em|appeared first on|^assista:|^\+ assista/i.test(t) && t.length < 260) p.remove();
  });
  // o título já aparece no topo do leitor
  box.querySelectorAll('h1').forEach(h => h.remove());
  const firstP = box.querySelector('p');
  box.querySelectorAll('h2').forEach(h => { if (firstP && (h.compareDocumentPosition(firstP) & Node.DOCUMENT_POSITION_FOLLOWING)) h.remove(); });
  box.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
  box.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src') || '';
    if (!/^https:\/\//.test(src) || (it.image && src.split('?')[0] === it.image.split('?')[0])) { (img.closest('figure') || img).remove(); return; }
    img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.alt = img.alt || '';
    img.addEventListener('error', () => (img.closest('figure') || img).remove());
  });
  box.querySelectorAll('p:empty, div:empty').forEach(n => n.remove());
  return box;
}

const reader = $('#reader'), rBody = $('#rBody');
let readerItem = null, stack = [];

// Abre uma matéria; "nested" = veio de um link dentro de outra matéria (o Voltar retorna a ela)
function openReader(it, nested = false){
  if (!nested) stack = [];
  stack.push(it);
  history.pushState({ reader: stack.length }, '');
  reader.hidden = false; document.body.classList.add('noscroll');
  renderReader(it);
  $('#rClose').focus({ preventScroll: true });
}

async function renderReader(it){
  readerItem = it; markRead(it.link);
  document.querySelectorAll(`[data-save="${CSS.escape(it.link)}"]`).forEach(b => b.closest('.story')?.classList.add('read'));
  const topic = topicById(it.topic);
  reader.style.setProperty('--c', topic?.color || 'var(--ink)');
  $('#rKicker').textContent = topic?.name || '';
  $('#rTitle').textContent = it.title;
  const setMeta = (src) => { $('#rMeta').textContent = [src, fmtDate(it.date, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · '); };
  setMeta(it.source);
  const fig = $('#rFig'), im = fig.querySelector('img');
  const showImg = src => { fig.hidden = !src; if (src) { im.src = src; im.onerror = () => { fig.hidden = true; }; } };
  showImg(it.image);
  syncReaderSave();
  fillAside(it, topic);
  rBody.innerHTML = skeleton('reader', 'Carregando a matéria…');
  reader.scrollTop = 0;

  let html = '', extracted = false, got = { page: '', url: resolved.get(it.link) || it.link };
  try {
    await ensureLibs();
    html = bodies.get(it.link) || (await idb.get(it.link))?.html || '';
    if (textLen(html) < 700 || looksCut(html)) {
      rBody.innerHTML = '<p class="r-wait">Buscando o texto completo no site do veículo…</p>' + skeleton('reader', 'Buscando o texto completo…');
      got = await fetchFullArticle(it.link).catch(() => got);
      if (readerItem !== it) return;
      // só aceita a extração se ela trouxe texto de verdade (evita menus e legendas soltas)
      if (textLen(got.html) >= 500 && textLen(got.html) > textLen(html)) {
        html = got.html; extracted = true;
        bodies.set(it.link, html); idb.put(it.link, { html, ts: Date.now() });
        if (got.title && (it.placeholder || /news\.google\./.test(it.link))) { it.title = got.title; it.placeholder = false; $('#rTitle').textContent = got.title; }
        if (!it.image && isImg(got.image)) { it.image = got.image; showImg(got.image); }
        if (/news\.google\./.test(it.link) || it.placeholder) setMeta(it.source || hostName(got.url));
      }
    } else if (html) { idb.put(it.link, { html, ts: Date.now() }); }
  } catch {}
  if (readerItem !== it) return;

  rBody.replaceChildren();
  if (textLen(html) > 0) rBody.append(cleanBody(html, it));
  const realUrl = got.url || it.link;
  if (!extracted && textLen(html) < 700) {
    if (got.page) {
      // Não deu para extrair o texto: mostra a própria página do veículo aqui dentro
      rBody.replaceChildren();
      rBody.insertAdjacentHTML('beforeend', '<p class="r-wait">Não foi possível separar o texto desta página, então ela aparece como no site do veículo:</p>');
      rBody.append(pageView(got.page, realUrl));
    } else {
      const hasProxy = await probeProxy();
      rBody.insertAdjacentHTML('beforeend', `<div class="note r-note">${!navigator.onLine
        ? 'Você está sem internet e esta matéria não foi baixada. Quando estiver conectado, toque em <strong>Baixar</strong> para guardá-la.'
        : hasProxy
        ? 'O site do veículo não respondeu agora. Tente de novo em instantes.'
        : 'Este veículo envia só um resumo. Para abrir a matéria completa dentro do Kazetta, o app precisa estar publicado na <strong>Vercel</strong> (veja o README).'}</div>`);
    }
  }
  // Rodapé com crédito ao veículo
  rBody.insertAdjacentHTML('beforeend', `<p class="r-src">Fonte: <strong>${esc(it.source || hostName(realUrl))}</strong> · <a href="${esc(realUrl)}" target="_blank" rel="noopener" data-external>ver no navegador</a></p>`);
}

// "Mais em [editoria]": ao lado da matéria no computador, embaixo dela no celular
function fillAside(it, topic){
  const aside = $('#rAside');
  const sec = topic?.parent ? CFG.topics.find(t => t.id === topic.parent) : topic;
  let pool = [];
  if (sec?.subs) for (const s of sec.subs) pool.push(...(cachedNews(s.id)?.items || []).map(i => ({ ...i, topic: s.id, sub: s.name })));
  else if (sec) pool = cachedNews(sec.id)?.items || [];
  if (!pool.length) pool = saved;
  const seen = new Set([titleKey(it.title)]);
  const list = pool.filter(i => i.link !== it.link && !seen.has(titleKey(i.title)) && seen.add(titleKey(i.title)))
    .sort((a, b) => (!!b.image - !!a.image) || (b.date - a.date)).slice(0, 6).sort((a, b) => b.date - a.date);
  aside.style.setProperty('--c', sec?.color || 'var(--ink)');
  aside.innerHTML = list.length ? `<h3 class="r-aside-t">Mais em ${esc(sec?.name || 'Kazetta')}</h3>${list.map(i => storyHTML(i, topicById(i.topic) || sec, 'row')).join('')}` : '';
}
$('#rAside').addEventListener('click', e => {
  const sv = e.target.closest('[data-save]');
  if (sv) { const it = itemIndex.get(sv.dataset.save); if (it) downloadItem(it); return; }
  const a = e.target.closest('.story h3 a, a.pic');
  if (a && !e.ctrlKey && !e.metaKey) { const it = itemIndex.get(a.getAttribute('href')); if (it) { e.preventDefault(); openReader(it, true); } }
});

function closeReader(){ if (!reader.hidden) history.back(); }
window.addEventListener('popstate', () => {
  if (reader.hidden) return;
  stack.pop();
  if (stack.length) renderReader(stack[stack.length - 1]);
  else { reader.hidden = true; document.body.classList.remove('noscroll'); readerItem = null; }
});
// Links dentro da matéria abrem no próprio leitor
rBody.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || a.hasAttribute('data-external') || e.ctrlKey || e.metaKey) return;
  const href = a.href;
  if (!/^https?:\/\//.test(href) || /\.(pdf|jpe?g|png|gif|mp4|zip)(\?|$)/i.test(href)) return;
  e.preventDefault();
  openReader({ title: a.textContent.trim() || 'Matéria', link: href, source: hostName(href), date: Date.now(), topic: readerItem?.topic, image: '', placeholder: true }, true);
});

function syncReaderSave(){
  const s = readerItem && isSaved(readerItem.link), b = readerItem && busy.has(readerItem.link);
  $('#rSave').setAttribute('aria-pressed', !!s); $('#rSave').classList.toggle('busy', !!b);
  $('#rSave span').textContent = b ? 'Baixando…' : s ? 'Baixada' : 'Baixar';
  $('#rSave').setAttribute('aria-label', s ? 'Remover das baixadas' : 'Baixar para ler offline');
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#secSheet').hidden) closeSec(); else if (!$('#share').hidden) closeShare(); else if (!$('#notif').hidden) closeNotif(); else if (!$('#cfg').hidden) closeCfg(); else closeReader();
});
$('#rClose').addEventListener('click', closeReader);
$('#rSave').addEventListener('click', () => {
  if (!readerItem) return;
  downloadItem(readerItem);
});
/* ---------- compartilhamento: link, WhatsApp, sistema e cartão com a marca do Kazetta ---------- */
const SHARE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15V4m-4 4 4-4 4 4M5 12v7h14v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
let shareItem = null, shareBlob = null, shareUrl = '', shareGen = 0;
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const brandImgs = {};
async function brand(name){ return brandImgs[name] ??= loadImg(`icons/${name}.webp`).catch(() => null); }
// Foto da matéria legível pelo canvas: 1) cópia baixada; 2) proxy da Vercel; 3) direto, se o site permitir (CORS)
async function sharePhoto(url){
  if (!isImg(url)) return null;
  const toImg = async blob => { try { return await createImageBitmap(blob); } catch { const u = URL.createObjectURL(blob); try { return await loadImg(u); } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); } } };
  try { for (const name of [OFFLINE_CACHE, ED_CACHE]) { const hit = await (await caches.open(name)).match(url); if (hit && hit.type !== 'opaque' && hit.ok) return await toImg(await hit.blob()); } } catch {}
  if (await probeProxy()) {
    try { const r = await fetch('api/proxy?mode=image&url=' + encodeURIComponent(url), { signal: timeout(12000) }); if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return await toImg(await r.blob()); } catch {}
  }
  try { const r = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: timeout(8000) }); if (r.ok) return await toImg(await r.blob()); } catch {}
  return null;
}
async function originalUrl(it){
  let u = resolved.get(it.link) || it.link;
  if (/news\.google\./.test(u) && await probeProxy()) {
    try { const r = await fetch('api/proxy?mode=resolve&url=' + encodeURIComponent(u), { signal: timeout(10000) }); const j = r.ok ? await r.json() : {}; if (j.url) { resolved.set(it.link, j.url); u = j.url; } } catch {}
  }
  return u;
}
const shareText = (it, url) => `${it.title}\n(${it.source || hostName(url)})\n${url}`;
async function openShare(it){
  shareItem = it; shareBlob = null;
  const dlg = $('#share'); dlg.hidden = false; document.body.classList.add('noscroll');
  const fmt = store.get('shareFmt', 'feed'), sty = store.get('shareStyle', 'classico');
  const chip = (k, v, name, cur) => `<button type="button" data-${k}="${v}" aria-pressed="${v === cur}">${esc(name)}</button>`;
  $('#shareBody').innerHTML = `
    <p class="sh-title">${esc(it.title)}</p>
    <p class="muted sh-src">${esc(it.source || hostName(it.link))}</p>
    <div class="sh-row">
      <button type="button" class="btn" id="shNative">${SHARE_ICON}<span>Compartilhar link</span></button>
      <a class="btn" id="shWa" target="_blank" rel="noopener">WhatsApp</a>
      <button type="button" class="btn" id="shCopy">Copiar link</button>
    </div>
    <h3 class="sh-h">Imagem com a marca do Kazetta</h3>
    <div class="chips" role="group" aria-label="Formato">${Object.entries(KZShare.FORMATS).map(([k, f]) => chip('fmt', k, f.name, fmt)).join('')}</div>
    <div class="chips" role="group" aria-label="Modelo">${Object.entries(KZShare.STYLES).map(([k, n]) => chip('sty', k, n, sty)).join('')}</div>
    <div class="sh-prev"><span class="sk sk-pic sk-share" role="status" aria-label="Gerando a imagem"></span></div>
    <p class="muted sh-note" id="shNote"></p>
    <div class="sh-row">
      <button type="button" class="btn install" id="shImg" disabled>${SHARE_ICON}<span>Compartilhar imagem</span></button>
      <button type="button" class="btn" id="shSave" disabled>Salvar imagem</button>
    </div>
    <p class="muted">O cartão mostra o veículo que publicou a matéria. Ao compartilhar, envie junto o link da fonte original.</p>`;
  $('#shareClose').focus({ preventScroll: true });
  shareUrl = it.link;
  $('#shWa').href = 'https://wa.me/?text=' + encodeURIComponent(shareText(it, shareUrl));
  originalUrl(it).then(u => { if (shareItem !== it) return; shareUrl = u; $('#shWa').href = 'https://wa.me/?text=' + encodeURIComponent(shareText(it, u)); });
  renderCard();
}
async function renderCard(){
  const it = shareItem; if (!it) return;
  const gen = ++shareGen;
  const fmt = store.get('shareFmt', 'feed'), sty = store.get('shareStyle', 'classico');
  const box = $('#shareBody .sh-prev'); box.innerHTML = '<span class="sk sk-pic sk-share" role="status" aria-label="Gerando a imagem"></span>';
  $('#shImg').disabled = $('#shSave').disabled = true;
  const [photo, logo, logoDark] = await Promise.all([sharePhoto(it.image), brand('brand-mark'), brand('brand-mark-dark')]);
  if (gen !== shareGen || shareItem !== it) return;
  const t = topicById(it.topic);
  const sec = t?.parent && t.parent !== 'almanaque' ? CFG.topics.find(x => x.id === t.parent) : t;   // no Almanaque vale o nome da seção (Nutrição, Arte…)
  const cv = document.createElement('canvas');
  try {
    KZShare.draw(cv, { title: it.title, source: it.source || hostName(it.link), date: it.date, section: sec?.name || '', color: /^#/.test(sec?.color || '') ? sec.color : '' },
      { format: fmt, style: sty, photo, logo, logoDark, host: location.host });
    shareBlob = await KZShare.toBlob(cv);
  } catch (e) { box.innerHTML = `<p class="note">Não foi possível gerar a imagem: ${esc(e.message)}</p>`; return; }
  if (gen !== shareGen) return;
  const url = URL.createObjectURL(shareBlob);
  box.innerHTML = `<img src="${url}" alt="Prévia do cartão: ${esc(it.title)}" class="fmt-${fmt}">`;
  $('#shNote').textContent = photo ? '' : it.image ? 'A foto desta matéria não pôde ser usada aqui (o site não permite ou você está sem internet), então o cartão saiu sem foto.' : '';
  $('#shImg').disabled = $('#shSave').disabled = false;
}
function closeShare(){ $('#share').hidden = true; shareItem = null; if ($('#reader').hidden && $('#cfg').hidden) document.body.classList.remove('noscroll'); }
const shareFile = () => new File([shareBlob], `kazetta-${(shareItem?.title || 'noticia').toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').slice(0, 40)}-${store.get('shareFmt', 'feed')}.jpg`, { type: 'image/jpeg' });
$('#share').addEventListener('click', async e => {
  if (e.target.id === 'share') return closeShare();
  const f = e.target.closest('[data-fmt]'), s2 = e.target.closest('[data-sty]');
  if (f || s2) {
    if (f) store.set('shareFmt', f.dataset.fmt); else store.set('shareStyle', s2.dataset.sty);
    (f || s2).parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === (f || s2)));
    return renderCard();
  }
  const it = shareItem; if (!it) return;
  if (e.target.closest('#shCopy')) {
    try { await navigator.clipboard.writeText(shareUrl); toast('Link copiado'); }
    catch { window.prompt('Copie o link:', shareUrl); }
  } else if (e.target.closest('#shNative')) {
    if (navigator.share) { try { await navigator.share({ title: it.title, text: `${it.title} (${it.source || hostName(shareUrl)})`, url: shareUrl }); } catch {} }
    else { try { await navigator.clipboard.writeText(shareUrl); toast('Este navegador não tem compartilhamento nativo: link copiado'); } catch { window.prompt('Copie o link:', shareUrl); } }
  } else if (e.target.closest('#shImg') && shareBlob) {
    const file = shareFile();
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: it.title, text: shareText(it, shareUrl) }); } catch (err) { if (err?.name !== 'AbortError') toast('Não foi possível compartilhar'); }
    } else { saveBlob(file); toast('Imagem salva. Envie-a junto com o link da matéria.'); }
  } else if (e.target.closest('#shSave') && shareBlob) { saveBlob(shareFile()); }
});
function saveBlob(file){
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
$('#shareClose').addEventListener('click', closeShare);
$('#rShare').addEventListener('click', () => { if (readerItem) openShare(readerItem); });
idb.prune(new Set(saved.map(s => s.link)));

/* ---------- tela de abertura: só no app instalado, uma vez por sessão ---------- */
{
  const sp = $('#splash');
  let first = false;
  try { first = (matchMedia('(display-mode: standalone)').matches || navigator.standalone) && !sessionStorage.getItem('kz:splash'); sessionStorage.setItem('kz:splash', '1'); } catch {}
  if (first && sp) {
    sp.hidden = false;
    const t0 = Date.now();
    const hide = () => { if (sp.classList.contains('out')) return; setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 500); }, Math.max(0, 900 - (Date.now() - t0))); };
    new MutationObserver((_, ob) => { if (main.querySelector('.story, .note')) { ob.disconnect(); hide(); } }).observe(main, { childList: true, subtree: true });
    setTimeout(hide, 2500);
  } else sp?.remove();
}

/* ---------- início ---------- */
$('#hoje').textContent = 'Barreiras, ' + new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
go();
{
  const q = new URLSearchParams(location.search);
  const ler = q.get('ler');
  if (ler) { history.replaceState(null, '', location.pathname + location.hash); setTimeout(() => openFromLink(ler, location.hash.slice(1)), 400); }
  setTimeout(() => checkVictory(q.has('fogos')), 1200);
  if (q.has('fogos')) history.replaceState(null, '', location.pathname + location.hash);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVictory(); });
}
