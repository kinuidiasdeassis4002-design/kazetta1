# Kazetta 2.2.0 — relatório técnico

## Funcionalidades implementadas
1. **Edição do Dia** (`#edicao`): primeira página montada automaticamente com as notícias já coletadas. Tem manchete, 5 destaques, Panorama nacional (Política, Justiça, Economia, Sociedade), Barreiras e Oeste da Bahia, Esportes e frase editorial.
   - **Data de referência e janela:** cada edição tem data de referência e só usa notícias das últimas 24 h.
   - **Edição salva:** fica guardada (texto e fotos). É remontada no máximo a cada 2 h, e só troca na tela se a manchete mudar ou houver 3 ou mais destaques novos. Com o leitor no meio da página, aparece um aviso em vez da troca.
   - **Seções sem notícia:** mostram "Sem destaques…" e nada é inventado.
   - **Primeira abertura:** sai uma prévia imediata com as notícias que já estão no aparelho.
2. **Editoria Economia**, com feeds próprios e indicadores (dólar, euro, Ibovespa, Selic e IPCA). Cada indicador mostra a fonte e o horário. Valores de cache e defasados aparecem marcados e nunca como "agora".
3. **Filtros por assunto** (`areas`) em Jurídico, Política, Economia, Notícias Locais, Cultura e Tecnologia. Só aparecem os assuntos que têm notícia.
4. **Esportes:** nova subeditoria Futebol baiano (ge Bahia e busca). Continuam o time do coração, as tabelas, o carrossel de campeonatos e os jogos.
5. **Fontes novas:**
   - Jurídico: STJ, e buscas de MP, Defensoria, TJs e concursos.
   - Política: Folha Mundo, Agência Brasil Internacional, e buscas de política estadual e municipal.
   - Economia: Agência Brasil, g1, g1 Agro, Folha Mercado, InfoMoney, Canal Rural, CNN Economia, e buscas de Selic/Ibovespa e do agro do Oeste.
   - Tecnologia: Folha Ciência e Jornal da USP Ciências, e busca de segurança digital.
   - Locais: busca com Riachão das Neves e outras cidades.
   - Sociedade (só na Edição): Agência Brasil Geral, Folha Cotidiano e CNN Nacional.
6. **Compartilhamento:** link (Web Share API), WhatsApp (wa.me), copiar link (com alternativa), imagem compartilhada pelo sistema (Web Share com arquivo) ou salva. Os cartões saem em 3 formatos × 3 modelos, desenhados em canvas no aparelho, sempre creditando o veículo original.
   - **Foto inteira:** a foto nunca é recortada; as sobras são preenchidas com um fundo desfocado da própria foto.
   - **Título:** o tamanho da letra diminui até o título caber.
7. **Segurança:**
   - Títulos e nomes vindos dos feeds viram texto puro (sem tags nem caracteres de controle).
   - Links que não sejam http(s) são descartados, inclusive `javascript:`.
   - O modo `image` do proxy só repassa JPEG, PNG, WebP, GIF e AVIF de até 6 MB, com `nosniff`, e só atende o próprio app.

## Arquivos criados
- `js/edition.js`: seleção da Edição do Dia, com funções puras testáveis.
- `js/share.js`: desenho dos cartões.
- `RELATORIO-2.2.0.md`

## Arquivos modificados
- `index.html`: aba, modal de compartilhamento e scripts.
- `css/styles.css`: Edição, indicadores, filtros e compartilhamento.
- `js/app.js`:
  - Edição do Dia, indicadores, filtros e compartilhamento.
  - Sanitização dos feeds.
  - Fontes ocultas (`pools`).
  - Fotos baixadas legíveis pelo canvas.
  - Tecla Esc tratada uma vez só.
- `js/config.js`: Economia, `areas`, novas fontes, `pools` e `edition`.
- `sw.js`: versão 2.2.0, novos arquivos no shell, cache `kazetta-edicao` e Banco Central como dado.
- `api/proxy.js`: modo `image` e novos domínios.
- `api/push.js`: Economia nas notificações.
- `README.md`

## Dados no aparelho
Não houve mudança de esquema. O IndexedDB continua na versão 1. Nada antigo é apagado: baixadas, preferências, tema, time e matérias lidas são preservados.

Novas chaves e caches:
- `kz:edicao`: última Edição do Dia.
- `kz:ind`: indicadores.
- `kz:shareFmt` e `kz:shareStyle`: formato e modelo de cartão escolhidos.
- Cache `kazetta-edicao`: fotos da edição.

## APIs utilizadas
- Banco Central SGS: série 432 (meta Selic vigente) e série 13522 (IPCA 12 meses). Pública, com CORS liberado.
- AwesomeAPI (câmbio), já usada antes.
- Yahoo Finanças, para o Ibovespa. Só via proxy da Vercel; tem atraso e não é oficial.
- Web Share API (link e arquivo), Clipboard API, Canvas 2D e createImageBitmap.

## Testes realizados
Playwright/Chromium, em Windows 1366 px e iPhone 393 px, com fontes simuladas:
- **Abas:** navegação por todas.
- **Edição do Dia:** montagem completa (manchete, 5 destaques, 4 colunas do panorama, região, esportes e frase).
- **Estabilidade:** a edição se mantém ao sair e voltar.
- **Filtros:** os de Jurídico, Economia e Locais aparecem, e o filtro aplicado funciona.
- **Indicadores:** valores e fontes exibidos.
- **Cartões:** gerados nos 9 tamanhos e modelos, nas dimensões corretas.
- **WhatsApp:** link gerado corretamente.
- **Teclado:** Esc fecha o compartilhamento e o leitor.
- **Offline com o service worker ativo:** a página recarrega, a edição e a matéria abrem, e o cartão é gerado.
- **Regressão:** Capa, Esportes (time do coração, tabelas, carrossel), Ajustes (tema, 24 h), CNN por caminho e notícias com mais de 24 h escondidas.
- **Ataque por título e link:** um título com `<img onerror>` e um link `javascript:` foram neutralizados.
- **Fontes reais:** os feeds e a API do Banco Central foram conferidos ao vivo no navegador.

## Limitações identificadas
- **Ibovespa:** só aparece com o app na Vercel e pode falhar se o Yahoo bloquear o servidor. Nesse caso, o quadro avisa.
- **Sem a Vercel**, ficam desligados:
  - as buscas do Google (Migalhas, política municipal e parte do Oeste);
  - a foto da matéria nos cartões (quando o site não permite).
  - Nesse modo, a primeira montagem também é lenta, cerca de 20 s, porque o rss2json é chamado em fila.
- **Filtros por assunto:** usam palavras do título, então há classificações imperfeitas.
- **Fontes regionais:** são poucas (blogs locais). O Panorama "Sociedade" depende de Agência Brasil, Folha e CNN.
- **Fotos sem feed:** Agência Brasil, Folha e InfoMoney não mandam foto no feed, então essas notícias aparecem sem imagem.
- **Ícone de compartilhar nos cartões da lista:** não foi colocado, para não poluir a página. O botão fica no leitor e na manchete da Edição.
- **Preços agrícolas** (soja e algodão em Barreiras): não há API pública gratuita confiável, por isso não entraram como indicador.

---

# 2.3.0 — Almanaque
- **Nova aba** `almanaque`, renderizada por `renderAlmanac`, com 5 subeditorias e visual de caderno (capa, ícones SVG, índice com rolagem suave, Nutrição em destaque com capitular e quadros "Para entender"). Funciona no tema claro e no escuro.
- **Fontes, todas testadas ao vivo:**
  - Nutrição: Folha Equilíbrio e Saúde, Jornal da USP (Saúde), Agência Brasil Saúde, Agência FAPESP e CNN Saúde.
  - Descobertas da vida: National Geographic Brasil, Jornal da USP (Biológicas) e Pesquisa FAPESP.
  - Oceanos e florestas: Mongabay Brasil, ((o))eco, Agência Brasil Meio Ambiente e Jornal da USP (Ambientais).
  - Arte: seLecT.
  - Fé e liberdade religiosa: ACN Brasil e Vatican News.
  - Mais buscas no Google Notícias, que só funcionam via Vercel.
- **Novidade em `config.js`:** `match` num feed filtra pelo título.
- **Capa:** o bloco do Almanaque mostra uma notícia de cada seção.
- **Limitações:**
  - Portas Abertas não tem RSS válido; entra só pela busca.
  - Os filtros de tema leem só o título.
  - ACN e Vatican News são fontes ligadas à Igreja; a página avisa isso.

---

# 3.0.0 — Nova interface
- **Base visual:** tema **Neutral do Astryx** (cinzas neutros, superfícies brancas, raios de 6/10/12/28 px, sombras baixas, transições de 125 e 300 ms). Os tokens foram traduzidos para CSS puro em `css/ui.css`.
- **Sem React/StyleX:** o app continua em JavaScript puro, offline e sem etapa de build.
- **Fontes:** continua Times New Roman em tudo, como pedido antes. A fonte Figtree do tema não foi usada.
- **Cor:** o vermelho da raposa é o único destaque da interface; cada editoria mantém sua cor.
- **Página:** o conteúdo fica numa "folha" branca sobre fundo cinza. O cabeçalho grande aparece só na Capa; nas outras abas, ele fica compacto.
- **Navegação:**
  - Computador e tablet: editorias em abas tipo pílula, com fundo translúcido.
  - Celular: barra inferior com Capa, Edição, Seções, Baixadas e Ajustes. O botão Seções abre uma grade com todas as editorias.
- **Janelas:** Ajustes, Compartilhar, Notificações e Seções viram folhas que sobem de baixo no celular e cartões centralizados no computador.
- **Leitor:** a matéria aparece numa folha, com a barra translúcida.
- **Modo escuro:** as cores das editorias são clareadas para continuar legíveis.
- **Arquivos:**
  - Criado: `css/ui.css`.
  - Alterados: `index.html` (barra inferior e janela de Seções), `js/app.js` (marcação da aba atual, Seções, contador duplo) e `sw.js` (versão 3.0.0 e `ui.css` no cache).
- **Testes:** os mesmos da 2.2 e da 2.3 (Edição, cartões, Economia, filtros, Almanaque, Esportes, offline com service worker), além da navegação pela barra inferior e pelas Seções no celular, em modo claro e escuro, sem erros.
- **Para voltar à interface anterior:** apague a linha `<link rel="stylesheet" href="css/ui.css">` do `index.html`. Todas as funções continuam funcionando.

---

# 3.1.0 — Telas esqueleto e aba Brasil
- **Telas esqueleto:** em vez do aviso "Buscando notícias…", a página aparece já no formato final (blocos de foto, título e linhas com brilho suave) na Capa, Edição do Dia, editorias, Almanaque, Brasil, tabelas, carrossel de campeonatos, leitor e prévia do cartão. Para leitores de tela, o texto "Carregando…" continua anunciado. O brilho é desligado se o aparelho pedir menos movimento. Funções `SK` e `skeleton()` em `app.js`; estilos em `ui.css`.
- **Aba Brasil:** junta Jurídico, Política e Economia numa página no estilo do Almanaque: capa, índice com ícones, uma seção por editoria com manchete, notícias, os indicadores econômicos e atalhos de assunto que abrem a página completa já filtrada.
  - As páginas `#juridico`, `#politica` e `#economia` continuam existindo, com um botão "← Brasil" para voltar.
  - Edição do Dia, Capa, notificações e links antigos não mudam.
  - Configuração em `groups` (`js/config.js`). Para separar de novo, basta apagar o grupo.
- **Testes:** esqueleto visível na primeira abertura; abas (Capa, Edição do Dia, Brasil, Esportes, Locais, Cultura, Tecnologia, Almanaque); grade de Seções; página Brasil com as 3 seções e os indicadores; atalho de assunto abre a editoria filtrada; volta para Brasil; Edição e leitor funcionando. Feito em computador e iPhone, claro e escuro, sem erros.

---

# 3.2.0 — Mudou na lei e tamanho do texto
- **Mudou na lei** (Edição do Dia, entre Destaques e Panorama):
  - **O que entra:** notícias de Jurídico, Política, Economia e Sociedade das últimas 24 h que falam de sanção, veto (e derrubada de veto), promulgação, emenda constitucional, medida provisória, decreto, regulamentação, publicação no Diário Oficial ou início de vigência. Projetos apenas aprovados ou em debate ficam de fora.
  - **Sem repetição:** a mesma lei noticiada por vários veículos vira um item, com o veículo mais confiável.
  - **Sem novidade:** se não houver mudança no dia, o quadro avisa e mostra até 2 mudanças dos últimos 3 dias, marcadas como "mais recentes".
  - **Texto oficial:** o quadro avisa que são notícias e aponta para normas.leg.br e para o Diário Oficial da União.
  - **Fonte extra:** nova busca no Google Notícias em Jurídico (só via Vercel).
- **Edição salva:** o formato da edição passou para a versão 2. Uma edição antiga é remontada na primeira abertura, e o quadro da lei se atualiza mesmo quando a manchete não muda.
- **Tamanho do texto:**
  - **Níveis:** 4 (100%, 112%, 125% e 140%), em Ajustes ou pelo botão Aa do leitor, que passa de um tamanho para o seguinte.
  - **Como funciona:** usa `zoom` em CSS, que amplia texto, fotos e espaços por igual, sem quebrar o layout.
  - **Onde fica salvo:** em `kz:fontScale`, aplicado antes de a página aparecer.
- **Testes:**
  - O quadro aparece com sanção e veto corretamente classificados e abre a matéria no leitor.
  - O botão Aa muda o tamanho sem rolagem lateral.
  - O tamanho Máximo é mantido após recarregar, sem rolagem lateral (computador 1366 px e iPhone 393 px).
  - Testado nos modos claro e escuro, sem erros.
- **Limitações:**
  - A identificação de mudança na lei lê só o título, então pode deixar passar ou incluir algo errado.
  - Não há uma lista oficial de leis do dia ligada ao app. A API de normas do Senado não pôde ser testada nesta sessão, por isso não foi usada.
  - O `zoom` exige navegadores recentes (Safari, Chrome e Edge atuais; Firefox 126 ou mais novo).

---

# 3.3.0 — Artigos que mudaram
- **Novo arquivo** `js/lei.js` (`KZLei`), com funções puras que:
  - identificam a norma citada (lei, lei complementar, decreto, MP ou emenda) e montam o endereço oficial no Planalto;
  - leem o texto oficial e separam, por lei alterada, os artigos com **nova redação**, **incluídos**, **alterados** e **revogados**. Trechos riscados (redação antiga) são ignorados.
  - Há um dicionário com os nomes das leis mais comuns (Código Penal, CPP, CLT, Código Civil, ECA, Maria da Penha etc.).
- **Na Edição do Dia** (`lawArticles` em `app.js`), para até 4 itens do "Mudou na lei":
  1. Lê a matéria (o trecho do feed ou, pela Vercel, a matéria inteira) e descobre o número da norma.
  2. Busca o texto no Planalto pelo proxy e só usa o resultado se o número da norma conferir.
  3. Sem texto oficial, mostra os artigos citados na notícia, avisando para conferir no texto oficial. Se a notícia não citar artigos, o quadro diz isso.
  - O resultado fica guardado no aparelho e aparece sem internet.
- **Testes** (computador e iPhone, claro e escuro, Planalto e matérias simulados):
  - Uma lei que altera o Código Penal (nova redação e inclusão), a Lei Maria da Penha e revoga um artigo da Lei dos Juizados foi lida corretamente.
  - Uma notícia de veto sem número de lei mostrou os artigos citados na matéria.
  - O quadro continua igual sem internet, sem erros.
- **Limitações:**
  - Depende da Vercel: sem o proxy, só aparecem os artigos citados no trecho do feed.
  - O endereço do Planalto é montado pelo padrão das pastas. Normas fora desse padrão, ou ainda não publicadas no site, ficam sem texto oficial.
  - A leitura do texto oficial cobre a forma comum das leis de alteração ("passa a vigorar com a seguinte redação", "acrescido do seguinte art.", "Fica revogado"). Redações incomuns podem ficar incompletas; o link para a norma está sempre lá.
  - Vetos derrubados não têm texto próprio no Planalto. Para eles, só os artigos citados na notícia.

---

# 3.4.0 — Aba Fim de semana
- **Quando aparece:** só às segundas-feiras, no horário do aparelho. Fica no menu depois da Edição do Dia, na grade de Seções do celular e numa faixa de destaque no topo da Capa.
- **O que mostra:** as principais notícias publicadas entre sábado 00:00 e segunda 00:00, escolhidas com os mesmos critérios da Edição do Dia (atualidade, credibilidade, interesse, sem repetição). A página tem:
  - manchete;
  - 5 destaques;
  - "No Brasil" (Política, Justiça, Economia, Sociedade);
  - Barreiras e Oeste da Bahia;
  - Esportes;
  - "Para ler com calma" (Cultura, Tecnologia, Almanaque).
- **Some na terça:** em qualquer outro dia a aba e a faixa ficam ocultas, o endereço `#fds` volta para a Capa, e o resumo guardado (`kz:fds`) e as fotos dele (cache `kazetta-fds`) são apagados. Se o app estiver aberto na virada para terça, isso acontece na próxima troca de tela ou quando o app volta ao primeiro plano.
- **Estabilidade:** na segunda, o resumo é guardado no aparelho e só é remontado a cada 2 horas (ou em "Montar de novo"). Funciona sem internet depois da primeira montagem.
- **Código:**
  - `KZEdition.build` ganhou a opção `range` (intervalo fixo) e devolve `rest` (as notícias que sobraram, sem repetidas).
  - Novas funções `renderWeekend`, `buildWeekend`, `paintWeekend` e `purgeWeekend` em `app.js`.
  - Faixa `#fdsBar` no `index.html`.
  - O service worker procura fotos também no cache `kazetta-fds`.
- **Testes:** relógio simulado (segunda 10h e terça 9h, horário de Brasília), em computador e iPhone:
  - Na segunda: aba e faixa visíveis, resumo montado só com notícias do fim de semana e guardado.
  - Na terça: aba e faixa somem, os dados são apagados e `#fds` volta para a Capa.
  - Sem erros.
- **Limitação:** os sites mantêm poucas notícias no feed (normalmente as 10 a 40 mais recentes). Notícias de sábado cedo podem já ter saído do feed na segunda. O resumo fica mais completo se o Kazetta for aberto em algum momento do fim de semana, porque o app guarda o que já baixou.
