/* Kazetta — configuração das editorias e campeonatos.
   Cada editoria junta duas fontes:
   - feeds: RSS direto dos veículos (mais estável; funciona mesmo sem o proxy próprio)
   - queries: buscas no Google Notícias (mais amplas; só usadas quando o proxy /api/proxy existe, ou seja, na Vercel)
   Uma editoria com "subs" (Esportes) é montada a partir de subeditorias, cada uma com suas fontes.
   Sintaxe das buscas: OR, aspas para frase exata, site:dominio. */
window.KZ_CONFIG = {
  recency: 'when:7d',      // janela de recência das buscas no Google Notícias
  ttlMinutes: 15,          // tempo de cache de cada editoria

  topics: [
    {
      id: 'juridico', name: 'Jurídico', color: '#8a1c2b',
      kicker: 'Tribunais, leis e advocacia',
      feeds: [{ url: 'https://www.conjur.com.br/feed/', name: 'Conjur' }, { url: 'https://www.jota.info/feed', name: 'JOTA' }],
      queries: ['STF OR STJ OR OAB OR jurisprudência OR "direito penal" OR "processo penal"']
    },
    {
      id: 'politica', name: 'Política', color: '#6a3d9a',
      kicker: 'Congresso, governo e eleições',
      feeds: [
        { url: 'https://www.poder360.com.br/feed/', name: 'Poder360' },
        { url: 'https://agenciabrasil.ebc.com.br/rss/politica/feed.xml', name: 'Agência Brasil' },
        { url: 'https://www.camara.leg.br/noticias/rss/dinamico/POLITICA', name: 'Agência Câmara' },
        { url: 'https://www12.senado.leg.br/noticias/feed/todasnoticias/rss', name: 'Agência Senado' }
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
          feeds: [{ url: 'https://ge.globo.com/rss/ge/', name: 'ge' }, { url: 'https://agenciabrasil.ebc.com.br/rss/esportes/feed.xml', name: 'Agência Brasil' }],
          queries: []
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
        { url: 'https://www.papelpop.com/feed/', name: 'PapelPop' }
      ],
      queries: ['cinema OR "estreia" OR festival OR exposição OR "show" cultura Brasil', '(Barreiras OR "oeste baiano" OR "Luís Eduardo Magalhães") (show OR festival OR cultura OR teatro OR exposição)']
    },
    {
      id: 'tecnologia', name: 'Tecnologia', color: '#1f4fe0',
      kicker: 'IA, gadgets e internet',
      feeds: [{ url: 'https://tecnoblog.net/feed/', name: 'Tecnoblog' }, { url: 'https://rss.tecmundo.com.br/feed', name: 'TecMundo' }, { url: 'https://canaltech.com.br/rss/', name: 'Canaltech' }],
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
  ]
};
