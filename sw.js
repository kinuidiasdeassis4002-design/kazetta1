/* Kazetta — service worker
   Atualização: a cada mudança no app, VERSION e NOTES mudam. O navegador percebe que este
   arquivo mudou, baixa a versão nova em segundo plano e o app mostra o aviso "Atualizar".
   - Casca do app (HTML, CSS, JS, ícones): servida do cache, sempre a mesma versão inteira
   - Notícias e dados esportivos: rede primeiro, cache se estiver offline
   - Escudos: cache com atualização em segundo plano */
const VERSION = '3.4.0';
const NOTES = 'Nova aba Fim de semana: às segundas, as principais notícias de sábado e domingo; na terça ela some sozinha.';

const SHELL_CACHE = 'kazetta-shell-' + VERSION;
const DATA_CACHE = 'kazetta-data';      // não depende da versão: notícias salvas offline continuam após atualizar
const STATIC_CACHE = 'kazetta-static';
const OFFLINE_CACHE = 'kazetta-offline'; // fotos das matérias baixadas (o app grava aqui)
const SHELL = [
  './', './index.html', './css/styles.css', './css/ui.css', './js/config.js', './js/game.js', './js/fx.js', './js/edition.js', './js/lei.js', './js/share.js', './js/app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png',
  './icons/brand-mark.webp', './icons/brand-mark-dark.webp', './icons/brand-head.webp', './icons/brand-head-dark.webp', './icons/favicon-32.png', './icons/favicon-64.png',
  './js/vendor/purify.min.js', './js/vendor/readability.js'
];

self.addEventListener('install', e => {
  // cache: 'reload' ignora o cache do navegador e garante os arquivos novos do servidor
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
  // Na primeira instalação ativa direto; nas seguintes, espera o usuário tocar em "Atualizar"
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k.startsWith('kazetta-shell-') && k !== SHELL_CACHE || /^kazetta-v\d/.test(k)).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (e.data?.type === 'INFO') e.ports[0]?.postMessage({ version: VERSION, notes: NOTES });
});

/* ---------- notificações ---------- */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'Kazetta', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Kazetta', {
    body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: d.tag, renotify: !!d.tag,
    data: { url: d.url || './index.html' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './index.html', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ type: 'OPEN', url }); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});

const EDITION_CACHE = 'kazetta-edicao';   // fotos da última Edição do Dia (para abrir sem internet)
const isData = url => /api\.rss2json\.com|site\.api\.espn\.com|economia\.awesomeapi\.com\.br|api\.bcb\.gov\.br/.test(url.host) || url.pathname.includes('/api/proxy');
const isStatic = url => /a\.espncdn\.com/.test(url.host);

async function networkFirst(req){
  const cache = await caches.open(DATA_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req);
    if (hit) return hit;
    throw err;
  }
}

async function staleWhileRevalidate(req){
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(req);
  const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}

async function fromShell(req){
  const cache = await caches.open(SHELL_CACHE);
  return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // fotos pedidas pelo cartão de compartilhamento: direto da rede (o navegador guarda por 1 dia)
  if (url.pathname.includes('/api/proxy') && url.searchParams.get('mode') === 'image') return;
  if (isData(url)) { e.respondWith(networkFirst(req)); return; }
  if (isStatic(url)) { e.respondWith(staleWhileRevalidate(req)); return; }
  // fotos de outros sites: usa a cópia baixada, se houver; senão busca na internet
  if (url.origin !== location.origin) {
    if (req.destination === 'image') e.respondWith(caches.open(OFFLINE_CACHE).then(c => c.match(req.url))
      .then(hit => hit || caches.open(EDITION_CACHE).then(c => c.match(req.url)))
      .then(hit => hit || caches.open('kazetta-fds').then(c => c.match(req.url))).then(hit => hit || fetch(req)));
    return;
  }
  // Página: sempre a da versão instalada (HTML e JS da mesma versão, nunca misturados)
  if (req.mode === 'navigate') { e.respondWith(caches.open(SHELL_CACHE).then(c => c.match('./index.html')).then(hit => hit || fetch(req))); return; }
  e.respondWith(fromShell(req));
});
