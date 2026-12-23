/* Kazetta — Edição do Dia: escolhe as notícias da primeira página.
   Funções puras (sem DOM): recebem as notícias já coletadas e devolvem a seleção.
   Critérios: atualidade, peso da editoria, credibilidade do veículo, interesse jornalístico (palavras-chave),
   foto disponível e confirmação por outros veículos (bônus pequeno e limitado: repetição não decide a manchete).
   Notícias iguais (títulos parecidos) viram uma só; nenhuma editoria domina os destaques. */
window.KZEdition = (() => {
  const STOP = new Set('a o os as de do da dos das e em no na nos nas um uma uns umas por para com sem sob sobre que se ao aos à às é foi são ser vai após até mais menos como entre pelo pela pelos pelas seu sua seus suas diz dizem afirma veja'.split(' '));
  const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const tokens = t => new Set(norm(t).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)));
  const jaccard = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n); };

  // Interesse jornalístico: fatos de impacto público sobem; entretenimento leve, listas e conteúdo pago descem
  const HOT = [
    /\b(stf|stj|tse|tst|supremo|congresso|senado|camara aprova|camara dos deputados|planalto|presidente|governo federal|ministro|ministerio)\b/,
    /\b(aprova|sanciona|veta|decide|julga|condena|absolve|derruba|suspende|anuncia|investiga|operacao|prende|denuncia|cassa)\b/,
    /\b(selic|copom|inflacao|ipca|pib|desemprego|dolar|ibovespa|safra|exportac|reforma tributaria|orcamento)\b/,
    /\b(morre|mortos|tragedia|acidente|chuva|enchente|incendio|explosao|terremoto|alerta|emergencia|surto|epidemia)\b/,
    /\b(eleic|eleitor|pesquisa eleitoral|candidat)\b/,
    /\b(barreiras|luis eduardo|oeste baiano|oeste da bahia|sao desiderio|formosa do rio preto|riachao das neves)\b/
  ];
  const SOFT = /\b(horoscopo|bbb|reality|fofoca|famosos|look|receita|quiz|teste:|cupom|oferta|promocao|patrocinado|publieditorial|black friday|veja fotos|assista|ao vivo:|minuto a minuto|palpite|onde assistir|escalacao provavel)\b/;

  function score(it, opt, now){
    const h = Math.max(0, (now - it.date) / 3600e3);
    const t = norm(it.title);
    let interest = 0;
    for (const re of HOT) if (re.test(t)) interest += 0.35;
    interest = Math.min(interest, 1.05);
    if (SOFT.test(t)) interest -= 0.9;
    const cred = opt.credibility[it.source] ?? 0.7;
    const tw = opt.topicWeight[it.section] ?? 0.7;
    const recency = Math.exp(-h / 10);                  // meia-vida de ~7 h
    const img = it.image ? 0.2 : 0;
    const corro = Math.min(0.25, 0.08 * ((it.sources || 1) - 1)); // confirmação por outros veículos, com teto
    return (recency * 1.2 + interest + img + corro) * (0.55 + 0.45 * cred) * (0.6 + 0.4 * tw);
  }

  /* Mudanças na lei: notícias de leis sancionadas, promulgadas, vetadas, MPs, decretos, normas publicadas
     no Diário Oficial ou que entram em vigor. Projeto apenas aprovado em uma Casa não é lei e fica de fora. */
  const LAW = /\b(sanciona|sancionad[ao]s?|sanção|promulga|promulgad[ao]|vet(a|ou|ad[ao])\b|derruba(m)? vetos?|nova lei|lei complementar|lei (n[ºo°.]|\d)|medida provisória|\bmp\b|decreto|emenda constitucional|diário oficial|\bdou\b|entra(m)? em vigor|passa(m)? a valer|vigência|regulamenta)/;
  const NOT_LAW = /\b(aprova projeto|projeto de lei|\bpl\b|\bpec\b|proposta|debate|discute|audiência pública)\b/;
  const lawKind = t => /veto|vet(a|ou|ad)/.test(t) ? 'Veto' : /promulg|emenda constitucional/.test(t) ? 'Promulgação' : /medida provisoria|\bmp\b/.test(t) ? 'Medida provisória'
    : /decreto/.test(t) ? 'Decreto' : /entra(m)? em vigor|passa(m)? a valer|vigencia/.test(t) ? 'Em vigor' : /sanc/.test(t) ? 'Sanção' : /regulamenta/.test(t) ? 'Regulamentação' : 'Lei';
  function lawsOf(pools, now, o){
    const out = [];
    for (const [section, items] of Object.entries(pools)) {
      if (!['juridico', 'politica', 'economia', 'brasil'].includes(section)) continue;
      for (const it of items || []) {
        if (!it?.title || !/^https?:\/\//.test(it.link || '') || !(now - it.date < 72 * 3600e3) || it.date > now + 3600e3) continue;
        const t = norm(it.title);
        if (!LAW.test(t)) continue;
        if (NOT_LAW.test(t) && !/sanc|promulg|vet|vigor|diario oficial|publicad/.test(t)) continue;
        out.push({ ...it, section, tk: tokens(it.title), kind: lawKind(t) });
      }
    }
    // a mesma lei noticiada por vários veículos vira um item; vale o veículo mais confiável
    const uniq = [];
    for (const it of out.sort((a, b) => b.date - a.date)) {
      const dup = uniq.find(u => jaccard(u.tk, it.tk) >= 0.45);
      if (!dup) { uniq.push(it); continue; }
      dup.sources = (dup.sources || 1) + 1;
      if ((o.credibility[it.source] ?? 0.7) > (o.credibility[dup.source] ?? 0.7)) Object.assign(dup, { title: it.title, link: it.link, source: it.source, image: it.image || dup.image });
    }
    const day = uniq.filter(i => now - i.date < 24 * 3600e3).slice(0, 6);
    const earlier = day.length ? [] : uniq.slice(0, 2);
    const strip = ({ tk, ...i }) => i;
    return { day: day.map(strip), earlier: earlier.map(strip) };
  }

  /* pools: { seção: [notícias] }  →  edição */
  function build(pools, opt = {}){
    // range: [início, fim) fixo, como o fim de semana; sem ele, as últimas windowHours horas
    const now = opt.range ? opt.range[1] : (opt.now || Date.now());
    const win = opt.range ? opt.range[1] - opt.range[0] : (opt.windowHours || 24) * 3600e3;
    const o = { credibility: opt.credibility || {}, topicWeight: opt.topicWeight || {} };
    // 1) junta tudo, só da janela da edição e com link válido
    let all = [];
    for (const [section, items] of Object.entries(pools)) for (const it of items || []) {
      if (!it?.title || !/^https?:\/\//.test(it.link || '') || !(now - it.date < win) || it.date > now + 3600e3) continue;
      if (opt.range && (it.date < opt.range[0] || it.date >= opt.range[1])) continue;
      if (SOFT.test(norm(it.title))) continue;   // entretenimento leve e conteúdo pago não entram na primeira página
      all.push({ ...it, section, tk: tokens(it.title) });
    }
    // 2) agrupa a mesma notícia contada por vários veículos; fica a versão mais confiável (com foto, se houver)
    const clusters = [];
    for (const it of all.sort((a, b) => b.date - a.date)) {
      const c = clusters.find(c => jaccard(c.tk, it.tk) >= 0.5);
      if (c) { c.members.push(it); continue; }
      clusters.push({ section: it.section, tk: it.tk, members: [it] });
    }
    let cands = clusters.map(c => {
      const srcs = new Set(c.members.map(m => m.source));
      const best = c.members.slice().sort((a, b) => ((o.credibility[b.source] ?? 0.7) + (b.image ? 0.15 : 0)) - ((o.credibility[a.source] ?? 0.7) + (a.image ? 0.15 : 0)))[0];
      const image = best.image || c.members.find(m => m.image)?.image || '';
      const it = { ...best, image, sources: srcs.size };
      it.score = score(it, o, now);
      return it;
    }).sort((a, b) => b.score - a.score);

    const used = new Set();
    const take = it => { used.add(it.link); return it; };
    const free = it => !used.has(it.link);
    const pick = (pred, n, maxPerSection = 99) => {
      const out = [], per = {};
      for (const it of cands) {
        if (out.length >= n) break;
        if (!free(it) || !pred(it)) continue;
        if ((per[it.section] = (per[it.section] || 0) + 1) > maxPerSection) continue;
        out.push(take(it));
      }
      return out;
    };
    // 3) manchete: a mais forte das editorias "de primeira página"; com foto, se houver uma quase tão forte
    const front = cands.filter(i => !['cultura', 'tecnologia'].includes(i.section));
    const pool = front.length ? front : cands;
    let lead = pool[0] || null;
    if (lead && !lead.image) { const wp = pool.find(i => i.image && i.score >= lead.score * 0.8); if (wp) lead = wp; }
    if (lead) take(lead);
    // 4) destaques: 5, no máximo 2 por editoria
    const highlights = pick(() => true, 5, 2);
    // 5) panorama nacional
    const panorama = [
      { id: 'politica', name: 'Política', items: pick(i => i.section === 'politica', 3) },
      { id: 'juridico', name: 'Justiça', items: pick(i => i.section === 'juridico', 3) },
      { id: 'economia', name: 'Economia', items: pick(i => i.section === 'economia', 3) },
      { id: 'brasil', name: 'Sociedade', items: pick(i => i.section === 'brasil', 3) }
    ];
    // 6) região: notícias locais + qualquer notícia que cite as cidades do Oeste
    const REG = /\b(barreiras|luis eduardo|lem|oeste baiano|oeste da bahia|sao desiderio|formosa do rio preto|riachao das neves|matopiba)\b/;
    const regional = pick(i => i.section === 'locais' || REG.test(norm(i.title)), 4);
    const sports = pick(i => i.section === 'esportes', 4, 4);
    const strip = ({ tk, ...it }) => it;
    return {
      lead: lead && strip(lead), highlights: highlights.map(strip),
      panorama: panorama.map(p => ({ ...p, items: p.items.map(strip) })),
      regional: regional.map(strip), sports: sports.map(strip),
      laws: lawsOf(pools, now, o),
      total: cands.length,
      // o que sobrou, já sem repetidas, para seções extras (ex.: Cultura no resumo do fim de semana)
      rest: cands.filter(free).slice(0, 40).map(strip)
    };
  }

  /* Frases do rodapé editorial: só textos com autoria verificável (Constituição, DUDH)
     ou notas do próprio Kazetta, assinadas como tal. Uma por dia. */
  const QUOTES = [
    { text: 'É livre a expressão da atividade intelectual, artística, científica e de comunicação, independentemente de censura ou licença.', by: 'Constituição Federal, art. 5º, IX' },
    { text: 'É vedada toda e qualquer censura de natureza política, ideológica e artística.', by: 'Constituição Federal, art. 220, § 2º' },
    { text: 'É assegurado a todos o acesso à informação e resguardado o sigilo da fonte, quando necessário ao exercício profissional.', by: 'Constituição Federal, art. 5º, XIV' },
    { text: 'Todo ser humano tem direito à liberdade de opinião e expressão; este direito inclui a liberdade de, sem interferência, ter opiniões e de procurar, receber e transmitir informações e ideias por quaisquer meios e independentemente de fronteiras.', by: 'Declaração Universal dos Direitos Humanos, art. 19' },
    { text: 'Toda notícia desta edição leva ao veículo que a apurou. Ler a fonte original é a melhor forma de valorizar o jornalismo.', by: 'Nota do Kazetta' },
    { text: 'Antes de compartilhar, confira a data, a fonte e se outros veículos confirmam o fato.', by: 'Nota do Kazetta' }
  ];
  const quoteFor = day => { let h = 0; for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0; return QUOTES[h % QUOTES.length]; };
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Mudou o suficiente para valer uma edição nova? (manchete diferente ou 3+ destaques novos)
  const changed = (a, b) => !a || !b || a.lead?.link !== b.lead?.link ||
    b.highlights.filter(h => !a.highlights.some(x => x.link === h.link)).length >= 3;

  return { build, quoteFor, dayKey, changed, tokens, jaccard, QUOTES };
})();
