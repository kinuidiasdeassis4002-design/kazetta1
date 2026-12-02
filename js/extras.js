/* Kazetta — extras: cotação do dólar, comemoração de vitória do Corinthians e notificações.
   Usa funções do app expostas em window.KZ (toast, loadMatches, teamId, store, openArticle). */
window.KZExtras = (() => {
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (v, d = 4) => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: d });

  /* ================= Dólar ================= */
  const FX = 'https://economia.awesomeapi.com.br/json';
  let fxTimer = null, fxLast = null;
  async function fxFetch(){
    const [last, daily] = await Promise.all([
      fetch(FX + '/last/USD-BRL', { cache: 'no-store' }).then(r => r.json()),
      fetch(FX + '/daily/USD-BRL/15').then(r => r.json()).catch(() => [])
    ]);
    const q = last.USDBRL;
    const data = { bid: +q.bid, ask: +q.ask, pct: +q.pctChange, var: +q.varBid, high: +q.high, low: +q.low, ts: +q.timestamp * 1000,
      hist: (Array.isArray(daily) ? daily : []).map(d => +d.bid).filter(Boolean).reverse() };
    try { localStorage.setItem('kz:fx', JSON.stringify(data)); } catch {}
    return data;
  }
  function spark(vals){
    if (vals.length < 2) return '';
    const W = 120, H = 34, min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1) * W).toFixed(1)},${(H - 3 - (v - min) / span * (H - 6)).toFixed(1)}`).join(' ');
    const up = vals[vals.length - 1] >= vals[0];
    return `<svg class="fx-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Variação nos últimos ${vals.length} dias">
      <polyline points="${pts}" fill="none" stroke="${up ? '#c0392b' : '#2f7a3a'}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
  }
  function fxPaint(box, d, stale){
    if (!box?.isConnected) return;
    const up = d.pct >= 0, age = Date.now() - d.ts;
    const when = new Date(d.ts).toLocaleString('pt-BR', age > 20 * 3600e3 ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' });
    // mercado fechado (noite, fim de semana): a última cotação é a de fechamento
    const label = age > 30 * 60000 ? `Último negócio às ${when}` : `Atualizado às ${when}`;
    box.innerHTML = `
      <div class="fx-main"><span class="fx-name">Dólar comercial</span>
        <strong class="fx-val">${brl(d.bid)}</strong>
        <span class="fx-chg ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(d.pct).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%</span></div>
      <div class="fx-det"><span>Compra ${brl(d.bid)}</span><span>Venda ${brl(d.ask)}</span><span>Máx. ${brl(d.high, 4)}</span><span>Mín. ${brl(d.low, 4)}</span></div>
      <div class="fx-hist">${spark(d.hist)}<span>${d.hist.length ? d.hist.length + ' dias' : ''}</span></div>
      <div class="fx-time">${stale ? 'Sem conexão · ' : ''}${label}</div>`;
  }
  function dollar(box){
    if (!box) return;
    clearInterval(fxTimer);
    const cached = fxLast || (() => { try { return JSON.parse(localStorage.getItem('kz:fx')); } catch { return null; } })();
    if (cached) fxPaint(box, cached, !navigator.onLine); else box.innerHTML = '<div class="fx-main"><span class="fx-name">Dólar comercial</span><span class="fx-time">carregando…</span></div>';
    const tick = () => {
      if (!box.isConnected) { clearInterval(fxTimer); return; }
      if (document.visibilityState !== 'visible') return;
      fxFetch().then(d => { fxLast = d; fxPaint(box, d); }).catch(() => { if (fxLast || cached) fxPaint(box, fxLast || cached, true); });
    };
    tick(); fxTimer = setInterval(tick, 60000);   // a cada 1 minuto enquanto a capa está aberta
  }

  /* ================= Fogos: vitória do Corinthians ================= */
  function fireworks(title, sub){
    if (document.querySelector('.fw')) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wrap = document.createElement('div');
    wrap.className = 'fw'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', title);
    wrap.innerHTML = `<canvas></canvas><div class="fw-card"><p class="fw-k">Fim de jogo</p><h2>${esc(title)}</h2><p>${esc(sub)}</p><button type="button" class="btn">Valeu, Timão!</button></div>`;
    document.body.appendChild(wrap);
    const close = () => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 450); };
    wrap.querySelector('button').addEventListener('click', close);
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.tagName === 'CANVAS') close(); });
    setTimeout(close, reduce ? 6000 : 9000);
    if (reduce) return;
    const cv = wrap.querySelector('canvas'), ctx = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    size(); addEventListener('resize', size);
    const COLORS = ['#ffffff', '#f2f2f2', '#e4572e', '#f3c64a', '#d9d9d9', '#ff6b6b'];
    const parts = [], rockets = [];
    const launch = () => rockets.push({ x: (0.15 + Math.random() * 0.7) * cv.width, y: cv.height, vy: -(cv.height * (0.011 + Math.random() * 0.005)),
      top: cv.height * (0.15 + Math.random() * 0.3), c: COLORS[Math.floor(Math.random() * COLORS.length)] });
    const burst = (x, y, c) => { const n = 70 + Math.floor(Math.random() * 40);
      for (let i = 0; i < n; i++) { const a = Math.PI * 2 * i / n, s = (2 + Math.random() * 4.5) * dpr;
        parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: Math.random() < .25 ? '#fff' : c }); } };
    let t0 = performance.now(), lastLaunch = 0, raf;
    const frame = now => {
      if (!wrap.isConnected) { cancelAnimationFrame(raf); removeEventListener('resize', size); return; }
      const el = now - t0;
      if (el < 6500 && now - lastLaunch > 320) { launch(); if (Math.random() < .5) launch(); lastLaunch = now; }
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i]; r.y += r.vy; r.vy *= 0.985;
        ctx.fillStyle = r.c; ctx.fillRect(r.x - dpr, r.y, 2 * dpr, 6 * dpr);
        if (r.y <= r.top || r.vy > -1) { burst(r.x, r.y, r.c); rockets.splice(i, 1); } }
      for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.x += p.vx; p.y += p.vy; p.vy += 0.06 * dpr; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.012;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 2.2 * dpr, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  // Ao abrir o app: se o último jogo terminou com vitória do Corinthians nas últimas 36 h e ainda não foi comemorado
  async function checkVictory(force){
    try {
      const K = window.KZ;
      const ms = await K.loadMatches();
      const last = ms.filter(m => m.done).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
      if (!last) return;
      const me = K.teamId, mine = last.home.id === me ? last.home : last.away, other = last.home.id === me ? last.away : last.home;
      const won = +mine.score > +other.score;
      const recent = Date.now() - Date.parse(last.date) < 36 * 3600e3;
      const done = K.store.get('celebrated', []);
      if (force || (won && recent && !done.includes(last.id))) {
        K.store.set('celebrated', [...done, last.id].slice(-30));
        fireworks('Vitória do Timão!', `${last.home.name} ${last.home.score} × ${last.away.score} ${last.away.name} · ${last.comp}`);
      }
    } catch {}
  }

  /* ================= Notificações ================= */
  const TOPICS = [
    ['corinthians', 'Resultados e notícias do Corinthians'], ['juridico', 'Jurídico'], ['politica', 'Política'],
    ['esportes', 'Outros esportes (motocross, pesca…)'], ['locais', 'Notícias Locais'], ['tecnologia', 'Tecnologia']];
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
  const prefs = () => window.KZ.store.get('notifyTopics', ['corinthians', 'juridico', 'politica', 'locais']);

  async function serverInfo(){
    try { const r = await fetch('api/push', { cache: 'no-store' }); if (!r.ok) return null; return await r.json(); } catch { return null; }
  }
  async function currentSub(){
    try { const reg = await navigator.serviceWorker?.getRegistration(); return await reg?.pushManager?.getSubscription(); } catch { return null; }
  }
  async function saveSub(sub){
    const r = await fetch('api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: sub, topics: prefs() }) });
    if (!r.ok) throw new Error('O servidor recusou a inscrição (' + r.status + ')');
  }
  async function enable(){
    const info = await serverInfo();
    if (!info?.publicKey) throw new Error('As notificações ainda não foram configuradas no servidor do Kazetta (veja o README).');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Permissão negada. Para liberar, ajuste as notificações do Kazetta nas configurações do aparelho ou do navegador.');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(info.publicKey) });
    await saveSub(sub);
  }
  async function disable(){
    const sub = await currentSub();
    if (sub) {
      fetch('api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe().catch(() => {});
    }
  }

  async function openPanel(){
    const dlg = $('#notifyPanel');
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const sub = supported ? await currentSub() : null;
    const on = !!sub && Notification.permission === 'granted';
    const p = prefs();
    let warn = '';
    if (isIOS && !standalone) warn = 'No iPhone e no iPad, as notificações só funcionam com o Kazetta instalado na Tela de Início. Abra o app pelo ícone e ative aqui.';
    else if (!supported) warn = 'Este navegador não aceita notificações de sites. No Windows, use o Edge ou o Chrome.';
    else if (Notification.permission === 'denied') warn = 'As notificações do Kazetta estão bloqueadas. Libere nas configurações do navegador ou do aparelho e volte aqui.';
    dlg.querySelector('.np-body').innerHTML = `
      <p class="np-state ${on ? 'on' : ''}">${on ? '● Notificações ativadas neste aparelho' : '○ Notificações desativadas neste aparelho'}</p>
      <p class="np-help">O Kazetta avisa quando sair uma notícia importante dos assuntos marcados e quando terminar um jogo do Corinthians. No máximo algumas por dia; nada entre 23h e 7h, exceto resultado do Timão.</p>
      ${warn ? `<p class="note">${warn}</p>` : ''}
      <fieldset class="np-topics"><legend>Avisar sobre</legend>
        ${TOPICS.map(([id, name]) => `<label><input type="checkbox" value="${id}" ${p.includes(id) ? 'checked' : ''}> ${esc(name)}</label>`).join('')}
      </fieldset>
      <div class="np-actions">
        ${on ? '<button type="button" class="btn" id="npOff">Desativar</button><button type="button" class="btn" id="npTest">Enviar teste</button>'
             : `<button type="button" class="btn install" id="npOn" ${warn && !/bloqueadas/.test(warn) ? 'disabled' : ''}>Ativar notificações</button>`}
      </div>
      <p class="np-msg" aria-live="polite"></p>`;
    const msg = t => { dlg.querySelector('.np-msg').textContent = t; };
    dlg.querySelectorAll('.np-topics input').forEach(cb => cb.addEventListener('change', async () => {
      const sel = [...dlg.querySelectorAll('.np-topics input:checked')].map(i => i.value);
      window.KZ.store.set('notifyTopics', sel);
      const s = await currentSub(); if (s) saveSub(s).then(() => msg('Preferências salvas.')).catch(e => msg(e.message));
    }));
    dlg.querySelector('#npOn')?.addEventListener('click', async e => {
      e.target.disabled = true; msg('Ativando…');
      try { await enable(); window.KZ.toast('Notificações ativadas'); openPanel(); } catch (err) { msg(err.message); e.target.disabled = false; }
    });
    dlg.querySelector('#npOff')?.addEventListener('click', async () => { await disable(); window.KZ.toast('Notificações desativadas'); openPanel(); });
    dlg.querySelector('#npTest')?.addEventListener('click', async () => {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification('Kazetta', { body: 'Tudo certo: é assim que as notícias importantes vão chegar.', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'kz-teste' });
    });
    if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '');
    syncBell(on);
  }
  function syncBell(on){ const b = $('#bellBtn'); if (b) b.setAttribute('aria-pressed', !!on); }
  async function initBell(){
    const sub = await currentSub();
    syncBell(!!sub && window.Notification?.permission === 'granted');
    // mantém o servidor com a inscrição atual (o navegador às vezes renova a inscrição)
    if (sub && Notification.permission === 'granted') saveSub(sub).catch(() => {});
  }

  return { dollar, fireworks, checkVictory, openPanel, initBell };
})();
