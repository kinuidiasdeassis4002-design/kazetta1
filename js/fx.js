/* Kazetta — fogos de artifício para vitória do Corinthians.
   Desenha em um <canvas> por cima do app por alguns segundos. Toque em qualquer lugar para fechar.
   Com "reduzir movimento" ligado no aparelho, mostra só o aviso, sem animação. */
window.KZFx = (() => {
  const COLORS = ['#ffffff', '#f2f2f2', '#e4572e', '#ffd23f', '#d9d9d9', '#ff8c42', '#bfbfbf'];
  function celebrate({ title, line, sub }){
    if (document.getElementById('fx')) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wrap = document.createElement('div');
    wrap.id = 'fx'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-label', title);
    wrap.innerHTML = `<canvas aria-hidden="true"></canvas>
      <div class="fx-card"><p class="fx-k">${title}</p><p class="fx-l">${line}</p>${sub ? `<p class="fx-s">${sub}</p>` : ''}
      <button type="button" class="btn install">Vai, Corinthians!</button></div>`;
    document.body.appendChild(wrap);
    const close = () => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 400); cancelAnimationFrame(raf); clearTimeout(stopT); };
    wrap.addEventListener('click', close);
    let raf = 0, stopT = setTimeout(close, calm ? 6000 : 9000);
    if (calm) return;

    const cv = wrap.querySelector('canvas'), ctx = cv.getContext('2d');
    const dpr = Math.min(2, devicePixelRatio || 1);
    const size = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); addEventListener('resize', size);
    const rockets = [], sparks = [];
    let t0 = performance.now(), last = t0, launched = 0;
    const launch = () => {
      rockets.push({ x: innerWidth * (0.15 + Math.random() * 0.7), y: innerHeight + 10, vx: (Math.random() - 0.5) * 1.5,
        vy: -(innerHeight * (0.012 + Math.random() * 0.005)) - 6, color: COLORS[Math.floor(Math.random() * COLORS.length)] });
      launched++;
    };
    const burst = r => {
      const n = 70 + Math.floor(Math.random() * 40), ring = Math.random() < 0.35;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, s = ring ? 4.2 : 1.2 + Math.random() * 4.2;
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: 0.009 + Math.random() * 0.012,
          color: Math.random() < 0.75 ? r.color : '#ffffff' });
      }
    };
    const frame = now => {
      const dt = Math.min(2.5, (now - last) / 16.7); last = now;
      if (now - t0 < 6500 && Math.random() < 0.06 * dt) launch();
      if (launched === 0) { launch(); launch(); }
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i]; r.x += r.vx * dt; r.y += r.vy * dt; r.vy += 0.16 * dt;
        ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(r.x, r.y, 2.4, 0, 7); ctx.fill();
        if (r.vy >= -1) { burst(r); rockets.splice(i, 1); }
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.05 * dt; p.vx *= 0.985; p.vy *= 0.985; p.life -= p.decay * dt;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.8 + p.life, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  return { celebrate };
})();
