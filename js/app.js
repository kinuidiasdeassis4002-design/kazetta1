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

function splitTitle(title, source){
  let t = unent(title).trim(), s = unent(source);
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
      || it.querySelector('enclosure[type^="image"]')?.getAttribute('url') || firstImgIn(g('description'));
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

async function fetchFeed(src){
  const url = src.url || src, name = src.name || '';
  const named = items => name ? items.map(i => ({ ...i, source: /news\.google\./.test(url) ? i.source : name })) : items;
  const p = await viaProxy(url);
  if (p) return named(parseRSS(await p.text(), url));
  return named(await viaRss2json(url));
}
function viaRss2json(url){
  return queued(async () => {
    const r = await fetch(RSS2JSON + encodeURIComponent(url), { signal: timeout(15000) });
    const j = await r.json().catch(() => ({}));
    if (j.status !== 'ok') throw new Error(j.message || 'HTTP ' + r.status);
    const isGoogle = /news\.google\./.test(url);
    return j.items.map(it => {
      const { title, source } = splitTitle(it.title, isGoogle ? '' : cleanChan(j.feed?.title || '', url));
      const img = it.thumbnail || (/(jpe?g|png|webp)/i.test(it.enclosure?.type || it.enclosure?.link || '') ? it.enclosure.link : '') || firstImgIn(it.description);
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

let saved = store.get('saved', []);
const isSaved = link => saved.some(s => s.link === link);
function toggleSave(item){
  if (isSaved(item.link)) { saved = saved.filter(s => s.link !== item.link); toast('Removida dos salvos'); }
  else { saved.unshift({ ...item, savedAt: Date.now() }); saved = saved.slice(0, 200); toast('Notícia salva para ler depois'); }
  store.set('saved', saved);
}

/* ---------- render: notícias ---------- */
const itemIndex = new Map();
function storyHTML(it, topic, cls = ''){
  itemIndex.set(it.link, { ...it, topic: topic?.id });
  const s = isSaved(it.link);
  const pic = cls.includes('big') && it.image ? `<a class="pic" href="${esc(it.link)}" target="_blank" rel="noopener" tabindex="-1"><img src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>` : '';
  if (readSet.has(it.link)) cls += ' read';
  return `<article class="story ${cls}" style="--c:${topic?.color || 'var(--ink)'}">${pic}
    <h3><a href="${esc(it.link)}" target="_blank" rel="noopener">${esc(it.title)}</a></h3>
    <div class="src">${it.source ? `<b>${esc(it.source)}</b><span>·</span>` : ''}<time datetime="${new Date(it.date).toISOString()}">${fmtAgo(it.date)}</time></div>
    <button class="save" type="button" data-save="${esc(it.link)}" aria-pressed="${s}" aria-label="${s ? 'Remover dos salvos' : 'Salvar para ler depois'}">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>
    </button>
  </article>`;
}
const filterQ = items => {
  const q = $('#q').value.trim().toLowerCase();
  return q ? items.filter(i => (i.title + ' ' + i.source).toLowerCase().includes(q)) : items;
};
const errorNote = (msg, retry) => `<div class="note"><strong>Não foi possível carregar agora.</strong> ${esc(msg)}<br>
  <button class="btn" type="button" data-retry="${retry}">Tentar de novo</button></div>`;

// A capa se monta aos poucos: cada editoria aparece assim que chega
let frontGen = 0;
async function renderFront(force){
  const gen = ++frontGen;
  main.innerHTML = `<div class="loading">Montando a capa…</div>`;
  const blocks = CFG.topics.map(t => ({ t, d: null, err: '', pending: true }));
  let tm;
  const paint = () => { clearTimeout(tm); tm = setTimeout(() => { if (route === 'capa' && gen === frontGen) paintFront(blocks); }, 150); };
  await Promise.allSettled(blocks.map(b => loadTopic(b.t, force)
    .then(d => { b.d = d; }).catch(e => { b.err = e.message; })
    .finally(() => { b.pending = false; paint(); })));
}

let timaoHTML = '';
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
  const firsts = ok.map(b => ({ ...(b.d.items.find(i => i.image && Date.now() - i.date < 12 * 3600e3) || b.d.items[0]), t: b.t }))
    .sort((a, b) => (!!b.image - !!a.image) || (b.date - a.date));
  const lead = firsts[0];
  const side = firsts.slice(1, 5).sort((a, b) => b.date - a.date);
  const used = new Set(firsts.slice(0, 5).map(f => f.link));
  { const { t, ...it } = lead; itemIndex.set(it.link, { ...it, topic: t.id }); }
  main.innerHTML = `
    <section class="front" aria-label="Destaques">
      <div class="lead" style="--c:${lead.t.color}">
        ${lead.image ? `<a class="pic" href="${esc(lead.link)}" target="_blank" rel="noopener" tabindex="-1"><img src="${esc(lead.image)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>` : ''}
        <p class="kicker">${esc(lead.t.name)}</p>
        <h2><a href="${esc(lead.link)}" target="_blank" rel="noopener">${esc(lead.title)}</a></h2>
        ${lead.image ? '' : (d => d ? `<p class="dek">${esc(d)}</p>` : '')(excerpt(bodies.get(lead.link), 300, lead.title))}
        <div class="src">${lead.source ? `<b>${esc(lead.source)}</b><span>·</span>` : ''}${fmtAgo(lead.date)}</div>
      </div>
      <div class="lead-side">${side.map(f => `<div><p class="kicker" style="--c:${f.t.color}">${esc(f.t.name)}</p>${storyHTML(f, f.t)}</div>`).join('')}</div>
    </section>
    <div class="grid">${blocks.map(b => `
      <section class="col" style="--c:${b.t.color}">
        <div class="sec-head"><h2>${esc(b.t.name)}</h2><a class="more" href="#${b.t.id}">Ver tudo →</a></div>
        ${b.d ? filterQ(b.d.items.filter(i => !used.has(i.link))).slice(0, 4).map(i => storyHTML(i, b.t)).join('') || '<p class="empty">Nada encontrado.</p>'
              : b.pending ? '<p class="empty">Carregando…</p>' : errorNote(b.err || '', b.t.id)}
      </section>`).join('')}
    </div>
    <section class="col" id="capa-timao" style="--c:var(--ink)">${timaoHTML}</section>`;
  setStatus(Math.min(...ok.map(b => b.d.ts)));
  if (!blocks.some(b => b.pending)) miniTable();
}

async function renderTopic(topic, force){
  main.innerHTML = `<div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2><span class="meta">${esc(topic.kicker)}</span></div><div class="loading">Buscando notícias…</div>`;
  let d;
  try { d = await loadTopic(topic, force); }
  catch (e) { if (route === topic.id) main.innerHTML = main.firstElementChild.outerHTML + errorNote(e.message, topic.id); return; }
  if (route !== topic.id) return;
  const items = filterQ(d.items);
  main.innerHTML = `
    <div class="sec-head" style="--c:${topic.color}"><h2>${esc(topic.name)}</h2>
      <span class="meta">${esc(topic.kicker)} · ${items.length} notícias${d.stale ? ' · versão salva' : ''}</span></div>
    ${items.length ? `${storyHTML(items[0], topic, 'big')}<div class="list">${items.slice(1).map(i => storyHTML(i, topic)).join('')}</div>`
                   : '<p class="empty">Nenhuma manchete corresponde à busca.</p>'}`;
  setStatus(d.ts);
}

function renderSaved(){
  const items = filterQ(saved);
  main.innerHTML = `<div class="sec-head"><h2>Salvos</h2><span class="meta">${saved.length} notícias guardadas neste aparelho</span></div>
    ${items.length ? `<div class="list">${items.map(i => storyHTML(i, CFG.topics.find(t => t.id === i.topic))).join('')}</div>`
                   : '<p class="empty">Toque no marcador ao lado de uma manchete para guardá-la aqui.</p>'}`;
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
      const cls = [r.id === CFG.teamId ? 'me' : '', z && r.rank <= z.top ? 'zt' : '', z && r.rank > n - z.bottom ? 'zb' : ''].join(' ');
      return `<tr class="${cls}"><td class="pos">${r.rank}</td><td class="t">${teamCell(r, r.id === CFG.teamId)}</td><td class="pts">${esc(r.P)}</td><td>${esc(r.J)}</td><td>${esc(r.V)}</td>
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
async function renderTables(force){
  main.innerHTML = `<div class="sec-head"><h2>Tabelas do Timão</h2><span class="meta">Dados: ESPN</span></div>
    <div class="chips" role="group" aria-label="Campeonato">${CFG.competitions.map(c =>
      `<button type="button" data-comp="${c.id}" aria-pressed="${c.id === activeComp}">${esc(c.name)}</button>`).join('')}</div>
    <div class="sports"><div id="tblArea"><div class="loading">Carregando tabela…</div></div>
    <aside id="jogos"><div class="loading">Carregando jogos…</div></aside></div>`;
  const comp = CFG.competitions.find(c => c.id === activeComp) || CFG.competitions[0];
  const area = $('#tblArea');
  // Tabela
  if (comp.type === 'knockout') {
    area.innerHTML = `<p class="note" style="border-color:var(--ink)">A ${esc(comp.name)} é disputada em mata-mata — não há tabela de pontos. Os confrontos do Corinthians aparecem na lista de jogos.</p>`;
  } else {
    try {
      const groups = await loadStandings(comp, force);
      const mine = groups.filter(g => g.rows.some(r => r.id === CFG.teamId));
      const others = groups.filter(g => !mine.includes(g));
      area.innerHTML = groups.length ? mine.map(g => tableHTML(g, comp, groups.length > 1 ? `${comp.name} · ${g.name.replace('Group', 'Grupo')}` : `${comp.name} ${g.name}`)).join('') +
        (comp.zones ? `<p class="legend"><span><i style="background:#1f4fe0"></i>${comp.zones.top} primeiros</span><span><i style="background:#c0392b"></i>Zona de rebaixamento</span><span><i style="background:var(--hl);outline:1px solid var(--rule)"></i>Corinthians</span></p>` : '') +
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
    $('#jogos').innerHTML = `
      <div class="sec-head"><h2 style="font-size:20px">Próximos jogos</h2></div>${next.map(matchHTML).join('') || '<p class="empty">Sem jogos marcados.</p>'}
      <div class="sec-head"><h2 style="font-size:20px">Últimos resultados</h2></div>${last.map(matchHTML).join('') || '<p class="empty">Sem resultados.</p>'}`;
  } catch (e) { $('#jogos').innerHTML = errorNote(e.message, 'tabelas'); }
  setStatus(Date.now());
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

/* ---------- roteamento ---------- */
const ROUTES = [{ id: 'capa', name: 'Capa' }, ...CFG.topics, { id: 'tabelas', name: 'Tabelas' }, { id: 'salvos', name: 'Salvos' }];
let route = 'capa';
$('#nav').innerHTML = ROUTES.map(r => `<a href="#${r.id}" data-r="${r.id}" style="--c:${r.color || 'var(--ink)'}">${esc(r.name)}</a>`).join('');

function go(force = false){
  route = (location.hash.slice(1) || 'capa');
  if (!ROUTES.some(r => r.id === route)) route = 'capa';
  document.querySelectorAll('#nav a').forEach(a => {
    const on = a.dataset.r === route;
    a.toggleAttribute('aria-current', on); if (on) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
  });
  $('#toolbar').hidden = route === 'tabelas';
  const t = CFG.topics.find(x => x.id === route);
  document.title = route === 'capa' ? 'Kazetta' : `${ROUTES.find(r => r.id === route).name} · Kazetta`;
  if (route === 'capa') return renderFront(force);
  if (route === 'tabelas') return renderTables(force);
  if (route === 'salvos') return renderSaved();
  return renderTopic(t, force);
}

function setStatus(ts){
  const s = $('#status');
  if (!navigator.onLine) { s.textContent = 'Sem conexão · mostrando a última edição salva'; s.classList.add('off'); return; }
  s.classList.remove('off');
  s.textContent = ts ? `Atualizado ${fmtAgo(ts)}` : '';
}

/* ---------- eventos ---------- */
window.addEventListener('hashchange', () => { go(); main.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); });
main.addEventListener('click', e => {
  const art = e.target.closest('.story h3 a, .lead h2 a, a.pic');
  if (art && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    const it = itemIndex.get(art.getAttribute('href'));
    if (it) { e.preventDefault(); openReader(it); return; }
  }
  const sv = e.target.closest('[data-save]');
  if (sv) {
    const it = itemIndex.get(sv.dataset.save); if (!it) return;
    toggleSave(it);
    const s = isSaved(it.link);
    sv.setAttribute('aria-pressed', s); sv.setAttribute('aria-label', s ? 'Remover dos salvos' : 'Salvar para ler depois');
    if (route === 'salvos') renderSaved();
    return;
  }
  const rt = e.target.closest('[data-retry]');
  if (rt) { go(true); return; }
  const cp = e.target.closest('[data-comp]');
  if (cp) { activeComp = cp.dataset.comp; store.set('comp', activeComp); renderTables(); }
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

const loadScript = src => new Promise((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Falha ao carregar ' + src));
  document.head.appendChild(el);
});
const ensureLibs = () => (window.Readability && window.DOMPurify) ? Promise.resolve() : Promise.all([loadScript('js/vendor/purify.min.js'), loadScript('js/vendor/readability.js')]);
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
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed', 'svg', 'noscript'],
    FORBID_ATTR: ['style', 'class', 'id', 'width', 'height', 'align', 'onerror', 'onload']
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
  const topic = CFG.topics.find(t => t.id === it.topic);
  reader.style.setProperty('--c', topic?.color || 'var(--ink)');
  $('#rKicker').textContent = topic?.name || '';
  $('#rTitle').textContent = it.title;
  const setMeta = (src) => { $('#rMeta').textContent = [src, fmtDate(it.date, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · '); };
  setMeta(it.source);
  const fig = $('#rFig'), im = fig.querySelector('img');
  const showImg = src => { fig.hidden = !src; if (src) { im.src = src; im.onerror = () => { fig.hidden = true; }; } };
  showImg(it.image);
  syncReaderSave();
  rBody.innerHTML = '<p class="r-wait">Carregando a matéria…</p>';
  reader.scrollTop = 0;

  let html = '', extracted = false, got = { page: '', url: resolved.get(it.link) || it.link };
  try {
    await ensureLibs();
    html = bodies.get(it.link) || (await idb.get(it.link))?.html || '';
    if (textLen(html) < 700 || looksCut(html)) {
      rBody.insertAdjacentHTML('beforeend', '<p class="r-wait">Buscando o texto completo no site do veículo…</p>');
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
      rBody.insertAdjacentHTML('beforeend', `<div class="note r-note">${hasProxy
        ? 'O site do veículo não respondeu agora. Tente de novo em instantes.'
        : 'Este veículo envia só um resumo. Para abrir a matéria completa dentro do Kazetta, o app precisa estar publicado na <strong>Vercel</strong> (veja o README).'}</div>`);
    }
  }
  // Rodapé com crédito ao veículo
  rBody.insertAdjacentHTML('beforeend', `<p class="r-src">Fonte: <strong>${esc(it.source || hostName(realUrl))}</strong> · <a href="${esc(realUrl)}" target="_blank" rel="noopener" data-external>ver no navegador</a></p>`);
}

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
  const s = readerItem && isSaved(readerItem.link);
  $('#rSave').setAttribute('aria-pressed', !!s);
  $('#rSave span').textContent = s ? 'Salva' : 'Salvar';
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeReader(); });
$('#rClose').addEventListener('click', closeReader);
$('#rSave').addEventListener('click', () => {
  if (!readerItem) return;
  toggleSave(readerItem); syncReaderSave();
  document.querySelectorAll(`[data-save="${CSS.escape(readerItem.link)}"]`).forEach(b => b.setAttribute('aria-pressed', isSaved(readerItem.link)));
  if (route === 'salvos') renderSaved();
});
$('#rShare').addEventListener('click', async () => {
  if (!readerItem) return;
  try {
    const url = resolved.get(readerItem.link) || readerItem.link;
    if (navigator.share) await navigator.share({ title: readerItem.title, url });
    else { await navigator.clipboard.writeText(url); toast('Link copiado'); }
  } catch {}
});
idb.prune(new Set(saved.map(s => s.link)));

/* ---------- início ---------- */
$('#hoje').textContent = 'Barreiras, ' + new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
go();
}
