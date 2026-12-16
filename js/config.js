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
      feeds: [{ url: 'https://www.conjur.com.br/feed/', name: 'Conjur' }, { url: 'https://www.jota.info/feed', name: 'JOTA' },
        { url: 'https://res.stj.jus.br/hrestp-c-portalp/RSS.xml', name: 'STJ' }],
      // Migalhas não tem RSS público funcionando: entra pela busca do Google Notícias (só com o app na Vercel)
      queries: ['STF OR STJ OR OAB OR jurisprudência OR "direito penal" OR "processo penal"', 'site:migalhas.com.br',
        '"Ministério Público" OR "Defensoria Pública" OR "Tribunal de Justiça" decisão', '"concurso" (juiz OR promotor OR defensor OR procurador OR delegado OR OAB) edital'],
      // subáreas: viram filtros no topo da página (só aparecem as que têm notícia)
      areas: [
        { name: 'STF', re: '\\bSTF\\b|Supremo' },
        { name: 'STJ', re: '\\bSTJ\\b|Superior Tribunal de Justiça' },
        { name: 'Tribunais estaduais', re: '\\bTJ[A-Z]{0,2}\\b|TJ-[A-Z]{2}|Tribunal de Justiça|\\bTRF|\\bTRT|\\bTRE' },
        { name: 'Penal', re: 'penal|crime|prisão|preso|condena|absolv|homicíd|tráfico|júri|habeas|delação|denúncia' },
        { name: 'Constitucional', re: 'constituc|\\bADI\\b|\\bADPF\\b|\\bADC\\b|repercussão geral|inconstitucional' },
        { name: 'Civil', re: 'civil|contrato|consumidor|família|herança|divórcio|indeniza|danos morais|usucapião|guarda' },
        { name: 'Trabalho', re: 'trabalh|\\bTST\\b|\\bCLT\\b|empregad|vínculo empregatício|rescisão' },
        { name: 'Administrativo', re: 'administrativ|licitaç|improbidade|servidor público|\\bTCU\\b|concessão' },
        { name: 'Ministério Público', re: 'Ministério Público|\\bMP[A-Z]{0,2}\\b|\\bMPF\\b|promotor|procurador' },
        { name: 'Defensoria', re: 'Defensoria|defensor público' },
        { name: 'Legislação', re: '\\blei\\b|projeto de lei|sanciona|\\bPL\\b|\\bPEC\\b|decreto|medida provisória|código' },
        { name: 'Jurisprudência', re: 'jurisprudência|súmula|tese|precedente|tema repetitivo|recurso repetitivo' },
        { name: 'Concursos', re: 'concurso|edital|aprovad|\\bOAB\\b.*exame|exame da ordem' }
      ]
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
        { url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Brasil', path: '/politica/' },
        { url: 'https://feeds.folha.uol.com.br/mundo/rss091.xml', name: 'Folha' },
        { url: 'https://agenciabrasil.ebc.com.br/rss/internacional/feed.xml', name: 'Agência Brasil' }
      ],
      queries: ['política Brasil Congresso OR Planalto OR eleições',
        '"Assembleia Legislativa da Bahia" OR "governo da Bahia" OR "Alba" deputados estaduais',
        '(Barreiras OR "Luís Eduardo Magalhães" OR "São Desidério") (prefeitura OR prefeito OR "câmara de vereadores" OR vereador)'],
      areas: [
        { name: 'Nacional', re: 'Congresso|Planalto|Lula|governo federal|Brasília|ministr|\\bPT\\b|\\bPL\\b|oposição|base aliada' },
        { name: 'Internacional', re: 'EUA|Estados Unidos|Trump|China|Rússia|Ucrânia|Israel|Gaza|Argentina|Milei|Venezuela|Europa|ONU|OTAN|Irã|Paraguai|Uruguai|Chile|Colômbia|Alemanha|França|Reino Unido|Japão|Índia' },
        { name: 'Bahia', re: 'Bahia|baiano|Jerônimo|Salvador|\\bAlba\\b|Assembleia Legislativa' },
        { name: 'Municípios', re: 'prefeit|vereador|câmara municipal|câmara de vereadores|município' },
        { name: 'Eleições', re: 'eleiç|eleitor|candidat|pesquisa|\\bTSE\\b|urna|campanha|2026|2028' },
        { name: 'Executivo', re: 'presidente|governo|ministr|decreto|Planalto|governador|prefeito' },
        { name: 'Legislativo', re: 'Câmara|Senado|deputad|senador|Congresso|\\bCPI\\b|\\bPEC\\b|projeto de lei|votaç' },
        { name: 'Transparência', re: 'transparência|\\bTCU\\b|\\bCGU\\b|emenda|orçamento secreto|gastos|licitaç|corrupç|Portal da Transparência|prestação de contas' }
      ]
    },
    {
      id: 'economia', name: 'Economia', color: '#a0700a',
      kicker: 'Mercado, juros, inflação, agro e Oeste baiano',
      indicators: true,     // painel com dólar, euro, Ibovespa, Selic e IPCA no topo da página
      feeds: [
        { url: 'https://agenciabrasil.ebc.com.br/rss/economia/feed.xml', name: 'Agência Brasil' },
        { url: 'https://g1.globo.com/rss/g1/economia/', name: 'g1' },
        { url: 'https://g1.globo.com/rss/g1/economia/agronegocios/', name: 'g1 Agro' },
        { url: 'https://feeds.folha.uol.com.br/mercado/rss091.xml', name: 'Folha' },
        { url: 'https://www.infomoney.com.br/feed/', name: 'InfoMoney' },
        { url: 'https://www.canalrural.com.br/feed/', name: 'Canal Rural' },
        { url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Brasil', path: '/economia/' }
      ],
      queries: ['Ibovespa OR Selic OR IPCA OR Copom OR "mercado financeiro"',
        '("oeste baiano" OR "oeste da Bahia" OR Barreiras OR "Luís Eduardo Magalhães" OR Matopiba) (soja OR algodão OR milho OR agronegócio OR safra OR economia OR empregos OR investimento)'],
      areas: [
        { name: 'Oeste da Bahia', re: 'Barreiras|Luís Eduardo|\\bLEM\\b|oeste baiano|oeste da Bahia|São Desidério|Formosa do Rio Preto|Riachão das Neves|Matopiba|Aiba|Bahia Farm' },
        { name: 'Agronegócio', re: 'agro|safra|soja|milho|algodão|café|boi|gado|pecuár|fertiliz|Conab|Embrapa|colheita|plantio|exporta' },
        { name: 'Câmbio', re: 'dólar|euro|câmbio|real se|moeda' },
        { name: 'Bolsa', re: 'Ibovespa|B3|bolsa|ações|\\bIPO\\b|dividend|Petrobras|ações da Vale|Itaú|investidor' },
        { name: 'Juros e Selic', re: 'Selic|juros|Copom|Banco Central|\\bBC\\b|Galípolo|crédito' },
        { name: 'Inflação', re: 'inflação|IPCA|IGP|preços|custo de vida|deflação' },
        { name: 'Trabalho', re: 'emprego|desemprego|Caged|salário|trabalhador|vagas|renda' },
        { name: 'Empreender', re: 'empreend|pequenas empresas|\\bMEI\\b|startup|Sebrae|negócio próprio|franquia' },
        { name: 'Internacional', re: 'EUA|Estados Unidos|Fed\\b|China|Europa|global|mundial|tarifa|Trump|petróleo' },
        { name: 'Brasil', re: 'PIB|governo|Haddad|Fazenda|arrecadação|fiscal|orçamento|imposto|reforma tributária|IBGE' }
      ]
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
          id: 'esp-regional', name: 'Futebol baiano', color: '#1f6fb2',
          feeds: [{ url: 'https://ge.globo.com/rss/ge/ba/', name: 'ge Bahia' }],
          queries: ['"Campeonato Baiano" OR "futebol baiano" OR Juazeirense OR Jacuipense OR (Barreiras futebol)']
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
      queries: ['Barreiras Bahia', '"Luís Eduardo Magalhães" OR "oeste baiano" OR "oeste da Bahia" OR "São Desidério" OR "Formosa do Rio Preto"',
        '"Riachão das Neves" OR "Formosa do Rio Preto" OR "Santa Rita de Cássia" OR "Correntina"'],
      // filtros por cidade e por assunto
      areas: [
        { name: 'Barreiras', re: 'Barreiras' },
        { name: 'LEM', re: 'Luís Eduardo|Luis Eduardo|\\bLEM\\b' },
        { name: 'São Desidério', re: 'São Desidério' },
        { name: 'Formosa do Rio Preto', re: 'Formosa do Rio Preto' },
        { name: 'Riachão das Neves', re: 'Riachão das Neves' },
        { name: 'Prefeituras', re: 'prefeit|câmara|vereador|secretari|gestão municipal' },
        { name: 'Segurança', re: 'polícia|PM\\b|preso|prisão|homicíd|assalto|crime|delegacia|operação|apreens' },
        { name: 'Infraestrutura', re: 'obra|rodovia|BR-|BA-|estrada|asfalto|ponte|pavimenta|energia|água|saneamento|aeroporto|ferrovia|Fiol' },
        { name: 'Saúde', re: 'saúde|hospital|UPA|vacina|dengue|médic|SUS|posto' },
        { name: 'Educação', re: 'escola|educação|universidade|UFOB|IFBA|Uneb|aluno|professor|matrícula|Enem' },
        { name: 'Agro', re: 'agro|safra|soja|algodão|milho|produtor|Aiba|Bahia Farm|irrigação|colheita' },
        { name: 'Eventos', re: 'festa|show|festival|feira|evento|São João|aniversário da cidade|exposição|vaquejada' }
      ]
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
      areas: [
        { name: 'Cinema e séries', re: 'filme|cinema|série|estreia|Oscar|diretor|ator|atriz|streaming|Netflix|bilheteria' },
        { name: 'Música', re: 'música|show|álbum|disco|cantor|cantora|banda|turnê|Grammy|single' },
        { name: 'Livros', re: 'livro|literatura|escritor|escritora|romance|poesia|Flip|editora|Jabuti' },
        { name: 'Arte e eventos', re: 'exposição|museu|arte|festival|teatro|dança|bienal|evento' },
        { name: 'Regional', re: 'Barreiras|Luís Eduardo|oeste baiano|oeste da Bahia|Bahia|baiano|São Desidério' }
      ],
      queries: ['cinema OR "estreia" OR festival OR exposição OR "show" cultura Brasil', '(Barreiras OR "oeste baiano" OR "Luís Eduardo Magalhães") (show OR festival OR cultura OR teatro OR exposição)']
    },
    {
      id: 'tecnologia', name: 'Tecnologia', color: '#1f4fe0',
      kicker: 'IA, gadgets e internet',
      feeds: [{ url: 'https://tecnoblog.net/feed/', name: 'Tecnoblog' }, { url: 'https://rss.tecmundo.com.br/feed', name: 'TecMundo' }, { url: 'https://canaltech.com.br/rss/', name: 'Canaltech' },
        { url: 'https://feeds.folha.uol.com.br/tec/rss091.xml', name: 'Folha' },
        { url: 'https://feeds.folha.uol.com.br/ciencia/rss091.xml', name: 'Folha Ciência' },
        { url: 'https://jornal.usp.br/editorias/ciencias/feed/', name: 'Jornal da USP' }],
      queries: ['"inteligência artificial" OR tecnologia', '"segurança digital" OR golpe OR vazamento OR ciberataque OR hacker'],
      areas: [
        { name: 'Inteligência artificial', re: '\\bIA\\b|inteligência artificial|ChatGPT|OpenAI|Gemini|Claude|Anthropic|\\bLLM|chatbot|Copilot' },
        { name: 'Ciência', re: 'ciência|cientista|pesquisa|estudo|espaço|NASA|astronom|biolog|físic|clima|universidade|vacina' },
        { name: 'Segurança digital', re: 'golpe|hacker|vazamento|ciberataque|phishing|senha|segurança digital|malware|ransomware|fraude|privacidade' },
        { name: 'Inovação', re: 'inovação|startup|lança|lançamento|novo|robô|chip|5G|carro elétrico|patente' },
        { name: 'Celulares e apps', re: 'iPhone|Android|Samsung|Xiaomi|Motorola|celular|smartphone|WhatsApp|app\\b|aplicativo|Instagram' }
      ]
    }
,
    {
      id: 'almanaque', name: 'Almanaque', color: '#2f6b4f',
      kicker: 'Nutrição, descobertas da vida, natureza, arte e fé',
      layout: 'almanaque',      // página com visual de caderno/revista (renderAlmanac em app.js)
      /* match: só entram matérias cujo título bate com o tema (os feeds de saúde e ciência são amplos) */
      subs: [
        {
          id: 'alm-nutricao', name: 'Nutrição', color: '#b5562a', icon: 'nutricao',
          intro: 'Alimentação, estudos sobre dieta, vitaminas, ultraprocessados e saúde no prato.',
          feeds: [
            { url: 'https://feeds.folha.uol.com.br/equilibrioesaude/rss091.xml', name: 'Folha Equilíbrio', match: 'nutri|aliment|dieta|comida|ultraprocessad|vitamina|proteína|açúcar|\\bsal\\b|gordura|fibra|obesidade|emagrec|jejum|suplement|creatina|café|leite|\\bovos?\\b|carne|vegetar|vegan|fruta|verdura|legume|microbiota|intestin|colesterol|glicemia|caloria|hidrata|refeiç|cardápio|merenda' },
            { url: 'https://jornal.usp.br/editorias/ciencias/ciencias-da-saude/feed/', name: 'Jornal da USP', match: 'nutri|aliment|dieta|comida|ultraprocessad|vitamina|proteína|açúcar|\\bsal\\b|gordura|fibra|obesidade|emagrec|jejum|suplement|creatina|café|leite|\\bovos?\\b|carne|vegetar|vegan|fruta|verdura|legume|microbiota|intestin|colesterol|glicemia|caloria|hidrata|refeiç|cardápio|merenda' },
            { url: 'https://agenciabrasil.ebc.com.br/rss/saude/feed.xml', name: 'Agência Brasil', match: 'nutri|aliment|dieta|comida|ultraprocessad|vitamina|proteína|açúcar|\\bsal\\b|gordura|fibra|obesidade|emagrec|jejum|suplement|creatina|café|leite|\\bovos?\\b|carne|vegetar|vegan|fruta|verdura|legume|microbiota|intestin|colesterol|glicemia|caloria|hidrata|refeiç|cardápio|merenda' },
            { url: 'https://agencia.fapesp.br/rss/', name: 'Agência FAPESP', match: 'nutri|aliment|dieta|comida|ultraprocessad|vitamina|proteína|açúcar|\\bsal\\b|gordura|fibra|obesidade|emagrec|jejum|suplement|creatina|café|leite|\\bovos?\\b|carne|vegetar|vegan|fruta|verdura|legume|microbiota|intestin|colesterol|glicemia|caloria|hidrata|refeiç|cardápio|merenda' },
            { url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Brasil', path: '/saude/', match: 'nutri|aliment|dieta|comida|ultraprocessad|vitamina|proteína|açúcar|\\bsal\\b|gordura|fibra|obesidade|emagrec|jejum|suplement|creatina|café|leite|\\bovos?\\b|carne|vegetar|vegan|fruta|verdura|legume|microbiota|intestin|colesterol|glicemia|caloria|hidrata|refeiç|cardápio|merenda' }
          ],
          queries: ['nutrição OR alimentação OR dieta estudo', 'ultraprocessados OR "alimentação saudável" OR nutricionista OR vitamina']
        },
        {
          id: 'alm-bio', name: 'Descobertas da vida', color: '#2f6b4f', icon: 'bio',
          intro: 'Novas espécies, genética, evolução, fósseis e o funcionamento dos seres vivos.',
          feeds: [
            { url: 'https://www.nationalgeographicbrasil.com/rss', name: 'National Geographic', match: 'espécie|descobr|biolog|genétic|genoma|\\bDNA\\b|evoluç|fóssil|fósseis|dinossauro|célula|bactéria|fungo|animal|animais|inseto|planta|neurônio|ancestral|primata|microrganismo|mamífero|anfíbio|réptil|ave\\b|aves\\b' },
            { url: 'https://jornal.usp.br/editorias/ciencias/ciencias-biologicas/feed/', name: 'Jornal da USP' },
            { url: 'https://agencia.fapesp.br/rss/', name: 'Agência FAPESP', match: 'espécie|descobr|biolog|genétic|genoma|\\bDNA\\b|evoluç|fóssil|fósseis|dinossauro|célula|bactéria|fungo|animal|animais|inseto|planta|neurônio|ancestral|primata|microrganismo|mamífero|anfíbio|réptil|ave\\b|aves\\b' },
            { url: 'https://revistapesquisa.fapesp.br/feed/', name: 'Pesquisa FAPESP', match: 'espécie|descobr|biolog|genétic|genoma|\\bDNA\\b|evoluç|fóssil|fósseis|dinossauro|célula|bactéria|fungo|animal|animais|inseto|planta|neurônio|ancestral|primata|microrganismo|mamífero|anfíbio|réptil|ave\\b|aves\\b' }
          ],
          queries: ['"nova espécie" OR fóssil OR genética OR evolução descoberta']
        },
        {
          id: 'alm-natureza', name: 'Oceanos e florestas', color: '#1f5f8b', icon: 'natureza',
          intro: 'Mares, recifes, Amazônia, Cerrado e os biomas que sustentam a vida, inclusive o do Oeste baiano.',
          feeds: [
            { url: 'https://brasil.mongabay.com/feed/', name: 'Mongabay' },
            { url: 'https://oeco.org.br/feed/', name: '((o))eco' },
            { url: 'https://agenciabrasil.ebc.com.br/rss/meio-ambiente/feed.xml', name: 'Agência Brasil', match: 'oceano|\\bmar\\b|marinh|recife|coral|baleia|tubarão|golfinho|tartaruga|peixe|mangue|floresta|Amazônia|Cerrado|Mata Atlântica|Pantanal|Caatinga|desmat|queimada|biodivers|árvore|bioma|nascente|\\brios?\\b|seca|aquífero' },
            { url: 'https://jornal.usp.br/editorias/ciencias/ciencias-ambientais/feed/', name: 'Jornal da USP', match: 'oceano|\\bmar\\b|marinh|recife|coral|baleia|tubarão|golfinho|tartaruga|peixe|mangue|floresta|Amazônia|Cerrado|Mata Atlântica|Pantanal|Caatinga|desmat|queimada|biodivers|árvore|bioma|nascente|\\brios?\\b|seca|aquífero' },
            { url: 'https://www.nationalgeographicbrasil.com/rss', name: 'National Geographic', match: 'oceano|\\bmar\\b|marinh|recife|coral|baleia|tubarão|golfinho|tartaruga|peixe|mangue|floresta|Amazônia|Cerrado|Mata Atlântica|Pantanal|Caatinga|desmat|queimada|biodivers|árvore|bioma|nascente|\\brios?\\b|seca|aquífero' }
          ],
          queries: ['oceano OR recife OR "vida marinha"', 'Amazônia OR Cerrado OR "Mata Atlântica" floresta']
        },
        {
          id: 'alm-arte', name: 'Arte', color: '#7b4a93', icon: 'arte',
          intro: 'Exposições, artistas, museus, patrimônio e restauração.',
          feeds: [
            { url: 'https://select.art.br/feed/', name: 'seLecT' },
            { url: 'https://revistapesquisa.fapesp.br/feed/', name: 'Pesquisa FAPESP', match: '\\barte\\b|artes\\b|artista|exposiç|museu|pintur|escultur|bienal|galeria|fotógraf|gravura|instalação artística|ilustra|patrimônio|restaura' }
          ],
          queries: ['exposição arte museu OR artista OR bienal']
        },
        {
          id: 'alm-fe', name: 'Fé e liberdade religiosa', color: '#7a5a2a', icon: 'fe',
          intro: 'Perseguição a cristãos e liberdade religiosa no mundo.',
          feeds: [
            { url: 'https://www.acn.org.br/feed/', name: 'ACN Brasil' },
            { url: 'https://www.vaticannews.va/pt.rss.xml', name: 'Vatican News', match: 'perseguiç|perseguid|cristãos|cristão|liberdade religiosa|mártir|martírio|igreja.*(ataque|incend|fechad|destru)|sequestr|atentado|refugiad|violência religiosa' }
          ],
          queries: ['"perseguição religiosa" OR "perseguição a cristãos" OR "cristãos perseguidos"', '"liberdade religiosa" cristãos']
        }
      ]
    }
  ],

  /* Grupos: editorias que dividem uma aba só (página no estilo do Almanaque).
     A aba fica no lugar da primeira editoria do grupo; cada editoria mantém sua página completa
     (com filtros por assunto), aberta pelo "Ver tudo". Para separar de novo, apague o grupo. */
  groups: [
    {
      id: 'nacional', name: 'Brasil', color: '#1f3a5f', eyebrow: 'Caderno de poder e dinheiro',
      kicker: 'Jurídico, Política e Economia',
      intro: 'Tribunais, governo, Congresso, mercado e o agro do Oeste baiano, numa página só.',
      members: ['juridico', 'politica', 'economia']
    }
  ],

  /* Fontes que não viram aba, só alimentam a Edição do Dia (Panorama nacional → Sociedade). */
  pools: [
    {
      id: 'brasil', name: 'Brasil', color: '#444444', kicker: 'Sociedade e cotidiano',
      feeds: [
        { url: 'https://agenciabrasil.ebc.com.br/rss/geral/feed.xml', name: 'Agência Brasil' },
        { url: 'https://feeds.folha.uol.com.br/cotidiano/rss091.xml', name: 'Folha' },
        { url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Brasil', path: '/nacional/' }
      ],
      queries: []
    }
  ],

  /* Edição do Dia: peso de credibilidade de cada veículo (0 a 1) e de cada editoria na disputa pela manchete.
     Veículo fora da lista vale 0,7. Ajuste aqui sem mexer no resto do código. */
  edition: {
    windowHours: 24,              // só entram notícias das últimas 24 h
    refreshMinutes: 120,          // monta uma edição nova no máximo a cada 2 h
    credibility: {
      'Agência Brasil': 1, 'Folha': 1, 'Folha Ciência': 1, 'JOTA': 1, 'Conjur': 1, 'STJ': 1, 'Agência Senado': 0.95, 'Agência Câmara': 0.95,
      'CNN Brasil': 0.95, 'CNN Esportes': 0.9, 'Poder360': 0.95, 'g1': 0.95, 'g1 Agro': 0.95, 'ge': 0.95, 'ge Bahia': 0.9, 'ESPN': 0.9,
      'InfoMoney': 0.9, 'Canal Rural': 0.9, 'Migalhas': 0.95, 'Jornal da USP': 0.9, 'Tecnoblog': 0.85, 'TecMundo': 0.8, 'Canaltech': 0.8,
      'Revista Cult': 0.85, 'Jornal Grande Bahia': 0.8, 'Blog do Sigi Vilares': 0.75, 'Alô Alô Salomão': 0.75, 'Meu Timão': 0.7,
      'Motoo': 0.7, 'Moto Adventure': 0.7, 'Motocross Action': 0.75, 'PapelPop': 0.6
    },
    topicWeight: { politica: 1, economia: 1, juridico: 0.95, brasil: 0.95, locais: 0.9, esportes: 0.75, tecnologia: 0.7, cultura: 0.6 }
  },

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
