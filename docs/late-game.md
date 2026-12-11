# Late game: compromisso, contexto situacional e explicação com fontes

Este documento descreve como o RiftLab analisa as compras do 3º ao 6º item principal de
qualquer campeão (botas fora da contagem) e como a explicação se apoia em fatos recuperados.

## 1. O momento certo da decisão (compromisso)

O evento `ITEM_PURCHASED` do item completo chega depois da escolha. No corpus 16.19 (16.127
decisões de 1º/2º item de atiradores), no instante em que o item ficava pronto:

| Medida | Valor |
|---|---|
| O item comprado usava componente já possuído | 99,5% |
| Parte do preço já paga em componentes (mediana) | 68% |
| Nenhum outro item aproveitava o ouro já pago | 52,1% |

Analisar esse instante premia "terminar o que começou". Por isso, a partir do 2º item principal,
a decisão é analisada na **âncora de compromisso**: a primeira compra depois do item principal
anterior (`decisions/commitment.py`, `decisions/anchoring.py`, seleção `decision_selection_v3`, hoje v4).
Inventário, orçamento, nível, features e recorte vêm da âncora; o 1º item não tem item anterior
e continua no instante da compra. Depois da revelação no modo Estudo, a compra é classificada
(`FORCED`, `SHARED` ou `OPEN`) e a tela diz quando o caminho começou e quanto já estava pago.
O motor `RULES` deixou de bonificar componentes possuídos (`configs/ranking/rules-v2.yaml`).

## 2. Qualquer campeão: recorte v4 e inventário tolerado

`configs/scope.yaml` v4 (`lateScope.fromOrdinal: 3`): do 3º item principal em diante campeão e
rota não restringem. A reconstrução marca o estado inteiro como incerto ao primeiro evento sem
explicação; no meio, quase sempre botas melhoradas pela missão de rota, e no suporte, Sentinelas
de Controle e a cadeia do item de suporte. `decisions/tolerance.py` tolera a incerteza só quando
todos os motivos são de botas, consumíveis, trinket ou itens concedidos (nenhum deles entra em
receita de item principal) e conta a cadeia do item de suporte pela linhagem.

Validação contra os itens finais oficiais (corpus 16.19 inteiro, 106.620 participantes):
divergência de itens principais de 3,1% sem incerteza, 4,7% com incerteza só tolerável e 11,6%
com incerteza que importa. A tolerância custa 1,6 ponto e recupera meio e suporte.

## 3. Contexto situacional e modelo

`ml/situation.py` calcula, só com o que aconteceu antes da âncora e o jogador vê no jogo: itens
completos dos inimigos e aliados com atributos e mecânicas (`profiles/domain.py`, a partir do
bloco `<stats>` e das descrições do Data Dragon), perfil dos campeões (cura, escudo, controle de
grupo, alcance, dano mágico/físico), placar, quem matou o jogador, objetivos e ouro.

`ml/late_model.py`:
- **Padrão**: frequência do item como k-ésimo item principal, com encolhimento do campeão para a
  rota e da rota para o geral, renormalizada nos candidatos legais.
- **Modelo contextual**: CatBoost com softmax por decisão nos 30 candidatos mais plausíveis, com
  o log do padrão como feature e features de confronto (antecura × curadores, penetração ×
  armadura inimiga, estase × assassinos, etc.). Pesos maiores para o 5º e o 6º item.
- **Lift** = log P(contexto) − log P(padrão). A tela mostra o padrão, a escolha da partida e até
  dois desvios (lift ≥ log 1,5 e probabilidade ≥ 5%), cada um com gatilhos tirados das
  contribuições SHAP e escritos com os números reais (`ranking/late_engine.py`).
- Um gatilho só vira frase se o item tem a propriedade que ela cita. Isso é conferido pelo valor
  da feature de casamento (`m_*`) do candidato: ela precisa ser maior que zero e, numa frase
  sobre o próprio item, maior que a do item de referência. Uma frase de contexto que aponta para
  uma defesa ou penetração (mortes por dano mágico, armadura ou RM inimiga, cura inimiga) só
  aparece para itens que tenham essa defesa ou penetração. Em árvores, o SHAP de uma feature pode
  ser positivo com valor 0, por interação com as outras features. Na auditoria das 45 decisões
  de late game do 16.22 (01/12/2026), 103 de 276 frases atribuíam ao item uma propriedade que ele
  não tem (por exemplo, "Tormento de Liandry dá Armadura"), e 66 citavam um contexto sem relação
  com o item. Depois da correção, 182 frases, nenhuma nesses dois casos.

Dados: `cc late build-rows` (corpus bruto, sem banco) gerou 109.425 decisões do 16.19: 63.490 /
31.326 / 11.935 / 2.674 do 3º ao 6º item; topo 21.318, selva 25.492, meio 22.562, atirador
30.849, suporte 9.203.

## 4. Avaliação (o que não é óbvio)

`ml/late_eval.py` mede por fatia: ordem do item, tipo da compra e **desvio** (alvo ≠ 1º do
padrão). A marca da tela ("mais comprado nesta situação") é medida como afirmação: taxa
observada dos desvios mostrados contra a esperada pelo padrão. IC 95% por bootstrap de partidas. O gate foi
registrado antes de qualquer métrica (log-perda geral, acerto@3 nos desvios e 5º+ item) e o teste
é lido uma vez por `cc late evaluate-test`; sem aprovação, o produto serve só o padrão
(`LATE_PRIOR`).

O modelo do 16.23 passou nas três regras do gate no teste único (`LATE_CONTEXT`):

| Fatia | Acerto@3 (padrão → modelo) |
|---|---|
| Todas as decisões | 68,7% → 73,6% |
| Desvios | 49,8% → 58,0% |
| 5º/6º item | 59,0% → 64,2% |

A log-perda caiu de 2,13 para 1,93. Os números completos e os resultados secundários estão em
`docs/results.md` §9.6.

### Vantagem ajustada pelo estado (pesquisa)

Para saber se o item situacional "faz vencer mais", a vantagem de cada decisão foi medida como
resultado − chance de vitória do time no instante da âncora (modelo de chance de vitória já
aprovado), em treino + validação do 16.19 (93.164 decisões, IC 95% por partida). Diferença entre
quem comprou e quem não comprou o tipo de item com o gatilho presente:

| Item | Gatilho | Diferença |
|---|---|---|
| Antecura | inimigos com cura | −1,4 p.p. (−2,7 a −0,1) |
| Penetração de armadura | inimigos com 150+ de armadura | −3,8 p.p. (−6,6 a −1,3) |
| Resistência mágica | dano inimigo ≥ 60% mágico | +2,0 p.p. (−1,6 a +5,4) |
| Armadura | dano inimigo ≤ 40% mágico | +0,8 p.p. (−0,5 a +2,1) |
| Estase | assassinos ou mortes para assassino | +0,1 p.p. (−0,9 a +1,2) |

Nenhum tipo de item mostrou vantagem positiva com o intervalo acima de zero, e antecura e
penetração ficaram negativas. É dado observacional: quem compra antecura ou penetração costuma
estar perdendo para curadores e tanques de um jeito que a chance de vitória do minuto não capta.
Por isso o desvio é apresentado como descrição (o que jogadores compram nessa situação), nunca
como garantia de vitória, e a vantagem não entra no ranking.

## 5. Explicação com fontes (RAG)

`knowledge/` monta três fontes por patch: trechos em português de itens e habilidades (Data
Dragon pt_BR, `configs/late/<patch>/knowledge.json`), cartões curados com gatilho verificável
(`configs/knowledge/cards-v1.yaml`) e agregados de situações parecidas tirados do treino, só com
amostra mínima (`cases.json`). Na análise a recuperação é estruturada (ids dos itens, gatilhos,
campeões inimigos); BM25 entra só para pergunta livre.

`POST /api/v1/analyses/{id}/explanation` devolve até 4 frases, cada uma com a fonte, e os fatos
usados. Desde a `explanation_v3` (01/12/2026), a regra é **fatos primeiro**:

- **Sem pergunta:** a resposta é a determinística, montada dos fatos (resumo, gatilhos, um cartão e
  uma situação parecida, sem repetir frase). É instantânea, e a tela a mostra sozinha.
- **Com pergunta livre e `RIFTLAB_EXPLAINER=local_model`:** o processo local do interpretador
  (rota `/explain`, modelo base instruído, adaptador desligado) recebe os fatos numerados (`F1`,
  `F2`…) e só **escolhe** os que respondem, em JSON restrito a até 4 rótulos
  (`{"fatos":["F2","F5"]}`, no máximo 48 tokens). O texto mostrado é sempre o do próprio fato,
  então nada é inventado; o status é `SELECTED`.
- **Sem fato que responda, sem modelo ou com tempo esgotado:** volta a resposta determinística, com
  o motivo em `reasonCodes` (`QUESTION_NOT_COVERED`, `MODEL_DISABLED`, `TIMEOUT`).

A explicação nunca muda legalidade, preço ou ordem.

Por que mudou: na v2 o modelo de 1,5B redigia as frases e um validador léxico descartava as sem
apoio nos fatos. Numa série de 8 decisões na CPU do notebook (i3-7020U), só 10 de 24 frases
passaram, algumas com português truncado, e cada resposta levou 37 s em média. Na v3, as perguntas
de teste foram respondidas em 26–28 s na mesma CPU (o tempo é quase todo a leitura dos fatos).

## 5.1 Objetivo do jogador no late game

O bônus por tags do Data Dragon (`configs/ranking/objective-v1.yaml`) só reordenava os 3–4 itens
mostrados: no teste do 16.23, "dano" mudava o 1º item em 1,6% das decisões e "sobrevivência" em
2,7%. Desde 01/12/2026 (`late_candidates`, `objective_pick`), o objetivo também escolhe, entre
**todos** os candidatos plausíveis (P ≥ 5%), o item que mais casa com ele pelos atributos reais:

- **Dano:** do tipo do campeão (Poder de Habilidade e penetração mágica, ou Dano de Ataque, crítico,
  velocidade de ataque, letalidade e penetração de armadura). O tipo vem do que o próprio campeão
  compra, não das notas do Data Dragon, erradas para Qiyana e Locke. Desde 06/12/2026 conta a soma
  das compras dele em todas as etapas (`champion_purchases`, mínimo de 20): o padrão de uma etapa
  é suavizado com a rota e o geral, e no topo a Hexoplaca deixava o Mordekaiser MISTO (que compra
  74 itens de Poder de Habilidade contra 25 de Dano de Ataque) e dava a ela o objetivo Dano. No
  16.23: 85 campeões AP, 76 AD, 9 mistos (Kai'Sa e Jax, por exemplo) e 1 com pouca compra, que
  continua usando o padrão da etapa.
- **Sobrevivência:** armadura ou resistência mágica conforme o dano inimigo, mais vida.
- **Utilidade:** aceleração de habilidade, mana, velocidade de movimento e poder de cura e escudo.

Só entram itens fortes no objetivo: encaixe de pelo menos metade do melhor e um mínimo absoluto
(≈ 45 de Poder de Habilidade). O item vem marcado (`isObjectivePick`), com a frase "Para o seu
objetivo (…)" e os atributos que o justificam, e é acrescentado à lista quando está fora do top 3.
No teste do 16.23: com "dano", traz um item novo à tela em 4,0% das decisões e marca um já mostrado
em 90,7% (sem item forte em 5,3%); com "sobrevivência", 9,0% / 57,9% / 33,2%; com "utilidade",
16,9% / 52,6% / 30,5%. Nenhuma sugestão de dano contrariou o tipo do campeão. Medição em
`.private/scripts/medir-objetivo-late.py`.

## 5.2 Confiança honesta e etapas servidas pelo padrão (07/12/2026)

Auditoria de 01/12/2026, M3 e M4 (`confidence` e `priorOrdinals` em `late_engine`):

- **Confiança.** A probabilidade do 1º item é calibrada no teste (P 0,2–0,3 acertou 24,6%; 0,5–0,6,
  52,4%), então ela mesma diz quando o modelo está em dúvida. O bloco `late.confidence` traz o nível
  pela ordem do próprio modelo, antes do reordenamento pelo objetivo:
  - `SPLIT`: dois ou três itens a menos de 5 p.p. do 1º, todos em `itemIds`;
  - `LOW`: sem empate, mas o 1º tem menos de 30%;
  - `CLEAR`: os demais casos.

  A comparação mostra uma linha antes dos cartões: "O modelo está dividido entre X e Y" ou
  "Nenhuma opção se destaca". Na validação do 16.23 (4.903 decisões, sem tocar no teste):

  | Nível | Decisões | Acerto do 1º | Alvo entre os itens marcados |
  | --- | ---: | ---: | ---: |
  | `CLEAR` | 74,8% | 52,0% | 52,0% |
  | `SPLIT` | 17,0% | 26,6% | 54,6% |
  | `LOW` | 8,2% | 22,4% | 22,4% |

  No `SPLIT`, o 1º sozinho acerta só 1 em 4, mas os empatados juntos acertam mais da metade.

- **Etapas pelo padrão.** Na publicação (`cc late publish`), as ordens de item em que o acerto@3 do
  modelo ficou mais de 1 p.p. abaixo do padrão no teste único vão para `priorOrdinals` no metadado.
  Nessas etapas, a análise serve o padrão (motor `LATE_PRIOR`, `contextUsed: false`,
  `priorReason: ORDINAL_BELOW_PRIOR`, código `LATE_ORDINAL_PRIOR`), sem desvios nem frases de
  contexto. No `late-16.23-v3`, foi só o 6º item: 60,0% do padrão contra 56,7% do modelo, em 60
  decisões. É cautela, não prova; um teste maior reavalia. O teste novo do v4 reavaliou: com
  295 decisões no 6º item, o v4 ficou 10,5 p.p. acima do padrão, e a lista ficou vazia (seção
  5.3).

## 5.3 Treino v4: dano observado, caminho de build e teste novo (07/12/2026)

Itens T1, T3, T4 e T6 da auditoria de 01/12. Cada um é opcional no artefato: o v3 publicado
continua lendo e servindo exatamente como antes.

- **Dano observado por campeão (T1).** As notas editoriais do Data Dragon erram feio em alguns
  campeões. Qiyana tem nota 1,00 de dano mágico e compra 0,2% de atributos mágicos; Locke tem
  0,25 e compra 99%. `cc late champion-damage` calcula a fração mágica de cada campeão pelo que
  ele compra:
  - só as divisões pedidas (padrão: treino);
  - cada build conta uma vez;
  - campeão com menos de 20 compras de dano fica com a nota editorial.

  A tabela (`champion-damage.json`) vai com o artefato e entra na fração de dano do time
  inimigo, no modelo e nas frases, só quando o `metadata.json` declara `championDamage`. A
  montagem das linhas usa a mesma tabela (`build-rows --champion-damage`).
- **Caminho de build (T3).** Com `train --path-features`, o padrão também conta o alvo por
  (campeão, item já feito) e por (rota, item já feito), só do treino. Isso vira três features por
  candidato:
  - `path_log`: a probabilidade pelo caminho;
  - `path_lift`: a diferença dela para o padrão;
  - `path_support`: quantas compras do campeão sustentam a estimativa.

  A análise manda os itens principais já feitos (`ownedMainItemIds`), contados como no treino.
- **Perda (T4).** `train --loss QuerySoftMax,YetiRank` treina as duas e escolhe pela QuerySoftMax
  da validação, que é a probabilidade mostrada na tela. `--od-wait` controla a parada. Os
  relatórios ganham o NDCG@3.
- **Teste novo (T6).**
  - `build-rows --test-as-train` passa a treino o teste já aberto.
  - `evaluate-test --decisions-output` grava o resultado de cada decisão.
  - `cc late compare` pareia dois modelos nas mesmas decisões, com IC por bootstrap de partida.
  - `late_gate.decide_promotion` decide se o candidato substitui o publicado: gate aprovado,
    log-perda menor e acerto@3 no máximo 0,5 p.p. abaixo.

### Resultado: `late-16.23-v4` publicado (07/12/2026)

O treino rodou no Colab (GPU T4). A YetiRank venceu na validação do 16.23: QuerySoftMax 1,628
contra 1,649. Ela usou 3.998 das 4.000 árvores, então a parada não chegou a agir. O teste novo
(2.483 partidas que nenhum treino viu) foi aberto uma vez só para os dois modelos. Das 23.840
decisões, 23.661 têm candidatos; as 179 restantes, quase todas no 6º item com alvo fora do
conjunto legal, não entram em nenhum dos dois.

| Teste novo | Decisões | Acerto@3 padrão | Acerto@3 v3 | Acerto@3 v4 | Log-perda v3 | Log-perda v4 |
|---|---|---|---|---|---|---|
| Todas | 23.661 | 69,8% | 74,4% | 76,2% | 1,917 | 1,848 |
| 3º item | 14.892 | 71,7% | 76,1% | 77,2% | 1,793 | 1,770 |
| 4º item | 6.446 | 69,6% | 73,7% | 76,2% | 1,968 | 1,870 |
| 5º item | 2.028 | 58,1% | 65,5% | 70,5% | 2,548 | 2,276 |
| 6º item | 295 | 57,0% | 62,4% | 67,5% | 2,728 | 2,383 |

- **v4 − v3, pareado, IC 95% por partida.** Acerto@3 +1,8 p.p. [+1,4; +2,3] e log-perda −0,069
  [−0,079; −0,059]. No 5º item em diante, +5,0 p.p. [+3,7; +6,3].
- **Promoção.** O gate do v4 passou (G1–G3, frase de desvio forte), e P2 e P3 também.
- **Etapas pelo padrão (M4).** Nenhuma: o v4 supera o padrão em todas as ordens, inclusive no
  6º item, e `priorOrdinals` ficou vazio.
- **Desvio declarado.** O passo final do Colab (`compare`) parou porque `evaluate-test
  --decisions-output` gravava `targetTimestampMs` vazio. Três jogadores compraram o mesmo item
  duas vezes na mesma ordem, e as chaves colidiram. As decisões saem na ordem das linhas do
  teste, então o horário foi recuperado alinhando as duas listas às linhas, sem reabrir o teste
  nem recalcular nenhuma métrica. A meta passou a levar o horário, e há um teste para o caso.

## 6. Elo alto

`cc collect apex` coleta partidas Solo/Duo do patch vigente a partir da escada pública de
Desafiante, Grão-Mestre e Mestre do BR1 (PUUID só em memória; manifesto só com ids de partida e
divisão). Com essas partidas, `cc late build-rows` e `cc late train` produzem a referência de elo
alto do patch.

A coleta segue até a meta mesmo com erro de um jogador ou de uma partida, que só é pulado e
contado. Ela para, sempre gravando o manifesto, apenas por:

- chave inválida;
- orçamento local;
- limite de taxa persistente;
- falha de rede;
- 25 falhas seguidas.

O 16.23 usou Desafiante a Diamante I–IV (6.000 partidas). Cada linha leva o `elo` da semente
(`MASTER_PLUS` ou `DIAMOND`) e o `patch`.

`cc late train --extra-patch` treina um modelo com vários patches:

- Cada patch tem o próprio padrão (`prior-<patch>.json`), atributos e preços.
- Patch e elo entram como categóricas.
- A parada antecipada usa a validação do patch servido.

Ao servir, o artefato usa `metadata.rowDefaults` (`patch` do artefato, `elo=MASTER_PLUS`): a
referência é o que o elo alto compra no patch atual.

## Comandos

```sh
cc late profiles --patch 16.19 --data-dragon-version 16.19.1
cc late build-rows --manifest <corpus.json> --item-json <item.json> --patch 16.19 \
  --data-dragon-version 16.19.1 --output .private/dataset/late-16.19-v2.jsonl.gz
cc late train --rows <linhas> --item-json <item.json> --patch 16.19 --output-dir <artefato>
cc late evaluate-test --rows <linhas> --item-json <item.json> --patch 16.19 \
  --artifact <artefato> --preregistration <pré-registro>
cc late publish --artifact <artefato> --patch 16.19
cc late knowledge --patch 16.19 --data-dragon-version 16.19.1 --rows <linhas>

# treino conjunto (16.23 servido, 16.19 extra; o mesmo par de opções no evaluate-test)
cc late train --rows <linhas-16.23> --item-json <item-16.23.json> --patch 16.23 \
  --output-dir <artefato> --extra-patch 16.19 --extra-rows <linhas-16.19> \
  --extra-item-json <item-16.19.json>

# v4 (seção 5.3): tabela de dano, linhas com ela, treino com caminho de build e grade de perda
cc late champion-damage --rows <linhas-16.23> --rows <linhas-16.19> --patch 16.23 \
  --splits train,test --output .private/dataset/champion-damage-v1.json
cc late build-rows ... --champion-damage <tabela> --test-as-train
cc late train ... --champion-damage <tabela> --path-features --loss QuerySoftMax,YetiRank
cc late evaluate-test ... --decisions-output <decisões.jsonl.gz>
cc late compare --a <decisões-candidato> --b <decisões-publicado> --output <relatório>
```

O modelo (`model.cbm`) fica em `artifacts/late/<patch>/`, fora do Git, montado na API; o padrão e
o resultado do gate ficam versionados em `configs/late/<patch>/`.
