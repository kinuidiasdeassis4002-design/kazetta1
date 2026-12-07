/* Kazetta — proxy (Vercel Edge Function).
   Modos:
   - feed (padrão): RSS/JSON das fontes da lista ALLOW
   - article:  página HTML de qualquer veículo, para o modo leitura (só aceita chamadas do próprio app)
   - resolve:  converte um link do Google Notícias no endereço real da matéria
   - image:    foto de uma matéria (para o cartão de compartilhamento ser desenhado no aparelho; só imagens, até 6 MB)
*/
export const config = { runtime: 'edge' };

// Ao adicionar um feed novo em js/config.js, inclua o domínio dele aqui.
const ALLOW = new Set([
  'news.google.com', 'site.api.espn.com',
  'www.conjur.com.br', 'www.jota.info',
  'www.motocrossactionmag.com', 'www.motoo.com.br', 'www.motoadventure.com.br',
  'ge.globo.com', 'www.meutimao.com.br',
  'jornalgrandebahia.com.br', 'www.canalrural.com.br', 'sigivilares.com.br', 'aloalosalomao.com.br',
  'jornal.usp.br', 'revistacult.uol.com.br', 'www.papelpop.com',
  'www.poder360.com.br', 'agenciabrasil.ebc.com.br', 'www.camara.leg.br', 'www12.senado.leg.br',
  'tecnoblog.net', 'rss.tecmundo.com.br', 'www.tecmundo.com.br', 'canaltech.com.br',
  'www.cnnbrasil.com.br', 'feeds.folha.uol.com.br', 'www.espn.com.br', 'www.migalhas.com.br',
  'g1.globo.com', 'www.infomoney.com.br', 'res.stj.jus.br', 'query1.finance.yahoo.com',
  'agencia.fapesp.br', 'revistapesquisa.fapesp.br', 'brasil.mongabay.com', 'oeco.org.br', 'select.art.br', 'www.acn.org.br', 'www.vaticannews.va', 'www.nationalgeographicbrasil.com'
]);

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_IMG = 6 * 1024 * 1024;
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[)/i;

const text = (msg, status) => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, s-maxage=86400' }
});

export default async function handler(req) {
  const sp = new URL(req.url).searchParams;
  const mode = sp.get('mode') || 'feed';
  let u;
  try { u = new URL(sp.get('url')); } catch { return text('url inválida', 400); }
  if (!/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname)) return text('url não permitida', 403);

  // article/resolve aceitam qualquer veículo, mas só quando chamados pelo próprio app (mesma origem)
  if (mode !== 'feed') {
    const site = req.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return text('uso restrito ao app', 403);
  } else if (!ALLOW.has(u.hostname)) {
    return text('host não permitido', 403);
  }

  if (mode === 'resolve') return resolveGoogle(u);

  let upstream;
  try {
    upstream = await fetch(u.toString(), {
      redirect: 'follow',
      headers: {
        'user-agent': UA,
        'accept': mode === 'article' ? 'text/html,application/xhtml+xml' : mode === 'image' ? 'image/avif,image/webp,image/jpeg,image/png,image/*' : 'application/rss+xml, application/xml, application/json, */*',
        'accept-language': 'pt-BR,pt;q=0.9'
      }
    });
  } catch { return text('falha ao buscar', 502); }

  const ct = upstream.headers.get('content-type') || '';
  if (mode === 'article' && !/html|xml/.test(ct)) return text('não é uma página', 415);
  // image: só repassa imagens (nunca HTML/SVG, que poderiam conter scripts)
  if (mode === 'image' && !/^image\/(jpeg|png|webp|gif|avif)/i.test(ct)) return text('não é uma imagem', 415);
  const limit = mode === 'image' ? MAX_IMG : MAX_BYTES;
  const len = +upstream.headers.get('content-length') || 0;
  if (len > limit) return text('arquivo grande demais', 413);
  const body = await upstream.arrayBuffer();
  if (body.byteLength > limit) return text('arquivo grande demais', 413);

  return new Response(body, {
    status: upstream.status,
    headers: {
      'content-type': ct || 'application/xml; charset=utf-8',
      'cache-control': mode === 'image' ? 'public, max-age=86400, s-maxage=86400' : mode === 'article' ? 'public, s-maxage=3600' : 'public, s-maxage=600, stale-while-revalidate=1800',
      'x-content-type-options': 'nosniff',
      'x-final-url': upstream.url,
      'access-control-expose-headers': 'x-final-url'
    }
  });
}

/* Google Notícias: o link /rss/articles/<id> não leva direto à matéria.
   1) tenta extrair a URL embutida no id (formato antigo)
   2) senão, lê assinatura e timestamp da página do artigo e pede a URL real ao próprio Google (formato atual)
   É um método não oficial: se o Google mudar, o app mostra a página do Google e o link para o navegador. */
async function resolveGoogle(u) {
  if (!/(^|\.)news\.google\.com$/.test(u.hostname)) return json({ url: u.toString() });
  const id = u.pathname.split('/').filter(Boolean).pop();
  if (!id) return json({ error: 'sem id' }, 400);

  try {
    const raw = atob(id.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((id.length + 3) % 4));
    // ids novos contêm "AU_yqL" e precisam do passo 2; os antigos trazem a URL em texto
    const m = !raw.includes('AU_yqL') && raw.match(/https?:\/\/[\x21-\x7e]+/);
    if (m && !m[0].includes('news.google')) return json({ url: m[0] });
  } catch {}

  try {
    const page = await fetch(`https://news.google.com/articles/${id}`, { headers: { 'user-agent': UA } }).then(r => r.text());
    const sg = page.match(/data-n-a-sg="([^"]+)"/)?.[1];
    const ts = page.match(/data-n-a-ts="([^"]+)"/)?.[1];
    if (!sg || !ts) return json({ error: 'assinatura não encontrada' }, 502);
    const inner = `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`;
    const body = 'f.req=' + encodeURIComponent(JSON.stringify([[['Fbv4je', inner, null, 'generic']]]));
    const res = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8', 'user-agent': UA },
      body
    }).then(r => r.text());
    const m = res.match(/garturlres\\",\\"(https?:[^"\\]+)/);
    if (m) return json({ url: m[1] });
    const outer = JSON.parse(res.split('\n\n')[1]);
    const url = JSON.parse(outer[0][2])[1];
    if (/^https?:/.test(url)) return json({ url });
  } catch {}
  return json({ error: 'não foi possível resolver' }, 502);
}
