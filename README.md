# Kazetta — jornal digital (PWA)

Abas **Capa, Jurídico, Política, Esportes, Notícias Locais, Cultura e Tecnologia**. A capa abre com a **cotação do dólar e do euro**, atualizada a cada minuto (AwesomeAPI), e mostra **fogos de artifício** na primeira abertura depois de uma vitória do Corinthians (até 72 h após o jogo, uma vez por vitória; para ver a prévia, abra o endereço do app com `?fogos` no final). Esportes reúne Corinthians, motocross, pesca e esporte em geral, com as **tabelas e jogos do Corinthians** (Brasileirão, Libertadores, Paulistão e Copa do Brasil). A capa traz um **caça-palavras** que muda a cada 12 horas (00h e 12h). Matérias baixadas ficam no botão **Baixadas**, na barra ao lado da busca. Funciona como app instalável no celular e abre offline com a última edição salva.

## Instalar nos seus aparelhos

Depois de publicado (passo abaixo), abra o endereço do Kazetta em cada aparelho:

| Aparelho | Navegador | Como instalar |
|---|---|---|
| **Computador Windows** | Microsoft Edge ou Google Chrome | Clique em **Instalar app** no topo do Kazetta, ou no ícone de instalação na barra de endereço. Ele ganha atalho no Menu Iniciar e abre em janela própria. |
| **iPhone** | Safari | **Compartilhar** (quadrado com seta, embaixo) → **Adicionar à Tela de Início** → Adicionar. |
| **iPad** | Safari | **Compartilhar** (quadrado com seta, no topo) → **Adicionar à Tela de Início** → Adicionar. |

Observações sobre iPhone e iPad:
- Instale **pelo Safari**: é o caminho mais confiável no iOS.
- O app instalado guarda os dados separado do Safari: notícias salvas no Safari não aparecem no app instalado, e vice-versa. Use sempre o ícone da Tela de Início.
- O iOS pode apagar os dados guardados de apps web que ficam semanas sem abrir. As notícias voltam ao abrir, mas os "Salvos" de um aparelho parado podem se perder.
- Cada aparelho tem sua própria lista de Salvos e de lidas (não sincroniza entre eles).

## Como colocar no ar (recomendado: Vercel, grátis)

A Vercel é o melhor lugar porque roda o arquivo `api/proxy.js`, que busca as notícias pelo servidor. Sem ele o app funciona, mas com menos fontes (veja "Limitações").

1. Crie uma conta em **vercel.com** (pode entrar com o GitHub).
2. Crie um repositório no **GitHub** e envie a pasta `kazetta` inteira (pode arrastar os arquivos pelo site do GitHub, em "Add file → Upload files").
3. Na Vercel: **Add New → Project → Import** o repositório → **Deploy**. Não precisa configurar nada.
4. Abra o endereço gerado (ex.: `kazetta.vercel.app`) no celular:
   - **Android/Chrome:** toque em "Instalar app" no topo, ou menu ⋮ → "Instalar aplicativo".
   - **iPhone/Safari:** Compartilhar → "Adicionar à Tela de Início".

**Alternativa rápida (sem proxy):** arraste a pasta em **app.netlify.com/drop**. Fica no ar em segundos, mas só com os feeds diretos (sem as buscas do Google Notícias).

> Abrir o `index.html` direto do computador (duplo clique) **não** funciona como PWA: service worker exige `https://` ou `localhost`. Para testar no PC: `npx serve` dentro da pasta.

## Atualizações (sem baixar de novo)

Depois de instalado, o Kazetta se atualiza sozinho no Windows, no iPad e no iPhone:

1. Uma versão nova é publicada no GitHub. A Vercel percebe e coloca no ar em cerca de 1 minuto, sem você fazer nada.
2. Cada aparelho procura versão nova quando o app é aberto, quando você volta para ele e a cada 30 minutos.
3. Aparece o aviso **"Nova versão disponível"**, dizendo o que mudou. Toque em **Atualizar** e o app recarrega já na versão nova. **Depois** deixa para a próxima vez.
4. Para forçar a verificação: **Verificar atualizações**, no rodapé, ao lado do número da versão.

Notícias salvas, lidas e textos guardados para ler offline continuam depois da atualização.

**Regra para quem altera o código:** toda mudança precisa alterar `VERSION` (e de preferência `NOTES`) no topo do `sw.js`. É essa mudança que faz os aparelhos perceberem a versão nova. Sem ela, os aparelhos continuam na versão antiga.

## Notificações (opcional, configuração única)

O Kazetta pode avisar no aparelho as notícias importantes: resultado dos jogos do Timão, decisões do STF e STJ, votações no Congresso, ocorrências em Barreiras e região etc. São no máximo 6 por dia, nada entre 23h e 7h (exceto o resultado do Timão), e cada aparelho escolhe as editorias. Para funcionar, o servidor precisa de quatro coisas:

1. **Banco gratuito:** na Vercel, projeto → **Storage** → **Create Database** → **Upstash (Redis)**, plano grátis, conectado ao projeto.
2. **Chaves:** no app, toque no **sino** → **Gerar chaves**. Copie as 3 variáveis (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`) para **Settings → Environment Variables** do projeto na Vercel. As chaves são geradas no próprio aparelho e não são enviadas a lugar nenhum.
3. **Redeploy:** em **Deployments**, menu ⋯ do último deploy → **Redeploy**.
4. **Agendador:** em **cron-job.org** (grátis), crie uma tarefa a cada 15 minutos com o endereço que o app mostra (`.../api/push?action=run&key=...`).

Depois, em cada aparelho: sino → **Receber notificações** → permitir. **No iPhone e no iPad, só funciona com o Kazetta instalado na Tela de Início (iOS 16.4+).** O botão "Enviar notificação de teste" confirma que está tudo certo.

Para conferir o que seria enviado agora, sem enviar nada, abra o endereço do agendador com `&dry=1` no final.

## Estrutura

| Arquivo | Função |
|---|---|
| `index.html` | Estrutura da página |
| `css/styles.css` | Visual de jornal em Times New Roman, modo claro/escuro automático |
| `js/config.js` | **Editorias, fontes e campeonatos — é aqui que você personaliza** |
| `js/app.js` | Lógica: busca, cache, capa, editorias, tabelas, baixadas, leitor, instalação |
| `js/game.js` | Caça-palavras da capa (novo jogo a cada 12 horas; temas e palavras editáveis no topo do arquivo) |
| `sw.js` | Service worker: offline e cache |
| `manifest.webmanifest` + `icons/` | Dados de instalação do app, ícones e o logo da raposa (`brand-mark` = completo, `brand-head` = só a cabeça; versões `-dark` para o modo escuro) |
| `api/proxy.js` | Proxy de feeds, páginas e links do Google Notícias (só roda na Vercel) |
| `api/push.js` + `package.json` | Servidor de notificações: inscrições, escolha das notícias importantes e envio (só na Vercel) |
| `js/fx.js` | Fogos de artifício da vitória do Timão |
| `js/vendor/` | Readability (Mozilla) e DOMPurify, para o modo leitura |

## Interface (3.0)

Visual baseado no tema Neutral do Astryx, em CSS puro (`css/ui.css`, carregado depois de `styles.css`): folha branca sobre fundo cinza, abas em pílula, barra inferior no celular (Capa, Edição, Seções, Baixadas, Ajustes) e janelas que sobem de baixo. Tipografia Times New Roman mantida.

## Aba Brasil e telas esqueleto (3.1)

Jurídico, Política e Economia ficam numa aba só, **Brasil** (grupo em `groups` no `config.js`), no estilo do Almanaque; cada editoria mantém sua página completa, aberta por "Ver tudo". Enquanto as notícias chegam, as páginas mostram telas esqueleto no formato final.

## Edição do Dia

Aba logo depois da Capa. Monta, no próprio aparelho, uma primeira página com as notícias das últimas 24 horas: manchete (foto, resumo, fonte, data e hora), 5 destaques, Panorama nacional (Política, Justiça, Economia, Sociedade), Barreiras e Oeste da Bahia, Esportes e uma frase sobre liberdade de imprensa (só textos com autoria verificável: Constituição, DUDH, ou nota assinada pelo Kazetta).
- **Critérios** (`js/edition.js`): atualidade, peso da editoria, credibilidade do veículo (`edition.credibility` em `js/config.js`), palavras de interesse público, foto, e um bônus pequeno e limitado quando outros veículos confirmam a notícia. Títulos parecidos viram uma notícia só; no máximo 2 destaques por editoria; entretenimento leve e conteúdo patrocinado ficam de fora.
- **Estabilidade:** a edição é guardada no aparelho e só é remontada a cada 2 h (ou em "Montar de novo"). Se mudar enquanto você lê, aparece um aviso em vez de a página trocar sozinha.
- **Sem internet:** abre a última edição salva, com as fotos guardadas.

## Almanaque

Última aba, com visual de caderno especial (capa própria, ícones, índice que rola até cada seção) e as seções: **Nutrição** (em destaque, com o quadro "Como ler uma notícia de nutrição"), **Descobertas da vida**, **Oceanos e florestas**, **Arte** e **Fé e liberdade religiosa**. Feeds amplos de saúde e ciência usam `match` (só entram títulos do tema). Os quadros "Para entender" são orientações gerais escritas pelo Kazetta, não notícias.

## Compartilhar

No leitor (e na manchete da Edição do Dia), o botão Compartilhar oferece: link pelo sistema, WhatsApp, copiar link e **imagem com a marca do Kazetta** em 3 formatos (Stories 9:16, Feed 1:1, WhatsApp 4:5) e 3 modelos (Clássico, Moderno, Minimalista). A imagem é desenhada no aparelho; a foto entra inteira (nunca recortada) e o cartão sempre credita o veículo de origem. A foto da matéria só entra no cartão com o app na Vercel (proxy `mode=image`) ou se o site permitir; caso contrário o cartão sai sem foto, com aviso.

## Configurações (botão ⚙ Ajustes)

- **Aparência:** Automático (segue o aparelho), Claro ou Escuro. Fica salvo em cada aparelho.
- **Time do coração:** escolha um clube da Série A. Ele ganha uma seção em Esportes (feed do ge + busca do Google + manchetes dele que chegam por ge/ESPN/CNN/Folha), aparece na capa e fica marcado em verde nas tabelas. O Corinthians continua sendo o destaque principal. A lista de clubes vem da tabela atual da ESPN, então muda sozinha a cada temporada.
- **Notícias antigas:** liga/desliga a opção de esconder notícias com mais de 24 horas. As baixadas nunca são escondidas.
- **Notificações:** mesmo painel de antes, agora dentro de Ajustes.

## Personalizar

Em `js/config.js`:
- **Adicionar um veículo:** inclua `{ url: 'https://site.com/feed/', name: 'Nome' }` em `feeds` da editoria. Sites WordPress quase sempre têm feed em `/feed/` (e por tag: `/tag/nome/feed/`). Se usar a Vercel, adicione o domínio também na lista `ALLOW` de `api/proxy.js`.
- **Mudar uma busca:** edite `queries` (sintaxe do Google Notícias: `OR`, `"frase exata"`, `site:dominio.com`).
- **Nova editoria:** copie um bloco de `topics` com outro `id`, nome e cor. A ordem do array é a ordem das abas.
- **Filtros por assunto:** `areas` de cada editoria (`{ name, re }`). Siglas em maiúsculas (STF, PEC, IA) são comparadas respeitando maiúsculas.
- **Fontes que não viram aba** (alimentam só a Edição do Dia): `pools`.
- **Fonte com várias editorias num feed só** (ex.: CNN Brasil): use `path`, por exemplo `{ url: 'https://www.cnnbrasil.com.br/feed/', name: 'CNN Brasil', path: '/politica/' }`.
- **Outros campeonatos (carrossel):** lista `world`. Só aparecem os que têm rodada entre 10 dias atrás e 14 dias à frente.
- **Campeonatos:** lista `competitions` (códigos da ESPN). Para a próxima temporada não precisa mudar nada; a ESPN devolve a temporada atual.

Depois de mudar arquivos, aumente `VERSION` em `sw.js` (ex.: `1.6.0` → `1.6.1`) e descreva a mudança em `NOTES`: é isso que dispara o aviso de atualização nos aparelhos.

## De onde vêm os dados

- **Notícias:** RSS dos próprios veículos (Conjur, JOTA, Poder360, Agência Brasil, Agência Câmara, Agência Senado, ge, Meu Timão, Blog do Sigi Vilares, Alô Alô Salomão, Canal Rural, Jornal Grande Bahia, Tecnoblog, TecMundo, Canaltech, Motoo, Moto Adventure, Motocross Action, CNN Brasil, Folha, ESPN Brasil) + buscas no Google Notícias (inclui Migalhas e CNN Esportes) + buscas no Google Notícias.
- **Tudo abre dentro do app:** tocar numa manchete abre a matéria no leitor do Kazetta, sem sair para o navegador.
  1. Se o feed já traz o texto completo (a maioria), ele aparece na hora, inclusive sem internet depois.
  2. Se o feed só traz um resumo, o app busca a página do veículo pelo proxy e extrai o texto com o **Readability** (o mesmo do modo leitura do Firefox).
  3. Notícias do **Google Notícias**: o proxy converte o link do Google no endereço real da matéria e o texto é extraído do mesmo jeito.
  4. Se não der para separar o texto, a **página original aparece dentro do app**, com os scripts do site desligados (por segurança).
  5. **Links dentro de uma matéria** também abrem no leitor; o botão Voltar retorna à matéria anterior.
  O link "ver no navegador" fica só no rodapé, como crédito à fonte. Todo HTML passa pelo **DOMPurify** antes de ser exibido.
  **Os passos 2 a 5 exigem o app publicado na Vercel.** Sem ela, só o passo 1 funciona.
- **Uso pessoal:** o app foi feito para uso próprio. Se um dia for publicado para outras pessoas, desative o modo leitura de texto completo (republicar matérias inteiras exige licença dos veículos).
- **Tabelas e jogos:** API pública (não oficial) da ESPN, `site.api.espn.com`.

## Limitações conhecidas

- **Sem o proxy da Vercel**, as notícias passam pelo serviço gratuito rss2json, que tem limite diário e às vezes recusa feeds. Nesse modo as buscas do Google Notícias ficam desligadas, porque o Google costuma bloquear o rss2json.
- **API da ESPN não é oficial:** pode mudar sem aviso. Se as tabelas pararem, o app mostra a última versão salva.
- **Oeste Baiano tem poucas fontes com RSS.** Os portais locais de Barreiras e LEM em geral não oferecem feed. Com a Vercel, as buscas do Google Notícias cobrem bem a região.
- **Conversão dos links do Google Notícias** usa um método não oficial (o mesmo de bibliotecas como o googlenewsdecoder). Se o Google mudar o formato, essas matérias passam a mostrar só o resumo.
- **Alguns sites bloqueiam o proxy** ou montam a página só com JavaScript. A página original aparece sem scripts, então vídeos e galerias interativas podem não funcionar nela.
- **O proxy de páginas** aceita qualquer site, mas só responde a chamadas vindas do próprio Kazetta, e recusa endereços de rede interna, arquivos que não são páginas e páginas acima de 4 MB.
- **Notificações push** não estão incluídas (exigiriam servidor e cadastro de inscrições).

- **Migalhas e CNN Esportes** não têm RSS público que funcione; entram só pela busca do Google Notícias, ou seja, só com o app na Vercel. Matérias de esporte da CNN também chegam pelo feed geral da CNN.
- **ESPN Brasil e Folha** não mandam fotos no feed: essas notícias aparecem sem imagem na lista.
- **Pesca:** não há site de pesca com feed ativo; as notícias vêm da busca do Google Notícias (via proxy da Vercel) e de matérias de pesca que aparecem nos feeds gerais de esporte.
