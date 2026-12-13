# Padrão visual do RiftLab — Arena vivo

O RiftLab é um site de jogo: a interface deve parecer parte do League of Legends, não um
relatório. Desde 11/11/2026 (pedido do usuário) o padrão "Arena sóbrio" virou **Arena vivo**:
mesma base de tokens e primitivas, com arte dos campeões, ícones, brilho e ouro onde ajudam a
ler e a agir. A origem continua o protótipo da direção C
(`docs/aps/prototipo-competitivo/direcao-c-arena/entrega/`); as referências visuais novas são os
perfis do tracker.gg, u.gg e Mobalytics e as páginas de build do op.gg. Não é preciso seguir o
protótipo ao pé da letra: telas novas podem criar elementos próprios, desde que usem os tokens.

No código, as cores ficam só em `frontend/src/design/tokens.css` e as primitivas em
`frontend/src/design/arena.css`. O teste `design/tokens.test.ts` recusa cor literal fora de
`tokens.css`, variável sem definição e combinação de cor abaixo do contraste AA.

## Princípios

1. **Arte e cor com propósito.** Base escura neutra (`n0`, `n1`, `nline`), com vida onde ela
   carrega informação: splash art do campeão nos cabeçalhos (Início, Campeões, banner do
   Histórico), sempre com véus que garantem 4,5:1 até sobre arte branca; tinta do resultado no
   cartão de partida; reflexo leve no topo das superfícies (`--panel-sheen`); brilho roxo
   (`--glow-accent`) no item escolhido.
2. **Cada cor tem um papel.** Roxo para ação, seleção e destaque da conta própria. Verde e
   vermelho para resultado. Ouro (`--gold*`, como a loja do jogo) para molduras de item, o
   trajeto mais frequente e o número em destaque (`--gold-text`). A cor do elo só na
   classificação. Números sobre arte em placas de HUD (`--hud-bg`).
3. **Dado e ícone antes de texto.** Número grande (Chakra Petch), ícone de linha
   (`shared/ui/GameIcon.tsx`, traço 1,8) e rótulo curto; metodologia e explicações longas ficam
   num "Como ler" (`details`), dica ou na tela de destino, nunca em parágrafos soltos na tela.
4. **Destaque no próprio dado, não em etiqueta.** Como no tracker.gg e no u.gg: o maior número
   da série fica dourado com uma estrela (`.is-best`), a revisão é texto discreto com ponto de
   estado, e informação sobre arte é texto com ícone. Nada de pilhas de pílulas com borda
   colorida; se houver várias marcas, no máximo uma, ou uma fileira uniforme e neutra
   (Mobalytics).
5. **Estado vazio leva a algum lugar.** Ícone, título curto e uma ação (ex.: "Ver no patch
   16.20"); nunca só uma caixa com um parágrafo.
6. **Gamificação só com dado real.** Conquistas, sequências e progresso saem das partidas e
   tentativas carregadas ("Maior KDA", "3 vitórias seguidas", decisões estudadas); nada
   inventado, nada que avalie a decisão sem base.
7. **Nada fictício na interface real.** O protótipo usa dados ilustrativos; o produto mostra só o
   que veio da API. Sem dado, a área mostra o estado vazio, nunca um exemplo.
8. **Tipografia.** Chakra Petch para títulos grandes, nomes de campeão e números; Inter para o
   resto. Rótulos curtos em caixa alta usam Inter com espaçamento (a Chakra Petch abre espaço
   demais depois do "T" em tamanho pequeno).

## Temas

Só tema escuro (`:root`, `color-scheme: dark`). O tema claro e o seletor de sol e lua saíram em
11/11/2026, a pedido do usuário: as telas com arte (banners, card de elo, cabeçalho de
Campeões) já eram escuras nos dois temas e a mistura ficava feia; as referências (tracker.gg,
u.gg, Mobalytics) também são só escuras. Uma preferência antiga guardada no navegador
(`riftlab:theme`) é ignorada. Toda combinação de texto e fundo tem contraste conferido em
`tokens.test.ts`.

## Tokens

| Papel | Token | Valor |
| --- | --- | --- |
| Fundo da página | `--n0` | `#0F1013` |
| Superfície | `--n1` | `#16181D` |
| Superfície elevada (hover, controle aberto) | `--n2` | `#1C1F25` |
| Linha de superfície e separador | `--nline` | `#262A32` |
| Linha de selo e retrato | `--nline2` | `#343944` |
| Borda de controle (campo, seleção, botão secundário; ≥ 3:1) | `--nline-strong` | `#656B76` |
| Texto | `--ntext` | `#ECEDEF` |
| Texto secundário | `--ntext-muted` | `#B4B8C1` |
| Texto terciário (legenda, rodapé) | `--ntext-subtle` | `#8C919B` |
| Roxo de texto, link e foco | `--accent` | `#B8A6FF` |
| Roxo de preenchimento (botão, aba ativa, barra de seleção) | `--accent-strong` | `#8B6CFF` |
| Fundo roxo (selo selecionado) | `--accent-surface` | `#221C3D` |
| Vitória / ganho | `--win` | `#3DD68C` |
| Derrota / perda | `--loss` | `#F2667A` |
| Fundo de ganho (faixa de variação) | `--win-surface` | `#0F2E26` |
| Ao vivo (ponto do botão "Partida ao vivo" com o jogador em partida) | `--live` | `#F2667A` |

Por elo há cinco tons, `--tier-<elo>-base|light|dark|deep|text` (`iron`, `bronze`, `silver`,
`gold`, `platinum`, `emerald`, `diamond`, `master`, `grandmaster`, `challenger` e `none` para
sem classificação): `base` é o metal, `light` o reflexo, `dark`/`deep` a sombra e `text` a leitura
sobre o card. Exemplo, Ouro: `#D09A3E`, `#F8DC95`, `#5C4015`, `#2E210C`, `#F2B84B`.

Espaço e forma: chanfro `--cut` 8 px (superfícies), `--cut-chip` 6 px (retrato, placa),
`--cut-rank` 14 px (card de elo); raio `--radius-sm` 4 px só em controles e selos.

## Tipografia

- **Chakra Petch** (`--font-display`, 600): só a marca, o título curto da página (30 px no
  desktop, 22 px no celular) e o nome do elo no card de elo.
- **Inter** (`--font-body`): todo o resto, com números tabulares e sem caixa alta em dados.
  Tamanhos: métrica 44 px/600; título de seção 16 px/600; texto 15 px; dado de linha 14–16 px;
  legenda 13 px; rodapé e selo 12 px.

## Moldura

- **Topo** (64 px, linha `nline` embaixo): marca (cristal fendido + "RiftLab"); abas com
  ícone de 18 px (Início, Painel, Campeões, Histórico; a antiga aba Minha posição saiu em
  09/11/2026 e o elo ficou no card do Painel), ativa em `ntext` 600 com ícone
  `accent` e barra de 2 px `accent-strong` embaixo; busca Nome#TAG compacta; chip do perfil da
  conta configurada: selo "BR1", ícone de invocador chanfrado (32 px), Riot ID e, abaixo, emblema
  mini + elo e PDL na cor `text` do elo.
- **Faixa de contexto** (32 px, `n1`): à esquerda o aviso (demonstração quando há dado DEMO;
  servidor e escopo nos demais casos), com ícone de informação; à direita "Patch · Data Dragon".
- **Rodapé** (linha `nline` em cima, 12 px `ntext-subtle`, três colunas): "RiftLab" · o que o
  produto é · créditos de retratos e emblemas; abaixo, o aviso legal da Riot em inglês.
- **Larguras menores**: até 1360 px o topo perde respiro; até 1240 px o chip fica só com o selo e o
  retrato (nome e elo seguem no rótulo acessível).
- **Celular e tablet estreito (≤ 960 px)**: topo com marca, BR1 e retrato; busca em linha própria;
  abas fixas embaixo (68 px, ícone 20 px, barra ativa no topo da aba).

## Primitivas (`arena.css`)

| Classe | Uso |
| --- | --- |
| `.surface` | Superfície chanfrada (8 px) com borda `nline`. `.surface--rank` usa 14 px; `.surface--raised` usa `n2`; `.surface--pad` dá 24/28 px de respiro. |
| `.brackets` | Colchetes de mira de 12 px nos cantos; cor em `--bracket-color` (no card de elo, `dark` do elo). |
| `.page-head` | Linha de contexto (13 px `ntext-subtle`), título curto e frase (15 px `ntext-muted`). |
| `.section-head` + `.arrow-link` | Título de seção (16 px/600) e link roxo "Texto →" à direita. |
| `.row-list` | Linhas na mesma superfície, separador `nline` recuado 16 px. |
| `.result-bar` + `data-result` | Barra de 3 px à esquerda da linha (verde/vermelho; roxo em `.is-selected`). |
| `.is-selected` | Véu roxo de 9% para o item escolhido. |
| `.portrait` | Retrato chanfrado (6 px) com anel `nline2`. |
| `.chip` | Selo de 24 px (BR1, origem, estado); `--accent` e `--win` para seleção e ganho. |
| `.metric__*`, `.metric-secondary` | Métrica principal (rótulo, valor 44 px, legenda, barra de 4 px) e secundária em linha. |
| `.segmented` | Grupo de filtros com `aria-pressed`; selecionado com fundo `accent-surface` e traço de 2 px (marca que não depende só da cor). |

Controles globais: botão primário com `accent-strong` e texto `on-accent`; secundário
transparente com borda de controle; campo e seleção com fundo `n1` e borda de controle; foco
sempre com contorno `accent` de 3 px.

## Componentes compostos

- **Card de métricas** (`.surface`): duas métricas lado a lado com divisória vertical; abaixo, uma
  faixa secundária (ex.: decisões revistas, campeões no recorte com retratos de 22 px).
- **Cartão de partida do Histórico** (refeito em 11/11/2026 a partir dos perfis do tracker.gg,
  u.gg e Mobalytics): superfície com tinta do resultado da esquerda para a direita e borda
  `win-surface`/`loss-surface`, barra de 3 px; fila, tempo, resultado em 15 px e duração;
  retrato de 56 px com a rota; K / D / A em 19 px (mortes em `loss`) e KDA; itens em grade 3 × 2
  com o amuleto redondo ao lado (casas vazias marcadas); participação em abates e farm; os dois
  times em faixas de cinco retratos de 24 px com filete `team-blue`/`team-red` (a conta própria
  com anel `accent`, nomes no texto acessível e na dica); "Analisar →" com a revisão embaixo em
  texto discreto (ponto verde quando há compras revistas) e, na borda direita, a faixa de 44 px
  na tinta do resultado (u.gg) que abre o placar das duas equipes dentro do cartão (tabela por time: campeão, KDA, farm e
  itens; no celular, sem a coluna de itens). Coluna de resumo à esquerda (anel da taxa de
  vitória, KDA, sequência de vitórias, últimos 20 resultados em quadrados V/D, campeões mais
  jogados com taxa e KDA, rotas e o progresso de estudo com atalho para Minha evolução); banner
  do perfil no topo (splash do campeão mais jogado, ícone, Riot ID, elo e "Importar partida");
  destaques no próprio número (`.is-best`, dourado com estrela e o motivo na dica: maior KDA,
  mais farm por minuto, maior participação em abates, com ao menos três partidas); grupos por dia com quantidade, placar e
  KDA médio; filtros em grupos encostados; aviso de atualização numa faixa fina.
- **Banner com splash** (`.splash-banner` em `arena.css`, arte por `shared/ui/SplashArt.tsx`):
  Histórico e perfil do jogador pesquisado. Mostra a splash do campeão mais jogado nas partidas
  carregadas (no perfil, a lista marca o jogador pesquisado como participante local), véus em
  pixels e a sequência de vitórias (`.banner-streak`, chama e número dourados, sem etiqueta)
  quando ≥ 2.
- **Perfil do jogador pesquisado** (`features/players/PlayerPage.tsx`): mesma página do Histórico
  da conta abaixo do banner e dos cards de elo — coluna de resumo (`LoadedSummary` com
  `subject="player"`), busca e filtros de fila e resultado, dias com placar e KDA médio,
  conquistas e o cartão de partida com placar. As peças compartilhadas ficam em
  `features/history/HistoryParts.tsx`.
- **Linha de partida** (outras telas): barra de resultado, "Vitória"/"Derrota" na cor do
  resultado, retrato de 36 px, campeão e fila, data e duração, K / D / A e tropas, ação em roxo.
- **Análise da partida em abas** (`features/matches/MatchPage.tsx`, 11/11/2026): no lugar de um
  rolar longo, abas que grudam no topo ao rolar — Revisão (padrão; o que estudar), Compras
  (trajeto e decisões + ordem de habilidades), Placar e Ouro. A aba fica no endereço
  (`?aba=revisao|compras|placar|ouro`), as setas e Home/End trocam de aba (padrão WAI-ARIA) e,
  antes de a partida estar preparada, só o placar aparece, sem abas. Escolher um jogador no
  placar mantém o Placar aberto (o foco não some); "Voltar às decisões da partida" reabre
  Compras. O placar começa compacto (campeão com feitiços e runas, K/D/A, dano, farm e itens) e
  um botão mostra ouro, sentinelas e participação, com a escolha lembrada no navegador.
- **Tela de decisão** (`features/matches/DecisionDetailPage.tsx`, 11/11/2026): cabeçalho com HUD
  (momento e nível, ouro em dourado), situação no momento da compra (inventário em slots dourados
  com o amuleto redondo e os dois times), "Analisar decisão" e "Praticar decisão" como cartões
  de escolha, comparação em cartões de item (1º em ouro, evidências sem o código da fonte na
  tela — ele fica na dica e para leitores de tela), avisos num "Como ler esta comparação" e a
  área "E se…" (outro objetivo e outro ouro) lado a lado.
- **Comparação do modelo** (`features/study/StudyPanel.tsx` e `LateInsight.tsx`, 01/12/2026,
  revisão com a skill ui-ux-pro-max — `progressive-disclosure`, `visual-hierarchy` e
  `progressive-loading`): a tela mostra o dado; a metodologia fica num lugar só.
  - Título "Comparação" com o selo `.chip` "Objetivo: X".
  - Cada cartão traz posição, ícone, nome, a chance estimada em número grande (com a do padrão do
    campeão em legenda) e no máximo uma marca: "sua escolha", "para o seu objetivo" (borda roxa),
    "padrão do campeão" ou "mais comprado nesta situação".
  - Abaixo do título do cartão, uma linha discreta com o ouro que falta e "comprado na partida";
    depois, até dois motivos, e o resto em "+N motivos".
  - "Quando você decidiu" vira uma linha com ícone de relógio.
  - "Por que esta recomendação?" (05/12/2026) em até três blocos lado a lado (empilham no
    celular): **O que pesou nesta partida** (os gatilhos), **Em N partidas parecidas** (barras com
    ícone, nome e porcentagem; o item do cartão em roxo) e **Dica** (borda dourada). A frase de
    resumo sai quando há blocos, porque repete o cartão do 1º item. As fontes ficam na dica e
    para leitores de tela. Não há mais pergunta nem "Fatos considerados" aqui.
  - Critério, origem do objetivo, resumo do modelo, referência herdada, motivos técnicos, nota da
    pontuação e versões ficam no "Como ler esta comparação".
  - No celular (≤ 480 px), a posição sai da vista: a ordem dos cartões já a mostra, e o leitor de
    tela lê "1º".
- **Assistente da decisão** (`features/assistant/AssistantDock.tsx`, 05/12/2026): bolinha fixa
  que acompanha a rolagem (canto inferior direito; no computador com a palavra "Assistente", no
  celular só o círculo de 56 px acima das abas). Abre um chat não modal (Esc fecha e o foco volta
  à bolinha), renderizado no `body` para ficar acima de painéis e rodapé. Faz duas coisas:
  trocar o objetivo (na Análise, a própria comparação é refeita; no Praticar, só depois de
  revelar, o chat mostra a nova ordem e a comparação revelada não muda) e responder perguntas
  sobre a decisão de late game (frases com "?" ou que começam com "por que", "qual", "vale" etc.).
  As sugestões aparecem só antes da primeira mensagem; as quatro prioridades ficam dentro da
  saudação e da mensagem de "não entendi". Substitui o cartão "Reanalisar com outro objetivo" e a
  caixa "Pergunte sobre esta decisão". Os botões "Baixar HTML/JSON" e o bloco "Detalhes técnicos"
  saíram da decisão; o relatório segue em "Ver relatório" (Minhas decisões) e na API, e os
  sub-motivos de inelegibilidade aparecem em linguagem humana ao lado do motivo.
- **Revisão da partida** (`features/matches/MatchReviewPanel.tsx`, 10/12/2026): uma linha de
  abertura e quatro cartões de resumo (compras comuns, ouro na rota contra o oponente, habilidades
  e maior virada da chance de vitória), com borda de cima verde ou vermelha quando há lado bom ou
  ruim; duas colunas no celular. Compras em linhas curtas (ícone, nome, etapa e minuto, chip
  Comum/Alternativa/Incomum, "60% de 309 jogadores" e as alternativas como ícones pequenos). Fase de
  rotas com a diferença em destaque e o valor bruto pequeno. Os momentos da chance de vitória e a
  metodologia ("Como ler esta revisão") ficam recolhidos.
- **Quantas compras o modelo analisa** (aba Compras): cartão `.notice` (cinza quando nenhuma, azul
  quando parte, verde quando todas), título humano ("Nenhuma das 2 compras pode ser analisada pelo
  modelo"), motivos em linguagem simples com contagem só quando parcial e o que ainda dá para ver.
- **Select** (`shared/ui/Select.tsx`, `select.css`, 10/12/2026): um só para o site inteiro, sobre
  o `<select>` nativo (teclado, leitor de tela e seletor do celular). Campo de 44 px, fundo `--n1`,
  borda `--nline-strong`, seta própria (`chevron`) e ícone opcional à esquerda; hover clareia a
  borda (só com mouse), foco com anel `--accent-ring`; `active` (filtro aplicado) pinta de roxo.
  Com `appearance: base-select` (Chromium), a lista aberta segue o Arena: painel `--n1` com raio
  concêntrico, opções de 40 px e ✓ roxo na escolhida; nos outros navegadores fica nativa. A seta
  gira ao abrir (sem animação com movimento reduzido). Teclado: Enter abre, setas/End andam, Enter
  escolhe.
- **Seletor de servidor da busca** (`features/players/RegionPicker.tsx`, 10/12/2026): o começo da
  barra de busca (globo, sigla e seta, 44 px), separado do campo por uma linha; na vitrine fica
  embutido no campo grande. Abre uma lista do site (botão + listbox, padrão APG) com sigla, nome,
  ✓ roxo no escolhido e selo "Em breve" nos servidores sem suporte; Enter/Espaço/↓ abrem, ↑/↓,
  Home/End e a letra da sigla andam, Enter escolhe, Esc fecha e devolve o foco.
- **Erros e avisos** (`shared/ui/ErrorNotice.tsx`, `.notice` em `app/App.css`, 10/12/2026): um
  cartão só para erro, aviso e informação. Fundo neutro (`--n2`), borda fina, barra de 3 px à
  esquerda e ícone na cor do tom (`--color-unavailable`, `--color-warning`, `--color-loading`),
  título em `--ntext` e explicação em `--ntext-muted`. A ação de recuperação ("Tentar novamente",
  "Tentar preparar novamente") fica dentro do cartão, como botão secundário. Nada de caixa toda
  colorida, texto colorido nem título repetido acima do cartão. `QualityNotice` usa o mesmo
  cartão; erro de campo continua junto do campo.
- **Assistente de objetivo** (`features/objectives/ObjectivePicker.tsx`): conversa no lugar do
  formulário, antes de começar a praticar. A pessoa escreve ou clica numa sugestão; o interpretador (regras ou o modelo local)
  propõe UMA das quatro prioridades e ela confirma; sem entender, pede para escolher uma opção.
  As quatro prioridades seguem como escolha direta (rádios com cara de botão). A LLM só traduz o
  objetivo; nunca recomenda item nem mexe em preço ou atributo.
- **Gamificação do estudo** (`features/study/Gamification.tsx`, dados em `useGamification.ts`):
  selo no topo (nível dentro de um anel de XP roxo e a chama da sequência em dourado, leva a
  Minha evolução), barra de XP, sequência ("estude hoje para não perder"), missões da semana
  (concluída em ouro) e conquistas (medalha dourada quando conquistada; cinza com barra de
  progresso quando não), na página Minha evolução e resumidas no card "Estudo" do Histórico; na
  análise da partida, a barra "Partida estudada: x de y decisões analisáveis · +XP" com selo
  "Partida concluída". Tudo recarrega quando a pessoa responde, revela ou reflete.
- **Campeões** (refeita em 11/12/2026, pedido do usuário: "algo parecido com o op.gg"): à
  esquerda a escolha, numa superfície que acompanha a rolagem no desktop, com as rotas (Todas,
  Topo, Selva, Meio, Atirador, Suporte; ícones `lane-*` do `GameIcon`), busca sem acento e a grade
  de retratos de 48 px de todos os campeões do catálogo em ordem alfabética (escolhido com véu e
  anel roxos; sem partida na amostra, em cinza). Até 1100 px a escolha vira uma faixa em cima com
  duas fileiras de retratos que rolam de lado, e no celular as rotas ficam três por linha. À
  direita, o cabeçalho sobre a splash (rota e patch com ícone, nome grande, troca de rota com a
  parcela de cada uma e dois números em placas de HUD: partidas na rota e a ordem de evolução das
  habilidades em teclas douradas) e a "Build mais comum": um cartão por etapa (1º ao 5º item) com
  o slot dourado da loja (`.item-slot`), o nome, o percentual em destaque (o 1º em ouro), "x de y"
  e até duas alternativas comuns embaixo; metodologia no "Como ler". Estado vazio com ícone e ação
  (outra rota do campeão ou o Histórico). Os dados vêm da referência de elo alto do patch, não das
  partidas da conta.

No código: card de elo em `features/ranked/RankCard.tsx` (estilo em `rank-card.css`), elos e
escada em `features/ranked/tiers.ts`; Painel em `features/dashboard/Dashboard.tsx`; card de elo
da conta no Painel (Solo/Duo e Flex) em `features/ranked/MyRank.tsx`; página do
jogador (cabeçalho e um card de elo por fila) em `features/players/PlayerPage.tsx`; Histórico
(coluna de resumo, filtros `.segmented` encostados e o cartão de partida em `MatchCard.tsx`, que
a página do jogador também usa) em `features/history/`; Campeões (escolha por rota e busca,
cabeçalho com splash e build) em `features/champions/`; partida, decisão e importação em `features/matches/` e
`features/imports/`, com `.surface` nos painéis e barra de resultado no `::after` do cabeçalho
da partida (o `::before` da superfície é o fundo). Os selos antigos `.badge`/`.tag` têm a forma
do `.chip`; a classe antiga `.section` (borda no topo) só fica como divisória entre blocos dentro
de uma superfície (estudo, comparação e reflexão da decisão); moldura em
`app/App.tsx`, `app/ContextStrip.tsx` e `features/players/ProfileChip.tsx`.

## Início público (`/`)

Primeira tela do site, aberta sem conta (`features/home/HomePage.tsx`, estilo em `home.css`), no
padrão dos sites de estatísticas do jogo:

- **Vitrine** de largura total (520 a 720 px de altura) com uma splash art oficial do Data Dragon,
  sorteada a cada carregamento da página entre skins curadas (`features/home/splashes.ts`). Véus
  de `n0` com transparência (`--hero-scrim*`) garantem a leitura do texto sobre qualquer arte e
  fundem a base no fundo da página; um brilho roxo discreto (`--hero-glow`) fica atrás da busca.
  Atrás do selo e do título, um véu mais forte (`--hero-scrim-heavy`, .78) e o texto do selo numa
  pílula escura (`--hero-scrim-strong`): medido nas 51 artes da lista, todo texto passa de 4,5:1
  (título, texto grande, de 3:1), e `ui-polish.spec.ts` confere o pior caso, arte toda branca.
  O crédito da skin aparece no canto só depois que a arte carrega; se ela falhar, a vitrine fica
  no fundo neutro.
- **Centro:** selo BR1, título em Chakra Petch (até 60 px) com a segunda frase em roxo, uma frase
  de apoio e a busca grande de jogador (`PlayerSearch variant="hero"`, 58 px, botão roxo
  embutido). No início, a busca do topo some para não repetir.
- **Servidor na busca** (início e topo): seletor à esquerda do campo, como nos sites de
  estatísticas, com a sigla visível e o `select` nativo transparente por cima (teclado e leitor
  de tela intactos). Só o BR está ativo; as outras regiões aparecem como "em breve"
  (`features/players/regions.ts`), porque o backend fala só com os hosts da Riot do BR. Digitar
  só o nome e apertar Enter busca com a TAG padrão do servidor escolhido (BR → `#BR1`).
- **Abaixo:** "Aberto para qualquer pessoa", quatro cartões `.surface.surface--pad` (perfil e
  histórico, revisão da partida, partida ao vivo, campeões), e o bloco "Com conta"
  (`.surface.surface--rank.brackets`) com o que a conta acrescenta e os botões Criar conta / Já
  tenho conta (com sessão: Ir para o Painel / Meu histórico).
- **Celular:** cartões em uma coluna, bloco da conta empilhado, sem rolagem horizontal em 360 px.
- **Exceção aos princípios 1 e 2, só na vitrine do início:** arte de fundo, véus em gradiente,
  brilho e o roxo no título, para a primeira impressão do site remeter ao jogo. As demais telas
  seguem a base neutra.

## E-mails da conta

Confirmação, recuperação de senha e aviso de conta existente (`auth/email_template.py`), com a
mesma identidade do site: fundo `n0`, cartão `n1` de borda `nline` com filete roxo no topo, marca
RiftLab e, em destaque, o código em superfície roxa. Cliente de e-mail não garante fonte própria,
`clip-path` nem SVG: o HTML usa tabelas e estilo inline, com fonte do sistema e sem imagem ou
link. O texto puro vai junto, e o código nunca aparece no assunto nem na prévia da caixa.

## Minha conta

Um quadro único e centralizado na área da página (`.account-panel`, até 520 px, chanfro de elo
e colchetes), sem ser modal: cabeçalho com selo, título e e-mail, um filete, e abaixo o estado do
vínculo (formulário do Riot ID, desafio do ícone ou conta vinculada).

## Sem conta

As áreas da conta (Painel, Histórico, Minha conta, Importar) levam quem não tem
sessão direto à tela de entrar, que volta ao mesmo endereço depois do login (`?next=`). O menu
principal mostra só Início e Campeões; o topo, Entrar e Criar conta. Sair, ou a sessão terminar
no meio do uso, leva ao início. Numa página pública, o detalhe da decisão troca a análise e o
estudo pelo convite `AccountGate` ("Disponível com conta", com Criar conta e Entrar).

## Painel sem vínculo

Conta sem vínculo Riot vê no Painel só um quadro centralizado (`.panel-link`) com o convite para
vincular: sem filtros, métricas ou lista de partidas. O Painel mostra apenas partidas da própria
conta; identificadores técnicos como `BR1_…` não aparecem como título.

## Tela de entrada (contas locais)

Tela própria, fora da moldura do app (`features/auth/AuthScreen.tsx`, estilo em `auth.css`), em
`/entrar`, `/criar-conta` e `/esqueci-senha` (as abas trocam o endereço):

- **Login social:** "Continuar com Google" e "Continuar com Discord" ficam uma vez só, no alto do
  cartão e acima das abas, porque servem para entrar e para criar conta; as abas tratam só de
  e-mail e senha. Conta nova vai à tela "Conta criada" (`/boas-vindas`) ou, vinda de uma página,
  volta a ela com um cartão flutuante no canto (`AccountNotice`), que não desloca a página
  e só sai por ação da pessoa. O mesmo cartão avisa "Google ligado à sua conta" (ou Discord) quando
  o serviço foi ligado a uma conta que já existia com o mesmo e-mail, com um só botão, "Entendi".
- **Topo** de 64 px com a marca (link para o início) e "Continuar sem conta"; **rodapé** com
  créditos e o aviso legal da Riot.
- **Desktop:** duas colunas. À esquerda, contexto (13 px), título em Chakra Petch (40 px), frase e
  três pontos de valor com ícone de check neutro; abaixo, a vitrine com a escada de emblemas
  Ferro → Prata → Ouro → Diamante → Desafiante (`.surface.surface--rank.brackets`). À direita, o
  cartão (`.surface.surface--pad.brackets`) com abas Entrar/Criar conta (`role="tab"`, setas do
  teclado alternam), campos do formulário, botão primário na largura toda e, abaixo, a lembrança
  de que perfis e partidas seguem abertos, com o link "Continuar sem conta".
- **Celular (≤ 960 px):** título curto, cartão logo em seguida e a vitrine no fim; os pontos de
  valor saem. Sem rolagem horizontal em 360 px.
- **Código por e-mail:** depois do cadastro, o cartão troca para "Confirme seu e-mail" (mesmo
  layout, sem abas), com o campo de 6 dígitos (`inputMode="numeric"`, `one-time-code`), reenvio
  com contagem de 60 s e "Corrigir o e-mail". "Esqueci minha senha" usa o mesmo passo, com a
  senha nova e os mesmos requisitos. O foco acompanha o título a cada passo.
- **Login social:** em Entrar e Criar conta, acima do formulário, um botão secundário por
  provedor configurado (largura dividida igualmente) e o separador "ou com e-mail". Os logos são
  imagens da marca de cada serviço (`public/brand`), como os emblemas. Sem provedor, a tela mostra
  só o formulário.
- **Cadastro:** nome, e-mail, senha e confirmar senha; o mostrar/ocultar vale para os dois campos
  de senha. Senha com mostrar/ocultar (`aria-pressed`), requisitos conferidos enquanto a
  pessoa digita (check roxo e texto "atendido/pendente", nunca só cor) e, depois de criar, a
  confirmação "Conta criada" com o próximo passo: "Vincular conta Riot" (primário) ou "Agora não",
  que leva ao início; vinda de outra tela, "Voltar para onde eu estava" passa a ser o primário.
- **Exceção ao princípio 1, pedida pelo usuário (05/11/2026):** a vitrine usa emblemas de elo
  com o halo do card de elo fora do card de elo, como decoração da marca. Não mostra elo de
  ninguém nem dado fictício. Tudo é local (emblemas em `public/ranked-emblems`): a tela não faz
  requisição externa.

## Layout e responsivo

- Conteúdo com largura máxima de 1360 px e margem de 40 px (32 px até 1280; 16 px no celular).
- Painel: coluna principal (≈ 880) e lateral (≈ 456) com 24 px entre elas; 40 px entre blocos.
- Celular (≤ 700 px): uma coluna, na ordem de leitura do protótipo (métricas → partidas → card de
  elo → campeões). Sem rolagem horizontal em 360 px.

## Acessibilidade

- Texto ≥ 4,5:1 e borda de controle ≥ 3:1 em todas as superfícies (verificado no teste de
  tokens). Resultado e seleção nunca só pela cor: texto ("Vitória", "Derrota") ou traço junto.
- Alvos de toque ≥ 44 px; foco visível em tudo que é interativo; elementos decorativos com
  `aria-hidden`. O recorte chanfrado corta contornos; itens que encostam na borda da superfície
  usam contorno de foco interno.
- `prefers-reduced-motion` desliga transições.

## Polimento e movimento

Revisão com as skills better-ui e ui-ux-pro-max (09/11/2026), conferida em
`tests/e2e/ui-polish.spec.ts`:

- Controle visualmente menor que 44 px (mostrar senha, chip de decisão) ganha um
  `::after` transparente até 44 px. O `::after` parte de dentro da borda: com borda de 1 px, o
  recuo é 1 px maior.
- Ao clicar, botões, abas segmentadas, busca e chips encolhem para `scale: 0.96`
  em 150 ms (`cubic-bezier(0.2, 0, 0, 1)`). Só `scale` tem transição; cores mudam na hora
  (nenhum elemento transiciona cor, fundo, borda ou sombra). Movimento reduzido desliga a escala.
- Hover só em ponteiro que tem hover (13/12/2026): `:hover` visual novo fica dentro de
  `@media (hover: hover)`, porque no toque ele gruda depois do toque e parece seleção. Já seguem a
  regra os botões, o `.segmented`, o `.arrow-link`, as abas de estudo, o menu, o Diário e Minha
  evolução. Outras telas ainda têm `:hover` solto, a migrar quando forem mexidas.
- Ícones de 24 unidades usam traço 1.8.
- Imagens de item recebem o mesmo contorno de 1 px do retrato (`--portrait-outline`).
- Cartão flutuante entra em 0,28 s (12 px) e sai em 0,2 s (8 px), ambos `ease-out`.
- Troca de conteúdo na mesma tela (campeão, patch, etapa, momento da decisão): o conteúdo anterior
  fica na tela e o novo entra direto, sem animar o texto. Só uma espera acima de 250 ms
  (`useSlowWait`, atributo `data-waiting`) esmaece o anterior para 0,6 (o novo volta a 1 em 200 ms).
  A seleção (retrato, ponto da faixa de momentos) marca o escolhido já no clique. Trocar de momento
  na decisão não remonta a tela nem volta ao topo.
- Na decisão, o conteúdo troca seco de propósito: uma interrupção entre dois momentos esconde o que
  mudou. O movimento fica onde tem significado: o marcador da faixa desliza do momento anterior para
  o novo (220 ms, só `transform`, largura zero em `cqw` para não alargar a página) e os itens que
  entraram no inventário brilham em dourado (`--glow-gold`, 1,4 s, só opacidade, terminando num
  contorno discreto). A diferença também vai em texto ("Em relação a 10:31: a mais …; a menos …"),
  para não depender da cor. A splash anterior fica até a nova carregar, que entra por cima em fade.
  Entrada de imagem que depende de `onLoad` usa `@keyframes`, não transição: com a imagem em cache,
  o load chega antes do primeiro desenho em `loading` e a transição não roda.
- Exceção à troca seca (06/12/2026): o que chega depois, dentro da análise, entra com movimento.
  - A primeira análise e a explicação do modelo ("Por que esta recomendação?") têm um esqueleto
    com o formato dos cartões e dos três blocos (ossos `--nline`, pulso de 1,6 s). A resposta
    ocupa o lugar reservado e não empurra o resto da tela.
  - Cartões e blocos sobem 8 px com fade (280 ms, `cubic-bezier(0.2, 0, 0, 1)`, 40 ms entre um e
    outro). As barras de "partidas parecidas" crescem da esquerda com `scaleX`. Tudo só com
    `opacity` e `transform`.
  - Ao trocar de objetivo, a explicação anterior fica (esmaecida depois de 250 ms) até a nova
    chegar. Os cartões têm chave pelo item, então só anima um item que não estava na lista.
  - Com `prefers-reduced-motion`, nada sobe, cresce ou pulsa. Testes:
    `tests/e2e/late-explanation.spec.ts`.

## Desafio da decisão

Revisão de 06/12/2026 com a skill ui-ux-pro-max (`features/study/StudyPanel.tsx`, estilos em
`review.css`, testes em `tests/e2e/study.spec.ts`):

- A decisão abre no desafio. Cartões de modo na ordem do aprendizado (Praticar, depois
  Analisar) e o atalho "Pular para a análise".
- Etapas 1 Objetivo → 2 Escolha → 3 Veredito → 4 Aprender (`aria-current="step"`). No
  celular só a etapa atual mostra o nome.
- Objetivo em mini abas (pílulas de 44 px com `aria-pressed`). Elas travam enquanto o
  desafio está aberto; depois do veredito, outra aba começa um desafio novo.
- Itens em cartões grandes, com o rádio cobrindo o cartão inteiro. Dois por linha a partir
  de 360 px; foco visível pelo `:has(:focus-visible)`.
- Veredito com ícone, título e porquê em números reais. Selos com texto, não só cor:
  Melhor (dourado), Boa (roxo), Serve menos aqui (esmaecido). XP em pílulas e medalha que
  entra com escala. Cartões e veredito sobem 8 px com fade; `prefers-reduced-motion`
  desliga tudo.
- Escolha guiada (06/12/2026), em sequência:
  - os cartões, com "Não sei" como mais um cartão tracejado do mesmo grupo de rádios;
  - "Em dúvida? Abra uma pista" logo abaixo, e as pistas abrem ali;
  - "Por que {item}?", que só aparece depois de escolher um item, diz para que serve (volta
    no veredito para comparar) e traz um exemplo;
  - "Confirmar escolha" com a dica do que falta.
  O texto escrito aparece no veredito como "Seu raciocínio". O campo usa os tokens: fundo n0,
  borda nline2 e anel de foco `--accent-ring`.
- Continue aprendendo em modal (06/12/2026, `LearnHub.tsx`). Depois do veredito, o desafio não
  repete a comparação inteira: os cartões já dizem nota, chance e atributos. O botão "Continuar
  aprendendo" revela (na primeira vez) e abre um `<dialog>` nativo, que prende o foco, fecha com
  Esc, no fundo ou no X, e devolve o foco ao botão. Ele é centrado no desktop (até 46rem e 86dvh,
  com rolagem só no corpo) e vira folha que sobe de baixo no celular (até 600 px, com alça e
  área segura). Fundo `--hero-scrim-heavy` com desfoque e animação curta, desligada com
  movimento reduzido. As abas seguem o padrão WAI-ARIA, com setas e Home/End:
  - Entender a resposta: a linha "Na partida, a compra foi X. Não é um gabarito", o compromisso
    do objetivo e o porquê da melhor opção (ou a explicação do late game), com a avaliação de
    revisor num `details` no fim;
  - Refletir (+15 XP, marca "Feita"): a pergunta em destaque, começos de frase em chips e o
    cartão de sucesso com o XP. Fechar só esconde o modal, e o rascunho continua.
  "Ver a análise completa" é um link discreto ao lado e leva ao modo Analisar decisão, onde
  ficam a comparação e o cenário de ouro (`ScenarioExplorer.tsx`), que saiu do desafio.
  Referências: a tela de fim de lição do Duolingo (XP e próximo passo), as folhas de baixo do
  Material 3 e os começos de frase dos estudos de reflexão com andaime.
- Pistas visuais (06/12/2026, `PracticeHints.tsx`), sem parágrafo:
  - Pista 1: retratos dos inimigos com nome, barra Mágico × Físico com as porcentagens
    escritas, e chips de traços (cura, tanques, controles fortes, assassinos).
  - Pista 2: um mini cartão por item, com ícone, "faltam X de ouro" e uma barra de ouro
    relativa ao mais caro, mais chips de atributo (ícone + valor + nome).
  - Cores por tipo nos tokens `--stat-magic/physical/defense/utility` (com `-tint`), sempre
    com o nome ao lado.
  - No desktop os itens ficam lado a lado; no celular, um por linha, sem moldura dupla, para
    caberem dois chips por linha em 360 px.

## Botão Voltar (13/12/2026)

- Todo "Voltar" do site usa `BackLink` (`shared/ui/BackLink.tsx`), no lugar do link sublinhado com
  "←": o botão secundário em versão discreta (`.button--back`), com a seta à esquerda, texto de
  .875rem em cinza que clareia no hover e a seta recuando 2 px (só com ponteiro que tem hover e
  movimento liberado). Usado no topo da partida (Voltar ao Histórico, ao Painel, a Campeões ou,
  sem origem, ao início), no topo da compra (Voltar às decisões da partida), em "Página não
  encontrada", no fim da importação, nos erros da decisão e depois de apagar uma partida.
- Os links de ajuda do formulário de conta ("Esqueci minha senha", "Voltar para entrar")
  continuam como texto: são atalhos do formulário, não navegação de página.
- A origem da partida (Histórico, Painel, Campeões) vai junto nos links para a compra, na faixa de
  momentos, e volta pelo "Voltar às decisões da partida", que abre a partida na versão do
  Histórico (`matches/origin.ts`). Assim o Voltar da partida não vira "Voltar ao início" depois de
  passar por uma compra; só a partida aberta sem origem (importação, link direto) volta ao início.
- Partida aberta pelo perfil de outro jogador volta a esse perfil ("Voltar ao perfil de Nome"),
  nunca ao Histórico da conta (que pede login), e o menu não marca o Histórico nela.

## Assistente: a rolagem segue o ponteiro (13/12/2026)

- Com o mouse sobre o assistente, a roda rola a conversa (por código, para o navegador não prender
  o gesto nela) e a página fica parada (`html.scroll-held`); fora dele, a página rola normalmente.
  Antes, um gesto começado na página seguia rolando a página ao entrar no painel, e o inverso.
  Roda do mouse desliza até o alvo; touchpad e movimento reduzido rolam direto; Ctrl+roda segue
  sendo zoom.

## Troca de momento na página da compra (13/12/2026)

- Ao trocar de compra pela faixa, a decisão anterior fica na tela até a nova chegar. Então o
  horário do título e do quadro "Momento" conta até o novo em 600 ms (`GameClock.tsx`): sobe ao
  avançar na partida e desce ao voltar, com números tabulares. O nome acessível do título já traz
  o horário final.
- O conteúdo abaixo da faixa (`.decision-stage`) entra deslizando 12 px no sentido do tempo, com
  fade e 4 px de blur, em 300 ms com `cubic-bezier(0.2, 0, 0, 1)`, sem remontar nada. Com
  movimento reduzido, o relógio troca direto e o conteúdo só aparece em fade de 200 ms.
- A comparação da revisão é buscada uma vez por partida e participante e serve a todas as compras,
  então não pisca ao trocar.
- Saíram da página: o rastro "Da Riot até esta análise" e as notas de regras herdadas que não
  bloqueiam a análise. Só fica a nota curta de "Análise bloqueada" quando as regras herdadas
  impedem a análise.

## Compra sem análise (11/12/2026)

- O chip da compra no trajeto diz "Sem análise" (não "Bloqueada"): a compra continua aberta.
- A página da compra sem análise abre com a comparação da revisão (`PurchaseComparison.tsx`):
  título "Como outros jogadores de <campeão> (<rota>) compraram o Nº item", o rótulo da revisão
  (Comum, Alternativa, Incomum) no `.review-chip`, a frase "x% de y jogadores, a mais comum" e
  barras das três compras mais comuns, com a da pessoa em roxo (quarta linha se estiver fora
  delas); embaixo, "não se foi certa" e o link para a aba Revisão. Enquanto carrega, a moldura
  guarda a altura; sem comparação pronta, o cartão não aparece. O aviso de cobertura (a trilha
  do 1º ao 6º item) vem logo depois.

## Diário (06/12/2026; reformulado em 13/12/2026)

- `features/journal/`, estilos em `journal.css`. Topo com uma frase e "Como funciona" recolhido
  (`.how-to-read`, agora em `arena.css`).
- Abas (`learn-tabs`): ícone, rótulo e selo centrados, com o selo colado ao rótulo. No celular, o
  ícone e o selo ficam na linha de cima e o rótulo embaixo. Uma aba já aberta continua montada
  (escondida) ao trocar, então voltar a ela não recarrega nem pisca o esqueleto.
- Revisitas vencidas aparecem num aviso no topo das Entradas: borda esquerda em ouro, a contagem,
  "+5 XP" e o botão "Revisitar".
- Barra de ferramentas sem caixa:
  - busca e "Mais filtros" (só ícone no celular, com o rótulo no nome acessível);
  - a nota num `.segmented` sempre à vista;
  - campeão, objetivo, tema e período dentro de "Mais filtros";
  - os filtros ativos viram fichas roxas que se removem com um toque.
- Linha da lista: contagem ("N de M entradas" quando há filtro), "Limpar filtros (n)" e o menu
  "Exportar" (Markdown, imprimir ou PDF). "Apagar o diário" fica no fim da página, longe das ações
  do dia a dia.
- Entradas agrupadas por semana ("Esta semana", "Semana passada", depois "16–22 nov").
- Cartão da entrada (`.surface`):
  - retrato, campeão e minuto, data e objetivo, e "contra" seguido dos inimigos;
  - a faixa do veredito em `n0`, com ícones de 40 px: sua escolha → melhor opção;
  - a nota como texto com ícone e cor, sem pílula com borda (Melhor em verde, Boa em roxo,
    Serve menos em ouro, Não sei neutro), na linha do nome do item e alinhada pela base do texto;
    em nome longo, quebra inteira para baixo, sem recuo. Escolha "Não sei" não repete a nota;
  - o contexto numa linha neutra;
  - antes e depois lado a lado; texto acima de 280 caracteres aparece em 4 linhas com "Ler tudo";
  - só a nota mais recente à vista, com "Ver as N notas" para o resto;
  - entrada sem reflexão convida a acrescentar uma nota.
- Rodapé do cartão: "Acrescentar nota" e "Abrir a decisão" como botões secundários pequenos, mais
  o menu ⋯ com "Ver a partida" e "Apagar entrada". A partida aberta por ali volta ao Diário.
- Revisitar:
  - um cartão por vez, com o progresso do dia ("X de Y hoje");
  - "Mantenho" ou "Mudei de ideia" como opções grandes (48 px), com a escala do clique e sem
    transição de cor;
  - o selo "+5 XP" usa a tinta do próprio botão;
  - sem nada vencido, leva às Entradas.
- Padrões (refeita em 13/12/2026, menos texto e mais gráfico):
  - faixa de cima: "Sua média" com um anel (arco `--accent-strong` sobre `--nline`) e o percentual
    no meio, ao lado de "Achou a melhor opção · em N de M desafios". "Sua média" é o nome usado
    em toda a aba (cartões e gráfico). Ao lado ficam os destaques (lado a lado acima de 960 px,
    empilhados abaixo);
  - destaques sob um título por sentido, com a seta do `GameIcon` num círculo tingido
    (`--loss-tint`/`--win-tint`): "Onde você acerta menos" e "Onde você acerta mais";
  - cada cartão se lê sozinho:
    - o contexto como situação de jogo ("Jogando de Yuumi", "Contra muito controle", "No fim de
      jogo (30+ min)", "Com objetivo de sobrevivência");
    - duas barras na mesma escala de 0 a 100%: o nome do contexto ("Yuumi", "Muito controle")
      na cor do sentido e "Sua média" neutra. Os rótulos dividem a coluna (subgrid), então as
      barras começam juntas. "Aqui" foi testado e não se entendia;
    - "Acertou N de M desafios";
    - sem "pts" nem rótulo de dimensão (testado: confundia). A frase longa do servidor só
      aparece se o grupo do destaque faltar;
  - "Comparado com a sua média": uma dimensão por vez (`.segmented` Tema, Objetivo, Campeão), da
    maior taxa para a menor. A barra sai da linha da média para a direita (verde) ou a esquerda
    (vermelho), com o eixo "← acerta menos · sua média N% · acerta mais →". Até 4 pontos da
    média vira um ponto neutro. A mesma escala vale para as três dimensões (mínimo de 20
    pontos). Até 52rem de largura;
  - "Por mês" só aparece com pelo menos dois meses com desafio e começa no primeiro deles;
  - as ressalvas (não é nota nem estimativa de habilidade, comparação com a média, corte de 15
    pontos, mínimo por grupo) ficam em "Como ler estes números", no fim da aba;
  - abaixo do mínimo, um botão leva ao Histórico.
- Apagar pede confirmação num `<dialog>` com o foco no Cancelar e diz que o XP fica.
- Impressão: só as entradas, com o texto inteiro e todas as notas, em tinta e papel dos tokens
  `--print-ink`, `--print-paper` e `--print-line`.
- Topo: com seis áreas (conta administradora), as abas ficam sem ícone de 961 a 1400 px, para caber
  numa linha.

## Menu de ações (13/12/2026)

- `shared/ui/Menu.tsx` e `menu.css`. O gatilho é um `.button--secondary` (40 px; só ícone com
  `iconOnly` e o rótulo no nome acessível).
- A lista flutua em `n2` com borda `nline2`, `--shadow-float` e itens de 44 px; o item perigoso
  fica em `--loss`.
- Entra em 150 ms (opacidade e 4 px; só opacidade com movimento reduzido) e sai na hora.
- Teclado: abre com o foco no primeiro item; setas, Home e End navegam; Esc fecha e devolve o foco
  ao gatilho; Tab ou um toque fora também fecham.
- Dentro de uma `.surface` o menu abre para cima (`placement="up"`), porque o `clip-path` do
  chanfro recorta o que passa da borda de baixo.

## Minha evolução (13/12/2026)

- `features/study/MyEvolutionPage.tsx`, estilos em `study.css` e `gamification.css`.
- Ordem da tela:
  1. Faixa de três células: nível (com "Faltam N XP para o nível X"), sequência e a próxima
     conquista (a bloqueada mais perto de sair).
  2. Atividade: calendário das últimas 12 semanas, com um quadrado por dia e as semanas em
     colunas, segunda em cima.
  3. Missões e conquistas lado a lado (empilhadas abaixo de 960 px).
- Por que calendário e não barras por semana: as metas são em dias (sequência, três dias
  seguidos, semana completa). As barras escondiam os dias e sumiam com as semanas vazias.
- Detalhes do calendário:
  - a cor do quadrado vai de `n2` a `--accent` em cinco níveis (0, 1, 2–3, 4–6, 7+ tentativas,
    misturando `--accent-strong` com `n2`);
  - um ponto claro com halo escuro marca o dia com reflexão;
  - hoje tem contorno e os dias futuros só a borda;
  - meses em cima e seg/qua/sex à esquerda;
  - o tamanho do quadrado acompanha a largura (container query, até 24 px);
  - a grade é só visual: o leitor de tela recebe a lista das semanas com estudo.
- Ao lado do calendário: dias com estudo, tentativas e reflexões da janela, mais "Desde o início".
  "Como contamos" explica decisões estudadas, tentativas e reflexões.
- Missões em linhas na mesma superfície, sem caixa dentro de caixa (só em `.evolution-missions`;
  o Histórico mantém as caixas).
- Conquistas em fichas compactas, as desbloqueadas primeiro e em ouro.
- Sem estudo na janela: "Sem estudo nas últimas 12 semanas" e um botão para o Histórico.

## Barra de rolagem (06/12/2026)

Fina (10 px), trilho transparente e alça em pílula, sem setas. A alça usa `--scrollbar-thumb` (nline2), passa a `--scrollbar-thumb-hover` (nline-strong) no hover e a `--scrollbar-thumb-active` (roxo) ao arrastar. Chromium e Safari usam as pseudo-classes `::-webkit-scrollbar`; o Firefox usa `scrollbar-width: thin` e `scrollbar-color`, só quando as pseudo-classes não existem, porque as duas juntas anulam as do Chromium.

## Ativos

- Retratos e ícones de invocador: Data Dragon da Riot, na versão do catálogo.
- Splash arts do início: Data Dragon (`cdn/img/champion/splash`, sem versão). Só skins cujo
  endereço responde; as mais recentes ainda não estão lá.
- Emblemas de elo: pacote oficial "Ranked Emblems Latest" (`frontend/public/ranked-emblems/`).
- O rodapé mantém os créditos e o aviso de que o RiftLab não é endossado pela Riot Games.
- Marca: o cristal fendido (escolhido em 27/11/2026), com facetas roxas e costura dourada.
  - No topo: `shared/ui/BrandMark.tsx`, com cores nos tokens `--brand-*`.
  - Ícones da aba: `public/favicon.svg`, `public/favicon.ico` (16, 32 e 48 px) e
    `public/apple-touch-icon.png` (180 px, sobre o fundo `n0`).
  - É provisória: as outras opções ficaram guardadas para uma troca futura.

## Ao criar ou mudar uma tela

1. Montar com `.page-head`, `.surface`, `.section-head` e as linhas acima antes de criar classe nova.
2. Cor nova só como token em `tokens.css`, com papel definido e contraste coberto pelo teste.
3. Conferir 360, 1280 e 1440 px contra o protótipo (espaçamento, hierarquia, cores por papel).
