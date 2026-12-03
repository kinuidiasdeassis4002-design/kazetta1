/* Kazetta — configuração das editorias e campeonatos.
   Cada editoria junta duas fontes:
   - feeds: RSS direto dos veículos (mais estável; funciona mesmo sem o proxy próprio)
   - queries: buscas no Google Notícias (mais amplas; só usadas quando o proxy /api/proxy existe, ou seja, na Vercel)
   Uma editoria com "subs" (Esportes) é montada a partir de subeditorias, cada uma com suas fontes.
   Sintaxe das buscas: OR, aspas para frase exata, site:dominio.
   Um feed pode ter "path": só entram matérias cujo endereço contém esse trecho
   (a CNN Brasil tem um feed único com tudo; o path separa política, esportes etc.). */
window.KZ_CONFIG = {
  recency: 'when:7d',      // janela de recência das buscas no Google Notícias
  ttlMinutes: 15,          // tempo de cache de cada editoria

  topics: [
    {
      id: 'juridico', name: 'Jurídico', color: '#8a1c2b',
      kicker: 'Tribunais, leis e advocacia',
      feeds: [{ url: 'https://www.conjur.com.br/feed/', name: 'Conjur' }, { url: 'https://www.jota.info/feed', name: 'JOTA' }],
      // Migalhas não tem RSS público funcionando: entra pela busca do Google Notícias (só com o app na Vercel)
      queries: ['STF OR STJ OR OAB OR jurisprudência OR "direito penal" OR "processo penal"', 'site:migalhas.com.br']
    },
    {
      id: 'politica', name: 'Política', color: '#6a3d9a',
      kicker: 'Congresso, governo e eleições',
      feeds: [
        { url: 'https://www.poder360.com.br/feed/', name: 'Poder360' },
        { url: 'https://agenciabrasil.ebc.com.br/rss/politica/feed.xml', name: 'Agência Brasil' },
        { url: 'https://www.camara.leg.br/noticias/rss/dinamico/POLITICA', name: 'Agência Câmara' },
        { url: 'https://www12.senado.leg.br/noticias/feed/todasnoticias/rss', name: 'Agência Senado' },
        { url: 'https://feeds.folha.uol.com.br/poder/rss091.xml', name: 'Folha' },
        { url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Brasil', path: '/politica/' }
      ],
      queries: ['política Brasil Congresso OR Planalto OR eleições']
    },
    {
      id: 'esportes', name: 'Esportes', color: '#e4572e',
      kicker: 'Corinthians, motocross, pesca e mais',
      subs: [
        {
          id: 'esp-corinthians', name: 'Corinthians', color: 'var(--ink)',
          feeds: [{ url: 'https://ge.globo.com/rss/ge/futebol/times/corinthians/', name: 'ge' }, { url: 'https://www.meutimao.com.br/rss/', name: 'Meu Timão' }],
          queries: ['Corinthians']
        },
        {
          id: 'esp-motocross', name: 'Motocross', color: '#e4572e',
          feeds: [{ url: 'https://www.motocrossactionmag.com/feed/', name: 'Motocross Action' }, { url: 'https://www.motoo.com.br/feed/', name: 'Motoo' }, { url: 'https://www.motoadventure.com.br/feed/', name: 'Moto Adventure' }],
          queries: ['motocross OR supercross OR "Brasileiro de Motocross" OR arenacross OR enduro']
        },
        {
          id: 'esp-pesca', name: 'Pesca', color: '#0e7c86',
          feeds: [],   // não há feed de pesca ativo: as notícias vêm da busca abaixo e do filtro 'pesca' nos feeds de esporte
          queries: ['"pesca esportiva" OR "pesca amadora" OR tucunaré OR "torneio de pesca"']
        },
        {
          id: 'esp-geral', name: 'Mais esportes', color: '#b5651d',
          feeds: [
            { url: 'https://ge.globo.com/rss/ge/', name: 'ge' },
            { url: 'https://www.espn.com.br/espn/rss/news', name: 'ESPN' },
            { url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Esportes', path: '/esportes/' },
            { url: 'https://feeds.folha.uol.com.br/esporte/rss091.xml', name: 'Folha' },
            { url: 'https://agenciabrasil.ebc.com.br/rss/esportes/feed.xml', name: 'Agência Brasil' }
          ],
          queries: ['site:cnnbrasil.com.br/esportes']
        }
      ]
    },
    {
      id: 'locais', name: 'Notícias Locais', color: '#2f7a3a',
      kicker: 'Barreiras, LEM e Oeste baiano',
      feeds: [{ url: 'https://sigivilares.com.br/feed/', name: 'Blog do Sigi Vilares' }, { url: 'https://aloalosalomao.com.br/feed/', name: 'Alô Alô Salomão' },
        { url: 'https://www.canalrural.com.br/tag/barreiras/feed/', name: 'Canal Rural' }, { url: 'https://jornalgrandebahia.com.br/tag/barreiras/feed/', name: 'Jornal Grande Bahia' }, { url: 'https://jornalgrandebahia.com.br/tag/oeste-da-bahia/feed/', name: 'Jornal Grande Bahia' }],
      queries: ['Barreiras Bahia', '"Luís Eduardo Magalhães" OR "oeste baiano" OR "oeste da Bahia" OR "São Desidério" OR "Formosa do Rio Preto"']
    },
    {
      id: 'cultura', name: 'Cultura', color: '#b0306a',
      kicker: 'Cinema, música, livros, arte e eventos',
      feeds: [
        { url: 'https://agenciabrasil.ebc.com.br/rss/cultura/feed.xml', name: 'Agência Brasil' },
        { url: 'https://jornal.usp.br/editorias/cultura/feed/', name: 'Jornal da USP' },
        { url: 'https://revistacult.uol.com.br/home/feed/', name: 'Revista Cult' },
        { url: 'https://www.papelpop.com/feed/', name: 'PapelPop' },
        { url: 'https://feeds.folha.uol.com.br/ilustrada/rss091.xml', name: 'Folha' }
      ],
      queries: ['cinema OR "estreia" OR festival OR exposição OR "show" cultura Brasil', '(Barreiras OR "oeste baiano" OR "Luís Eduardo Magalhães") (show OR festival OR cultura OR teatro OR exposição)']
    },
    {
      id: 'tecnologia', name: 'Tecnologia', color: '#1f4fe0',
      kicker: 'IA, gadgets e internet',
      feeds: [{ url: 'https://tecnoblog.net/feed/', name: 'Tecnoblog' }, { url: 'https://rss.tecmundo.com.br/feed', name: 'TecMundo' }, { url: 'https://canaltech.com.br/rss/', name: 'Canaltech' },
        { url: 'https://feeds.folha.uol.com.br/tec/rss091.xml', name: 'Folha' }],
      queries: ['"inteligência artificial" OR tecnologia']
    }
  ],

  // Corinthians na ESPN = id 874. Ligas no formato da API pública da ESPN.
  teamId: '874',
  competitions: [
    { id: 'bra.1', name: 'Brasileirão', type: 'table', zones: { top: 4, bottom: 4 } },
    { id: 'conmebol.libertadores', name: 'Libertadores', type: 'groups' },
    { id: 'bra.camp.paulista', name: 'Paulistão', type: 'groups' },
    { id: 'bra.copa_do_brazil', name: 'Copa do Brasil', type: 'knockout' }
  ],

  /* Time do coração (Configurações). A lista do seletor vem da tabela atual da Série A na ESPN,
     então se ajusta sozinha a cada temporada. Aqui ficam o feed do ge e o filtro de manchetes de cada clube
     (chave = id do time na ESPN). Clube sem entrada aqui usa só a busca do Google e o próprio nome como filtro. */
  teams: {
    '819':  { ge: 'futebol/times/flamengo', re: 'flamengo|mengão' },
    '2029': { ge: 'futebol/times/palmeiras', re: 'palmeiras|verdão' },
    '2022': { ge: 'futebol/times/cruzeiro', re: 'cruzeiro' },
    '3445': { ge: 'futebol/times/fluminense', re: 'fluminense' },
    '9967': { ge: 'ba/futebol/times/bahia', re: 'EC Bahia|Esporte Clube Bahia|Tricolor de Aço|\\bBahia (\\d|x|×|vence|perde|empata|bate|anuncia|contrata)\\b|[x×\\d] Bahia\\b', cs: true, q: '"Esporte Clube Bahia" OR "EC Bahia" OR (Bahia futebol)' },
    '3458': { ge: 'pr/futebol/times/athletico-pr', re: 'athletico' },
    '2674': { ge: 'futebol/times/santos', re: '\\bSantos\\b|Peixe', cs: true, q: 'Santos FC OR "Santos Futebol Clube"' },
    '6079': { ge: 'sp/vale-do-paraiba-regiao/futebol/times/bragantino', re: 'bragantino' },
    '3454': { ge: 'futebol/times/vasco', re: 'vasco' },
    '7632': { ge: 'futebol/times/atletico-mg', re: 'atlético-mg|atletico-mg|atlético mineiro|\\bgalo\\b' },
    '2026': { ge: 'futebol/times/sao-paulo', re: 'São Paulo (FC|x|×|vence|perde|empata|bate|anuncia|contrata)|[x×\\d] São Paulo\\b|Tricolor Paulista|\\bSPFC\\b', cs: true, q: '"São Paulo FC" OR (São Paulo futebol tricolor)' },
    '874':  { ge: 'futebol/times/corinthians', re: 'corinthians|timão' },
    '3456': { ge: 'pr/futebol/times/coritiba', re: 'coritiba|\\bcoxa\\b' },
    '3457': { ge: 'ba/futebol/times/vitoria', re: 'EC Vitória|Esporte Clube Vitória|Leão da Barra|\\bVitória (\\d|x|×|vence|perde|empata|bate|anuncia|contrata)\\b|[x×\\d] Vitória\\b', cs: true, q: '"Esporte Clube Vitória" OR "EC Vitória" OR (Vitória futebol Barradão)' },
    '9169': { re: 'mirassol' },
    '6273': { ge: 'futebol/times/gremio', re: 'grêmio|gremio' },
    '6086': { ge: 'futebol/times/botafogo', re: 'botafogo|fogão' },
    '1936': { ge: 'futebol/times/internacional', re: 'internacional|colorado|\\bInter\\b(?! de Milão| Miami)' },
    '4936': { ge: 'pa/futebol/times/remo', re: 'Clube do Remo|Leão Azul|\\bRemo (\\d|x|×|vence|perde|empata|bate|anuncia|contrata)\\b|[x×\\d] Remo\\b', cs: true, q: '"Clube do Remo"' },
    '9318': { ge: 'sc/futebol/times/chapecoense', re: 'chapecoense|\\bchape\\b' }
  },

  /* Outros campeonatos (carrossel lateral em Esportes). Só aparecem os que tiveram ou terão rodada
     perto de hoje (de 10 dias atrás a 14 dias à frente). kind: soccer | us (NBA/NFL) | f1 */
  world: [
    { id: 'soccer/bra.2', name: 'Série B', kind: 'soccer' },
    { id: 'soccer/conmebol.libertadores', name: 'Libertadores', kind: 'soccer' },
    { id: 'soccer/conmebol.sudamericana', name: 'Sul-Americana', kind: 'soccer' },
    { id: 'soccer/uefa.champions', name: 'Champions League', kind: 'soccer' },
    { id: 'soccer/eng.1', name: 'Premier League', kind: 'soccer' },
    { id: 'soccer/esp.1', name: 'LaLiga', kind: 'soccer' },
    { id: 'soccer/ita.1', name: 'Serie A (Itália)', kind: 'soccer' },
    { id: 'soccer/ger.1', name: 'Bundesliga', kind: 'soccer' },
    { id: 'soccer/fra.1', name: 'Ligue 1', kind: 'soccer' },
    { id: 'soccer/por.1', name: 'Liga Portugal', kind: 'soccer' },
    { id: 'soccer/arg.1', name: 'Argentino', kind: 'soccer' },
    { id: 'soccer/usa.1', name: 'MLS', kind: 'soccer' },
    { id: 'soccer/bra.camp.paulista', name: 'Paulistão', kind: 'soccer' },
    { id: 'racing/f1', name: 'Fórmula 1', kind: 'f1' },
    { id: 'basketball/nba', name: 'NBA', kind: 'us' },
    { id: 'football/nfl', name: 'NFL', kind: 'us' }
  ]
};
