/* Kazetta — configuração das editorias e campeonatos.
   Cada editoria junta duas fontes:
   - feeds: RSS direto dos veículos (mais estável; funciona mesmo sem o proxy próprio)
   - queries: buscas no Google Notícias (mais amplas; precisam do proxy /api/proxy para serem confiáveis)
   Sintaxe das buscas: OR, aspas para frase exata, site:dominio. */
window.KZ_CONFIG = {
  recency: 'when:7d',      // janela de recência das buscas no Google Notícias
  ttlMinutes: 15,          // tempo de cache de cada editoria

  topics: [
    {
      id: 'direito', name: 'Direito', color: '#8a1c2b',
      kicker: 'Tribunais, legislação e advocacia',
      feeds: [{ url: 'https://www.conjur.com.br/feed/', name: 'Conjur' }, { url: 'https://www.jota.info/feed', name: 'JOTA' }],
      queries: ['STF OR STJ OR OAB OR jurisprudência OR "direito penal" OR "processo penal"']
    },
    {
      id: 'motocross', name: 'Motocross', color: '#e4572e',
      kicker: 'Trilha, MX, supercross e mercado de motos',
      feeds: [{ url: 'https://www.motocrossactionmag.com/feed/', name: 'Motocross Action' }, { url: 'https://www.motoo.com.br/feed/', name: 'Motoo' }, { url: 'https://www.motoadventure.com.br/feed/', name: 'Moto Adventure' }],
      queries: ['motocross OR supercross OR "Brasileiro de Motocross" OR arenacross OR enduro']
    },
    {
      id: 'corinthians', name: 'Corinthians', color: 'var(--ink)',
      kicker: 'Tudo sobre o Timão',
      feeds: [{ url: 'https://ge.globo.com/rss/ge/futebol/times/corinthians/', name: 'ge' }, { url: 'https://www.meutimao.com.br/rss/', name: 'Meu Timão' }],
      queries: ['Corinthians']
    },
    {
      id: 'oeste', name: 'Oeste Baiano', color: '#2f7a3a',
      kicker: 'Barreiras, LEM e região',
      feeds: [{ url: 'https://sigivilares.com.br/feed/', name: 'Blog do Sigi Vilares' }, { url: 'https://aloalosalomao.com.br/feed/', name: 'Alô Alô Salomão' },
        { url: 'https://www.canalrural.com.br/tag/barreiras/feed/', name: 'Canal Rural' }, { url: 'https://jornalgrandebahia.com.br/tag/barreiras/feed/', name: 'Jornal Grande Bahia' }, { url: 'https://jornalgrandebahia.com.br/tag/oeste-da-bahia/feed/', name: 'Jornal Grande Bahia' }],
      queries: ['Barreiras Bahia', '"Luís Eduardo Magalhães" OR "oeste baiano" OR "oeste da Bahia" OR "São Desidério" OR "Formosa do Rio Preto"']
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
