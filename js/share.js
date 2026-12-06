/* Kazetta — cartões de compartilhamento desenhados no próprio aparelho (canvas, sem servidor).
   Formatos: Stories 9:16, Feed 1:1, WhatsApp 4:5. Modelos: clássico, moderno, minimalista.
   A foto nunca é recortada: entra inteira ("contain"), com um fundo desfocado da própria foto preenchendo as sobras,
   para não cortar créditos ou marcas d'água do veículo. O título nunca é cortado: a letra diminui até caber. */
window.KZShare = (() => {
  const FORMATS = {
    stories: { name: 'Stories', w: 1080, h: 1920 },
    feed: { name: 'Feed', w: 1080, h: 1080 },
    whatsapp: { name: 'WhatsApp', w: 1080, h: 1350 }
  };
  const STYLES = { classico: 'Clássico', moderno: 'Moderno', minimalista: 'Minimalista' };
  const SERIF = "'Times New Roman', Times, 'Liberation Serif', serif";
  const RED = '#d40a0a';

  // quebra o texto em linhas que cabem na largura (palavras longas demais são partidas)
  function wrap(ctx, text, maxW){
    const words = text.replace(/\s+/g, ' ').trim().split(' ');
    const lines = []; let line = '';
    for (let w of words) {
      while (ctx.measureText(w).width > maxW && w.length > 1) {   // palavra maior que a linha
        let k = w.length; while (k > 1 && ctx.measureText(w.slice(0, k) + '-').width > maxW) k--;
        if (line) { lines.push(line); line = ''; }
        lines.push(w.slice(0, k) + '-'); w = w.slice(k);
      }
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW) line = t; else { lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    return lines;
  }
  // maior tamanho de letra em que o texto cabe na caixa
  function fit(ctx, text, { maxW, maxH, max, min, weight = '700', lh = 1.12, family = SERIF }){
    for (let size = max; size >= min; size -= 2) {
      ctx.font = `${weight} ${size}px ${family}`;
      const lines = wrap(ctx, text, maxW);
      if (lines.length * size * lh <= maxH) return { size, lines, lh, font: ctx.font, h: lines.length * size * lh };
    }
    ctx.font = `${weight} ${min}px ${family}`;
    let lines = wrap(ctx, text, maxW);
    const n = Math.max(1, Math.floor(maxH / (min * lh)));
    if (lines.length > n) { lines = lines.slice(0, n); lines[n - 1] = lines[n - 1].replace(/\s*\S*$/, '') + '…'; }  // último recurso, títulos enormes
    return { size: min, lines, lh, font: ctx.font, h: lines.length * min * lh };
  }
  function drawLines(ctx, f, x, y, color, align = 'left'){
    ctx.font = f.font; ctx.fillStyle = color; ctx.textBaseline = 'top'; ctx.textAlign = align;
    f.lines.forEach((l, i) => ctx.fillText(l, x, y + i * f.size * f.lh + f.size * 0.04));
    ctx.textAlign = 'left';
  }
  function fur(ctx, x, y, w, h){
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    [[0, '#7a0000'], [0.3, '#c20000'], [0.55, '#ff1f1f'], [0.78, '#c20000'], [1, '#7a0000']].forEach(([o, c]) => g.addColorStop(o, c));
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  }
  // foto inteira na caixa, com fundo desfocado da própria foto
  function photo(ctx, img, x, y, w, h, { blurBg = true, bg = '#ddd' } = {}){
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const iw = img.width, ih = img.height;
    if (blurBg) {
      // desfoque barato e igual em todos os navegadores: reduz a foto para ~32 px e amplia de volta
      const sc = Math.max(w / iw, h / ih);
      const tiny = document.createElement('canvas'); tiny.width = 32; tiny.height = Math.max(8, Math.round(32 * h / w));
      const tc = tiny.getContext('2d'); const ts = Math.max(tiny.width / iw, tiny.height / ih);
      tc.drawImage(img, (tiny.width - iw * ts) / 2, (tiny.height - ih * ts) / 2, iw * ts, ih * ts);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tiny, x, y, w, h);
      ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(x, y, w, h);
      void sc;
    } else { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
    const s = Math.min(w / iw, h / ih);
    const dw = iw * s, dh = ih * s;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
    return { dx: x + (w - dw) / 2, dy: y + (h - dh) / 2, dw, dh };
  }
  const when = d => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  /* item: { title, source, date, section, color }  ·  opts: { format, style, photo (bitmap|img|null), logo, logoDark, host } */
  function draw(canvas, item, opts){
    const F = FORMATS[opts.format] || FORMATS.feed;
    const W = F.w, H = F.h;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const M = Math.round(W * 0.07), CW = W - 2 * M;
    const tall = H / W;                       // 1, 1.25 ou 1.78
    const K = tall > 1.5 ? 1.25 : 1;          // Stories: letras maiores (a imagem é vista em tela cheia)
    const img = opts.photo || null;
    const src = (item.source || 'veículo de origem').trim();
    const credit = `Reportagem: ${src}`;
    const date = item.date ? `Publicado em ${when(item.date)}` : '';
    const foot = `Notícia do ${src} · compartilhada pelo Kazetta${opts.host ? ' · ' + opts.host : ''}`;
    const kicker = (item.section || '').toUpperCase();
    const style = opts.style in STYLES ? opts.style : 'classico';

    if (style === 'classico') {
      const ink = '#111', paper = '#fbfaf6', muted = '#5d5d5d';
      ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
      // cabeçalho de jornal
      let y = M * 0.8;
      const lh = Math.round(W * (tall > 1.5 ? 0.085 : 0.07));
      if (opts.logo) { const r = opts.logo.width / opts.logo.height; ctx.font = `700 ${lh}px ${SERIF}`;
        const tw = ctx.measureText('Kazetta').width, lw = lh * 1.05 * r, gx = (W - (lw + 14 + tw)) / 2;
        ctx.drawImage(opts.logo, gx, y - lh * 0.12, lw, lh * 1.05); ctx.fillStyle = ink; ctx.textBaseline = 'top'; ctx.fillText('Kazetta', gx + lw + 14, y); }
      else { ctx.font = `700 ${lh}px ${SERIF}`; ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('Kazetta', W / 2, y); ctx.textAlign = 'left'; }
      y += lh * 1.15;
      ctx.fillStyle = ink; ctx.fillRect(M, y, CW, 5); ctx.fillRect(M, y + 10, CW, 2); y += 12;
      ctx.font = `400 ${Math.round(K * W * 0.022)}px ${SERIF}`; ctx.fillStyle = muted; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
      ctx.fillText('Jornal digital · Barreiras, Oeste da Bahia', W / 2, y + 10); ctx.textAlign = 'left';
      y += K * W * 0.022 + 30;
      // rodapé
      const fs = Math.round(K * W * 0.022), footH = fs * 3.2 + 14;
      const footY = H - M * 0.7 - footH;
      // kicker + título (até 38% da altura útil; a foto fica com o resto)
      if (kicker) { ctx.font = `700 ${Math.round(K * W * 0.026)}px ${SERIF}`; ctx.fillStyle = item.color || RED; ctx.fillText(kicker, M, y); y += K * W * 0.026 * 1.6; }
      const avail = footY - y - 20;
      const f = fit(ctx, item.title, { maxW: CW, maxH: img ? avail * (tall > 1.5 ? 0.4 : 0.42) : avail * 0.75, max: Math.round(K * W * 0.075), min: Math.round(K * W * 0.034) });
      drawLines(ctx, f, M, y, ink); y += f.h + 18;
      ctx.font = `700 ${Math.round(K * W * 0.026)}px ${SERIF}`; ctx.fillStyle = ink; ctx.fillText(credit, M, y);
      ctx.font = `400 ${Math.round(K * W * 0.024)}px ${SERIF}`; ctx.fillStyle = muted; ctx.fillText(date, M, y + K * W * 0.034); y += K * W * 0.034 * 2 + 18;
      if (img && footY - 24 - y > H * 0.16) {
        photo(ctx, img, M, y, CW, footY - 24 - y);
        ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.strokeRect(M, y, CW, footY - 24 - y);
      }
      ctx.fillStyle = ink; ctx.fillRect(M, footY, CW, 2);
      ctx.font = `400 ${fs}px ${SERIF}`; ctx.fillStyle = muted;
      ctx.fillText('Leia a matéria completa no site do veículo de origem.', M, footY + 14);
      ctx.fillText(foot, M, footY + 14 + fs * 1.5, CW);
      fur(ctx, 0, H - 14, W, 14);
    }

    else if (style === 'moderno') {
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
      const ph = img ? Math.round(H * (tall > 1.5 ? 0.55 : tall > 1.1 ? 0.48 : 0.46)) : 0;
      if (img) photo(ctx, img, 0, 0, W, ph);
      // faixa da marca no topo da foto
      const bh = Math.round(K * W * 0.075);
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, bh);
      if (opts.logoDark) { const r = opts.logoDark.width / opts.logoDark.height; ctx.drawImage(opts.logoDark, M * 0.6, bh * 0.14, bh * 0.72 * r, bh * 0.72); }
      ctx.font = `700 ${Math.round(bh * 0.5)}px ${SERIF}`; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
      ctx.fillText('Kazetta', M * 0.6 + (opts.logoDark ? bh * 0.72 * (opts.logoDark.width / opts.logoDark.height) + 12 : 0), bh / 2);
      fur(ctx, 0, ph, W, 10);
      let y = ph + 10 + M * 0.8;
      if (kicker) { ctx.textBaseline = 'top'; ctx.font = `700 ${Math.round(K * W * 0.028)}px ${SERIF}`; ctx.fillStyle = '#ff4b4b'; ctx.fillText(kicker, M, y); y += K * W * 0.028 * 1.7; }
      const fs = Math.round(K * W * 0.023), footY = H - M * 0.8 - fs * 2.6;
      const meta = Math.round(K * W * 0.026) * 2.6 + 20;
      const f = fit(ctx, item.title, { maxW: CW, maxH: footY - y - meta - 20, max: Math.round(K * W * 0.08), min: Math.round(K * W * 0.034) });
      drawLines(ctx, f, M, y, '#fff'); y += f.h + 22;
      ctx.textBaseline = 'top'; ctx.font = `700 ${Math.round(K * W * 0.026)}px ${SERIF}`; ctx.fillStyle = '#fff'; ctx.fillText(credit, M, y);
      ctx.font = `400 ${Math.round(K * W * 0.024)}px ${SERIF}`; ctx.fillStyle = '#bdbab3'; ctx.fillText(date, M, y + K * W * 0.034);
      ctx.fillStyle = '#333'; ctx.fillRect(M, footY - 14, CW, 1);
      ctx.font = `400 ${fs}px ${SERIF}`; ctx.fillStyle = '#a3a19c'; ctx.fillText(foot, M, footY, CW);
      ctx.fillText('Leia a matéria completa no site do veículo de origem.', M, footY + fs * 1.4, CW);
    }

    else { // minimalista
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      let y = M;
      ctx.fillStyle = RED; ctx.fillRect(M, y, Math.round(K * W * 0.08), 8); y += 8 + M * 0.5;
      const fs = Math.round(K * W * 0.022), footH = Math.round(K * W * 0.06);
      const footY = H - M - footH;
      const f = fit(ctx, item.title, { maxW: CW, maxH: img ? (footY - y) * (tall > 1.5 ? 0.4 : 0.5) : (footY - y) * 0.8, max: Math.round(K * W * 0.085), min: Math.round(K * W * 0.036) });
      drawLines(ctx, f, M, y, '#111'); y += f.h + 20;
      ctx.textBaseline = 'top'; ctx.font = `400 ${Math.round(K * W * 0.026)}px ${SERIF}`; ctx.fillStyle = '#5d5d5d';
      ctx.fillText([src, item.date ? new Date(item.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : ''].filter(Boolean).join(' · '), M, y, CW);
      y += K * W * 0.026 * 1.6 + M * 0.5;
      if (img && footY - M * 0.5 - y > H * 0.15) photo(ctx, img, M, y, CW, footY - M * 0.5 - y, { blurBg: false, bg: '#f2f1ee' });
      // rodapé: marca pequena à direita, crédito à esquerda
      const lh2 = footH * 0.8;
      let lx = W - M;
      ctx.font = `700 ${Math.round(lh2 * 0.62)}px ${SERIF}`; ctx.fillStyle = '#111'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
      ctx.fillText('Kazetta', lx, footY + footH / 2); lx -= ctx.measureText('Kazetta').width + 10; ctx.textAlign = 'left';
      if (opts.logo) { const r = opts.logo.width / opts.logo.height; ctx.drawImage(opts.logo, lx - lh2 * r, footY + (footH - lh2) / 2, lh2 * r, lh2); lx -= lh2 * r; }
      ctx.font = `400 ${fs}px ${SERIF}`; ctx.fillStyle = '#5d5d5d';
      ctx.fillText(`Reportagem: ${src}`, M, footY + footH / 2 - fs * 0.7, lx - M - 20);
      ctx.fillText(opts.host ? `via Kazetta · ${opts.host}` : 'via Kazetta', M, footY + footH / 2 + fs * 0.7, lx - M - 20);
    }
    return canvas;
  }

  const toBlob = (canvas, type = 'image/jpeg', q = 0.9) => new Promise((res, rej) => canvas.toBlob(b => b ? res(b) : rej(new Error('Falha ao gerar a imagem')), type, q));
  return { FORMATS, STYLES, draw, toBlob, fit, wrap };
})();
