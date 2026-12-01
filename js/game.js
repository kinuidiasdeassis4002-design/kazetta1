/* Kazetta — Caça-palavras da capa.
   Um jogo novo a cada 12 horas (00h e 12h no horário do aparelho), igual para todos os aparelhos no mesmo período.
   Toque na primeira e na última letra da palavra, ou arraste o dedo/mouse por cima dela. */
window.KZGame = (() => {
  const SIZE = 10;
  const THEMES = [
    { name: 'Jurídico', words: ['PROCESSO', 'SENTENCA', 'RECURSO', 'HABEAS', 'JUIZ', 'PROVA', 'DOLO', 'CULPA', 'PENA', 'APELACAO', 'PRISAO', 'ADVOGADO', 'DENUNCIA', 'FLAGRANTE', 'LIMINAR', 'SUMULA', 'TRIBUNAL', 'AGRAVO', 'DEFESA', 'FIANCA'] },
    { name: 'Corinthians', words: ['TIMAO', 'FIEL', 'ARENA', 'CAMPEAO', 'CLASSICO', 'ESCANTEIO', 'ZAGUEIRO', 'GOLEIRO', 'TORCIDA', 'TACA', 'ELENCO', 'DERBY', 'PENALTI', 'TITULO', 'GAVIOES', 'MOSQUETE'] },
    { name: 'Motocross', words: ['TRILHA', 'MOTO', 'LARGADA', 'SALTO', 'PNEU', 'LAMA', 'CAPACETE', 'PILOTO', 'CURVA', 'ENDURO', 'EMBREAGEM', 'MOTOR', 'GUIDAO', 'CORRENTE', 'BOTA', 'RAMPA'] },
    { name: 'Pesca', words: ['ANZOL', 'ISCA', 'VARA', 'MOLINETE', 'TUCUNARE', 'DOURADO', 'PINTADO', 'PIRARUCU', 'LINHA', 'CARRETILHA', 'BARCO', 'REDE', 'TRAIRA', 'PACU', 'CHUMBADA', 'BOIA'] },
    { name: 'Oeste baiano', words: ['BARREIRAS', 'CERRADO', 'ALGODAO', 'SOJA', 'CACHOEIRA', 'SAFRA', 'OESTE', 'BAHIA', 'MILHO', 'VEREDA', 'CHAPADA', 'COLHEITA', 'IRRIGACAO', 'RIOGRANDE'] },
    { name: 'Tecnologia', words: ['INTERNET', 'ROBO', 'CELULAR', 'CODIGO', 'DADOS', 'NUVEM', 'TECLADO', 'APLICATIVO', 'SENHA', 'TELA', 'BATERIA', 'SOFTWARE', 'ALGORITMO', 'CHIP'] },
    { name: 'Política', words: ['ELEICAO', 'VOTO', 'SENADO', 'CAMARA', 'URNA', 'PREFEITO', 'GOVERNO', 'PARTIDO', 'MANDATO', 'DEPUTADO', 'VEREADOR', 'CONGRESSO', 'PROJETO', 'SANCAO'] }
  ];
  const DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1]];      // →, ↓, ↘, ↗
  const FILL = 'AAAAAEEEEEOOOOIIIUURRRSSSTTTNNNMMDDCCLLPPBGVFHQJZX';

  const pad = n => String(n).padStart(2, '0');
  // período atual: 00h–11h59 ou 12h–23h59 no horário do aparelho
  function period(now = new Date()){
    const half = now.getHours() < 12 ? 0 : 1;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), half * 12);
    const end = new Date(start.getTime()); end.setHours(start.getHours() + 12);
    return { id: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${half ? 'T' : 'M'}`, end };
  }
  function rng(seedStr){
    let h = 1779033703 ^ seedStr.length;
    for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    let a = h >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const shuffle = (arr, r) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  function build(pid){
    for (let attempt = 0; attempt < 20; attempt++) {
      const r = rng(pid + ':' + attempt);
      const theme = THEMES[Math.floor(rng(pid)() * THEMES.length)];
      const pool = shuffle(theme.words.filter(w => w.length <= SIZE), r).slice(0, 8).sort((a, b) => b.length - a.length);
      const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(''));
      const placed = [];
      for (const w of pool) {
        let ok = false;
        for (let tries = 0; tries < 200 && !ok; tries++) {
          const [dr, dc] = DIRS[Math.floor(r() * DIRS.length)];
          const r0 = Math.floor(r() * SIZE), c0 = Math.floor(r() * SIZE);
          const cells = [...w].map((_, k) => [r0 + dr * k, c0 + dc * k]);
          if (cells.every(([y, x], k) => y >= 0 && y < SIZE && x >= 0 && x < SIZE && (!grid[y][x] || grid[y][x] === w[k]))) {
            cells.forEach(([y, x], k) => { grid[y][x] = w[k]; });
            placed.push({ word: w, cells });
            ok = true;
          }
        }
      }
      if (placed.length >= 7) {
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (!grid[y][x]) grid[y][x] = FILL[Math.floor(r() * FILL.length)];
        placed.sort((a, b) => a.word.localeCompare(b.word));
        return { theme: theme.name, grid, placed };
      }
    }
  }

  const load = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  let timer = null;
  function mount(box){
    if (!box) return;
    const p = period(), key = 'kz:game:' + p.id;
    const g = build(p.id);
    const st = load(key) || { found: [], start: Date.now(), done: 0 };
    let anchor = null, dragging = false, sel = [];

    box.innerHTML = `
      <div class="sec-head" style="--c:#c48a00"><h2>Passatempo</h2><span class="meta">Caça-palavras · tema: ${g.theme}</span><span class="meta gm-next"></span></div>
      <div class="gm">
        <div class="gm-grid" role="grid" aria-label="Caça-palavras ${SIZE} por ${SIZE}" style="--n:${SIZE}">
          ${g.grid.map((row, y) => row.map((ch, x) => `<button type="button" class="gm-c" data-y="${y}" data-x="${x}" aria-label="${ch}, linha ${y + 1}, coluna ${x + 1}">${ch}</button>`).join('')).join('')}
        </div>
        <div class="gm-side">
          <p class="gm-help">Encontre as ${g.placed.length} palavras. Toque na <strong>primeira</strong> e na <strong>última</strong> letra, ou arraste por cima. Elas podem estar na horizontal, na vertical ou na diagonal.</p>
          <ul class="gm-words">${g.placed.map(p => `<li data-w="${p.word}">${p.word}</li>`).join('')}</ul>
          <p class="gm-status" aria-live="polite"></p>
        </div>
      </div>`;
    const cells = [...box.querySelectorAll('.gm-c')];
    const cell = (y, x) => cells[y * SIZE + x];

    function paintFound(){
      cells.forEach(c => c.classList.remove('found'));
      for (const w of g.placed) if (st.found.includes(w.word)) {
        w.cells.forEach(([y, x]) => cell(y, x).classList.add('found'));
        box.querySelector(`[data-w="${w.word}"]`).classList.add('ok');
      }
      const s = box.querySelector('.gm-status');
      if (st.found.length === g.placed.length) {
        const mins = Math.max(1, Math.round(((st.done || Date.now()) - st.start) / 60000));
        s.innerHTML = `<strong>Completo!</strong> Você achou todas em ${mins} min. Volte depois das ${p.end.getHours() === 0 ? '0h' : p.end.getHours() + 'h'} para um novo.`;
      } else s.textContent = `${st.found.length} de ${g.placed.length} encontradas`;
    }
    function line(a, b){
      const dy = Math.sign(b.y - a.y), dx = Math.sign(b.x - a.x);
      const ly = Math.abs(b.y - a.y), lx = Math.abs(b.x - a.x);
      if (!(ly === 0 || lx === 0 || ly === lx)) return [];
      const n = Math.max(ly, lx);
      return Array.from({ length: n + 1 }, (_, k) => ({ y: a.y + dy * k, x: a.x + dx * k }));
    }
    function showSel(list){ cells.forEach(c => c.classList.remove('sel')); list.forEach(({ y, x }) => cell(y, x).classList.add('sel')); }
    function check(list){
      if (list.length < 3) return false;
      const str = list.map(({ y, x }) => g.grid[y][x]).join('');
      const hit = g.placed.find(w => !st.found.includes(w.word) && (w.word === str || w.word === [...str].reverse().join('')) &&
        w.cells.length === list.length && w.cells.every(([y, x]) => list.some(c => c.y === y && c.x === x)));
      if (!hit) return false;
      st.found.push(hit.word);
      if (st.found.length === g.placed.length) st.done = Date.now();
      save(key, st); paintFound();
      return true;
    }
    const pos = c => ({ y: +c.dataset.y, x: +c.dataset.x });
    const grid = box.querySelector('.gm-grid');
    let downCell = null, moved = false;
    grid.addEventListener('pointerdown', e => {
      const c = e.target.closest('.gm-c'); if (!c) return;
      e.preventDefault();
      dragging = true; moved = false; downCell = pos(c);
      sel = [downCell]; showSel(anchor ? line(anchor, downCell) : sel);
    });
    grid.addEventListener('pointermove', e => {
      if (!dragging) return;
      const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.gm-c'); if (!c) return;
      const p2 = pos(c);
      if (p2.y !== downCell.y || p2.x !== downCell.x) { moved = true; anchor = null; sel = line(downCell, p2); showSel(sel); }
    });
    const end = () => {
      if (!dragging) return; dragging = false;
      if (moved) { check(sel); showSel([]); return; }
      // toque simples: 1º toque marca o início, 2º toque marca o fim
      if (!anchor) { anchor = downCell; showSel([anchor]); return; }
      const l = line(anchor, downCell); anchor = null;
      if (!check(l) && l.length) { showSel(l); setTimeout(() => showSel([]), 350); } else showSel([]);
    };
    grid.addEventListener('pointerup', end);
    grid.addEventListener('pointercancel', () => { dragging = false; showSel([]); });
    grid.addEventListener('pointerleave', e => { if (dragging && moved) end(); });

    const next = box.querySelector('.gm-next');
    const tick = () => {
      const ms = p.end - Date.now();
      if (ms <= 0) { clearInterval(timer); mount(box); return; }
      const h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60000);
      next.textContent = `Novo jogo em ${h ? h + 'h ' : ''}${m}min`;
    };
    clearInterval(timer); tick(); timer = setInterval(tick, 30000);
    paintFound();
  }
  return { mount, period, build };
})();
