/* Kazetta — artigos alterados por uma lei nova.
   Duas fontes, sempre identificadas na tela:
   1) texto oficial da norma no Planalto (lido pelo proxy da Vercel): artigos com nova redação, acrescentados ou revogados;
   2) a própria notícia: artigos que ela cita (quando o texto oficial não está disponível).
   Funções puras, sem DOM, para poderem ser testadas. */
window.KZLei = (() => {
  const sp = t => String(t || '').replace(/ /g, ' ').replace(/[ \t\r\f\v]+/g, ' ').replace(/ *\n */g, '\n').trim();
  const ORD = '[º°o]?';
  const ARTNUM = `\\d+${ORD}(?:-[A-Z])?`;
  // apelidos das leis mais alteradas (número/ano → nome)
  const KNOWN = {
    '2848/1940': 'Código Penal', '3689/1941': 'Código de Processo Penal', '5452/1943': 'CLT', '10406/2002': 'Código Civil',
    '13105/2015': 'Código de Processo Civil', '8069/1990': 'Estatuto da Criança e do Adolescente', '8078/1990': 'Código de Defesa do Consumidor',
    '9503/1997': 'Código de Trânsito Brasileiro', '14133/2021': 'Lei de Licitações', '11340/2006': 'Lei Maria da Penha', '7210/1984': 'Lei de Execução Penal',
    '8072/1990': 'Lei dos Crimes Hediondos', '11343/2006': 'Lei de Drogas', '5172/1966': 'Código Tributário Nacional', '8213/1991': 'Lei de Benefícios da Previdência',
    '9099/1995': 'Lei dos Juizados Especiais', '8112/1990': 'Estatuto dos Servidores Públicos Federais', '9394/1996': 'Lei de Diretrizes e Bases da Educação',
    '10741/2003': 'Estatuto da Pessoa Idosa', '13146/2015': 'Estatuto da Pessoa com Deficiência', '12965/2014': 'Marco Civil da Internet', '13709/2018': 'LGPD',
    '8429/1992': 'Lei de Improbidade Administrativa', '4737/1965': 'Código Eleitoral', '9504/1997': 'Lei das Eleições', '6015/1973': 'Lei de Registros Públicos',
    '8245/1991': 'Lei do Inquilinato', '11101/2005': 'Lei de Falências', '6404/1976': 'Lei das S.A.', '10826/2003': 'Estatuto do Desarmamento', '12850/2013': 'Lei das Organizações Criminosas'
  };
  const digits = n => String(n || '').replace(/\D/g, '');

  /* Qual norma é? "Lei nº 15.287", "Lei Complementar nº 214", "Decreto nº 12.345", "Medida Provisória nº 1.300" */
  function lawRef(text, date){
    const t = sp(text);
    const m = t.match(/\b(Lei Complementar|Lei|Decreto|Medida Provisória|Emenda Constitucional)\s+n[ºo°.]*\s*([\d.]{1,7})(?:\s*[,/]\s*(?:de\s+\d{1,2}\s+de\s+\w+\s+de\s+)?(\d{4}))?/i);
    if (!m) return null;
    const kind = /complementar/i.test(m[1]) ? 'lcp' : /decreto/i.test(m[1]) ? 'decreto' : /medida/i.test(m[1]) ? 'mpv' : /emenda/i.test(m[1]) ? 'emc' : 'lei';
    const year = +(m[3] || new Date(date || Date.now()).getFullYear());
    return { kind, num: digits(m[2]), year, label: `${m[1].replace(/^\w/, c => c.toUpperCase())} nº ${m[2]}${m[3] ? '/' + m[3] : ''}` };
  }
  /* Endereço do texto no Planalto (padrão de pastas por mandato: 2019-2022, 2023-2026, 2027-2030…) */
  function planaltoUrl(ref){
    if (!ref?.num) return '';
    const base = 'https://www.planalto.gov.br/ccivil_03';
    if (ref.kind === 'lcp') return `${base}/leis/lcp/lcp${ref.num}.htm`;
    if (ref.kind === 'emc') return `${base}/constituicao/emendas/emc/emc${ref.num}.htm`;
    const s = 2019 + 4 * Math.floor((ref.year - 2019) / 4);
    const dir = `${base}/_ato${s}-${s + 3}/${ref.year}`;
    return ref.kind === 'decreto' ? `${dir}/decreto/d${ref.num}.htm` : ref.kind === 'mpv' ? `${dir}/mpv/mpv${ref.num}.htm` : `${dir}/lei/l${ref.num}.htm`;
  }

  // "Decreto-Lei nº 2.848, de 7 de dezembro de 1940 (Código Penal)" → "Código Penal (Decreto-Lei nº 2.848/1940)"
  function lawName(s){
    const m = s.match(/(Constituição Federal|Constituição|Decreto-Lei|Lei Complementar|Lei|Decreto|Medida Provisória)(?:\s+n[ºo°.]*\s*([\d.]+))?(?:,?\s*de\s+\d{1,2}[º°]?\s+de\s+\w+\s+de\s+(\d{4}))?(?:\s*\(([^)]{3,80})\))?/i);
    if (!m) return '';
    if (/constitui/i.test(m[1])) return 'Constituição Federal';
    const num = m[2] ? `${m[1]} nº ${m[2]}${m[3] ? '/' + m[3] : ''}` : m[1];
    const nick = m[4] || KNOWN[`${digits(m[2])}/${m[3]}`] || '';
    return nick ? `${nick} (${num})` : num;
  }
  const artList = s => {
    const out = [];
    const re = new RegExp(`(?:arts?\\.?|artigos?)\\s*((?:${ARTNUM})(?:\\s*(?:,|e)\\s*(?:${ARTNUM}))*)`, 'gi');
    for (const m of s.matchAll(re)) for (const n of m[1].split(/\s*(?:,|\be\b)\s*/)) if (n) out.push(n.replace(/o$/, 'º').replace('°', 'º'));
    return out;
  };
  const uniq = a => [...new Set(a)];

  /* Lê o texto oficial e devolve [{ law, action, arts }] */
  function officialChanges(rawText){
    const text = sp(rawText).replace(/[“”"]/g, '"');
    // divide nos artigos da própria lei nova ("Art. 2º O art. 121…"), ignorando os citados entre aspas
    const parts = text.split(/(?:^|\n)\s*(?=Art\.\s*\d+[º°o]?\s)/);
    const changes = [];
    const add = (law, action, arts) => {
      if (!law) return;
      const c = changes.find(x => x.law === law && x.action === action);
      if (c) c.arts = uniq([...c.arts, ...arts]); else changes.push({ law, action, arts: uniq(arts) });
    };
    for (const p of parts) {
      const head = p.split('\n')[0];
      if (/passa(m)? a vigorar|acrescid|revogad/i.test(head)) {
        const law = lawName(head.replace(/^Art\.\s*\d+[º°o]?\s*/, '').replace(/^[^]*?\b(?=(Constituição|Decreto-Lei|Lei Complementar|Lei|Decreto|Medida Provisória)\b)/i, ''));
        // artigos citados no próprio comando + os que aparecem entre aspas logo abaixo ("Art. 121. …")
        const cmd = head.replace(/^Art\.\s*\d+[º°o]?\s*/, '').split(/\bd[aoe]s?\s+(?=(Constituição|Decreto-Lei|Lei Complementar|Lei\b|Decreto\b))/i)[0];
        const quoted = [...p.matchAll(new RegExp(`(?:^|\\n)\\s*"\\s*Art\\.\\s*(${ARTNUM})`, 'g'))].map(m => m[1].replace(/o$/, 'º').replace('°', 'º'));
        const arts = uniq([...artList(cmd), ...(/acrescid/i.test(head) ? artList(head.split(/acrescid\w*/i)[1] || '') : []), ...quoted]);
        const action = /revogad/i.test(head) ? 'revogado' : /acrescid/i.test(head) && !/seguinte redação|seguintes alterações/i.test(head) ? 'acrescentado' : /seguinte redação/i.test(head) ? 'nova redação' : 'alterado';
        if (action === 'revogado') continue;  // tratado abaixo
        add(law, action, arts);
      }
    }
    // revogações: "Ficam revogados: I – o art. 10 da Lei nº …; II – …"
    const rev = text.match(/Fica(?:m)? revogad[oa]s?\s*:?([^]*?)(?:\n\s*Art\.|\n\s*Brasília|$)/i);
    if (rev) for (const item of rev[1].split(/;|\n/)) {
      const law = lawName(item);
      const arts = artList(item.split(/\bd[aoe]s?\s+(?=(Constituição|Decreto-Lei|Lei|Decreto))/i)[0]);
      if (law) add(law, 'revogado', arts);
    }
    return changes.filter(c => c.law).slice(0, 8);
  }

  /* Artigos citados no texto da notícia: "art. 121 do Código Penal", "artigos 5º e 7º da Lei Maria da Penha" */
  function citedArticles(text){
    const t = sp(text);
    const re = new RegExp(`\\b(?:arts?\\.?|artigos?)\\s*(?:${ARTNUM})(?:\\s*(?:,|e)\\s*(?:${ARTNUM}))*(?:,?\\s*(?:§|parágrafo|inciso)[^,.;]{0,25})?(?:\\s+d[aoe]s?\\s+(?:(?:Lei|Código|Constituição|CLT|ECA|Estatuto|Decreto|Consolidação|Marco)[^,.;()]{0,45}?(?=\\s+e\\s|\\s+que\\s|\\s+para\\s|[,.;()]|$)))?`, 'gi');
    const out = [];
    for (const m of t.matchAll(re)) {
      const s = m[0].replace(/\s+/g, ' ').replace(/^artigo/i, 'art.').replace(/^Art/, 'art').trim();
      if (!out.some(o => o.toLowerCase() === s.toLowerCase())) out.push(s);
      if (out.length >= 5) break;
    }
    return out;
  }
  return { lawRef, planaltoUrl, officialChanges, citedArticles, lawName };
})();
