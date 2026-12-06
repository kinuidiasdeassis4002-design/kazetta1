/* Kazetta — notificações (Vercel Function, Node).
   GET  ?action=config            → { enabled, publicKey } (o app usa para saber se o servidor está pronto)
   POST ?action=subscribe         → guarda a inscrição do aparelho e as editorias escolhidas
   POST ?action=unsubscribe       → remove a inscrição
   POST ?action=test              → manda uma notificação de teste só para este aparelho
   GET  ?action=run&key=SEGREDO   → procura notícias importantes e envia (chamado a cada 15 min pelo cron-job.org)

   Variáveis de ambiente na Vercel:
   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET  (o app gera as três na tela de configuração)
   KV_REST_API_URL e KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_URL / _TOKEN) — criadas ao ligar o Upstash Redis no projeto */
import webpush from 'web-push';

const TZ_OFFSET = -3;            // horário de Brasília/Bahia
const QUIET = [23, 7];           // não envia entre 23h e 7h
const MAX_PER_DAY = 6;
const MAX_AGE_MIN = 120;         // só notícias das últimas 2 horas

// Fontes vigiadas por editoria (as mesmas do app)
const SOURCES = {
  juridico: ['https://www.conjur.com.br/feed/', 'https://www.jota.info/feed'],
  politica: ['https://www.poder360.com.br/feed/', 'https://agenciabrasil.ebc.com.br/rss/politica/feed.xml', 'https://feeds.folha.uol.com.br/poder/rss091.xml'],
  esportes: ['https://ge.globo.com/rss/ge/futebol/times/corinthians/'],
  locais: ['https://sigivilares.com.br/feed/', 'https://aloalosalomao.com.br/feed/'],
  economia: ['https://agenciabrasil.ebc.com.br/rss/economia/feed.xml', 'https://g1.globo.com/rss/g1/economia/'],
  tecnologia: ['https://tecnoblog.net/feed/'],
  cultura: ['https://agenciabrasil.ebc.com.br/rss/cultura/feed.xml']
};
const NAMES = { juridico: 'Jurídico', politica: 'Política', economia: 'Economia', esportes: 'Esportes', locais: 'Notícias Locais', tecnologia: 'Tecnologia', cultura: 'Cultura' };

// O que conta como "importante": palavras fortes em geral + palavras de cada editoria
const URGENT = /\b(urgente|ao vivo|última hora|morre|morte de|tragédia|acidente grave|explosão|terremoto|incêndio|enchente|alerta)\b/i;
const STRONG = {
  juridico: /\b(stf|stj|supremo)\b.*\b(decide|julga|condena|absolve|aprova|derruba|suspende|tese|repercussão geral)\b|\bnova lei\b|\bsancion/i,
  politica: /\b(aprova|rejeita|sanciona|veta|cassad|impeachment|renuncia|prisão|preso|cpi|reforma|eleição|pesquisa eleitoral)\b/i,
  esportes: /\b(contrata|anuncia|demite|demitido|novo técnico|acerta|lesão|vende|venda|título|campeão|rebaixa)\b/i,
  locais: /\b(barreiras|luís eduardo|lem\b|são desidério|oeste baiano).*?\b(prefeit|acidente|chuva|obra|interdi|morre|polícia|operação|festa|show)/i,
  economia: /\b(selic|copom|juros|inflação|ipca|pib|dólar dispara|dólar cai|recorde|desemprego|reforma tributária|imposto|safra recorde|oeste baiano)\b/i,
  tecnologia: /\b(lança|lançamento|vazamento|golpe|ataque hacker|apagão|fora do ar|instabilidade)\b/i,
  cultura: /\b(morre|prêmio|vence|indicad|lança|estreia|festival)\b/i
};

/* ---------- Redis (Upstash REST) ---------- */
const R_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const R_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
async function redis(...cmd){
  const r = await fetch(R_URL, { method: 'POST', headers: { authorization: `Bearer ${R_TOK}`, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json(); if (j.error) throw new Error(j.error); return j.result;
}

const ready = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && R_URL && R_TOK);
const send = (res, status, obj) => { res.status(status).setHeader('content-type', 'application/json; charset=utf-8'); res.setHeader('cache-control', 'no-store'); res.end(JSON.stringify(obj)); };
const today = () => new Date(Date.now() + TZ_OFFSET * 3600e3).toISOString().slice(0, 10);
const hourNow = () => process.env.KZ_TEST_HOUR ? +process.env.KZ_TEST_HOUR : new Date(Date.now() + TZ_OFFSET * 3600e3).getUTCHours();

export default async function handler(req, res){
  const action = req.query.action || 'config';
  try {
    if (action === 'config') return send(res, 200, { enabled: ready(), publicKey: process.env.VAPID_PUBLIC_KEY || null,
      missing: [!process.env.VAPID_PUBLIC_KEY && 'VAPID_PUBLIC_KEY', !process.env.VAPID_PRIVATE_KEY && 'VAPID_PRIVATE_KEY', !process.env.CRON_SECRET && 'CRON_SECRET', !(R_URL && R_TOK) && 'Upstash Redis'].filter(Boolean) });
    if (!ready()) return send(res, 503, { error: 'Notificações ainda não configuradas no servidor' });
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:kazetta@example.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

    if (req.method === 'POST' && ['subscribe', 'unsubscribe', 'test'].includes(action)) {
      // só aceita chamadas do próprio app
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin') return send(res, 403, { error: 'uso restrito ao app' });
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const sub = body.subscription;
      if (!sub?.endpoint || !/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) return send(res, 400, { error: 'inscrição inválida' });
      if (action === 'unsubscribe') { await redis('HDEL', 'kz:subs', sub.endpoint); return send(res, 200, { ok: true }); }
      if (action === 'subscribe') {
        const topics = (Array.isArray(body.topics) ? body.topics : Object.keys(SOURCES)).filter(t => SOURCES[t] || t === 'timao');
        await redis('HSET', 'kz:subs', sub.endpoint, JSON.stringify({ sub, topics, ts: Date.now() }));
        return send(res, 200, { ok: true, topics });
      }
      await webpush.sendNotification(sub, JSON.stringify({ title: 'Kazetta', body: 'Notificações funcionando neste aparelho.', url: './index.html#capa', tag: 'kz-teste' }));
      return send(res, 200, { ok: true });
    }

    if (action === 'run') {
      const auth = req.headers.authorization === `Bearer ${process.env.CRON_SECRET}` || req.query.key === process.env.CRON_SECRET;
      if (!process.env.CRON_SECRET || !auth) return send(res, 401, { error: 'chave inválida' });
      return send(res, 200, await run(req.query.dry === '1'));
    }
    return send(res, 400, { error: 'ação desconhecida' });
  } catch (e) {
    return send(res, 500, { error: String(e.message || e).slice(0, 200) });
  }
}

/* ---------- varredura ---------- */
// cada notícia enviada vira uma chave que expira sozinha em 2 dias
const sentKey = id => 'kz:sent:' + [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7).toString(36);
const decode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&#39;|&#8217;/g, "'")
  .replace(/&#8211;|&#8212;/g, '–').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();
function parseFeed(xml){
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].map(m => {
    const g = tag => decode((m[0].match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`)) || [])[1] || '');
    return { title: g('title'), link: g('link'), date: Date.parse(g('pubDate')) || 0 };
  }).filter(i => i.title && i.link);
}
async function fetchText(url){
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Kazetta notificações)' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  // Folha usa ISO-8859-1: respeita o charset do cabeçalho ou do XML
  const buf = await r.arrayBuffer();
  const head = new TextDecoder('latin1').decode(buf.slice(0, 300));
  const cs = (r.headers.get('content-type') || '').match(/charset=([\w-]+)/i)?.[1] || head.match(/encoding=["']([\w-]+)/i)?.[1] || 'utf-8';
  try { return new TextDecoder(cs).decode(buf); } catch { return new TextDecoder().decode(buf); }
}
function score(topic, title){
  let s = 0;
  if (URGENT.test(title)) s += 3;
  if (STRONG[topic]?.test(title)) s += 2;
  if (topic === 'esportes' && /corinthians|timão/i.test(title)) s += 1;
  return s;
}
// resultado final do Corinthians (ESPN): avisa no fim do jogo
async function timaoResult(){
  const out = [];
  for (const lg of ['bra.1', 'conmebol.libertadores', 'bra.camp.paulista', 'bra.copa_do_brazil']) {
    try {
      const j = JSON.parse(await fetchText(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/teams/874/schedule`));
      for (const ev of j.events || []) {
        const c = ev.competitions?.[0]; if (!c?.status?.type?.completed) continue;
        const end = Date.parse(ev.date) + 2.2 * 3600e3;
        if (Date.now() - end > 3 * 3600e3 || Date.now() < end - 1800e3) continue;   // terminou há menos de 3 h
        const me = c.competitors.find(x => x.team?.id === '874'), op = c.competitors.find(x => x.team?.id !== '874');
        if (!me || !op) continue;
        const a = +me.score?.displayValue, b = +op.score?.displayValue;
        const verdict = a > b ? 'VITÓRIA DO TIMÃO!' : a < b ? 'Fim de jogo' : 'Fim de jogo: empate';
        out.push({ id: 'jogo:' + ev.id, topic: 'timao', title: `⚽ ${verdict}`, body: `Corinthians ${a} × ${b} ${op.team.shortDisplayName || op.team.displayName}`, url: './index.html#esportes', priority: 10 });
      }
    } catch {}
  }
  return out;
}
async function run(dry){
  const h = hourNow();
  const quiet = h >= QUIET[0] || h < QUIET[1];
  const dayKey = 'kz:count:' + today();
  const sentToday = +(await redis('GET', dayKey)) || 0;
  const candidates = await timaoResult();
  for (const [topic, urls] of Object.entries(SOURCES)) {
    for (const url of urls) {
      try {
        for (const it of parseFeed(await fetchText(url))) {
          if (!it.date || Date.now() - it.date > MAX_AGE_MIN * 60000) continue;
          const sc = score(topic, it.title);
          if (sc >= 2) candidates.push({ id: it.link, topic, title: NAMES[topic], body: it.title, url: './index.html?ler=' + encodeURIComponent(it.link) + '#' + topic, priority: sc });
        }
      } catch {}
    }
  }
  // tira os já enviados e escolhe os mais importantes
  const fresh = [];
  for (const c of candidates.sort((a, b) => b.priority - a.priority)) {
    if (fresh.some(f => f.body === c.body)) continue;
    if (await redis('EXISTS', sentKey(c.id))) continue;
    fresh.push(c);
  }
  // resultado do Timão sai até no horário de silêncio; o resto respeita silêncio e limite diário (no máximo 3 por rodada)
  const timao = fresh.filter(c => c.topic === 'timao');
  const news = quiet ? [] : fresh.filter(c => c.topic !== 'timao').slice(0, Math.max(0, MAX_PER_DAY - sentToday));
  const toSend = [...timao, ...news].slice(0, 3);
  if (dry) return { quiet, sentToday, candidates: fresh.map(f => `${f.priority} ${f.topic}: ${f.body}`), wouldSend: toSend.map(t => t.body) };

  const subs = Object.entries(await redis('HGETALL', 'kz:subs').then(a => { const o = {}; for (let i = 0; i < (a || []).length; i += 2) o[a[i]] = a[i + 1]; return o; }));
  let delivered = 0, removed = 0;
  for (const n of toSend) {
    await redis('SET', sentKey(n.id), '1', 'EX', 172800);
    if (n.topic !== 'timao') await redis('INCR', dayKey), await redis('EXPIRE', dayKey, 172800);
    for (const [endpoint, raw] of subs) {
      const s = JSON.parse(raw);
      const wants = n.topic === 'timao' ? (s.topics.includes('timao') || s.topics.includes('esportes')) : s.topics.includes(n.topic);
      if (!wants) continue;
      try { await webpush.sendNotification(s.sub, JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.id.slice(0, 60) }), { TTL: 3600 }); delivered++; }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { await redis('HDEL', 'kz:subs', endpoint); removed++; } }
    }
  }
  return { quiet, sent: toSend.map(t => t.body), delivered, removed, subscribers: subs.length };
}
